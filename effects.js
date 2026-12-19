// Signal overlays. Noise, cue sheets and displaced samples all bake to regular layers.
(() => {
  const { DK } = globalThis;
  const W = 1920,
    H = 1080,
    ink = '#040914',
    mint = '#b8ffe7',
    red = '#ff665d';
  const field = (label, min, max, value, step = 1) => ({ label, min, max, value, step });
  const color = (label, value) => ({ type: 'color', label, value });
  const pick = (label, value, options) => ({ type: 'select', label, value, options });
  const seed = field('Seed', 1, 99999, 41);
  const strength = field('Strength (%)', 1, 100, 85);
  const tint = color('Tint', mint);
  function noise(seed) {
    return () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  }

  function overlay(name, duration, fps) {
    const layers = [];
    function add(parent, type, name, x, y, w, h, color, props) {
      const layer = DK.layer(type, name, { parent: parent?.id ?? null, x, y, w, h, color, end: duration, ...props });
      layers.push(layer);
      return layer;
    }
    const group = (p, n, x = 0, y = 0, w = W, h = H) => add(p, 'group', n, x, y, w, h, mint);
    const clip = (p, n, x, y, w, h) => add(p, 'clip', n, x, y, w, h, mint);
    const bar = (p, n, x, y, w, h, color, opacity = 1) => add(p, 'rect', n, x, y, w, h, color, { opacity });
    const text = (p, n, x, y, content, fontSize, color) =>
      add(p, 'text', n, x, y, Math.max(250, content.length * fontSize), fontSize * 1.4, color, {
        text: content,
        fontSize,
      });
    const root = group(null, name, W / 2, H / 2);
    const screen = clip(root, 'Frame', 0, 0, W, H);
    // Quantize once. The last pose wins when several events share a frame.
    function key(l, prop, points) {
      const keys = [];
      for (const [u, value, e = 'linear'] of points) {
        const t = u >= 1 ? duration : Math.min(duration, Math.round(u * duration * fps) / fps);
        const v = typeof value === 'number' ? DK.round(value) : value;
        if (keys.at(-1)?.t === t) keys.pop();
        keys.push({ t, v, e });
      }
      l[prop] = keys[0].v;
      if (keys.some((k) => k.v !== l[prop])) l.keys[prop] = keys;
    }
    return { layers, add, screen, group, clip, bar, text, key, duration, fps };
  }

  function scanlines({ rows, width, color, strength, drift, wash }, duration, fps) {
    const { layers, screen, group, bar, key } = overlay('Scanlines', duration, fps);
    const pitch = H / rows;
    const raster = group(screen, 'Raster');
    for (let i = -2; i <= rows + 2; i++) {
      const major = i % 2 === 0;
      bar(
        raster,
        major ? 'Even' : 'Odd',
        0,
        i * pitch,
        W,
        width * (major ? 1 : 0.65),
        color,
        strength * (major ? 0.01 : 0.006)
      );
    }
    if (drift !== 'still')
      key(raster, 'y', [
        [0, 0],
        [1, (drift === 'up' ? -2 : 2) * pitch],
      ]);
    bar(screen, 'Glass', 0, 0, W, H, '#147e76', wash / 100);
    for (const side of [-1, 1]) bar(screen, 'Blanking', 0, side * 527, W, 26, ink, strength * 0.008);
    return layers;
  }

  // A cue is a time interval and a pair of vertical screen positions. The
  // tracking comb moves as one unit, independent of how many streaks it has.
  function sweep(ctx, index, cue, { thickness, ease }, random) {
    const { group, screen, bar, key, fps, duration } = ctx;
    const { from, to, strength, tint } = cue;
    let { start, end } = cue;
    // A very short dropout must still be present for one display frame.
    const frames = duration * fps;
    if (Math.round(start * frames) === Math.round(end * frames)) {
      start = Math.floor(start * frames) / frames;
      end = Math.min(1, start + 1 / frames);
    }
    const position = (y) => H * (y / 100 - 0.5);
    const band = group(screen, 'Pass ' + (index + 1), 0, 0, W, thickness);
    bar(band, 'Roll', 0, 0, W, thickness, ink, 0.52);
    bar(band, 'Sync', 0, -0.23 * thickness, W, 4, tint, 0.83);
    bar(band, 'Ghost', 0, 0.38 * thickness, W, 3, tint, 0.48);
    for (let i = 0; i < 8; i++) {
      const mark = bar(
        band,
        'Streak',
        (i - 3.5) * 248,
        (random() - 0.5) * thickness,
        65 + 313 * random(),
        2 + 4 * random(),
        i % 3 ? tint : '#ffc29b',
        0.78
      );
      key(mark, 'x', [
        [start, mark.x],
        [end, mark.x + 500 * random() - 250],
      ]);
    }
    key(band, 'y', [
      [start, position(from), ease],
      [end, position(to)],
    ]);
    const alpha = strength / 100;
    if ((end - start) * duration * fps < 4) {
      key(band, 'opacity', [
        [0, 0, 'hold'],
        [start, alpha, 'hold'],
        [end, 0],
      ]);
    } else {
      const fade = (end - start) * 0.22;
      key(band, 'opacity', [
        [start, 0, 'smooth'],
        [start + fade, alpha],
        [end - fade, alpha, 'smooth'],
        [end, 0],
      ]);
    }
  }

  function tracking(options, duration, fps) {
    const ctx = overlay('Tracking drift', duration, fps);
    const { passes, strength, seed, direction, tint } = options;
    const random = noise(seed);
    for (let i = 0; i < passes; i++) {
      const bottom = direction === 'up' || (direction === 'both' && random() < 0.5);
      const a = 4 + random() * 42,
        b = 56 + random() * 40;
      sweep(
        ctx,
        i,
        {
          start: (i + random() * 0.15) / passes,
          end: (i + 0.8 + random() * 0.2) / passes,
          from: bottom ? b : a,
          to: bottom ? a : b,
          strength,
          tint,
        },
        options,
        random
      );
    }
    return ctx.layers;
  }

  function scripted(options, duration, fps) {
    const ctx = overlay('Tracking cues', duration, fps);
    const random = noise(103);
    const lines = options.cues.split(/\r?\n/);
    let passes = 0;
    for (const [i, raw] of lines.entries()) {
      const line = raw.split('//')[0].trim();
      if (!line) continue;
      const parts = line.split(/\s+/);
      const fail = (why) => {
        throw Error('Cue line ' + (i + 1) + ' · ' + why);
      };
      if (parts.length < 4 || parts.length > 6) fail('Use start end from to [strength] [#rrggbb].');
      if (++passes > 48) fail('Up to 48 tracking passes per effect.');
      function parse(token, time) {
        if (!/^-?(?:\d+(?:\.\d*)?|\.\d+)%?$/.test(token)) fail('Expected a number or percentage.');
        const n = parseFloat(token);
        return time ? n / (token.endsWith('%') ? 100 : duration) : n;
      }
      const start = parse(parts[0], true),
        end = parse(parts[1], true);
      const from = parse(parts[2]),
        to = parse(parts[3]);
      const strength = parse(parts[4] ?? '100'),
        tint = parts[5] ?? options.tint;
      if (start < 0 || end > 1 || end <= start) fail('Set increasing times inside the effect.');
      if ([from, to, strength].some((n) => n < 0 || n > 100)) fail('Positions and strength are 0–100%.');
      if (!/^#[0-9a-f]{6}$/i.test(tint)) fail('Color must use #rrggbb.');
      sweep(ctx, passes - 1, { start, end, from, to, strength, tint }, options, random);
    }
    if (!passes) throw Error('Enter at least one tracking pass.');
    return ctx.layers;
  }

  function interference({ pitch, strength, tilt, tint, rolls }, duration, fps) {
    const { layers, screen, group, bar, key } = overlay('Interference', duration, fps);
    // Two slightly mismatched gratings beat against one another. Only their
    // parents need moving keys. Extra rows allow for the rotation and travel.
    for (const sign of [-1, 1]) {
      const mesh = group(screen, sign < 0 ? 'Carrier' : 'Reflection');
      mesh.rotation = sign * tilt;
      const step = pitch * (sign < 0 ? 1 : 1.09);
      const count = Math.ceil(760 / step) + rolls;
      for (let i = -count; i <= count; i++)
        bar(mesh, 'Trace', 0, i * step, 2260, step * 0.44, sign < 0 ? ink : tint, strength * 0.0065);
      key(mesh, 'y', [
        [0, -sign * rolls * step],
        [1, sign * rolls * step],
      ]);
    }
    return layers;
  }

  // Shuffle entire fields of static with stepped keys. Individual dots never
  // need network updates. Sampling is bounded even for multi-minute inserts.
  function snow({ density, strength, seed, rate, tint }, duration, fps) {
    const { layers, screen, group, bar, key } = overlay('Tape noise', duration, fps);
    const random = noise(seed);
    const steps = Math.min(160, Math.max(1, Math.ceil(duration * Math.min(rate, fps))));
    for (let i = 0; i < 4; i++) {
      const field = group(screen, 'Noise field ' + (i + 1), 0, 0, 2310, 1370);
      for (let j = i; j < density; j += 4)
        bar(
          field,
          'Grain',
          (random() - 0.5) * 2270,
          (random() - 0.5) * 1350,
          4 + Math.pow(random(), 3) * 130,
          2 + random() * 5,
          i === 0 ? ink : tint,
          ((0.24 + 0.75 * random()) * strength) / 100
        );
      for (const [prop, extent] of [
        ['x', 195],
        ['y', 134],
      ]) {
        const keys = [];
        for (let j = 0; j <= steps; j++) keys.push([j / steps, (2 * random() - 1) * extent, 'hold']);
        key(field, prop, keys);
      }
    }
    return layers;
  }

  function blocks({ clusters, seed, tint, strength }, duration, fps) {
    const { layers, screen, group, bar, key } = overlay('Block glitch', duration, fps);
    const random = noise(seed);
    for (let i = 0; i < clusters; i++) {
      const cluster = group(screen, 'Broken row ' + (i + 1), 0, 0, 870, 113);
      for (let j = 0; j < 12; j++) {
        const h = 6 + Math.floor(random() * 7) * 6;
        bar(
          cluster,
          'Fragment',
          (random() - 0.5) * 740,
          (random() - 0.5) * 73,
          29 + Math.floor(random() * 10) * 21,
          h,
          [tint, red, ink, ink][j % 4],
          0.35 + random() * 0.62
        );
      }
      const x = [],
        y = [],
        alpha = [];
      for (let n = 0; n <= 14; n++) {
        x.push([n / 14, (random() - 0.5) * 1670, 'hold']);
        y.push([n / 14, (random() - 0.5) * 970, 'hold']);
        alpha.push([n / 14, (n === 5 || random() > 0.52) && n !== 0 && n !== 14 ? strength / 100 : 0, 'hold']);
      }
      key(cluster, 'x', x);
      key(cluster, 'y', y);
      key(cluster, 'opacity', alpha);
    }
    return layers;
  }

  // A selection arrives as a frozen frame with absolute root positions. A
  // generated test pattern gives the same tools something to cut on a blank stage.
  function sampler(ctx, source, copies) {
    const { screen, add, group, bar, layers, duration } = ctx;
    if (source.length * copies > 5000) throw Error('Select fewer layers or reduce the number of slices.');
    function card(parent, tint) {
      const target = group(parent, 'Test card', 0, 0, 940, 880);
      const bars = ['#f1ffff', '#fce574', '#66e2df', '#56be98', '#b473c8', '#fa6966', '#617bf4'];
      for (let i = 0; i < bars.length; i++) bar(target, 'Luma', (i - 3) * 128, 0, 124, 664, tint || bars[i]);
      add(target, 'ring', 'Calibration', 0, 0, 852, 852, tint || '#ffffff', { thickness: 20 });
      bar(target, 'Axis', 0, 0, 1112, 12, tint || ink);
      bar(target, 'Sync', 0, 0, 12, 971, tint || ink);
    }
    if (!source.length) card(screen);
    return (parent, tint) => {
      if (!source.length) return card(parent, tint);
      const ids = new Map(source.map((l) => [l.id, DK.uid()]));
      for (const l of source) {
        const root = l.parent === null;
        layers.push({
          ...l,
          id: ids.get(l.id),
          parent: root ? parent.id : ids.get(l.parent),
          x: l.x - (root ? W / 2 : 0),
          y: l.y - (root ? H / 2 : 0),
          color: tint || l.color,
          keys: {},
          locked: false,
          start: 0,
          end: duration,
        });
      }
    };
  }

  // Project the frozen artwork onto the vertical axis. Space cuts across the
  // artwork itself, even for a small rotated title near the top of the screen.
  function sliceRange(source) {
    if (!source.length) return [-420, 420];
    const tree = DK.tree({ layers: source });
    let top = H,
      bottom = 0;
    function visit(parent, a, b, origin, low, high) {
      for (const l of tree.children(parent)) {
        if (l.hidden || !l.opacity) continue;
        const y = origin + a * l.x + b * l.y;
        const r = (l.rotation * Math.PI) / 180;
        const dyX = (a * Math.cos(r) + b * Math.sin(r)) * l.sx;
        const dyY = (b * Math.cos(r) - a * Math.sin(r)) * l.sy;
        const half = (Math.abs(dyX) * l.w + Math.abs(dyY) * l.h) * 0.5;
        const from = l.type === 'group' ? low : Math.max(low, y - half);
        const to = l.type === 'group' ? high : Math.min(high, y + half);
        if (to <= from) continue;
        if (DK.group(l)) visit(l.id, dyX, dyY, y, from, to);
        else {
          top = Math.min(top, from);
          bottom = Math.max(bottom, to);
        }
      }
    }
    visit(null, 0, 1, 0, 0, H);
    if (top >= bottom) throw Error('Select artwork visible at the playhead.');
    return [top - H / 2, bottom - H / 2];
  }

  function tear({ slices, offset, seed, backing }, duration, fps, source = []) {
    const ctx = overlay('Screen tear', duration, fps);
    const { screen, layers, clip, group, bar, key } = ctx;
    const copy = sampler(ctx, source, slices);
    const random = noise(seed);
    const [top, bottom] = sliceRange(source);
    const pitch = (bottom - top) / slices;
    for (let i = 0; i < slices; i++) {
      const y = top + (i + 0.5) * pitch;
      const h = Math.max(1, pitch * (0.23 + 0.54 * random()));
      const strip = clip(screen, 'Slice ' + (i + 1), 0, y, W, h);
      if (backing === 'replace') bar(strip, 'Blanking', 0, 0, W, h, ink);
      const image = group(strip, 'Offset', 0, -y);
      copy(image);
      const seam = Math.min(4, h * 0.1);
      bar(strip, 'Seam', 0, (seam - h) / 2, W, seam, i % 2 ? '#76f7f0' : red, 0.42);
      const shift = [],
        alpha = [];
      for (let j = 0; j <= 12; j++) {
        const active = j > 0 && j < 12 && (j === 4 || random() > 0.56);
        const pixels = offset * (0.3 + 0.7 * random()) * ((i + j) % 2 ? 1 : -1);
        shift.push([j / 12, active ? pixels : 0, 'hold']);
        alpha.push([j / 12, active ? 1 : 0, 'hold']);
      }
      key(image, 'x', shift);
      key(strip, 'opacity', alpha);
    }
    return layers;
  }

  function split({ offset, strength, left, right }, duration, fps, source = []) {
    const ctx = overlay('Color split', duration, fps);
    const { screen, layers, group, key } = ctx;
    const copy = sampler(ctx, source, 2);
    if (source.length) sliceRange(source);
    for (const s of [-1, 1]) {
      const ghost = group(screen, s < 0 ? 'Left ghost' : 'Right ghost');
      copy(ghost, s < 0 ? left : right);
      const d = offset * s;
      key(ghost, 'x', [
        [0, 0],
        [0.11, d],
        [0.22, -0.3 * d],
        [0.33, d],
        [0.42, d * 0.87],
        [0.63, -0.52 * d],
        [0.84, d * 0.38],
        [1, 0],
      ]);
      const a = strength / 100;
      key(ghost, 'opacity', [
        [0, 0],
        [0.11, a],
        [0.24, 0.2 * a],
        [0.36, a],
        [0.65, 0.44 * a],
        [1, 0],
      ]);
    }
    return layers;
  }

  function tube({ action, tint, strength }, duration, fps) {
    const { layers, screen, add, bar, key } = overlay('CRT power', duration, fps);
    function phase(node, prop, close) {
      const open = close.toReversed().map(([u, value]) => [1 - u, value]);
      const both = close.map(([u, v]) => [0.46 * u, v]).concat(open.map(([u, v]) => [0.54 + 0.46 * u, v]));
      key(node, prop, action === 'off' ? close : action === 'on' ? open : both);
    }
    for (const sign of [-1, 1]) {
      const mask = bar(screen, sign < 0 ? 'Upper shutter' : 'Lower shutter', 0, 0, W, 550, ink);
      phase(mask, 'y', [
        [0, 815 * sign],
        [0.2, 803 * sign],
        [0.45, 402 * sign],
        [0.59, 277 * sign],
        [0.65, 274 * sign],
      ]);
    }
    const line = bar(screen, 'Phosphor', 0, 0, W, 6, tint);
    const bloom = add(screen, 'glow', 'Afterglow', 0, 0, 2220, 348, tint);
    const alpha = strength / 100;
    for (const l of [line, bloom]) {
      phase(l, 'sx', [
        [0, 1],
        [0.65, 1],
        [0.75, 0.45],
        [0.81, 0.05],
        [0.94, 0.008],
      ]);
      phase(l, 'opacity', [
        [0, 0],
        [0.38, 0],
        [0.61, alpha],
        [0.85, alpha],
        [1, 0],
      ]);
    }
    phase(bloom, 'sy', [
      [0, 1],
      [0.61, 0.8],
      [0.81, 0.28],
      [1, 0.08],
    ]);
    return layers;
  }

  function roll({ steps, direction, tint }, duration, fps) {
    const { layers, screen, group, bar, key } = overlay('Tape roll', duration, fps);
    const panel = group(screen, 'Shutter');
    bar(panel, 'Blackout', 0, 0, W, H + 2, ink);
    const sign = direction === 'down' ? 1 : -1;
    const edge = (-H / 2) * sign;
    bar(panel, 'Leader', 0, edge, W, 39, '#152f37');
    bar(panel, 'Ribbon', 0, edge - sign * 9, W, 8, tint, 0.82);
    for (let j = 0; j < 6; j++)
      bar(panel, 'Tracking', 350 * (j - 2.5), edge - sign * (20 + (j % 3) * 4), 282 - j * 17, 4, tint, 0.74);
    const path = [];
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      path.push([u, sign * u * u * (H + 45), 'hold']);
    }
    key(panel, 'y', path);
    return layers;
  }

  function recorder({ mode, offset, tint, strength }, duration, fps) {
    const { layers, add, screen, key, bar, text } = overlay('Viewfinder', duration, fps);
    screen.opacity = strength / 100;
    for (const x of [-1, 1]) {
      for (const y of [-1, 1]) {
        bar(screen, 'Bracket', x * 845, y * 469, 110, 6, tint);
        bar(screen, 'Bracket', x * 897, y * 435, 6, 71, tint);
      }
      bar(screen, 'Centre', x * 37, 0, 38, 3, tint);
      bar(screen, 'Centre', 0, x * 37, 3, 38, tint);
    }
    const record = mode === 'record';
    const lamp = add(screen, 'ellipse', 'Tally', -848, -409, 31, 31, record ? red : mint);
    text(screen, 'Mode', -721, -409, record ? 'REC' : 'PLAY', 41, tint);
    const timer = text(screen, 'Timecode', 694, -409, '00:00:00', 42, tint);
    const clock = [],
      blink = [];
    const pad = (n) => String(n).padStart(2, '0');
    const frameCount = Math.round(duration * fps);
    // Sample at quarter-second intervals, bounded for a long composition.
    const stride = Math.max(1, Math.round(fps / 4), Math.ceil(frameCount / 1024));
    for (let f = 0; f < frameCount; f += stride) {
      const frame = f + Math.round(offset * fps);
      const seconds = Math.floor(frame / fps);
      const label = [Math.floor(seconds / 60), seconds % 60, frame % fps].map(pad).join(':');
      const u = f / (fps * duration);
      clock.push([u, label, 'hold']);
      const a = Math.floor((f * 2) / fps) % 2 ? 0.42 : 1;
      if (blink.at(-1)?.[1] !== a) blink.push([u, a, 'hold']);
    }
    if (clock.length) key(timer, 'text', clock);
    if (record && blink.length) key(lamp, 'opacity', blink);
    bar(screen, 'Rail', 606, 412, 480, 5, tint, 0.34);
    const progress = bar(screen, 'Progress', 606, 412, 480, 7, tint);
    key(progress, 'x', [
      [0, 366],
      [1, 606],
    ]);
    key(progress, 'sx', [
      [0, 0.001],
      [1, 1],
    ]);
    return layers;
  }

  function redaction({ wording, tint, strength }, duration, fps) {
    const { layers, screen, bar, text, key } = overlay('Redaction', duration, fps);
    const parts = wording.trim().split(/\r?\n/);
    if (parts.length !== 2 || parts.some((s) => !s.trim() || Array.from(s).length > 24))
      throw Error('Enter two lines of up to 24 characters each.');
    bar(screen, 'Plate', 0, 0, 1480, 232, ink, 0.84);
    bar(screen, 'Rule', 0, -113, 1480, 6, tint);
    const caption = text(screen, 'Caption', 0, 0, parts[0], 54, mint);
    key(caption, 'text', [
      [0, parts[0], 'hold'],
      [0.5, parts[1]],
    ]);
    key(caption, 'color', [
      [0, mint, 'hold'],
      [0.5, tint],
    ]);
    for (let i = 0; i < 5; i++) {
      const cover = bar(screen, 'Mask ' + (i + 1), 0, (i - 2) * 24, 1390, 25, tint);
      const start = 0.18 + i * 0.024;
      key(cover, 'x', [
        [start, -695],
        [0.38, 0],
        [0.6, 0],
        [0.72 + i * 0.025, 695],
      ]);
      key(cover, 'sx', [
        [start, 0.001],
        [0.38, 1],
        [0.6, 1],
        [0.72 + i * 0.025, 0.001],
      ]);
      key(cover, 'opacity', [
        [0, 0, 'hold'],
        [start, strength / 100, 'hold'],
        [0.72 + i * 0.025, 0],
      ]);
    }
    return layers;
  }

  function effect(name, description, fields, build, usesSelection = false) {
    return { name, description, fields, build, usesSelection, category: 'Signal' };
  }
  const thickness = field('Band (px)', 8, 180, 49);
  const ease = pick('Travel', 'linear', { linear: 'Linear', smooth: 'Smooth', in: 'Ease in', out: 'Ease out' });

  DK.rigs.push(
    effect(
      'Scanlines',
      'Alternating rows and a tinted glass filter. Set the drift direction or keep the raster still.',
      {
        rows: field('Rows', 12, 180, 57),
        width: field('Width (px)', 1, 8, 4),
        color: color('Line color', '#020b16'),
        strength: field('Strength (%)', 1, 100, 52),
        wash: field('Glass (%)', 0, 75, 16),
        drift: pick('Drift', 'up', { still: 'Still', up: 'Up', down: 'Down' }),
      },
      scanlines
    ),
    effect(
      'Random tracking',
      'Generate repeatable scanline jumps. Change the seed to reroll the streaks and paths.',
      {
        passes: field('Passes', 1, 16, 4),
        seed,
        thickness,
        strength,
        tint,
        ease,
        direction: pick('Direction', 'both', { both: 'Random', up: 'Up', down: 'Down' }),
      },
      tracking
    ),
    effect(
      'Timed scanlines',
      'One pass per line. Start and end are local seconds or percentages of the effect. From and to are screen heights in %. Optional strength (0–100) and #rrggbb. Passes can overlap.',
      {
        cues: {
          label: 'Start end from to [strength] [color]',
          type: 'textarea',
          value: '0% 28% 12 51 70\n30% 67% 94 13 100 #ffac85\n36% 68% 61 34 89\n75% 100% 31 80 96',
        },
        thickness,
        tint,
        ease,
      },
      scripted
    ),
    effect(
      'Interference',
      'Two sliding rasters beat against each other. Change their pitch and crossing angle to shape the moiré.',
      {
        pitch: field('Pitch (px)', 10, 90, 40),
        tilt: field('Tilt (°)', 0, 9, 2.5, 0.5),
        rolls: field('Rolls', 1, 24, 5),
        strength: field('Strength (%)', 1, 100, 55),
        tint,
      },
      interference
    ),
    effect(
      'Tape noise',
      'Four independent fields of static. The rate controls how many times per second the grain jumps, up to 160 steps.',
      {
        density: field('Grains', 20, 320, 145),
        rate: field('Rate (Hz)', 1, 24, 12),
        seed,
        strength,
        tint,
      },
      snow
    ),
    effect(
      'Block glitch',
      'Scatter broken rows of color across the frame in short, irregular bursts.',
      {
        clusters: field('Clusters', 1, 14, 6),
        seed,
        strength,
        tint: color('Accent', '#51fff6'),
      },
      blocks
    ),
    effect(
      'Screen tear',
      'Select a layer or group to slice a frozen copy at the playhead. Without a selection this uses a test card.',
      {
        slices: field('Slices', 1, 12, 5),
        offset: field('Shift (px)', 1, 540, 124),
        seed,
        backing: pick('Backing', 'replace', { replace: 'Dark', ghost: 'Transparent' }),
      },
      tear,
      true
    ),
    effect(
      'Color split',
      'Select a layer or group for two offset, tinted echoes of the current frame. Otherwise a test card is used.',
      {
        offset: field('Shift (px)', 1, 270, 76),
        strength: field('Strength (%)', 1, 100, 49),
        left: color('Left', '#ff3051'),
        right: color('Right', '#00f3ff'),
      },
      split,
      true
    ),
    effect(
      'CRT power',
      'Collapse the picture to a luminous line and fade out the last phosphor dot, or reverse the transition.',
      {
        action: pick('Power', 'off', { off: 'Power off', on: 'Power on', cycle: 'Power cycle' }),
        tint,
        strength,
      },
      tube
    ),
    effect(
      'Tape roll',
      'Reveal the scene in staggered steps behind a tape leader and tracking streaks.',
      {
        steps: field('Steps', 3, 48, 11),
        direction: pick('Direction', 'down', { down: 'Down', up: 'Up' }),
        tint,
      },
      roll
    ),
    effect(
      'Viewfinder',
      'Frame corners, a tally light, elapsed progress and a minutes, seconds and frames counter at the project frame rate.',
      {
        mode: pick('Mode', 'record', { record: 'Record', play: 'Playback' }),
        offset: field('Offset (s)', 0, 1800, 0),
        tint,
        strength,
      },
      recorder
    ),
    effect(
      'Redaction',
      'A mask sweeps over a caption as its text changes. This visual effect keeps both lines in the project and export.',
      {
        wording: { label: 'Before and after', type: 'textarea', value: '记录已恢复\n[数据删除]' },
        tint: color('Mask', '#ff6c5f'),
        strength: field('Strength (%)', 1, 100, 100),
      },
      redaction
    )
  );
})();
