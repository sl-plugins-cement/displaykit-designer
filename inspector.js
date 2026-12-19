'use strict';
const Inspector = (() => {
  const box = $('#inspect');
  const keyed = ['x', 'y', 'sx', 'sy', 'rotation', 'opacity'];
  const pct = (p) => (['sx', 'sy', 'opacity'].includes(p) ? 100 : 1);
  const display = (l, p) => fnum(value(l, p, S.time) * pct(p));
  const keyButton = (p) =>
    '<button class="k" data-key="' +
    p +
    '" title="' +
    tr('Toggle {0} keyframe', tr(props[p])) +
    '">' +
    icon('key', 14) +
    '</button>';
  const number = (p, label, unit = '') =>
    '<div class="num"><b title="' +
    tr('Drag to adjust') +
    '" data-slide="' +
    p +
    '">' +
    tr(label) +
    '</b>' +
    '<input type="number" step="any" data-val="' +
    p +
    '" aria-label="' +
    tr(props[p] || label) +
    '"><small>' +
    unit +
    '</small>' +
    (props[p] ? keyButton(p) : '') +
    '</div>';
  const pair = (a, b, c = '') => '<div class="pair">' + a + b + c + '</div>';
  const head = (name, extra = '') => '<h3>' + tr(name) + '<div class="spacer"></div>' + extra + '</h3>';
  const easingNames = {
    linear: 'Linear',
    smooth: 'Ease in & out',
    in: 'Ease in',
    out: 'Ease out',
    hold: 'Hold',
    custom: 'Bézier',
  };
  let lastEase,
    targetProp = 'x';
  function targets() {
    if (S.keys.length) return S.keys.filter((a) => !frozen(a.l) && a.p !== 'text');
    const l = current();
    if (!l || frozen(l)) return [];
    const keys = l.keys[targetProp] || [];
    const k = keys.findLast((k) => k.t <= S.time) || keys[0];
    return k ? [{ l, k, p: targetProp }] : [];
  }
  function paintCurve(force = false) {
    const c = $('#curve');
    if (!c) return;
    const keys = targets(),
      e = keys[0]?.k.e || 'smooth',
      custom = Array.isArray(e);
    const id = JSON.stringify([e, keys.length, keys[0]?.k.t]);
    if (id === lastEase && !force) return;
    lastEase = id;
    $('#interpolation').value = custom ? 'custom' : e;
    $('#interpolation').disabled = !keys.length;
    $('#easeLabel').textContent =
      keys.length > 1
        ? tr('{0} keys', keys.length)
        : keys.length
          ? tr('From {0}s', fnum(keys[0].k.t))
          : tr('Select a key');
    c.style.cursor = keys.length ? 'crosshair' : 'default';
    const g = c.getContext('2d');
    g.setTransform(2, 0, 0, 2, 0, 0);
    g.clearRect(0, 0, 240, 106);
    const X = (u) => 12 + u * 216,
      Y = (v) => 88 - 70 * v;
    function line(x1, y1, x2, y2, color, width = 1) {
      g.strokeStyle = color;
      g.lineWidth = width;
      g.beginPath();
      g.moveTo(X(x1), Y(y1));
      g.lineTo(X(x2), Y(y2));
      g.stroke();
    }
    for (let i = 0; i <= 4; i++) {
      line(i / 4, 0, i / 4, 1, '#2d3039');
      line(0, i / 4, 1, i / 4, '#2d3039');
    }
    if (!keys.length) return;
    for (let i = 1; i <= 120; i++)
      line((i - 1) / 120, DK.ease(e, (i - 1) / 120), i / 120, i === 120 ? 1 : DK.ease(e, i / 120), '#ac96ff', 2);
    function dot(x, y, r) {
      g.fillStyle = '#d7ccff';
      g.beginPath();
      g.arc(X(x), Y(y), r, 0, Math.PI * 2);
      g.fill();
    }
    dot(0, 0, 3);
    dot(1, 1, 3);
    if (custom) {
      line(0, 0, e[0], e[1], '#927fde');
      line(1, 1, e[2], e[3], '#927fde');
      dot(e[0], e[1], 4);
      dot(e[2], e[3], 4);
    }
  }
  function curve(l) {
    const list = Object.keys(l.keys).filter((p) => p !== 'text' && l.keys[p].length);
    if (!list.length && !S.keys.length) return '';
    if (!list.includes(targetProp)) targetProp = list[0];
    return (
      '<section>' +
      head('Interpolation', '<small id="easeLabel"></small>') +
      '<div class="pair"><select id="easeProp" aria-label="' +
      tr('Animated channel') +
      '" ' +
      (S.keys.length ? 'disabled' : '') +
      '>' +
      (S.keys.length
        ? '<option>' + tr('Selection') + '</option>'
        : list
            .map(
              (p) =>
                '<option value="' + p + '" ' + (targetProp === p ? 'selected' : '') + '>' + tr(props[p]) + '</option>'
            )
            .join('')) +
      '</select><select id="interpolation" aria-label="' +
      tr('Outgoing interpolation') +
      '">' +
      Object.entries(easingNames)
        .map(([v, n]) => '<option value="' + v + '">' + tr(n) + '</option>')
        .join('') +
      '</select></div><canvas id="curve" width="480" height="212" title="' +
      tr('Drag to edit the outgoing Bézier curve') +
      '"></canvas></section>'
    );
  }
  function render() {
    const sy = box.scrollTop,
      l = current();
    for (const a of ['scene', 'properties']) $('[data-act="' + a + '"]').classList.toggle('active', a === S.panel);
    const d = S.doc;
    if (S.panel === 'scene' || !l) {
      box.innerHTML =
        '<section>' +
        head('Composition') +
        field('name', 'Project name', d.name, 'text', 'maxlength="100"') +
        field('duration', 'Duration (s)', d.duration, 'number', 'step="any" min=".1" max="3600"') +
        field('fps', 'Frames / sec', d.fps, 'number', 'min="1" max="120"') +
        field('background', 'Background', d.background, 'color') +
        '<p>1920 × 1080 · ' +
        tr('{0} layers', d.layers.length) +
        '<br>' +
        tr('{0} DisplayKit elements per viewer', DK.elementCount(d).toLocaleString()) +
        '</p></section>' +
        '<section>' +
        head('Soundtrack', button('audio', 'Open local audio')) +
        '<input name="audioPath" aria-label="' +
        tr('Runtime audio path') +
        '" maxlength="512" placeholder="assets/audio/…" value="' +
        esc(d.audioPath) +
        '">' +
        '<p>' +
        tr('Open audio to preview it locally. C# includes the path for your playback code.') +
        '</p></section>' +
        '<section>' +
        head('Scene markers', button('marker', 'Add marker')) +
        d.markers
          .map(
            (m, i) =>
              '<button class="jump" data-jump="' +
              i +
              '">' +
              icon('marker') +
              esc(m.name) +
              '<kbd>' +
              Timeline.fmt(m.time) +
              '</kbd></button>'
          )
          .join('') +
        '</section>' +
        (d.credit ? '<section>' + head('Credits') + '<p>' + esc(d.credit) + '</p></section>' : '');
      return;
    }
    const color =
      '<div class="fillLine"><input type="color" data-val="color" aria-label="' +
      tr('Fill color') +
      '"><input data-hex maxlength="7" aria-label="' +
      tr('Hex color') +
      '">' +
      keyButton('color') +
      '</div>';
    box.innerHTML =
      '<div class="identity">' +
      icon(l.type, 18) +
      '<input id="rename" value="' +
      esc(l.name) +
      '" maxlength="100" aria-label="' +
      tr('Layer name') +
      '">' +
      (S.sel.length > 1
        ? '<small>' + tr('{0} selected', S.sel.length) + '</small>'
        : '<small>' + tr(types[l.type]) + '</small>') +
      '</div>' +
      '<fieldset ' +
      (frozen(l) ? 'disabled' : '') +
      '>' +
      (S.sel.length === 1 && controls.editCues && CueEditor.owner(l)
        ? '<section><button type="button" class="jump active" data-act="editCues">' +
          icon('text') +
          tr('Edit caption cues') +
          '</button></section>'
        : '') +
      '<section>' +
      head('Transform', button('key', 'Key all transforms  I')) +
      '<label>' +
      tr('Position') +
      '</label>' +
      pair(number('x', 'X'), number('y', 'Y')) +
      '<label>' +
      tr('Size') +
      '</label>' +
      pair(number('w', 'W'), number('h', 'H')) +
      '<label>' +
      tr('Scale') +
      ' ' +
      button('link', 'Link scale axes', S.linked ? 'link' : 'unlinked', S.linked ? 'linked' : '') +
      '</label>' +
      pair(number('sx', 'X', '%'), number('sy', 'Y', '%')) +
      '<label>' +
      tr('Rotation') +
      '</label>' +
      number('rotation', 'R', '°') +
      '</section>' +
      '<section>' +
      head('Appearance') +
      (group(l) ? '' : color) +
      (l.type === 'rect'
        ? number('radius', 'Corner', 'px')
        : l.type === 'ring'
          ? number('thickness', 'Stroke', 'px')
          : '') +
      (l.type === 'text'
        ? '<div class="pair caption"><textarea id="caption" data-val="text" maxlength="4096" aria-label="' +
          tr('Caption') +
          '"></textarea>' +
          keyButton('text') +
          '</div>' +
          pair(
            '<select id="font" aria-label="' +
              tr('Font') +
              '"><option value="RobotoMonoBold">' +
              tr('Mono bold') +
              '</option><option value="RobotoMedium">' +
              tr('Medium') +
              '</option></select>',
            number('fontSize', 'Size')
          )
        : '') +
      number('opacity', 'Opacity', '%') +
      '</section>' +
      curve(l) +
      '<section>' +
      head('Timing') +
      pair(number('start', 'In', 's'), number('end', 'Out', 's')) +
      '</section>' +
      '<section>' +
      head('Hierarchy') +
      '<label>' +
      tr('Parent') +
      '</label><select id="parent" aria-label="' +
      tr('Parent layer') +
      '"><option value="">' +
      tr('Stage') +
      '</option>' +
      d.layers
        .filter((a) => group(a) && a !== l && !S.tree.ancestors(a).includes(l))
        .map(
          (a) =>
            '<option value="' + a.id + '" ' + (l.parent === a.id ? 'selected' : '') + '>' + esc(a.name) + '</option>'
        )
        .join('') +
      '</select></section></fieldset>';
    if ($('#font')) $('#font').value = l.font;
    if ($('#curve')) {
      $('#curve').onpointerdown = (e) => {
        const keys = targets();
        if (!keys.length) return;
        const r = e.target.getBoundingClientRect();
        const x = (ev) => clamp((((ev.clientX - r.left) * 240) / r.width - 12) / 216, 0, 1);
        const ease = keys[0].k.e,
          a = Array.isArray(ease) ? [...ease] : [0.33, 0, 0.67, 1];
        const index = Math.abs(a[0] - x(e)) < Math.abs(a[2] - x(e)) ? 0 : 2;
        stop();
        begin();
        const update = (ev) => {
          a[index] = round(x(ev));
          a[index + 1] = round(clamp((88 - ((ev.clientY - r.top) * 106) / r.height) / 70, -0.24, 1.24));
          for (const { k } of keys) k.e = [...a];
          refreshFrame();
        };
        update(e);
        drag(
          e,
          (_, ev) => update(ev),
          () => commit()
        );
      };
    }
    box.scrollTop = sy;
    lastEase = null;
    frame();
  }
  function frame() {
    const l = current();
    if (!l) return;
    for (const el of box.querySelectorAll('[data-val]')) {
      if (el === document.activeElement) continue;
      const p = el.dataset.val;
      el.value = p === 'color' || p === 'text' ? value(l, p, S.time) : display(l, p);
    }
    const hex = $('[data-hex]');
    if (hex && hex !== document.activeElement) hex.value = value(l, 'color', S.time).toUpperCase();
    for (const b of box.querySelectorAll('[data-key]')) {
      b.classList.toggle('animated', !!l.keys[b.dataset.key]?.length);
      b.classList.toggle('on', !!at(l, b.dataset.key));
    }
    paintCurve();
  }
  function setValue(l, p, v, old) {
    if (['w', 'h'].includes(p)) v = clamp(v, 1, 100000);
    if (p === 'fontSize') v = clamp(v, 1, 5000);
    if (p === 'radius' || p === 'thickness') v = clamp(v, 0, 100000);
    if (p === 'start') v = clamp(v, 0, Math.max(0, l.end - 0.001));
    if (p === 'end') v = clamp(v, l.start + 0.001, S.doc.duration);
    if (S.linked && ['sx', 'sy'].includes(p)) {
      const other = p === 'sx' ? 'sy' : 'sx';
      change(l, other, old[p] ? (v * old[other]) / old[p] : v);
    }
    change(l, p, v);
  }
  const scales = (l) => ({ sx: value(l, 'sx', S.time), sy: value(l, 'sy', S.time) });
  function changeProject(el) {
    const p = el.name,
      d = S.doc;
    if (!el.checkValidity() || (!el.value.trim() && p !== 'audioPath')) {
      render();
      return;
    }
    edit(() => {
      if (p === 'duration') {
        const end = +el.value,
          old = d.duration;
        const factor = end / old;
        for (const l of d.layers) {
          l.start *= factor;
          l.end = Math.min(end, l.end * factor);
          for (const { k } of Timeline.entries(l)) k.t = Math.min(end, k.t * factor);
        }
        for (const m of d.markers) m.time = Math.min(end, m.time * factor);
        S.time *= factor;
        d.duration = end;
      } else d[p] = p === 'fps' ? +el.value : el.value;
    });
    if (p === 'duration') toast('Rescaled all shots and keyframes to fit');
  }
  box.onchange = (e) => {
    const el = e.target,
      l = current();
    if (el.name) {
      changeProject(el);
      return;
    }
    if (!l) return;
    if (el.id === 'easeProp') {
      targetProp = el.value;
      paintCurve(true);
      return;
    }
    if (el.id === 'parent') {
      reparent(LayerOrder.movable(S.tree, S.sel), L(el.value));
      return;
    }
    if (el.id === 'rename') {
      if (el.value.trim()) edit(() => (l.name = el.value.trim()));
      return;
    }
    if (el.id === 'interpolation') {
      edit(() => {
        for (const { k } of targets()) k.e = el.value === 'custom' ? [0.33, 0, 0.67, 1] : el.value;
      });
      return;
    }
    const p = el.id === 'font' ? 'font' : el.hasAttribute('data-hex') ? 'color' : el.dataset.val;
    if (!p) return;
    const v = ['color', 'text', 'font'].includes(p) ? el.value : +el.value / pct(p);
    if (p === 'color' && !/^#[\da-f]{6}$/i.test(v)) {
      render();
      return;
    }
    edit(() => {
      for (const obj of selected().filter((o) => !frozen(o))) setValue(obj, p, v, scales(obj));
    });
  };
  box.onclick = (e) => {
    const b = e.target.closest('[data-key]'),
      jump = e.target.closest('[data-jump]');
    if (jump) {
      seek(S.doc.markers[+jump.dataset.jump].time, true);
      return;
    }
    if (!b) return;
    targetProp = b.dataset.key;
    const remove = at(current(), targetProp);
    edit(() => {
      S.keys = [];
      for (const l of selected().filter((l) => !frozen(l))) {
        const k = at(l, targetProp);
        if (k && remove) removeKey({ k, l, p: targetProp });
        else if (!remove)
          S.keys.push({ l, p: targetProp, k: put(l, targetProp, S.time, value(l, targetProp, S.time)) });
      }
    });
  };
  box.onpointerdown = (e) => {
    const p = e.target.dataset.slide;
    if (!p || frozen(current())) return;
    e.preventDefault();
    stop();
    begin();
    const init = selected()
      .filter((o) => !frozen(o))
      .map((l) => ({ l, v: value(l, p, S.time), old: scales(l) }));
    drag(
      e,
      (d, ev) => {
        for (const { l, v, old } of init)
          setValue(
            l,
            p,
            v + (d.x * (ev.shiftKey ? 0.1 : 1)) / (['start', 'end'].includes(p) ? S.doc.fps : pct(p)),
            old
          );
        refreshFrame();
      },
      () => commit()
    );
  };
  Object.assign(controls, {
    properties: () => panel('properties'),
    scene: () => panel('scene'),
    link: () => {
      S.linked = !S.linked;
      render();
    },
    key: () =>
      edit(() => {
        S.keys = [];
        for (const l of selected().filter((l) => !frozen(l)))
          for (const p of keyed) S.keys.push({ l, p, k: put(l, p, S.time, value(l, p, S.time)) });
        if (!S.keys.length) toast('Select an unlocked layer first');
      }),
  });
  function panel(id) {
    S.panel = id;
    document.body.classList.remove('hideR');
    render();
    box.scrollTop = 0;
  }
  return { render, frame };
})();
