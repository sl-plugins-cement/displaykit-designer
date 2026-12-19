// Native printing treatments. The source geometry supplies the plates, with marks in
// each plate's local coordinates so projection, motion and masks stay live.
(() => {
  'use strict';
  const { DK } = globalThis;
  const rad = Math.PI / 180;
  const clamp = (v) => DK.clamp(v, 0, 1);
  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const mix = (a, b, u) => a.map((v, i) => v + (b[i] - v) * u);
  const hex = (a) => '#' + a.map((v) => DK.clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('');
  const light = ([r, g, b]) => (0.254 * r + 0.642 * g + 0.104 * b) / 255;
  // Low values are deliberately separated. Most of a dim architectural scene
  // lives in the first third of the source ramp.
  const stocks = {
    dots: ['#100e28', '#1c1740', '#2a3581', '#2958b3', '#198dc4', '#56dede', '#ff6845', '#fff5c1'],
    mosaic: ['#130f21', '#1c1a2c', '#273047', '#4d404b', '#a83738', '#e85436', '#ffad57', '#fff1ca'],
    hatch: ['#090e19', '#122129', '#1f393f', '#385657', '#617d72', '#a5b392', '#ecd7ab', '#fff5d5'],
  };
  const stops = [0, 0.078, 0.171, 0.228, 0.316, 0.49, 0.692, 0.89];

  function pigment(mode, ink, gain) {
    const table = stocks[mode].map(rgb),
      custom = rgb(ink);
    table[7] = mix(table[7], custom, 0.22);
    table[6] = mix(table[6], custom, 0.67);
    for (let i = 1; i < 6; i++)
      table[i] = mix(
        table[i],
        custom.map((c) => c * stops[i]),
        0.13
      );
    const tones = new Map();
    const value = (c) => {
      const v = light(rgb(c));
      // Raise or lower contrast without cutting all detail in dark walls.
      return v === 0 || v === 1 ? v : 1 / (1 + 3 * ((1 - v) / v / 3) ** Math.sqrt(gain / 120));
    };
    const resolve = (c) => {
      if (tones.has(c)) return tones.get(c);
      const v = value(c);
      let k = 1;
      while (k < 7 && v > stops[k]) k++;
      let f = clamp((v - stops[k - 1]) / (stops[k] - stops[k - 1]));
      if (mode === 'mosaic') f = Math.round(f * 2) * 0.5;
      const color = hex(mix(table[k - 1], table[k], f));
      tones.set(c, color);
      return color;
    };
    return { value, resolve, deep: hex(table[0]), paper: hex(table[7]), spot: hex(table[6]) };
  }

  // Find the visible portion of a panel cut by a static rectangular mask.
  // A moving panel is textured over its entire travel, never a single frame.
  function extent(l, parent) {
    const halfX = l.w / 2,
      halfY = l.h / 2;
    let x0 = -halfX,
      x1 = halfX,
      y0 = -halfY,
      y1 = halfY;
    if (
      parent?.type === 'clip' &&
      l.type === 'rect' &&
      !l.radius &&
      l.sx &&
      l.sy &&
      !['x', 'y', 'rotation', 'sx', 'sy'].some((k) => l.keys[k]?.length)
    ) {
      const a = l.rotation * rad,
        c = Math.cos(a),
        s = Math.sin(a);
      const dx = (Math.abs(c) * parent.w + Math.abs(s) * parent.h) / (2 * Math.abs(l.sx));
      const dy = (Math.abs(s) * parent.w + Math.abs(c) * parent.h) / (2 * Math.abs(l.sy));
      const x = -(c * l.x + s * l.y) / l.sx,
        y = (s * l.x - c * l.y) / l.sy;
      x0 = Math.max(x0, x - dx);
      x1 = Math.min(x1, x + dx);
      y0 = Math.max(y0, y - dy);
      y1 = Math.min(y1, y + dy);
    }
    return { x: (x1 + x0) / 2, y: (y1 + y0) / 2, w: Math.max(0, x1 - x0), h: Math.max(0, y1 - y0) };
  }

  // Test the corners of the proposed mark against the true parent silhouette.
  // Ellipses and rounded corners need no second, approximate rectangular mask.
  function inside(l, x, y) {
    if (l.type === 'ellipse') return ((x * 2) / l.w) ** 2 + ((y * 2) / l.h) ** 2 <= 1;
    const r = Math.min(l.radius, l.w / 2, l.h / 2);
    return Math.max(0, Math.abs(x) - l.w / 2 + r) ** 2 + Math.max(0, Math.abs(y) - l.h / 2 + r) ** 2 <= r * r;
  }

  // Print staggered screens. Diameter, not opacity, gives each band its falloff.
  function dots({ l, box: { x, y, w, h }, n, v, stock, mark }) {
    // A narrow screen of progressively smaller dots gives the impression of a
    // dense press without a full raster of marks covering untouched highlights.
    const horizontal = (!x && !y && w > 900 && h > 750) || (w < h && !y);
    const length = horizontal ? h : w,
      depth = horizontal ? w : h;
    const twoSides = !x && !y && depth > 900 && length > 750;
    const count = twoSides ? Math.floor(n / 2) : n;
    const rows = Math.max(2, Math.round(Math.sqrt((0.24 * count * depth) / length)));
    const cols = Math.floor(count / rows);
    const pitch = Math.min(length / (cols + 0.5), depth / (rows + 0.5));
    const tone = v < 0.128 ? stock.spot : stock.deep;
    const anchor = Math.sign(horizontal ? x : y) || 1;
    const bands = twoSides ? [-1, 1] : [anchor];
    for (const sense of bands)
      for (let j = 0; j < rows; j++)
        for (let i = 0; i < cols; i++) {
          const along = pitch * (i - (cols - 1) / 2 + ((j % 2) - 0.5) * 0.5);
          const across = sense * (depth / 2 - pitch * (j + 0.65) * 0.88);
          const cx = x + (horizontal ? across : along),
            cy = y + (horizontal ? along : across);
          const falloff = clamp(1 - (j + 0.1) / rows + (0.24 * along) / length);
          const d = pitch * (0.1 + 0.52 * falloff);
          if (d < 1 || !inside(l, Math.abs(cx) + d / 2, Math.abs(cy) + d / 2)) continue;
          mark('ellipse', 'Screen dot', cx, cy, d, d, tone, v < 0.128 ? 0.36 : 0.65);
        }
  }

  function mosaic({ l, box: { x, y, w, h }, n, v, stock, mark }) {
    // Repeated oblique steps make a cut edge without skewing the source plate.
    const cuts = Math.max(1, Math.floor(n / 2));
    const dy = h / cuts;
    const side = v < 0.26 ? -1 : 1;
    for (let i = 0; i < cuts; i++) {
      const u = (i + 0.5) / cuts,
        cy = y + (u - 0.5) * h;
      let reach = w / 2;
      if (l.type === 'ellipse') {
        const outside = Math.abs(cy) + dy / 2;
        reach = Math.max(0, (l.w / 2) * Math.sqrt(Math.max(0, 1 - ((outside * 2) / l.h) ** 2)));
      } else if (l.radius) reach = Math.max(0, reach - Math.min(l.radius, w / 2));
      if (reach < 2) continue;
      const depth = reach * (0.2 + 0.83 * u + 0.12 * Math.sin(5 * u));
      const bright = reach * (0.04 + 0.34 * (1 - u) ** 2);
      mark('rect', 'Shadow block', x + side * (reach - depth / 2), cy, depth, dy, stock.deep, 0.47);
      mark(
        'rect',
        'Cut edge',
        x - side * (reach - bright / 2),
        cy,
        bright,
        dy,
        v < 0.28 ? stock.spot : stock.paper,
        l.type === 'ellipse' ? 0.16 : 0.39
      );
    }
  }

  // The line family is clipped analytically to a plate, so even a rotating
  // ellipse keeps clean edges in DisplayKit without a texture or a bitmap.
  function hatch({ l, box: { x, y, w, h }, n, v, stock, mark }) {
    const inverted = v < 0.265;
    const angle = (v < 0.2 ? 34 : v < 0.285 ? -42 : 27) * (Math.cos(l.rotation * rad) < 0 ? -1 : 1);
    const first = Math.ceil(n * 0.72);
    function lines(count, deg, secondary) {
      if (!count) return;
      const c = Math.cos(deg * rad),
        s = Math.sin(deg * rad);
      const reach = (Math.abs(s) * w) / 2 + (Math.abs(c) * h) / 2;
      const step = (reach * 2) / count;
      for (let i = 0; i < count; i++) {
        const u = (i + 0.5) / count;
        const p = (u - 0.5) * 2 * reach;
        const x0 = x - s * p,
          y0 = y + c * p;
        const weight = Math.min(w, h) / 210;
        const thickness = Math.min(
          4,
          Math.max(1.1, Math.min(0.22 * step, weight + 1)) * (secondary ? 0.66 : 0.84 + 0.46 * u)
        );
        let a = -Infinity,
          b = Infinity;
        if (l.type === 'ellipse') {
          const rx = l.w / 2 - thickness,
            ry = l.h / 2 - thickness;
          const A = (c / rx) ** 2 + (s / ry) ** 2,
            B = (x0 * c) / (rx * rx) + (y0 * s) / (ry * ry);
          const discriminant = B * B - A * ((x0 / rx) ** 2 + (y0 / ry) ** 2 - 1);
          if (discriminant <= 0) continue;
          a = (-B - Math.sqrt(discriminant)) / A;
          b = (-B + Math.sqrt(discriminant)) / A;
        } else {
          for (const [pos, dir, lim] of [
            [x0 - x, c, w / 2],
            [y0 - y, s, h / 2],
          ]) {
            const r = (lim - thickness / 2) / Math.abs(dir),
              mid = -pos / dir;
            a = Math.max(a, mid - r);
            b = Math.min(b, mid + r);
          }
          if (l.radius) {
            for (let j = 0; j < 2; j++) {
              let z = j ? b : a,
                mid = (a + b) / 2;
              if (inside(l, Math.abs(x0 + c * z) + thickness / 2, Math.abs(y0 + s * z) + thickness / 2)) continue;
              for (let k = 0; k < 9; k++) {
                const q = (z + mid) / 2;
                if (inside(l, Math.abs(x0 + c * q) + thickness / 2, Math.abs(y0 + s * q) + thickness / 2)) mid = q;
                else z = q;
              }
              if (j) b = mid;
              else a = mid;
            }
          }
        }
        if (secondary) b = a + (b - a) * (0.14 + 0.74 * u);
        if (b - a < 3) continue;
        const r = (a + b) / 2;
        mark(
          'rect',
          secondary ? 'Crosshatch' : 'Hatch',
          x0 + c * r,
          y0 + s * r,
          b - a,
          thickness,
          inverted ? stock.paper : stock.deep,
          secondary ? 0.28 : inverted ? 0.36 : 0.63,
          deg
        );
      }
    }
    lines(first, angle, false);
    lines(n - first, angle - 73, true);
  }
  const effects = { dots, mosaic, hatch };

  // Imported flat artwork consists of many parallel runs sharing a paint and
  // parent. Their screen coordinates must agree across the entire colour plate.
  function plates(input) {
    const byParent = new Map();
    for (const l of input) {
      if (!l.parent || l.type !== 'rect' || l.radius || l.rotation || l.keys.rotation || l.keys.x || l.keys.y) continue;
      const entries = byParent.get(l.parent) || [];
      entries.push(l);
      byParent.set(l.parent, entries);
    }
    const result = new Set();
    for (const entries of byParent.values()) {
      if (entries.length < 50) continue;
      const first = entries[0];
      const bottoms = new Set(entries.map((l) => Math.round((l.y + l.h / 2) * 100)));
      const adjacent = entries.filter(
        (l) => l.h < 16 && l.color === first.color && bottoms.has(Math.round((l.y - l.h / 2) * 100))
      );
      if (adjacent.length >= entries.length * 0.75) for (const l of entries) result.add(l.id);
    }
    return result;
  }

  function printRun(l, parent, stock, mode) {
    const { x, y, w, h } = l;
    const marks = [];
    const spread = Math.min(1.6, 0.4 * h);
    let shade = 0;
    const vertical = clamp(y / parent.h + 0.5);
    if (mode === 'mosaic') {
      const edge = parent.w * (0.34 - 0.06 * Math.floor(vertical * 12));
      const covered = DK.clamp(x + w / 2 - edge, 0, w);
      const strength = stock.value(l.color) > 0.88 ? 0.15 : 0.41;
      if (covered >= w * 0.95) shade = strength;
      else if (covered > 1)
        marks.push(['rect', 'Shadow block', (w - covered) / 2, 0, covered, h + spread, stock.deep, strength]);
    }
    return { marks, spread, shade };
  }

  // Intersect parallel rulings with the union of horizontal runs on a plate.
  // Merge touching intervals before emitting strokes to keep the line count
  // proportional to visible detail instead of the number of input strips.
  function screenPlate(output, rows, stock, mode, pitch, budget) {
    const sample = rows[0];
    const v = stock.value(sample.color);
    if (v > 0.84 || !budget) return budget;
    let start = 0,
      end = Infinity;
    for (const l of rows) {
      start = Math.max(start, l.start);
      end = Math.min(end, l.end);
      for (const p of ['sx', 'sy', 'opacity']) {
        const last = l.keys[p]?.at(-1);
        if ((last?.v ?? l[p]) !== 1) return budget;
        if (last) start = Math.max(last.t, start);
      }
    }
    // If separate runs animate in, pull the last plate only after they register.
    if (start >= end) return budget;
    function mark(type, name, x, y, w, h, rotation) {
      if (!budget) return;
      const ink = DK.layer(type, name, {
        parent: sample.parent,
        x,
        y,
        w,
        h,
        rotation,
        start,
        end,
        color: stock.deep,
        opacity: 0.65,
      });
      if (start > sample.start) {
        DK.put(ink, 'opacity', start, 0, 'out');
        DK.put(ink, 'opacity', Math.min(end, start + 0.17), ink.opacity, 'hold');
      }
      output.push(ink);
      budget--;
    }
    const round = mode === 'dots';
    const deg = round ? 0 : v < 0.3 ? -34 : 38;
    const s = Math.sin(deg * rad),
      c = Math.cos(deg * rad);
    const d = round ? pitch : Math.max(8, pitch * 0.44);
    const hit = new Map();
    for (const { x, y, w, h } of rows) {
      const centre = y * c - x * s;
      const extent = (h * c + w * Math.abs(s)) / 2;
      const first = Math.ceil((centre - extent) / d);
      const last = Math.min(first + 256, Math.floor((centre + extent) / d));
      for (let i = first; i <= last; i++) {
        const p = i * d;
        const u = (x + p * s) / c;
        let a = u - w / (2 * c),
          b = u + w / (2 * c);
        if (!round) {
          const z = (y - p * c) / s,
            half = h / (2 * Math.abs(s));
          a = Math.max(a, z - half);
          b = Math.min(b, z + half);
        }
        if (b <= a) continue;
        if (!hit.has(i)) hit.set(i, []);
        hit.get(i).push([a, b]);
      }
    }
    for (const [i, intervals] of hit) {
      if (!budget) break;
      intervals.sort((a, b) => a[0] - b[0]);
      const spans = [];
      for (const [a, b] of intervals) {
        const last = spans.at(-1);
        if (last && a < last[1] + 0.005) last[1] = Math.max(b, last[1]);
        else spans.push([a, b]);
      }
      const p = i * d;
      for (const [a, b] of spans) {
        if (!budget) break;
        if (round) {
          const shift = ((i % 2) * pitch) / 2;
          const size = pitch * (0.41 + 0.17 * Math.sin(0.19 * i));
          for (
            let x = shift + pitch * Math.ceil((a + size / 2 - shift) / pitch);
            budget && x < b - size / 2;
            x += pitch
          )
            mark('ellipse', 'Screen dot', x, p, size, size, 0);
        } else if (b - a > 9) {
          const middle = (a + b) / 2;
          mark(
            'rect',
            'Incised line',
            c * middle - s * p,
            s * middle + c * p,
            b - a - 3,
            Math.min(2.35, d * 0.22),
            deg
          );
        }
      }
    }
    return budget;
  }

  DK.printLook = (plain, children, { mode, ink = '#ffd28a', gain = 120, columns = 112 }) => {
    const input = [plain, ...children];
    const stock = pigment(mode, ink, gain);
    const texture = effects[mode];
    const layers = new Map(input.map((l) => [l.id, l]));
    const boxes = new Map();
    const candidates = [];
    const runs = plates(input);
    const platesByParent = new Map();
    const scale = new Map();
    const depth = new Map();
    const max = (l, p) => l.keys[p]?.reduce((m, k) => Math.max(m, Math.abs(k.v)), 0) ?? Math.abs(l[p]);
    const density = Math.sqrt(columns / 112);
    const cap = mode === 'dots' ? 595 : mode === 'hatch' ? 445 : 235;
    let budget = Math.max(0, Math.min(9900 - input.length, Math.round(density * cap)));
    let areaTotal = 0;
    for (const l of input) {
      const parent = layers.get(l.parent);
      const level = 1 + (depth.get(l.parent) || 0);
      depth.set(l.id, level);
      const area = Math.min(1e12, (scale.get(l.parent) ?? 1) * max(l, 'sx') * max(l, 'sy'));
      scale.set(l.id, area);
      if (!budget || level > 58 || l.hidden || !['rect', 'ellipse'].includes(l.type)) continue;
      if (runs.has(l.id)) {
        areaTotal += l.w * l.h;
        if (!platesByParent.has(l.parent)) platesByParent.set(l.parent, []);
        platesByParent.get(l.parent).push(l);
        continue;
      }
      const box = extent(l, parent);
      const projected = box.w * box.h * area;
      const alpha = max(l, 'opacity');
      if (alpha < 0.4 || Math.min(box.w, box.h) < 48 || projected < 7000) continue;
      if (input.length > 1 && (stock.value(l.color) < 0.075 || Math.max(box.w / box.h, box.h / box.w) > 7)) continue;
      const weight = Math.sqrt(projected);
      candidates.push({ l, box, weight });
    }
    let accents = mode === 'mosaic' && candidates.length ? Math.floor(budget * 0.16) : 0;
    budget -= accents;
    let runBudget = areaTotal ? Math.floor(budget * (candidates.length ? 0.35 : 1)) : 0;
    budget -= runBudget;
    const pitch = Math.max(12 / density, Math.sqrt((areaTotal / Math.max(1, runBudget)) * 1.35));
    candidates.sort((a, b) => b.weight - a.weight);
    const selected = candidates.slice(0, Math.floor(budget / 10));
    let total = selected.reduce((s, e) => s + e.weight, 0);
    for (const obj of selected) {
      const { l, box, weight } = obj;
      const limit = Math.round(density * (mode === 'mosaic' ? 24 : mode === 'hatch' ? 74 : 106));
      const n = Math.min(limit, Math.max(0, Math.round((budget * weight) / total) - 1));
      if (n >= 4) {
        boxes.set(l.id, { l, box, n });
        budget -= n + 1;
      }
      total -= weight;
    }
    const output = [];
    for (const item of input) {
      if (DK.group(item)) {
        output.push(item);
        continue;
      }
      const parent = layers.get(item.parent);
      const run = runs.has(item.id) && parent && depth.get(item.id) < 58 ? printRun(item, parent, stock, mode) : null;
      const paint = (c) => {
        const color = stock.resolve(c);
        if (!run) return color;
        const shade = run.shade + ((mode === 'dots' || mode === 'hatch') && stock.value(c) < 0.8 ? 0.22 : 0);
        return shade ? hex(mix(rgb(color), rgb(stock.deep), shade)) : color;
      };
      const l = { ...item, color: paint(item.color), keys: { ...item.keys } };
      if (run) l.h += run.spread;
      if (l.keys.color) l.keys.color = l.keys.color.map((k) => ({ ...k, v: paint(k.v) }));
      const surface = boxes.get(l.id);
      // An offset spot plate under selected bright strokes creates a narrow
      // registration edge. Shift every position key with the printed stroke.
      if (
        accents &&
        !run &&
        l.parent &&
        item !== plain &&
        l.opacity > 0.65 &&
        stock.value(item.color) > 0.62 &&
        ((l.type === 'rect' && Math.min(l.w, l.h) < 11 && Math.max(l.w, l.h) > 90) ||
          (l.type === 'text' && l.fontSize >= 35))
      ) {
        const offset = l.type === 'text' ? Math.min(5, l.fontSize * 0.065) : Math.min(l.w, l.h) * 0.65;
        const under = { ...l, id: DK.uid(), name: 'Spot plate', keys: { ...l.keys }, color: '#ba3428' };
        delete under.keys.color;
        for (const p of ['x', 'y']) {
          under[p] += offset;
          if (under.keys[p]) under.keys[p] = under.keys[p].map((k) => ({ ...k, v: k.v + offset }));
        }
        output.push(under);
        accents--;
      }
      if (!surface && (!run?.marks.length || runBudget <= 1)) {
        output.push(l);
        continue;
      }
      const root = { ...l, type: 'group', keys: { ...l.keys } };
      delete root.keys.color;
      output.push(root);
      output.push({
        ...l,
        id: DK.uid(),
        name: 'Base ink',
        parent: root.id,
        x: 0,
        y: 0,
        sx: 1,
        sy: 1,
        rotation: 0,
        opacity: 1,
        keys: l.keys.color ? { color: l.keys.color } : {},
      });
      const mark = (type, name, x, y, w, h, color, opacity, rotation = 0) => {
        if (w < 0.001 || h < 0.001) return;
        output.push(
          DK.layer(type, name, {
            parent: root.id,
            x,
            y,
            w,
            h,
            color,
            opacity,
            rotation,
            start: l.start,
            end: l.end,
          })
        );
      };
      if (run) {
        runBudget--;
        for (const args of run.marks) {
          if (!runBudget) break;
          mark(...args);
          runBudget--;
        }
      } else texture({ ...surface, v: stock.value(item.color), stock, mark });
    }
    if (mode !== 'mosaic')
      for (const rows of platesByParent.values()) runBudget = screenPlate(output, rows, stock, mode, pitch, runBudget);
    return output;
  };
})();
