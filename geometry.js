// Projected faces, perspective bays and engraved seals made from editable DisplayKit primitives.
(() => {
  'use strict';
  const { DK } = globalThis;
  const rad = Math.PI / 180;
  const number = (label, value, min, max, step = 1) => ({ label, value, min, max, step });
  const paint = (label, value) => ({ label, value, type: 'color' });
  const choice = (label, value, options) => ({ label, value, type: 'select', options });
  const cyan = '#69f3ec',
    pale = '#d8ffff',
    dark = '#081223';
  function shade(hex, amount) {
    return (
      '#' +
      [1, 3, 5]
        .map((i) =>
          Math.min(255, Math.round(parseInt(hex.slice(i, i + 2), 16) * amount))
            .toString(16)
            .padStart(2, '0')
        )
        .join('')
    );
  }

  function scene(name, width, height, duration, fps) {
    const layers = [];
    function add(p, type, name, x, y, w, h, color, extras) {
      const l = DK.layer(type, name, { parent: p?.id ?? null, end: duration, x, y, w, h, color, ...extras });
      layers.push(l);
      return l;
    }
    const group = (p, name, x, y, w, h, extras) => add(p, 'group', name, x, y, w, h, cyan, extras);
    const box = (p, name, x, y, w, h, color, rotation = 0) => add(p, 'rect', name, x, y, w, h, color, { rotation });
    const root = group(null, name, 960, 540, width, height);
    function line(p, name, x1, y1, x2, y2, weight, color) {
      const x = x2 - x1,
        y = y2 - y1;
      return box(
        p,
        name,
        (x1 + x2) / 2,
        (y1 + y2) / 2,
        Math.hypot(x, y) + weight / 2,
        weight,
        color,
        Math.atan2(y, x) / rad
      );
    }
    function track(l, p, fn, n = 1) {
      for (let i = 0; i <= n; i++) {
        const t = i === n ? duration : Math.min(duration, Math.round((i / n) * duration * fps) / fps);
        DK.put(l, p, t, DK.round(fn(i / n)), 'linear');
      }
      const keys = l.keys[p];
      l[p] = keys[0].v;
      if (keys.every((k) => k.v === l[p])) delete l.keys[p];
    }
    return { layers, root, add, group, box, line, track };
  }

  // Any projected rectangular plane is a rotation, an axis scale and a
  // second rotation. Factor its basis once so in-plane details stay editable.
  function plane(ctx, name, x, y, w, h, [a, c], [b, d]) {
    const sum = Math.atan2(c - b, a + d),
      dif = Math.atan2(c + b, a - d);
    const s = Math.hypot(a + d, c - b),
      t = Math.hypot(a - d, c + b);
    const outer = ctx.group(ctx.root, name, x, y, w, h, {
      rotation: (sum + dif) / 2 / rad,
      sx: (s + t) / 2,
      sy: (s - t) / 2,
    });
    return ctx.group(outer, 'Surface', 0, 0, w, h, { rotation: (sum - dif) / 2 / rad });
  }

  function block(o, duration, fps) {
    const { width: w, depth: d, height: h, base, accent, style, edge, floors } = o;
    const c = Math.cos(o.angle * rad),
      s = Math.sin(o.angle * rad);
    const tilt = Math.sin(o.elevation * rad),
      height = Math.cos(o.elevation * rad);
    const u = [c, s * tilt],
      v = [-s, c * tilt],
      down = [0, height];
    const ctx = scene(
      floors ? 'Building' : 'Isometric block',
      w * c + d * s + edge,
      h * height + (w * s + d * c) * tilt + edge,
      duration,
      fps
    );
    const { layers, root, box, line } = ctx;
    const wire = style === 'wire';
    function surface(name, x, y, w, h, across, vertical, light) {
      const face = plane(ctx, name, x, y, w, h, across, vertical);
      if (!wire) box(face, 'Panel', 0, 0, w, h, shade(base, style === 'flat' ? 1 : light));
      return face;
    }
    if (wire) {
      const backX = (-w * c + d * s) / 2,
        backY = (-(w * s + d * c) * tilt) / 2;
      const a = backY + (h * height) / 2;
      for (const [dx, dy] of [
        [0, -h * height],
        [w * c, w * s * tilt],
        [-d * s, d * c * tilt],
      ])
        line(root, 'Hidden edge', backX, a, backX + dx, a + dy, edge, accent).opacity = 0.34;
    }
    const roof = surface('Roof', 0, (-h * height) / 2, w, d, u, v, 1.32);
    const front = surface('Left wall', (-d * s) / 2, (d * c * tilt) / 2, w, h, u, down, 0.89);
    const side = surface('Right wall', (w * c) / 2, (w * s * tilt) / 2, d, h, v, down, 0.55);
    if (floors) {
      for (const [face, length] of [
        [front, w],
        [side, d],
      ]) {
        const row = h / floors;
        const columns = Math.min(9, Math.max(2, Math.round(length / 50)));
        const bay = length / columns;
        for (let i = 0; i < floors; i++) {
          const y = (i + 0.5) * row - h / 2;
          box(face, 'Sill', 0, y + row * 0.32, length, row * 0.06, wire ? accent : shade(base, 0.34));
          for (let j = 0; j < columns; j++) {
            const x = bay * (j + 0.5) - length / 2;
            const on = (i * 7 + j * 5 + (face === side ? 4 : 0)) % 11 < o.lights;
            box(
              face,
              'Window',
              x,
              y,
              bay * 0.61,
              row * 0.48,
              on ? accent : wire ? shade(accent, 0.35) : shade(base, 0.24)
            );
          }
        }
      }
      box(roof, 'Service pad', 0, 0, w * 0.72, d * 0.74, wire ? shade(accent, 0.3) : shade(base, 0.8));
      for (let i = -2; i <= 2; i++)
        box(roof, 'Vent', 0, d * i * 0.13, w * 0.57, d * 0.065, wire ? accent : shade(base, 0.48));
    }
    // Draw the common edges once, at uniform screen thickness.
    const x = (w * c + d * s) / 2,
      y = ((w * s + d * c) * tilt) / 2;
    const dx = (w * c - d * s) / 2,
      dy = ((w * s - d * c) * tilt) / 2,
      z = (h * height) / 2;
    const rim = [
      [dx, y],
      [-x, -dy],
      [-dx, -y],
      [x, dy],
    ];
    for (let i = 0; i < 4; i++) {
      const [a, b] = rim[i],
        [r, q] = rim[(i + 1) % 4];
      line(root, 'Roof edge', a, b - z, r, q - z, edge, accent);
      if (i !== 2) line(root, 'Corner', a, b - z, a, b + z, edge, accent);
      if (i === 0 || i === 3) line(root, 'Footing', a, b + z, r, q + z, edge, accent);
    }
    return layers;
  }

  function room({ width, height, bays, travel, vanishX, vanishY, style, accent, base }, duration, fps) {
    const { root, layers, add, group, box, line, track } = scene('Perspective room', width, height, duration, fps);
    const view = add(root, 'clip', 'Viewport', 0, 0, width, height, accent);
    const x = width / 2,
      y = height / 2,
      vx = (vanishX * width) / 100,
      vy = (vanishY * height) / 100;
    const wire = style === 'wire';
    const x0 = -x - vx,
      x1 = x - vx,
      y0 = -y - vy,
      y1 = y - vy;
    const distance = bays * 0.34,
      push = (distance * travel) / 100;
    function project(name, depth) {
      const layer = group(view, name, vx, vy, width, height);
      // Translation along the optical axis. Retire each bay as soon as
      // its projected rectangle has entirely cleared the clipping boundary.
      for (const prop of ['sx', 'sy']) track(layer, prop, (u) => 1 / Math.max(0.76, 1 + depth - push * u), 12);
      return layer;
    }
    if (!wire) {
      box(view, 'Side walls', 0, 0, width, height, shade(base, 0.54));
      // Divide each taper at the vanishing point. A rotated panel clipped
      // to each half yields an exact triangular plane without raster steps.
      for (const side of [-1, 1]) {
        const dy = side * y - vy;
        for (const s of [-1, 1]) {
          const dx = s * x - vx,
            len = Math.hypot(dx, dy);
          const mask = add(
            view,
            'clip',
            side < 0 ? 'Ceiling' : 'Floor',
            vx + dx / 2,
            vy + dy / 2,
            Math.abs(dx) + 1,
            Math.abs(dy),
            base
          );
          box(
            mask,
            'Surface',
            -dy * s * side,
            dx * s * side,
            len + 2,
            2 * len,
            shade(base, side < 0 ? 0.69 : 0.96),
            Math.atan2(dy, dx) / rad
          );
        }
      }
    }
    for (const s of [-1, 1]) {
      for (let j = 0; j <= 6; j++) {
        const edge = x * (j / 3 - 1);
        line(view, 'Perspective guide', vx, vy, edge, y * s, j === 0 || j === 6 ? 5 : 2, accent).opacity =
          j === 0 || j === 6 ? 0.95 : 0.34;
      }
      for (const t of [-0.5, 0.1, 0.55]) line(view, 'Conduit', vx, vy, s * x, t * y, 4, accent).opacity = 0.52;
    }
    const back = project('Back wall', distance);
    box(back, 'End wall', -vx, -vy, width, height, wire ? dark : base);
    const hatch = group(back, 'Portal', -vx, -vy + height * 0.1, width * 0.36, height * 0.8);
    box(hatch, 'Recess', 0, 0, width * 0.36, height * 0.8, dark);
    for (const s of [-1, 1]) {
      box(hatch, 'Leaf', s * width * 0.08, 0, width * 0.153, height * 0.73, wire ? dark : shade(base, 0.55));
      box(hatch, 'Light', s * width * 0.16, 0, 7, height * 0.72, accent);
    }
    box(hatch, 'Header', 0, -height * 0.37, width * 0.32, 7, accent);
    box(hatch, 'Seam', 0, 0, 4, height * 0.7, accent);
    for (let i = bays; i >= 0; i--) {
      const post = project('Bay ' + (i + 1), i * 0.34);
      for (const x of [x0, x1]) {
        box(post, 'Column', x, -vy, wire ? 4 : 24, height, wire ? accent : dark);
        box(post, 'Wall strip', x, -vy, 5, height * 0.78, accent);
      }
      for (const y of [y0, y1]) box(post, 'Beam', -vx, y, width, wire ? 4 : 13, wire ? accent : dark);
      if (!wire) {
        box(post, 'Light panel', -vx, y0, width * 0.32, 18, accent);
        box(post, 'Diffuser', -vx, y0, width * 0.28, 7, pale);
        for (const s of [-1, 1]) box(post, 'Guide light', -vx + s * width * 0.31, y1, width * 0.1, 6, accent);
      }
    }
    return layers;
  }

  function seal({ count, motif, base, accent, caption, turn }, duration, fps) {
    const { layers, root, group, add, box, line, track } = scene('Radial seal', 720, 720, duration, fps);
    const disc = (p, name, x, y, d, color) => add(p, 'ellipse', name, x, y, d, d, color);
    const ring = (p, name, d, thickness, color) => add(p, 'ring', name, 0, 0, d, d, color, { thickness });
    const point = (a, r) => [r * Math.sin(a * rad), -r * Math.cos(a * rad)];
    disc(root, 'Medallion', 0, 0, 682, base);
    ring(root, 'Outer lip', 676, 12, accent);
    ring(root, 'Bead', 650, 3, accent);
    ring(root, 'Lettering track', 522, 3, accent);
    const dial = group(root, 'Index ring', 0, 0, 506, 506);
    track(dial, 'rotation', (u) => u * turn);
    for (let i = 0; i < count * 4; i++) {
      const a = (i * 90) / count,
        major = i % 4 === 0;
      box(dial, 'Index', ...point(a, major ? 223 : 236), major ? 12 : 5, major ? 48 : 18, accent, a);
    }
    const letters = Array.from(caption.trim());
    for (const s of [-1, 1]) {
      for (let i = 0; i < letters.length; i++) {
        if (letters[i] === ' ') continue;
        const angle = (i - (letters.length - 1) / 2) * Math.min(12, 133 / letters.length);
        const [x, y] = point(angle, 292);
        add(root, 'text', 'Letter', x, s * y, 65, 62, accent, {
          rotation: s * angle,
          text: letters[i],
          fontSize: Math.min(43, 632 / letters.length),
        });
      }
      box(root, 'Jewel', s * 292, 0, 31, 31, accent, 45);
      disc(root, 'Inset', s * 292, 0, 12, base);
    }
    const star = group(root, 'Emblem', 0, 0, 398, 398);
    ring(star, 'Inner lip', 386, 5, accent);
    if (motif === 'orbit') {
      for (let i = 0; i < 3; i++)
        add(star, 'ring', 'Orbit', 0, 0, 324, 129, accent, { rotation: 60 * i + 15, thickness: 13 });
      disc(star, 'Nucleus', 0, 0, 68, accent);
    } else {
      for (let i = 0; i < count; i++) {
        const a = (360 * i) / count;
        const [x, y] = point(a, 165);
        for (const s of [-1, 1]) {
          const [u, v] = point(a + (s * 180) / count, motif === 'star' ? 73 : 126);
          line(star, 'Ray', x, y, u, v, 10, accent);
          if (motif === 'crown') line(star, 'Inlay', x * 0.68, y * 0.68, u * 0.68, v * 0.68, 6, accent);
        }
      }
      ring(star, 'Eye', 92, 10, accent);
      box(star, 'Gem', 0, 0, 29, 29, accent, 45);
    }
    return layers;
  }

  const angles = { angle: number('Yaw (°)', 45, 5, 85), elevation: number('Elevation (°)', 35, 5, 85) };
  const finish = {
    style: choice('Sides', 'shade', { shade: 'Shaded', flat: 'Solid', wire: 'Wireframe' }),
    base: paint('Surface', '#3b6193'),
    accent: paint('Outline', cyan),
    edge: number('Stroke (px)', 4, 1, 18),
  };
  const sizes = {
    width: number('Width', 390, 45, 1200),
    depth: number('Depth', 390, 45, 1200),
    height: number('Height', 390, 45, 1200),
  };
  function register(name, description, fields, build) {
    DK.rigs.push({ category: 'Geometry', name, description, fields, build });
  }
  register(
    'Isometric block',
    'Set three dimensions and the view angle. Each projected face has an editable surface group.',
    { ...sizes, ...angles, ...finish },
    block
  );
  register(
    'Building',
    'Add an office tower with editable windows, sills and a rooftop vent.',
    {
      ...sizes,
      depth: number('Depth', 265, 80, 1200),
      height: number('Height', 516, 100, 1400),
      floors: number('Floors', 7, 1, 16),
      lights: number('Lit bays / 11', 6, 0, 11),
      ...angles,
      ...finish,
      accent: paint('Lights', '#ffcd82'),
    },
    block
  );
  register(
    'Perspective room',
    'Move forward through a room. Shift the vanishing point or set travel to zero for a static room.',
    {
      width: number('Width', 1440, 320, 1920),
      height: number('Height', 810, 180, 1080),
      bays: number('Bays', 6, 1, 14),
      travel: number('Travel (%)', 56, 0, 88),
      vanishX: number('Horizon X (%)', 8, -30, 30),
      vanishY: number('Horizon Y (%)', -6, -30, 30),
      style: choice('Walls', 'shade', { shade: 'Solid', wire: 'Wireframe' }),
      base: paint('Surface', '#243552'),
      accent: paint('Lights', cyan),
    },
    room
  );
  register(
    'Radial seal',
    'Engrave a title on both arcs. Choose an emblem and control the index ring independently.',
    {
      caption: { label: 'Inscription', type: 'text', value: 'ORBITAL SURVEY', maxLength: 28 },
      motif: choice('Emblem', 'crown', { crown: 'Crown', star: 'Star', orbit: 'Orbit' }),
      count: number('Divisions', 8, 4, 16),
      turn: number('Rotation (°)', 90, -720, 720),
      base: paint('Ground', '#172738'),
      accent: paint('Ink', '#ffd88e'),
    },
    seal
  );
})();
