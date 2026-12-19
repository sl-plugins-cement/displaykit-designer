// A terminal page is a group of text, masks and marks. Everything remains editable after insertion.
(() => {
  'use strict';
  const { DK } = globalThis;
  const field = (label, min, max, value, step = 1) => ({ label, min, max, step, value });
  const input = (label, value, maxLength = 40) => ({ type: 'text', label, value, maxLength });
  const area = (label, value) => ({ type: 'textarea', label, value });
  const choice = (label, value, options) => ({ type: 'select', label, value, options });
  const palettes = {
    amber: ['#100d08', '#52381c', '#b17b37', '#ffbe62', '#fff0bd'],
    green: ['#02120e', '#10372a', '#40946c', '#66f0a7', '#d3ffdf'],
    ice: ['#061220', '#183755', '#5487a1', '#80e4f7', '#defbff'],
    paper: ['#121018', '#332f45', '#8a859c', '#cabbfc', '#f6f1ff'],
  };
  const glyphs = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
  const split = (s) => Array.from(glyphs.segment(s), (g) => g.segment);
  const length = (s) => split(s).reduce((n, g) => n + (/^[ -~]$/.test(g) ? 0.61 : 1), 0);
  const pad = (n, size = 2) => String(n).padStart(size, '0');
  const records = (s, max = 50) =>
    s
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .slice(0, max);
  const trim = (s, n) => split(s).slice(0, n).join('');
  const clients = input('Columns separated by commas', 'NORTH, RELAY, FIELD', 75);
  const columns = (s) =>
    s
      .split(/[,，]/)
      .slice(0, 3)
      .map((n, i) => trim(n.trim(), 18) || 'NODE ' + (i + 1));
  const checksum = (i) => ((i * 7937 + 39823) % 65536).toString(16).toUpperCase().padStart(4, '0');

  function page(name, o, duration, fps) {
    const layers = [];
    const [black, dim, low, ink, bright] = palettes[o.palette];
    function add(parent, type, name, x, y, w, h, color, opts) {
      const l = DK.layer(type, name, {
        parent: parent?.id ?? null,
        x,
        y,
        w,
        h,
        color,
        start: 0,
        end: duration,
        ...opts,
      });
      layers.push(l);
      return l;
    }
    const group = (p, n, x, y, w, h, opts) => add(p, 'group', n, x, y, w, h, ink, opts);
    const clip = (p, n, x, y, w, h) => add(p, 'clip', n, x, y, w, h, ink);
    const bar = (p, n, x, y, w, h, c, opts) => add(p, 'rect', n, x, y, w, h, c, opts);
    const glow = (p, n, x, y, w, h, c, a) => add(p, 'glow', n, x, y, w, h, c, { opacity: a });
    function label(p, n, x, y, s, px, max, c = ink, align = 'left') {
      const size = Math.max(1, Math.min(px, max / Math.max(1, length(s))));
      const offset = align === 'left' ? 1 : align === 'right' ? -1 : 0;
      const width = Math.max(size, length(s) * size);
      return add(p, 'text', n, x + (offset * width) / 2, y, width + 6, size * 1.5, c, {
        fontSize: size,
        text: s,
      });
    }
    const centre = (...args) => label(...args, 'centre');
    const right = (...args) => label(...args, 'right');
    function key(node, prop, points, ease = 'hold') {
      for (const [u, v, e = ease] of points) {
        DK.put(
          node,
          prop,
          u >= 1 ? duration : Math.min(duration, Math.round(u * duration * fps) / fps),
          typeof v === 'number' ? DK.round(v) : v,
          e
        );
      }
      const keys = node.keys[prop];
      node[prop] = keys[0].v;
      if (keys.every((k) => k.v === node[prop])) delete node.keys[prop];
    }
    function typed(p, n, x, y, s, px, max, start, end, c = bright, cursor = false) {
      const row = label(p, n, x, y, s, px, max, c),
        chars = split(s);
      const edits = Array.from({ length: chars.length + 1 }, (_, i) => {
        const v = chars.slice(0, i).join('');
        return [start + ((end - start) * i) / Math.max(1, chars.length), v, length(v) * row.fontSize];
      });
      key(row, 'text', [[0, ''], ...edits.map(([u, v]) => [u, v])]);
      key(
        row,
        'x',
        edits.map(([u, , width]) => [u, x + width / 2])
      );
      if (cursor) {
        const caret = bar(p, 'Cursor', x, y, 0.52 * row.fontSize, row.fontSize, c);
        key(
          caret,
          'x',
          edits.map(([u, , width]) => [u, x + width + 0.43 * row.fontSize])
        );
        key(caret, 'opacity', [
          [0, 0],
          [start, 1],
          [end + 0.04, 0],
          [end + 0.1, 1],
          [end + 0.16, 0],
          [end + 0.22, 1],
        ]);
      }
      return row;
    }
    function rule(p, x, y, w, c = low) {
      const count = Math.floor(w / 11);
      centre(p, 'Divider', x, y, '-'.repeat(count), 18, w, c);
    }
    function progress(p, x, y, w, h, from, to, steps) {
      bar(p, 'Empty track', x + w / 2, y, w, h, dim);
      const fill = bar(p, 'Completed', x, y, w, h, ink);
      const cursor = bar(p, 'Read head', x, y, w / steps, h, bright);
      const ticks = Array.from({ length: steps + 1 }, (_, i) => [from + ((to - from) * i) / steps, i / steps]);
      key(fill, 'x', [[0, x], ...ticks.map(([u, f]) => [u, x + (w * f) / 2])]);
      key(fill, 'sx', [[0, 0.0001], ...ticks.map(([u, f]) => [u, Math.max(0.0001, f)])]);
      key(
        cursor,
        'x',
        ticks.map(([u, f]) => [u, x + w * Math.max(0.5 / steps, f - 0.5 / steps)])
      );
      key(cursor, 'opacity', [
        [0, 0],
        [from, 1],
        [to, 0],
      ]);
      for (let i = 1; i < steps; i++) bar(p, 'Gap', x + (w * i) / steps, y, 4, h + 1, black);
      return ticks;
    }

    function pulse(bpm, lead = 'CH 01   /   ECG   /   LIVE') {
      rule(body, 0, 29, 1755);
      label(body, 'Lead', -852, 86, lead, 25, 910, ink);
      right(body, 'Rate', 848, 86, pad(bpm, 3) + ' BPM', 34, 350, bright);
      const width = 1696,
        period = width / 5,
        chart = clip(body, 'Pulse strip', 0, 227, width, 180);
      for (let i = -25; i <= 25; i++) bar(chart, 'Time grid', (width * i) / 50, 0, 1.5, 180, dim);
      for (let i = -3; i <= 3; i++) bar(chart, 'Amplitude grid', 0, i * 29, 1696, 2, dim);
      const points = [
        [0, 3],
        [0.12, 3],
        [0.16, -5],
        [0.19, -6],
        [0.24, 3],
        [0.29, 3],
        [0.31, 13],
        [0.33, -80],
        [0.35, 34],
        [0.37, 3],
        [0.48, 3],
        [0.56, -12],
        [0.595, -14],
        [0.65, -9],
        [0.72, 3],
        [1, 3],
      ];
      const trace = group(chart, 'Pulse', 0, 0, width + 2 * period, 175);
      // Duplicate one beat offscreen. At each period the same samples line up at the reset.
      const cycles = (duration * bpm) / 60,
        moves = [];
      for (let beat = 0; beat < cycles; beat++) {
        const first = Math.ceil((beat * duration * fps) / cycles);
        const last = Math.min(duration * fps, Math.ceil(((beat + 1) * duration * fps) / cycles) - 1);
        for (const frame of [first, last]) {
          if (frame < first || frame > last) continue;
          const time = frame / (duration * fps);
          moves.push([time, -period * (time * cycles - beat), 'linear']);
        }
      }
      key(trace, 'x', moves);
      for (let i = 0; i < 6; i++)
        for (let j = 1; j < points.length; j++) {
          const [x1, y1] = points[j - 1],
            [x2, y2] = points[j];
          const dx = (x2 - x1) * period,
            dy = y2 - y1;
          bar(
            trace,
            'Trace ' + (i + 1),
            -width / 2 + period * (i + (x1 + x2) / 2),
            (y1 + y2) / 2,
            Math.hypot(dx, dy) + 1.9,
            3.4,
            bright,
            { rotation: (Math.atan2(dy, dx) * 180) / Math.PI }
          );
        }
      for (let i = 0; i < 5; i++)
        label(body, 'Interval', -848 + i * period, 355, ((i * 60) / bpm).toFixed(2) + ' s', 22, 225, low);
    }

    const small = o.frame === 'monitor',
      bare = o.frame === 'bare' || o.frame === 'borderless';
    const root = group(null, name, 960, 540, 1920, 1080, { sx: small ? 0.84 : 1, sy: small ? 0.84 : 1 });
    if (small) {
      bar(root, 'Case', 0, 0, 2010, 1172, dim, { radius: 46 });
      bar(root, 'Housing', 0, 0, 1982, 1149, black, { radius: 37 });
      bar(root, 'Lip', 0, 0, 1932, 1092, low, { radius: 15 });
    }
    if (o.frame === 'borderless') bar(root, 'Screen', 0, 0, 1920, 1080, black);
    if (!bare) {
      const chrome = group(root, 'Console frame', 0, 0, 1920, 1080);
      if (o.frame !== 'overlay') bar(chrome, 'Screen', 0, 0, 1920, 1080, black);
      bar(chrome, 'Header', 0, -479, 1920, 122, black);
      bar(chrome, 'Status', 0, 476, 1920, 128, black);
      label(chrome, 'Host', -904, -502, o.title, 25, 1140, bright);
      const time = right(chrome, 'Clock', 703, -502, '00:00:00', 25, 210, bright);
      const ticks = Math.min(480, Math.max(1, Math.round(duration * 10)));
      key(
        time,
        'text',
        Array.from({ length: ticks + 1 }, (_, i) => {
          const tenths = Math.round(((o.clock || 0) + (duration * i) / ticks) * 10);
          return [
            i / ticks,
            pad(Math.floor(tenths / 600)) + ':' + pad(Math.floor(tenths / 10) % 60) + '.' + (tenths % 10),
          ];
        })
      );
      right(chrome, 'Connection', 901, -502, '[ ONLINE ]', 23, 192, ink);
      bar(chrome, 'Ruler', 0, -481, 1810, 2, low);
      bar(chrome, 'Ruler', 0, -475, 1810, 2, dim);
      label(chrome, 'Mode', -900, -446, 'TTY / 04', 23, 260, ink);
      centre(chrome, 'Command', 0, -446, o.command, 23, 1080, bright);
      right(chrome, 'Channel', 900, -446, 'CH 2   /   LOCAL', 23, 305, ink);
      rule(chrome, 0, -414, 1814);
      rule(chrome, 0, 419, 1814);
      label(chrome, 'Operation', -900, 450, '> ' + o.command, 24, 875, bright);
      label(chrome, 'Line', -900, 493, 'RX    09600   /   8N1', 21, 412, low);
      const blocks = centre(chrome, 'Transfer', 66, 493, ' '.repeat(51), 22, 737, ink);
      key(
        blocks,
        'text',
        Array.from({ length: 48 }, (_, i) => [i / 47, '[ ' + '#'.repeat(i) + '.'.repeat(47 - i) + ' ]'])
      );
      right(chrome, 'Device', 897, 450, 'COM 02      /      LINK', 21, 410, ink);
      right(chrome, 'Mode', 897, 493, 'HALF DUPLEX', 21, 410, low);
    }
    const body = clip(root, 'Viewport', 0, 0, bare ? 1920 : 1812, bare ? 1080 : 806);
    return {
      layers,
      body,
      root,
      black,
      dim,
      low,
      ink,
      bright,
      group,
      clip,
      bar,
      glow,
      label,
      centre,
      right,
      key,
      typed,
      rule,
      progress,
      pulse,
      duration,
      fps,
    };
  }
  function preset(name, description, command, fields, paint) {
    DK.rigs.push({
      name,
      description,
      category: 'Terminal',
      fields: {
        frame: choice('Frame', 'full', {
          full: 'Full console',
          monitor: 'Centred monitor',
          ...(paint
            ? { borderless: 'Screen without header or footer', bare: 'Content only' }
            : { overlay: 'Header and footer only' }),
        }),
        palette: choice('Palette', 'amber', {
          amber: 'Amber',
          green: 'Green',
          ice: 'Ice blue',
          paper: 'Lilac',
        }),
        title: input('Heading', 'NIGHTFALL    /    04.7    /    OPERATIONS', 68),
        command: input('Command', command, 60),
        clock: field('Clock offset (s)', 0, 3600, 0, 'any'),
        ...fields,
      },
      build(o, duration, fps) {
        const t = page(name, o, duration, fps);
        if (paint) paint(t, o);
        return t.layers;
      },
    });
  }

  preset(
    'Console frame',
    'Use the standalone chrome behind a custom layout, or place the header and footer above other layers.',
    'status /all',
    {}
  );

  const folders = ['atlas', 'audio', 'archive', 'map', 'relay', 'config'];
  const files = ['survey', 'marker', 'wind', 'control', 'beacon', 'entry', 'signal', 'record', 'route'];
  const index = Array.from(
    { length: 39 },
    (_, i) => folders[i % 6] + '/' + files[Math.floor(i / 6)] + '_' + pad(i + 1) + '.dat'
  ).join('\n');

  preset(
    'Index scan',
    'Paste one entry per line. Scan one to three columns with a staggered start.',
    'verify --index archive.lst',
    {
      clients,
      data: area('Entries · up to 60 lines', index),
      start: field('First ID', 0, 9900, 17),
      rows: field('Visible rows', 8, 24, 20),
      lag: field('Column lag (%)', 0, 16, 7),
      scroll: choice('Scrolling', 'page', { page: 'By page', follow: 'Follow the selection' }),
    },
    (
      { body, group, clip, bar, label, centre, right, key, rule, ink, black, low, bright },
      { clients, data, start, rows, lag, scroll }
    ) => {
      const names = columns(clients),
        entries = records(data, 60);
      if (!entries.length) return;
      const col = 1810 / names.length,
        step = 610 / rows;
      names.forEach((name, i) => {
        const list = group(body, 'Index ' + name, (i - (names.length - 1) / 2) * col, 0, col, 791);
        const left = 16 - col / 2,
          size = Math.min(step * 0.8, 28);
        bar(list, 'Column header', 0, -364, col - 28, 37, ink);
        label(list, 'Host', left + 10, -364, pad(i + 1) + '  ' + name, 25, col - 161, black);
        right(list, 'Role', -left - 10, -364, i ? 'PEER' : 'LOCAL', 22, 107, black);
        // Keep ordinary fixed-width rows in one DisplayText. Long or mixed-width names
        // get separate cells so they can shrink without disturbing the other columns.
        const chars = Math.floor((col - 49) / (size * 0.61));
        const single = entries.every((s) => /^[ -~]*$/.test(s) && s.length <= chars - 13);
        const line = (id, file, page) => id.padEnd(7) + file.padEnd(chars - 11) + page;
        if (single) centre(list, 'Columns', 0, -320, line('ID', 'FILE', 'PAGE'), size, col - 49, bright);
        else {
          label(list, 'Columns', left + 12, -320, 'ID     FILE', 23, 321, bright);
          right(list, 'Column', -left - 10, -320, 'PAGE', 21, 123, bright);
        }
        const viewport = clip(list, 'Scroll mask', 0, 7, col - 26, 610);
        const table = group(viewport, 'Directory', 0, 0, col - 26, step * entries.length);
        const selection = bar(table, 'Reading', 0, 0, col - 28, step - 1, bright);
        const delay = (i * lag) / 100,
          span = 0.92 - ((names.length - 1) * lag) / 100;
        const times = entries.map((_, j) => delay + (span * j) / entries.length);
        const at = (j) => -305 + step * (j + 0.5);
        key(
          selection,
          'y',
          times.map((u, j) => [u, at(j)])
        );
        const top = (j) => (scroll === 'follow' ? j - Math.floor(rows / 2) : rows * Math.floor(j / rows));
        key(
          table,
          'y',
          times.map((u, j) => [u, -step * DK.clamp(top(j), 0, Math.max(0, entries.length - rows))])
        );
        key(selection, 'opacity', [
          [0, 0],
          [delay, 1],
        ]);
        entries.forEach((entry, j) => {
          const paint = [
            [0, low],
            [times[j], black],
          ];
          if (j + 1 < entries.length) paint.push([times[j + 1], ink]);
          const y = at(j);
          const id = pad(start + j, 4),
            page = checksum(start + j);
          if (single) {
            key(centre(table, 'File ' + id, 0, y, line(id, entry, page), size, col - 49, ink), 'color', paint);
          } else {
            key(label(table, 'Index', left + 12, y, id, size, 77, ink), 'color', paint);
            key(label(table, 'File', left + 110, y, trim(entry, 64), size, col - 247, ink), 'color', paint);
            key(right(table, 'Page', -left - 10, y, page, size, 100, ink), 'color', paint);
          }
        });
        rule(list, 0, 332, col - 31);
        const count = label(list, 'Progress', left + 11, 366, '000 / 000', 25, 241, bright);
        key(count, 'text', [
          [0, '000 / ' + pad(entries.length, 3)],
          ...times.map((u, j) => [u, pad(j + 1, 3) + ' / ' + pad(entries.length, 3)]),
        ]);
        const state = right(list, 'Status', -left - 10, 366, 'LOADING', 25, 245, ink);
        key(state, 'text', [
          [0, 'WAIT'],
          [delay, 'READING'],
          [delay + span, 'READY'],
        ]);
      });
    }
  );

  preset(
    'Batch loader',
    'Queue work in sequence or load all channels together. Use one job per line with an optional file path after |.',
    'cache --queue',
    {
      jobs: area(
        'Jobs · up to 5 lines',
        'NORTH | station/terrain.map\nRELAY | systems/power.dat\nFIELD | sensor/route.cfg'
      ),
      segments: field('Segments', 10, 60, 44),
      order: choice('Mode', 'queue', { queue: 'Sequential', parallel: 'Parallel' }),
    },
    ({ body, label, right, group, key, rule, progress, ink, bright, low }, { jobs, segments, order }) => {
      const rows = records(jobs, 5),
        height = 750 / rows.length;
      rows.forEach((line, i) => {
        const row = group(body, 'Job ' + (i + 1), 0, -373 + height * (i + 0.5), 1780, height);
        const [name, file = ''] = line.split('|').map((x) => trim(x.trim(), 60));
        label(row, 'ID', -862, -height * 0.31, pad(i + 1), 33, 79, ink);
        label(row, 'Channel', -745, -height * 0.31, name, 37, 411, bright);
        label(row, 'File', -288, -height * 0.31, file, 30, 620, ink);
        const state = right(row, 'State', 617, -height * 0.31, '[ QUEUED ]', 30, 258, bright);
        const count = right(row, 'Percent', 855, -height * 0.31, '000%', 32, 160, ink);
        const from = order === 'queue' ? (0.92 * i) / rows.length : i * 0.055;
        const to = order === 'queue' ? (0.92 * (i + 1)) / rows.length : 0.92 - (rows.length - i - 1) * 0.07;
        key(state, 'text', [
          [0, '[ QUEUED ]'],
          [from, '[ READING ]'],
          [to, '[ READY ]'],
        ]);
        const ticks = progress(row, -856, 0, 1712, Math.min(62, height * 0.24), from, to, segments);
        key(count, 'text', [[0, '000%'], ...ticks.map(([u, v]) => [u, pad(Math.round(v * 100), 3) + '%'])]);
        const stamp = Array.from({ length: 18 }, (_, j) => checksum(i * 49 + j)).join(' ');
        label(row, 'Address', -854, height * 0.27, stamp, 21, 1480, low);
        right(row, 'Slot', 854, height * 0.27, 'SLOT ' + pad(i + 1), 19, 163, ink);
        rule(row, 0, height * 0.47, 1740);
      });
    }
  );

  const dialog =
    'FIELD | The station is dark.\nRELAY | Can you see the upper deck?\nFIELD | There is one light.\nNORTH | Which way is it moving?\nFIELD | Towards us.';
  preset(
    'Client prompts',
    'One prompt per column. Paste replies on separate lines in the same order as the column names.',
    'link --resume',
    {
      clients,
      data: area(
        'Startup log · up to 9 lines',
        'Loading route map\nRestoring session\nSyncing telemetry\nReceiving coordinates\nChecking call sign\nAligning antenna\nOpening uplink'
      ),
      replies: area('Input per client', 'tune 47.0\nconnect north\nlisten'),
      lag: field('Delay per client (%)', 0, 14, 6),
    },
    (
      { body, group, bar, key, typed, label, right, rule, progress, ink, bright, low, black },
      { clients, data, replies, lag }
    ) => {
      const prompts = records(replies, 3),
        events = records(data, 9),
        names = columns(clients);
      const w = 1812 / names.length;
      names.forEach((name, i) => {
        const col = group(body, 'Session ' + name, w * (i - (names.length - 1) / 2), 0, w, 786);
        const x = 23 - w / 2,
          delay = (lag * i) / 100;
        label(col, 'Channel', x, -363, pad(i + 1) + '   /   ' + name, 30, w - 204, bright);
        right(col, 'Port', -x, -363, 'TTY ' + pad(4 + i), 23, 128, ink);
        rule(col, 0, -332, w - 35);
        events.forEach((line, j) => {
          const y = -299 + j * 33,
            u = delay + (0.31 * j) / events.length;
          const status = right(col, 'Result', -x, y, '[ OK ]', 21, 114, ink);
          key(status, 'opacity', [
            [0, 0],
            [u + 0.04, 1],
          ]);
          const item = label(col, 'Startup ' + (j + 1), x, y, trim(line, 52), 25, w - 184, ink);
          key(item, 'opacity', [
            [0, 0],
            [u, 1],
          ]);
          key(item, 'color', [
            [u, bright],
            [u + 0.04, ink],
          ]);
        });
        rule(col, 0, 11, w - 35);
        label(col, 'Region', x, 41, 'PAGE TABLE', 22, 235, bright);
        right(col, 'Mode', -x, 41, 'MEMORY / ' + pad(i + 4), 22, 227, bright);
        for (let j = 0; j < 4; j++) {
          const bytes = Array.from({ length: 6 }, (_, k) => checksum((i * 4 + j) * 6 + k));
          const line = label(col, 'Page ' + j, x, 80 + j * 27, bytes.join(' '), 23, w - 52, low);
          key(line, 'color', [
            [0, low],
            [delay + 0.24 + j * 0.032, bright],
            [delay + 0.29 + j * 0.032, ink],
          ]);
        }
        progress(col, x, 201, -2 * x, 14, delay + 0.03, delay + 0.41, 23);
        const end = delay + 0.69;
        label(col, 'Prompt', x, 267, '>', 35, 38, bright);
        typed(
          col,
          'Input',
          x + 43,
          267,
          trim(prompts[i] || prompts[0] || '', 32),
          33,
          w - 122,
          0.35 + delay,
          end,
          bright,
          true
        );
        bar(col, 'State panel', 0, 357, w - 40, 44, ink);
        const state = label(col, 'State', x + 13, 357, 'AWAITING INPUT', 24, w - 146, black);
        key(state, 'text', [
          [0, 'RESTORING'],
          [delay + 0.33, 'AWAITING INPUT'],
          [end, 'CONNECTED'],
        ]);
        right(col, 'Client ID', -x - 12, 357, checksum(70 + i), 21, 91, black);
      });
    }
  );

  preset(
    'Channel log',
    'Paste a transcript. Use | between a speaker and their message. Each line becomes an editable chat row.',
    'replay relay.log',
    {
      heading: input('Channel', 'SURVEY  /  FIELD RADIO'),
      dialog: area('Speaker | message · up to 9 lines', dialog),
      response: input('Final input', 'Cut the lights.', 96),
    },
    ({ body, bar, key, typed, label, centre, right, rule, ink, bright, low, black }, { heading, dialog, response }) => {
      const rows = records(dialog, 9),
        height = Math.min(84, 541 / rows.length);
      label(body, 'Channel', -861, -357, heading, 32, 1190, bright);
      right(body, 'Device', 861, -357, '[ LOG REPLAY ]', 27, 451, ink);
      rule(body, 0, -309, 1740);
      rows.forEach((line, i) => {
        const cut = line.indexOf('|');
        const sender = cut < 0 ? 'LOCAL' : line.slice(0, cut).trim(),
          msg = cut < 0 ? line : line.slice(cut + 1).trim();
        const y = -266 + i * height,
          u = (0.78 * i) / rows.length;
        const stamps = [
          label(body, 'Line number', -854, y, pad(i + 1, 3), 24, 104, low),
          bar(body, 'Call sign', -587, y, 324, 39, i % 2 ? bright : ink),
          centre(body, 'Speaker', -587, y, trim(sender, 24), 27, 287, black),
          label(body, 'Delimiter', -384, y, '>', 30, 55, low),
        ];
        for (const l of stamps)
          key(l, 'opacity', [
            [0, 0],
            [u, 1],
          ]);
        typed(
          body,
          'Line ' + pad(i + 1),
          -327,
          y,
          trim(msg, 105),
          33,
          1170,
          u,
          u + 0.67 / rows.length,
          i % 2 ? bright : ink
        );
      });
      rule(body, 0, 285, 1740);
      label(body, 'Local', -851, 343, 'LOCAL >', 31, 239, ink);
      typed(body, 'Reply', -676, 343, response, 33, 1470, 0.79, 0.95, bright, true);
    }
  );

  preset(
    'Transmission',
    'A typed dispatch with a sender, heading, subtitle and optional handoff prompt.',
    'open --channel 07',
    {
      sender: input('Sender', 'NORTH', 22),
      heading: input('Channel', 'RADIO LINK     /     INCOMING'),
      message: input('Message', 'Stay with the light.', 96),
      subtitle: input('Subtitle', 'Keep your receiver on channel seven.', 110),
      prompt: input('Prompt', '[ PRESS RETURN ]', 52),
    },
    (
      { body, bar, key, typed, centre, rule, ink, bright, low, black },
      { sender, heading, message, subtitle, prompt }
    ) => {
      centre(body, 'Channel', 0, -313, heading, 29, 1480, ink);
      rule(body, 0, -256, 1533);
      bar(body, 'Sender plate', 0, -166, Math.max(226, 23 * length(sender) + 79), 47, ink);
      centre(body, 'Sender', 0, -166, sender, 24, 740, black);
      const start = -Math.min(1540, 88 * length(message)) / 2;
      typed(body, 'Message', start, -25, message, 88, 1540, 0.04, 0.64, bright, true);
      key(centre(body, 'Subtitle', 0, 106, subtitle, 33, 1510, ink), 'opacity', [
        [0, 0],
        [0.61, 0, 'out'],
        [0.69, 1],
      ]);
      rule(body, 0, 215, 1533);
      key(centre(body, 'Prompt', 0, 303, prompt, 24, 1060, low), 'opacity', [
        [0, 0],
        [0.68, 1],
        [0.81, 0],
        [0.87, 1],
      ]);
    }
  );

  const team =
    'HART | OPERATIONS\nPARK | AVIATION\nMARIN | FIELD\nLINDEN | RESCUE\nKAITO | PILOT\nWEBB | FIELD\nFLOWERS | RESCUE\nZHANG | MAPPING\nCASS | OPERATIONS\nCLAY | FIELD\nMOSS | FLIGHT\nLARSEN | RELAY';
  preset(
    'Record lookup',
    'Search a roster and lock onto a selected contact. The simulated pulse strip scrolls at the selected BPM.',
    'find --roster --live',
    {
      people: area('Name | role · up to 14 lines', team),
      id: field('First ID', 0, 9900, 782),
      pick: field('Stop at row', 1, 14, 9),
      bpm: field('Heart rate (BPM)', 28, 210, 84),
      status: input('Result', 'SIGNAL ACQUIRED'),
    },
    (
      { body, bar, key, pulse, centre, label, right, rule, ink, bright, dim, black, low },
      { people, id, pick, bpm, status }
    ) => {
      const list = records(people, 14).map((s, i) => {
        const [name, role = ''] = s.split('|').map((x) => trim(x.trim(), 25));
        return { name, role, num: pad(id + i, 4) };
      });
      if (!list.length) return;
      const chosen = Math.min(list.length, pick) - 1;
      const search = list.slice(0, chosen + 1).map((r, i) => [(0.68 * i) / Math.max(1, chosen), r]);
      label(body, 'Title', -862, -370, 'ID     /   STATION DIRECTORY', 24, 692, ink);
      label(body, 'Feed', 63, -370, 'REMOTE   /   SENSOR FEED', 24, 736, ink);
      rule(body, -470, -340, 798);
      rule(body, 465, -340, 805);
      const rowHeight = Math.min(32, 331 / list.length),
        at = (i) => -317 + rowHeight * i;
      const head = bar(body, 'Active row', -470, 0, 795, rowHeight, ink);
      key(
        head,
        'y',
        search.map(([u], i) => [u, at(i)])
      );
      list.forEach(({ name, role, num }, i) => {
        const y = at(i);
        const fields = [
          label(body, 'ID', -851, y, num, rowHeight * 0.87, 130, ink),
          label(body, 'Contact', -682, y, name, rowHeight * 0.87, 254, ink),
          label(body, 'Role', -406, y, role, rowHeight * 0.87, 300, ink),
        ];
        if (i <= chosen) {
          const changes = [
            [0, ink],
            [search[i][0], black],
          ];
          if (i < chosen) changes.push([search[i + 1][0], low]);
          for (const l of fields) key(l, 'color', changes);
        }
      });
      key(
        label(body, 'Record', 61, -251, '#0000', 79, 553, bright),
        'text',
        search.map(([u, r]) => [u, '#' + r.num])
      );
      function readout(n, x, y, size, width, prop) {
        const field = label(body, n, x, y, '', size, width, ink);
        const values = search.map(([u, r]) => [u, r[prop]]);
        field.fontSize = Math.min(size, width / Math.max(1, ...values.map(([, v]) => length(v))));
        field.w = width;
        key(field, 'text', values);
        key(
          field,
          'x',
          values.map(([u, v]) => [u, x + (length(v) * field.fontSize) / 2])
        );
      }
      readout('Contact', 65, -169, 33, 341, 'name');
      readout('Role', 468, -169, 33, 349, 'role');
      bar(body, 'Status plate', 452, -72, 786, 44, dim);
      const result = centre(body, 'Search', 452, -72, status, 26, 718, bright);
      key(result, 'text', [
        [0, 'SEARCHING  .'],
        [0.19, 'SEARCHING  ..'],
        [0.36, 'SEARCHING  ...'],
        [0.55, 'CONNECTING'],
        [0.7, status],
      ]);
      pulse(bpm);
    }
  );

  // Intersect one ray per text cell with a rectangular hallway. Texture coordinates follow
  // the walls, so the projected tiles get shorter as they approach the vanishing point.
  function corridor(cols, rows, offset, lamp, panels) {
    const lines = [];
    for (let row = 0; row < rows; row++) {
      let line = '';
      for (let col = 0; col < cols; col++) {
        const x = ((col + 0.5) * 2) / cols - 1,
          y = ((row + 0.5) * 2) / rows - 1;
        const a = Math.abs(x),
          b = Math.abs(y) * 0.82,
          wall = a > b;
        const extent = Math.max(a, b),
          side = (wall ? b : a) / Math.max(extent, 0.001);
        const z = 1.13 / extent + offset,
          u = z - Math.floor(z);
        let s = ' ';
        if (extent < 0.174) {
          if (extent > 0.158) s = wall ? 'I' : '=';
          else if (extent > 0.14) s = wall ? '|' : '-';
          else if (a < 0.008) s = '|';
          else if (Math.abs(y) < 0.037 && a < 0.082) s = '=';
          else if (a > 0.105 && Math.abs(y) > 0.114) s = '+';
        } else if (side > 0.952) s = wall ? '|' : x * y > 0 ? '\\' : '/';
        else if (u < 0.043) s = wall ? 'I' : '=';
        else if (u > 0.952) s = wall ? '|' : '-';
        else if (wall) {
          if (side < 0.038) s = '-';
          else if (side > 0.872) s = ':';
          else if (side > 0.662 && side < 0.775) s = y < 0 ? lamp : '=';
          else if (side > 0.58 && side < 0.64) s = '-';
          else if (u < 0.15 || u > 0.85) s = ':';
          else if (side < 0.5) {
            if (panels === 'vents' && u < 0.43) s = side > 0.41 ? '+' : '=';
            else if (u < 0.24 || u > 0.78) s = '|';
            else if (side > 0.35) s = '.';
            else if (side < 0.11) s = ':';
          }
        } else if (side < 0.05) s = '|';
        else if (side < 0.088) s = ':';
        else if (side > 0.84) s = x * y > 0 ? '\\' : '/';
        else if (side > 0.32 && side < 0.57 && u > 0.15 && u < 0.87) s = y < 0 ? lamp : side > 0.43 ? '+' : '.';
        else if (side > 0.72 && side < 0.79) s = '+';
        else if (u > 0.81) s = '.';
        if (extent < 0.3 && extent >= 0.174 && s === lamp) s = '+';
        line += s;
      }
      lines.push(line);
    }
    return lines;
  }

  preset(
    'ASCII passage',
    'Fly through a text-mode hallway. Set the panel detail and direction or hold a static corridor.',
    'preview --wire',
    {
      gate: input('Hatch ID', 'A7', 8),
      density: choice('Character grid', 'medium', { low: '108 × 26', medium: '140 × 34', high: '176 × 42' }),
      lamp: choice('Lighting', '#', { '#': '#   Panels', '@': '@   Lamps', '+': '+   Points' }),
      panels: choice('Wall detail', 'vents', { vents: 'Ventilation', doors: 'Bulkheads' }),
      distance: field('Travel in bays', -5, 5, 2),
    },
    (
      { body, group, centre, bar, key, black, bright, ink, duration, fps },
      { gate, density, lamp, panels, distance }
    ) => {
      const [cols, rows] = { low: [108, 26], medium: [140, 34], high: [176, 42] }[density];
      const size = 800 / (rows * 1.15);
      const room = group(body, 'Corridor', 0, 0, 1802, 800);
      // A short cyclic set keeps projects small even on a long hold.
      const count = distance ? Math.max(1, Math.min(14 * Math.abs(distance), Math.round(duration * fps))) : 1;
      const texture = Array.from({ length: count }, (_, i) =>
        corridor(cols, rows, 0.3 + (distance * i) / count, lamp, panels)
      );
      const step = rows / 2;
      for (let i = 0; i < rows; i += step) {
        const y = (i + step / 2 - rows / 2) * size * 1.15;
        const part = centre(room, i ? 'Floor' : 'Ceiling', 0, y, '', size, 1800, ink);
        part.w = 1812;
        part.h = step * size * 1.15;
        part.sx = 1800 / (cols * size * 0.58);
        key(
          part,
          'text',
          texture.map((lines, j) => [j / count, lines.slice(i, i + step).join('\n')])
        );
      }
      bar(body, 'Plate', 0, -31, 109, 23, black);
      centre(body, 'Gate ID', 0, -30, gate, 21, 96, bright);
      key(
        bar(body, 'Hatch light', 0, 31, 39, 5, bright),
        'opacity',
        [
          [0, 1],
          [0.21, 0.21],
          [0.43, 1],
          [0.72, 0.28],
          [1, 1],
        ],
        'smooth'
      );
    }
  );

  // Repeat a perspective pass. Keep each reset outside the mask or at zero opacity.
  function flight(node, key, phase, passes, props) {
    const samples = 14;
    const speed = (t) => 1 / (1 - 0.99 * t);
    for (const [prop, project] of Object.entries(props)) {
      const keys = [];
      for (let step = 0; step <= passes * samples; step++) {
        const u = step / (passes * samples),
          t = ((step + phase) % samples) / samples;
        keys.push([u, project(speed(t), t), t > 1 - 1.1 / samples ? 'hold' : 'linear']);
      }
      key(node, prop, keys);
    }
  }
  preset(
    'Window tunnel',
    'Fly through registration gates with a vanishing point, independent streaks and adjustable camera roll.',
    'stream --jump',
    {
      gate: input('Gate label', 'SECTOR', 18),
      depth: field('Windows', 3, 12, 7),
      passes: field('Passes', 1, 4, 1),
      count: field('Trails', 0, 120, 77),
      roll: field('Bank (degrees)', -45, 45, -7),
    },
    ({ body, group, bar, glow, centre, key, black, bright, low, ink }, { gate, depth, passes, count, roll }) => {
      const camera = group(body, 'Camera', 0, 0, 1820, 810);
      key(
        camera,
        'rotation',
        [
          [0, 0],
          [0.36, roll],
          [0.78, -roll * 0.42],
          [1, 0],
        ],
        'smooth'
      );
      key(
        camera,
        'x',
        [
          [0, -57],
          [0.53, 76],
          [1, -57],
        ],
        'smooth'
      );
      glow(camera, 'Distant light', 0, 0, 2220, 1240, ink, 0.11);
      const speedLines = group(camera, 'Star trails', 0, 0, 1900, 1140);
      // Trails at the same depth share a transform and fade. Sending the layer scale
      // to DisplayKit moves the whole plane without a per-frame update on every mark.
      for (let plane = 0; plane < Math.min(14, count); plane++) {
        const band = group(speedLines, 'Depth ' + pad(plane + 1), 0, 0, 354, 354);
        flight(band, key, (plane * 5) % 14, passes, {
          sx: (s) => s,
          sy: (s) => s,
          opacity: (_, t) => Math.min(1, t * 3, 9 * (1 - t)),
        });
        for (let i = plane; i < count; i += 14) {
          const angle = 2 * Math.PI * ((0.61803398875 * i + 0.26) % 1);
          const orbit = 96 + 14 * (i % 5);
          bar(
            band,
            'Trail ' + pad(i + 1),
            orbit * Math.cos(angle),
            orbit * Math.sin(angle),
            7 + ((i * 17) % 24),
            i % 3 === 1 ? 0.68 : 0.46,
            [ink, bright, low][i % 3],
            { rotation: (angle * 180) / Math.PI, opacity: ((i % 4) + 2) / 5 }
          );
        }
      }
      for (let i = depth - 1; i >= 0; i--) {
        const frame = group(camera, 'Gate ' + pad(i + 1), 0, 0, 501, 266);
        const phase = Math.floor((i * 14) / depth);
        flight(frame, key, phase, passes, {
          sx: (s) => 0.65 * s,
          sy: (s) => 0.65 * s,
          opacity: (_, t) => Math.min(1, t * 2.7),
        });
        for (const sign of [-1, 1]) {
          const x = 249 * sign;
          bar(frame, 'Upright', x, 0, 1.65, 258, ink);
          bar(frame, 'Inset', x * 0.977, 0, 1.3, 203, low);
          bar(frame, 'Header', 0, 129 * sign, 496, 1.25, ink);
          centre(frame, 'Bearing', x * 0.916, 0, sign === 1 ? '<<' : '>>', 14, 42, bright);
          for (const side of [-1, 1]) {
            bar(frame, 'Corner', 219 * sign, 129 * side, 66, 5, bright);
            bar(frame, 'Corner', 249 * sign, 111 * side, 5, 41, bright);
            centre(frame, 'Index', 224 * sign, 106 * side, '+', 13, 32, bright);
          }
        }
        bar(frame, 'Title pad', 0, -129, 145, 18, black);
        centre(frame, 'Identifier', 0, -129, gate + '  ' + pad(i + 1), 11.5, 133, bright);
        centre(frame, 'Alignment', 0, 116, '-  |   .   +   .   |  -', 8, 160, ink);
      }
      bar(camera, 'Vanishing point', 0, 0, 48, 2, bright);
      bar(camera, 'Vanishing point', 0, 0, 2, 37, bright);
    }
  );

  const manifest =
    'docks.map | 70B1 1315 | 70B1 1315\nradio.cfg | A23C ABBB | A23C ABBB\npier.map | 23E6 9AD1 | 23E6 9AD1\nlevels.dat | 7415 6713 | 7415 6713\nmarker.ini | 3AC2 27B9 | 3AC2 27B9\ntrack.04 | 8FCA D55E | 8FCA D55E\nheading.dat | A119 600A | A119 DE03\nprofile.ini | F9B8 C435 | F9B8 C435';
  preset(
    'Archive compare',
    'Enter a file name and two values per line. The scan pauses at the first difference and enlarges the pair.',
    'compare local remote',
    {
      manifest: area('File | local | remote · up to 11 lines', manifest),
      local: input('Local label', 'ARCHIVE', 24),
      remote: input('Remote label', 'RELAY', 24),
      result: input('On difference', 'Hold transfer. Confirm with the station.', 86),
    },
    (
      { body, bar, key, label, right, centre, rule, typed, black, ink, bright, low, dim },
      { manifest, local, remote, result }
    ) => {
      const rows = records(manifest, 11).map((line) => {
        const [file, source = '', copy = ''] = line.split('|').map((s) => s.trim());
        return { file, source, copy };
      });
      if (!rows.length) return;
      const different = rows.findIndex((r) => r.source !== r.copy);
      const stop = different < 0 ? rows.length - 1 : different;
      const scanned = rows.slice(0, stop + 1);
      const timestamps = scanned.map((_, i) => (0.58 * i) / Math.max(1, stop));
      const h = Math.min(34, 303 / rows.length);
      const y = (i) => -322 + h * i;
      label(body, 'ID', -837, -373, 'NO.', 22, 110, bright);
      label(body, 'Filename', -677, -373, 'FILE', 22, 331, bright);
      label(body, 'Source', -172, -373, local, 22, 311, bright);
      label(body, 'Copy', 194, -373, remote, 22, 310, bright);
      right(body, 'State', 836, -373, 'RESULT', 22, 226, bright);
      rule(body, 0, -349, 1724);
      const select = bar(body, 'Reading', 0, 0, 1707, h - 1, ink);
      key(
        select,
        'y',
        timestamps.map((u, i) => [u, y(i)])
      );
      rows.forEach(({ file, source, copy }, i) => {
        const fields = [
          label(body, 'ID', -837, y(i), pad(i + 1, 4), 22, 93, low),
          label(body, 'Filename', -677, y(i), trim(file, 44), 22, 464, low),
          label(body, 'Local value', -172, y(i), trim(source, 24), 22, 303, low),
          label(body, 'Remote value', 194, y(i), trim(copy, 24), 22, 303, low),
          right(body, 'Result', 836, y(i), '[ WAIT ]', 22, 217, low),
        ];
        if (i > stop) return;
        const colors = [
          [0, low],
          [timestamps[i], black],
        ];
        if (i < stop) colors.push([timestamps[i + 1], ink]);
        for (const l of fields) key(l, 'color', colors);
        key(fields[4], 'text', [
          [0, '[ WAIT ]'],
          [timestamps[i], i === different ? '[ DIFF ]' : '[ SAME ]'],
        ]);
      });
      rule(body, 0, 3, 1724);
      for (const [i, side] of ['source', 'copy'].entries()) {
        const top = 51 + i * 116;
        label(body, 'Folder', -839, top, i ? remote : local, 22, 457, ink);
        const file = centre(body, 'File', -419, top + 53, '', 38, 849, bright);
        const value = centre(body, 'Value', 423, top + 53, '', 40, 750, bright);
        bar(body, 'Register', 423, top, 607, 2, dim);
        for (const [item, prop, width] of [
          [file, 'file', 817],
          [value, side, 752],
        ]) {
          const values = scanned.map((r, j) => [timestamps[j], trim(r[prop], 44)]);
          item.fontSize = Math.min(item.fontSize, width / Math.max(1, ...values.map(([, s]) => length(s))));
          item.w = width;
          key(item, 'text', values);
        }
        if (i && different >= 0)
          key(value, 'color', [
            [0, bright],
            [0.58, ink],
            [0.62, bright],
            [0.69, ink],
          ]);
      }
      rule(body, 0, 290, 1724);
      label(body, 'Prompt', -848, 346, '>', 32, 57, ink);
      typed(
        body,
        'Report',
        -792,
        346,
        different < 0 ? 'No differences found.' : result,
        30,
        1587,
        0.61,
        0.93,
        bright,
        true
      );
    }
  );

  // Plot a compass rose on a grid of narrow, monospaced characters.
  function compass() {
    return Array.from({ length: 33 }, (_, j) =>
      Array.from({ length: 67 }, (_, i) => {
        const x = (i - 33) / 33,
          y = (j - 16) / 16;
        const r = Math.hypot(x, y),
          a = Math.atan2(y, x);
        const u = Math.max(Math.abs(x), Math.abs(y)),
          v = Math.min(Math.abs(x), Math.abs(y));
        if (r < 0.13) return r < 0.072 ? ' ' : '@';
        if (u + 4 * v < 0.89) return x * y > 0 ? '#' : '+';
        if (r > 0.87 && r < 0.93) return Math.cos(32 * a) > 0.5 ? '#' : ':';
        if (Math.abs(r - 0.787) < 0.029) return '@';
        if (Math.abs(r - 0.64) < 0.027) return '=';
        if (r < 0.575 && u - v < (0.58 - r) * 0.39) return x < 0 ? '/' : '\\';
        if (r > 0.34 && r < 0.46) return '.';
        if (Math.abs(x) > 0.84 && Math.abs(y) > 0.71 && r < 1.16) return '+';
        return ' ';
      }).join('')
    ).join('\n');
  }
  preset(
    'ASCII dispatch',
    'Paste a monospaced emblem or use the compass. The attachment develops line by line beside the dispatch.',
    'inbox --attachment',
    {
      sender: input('Sender', 'NORTH SURVEY', 33),
      recipient: input('Recipient', 'ALL FIELD UNITS', 33),
      subject: input('Subject', 'REVISED APPROACH', 52),
      message: area(
        'Message · up to 7 lines',
        'Fog bank approaching the western pier.\nVisibility under twenty metres.\nHold at the inner lock.\nUse the tower light for your bearing.'
      ),
      attachment: input('Attachment label', 'FIELD OFFICE    /    SEAL.TXT', 48),
      art: area('ASCII attachment · up to 67 × 33', compass()),
    },
    (
      { body, group, label, centre, bar, key, typed, rule, bright, low, ink, black },
      { sender, recipient, subject, message, attachment, art }
    ) => {
      const text = group(body, 'Dispatch', -340, 0, 1050, 784);
      const badge = group(body, 'Letterhead', 527, -31, 665, 705);
      const source = art
        .replace(/\t/g, '    ')
        .split(/\r?\n/)
        .slice(0, 33)
        .map((row) => trim(row, 67));
      // Preserve a pasted emblem's indentation even if an editor stripped trailing spaces.
      const cells = Math.max(...source.map((s) => split(s).length));
      const rows = source.map((row) => row + ' '.repeat(cells - split(row).length));
      const width = Math.max(1, ...rows.map(length)),
        size = Math.min(650 / width, 605 / (1.15 * rows.length), 46);
      rows.forEach((line, i) => {
        if (!line.trim()) return;
        const y = (i + 0.5 - rows.length / 2) * size * 1.15;
        const row = centre(badge, 'Row ' + pad(i + 1), 0, y, line, size, 650, ink);
        const u = 0.06 + (0.44 * i) / rows.length;
        key(row, 'opacity', [
          [0, 0],
          [u, 1],
        ]);
        key(row, 'color', [
          [u, bright],
          [u + 0.08, ink],
        ]);
      });
      centre(badge, 'File', 0, 363, attachment, 22, 642, bright);
      label(text, 'Source', -516, -363, 'INCOMING  /  01', 25, 634, bright);
      bar(text, 'Flag', 331, -363, 327, 35, ink);
      const state = centre(text, 'Status', 331, -363, 'ATTACHED', 23, 294, black);
      key(state, 'text', [
        [0, 'RECEIVING'],
        [0.51, 'ATTACHED'],
      ]);
      rule(text, -14, -316, 1021);
      for (const [i, [field, value]] of [
        ['FROM', sender],
        ['TO', recipient],
        ['SUBJECT', subject],
      ].entries()) {
        const y = -264 + i * 52;
        label(text, field, -514, y, field, 25, 196, low);
        const item = label(text, 'Content', -294, y, value, 30, 780, bright);
        key(item, 'opacity', [
          [0, 0],
          [0.03 * i, 1],
        ]);
      }
      rule(text, -14, -108, 1021);
      const lines = records(message, 7);
      lines.forEach((line, i) => {
        typed(
          text,
          'Paragraph ' + (i + 1),
          -510,
          -45 + i * 48,
          trim(line, 84),
          31,
          994,
          0.11 + (0.69 * i) / lines.length,
          0.11 + (0.69 * (i + 0.91)) / lines.length,
          ink
        );
      });
      rule(text, -14, 291, 1021);
      typed(text, 'Prompt', -516, 350, 'RETURN  /  ARCHIVE', 26, 976, 0.81, 0.94, bright, true);
    }
  );

  preset(
    'Record comparison',
    'Place two records over a live pulse strip. The right value changes at the reveal point and stays highlighted.',
    'compare --live',
    {
      leftLabel: input('Left label', 'STATION   /   ORIGINAL', 36),
      rightLabel: input('Right label', 'RELAY   /   RECEIVED', 36),
      leftId: input('Left ID', '#0790', 24),
      rightId: input('Right ID', '#0790', 24),
      original: input('Original value', 'CLEARED', 32),
      changed: input('Changed value', 'DENIED', 32),
      leftNote: input('Left note', 'ACCESS   /   LOWER DECK', 48),
      rightNote: input('Right note', 'OVERRIDE   /   LOCAL ONLY', 48),
      highlight: field('Reveal at (%)', 5, 90, 34),
      bpm: field('Heart rate (BPM)', 28, 210, 84),
      lead: input('ECG label', 'CH 01   /   ECG   /   LIVE', 48),
    },
    ({ body, group, label, centre, bar, key, rule, pulse, bright, ink, black, dim }, o) => {
      const reveal = o.highlight / 100;
      const size = Math.min(75, 735 / Math.max(1, length(o.original), length(o.changed)));
      bar(body, 'Separator', 0, -185, 2, 352, dim);
      for (const side of [-1, 1]) {
        const copy = side === 1;
        const col = group(body, copy ? 'Received' : 'Original', side * 448, -178, 813, 407);
        label(col, 'Label', -399, -190, copy ? o.rightLabel : o.leftLabel, 25, 778, ink);
        rule(col, 0, -151, 828);
        const id = label(col, 'Record ID', -393, -82, copy ? o.rightId : o.leftId, 66, 775, bright);
        if (copy)
          key(id, 'color', [
            [0, ink],
            [reveal * 0.58, bright],
          ]);
        const value = copy ? o.changed : o.original;
        const plate = bar(col, 'Verdict plate', 0, 31, 798, 97, bright);
        const verdict = centre(col, 'Verdict', 0, 31, value, size, 742, copy ? black : bright);
        verdict.w = 748;
        const note = label(col, 'Note', -393, 125, copy ? o.rightNote : o.leftNote, 26, 783, ink);
        if (copy) {
          key(plate, 'opacity', [
            [0, 0],
            [reveal, 1],
          ]);
          key(plate, 'color', [
            [0, bright],
            [reveal + 0.035, ink],
            [reveal + 0.07, bright],
          ]);
          key(verdict, 'text', [
            [0, o.original],
            [reveal, o.changed],
          ]);
          key(verdict, 'color', [
            [0, bright],
            [reveal, black],
          ]);
          key(note, 'opacity', [
            [0, 0],
            [reveal + 0.05, 1],
          ]);
        } else {
          plate.color = dim;
          plate.opacity = 0.48;
        }
      }
      pulse(o.bpm, o.lead);
    }
  );

  preset(
    'Converging cursors',
    'Merge up to three consoles into one prompt, then type a shared command. Use a comma between client names.',
    'link --shared',
    {
      clients,
      data: area(
        'Startup log · up to 7 lines',
        'Receiving station data\nChecking local route\nSynchronising clocks\nAligning carrier\nLink established\nWaiting for input'
      ),
      prefix: input('Prompt', ']', 8),
      action: input('Typed command', 'connect', 68),
      merge: field('Merge at (%)', 25, 75, 52),
      ready: input('Client status', 'READY', 20),
      confirm: input('Confirmation', 'ALL CHANNELS LINKED', 56),
    },
    ({ body, group, label, centre, bar, key, typed, rule, bright, ink }, o) => {
      const names = columns(o.clients),
        rows = records(o.data, 7);
      const width = 1806 / names.length,
        join = o.merge / 100;
      const size = Math.min(108, 1570 / (length(o.action) + length(o.prefix) + 1));
      const level = 101;
      const clients = group(body, 'Sessions', 0, 0, 1806, 762);
      names.forEach((name, i) => {
        const x = width * (i - (names.length - 1) / 2);
        const col = group(clients, name, x, 0, width, 760);
        const delay = 0.07 * i;
        label(col, 'Client', 34 - width / 2, -361, pad(i + 1) + '   /   ' + name, 26, width - 68, bright);
        rule(col, 0, -319, width - 55);
        rows.forEach((s, j) => {
          const line = label(
            col,
            'Log ' + (j + 1),
            45 - width / 2,
            -275 + 31 * j,
            trim(s, 58),
            24,
            width - 94,
            j === rows.length - 1 ? bright : ink
          );
          key(line, 'opacity', [
            [0, 0],
            [join * (delay + (0.32 * j) / rows.length), 1],
          ]);
        });
        const state = centre(col, 'Status', 0, 284, name + '   /   ' + o.ready, 24, width - 64, ink);
        key(state, 'opacity', [
          [0, 0],
          [join * (0.31 + delay), 1],
        ]);
        const caret = bar(body, 'Cursor ' + pad(i + 1), x, -6, 30, 51, bright);
        const launch = join * (0.5 + delay);
        key(caret, 'x', [
          [launch, x, 'smooth'],
          [join, 0],
        ]);
        key(caret, 'y', [
          [0, -17],
          [launch, 18 + i * 18, 'smooth'],
          [join, level],
        ]);
        key(caret, 'sx', [
          [launch, 1, 'in'],
          [join, (size * 0.52) / 30],
        ]);
        key(caret, 'sy', [
          [launch, 1, 'in'],
          [join, size / 51],
        ]);
        key(caret, 'opacity', [
          [0, 0],
          [join * (0.23 + delay), 1],
          [join, 0],
        ]);
      });
      key(clients, 'opacity', [
        [0, 1],
        [join * 0.9, 1, 'out'],
        [join + 0.08, 0.42],
      ]);
      rule(body, 0, 334, 1732);
      const message = centre(body, 'Handoff', 0, 370, o.confirm, 23, 1600, ink);
      key(message, 'opacity', [
        [0, 0],
        [join, 1],
      ]);
      const line = group(body, 'Shared prompt', 0, level, 1700, size * 1.3);
      const finish = join + (1 - join) * 0.68;
      const action = typed(line, 'Command', 0, 0, o.prefix + o.action, size, 1570, join, finish, bright, true);
      const xKeys = action.keys.x || [{ t: 0, v: action.x }];
      // Centre the complete command and its blinking block as each glyph arrives.
      line.keys.x = xKeys.map(({ t, v }) => ({ t, v: -v - 0.43 * size, e: 'hold' }));
      line.x = line.keys.x[0].v;
      key(line, 'opacity', [
        [0, 0],
        [join, 1],
      ]);
    }
  );
})();
