'use strict';
const Stage = (() => {
  const canvas = $('#stage'),
    ctx = canvas.getContext('2d');
  let hits = [],
    boxes = [],
    overlay = null,
    guides = [],
    hover = null,
    vp;
  const pt = (m, x = 0, y = 0) => m.transformPoint({ x, y });
  const mat = (l, t) =>
    new DOMMatrix()
      .translate(value(l, 'x', t), value(l, 'y', t))
      .rotate(value(l, 'rotation', t))
      .scale(value(l, 'sx', t), value(l, 'sy', t));
  function parentMatrix(l, t = S.time) {
    return S.tree
      .ancestors(l)
      .reverse()
      .reduce((m, p) => m.multiply(mat(p, t)), new DOMMatrix());
  }
  const world = (l, t = S.time) => parentMatrix(l, t).multiply(mat(l, t));
  const screen = (e) => {
    const r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const local = (m, p) => pt(m.inverse(), p.x, p.y);
  const near = (p, q, d) => Math.hypot(p.x - q.x, p.y - q.y) < d;
  function draw(c, tree, d, t, collect = false) {
    function visit(l, clips) {
      if (l.hidden || t < l.start || (t >= l.end && l.end < d.duration)) return;
      const alpha = clamp(value(l, 'opacity', t), 0, 1);
      if (!alpha) return;
      c.save();
      c.globalAlpha *= alpha;
      c.translate(value(l, 'x', t), value(l, 'y', t));
      c.rotate((value(l, 'rotation', t) * Math.PI) / 180);
      c.scale(value(l, 'sx', t), value(l, 'sy', t));
      const { w, h } = l,
        x = -w / 2,
        y = -h / 2;
      const m = collect ? c.getTransform() : null;
      if (collect && !group(l) && !frozen(l)) hits.push({ l, m, clips });
      c.fillStyle = value(l, 'color', t);
      c.beginPath();
      switch (l.type) {
        case 'clip':
          c.rect(x, y, w, h);
          c.clip();
          if (collect) clips = [...clips, { l, m }];
          break;
        case 'rect':
          c.roundRect(x, y, w, h, Math.min(l.radius, w / 2, h / 2));
          c.fill();
          break;
        case 'text': {
          c.textAlign = 'center';
          c.textBaseline = 'middle';
          c.font =
            (l.font === 'RobotoMedium' ? '500 ' + l.fontSize + 'px Arial' : 'bold ' + l.fontSize + 'px Consolas') +
            ', "Microsoft YaHei", sans-serif';
          const lines = value(l, 'text', t).split('\n');
          lines.forEach((line, i) => c.fillText(line, 0, (i - (lines.length - 1) / 2) * l.fontSize * 1.15));
          break;
        }
        case 'ring':
        case 'ellipse':
        case 'glow': {
          c.scale(1, h / w);
          if (l.type === 'glow') {
            const opacity = c.globalAlpha;
            for (let i = 0; i < 16; i++) {
              c.globalAlpha = opacity * (i + 1) * 0.014;
              c.beginPath();
              c.arc(0, 0, (w / 2) * (1 - i / 16), 0, Math.PI * 2);
              c.fill();
            }
          } else {
            c.arc(0, 0, w / 2, 0, Math.PI * 2);
            if (l.type === 'ring') c.arc(0, 0, Math.max(0, w / 2 - l.thickness), 0, Math.PI * 2, true);
            c.fill('evenodd');
          }
          break;
        }
      }
      if (group(l)) for (const child of tree.children(l.id)) visit(child, clips);
      c.restore();
    }
    for (const l of tree.children()) visit(l, []);
  }
  function hit(q) {
    const stage = local(vp.m, q);
    if (stage.x < 0 || stage.y < 0 || stage.x > 1920 || stage.y > 1080) return;
    const p = { x: q.x * vp.dpr, y: q.y * vp.dpr };
    function inside({ m, l }) {
      const a = local(m, p);
      if (['ring', 'glow', 'ellipse'].includes(l.type)) {
        const r = Math.hypot(a.x / l.w, a.y / l.h) * 2;
        return r <= 1 && (l.type !== 'ring' || r >= 1 - (2 * l.thickness) / l.w);
      }
      return Math.abs(a.x) <= l.w / 2 && Math.abs(a.y) <= l.h / 2;
    }
    return hits.findLast((h) => inside(h) && h.clips.every(inside))?.l;
  }
  const line = (a, b) => {
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  };
  const corners = (m, w, h) =>
    [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ].map(([x, y]) => pt(m, (x * w) / 2, (y * h) / 2));
  function outline(l, active) {
    const m = vp.m.multiply(world(l));
    const pts = corners(m, l.w, l.h);
    ctx.strokeStyle = active ? '#b8a2ff' : '#85d4f2';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    pts.forEach((a) => ctx.lineTo(a.x, a.y));
    ctx.closePath();
    ctx.stroke();
    if (!active || S.sel.length > 1 || frozen(l)) return;
    const p = pt(m),
      top = pt(m, 0, -l.h / 2),
      a = Math.atan2(top.y - p.y, top.x - p.x);
    const grip = { x: top.x + Math.cos(a) * 24, y: top.y + Math.sin(a) * 24 };
    line(top, grip);
    ctx.fillStyle = '#f4efff';
    ctx.beginPath();
    ctx.arc(grip.x, grip.y, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    boxes.push({ p: grip, kind: 'rotate' });
    for (let i = 0; i < 4; i++) {
      const v = pts[i],
        u = pts[(i + 1) % 4];
      boxes.push({ p: v, kind: 'size', x: 1, y: 1 });
      if (!near(v, u, 38))
        boxes.push({ p: { x: (v.x + u.x) / 2, y: (v.y + u.y) / 2 }, kind: 'size', x: i % 2, y: 1 - (i % 2) });
    }
    for (const b of boxes.slice(1)) {
      ctx.fillRect(b.p.x - 3, b.p.y - 3, 6, 6);
      ctx.strokeRect(b.p.x - 3, b.p.y - 3, 6, 6);
    }
    ctx.beginPath();
    ctx.arc(p.x, p.y, 3, 0, Math.PI * 2);
    ctx.stroke();
  }
  function render() {
    if (!S.doc) return;
    const w = canvas.clientWidth,
      h = canvas.clientHeight,
      dpr = devicePixelRatio;
    if (!w || !h) return;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const pad = S.full ? 0 : Math.min(26, w * 0.04, h * 0.055);
    const z = Math.min((w - 2 * pad) / 1920, (h - 2 * pad) / 1080) * (S.full ? 1 : S.zoom);
    const x = (w - 1920 * z) / 2 + (S.full ? 0 : S.pan.x),
      y = (h - 1080 * z) / 2 + (S.full ? 0 : S.pan.y);
    const m = new DOMMatrix().translate(x, y).scale(z);
    vp = { m, z, dpr };
    $('#zoom').textContent = Math.round(z * 100) + '%';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(z, z);
    ctx.fillStyle = S.doc.background;
    ctx.fillRect(0, 0, 1920, 1080);
    ctx.beginPath();
    ctx.rect(0, 0, 1920, 1080);
    ctx.clip();
    hits = [];
    boxes = [];
    draw(ctx, S.tree, S.doc, S.time, true);
    if (!S.playing && !S.full) {
      if (S.onion) {
        ctx.globalAlpha = 0.21;
        for (const offset of [-3, 3]) draw(ctx, S.tree, S.doc, snapTime(S.time + offset / S.doc.fps));
        ctx.globalAlpha = 1;
      }
      ctx.lineWidth = 1 / z;
      if (S.grid) {
        ctx.strokeStyle = '#ffffff26';
        for (let i = 0; i <= 1920; i += 60) line({ x: i, y: 0 }, { x: i, y: 1080 });
        for (let i = 0; i <= 1080; i += 60) line({ x: 0, y: i }, { x: 1920, y: i });
      }
      for (const [axis, pos] of guides) {
        ctx.strokeStyle = '#ff7899';
        if (axis === 'x') line({ x: pos, y: 0 }, { x: pos, y: 1080 });
        else line({ x: 0, y: pos }, { x: 1920, y: pos });
      }
    }
    ctx.restore();
    if (S.full || S.playing) return;
    if (hover && L(hover.id) === hover && !S.sel.includes(hover.id)) outline(hover, false);
    if (S.showBox) for (const l of selected()) outline(l, true);
    if (overlay) {
      ctx.fillStyle = '#9773ff33';
      ctx.strokeStyle = '#beacff';
      if (overlay.line) line(overlay.a, overlay.b);
      else {
        const { a, b } = overlay;
        ctx.fillRect(a.x, a.y, b.x - a.x, b.y - a.y);
        ctx.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y);
      }
    }
  }
  function zoom(factor, p = { x: canvas.clientWidth / 2, y: canvas.clientHeight / 2 }) {
    const n = clamp(S.zoom * factor, 0.12, 15),
      k = n / S.zoom;
    S.pan.x = S.pan.x * k + (1 - k) * (p.x - canvas.clientWidth / 2);
    S.pan.y = S.pan.y * k + (1 - k) * (p.y - canvas.clientHeight / 2);
    S.zoom = n;
    render();
  }
  const tools = {
    select: 'Select  V',
    hand: 'Pan  H',
    rect: 'Rectangle  R',
    ellipse: 'Ellipse  O',
    line: 'Line  L',
    ring: 'Ring  U',
    glow: 'Glow  B',
    text: 'Text  T',
    clip: 'Clipping mask  M',
    grid: 'Grid  Shift G',
    snap: 'Snapping  Shift S',
    onion: 'Onion skin  Shift O',
  };
  $('#tools').innerHTML = Object.entries(tools)
    .map(
      ([id, title]) =>
        (id === 'rect' ? '<i></i>' : id === 'grid' ? '<div class="spacer"></div>' : '') + button(id, title)
    )
    .join('');
  function tool(id) {
    if (['snap', 'onion', 'grid'].includes(id)) S[id] = !S[id];
    else S.tool = id;
    for (const b of $$('#tools button')) b.classList.toggle('active', b.dataset.act === S.tool || !!S[b.dataset.act]);
    canvas.style.cursor = S.tool === 'select' ? 'default' : S.tool === 'hand' ? 'grab' : 'crosshair';
    render();
  }
  for (const k in tools) controls[k] = () => tool(k);
  Object.assign(controls, {
    fit: () => {
      S.zoom = 1;
      S.pan = { x: 0, y: 0 };
      render();
    },
    plus: () => zoom(1.25),
    minus: () => zoom(0.8),
    fullscreen: () => {
      S.full = !S.full;
      document.body.classList.toggle('full', S.full);
      render();
    },
  });
  canvas.onwheel = (e) => {
    e.preventDefault();
    zoom(Math.exp(-e.deltaY * 0.0014), screen(e));
  };
  canvas.onpointermove = (e) => {
    if (e.buttons || S.tool !== 'select' || S.full) return;
    const q = screen(e),
      b = boxes.find((b) => near(q, b.p, 8));
    const prev = hover;
    hover = b ? null : hit(q);
    canvas.style.cursor = b?.kind === 'rotate' ? 'grab' : b ? 'nwse-resize' : hover ? 'move' : 'default';
    if (prev !== hover) render();
  };
  canvas.onpointerleave = () => {
    hover = null;
    render();
  };
  canvas.oncontextmenu = (e) => {
    e.preventDefault();
    const l = hit(screen(e));
    if (l && !S.sel.includes(l.id)) select([l.id]);
    layerMenu(e);
  };
  canvas.ondblclick = () => {
    if (current()?.type === 'text') $('#caption')?.select();
  };
  function snapped(p, off) {
    guides = [];
    const out = { x: p.x, y: p.y };
    if (S.snap && !off)
      for (const a of ['x', 'y']) {
        const middle = a === 'x' ? 960 : 540;
        const match = [0, middle, middle * 2].find((n) => Math.abs(n - p[a]) * vp.z < 6);
        if (match != null) {
          out[a] = match;
          guides.push([a, match]);
        } else if (S.grid) out[a] = Math.round(p[a] / 60) * 60;
      }
    return out;
  }
  canvas.onpointerdown = (e) => {
    if (S.full) {
      controls.play();
      return;
    }
    if (e.button === 2) return;
    e.preventDefault();
    canvas.focus();
    const q = screen(e),
      start = local(vp.m, q);
    hover = null;
    if (e.button === 1 || S.tool === 'hand') {
      const init = { ...S.pan };
      drag(e, (d) => {
        S.pan = { x: init.x + d.x, y: init.y + d.y };
        render();
      });
      return;
    }
    stop();
    const finish = () => {
      overlay = null;
      guides = [];
      render();
    };
    if (S.tool !== 'select') {
      const a = snapped(start, e.altKey),
        kind = S.tool;
      drag(
        e,
        (_, ev) => {
          overlay = { a: q, b: screen(ev), line: kind === 'line' };
          render();
        },
        (_, ev) => {
          const b = snapped(local(vp.m, screen(ev)), ev.altKey);
          finish();
          if (near(q, screen(ev), 4)) addLayer(kind, { x: a.x, y: a.y });
          else {
            const dx = b.x - a.x,
              dy = b.y - a.y;
            if (kind === 'line')
              addLayer('line', {
                x: (a.x + b.x) / 2,
                y: (a.y + b.y) / 2,
                w: Math.hypot(dx, dy),
                rotation: (Math.atan2(dy, dx) * 180) / Math.PI,
              });
            else {
              const w = Math.max(1, Math.abs(dx)),
                h = ev.shiftKey ? w : Math.max(1, Math.abs(dy));
              addLayer(kind, { x: a.x + (Math.sign(dx) * w) / 2, y: a.y + (Math.sign(dy) * h) / 2, w, h });
            }
          }
          tool('select');
        }
      );
      return;
    }
    const grip = boxes.find((b) => near(q, b.p, 8));
    let l = grip ? current() : hit(q);
    if (l && !grip) {
      const ancestor = S.tree.ancestors(l).find((p) => S.sel.includes(p.id));
      if (ancestor && !e.ctrlKey && !e.shiftKey) l = ancestor;
      if (e.shiftKey || !S.sel.includes(l.id)) select(toggle(l.id, e.shiftKey));
    }
    if (!l) {
      const old = e.shiftKey ? S.sel : [];
      drag(
        e,
        (_, ev) => {
          overlay = { a: q, b: screen(ev) };
          render();
        },
        (_, ev) => {
          const b = screen(ev);
          const ids = hits
            .filter(({ m, clips }) => {
              const c = pt(m);
              const stage = local(vp.m, { x: c.x / vp.dpr, y: c.y / vp.dpr });
              if (stage.x < 0 || stage.y < 0 || stage.x > 1920 || stage.y > 1080) return false;
              if (
                clips.some((clip) => {
                  const point = local(clip.m, c);
                  return Math.abs(point.x) > clip.l.w / 2 || Math.abs(point.y) > clip.l.h / 2;
                })
              )
                return false;
              return (
                (c.x / vp.dpr - q.x) * (c.x / vp.dpr - b.x) <= 0 && (c.y / vp.dpr - q.y) * (c.y / vp.dpr - b.y) <= 0
              );
            })
            .map((h) => h.l.id);
          finish();
          select([...new Set([...old, ...ids])]);
        }
      );
      return;
    }
    S.showBox = true;
    render();
    const all = editable(),
      first = all[0];
    if (!first) return;
    const starts = all.map((obj) => ({ obj, m: parentMatrix(obj), pos: pt(world(obj)) }));
    const basis = parentMatrix(first).translate(value(first, 'x', S.time), value(first, 'y', S.time));
    const orig = local(basis, start),
      r = value(first, 'rotation', S.time),
      sx = value(first, 'sx', S.time),
      sy = value(first, 'sy', S.time);
    let moved = false;
    drag(
      e,
      (d, ev) => {
        if (!moved && Math.hypot(d.x, d.y) < 2) return;
        if (!moved) {
          begin();
          moved = true;
        }
        const cur = local(vp.m, screen(ev));
        if (!grip) {
          const dest = snapped(
            { x: starts[0].pos.x + cur.x - start.x, y: starts[0].pos.y + cur.y - start.y },
            ev.altKey
          );
          let dx = dest.x - starts[0].pos.x,
            dy = dest.y - starts[0].pos.y;
          if (ev.shiftKey) {
            if (Math.abs(dx) > Math.abs(dy)) dy = 0;
            else dx = 0;
          }
          for (const { obj, pos, m } of starts) {
            const p = local(m, { x: pos.x + dx, y: pos.y + dy });
            change(obj, 'x', p.x);
            change(obj, 'y', p.y);
          }
        } else if (grip.kind === 'rotate') {
          const p = local(basis, cur);
          const angle = r + (Math.atan2(p.y * orig.x - p.x * orig.y, p.x * orig.x + p.y * orig.y) * 180) / Math.PI;
          change(first, 'rotation', ev.shiftKey ? Math.round(angle / 15) * 15 : angle);
        } else {
          const unrot = basis.rotate(r),
            a = local(unrot, start),
            b = local(unrot, cur);
          const k = ev.shiftKey ? Math.hypot(b.x, b.y) / Math.max(0.01, Math.hypot(a.x, a.y)) : null;
          if (grip.x || k) change(first, 'sx', sx * (k ?? b.x / a.x));
          if (grip.y || k) change(first, 'sy', sy * (k ?? b.y / a.y));
        }
        refreshFrame();
      },
      () => {
        if (moved) commit();
        finish();
      }
    );
  };
  new ResizeObserver(render).observe(canvas);
  tool('select');
  return { render, draw, world, parentMatrix, pt, local, corners, tool };
})();
