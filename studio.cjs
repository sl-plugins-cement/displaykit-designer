#!/usr/bin/env node
// Node entry point for the same project model, presets, renderer and compiler as the web editor.
'use strict';
const fs = require('node:fs');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { pipeline } = require('node:stream/promises');
const { parseArgs } = require('node:util');
for (const moduleName of [
  'model',
  'example',
  'rigs',
  'effects',
  'templates',
  'terminal',
  'geometry',
  'motion',
  'renderer',
  'print',
  'draft',
  'looks',
  'playback',
  'export',
])
  require('./' + moduleName + '.js');
const { DK } = globalThis;

DK.canvas = (w, h) => {
  let api;
  try {
    api = require('@napi-rs/canvas');
  } catch {
    throw Error('Rendering needs @napi-rs/canvas. Install beside studio.cjs or point NODE_PATH at its node_modules.');
  }
  return api.createCanvas(w, h);
};

function preset(name) {
  const rig = DK.rigs.find((r) => r.name.toLowerCase() === name.toLowerCase());
  if (!rig) throw Error('Unknown preset ' + name + '. Run studio.cjs list for names.');
  return rig;
}
function build(name, options, duration, fps, source = []) {
  const r = preset(name);
  const fields = Object.fromEntries(Object.entries(r.fields).map(([k, f]) => [k, f.value]));
  for (const [k, v] of Object.entries(options)) {
    const f = r.fields[k];
    if (
      !Object.hasOwn(r.fields, k) ||
      (f.type
        ? typeof v !== 'string' ||
          (f.type === 'select' && !Object.hasOwn(f.options, v)) ||
          (f.type === 'color' && !/^#[a-f\d]{6}$/i.test(v)) ||
          v.length > (f.maxLength || 4096)
        : !Number.isFinite(v) || v < f.min || v > f.max || (f.step === 1 && !Number.isInteger(v)))
    )
      throw Error('Invalid ' + name + ' option ' + k + '. Run studio.cjs list "' + name + '" for fields.');
    fields[k] = v;
  }
  if (!Number.isFinite(duration) || duration <= 0 || duration > 3600 || !Number.isInteger(fps) || fps < 1 || fps > 120)
    throw Error('Invalid duration or frame rate');
  return r.build(fields, duration, fps, structuredClone(source));
}
function create(settings = {}) {
  const doc = DK.validate({ ...DK.blank(), ...settings });
  function add(type, name, props = {}) {
    const parent = props.parent;
    const layer = DK.layer(type, name, {
      start: parent?.start ?? 0,
      end: parent?.end ?? doc.duration,
      ...props,
      parent: parent?.id ?? parent ?? null,
    });
    doc.layers.push(layer);
    return layer;
  }
  function key(layer, time, pose, ease = 'smooth') {
    for (const [k, v] of Object.entries(pose)) {
      if (!Object.hasOwn(DK.props, k)) throw Error('Unknown track ' + k);
      DK.put(layer, k, time, v, ease);
    }
    return layer;
  }
  function rig(name, start, duration, options = {}, parent = null, source = []) {
    if (!Number.isFinite(start) || start < 0 || start + duration > doc.duration + 1e-6)
      throw Error(name + ' lies outside the project');
    const selected = source.length ? DK.freezeSelection(doc, source, start) : [];
    const layers = build(name, options, duration, doc.fps, selected);
    for (const l of layers) {
      const shift = (t) => Math.min(doc.duration, start + t);
      l.start = shift(l.start);
      l.end = shift(l.end);
      for (const track of Object.values(l.keys)) for (const k of track) k.t = shift(k.t);
      if (parent && !l.parent) {
        l.parent = parent.id;
        for (const [p, offset] of [
          ['x', 960],
          ['y', 540],
        ]) {
          l[p] -= offset;
          for (const k of l.keys[p] || []) k.v -= offset;
        }
      }
    }
    doc.layers.push(...layers);
    return layers[0];
  }
  return {
    doc,
    add,
    key,
    rig,
    marker: (time, name) => doc.markers.push({ time, name }),
    save: (path) => save(doc, path),
  };
}
const save = (doc, path) => fs.writeFileSync(path, JSON.stringify(DK.validate(doc)));
const open = (path) => DK.readProject(fs.readFileSync(path, 'utf8'));
function renderer(doc, width = 1280) {
  DK.validate(doc);
  if (!Number.isInteger(width) || width < 16 || width > 7680 || width % 2)
    throw Error('Use an even width from 16 to 7680');
  const height = Math.round((width * 9) / 32) * 2;
  const canvas = DK.canvas(width, height),
    ctx = canvas.getContext('2d'),
    tree = DK.tree(doc);
  ctx.scale(width / 1920, height / 1080);
  function frame(t) {
    if (!Number.isFinite(t) || t < 0 || t > doc.duration) throw Error('Time outside project');
    ctx.fillStyle = doc.background;
    ctx.fillRect(0, 0, 1920, 1080);
    DK.draw(ctx, DK.frameTree(doc, tree, t), doc, t);
    return canvas;
  }
  return { frame, width, height };
}
async function video(doc, path, width, fps = doc.fps) {
  if (!Number.isInteger(fps) || fps < 1 || fps > 120) throw Error('FPS must be 1 to 120');
  const r = renderer(DK.bake(doc), width);
  const child = spawn(
    'ffmpeg',
    [
      '-nostdin',
      '-loglevel',
      'error',
      '-y',
      '-f',
      'rawvideo',
      '-pix_fmt',
      'rgba',
      '-s',
      r.width + 'x' + r.height,
      '-r',
      String(fps),
      '-i',
      'pipe:0',
      '-vcodec',
      'libx264',
      '-crf',
      '17',
      '-preset',
      'veryfast',
      '-pix_fmt',
      'yuv420p',
      '-movflags',
      '+faststart',
      path,
    ],
    { stdio: ['pipe', 'ignore', 'inherit'] }
  );
  function* frames() {
    for (let i = 0; i < Math.ceil(doc.duration * fps); i++) {
      // The canvas reuses its pixel buffer. Keep each queued frame stable until ffmpeg consumes it.
      yield Buffer.from(r.frame(i / fps).data());
    }
  }
  const [[status]] = await Promise.all([once(child, 'close'), pipeline(frames(), child.stdin)]);
  if (status !== 0) throw Error('ffmpeg exited with status ' + status);
}

function sheet(doc, count = 12, columns = 3) {
  if (!Number.isInteger(count) || count < 1 || count > 120 || !Number.isInteger(columns) || columns < 1 || columns > 10)
    throw Error('Use 1–120 frames and 1–10 columns');
  columns = Math.min(columns, count);
  const width = 480,
    height = 270,
    pitch = height + 30;
  const canvas = DK.canvas(columns * width, Math.ceil(count / columns) * pitch);
  const ctx = canvas.getContext('2d'),
    r = renderer(doc, width);
  ctx.fillStyle = '#14171e';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.font = 'bold 14px Consolas, monospace';
  ctx.fillStyle = '#cacae0';
  for (let i = 0; i < count; i++) {
    const t = (doc.duration * (i + 0.5)) / count;
    const x = (i % columns) * width,
      y = Math.floor(i / columns) * pitch;
    ctx.drawImage(r.frame(t), x, y);
    ctx.fillText(t.toFixed(2) + ' s', x + 12, y + height + 20);
  }
  return canvas.toBuffer('image/png');
}
module.exports = { DK, create, build, open, save, renderer, video, sheet };
const help = `DisplayKit Designer · Node 20+
  node studio.cjs list [preset name|--json]            list presets or print control schema
  node studio.cjs inspect file.dk.json          validate and estimate property writes
  node studio.cjs png file.dk.json out.png [second] [width]
  node studio.cjs sheet file.dk.json out.png [count] [columns]    timed contact sheet
  node studio.cjs video file.dk.json out.mp4 [width] [fps]    silent, requires ffmpeg
  node studio.cjs cs file.dk.json out.cs [ClassName] [--layer | --kit | --plugin [--trigger join|spawn|round]] [--exact] [--editable]
  node studio.cjs extract editable.cs file.dk.json  recover the embedded project
  node studio.cjs bake file.dk.json out.dk.json     flatten render styles into layers
  node studio.cjs looks                         list available render styles

Author in a .cjs file alongside studio.cjs. No server or browser required.
  const {create, open, DK} = require('./studio.cjs');
  const s = create({name:'Demo', duration:4, fps:30, background:'#101020'});
  const a = s.add('text','Title',{x:960,y:540,w:1200,h:110,fontSize:80,text:'SIGNAL'});
  s.key(a,0,{opacity:0,y:590},'out');
  s.key(a,1,{opacity:1,y:540});
  s.marker(1,'Reveal');
  s.save('demo.dk.json');

To resume a GUI project, use const s = create(open('demo.dk.json')).
The same call accepts a .cs exported with --editable. Only its JSON snapshot is read.
Save again and open the .dk.json in the GUI. Shift C edits JSON in place.
s.doc is the editable project. Times are absolute seconds. The stage is 1920 x 1080.
s.add(type,name,props) returns a layer. Types: group clip rect ellipse ring glow text.
Use parent:layer for coordinates relative to its center. w/h define full dimensions.
Layers draw in insertion order. Visibility uses start/end, sx/sy are scale factors.
Key x,y,rotation (degrees),sx,sy,color (#rrggbb),text,opacity (0–1).
Easing from each key: linear, smooth, in, out, hold or [x1,y1,x2,y2]. Text is stepped.
s.rig(name,start,duration,options={},parent=null,source=[]) returns the preset root.
Pass existing scene layers in source for selection effects. Options match list "Name". For motion modifiers, add children under the returned group.
Use DK.tree(s.doc).family(root) to adjust descendants. s.doc.layers holds all layers.
Add look:{mode:'ascii',columns:120,rate:8,ink:'#ffdb87',ramp:'.:+AX',shading:'edge'}
to a layer or s.doc. See looks for character sets and algorithms. Order the ramp
from sparse to dense. Blueprint accepts stroke (0.25–16) and sheet (full, grid or plain).
Use s.save(path) or open(path) then create(open(path)) to continue editing.
The editor opens .dk.json directly. C# defaults to one-call playback for LabAPI on
SCP:SL 15.0. Call SequenceLayer.Play(player) to start, SequenceLayer.Stop(player) to
cancel, and SequenceLayer.StopAll() in your plugin's Disable() method.
Use --plugin for a complete LabAPI plugin. It plays on join by default. Use --trigger
spawn for each spawn or --trigger round for all players at round start.
Use --layer to drive a DisplayKit layer manually, or --kit for ReinforcementsSystem.
Use --exact to disable motion thresholds and --editable to include an editable snapshot.
All modes export visuals only. The host must play any audio referenced by AudioPath.
Use renderer(doc,width).frame(seconds) for a canvas, sheet(doc,count,columns) for PNG bytes.
Append --delivery to png, sheet or video for optimized forward playback.\nFor PNG, video or character filters, install @napi-rs/canvas next to studio.cjs
(npm install --no-save @napi-rs/canvas). All other commands use only Node.`;
function exportSource(args) {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      layer: { type: 'boolean' },
      kit: { type: 'boolean' },
      plugin: { type: 'boolean' },
      trigger: { type: 'string', multiple: true },
      exact: { type: 'boolean' },
      editable: { type: 'boolean' },
    },
  });
  if (positionals.length < 2 || positionals.length > 3)
    throw Error('Usage: node studio.cjs cs file.dk.json out.cs [ClassName] [options]');
  if ([values.layer, values.kit, values.plugin].filter(Boolean).length > 1)
    throw Error('Choose only one of --layer, --kit or --plugin.');
  if (values.trigger && !values.plugin) throw Error('--trigger requires --plugin.');
  if (values.trigger?.length > 1) throw Error('Supply only one --trigger.');
  const trigger = values.trigger?.[0] ?? 'join';
  if (!['join', 'spawn', 'round'].includes(trigger)) throw Error('Use --trigger join, spawn or round.');
  const mode = values.plugin ? 'plugin' : values.layer || values.kit ? 'layer' : 'playback';
  const [file, out, name = 'SequenceLayer'] = positionals;
  const raw = open(file);
  const code = DK.exportCS(DK.bake(raw), name, !values.kit, !values.exact, { mode, trigger });
  fs.writeFileSync(out, values.editable ? DK.embedProject(code, raw) : code);
}
async function cli(args) {
  const [cmd, file, out, arg, extra] = args.filter((x) => x !== '--delivery');
  if (!cmd || cmd === '--help' || cmd === 'help') return console.log(help);
  if (cmd === 'list' && file === '--json') return console.log(JSON.stringify(DK.rigs, null, 2));
  if (cmd === 'list')
    return console.log(
      file
        ? JSON.stringify(preset(file), null, 2)
        : DK.rigs.map((r) => [r.category || 'Motion rigs', r.name, r.description].join(' | ')).join('\n')
    );
  if (cmd === 'looks')
    return console.log(JSON.stringify({ modes: DK.looks, shading: DK.shading, alphabets: DK.alphabets }, null, 2));
  if (cmd === 'cs') return exportSource(args.slice(1));
  const raw = open(file);
  if (cmd === 'extract') return save(raw, out);
  const doc =
    args.includes('--delivery') && ['png', 'sheet', 'video'].includes(cmd)
      ? DK.delivery(DK.bake(raw), !args.includes('--kit'))
      : raw;
  if (cmd === 'png')
    return fs.writeFileSync(
      out,
      renderer(doc, extra ? +extra : undefined)
        .frame(+(arg || 0))
        .toBuffer('image/png')
    );
  if (cmd === 'sheet') return fs.writeFileSync(out, sheet(doc, arg ? +arg : undefined, extra ? +extra : undefined));
  if (cmd === 'video') return video(doc, out, arg ? +arg : undefined, extra ? +extra : undefined);
  const scene = DK.bake(doc);
  if (cmd === 'bake') return save(scene, out);
  if (cmd !== 'inspect') throw Error('Unknown command. See studio.cjs --help');
  console.log(
    JSON.stringify(
      {
        name: doc.name,
        duration: doc.duration,
        fps: doc.fps,
        layers: doc.layers.length,
        elements: DK.elementCount(scene),
        markers: doc.markers,
        estimatedWrites: DK.exportStats(scene, true),
      },
      null,
      2
    )
  );
}
if (require.main === module)
  cli(process.argv.slice(2)).catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  });
