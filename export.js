// Static art stays in the constructor. Only animated elements and parents need
// references at runtime. Both targets use the same geometry and curve compiler.
(() => {
  'use strict';
  const DK = globalThis.DK;

  // Imported data only enters the output as typed literals or single-line comments.
  const reserved = new Set(
    (
      'Canvas Color DkLayer DisplayCanvas DisplayElement DisplayText Duration Fps AudioPath Markers ' +
      'Render Ready SpawnTo Destroy IsDestroyed OnCanvasConstructed FontType TextAnchor ReferenceHub ' +
      'Primitives P PropertyWriteCache ShapePrimitives StageScaler Mathf Vector4 Interpolation Key ' +
      'At Mix Segment Bezier Channel Glow Caption SetCaption Text Opacity Scale Rotate Move BgColor ' +
      'BorderColor TextColor Hex WithAlpha NewCanvas CentredRow InlineText HasCjk TextCentre IsConstructed ' +
      'Setup Constructed Dispose Position Overflow Justify Align FlexDirection WhiteSpace StyleColor ' +
      'StyleFloat StyleScale StyleRotate StyleTranslate Angle Length Translate Vector2 Color32 ' +
      'System Mirror UnityEngine DisplayKit DisplayKitDesigner ReinforcementsSystem LiftCaption ReferenceEquals'
    ).split(' ')
  );
  DK.validClassName = (name) =>
    typeof name === 'string' &&
    /^[A-Z][A-Za-z0-9_]{0,127}$/.test(name) &&
    !reserved.has(name) &&
    !/^(Build|Draw|Track|MakeTrack)\d+(?:Part\d+)?$/.test(name);

  function num(value) {
    if (!Number.isFinite(value) || !Number.isFinite(Math.fround(value))) {
      throw new Error('Export requires finite DisplayKit coordinates and times.');
    }
    return Math.fround(value) === 0 ? '0f' : value + 'f';
  }

  function rgb(color) {
    if (typeof color !== 'string' || !/^#[0-9a-f]{6}$/i.test(color)) {
      throw new Error('Invalid RGB color in the scene.');
    }
    return `Hex(0x${color.slice(1)})`;
  }

  function literal(value) {
    // Escape C# line terminators and bidirectional controls in source.
    return JSON.stringify(String(value)).replace(
      /[\u0085\u2028-\u202e\u2066-\u2069]/g,
      (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0')
    );
  }

  const comment = (value) => String(value).replace(/[\0-\x1f\u0085\u2028\u2029\u202a-\u202e\u2066-\u2069]+/g, ' ');

  // Optional source snapshot. Only the JSON is read back. Never execute the
  // surrounding C# or try to interpret arbitrary changes to generated code.
  const projectTag = '// DisplayKitDesigner.Project.v1 ';
  DK.embedProject = (code, doc) => {
    const data = JSON.stringify(DK.validate(doc)).replace(
      /[\u0085\u2028-\u202e\u2066-\u2069]/g,
      (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0')
    );
    return code + '\n' + projectTag + data + '\n';
  };
  DK.readProject = (source) => {
    const text = source.trim();
    if (text.startsWith('{')) return DK.validate(JSON.parse(text));
    const tag = text.lastIndexOf('\n' + projectTag);
    if (tag < 0) throw Error('Open a .dk.json file or a C# export with an editable project included.');
    const start = tag + 1 + projectTag.length;
    const end = text.indexOf('\n', start);
    return DK.validate(JSON.parse(text.slice(start, end < 0 ? undefined : end)));
  };

  function paintOrder(project) {
    const { children } = DK.tree(project);
    const order = [];
    const visit = (parent) => {
      for (const layer of children(parent?.layer.id)) {
        if (layer.hidden) continue;
        const start = Math.max(parent?.start ?? 0, layer.start);
        const end = Math.min(parent?.end ?? project.duration, layer.end);
        if (start > end || (start === end && end < project.duration)) continue;
        const entry = { layer, parent, start, end, ref: '_n' + order.length };
        order.push(entry);
        visit(entry);
      }
    };
    visit(null);
    return order;
  }

  DK.elementCount = (project) =>
    paintOrder(project).reduce(
      (count, { layer }) => count + (layer.type === 'glow' ? 17 : layer.type === 'text' ? 3 : 1),
      1
    );

  function interpolation(e) {
    if (Array.isArray(e) && e.length === 4) {
      return ', Interpolation.Cubic, new Vector4(' + e.map(num).join(', ') + ')';
    }
    switch (e) {
      case 'linear':
        return '';
      case 'smooth':
        return ', Interpolation.Smooth';
      case 'in':
        return ', Interpolation.In';
      case 'out':
        return ', Interpolation.Out';
      case 'hold':
        return ', Interpolation.Hold';
      default:
        throw new Error('Unknown keyframe interpolation.');
    }
  }

  // Identical tracks (for example on a radial array) share one immutable key table.
  function trackBank() {
    const ids = new Map(),
      tables = [];
    function sample(layer, property) {
      const keys = layer.keys[property];
      const kind = property === 'color' ? 'Color' : property === 'text' ? 'string' : 'float';
      const format = kind === 'Color' ? rgb : kind === 'string' ? literal : num;
      if (!keys?.length) return format(layer[property]);
      if (keys.length === 1) return format(keys[0].v);
      const signature = kind + JSON.stringify(keys);
      if (!ids.has(signature)) {
        const id = 'Track' + tables.length;
        ids.set(signature, id);
        const rows = keys.map(({ t, v, e }, i) => {
          const ease = kind === 'string' || i === keys.length - 1 ? '' : interpolation(e);
          return `        new(${num(t)}, ${format(v)}${ease}),`;
        });
        // Mono's importer exhausts the server stack on a single type initializer
        // with tens of thousands of struct literals. Bound both the factory
        // and the individual blocks for long tracks.
        const array = 'Key<' + kind + '>[]';
        const factory = 'Make' + id;
        const chunks = [];
        const calls = [];
        const size = 96;
        for (let start = 0; start < rows.length && rows.length > size; start += size) {
          const fill = factory + 'Part' + calls.length;
          calls.push('        ' + fill + '(keys);');
          const lines = rows
            .slice(start, start + size)
            .map((row, i) => '        keys[' + (start + i) + '] = ' + row.trim().slice(0, -1) + ';');
          chunks.push(
            '    private static void ' + fill + '(' + array + ' keys)\n    {\n' + lines.join('\n') + '\n    }'
          );
        }
        const body = chunks.length
          ? '        var keys = new Key<' +
            kind +
            '>[' +
            rows.length +
            '];\n' +
            calls.join('\n') +
            '\n        return keys;'
          : '        return new ' +
            array +
            '\n        {\n' +
            rows.map((row) => '    ' + row).join('\n') +
            '\n        };';
        tables.push(
          '    private static readonly ' +
            array +
            ' ' +
            id +
            ' = ' +
            factory +
            '();\n' +
            '    private static ' +
            array +
            ' ' +
            factory +
            '()\n    {\n' +
            body +
            '\n    }\n' +
            chunks.join('\n')
        );
      }
      return `At(${ids.get(signature)}, t)`;
    }
    return { sample, tables };
  }

  // Keep method bodies small even for scenes with thousands of shapes.
  function methods(blocks, prefix, parameter, argument) {
    const calls = [],
      bodies = [];
    for (let i = 0; i < blocks.length; i += 48) {
      const name = prefix + calls.length;
      calls.push(`${name}(${argument});`);
      const lines = blocks.slice(i, i + 48).flatMap((lines) => lines);
      bodies.push(
        `    private void ${name}(${parameter})\n    {\n${lines.map((line) => '        ' + line).join('\n')}\n    }\n`
      );
    }
    return { calls, bodies };
  }

  // Build a delivery copy. Text, exposure boundaries, discontinuities, reversals
  // and explicitly held values retain their timing. Motion channels on a layer
  // share sample times, so a translating + rotating surface stays coherent.
  function schedule(project, spacing) {
    const { duration, fps } = project;
    const frame = (t) => Math.ceil(t * fps - 1e-6);
    const seconds = (f) => Math.min(duration, f / fps);
    let capacity = 850000;
    const graph = DK.tree(project);
    const magnitudes = new Map();
    const peak = (l, p) => l.keys[p]?.reduce((m, k) => Math.max(m, Math.abs(k.v)), Math.abs(l[p])) ?? Math.abs(l[p]);
    function magnification(l) {
      if (!l) return 1;
      if (!magnitudes.has(l))
        magnitudes.set(l, magnification(graph.layers.get(l.parent)) * Math.max(peak(l, 'sx'), peak(l, 'sy')));
      return magnitudes.get(l);
    }
    function sample(layer) {
      const keys = { ...layer.keys };
      const tracks = Object.keys(keys).filter(
        (p) =>
          p !== 'text' &&
          keys[p].length > 1 &&
          keys[p].some((k, i) => i && keys[p][i - 1].e !== 'hold' && k.v !== keys[p][i - 1].v)
      );
      if (!tracks.length || layer.hidden) return layer;
      const from = Math.max(frame(layer.start), Math.min(...tracks.map((p) => frame(keys[p][0].t))));
      const to = Math.min(frame(layer.end), frame(duration), Math.max(...tracks.map((p) => frame(keys[p].at(-1).t))));
      const cost = (to - from + 1) * tracks.length;
      if (to - from < 6 || cost > capacity) return layer;
      capacity -= cost;
      const hard = new Set([from, to]);
      for (const p of tracks) {
        const all = keys[p];
        for (let i = 0; i < all.length; i++) {
          const { t, v, e } = all[i],
            a = all[i - 1],
            b = all[i + 1];
          if (
            !a ||
            !b ||
            a.e === 'hold' ||
            e === 'hold' ||
            (v === a.v) !== (v === b.v) ||
            p === 'color' ||
            (v - a.v) * (b.v - v) < 0 ||
            (p === 'opacity' && v !== a.v && (v === 0 || v === 1)) ||
            ((p === 'sx' || p === 'sy') && v * a.v <= 0)
          )
            hard.add(frame(t));
        }
      }
      // A bucket covers at most three source frames. Use its center sample,
      // except at a boundary where the first sample must be exact.
      const points = [...hard].filter((f) => f >= from && f <= to).sort((a, b) => a - b);
      const slots = [];
      for (let i = 0; i < points.length; i++) {
        const f = points[i],
          b = points[i + 1];
        slots.push([f, f]);
        if (b === undefined) continue;
        const width = b - f;
        const n = Math.max(1, Math.round(width / spacing), Math.ceil((width + 1) / 3));
        const first = Math.min(2, Math.ceil(width / n)),
          remaining = width - first;
        for (let j = 1; j < n; j++) {
          const start = f + first + Math.round(((j - 1) * remaining) / (n - 1));
          const last = f + first + Math.round((j * remaining) / (n - 1)) - 1;
          slots.push([start, Math.floor((start + last) / 2)]);
        }
      }
      // Keep high-velocity features and short impulses at the project rate.
      // A detailed foreground object travels further per update than a background particle.
      const mag = Math.max(0.5, magnification(graph.layers.get(layer.parent)));
      const radius = Math.max(DK.group(layer) ? 900 : 10, Math.hypot(layer.w, layer.h) / 2);
      // Smaller features can tolerate a wider dead band. Always compare against
      // the last value sent so slow drift accumulates instead of disappearing.
      const thin = Math.min(layer.w, layer.h) <= 8 || layer.w * layer.h <= 2000;
      const tolerance = (thin ? 2.4 : 1.5) / mag;
      const eps = {
        x: tolerance,
        y: tolerance,
        rotation: (tolerance * 180) / Math.PI / radius / Math.max(peak(layer, 'sx'), peak(layer, 'sy'), 1),
        sx: tolerance / radius,
        sy: tolerance / radius,
        opacity: thin ? 0.032 : 0.018,
      };
      const detailed = layer.w * layer.h > 2500 && Math.min(layer.w, layer.h) > 24;
      const limits = {
        x: detailed ? 20 : 60,
        y: detailed ? 20 : 60,
        rotation: detailed ? 10 : 25,
        opacity: 0.18,
        sx: 0.28,
        sy: 0.28,
      };
      const windows = slots.map(([start, center], i) => {
        const next = slots[i + 1]?.[0] ?? to + 1;
        const keep = new Set();
        if (next - start > 1) {
          for (const p of tracks) {
            const limit = limits[p];
            if (!limit) continue;
            const v = DK.value(layer, p, seconds(center));
            for (const j of [start, next - 1]) {
              const actual = DK.value(layer, p, seconds(j));
              if (
                Math.abs(actual - v) > limit ||
                (p === 'opacity' && actual !== v && (actual <= 0 || actual >= 1)) ||
                ((p === 'sx' || p === 'sy') && Math.sign(actual) !== Math.sign(v))
              ) {
                for (const key of p === 'x' || p === 'y' ? ['x', 'y'] : p === 'sx' || p === 'sy' ? ['sx', 'sy'] : [p])
                  keep.add(key);
              }
            }
          }
        }
        return { start, center, next, keep };
      });
      for (const p of tracks) {
        const reduced = [];
        const original = keys[p];
        for (const { start, center, next, keep } of windows) {
          const full = keep.has(p);
          for (let f = start; f < (full ? next : start + 1); f++) {
            const v = DK.value(layer, p, seconds(full ? f : center));
            if (
              p !== 'opacity' &&
              DK.value(layer, 'opacity', seconds(f)) <= 0 &&
              (full ||
                (DK.value(layer, 'opacity', seconds(center)) <= 0 &&
                  DK.value(layer, 'opacity', seconds(next - 1)) <= 0))
            )
              continue;
            const prior = reduced.at(-1)?.v;
            const alpha = DK.clamp(DK.value(layer, 'opacity', seconds(f)), 0, 1);
            const threshold =
              p === 'opacity' ? eps.opacity + 0.022 * (1 - alpha) : (eps[p] || 0) / Math.sqrt(Math.max(0.15, alpha));
            const exact =
              hard.has(f) ||
              (p === 'opacity' && (v <= 0 || v >= 1 || prior === 0)) ||
              (p.startsWith('s') && v * prior <= 0);
            if (v !== prior && (prior === undefined || exact || Math.abs(v - prior) > threshold || p === 'color'))
              reduced.push({ v, t: seconds(f), e: 'hold' });
          }
        }
        if (reduced.length && reduced.length <= Math.max(3000, original.length * 2)) keys[p] = reduced;
      }
      return { ...layer, keys };
    }
    return { ...project, layers: project.layers.map(sample) };
  }

  // Count changes to individual DisplayKit fields. Track paired transforms as
  // a single update and account for the replicated edges of rings and glows.
  function measure(project, standalone, samples) {
    const tracks = [];
    for (const { layer: l, parent, start, end } of paintOrder(project)) {
      const has = (p) => l.keys[p]?.length;
      const timed = l.start > (parent?.start ?? 0) || l.end < (parent?.end ?? project.duration);
      const channels = [];
      if (timed || has('opacity')) channels.push(['opacity']);
      if (has('x') || has('y')) channels.push(['x', 'y']);
      if (has('sx') || has('sy')) channels.push(['sx', 'sy']);
      if (has('rotation')) channels.push(['rotation']);
      if (has('color') && !DK.group(l)) channels.push(['color']);
      if (has('text') && l.type === 'text') channels.push(['text']);
      if (channels.length) tracks.push({ l, parent, start, end, timed, channels });
    }
    const totalFrames = Math.ceil(project.duration * project.fps);
    const frames = samples ?? Math.min(totalFrames, Math.max(24, Math.floor(2500000 / Math.max(1, tracks.length))));
    const windows = frames === totalFrames ? 1 : Math.min(16, Math.ceil(frames / 32));
    let n = 0;
    for (let i = 0; i < windows; i++) {
      const size = Math.floor(((i + 1) * frames) / windows) - Math.floor((i * frames) / windows);
      const offset = Math.floor(((i + 0.5) * totalFrames) / windows - size / 2);
      for (const { l, parent, start, end, timed, channels } of tracks) {
        const cache = { text: l.text, color: standalone ? l.color : null };
        for (let j = 0; j <= size; j++) {
          const time = Math.min((offset + j) / project.fps, project.duration);
          if (
            time < (parent?.start ?? 0) ||
            (time >= (parent?.end ?? project.duration) && parent?.end < project.duration)
          )
            continue;
          const hidden = time < start || (time >= end && end < project.duration);
          for (const [p, q] of channels) {
            if (hidden && (!timed || p !== 'opacity')) continue;
            let a = hidden ? 0 : DK.value(l, p, time);
            if (p === 'opacity') a = DK.clamp(a, 0, 1);
            const b = q && DK.value(l, q, time);
            if (cache[p] === a && (!q || cache[q] === b)) continue;
            cache[p] = a;
            if (q) cache[q] = b;
            if (j) n += p === 'color' && l.type === 'ring' ? 4 : p === 'color' && l.type === 'glow' ? 16 : 1;
          }
        }
      }
    }
    return { writes: Math.round((n * totalFrames) / frames), frames, totalFrames };
  }
  function delivery(project, standalone) {
    const { writes: before, frames, totalFrames } = measure(project, standalone);
    let after = before,
      result = project;
    if (before && project.fps >= 20) {
      for (const spacing of [2.25, 3]) {
        const candidate = schedule(project, Math.min(spacing, project.fps / 10));
        const { writes } = measure(candidate, standalone, frames);
        if (writes < after) {
          result = candidate;
          after = writes;
        }
        if (after <= before * 0.5 || project.fps <= 20) break;
      }
    }
    return {
      result,
      stats: {
        before,
        after,
        frames,
        totalFrames,
        sampled: frames !== totalFrames,
        savedPercent: before ? Math.round((1 - after / before) * 1000) / 10 : 0,
      },
    };
  }
  DK.exportStats = (project, standalone = false) => delivery(DK.validate(project), standalone).stats;
  DK.delivery = (project, standalone = true) => delivery(DK.validate(project), standalone).result;

  function compile(project, standalone, source) {
    const exact = DK.tree(source).layers;
    const bank = trackBank();
    const fields = [],
      build = [],
      draw = [];
    let glow = false,
      caption = false,
      scaling = false;
    for (const { layer: l, parent, ref } of paintOrder(project)) {
      const name = '// ' + comment(l.name);
      const container = parent?.ref ?? 'stage';
      const clip = parent?.layer.type === 'clip' ? parent.layer : null;
      const animated = (prop) => l.keys[prop]?.length > 0;
      const raw = exact.get(l.id);
      const get = (prop) => {
        const sampled = bank.sample(l, prop);
        return raw.keys[prop] === l.keys[prop] ? sampled : '(_seek ? ' + bank.sample(raw, prop) + ' : ' + sampled + ')';
      };
      const moves = animated('x') || animated('y');
      // A trim matching its parent's span costs no per-frame call or network write.
      const start = parent?.start ?? 0,
        end = parent?.end ?? project.duration;
      const timed = l.start > start || l.end < end;
      // A group is a zero-sized anchor. A mask instead counts from its top left.
      const x = (clip ? clip.w / 2 : 0) + (moves ? 0 : l.x);
      const y = (clip ? clip.h / 2 : 0) + (moves ? 0 : l.y);
      const point = `${container}, ${num(x)}, ${num(y)}`;
      const box = `${container}, ${num(x - l.w / 2)}, ${num(y - l.h / 2)}, ${num(l.w)}, ${num(l.h)}`;
      const init = [],
        update = [];
      const shade = rgb(l.color);
      const tint = animated('color');
      let factory,
        aspect = 1;

      switch (l.type) {
        case 'group':
          factory = `P.Anchor(${point})`;
          break;
        case 'clip':
          factory = `${standalone ? 'P.Mask' : 'ShapePrimitives.CreateRotatedClip'}(${box})`;
          break;
        case 'rect':
          factory = `P.Box(${box}, ${shade})`;
          if (l.radius > 0) init.push(`${ref}.Border.Radius = ${num(Math.min(l.w / 2, l.h / 2, l.radius))};`);
          if (tint) update.push(`BgColor(${ref}, ${get('color')});`);
          break;
        case 'ellipse':
        case 'ring':
          aspect = l.h / l.w;
          if (l.type === 'ring') {
            factory = `P.Ring(${point}, ${num(l.w / 2)}, ${num(Math.min(l.w / 2, l.thickness))}, ${shade})`;
            if (tint) update.push(`BorderColor(${ref}, ${get('color')});`);
          } else {
            factory = `P.Disc(${point}, ${num(l.w / 2)}, ${shade})`;
            if (tint) update.push(`BgColor(${ref}, ${get('color')});`);
          }
          break;
        case 'glow':
          glow = true;
          aspect = l.h / l.w;
          factory = `P.Anchor(${point})`;
          if (tint) {
            fields.push(`    private readonly DisplayElement[] ${ref}Discs = new DisplayElement[16];`);
            update.push(`Glow(${ref}Discs, ${get('color')});`);
          }
          init.push(`Glow(${ref}, ${num(l.w / 2)}, ${shade}${tint ? ', ' + ref + 'Discs' : ''});`);
          break;
        case 'text': {
          caption = true;
          if (!['RobotoMonoBold', 'RobotoMedium'].includes(l.font)) throw new Error('Unsupported caption font.');
          factory = `P.Box(${box})`;
          const dynamic = animated('text') || tint;
          const font = `FontType.${l.font}, ${num(l.fontSize)}`;
          if (dynamic) fields.push(`    private DisplayText ${ref}Text = null!;`);
          init.push(
            `${dynamic ? ref + 'Text = ' : ''}Caption(${ref}, ${standalone ? '' : num(l.h / 2) + ', '}${font}, ${shade}, ${literal(l.text)});`
          );
          if (animated('text')) update.push(`SetCaption(${ref}Text, ${standalone ? '' : font + ', '}${get('text')});`);
          if (tint) update.push(`TextColor(${ref}Text, ${get('color')});`);
          break;
        }
        default:
          throw new Error('Unsupported layer type.');
      }
      if (moves) update.push(`Move(${ref}, ${get('x')}, ${get('y')});`);
      if (animated('rotation')) update.push(`Rotate(${ref}, ${get('rotation')});`);
      else if (l.rotation !== 0) init.push(`${standalone ? '' : 'P.'}Rotate(${ref}, ${num(l.rotation)});`);
      if (animated('sx') || animated('sy')) {
        scaling = true;
        const suffix = aspect === 1 ? '' : ' * ' + num(aspect);
        update.push(`${standalone ? 'P' : '_motion'}.Scale(${ref}, ${get('sx')}, ${get('sy')}${suffix});`);
      } else if (l.sx !== 1 || l.sy * aspect !== 1) {
        init.push(`P.Scale(${ref}, ${num(l.sx)}, ${num(l.sy * aspect)});`);
      }
      if (animated('opacity') || timed) update.push(`Opacity(${ref}, Mathf.Clamp01(${get('opacity')}));`);
      else if (l.opacity !== 1) init.push(`${ref}.Display.Opacity = ${num(DK.clamp(l.opacity, 0, 1))};`);

      let lines = update;
      if (timed) {
        const limits = [];
        if (l.start > start) limits.push(`t < ${num(l.start)}`);
        if (l.end < end) limits.push(`t >= ${num(l.end)}`);
        lines = [
          `if (${limits.join(' || ')}) Opacity(${ref}, 0f);`,
          'else',
          '{',
          ...update.map((line) => '    ' + line),
          '}',
        ];
      }
      if (update.length) {
        const span = [];
        if (start > 0) span.push(`t >= ${num(start)}`);
        if (end < project.duration) span.push(`t < ${num(end)}`);
        if (span.length) lines = [`if (${span.join(' && ')})`, '{', ...lines.map((line) => '    ' + line), '}'];
        draw.push([name, ...lines]);
      }
      const retained = update.length || l.type === 'group' || l.type === 'clip';
      if (retained) fields.push(`    private DisplayElement ${ref} = null!;`);
      const assign = retained ? ref + ' = ' : init.length ? 'var ' + ref + ' = ' : '';
      build.push([name, assign + factory + ';', ...init]);
    }
    return {
      fields,
      glow,
      caption,
      scaling,
      tables: bank.tables,
      build: methods(build, 'Build', 'DisplayElement stage', 'stage'),
      draw: methods(draw, 'Draw', 'float t', 't'),
    };
  }

  const samplers = `
    private enum Interpolation { Linear, Smooth, In, Out, Hold, Cubic }

    private readonly struct Key<T>
    {
        internal readonly float Time;
        internal readonly T Value;
        internal readonly Interpolation Ease;
        internal readonly Vector4 Curve;

        internal Key(float time, T value, Interpolation ease = Interpolation.Linear, Vector4 curve = default)
        {
            Time = time;
            Value = value;
            Ease = ease;
            Curve = curve;
        }
    }

    private static int Segment<T>(Key<T>[] keys, float t)
    {
        int lo = 0, hi = keys.Length;
        while (hi - lo > 1)
        {
            int mid = (lo + hi) / 2;
            if (keys[mid].Time <= t) lo = mid;
            else hi = mid;
        }
        return lo;
    }

    private static float Bezier(float u, float p, float q) =>
        3f * u * (1f - u) * ((1f - u) * p + u * q) + u * u * u;

    private static float Mix<T>(Key<T>[] keys, int i, float t)
    {
        ref readonly Key<T> k = ref keys[i];
        if (t <= k.Time) return 0f;
        float u = (t - k.Time) / (keys[i + 1].Time - k.Time);
        switch (k.Ease)
        {
            case Interpolation.Smooth: return u * u * (3f - 2f * u);
            case Interpolation.In: return u * u;
            case Interpolation.Out: return u * (2f - u);
            case Interpolation.Hold: return 0f;
            case Interpolation.Cubic:
                float lo = 0, hi = 1;
                for (int step = 0; step < 20; step++)
                {
                    float mid = (lo + hi) / 2f;
                    if (Bezier(mid, k.Curve.x, k.Curve.z) < u) lo = mid;
                    else hi = mid;
                }
                return Bezier((lo + hi) / 2f, k.Curve.y, k.Curve.w);
            default: return u;
        }
    }

    private static string At(Key<string>[] keys, float t) => keys[Segment(keys, t)].Value;

    private static float At(Key<float>[] keys, float t)
    {
        int i = Segment(keys, t);
        float a = keys[i].Value;
        return i + 1 == keys.Length ? a : a + (keys[i + 1].Value - a) * Mix(keys, i, t);
    }

    private static float Channel(float a, float b, float u) =>
        Mathf.Floor(255f * Mathf.Clamp01(a + (b - a) * u) + .5f) / 255f;

    private static Color At(Key<Color>[] keys, float t)
    {
        int i = Segment(keys, t);
        Color a = keys[i].Value;
        if (i + 1 == keys.Length) return a;
        Color b = keys[i + 1].Value;
        float u = Mix(keys, i, t);
        return new Color(Channel(a.r, b.r, u), Channel(a.g, b.g, u), Channel(a.b, b.b, u), 1f);
    }
`;

  const glows = `
    private static void Glow(DisplayElement root, float radius, Color color, DisplayElement[]? discs = null)
    {
        for (int i = 0; i < 16; i++)
        {
            var e = P.Disc(root, 0, 0, radius * (1f - i / 16f), WithAlpha(color, (i + 1) * .014f));
            if (discs != null) discs[i] = e;
        }
    }

    private void Glow(DisplayElement[] discs, Color color)
    {
        for (int i = 0; i < discs.Length; i++)
            BgColor(discs[i], WithAlpha(color, (i + 1) * .014f));
    }
`;

  const captions = `
    private DisplayText Caption(DisplayElement box, float y, FontType font, float size, Color color, string text)
    {
        var label = InlineText(CentredRow(box, y), font, size, color, text);
        label.Text.TextShadow = default;
        label.Text.Align = TextAnchor.UpperCenter;
        label.Content = text;
        if (text.IndexOf('\\n') >= 0) LiftCaption(label, font, size, text);
        return label;
    }

    private void SetCaption(DisplayText label, FontType font, float size, string text)
    {
        if (label.Content == text) return;
        Text(label, text);
        LiftCaption(label, font, size, text);
    }

    private void LiftCaption(DisplayText label, FontType font, float size, string text)
    {
        float lift = TextCentre(font, size, HasCjk(text));
        foreach (char c in text)
            if (c == '\\n') lift += .575f * size;
        Move(label, 0f, -lift);
    }
`;

  const nativeLifecycle = `
    private readonly DisplayCanvas _canvas = DisplayCanvas.Create();
    private readonly ReferenceHub _viewer;
    private bool _spawned;
    internal bool Ready { get; private set; }
    internal bool IsDestroyed { get; private set; }

    private DisplayElement Setup(float height, int order, Color background)
    {
        _canvas.SortOrder = order;
        _canvas.OnPlayerCanvasConstructed += Constructed;
        _canvas.Background.Color = background;
        _canvas.Display.Overflow = Overflow.Hidden;
        _canvas.Flex.Grow = 1;
        _canvas.Align.JustifyContent = Justify.Center;
        _canvas.Align.AlignItems = Align.Center;
        var stage = _canvas.AddElement();
        stage.Flex.Shrink = 0;
        stage.Display.Overflow = Overflow.Hidden;
        stage.Size.Height = 1080f;
        stage.Size.Width = 1920f;
        P.Scale(stage, height / 1080f, height / 1080f);
        return stage;
    }

    private void Constructed(Mirror.NetworkConnectionToClient _) => Ready = true;

    internal void SpawnTo(ReferenceHub viewer)
    {
        if (IsDestroyed || _spawned || !ReferenceEquals(viewer, _viewer))
            throw new System.InvalidOperationException("Spawn once for the original viewer.");
        _spawned = true;
        try { _canvas.Spawn(viewer); }
        catch
        {
            Destroy();
            throw;
        }
    }

    public void Dispose() => Destroy();

    internal void Destroy()
    {
        if (IsDestroyed) return;
        IsDestroyed = true;
        Ready = false;
        _canvas.OnPlayerCanvasConstructed -= Constructed;
        _canvas.Destroy();
    }
`;

  // Standalone output only uses the game's public DisplayKit surface. Compare
  // style structs before writing to avoid serializing holds on every update.
  const nativeShapes = `
    private static Color Hex(int rgb) =>
        new Color32((byte)(rgb >> 16), (byte)(rgb >> 8), (byte)rgb, 255);

    private static Color WithAlpha(Color c, float alpha)
    {
        c.a = alpha;
        return c;
    }

    private static void Opacity(DisplayElement shape, StyleFloat alpha)
    {
        if (shape.Display.Opacity != alpha) shape.Display.Opacity = alpha;
    }

    private static void Move(DisplayElement shape, float x, float y)
    {
        StyleTranslate shift = new Translate(x, y);
        if (shape.Transform.Translate != shift) shape.Transform.Translate = shift;
    }

    private static void Rotate(DisplayElement shape, float degrees)
    {
        StyleRotate angle = new UnityEngine.UIElements.Rotate(new Angle(degrees));
        if (shape.Transform.Rotate != angle) shape.Transform.Rotate = angle;
    }

    private static void BgColor(DisplayElement shape, StyleColor color)
    {
        if (shape.Background.Color != color) shape.Background.Color = color;
    }

    private static void BorderColor(DisplayElement shape, StyleColor color)
    {
        if (shape.Border.TopColor != color) shape.Border.Color = color;
    }

    private static class P
    {
        internal static DisplayElement Box(DisplayElement parent, float x, float y, float w, float h, Color? fill = null)
        {
            var box = parent.AddElement();
            box.Position.Position = Position.Absolute;
            box.Size.Height = h;
            box.Size.Width = w;
            box.Position.Top = y;
            box.Position.Left = x;
            if (fill is Color color) box.Background.Color = color;
            return box;
        }

        internal static DisplayElement Anchor(DisplayElement parent, float x, float y) => Box(parent, x, y, 0, 0);

        internal static DisplayElement Mask(DisplayElement parent, float x, float y, float w, float h)
        {
            var frame = Box(parent, x, y, w, h);
            frame.Border.Radius = 1f; // Keep the rounded stencil when the mask rotates.
            frame.Display.Overflow = Overflow.Hidden;
            return frame;
        }

        private static DisplayElement Circle(DisplayElement parent, float x, float y, float r)
        {
            float diameter = r + r;
            var result = Box(parent, x - r, y - r, diameter, diameter);
            result.Border.Radius = r;
            return result;
        }

        internal static DisplayElement Disc(DisplayElement parent, float x, float y, float r, Color color)
        {
            var result = Circle(parent, x, y, r);
            result.Background.Color = color;
            return result;
        }

        internal static DisplayElement Ring(DisplayElement parent, float x, float y, float r, float stroke, Color color)
        {
            var result = Circle(parent, x, y, r);
            result.Border.Color = color;
            result.Border.Width = stroke;
            return result;
        }

        internal static void Scale(DisplayElement shape, float x, float y)
        {
            StyleScale size = new UnityEngine.UIElements.Scale(new Vector2(x, y));
            if (shape.Transform.Scale != size) shape.Transform.Scale = size;
        }
    }
`;

  const nativeCaptions = `
    private static DisplayText Caption(DisplayElement box, FontType font, float size, Color color, string text)
    {
        var row = box.AddElement();
        row.Flex.Grow = 1;
        row.Align.JustifyContent = Justify.Center;
        row.Align.AlignItems = Align.Center;
        var label = row.AddText(text);
        label.Flex.Shrink = 0;
        label.Text.Align = TextAnchor.MiddleCenter;
        label.Text.Wrap = WhiteSpace.NoWrap;
        label.Text.Font = font;
        label.Text.Color = color;
        label.Text.FontSize = size;
        return label;
    }

    private static void SetCaption(DisplayText label, string text)
    {
        if (label.Content != text) label.Content = text;
    }

    private static void TextColor(DisplayText label, StyleColor color)
    {
        if (label.Text.Color != color) label.Text.Color = color;
    }
`;

  // The export dialog reuses one immutable snapshot for class name edits and
  // switching between exact and reduced playback.
  DK.prepareExport = (project, standalone) => {
    const { result, stats } = delivery(DK.validate(project), standalone);
    return {
      stats,
      code: (name, optimize = true, options) =>
        generate(project, name, standalone, optimize ? result : project, options),
    };
  };
  DK.exportCS = (project, className, standalone = false, optimize = true, options) =>
    generate(project, className, standalone, optimize ? DK.delivery(project, standalone) : DK.validate(project), options);
  function generate(project, className, standalone, targetDoc, { mode = 'layer', trigger = 'join' } = {}) {
    if (!DK.validClassName(className)) throw new Error('Use a unique C# class name starting with an uppercase letter.');
    if (mode !== 'layer' && !standalone) throw Error('Playback requires native DisplayKit.');
    const host = mode === 'layer' ? null : DK.playbackSource(className, mode, trigger);
    const scene = compile(targetDoc, standalone, project);
    const markers = project.markers.map((m) => `        (${num(m.time)}, ${literal(m.name)}),`);
    const body = [
      ...scene.build.bodies,
      ...scene.draw.bodies,
      standalone && nativeShapes,
      scene.glow && glows,
      scene.caption && (standalone ? nativeCaptions : captions),
      scene.tables.length && samplers,
      ...scene.tables,
    ]
      .filter(Boolean)
      .map((source) => source.trimEnd().replace(/^\n/, ''))
      .join('\n\n');
    const sync =
      !standalone && scene.scaling
        ? `
    private readonly PropertyWriteCache _motion = new(.00001f);
    protected override void OnCanvasConstructed(DisplayCanvas canvas) => _motion.Replay(canvas);
`
        : '';
    const target = standalone
      ? '// Standalone C# 10+ for SCP:SL 15.0. Reference Northwood.SCPSL, Mirror and\n' +
        '// UnityEngine Core, UIElements and TextRendering modules from the server.'
      : '// Requires DkLayer and Kit. Build in src/DisplayKitUi on ReinforcementsSystem release/15.0.';
    const setup = standalone
      ? `_viewer = viewer;
            var stage = Setup(canvasHeight, sortOrder, ${rgb(project.background)});`
      : `StageScaler.PrepareRootCanvas(Canvas);
            Canvas.Background.Color = ${rgb(project.background)};
            var stage = StageScaler.CreateScaledStage(Canvas, scale: StageScaler.UnitsPerDesignPixel(viewer));`;
    const lifecycle = standalone
      ? nativeLifecycle.trimEnd()
      : `
    internal void SpawnTo(ReferenceHub viewer) => SpawnTo(Canvas, viewer);
    internal bool Ready => IsConstructed(Canvas);`;
    const guide = host?.guide ?? `${target}
// Create one new ${className}(viewer). Call SpawnTo(viewer) on the next frame, then
// wait for Ready with a timeout. Start optional AudioPath playback in the host
// and call Render(elapsedSeconds) with the same clock. Destroy the layer and
// release the audio at Duration, on cancellation, disconnect or round reset.`;
    return `// DisplayKit Designer — ${comment(project.name)}
${project.credit ? '// ' + comment(project.credit) + '\n' : ''}${guide}
#nullable enable
using DisplayKit.Elements;
using DisplayKit.Enums;
using UnityEngine;
${standalone ? 'using UnityEngine.UIElements;' : 'using ReinforcementsSystem.DisplayKitUi.Kit;\nusing P = ReinforcementsSystem.DisplayKitUi.Kit.Primitives;'}

${host ? host.imports + '\n\n' : ''}namespace ${standalone ? 'DisplayKitDesigner' : 'ReinforcementsSystem.DisplayKitUi'};

${host ? 'public' : 'internal'} sealed class ${className} : ${standalone ? 'System.IDisposable' : 'DkLayer'}
{
    internal const float Duration = ${num(project.duration)};
    internal const int Fps = ${project.fps};
    internal const string AudioPath = ${literal(project.audioPath)};
    internal static readonly (float Time, string Name)[] Markers =
    {
${markers.join('\n')}
    };
${sync}
    private float _time = -1f;
    private bool _seek;
${scene.fields.join('\n')}

    internal ${className}(ReferenceHub viewer${standalone ? ', float canvasHeight = 1080f, int sortOrder = 310)' : ') : base(NewCanvas(310))'}
    {
        try
        {
            ${setup}
            ${scene.build.calls.join('\n            ')}
            Render(0f);
        }
        catch
        {
            Destroy();
            throw;
        }
    }

${lifecycle}${host?.methods ?? ''}

    internal void Render(float seconds)
    {
        float t = seconds >= Duration ? Duration : Mathf.Floor(Mathf.Max(0f, seconds) * Fps + .0001f) / Fps;
        if (IsDestroyed || ${standalone ? '(_spawned && !Ready) || ' : ''}_time == t) return;
        _seek = _time < 0f || t < _time || t - _time > 1.5f/Fps || t == Duration;
        _time = t;
        ${scene.draw.calls.join('\n        ')}
    }

${body}
}
${host?.plugin ?? ''}`.replace(/^ +$/gm, '');
  }
})();
