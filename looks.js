// A look is a non-destructive property on the project or a single layer (including a group).
// Character effects sample local space so the group's camera motion stays as affine keyframes.
(() => {
  'use strict';
  const { DK } = globalThis;
  const dither = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  const alphabets = {
    terminal: ' .,:;i+oxX%#@',
    binary: ' 01',
    numbers: ' 1756432098',
    code: ' .:/+*=$#',
    bars: ' .-=+I#',
    fine: ' .:-=+*#%@',
  };
  DK.alphabets = alphabets;
  DK.shading = {
    luma: 'Brightness',
    ordered: 'Ordered dither',
    diffusion: 'Floyd–Steinberg',
    edge: 'Edge emphasis',
    scatter: 'Variable density',
  };
  const palettes = {
    tint: ['#070b13', null],
    frost: ['#050b20', '#225185', '#64f6f2', '#efffff'],
    thermal: ['#111030', '#7a217d', '#fc5434', '#ffcb3a', '#ffffea'],
    print: ['#1e1719', '#62565b', '#d3bd9d', '#fff7db'],
    noir: ['#050505', '#ffffff'],
    negative: [],
  };
  DK.looks = {
    ascii: 'Cyber text',
    matrix: 'Binary',
    dots: 'Dot screen',
    mosaic: 'Block print',
    hatch: 'Engraving',
    contour: 'Edge trace',
    blueprint: 'Blueprint',
    neon: 'Neon tubing',
    tint: 'Duotone',
    frost: 'Glacier',
    thermal: 'Thermal',
    print: 'Newsprint',
    noir: 'Monochrome',
    negative: 'Negative',
  };
  if (typeof document !== 'undefined')
    DK.canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
  const validInt = (x, min, max) => x === undefined || (Number.isInteger(x) && x >= min && x <= max);
  DK.validLook = (l) =>
    l &&
    typeof l.mode === 'string' &&
    Object.hasOwn(DK.looks, l.mode) &&
    validInt(l.columns, 12, 220) &&
    validInt(l.rate, 1, 30) &&
    validInt(l.gain, 10, 400) &&
    (l.stroke === undefined || (Number.isFinite(l.stroke) && l.stroke >= 0.25 && l.stroke <= 16)) &&
    (l.sheet === undefined || ['full', 'grid', 'plain'].includes(l.sheet)) &&
    (l.ink === undefined || (typeof l.ink === 'string' && /^#[a-f\d]{6}$/i.test(l.ink))) &&
    (l.shading === undefined || (typeof l.shading === 'string' && Object.hasOwn(DK.shading, l.shading))) &&
    (l.ramp === undefined || (typeof l.ramp === 'string' && /^[ -~]{1,96}$/.test(l.ramp) && l.ramp.trim().length > 0));
  DK.lookDefaults = (mode) => ({
    shading: mode === 'matrix' ? 'scatter' : 'edge',
    ink:
      {
        blueprint: '#e1faff',
        contour: '#e3f2fa',
        neon: '#47fbff',
        matrix: '#73ffbc',
        dots: '#ff7f67',
        mosaic: '#ffc156',
        hatch: '#fbe9c7',
      }[mode] || '#ffcc7b',
    columns: 144,
    rate: 10,
    gain: 120,
    stroke: 2.8,
    sheet: 'full',
  });
  const settings = (look) => ({ ...DK.lookDefaults(look.mode), ...look });
  const channel = (s, i) => parseInt(s.slice(1 + i * 2, 3 + i * 2), 16);
  const lum = (r, g, b) => (r * 0.25 + g * 0.65 + b * 0.1) / 255;
  function recolor(color, { mode, ink, gain }) {
    const bands = palettes[mode],
      rgb = [0, 1, 2].map((i) => channel(color, i));
    const p = DK.clamp(((lum(...rgb) - 0.5) * gain) / 100 + 0.5, 0, 1) * (bands.length - 1);
    return (
      '#' +
      rgb
        .map((c, i) => {
          const a = channel(bands[Math.floor(p)] || ink, i),
            b = channel(bands[Math.ceil(p)] || ink, i);
          const v = mode === 'negative' ? 255 - c : Math.round(a + (b - a) * (p - Math.floor(p)));
          return v.toString(16).padStart(2, '0');
        })
        .join('')
    );
  }
  function grid(ctx, tree, doc, t, root, o, cols, rows) {
    const w = cols * 3,
      h = rows * 5;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.scale(w / root.w, h / root.h);
    ctx.translate(root.w / 2, root.h / 2);
    DK.draw(ctx, tree, doc, t);
    const pixels = ctx.getImageData(0, 0, w, h).data;
    const light = new Float32Array(rows * cols);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const v = (Math.max(0, (lum(pixels[i], pixels[i + 1], pixels[i + 2]) - 0.08) * 1.15) * pixels[i + 3]) / 255;
        light[Math.floor(y / 5) * cols + Math.floor(x / 3)] += v / 15;
      }
    // Preserve the supplied order and repetitions. Blanks represent unlit cells.
    const ramp = o.ramp || (o.mode === 'matrix' ? alphabets.binary : alphabets.terminal);
    const tones = ramp.startsWith(' ') ? ramp : ' ' + ramp;
    const symbols = tones.replaceAll(' ', '');
    const levels = tones.length - 1;
    const errors = new Float32Array(light.length);
    const out = [];
    for (let y = 0; y < rows; y++) {
      let line = '';
      for (let x = 0; x < cols; x++) {
        const i = y * cols + x;
        let v = (light[i] * o.gain) / 100;
        const threshold = (dither[(x % 4) + 4 * (y % 4)] + 0.5) / 16;
        switch (o.shading) {
          case 'edge': {
            const at = (j) => light[j] ?? 0;
            const dx = (x + 1 < cols ? at(i + 1) : 0) - (x ? at(i - 1) : 0);
            const dy = at(i + cols) - at(i - cols);
            v = 0.62 * v + Math.hypot(dx, dy) * 1.3;
            break;
          }
          case 'ordered':
            v += (threshold - 0.5) / levels;
            break;
          case 'diffusion':
            v += errors[i];
            break;
          case 'scatter': {
            // Fixed spatial hash. A still frame doesn't incur any animated text updates.
            const seed = Math.imul(i ^ 0x7eb9, 0x85ebca6b) >>> 0;
            line += v >= threshold ? symbols[Math.floor((seed / 4294967296) * symbols.length)] : ' ';
            continue;
          }
        }
        const index = Math.round(DK.clamp(v, 0, 1) * levels);
        line += tones[index];
        if (o.shading === 'diffusion') {
          const e = (DK.clamp(v, 0, 1) - index / levels) / 16;
          if (x + 1 < cols) errors[i + 1] += 7 * e;
          if (y + 1 < rows) {
            if (x) errors[i + cols - 1] += 3 * e;
            errors[i + cols] += 5 * e;
            if (x + 1 < cols) errors[i + cols + 1] += e;
          }
        }
      }
      // Center alignment lets us discard symmetric blank margins on each scanline.
      const margin = Math.min(line.length - line.trimStart().length, line.length - line.trimEnd().length);
      out.push(margin >= line.length / 2 ? ' ' : line.slice(margin, line.length - margin));
    }
    return out;
  }
  function filter(doc, tree, time) {
    const live = time !== undefined;
    let textSize = 0;
    function visit(layer, time) {
      const descendants = (t) => tree.children(layer.id).flatMap((child) => visit(child, t));
      if (!layer.look) return [layer, ...descendants(time)];
      const { look, ...plain } = layer;
      const o = settings(look);
      if (['blueprint', 'neon', 'contour', 'mosaic', 'hatch', 'dots'].includes(o.mode)) {
        // Each surface gets one material. Preserve explicitly styled children as independent subtrees.
        const overrides = new Map();
        function collect(node) {
          if (node.look) {
            overrides.set(node.id, visit(node, time));
            return [{ ...node, type: 'group' }];
          }
          return [node, ...tree.children(node.id).flatMap(collect)];
        }
        const draw = ['mosaic', 'hatch', 'dots'].includes(o.mode) ? DK.printLook : DK.draft;
        return draw(plain, tree.children(layer.id).flatMap(collect), o).flatMap((l) => overrides.get(l.id) ?? [l]);
      }
      if (Object.hasOwn(palettes, o.mode)) {
        return [plain, ...descendants(time)].map((l) => {
          const keys = { ...l.keys };
          if (keys.color) keys.color = keys.color.map((k) => ({ ...k, v: recolor(k.v, o) }));
          return { ...l, color: recolor(l.color, o), keys };
        });
      }
      const root = { ...plain, type: 'group', keys: { ...plain.keys }, text: '' };
      for (const p of ['text', 'color']) delete root.keys[p];
      const { start, end, w, h } = root;
      if (root.hidden || start > doc.duration || (live && (time < start || (time >= end && end < doc.duration))))
        return [root];
      const source = { ...plain, x: 0, y: 0, parent: null, sx: 1, sy: 1, rotation: 0, opacity: 1, keys: {} };
      for (const p of ['text', 'color']) if (plain.keys[p]) source.keys[p] = plain.keys[p];
      const hz = Math.min(o.rate, doc.fps);
      const stop = Math.min(end, doc.duration);
      const frameIndex = (t) => Math.max(0, Math.floor((t - start) * hz + 1e-7));
      const at = live ? frameIndex(Math.min(time, stop)) : 0;
      // Nested character filters must see the parent's sample time, including when seeking.
      const children = descendants(live ? Math.min(stop, start + at / hz) : undefined);
      const local = DK.tree({ layers: [source, ...children] });
      const cols = o.columns,
        rows = DK.clamp(Math.round(((cols * h) / w) * 0.48), 1, 120);
      const ctx = DK.canvas(cols * 3, rows * 5).getContext('2d', { willReadFrequently: true });
      const stride = Math.floor(3999 / (cols + 1));
      const bands = [];
      const pitch = h / rows;
      const fontSize = Math.max(1, Math.min(100, pitch / 1.15));
      for (let y = 0; y < rows; y += stride) {
        const n = Math.min(stride, rows - y);
        bands.push(
          DK.layer('text', 'Glyphs ' + (y + 1), {
            parent: root.id,
            y: -h / 2 + (y + n / 2) * pitch,
            w: cols * fontSize * 0.64,
            h: fontSize * n * 1.15,
            fontSize,
            sx: w / cols / fontSize / 0.55,
            sy: pitch / fontSize / 1.15,
            color: o.ink,
            start,
            end,
          })
        );
      }
      const moving =
        Object.keys(source.keys).length ||
        children.some((l) => l.start > start || l.end < stop || Object.keys(l.keys).length);
      const last = live || !moving ? at : frameIndex(stop);
      if (last - at > 6000) throw Error('Limit the filter to a shorter group or lower its rate below 6,000 samples.');
      for (let frame = at; frame <= last; frame++) {
        const t = Math.min(stop, start + frame / hz);
        const lines = grid(ctx, local, doc, t, root, o, cols, rows);
        for (let i = 0; i < bands.length; i++) {
          const l = bands[i],
            s = lines.slice(i * stride, (i + 1) * stride).join('\n');
          if (frame === at) l.text = s;
          else if (s !== (l.keys.text?.at(-1)?.v ?? l.text)) {
            if (!l.keys.text) DK.put(l, 'text', start, l.text, 'hold');
            DK.put(l, 'text', t, s, 'hold');
            textSize += s.length;
            if (textSize > 7000000)
              throw Error('Reduce character columns or sample rate before exporting this sequence.');
          }
        }
      }
      return [root, ...bands.filter((l) => l.text.trim() || l.keys.text)];
    }
    let layers;
    if (doc.look) {
      const page = DK.layer('group', 'Render style', {
        look: doc.look,
        x: 960,
        y: 540,
        w: 1920,
        h: 1080,
        end: doc.duration,
      });
      const stage = DK.layer('group', 'Artwork', {
        parent: page.id,
        x: -960,
        y: -540,
        w: 1920,
        h: 1080,
        end: doc.duration,
      });
      tree = DK.tree({ layers: [page, stage, ...doc.layers.map((l) => (l.parent ? l : { ...l, parent: stage.id }))] });
      layers = visit(page, time);
    } else layers = tree.children().flatMap((child) => visit(child, time));
    if (layers.length > 10000)
      throw Error('Render style exceeds 10,000 layers. Use a smaller selection or a character filter.');
    const { look, ...output } = doc;
    return { ...output, layers };
  }
  const styled = (d) => d.look || d.layers?.some((l) => l.look);
  DK.frameTree = (doc, tree, t) => (styled(doc) ? DK.tree(filter(doc, tree, t)) : tree);
  DK.bake = (doc) => (styled(doc) ? DK.validate(filter(doc, DK.tree(doc))) : doc);
})();
