'use strict';
const paths = {
  front: 'M4 4h16M6 14l6-6 6 6M12 8v12',
  back: 'M4 20h16M6 10l6 6 6-6M12 16V4',
  outdent: 'M3 5h18M3 19h18M12 10h9M12 14h9M8 9l-4 3 4 3',
  beat: 'M2 13h5l3-9 4 16 3-9 2 2h3',
  artwork: 'M3 4h18v16H3ZM4 17l5-5 4 4 3-3 5 5M17 9a2 2 0 1 1-4 0 2 2 0 0 1 4 0',
  save: 'M5 3h12l4 4v14H3V3ZM8 3v6h8V3M7 21v-8h10v8',
  open: 'M3 19 2 5h7l2 3h9v3M3 19l3-8h16l-3 8Z',
  codeView: 'M8 6 2 12l6 6m8-12 6 6-6 6M14 3 10 21',
  export: 'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
  undo: 'M9 4 3 10l6 6M3 10h11a6 6 0 0 1 6 6v3',
  redo: 'M15 4l6 6-6 6m6-6H10a6 6 0 0 0-6 6v3',
  help: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 4.5 2.6Q12 12 12 14m0 3v.2',
  down: 'm6 9 6 6 6-6',
  up: 'm6 15 6-6 6 6',
  chev: 'm9 6 6 6-6 6',
  add: 'M5 12h14M12 5v14',
  plus: 'M5 12h14M12 5v14',
  minus: 'M5 12h14',
  group: 'M3 19V5q0-1 1-1h5l2 3h9q1 0 1 1v11q0 1-1 1H4q-1 0-1-1Z',
  duplicate: 'M8 8h13v13H8zM4 16H3V3h13v1',
  delete: 'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',
  more: 'M5 12h.1m6.9 0h.1m6.9 0h.1',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0m-2 5 6 6',
  select: 'M5 3l15 10-7 1.5L9 21Z',
  hand: 'M6 13V6a1.5 1.5 0 0 1 3 0v5-7a1.5 1.5 0 0 1 3 0v7-6a1.5 1.5 0 0 1 3 0v6-4a1.5 1.5 0 0 1 3 0v8c0 8-9 8-12 4l-4-6c-1-2 1-3 2-2Z',
  rect: 'M4 4h16v16H4Z',
  ellipse: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
  ring: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM18 12a6 6 0 1 1-12 0 6 6 0 0 1 12 0Z',
  glow: 'M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1',
  text: 'M4 7V4h16v3M12 4v16m-4 0h8',
  clip: 'M3 8V3h5m8 0h5v5M3 16v5h5m8 0h5v-5M7 7h10v10H7z',
  line: 'M4 20 20 4M3 19h2v2H3ZM19 3h2v2h-2Z',
  grid: 'M3 3h18v18H3zM3 9h18M3 15h18M9 3v18M15 3v18',
  snap: 'M4 3h5v10a3 3 0 1 0 6 0V3h5v10a8 8 0 1 1-16 0ZM4 8h5m6 0h5',
  onion: 'M14 12a6 6 0 1 1-12 0 6 6 0 0 1 12 0M13 6.8a6 6 0 1 1 0 10.4',
  fullscreen: 'M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6',
  left: 'M2 4h20v16H2ZM9 4v16',
  right: 'M2 4h20v16H2ZM15 4v16',
  lock: 'M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0v3',
  unlock: 'M5 10h14v11H5zM8 10V7a4 4 0 1 1 8-1',
  eye: 'M2 12Q12-3 22 12 12 27 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  hidden: 'M2 3l20 18M4 9l-2 3q6 9 13 6M9 5q8-1 13 7l-3 4',
  play: 'M6 3v18l14-9Z',
  pause: 'M6 4h4v16H6ZM14 4h4v16h-4Z',
  first: 'M5 5v14M19 5v14L8 12Z',
  last: 'M19 5v14M5 5v14l11-7Z',
  prev: 'M6 5v14M11 12l5-6 5 6-5 6Z',
  next: 'M18 5v14M3 12l5-6 5 6-5 6Z',
  loop: 'M4 10V7q0-2 2-2h13l-3-3m3 3-3 3m4 6v3q0 2-2 2H5l3 3m-3-3 3-3',
  key: 'M12 3l9 9-9 9-9-9Z',
  autokey: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  marker: 'M5 21V3h14l-4 5 4 5H5',
  audio: 'M9 17V5l11-2v12M9 17a3.5 3 0 1 1-7 0 3.5 3 0 1 1 7 0M20 15a3.5 3 0 1 1-7 0 3.5 3 0 1 1 7 0',
  check: 'M4 12l5 5L20 6',
  close: 'M6 6l12 12M6 18 18 6',
  curve: 'M3 19C15 19 9 5 21 5M3 4v3m18 10v3',
  link: 'M10 14q4 3 7 0l3-3a5 5 0 0 0-7-7l-2 2M14 10q-4-3-7 0l-3 3a5 5 0 0 0 7 7l2-2',
  unlinked: 'M8 10l-4 3a5 5 0 0 0 7 7l3-3M10 7l3-3a5 5 0 0 1 7 7l-3 3M3 3l18 18',
  move: 'M12 2v20M2 12h20M9 5l3-3 3 3M5 9l-3 3 3 3m4 10 3 3 3-3m4-10 3 3-3 3',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 6v6l4 2',
  library: 'M3 3h7v7H3ZM3 14h7v7H3ZM14 3h7v7h-7ZM14 14h7v7h-7Z',
  pen: 'M4 16 17 3l4 4L8 20l-5 1ZM14 6l4 4',
};
const $ = (q) => document.querySelector(q),
  $$ = (q) => [...document.querySelectorAll(q)];
const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const icon = (id, size = 16) =>
  '<svg width="' +
  size +
  '" height="' +
  size +
  '" viewBox="0 0 24 24" aria-hidden="true" fill="' +
  (['play', 'pause'].includes(id) ? 'currentColor' : 'none') +
  '" stroke="currentColor" stroke-width="' +
  (id === 'more' ? 3.4 : 1.7) +
  '" stroke-linecap="round" stroke-linejoin="round"><path d="' +
  paths[id] +
  '"/></svg>';
const button = (id, title, shape = id, cls = '') =>
  '<button class="' +
  cls +
  '" data-act="' +
  id +
  '" title="' +
  esc(tr(title)) +
  '" aria-label="' +
  esc(tr(title)) +
  '">' +
  icon(shape) +
  '</button>';
const { clamp, round, value, put, group, props, types } = DK;
const swatches = ['#a48afa', '#68c6d3', '#ecae68', '#6ea6ee', '#de87ac', '#8cce9e'];
const S = {
  doc: null,
  tree: null,
  sel: [],
  collapsed: new Set(),
  expanded: new Set(),
  keys: [],
  time: 0,
  playing: false,
  loop: true,
  auto: false,
  tool: 'select',
  snap: true,
  grid: false,
  onion: false,
  linked: true,
  showBox: false,
  zoom: 1,
  pan: { x: 0, y: 0 },
  tZoom: 1,
  tab: 'layers',
  panel: 'properties',
};
const L = (id) => S.tree.layers.get(id),
  selected = () => S.sel.map(L).filter(Boolean),
  current = () => L(S.sel.at(-1));
const frozen = (l) => l.locked || S.tree.ancestors(l).some((p) => p.locked);
const editable = () => S.tree.roots(selected()).filter((l) => !frozen(l));
const snapTime = (t) =>
  t >= S.doc.duration ? S.doc.duration : clamp(Math.round(t * S.doc.fps) / S.doc.fps, 0, S.doc.duration);
const fnum = (n) => +n.toFixed(3);
const at = (l, p) => l.keys[p]?.find((k) => Math.abs(k.t - S.time) < 0.000001);
const tint = (l) => swatches[LayerOrder.colorIndex(S.tree, l, swatches.length)];
const repeat = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('');
const controls = {};
function drag(e, move, end = () => {}) {
  const origin = { x: e.clientX, y: e.clientY };
  const delta = (evt) => ({ x: evt.clientX - origin.x, y: evt.clientY - origin.y });
  function onMove(evt) {
    move(delta(evt), evt);
  }
  function stop(evt) {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', stop);
    window.removeEventListener('pointercancel', stop);
    document.body.classList.remove('dragging');
    end(delta(evt), evt);
  }
  document.body.classList.add('dragging');
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', stop);
  window.addEventListener('pointercancel', stop);
}
function toast(message) {
  const box = $('#toast');
  ($('dialog').open ? $('dialog') : document.body).append(box);
  box.textContent = tr(message);
  box.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => (box.hidden = true), 3400);
}
function menu(anchor, items) {
  const el = $('#menu');
  const r = anchor.getBoundingClientRect?.() || anchor;
  el.innerHTML = items
    .map((row, i) =>
      row
        ? '<button data-opt="' +
          i +
          '">' +
          (row[3] ? icon(row[3]) : '') +
          esc(tr(row[0])) +
          '<kbd>' +
          esc(row[2] || '') +
          '</kbd></button>'
        : '<hr>'
    )
    .join('');
  el.hidden = false;
  el.style.left = clamp(r.left, 6, innerWidth - el.offsetWidth - 6) + 'px';
  el.style.top =
    (r.bottom + el.offsetHeight > innerHeight ? Math.max(6, r.top - el.offsetHeight - 2) : r.bottom + 3) + 'px';
  el.onclick = (e) => {
    const b = e.target.closest('button');
    if (b) {
      el.hidden = true;
      items[+b.dataset.opt][1]();
    }
  };
}
function modal(title, content, submit, ok = 'Apply', extra = '') {
  const d = $('dialog');
  $('#modal').innerHTML =
    '<form><h2>' +
    esc(tr(title)) +
    button('cancel', 'Close', 'close') +
    '</h2>' +
    content +
    '<footer>' +
    extra +
    '<div class="spacer"></div>' +
    (submit ? '<button type="button" data-act="cancel">' + tr('Cancel') + '</button>' : '') +
    '<button type="submit" class="primary">' +
    esc(tr(ok)) +
    '</button></footer></form>';
  for (const b of $$('#modal button[data-act]')) b.type = 'button';
  d.onclose = () => {
    document.body.append($('#toast'));
  };
  d.showModal();
  d.querySelector('form').onsubmit = (e) => {
    e.preventDefault();
    try {
      if (submit?.(Object.fromEntries(new FormData(e.target))) !== false) d.close();
    } catch (err) {
      toast(err.message);
    }
  };
  return d;
}
controls.cancel = () => $('dialog').close();
function field(name, label, v, type = 'text', attrs = '') {
  return (
    '<label class="field"><span>' +
    esc(tr(label)) +
    '</span><input required name="' +
    name +
    '" type="' +
    type +
    '" value="' +
    esc(v) +
    '" ' +
    attrs +
    '></label>'
  );
}
function download(content, name, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([content], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
document.addEventListener('pointerdown', (e) => {
  if (!e.target.closest('#menu')) $('#menu').hidden = true;
});
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (el) controls[el.dataset.act]?.(el, e);
});
for (const s of $$('s[data-i]')) s.outerHTML = icon(s.dataset.i);
for (const b of $$('button:empty').filter((b) => paths[b.dataset.act])) {
  b.innerHTML = icon(b.dataset.act);
  b.setAttribute('aria-label', b.title);
}
