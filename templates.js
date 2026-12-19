// Each generator bakes its motion into ordinary, independently editable DisplayKit layers.
(() => {
  'use strict';
  const { DK } = globalThis;
  const ink = '#071320',
    slate = '#182b3a',
    steel = '#658395',
    paper = '#eff9f7';
  const cyan = '#62efd9',
    red = '#ff535b',
    deg = Math.PI / 180;
  const field = (label, min, max, value, step = 1) => ({ label, min, max, step, value });
  const text = (label, value, maxLength = 32) => ({ type: 'text', label, value, maxLength });
  const color = (value, label = 'Accent') => ({ type: 'color', label, value });
  const choice = (label, value, options) => ({ type: 'select', label, value, options });
  const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
  const glyphs = (string) => Array.from(segmenter.segment(string), (part) => part.segment);
  // Allow space for full-width ideographs and punctuation alongside monospaced Latin.
  const units = (s) => glyphs(s).reduce((sum, g) => sum + (/^[\u0020-\u007e]$/.test(g) ? 0.61 : 1), 0);
  const fit = (s, size, width) => Math.max(1, Math.min(size, width / Math.max(1, units(s))));

  function build(name, w, h, duration, fps) {
    const layers = [];
    function add(parent, type, name, x, y, w, h, color, options) {
      const layer = DK.layer(type, name, {
        parent: parent?.id ?? null,
        x,
        y,
        w,
        h,
        color,
        start: 0,
        end: duration,
        ...options,
      });
      layers.push(layer);
      return layer;
    }
    const group = (p, n, x, y, w, h, opts) => add(p, 'group', n, x, y, w, h, cyan, opts);
    const clip = (p, n, x, y, w, h) => add(p, 'clip', n, x, y, w, h, cyan);
    const box = (p, n, x, y, w, h, c, opts) => add(p, 'rect', n, x, y, w, h, c, opts);
    const dot = (p, n, x, y, d, c) => add(p, 'ellipse', n, x, y, d, d, c);
    const glow = (p, n, x, y, w, h, c) => add(p, 'glow', n, x, y, w, h, c);
    const ring = (p, n, x, y, d, c, thickness = 3) => add(p, 'ring', n, x, y, d, d, c, { thickness });
    const label = (p, n, x, y, string, size, width, c) =>
      add(p, 'text', n, x, y, width, size * 1.5, c, { text: string, fontSize: fit(string, size, width) });
    const root = group(null, name, 960, 540, w, h);

    // Snap once and coalesce simultaneous changes, including adjacent text edits in short clips.
    function key(node, property, points) {
      for (const [u, value, easing = 'smooth'] of points) {
        const t = u >= 1 ? duration : Math.min(duration, Math.round(u * fps * duration) / fps);
        DK.put(node, property, t, typeof value === 'number' ? DK.round(value) : value, easing);
      }
      const track = node.keys[property];
      node[property] = track[0].v;
      if (track.every((k) => k.v === track[0].v)) delete node.keys[property];
    }
    function scale(node, points) {
      key(node, 'sx', points);
      key(node, 'sy', points);
    }
    function stroke(parent, name, x, y, dx, dy, weight, color, from, to) {
      const length = Math.hypot(dx, dy);
      const axis = group(parent, name, x, y, length * 2, weight, { rotation: Math.atan2(dy, dx) / deg });
      const mark = box(axis, 'Stroke', length / 2, 0, length, weight, color, { radius: weight / 2 });
      key(mark, 'sx', [
        [from, 0.001, 'out'],
        [to, 1],
      ]);
      key(mark, 'x', [
        [from, 0, 'out'],
        [to, length / 2],
      ]);
      return axis;
    }
    function type(parent, name, string, x, y, size, width, c, from, to) {
      const row = label(parent, name, x + width / 2, y, string, size, width, c);
      const chars = glyphs(string);
      const times = Array.from({ length: chars.length + 1 }, (_, i) => {
        const s = chars.slice(0, i).join('');
        return [from + (to - from) * (i / Math.max(1, chars.length)), s, 'hold'];
      });
      key(row, 'text', times);
      key(
        row,
        'x',
        times.map(([t, s]) => [t, x + (units(s) * row.fontSize) / 2, 'hold'])
      );
      return row;
    }
    return { root, layers, group, clip, box, dot, glow, ring, label, key, scale, stroke, type, duration, fps };
  }

  function register(category, name, description, width, height, fields, draw) {
    DK.rigs.push({
      category,
      name,
      description,
      fields,
      build(params, duration, fps) {
        const scene = build(name, width, height, duration, fps);
        draw(scene, params);
        return scene.layers;
      },
    });
  }

  register(
    'Titles',
    'Typewriter',
    'The line is typed out from the left, followed by a blinking cursor.',
    1150,
    196,
    {
      message: text('Message', 'SITE 41 / 03:17', 60),
      accent: color('#f5cd75'),
      finish: field('Finish (%)', 15, 90, 54),
      cursor: choice('Cursor', 'block', { block: 'Block', bar: 'Bar', line: 'Underline' }),
    },
    ({ root, type, box, key }, { message, finish, accent, cursor }) => {
      const left = -527;
      const row = type(root, 'Message', message, left, 0, 107, 992, paper, 0, finish / 100);
      const w = cursor === 'bar' ? 0.08 : 0.48;
      const caret = box(
        root,
        'Caret',
        left,
        cursor === 'line' ? row.fontSize * 0.4 : 0,
        w * row.fontSize,
        (cursor === 'line' ? 0.09 : 0.95) * row.fontSize,
        accent
      );
      const positions = row.keys.text || [{ t: 0, v: row.text }];
      caret.x = left + (units(positions[0].v) + 0.37) * row.fontSize;
      caret.keys.x = positions.map(({ t, v }) => ({ t, v: left + (units(v) + 0.37) * row.fontSize, e: 'hold' }));
      const end = finish / 100;
      key(
        caret,
        'opacity',
        Array.from({ length: 6 }, (_, i) => [end + (i * (1 - end)) / 5, i % 2 ? 0 : 1, 'hold'])
      );
    }
  );

  register(
    'Titles',
    'Text scramble',
    'Decode a stream of letters and numbers in the order you choose.',
    1180,
    225,
    {
      message: text('Message', 'OMEGA-11', 24),
      accent: color(cyan),
      order: choice('Order', 'out', { out: 'Centre out', left: 'Left to right', right: 'Right to left' }),
      finish: field('Finish (%)', 24, 90, 55),
    },
    ({ root, label, key, box }, { message, accent, order, finish }) => {
      const chars = glyphs(message),
        count = chars.length;
      const size = Math.min(154, 1060 / Math.max(1, units(message) + 0.1 * count));
      let cursor = (-(units(message) + 0.1 * count) * size) / 2;
      const code = 'ZX639R15BQ07V4CG2N';
      chars.forEach((char, i) => {
        const advance = size * (units(char) + 0.1);
        cursor += advance;
        if (char.trim() === '') return;
        const x = cursor - advance / 2;
        const rank = order === 'out' ? Math.abs(i - (count - 1) / 2) * 2 : order === 'left' ? i : count - i - 1;
        const end = (finish * (0.22 + (0.78 * (rank + 1)) / count)) / 100;
        const letter = label(root, 'Glyph ' + (i + 1), x, 0, char, size, advance, paper);
        const keys = Array.from({ length: 8 }, (_, j) => [(end * j) / 8, code[(i * 3 + j * 5) % code.length]]);
        key(letter, 'text', [...keys, [end, char]]);
        key(letter, 'color', [
          [0, accent, 'hold'],
          [end, accent],
          [end + 0.07, paper],
        ]);
        const marker = box(root, 'Lock', x, size * 0.64, advance * 0.76, 6, accent);
        key(marker, 'opacity', [
          [0, 0.27],
          [end, 1],
          [end + 0.08, 0],
        ]);
      });
    }
  );

  register(
    'Titles',
    'Briefing glass',
    'A pen light uncovers the note, draws a double underline and signs the glass.',
    1250,
    580,
    {
      note: text('Note', '记住离开的人。'),
      sign: text('Signature', 'S-41   /   07', 24),
      accent: color(red),
      tilt: field('Tilt (°)', -12, 12, -3),
    },
    ({ root, box, clip, group, key, label, type, stroke, dot, glow }, { note, sign, accent, tilt }) => {
      root.rotation = tilt;
      box(root, 'Edge', 0, 0, 1186, 534, steel, { radius: 9 });
      const pane = clip(root, 'Glass', 0, 0, 1179, 527);
      box(pane, 'Tint', 0, 0, 1180, 528, '#0d1f2b');
      for (const s of [-1, 1]) {
        dot(pane, 'Cap', s * 548, -220, 13, steel);
        dot(pane, 'Cap', s * 548, 220, 13, steel);
      }
      label(pane, 'Folio', 0, -173, '●   0 1    /    0 3', 28, 562, steel);
      // The moving mask and the note translate by equal amounts in opposite directions.
      const mask = clip(pane, 'Reveal', 0, -35, 1010, 164);
      const noteLine = label(mask, 'Note', 0, 0, note, 117, 988, paper);
      const width = units(note) * noteLine.fontSize + 18;
      const nib = group(pane, 'Nib', 0, -15, 70, 70);
      glow(nib, 'Light', 0, 0, 80, 80, paper);
      dot(nib, 'Point', 0, 0, 13, paper);
      const motion = [
        [0, -0.5],
        [0.19, -0.12],
        [0.25, -0.06],
        [0.43, 0.5],
      ];
      key(
        nib,
        'x',
        motion.map(([t, x]) => [t, width * x])
      );
      key(nib, 'opacity', [
        [0, 0],
        [0.04, 1],
        [0.43, 1],
        [0.47, 0],
      ]);
      key(
        mask,
        'x',
        motion.map(([t, x]) => [t, width * x - 505])
      );
      key(
        noteLine,
        'x',
        motion.map(([t, x]) => [t, 505 - width * x])
      );
      stroke(pane, 'Underline', -width / 2, 53, width * 0.75, -14, 11, accent, 0.43, 0.56);
      stroke(pane, 'Return', -width / 2 + 7, 66, width * 0.59, -6, 7, accent, 0.55, 0.65);
      type(pane, 'Signature', sign, 105, 159, 43, 392, paper, 0.65, 0.89);
      for (const [x, w] of [
        [329, 134],
        [465, 35],
      ]) {
        const gleam = box(pane, 'Reflection', x, 0, w, 890, paper, { rotation: 25, opacity: 0.045 });
        key(gleam, 'x', [
          [0, x - 391],
          [1, x + 71],
        ]);
      }
    }
  );

  register(
    'Titles',
    'Rubber stamp',
    'Punch a seal onto the frame with a brief recoil and scuffed ink.',
    1030,
    400,
    {
      title: text('Stamp', 'CLASSIFIED', 20),
      accent: color('#ff634e', 'Ink'),
      tilt: field('Tilt (°)', -30, 30, -9),
      force: field('Impact (%)', 0, 100, 62),
    },
    ({ root, key, scale, label, box, group }, { title, accent, tilt, force }) => {
      key(root, 'opacity', [
        [0.09, 0],
        [0.2, 1],
        [0.28, 0.88],
      ]);
      key(root, 'rotation', [
        [0, tilt - force * 0.21],
        [0.22, tilt + 2],
        [0.3, tilt],
      ]);
      scale(root, [
        [0, 1 + force / 45, 'in'],
        [0.22, 1 - force * 0.002],
        [0.28, 1 + force * 0.001],
        [0.36, 1],
      ]);
      label(root, 'Seal', 0, 0, title, 154, 835, accent);
      for (const s of [-1, 1]) {
        box(root, 'Border', 0, s * 142, 950, 19, accent);
        box(root, 'Border', s * 465, 0, 20, 302, accent);
        box(root, 'Rule', 0, s * 113, 884, 5, accent);
      }
      const grain = group(root, 'Weathering', 0, 0, 940, 305);
      for (let i = 0; i < 32; i++) {
        const y = (i % 2 ? 1 : -1) * (i % 3 ? 142 : 113);
        box(grain, 'Dry ink', 426 * Math.sin(i * 83), y, 4 + (i % 13), 9, ink, { rotation: i * 29, opacity: 0.61 });
      }
    }
  );

  register(
    'Titles',
    'Command terminal',
    'A framed console types a command, checks the link and reports the result.',
    1120,
    587,
    {
      heading: text('Window title', 'SYS-03   /   远程终端'),
      command: text('Command', 'LINK NODE-17'),
      response: text('Result', '连接已建立'),
      accent: color('#66f1a4'),
    },
    ({ root, key, box, label, dot, type }, { heading, command, response, accent }) => {
      box(root, 'Housing', 0, 0, 1088, 558, '#294239', { radius: 15 });
      box(root, 'Screen', 0, 0, 1078, 548, '#041711', { radius: 11 });
      box(root, 'Toolbar', 0, -219, 1077, 98, '#0f3027');
      for (let i = 0; i < 3; i++) dot(root, 'Lamp', -479 + i * 44, -219, 19, i === 0 ? accent : '#428170');
      label(root, 'Host', 59, -216, heading, 40, 690, paper);
      label(root, 'Prompt', -450, -80, '>', 68, 76, accent);
      type(root, 'Input', command, -382, -80, 78, 839, paper, 0.02, 0.33);
      for (let i = 0; i < 18; i++) {
        const cell = box(root, 'Block', -437 + i * 51.4, 23, 43, 27, '#214436');
        const t = 0.31 + i * 0.019;
        key(cell, 'color', [
          [t, '#214436'],
          [t + 0.02, accent],
        ]);
      }
      type(root, 'Output', response, -450, 141, 74, 887, accent, 0.67, 0.89);
    }
  );

  register(
    'Titles',
    'Split title',
    'Two halves meet at a glowing seam as a subtitle rises into view.',
    1310,
    468,
    {
      title: text('Title', 'SITE–13'),
      sub: text('Subtitle', '最后一次通讯', 48),
      accent: color('#ffb574'),
      spacing: field('Travel (px)', 160, 680, 410, 10),
    },
    ({ root, box, label, clip, key, glow }, { title, sub, accent, spacing }) => {
      for (const s of [-1, 1]) {
        const mask = clip(root, s < 0 ? 'Upper half' : 'Lower half', 0, -37 + s * 86, 1292, 172);
        const letters = label(mask, 'Title', 0, -s * 86, title, 224, 1227, paper);
        key(letters, 'x', [
          [0, s * spacing, 'out'],
          [0.36, 0],
          [0.79, 0, 'in'],
          [1, -s * spacing],
        ]);
        key(letters, 'opacity', [
          [0, 0],
          [0.16, 1],
          [0.84, 1],
          [1, 0],
        ]);
      }
      const seam = box(root, 'Seam', 0, -37, 1270, 4, accent);
      key(seam, 'sx', [
        [0, 0.01],
        [0.18, 1],
        [0.41, 0.7],
        [0.83, 0.7],
        [1, 0.01],
      ]);
      key(seam, 'y', [
        [0.29, -37],
        [0.41, 92],
      ]);
      const flash = glow(root, 'Join', 0, -37, 1450, 162, accent);
      key(flash, 'opacity', [
        [0, 0],
        [0.28, 1],
        [0.41, 0],
      ]);
      const mask = clip(root, 'Subtitle window', 0, 164, 1200, 101);
      const credit = label(mask, 'Subtitle', 0, 0, sub, 54, 1120, accent);
      key(credit, 'y', [
        [0.28, 115],
        [0.46, 0],
        [0.83, 0],
        [0.95, 115],
      ]);
    }
  );

  register(
    'Titles',
    'Lower third',
    'Slide in a speaker plate, hold it, then retract it from the opposite side.',
    1080,
    346,
    {
      name: text('Name', 'DELTA–4'),
      role: text('Role', '行动指挥官', 50),
      accent: color('#a88aff'),
      side: choice('Enter from', 'left', { left: 'Left', right: 'Right' }),
    },
    ({ root, group, clip, box, key, label }, { name, role, accent, side }) => {
      const direction = side === 'left' ? 1 : -1;
      const mask = clip(root, 'Safe area', 0, 0, 1076, 333);
      const card = group(mask, 'Nameplate', 0, 0, 1050, 300);
      key(card, 'x', [
        [0, -1070 * direction, 'out'],
        [0.22, 0],
        [0.83, 0, 'in'],
        [1, 1080 * direction],
      ]);
      box(card, 'Backplate', 0, 0, 1018, 269, ink, { radius: 10, opacity: 0.94 });
      box(card, 'Stripe', -502, 0, 22, 269, accent);
      for (let i = 0; i < 3; i++) box(card, 'Chevron', -419 + 24 * i, 0, 12, 124, accent, { rotation: 18 });
      box(card, 'Separator', -297, 0, 2, 177, steel);
      const heading = label(card, 'Name', 84, -39, name, 103, 697, paper);
      key(heading, 'opacity', [
        [0.08, 0],
        [0.28, 1],
      ]);
      const subtitle = label(card, 'Role', 84, 66, role, 51, 697, accent);
      key(subtitle, 'y', [
        [0.16, 98],
        [0.33, 66],
      ]);
      key(subtitle, 'opacity', [
        [0.16, 0],
        [0.33, 1],
      ]);
      box(card, 'Corner', 442, -133, 128, 7, accent);
    }
  );

  register(
    'Instruments',
    'Recall ledger',
    'Draw a tally, strike through missing entries, then restore them with check marks.',
    861,
    697,
    {
      title: text('Heading', '人员清点', 20),
      count: field('Count', 1, 20, 11),
      first: text('First item', '通行证', 24),
      second: text('Second item', '钥匙', 24),
      third: text('Third item', '记录本', 24),
      accent: color(cyan),
    },
    ({ root, box, label, stroke, key }, { title, count, first, second, third, accent }) => {
      box(root, 'Paper', 0, 0, 792, 681, '#182532', { radius: 10 });
      box(root, 'Binding', -327, 0, 4, 681, steel);
      label(root, 'Heading', -93, -262, title, 64, 385, paper);
      const total = label(root, 'Total', 253, -262, String(count), 70, 122, accent);
      const counts = [[0, '0']];
      const pitch = Math.min(37, 598 / count);
      for (let i = 0; i < count; i++) {
        const x = -253 + pitch * i,
          t = 0.02 + (i * 0.32) / count;
        const cross = (i + 1) % 5 === 0;
        if (cross) stroke(root, 'Fifth mark', x - 4.25 * pitch, -105, pitch * 3.55, -63, 7, accent, t, t + 0.025);
        else stroke(root, 'Tally', x, -184, ((i % 3) - 1) * 6 - 7, 99, 8, paper, t, t + 0.02);
        counts.push([t, String(i + 1)]);
      }
      key(total, 'text', counts);
      [first, second, third].forEach((item, i) => {
        const y = i * 108 + 21;
        box(root, 'Rule', 15, y - 58, 649, 2, steel);
        const row = label(root, 'Entry ' + (i + 1), -52, y, item, 62, 454, paper);
        const off = 0.36 + i * 0.08,
          on = 0.68 + i * 0.1;
        key(row, 'opacity', [
          [i * 0.09, 0],
          [i * 0.09 + 0.12, 1],
          [off, 1],
          [off + 0.06, 0.5],
          [on, 0.5],
          [on + 0.05, 1],
        ]);
        const strike = stroke(root, 'Strike', -285, y + 9, 467, -22, 10, red, off, off + 0.06);
        key(strike, 'sx', [
          [on - 0.08, 1],
          [on, 0.001],
        ]);
        stroke(root, 'Tick', 227, y - 8, 24, 29, 10, accent, on, on + 0.03);
        stroke(root, 'Tick', 251, y + 21, 48, -55, 10, accent, on + 0.03, on + 0.08);
      });
    }
  );

  register(
    'Instruments',
    'Target lock',
    'Track a moving point with a tightening reticle, then acquire a lock.',
    970,
    671,
    {
      tag: text('Target', 'A–17', 16),
      accent: color('#ff994c'),
      travel: field('Travel (px)', -460, 460, 277),
      lock: field('Acquire (%)', 15, 86, 55),
    },
    ({ root, group, box, dot, ring, key, label }, { tag, accent, travel, lock }) => {
      const t = lock / 100;
      const target = group(root, 'Subject', 0, 0, 510, 510);
      key(target, 'x', [
        [0, -travel],
        [t / 2, travel * 0.19],
        [t, travel * 0.04],
        [1, travel * 0.32],
      ]);
      key(target, 'y', [
        [0, -87],
        [t / 2, 31],
        [t, -25],
        [1, -25],
      ]);
      const aim = group(target, 'Tracker', 0, 0, 408, 408);
      key(aim, 'rotation', [
        [0, -73, 'out'],
        [t, 0],
        [1, 0],
      ]);
      for (let i = 0; i < 4; i++) {
        const quadrant = group(aim, 'Sector', 0, 0, 410, 410, { rotation: i * 90 });
        const corner = group(quadrant, 'Bracket', 0, 0, 167, 167);
        for (const prop of ['x', 'y'])
          key(corner, prop, [
            [0, 234],
            [t * 0.91, 114],
            [t, 143],
          ]);
        box(corner, 'Arm', -42, 0, 96, 13, accent);
        box(corner, 'Arm', 0, -42, 13, 96, accent);
        box(quadrant, 'Crosshair', 0, 92, 5, 91, paper);
      }
      dot(target, 'Centre', 0, 0, 17, accent);
      const circle = ring(target, 'Target', 0, 0, 202, paper, 3);
      key(circle, 'color', [
        [t * 0.93, paper],
        [t, accent],
      ]);
      const plate = box(target, 'Tracking code', 0, 227, 274, 90, accent, { radius: 6 });
      label(target, 'ID', 0, 227, tag, 56, 248, ink);
      key(plate, 'color', [
        [t * 0.95, paper],
        [t, accent],
      ]);
    }
  );

  register(
    'Instruments',
    'Radar sweep',
    'Sweep a rotating beam across the scope. Each echo lights up as the beam passes it.',
    722,
    722,
    {
      turns: field('Revolutions', 1, 8, 2),
      count: field('Contacts', 1, 14, 6),
      accent: color('#51f1b1'),
    },
    ({ root, key, ring, dot, box, glow, group, label }, { turns, count, accent }) => {
      dot(root, 'Scope', 0, 0, 677, '#061b22');
      glow(root, 'Phosphor', 0, 0, 672, 672, accent).opacity = 0.13;
      for (let i = 1; i <= 4; i++)
        ring(root, 'Range ' + i, 0, 0, 142 * i, accent, i === 4 ? 4 : 2).opacity = i === 4 ? 0.9 : 0.37;
      for (let i = 0; i < 48; i++) {
        const a = i * 7.5,
          x = Math.sin(a * deg),
          y = -Math.cos(a * deg);
        if (i % 12 === 0) {
          label(root, 'Heading', x * 312, y * 312, 'NESW'[i / 12], 35, 44, paper);
          box(root, 'Bearing', x * 144, y * 144, 3, 269, accent, { rotation: a, opacity: 0.38 });
        } else {
          box(root, 'Tick', x * 309, y * 309, i % 4 ? 3 : 6, i % 4 ? 10 : 23, accent, { rotation: a });
        }
      }
      const sweep = group(root, 'Sweep', 0, 0, 566, 566);
      key(sweep, 'rotation', [
        [0, 0, 'linear'],
        [1, turns * 360],
      ]);
      for (let i = 1; i <= 12; i++) {
        const angle = -i * 3;
        box(sweep, 'Persistence', Math.sin(angle * deg) * 142, -Math.cos(angle * deg) * 142, 17, 275, accent, {
          rotation: angle,
          opacity: (13 - i) * 0.017,
          radius: 7,
        });
      }
      box(sweep, 'Beam', 0, -141, 6, 282, accent);
      dot(root, 'Origin', 0, 0, 21, paper);
      for (let i = 0; i < count; i++) {
        const angle = (i * 137 + 43) % 360,
          range = 89 + ((i * 67) % 161);
        const echo = group(
          root,
          'Echo ' + (i + 1),
          Math.sin(angle * deg) * range,
          -Math.cos(angle * deg) * range,
          62,
          62
        );
        dot(echo, 'Blip', 0, 0, 19, paper);
        ring(echo, 'Return', 0, 0, 42, accent, 4);
        const beats = [[0, 0.21]];
        for (let j = 0; j < turns; j++) {
          const t = (j + angle / 360) / turns;
          beats.push([t, 0.21], [t + 0.022 / turns, 1, 'out'], [t + 0.7 / turns, 0.21]);
        }
        key(echo, 'opacity', beats);
      }
    }
  );

  register(
    'Instruments',
    'Flip counter',
    'Flip from a start number to an end number across the clip. Both directions work.',
    860,
    525,
    {
      first: field('Start', 0, 99, 10),
      last: field('End', 0, 99, 0),
      caption: text('Caption', '倒计时', 18),
      accent: color('#ffbb68'),
    },
    ({ root, box, clip, label, key, dot }, { first, last, caption, accent }) => {
      const digits = Array.from({ length: Math.abs(last - first) + 1 }, (_, i) =>
        String(first + Math.sign(last - first) * i).padStart(2, '0')
      );
      label(root, 'Caption', 0, -192, caption, 60, 593, accent);
      for (let i = 0; i < 2; i++) {
        const x = (i - 0.5) * 312;
        box(root, 'Housing', x, 38, 297, 356, ink, { radius: 27 });
        const turns = digits.flatMap((s, j) => (j && s[i] !== digits[j - 1][i] ? [[j / digits.length, s[i]]] : []));
        for (const s of [-1, 1]) {
          const y = 38 + s * 83;
          const leaf = clip(root, s < 0 ? 'Upper leaf' : 'Lower leaf', x, y, 267, 159);
          box(leaf, 'Card', 0, 0, 267, 159, s < 0 ? '#36526a' : slate, { radius: 10 });
          const number = label(leaf, 'Digit', 0, -s * 83, digits[0][i], 339, 252, paper);
          const labels = [[0, digits[0][i]]],
            opening = [[0, 1]];
          const step = 0.42 / digits.length;
          for (const [t, digit] of turns) {
            labels.push([t, digit]);
            opening.push([t - step, 1, 'in'], [t, 0.01, 'out'], [t + step, 1]);
          }
          key(number, 'text', labels);
          key(leaf, 'sy', opening);
          key(
            leaf,
            'y',
            opening.map(([t, scale, easing]) => [t, 38 + s * 83 * scale, easing])
          );
        }
        for (const s of [-1, 1]) dot(root, 'Pin', x + 135 * s, 38, 19, accent);
      }
    }
  );

  register(
    'Instruments',
    'Heart monitor',
    'Scroll a repeating ECG trace at the chosen heart rate in BPM. Each tall peak marks one beat.',
    1099,
    510,
    {
      bpm: field('Heart rate (BPM)', 25, 220, 84),
      gain: field('Gain (%)', 30, 130, 95),
      caption: text('Channel', 'ECG  II', 22),
      accent: color('#5feb96'),
    },
    ({ root, clip, box, label, group, key, fps, duration }, { bpm, gain, caption, accent }) => {
      box(root, 'Case', 0, 0, 1067, 455, '#051716', { radius: 28 });
      label(root, 'Channel', -317, -149, caption, 48, 349, accent);
      label(root, 'Heart rate', 315, -153, String(bpm), 116, 215, paper);
      label(root, 'Unit', 454, -133, 'BPM', 35, 88, accent);
      const view = clip(root, 'Display', 0, 56, 982, 276);
      for (let i = -15; i <= 15; i++) box(view, 'Column', i * 32, 0, 2, 276, accent, { opacity: i % 5 ? 0.07 : 0.2 });
      for (let i = -4; i <= 4; i++) box(view, 'Row', 0, i * 32, 982, 2, accent, { opacity: i ? 0.07 : 0.2 });
      // Tile four visible cycles and a spare strip. Reset only between sampled frames.
      // Position comes from absolute time so a fractional number of frames per beat never drifts.
      const wave = group(view, 'Rhythm strip', 0, 0, 1040, 270);
      const path = [
        [0, 0],
        [27, 0],
        [46, -19],
        [63, 0],
        [87, 0],
        [97, 17],
        [110, -119],
        [125, 70],
        [140, -6],
        [151, 0],
        [165, 0],
        [185, -27],
        [201, -20],
        [216, 0],
        [250, 0],
      ];
      const period = 60 / bpm;
      const span = Math.max(1, Math.ceil(2 / (period * fps)), Math.ceil(duration / period / 360));
      for (let j = 0; j < span + 4; j++) {
        const cycle = group(wave, 'Beat ' + (j + 1), -500 + j * 250, 27, 250, 260);
        for (let i = 1; i < path.length; i++) {
          const [x0, y0] = path[i - 1],
            [x1, y1] = path[i];
          const dx = x1 - x0,
            dy = ((y1 - y0) * gain) / 100;
          box(cycle, 'Trace', (x0 + x1) / 2, ((y0 + y1) * gain) / 200, Math.hypot(dx, dy) + 7, 8, accent, {
            rotation: Math.atan2(dy, dx) / deg,
            radius: 4,
          });
        }
      }
      const movement = [[0, 0, 'linear']];
      const push = (t, lap, ease = 'linear') => movement.push([t / duration, (lap * span - t / period) * 250, ease]);
      const laps = Math.floor(duration / (span * period));
      for (let i = 1; i <= laps; i++) {
        const next = Math.ceil(i * span * period * fps);
        push((next - 1) / fps, i - 1, 'hold');
        push(Math.min(duration, next / fps), i);
      }
      push(duration, laps);
      key(wave, 'x', movement);
    }
  );

  register(
    'Instruments',
    'Iris shutter',
    'Close the aperture over a cut and reopen it, or use just one half of the transition.',
    1920,
    1080,
    {
      blades: field('Blades', 5, 12, 8),
      accent: color('#85cced'),
      twist: field('Turn (°)', -90, 90, 38),
      mode: choice('Mode', 'both', { both: 'Close and open', close: 'Close only', open: 'Open only' }),
    },
    ({ root, clip, group, box, key }, { blades, accent, twist, mode }) => {
      const frame = clip(root, 'Gate', 0, 0, 1920, 1080);
      const iris = group(frame, 'Aperture', 0, 0, 2200, 2200);
      const poses =
        mode === 'close'
          ? [
              [0, 1],
              [1, 0],
            ]
          : mode === 'open'
            ? [
                [0, 0],
                [1, 1],
              ]
            : [
                [0, 1, 'in'],
                [0.48, 0],
                [0.52, 0, 'out'],
                [1, 1],
              ];
      key(
        iris,
        'rotation',
        poses.map(([t, u, e]) => [t, (1 - u) * twist, e])
      );
      for (let i = 0; i < blades; i++) {
        const axis = group(iris, 'Blade ' + (i + 1), 0, 0, 2280, 2200, { rotation: (i * 360) / blades });
        const blade = group(axis, 'Slide', 0, 0, 2310, 1290);
        key(
          blade,
          'y',
          poses.map(([t, u, e]) => [t, 2 - u * 1120, e])
        );
        box(blade, 'Leaf', 0, -644, 2310, 1290, i % 2 ? ink : slate);
        box(blade, 'Bevel', 0, -22, 2310, 35, steel, { opacity: 0.24 });
        box(blade, 'Lip', 0, -4, 2310, 8, accent);
      }
    }
  );
})();

// Paste a whole cue sheet while keeping text and motion editable per entry.
(() => {
  'use strict';
  const { DK } = globalThis;
  const glyphs = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
  DK.rigs.push({
    name: 'Caption cues',
    category: 'Titles',
    description:
      'Paste one caption per line for even spacing, or use “start end [x y] | text”. Times are seconds from the start of this clip. Add size and #RRGGBB after X Y to style a line. For a rectangle, enter start end x y width height #RRGGBB | box. Use \\n for a line break.',
    fields: {
      cues: { type: 'textarea', label: 'Captions', value: 'SIGNAL FOUND\nRECEIVING\nWELCOME' },
      style: {
        type: 'select',
        label: 'Entrance',
        value: 'type',
        options: { cut: 'Cut', fade: 'Fade', type: 'Typewriter', decode: 'Scramble', slide: 'Slide up' },
      },
      color: { type: 'color', label: 'Ink', value: '#f8da97' },
      size: { label: 'Size (px)', min: 8, max: 420, step: 1, value: 74 },
      x: { label: 'Default X', min: 0, max: 1920, step: 1, value: 960 },
      y: { label: 'Default Y', min: 0, max: 1080, step: 1, value: 540 },
      speed: { label: 'Entrance (s)', min: 0.01, max: 10, value: 0.4, step: 0.01 },
    },
    build(o, duration, fps) {
      const root = DK.layer('group', 'Caption cues', { x: 960, y: 540, w: 1920, h: 1080, end: duration });
      const { cues, style, color, size, x, y, speed } = o;
      root.cueSheet = { version: 1, duration, fps, cues, style, color, size, x, y, speed };
      const rows = o.cues
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean);
      if (!rows.length || rows.length > 200) throw Error('Enter between 1 and 200 captions.');
      const layers = [root];
      for (const [i, row] of rows.entries()) {
        let start = (i * duration) / rows.length,
          end = ((i + 1) * duration) / rows.length,
          x = o.x,
          y = o.y,
          text = row,
          color = o.color,
          size = o.size;
        const split = row.indexOf('|');
        if (split >= 0) {
          const fields = row.slice(0, split).trim().split(/\s+/);
          if (/^#[\da-f]{6}$/i.test(fields.at(-1))) color = fields.pop();
          const timing = fields.map(Number);
          text = row.slice(split + 1).trim();
          if (![2, 4, 5, 6].includes(timing.length) || timing.some((v) => !Number.isFinite(v)))
            throw Error('Line ' + (i + 1) + ' needs start and end seconds, then optional X Y, size and ink.');
          [start, end, x = o.x, y = o.y, size = o.size] = timing;
          if (timing.length === 6) {
            const [, , , , w, h] = timing;
            if (text.toLowerCase() !== 'box' || w <= 0 || h <= 0 || start < 0 || end <= start || end > duration + 1e-6)
              throw Error('Line ' + (i + 1) + ' needs valid times, X Y, positive width and height, and | box.');
            layers.push(
              DK.layer('rect', 'Panel ' + (i + 1), {
                parent: root.id,
                x: x - 960,
                y: y - 540,
                w,
                h,
                color,
                start,
                end: Math.min(end, duration),
              })
            );
            continue;
          }
          if (size < 1 || size > 5000) throw Error('Line ' + (i + 1) + ' needs a positive font size up to 5000.');
        }
        text = text.replaceAll('\\n', '\n');
        if (!text || start < 0 || end <= start || end > duration + 1e-6)
          throw Error('Line ' + (i + 1) + ' needs text and a time range inside the clip.');
        const lines = text.split('\n'),
          cols = Math.max(
            ...lines.map((line) => Array.from(line).reduce((n, c) => n + (c.codePointAt(0) > 127 ? 1 : 0.6), 0))
          );
        const fontSize = Math.max(1, Math.min(size, 1830 / Math.max(1, cols), 1000 / (1.15 * lines.length)));
        const l = DK.layer('text', text.slice(0, 50).replaceAll('\n', ' '), {
          parent: root.id,
          x: x - 960,
          y: y - 540,
          color,
          fontSize,
          text,
          start,
          end: Math.min(end, duration),
          w: Math.min(1920, Math.max(10, cols * fontSize + 12)),
          h: fontSize * 1.15 * lines.length,
        });
        const rise = Math.min((end - start) * 0.6, o.speed);
        if (o.style === 'slide') {
          DK.put(l, 'y', start, l.y + fontSize * 0.55, 'out');
          DK.put(l, 'y', start + rise, l.y);
        }
        if (o.style === 'slide' || o.style === 'fade') {
          DK.put(l, 'opacity', start, 0, 'out');
          DK.put(l, 'opacity', start + rise, 1);
        }
        if (o.style === 'type' || o.style === 'decode') {
          const chars = Array.from(glyphs.segment(text), (g) => g.segment);
          const ticks = Math.min(chars.length, Math.floor((end - start) * fps) - 1, Math.ceil(rise * fps), 48);
          const symbols = 'A72K6X3?9@#';
          for (let j = 0; j < ticks; j++) {
            const visible = Math.floor((chars.length * j) / ticks);
            const caption =
              o.style === 'type'
                ? chars.slice(0, visible).join('')
                : chars
                    .map((c, k) => (k < visible || /\s/.test(c) ? c : symbols[(k * 7 + j * 13) % symbols.length]))
                    .join('');
            DK.put(l, 'text', start + (rise * j) / ticks, caption, 'hold');
          }
          if (ticks > 0) DK.put(l, 'text', start + rise, text, 'hold');
        }
        layers.push(l);
      }
      // Local row numbers remain stable when the editor duplicates an entire group.
      for (let i = 1; i < layers.length; i++) layers[i].cueRow = i - 1;
      return layers;
    },
  });
})();
