// Local artwork is converted once. The project only retains ordinary editable
// shapes, groups, text and keys, so the source file is never needed for export.
(() => {
  'use strict';
  const ns = 'http://www.w3.org/2000/svg';
  const kinds = {
    rows: 'Merged tiles',
    dots: 'Halftone dots',
    ascii: 'ASCII text',
    outline: 'Contour lines',
    hatch: 'Hatching',
    cross: 'Crosshatching',
    scan: 'Scanlines',
    rings: 'Rings',
    squares: 'Square grid',
  };
  const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
  const fail = (message) => {
    throw Error(message);
  };
  const point = (x, y) => ({ x, y });

  // Parse as inert XML, build a fresh allowlisted fragment and decode only that
  // document as an image. No source node, markup or CSS enters the editor DOM.
  const tags = new Set(
    (
      'svg g defs clipPath mask symbol use path line polygon polyline rect ellipse circle ' +
      'text tspan linearGradient radialGradient stop'
    ).split(' ')
  );
  const attrs = new Set(
    (
      'id x y x1 y1 x2 y2 dx dy width height cx cy r rx ry fx fy fr d points viewBox ' +
      'transform preserveAspectRatio clipPathUnits maskUnits maskContentUnits gradientUnits gradientTransform ' +
      'spreadMethod offset pathLength'
    ).split(' ')
  );
  const paints = new Set(
    (
      'fill fill-opacity fill-rule stroke stroke-dasharray stroke-dashoffset stroke-linecap ' +
      'stroke-linejoin stroke-miterlimit stroke-opacity stroke-width color opacity clip-path clip-rule mask ' +
      'font-weight font-size font-family font-style text-anchor dominant-baseline letter-spacing stop-color stop-opacity ' +
      'display visibility'
    ).split(' ')
  );
  function safeSvg(source) {
    if (source.length > 3000000) fail('SVG exceeds 3 MB. Simplify paths before importing.');
    // Older vector editors emit a public DTD declaration. Discard it before
    // parsing. Refuse any internal subset, entities and external stylesheets.
    source = source.replace(
      /<!DOCTYPE\s+svg(?:\s+(?:PUBLIC|SYSTEM)\s+(?:(?:"[^"<>\[\]]*"|'[^'<>\[\]]*')\s*){1,2})?\s*>/i,
      ''
    );
    if (/<!ENTITY\b|<!DOCTYPE\b|<\?xml-stylesheet\b/i.test(source))
      fail('Remove the SVG doctype, entities or stylesheet links.');
    const doc = new DOMParser().parseFromString(source, 'image/svg+xml');
    const svg = doc.documentElement;
    if (svg.localName !== 'svg' || doc.querySelector('parsererror')) fail('This file is not a valid SVG.');
    if (doc.getElementsByTagName('*').length > 20000) fail('Simplify the SVG to fewer than 20,000 nodes.');
    const styles = new Map();
    const ids = new Map();
    for (const element of doc.querySelectorAll('[id]')) ids.set(element.id, element);
    let simplified = false;
    for (const css of doc.getElementsByTagName('style')) {
      // Simple class rules cover common vector exports. Drop every other selector.
      for (const rule of css.textContent.split('}')) {
        const [selectors, body] = rule.split('{');
        if (!body) continue;
        for (let key of selectors.split(',')) {
          key = key.trim();
          if (/^\.[\w-]+$/.test(key)) styles.set(key.slice(1), body);
          else simplified = true;
        }
      }
    }
    let styleBudget = 3000000,
      instances = 20000;
    const out = document.implementation.createDocument(ns, 'svg', null);
    function copy(node, depth) {
      if (depth > 64) fail('SVG groups are nested too deeply.');
      const tag = node.localName;
      if (!tags.has(tag)) {
        if (!['title', 'desc', 'metadata', 'style'].includes(tag)) simplified = true;
        return null;
      }
      const result = depth ? out.createElementNS(ns, tag) : out.documentElement;
      function paint(key, val) {
        if (!paints.has(key)) return;
        // Colors and paint servers may only reference ids in this document.
        if (/[\\<>{};@]|\/\*/.test(val) || (/url/i.test(val) && !/^url\(\s*#[\w.:-]+\s*\)$/i.test(val))) {
          simplified = true;
          return;
        }
        result.setAttribute(key, val);
      }
      function apply(body) {
        if (!body) return;
        styleBudget -= body.length;
        if (styleBudget < 0) fail('SVG styles are too complex. Flatten the artwork first.');
        for (const entry of body.split(';')) {
          const index = entry.indexOf(':');
          if (index > 0) paint(entry.slice(0, index).trim(), entry.slice(index + 1).trim());
        }
      }
      for (const a of node.attributes) {
        if (attrs.has(a.name)) result.setAttribute(a.name, a.value);
        else paint(a.name, a.value);
      }
      if (tag === 'use') {
        const link = node.getAttribute('href') || node.getAttribute('xlink:href') || '';
        const target = ids.get(link.slice(1));
        if (!/^#[\w.:-]+$/.test(link) || !target || target.localName === 'use' || target.querySelector('use')) {
          simplified = true;
          return null;
        }
        instances -= 1 + target.querySelectorAll('*').length;
        if (instances < 0) fail('Too many repeated shapes. Flatten the SVG before importing.');
        result.setAttribute('href', link);
      }
      for (const key of (node.getAttribute('class') || '').split(/\s+/)) apply(styles.get(key));
      apply(node.getAttribute('style'));
      for (const child of node.childNodes) {
        if (child.nodeType === 1) {
          const part = copy(child, depth + 1);
          if (part) result.appendChild(part);
        } else if (child.nodeType === 3 && (tag === 'text' || tag === 'tspan')) {
          result.appendChild(out.createTextNode(child.data));
        }
      }
      return result;
    }
    const clean = copy(svg, 0);
    let [x, y, w, h] = (clean.getAttribute('viewBox') || '')
      .trim()
      .split(/[\s,]+/)
      .map(Number);
    if (!(w > 0 && h > 0)) {
      x = y = 0;
      w = parseFloat(clean.getAttribute('width')) || 300;
      h = parseFloat(clean.getAttribute('height')) || 150;
    }
    if (!Number.isFinite(x + y + w + h) || w <= 0 || h <= 0 || Math.max(w / h, h / w) > 200)
      fail('Check the SVG viewBox or aspect ratio.');
    clean.setAttribute('viewBox', [x, y, w, h].join(' '));
    const scale = 1536 / Math.max(w, h);
    clean.setAttribute('width', Math.round(w * scale));
    clean.setAttribute('height', Math.round(h * scale));
    return { blob: new Blob([new XMLSerializer().serializeToString(clean)], { type: 'image/svg+xml' }), simplified };
  }

  async function decode(file) {
    if (!file || file.size > 20000000) fail('Choose a local image under 20 MB.');
    const header = new Uint8Array(await file.slice(0, 32).arrayBuffer());
    const sig = String.fromCharCode(...header);
    let blob,
      simplified = false;
    if (file.type === 'image/svg+xml' || /\.svg$/i.test(file.name)) {
      ({ blob, simplified } = safeSvg(await file.text()));
    } else {
      const type = sig.startsWith('\x89PNG\r\n\x1a\n')
        ? 'png'
        : sig.startsWith('\xff\xd8\xff')
          ? 'jpeg'
          : sig.startsWith('RIFF') && sig.slice(8, 12) === 'WEBP'
            ? 'webp'
            : sig.startsWith('GIF8')
              ? 'gif'
              : sig.startsWith('BM')
                ? 'bmp'
                : sig.slice(4, 12) === 'ftypavif'
                  ? 'avif'
                  : null;
      if (!type) fail('Choose SVG, PNG, JPEG, WebP, GIF, AVIF or BMP.');
      blob = file.slice(0, file.size, 'image/' + type);
    }
    const url = URL.createObjectURL(blob);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      const w = image.naturalWidth,
        h = image.naturalHeight;
      if (!w || !h || Math.max(w / h, h / w) > 200 || w * h > 64000000)
        fail('Use an image under 64 megapixels with an aspect ratio below 200:1.');
      const scale = Math.min(1, 1536 / Math.max(w, h));
      const source = canvas(Math.max(1, Math.round(w * scale)), Math.max(1, Math.round(h * scale)));
      const c = source.getContext('2d', { willReadFrequently: true });
      c.imageSmoothingQuality = 'high';
      c.drawImage(image, 0, 0, source.width, source.height);
      const corners = [
        [0, 0],
        [0, source.height - 1],
        [source.width - 1, 0],
        [source.width - 1, source.height - 1],
      ].map(([x, y]) => c.getImageData(x, y, 1, 1).data);
      const background = corners.some((p) => p[3] < 192)
        ? 'alpha'
        : corners.reduce((sum, p) => sum + p[0] + p[1] + p[2], 0) > 1530
          ? 'dark'
          : 'light';
      return { source, simplified, background, name: file.name.slice(0, 120) };
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  function shade(r, g, b) {
    const ch = (v) =>
      Math.round(clamp(v, 0, 255))
        .toString(16)
        .padStart(2, '0');
    return '#' + ch(r) + ch(g) + ch(b);
  }

  // Rasterize in the mark grid's coordinate system. Rotating the grid instead
  // of each pixel keeps a long diagonal stroke editable as one rectangle.
  function sample(image, opts, n, angle = 0) {
    const { width, height } = image;
    const rad = (angle * Math.PI) / 180,
      cos = Math.cos(rad),
      sin = Math.sin(rad);
    const step = opts.size / n,
      aspect = opts.size / Math.max(width, height);
    const dx = step / (['hatch', 'cross'].includes(opts.style) ? 3 : 1);
    const dy = opts.style === 'ascii' ? step * 1.86 : step;
    const cols = Math.ceil((aspect * (Math.abs(width * cos) + Math.abs(height * sin))) / dx);
    const rows = Math.ceil((aspect * (Math.abs(width * sin) + Math.abs(height * cos))) / dy);
    const ctx = canvas(cols, rows).getContext('2d', { willReadFrequently: true });
    ctx.translate(cols / 2, rows / 2);
    ctx.scale(aspect / dx, aspect / dy);
    ctx.rotate(-rad);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image, -width / 2, -height / 2);
    const pixels = ctx.getImageData(0, 0, cols, rows).data,
      grid = [];
    const threshold = opts.threshold / 100;
    const bucket = (v) => (Math.round((v * (opts.levels - 1)) / 255) * 255) / (opts.levels - 1);
    const channels = (color) => [1, 3, 5].map((p) => parseInt(color.slice(p, p + 2), 16));
    const low = channels(opts.shadow),
      high = channels(opts.ink);
    for (let i = 0; i < pixels.length; i += 4) {
      const r = pixels[i],
        g = pixels[i + 1],
        b = pixels[i + 2],
        a = pixels[i + 3] / 255;
      const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
      if (!a || (opts.mask === 'alpha' ? a < threshold : opts.mask === 'dark' ? lum > threshold : lum < threshold)) {
        grid.push(null);
        continue;
      }
      const intensity = opts.mask === 'dark' ? 1 - lum : lum;
      const tone =
        opts.tone === 'alpha'
          ? a
          : opts.tone === 'dark'
            ? (1 - lum) * a
            : opts.tone === 'light'
              ? lum * a
              : (0.18 + 0.82 * intensity) * a;
      const color =
        opts.palette === 'mono'
          ? opts.ink
          : opts.palette === 'duo'
            ? shade(...low.map((v, k) => v + ((high[k] - v) * bucket(lum * 255)) / 255))
            : opts.palette === 'gray'
              ? shade(...Array(3).fill(bucket(lum * 255)))
              : shade(bucket(r), bucket(g), bucket(b));
      const alpha = Math.max(0.125, Math.round(a * 8) / 8);
      grid.push({ color, alpha, tone, key: color + ' ' + alpha });
    }
    const pos = (u, v) => {
      const x = (u - cols / 2) * dx,
        y = (v - rows / 2) * dy;
      return point(x * cos - y * sin, x * sin + y * cos);
    };
    return {
      dx,
      dy,
      cols,
      rows,
      pos,
      cell: (x, y) => (x >= 0 && y >= 0 && x < cols && y < rows ? grid[y * cols + x] : null),
    };
  }

  // Span compaction never bridges a transparent cell. Equal spans stacked
  // vertically are one rectangle, including on either side of an interior hole.
  function runs({ cols, rows, cell }, emit, stack = true) {
    let previous = new Map();
    for (let y = 0; y < rows; y++) {
      const current = new Map();
      for (let x = 0; x < cols; ) {
        const pixel = cell(x, y);
        if (!pixel) {
          x++;
          continue;
        }
        let end = x + 1;
        while (end < cols && cell(end, y)?.key === pixel.key) end++;
        const id = x + ':' + end + ':' + pixel.key;
        const span = previous.get(id) || { x, y, w: end - x, h: 0, pixel };
        span.h++;
        previous.delete(id);
        if (stack) current.set(id, span);
        else emit(span);
        x = end;
      }
      previous.forEach(emit);
      previous = current;
    }
    previous.forEach(emit);
  }

  // Walk every occupied cell's exposed edges, then simplify each closed loop
  // independently. Separate loops draw both exterior boundaries and holes.
  function contour(grid, opts, emit) {
    const { cols, rows, cell, dx, pos } = grid;
    const edges = new Map(),
      stride = cols + 1;
    function edge(a, b, p) {
      if (!edges.has(a)) edges.set(a, []);
      edges.get(a).push({ to: b, p });
    }
    for (let y = 0; y < rows; y++)
      for (let x = 0; x < cols; x++) {
        const p = cell(x, y);
        if (!p) continue;
        const k = y * stride + x;
        if (!cell(x, y - 1)) edge(k, k + 1, p);
        if (!cell(x + 1, y)) edge(k + 1, k + 1 + stride, p);
        if (!cell(x, y + 1)) edge(k + stride + 1, k + stride, p);
        if (!cell(x - 1, y)) edge(k + stride, k, p);
      }
    for (const [first, list] of edges)
      while (list.length) {
        const path = [];
        let k = first;
        do {
          const e = edges.get(k).pop();
          path.push({ ...pos(k % stride, Math.floor(k / stride)), pixel: e.p });
          k = e.to;
        } while (k !== first);
        // Start inside boundaries on a corner as well, so closing a loop never
        // splits a straight side into an extra DisplayKit element.
        const turn = path.findIndex((p, i) => {
          const a = path[(i + path.length - 1) % path.length],
            b = path[(i + 1) % path.length];
          return a.x !== b.x && a.y !== b.y;
        });
        if (turn > 0) path.push(...path.splice(0, turn));
        path.push(path[0]);
        const stack = [[0, path.length - 1]];
        while (stack.length) {
          const [a, b] = stack.pop(),
            start = path[a],
            end = path[b];
          const vx = end.x - start.x,
            vy = end.y - start.y,
            len = Math.hypot(vx, vy);
          let cut = 0,
            limit = dx * 0.65;
          for (let j = a + 1; j < b; j++) {
            const u = path[j].x - start.x,
              v = path[j].y - start.y;
            const d = len ? Math.abs(u * vy - v * vx) / len : Math.hypot(u, v);
            if (d > limit) {
              limit = d;
              cut = j;
            }
          }
          if (cut) stack.push([cut, b], [a, cut]);
          else if (len) {
            const width = opts.weight * dx;
            emit({
              type: 'rect',
              x: (start.x + end.x) / 2,
              y: (start.y + end.y) / 2,
              w: len + width,
              h: width,
              radius: width / 2,
              rotation: (Math.atan2(vy, vx) * 180) / Math.PI,
              color: start.pixel.color,
              opacity: start.pixel.alpha,
            });
          }
        }
      }
  }

  function marks(image, opts, n) {
    const pieces = [],
      style = opts.style;
    const emit = (piece) => pieces.push(piece);
    const hatch = style === 'hatch' || style === 'cross';
    for (const angle of style === 'cross' ? [opts.angle, opts.angle + 90] : [hatch ? opts.angle : 0]) {
      const grid = sample(image, opts, n, angle);
      const { dx, dy, cell, pos, cols, rows } = grid;
      if (style === 'outline') contour(grid, opts, emit);
      else if (style === 'rows' || hatch || style === 'scan') {
        if (hatch || style === 'scan') {
          grid.cell = (x, y) => {
            const p = cell(x, y);
            if (!p || (angle !== opts.angle && style === 'cross' && p.tone < 0.5)) return null;
            const gain = 0.25 + (0.75 * Math.round(p.tone * 4)) / 4;
            return { ...p, gain, key: p.key + ':' + gain };
          };
        }
        runs(
          grid,
          ({ x, y, w, h, pixel: p }) =>
            emit({
              type: 'rect',
              ...pos(x + w / 2, y + h / 2),
              rotation: angle,
              w: w * dx,
              h: dy * h * (style === 'rows' ? 1 : opts.weight * p.gain * 0.65),
              color: p.color,
              opacity: p.alpha,
            }),
          style === 'rows'
        );
      } else if (style === 'ascii') {
        const letters = Array.from(opts.characters.replace(/[<>]/g, ''));
        if (!letters.length) fail('Enter at least one character other than < or >.');
        for (let y = 0; y < rows; y++) {
          // One label per same-color run. Blank cells inside a monochrome row
          // remain spaces, so increasing horizontal resolution is inexpensive.
          for (let x = 0; x < cols; ) {
            const p = cell(x, y);
            if (!p) {
              x++;
              continue;
            }
            let text = '',
              end = x;
            while (end < cols) {
              const q = cell(end, y);
              if (q && q.color !== p.color) break;
              text += q ? letters[Math.round(q.tone * (letters.length - 1))] : ' ';
              end++;
            }
            if (text.trim()) {
              const count = Array.from(text.trimEnd()).length;
              emit({
                type: 'text',
                ...pos(x + count / 2, y + 0.5),
                w: count * dx,
                h: dy,
                color: p.color,
                font: 'RobotoMonoBold',
                fontSize: Math.max(1, dx / 0.6),
                text: text.trimEnd(),
              });
            }
            x = end;
          }
        }
      } else {
        for (let y = 0; y < rows; y++)
          for (let x = 0; x < cols; x++) {
            const p = cell(x, y);
            if (!p) continue;
            const size = opts.weight * dx * Math.sqrt(p.tone);
            if (size < 0.01) continue;
            const type = style === 'dots' ? 'ellipse' : style === 'rings' ? 'ring' : 'rect';
            emit({ type, ...pos(x + 0.5, y + 0.5), w: size, h: size, color: p.color, thickness: 0.14 * size });
          }
      }
    }
    return pieces;
  }

  // A frequency histogram favors solid interior pixels over antialiased
  // boundaries. Seed separated colors before assigning the finer mask samples.
  const distance = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
  function palette(image, limit) {
    const ctx = canvas(192, 192).getContext('2d');
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(image, 0, 0, 192, 192);
    const rgba = ctx.getImageData(0, 0, 192, 192).data;
    const bins = new Map();
    for (let i = 0; i < rgba.length; i += 4) {
      const r = rgba[i],
        g = rgba[i + 1],
        b = rgba[i + 2],
        a = rgba[i + 3] / 255;
      if (a < 0.04) continue;
      const key = (r >> 4) * 256 + (g >> 4) * 16 + (b >> 4);
      if (!bins.has(key)) bins.set(key, { sum: [0, 0, 0], weight: 0 });
      const bucket = bins.get(key);
      const weight = a * a;
      bucket.sum[0] += weight * r;
      bucket.sum[1] += weight * g;
      bucket.sum[2] += weight * b;
      bucket.weight += weight;
    }
    const colors = [];
    const ordered = [...bins.values()].sort((a, b) => b.weight - a.weight);
    for (const bin of ordered) {
      const rgb = bin.sum.map((channel) => Math.round(channel / bin.weight));
      // Thin transition shades between two inks are antialiasing on most
      // emblems. Allow the full histogram when more colors are requested.
      if (limit < 10 && colors.length > 1 && bin.weight < ordered[0].weight * 0.018) {
        const blend = colors.some(({ rgb: a }, i) =>
          colors.slice(0, i).some(({ rgb: b }) => {
            const u = clamp(a.reduce((s, v, k) => s + (rgb[k] - v) * (b[k] - v), 0) / distance(a, b), 0, 1);
            return (
              distance(
                rgb,
                a.map((v, k) => v + (b[k] - v) * u)
              ) <
              28 * 28
            );
          })
        );
        if (blend) continue;
      }
      if (colors.every((layer) => distance(layer.rgb, rgb) > 38 * 38)) {
        colors.push({ rgb, ink: shade(...rgb), included: true, quality: 80 });
        if (colors.length === limit) break;
      }
    }
    return colors;
  }

  function logo(image, opts, n, colors) {
    const blocks = [],
      samples = new Map();
    for (const [index, layer] of colors.entries()) {
      layer.cost = 0;
      if (!layer.included) continue;
      const quality = Math.max(6, Math.round((n * layer.quality) / 100));
      if (!samples.has(quality)) {
        const grid = sample(image, { ...opts, palette: 'source', levels: 256 }, quality);
        const { cols, rows, cell } = grid;
        const owner = new Int16Array(cols * rows);
        for (let y = 0; y < rows; y++)
          for (let x = 0; x < cols; x++) {
            const p = cell(x, y);
            if (!p) continue;
            const rgb = [1, 3, 5].map((c) => parseInt(p.color.slice(c, c + 2), 16));
            let nearest = Infinity;
            for (let k = 0; k < colors.length; k++) {
              const score = distance(rgb, colors[k].rgb);
              if (score < nearest) {
                nearest = score;
                owner[y * cols + x] = k;
              }
            }
          }
        samples.set(quality, { ...grid, owner });
      }
      const grid = samples.get(quality);
      const { dx, dy, pos, cols, owner } = grid;
      runs(
        {
          ...grid,
          cell: (x, y) => {
            if (owner[y * cols + x] !== index) return null;
            const p = grid.cell(x, y);
            if (!p) return null;
            const alpha = opts.edges === 'soft' ? p.alpha : 1;
            return { alpha, key: alpha };
          },
        },
        ({ x, y, w, h, pixel }) => {
          layer.cost++;
          blocks.push({
            type: 'rect',
            ...pos(x + w / 2, y + h / 2),
            w: w * dx,
            h: h * dy,
            opacity: pixel.alpha,
            color: layer.ink,
            channel: index,
          });
        }
      );
    }
    return blocks;
  }

  // Reduce sampling density as a whole rather than truncating the far side
  // of the image when the selected DisplayKit budget would be exceeded.
  function fit(image, opts, colors, limit) {
    let detail = opts.detail;
    const room = 10000 - S.doc.layers.length;
    if (room < 2) fail('This project is at the 10,000 layer limit.');
    for (;;) {
      const pieces = opts.style === 'logo' ? logo(image, opts, detail, colors) : marks(image, opts, detail);
      const groups = opts.style === 'logo' ? colors.filter((c) => c.cost).length : 0;
      const cost = pieces.length * (opts.style === 'ascii' ? 3 : 1) + groups + 1;
      if (cost <= limit && pieces.length + groups + 1 <= room) return { pieces, cost, detail };
      if (detail <= 6) fail('The result exceeds the limit. Use fewer colors or increase the element budget.');
      const ratio = Math.min(limit / cost, room / (pieces.length + groups + 1));
      detail = Math.max(6, Math.floor(detail * Math.max(0.3, 0.94 * Math.sqrt(ratio))));
    }
  }

  function arrange(pieces, opts, colors, asset, start) {
    const { source, name } = asset;
    const end = S.doc.duration;
    const span = opts.reveal === 'still' ? 0 : Math.min(opts.seconds, end - start);
    const size = opts.size / Math.max(source.width, source.height);
    const geom = { w: source.width * size, h: source.height * size, start, end };
    const root = DK.layer(
      'group',
      name.replace(/\.[^.]+$/, '') + ' · ' + (opts.style === 'logo' ? 'Logo' : kinds[opts.style]),
      { ...geom, x: 960, y: 540 }
    );
    const layers = [root],
      channels = [];
    if (opts.style === 'logo') {
      for (const [i, c] of colors.entries())
        if (c.cost) {
          const child = DK.layer('group', c.ink.toUpperCase() + ' · ' + c.cost + ' strips', {
            ...geom,
            parent: root.id,
          });
          channels[i] = child.id;
          layers.push(child);
        }
    }
    const pose = (l, p, u, v) => DK.put(l, p, clamp(snapTime(start + span * u), start, end), v, 'smooth');
    if (opts.reveal === 'fade') {
      pose(root, 'opacity', 0, 0);
      pose(root, 'opacity', 1, 1);
    }
    for (const [i, piece] of pieces.entries()) {
      const { type, channel, ...options } = piece;
      const layer = DK.layer(type, DK.types[type] + ' ' + (i + 1), {
        ...options,
        parent: channels[channel] || root.id,
        start,
        end,
      });
      if (span && opts.reveal !== 'fade') {
        const u =
          opts.reveal === 'wipe'
            ? layer.x / root.w + 0.5
            : opts.reveal === 'scan'
              ? layer.y / root.h + 0.5
              : opts.reveal === 'radial'
                ? Math.hypot(layer.x / root.w, layer.y / root.h) * 1.4
                : opts.reveal === 'scatter'
                  ? (i * 0.61803398875) % 1
                  : i / pieces.length;
        const begin = clamp(u, 0, 1) * 0.72;
        pose(layer, 'opacity', begin, 0);
        pose(layer, 'opacity', begin + 0.28, layer.opacity);
        if (opts.reveal === 'scatter') {
          pose(layer, 'x', begin, layer.x + Math.sin(i * 91) * opts.size * 0.22);
          pose(layer, 'x', begin + 0.28, layer.x);
          pose(layer, 'y', begin, layer.y + Math.cos(i * 33) * opts.size * 0.22);
          pose(layer, 'y', begin + 0.28, layer.y);
        }
        if (opts.reveal === 'draw' || opts.reveal === 'radial') {
          for (const p of ['sx', 'sy']) {
            pose(layer, p, begin, 0);
            pose(layer, p, begin + 0.28, 1);
          }
        }
      }
      layers.push(layer);
    }
    return { layers, span, channels, tree: DK.tree({ layers }) };
  }

  const styles = document.createElement('style');
  styles.textContent = [
    'dialog:has(#art){width:min(950px,96vw)}',
    '#art{display:grid;grid-template-columns:minmax(0,1fr) minmax(278px,34%);gap:20px}',
    '#art .preview{display:flex;flex-direction:column;gap:10px;min-width:0}',
    '#art .controls{max-height:min(63dvh,550px);overflow:auto;padding-right:9px;scrollbar-gutter:stable}',
    '#art .field{margin:0 0 9px!important} #art .field span{flex-basis:36%}',
    '#art .field input[type=range]{flex:1} #art output{font:12px var(--mono);width:34px;text-align:right}',
    '#art .line{display:flex;gap:6px;align-items:center} #art .line button{height:28px;font-size:12px}',
    '#art .drop{position:relative;width:100%;border:1px solid #ffffff16;background:var(--well);border-radius:6px;overflow:hidden}',
    '#art.drag .drop{outline:2px solid var(--accent)} #art canvas{width:100%;aspect-ratio:4/3;display:block}',
    '#art #artPick{position:absolute;inset:0;flex-direction:column;gap:10px;width:100%;height:100%;border:1px dashed #807995}',
    '#art .filename{overflow:hidden;text-overflow:ellipsis;flex:1} #art .primary{color:#1c1235}',
    '#art p{margin:0;font-size:12px;color:var(--quiet)} #art .warning{color:var(--key)}',
    '#art .badge{padding:3px 7px;background:var(--well);border-radius:4px;color:var(--light);font:12px var(--mono)}',
    '#art .channel{display:grid;grid-template-columns:17px 28px 25px 1fr 32px 42px;align-items:center;gap:5px;margin:6px 0}',
    '#art .channel button{height:25px;min-width:25px;padding:0}',
    '#art .channel input[type=checkbox]{min-height:16px;margin:0;accent-color:var(--accent);height:15px;cursor:pointer}',
    '#art .channel input[type=color]{height:25px;min-height:25px} #art .channel small{text-align:right;font:12px var(--mono)}',
    '#art .channel:has(:not(:checked)[type=checkbox])>*:not([type=checkbox]){opacity:.45}',
    '#art .rule{border-top:1px solid #ffffff12;margin:12px 0;padding-top:12px}',
    '#art #artPlayback{gap:12px} #art #artSeek{flex:1}',
    '@media(max-width:720px){#art{grid-template-columns:1fr;gap:15px}#art .controls{max-height:none}#art .preview{max-width:440px;margin:auto;width:100%}}',
  ].join('\n');
  document.head.appendChild(styles);
  const caption = (text, ...values) => esc(tr(text, ...values));
  const choice = (name, label, options) =>
    '<label class="field"><span>' +
    caption(label) +
    '</span><select name="' +
    name +
    '">' +
    Object.entries(options)
      .map(([key, text]) => '<option value="' + key + '">' + caption(text) + '</option>')
      .join('') +
    '</select></label>';
  const slider = (name, label, value, min, max) =>
    '<label class="field"><span>' +
    caption(label) +
    '</span><input type="range" name="' +
    name +
    '" min="' +
    min +
    '" max="' +
    max +
    '" value="' +
    value +
    '"><output></output></label>';
  const content = () =>
    [
      '<div id="art"><div class="preview">',
      '<input hidden type="file" id="artFile" accept=".svg,.png,.jpg,.jpeg,.gif,.webp,.avif,.bmp">',
      '<div class="line"><button type="button" id="artBrowse">' + icon('open') + ' ' + caption('Browse') + '</button>',
      '<small class="filename" id="artName">' + caption('Drop a file or paste an image') + '</small>',
      '<button type="button" id="artLight" title="' +
        caption('Toggle light preview background') +
        '" aria-label="' +
        caption('Toggle light preview background') +
        '">' +
        icon('glow') +
        '</button>',
      '<button type="button" id="artSource">' +
        caption('Original') +
        '</button><button type="button" class="active" id="artResult">' +
        caption('Result') +
        '</button></div>',
      '<div class="drop"><canvas id="artCanvas" width="1080" height="810"></canvas>',
      '<button type="button" id="artPick">' +
        icon('artwork', 38) +
        '<b>' +
        caption('Choose an image') +
        '</b><small>' +
        caption('SVG, PNG, JPEG, WebP, GIF, BMP or AVIF') +
        '</small></button></div>',
      '<div class="line" id="artPlayback"><button type="button" id="artReplay" title="' +
        caption('Play reveal') +
        '">' +
        icon('play') +
        '</button>',
      '<input type="range" id="artSeek" aria-label="' +
        caption('Reveal preview') +
        '" min="0" max="1000" value="1000"><small id="artClock"></small></div>',
      '<div id="artTotals" class="line"></div><p id="artMessage" role="status">' +
        caption('Files are processed on this device.') +
        '</p></div>',
      '<div class="controls scroll">',
      choice('style', 'Convert to', { logo: 'Layered logo', ...kinds, rings: 'Ring pattern' }),
      field('size', 'Long side (px)', 780, 'number', 'min="48" max="3840" step="any"'),
      slider('detail', 'Resolution', 144, 8, 256),
      choice('limit', 'Element limit', {
        low: '250 · Light',
        normal: '800 · Standard',
        high: '1,600 · Detailed',
        max: '3,200 · Dense',
      }),
      choice('mask', 'Keep pixels', { alpha: 'Visible', dark: 'Darker than cutoff', light: 'Lighter than cutoff' }),
      slider('threshold', 'Cutoff (%)', 15, 0, 100),
      '<div id="artLogo" class="rule">',
      slider('colors', 'Max colors', 6, 1, 12),
      choice('edges', 'Mask edges', { soft: 'Keep alpha', hard: 'Solid' }),
      '<div class="line"><small>' +
        caption('Color') +
        '</small><div class="spacer"></div><small>' +
        caption('Detail %') +
        '</small><small>' +
        caption('Strips') +
        '</small></div><div id="artChannels"></div>',
      '</div>',
      '<div id="artInk" class="rule">',
      choice('palette', 'Palette', { source: 'Source', mono: 'Single ink', duo: 'Duotone', gray: 'Grayscale' }),
      field('ink', 'Ink', '#a48aff', 'color'),
      field('shadow', 'Shadows', '#2c2358', 'color'),
      slider('levels', 'Color levels', 8, 2, 64),
      choice('tone', 'Density', { auto: 'Brightness', dark: 'Dark areas', light: 'Light areas', alpha: 'Alpha' }),
      slider('weight', 'Width (%)', 85, 5, 150),
      slider('angle', 'Angle (°)', -38, -90, 90),
      field('characters', 'Characters', ' .:-=+*#%@', 'text', 'maxlength="32"'),
      '</div>',
      '<div class="rule">',
      choice('reveal', 'Reveal', {
        still: 'None',
        fade: 'Fade in',
        wipe: 'Left to right',
        scan: 'Top to bottom',
        radial: 'From center',
        draw: 'Draw in order',
        scatter: 'Assemble',
      }),
      field('seconds', 'Duration (s)', 1.5, 'number', 'min=".05" max="120" step="any"'),
      '</div></div></div>',
    ].join('');

  controls.artwork = (file) => {
    stop();
    const start = S.doc.duration - S.time >= 0.1 ? S.time : 0;
    let asset,
      colors = [],
      result,
      original = false,
      frame = 0,
      job = 0,
      revision = 0,
      solo = -1,
      light = false;
    const d = modal(
      'Import artwork',
      content(),
      () => {
        if (!result || !asset) return false;
        insertAsset(result.layers, clamp(snapTime(start + result.span), start, S.doc.duration));
      },
      'Insert artwork',
      '<small>' + caption('At {0}', Timeline.fmt(start)) + '</small>'
    );
    const panel = $('#art'),
      form = panel.closest('form'),
      output = $('#artCanvas');
    const msg = $('#artMessage'),
      totals = $('#artTotals'),
      seek = $('#artSeek');
    const channels = $('#artChannels'),
      picker = $('#artFile'),
      submit = form.querySelector('[type=submit]');
    const input = (name) => form.elements.namedItem(name);
    const pick = () => picker.click();
    let scheduled = false;
    input('limit').value = 'normal';

    function report(message, warning = false) {
      msg.textContent = tr(message);
      msg.classList.toggle('warning', warning);
    }
    function reset() {
      cancelAnimationFrame(frame);
      result = null;
      totals.replaceChildren();
      submit.disabled = true;
      $('#artPlayback').hidden = true;
    }
    function draw() {
      const c = output.getContext('2d');
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.fillStyle = light ? '#ebecf2' : S.doc.background;
      c.fillRect(0, 0, output.width, output.height);
      if (!asset) return;
      c.translate(output.width / 2, output.height / 2);
      if (original || !result) {
        const image = asset.source;
        const s = 0.93 * Math.min(output.width / image.width, output.height / image.height);
        c.scale(s, s);
        c.drawImage(image, -image.width / 2, -image.height / 2);
      } else {
        const l = result.layers[0];
        const scale = 0.93 * Math.min(output.width / l.w, output.height / l.h);
        c.scale(scale, scale);
        c.translate(-960, -540);
        const time = (+seek.value / 1000) * result.span;
        const single = result.channels[solo];
        const tree = single
          ? { children: (id) => (id === l.id ? [result.tree.layers.get(single)] : result.tree.children(id)) }
          : result.tree;
        DK.draw(c, tree, S.doc, start + time);
        $('#artClock').textContent = tr('{0} s', time.toFixed(2));
      }
    }
    function chooseSource(show) {
      original = show;
      $('#artSource').classList.toggle('active', show);
      $('#artResult').classList.toggle('active', !show && solo === -1);
      for (const row of channels.children)
        row.querySelector('button').classList.toggle('active', !show && +row.dataset.id === solo);
      draw();
    }
    function split() {
      solo = -1;
      colors = asset ? palette(asset.source, +input('colors').value) : [];
      channels.innerHTML = colors
        .map((layer, i) => {
          const name = tr('Color {0}', i + 1);
          const include = caption('Include {0}', name);
          const preview = caption('Preview only {0}', name);
          return (
            '<div class="channel" data-id="' +
            i +
            '">' +
            `<input type="checkbox" checked aria-label="${include}" title="${include}">` +
            `<input type="color" value="${layer.ink}" aria-label="${esc(name)}" title="${caption('Recolor {0}', layer.ink)}">` +
            `<button type="button" title="${preview}" aria-label="${preview}">` +
            icon('eye', 14) +
            '</button>' +
            '<input type="range" min="10" max="100" value="' +
            layer.quality +
            '" aria-label="' +
            caption('{0} detail', name) +
            '">' +
            '<output></output><small></small></div>'
          );
        })
        .join('');
    }
    function show(name, enabled) {
      const el = input(name);
      el.closest('label').hidden = !enabled;
      el.disabled = !enabled;
    }
    function update() {
      reset();
      const style = input('style').value,
        logo = style === 'logo',
        palette = input('palette').value;
      $('#artLogo').hidden = !logo;
      $('#artInk').hidden = logo;
      show('ink', palette === 'mono' || palette === 'duo');
      show('shadow', palette === 'duo');
      show('levels', palette !== 'mono');
      show('tone', !['rows', 'outline'].includes(style));
      show('angle', style === 'hatch' || style === 'cross');
      show('weight', !['rows', 'ascii'].includes(style));
      show('characters', style === 'ascii');
      show('seconds', input('reveal').value !== 'still');
      for (const slider of panel.querySelectorAll('.controls input[type=range]'))
        slider.nextElementSibling.value = slider.value;
      if (!asset) {
        draw();
        return;
      }
      if (!form.checkValidity()) {
        report('Check the selected values.', true);
        draw();
        return;
      }
      const values = {};
      for (const el of panel.querySelectorAll('[name]'))
        values[el.name] = ['range', 'number'].includes(el.type) ? +el.value : el.value;
      values.weight /= 100;
      const limit = { low: 250, normal: 800, high: 1600, max: 3200 }[values.limit];
      try {
        const { pieces, cost, detail } = fit(asset.source, values, colors, limit);
        if (!logo || !colors[solo]?.cost) solo = -1;
        if (logo)
          for (const row of channels.children) {
            row.querySelector('small').textContent = colors[+row.dataset.id].cost;
            row.querySelector('button').disabled = !colors[+row.dataset.id].cost;
          }
        if (!pieces.length) fail('No marks remain. Check the mask, colors and resolution.');
        result = arrange(pieces, values, colors, asset, start);
        seek.value = 1000;
        $('#artPlayback').hidden = !result.span;
        for (const text of [tr('{0} layers', result.layers.length), tr('{0} elements', cost), tr('Grid {0}', detail)]) {
          const badge = document.createElement('span');
          badge.className = 'badge';
          badge.textContent = text;
          totals.append(badge);
        }
        const notes = [];
        if (detail < values.detail) notes.push('Grid reduced to fit the element limit.');
        if (asset.simplified) notes.push('Some SVG features were skipped. Use a PNG to keep them.');
        if (values.style === 'outline' && values.mask === 'alpha')
          notes.push('Use a brightness cutoff for outlines on an opaque background.');
        report(
          notes.map((note) => tr(note)).join(' ') || 'Edit each shape or animate the whole group after import.',
          asset.simplified
        );
        chooseSource(false);
        submit.disabled = false;
      } catch (error) {
        reset();
        report(error.message, true);
        draw();
      }
    }
    function request() {
      // Disable insert immediately while an expensive mask is being rebuilt.
      reset();
      if (scheduled) return;
      scheduled = true;
      job = requestAnimationFrame(() => {
        scheduled = false;
        if (panel.isConnected && d.open) update();
      });
    }
    async function load(file) {
      if (!file) return;
      const id = ++revision;
      asset = null;
      reset();
      split();
      draw();
      $('#artName').textContent = file.name;
      $('#artPick').hidden = true;
      report('Reading local artwork…');
      try {
        const next = await decode(file);
        if (id !== revision || !panel.isConnected || !d.open) return;
        asset = next;
        split();
        update();
      } catch (error) {
        if (id !== revision || !panel.isConnected || !d.open) return;
        $('#artPick').hidden = false;
        report(error.message, true);
      }
    }
    $('#artBrowse').onclick = $('#artPick').onclick = pick;
    picker.onchange = () => {
      const file = picker.files[0];
      picker.value = '';
      load(file);
    };
    $('#artSource').onclick = () => {
      cancelAnimationFrame(frame);
      chooseSource(true);
    };
    $('#artResult').onclick = () => {
      solo = -1;
      chooseSource(false);
    };
    $('#artLight').onclick = (e) => {
      light = !light;
      e.currentTarget.classList.toggle('active', light);
      draw();
    };
    channels.onclick = (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      const index = +b.parentElement.dataset.id;
      solo = solo === index ? -1 : index;
      chooseSource(false);
    };
    $('#artReplay').onclick = () => {
      cancelAnimationFrame(frame);
      if (!result?.span) return;
      chooseSource(false);
      const began = performance.now();
      function tick(now) {
        if (!result || !d.open) return;
        const elapsed = clamp(now - began, 0, 1000 * result.span);
        seek.value = elapsed / result.span;
        draw();
        if (elapsed < 1000 * result.span) frame = requestAnimationFrame(tick);
      }
      frame = requestAnimationFrame(tick);
    };
    seek.oninput = () => {
      cancelAnimationFrame(frame);
      chooseSource(false);
    };
    panel.oninput = (e) => {
      const el = e.target;
      if (el === picker || el === seek) return;
      const row = el.closest('.channel');
      if (row) {
        const c = colors[+row.dataset.id];
        if (el.type === 'checkbox') c.included = el.checked;
        if (el.type === 'color') c.ink = el.value;
        if (el.type === 'range') c.quality = +el.value;
      }
      if (el === input('style')) {
        const type = el.value;
        input('palette').value = ['logo', 'rows', 'dots', 'scan', 'rings', 'squares'].includes(type)
          ? 'source'
          : 'mono';
        input('detail').value = type === 'logo' || type === 'outline' ? 144 : type === 'ascii' ? 72 : 48;
        if (type === 'outline' && asset && input('mask').value === 'alpha' && asset.background !== 'alpha') {
          input('mask').value = asset.background;
          input('threshold').value = 55;
        }
      }
      if (el === input('mask')) input('threshold').value = el.value === 'alpha' ? 15 : 55;
      if (el === input('colors')) split();
      request();
    };
    form.ondragover = (e) => {
      e.preventDefault();
      panel.classList.add('drag');
    };
    form.ondragleave = () => panel.classList.remove('drag');
    form.ondrop = (e) => {
      e.preventDefault();
      e.stopPropagation();
      panel.classList.remove('drag');
      load(e.dataTransfer.files[0]);
    };
    form.onpaste = (e) => {
      const data = e.clipboardData;
      if (data.files.length) {
        e.preventDefault();
        load(data.files[0]);
        return;
      }
      const text = data.getData('text/plain').trim();
      if (/^(?:<\?xml[^>]*>\s*)?<svg[\s>]/i.test(text)) {
        e.preventDefault();
        load(new File([text], 'Pasted artwork.svg', { type: 'image/svg+xml' }));
      }
    };
    d.addEventListener(
      'close',
      () => {
        revision++;
        cancelAnimationFrame(frame);
        cancelAnimationFrame(job);
        asset = result = null;
        colors = [];
      },
      { once: true }
    );
    update();
    if (file instanceof File) load(file);
  };
})();
