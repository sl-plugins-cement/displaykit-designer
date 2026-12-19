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
    !/^(Build|Draw|Track)\d+$/.test(name);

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
        tables.push(`    private static readonly Key<${kind}>[] ${id} =\n    {\n${rows.join('\n')}\n    };\n`);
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

  function compile(project, standalone) {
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
      const get = (prop) => bank.sample(l, prop);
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

  DK.exportCS = (project, className, standalone = false) => {
    if (!DK.validClassName(className)) throw new Error('Use a unique C# class name starting with an uppercase letter.');
    DK.validate(project);
    const scene = compile(project, standalone);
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
    return `// DisplayKit Designer — ${comment(project.name)}
${project.credit ? '// ' + comment(project.credit) + '\n' : ''}${target}
// Create one new ${className}(viewer). Call SpawnTo(viewer) on the next frame, then
// wait for Ready with a timeout. Start optional AudioPath playback in the host
// and call Render(elapsedSeconds) with the same clock. Destroy the layer and
// release the audio at Duration, on cancellation, disconnect or round reset.
#nullable enable
using DisplayKit.Elements;
using DisplayKit.Enums;
using UnityEngine;
${standalone ? 'using UnityEngine.UIElements;' : 'using ReinforcementsSystem.DisplayKitUi.Kit;\nusing P = ReinforcementsSystem.DisplayKitUi.Kit.Primitives;'}

namespace ${standalone ? 'DisplayKitDesigner' : 'ReinforcementsSystem.DisplayKitUi'};

internal sealed class ${className} : ${standalone ? 'System.IDisposable' : 'DkLayer'}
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

${lifecycle}

    internal void Render(float seconds)
    {
        float t = seconds >= Duration ? Duration : Mathf.Floor(Mathf.Max(0f, seconds) * Fps + .0001f) / Fps;
        if (IsDestroyed || ${standalone ? '(_spawned && !Ready) || ' : ''}_time == t) return;
        _time = t;
        ${scene.draw.calls.join('\n        ')}
    }

${body}
}
`.replace(/^ +$/gm, '');
  };
})();
