'use strict';
controls.look = () => {
  stop();
  const layer = editable().length === 1 ? editable()[0] : null;
  const choice = (name, label, value, options) => rigField(name, { label, value, options, type: 'select' });
  const scopes = { scene: 'Entire scene' };
  if (layer) scopes.layer = tr('Selection · {0}', layer.name);
  const scope = layer && (layer.look || !S.doc.look) ? 'layer' : 'scene';
  const modes = { original: 'Original', ...DK.looks };
  const d = modal(
    'Render style',
    '<div class="rigLayout"><div class="sampleBox"><canvas id="lookFrame" width="896" height="504"></canvas><p id="lookNote"></p><p>' +
      esc(
        tr(
          'Choose Original to remove a style. Group layers to filter them together. The scene background is for preview only.'
        )
      ) +
      '</p></div><div class="settingsBox">' +
      choice('scope', 'Apply to', scope, scopes) +
      choice('mode', 'Style', 'original', modes) +
      '<div id="adjust">' +
      field('ink', 'Ink', '#ffd28a', 'color') +
      field('gain', 'Contrast (%)', 120, 'number', 'min="10" max="400"') +
      field('stroke', 'Line weight (px)', 2.8, 'number', 'min=".25" max="16" step="any"') +
      choice('sheet', 'Drawing sheet', 'full', { full: 'Grid & dimensions', grid: 'Grid only', plain: 'Plain' }) +
      field('columns', 'Columns', 112, 'number', 'min="12" max="220"') +
      field('rate', 'Samples / s', 8, 'number', 'min="1" max="30"') +
      choice('shading', 'Shading', 'edge', DK.shading) +
      choice('alphabet', 'Character set', 'terminal', {
        terminal: 'Terminal',
        binary: 'Binary',
        numbers: 'Digits',
        code: 'Symbols',
        bars: 'Bars',
        fine: 'Fine tones',
        custom: 'Custom',
      }) +
      '<label class="field"><span>' +
      esc(tr('Allowed characters')) +
      '</span><input name="ramp" maxlength="96" autocomplete="off" spellcheck="false" placeholder="' +
      esc(tr('Automatic')) +
      '"></label></div>' +
      '</div></div>',
    () => {
      const look = read();
      const target = form.elements.scope.value === 'scene' ? S.doc : layer;
      edit(() => {
        if (look) target.look = look;
        else delete target.look;
      });
    },
    'Apply style'
  );
  const form = d.querySelector('form'),
    fields = form.elements;
  const canvas = $('#lookFrame'),
    ctx = canvas.getContext('2d');
  function read() {
    const v = Object.fromEntries(new FormData(form));
    if (v.mode === 'original') return;
    const look = { mode: v.mode };
    for (const p of ['ink', 'sheet', 'ramp', 'shading']) if (v[p]) look[p] = v[p];
    for (const p of ['columns', 'rate', 'gain', 'stroke']) if (v[p]) look[p] = +v[p];
    if (!DK.validLook(look)) throw Error('Use 1–96 printable ASCII characters with at least one visible character.');
    return look;
  }
  function preview() {
    const mode = fields.mode.value;
    const chars = ['ascii', 'matrix'].includes(mode);
    const print = ['dots', 'mosaic', 'hatch'].includes(mode);
    const outline = ['contour', 'blueprint', 'neon'].includes(mode);
    for (const id of ['columns', 'rate', 'ramp', 'gain', 'ink', 'stroke', 'sheet', 'alphabet', 'shading']) {
      const visible =
        id === 'stroke'
          ? outline
          : id === 'sheet'
            ? mode === 'blueprint'
            : id === 'columns'
              ? chars || print
              : id === 'ink'
                ? chars || print || outline || mode === 'tint'
                : id === 'gain'
                  ? !outline && !['negative', 'original'].includes(mode)
                  : chars;
      fields[id].closest('label').hidden = !visible;
      fields[id].disabled = !visible;
    }
    fields.columns.closest('label').querySelector('span').textContent = tr(print ? 'Detail' : 'Columns');
    const msg = $('#lookNote');
    const submit = form.querySelector('[type=submit]');
    submit.disabled = true;
    if (!form.checkValidity()) return;
    try {
      const look = read();
      const doc = { ...S.doc };
      if (fields.scope.value === 'scene') doc.look = look;
      else doc.layers = doc.layers.map((l) => (l === layer ? { ...l, look } : l));
      ctx.setTransform(canvas.width / 1920, 0, 0, canvas.height / 1080, 0, 0);
      ctx.fillStyle = doc.background;
      ctx.fillRect(0, 0, 1920, 1080);
      DK.draw(ctx, DK.frameTree(doc, DK.tree(doc), S.time), doc, S.time);
      msg.textContent = tr(
        print
          ? 'Native marks follow the shape as it moves. Detail controls the number of marks.'
          : outline
            ? 'Shape edges follow the animation. Larger groups and scenes include a drawing surface.'
            : chars
              ? 'Enter characters from light to dense, or use Variable density to scatter only the listed symbols. Empty cells stay blank. Fewer columns and samples reduce text traffic.'
              : 'Colors are mapped on shapes, text and their keyframes.'
      );
      submit.disabled = false;
    } catch (err) {
      msg.textContent = tr(err.message);
    }
  }
  function reset() {
    const target = fields.scope.value === 'scene' ? S.doc : layer;
    const defaults = { mode: 'original', ...DK.lookDefaults(target.look?.mode), ramp: '', ...target.look };
    for (const name of ['mode', 'ink', 'gain', 'rate', 'columns', 'ramp', 'sheet', 'stroke', 'shading'])
      fields[name].value = defaults[name];
    loadAlphabet(defaults.mode, defaults.ramp);
    preview();
  }
  function loadAlphabet(mode, ramp) {
    fields.ramp.value = ramp || DK.alphabets[mode === 'matrix' ? 'binary' : 'terminal'];
    fields.alphabet.value = Object.keys(DK.alphabets).find((k) => DK.alphabets[k] === fields.ramp.value) || 'custom';
  }
  form.oninput = (e) => {
    if (e.target === fields.scope) return reset();
    if (e.target === fields.mode) {
      const mode = fields.mode.value;
      fields.ink.value = DK.lookDefaults(mode).ink;
      if (['ascii', 'matrix'].includes(mode)) {
        if (fields.alphabet.value !== 'custom') loadAlphabet(mode);
        fields.shading.value = DK.lookDefaults(mode).shading;
      }
    }
    if (e.target === fields.alphabet) {
      if (fields.alphabet.value === 'custom') fields.ramp.select();
      else fields.ramp.value = DK.alphabets[fields.alphabet.value];
    }
    if (e.target === fields.ramp) fields.alphabet.value = 'custom';
    preview();
  };
  reset();
};
