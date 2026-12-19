'use strict';
const historyStack = [],
  future = [],
  storageKey = 'displaykit-designer-v1';
let before, clipboard, saveTimer;
function snapshot() {
  return { data: JSON.stringify(S.doc), audio: Timeline.audio(), sel: [...S.sel], time: S.time };
}
function begin() {
  stop();
  before = snapshot();
}
function commit() {
  try {
    DK.validate(S.doc);
  } catch (err) {
    restore(before);
    toast(err.message);
    return;
  }
  S.tree = DK.tree(S.doc);
  const data = JSON.stringify(S.doc);
  if (before && (data !== before.data || before.audio !== Timeline.audio())) {
    historyStack.push(before);
    future.length = 0;
    if (historyStack.length > 70 || historyStack.length * data.length > 36e6) historyStack.shift();
    autosave();
  }
  before = null;
  refresh();
}
function edit(fn) {
  begin();
  try {
    fn();
  } catch (err) {
    restore(before);
    throw err;
  }
  commit();
}
function restore(state) {
  stop();
  S.doc = JSON.parse(state.data);
  Timeline.setAudio(state.audio);
  S.time = state.time;
  S.sel = state.sel;
  S.keys = [];
  before = null;
  S.tree = DK.tree(S.doc);
  refresh();
  autosave();
}
let statusKey = '',
  statusCheck = false;
function updateStatus(key = statusKey, check = statusCheck) {
  statusKey = key;
  statusCheck = check;
  $('#status').innerHTML = (check ? icon('check', 13) + ' ' : '') + esc(tr(key));
}
function autosave() {
  clearTimeout(saveTimer);
  updateStatus('Saving…', false);
  saveTimer = setTimeout(persist, 350);
}
function persist() {
  clearTimeout(saveTimer);
  saveTimer = null;
  try {
    localStorage.setItem(storageKey, JSON.stringify({ doc: S.doc, time: S.time, sel: S.sel }));
    updateStatus('Saved locally', true);
  } catch {
    updateStatus('Use Save to keep edits', false);
  }
}
window.addEventListener('pagehide', () => {
  if (saveTimer) persist();
});
function refreshFrame() {
  Palette.refresh();
  Stage.render();
  Timeline.frame();
  Inspector.frame();
}
function refresh(reveal = false) {
  S.sel = S.sel.filter((id) => L(id));
  S.keys = S.keys.filter(({ l, p, k }) => L(l.id) === l && l.keys[p]?.includes(k));
  $('#name').textContent = S.doc.name;
  const mode = current()?.look?.mode || S.doc.look?.mode;
  $('#look').textContent = tr(mode ? DK.looks[mode] : 'Render style');
  $('#look').classList.toggle('active', !!mode);
  $('[data-act="undo"]').disabled = !historyStack.length;
  $('[data-act="redo"]').disabled = !future.length;
  Palette.refresh();
  drawLayers(reveal);
  Inspector.render();
  Timeline.render(reveal);
  Stage.render();
}
function toggle(id, extend) {
  if (!extend) return [id];
  return S.sel.includes(id) ? S.sel.filter((a) => a !== id) : [...S.sel, id];
}
function select(ids, reveal = true) {
  stop();
  S.sel = ids;
  S.keys = [];
  S.showBox = true;
  S.panel = 'properties';
  if (reveal) for (const l of selected()) for (const p of S.tree.ancestors(l)) S.collapsed.delete(p.id);
  refresh(reveal);
}
function change(l, p, v) {
  if (typeof v === 'number') {
    if (!isFinite(v)) return;
    v = round(clamp(v, p === 'opacity' ? 0 : -1e6, p === 'opacity' ? 1 : 1e6));
  }
  if (!Object.hasOwn(props, p)) {
    l[p] = v;
    return;
  }
  if (l.keys[p]?.length || S.auto) {
    if (!l.keys[p]?.length && S.time > l.start) put(l, p, l.start, l[p]);
    put(l, p, S.time, v);
  } else l[p] = v;
}
function removeKey({ l, p, k }) {
  if (!l.keys[p] || frozen(l)) return;
  l.keys[p] = l.keys[p].filter((a) => a !== k);
  if (!l.keys[p].length) {
    l[p] = k.v;
    delete l.keys[p];
  }
}
function dedupe(layers) {
  for (const l of layers)
    for (const p in l.keys) l.keys[p] = [...new Map(l.keys[p].map((k) => [k.t, k])).values()].sort((a, b) => a.t - b.t);
}
function shiftProp(l, p, amount) {
  l[p] += amount;
  for (const k of l.keys[p] || []) k.v += amount;
}
function added(list) {
  S.doc.layers.push(...list);
  S.tree = DK.tree(S.doc);
  for (const l of list) if (group(l)) S.collapsed.add(l.id);
  const roots = S.tree.roots(list);
  S.sel = roots.map((l) => l.id);
  for (const l of roots) for (const p of S.tree.ancestors(l)) S.collapsed.delete(p.id);
  S.keys = [];
  S.showBox = true;
  S.panel = 'properties';
  $('#filter').value = '';
  tab('layers');
}
function addLayer(type, options = {}) {
  const name = type === 'line' ? 'Line' : types[type];
  const props = { x: 960, y: 540, end: S.doc.duration, color: Palette.color(type), w: 210, h: 210 };
  if (type === 'text') Object.assign(props, { w: 540, h: 88, text: 'New caption' });
  if (type === 'line') Object.assign(props, { w: 300, h: 6 });
  if (type === 'glow') Object.assign(props, { w: 400, h: 400 });
  if (type === 'group' || type === 'clip') Object.assign(props, { w: 600, h: 400 });
  edit(() => added([DK.layer(type === 'line' ? 'rect' : type, name, { ...props, ...options })]));
  if (type === 'text') $('#caption')?.select();
  if (type === 'clip') toast('Drag layers onto this mask in the Layers panel');
}
function drawLayers(reveal) {
  const filter = $('#filter').value.trim().toLowerCase(),
    el = $('#layers');
  const matches = new Set();
  if (filter)
    for (const l of S.doc.layers)
      if (l.name.toLowerCase().includes(filter)) {
        matches.add(l);
        for (const p of S.tree.ancestors(l)) matches.add(p);
      }
  const rows = [];
  function visit(l, depth) {
    if (filter && !matches.has(l)) return;
    const nested = S.tree.children(l.id),
      open = filter || !S.collapsed.has(l.id);
    const state = (S.sel.includes(l.id) ? ' sel' : '') + (l.hidden ? ' muted' : '');
    rows.push(
      '<div draggable="true" data-id="' +
        l.id +
        '" style="--tint:' +
        tint(l) +
        ';padding-left:' +
        Math.min(100, 6 + depth * 14) +
        'px" class="layer' +
        state +
        '">' +
        '<button class="fold ' +
        (open ? 'open' : '') +
        '" data-do="fold">' +
        (nested.length ? icon('chev', 13) : '') +
        '</button>' +
        icon(l.type, 15) +
        '<span title="' +
        esc(l.name) +
        '">' +
        esc(l.name) +
        '</span>' +
        '<button class="visibility ' +
        (l.hidden ? 'fixed' : '') +
        '" data-do="eye" title="' +
        tr('Visibility') +
        '">' +
        icon(l.hidden ? 'hidden' : 'eye', 14) +
        '</button>' +
        '<button class="locking ' +
        (l.locked ? 'fixed' : '') +
        '" data-do="lock" title="' +
        tr('Lock') +
        '">' +
        icon(l.locked ? 'lock' : 'unlock', 13) +
        '</button></div>'
    );
    if (open) for (const child of [...nested].reverse()) visit(child, depth + 1);
  }
  for (const l of [...S.tree.children()].reverse()) visit(l, 0);
  el.innerHTML =
    rows.join('') ||
    '<div class="empty">' +
      tr(filter ? 'No matching layers' : 'Draw on the stage or choose a rig from the Library.') +
      '</div>';
  const target = el.querySelector('.sel');
  if (reveal && target)
    el.scrollTop += target.getBoundingClientRect().top - el.getBoundingClientRect().top - el.clientHeight * 0.55;
}
const list = $('#layers');
$('#filter').oninput = () => drawLayers(false);
list.onclick = (e) => {
  const row = e.target.closest('[data-id]');
  if (!row) return;
  const l = L(row.dataset.id);
  switch (e.target.closest('button')?.dataset.do) {
    case 'fold':
      if (S.collapsed.has(l.id)) S.collapsed.delete(l.id);
      else S.collapsed.add(l.id);
      drawLayers(false);
      break;
    case 'eye':
      edit(() => (l.hidden = !l.hidden));
      break;
    case 'lock':
      edit(() => (l.locked = !l.locked));
      break;
    default:
      selectRow(l.id, e);
  }
};
list.oncontextmenu = (e) => {
  e.preventDefault();
  const row = e.target.closest('[data-id]');
  if (row && !S.sel.includes(row.dataset.id)) select([row.dataset.id], false);
  layerMenu(e);
};
// Shift selects the visible rows from a fixed anchor, even after narrowing or reversing the range.
let rangeAnchor;
function selectRow(id, e, timeline = false) {
  const extend = e.ctrlKey || e.metaKey;
  if (!e.shiftKey) {
    select(toggle(id, extend), timeline);
    rangeAnchor = current()?.id;
    return;
  }
  const anchor = S.sel.includes(rangeAnchor) ? rangeAnchor : current()?.id;
  const visible = timeline
    ? $$('#tracks [data-track]:not(.sub)').map((row) => row.dataset.track)
    : $$('#layers [data-id]').map((row) => row.dataset.id);
  select(LayerOrder.range(visible, anchor, id, extend ? S.sel : []), timeline);
  rangeAnchor = S.sel.includes(anchor) ? anchor : id;
}

const panel = $('#layerPanel');
const rootDrop = $('#rootDrop');
let moving = null;
list.ondragstart = (e) => {
  const row = e.target.closest('[data-id]');
  const id = row?.dataset.id;
  if (!id || frozen(L(id))) return e.preventDefault();
  stop();
  moving = LayerOrder.movable(S.tree, S.sel.includes(id) ? S.sel : [id]);
  e.dataTransfer.setData('text/plain', id);
  e.dataTransfer.effectAllowed = 'move';
  const ids = new Set(moving.map((l) => l.id));
  for (const r of list.children) r.classList.toggle('moving', ids.has(r.dataset.id));
  rootDrop.textContent = tr('Move to top level') + ' · ' + moving.length;
  panel.classList.add('movingLayers');
};
function dropState(e) {
  const row = e.target.closest('[data-id]');
  if (!row) {
    if (e.target === list || e.target === rootDrop) return { row: rootDrop, action: 'nest' };
    return null;
  }
  const target = L(row.dataset.id);
  const r = row.getBoundingClientRect();
  const u = (e.clientY - r.top) / r.height;
  if (group(target) && u >= 0.2 && u <= 0.8) return { row, parent: target, action: 'nest' };
  return { row, parent: L(target.parent), sibling: target, action: u < 0.5 ? 'above' : 'below' };
}
function clearDrop() {
  panel.querySelector('.above,.below,.nest')?.classList.remove('above', 'below', 'nest');
}
function clearDrag() {
  moving = null;
  clearDrop();
  panel.classList.remove('movingLayers');
  for (const item of list.querySelectorAll('.moving')) item.classList.remove('moving');
}
panel.ondragover = (e) => {
  if (!moving) return;
  const drop = dropState(e);
  clearDrop();
  if (!drop || !LayerOrder.canDrop(S.tree, moving, drop.parent, drop.sibling)) {
    e.dataTransfer.dropEffect = 'none';
    return;
  }
  e.preventDefault();
  e.dataTransfer.dropEffect = 'move';
  drop.row.classList.add(drop.action);
};
panel.ondragleave = (e) => {
  if (!panel.contains(e.relatedTarget)) clearDrop();
};
list.ondragend = clearDrag;
panel.ondrop = (e) => {
  if (!moving) return;
  e.preventDefault();
  const items = moving;
  const drop = dropState(e);
  clearDrag();
  if (drop) reparent(items, drop.parent, drop.sibling, drop.action);
};

// Convert the playhead pose into the destination's local coordinates. Offset the tracks together
// so their timing survives, and let the new parent drive motion on subsequent frames.
function reparent(items, parent, sibling, action) {
  if (!LayerOrder.canDrop(S.tree, items, parent, sibling)) {
    toast('Choose an unlocked parent outside this layer');
    Inspector.render();
    return;
  }
  const next = parent?.id ?? null;
  const inverse = parent ? Stage.world(parent).inverse() : new DOMMatrix();
  const poses = [];
  for (const l of items) {
    if (l.parent === next) continue;
    const basis = inverse.multiply(Stage.parentMatrix(l));
    const pos = basis.transformPoint({ x: value(l, 'x', S.time), y: value(l, 'y', S.time) });
    if (!Number.isFinite(pos.x + pos.y)) {
      toast('Cannot parent to a zero-scale layer');
      Inspector.render();
      return;
    }
    // A rotated, non-uniform scale can create shear. Preserve the local X axis and signed area
    // in that case, since DisplayKit only supports rotation and two scale axes.
    const angle = value(l, 'rotation', S.time);
    const axes = basis.rotate(angle);
    const sx = Math.hypot(axes.a, axes.b);
    const sy = sx ? (axes.a * axes.d - axes.b * axes.c) / sx : Math.hypot(axes.c, axes.d);
    const delta = sx ? (Math.atan2(axes.b, axes.a) * 180) / Math.PI - angle : 0;
    poses.push({ l, pos, sx, sy, rotation: delta - Math.round(delta / 360) * 360 });
  }
  edit(() => {
    for (const { l, pos, sx, sy, rotation } of poses) {
      for (const p of ['x', 'y']) shiftProp(l, p, pos[p] - value(l, p, S.time));
      if (Math.abs(rotation) > 1e-9) shiftProp(l, 'rotation', rotation);
      for (const [p, factor] of [
        ['sx', sx],
        ['sy', sy],
      ]) {
        if (Math.abs(factor - 1) < 1e-9) continue;
        l[p] *= factor;
        for (const k of l.keys[p] || []) k.v *= factor;
      }
      l.parent = next;
    }
    S.doc.layers = LayerOrder.insert(S.doc.layers, items, sibling, action === 'above');
    if (parent) {
      S.collapsed.delete(parent.id);
      for (const group of [parent, ...S.tree.ancestors(parent)]) S.expanded.add(group.id);
    }
    S.sel = items.map((l) => l.id);
    S.keys = [];
    S.showBox = true;
  });
}
function reorder(forward, all = false) {
  const items = LayerOrder.movable(S.tree, S.sel);
  if (!items.length) return;
  edit(() => LayerOrder.arrange(S.doc.layers, items, forward, all));
  list.querySelector('.sel')?.scrollIntoView({ block: 'nearest' });
}
function makeGroup(type = 'group') {
  const items = editable();
  if (!items.length) {
    addLayer(type);
    return;
  }
  if (items.some((l) => l.parent !== items[0].parent)) {
    toast('Select siblings under the same parent');
    return;
  }
  const corners = items.flatMap((l) =>
    Stage.corners(
      new DOMMatrix()
        .translate(value(l, 'x', S.time), value(l, 'y', S.time))
        .rotate(value(l, 'rotation', S.time))
        .scale(value(l, 'sx', S.time), value(l, 'sy', S.time)),
      l.w,
      l.h
    )
  );
  const axis = (p) => [Math.min(...corners.map((c) => c[p])), Math.max(...corners.map((c) => c[p]))];
  const [x, r] = axis('x'),
    [y, b] = axis('y');
  const g = DK.layer(type, type === 'clip' ? 'Clipping mask' : 'Group', {
    parent: items[0].parent,
    x: (x + r) / 2,
    y: (y + b) / 2,
    w: Math.max(1, r - x),
    h: Math.max(1, b - y),
    end: S.doc.duration,
  });
  edit(() => {
    const a = S.doc.layers;
    a.splice(Math.max(...items.map((l) => a.indexOf(l))) + 1, 0, g);
    for (const l of items) {
      l.parent = g.id;
      shiftProp(l, 'x', -g.x);
      shiftProp(l, 'y', -g.y);
    }
    S.sel = [g.id];
    S.keys = [];
    S.showBox = true;
  });
}
function copy(asLayers = false) {
  if (S.keys.length && !asLayers) {
    clipboard = { keys: S.keys.map(({ l, k, p }) => ({ id: l.id, k: structuredClone(k), p })) };
  } else {
    const items = editable();
    if (!items.length) return false;
    clipboard = {
      layers: structuredClone(items.flatMap((l) => S.tree.family(l))),
      roots: items.map((l) => l.id),
      positions: new Map(items.map((l) => [l.id, Stage.pt(Stage.world(l))])),
      credit: S.doc.credit,
    };
  }
  return true;
}
function cloneLayers(data, x, y, angle = 0, time = 0) {
  const ids = new Map(data.layers.map((l) => [l.id, DK.uid()]));
  const layers = structuredClone(data.layers);
  for (const l of layers) {
    if (data.roots.includes(l.id)) {
      if (l.parent && !L(l.parent)) {
        const pos = data.positions.get(l.id);
        for (const p of ['x', 'y']) shiftProp(l, p, pos[p] - value(l, p, S.time));
        l.parent = null;
      }
      shiftProp(l, 'x', x);
      shiftProp(l, 'y', y);
      shiftProp(l, 'rotation', angle);
    } else l.parent = ids.get(l.parent);
    l.id = ids.get(l.id);
    l.start = clamp(l.start + time, 0, S.doc.duration);
    l.end = clamp(l.end + time, l.start, S.doc.duration);
    for (const { k } of Timeline.entries(l)) k.t = clamp(k.t + time, 0, S.doc.duration);
  }
  dedupe(layers);
  return layers;
}
function paste() {
  if (!clipboard) return;
  edit(() => {
    if (clipboard.layers) {
      added(cloneLayers(clipboard, 32, 32));
      if (clipboard.credit && !S.doc.credit) S.doc.credit = clipboard.credit;
    } else {
      const items = clipboard.keys,
        t = Math.min(...items.map((a) => a.k.t));
      const single = items.every((a) => a.id === items[0].id);
      S.keys = [];
      for (const a of items) {
        const l = single && current() ? current() : L(a.id);
        if (!l || frozen(l)) continue;
        S.keys.push({ l, p: a.p, k: put(l, a.p, snapTime(a.k.t - t + S.time), a.k.v, a.k.e) });
      }
    }
  });
}
function arrayDialog() {
  if (!copy(true)) return toast('Select an unlocked layer first');
  const data = clipboard;
  const anchor = L(data.roots[0]);
  if (data.roots.some((id) => L(id).parent !== anchor.parent))
    return toast('Choose siblings under the same parent to repeat');
  modal(
    'Repeat selection',
    '<p>' +
      tr(
        'Set the offset for each new copy. Rotation moves copies along a circle around the first layer’s local origin plus the pivot offset.'
      ) +
      '</p>' +
      field('count', 'Copies', 5, 'number', 'min="1" max="200"') +
      [
        ['x', 'X step', 60],
        ['y', 'Y step', 0],
        ['a', 'Angle step (°)', 0],
        ['px', 'Pivot X', 0],
        ['py', 'Pivot Y', 0],
        ['t', 'Delay (s)', 0],
      ]
        .map(([k, n, v]) => field(k, n, v, 'number', 'step="any"'))
        .join(''),
    (v) => {
      if (data.layers.length * v.count + S.doc.layers.length > 10000)
        throw Error('Reduce copies to stay under 10,000 layers');
      edit(() => {
        const copies = [];
        for (let i = 1; i <= +v.count; i++) {
          const a = (i * v.a * Math.PI) / 180;
          const x = i * v.x + v.px * (1 - Math.cos(a)) + v.py * Math.sin(a);
          const y = i * v.y + v.py * (1 - Math.cos(a)) - v.px * Math.sin(a);
          const list = cloneLayers(data, x, y, i * v.a, i * v.t);
          for (const [j, l] of list.entries()) {
            const source = data.layers[j];
            if (!data.roots.includes(source.id)) continue;
            const dx = value(source, 'x', S.time) - value(anchor, 'x', S.time);
            const dy = value(source, 'y', S.time) - value(anchor, 'y', S.time);
            shiftProp(l, 'x', dx * (Math.cos(a) - 1) - dy * Math.sin(a));
            shiftProp(l, 'y', dx * Math.sin(a) + dy * (Math.cos(a) - 1));
          }
          copies.push(...list);
        }
        added(copies);
      });
    },
    'Create copies'
  );
}
function layerMenu(e) {
  menu(
    e.currentTarget instanceof HTMLButtonElement
      ? e.currentTarget
      : { left: e.clientX, bottom: e.clientY, top: e.clientY },
    [
      ['Group', controls.group, 'Ctrl G', 'group'],
      ['Clip selection', () => makeGroup('clip'), '', 'clip'],
      ['Repeat…', arrayDialog, '', 'library'],
      null,
      ['Duplicate', controls.duplicate, 'Ctrl D', 'duplicate'],
      ['Copy', () => copy(), 'Ctrl C'],
      ['Paste', paste, 'Ctrl V'],
      null,
      ['Bring to front', controls.front, 'Shift ]', 'front'],
      ['Bring forward', controls.up, ']', 'up'],
      ['Send backward', controls.down, '[', 'down'],
      ['Send to back', controls.back, 'Shift [', 'back'],
      ...(selected().some((l) => l.parent) ? [['Move to top level', controls.toRoot, '', 'outdent']] : []),
      null,
      ['Delete', controls.delete, 'Del', 'delete'],
    ]
  );
}
function remove() {
  edit(() => {
    if (S.keys.length) {
      for (const a of S.keys) removeKey(a);
      S.keys = [];
    } else {
      const doomed = new Set(editable().flatMap((l) => S.tree.family(l)));
      S.doc.layers = S.doc.layers.filter((l) => !doomed.has(l));
      S.sel = [];
    }
  });
}
function project(doc, example = false, recovery = null) {
  stop();
  DK.validate(doc);
  Timeline.clearAudio();
  S.doc = doc;
  rigMemory.clear();
  consoleTheme = null;
  nextAction = 'edit';
  S.tree = DK.tree(doc);
  S.panel = 'properties';
  S.showBox = false;
  S.time = recovery ? clamp(recovery.time, 0, doc.duration) : example ? 18 : 0;
  const focus = doc.layers.find((l) => l.name === 'Reactor core') || doc.layers.at(-1);
  S.sel = recovery ? recovery.sel : focus ? [focus.id] : [];
  S.expanded.clear();
  S.keys = [];
  S.collapsed = new Set(doc.layers.filter(group).map((l) => l.id));
  for (const l of selected()) for (const a of S.tree.ancestors(l)) S.collapsed.delete(a.id);
  historyStack.length = 0;
  future.length = 0;
  before = null;
  S.tZoom = 1;
  $('#tz').value = 0;
  $('#filter').value = '';
  $('#tracks').scrollTop = 0;
  $('#tracks').scrollLeft = 0;
  Stage.tool('select');
  controls.fit();
  tab('layers');
  refresh(true);
  if (example) updateStatus('Example', false);
  else if (recovery) updateStatus('Restored', true);
  else autosave();
}
function replaceProject(doc, example = false) {
  DK.validate(doc);
  if (!S.doc.layers.length && !historyStack.length) {
    project(doc, example);
    persist();
    return;
  }
  modal(
    'Switch project?',
    '<p>' + tr('The current local draft will be replaced. Save a file first to keep a separate copy.') + '</p>',
    () => {
      project(doc, example);
      persist();
    },
    'Continue',
    '<button type="button" data-act="save">' + icon('save') + ' ' + tr('Save current') + '</button>'
  );
}
$('#load').onchange = async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    replaceProject(DK.readProject(await file.text()));
  } catch (err) {
    toast(tr('Open failed · {0}', tr(err.message)));
  }
};
function exportCode() {
  stop();
  const d = S.doc;
  const suggestion =
    d.name
      .replace(/[^a-zA-Z0-9]+/g, ' ')
      .trim()
      .split(' ')
      .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
      .join('') + 'Layer';
  const title = DK.validClassName(suggestion) ? suggestion : 'SequenceLayer';
  let source = '',
    scene;
  const estimates = new Map();
  const dialog = modal(
    'Export C#',
    '<div class="exportFields">' +
      rigField('target', {
        type: 'select',
        label: 'Export mode',
        value: 'playback',
        options: {
          playback: 'Standalone playback',
          plugin: 'Complete LabAPI plugin',
          native: 'DisplayKit layer (advanced)',
          kit: 'ReinforcementsSystem 15.0',
        },
      }) +
      field('className', 'Class name', title, 'text', 'spellcheck="false" maxlength="128"') +
      rigField('trigger', {
        type: 'select',
        label: 'Play on',
        value: 'join',
        options: { join: 'Player join', spawn: 'Player spawn', round: 'Round start' },
      }) +
      '</div><div class="exportUsage"><code id="playCall"></code><p id="hint"></p>' +
      '<p id="requirements"></p></div><p id="exportError" role="alert" hidden></p>' +
      '<div class="exportOptions"><label class="network"><input type="checkbox" name="editable"> ' +
      tr('Include editable project in .cs') +
      '</label>' +
      '<label class="network"><input type="checkbox" name="optimize" checked> ' +
      tr('Reduce network updates') +
      '</label></div><p>' +
      tr('Motion can hold for up to three frames. Text and cuts keep their timing. Uncheck for every original frame.') +
      '</p><p id="measure"></p>' +
      '<div id="summary" role="status"></div><textarea id="source" aria-label="' +
      tr('Generated C# source') +
      '" readonly spellcheck="false"></textarea>',
    (a) => {
      if (!source) return false;
      download(source, a.className + '.cs', 'text/plain;charset=utf-8');
      toast('C# exported');
    },
    'Download .cs',
    '<button type="button" data-act="copyCS">' + icon('duplicate') + ' ' + tr('Copy code') + '</button>'
  );
  const form = dialog.querySelector('form');
  const { target, trigger, className } = form.elements;
  const submit = form.querySelector('[type=submit]'),
    copy = form.querySelector('[data-act=copyCS]');
  let worker,
    revision = 0,
    timer,
    initialized = false;
  function usage() {
    const playback = target.value === 'playback';
    const plugin = target.value === 'plugin';
    trigger.closest('label').hidden = trigger.disabled = !plugin;
    const call = $('#playCall');
    call.hidden = !playback || !DK.validClassName(className.value);
    call.textContent = call.hidden ? '' : 'DisplayKitDesigner.' + className.value + '.Play(player);';
    $('#hint').textContent = playback
      ? tr(
          'Pass a LabAPI Player on the main thread. Playback handles client readiness, timeout and cleanup. Call Stop(player) to cancel and StopAll() in Disable().'
        )
      : plugin
        ? tr(
            'Compile this file as a LabAPI plugin and install the DLL. It subscribes to the selected event and stops all playback on disable. Change the trigger later in config.yml.'
          )
        : tr(
            'Create one layer per viewer. Call SpawnTo next frame, wait for Ready with a timeout, then call Render(elapsedSeconds). Call Destroy on completion or interruption.'
          );
    $('#requirements').textContent =
      (playback || plugin
        ? tr('Reference LabAPI, Northwood.SCPSL, Unity and Mirror from SCP:SL 15.0. ')
        : target.value === 'native'
          ? tr('Requires Northwood.SCPSL, Unity and Mirror. ')
          : tr('Place in DisplayKitUi on release/15.0. ')) +
      tr('AudioPath stores a path only. Your host handles audio playback.');
  }
  function finish({ id, source: code, stats, error }) {
    if (id !== revision || !dialog.open) return;
    source = code && form.elements.editable.checked ? DK.embedProject(code, d) : code || '';
    const optimized = form.elements.optimize.checked;
    if (error) $('#playCall').hidden = true;
    $('#exportError').hidden = !error;
    $('#exportError').textContent = error ? tr(error) : '';
    $('#measure').textContent = stats
      ? tr('Estimated animation property writes per viewer · ') +
        stats.before.toLocaleString() +
        (optimized
          ? ' → ' +
            stats.after.toLocaleString() +
            (stats.savedPercent > 0 ? tr(' ({0}% saved)', stats.savedPercent) : '')
          : tr(' · exact playback')) +
        (stats.sampled ? tr(' · sampled') : '') +
        tr('. Excludes initial construction and packet overhead.')
      : '';
    $('#source').value = source;
    $('#source').scrollTop = 0;
    $('#summary').textContent = code
      ? tr(
          '{0} source elements per viewer  ·  {1}s at {2} fps  ·  {3} KB',
          DK.elementCount(scene).toLocaleString(),
          d.duration,
          d.fps,
          Math.ceil(new Blob([source]).size / 1024)
        ) +
        (form.elements.editable.checked
          ? tr(' · Open restores the embedded project. Later C# edits are excluded.')
          : '')
      : '';
    submit.disabled = copy.disabled = !source;
  }
  function run(id) {
    if (!dialog.open || id !== revision) return;
    const standalone = target.value !== 'kit';
    const options = {
      mode: target.value === 'native' || !standalone ? 'layer' : target.value,
      trigger: trigger.value,
    };
    const optimize = form.elements.optimize.checked;
    const name = className.value;
    try {
      if (!DK.validClassName(name))
        throw Error('Choose a unique class name starting with a capital letter. Use letters, digits and underscores.');
      scene ||= DK.bake(DK.validate(d));
      if (worker) {
        worker.postMessage({ project: initialized ? undefined : scene, id, name, standalone, optimize, options });
        initialized = true;
        return;
      }
      if (!estimates.has(standalone)) estimates.set(standalone, DK.prepareExport(scene, standalone));
      const plan = estimates.get(standalone);
      finish({ id, source: plan.code(name, optimize, options), stats: plan.stats });
    } catch (err) {
      finish({ id, error: err.message });
    }
  }
  function update() {
    const id = ++revision;
    clearTimeout(timer);
    source = '';
    usage();
    submit.disabled = copy.disabled = true;
    $('#exportError').hidden = true;
    $('#source').value = $('#measure').textContent = '';
    $('#summary').textContent = tr('Preparing DisplayKit layers…');
    timer = setTimeout(() => run(id), id === 1 ? 10 : 200);
  }
  if (location.protocol !== 'file:' && typeof Worker !== 'undefined') {
    try {
      worker = new Worker('export-worker.js?v=20261219-5');
      worker.onmessage = (e) => finish(e.data);
      worker.onerror = () => {
        worker?.terminate();
        worker = null;
        run(revision);
      };
    } catch {
      worker = null;
    }
  }
  dialog.addEventListener(
    'close',
    () => {
      revision++;
      clearTimeout(timer);
      worker?.terminate();
      delete controls.copyCS;
    },
    { once: true }
  );
  controls.copyCS = async () => {
    try {
      if (!source) return;
      await navigator.clipboard.writeText(source);
      toast('C# copied');
    } catch {
      $('#source').select();
      document.execCommand('copy');
    }
  };
  form.oninput = update;
  update();
}
function help() {
  modal(
    'Design a sequence',
    '<p>' +
      tr(
        'Draw a shape on the stage or choose a motion rig from the Library. Shift-click to select a range in Layers, or Ctrl/Cmd-click individual rows. Drag the selection, handles or rotation arrow. Hold Ctrl to pick inside a selected group.'
      ) +
      '</p>' +
      '<p>' +
      tr(
        'Press I for the first pose, scrub to a new time, then move the shape. Animated values create keys automatically. Turn on Auto key to animate a fresh property in one move.'
      ) +
      '</p>' +
      '<p>' +
      tr(
        'Expand a timeline row to edit one channel. Drag diamonds to retime, Shift-click for multiple keys. The curve controls how a key leads into the next. Drag selected rows onto a group or mask to nest them, or drop onto Move to top level to take them out. Right-click to change stacking order.'
      ) +
      '</p>' +
      '<p>' +
      tr(
        'Press Shift C to edit the selected layers or the full project as JSON. Apply changes to return to the stage. Save a .dk.json to continue in Node, or include the editable project in a C# export and reopen that snapshot with Ctrl O.'
      ) +
      '</p>' +
      '<p>' +
      tr(
        'Use Caption cues in the Library to paste timed text and rectangles together. Choose Next clip to continue at the new end time, or Overlay to stack presets at the same time.'
      ) +
      '</p>' +
      '<p>' +
      tr(
        'Use Render style below the stage for character art and color effects on a layer, group or the whole scene. For scripting, download the '
      ) +
      '<a href="https://github.com/sl-plugins-cement/displaykit-designer" target="_blank" rel="noopener">' +
      tr('project source') +
      '</a>' +
      tr(' and run ') +
      '<code>node studio.cjs --help</code>.</p>' +
      [
        ['Select / pan', 'V / H'],
        ['Rectangle / ellipse / line', 'R / O / L'],
        ['Ring / glow / text / mask', 'U / B / T / M'],
        ['Insert / auto key', 'I / N'],
        ['Play / preview', 'Space / F'],
        ['Step frames / jump keys', '← → / J K'],
        ['Start / end', 'Home / End'],
        ['Edit project code', 'Shift C'],
        ['Beat tools / import artwork', 'Shift B / Shift I'],
        ['Group / duplicate', 'Ctrl G / D'],
        ['Copy / paste layers or keys', 'Ctrl C / V'],
        ['Repeat selection', 'Ctrl Alt D'],
        ['Grid / snap / onion skin', 'Shift G / S / O'],
        ['Zoom / fit', 'Wheel / 0'],
        ['New / open / save / export', 'Ctrl N / O / S / E'],
      ]
        .map(([label, key]) => '<div class="shortcut">' + tr(label) + '<kbd>' + key + '</kbd></div>')
        .join('') +
      '<p>' +
      tr(
        'Drafts are saved on this device. Save a project file for sharing. Audio stays local and needs to be reattached. Browser type and glow previews can differ from the game.'
      ) +
      '</p>' +
      (S.doc.credit ? '<p>' + esc(S.doc.credit) + '</p>' : ''),
    null,
    'Done'
  );
}
Object.assign(controls, {
  undo: () => {
    if (historyStack.length) {
      future.push(snapshot());
      restore(historyStack.pop());
    }
  },
  redo: () => {
    if (future.length) {
      historyStack.push(snapshot());
      restore(future.pop());
    }
  },
  layers: () => tab('layers'),
  library: () => tab('library'),
  group: () => makeGroup(),
  duplicate: () => {
    if (copy(true)) paste();
  },
  delete: remove,
  up: () => reorder(true),
  down: () => reorder(false),
  front: () => reorder(true, true),
  back: () => reorder(false, true),
  toRoot: () => reparent(LayerOrder.movable(S.tree, S.sel), null),
  more: (b) => layerMenu({ currentTarget: b }),
  add: (b) =>
    menu(
      b,
      Object.entries(types)
        .map(([type, name]) => [name, () => addLayer(type), '', type])
        .concat([
          null,
          ['Import artwork', () => controls.artwork(), '', 'artwork'],
          ['Motion library', controls.library, '', 'library'],
        ])
    ),
  left: () => document.body.classList.toggle('hideL'),
  right: () => document.body.classList.toggle('hideR'),
  new: () => replaceProject(DK.blank()),
  example: () => replaceProject(DK.example(), true),
  open: () => $('#load').click(),
  save: () => {
    download(JSON.stringify(S.doc), S.doc.name.replace(/[\\/:*?"<>|]/g, '_') + '.dk.json', 'application/json');
    persist();
    toast('Saved editable project');
  },
  export: exportCode,
  help,
  file: (b) =>
    menu(b, [
      ['New project', controls.new, 'Ctrl N', 'add'],
      ['Open project…', controls.open, 'Ctrl O', 'open'],
      ['Save project', controls.save, 'Ctrl S', 'save'],
      ['Edit project code…', controls.codeView, 'Shift C', 'codeView'],
      ['Export C#…', controls.export, 'Ctrl E', 'export'],
      null,
      ['Import artwork…', () => controls.artwork(), '', 'artwork'],
      ['Beat tools', controls.beat, '', 'beat'],
      ['Project settings', controls.scene],
      ['Load Site-13 example', controls.example],
      ['Guide & shortcuts', help, '?', 'help'],
    ]),
});
document.addEventListener('keydown', (e) => {
  if ($('dialog').open) return;
  if (e.key === 'Escape') {
    $('#menu').hidden = true;
    if (S.full) controls.fullscreen();
    else {
      document.activeElement.blur();
      Stage.tool('select');
      select([]);
    }
    return;
  }
  if (e.target.closest('input,textarea,select,[contenteditable]')) {
    if (e.key === 'Enter' && !e.target.matches('textarea')) e.target.blur();
    return;
  }
  const cmd = e.ctrlKey || e.metaKey,
    k = e.key.toLowerCase();
  const action = cmd
    ? {
        z: e.shiftKey ? 'redo' : 'undo',
        y: 'redo',
        s: 'save',
        e: 'export',
        o: 'open',
        n: 'new',
        g: 'group',
        d: e.altKey ? arrayDialog : 'duplicate',
        c: () => copy(),
        v: paste,
        a: () => select(S.tree.children().map((l) => l.id)),
      }[k]
    : e.shiftKey
      ? {
          '{': 'back',
          '}': 'front',
          '[': 'back',
          ']': 'front',
          c: 'codeView',
          b: 'beat',
          i: 'artwork',
          g: 'grid',
          s: 'snap',
          o: 'onion',
          m: 'marker',
          '?': 'help',
        }[k]
      : {
          v: 'select',
          h: 'hand',
          r: 'rect',
          o: 'ellipse',
          l: 'line',
          u: 'ring',
          b: 'glow',
          m: 'clip',
          t: 'text',
          i: 'key',
          n: 'autokey',
          f: 'fullscreen',
          a: () => $('[data-act=add]').click(),
          j: 'prev',
          k: 'next',
          home: 'first',
          end: 'last',
          0: 'fit',
          ' ': 'play',
          '[': 'down',
          ']': 'up',
          delete: remove,
          backspace: remove,
          '?': 'help',
        }[k];
  if (action) {
    e.preventDefault();
    if (e.repeat && k === ' ') return;
    if (typeof action === 'function') action();
    else controls[action]();
  } else if (k === 'arrowright' || k === 'arrowleft') {
    e.preventDefault();
    seek(S.time + ((k === 'arrowright' ? 1 : -1) * (e.shiftKey ? 10 : 1)) / S.doc.fps);
  }
});
for (const id of ['L', 'R', 'T'])
  $('#split' + id).onpointerdown = (e) => {
    const start = id === 'T' ? $('#time').offsetHeight : $(id === 'L' ? '#left' : '#right').offsetWidth;
    drag(e, (d) => {
      const n =
        id === 'T'
          ? clamp(start - d.y, 130, innerHeight * 0.68)
          : clamp(start + d.x * (id === 'L' ? 1 : -1), 188, innerWidth * 0.38);
      document.body.style.setProperty('--size' + id, n + 'px');
      if (id === 'L') Timeline.render();
    });
  };
setupLanguage();
if (innerWidth < 850) document.body.classList.add('hideR');
if (innerWidth < 620) document.body.classList.add('hideL');
try {
  const stored = JSON.parse(localStorage.getItem(storageKey));
  if (stored) project(stored.doc, false, stored);
  else project(DK.example(), true);
} catch (error) {
  console.warn(error);
  project(DK.example(), true);
}
