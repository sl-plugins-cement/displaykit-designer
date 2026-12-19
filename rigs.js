// Rigs bake into ordinary editable layers. Neither playback nor the C# export needs a rig solver.
(() => {
  const { DK } = globalThis;
  const ink = '#060e1c',
    shadow = '#101e32',
    steel = '#304963',
    edge = '#6694ab';
  const cyan = '#40ecff',
    ice = '#ccfeff',
    amber = '#ff7938',
    warm = '#ffdfa7';
  const rad = Math.PI / 180;
  const field = (label, min, max, step, value) => ({ label, min, max, step, value });

  function rig(name, width, height, duration, fps) {
    const layers = [];
    function add(parent, type, name, x, y, w, h, color, props) {
      const node = DK.layer(type, name, {
        parent: parent?.id ?? null,
        x,
        y,
        w,
        h,
        color,
        start: 0,
        end: duration,
        ...props,
      });
      layers.push(node);
      return node;
    }
    const group = (parent, name, x, y, w, h, props) => add(parent, 'group', name, x, y, w, h, cyan, props);
    const box = (parent, name, x, y, w, h, color, props) => add(parent, 'rect', name, x, y, w, h, color, props);
    const disc = (parent, name, x, y, d, color, props) => add(parent, 'ellipse', name, x, y, d, d, color, props);
    const ring = (parent, name, d, thickness, color) => add(parent, 'ring', name, 0, 0, d, d, color, { thickness });
    const root = group(null, name, 960, 540, width, height);
    // Input is ordered normalized time. Several poses may fall on one frame in a short shot.
    function key(node, property, points) {
      const track = [];
      for (const [u, value, e = 'smooth'] of points) {
        const t = u >= 1 ? duration : Math.min(duration, Math.round(u * duration * fps) / fps);
        const v = Math.round(value * 10000) / 10000;
        if (track.length && track.at(-1).t === t) track.pop();
        track.push({ t, v, e });
      }
      node[property] = track[0].v;
      if (track.some((k) => k.v !== track[0].v)) node.keys[property] = track;
    }
    return { root, layers, add, group, box, disc, ring, key };
  }

  function gyroscope({ count, tilt, turns }, duration, fps) {
    const { root, layers, add, group, box, disc, ring, key } = rig('Gyroscope', 690, 690, duration, fps);
    add(root, 'glow', 'Corona', 0, 0, 670, 670, '#1276b8', { opacity: 0.65 });
    // Split at the equator after the wheel spins. Compress the entire axis to
    // project its tilt, with a back half below the emitter and a front half above.
    function half(i, near) {
      const d = 590 - i * 125;
      const span = d + 44;
      const color = i === 1 ? amber : cyan;
      const sign = i === 1 ? -1 : 1;
      const axis = group(root, 'Ring ' + (i + 1) + (near ? ' · front' : ' · back'), 0, 0, span, span);
      const a = (i * 180) / count - 30;
      key(axis, 'rotation', [
        [0, a, 'linear'],
        [1, a + sign * 360],
      ]);
      const projection = [];
      for (let n = 0; n <= 8; n++) {
        const angle = tilt + 12 * Math.sin((n * Math.PI) / 4 + i * 2);
        projection.push([n / 8, Math.cos(angle * rad), 'linear']);
      }
      key(axis, 'sy', projection);
      const y = ((near ? 1 : -1) * span) / 4;
      const clip = add(axis, 'clip', 'Equator', 0, y, span, span / 2 + 1, cyan);
      const wheel = group(clip, 'Rotor', 0, -y, span, span);
      key(wheel, 'rotation', [
        [0, 0, 'linear'],
        [1, turns * sign * 360],
      ]);
      ring(wheel, 'Casing', d + 6, 28, ink);
      ring(wheel, 'Steel', d, 22, near ? edge : steel);
      ring(wheel, 'Groove', d - 4, 18, shadow);
      ring(wheel, 'Induction strip', d - 12, 5, color);
      for (let j = 0; j < 8; j++) {
        const x = Math.sin((j * Math.PI) / 4) * (d / 2 - 10);
        const y = -Math.cos((j * Math.PI) / 4) * (d / 2 - 10);
        box(wheel, 'Coupling', x, y, 34, 33, near ? steel : shadow, { radius: 5, rotation: j * 45 });
        disc(wheel, 'Pilot', x, y, 12, j % 2 ? color : ice);
      }
    }
    for (let i = 0; i < count; i++) half(i, false);
    const core = group(root, 'Emitter', 0, 0, 450, 450);
    add(core, 'glow', 'Bloom', 0, 0, 450, 450, cyan);
    ring(core, 'Field', 225, 4, ice);
    disc(core, 'Plasma', 0, 0, 184, '#1284ac');
    add(core, 'glow', 'Hot centre', 0, 0, 212, 212, ice);
    disc(core, 'Arc', 0, 0, 73, '#ffffff');
    for (const p of ['sx', 'sy'])
      key(core, p, [
        [0, 0.95],
        [0.25, 1.1],
        [0.5, 0.95],
        [0.75, 1.1],
        [1, 0.95],
      ]);
    for (let i = count - 1; i >= 0; i--) half(i, true);
    return layers;
  }

  function sparks({ count, direction, spread, gravity }, duration, fps) {
    const { root, layers, add, box, key } = rig('Sparks', 800, 700, duration, fps);
    // Fixed sequence so changing one parameter never randomizes the other settings.
    let seed = 2179;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const flash = add(root, 'glow', 'Arc flash', 0, 0, 310, 260, amber);
    key(flash, 'opacity', [
      [0, 0.7],
      [0.08, 1],
      [0.15, 0.5],
      [0.21, 0.87],
      [0.55, 0],
    ]);
    for (let i = 0; i < count; i++) {
      const angle = (direction + (random() - 0.5) * spread) * rad;
      const speed = 145 + random() * 228;
      const vx = speed * Math.cos(angle),
        vy = speed * Math.sin(angle);
      const delay = random() * 0.19,
        life = 0.54 + random() * 0.26;
      const streak = box(
        root,
        'Spark ' + (i + 1),
        0,
        0,
        14 + random() * 37,
        2 + random() * 5,
        [amber, warm, '#ffad39', ice][i % 4],
        { radius: 4 }
      );
      key(streak, 'x', [
        [delay, 0, 'linear'],
        [delay + life, vx],
      ]);
      key(streak, 'sx', [
        [delay, 0.2],
        [delay + life * 0.28, 1],
        [delay + life, 0.1],
      ]);
      key(streak, 'opacity', [
        [0, 0, 'hold'],
        [delay, 1, 'hold'],
        [delay + 0.52 * life, 1],
        [delay + life, 0],
      ]);
      // Split the quadratic at its apex. The two monotone halves are exact
      // ease-out and ease-in curves, including when the start and end coincide.
      const apex = gravity > 0 ? -vy / (2 * gravity) : -1;
      const finish = vy + gravity;
      if (apex > 0 && apex < 1) {
        key(streak, 'y', [
          [delay, 0, 'out'],
          [delay + apex * life, (vy * apex) / 2, 'in'],
          [delay + life, finish],
        ]);
      } else {
        // A monotone parabola has the following cubic Bézier representation.
        const curve = gravity
          ? [1 / 3, vy / (3 * finish), 2 / 3, (2 * vy) / (3 * finish) + gravity / (3 * finish)]
          : 'linear';
        key(streak, 'y', [
          [delay, 0, curve],
          [delay + life, finish],
        ]);
      }
      const heading = [];
      for (let j = 0; j <= 4; j++) {
        const t = j / 4;
        // A streak has no head. Fold leftward motion to avoid a full turn at the apex.
        const angle = Math.atan2(Math.sign(vx) * (vy + 2 * gravity * t), Math.abs(vx)) / rad;
        heading.push([delay + t * life, angle, 'linear']);
      }
      key(streak, 'rotation', heading);
    }
    return layers;
  }

  function tunnel({ count, spacing, unlock }, duration, fps) {
    const { root, layers, add, group, box, disc, key } = rig('Tunnel', 820, 516, duration, fps);
    const view = add(root, 'clip', 'Aperture', 0, 0, root.w, root.h, cyan);
    const stop = unlock / 100;
    const travel = count * spacing;
    // z(u) = z0 - travel * (2u - u²). Solve for the time of each depth.
    // Geometric steps put most keys near the viewer, where 1/z changes fastest.
    function dolly(node, z0, last) {
      const samples = [];
      const at = (z) => stop * (1 - Math.sqrt(Math.max(0, 1 - (z0 - z) / travel)));
      for (let z = z0; z > last * 1.08; z /= 1.24) samples.push([at(z), 1 / z, 'linear']);
      samples.push([at(last), 1 / last]);
      for (const p of ['sx', 'sy']) key(node, p, samples);
    }
    const gate = group(view, 'Blast doors', 0, 0, 830, 520);
    dolly(gate, 1 + travel, 1);
    for (const sign of [-1, 1]) {
      const panel = group(gate, sign < 0 ? 'Left door' : 'Right door', 205 * sign, 0, 412, 520, { sx: sign });
      key(panel, 'x', [
        [stop, 205 * sign],
        [1, 620 * sign],
      ]);
      box(panel, 'Steel', 0, 0, 412, 520, '#182d41');
      box(panel, 'Recess', 8, 0, 337, 450, shadow, { radius: 25 });
      for (const y of [-159, 0, 159]) {
        box(panel, 'Plate', 8, y, 296, 118, steel, { radius: 8 });
        box(panel, 'Inset', 8, y, 265, 92, '#1b3244', { radius: 6 });
        box(panel, 'Light', -195, y, 6, 102, cyan);
      }
      for (let i = 0; i < 5; i++) box(panel, 'Hazard stripe', -91 + i * 47, 0, 21, 68, amber, { rotation: 26 });
      box(panel, 'Track', -167, 0, 9, 516, ink);
      const latch = box(panel, 'Bolt', -113, -149, 188, 23, edge);
      key(latch, 'x', [
        [stop * 0.88, -113],
        [stop, 4],
      ]);
    }
    // The tips of the rails meet the gate at its four corners.
    const rails = group(view, 'Guide rails', 0, 0, 820, 516);
    dolly(rails, 1 + travel, 1);
    for (const x of [-1, 1]) {
      for (const y of [-1, 1]) {
        const ang = Math.atan2(y * 251, x * 410);
        const d = 480 * travel;
        for (const [width, color] of [
          [48, shadow],
          [7, edge],
        ]) {
          box(rails, 'Rail', x * 410 + (d * Math.cos(ang)) / 2, y * 251 + (d * Math.sin(ang)) / 2, d, width, color, {
            rotation: ang / rad,
          });
        }
      }
    }
    for (let i = count - 1; i >= 0; i--) {
      const rib = group(view, 'Bay ' + (i + 1), 0, 0, 822, 522);
      dolly(rib, 1 + i * spacing, 0.52);
      for (const s of [-1, 1]) {
        box(rib, 'Wall', 365 * s, 0, 148, 589, shadow);
        box(rib, 'Pier', 305 * s, 0, 39, 433, steel);
        box(rib, 'Edge', 288 * s, 0, 5, 314, edge);
        box(rib, 'Warning light', 309 * s, 0, 10, 68, i % 3 ? cyan : amber);
        disc(rib, 'Alarm', 307 * s, -119, 14, amber);
        box(rib, 'Tie', 0, 223 * s, 672, 82, steel);
        box(rib, 'Flange', 0, 205 * s, 645, 40, shadow);
        box(rib, 'Brace', s * 281, -172, 122, 31, edge, { rotation: s * 44 });
        box(rib, 'Floor light', s * 191, 195, 67, 8, amber);
      }
      box(rib, 'Overhead lamp', 0, -200, 147, 11, ice);
    }
    return layers;
  }

  function responder({ shots, recoil, crouch, aim }, duration, fps) {
    const { root, layers, add, group, box, disc, key } = rig('Responder', 670, 604, duration, fps);
    // Time, kick, muzzle intensity. All parts use the same pose clock.
    const poses = [[0, 0, 0]];
    const cycle = 0.8 / shots;
    for (let i = 0; i < shots; i++) {
      const start = 0.1 + cycle * i;
      poses.push([start, 0, 0], [start + cycle * 0.12, 1, 1], [start + cycle * 0.31, 0.6, 0]);
    }
    poses.push([0.92, 0, 0]);
    function pose(node, property, solve, easing) {
      key(
        node,
        property,
        poses.map(([time, kick, flash]) => [time, solve(kick, flash), easing])
      );
    }
    const hipX = (k) => -66 - k * recoil * 0.37;
    const hipY = (k) => 25 + crouch + k * recoil * 0.23;
    const lean = (k) => 11 - k * recoil * 0.16;
    const length = 135;
    add(root, 'ellipse', 'Contact', -65, 276, 416, 32, ink, { opacity: 0.73 });
    for (const s of [1, -1]) {
      const leg = group(root, s === 1 ? 'Front leg' : 'Rear leg', 0, 0, 445, 564);
      const bootX = -66 + s * 114,
        bootY = 246;
      const x = (k) => hipX(k) + s * 19;
      // Equal-length segments meet at the intersection of the hip and ankle
      // circles. Anchor each shin at its boot so the sole never slides.
      function angle(k, upper) {
        const dx = bootX - x(k),
          dy = bootY - hipY(k);
        const d = Math.hypot(dx, dy);
        const bend = Math.sqrt(length * length - (d * d) / 4) / d;
        const f = upper ? 0.5 : -0.5;
        return Math.atan2(dy * f - dx * bend, dx * f + dy * bend) / rad;
      }
      for (const upper of [false, true]) {
        const bone = group(leg, upper ? 'Thigh' : 'Shin', bootX, bootY, 274, 72);
        if (upper) {
          pose(bone, 'x', x);
          pose(bone, 'y', hipY);
        }
        pose(bone, 'rotation', (k) => angle(k, upper));
        box(bone, 'Suit', 66, 0, 168, upper ? 64 : 52, ink, { radius: 21 });
        box(bone, 'Plate', 60, 0, 101, 42, s === 1 ? shadow : steel, { radius: 9 });
        box(bone, 'Edge light', 60, upper ? -19 : 19, 85, 4, edge);
        if (upper) {
          disc(bone, 'Knee', length, 0, 61, shadow);
          disc(bone, 'Hinge', length, 0, 35, steel);
          box(bone, 'Reflector', length, 0, 21, 6, amber);
        }
      }
      box(leg, 'Boot', bootX + 14, bootY + 6, 92, 49, shadow, { radius: 11 });
      box(leg, 'Sole', bootX + 14, bootY + 27, 98, 12, edge);
    }

    const torso = group(root, 'Torso', 0, 0, 320, 544);
    pose(torso, 'x', hipX);
    pose(torso, 'y', hipY);
    pose(torso, 'rotation', lean);
    box(torso, 'Field pack', -69, -94, 76, 139, steel, { radius: 15 });
    box(torso, 'Pack trim', -102, -95, 5, 104, edge);
    box(torso, 'Beacon', -81, -138, 30, 9, cyan);
    box(torso, 'Antenna', -85, -196, 6, 101, edge, { rotation: -12 });
    box(torso, 'Suit', 0, -75, 136, 181, ink, { radius: 34 });
    box(torso, 'Armour', 0, -84, 117, 143, steel, { radius: 20 });
    for (let i = -1; i <= 1; i++) box(torso, 'Pouch', i * 44, -20, 38, 50, shadow, { radius: 8 });
    const helmet = group(torso, 'Helmet', 5, -199, 148, 135);
    pose(helmet, 'rotation', (k) => aim * 0.62 - lean(k) - 3 * k);
    disc(helmet, 'Shell', 0, 0, 119, edge);
    disc(helmet, 'Liner', 1, 4, 113, steel);
    box(helmet, 'Face guard', 27, 18, 87, 81, ink, { radius: 20 });
    box(helmet, 'Visor', 34, -1, 75, 24, cyan, { radius: 6 });
    box(helmet, 'Glint', 40, -8, 54, 5, ice);
    disc(helmet, 'Filter', 50, 41, 48, shadow);
    disc(helmet, 'Intake', 50, 41, 26, edge);
    disc(helmet, 'Headset', -25, 8, 47, shadow);
    box(helmet, 'Radio', -25, 8, 24, 6, amber);

    const gun = group(torso, 'Rifle', 0, -124, 498, 162);
    pose(gun, 'rotation', (k) => aim - lean(k) - k * recoil * 0.17);
    pose(gun, 'x', (k) => -k * recoil * 0.45);
    box(gun, 'Barrel', 185, 0, 121, 13, edge);
    box(gun, 'Brake', 231, 0, 38, 26, steel);
    box(gun, 'Receiver', 88, 0, 188, 39, shadow, { radius: 7 });
    box(gun, 'Sight', 74, -27, 50, 21, steel);
    box(gun, 'Rail', 128, -15, 93, 5, edge);
    box(gun, 'Grip', 54, 30, 20, 42, ink, { rotation: 16 });
    box(gun, 'Support', 91, 45, 111, 21, shadow, { rotation: -24 });
    disc(gun, 'Glove', 145, 17, 38, steel);
    box(gun, 'Forearm', 28, 47, 91, 39, edge, { rotation: -29, radius: 12 });
    box(gun, 'Sleeve', -11, 32, 55, 99, shadow, { rotation: 6, radius: 23 });
    box(gun, 'Insignia', -8, 12, 32, 12, cyan);
    const flare = group(gun, 'Muzzle flash', 250, 0, 240, 240);
    pose(flare, 'opacity', (k, flash) => flash, 'hold');
    add(flare, 'glow', 'Fire', 20, 0, 247, 210, amber);
    for (const s of [-1, 1]) box(flare, 'Flare', 38, s * 14, 80, 10, amber, { rotation: s * 20 });
    box(flare, 'Tracer', 61, 0, 122, 12, warm);
    return layers;
  }

  function gauge({ from, to, bounce }, duration, fps) {
    const { root, layers, add, group, box, disc, ring, key } = rig('Gauge', 670, 670, duration, fps);
    disc(root, 'Housing', 0, 0, 643, ink);
    ring(root, 'Bezel', 630, 27, steel);
    ring(root, 'Lip', 616, 5, edge);
    disc(root, 'Enamel', 0, 0, 554, shadow);
    ring(root, 'Dial rim', 531, 2, edge);
    for (let i = 0; i <= 40; i++) {
      const angle = (i - 20) * 6;
      const x = Math.sin(angle * rad),
        y = -Math.cos(angle * rad);
      const pigment = i >= 34 ? amber : ice;
      const big = i % 4 === 0;
      box(root, 'Graduation', x * (big ? 231 : 241), y * (big ? 231 : 241), big ? 7 : 3, big ? 40 : 20, pigment, {
        rotation: angle,
      });
      if (big) add(root, 'text', 'Index', x * 175, y * 175, 90, 44, pigment, { text: String(i * 2.5), fontSize: 30 });
    }
    for (const x of [-1, 1]) {
      for (const y of [-1, 1]) {
        disc(root, 'Bolt', 212 * x, 212 * y, 26, ink);
        box(root, 'Slot', 212 * x, 212 * y, 17, 5, edge, { rotation: x * y * 30 });
      }
    }
    const angle = (percent) => (percent - 50) * 2.4;
    const needle = group(root, 'Pointer', 0, 0, 502, 502);
    const overshoot = ((to - from) * bounce) / 100;
    key(needle, 'rotation', [
      [0, angle(from)],
      [0.66, angle(to + overshoot)],
      [0.79, angle(to - overshoot * 0.42)],
      [0.9, angle(to + overshoot * 0.14)],
      [1, angle(to)],
    ]);
    box(needle, 'Needle', 0, -82, 11, 300, amber, { radius: 5 });
    box(needle, 'Gleam', -2, -135, 3, 186, warm);
    box(needle, 'Counterweight', 0, 64, 28, 39, steel, { radius: 6 });
    disc(root, 'Hub', 0, 0, 68, ink);
    ring(root, 'Collar', 60, 6, edge);
    disc(root, 'Pin', 0, 0, 28, amber);
    box(root, 'Readout', 0, 166, 153, 64, ink, { radius: 8 });
    add(root, 'text', 'Unit', 0, 166, 132, 50, cyan, { text: '%', fontSize: 39 });
    return layers;
  }

  function skyline({ pan, rise, zoom }, duration, fps) {
    const { root, layers, add, box, group, disc, key } = rig('Skyline', 820, 516, duration, fps);
    const view = add(root, 'clip', 'Aperture', 0, 0, root.w, root.h, cyan);
    box(view, 'Twilight', 0, 0, 820, 516, '#151739');
    add(view, 'glow', 'Sunset', 112, 76, 1410, 755, '#ec6665', { opacity: 0.94 });
    const orb = group(view, 'Sun', 145, -62, 288, 288);
    key(orb, 'y', [
      [0, -62],
      [1, -62 - rise * 0.16],
    ]);
    disc(orb, 'Disc', 0, 0, 198, '#ffc291');
    add(orb, 'glow', 'Haze', 0, 0, 359, 304, '#ff973d', { opacity: 0.43 });
    for (let i = 0; i < 5; i++) box(orb, 'Cloud', -16 + i * 7, 5 + 17 * i, 247 - i * 13, 3 + i, '#cf6072');
    // Perspective maps a world-space pan to 1/depth. Zoom and pan are
    // sampled together so the near roofs overtake distant ones during a push.
    function plane(name, depth) {
      const node = group(view, name, 0, 0, 1440, 720);
      const magnification = 1 / (1 - zoom / (100 * depth));
      for (const p of ['sx', 'sy'])
        key(node, p, [
          [0, 1],
          [1, magnification],
        ]);
      key(node, 'x', [
        [0, pan / (2 * depth)],
        [1, (-pan / (2 * depth)) * magnification],
      ]);
      key(node, 'y', [
        [0, 0],
        [1, (rise / depth) * magnification],
      ]);
      return node;
    }
    const far = plane('Distant towers', 4);
    for (let i = 0; i < 17; i++) {
      const x = -473 + 58 * i,
        y = 31 - ((53 * i) % 99);
      box(far, 'Tower', x, y + 198, 60, 396, '#704063');
      box(far, 'Roof', x + 2, y - 7, 35, 16, '#704063');
      if (i % 3 === 1) box(far, 'Spire', x, y - 27, 4, 48, '#704063');
    }
    const mid = plane('Offices', 2);
    const heights = [27, -40, -142, 10, 57, 39, 84, 16, -82, 10, 79];
    heights.forEach((y, i) => {
      const x = -500 + 100 * i;
      box(mid, 'Tower', x, y + 240, 104, 480, '#2b254b');
      box(mid, 'Side', x + 37, y + 213, 32, 425, '#49305e');
      box(mid, 'Parapet', x - 9, y - 6, 67, 16, '#2b254b');
      const strip = i % 3 ? '#f99478' : '#9c79c6';
      for (let j = 0; j < 3; j++) box(mid, 'Windows', x - 14, y + 11 + j * 11, 49, 4, strip);
      if (y < -60) {
        box(mid, 'Mast', x - 10, y - 40, 5, 60, shadow);
        const lamp = disc(mid, 'Beacon', x - 10, y - 70, 12, amber);
        key(lamp, 'opacity', [
          [0, 0.3],
          [0.25, 1],
          [0.5, 0.3],
          [0.75, 1],
          [1, 0.3],
        ]);
      }
    });
    const near = plane('Rooftops', 1);
    box(near, 'Street', 0, 251, 1450, 150, ink);
    for (let i = 0; i < 9; i++) {
      const x = -640 + 160 * i,
        y = 142 - ((i * 47) % 98);
      box(near, 'Apartment', x, y + 170, 165, 340, ink);
      box(near, 'Roof edge', x, y, 161, 6, '#84527a');
      box(near, 'Vents', x + 13, y - 9, 69, 21, ink);
      for (let j = 0; j < 3; j++) box(near, 'Window', x + 41 - j * 32, y + 31, 20, 17, (i + j) % 3 ? steel : warm);
    }
    return layers;
  }

  DK.rigs = [
    {
      name: 'Gyroscope',
      description: 'Counter-rotating steel rings wrap around a pulsing plasma core.',
      fields: {
        count: field('Rings', 1, 3, 1, 3),
        tilt: field('Tilt (°)', 20, 76, 1, 60),
        turns: field('Turns', 1, 10, 1, 3),
      },
      build: gyroscope,
    },
    {
      name: 'Sparks',
      description: 'Staggered streaks follow a ballistic arc. Zero degrees points right.',
      fields: {
        count: field('Particles', 4, 64, 1, 32),
        direction: field('Direction (°)', -180, 180, 1, -80),
        spread: field('Spread (°)', 1, 360, 1, 185),
        gravity: field('Drop (px)', 0, 500, 5, 210),
      },
      build: sparks,
    },
    {
      name: 'Tunnel',
      description: 'Fly through service bays. Place a scene behind the doors for the reveal.',
      fields: {
        count: field('Bays', 2, 10, 1, 6),
        spacing: field('Spacing', 0.6, 1.8, 0.1, 0.9),
        unlock: field('Open at (%)', 40, 90, 1, 74),
      },
      build: tunnel,
    },
    {
      name: 'Responder',
      description: 'An articulated figure absorbs recoil with both boots planted.',
      fields: {
        shots: field('Shots', 1, 10, 1, 4),
        recoil: field('Recoil (px)', 0, 50, 1, 24),
        crouch: field('Crouch (px)', 0, 80, 1, 18),
        aim: field('Aim (°)', -25, 25, 1, -3),
      },
      build: responder,
    },
    {
      name: 'Gauge',
      description: 'A mechanical needle sweeps to a value and settles with a spring return.',
      fields: {
        from: field('Start (%)', 0, 100, 1, 5),
        to: field('Target (%)', 0, 100, 1, 90),
        bounce: field('Overshoot (%)', 0, 15, 1, 6),
      },
      build: gauge,
    },
    {
      name: 'Skyline',
      description: 'Pan past three layers of rooftops at sunset with distance-based parallax.',
      fields: {
        pan: field('Pan (px)', -520, 520, 10, 360),
        rise: field('Rise (px)', -80, 80, 5, 40),
        zoom: field('Push in (%)', 0, 35, 1, 12),
      },
      build: skyline,
    },
  ];
})();
