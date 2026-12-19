'use strict';
const Timeline = (() => {
  const track = $('#tracks');
  let px = 1,
    left = 0,
    origin = 0,
    start = 0,
    sound = null,
    wave = [],
    last = -1,
    audio = null,
    ticket = 0,
    animation;
  const speed = () => S.doc.fps;
  const fmt = (t) => {
    const n = Math.round(t * speed()),
      pad = (v) => String(v).padStart(2, '0');
    return pad(Math.floor(n / speed() / 60)) + ':' + pad(Math.floor(n / speed()) % 60) + ':' + pad(n % speed());
  };
  const items = [
    ['first', 'Start  Home'],
    ['prev', 'Previous key  J'],
    ['play', 'Play / pause  Space'],
    ['next', 'Next key  K'],
    ['last', 'End  End'],
    ['loop', 'Loop playback'],
  ];
  const bar = $('#transport');
  bar.innerHTML =
    '<strong>Timeline</strong><i></i>' +
    items.map(([id, name]) => button(id, name)).join('') +
    '<input id="timecode" aria-label="Timecode" title="Minutes, seconds and frames, or enter seconds"><small id="duration"></small><i></i>' +
    button('autokey', 'Auto key · capture changes at the playhead') +
    button('key', 'Insert transform keyframes  I') +
    button('marker', 'Add marker  Shift M') +
    button('audio', 'Attach local soundtrack') +
    button('beat', 'Beat detection, snapping and pulses') +
    '<div class="spacer"></div><button id="rate" data-act="scene"></button><i></i>' +
    button('zoomOut', 'Zoom timeline out', 'minus') +
    '<input id="tz" aria-label="Timeline zoom" type="range" min="0" max="6" step=".05" value="0">' +
    button('zoomIn', 'Zoom timeline in', 'plus');
  const code = $('#timecode');
  code.onchange = () => {
    const a = code.value.split(':').map(Number);
    const t = a.length === 3 ? a[0] * 60 + a[1] + a[2] / speed() : +code.value;
    if (isFinite(t)) seek(t);
    code.value = fmt(S.time);
  };
  const toX = (t) => t * px;
  const toSec = (e) => clamp((e.clientX - $('#sheet').getBoundingClientRect().left - left) / px, 0, S.doc.duration);
  const entries = (l, p) =>
    Object.entries(l.keys)
      .filter(([id]) => !p || id === p)
      .flatMap(([id, keys]) => keys.map((k) => ({ k, p: id, l })));
  function summarize(l) {
    const rows = new Map();
    for (const a of entries(l)) {
      if (!rows.has(a.k.t)) rows.set(a.k.t, []);
      rows.get(a.k.t).push(a);
    }
    return rows;
  }
  function keyframes(row) {
    const out = [];
    for (const [t, list] of row) {
      if (t > S.doc.duration) continue;
      const chosen = list.some((a) => S.keys.some((s) => s.k === a.k));
      out.push(
        '<b data-t="' +
          t +
          '" style="left:' +
          toX(t) +
          'px" class="diamond ' +
          (chosen ? 'chosen' : '') +
          '" title="' +
          esc(fmt(t) + '  ' + list.map((a) => tr(props[a.p])).join(', ')) +
          '"></b>'
      );
    }
    return out.join('');
  }
  function row(l, p, level) {
    const a = S.sel.includes(l.id),
      open = S.expanded.has(l.id);
    const dots = p ? new Map(entries(l, p).map((a) => [a.k.t, [a]])) : summarize(l);
    const name = p ? tr(props[p]) : l.name;
    const span =
      '<div class="range" style="left:' +
      toX(l.start) +
      'px;width:' +
      toX(Math.max(0, Math.min(S.doc.duration, l.end) - l.start)) +
      'px"><em></em><em></em></div>';
    return (
      '<div data-track="' +
      l.id +
      '" data-prop="' +
      (p || '') +
      '" class="track ' +
      (a ? 'sel ' : '') +
      (p ? 'sub' : '') +
      '" style="--tint:' +
      tint(l) +
      '">' +
      '<div class="laneTitle" style="padding-left:' +
      Math.min(100, 9 + level * 14) +
      'px">' +
      (p ? '' : '<button data-expand class="' + (open ? 'open' : '') + '">' + icon('chev', 13) + '</button>') +
      (p ? icon('key', 11) : icon(l.type, 14)) +
      '<span>' +
      esc(name) +
      '</span></div><div class="lane">' +
      (p ? '' : span) +
      keyframes(dots) +
      '</div></div>'
    );
  }
  function render(reveal = false) {
    if (!S.doc || !track.clientWidth) return;
    const sy = track.scrollTop,
      sx = track.scrollLeft;
    left = Math.round(Math.min($('#left').offsetWidth || 210, track.clientWidth * 0.38));
    const width = Math.max(40, track.clientWidth - left - 36) * S.tZoom;
    px = width / S.doc.duration;
    const step =
      [1 / speed(), 2 / speed(), 5 / speed(), 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1200].find(
        (v) => v * px >= (v < 1 ? 75 : 54)
      ) || 1800;
    const ruler = repeat(1 + Math.floor(S.doc.duration / step), (i) => {
      const t = i * step;
      if (toX(t) + 55 > width && step < 1) return '';
      return (
        '<span style="left:' +
        toX(t) +
        'px">' +
        (step < 1 ? fmt(t) : Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0')) +
        '</span>'
      );
    });
    const markers = S.doc.markers
      .map(
        (m, i) =>
          '<button data-marker="' +
          i +
          '" title="' +
          esc(m.name + ' · ' + tr('drag to move, double-click to edit')) +
          '" style="left:' +
          toX(m.time) +
          'px">' +
          esc(m.name) +
          '</button>'
      )
      .join('');
    const rows = [];
    const seen = new Set();
    const addRow = (l, depth) => {
      seen.add(l);
      rows.push(row(l, null, depth));
      if (S.expanded.has(l.id)) {
        for (const k in l.keys) if (l.keys[k].length) rows.push(row(l, k, depth + 1));
        for (const c of [...S.tree.children(l.id)].reverse()) addRow(c, depth + 1);
      }
    };
    const focus = current();
    if (focus?.parent && S.tree.ancestors(focus).some((a) => !S.expanded.has(a.id))) addRow(focus, 0);
    for (const l of [...S.tree.children()].reverse()) if (!seen.has(l)) addRow(l, 0);
    track.style.setProperty('--rowhead', left + 'px');
    track.style.setProperty('--unit', step * px + 'px');
    const beats = S.doc.beats;
    $('[data-act="beat"]').classList.toggle('active', !!beats);
    track.classList.toggle('beatGrid', !!beats);
    if (beats) {
      track.style.setProperty('--beat', toX(Beats.step(beats)) + 'px');
      track.style.setProperty('--anchor', toX(beats.offset) + 'px');
    }
    const audioRow = sound
      ? '<div class="track audio"><div class="laneTitle">' +
        icon('audio') +
        '<span>' +
        esc(sound.name) +
        '</span>' +
        button('detach', 'Remove audio', 'close') +
        '</div><div class="lane"><canvas id="wave"></canvas></div></div>'
      : '';
    track.innerHTML =
      '<div id="sheet" style="width:' +
      Math.ceil(left + width + 35) +
      'px"><div class="ruler"><div class="laneTitle"><span>' +
      tr('Layer / channel') +
      '</span>' +
      button('collapse', 'Collapse tracks', 'up') +
      '</div><div class="lane">' +
      ruler +
      '<div id="markers">' +
      markers +
      '</div></div></div>' +
      audioRow +
      rows.join('') +
      '<div id="playhead"></div></div>';
    track.scrollTop = sy;
    track.scrollLeft = sx;
    if (reveal && focus) {
      const r = track.querySelector('[data-track="' + focus.id + '"]');
      if (r && (r.offsetTop < sy + 40 || r.offsetTop + 26 > sy + track.clientHeight))
        track.scrollTop = Math.max(0, r.offsetTop - 40);
    }
    if (sound) paintWave();
    $('#duration').textContent = '/  ' + fmt(S.doc.duration);
    $('#rate').textContent = speed() + ' fps';
    for (const [act, state] of [
      ['loop', S.loop],
      ['autokey', S.auto],
      ['audio', !!sound],
    ])
      $('[data-act="' + act + '"]').classList.toggle('active', state);
    frame();
  }
  function frame() {
    if (document.activeElement !== code) code.value = fmt(S.time);
    const x = toX(S.time);
    $('#playhead').style.left = left + x + 'px';
    if (S.playing && (x > track.scrollLeft + track.clientWidth - left - 10 || x < track.scrollLeft))
      track.scrollLeft = Math.max(0, x - 30);
  }
  function tick(now) {
    if (!S.playing) return;
    let t = start + (now - origin) / 1000;
    if (t >= S.doc.duration) {
      if (S.loop) {
        t %= S.doc.duration;
        origin = now;
        start = t;
        syncAudio(t);
      } else {
        stop();
        seek(S.doc.duration);
        return;
      }
    }
    if (sound && !sound.paused && Math.abs(sound.currentTime - t) > 0.12) syncAudio(t);
    const f = Math.floor(t * speed());
    if (f !== last) {
      S.time = f / speed();
      refreshFrame();
      last = f;
    }
    animation = requestAnimationFrame(tick);
  }
  function syncAudio(t) {
    if (!sound || !Number.isFinite(sound.duration) || t >= sound.duration) return;
    sound.currentTime = t;
    sound.play().catch((err) => {
      if (err.name !== 'AbortError') toast('Cannot play this audio');
    });
  }
  function play() {
    if (S.playing) {
      stop();
      return;
    }
    if (S.time >= S.doc.duration) S.time = 0;
    S.playing = true;
    origin = performance.now();
    start = S.time;
    last = -1;
    $('[data-act="play"]').innerHTML = icon('pause');
    syncAudio(start);
    animation = requestAnimationFrame(tick);
  }
  function halt() {
    if (!S.playing) return;
    S.playing = false;
    cancelAnimationFrame(animation);
    sound?.pause();
    $('[data-act="play"]').innerHTML = icon('play');
    refreshFrame();
  }
  function adjacent(dir) {
    let list = entriesForSelection();
    if (!list.length) list = S.doc.layers.flatMap((l) => entries(l));
    const times = list.map((a) => a.k.t).filter((t) => dir * (t - S.time) > 1e-6);
    seek(times.length ? times.reduce((a, b) => (dir * (a - b) < 0 ? a : b)) : dir === 1 ? S.doc.duration : 0, true);
  }
  function entriesForSelection() {
    return selected().flatMap((l) => entries(l));
  }
  function resize(v) {
    const before = toX(S.time) - track.scrollLeft;
    S.tZoom = 2 ** clamp(+v, 0, 6);
    $('#tz').value = Math.log2(S.tZoom);
    render();
    track.scrollLeft = toX(S.time) - before;
  }
  $('#tz').oninput = (e) => resize(e.target.value);
  function marker(m = { time: S.time, name: 'Marker ' + (S.doc.markers.length + 1) }) {
    const exists = S.doc.markers.includes(m);
    modal(
      'Timeline marker',
      field('name', 'Name', m.name, 'text', 'maxlength="80"') +
        field('time', 'Seconds', m.time, 'number', 'step="any" min="0" max="' + S.doc.duration + '"'),
      (data) => {
        edit(() => {
          if (!exists) S.doc.markers.push(m);
          m.time = snapTime(+data.time);
          m.name = data.name;
          S.doc.markers.sort((a, b) => a.time - b.time);
        });
      },
      exists ? 'Update' : 'Add marker',
      exists ? '<button type="button" data-act="removeMarker">' + tr('Remove') + '</button>' : ''
    );
    controls.removeMarker = () => {
      edit(() => (S.doc.markers = S.doc.markers.filter((a) => a !== m)));
      controls.cancel();
    };
    $('dialog input').select();
  }
  // History retains the user's File object and compact peaks. Decode only on import.
  function setAudio(asset) {
    ++ticket;
    if (audio === asset) return;
    clearAudio();
    if (!asset) return;
    audio = asset;
    sound = new Audio(URL.createObjectURL(asset.file));
    sound.name = asset.file.name;
    sound.onloadedmetadata = () => {
      if ($('#wave')) paintWave();
    };
    wave = asset.wave;
    Beats.use(asset.estimate);
  }
  function clearAudio() {
    ++ticket;
    audio = null;
    if (sound) {
      sound.pause();
      URL.revokeObjectURL(sound.src);
    }
    sound = null;
    wave = [];
    Beats.load(null);
  }
  function paintWave() {
    const c = $('#wave'),
      g = c.getContext('2d');
    c.width = Math.min(8192, Math.round(px * S.doc.duration));
    c.height = 28;
    g.fillStyle = '#7ac4bd';
    const n = Math.min(c.width, Math.ceil((sound.duration / S.doc.duration) * c.width));
    for (let i = 0; i < n; i++) {
      const a = wave[Math.floor((((i / c.width) * S.doc.duration) / sound.duration) * wave.length)] || 0.04;
      g.fillRect(i, 14 - a * 14, 1, Math.max(1, a * 28));
    }
  }
  $('#sound').onchange = async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    stop();
    const pending = ++ticket,
      peaks = [];
    try {
      const audioCtx = new AudioContext();
      const buffer = await audioCtx.decodeAudioData(await file.arrayBuffer()).finally(() => audioCtx.close());
      if (ticket !== pending) return;
      const ch = buffer.getChannelData(0),
        step = Math.ceil(ch.length / 4096);
      for (let i = 0; i < ch.length; i += step) {
        let peak = 0;
        for (let j = i; j < Math.min(i + step, ch.length); j += 4) peak = Math.max(peak, Math.abs(ch[j]));
        peaks.push(peak);
      }
      const estimate = Beats.analyse(buffer);
      edit(() => {
        setAudio({ file, wave: peaks, estimate });
        S.doc.audioPath = 'assets/audio/' + file.name;
        if (estimate && !S.doc.beats) S.doc.beats = estimate;
      });
      toast(estimate ? tr('Estimated {0} BPM · adjust in Beat tools', estimate.bpm) : 'Audio linked locally');
    } catch (err) {
      if (ticket === pending) {
        toast('Choose a supported audio file');
      }
    }
  };
  Object.assign(controls, {
    play,
    first: () => seek(0),
    last: () => seek(S.doc.duration),
    prev: () => adjacent(-1),
    next: () => adjacent(1),
    zoomOut: () => resize(Math.log2(S.tZoom) - 0.5),
    zoomIn: () => resize(Math.log2(S.tZoom) + 0.5),
    marker: () => marker(),
    autokey: () => {
      S.auto = !S.auto;
      render();
      toast(S.auto ? 'Auto key on · animated edits create keys' : 'Auto key off · existing tracks stay animated');
    },
    loop: () => {
      S.loop = !S.loop;
      render();
    },
    audio: () => $('#sound').click(),
    detach: () =>
      edit(() => {
        clearAudio();
        S.doc.audioPath = '';
      }),
    collapse: () => {
      S.expanded.clear();
      render();
    },
  });
  track.ondblclick = (e) => {
    const m = e.target.closest('[data-marker]');
    if (m) marker(S.doc.markers[+m.dataset.marker]);
  };
  track.onpointerdown = (e) => {
    if (e.button !== 0) return;
    const row = e.target.closest('[data-track]'),
      l = row && L(row.dataset.track),
      p = row?.dataset.prop;
    if (e.target.closest('[data-expand]')) {
      if (S.expanded.has(l.id)) S.expanded.delete(l.id);
      else S.expanded.add(l.id);
      render();
      return;
    }
    if (e.target.closest('.laneTitle')) {
      if (l) select(toggle(l.id, e.shiftKey));
      return;
    }
    e.preventDefault();
    stop();
    const mark = e.target.closest('[data-marker]'),
      k = e.target.closest('[data-t]');
    if (mark) {
      const m = S.doc.markers[+mark.dataset.marker];
      seek(m.time, true);
      let moved = false;
      drag(
        e,
        (d, ev) => {
          if (!moved && Math.abs(d.x) < 3) return;
          if (!moved) {
            moved = true;
            begin();
          }
          m.time = snapTime(Beats.magnet(toSec(ev)));
          mark.style.left = toX(m.time) + 'px';
          seek(m.time, true);
        },
        () => {
          if (moved) commit();
        }
      );
    } else if (k) {
      const t = +k.dataset.t;
      const entriesHere = entries(l, p).filter((a) => a.k.t === t);
      if (!e.shiftKey && !S.keys.some((a) => entriesHere.some((b) => a.k === b.k))) S.keys = [];
      for (const a of entriesHere) {
        const idx = S.keys.findIndex((b) => a.k === b.k);
        if (idx < 0) S.keys.push(a);
        else if (e.shiftKey) S.keys.splice(idx, 1);
      }
      S.sel = [l.id];
      S.showBox = true;
      S.panel = 'properties';
      S.time = t;
      refresh();
      const initial = S.keys.filter((a) => !frozen(a.l)).map((a) => ({ ...a, time: a.k.t }));
      let moving = false;
      drag(
        e,
        (d) => {
          if (!initial.length || (!moving && Math.abs(d.x) < 3)) return;
          if (!moving) {
            begin();
            moving = true;
          }
          const dt = clamp(
            snapTime(Beats.magnet(t + d.x / px)) - t,
            -Math.min(...initial.map((a) => a.time)),
            S.doc.duration - Math.max(...initial.map((a) => a.time))
          );
          for (const a of initial) a.k.t = clamp(a.time + dt, 0, S.doc.duration);
          S.time = clamp(t + dt, 0, S.doc.duration);
          for (const a of initial) a.l.keys[a.p].sort((a, b) => a.t - b.t);
          render();
          refreshFrame();
        },
        () => {
          if (!moving) return;
          for (const { l, p, k } of initial) l.keys[p] = l.keys[p].filter((b) => b === k || Math.abs(b.t - k.t) > 1e-6);
          commit();
        }
      );
    } else if (l && e.target.closest('.range') && !frozen(l)) {
      const grip = e.target.closest('em'),
        side = grip?.matches(':first-child') ? 'start' : 'end';
      const init = grip ? [l] : S.tree.family(l);
      const times = init.map((a) => ({ l: a, s: a.start, e: a.end, entries: entries(a).map((b) => [b.k, b.k.t]) }));
      let moved = false;
      const clickT = Beats.magnet(toSec(e));
      drag(
        e,
        (d) => {
          if (!moved && Math.abs(d.x) < 3) return;
          if (!moved) {
            begin();
            moved = true;
            S.sel = [l.id];
            S.keys = [];
          }
          let dt = Math.round((d.x / px) * speed()) / speed();
          const minGap = Math.min(1 / speed(), S.doc.duration);
          if (grip)
            l[side] =
              side === 'start'
                ? clamp(times[0].s + dt, 0, l.end - minGap)
                : clamp(times[0].e + dt, l.start + minGap, S.doc.duration);
          else {
            dt = clamp(dt, -times[0].s, S.doc.duration - times[0].e);
            for (const a of times) {
              a.l.start = clamp(a.s + dt, 0, S.doc.duration);
              a.l.end = clamp(a.e + dt, 0, S.doc.duration);
              for (const [k, t] of a.entries) k.t = clamp(t + dt, 0, S.doc.duration);
            }
          }
          render();
          refreshFrame();
        },
        () => {
          if (moved) {
            dedupe(init);
            commit();
          } else {
            S.time = snapTime(clickT);
            select(toggle(l.id, e.shiftKey));
          }
        }
      );
    } else {
      S.keys = [];
      seek(Beats.magnet(toSec(e)));
      Inspector.render();
      drag(
        e,
        (_, ev) => seek(Beats.magnet(toSec(ev))),
        () => render()
      );
    }
  };
  track.onwheel = (e) => {
    if (e.ctrlKey) {
      e.preventDefault();
      resize(Math.log2(S.tZoom) - e.deltaY * 0.004);
    }
  };
  new ResizeObserver(() => render()).observe(track);
  return { render, frame, halt, entries, clearAudio, fmt, audio: () => audio, setAudio };
})();
function stop() {
  Timeline.halt();
}
function seek(t, exact = false) {
  stop();
  S.time = exact ? clamp(t, 0, S.doc.duration) : snapTime(t);
  refreshFrame();
  const x = $('#playhead').offsetLeft,
    el = $('#tracks');
  if (x - el.scrollLeft > el.clientWidth - 7 || x - el.scrollLeft < parseInt(el.style.getPropertyValue('--rowhead')))
    el.scrollLeft = x - el.clientWidth * 0.55;
}
