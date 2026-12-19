'use strict';
registerZh({
  'Drawing color': '绘制颜色',
  'Selection fill': '所选图层的填充色',
  'Project colors': '项目颜色',
  'Custom color': '自定义颜色',
  'Apply color': '应用颜色',
  'Enter a three- or six-digit hex color': '请输入三位或六位十六进制色值',
});
const Palette = (() => {
  const trigger = document.createElement('button');
  trigger.id = 'fillPalette';
  trigger.title = 'Fill color';
  trigger.setAttribute('aria-label', trigger.title);
  trigger.setAttribute('aria-haspopup', 'dialog');
  trigger.setAttribute('aria-expanded', 'false');
  trigger.setAttribute('aria-controls', 'colorPanel');
  trigger.innerHTML = '<span></span>' + icon('down');
  $('#tools [data-act="clip"]').after(trigger);

  const panel = document.createElement('div');
  panel.id = 'colorPanel';
  panel.hidden = true;
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-labelledby', 'colorTitle');
  document.body.append(panel);

  const grid = [
    'ffffff e4e6ec c8cbd6 9ca1b2 777e90 555c6d 383e4b 242832 131620 000000',
    'ffc7cc ffdbba fff1b2 dcf7a8 b2f4cf a7f3ef b3eaff c3d2ff e5c9ff ffc6ea',
    'ff888a ffad70 ffde68 b6eb65 6be3a5 59e1d1 5eecff 87afff bfa5ff ff8dd8',
    'ff4759 ff802b ffb927 8ace34 20c882 13bfb8 16b7f3 4385ff a990ff eb4eb0',
    'cf2349 d8551f d98a14 589924 129766 128c8d 007fbc 3156da 8658e6 b52c91',
    '831538 8a361e 875913 345f1b 0b5a43 085560 0c4b76 253781 542991 74195f',
  ]
    .join(' ')
    .split(' ')
    .map((hex) => '#' + hex);
  let brush;
  const color = (type) => brush || (type === 'text' ? '#ffffff' : type === 'glow' ? '#5eecff' : '#a990ff');
  // While drawing, the previously selected layer must stay untouched.
  const editing = () => S.tool === 'select' || S.tool === 'hand';
  const paintable = (layer) => layer && !group(layer) && !frozen(layer);
  function refresh() {
    const target = editing() && L(S.sel.findLast((id) => paintable(L(id))));
    const fill = target ? value(target, 'color', S.time) : color(S.tool);
    if (trigger.dataset.color !== fill) {
      trigger.dataset.color = fill;
      trigger.style.setProperty('--fill', fill);
    }
  }
  function close() {
    panel.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
  }
  function choose(fill) {
    brush = fill.toLowerCase();
    close();
    const layers = editing() ? selected().filter(paintable) : [];
    if (layers.length) edit(() => layers.forEach((layer) => change(layer, 'color', brush)));
    else refresh();
    trigger.focus({ preventScroll: true });
  }
  function swatches(list, fill) {
    return (
      '<div class="colorGrid">' +
      list
        .map(
          (hex) =>
            '<button type="button" data-swatch="' +
            hex +
            '" style="background:' +
            hex +
            '" title="' +
            hex.toUpperCase() +
            '" aria-label="' +
            hex.toUpperCase() +
            '" aria-pressed="' +
            (hex === fill) +
            '"></button>'
        )
        .join('') +
      '</div>'
    );
  }
  function open() {
    stop();
    refresh();
    const fill = trigger.dataset.color.toLowerCase();
    const used = new Set();
    for (let i = S.doc.layers.length - 1; i >= 0 && used.size < 10; i--) {
      const l = S.doc.layers[i];
      if (!group(l)) used.add(value(l, 'color', S.time).toLowerCase());
    }
    const title = editing() && selected().some(paintable) ? 'Selection fill' : 'Drawing color';
    panel.innerHTML =
      '<strong id="colorTitle">' +
      tr(title) +
      '</strong>' +
      swatches(grid, fill) +
      (used.size ? '<small>' + tr('Project colors') + '</small>' + swatches([...used], fill) : '') +
      '<form><input type="color" aria-label="' +
      tr('Custom color') +
      '" title="' +
      tr('Custom color') +
      '" value="' +
      fill +
      '"><input type="text" aria-label="' +
      tr('Hex color') +
      '" spellcheck="false" maxlength="7" value="' +
      fill.toUpperCase() +
      '"><button class="primary" aria-label="' +
      tr('Apply color') +
      '" title="' +
      tr('Apply color') +
      '">' +
      icon('check') +
      '</button></form>';
    const custom = panel.querySelector('input[type=color]');
    const hex = panel.querySelector('input[type=text]');
    custom.onchange = () => choose(custom.value);
    hex.onfocus = () => hex.select();
    hex.oninput = () => hex.setCustomValidity('');
    panel.querySelector('form').onsubmit = (e) => {
      e.preventDefault();
      const raw = hex.value.trim().replace(/^#/, '');
      if (!/^([\da-f]{3}|[\da-f]{6})$/i.test(raw)) {
        hex.setCustomValidity(tr('Enter a three- or six-digit hex color'));
        hex.reportValidity();
        return;
      }
      choose('#' + (raw.length === 3 ? raw.replace(/./g, '$&$&') : raw));
    };
    const r = trigger.getBoundingClientRect();
    panel.hidden = false;
    trigger.setAttribute('aria-expanded', 'true');
    panel.style.left = clamp(r.left - 8, 6, innerWidth - panel.offsetWidth - 6) + 'px';
    panel.style.top = clamp(r.bottom + 6, 6, innerHeight - panel.offsetHeight - 6) + 'px';
    (panel.querySelector('[aria-pressed=true]') || panel.querySelector('button')).focus({ preventScroll: true });
  }
  trigger.onclick = () => (panel.hidden ? open() : close());
  panel.onclick = (e) => {
    const swatch = e.target.closest('[data-swatch]');
    if (swatch) choose(swatch.dataset.swatch);
  };
  function dismiss(e) {
    if (!panel.hidden && !panel.contains(e.target) && !trigger.contains(e.target)) close();
  }
  document.addEventListener('pointerdown', dismiss);
  document.addEventListener('focusin', dismiss);
  window.addEventListener('resize', close);
  $('#tools').addEventListener('scroll', close);
  // Keep palette navigation separate from the editor's single-key shortcuts.
  trigger.onkeydown = (e) => {
    if (e.key === ' ' || e.key === 'Enter') e.stopPropagation();
  };
  panel.onkeydown = (e) => {
    e.stopPropagation();
    if (e.key === 'Escape') {
      close();
      trigger.focus({ preventScroll: true });
    } else if (e.target.dataset.swatch) {
      const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -10, ArrowDown: 10 }[e.key];
      if (!step) return;
      e.preventDefault();
      const chips = [...panel.querySelectorAll('[data-swatch]')];
      chips[chips.indexOf(e.target) + step]?.focus();
    }
  };
  return { color, refresh };
})();
