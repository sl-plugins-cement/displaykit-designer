'use strict';
(() => {
  const { DK } = globalThis;
  const { clamp, group, value } = DK;
  function draw(c, tree, d, t, collect) {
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
      if (collect && !group(l)) collect({ l, m, clips });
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
  DK.draw = draw;
})();
