// Motion modifiers wrap existing layers. The generated tracks can be edited independently.
(() => {
  const { DK } = globalThis;
  const { put, round, clamp } = DK;
  const field = (label, value, min, max, step = 1) => ({ label, value, min, max, step });
  const intensity = field('Strength (%)', 100, 1, 300);
  const seed = field('Seed', 17, 0, 65535);
  const angle = field('Direction (°)', 0, -360, 360);
  const cycles = field('Cycles', 2, 1, 16);
  const rad = Math.PI / 180;
  const random = (seed) => () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const smooth = (t) => t * t * (3 - 2 * t);
  const { sin, cos, exp, PI } = Math,
    turn = 2 * PI;
  function modifier(name, description, fields, generate, category = 'Camera') {
    DK.rigs.push({
      name,
      description,
      category,
      fields,
      modifier: true,
      build(o, d, fps) {
        const root = DK.layer('group', name, { x: 960, y: 540, w: 1920, h: 1080, end: d });
        const sample = (rate, fn) => {
          const n = Math.max(1, Math.min(900, Math.round(d * Math.min(fps, rate))));
          for (let i = 0; i <= n; i++) {
            const t = i / n,
              s = i === n ? d : Math.round(t * d * fps) / fps;
            const pose = fn(t, s);
            for (const [p, v] of Object.entries(pose)) {
              const offset = p === 'x' ? 960 : p === 'y' ? 540 : 0;
              put(root, p, Math.min(d, s), round(v + offset), 'linear');
            }
          }
        };
        generate(o, sample, root, d, fps);
        return [root];
      },
    });
  }
  for (const [name, description, freq, amp, roll, env] of [
    [
      'Impact shake',
      'A sharp hit followed by diminishing recoil.',
      22,
      48,
      2.8,
      (t) => exp(-6 * t) * Math.min(1, t * 48),
    ],
    ['Handheld', 'Slow operator drift with small high-frequency corrections.', 5, 18, 1.7, (t) => sin(PI * t)],
    ['Earthquake', 'Sustained lateral rumble with a soft lead-in.', 16, 38, 1.6, (t) => Math.min(1, 7 * t, 5 - 5 * t)],
    [
      'Aftershock',
      'Three decreasing blasts separated by a moment of stillness.',
      26,
      66,
      3.1,
      (t) => exp(-5 * ((t * 3) % 1)) * Math.min(1, t * 45) * (1 - t),
    ],
    [
      'Signal jolt',
      'Brief horizontal frame skips and a vertical tracking slip.',
      14,
      94,
      0,
      (t) => sin(PI * t) * Math.pow(Math.max(0, cos(4 * turn * t)), 4),
    ],
  ])
    modifier(
      name,
      description,
      { strength: intensity, frequency: field('Samples / sec', freq, 1, 60), seed },
      (o, sample, root) => {
        const rand = random(o.seed);
        sample(o.frequency, (t, s) => {
          const a = (env(t) * o.strength) / 100,
            n = () => rand() * 2 - 1;
          return {
            x: amp * a * (name === 'Handheld' ? sin(3 * s) + 0.18 * n() : n()),
            y: amp * a * (name === 'Handheld' ? cos(2 * s) + 0.16 * n() : n() * 0.66),
            rotation: roll * a * n(),
            sx: 1 + amp * 0.0017 * a,
            sy: 1 + amp * 0.0017 * a,
          };
        });
        if (name === 'Signal jolt') for (const keys of Object.values(root.keys)) for (const k of keys) k.e = 'hold';
      }
    );
  modifier(
    'Fly at camera',
    'Accelerate from the distance through the lens.',
    { angle, strength: intensity },
    (o, sample) => {
      sample(24, (t) => {
        const z = 1 / (4.5 - 4.35 * t),
          x = (z - 1) * o.strength * 0.94;
        return {
          x: x * cos(o.angle * rad),
          y: x * sin(o.angle * rad),
          sx: z,
          sy: z,
          opacity: clamp(Math.min(t * 7, (1 - t) * 9), 0, 1),
        };
      });
    }
  );
  modifier(
    'Dolly push',
    'A perspective push toward a fixed subject.',
    { amount: field('Travel (%)', 60, 1, 95), angle },
    (o, sample) => {
      sample(15, (t) => {
        const k = 1 / (1 - (o.amount / 100) * smooth(t));
        return { x: (1 - k) * 65 * cos(o.angle * rad), y: (1 - k) * 65 * sin(o.angle * rad), sx: k, sy: k };
      });
    }
  );
  modifier(
    'Orbit',
    'Loop across an elliptical orbit with distance-based scale.',
    { cycles, r: field('Radius (px)', 260, 1, 1200), angle },
    (o, sample) => {
      sample(25, (t) => {
        const a = t * turn * o.cycles,
          k = 1 / (1 + 0.45 * sin(a)),
          x = o.r * cos(a) * k,
          y = o.r * 0.38 * sin(a) * k;
        return {
          x: x * cos(o.angle * rad) - y * sin(o.angle * rad),
          y: x * sin(o.angle * rad) + y * cos(o.angle * rad),
          sx: k,
          sy: k,
        };
      });
    }
  );
  modifier(
    'Whip pan',
    'Sweep across the screen, settle, then exit.',
    { angle, travel: field('Travel (px)', 2050, 100, 4000, 10) },
    (o, sample) => {
      sample(24, (t) => {
        const u = Math.max(0, 1 - 4 * t),
          v = Math.max(0, 4 * t - 3),
          x = (v * v * v - u * u * u) * o.travel;
        return { x: x * cos(o.angle * rad), y: x * sin(o.angle * rad), rotation: (u - v) * 12 };
      });
    }
  );
  modifier(
    'Spin card',
    'Flip around a virtual vertical axis with foreshortening.',
    { cycles, tilt: field('Axis tilt (°)', 16, -90, 90) },
    (o, sample) => {
      sample(30, (t) => ({
        sx: cos(t * turn * o.cycles),
        sy: 1 + 0.1 * sin(t * turn * o.cycles),
        rotation: o.tilt * sin(t * turn * o.cycles),
      }));
    }
  );
  modifier('Spring pop', 'Bounce into view with a damped overshoot.', { cycles, strength: intensity }, (o, sample) => {
    sample(25, (t) => {
      const k = 1 - exp(-6 * t) * cos(turn * t * o.cycles) * (1 + ((o.strength - 100) / 100) * sin(t * PI));
      return { sx: k, sy: k };
    });
  });
  modifier('Float', 'Gentle seamless bob and roll.', { cycles, strength: intensity }, (o, sample) => {
    sample(15, (t) => ({
      y: sin(t * turn * o.cycles) * o.strength * 0.45,
      rotation: sin(t * turn * o.cycles) * o.strength * 0.05,
    }));
  });
  modifier(
    'Heartbeat',
    'A paired contraction and release at the chosen heart rate.',
    { bpm: field('BPM', 86, 30, 240), strength: intensity },
    (o, sample) => {
      sample(40, (t, s) => {
        const p = ((s * o.bpm) / 60) % 1,
          pulse = (x) => exp(-x * x * 480),
          k = 1 + o.strength * 0.0018 * (pulse(p - 0.08) + 0.65 * pulse(p - 0.3));
        return { sx: k, sy: k };
      });
    }
  );
  modifier(
    'Strobe',
    'Rhythmic hard cuts between full and reduced brightness.',
    { cycles, floor: field('Low opacity (%)', 14, 0, 100) },
    (o, sample, root, d) => {
      for (let i = 0; i <= o.cycles * 2; i++)
        put(root, 'opacity', (i * d) / (o.cycles * 2), i % 2 ? o.floor / 100 : 1, 'hold');
    }
  );
  const color = { type: 'color', label: 'Tint', value: '#83edff' };
  const count = field('Pieces', 40, 5, 140);
  for (const [name, style, description] of [
    ['Warp speed', 0, 'Stretched star trails sweep out from the vanishing point.'],
    ['Debris field', 1, 'Tumbling metal fragments fly past the camera.'],
    ['Light tunnel', 2, 'Stacked circular gates accelerate toward the viewer.'],
    ['Neon corridor', 3, 'Repeated light panels race past in perspective.'],
    ['Snowfall', 4, 'A slow cloud of windblown particles at varying depths.'],
    ['Vortex', 5, 'A spiral of fragments sweeps around and past the lens.'],
  ]) {
    DK.rigs.push({
      name,
      description,
      fields: { count, color, seed, cycles },
      category: 'Depth',
      build(o, d, fps) {
        const rand = random(o.seed),
          root = DK.layer('group', name, { x: 960, y: 540, w: 1920, h: 1080, end: d }),
          layers = [root];
        for (let i = 0; i < o.count; i++) {
          const a = rand() * turn,
            phase = i / o.count,
            r = style === 3 ? 540 : 110 + rand() * 530;
          const size = 4 + rand() * 13;
          const w = [size * 8, size * 3, 1100, 220, size, size * 2][style];
          const l = DK.layer(style === 2 ? 'ring' : style === 4 ? 'ellipse' : 'rect', name + ' ' + (i + 1), {
            w,
            h: style === 2 ? w : style === 0 ? 3 : size,
            thickness: 3,
            color: o.color,
            parent: root.id,
            end: d,
          });
          layers.push(l);
          function pose(t, u) {
            const k = 1 / (5 - 4.85 * u),
              theta = style === 5 ? a + u * turn : a;
            const x =
              style === 2
                ? 0
                : style === 3
                  ? (i % 2 ? -1 : 1) * r * k
                  : style === 4
                    ? 1100 * cos(a) + 160 * u
                    : r * cos(theta) * k;
            const y =
              style === 2
                ? 0
                : style === 3
                  ? (i % 4 < 2 ? -1 : 1) * 230 * k
                  : style === 4
                    ? -590 + 1180 * u
                    : r * sin(theta) * k;
            const scale = style === 4 ? 0.3 + r / 650 : k;
            const pose = {
              x,
              y,
              opacity: Math.min(1, u * 8, (1 - u) * 10) * (0.38 + (0.6 * (i % 5)) / 4),
              sx: scale,
              sy: scale,
            };
            if ([0, 1, 5].includes(style)) pose.rotation = theta / rad + (style === 1 ? u * 320 : 0);
            for (const [p, v] of Object.entries(pose)) put(l, p, t, round(v), 'linear');
          }
          const n = Math.min(600, Math.max(2, Math.ceil(d * fps)));
          const cycles = Math.min(o.cycles, Math.max(1, Math.floor(n / 5)));
          for (let j = 0; j <= n; j++) {
            const u = (phase + (cycles * j) / n) % 1;
            if (j === 0 || j === n || j % Math.max(1, Math.floor(n / (cycles * 20))) === 0 || u < 0.06 || u > 0.85)
              pose(j === n ? d : Math.min(d, Math.round(((d * j) / n) * fps) / fps), u);
          }
        }
        return layers;
      },
    });
  }
})();
