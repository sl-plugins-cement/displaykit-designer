'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const { create, DK } = require('./studio.cjs');

test('every library preset builds with its defaults and exports standalone C#', () => {
  for (const { name } of DK.rigs) {
    const s = create({ duration: 4, fps: 30 });
    const root = s.rig(name, 0, 4);
    assert.ok(s.doc.layers.includes(root), name);
    const cs = DK.exportCS(s.doc, 'PresetLayer', true);
    assert.match(cs, /class PresetLayer : System\.IDisposable/, name);
    assert.doesNotMatch(cs, /\b(?:undefined|NaN|Infinity)\b/, name);
  }
});

test('Caption cues keeps timed text and emits both C# targets', () => {
  const s = create({ duration: 5 });
  const page = s.add('group', 'Page', { x: 960, y: 540 });
  const root = s.rig('Caption cues', 1, 3, {}, page);
  assert.equal(root.parent, page.id);
  assert.ok(s.doc.layers.slice(2).every((l) => l.parent === root.id));
  const captions = s.doc.layers.filter((l) => l.type === 'text');
  assert.deepEqual(
    captions.map((l) => [l.start, l.end]),
    [
      [1, 2],
      [2, 3],
      [3, 4],
    ]
  );
  for (const standalone of [true, false]) {
    const cs = DK.exportCS(s.doc, 'CueLayer', standalone);
    assert.match(cs, standalone ? /class CueLayer : System\.IDisposable/ : /class CueLayer : DkLayer/);
    assert.match(cs, /void Render\(float seconds\)/);
    assert.match(cs, /"WELCOME"/);
    if (cs.includes('Lead(')) assert.match(cs, /float Lead\(/);
  }
  assert.throws(() => DK.exportCS(s.doc, 'CueLayer {}'));
});

test('delivery preserves trims, hard cuts, text and a single-frame flash on a long timeline', () => {
  const s = create({ duration: 121, fps: 30 });
  const parent = s.add('group', 'Delayed', { start: 0.5, end: 1.5 });
  const tag = s.add('text', 'Label', { parent });
  s.key(tag, 0, { x: 100, text: 'A' }, 'linear');
  s.key(tag, 1, { x: 250, text: 'B' }, 'hold');
  s.key(tag, 1.3, { x: 400, text: 'C' }, 'linear');
  s.key(tag, 2, { x: 505, text: 'D' });
  const flash = s.add('rect', 'Flash', { start: 2 / 30, end: 3 / 30 });
  const { layers } = DK.tree(DK.delivery(s.doc));
  const label = layers.get(tag.id);
  assert.deepEqual([label.parent, label.start, label.end], [parent.id, 0.5, 1.5]);
  assert.deepEqual(layers.get(flash.id), flash);
  const frames = [15, 30, 38, 39, 45];
  const samples = (p) => frames.map((f) => DK.value(label, p, f / 30));
  assert.deepEqual(samples('x'), [175, 250, 250, 400, 430]);
  assert.deepEqual(samples('text'), ['A', 'B', 'B', 'C', 'C']);
});

test('smooth motion sends fewer changes without drift or edits to the source', () => {
  const s = create({ duration: 4, fps: 30 });
  const card = s.add('rect', 'Card', { w: 320, h: 160 });
  s.key(card, 0, { x: 400 });
  s.key(card, 4, { x: 520 });
  const original = structuredClone(s.doc);
  const path = (layer) => Array.from({ length: 121 }, (_, i) => DK.value(layer, 'x', i / 30));
  const changes = (xs) => xs.filter((v, i) => i && v !== xs[i - 1]).length;
  const exact = path(card);
  for (const standalone of [true, false]) {
    const sent = path(DK.delivery(s.doc, standalone).layers[0]);
    const stats = DK.exportStats(s.doc, standalone);
    assert.equal(stats.before, changes(exact));
    assert.equal(stats.after, changes(sent));
    assert.ok(stats.after <= stats.before / 2);
    assert.ok(sent.every((x, i) => Math.abs(x - exact[i]) < 3));
    assert.deepEqual([sent[0], sent.at(-1)], [400, 520]);
    assert.notEqual(DK.exportCS(s.doc, 'CardLayer', standalone), DK.exportCS(s.doc, 'CardLayer', standalone, false));
  }
  assert.deepEqual(s.doc, original);
});
test('editable C# preserves original layers, curves and styles without executing code', () => {
  const s = create({ duration: 4 });
  const layer = s.add('text', 'Title', {
    text: '测试 \u2028 #endregion \u202e',
    look: { mode: 'ascii', ramp: ' @', shading: 'edge' },
  });
  s.key(layer, 0, { x: 20 }, [0.35, 0.1, 0.7, 0.65]);
  s.key(layer, 4, { x: 520 });
  const code = DK.embedProject('// Generated code', s.doc);
  assert.deepEqual(DK.readProject(code), s.doc);
  assert.deepEqual(DK.readProject(JSON.stringify(s.doc)), s.doc);
  assert.throws(() => DK.readProject('class Layer {}'), /editable project/);
  assert.throws(() => DK.readProject(DK.embedProject('x', s.doc).replace('"fps":30', '"fps":0')), /settings/);
});

test('long tracks and collections use bounded C# initializer methods', () => {
  const s = create({ duration: 12 });
  const layer = s.add('rect', 'Meter');
  for (let i = 0; i < 360; i++) s.key(layer, i / 30, { x: i }, 'linear');
  const code = DK.exportCS(s.doc, 'LongMovie', true, false);
  assert.match(code, /Track0 = MakeTrack0\(\);/);
  assert.match(code, /MakeTrack0Part3\(keys\);/);
  assert.match(code, /keys\[359\] = new\(/);
  assert.equal(DK.validClassName('MakeTrack0Part0'), false);
});

test('one cue sheet makes a movable stack of panels and styled captions', () => {
  const s = create({ duration: 5 });
  const root = s.rig('Caption cues', 1, 3, {
    cues: '0 3 960 540 840 170 #331100 | box\n0 3 960 540 72 #ffc461 | READY',
  });
  const [, panel, title] = s.doc.layers;
  assert.deepEqual([panel.type, panel.w, panel.x, panel.parent], ['rect', 840, 0, root.id]);
  assert.deepEqual([title.text, title.fontSize, title.color, title.start, title.end], ['READY', 72, '#ffc461', 1, 4]);
  DK.validate(s.doc);
});

test('Chinese preset search and labels preserve project data and English identifiers', () => {
  const vm = require('node:vm');
  const fs = require('node:fs');
  const root = { lang: 'en' };
  const context = vm.createContext({ document: { documentElement: root } });
  for (const file of ['i18n', 'zh-library', 'zh-dialogs', 'zh'])
    vm.runInContext(fs.readFileSync(require.resolve('./' + file + '.js'), 'utf8'), context);
  const { tr } = context;
  const labels = new Set([...Object.values(DK.looks), ...Object.values(DK.props), ...Object.values(DK.types)]);
  for (const rig of DK.rigs) {
    labels
      .add(rig.name)
      .add(rig.description)
      .add(rig.category || 'Motion rigs');
    for (const field of Object.values(rig.fields)) {
      labels.add(field.label);
      for (const option of Object.values(field.options || {})) labels.add(option);
    }
  }
  for (const label of labels) {
    root.lang = 'en';
    assert.equal(tr(label), label);
    const searchable = tr.zh(label);
    root.lang = 'zh-CN';
    assert.equal(tr(label), searchable);
    if (/[A-Za-z]/.test(label)) assert.match(tr(label), /[\u3400-\u9fff]/, label);
  }
  assert.equal(tr('{0} layers', 3), '3 个图层');
  assert.equal(tr('untouched {0}'), 'untouched {0}');
  root.lang = 'en';
  assert.equal(tr('{0} layers', 3), '3 layers');
  assert.equal(tr('Caption cues'), 'Caption cues');
});

test('translation templates retain their placeholders and have unique keys', () => {
  const vm = require('node:vm');
  const fs = require('node:fs');
  const seen = new Set();
  const slots = (text) => (text.match(/\{\d+\}/g) || []).sort();
  function registerZh(strings) {
    for (const [label, translation] of Object.entries(strings)) {
      assert.ok(!seen.has(label), label);
      seen.add(label);
      assert.deepEqual(slots(translation), slots(label), label);
    }
  }
  for (const file of ['zh-library', 'zh-dialogs', 'zh'])
    vm.runInNewContext(fs.readFileSync(require.resolve('./' + file + '.js'), 'utf8'), { registerZh });
});
