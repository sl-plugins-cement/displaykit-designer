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

const LayerOrder = require('./layer-order.js');
test('Shift extends and contracts a range in visible row order with the target active', () => {
  const visible = ['g', 'c', 'b', 'a'];
  assert.deepEqual(LayerOrder.range(visible, 'a', 'c'), ['a', 'b', 'c']);
  assert.deepEqual(LayerOrder.range(visible, 'a', 'b'), ['a', 'b']);
  assert.deepEqual(LayerOrder.range(visible, 'c', 'a', ['g', 'a']), ['g', 'c', 'b', 'a']);
  assert.deepEqual(LayerOrder.range(visible, 'filtered', 'b'), ['b']);
});

test('dragging a selection respects paint order, selected ancestors, locks and cycles', () => {
  const group = DK.layer('group', 'Container');
  const clip = DK.layer('clip', 'Mask', { parent: group.id });
  const shape = DK.layer('ellipse', 'Nested', { parent: clip.id });
  const locked = DK.layer('group', 'Locked', { locked: true });
  const blocked = DK.layer('rect', 'Blocked', { parent: locked.id });
  const other = DK.layer('rect', 'Top');
  // The flat storage order can differ from the visible sibling order after nesting.
  const doc = { ...DK.blank(), layers: [group, locked, other, shape, clip, blocked] };
  const tree = DK.tree(doc);
  const moving = LayerOrder.movable(tree, [other.id, blocked.id, shape.id, clip.id]);
  assert.deepEqual(moving, [clip, other]);
  assert.equal(LayerOrder.canDrop(tree, moving, locked), false);
  assert.equal(LayerOrder.canDrop(tree, moving, clip, shape), false);
  assert.equal(LayerOrder.canDrop(tree, [group], clip), false);
  assert.equal(LayerOrder.canDrop(tree, moving, group, clip), false);
  assert.equal(LayerOrder.canDrop(tree, moving, group), true);
  assert.equal(LayerOrder.canDrop(tree, moving, null), true);
  doc.layers = LayerOrder.insert(doc.layers, moving);
  for (const l of moving) l.parent = null;
  assert.deepEqual(DK.tree(doc).children(), [group, locked, clip, other]);
  assert.equal(shape.parent, clip.id);
  DK.validate(doc);
});

test('all four ordering commands preserve selection order within each parent independently', () => {
  const a = { parent: null },
    b = { parent: null },
    c = { parent: null },
    d = { parent: null },
    e = { parent: null };
  const child = { parent: 'p' },
    sibling = { parent: 'p' };
  const initial = [a, child, b, c, sibling, d, e];
  const run = (forward, all) => {
    const layers = [...initial];
    LayerOrder.arrange(layers, [d, child, b, c], forward, all);
    return layers;
  };
  assert.deepEqual(run(true, false), [a, sibling, e, b, child, c, d]);
  assert.deepEqual(run(false, false), [b, child, c, d, sibling, a, e]);
  assert.deepEqual(run(true, true), [a, sibling, e, b, child, c, d]);
  assert.deepEqual(run(false, true), [b, child, c, d, sibling, a, e]);
  const layers = [a, b, c, d, e];
  LayerOrder.arrange(layers, [d, b], true, false);
  assert.deepEqual(layers, [a, c, b, e, d]);
  LayerOrder.arrange(layers, [d, b], false, true);
  assert.deepEqual(layers, [b, d, a, c, e]);
  LayerOrder.arrange(layers, [d, b], true, true);
  assert.deepEqual(layers, [a, c, e, b, d]);
});

test('a group keeps its swatch after receiving a layer, reordering, and reopening', () => {
  const part = DK.layer('rect', 'Part');
  const group = DK.layer('group', 'Group');
  const doc = { ...DK.blank(), layers: [part, group] };
  const tint = (doc, layer) => LayerOrder.colorIndex(DK.tree(doc), layer, 6);
  const original = tint(doc, group);
  doc.layers = LayerOrder.insert(doc.layers, [part]);
  part.parent = group.id;
  assert.equal(tint(doc, group), original);
  assert.equal(tint(doc, part), original);
  const opened = JSON.parse(JSON.stringify(doc));
  assert.equal(tint(opened, opened.layers[1]), original);
});

test('playback and plugin wrap the same native scene without changing manual or Kit exports', () => {
  const s = create({ duration: 4, audioPath: 'audio/theme.wav' });
  s.add('text', 'Caption', { text: 'Hello' });
  const plan = DK.prepareExport(s.doc, true);
  const manual = plan.code('Intro');
  assert.equal(manual, DK.exportCS(s.doc, 'Intro', true, true, { mode: 'layer' }));
  assert.doesNotMatch(manual, /LabApi|static void Play/);
  assert.match(DK.exportCS(s.doc, 'Intro', false), /class Intro : DkLayer/);
  const playback = plan.code('Intro', true, { mode: 'playback' });
  assert.match(playback, /public static void Play\(Player player\)/);
  assert.match(playback, /AudioPath is metadata only/);
  assert.doesNotMatch(playback, /Plugin<|\.Joined \+=/);
  const renderer = (code) => code.slice(code.indexOf('    internal void Render'));
  assert.equal(renderer(playback), renderer(manual));
  for (const trigger of ['join', 'spawn', 'round']) {
    const options = { mode: 'plugin', trigger };
    const code = plan.code('Intro', false, options);
    assert.equal(code, DK.exportCS(s.doc, 'Intro', true, false, options));
    assert.match(code, /IntroPlugin : LabApi.Loader.Features.Plugins.Plugin<IntroConfig>/);
    assert.equal(code.match(/Trigger \{ get; set; \} = PlaybackTrigger\.(\w+);/)[1].toLowerCase(), trigger);
    assert.deepEqual(DK.readProject(DK.embedProject(code, s.doc)), s.doc);
  }
});

test('export rejects invalid modes, names and triggers before emitting C#', () => {
  const doc = DK.blank();
  const emit = (name, mode, trigger, standalone = true) =>
    DK.exportCS(doc, name, standalone, false, { mode, trigger });
  assert.throws(() => emit('Intro', 'unknown'), /mode/);
  assert.throws(() => emit('Intro', 'plugin', 'join; }'), /trigger/);
  assert.throws(() => emit('Intro', 'plugin', 'constructor'), /trigger/);
  assert.throws(() => emit('Intro', 'playback', 'join', false), /native/);
  assert.throws(() => emit('Stop', 'playback'), /class name/);
  assert.match(emit('Stop', 'layer'), /class Stop :/);
});

test('CLI defaults to one-call playback and preserves existing files on incompatible flags', (t) => {
  const fs = require('node:fs');
  const path = require('node:path');
  const { spawnSync } = require('node:child_process');
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'dk-export-'));
  const input = path.join(dir, 'scene.dk.json');
  const output = path.join(dir, 'scene.cs');
  const doc = DK.blank();
  fs.writeFileSync(input, JSON.stringify(doc));
  t.after(() => {
    for (const file of [input, output]) fs.rmSync(file, { force: true });
    fs.rmdirSync(dir);
  });
  function run(...args) {
    return spawnSync(process.execPath, [require.resolve('./studio.cjs'), 'cs', input, output, ...args], { encoding: 'utf8' });
  }
  const read = () => fs.readFileSync(output, 'utf8');
  assert.equal(run().status, 0);
  assert.match(read(), /SequenceLayer.Play\(player\)/);
  assert.equal(run('--layer').status, 0);
  assert.doesNotMatch(read(), /LabApi/);
  assert.equal(run('--plugin', '--trigger', 'round', '--editable').status, 0);
  assert.match(read(), / = PlaybackTrigger.Round;/);
  assert.deepEqual(DK.readProject(read()), doc);
  const saved = read();
  for (const args of [['--kit', '--plugin'], ['--trigger', 'spawn'], ['--plugin', '--trigger', 'bad']]) {
    assert.notEqual(run(...args).status, 0);
    assert.equal(read(), saved);
  }
});
