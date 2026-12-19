'use strict';
function insertAsset(layers, time = S.time) {
  edit(() => {
    added(layers);
    S.time = snapTime(time);
  });
  refresh(true);
}
function wrapMotion(layers, start) {
  const items = editable();
  if (!items.length || items.some((l) => l.parent !== items[0].parent))
    throw Error('Select unlocked layers with the same parent.');
  const wrap = layers[0];
  const x = items.reduce((s, l) => s + value(l, 'x', start), 0) / items.length;
  const y = items.reduce((s, l) => s + value(l, 'y', start), 0) / items.length;
  shiftProp(wrap, 'x', x - 960);
  shiftProp(wrap, 'y', y - 540);
  wrap.parent = items[0].parent;
  wrap.w = Math.max(
    1,
    ...items.map((l) => 2 * Math.abs(value(l, 'x', start) - x) + Math.abs(value(l, 'sx', start)) * l.w)
  );
  wrap.h = Math.max(
    1,
    ...items.map((l) => 2 * Math.abs(value(l, 'y', start) - y) + Math.abs(value(l, 'sy', start)) * l.h)
  );
  wrap.start = 0;
  wrap.end = S.doc.duration;
  edit(() => {
    const a = S.doc.layers;
    a.splice(Math.max(...items.map((l) => a.indexOf(l))) + 1, 0, wrap);
    for (const l of items) {
      l.parent = wrap.id;
      shiftProp(l, 'x', -x);
      shiftProp(l, 'y', -y);
    }
    S.sel = [wrap.id];
    S.keys = [];
    S.showBox = true;
    S.panel = 'properties';
    S.collapsed.add(wrap.id);
    tab('layers');
  });
  refresh(true);
}
const rigValues = (rig) => Object.fromEntries(Object.entries(rig.fields).map(([k, f]) => [k, f.value]));
// Keep preset identifiers, field data and headless diagnostics independent of the UI language.
function buildPreset(rig, ...args) {
  try {
    return rig.build(...args);
  } catch (err) {
    const line = /^Line (\d+) needs /.exec(err.message);
    const cue = /^Cue line (\d+) · (.*)$/.exec(err.message);
    if (line) throw Error(tr(err.message.replace(line[1], '{0}'), line[1]));
    if (cue) throw Error(tr('Cue line {0} · {1}', cue[1], tr(cue[2])));
    throw err;
  }
}
function rigPreview(canvas, rig, layers, duration, source = [], full = false) {
  const c = canvas.getContext('2d'),
    root = layers[0];
  const scale = full
    ? canvas.width / 1920
    : Math.min(canvas.width / Math.max(830, root.w), canvas.height / Math.max(760, root.h));
  const subject = [...source, ...layers];
  if (rig.modifier) {
    subject.push(
      DK.layer('rect', 'Card', { parent: root.id, w: 790, h: 500, radius: 38, color: '#5546af', end: duration })
    );
    subject.push(
      DK.layer('ring', 'Outline', { parent: root.id, w: 342, h: 342, thickness: 14, color: '#d1c5ff', end: duration })
    );
    subject.push(
      DK.layer('text', 'Example', {
        parent: root.id,
        w: 360,
        h: 190,
        text: 'DK',
        fontSize: 168,
        color: '#ffffff',
        end: duration,
      })
    );
  }
  const tree = DK.tree({ layers: subject });
  return (t) => {
    c.setTransform(scale, 0, 0, scale, canvas.width / 2 - 960 * scale, canvas.height / 2 - 540 * scale);
    c.clearRect(-5000, -5000, 12000, 12000);
    if (rig.category === 'Signal' && !rig.usesSelection) {
      const grad = c.createLinearGradient(0, 0, 1920, 1080);
      grad.addColorStop(0, '#071025');
      grad.addColorStop(0.55, '#3d6a82');
      grad.addColorStop(1, '#162638');
      c.fillStyle = grad;
      c.fillRect(0, 0, 1920, 1080);
      c.strokeStyle = '#9ab5c5';
      c.lineWidth = 3;
      for (let i = 0; i < 4; i++) {
        c.beginPath();
        c.arc(960, 540, 100 + 90 * i, 0, 2 * Math.PI);
        c.stroke();
      }
    }
    Stage.draw(c, tree, { duration }, duration * t);
  };
}
function rigField(k, f) {
  const start = '<label class="field"><span>' + esc(tr(f.label)) + '</span>';
  if (f.type === 'textarea')
    return (
      start + '<textarea name="' + k + '" required rows="4" maxlength="4096">' + esc(f.value) + '</textarea></label>'
    );
  if (f.type === 'select')
    return (
      start +
      '<select name="' +
      k +
      '">' +
      Object.entries(f.options)
        .map(
          ([v, name]) =>
            '<option value="' + esc(v) + '" ' + (v === f.value ? 'selected' : '') + '>' + esc(tr(name)) + '</option>'
        )
        .join('') +
      '</select></label>'
    );
  return field(
    k,
    f.label,
    f.value,
    f.type || 'number',
    f.type ? 'maxlength="' + (f.maxLength || 64) + '"' : 'step="' + f.step + '" min="' + f.min + '" max="' + f.max + '"'
  );
}
// Keep editing shortcuts out of saved projects. The same preset can be repeated without retyping its fields.
// Run an insertion on the same stage and clock as the existing layers.
function scenePreview(canvas, layers, at, duration) {
  const ctx = canvas.getContext('2d');
  for (const layer of layers) {
    layer.start += at;
    layer.end += at;
    for (const { k } of Timeline.entries(layer)) k.t += at;
  }
  const doc = { ...S.doc, layers: [...S.doc.layers, ...layers] };
  const tree = DK.tree(doc);
  return (phase) => {
    const time = Math.min(doc.duration, at + duration * phase);
    ctx.setTransform(canvas.width / 1920, 0, 0, canvas.height / 1080, 0, 0);
    ctx.fillStyle = doc.background;
    ctx.fillRect(0, 0, 1920, 1080);
    Stage.draw(ctx, tree, doc, time);
  };
}
const rigMemory = new Map();
let nextAction = 'edit',
  consoleTheme;
function addRig(rig) {
  stop();
  const start = S.doc.duration - S.time >= 0.1 ? S.time : 0;
  const span = S.doc.duration - start;
  const terminal = rig.category === 'Terminal';
  const atTime = (data) => (+data.at === round(start) ? start : +data.at);
  const defaultDuration = Math.min(4, span);
  const duration = (data) => (+data.duration === round(defaultDuration) ? defaultDuration : +data.duration);
  const content =
    '<div class="rigLayout"><div class="sampleBox"><canvas id="sample" width="864" height="486"></canvas>' +
    '<div class="rigTransport"><button type="button" id="rigPlay" title="' +
    esc(tr('Play or pause the sample')) +
    '">' +
    esc(tr('Pause')) +
    '</button><input id="rigScrub" aria-label="' +
    esc(tr('Preview position')) +
    '" type="range" min="0" max="1" step="any" value="0"><output id="rigTime"></output></div>' +
    (!rig.modifier && S.doc.layers.length
      ? '<label class="check"><input type="checkbox" name="overlayPreview" ' +
        (nextAction === 'overlay' || rig.name === 'Caption cues' ? 'checked' : '') +
        '> ' +
        esc(tr('Preview over current scene')) +
        '</label>'
      : '') +
    '<div id="rigStatus"></div><p>' +
    esc(tr(rig.description)) +
    '</p>' +
    (rig.modifier
      ? '<p>' +
        esc(
          tr(
            'Wrap {0} in an animated group. The original keys are preserved.',
            editable().length
              ? editable()
                  .map((l) => l.name)
                  .join(', ')
              : tr('your selection')
          )
        ) +
        '</p>'
      : '') +
    (rig.modifier
      ? ''
      : rigField('after', {
          type: 'select',
          label: 'After insert',
          value: nextAction,
          options: {
            edit: 'Edit this layer',
            next: 'Next clip in Library',
            overlay: 'Overlay in Library',
          },
        })) +
    (terminal
      ? '<label class="check"><input type="checkbox" name="sync" checked> ' +
        esc(tr('Sync console clock with timeline')) +
        '</label>'
      : '') +
    (rigMemory.has(rig) ? '<button type="button" id="reuse">' + esc(tr('Use last settings')) + '</button>' : '') +
    '</div><div class="settingsBox">' +
    field('at', 'Start (s)', round(start), 'number', 'step="any" min="0" max="' + round(S.doc.duration - 0.1) + '"') +
    field(
      'duration',
      'Duration (s)',
      round(defaultDuration),
      'number',
      'min=".1" step="any" max="' + Math.max(round(S.doc.duration), S.doc.duration) + '"'
    ) +
    (rig.modifier
      ? ''
      : '<details><summary>' +
        esc(tr('Placement and scale')) +
        '</summary>' +
        field('placeX', 'Center X', 960, 'number', 'step="any"') +
        field('placeY', 'Center Y', 540, 'number', 'step="any"') +
        field('placeScale', 'Scale (%)', 100, 'number', 'step="any" min="0.1" max="10000"') +
        '</details>') +
    Object.entries(rig.fields)
      .map(([k, f]) => rigField(k, f))
      .join('') +
    '</div></div>';
  function build(data) {
    const options = {};
    for (const [k, f] of Object.entries(rig.fields)) options[k] = f.type ? data[k] : +data[k];
    const source = rig.usesSelection ? DK.freezeSelection(S.doc, selected(), atTime(data)) : [];
    const layers = buildPreset(rig, options, duration(data), S.doc.fps, source);
    if (!rig.modifier) {
      const root = layers[0];
      shiftProp(root, 'x', +data.placeX - 960);
      shiftProp(root, 'y', +data.placeY - 540);
      for (const prop of ['sx', 'sy']) {
        root[prop] *= +data.placeScale / 100;
        for (const k of root.keys[prop] || []) k.v *= +data.placeScale / 100;
      }
    }
    return { layers, source };
  }
  const d = modal(
    rig.name,
    content,
    (data) => {
      const start = atTime(data);
      if (start + duration(data) > S.doc.duration + 1e-6)
        throw Error('Shorten this clip or increase Project duration first.');
      const { layers } = build(data);
      if (S.doc.layers.length + layers.length > 10000)
        throw Error('Reduce the effect size or simplify the project to fit 10,000 layers');
      for (const l of layers) {
        l.start = clamp(start + l.start, 0, S.doc.duration);
        l.end = clamp(start + l.end, l.start, S.doc.duration);
        for (const { k } of Timeline.entries(l)) k.t = clamp(k.t + start, 0, S.doc.duration);
      }
      dedupe(layers);
      if (rig.modifier) wrapMotion(layers, start);
      else {
        nextAction = data.after;
        const cursor =
          nextAction === 'overlay'
            ? start
            : nextAction === 'next'
              ? start + duration(data)
              : start + duration(data) * 0.4;
        insertAsset(layers, cursor);
        if (nextAction !== 'edit' && cursor < S.doc.duration) {
          S.time = cursor;
          tab('library');
          refreshFrame();
        }
      }
      rigMemory.set(rig, data);
      if (terminal) consoleTheme = { title: data.title, palette: data.palette };
    },
    rig.modifier ? 'Apply motion' : 'Insert preset'
  );
  const form = d.querySelector('form'),
    c = $('#sample');
  let draw,
    spanMs,
    last = null,
    playing = true,
    phase = 0;
  const scrub = $('#rigScrub'),
    play = $('#rigPlay'),
    clock = $('#rigTime');
  const show = () => {
    if (!draw) return;
    scrub.value = phase;
    clock.textContent = (+form.elements.at.value + phase * +form.elements.duration.value).toFixed(2) + ' s';
    draw(phase);
  };
  function animate(now) {
    if (!c.isConnected || !d.open) return;
    if (draw && playing && (last === null || now - last >= 33)) {
      if (last !== null) phase = (phase + (now - last) / spanMs) % 1;
      last = now;
      show();
    }
    requestAnimationFrame(animate);
  }
  play.onclick = () => {
    playing = !playing;
    play.textContent = tr(playing ? 'Pause' : 'Play');
    last = null;
  };
  scrub.oninput = (e) => {
    e.stopPropagation();
    playing = false;
    play.textContent = tr('Play');
    phase = +scrub.value;
    show();
  };
  if (terminal && consoleTheme) {
    for (const [k, v] of Object.entries(consoleTheme)) form.elements[k].value = v;
  }
  form.oninput = (e) => {
    if (terminal) {
      if (e?.target === form.elements.clock) form.elements.sync.checked = false;
      if (form.elements.sync.checked) form.elements.clock.value = round(+form.elements.at.value);
    }
    if (!form.checkValidity()) return;
    const data = Object.fromEntries(new FormData(form));
    try {
      const { layers, source } = build(data);
      spanMs = Math.max(600, data.duration * 1000);
      draw = data.overlayPreview
        ? scenePreview(c, layers, atTime(data), duration(data))
        : rigPreview(
            c,
            rig,
            layers,
            duration(data),
            source,
            !rig.modifier && (+data.placeX !== 960 || +data.placeY !== 540 || +data.placeScale !== 100)
          );
      last = null;
      show();
      $('#rigStatus').textContent = tr(
        '{0} new layers · {1} keys',
        layers.length,
        layers.reduce((n, l) => n + Timeline.entries(l).length, 0)
      );
    } catch (err) {
      draw = null;
      $('#rigStatus').textContent = tr(err.message);
    }
  };
  const reuse = form.querySelector('#reuse');
  if (reuse)
    reuse.onclick = () => {
      const values = rigMemory.get(rig);
      for (const key of [...Object.keys(rig.fields), 'placeX', 'placeY', 'placeScale', 'duration']) {
        if (Object.hasOwn(values, key)) form.elements[key].value = values[key];
      }
      form.oninput();
    };
  form.oninput();
  requestAnimationFrame(animate);
}
function tab(tab) {
  S.tab = tab;
  for (const a of ['layers', 'library']) $('[data-act="' + a + '"]').classList.toggle('active', tab === a);
  $('#layerPanel').hidden = tab !== 'layers';
  $('#library').hidden = tab === 'layers';
  const el = $('#library');
  if (tab === 'layers' || (el.childElementCount && el.lang === document.documentElement.lang)) return;
  const query = $('#findRig')?.value || '',
    chosen = $('#category')?.value || 'All',
    scroll = el.scrollTop;
  el.lang = document.documentElement.lang;
  const all = DK.rigs,
    category = (r) => r.category || 'Motion rigs';
  const groups = ['All', ...new Set(all.map(category))];
  el.innerHTML =
    '<div class="shelf"><button data-act="artwork">' +
    icon('artwork') +
    ' ' +
    esc(tr('Import artwork')) +
    '</button>' +
    '<input type="search" id="findRig" placeholder="' +
    esc(tr('Search {0} presets…', all.length)) +
    '" aria-label="' +
    esc(tr('Search motion library')) +
    '">' +
    '<select id="category" aria-label="' +
    esc(tr('Preset category')) +
    '">' +
    groups.map((name) => '<option value="' + esc(name) + '">' + esc(tr(name)) + '</option>').join('') +
    '</select></div><div id="cards"></div>';
  $('#findRig').value = query;
  $('#category').value = chosen;
  const searchIndex = all.map((r) => {
    const fields = [category(r), r.name, r.description];
    return [...fields, ...fields.map((key) => tr.zh(key))].join(' ').toLowerCase();
  });
  function populate() {
    const filter = $('#findRig').value.toLowerCase().trim(),
      which = $('#category').value;
    $('#cards').innerHTML =
      groups
        .slice(1)
        .map((name) => {
          if (which !== 'All' && name !== which) return '';
          const items = all.filter((r, i) => category(r) === name && searchIndex[i].includes(filter));
          return !items.length
            ? ''
            : '<h3>' +
                esc(tr(name)) +
                '<div class="spacer"></div><small>' +
                items.length +
                '</small></h3><div class="cards">' +
                items
                  .map(
                    (r) =>
                      '<button data-rig="' +
                      all.indexOf(r) +
                      '" title="' +
                      esc(tr(r.description)) +
                      '"><canvas width="260" height="176"></canvas><span>' +
                      esc(tr(r.name)) +
                      '</span></button>'
                  )
                  .join('') +
                '</div>';
        })
        .join('') || '<p>' + esc(tr('No matching presets')) + '</p>';
    for (const c of $$('#cards canvas')) {
      const r = all[+c.parentElement.dataset.rig];
      const draw = rigPreview(c, r, r.build(rigValues(r), 4, S.doc.fps, []), 4);
      draw(0.4);
      let active = false;
      c.parentElement.onpointerenter = () => {
        active = true;
        const tick = (now) => {
          if (active && c.isConnected && S.tab === 'library') {
            draw((now % 2400) / 2400);
            requestAnimationFrame(tick);
          }
        };
        requestAnimationFrame(tick);
      };
      c.parentElement.onpointerleave = () => {
        active = false;
        draw(0.4);
      };
    }
    el.scrollTop = 0;
  }
  $('#findRig').oninput = populate;
  $('#category').onchange = populate;
  el.onclick = (e) => {
    const b = e.target.closest('[data-rig]');
    if (b) addRig(all[+b.dataset.rig]);
  };
  populate();
  el.scrollTop = scroll;
}
document.addEventListener('dragover', (e) => {
  if (e.dataTransfer.types.includes('Files')) e.preventDefault();
});
document.addEventListener('drop', (e) => {
  const f = e.dataTransfer.files[0];
  if (!f) return;
  e.preventDefault();
  if ($('dialog').open) return;
  if (f.type.startsWith('image/')) controls.artwork(f);
  else if (f.type.startsWith('audio/')) {
    $('#sound').files = e.dataTransfer.files;
    $('#sound').onchange({ target: $('#sound') });
  } else {
    $('#load').files = e.dataTransfer.files;
    $('#load').onchange({ target: $('#load') });
  }
});
