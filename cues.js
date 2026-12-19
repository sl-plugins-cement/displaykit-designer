'use strict';
// A cue sheet owns numbered rows only. Other children and the group's own
// transform, timing, animation and identity belong to the visual editor.
const CueEditor = (() => {
  const rig = DK.rigs.find((r) => r.name === 'Caption cues');
  const isSheet = (l) => l?.type === 'group' && (Object.hasOwn(l, 'cueSheet') || l.name === rig.name);
  function owner(l) {
    if (isSheet(l)) return l;
    const parent = L(l?.parent);
    return isSheet(parent) && (parent.cueSheet === undefined || Number.isInteger(l.cueRow)) ? parent : null;
  }
  function options(source) {
    if (
      !source ||
      source.version !== 1 ||
      !Number.isInteger(source.fps) ||
      source.fps < 1 ||
      source.fps > 120 ||
      !Number.isFinite(source.duration) ||
      source.duration <= 0 ||
      source.duration > 3600
    )
      throw Error('This group has no readable caption settings.');
    const values = {};
    for (const [name, f] of Object.entries(rig.fields)) {
      const v = source[name];
      const ok =
        f.type === 'textarea'
          ? typeof v === 'string' && v.length <= 4096
          : f.type === 'select'
            ? typeof v === 'string' && Object.hasOwn(f.options, v)
            : f.type === 'color'
              ? typeof v === 'string' && /^#[\da-f]{6}$/i.test(v)
              : Number.isFinite(v) && v >= f.min && v <= f.max;
      if (!ok) throw Error(tr('Check the saved {0} in Code view.', tr(f.label)));
      values[name] = v;
    }
    return values;
  }
  function build(root, source) {
    const [group, ...rows] = buildPreset(rig, options(source), source.duration, source.fps);
    for (const l of rows) {
      l.parent = root.id;
      l.start += root.start;
      l.end += root.start;
      for (const { k } of Timeline.entries(l)) k.t += root.start;
    }
    return { sheet: group.cueSheet, rows };
  }
  // Compare generated values with a small tolerance for clips moved on the timeline.
  function same(a, b) {
    if (a === b) return true;
    if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) < 1e-7;
    if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
    return (
      Object.keys(a).length === Object.keys(b).length &&
      Object.keys(a).every((k) => Object.hasOwn(b, k) && same(a[k], b[k]))
    );
  }
  function matches(l, row) {
    return (
      row &&
      Object.keys(l).every((k) => Object.hasOwn(row, k)) &&
      Object.keys(row).every((k) => k === 'id' || k === 'cueRow' || same(l[k], row[k]))
    );
  }

  // Older projects did not keep the source. Recover a sheet only when rebuilding
  // it reproduces every child, including its animation and visual properties.
  function recover(root, children) {
    if (
      !children.length ||
      children.length > 200 ||
      children.some((l) => !['rect', 'text'].includes(l.type) || l.cueRow !== undefined)
    )
      return;
    const source = { ...rigValues(rig), version: 1, duration: root.end - root.start, fps: S.doc.fps, style: 'cut' };
    const animated = children.find((l) => l.type === 'text' && Object.keys(l.keys).length);
    if (animated) {
      const track = animated.keys.text || animated.keys.opacity;
      if (!track?.length) return;
      source.style = animated.keys.y ? 'slide' : animated.keys.opacity ? 'fade' : track[0].v ? 'decode' : 'type';
      source.speed = Math.max(0.01, Math.round((track.at(-1).t - animated.start) * 100) / 100);
    }
    const relative = (t) => Math.round((t - root.start) * 1e9) / 1e9;
    source.cues = children
      .map((l) =>
        [
          relative(l.start),
          relative(l.end),
          l.x + 960,
          l.y + 540,
          l.type === 'rect' ? l.w + ' ' + l.h : l.fontSize,
          l.color,
          '|',
          l.type === 'rect' ? 'box' : l.text.replaceAll('\n', '\\n'),
        ].join(' ')
      )
      .join('\n');
    try {
      const { rows } = build(root, source);
      if (rows.length === children.length && children.every((l, i) => matches(l, rows[i]))) return source;
    } catch {
      /* Leave an unrecognised legacy group untouched. */
    }
  }
  function read(root) {
    const children = S.tree.children(root.id);
    const legacy = !Object.hasOwn(root, 'cueSheet');
    const source = legacy ? recover(root, children) : root.cueSheet;
    if (legacy && !source)
      throw Error('This older group cannot be rebuilt safely. Its layers are still editable individually.');
    const original = build(root, source).rows;
    const rows = legacy ? children : children.filter((l) => Object.hasOwn(l, 'cueRow'));
    if (
      rows.length !== original.length ||
      rows.some((l, i) => !['rect', 'text'].includes(l.type) || (!legacy && l.cueRow !== i))
    )
      throw Error(
        'Cue layers were removed, duplicated or reordered. Restore their original order or edit them individually.'
      );
    return { root, original, source, rows };
  }
  function update({ root, original, rows }, values) {
    const { sheet, rows: next } = build(root, {
      ...values,
      version: 1,
      duration: root.end - root.start,
      fps: S.doc.fps,
    });
    const replaced = new Map(),
      conflicts = [];
    rows.forEach((old, i) => {
      const fresh = next[i];
      // Leave unedited rows alone, including changes made in the timeline.
      if (matches(original[i], fresh)) {
        replaced.set(old, old.cueRow === i ? old : { ...old, cueRow: i });
        return;
      }
      if (frozen(old)) throw Error(tr('Unlock “{0}” before changing this cue.', old.name));
      if (!matches(old, original[i])) conflicts.push(old.name || tr('Row {0}', i + 1));
      if (fresh) replaced.set(old, { ...old, ...fresh, id: old.id });
      else replaced.set(old, null);
    });
    const layers = [];
    for (const l of S.doc.layers) {
      if (l === root) layers.push({ ...root, cueSheet: sheet });
      else if (!replaced.has(l)) layers.push(l);
      else if (replaced.get(l)) layers.push(replaced.get(l));
      if (l === rows.at(-1)) layers.push(...next.slice(rows.length));
    }
    const doc = DK.validate({ ...S.doc, layers });
    return { doc, conflicts, count: next.length, tree: DK.tree(doc) };
  }

  function open() {
    const root = owner(current());
    if (!root || frozen(root) || S.sel.length !== 1) return;
    stop();
    let state;
    try {
      state = read(root);
    } catch (err) {
      toast(err.message);
      return;
    }
    const v = state.source,
      duration = root.end - root.start;
    const dialog = modal(
      'Edit caption cues',
      '<div class="rigLayout"><div class="sampleBox">' +
        '<canvas id="sample" width="864" height="486" aria-label="' +
        esc(tr('Cue preview')) +
        '"></canvas>' +
        '<input type="range" id="cueSeek" aria-label="' +
        esc(tr('Seconds into clip')) +
        '" min="0" step="any" max="' +
        duration +
        '">' +
        '<div id="rigStatus" role="status"></div><p>' +
        esc(tr(rig.description)) +
        '</p>' +
        '<p id="cueConflict" hidden></p><label class="check" hidden><input id="cueConfirm" type="checkbox">' +
        esc(tr('Replace these manual edits')) +
        '</label>' +
        '</div><div class="settingsBox">' +
        '<label>' +
        esc(tr('Captions')) +
        '<textarea name="cues" required rows="9" maxlength="4096" spellcheck="false"></textarea></label>' +
        Object.entries(rig.fields)
          .filter(([k]) => k !== 'cues')
          .map(([k, f]) => rigField(k, { ...f, value: v[k] }))
          .join('') +
        '</div></div>',
      () => {
        if (!refreshDraft() || (draft.conflicts.length && !confirm.checked)) return false;
        edit(() => {
          S.doc = draft.doc;
          if (!draft.tree.layers.has(current().id)) S.sel = [root.id];
        });
      },
      'Update cues'
    );
    const form = dialog.querySelector('form'),
      seek = $('#cueSeek'),
      canvas = $('#sample');
    const confirm = $('#cueConfirm'),
      warning = $('#cueConflict'),
      status = $('#rigStatus');
    const apply = form.querySelector('[type=submit]'),
      ctx = canvas.getContext('2d');
    let draft;
    seek.value = S.time >= root.start && S.time < root.end ? S.time - root.start : duration * 0.4;
    form.elements.cues.value = v.cues;
    function draw() {
      if (!draft) return;
      const t = root.start + +seek.value;
      const { doc, tree, count } = draft;
      ctx.setTransform(canvas.width / 1920, 0, 0, canvas.height / 1080, 0, 0);
      ctx.fillStyle = doc.background;
      ctx.fillRect(0, 0, 1920, 1080);
      DK.draw(ctx, DK.frameTree(doc, tree, t), doc, t);
      status.textContent =
        tr(count === 1 ? '{0} cue' : '{0} cues', count) + ' · ' + round(+seek.value) + ' / ' + round(duration) + ' s';
    }
    function refreshDraft() {
      apply.disabled = true;
      try {
        const values = {};
        for (const [key, f] of Object.entries(rig.fields)) {
          const field = form.elements[key];
          if (!field.validity.valid) throw Error(tr('Check {0}.', tr(f.label)));
          values[key] = f.type ? field.value : +field.value;
        }
        draft = update(state, values);
        const conflicts = draft.conflicts;
        warning.hidden = confirm.parentElement.hidden = !conflicts.length;
        warning.textContent = tr(
          conflicts.length > 3
            ? 'This change will replace manual edits to {0} and {1} more.'
            : 'This change will replace manual edits to {0}.',
          conflicts.slice(0, 3).join(', '),
          conflicts.length - 3
        );
        draw();
        apply.disabled = conflicts.length > 0 && !confirm.checked;
        return true;
      } catch (err) {
        draft = null;
        warning.hidden = confirm.parentElement.hidden = true;
        status.textContent = tr(err.message);
        return false;
      }
    }
    form.oninput = (e) => {
      if (e.target === seek) {
        draw();
        return;
      }
      if (e.target !== confirm) confirm.checked = false;
      refreshDraft();
    };
    refreshDraft();
    form.elements.cues.focus();
  }
  return { owner, open };
})();
controls.editCues = CueEditor.open;
