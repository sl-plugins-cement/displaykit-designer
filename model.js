'use strict';
globalThis.DK = (() => {
  let serial = 0;
  const uid = () => 'l' + Date.now().toString(36) + '_' + (++serial).toString(36);
  const props = {
    x: 'Position X',
    y: 'Position Y',
    sx: 'Scale X',
    sy: 'Scale Y',
    rotation: 'Rotation',
    opacity: 'Opacity',
    color: 'Fill',
    text: 'Text',
  };
  const types = {
    group: 'Group',
    clip: 'Mask',
    rect: 'Rectangle',
    ellipse: 'Ellipse',
    ring: 'Ring',
    glow: 'Glow',
    text: 'Text',
  };
  const group = (l) => l && ['group', 'clip'].includes(l.type);
  const clamp = (x, min, max) => Math.max(min, Math.min(max, x));
  const round = (x) => Math.round(x * 10000) / 10000;
  const layer = (type, name, options) => ({
    id: uid(),
    name,
    type,
    parent: null,
    hidden: false,
    locked: false,
    x: 0,
    y: 0,
    w: 160,
    h: 160,
    rotation: 0,
    sx: 1,
    sy: 1,
    opacity: 1,
    color: '#ffffff',
    thickness: 8,
    radius: 0,
    text: '',
    fontSize: 48,
    font: 'RobotoMonoBold',
    start: 0,
    end: 30,
    keys: {},
    ...options,
  });
  const blank = () => ({
    version: 1,
    name: 'Untitled sequence',
    duration: 10,
    fps: 30,
    background: '#0b111c',
    layers: [],
    markers: [],
    audioPath: '',
    credit: '',
  });
  function ease(e, t) {
    if (Array.isArray(e)) {
      const bez = (u, a, b) => 3 * (1 - u) * u * ((1 - u) * a + u * b) + u * u * u;
      let lo = 0,
        hi = 1;
      for (let i = 0; i < 20; ++i) {
        const mid = (lo + hi) / 2;
        if (bez(mid, e[0], e[2]) < t) lo = mid;
        else hi = mid;
      }
      return bez((lo + hi) / 2, e[1], e[3]);
    }
    switch (e) {
      case 'hold':
        return 0;
      case 'smooth':
        return t * t * (3 - 2 * t);
      case 'in':
        return t * t;
      case 'out':
        return t * (2 - t);
      default:
        return t;
    }
  }
  function value(l, p, time) {
    const k = l.keys[p];
    if (!k?.length) return l[p];
    if (time <= k[0].t) return k[0].v;
    let lo = 0,
      hi = k.length;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (k[mid].t <= time) lo = mid;
      else hi = mid;
    }
    const a = k[lo],
      b = k[hi];
    if (p === 'text' || !b || time === a.t) return a.v;
    const u = ease(a.e, (time - a.t) / (b.t - a.t));
    const lerp = (v, w) => v + (w - v) * u;
    if (p === 'color')
      return (
        '#' +
        [1, 3, 5]
          .map((i) =>
            clamp(Math.round(lerp(parseInt(a.v.slice(i, i + 2), 16), parseInt(b.v.slice(i, i + 2), 16))), 0, 255)
              .toString(16)
              .padStart(2, '0')
          )
          .join('')
      );
    return lerp(a.v, b.v);
  }
  function put(l, p, t, v, e) {
    const track = (l.keys[p] ||= []);
    if (!track.length || t > track.at(-1).t + 1e-6) {
      const key = { t, v, e: e || 'smooth' };
      track.push(key);
      return key;
    }
    const i = track.findIndex((k) => k.t >= t - 1e-6);
    if (i >= 0 && Math.abs(track[i].t - t) < 1e-6) {
      track[i].v = v;
      if (e) track[i].e = e;
      return track[i];
    }
    const key = { t, v, e: e || 'smooth' };
    track.splice(i < 0 ? track.length : i, 0, key);
    return key;
  }
  // The rendered tree and hierarchy use the same sibling order, even after reparenting.
  function tree(project) {
    const layers = new Map(),
      byParent = new Map();
    for (const l of project.layers) {
      layers.set(l.id, l);
      if (!byParent.has(l.parent)) byParent.set(l.parent, []);
      byParent.get(l.parent).push(l);
    }
    const children = (id = null) => byParent.get(id) || [];
    const ancestors = (l) => {
      const a = [];
      for (let p = layers.get(l?.parent); p; p = layers.get(p.parent)) a.push(p);
      return a;
    };
    const family = (l) => [l, ...children(l.id).flatMap(family)];
    const roots = (selection) => selection.filter((l) => !ancestors(l).some((p) => selection.includes(p)));
    return { layers, children, ancestors, family, roots };
  }
  const numeric = (v, min = -1e7, max = 1e7) => typeof v === 'number' && isFinite(v) && v >= min && v <= max;
  const hex = (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
  const str = (v, max = 4096) => typeof v === 'string' && v.length <= max;
  function freezeSelection(doc, selection, time) {
    // Keep ancestor transforms and rectangular masks for the still used by slice effects.
    const subset = new Set(),
      graph = tree(doc);
    for (const l of graph.roots(selection))
      for (const item of [...graph.ancestors(l), ...graph.family(l)]) subset.add(item);
    return doc.layers
      .filter((l) => subset.has(l))
      .map((l) => {
        const pose = { ...l, start: 0, end: doc.duration, keys: {} };
        for (const p in l.keys) pose[p] = value(l, p, time);
        if (time < l.start || (time >= l.end && l.end < doc.duration)) pose.opacity = 0;
        return pose;
      });
  }
  function validate(doc) {
    const check = (ok, msg) => {
      if (!ok) throw Error('Invalid project · ' + msg);
    };
    check(
      doc?.version === 1 &&
        str(doc.name, 256) &&
        numeric(doc.duration, 0.1, 3600) &&
        Number.isInteger(doc.fps) &&
        numeric(doc.fps, 1, 120) &&
        hex(doc.background) &&
        str(doc.audioPath) &&
        str(doc.credit || '') &&
        Array.isArray(doc.layers) &&
        doc.layers.length <= 10000 &&
        Array.isArray(doc.markers),
      'settings'
    );
    if (doc.look !== undefined) check(globalThis.DK.validLook?.(doc.look), 'scene style');
    if (doc.beats)
      check(
        numeric(doc.beats.bpm, 20, 320) &&
          numeric(doc.beats.offset, 0, 3600) &&
          [0.25, 0.5, 1, 2, 3, 4].includes(doc.beats.division) &&
          typeof doc.beats.snap === 'boolean',
        'beat grid'
      );
    for (const m of doc.markers) check(str(m.name, 256) && numeric(m.time, 0, doc.duration), 'marker');
    const seen = new Set();
    for (const l of doc.layers) {
      check(
        l &&
          Object.hasOwn(types, l.type) &&
          str(l.type) &&
          str(l.name, 256) &&
          str(l.id, 100) &&
          /^[a-z0-9_-]+$/i.test(l.id) &&
          !seen.has(l.id),
        'layer'
      );
      if (l.look !== undefined) check(globalThis.DK.validLook?.(l.look), 'render style on ' + l.name);
      seen.add(l.id);
      check(
        (l.parent === null || str(l.parent, 100)) &&
          typeof l.hidden === 'boolean' &&
          typeof l.locked === 'boolean' &&
          numeric(l.w, 0.001) &&
          numeric(l.h, 0.001) &&
          numeric(l.thickness, 0) &&
          numeric(l.radius, 0) &&
          numeric(l.fontSize, 1, 5000) &&
          ['RobotoMonoBold', 'RobotoMedium'].includes(l.font) &&
          numeric(l.start, 0, 3600) &&
          numeric(l.end, l.start, 3600) &&
          l.keys &&
          l.keys.constructor === Object,
        'dimensions or timing on ' + l.name
      );
      const valid = (p, v) => (p === 'color' ? hex(v) : p === 'text' ? str(v) : numeric(v));
      for (const p in props) check(valid(p, l[p]), p + ' on ' + l.name);
      for (const [p, keys] of Object.entries(l.keys)) {
        check(Object.hasOwn(props, p) && Array.isArray(keys), 'track');
        let t = -1;
        for (const k of keys) {
          const e = k.e;
          check(
            numeric(k.t, 0, 3600) &&
              k.t > t &&
              valid(p, k.v) &&
              (['in', 'out', 'hold', 'linear', 'smooth'].includes(e) ||
                (Array.isArray(e) &&
                  e.length === 4 &&
                  e.every((v, i) => (i % 2 ? numeric(v, -5, 5) : numeric(v, 0, 1))))),
            'keyframes on ' + l.name
          );
          t = k.t;
        }
      }
    }
    const { layers } = tree(doc);
    for (let l of doc.layers) {
      let depth = 0;
      while (l.parent !== null) {
        l = layers.get(l.parent);
        check(group(l) && ++depth <= 64, 'parent, nested depth or cycle');
      }
    }
    return doc;
  }
  return { uid, layer, blank, tree, freezeSelection, props, types, group, ease, clamp, round, value, put, validate };
})();
