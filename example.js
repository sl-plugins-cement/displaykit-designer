// An editable interpretation of the last transmission from Site-13.
// Adapted from “SCP-1730” by djkaktus, https://scp-wiki.wikidot.com/scp-1730.
// This example is licensed under CC BY-SA 3.0, https://creativecommons.org/licenses/by-sa/3.0/.
(() => {
  'use strict';
  const { DK } = globalThis;
  const ink = '#030715',
    iron = '#122537',
    edge = '#355169',
    steel = '#7999aa';
  const cyan = '#56eaff',
    ice = '#bbffff',
    white = '#f1ffff',
    amber = '#ff783b',
    gold = '#ffd587';
  const deg = Math.PI / 180;
  const at = (...points) => points.map(([t, v, e = 'smooth']) => ({ t: Math.round(t * 30) / 30, v, e }));
  const scale = (node, ...points) => {
    node.keys.sx = at(...points);
    node.keys.sy = at(...points);
  };

  DK.example = () => {
    const layers = [];
    const markers = [
      [0, 'Evacuation'],
      [6.8, 'Tunnel'],
      [10.6, 'Unlock'],
      [12.2, 'Power'],
      [14.733, 'Thresher'],
      [19.2, 'Last stand'],
      [22.1, 'Signal loss'],
      [24.5, 'Crater'],
    ].map(([time, name]) => ({ time: Math.round(time * 30) / 30, name }));
    const project = {
      version: 1,
      name: 'Site-13 • Last transmission',
      duration: 30,
      fps: 30,
      background: ink,
      layers,
      markers,
      audioPath: 'assets/audio/site13.wav',
      credit:
        'Adapted from “SCP-1730” by djkaktus, https://scp-wiki.wikidot.com/scp-1730. CC BY-SA 3.0, https://creativecommons.org/licenses/by-sa/3.0/.',
    };
    function add(type, parent, name, x, y, w, h, color, extra) {
      const layer = DK.layer(type, name, {
        parent: parent?.id ?? null,
        start: parent?.start ?? 0,
        end: parent?.end ?? 30,
        x,
        y,
        w,
        h,
        color,
        ...extra,
      });
      layers.push(layer);
      return layer;
    }
    function group(parent, name, x = 0, y = 0, w = 1920, h = 1080, extra) {
      return add('group', parent, name, x, y, w, h, cyan, extra);
    }
    function box(parent, name, x, y, w, h, color, rotation = 0, opacity = 1) {
      return add('rect', parent, name, x, y, w, h, color, { rotation, opacity });
    }
    function line(parent, name, x, y, endX, endY, width, color, opacity = 1) {
      return box(
        parent,
        name,
        (x + endX) / 2,
        (y + endY) / 2,
        Math.hypot(endX - x, endY - y),
        width,
        color,
        Math.atan2(endY - y, endX - x) / deg,
        opacity
      );
    }
    function disc(parent, name, x, y, w, color, h = w, opacity = 1) {
      return add('ellipse', parent, name, x, y, w, h, color, { opacity });
    }
    function ring(parent, name, diameter, thickness, color, opacity = 1) {
      return add('ring', parent, name, 0, 0, diameter, diameter, color, { thickness, opacity });
    }
    function glow(parent, name, x, y, w, h, color, opacity = 1) {
      return add('glow', parent, name, x, y, w, h, color, { opacity });
    }
    function label(parent, name, x, y, value, size, color, w = size * value.length * 0.74, font = 'RobotoMonoBold') {
      return add('text', parent, name, x, y, w, size * 1.5, color, { text: value, fontSize: size, font });
    }
    function radial(parent, name, angle, distance, width, height, color) {
      return box(
        parent,
        name,
        Math.sin(angle * deg) * distance,
        -Math.cos(angle * deg) * distance,
        width,
        height,
        color,
        angle
      );
    }

    // The dolly, mechanism and walkway move independently for parallax.
    function chamber() {
      const bay = group(null, 'Thresher', 960, 478, 1920, 1080, { start: 10.6, end: 22.1 });
      scale(bay, [10.6, 0.52], [12.2, 0.81], [14.733, 0.83, 'out'], [18, 1], [20, 1.05], [21.9, 1.24]);
      bay.keys.x = at([12.2, 960], [14.733, 902], [18, 960], [19.93, 983], [20.067, 927], [20.31, 973], [21.9, 960]);
      bay.keys.y = at([10.6, 530], [12.2, 509], [14.733, 478], [20, 478], [20.1, 461], [20.27, 478], [22, 522]);
      bay.keys.opacity = at([10.6, 1, 'hold'], [12.2, 0, 'hold'], [14.733, 1]);
      const wall = group(bay, 'Containment chamber');
      box(wall, 'Vacuum', 0, 0, 3020, 1800, '#051021');
      glow(wall, 'Light well', 0, 0, 2240, 1840, '#126598', 0.55);
      ring(wall, 'Bulkhead', 1510, 64, iron);
      ring(wall, 'Outer seam', 1275, 4, edge);
      for (let i = 0; i < 24; i++) {
        radial(wall, 'Support', i * 15, 746, 61, 526, '#091b2c');
        radial(wall, 'Edge light', i * 15, 532, 8, 94, i % 3 ? edge : amber);
      }
      for (const s of [-1, 1]) {
        const pier = group(wall, s < 0 ? 'West tower' : 'East tower', 0, 0, 1920, 1100, { sx: s });
        box(pier, 'Column', 733, 0, 230, 1670, ink);
        box(pier, 'Return', 643, 0, 50, 1670, '#1e3c51');
        box(pier, 'Coolant pipe', 712, 0, 46, 1600, iron);
        box(pier, 'Rim', 693, 0, 8, 1600, edge);
        box(pier, 'Beacon', 795, 0, 11, 1200, amber);
        glow(pier, 'Sodium spill', 785, 0, 320, 1840, amber, 0.46);
        for (const y of [-396, -171, 54, 279]) {
          box(pier, 'Cowl', 729, y, 250, 92, '#081526');
          box(pier, 'Ridge', 726, y - 41, 250, 6, edge);
          box(pier, 'Clamp', 628, y, 42, 92, '#234159');
          box(pier, 'Warning strip', 755, y + 5, 62, 9, amber);
          box(pier, 'Pilot lamp', 615, y, 5, 46, cyan);
        }
        for (let i = 0; i < 3; i++) {
          line(pier, 'Brace', 418 + i * 46, -710, 648 + i * 46, -253, 32, ink);
          line(pier, 'Bevel', 401 + i * 46, -710, 631 + i * 46, -253, 5, edge);
        }
        line(pier, 'Buttress', 959, -530, 782, 286, 85, ink);
        line(pier, 'Cold face', 914, -530, 737, 286, 8, '#1e3c51');
        glow(pier, 'Emergency lamps', 542, 59, 376, 630, '#0385ce', 0.34);
      }

      const rig = group(bay, 'Field generator', 0, 0, 922, 922);
      scale(rig, [14.733, 0.91], [18, 1], [21.97, 1.13]);
      const collar = group(rig, 'Collar', 0, 0, 940, 940);
      disc(collar, 'Bore', 0, 0, 950, '#030b1c');
      ring(collar, 'Housing', 948, 53, iron);
      ring(collar, 'Outer edge', 946, 3, steel);
      ring(collar, 'Inset', 909, 14, ink);
      ring(collar, 'Trace', 892, 3, '#297795');
      ring(collar, 'Inner edge', 844, 6, '#348aa5');
      for (let i = 0; i < 48; i++) {
        const a = i * 7.5;
        radial(collar, 'Index', a, 432, i % 4 ? 5 : 16, i % 4 ? 17 : 44, i % 4 ? edge : steel);
        if (i % 4) continue;
        radial(collar, 'Latch', a, 462, 82, 62, '#071424');
        radial(collar, 'Shoe', a, 464, 64, 35, '#1c3d55');
        radial(collar, 'Contact', a, 453, 40, 10, amber);
      }
      glow(collar, 'Containment field', 0, 0, 1130, 1130, '#00a9fa', 0.64);
      ring(collar, 'Flux line', 786, 2, cyan, 0.52);

      // Clip the spinning wheels into back and front arcs around the sphere.
      function half(parent, index, near) {
        const size = [732, 664, 560][index];
        const color = [cyan, amber, ice][index];
        const joint = group(
          parent,
          ['Outer', 'Middle', 'Inner'][index] + (near ? ' • near' : ' • far'),
          0,
          0,
          size,
          size
        );
        const sign = index === 1 ? -1 : 1;
        const turn = [-30, 36, 93][index];
        joint.keys.rotation = at(
          [10.6, turn - sign * 86, 'linear'],
          [18, turn, 'linear'],
          [20.75, turn + sign * 67],
          [21.92, 180 * sign]
        );
        joint.keys.sy = at(
          [10.6, 0.79],
          [14.73, 0.38 + index * 0.2],
          [16.3, 0.87 - index * 0.29],
          [18, [0.42, 0.46, 0.62][index]],
          [19.7, 0.88 - index * 0.31],
          [20.8, 0.31],
          [21.91, 0.98]
        );
        const side = near ? 1 : -1;
        const cut = add('clip', joint, 'Half plane', 0, side * 212, 848, 424, cyan);
        const rotor = group(cut, 'Rotor', 0, -side * 212, size, size);
        rotor.keys.rotation = at(
          [10.6, 0, 'linear'],
          [14.733, 23 * sign, 'in'],
          [18, 216 * sign, 'linear'],
          [21.9, 807 * sign]
        );
        ring(rotor, 'Shadow', size + 16, 46, ink);
        ring(rotor, 'Titanium', size + 12, 35, near ? '#367994' : edge);
        ring(rotor, 'Raceway', size + 7, 25, '#071b30');
        ring(rotor, 'Lit edge', size + 11, 4, near ? white : steel);
        ring(rotor, 'Coil', size - 4, 9, color);
        ring(rotor, 'Filament', size - 66, 3, color);
        for (let i = 0; i < 8; i++) {
          radial(rotor, 'Coupling', 45 * i, size / 2 - 3, 46, 53, '#0d2237');
          radial(rotor, 'Coil light', 45 * i, size / 2 + 9, 25, 12, color);
        }
      }
      const back = group(rig, 'Rear arcs', 0, 0, 830, 830);
      for (let i = 0; i < 3; i++) half(back, i, false);
      const core = group(rig, 'Reactor core', 0, 0, 220, 220);
      scale(
        core,
        [10.6, 0.51],
        [14.733, 0.65],
        [16, 0.78],
        [17.4, 0.88],
        [18, 1],
        [19, 0.87],
        [20.1, 1.16],
        [20.6, 0.99],
        [21.93, 2.6]
      );
      glow(core, 'Corona', 0, 0, 630, 630, '#00eaff');
      ring(core, 'Orbit', 278, 3, ice, 0.57);
      ring(core, 'Outer rim', 231, 7, white);
      disc(core, 'Plasma', 0, 0, 211, '#2fe7ff');
      glow(core, 'Fusion', -9, -12, 241, 241, white);
      disc(core, 'Heart', 0, 0, 126, white);
      const front = group(rig, 'Front arcs', 0, 0, 830, 830);
      for (let i = 2; i >= 0; i--) half(front, i, true);
      const flare = group(rig, 'Lens flare', 0, 3, 1460, 220);
      flare.keys.opacity = at([14.733, 0.31], [17.4, 0.44], [18, 0.94], [19, 0.37], [21.8, 1]);
      glow(flare, 'Bloom', 0, 0, 412, 406, '#57ffff', 0.83);
      glow(flare, 'Light streak', 0, 0, 1600, 42, '#54f7ff');
      box(flare, 'Glint', 0, 0, 1294, 3, white, 0, 0.5);
      glow(flare, 'Pinpoint', 0, 0, 761, 10, white);
      const lightning = group(rig, 'Discharge', 0, 0, 840, 840);
      for (let i = 0; i < 4; i++) {
        const arc = group(lightning, 'Arc ' + (i + 1), 0, 0, 800, 840);
        arc.keys.rotation = at([17.3, i * 90], [21.8, i * 90 + 137, 'in']);
        const t = 17.57 + 0.22 * i;
        arc.keys.opacity = at(
          [t, 0],
          [t + 0.08, 1],
          [t + 0.31, 0],
          [19 + i * 0.19, 0],
          [19.1 + i * 0.19, 1],
          [19.32 + i * 0.19, 0],
          [20.8, 0],
          [21.07, 0.85],
          [21.4, 0.28],
          [21.77, 0.92]
        );
        const coords = [0, -27, -11, -46, 9, -29, 23, 34, 26];
        for (let j = 0; j < 8; j++)
          line(arc, 'Lightning', coords[j], -75 - j * 43, coords[j + 1], -118 - j * 43, 4, white);
      }
      walkway(bay);
    }

    function walkway(bay) {
      const deck = group(bay, 'Last stand', 0, 0, 1920, 990);
      scale(deck, [14.733, 0.8], [18, 1], [21.91, 1.21]);
      deck.keys.y = at([14.733, 63], [18, 0], [21.91, -111]);
      box(deck, 'Deck', 0, 988, 4120, 1200, '#020611');
      box(deck, 'Edge', 0, 389, 4120, 4, '#52798c');
      glow(deck, 'Reflection', 0, 419, 984, 71, '#03d8fa', 0.74);
      for (let i = -5; i <= 5; i++) line(deck, 'Deck seam', i * 60, 391, i * 202, 614, 4, '#0a1a27');
      for (const side of [-1, 1]) {
        const post = group(deck, side < 0 ? 'Tau-5' : 'Zeta-9', 0, 0, 1920, 980, { sx: side });
        const rail = group(post, 'Railing');
        line(rail, 'Rail', 311, 295, 1300, 185, 21, ink);
        line(rail, 'Top face', 310, 284, 1300, 174, 4, '#528394');
        line(rail, 'Lower rail', 315, 352, 1300, 314, 9, ink);
        for (let i = 0; i <= 5; i++) {
          const x = 318 + i * i * 26 + i * 39;
          const top = 305 - (x - 310) * 0.11;
          box(rail, 'Baluster', x, (top + 394) / 2, 19, 413 - top, ink);
          box(rail, 'Marker', x, top + 3, 17, 21, amber);
        }
        const claw = group(post, 'Tendril', 700, 30, 560, 400);
        claw.start = 442 / 30;
        const entry = side < 0 ? 15.1 : 16.88;
        claw.keys.x = at(
          [entry, 1280],
          [entry + 0.7, 585],
          [entry + 1, 637],
          [19, 562],
          [19.6, 681],
          [20.4, 466],
          [21.5, 370]
        );
        claw.keys.rotation = at([entry, -20], [18, 4], [20, -25], [21.6, -10]);
        const arc = [0, -23, -42, -69, -108, -157, -187, -187, -183, -166, -120, -63, -18, 7];
        const pts = arc.map((y, i) => ({ x: i * 12 + i * i * 3, y, r: 11 + i * 5 + i * i * 0.44 }));
        for (const p of pts) disc(claw, 'Rim', p.x, p.y - 3, p.r * 2 + 4, '#30657b');
        for (const p of pts) disc(claw, 'Mass', p.x, p.y, p.r * 2, ink);
        for (let i = 1; i < 11; i++) {
          const a = pts[i - 1],
            b = pts[i];
          line(claw, 'Fracture', a.x, a.y + 9 * (i % 2), b.x, b.y + 9 * ((i + 1) % 2), 4, '#994125');
        }
        const suit = group(post, 'Responder', 245, 389, 270, 480);
        suit.keys.rotation =
          side < 0
            ? at([17, 0], [20.1, -5], [20.4, 4], [21.6, -7])
            : at([19.99, 0], [20.31, -63], [20.5, -86], [20.75, -82]);
        if (side > 0) suit.keys.y = at([19.99, 389], [20.47, 331]);
        const cloth = '#030919',
          trim = side < 0 ? amber : cyan;
        line(suit, 'Thigh', -7, -114, -38, -54, 38, cloth);
        line(suit, 'Boot', -35, -61, -75, -6, 31, cloth);
        line(suit, 'Forward thigh', 7, -120, 53, -84, 39, cloth);
        line(suit, 'Greave', 57, -91, 62, -6, 32, cloth);
        for (const x of [-69, 67]) box(suit, 'Sole', x, -5, 47, 17, cloth).radius = 6;
        const torso = group(suit, 'Armour', 0, -106, 115, 248, { rotation: side < 0 ? 12 : 7 });
        box(torso, 'Vest', 0, -37, 71, 107, cloth).radius = 15;
        box(torso, 'Pack', -43, -60, 37, 64, '#0e1d30').radius = 5;
        box(torso, 'Patch', -45, -71, 22, 6, trim);
        line(torso, 'Antenna', -46, -70, -66, -152, 4, cloth);
        disc(torso, 'Rim', 4, -106, 65, edge);
        disc(torso, 'Helmet', 6, -103, 64, cloth);
        box(torso, 'Respirator', 29, -93, 25, 35, cloth, -10);
        box(torso, 'Optic', 31, -108, 19, 7, trim);
        disc(torso, 'Headset', -4, -106, 20, iron);
        const rifle = group(torso, 'Rifle', 7, -61, 377, 76);
        box(rifle, 'Receiver', 46, 0, 121, 21, cloth);
        box(rifle, 'Rail', 77, -11, 59, 4, edge);
        box(rifle, 'Barrel', 128, 1, 79, 10, cloth);
        box(rifle, 'Magazine', 41, 17, 17, 38, cloth, -14);
        box(rifle, 'Scope', 34, -15, 32, 13, cloth);
        line(rifle, 'Shoulder', 0, -12, 8, 34, 31, cloth);
        line(rifle, 'Sleeve', 6, 30, 87, 8, 23, cloth);
        disc(torso, 'Shoulder pad', 4, -58, 37, '#152639');
        box(torso, 'Insignia', 4, -61, 23, 5, trim);
        const flash = group(rifle, 'Muzzle flash', 164, 0, 105, 75);
        glow(flash, 'Fire', 20, 0, 291, 235, amber);
        disc(flash, 'Blast', 61, 0, 127, gold, 14);
        const tracer = box(flash, 'Tracer', 126, 0, 253, 4, white);
        const shots =
          side < 0
            ? [15.6, 15.8, 16, 19.2, 19.4, 19.6, 20.8, 21, 21.2, 21.4, 21.6]
            : [17.4, 17.6, 17.8, 18, 19.2, 19.4, 19.6];
        flash.keys.opacity = at(
          ...shots.flatMap((t) => [
            [t - 0.04, 0],
            [t, 1],
            [t + 0.1, 0],
          ])
        );
        rifle.keys.x = at(
          ...shots.flatMap((t) => [
            [t - 0.04, 7],
            [t, -3],
            [t + 0.12, 7],
          ])
        );
        // Work in the shoulder's frame so the barrel and tracer meet the same moving point.
        const aim = shots.map((t) => {
          const lean = DK.value(suit, 'rotation', t) * deg,
            twist = torso.rotation * deg;
          const dx = DK.value(claw, 'x', t) - suit.x,
            dy = claw.y - suit.y;
          const x = dx * Math.cos(lean) + dy * Math.sin(lean);
          const y = dy * Math.cos(lean) - dx * Math.sin(lean) - torso.y;
          const rx = x * Math.cos(twist) + y * Math.sin(twist) + 3;
          const ry = y * Math.cos(twist) - x * Math.sin(twist) - rifle.y;
          return { t, angle: Math.atan2(ry, rx) / deg, length: Math.hypot(rx, ry) - flash.x };
        });
        rifle.keys.rotation = at([14.73, -21], ...aim.map((a) => [a.t, a.angle]), [21.9, side > 0 ? 15 : -32]);
        tracer.keys.sx = at(...aim.map((a) => [a.t, a.length / tracer.w]));
        tracer.keys.x = at(...aim.map((a) => [a.t, a.length / 2]));
        const sparks = glow(claw, 'Impact', 0, 0, 253, 225, amber);
        sparks.keys.opacity = at(
          ...shots.flatMap((t) => [
            [t, 0],
            [t + 0.04, 1],
            [t + 0.14, 0],
          ])
        );
        if (side > 0) {
          const strike = group(post, 'Piercing strike', 241, 186, 390, 390, { start: 19.8, end: 614 / 30 });
          const dart = line(strike, 'Spear', 0, 0, 540, -319, 16, amber);
          dart.keys.x = at([19.8, 949, 'linear'], [20.07, dart.x]);
          dart.keys.y = at([19.8, -561, 'linear'], [20.07, dart.y]);
          dart.end = 20.1;
          const impact = glow(strike, 'Impact flare', 0, 0, 508, 508, amber);
          impact.keys.opacity = at([20, 0], [20.1, 1], [20.47, 0]);
        }
      }
    }

    function tunnel() {
      const hall = group(null, 'Service tunnel', 960, 540, 1920, 1080, { start: 6.8, end: 12.2 });
      hall.keys.rotation = at([6.8, -6], [8.3, 3], [9.2, -2], [10.6, 0]);
      const gate = group(hall, 'Blast doors', 0, 0, 1220, 742);
      scale(gate, [6.8, 0.28, 'linear'], [8.3, 0.46, 'linear'], [9.2, 0.69, 'linear'], [10.6, 1.16], [12.2, 1.81]);
      for (const s of [-1, 1]) {
        box(gate, 'Sidewall', s * 2400, 0, 3960, 5200, '#07111e');
        box(gate, 'Soffit', 0, s * 1600, 852, 2630, iron);
        box(gate, 'Column', s * 510, 0, 179, 756, iron);
        box(gate, 'Seal', s * 432, 0, 16, 582, edge);
        box(gate, 'Hydraulic line', s * 512, 0, 26, 603, edge);
        box(gate, 'Reflection', s * 504, 0, 6, 603, steel);
        for (let i = -1; i <= 1; i++) {
          box(gate, 'Clamp', s * 513, 224 * i, 118, 51, '#0b1825');
          box(gate, 'Band', s * 513, 224 * i - 19, 114, 6, edge);
        }
        const lamp = box(gate, 'Interlock', s * 331, -334, 127, 13, amber);
        lamp.keys.color = at([10.47, amber], [10.6, cyan]);
        glow(gate, 'Spill', s * 331, -336, 252, 84, amber, 0.46).end = 10.6;
      }
      label(gate, 'Plate', 0, -334, 'THRESHER', 50, ice);
      const opening = add('clip', gate, 'Aperture', 0, 0, 842, 570, ink);
      for (const s of [-1, 1]) {
        const door = group(opening, s < 0 ? 'Left leaf' : 'Right leaf', 0, 0, 426, 570);
        door.keys.x = at([10.6, 209 * s], [11.9, 693 * s]);
        box(door, 'Steel', 0, 0, 426, 574, ink);
        box(door, 'Panel', s * 8, 0, 372, 535, '#1e3546');
        box(door, 'Bevel', s * 8, -257, 372, 7, edge);
        box(door, 'Inscription', s * 8, 0, 323, 486, '#102335');
        label(door, 'Numeral', s * 8, -23, s < 0 ? '1' : '3', 318, '#a6bdc7');
        label(door, 'Serial', s * 8, 174, s < 0 ? 'DT–02   A' : 'DT–02   B', 25, steel);
        for (let i = -2; i <= 2; i++) box(door, 'Caution', -s * 189, i * 46, 25, 19, amber, 27);
        for (const y of [-180, 180]) {
          box(door, 'Bolt housing', -s * 154, y, 107, 74, ink);
          box(door, 'Guard', -s * 154, y, 85, 51, edge);
          if (s > 0) {
            const pin = box(door, 'Lock pin', -205, y, 142, 31, steel);
            pin.keys.x = at([10.23, -205], [10.53, -99]);
          }
        }
      }

      for (const s of [-1, 1]) {
        for (const y of [-355, -298, -236, 141, 283, 376]) {
          line(gate, 'Conduit', s * 599, y, s * 4940, y * 8.23, 27, edge);
          line(gate, 'Seam', s * 599, y + 8, s * 4940, y * 8.23 + 8, 14, '#09101b');
        }
        line(gate, 'Strip light', s * 429, -374, s * 3003, -2618, 22, cyan);
        line(gate, 'Floor stripe', s * 379, 372, s * 2653, 2604, 22, amber);
      }
      for (let i = 0; i < 5; i++) {
        const frame = group(hall, 'Bay ' + (i + 1), 0, 0, 1260, 800);
        const start = 6.8 + i * 0.79,
          end = start + 1.89;
        frame.end = Math.round(end * 30) / 30;
        scale(frame, [6.8, [1.28, 0.79, 0.55, 0.43, 0.34][i], 'in'], [start + 1, 1.47, 'in'], [end, 2.9]);
        for (const s of [-1, 1]) {
          box(frame, 'Rib', s * 632, 0, 97, 792, iron);
          box(frame, 'Reflector', s * 603, 0, 9, 764, edge);
          box(frame, 'Rail', 0, s * 383, 1355, 62, '#0c1b2b');
          box(frame, 'Trim', 0, s * 358, 1236, 5, edge);
          line(frame, 'Truss', s * 611, -211, s * 454, -374, 68, iron);
          box(frame, 'Strobe', s * 627, -69, 38, 103, amber);
          glow(frame, 'Amber haze', s * 612, -72, 270, 289, amber, 0.61);
        }
        box(frame, 'Utility light', 0, -363, 340, 16, ice);
      }
      const fault = group(hall, 'Arc fault', -687, -213, 420, 490, { start: 245 / 30, end: 266 / 30 });
      fault.keys.opacity = at([8.17, 0], [8.24, 1], [8.31, 0.3], [8.4, 1], [8.87, 0]);
      fault.keys.x = at([8.17, -579], [8.87, -870]);
      glow(fault, 'Ignition', 0, 0, 822, 607, cyan);
      for (let i = 0; i < 14; i++) {
        const angle = i * 137 * deg;
        const spark = box(fault, 'Spark', 0, 0, 42, 5, i % 3 ? gold : white, i * 137);
        spark.keys.x = at([8.17, 0, 'out'], [8.87, 303 * Math.cos(angle)]);
        spark.keys.y = at([8.17, 0], [8.4, 133 * Math.sin(angle), 'in'], [8.87, 461 + 155 * Math.sin(angle)]);
      }
    }

    function gauge() {
      const panel = group(null, 'Power console', 960, 540, 1920, 1080, { start: 12.2, end: 442 / 30 });
      panel.keys.x = at([12.2, 1330, 'out'], [14.33, 910]);
      panel.keys.y = at([12.2, 682, 'out'], [14.13, 532], [14.25, 507], [14.33, 541], [14.41, 526]);
      panel.keys.rotation = at([12.2, -14, 'out'], [14.73, -4]);
      scale(panel, [12.2, 1.46, 'out'], [14.73, 1.03]);
      box(panel, 'Faceplate', 0, 0, 2560, 1490, iron);
      for (const s of [-1, 1]) {
        box(panel, 'Panel seam', s * 706, 0, 13, 1450, ink);
        for (let i = -7; i <= 7; i++) box(panel, 'Louvre', s * 895, i * 64, 250, 35, '#091422');
        for (const y of [-337, 337]) {
          disc(panel, 'Bolt', s * 627, y, 46, ink);
          disc(panel, 'Screw', s * 627, y - 3, 34, edge);
          box(panel, 'Slot', s * 627, y - 3, 23, 6, ink, 42 * s);
        }
      }
      const dial = group(panel, 'Power meter', -143, 0, 814, 814);
      disc(dial, 'Back', 0, 12, 825, ink);
      disc(dial, 'Face', 0, 0, 755, '#092132');
      ring(dial, 'Brushed steel', 810, 19, '#2c495e');
      ring(dial, 'Lip', 806, 4, steel);
      ring(dial, 'Inner rim', 749, 5, edge);
      for (let i = 0; i <= 55; i++) {
        const a = i * 4 - 110;
        const color = i < 48 ? ice : amber;
        radial(dial, 'Graduation', a, i % 5 ? 332 : 320, i % 5 ? 3 : 8, i % 5 ? 19 : 43, color);
        if (i % 5 === 0)
          label(dial, 'Reading', 264 * Math.sin(a * deg), -264 * Math.cos(a * deg), String(i), 39, color);
      }
      label(dial, 'Unit', 0, 142, 'GW', 68, white);
      label(dial, 'Serial', 0, 231, 'SITE 13   DT-02', 28, steel);
      const needle = group(dial, 'Needle', 0, 0, 25, 654);
      needle.keys.rotation = at([12.47, -82], [14.23, 115], [14.31, 106], [14.5, 110]);
      box(needle, 'Pointer', 0, -66, 17, 322, amber);
      box(needle, 'Highlight', -4, -68, 4, 305, gold);
      disc(dial, 'Boss', 0, 0, 86, ink);
      disc(dial, 'Hub', 0, 0, 58, edge);
      const reflection = glow(dial, 'Reflection', 0, -191, 540, 220, '#a6def1', 0.2);
      reflection.keys.x = at([12.2, -183], [14.3, 127]);
      const breaker = group(panel, 'Breaker', 451, 0, 390, 697);
      box(breaker, 'Housing', 0, 0, 278, 622, ink).radius = 21;
      label(breaker, 'Circuit', 0, -252, 'DT-02', 53, white);
      for (let i = -2; i <= 2; i++) {
        const led = box(breaker, 'Relay', i * 45, -152, 36, 43, edge);
        const trip = 13.47 + i * 0.35;
        led.keys.color = at([trip, edge], [trip + 0.04, i === 2 ? amber : cyan]);
      }
      box(breaker, 'Track', 0, 91, 128, 319, edge);
      box(breaker, 'Pole', 0, 91, 49, 319, '#944322');
      const lever = group(breaker, 'Switch', 0, 0, 248, 107);
      lever.keys.y = at([14.12, 162, 'in'], [14.24, -16], [14.35, -4]);
      box(lever, 'Handle', 0, 0, 218, 98, amber).radius = 8;
      for (const y of [-18, 0, 18]) box(lever, 'Grip', 0, y, 142, 9, '#a83f20');
      const arc = glow(breaker, 'Contact flash', 0, -60, 779, 803, amber);
      arc.keys.opacity = at([14.18, 0], [14.27, 1], [14.58, 0]);
    }

    function exterior() {
      const view = group(null, 'Aerial view', 960, 530);
      view.keys.opacity = at([0, 1, 'hold'], [6.8, 0, 'hold'], [22.433, 1]);
      view.keys.y = at([0, 623], [6.8, 568], [22.43, 581], [24.5, 535], [30, 540]);
      view.keys.x = at(
        [0, 1078, 'linear'],
        [6.8, 868],
        [22.433, 922],
        [24.35, 966],
        [24.57, 997],
        [24.72, 954],
        [30, 925]
      );
      view.keys.rotation = at([0, -8, 'linear'], [6.8, 6], [22.433, 4], [24.32, -2], [24.59, 3], [24.81, -4], [30, -8]);
      scale(view, [0, 1.28, 'out'], [6.8, 0.97], [22.433, 1.19], [24.4, 1.08], [24.6, 1.2], [30, 0.94]);
      box(view, 'Night', 0, 0, 3170, 2050, '#0a1a28');
      const tilt = 0.61,
        cos = Math.cos(30 * deg);
      const X = (x, y) => x * cos - y / 2;
      const Y = (x, y) => tilt * (x / 2 + y * cos);
      function plane(parent, name, y = 0) {
        const ground = group(parent, name, 0, y, 1200, 800, { sy: tilt });
        return group(ground, 'Ground plan', 0, 0, 1200, 800, { rotation: 30 });
      }
      const land = plane(view, 'Terrain');
      for (let i = 0; i < 63; i++) {
        const x = Math.sin(i * 137) * 1020,
          y = Math.cos(i * 41) * 830;
        if (Math.abs(x) < 600 && Math.abs(y) < 400) continue;
        box(land, 'Shale', x, y, 106 + (i % 7) * 23, 17 + (i % 4) * 16, i % 2 ? iron : '#0b1221', -52 + 9 * (i % 6));
      }
      box(land, 'Road', 0, 297, 3900, 166, steel);
      box(land, 'Asphalt', 0, 297, 3900, 157, iron);
      for (let i = -13; i <= 13; i++) box(land, 'Center line', i * 110, 297, 54, 6, '#ad9b67');
      const site = group(view, 'Site-13', 0, 0, 1250, 820, { end: 24.5 });
      const yard = plane(site, 'Courtyard');
      box(yard, 'Fence', 0, -104, 1120, 600, edge);
      box(yard, 'Apron', 0, -104, 1102, 580, '#193345');
      for (let i = -5; i <= 5; i++) {
        box(yard, 'Seam', i * 100, -104, 3, 558, iron);
        box(yard, 'Light', i * 100, 188, 31, 8, amber);
      }
      const pad = group(yard, 'Landing pad', 382, 53, 202, 202);
      ring(pad, 'Pad', 202, 6, steel);
      label(pad, 'Helipad', 0, 0, 'H', 133, steel);
      // A projected wall's first column is (a,b), its second is (0,1). Factor this
      // into two rotations with an intermediate scale so every face stays editable.
      function wall(parent, name, x, y, a, b, width, height, color) {
        const p = Math.atan2(b, a + 1),
          q = Math.atan2(b, a - 1);
        const u = Math.hypot(a + 1, b) / 2,
          v = Math.hypot(a - 1, b) / 2;
        const basis = group(parent, name, X(x, y), Y(x, y) - height / 2, width, height, {
          rotation: (p + q) / (2 * deg),
          sx: u + v,
          sy: u - v,
        });
        const face = group(basis, 'Facade', 0, 0, width, height, { rotation: (p - q) / (2 * deg) });
        box(face, 'Brick', 0, 0, width + 2, height, color);
        return face;
      }
      function block(parent, name, x, y, w, d, h, roofColor, truck = false) {
        const building = group(parent, name, X(x, y), Y(x, y), w, d);
        const side = wall(building, 'East', w / 2, 0, 0.5, -tilt * cos, d, h, truck ? steel : ink);
        const face = wall(building, 'South', 0, d / 2, cos, tilt / 2, w, h, truck ? '#99b2be' : '#0c1d31');
        const roof = plane(building, 'Roof', -h);
        box(roof, 'Coping', 0, 0, w, d, roofColor);
        if (truck) {
          box(side, 'Windscreen', 0, -8, d, 15, ink);
          box(face, 'Stripe', 0, 6, w, 9, amber);
          box(face, 'Window', 33, -11, 25, 14, iron);
          box(roof, 'Cross', -18, 0, 33, 10, '#007f86');
          box(roof, 'Cross', -18, 0, 10, 33, '#007f86');
          box(roof, 'Beacon', 27, 0, 14, 46, amber);
          for (const wheel of [-36, 34]) disc(face, 'Wheel', wheel, 21, 24, ink);
        } else {
          box(roof, 'Membrane', 0, 0, w - 23, d - 24, '#27465b');
          box(side, 'Vent', 0, -11, d - 38, 16, iron);
          for (let i = 0; i < 5; i++) {
            const light = box(face, 'Window', (w * (i - 2)) / 5.7, -8, w / 9, 18, ice);
            const t = 4.35 + (x + 360) / 457;
            light.keys.opacity = at([t, 0.89], [t + 0.1, 0.12], [t + 0.26, 0.64], [t + 0.32, 0.04]);
          }
          building.keys.y = at([22.66, building.y], [23.7, building.y + h * 0.34], [24.21, building.y - 25], [24.5, 0]);
          scale(building, [24.14, 1], [24.5, 0.33]);
        }
        return { building, roof };
      }
      const west = block(site, 'West wing', -356, -113, 270, 294, 128, steel);
      const plant = block(site, 'Turbine hall', -19, -253, 347, 230, 163, steel);
      const east = block(site, 'East wing', 347, -225, 262, 263, 94, steel);
      const mast = group(east.building, 'Radio mast', 13, -92, 163, 353);
      disc(mast, 'Footing', 0, 0, 103, iron, 59);
      for (const s of [-1, 1]) {
        line(mast, 'Strut', s * 27, 0, 0, -169, 7, ink);
        line(mast, 'Guy', s * 97, 8, 0, -112, 3, edge);
        box(mast, 'Antenna', s * 38, -133, 8, 63, steel);
      }
      box(mast, 'Spar', 0, -73, 89, 7, ink);
      box(mast, 'Crossbar', 0, -126, 99, 6, ink);
      box(mast, 'Aerial', 0, -122, 7, 183, '#588299');
      disc(mast, 'Signal lamp', 0, -218, 16, amber);
      const beacon = glow(mast, 'Beacon', 0, -218, 140, 142, '#ff4619');
      beacon.keys.opacity = at(
        ...Array.from({ length: 16 }, (_, i) => [i * 0.45, i % 2]),
        [22.43, 0],
        [22.9, 1],
        [23.33, 0]
      );
      const lobby = block(site, 'Entrance hall', -53, 38, 416, 214, 151, steel);
      label(lobby.roof, 'Roof code', 0, 0, '13', 147, white);
      for (const s of [-1, 1]) {
        for (let i = -2; i <= 2; i++) {
          box(lobby.roof, 'Louvre', s * 155, i * 21, 58, 10, iron);
          box(plant.roof, 'Coolant pipe', s * (121 + i * 11), 0, 5, 193, steel);
        }
      }
      box(west.roof, 'Rupture', 0, 0, 184, 192, ink, -8);
      for (let i = -2; i <= 2; i++) box(west.roof, 'Girder', i * 28, 29, 9, 155, '#652d22', i * 11);
      disc(plant.roof, 'Fan housing', 0, 0, 156, steel);
      disc(plant.roof, 'Intake', 0, 0, 137, ink);
      const fan = group(plant.roof, 'Fan', 0, 0, 134, 134);
      fan.keys.rotation = at([0, 0, 'out'], [5.8, 760]);
      for (let i = 0; i < 4; i++) box(fan, 'Blade', 0, 0, 130, 11, edge, i * 45);
      const fire = group(west.building, 'Fire', 5, -133, 440, 437);
      glow(fire, 'Smoke light', 0, -42, 477, 418, '#ff4713');
      for (let i = 0; i < 9; i++) {
        const smoke = disc(fire, 'Smoke', -14 - i * 33, -66 - i * 31, 90 + i * 8, '#061122', 110 + i * 8, 0.72);
        smoke.keys.x = at(
          [0, smoke.x],
          [3.8, smoke.x + 61],
          [6.8, smoke.x - 43],
          [23.2, smoke.x],
          [24.5, smoke.x - 68]
        );
        const tongue = disc(
          fire,
          'Flame',
          54 * Math.sin(i * 27) - 5 * i,
          -9 * i,
          67 - i * 6,
          i % 3 ? amber : gold,
          96 - i * 5
        );
        tongue.rotation = -24 + 13 * Math.sin(i * 5);
        tongue.keys.sy = at(...Array.from({ length: 23 }, (_, j) => [j * 0.3, 1 + 0.68 * Math.cos(j * 14 + i * 41)]));
      }
      glow(fire, 'Ember light', 0, -19, 208, 176, gold, 0.79);
      for (let i = 0; i < 13; i++) {
        const ember = box(fire, 'Ember', -51 + 77 * Math.sin(i * 43), -94 - i * 8, 5, 6 + (i % 9), gold, -33);
        ember.keys.opacity = at([0, i % 2], [1 + i * 0.09, 1 - (i % 2)], [3 + i * 0.09, i % 2], [6.1, 0]);
      }
      const convoy = group(view, 'Convoy', 0, 0, 1050, 310, { end: 6.8 });
      convoy.keys.x = at([0, -330 * cos, 'linear'], [6.8, 1680 * cos]);
      convoy.keys.y = at([0, (-330 * tilt) / 2, 'linear'], [6.8, (1680 * tilt) / 2]);
      for (let i = 0; i < 3; i++) {
        const van = block(convoy, 'Ambulance ' + (i + 1), -234 * i, 333, 116, 64, 46, white, true);
        glow(van.building, 'Headlights', 103, 26, 191, 83, gold, 0.56).rotation = 20;
        const siren = glow(van.building, 'Siren', 22, -31, 188, 170, '#ff4f19');
        siren.keys.opacity = at(...Array.from({ length: 21 }, (_, j) => [j * 0.33, (i + j) % 2]));
      }
      const breach = glow(site, 'Displacement', 0, -91, 1744, 1102, cyan);
      breach.keys.opacity = at([23.47, 0], [24.5, 1]);
      const crater = group(view, 'Crater', 0, 0, 1360, 790, { start: 24.5, sy: tilt });
      disc(crater, 'Crater wall', 0, 0, 1337, edge);
      for (let i = 0; i < 53; i++) {
        const angle = (i * 360) / 53;
        radial(crater, 'Fault', angle, 636 + 36 * Math.sin(i * 41), 113, 87 + (i % 6) * 11, i % 3 ? iron : '#284457');
      }
      for (let i = 0; i < 5; i++) disc(crater, 'Scree', 0, 13 * i, 1208 - i * 38, '#010310', 1208 - i * 38, 0.39);
      const wave = ring(crater, 'Shockwave', 1220, 21, ice);
      scale(wave, [24.5, 1, 'out'], [25.64, 2]);
      wave.keys.opacity = at([24.5, 0.81], [25.6, 0]);
      for (let i = 0; i < 6; i++) {
        const a = i * 60 * deg;
        const cloud = glow(crater, 'Dust', 580 * Math.cos(a), 540 * Math.sin(a), 713, 540, '#62889b', 0.82);
        cloud.keys.opacity = at([24.5, 0.91], [28 + i / 4, 0]);
        cloud.keys.y = at([24.5, cloud.y, 'out'], [29.91, cloud.y - 303]);
        scale(cloud, [24.5, 0.47], [28.2, 1.61]);
      }
      const scan = group(crater, 'Rangefinder', 0, 0, 1290, 190);
      scan.keys.opacity = at([25.5, 0], [25.78, 1]);
      scan.keys.sx = at([25.5, 0.07], [26.63, 1]);
      for (const s of [-1, 1]) {
        box(scan, 'Line', 366 * s, 0, 425, 4, cyan);
        box(scan, 'Limit', 574 * s, 0, 5, 96, cyan);
      }
      const reading = label(crater, 'Diameter', 0, 0, '> 1.0 km', 50, white);
      reading.sy = 1 / tilt;
      reading.keys.opacity = at([26.53, 0], [26.79, 1]);
    }

    function feed() {
      const hud = group(null, 'Transmission', 960, 540);
      const flash = box(hud, 'Discharge', 0, 0, 1920, 1080, white);
      flash.keys.opacity = at([21.46, 0], [21.87, 1, 'hold'], [22.1, 0], [24.34, 0], [24.5, 1], [25, 0]);
      const dropout = group(hud, 'Carrier loss', 0, 0, 1920, 430, { start: 22.1, end: 670 / 30 });
      dropout.keys.y = at([22.1, 0], [22.133, 111], [22.167, -28], [22.267, 39]);
      for (let i = 0; i < 19; i++) {
        box(dropout, 'Noise', Math.sin(i * 31) * 770, (i % 5) * 8, 148 + 137 * (i % 4), 4, ice, 0, 0.52);
      }
      box(hud, 'Header', 0, -497, 1920, 86, ink);
      box(hud, 'Subtitle bar', 0, 485, 1920, 110, ink);
      const status = group(hud, 'Camera feed', 0, -497, 1920, 86);
      status.keys.opacity = at([22, 1, 'hold'], [22.1, 0, 'hold'], [22.433, 1]);
      const led = disc(status, 'Recording', -890, 0, 18, amber);
      led.keys.opacity = at(
        ...Array.from({ length: 25 }, (_, i) => [
          [i, 1, 'hold'],
          [i + 0.7, 0.23, 'hold'],
        ]).flat(),
        [24.9, 0]
      );
      label(status, 'Identifier', -766, 0, 'SCP-1730', 32, white);
      box(status, 'Divider', -644, 0, 2, 32, edge);
      const location = label(status, 'Location', -503, 0, '空中侦察', 27, steel, 251, 'RobotoMedium');
      location.keys.text = at(
        [0, '空中侦察'],
        [6.8, '地下通道'],
        [12.2, '供电控制台'],
        [14.733, '脱粒机舱'],
        [22.433, '空中侦察'],
        [24.5, '站点信号中断']
      );
      for (let i = 0; i < 4; i++) {
        const signal = box(status, 'Reception', 637 + i * 12, 11 - i * 4, 7, 10 + i * 8, cyan);
        signal.keys.opacity = at(
          [0, 1, 'hold'],
          [20.15 + i * 0.14, 0.17],
          [20.67 + i * 0.09, 1],
          [21.6 - i * 0.13, 0.16, 'hold'],
          [22.433, 1, 'hold'],
          [24.5, 0.15]
        );
      }
      const clock = label(status, 'Timecode', 804, 0, 'T+00:00', 29, white);
      clock.keys.text = at(...Array.from({ length: 31 }, (_, i) => [i, 'T+00:' + String(i).padStart(2, '0')]));
      const subtitle = group(hud, 'Radio', 0, 485, 1750, 96);
      const lines = [
        [0.35, 3.55, '指挥部', '动力站在下沉。全员撤离十三号站点！'],
        [3.65, 6.75, 'α-20', '幸存者都上车了。还差两个人。'],
        [7.05, 10.45, '指挥部', 'τ-5、ζ-9，你们怎么还在往下走？'],
        [10.65, 13.95, 'τ-5', '「脱粒机」恢复供电。升到 55 吉瓦。'],
        [14.1, 17.35, '指挥部', '快停下！你们会和整个站点一起被传送走！'],
        [17.55, 20.5, 'ζ-9', '别回来接我们。把人带出去。'],
        [22.7, 24.48, 'α-20', '路面在扭曲！趴下！'],
        [25.5, 29.3, '指挥部', 'τ-5，ζ-9……听到请回答。'],
      ];
      lines.forEach(([start, end, speaker, words]) => {
        const offset = -Math.round(words.length * 18) - 20;
        const row = group(subtitle, speaker + ' • ' + words.slice(0, 6), 0, 0, 1390, 76, {
          start: Math.round(start * 30) / 30,
          end: Math.round(end * 30) / 30,
        });
        row.keys.opacity = at([start, 0], [start + 0.13, 1], [end - 0.12, 1], [end, 0]);
        label(row, 'Call sign', offset, 0, speaker, 35, speaker === '指挥部' ? amber : cyan, 153, 'RobotoMedium');
        label(row, 'Message', 86, 0, words, 37, white, 1340, 'RobotoMedium');
      });
      const shutter = box(hud, 'Fade to black', 0, 0, 1920, 1080, '#000000');
      shutter.keys.opacity = at([0, 1], [0.44, 0], [29, 0], [29.93, 1]);
    }

    exterior();
    chamber();
    tunnel();
    gauge();
    feed();
    return project;
  };
})();
