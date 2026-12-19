// Convert each face into a stroked silhouette in the face's own coordinates.
// The original transform drives the entire stroke, including nested perspective projections.
(() => {
  'use strict';
  const { DK } = globalThis;
  const tone = (s) =>
    [1, 3, 5].reduce((v, i, j) => v + ([0.24, 0.65, 0.11][j] * parseInt(s.slice(i, i + 2), 16)) / 255, 0);
  const mix = (a, b, t) =>
    '#' +
    [1, 3, 5]
      .map((i) =>
        Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t)
          .toString(16)
          .padStart(2, '0')
      )
      .join('');
  function draft(layer, children, o) {
    const paper = o.mode === 'blueprint';
    const neon = o.mode === 'neon';
    const ground = paper ? '#082867' : neon ? '#090625' : '#070c13';
    const ink = o.ink;
    const { w, h } = layer;
    const weight = o.stroke;
    const shape = (parent, type, name, x, y, w, h, color, extra) =>
      DK.layer(type, name, { parent: parent.id, x, y, w, h, color, start: parent.start, end: parent.end, ...extra });
    const rect = (p, ...args) => shape(p, 'rect', ...args);
    const big = DK.group(layer) && Math.min(w, h) > 340;
    function outline(l) {
      if (DK.group(l)) return [l];
      const { w, h, radius } = l;
      const v = tone(l.color);
      const edge = neon
        ? v > 0.62
          ? ink
          : v > 0.28
            ? '#c99aff'
            : '#f770df'
        : mix(paper ? '#62b5ff' : '#578498', ink, Math.min(1, 0.45 + v * 0.85));
      const fill = paper ? mix('#082a69', '#1056ac', Math.min(1, v * 1.5)) : neon ? mix(ground, '#312062', v) : ground;
      const keys = { ...l.keys };
      delete keys.color;
      if (l.type === 'text') return [{ ...l, color: ink, keys }];
      if (l.type === 'glow') return [{ ...l, type: 'ring', color: edge, keys, thickness: weight }];
      const d = Math.min(w, h);
      if (Math.max(w, h) <= 24) return [{ ...l, keys, color: edge }];
      const line = l.type === 'rect' && d <= Math.max(9, 3 * weight);
      if (!neon && (line || l.type === 'ring' || d < 3 * weight)) {
        if (l.type === 'ring') return [{ ...l, keys, color: edge, thickness: Math.min(l.thickness, weight * 1.5) }];
        if (line && Math.max(w, h) > d * 3) {
          const m = Math.min(d, weight * (v > 0.62 ? 1.4 : 0.96));
          return [{ ...l, w: w === d ? m : w, h: h === d ? m : h, keys, color: edge }];
        }
        return [{ ...l, keys, color: edge }];
      }
      const anchor = { ...l, type: 'group', keys };
      const result = [anchor];
      if (neon) {
        for (const r of [11, 5]) {
          result.push(
            shape(anchor, l.type === 'rect' ? 'rect' : 'ring', 'Light spill', 0, 0, w + r, h + r, edge, {
              opacity: r === 11 ? 0.065 : 0.19,
              radius: radius + r / 2,
              thickness: r + weight,
            })
          );
        }
      }
      if (l.type === 'ring' || line || d <= 3 * weight) {
        result.push(
          shape(anchor, l.type, 'Tube', 0, 0, w, h, edge, { radius, thickness: Math.min(l.thickness, weight * 1.4) })
        );
      } else {
        result.push(shape(anchor, l.type, 'Profile', 0, 0, w, h, edge, { radius }));
        result.push(
          shape(anchor, l.type, 'Surface', 0, 0, w - weight * 2, h - weight * 2, fill, {
            radius: Math.max(0, radius - weight),
          })
        );
      }
      return result;
    }
    const art = [...outline(layer), ...children.flatMap(outline)];
    if (!big) return art;
    const bg = rect(layer, 'Ground', 0, 0, w, h, ground);
    if (!paper || o.sheet === 'plain') return [layer, bg, ...art.slice(1)];
    // Standard drafting subdivisions, computed in local units. Dimension labels report actual design size.
    const marks = [];
    const measure = (x, y, width, height, opacity = 1, angle = 0, color = ink) =>
      marks.push(rect(layer, 'Rule', x, y, width, height, color, { opacity, rotation: angle }));
    const label = (x, y, text, size, angle = 0) =>
      marks.push(
        shape(layer, 'text', 'Dimension', x, y, Math.max(64, size * text.length * 0.65), size * 1.4, ink, {
          text,
          fontSize: size,
          rotation: angle,
        })
      );
    const size = Math.min(w / 16, h / 9);
    const step = Math.max(w, h) / 32;
    const border = size * 0.22;
    const hair = Math.max(0.6, size * 0.009);
    const long = w / 2 - border,
      high = h / 2 - border;
    for (const flip of [false, true]) {
      const a = flip ? h : w,
        b = flip ? w : h;
      for (let j = -Math.floor(a / 2 / step); j <= Math.floor(a / 2 / step); j++) {
        const v = j * step;
        const major = j % 4 === 0;
        const lw = major ? hair * 1.25 : hair * 0.8;
        measure(flip ? 0 : v, flip ? v : 0, flip ? b : lw, flip ? lw : b, major ? 0.175 : 0.078);
      }
    }
    if (o.sheet !== 'grid') {
      for (const sign of [-1, 1]) {
        measure(0, sign * high, long * 2, hair * 1.6, 0.9);
        measure(sign * long, 0, hair * 1.6, high * 2, 0.9);
        for (const other of [-1, 1]) {
          measure(long * sign, high * other, size * 0.28, hair * 2);
          measure(long * sign, high * other, hair * 2, size * 0.28);
          measure(
            (long - size * 0.1) * sign,
            (high - size * 0.1) * other,
            size * 0.22,
            hair * 2,
            1,
            -45 * sign * other
          );
        }
      }
      const span = Math.min(1.4 * size, w * 0.2),
        px = size * 0.16;
      for (const flip of [false, true]) {
        const x = flip ? -long : 0,
          y = flip ? 0 : -high;
        measure(x, y, flip ? px * 1.55 : span, flip ? span : px * 1.55, 1, 0, ground);
        label(x, y, (flip ? h : w).toFixed(1) + ' px', px, flip ? -90 : 0);
      }
      for (const side of [-1, 1]) {
        for (let i = 1; i <= 6; i++) {
          const x = (side * i * long) / 7;
          measure(x, high, hair * 1.6, border * 0.65, 0.9);
          measure(x, -high, hair * 1.6, border * 0.65, 0.9);
        }
      }
    }
    return [layer, bg, ...art.slice(1), ...marks];
  }
  DK.draft = draft;
})();
