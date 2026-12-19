'use strict';
// Derive a steady beat grid from transient energy. The source audio never enters a project file.
const Beats = (() => {
  let detected = null;
  const defaults = { bpm: 120, offset: 0, division: 1, snap: true };
  function analyse(buffer) {
    const rate = 100,
      hop = Math.max(1, Math.round(buffer.sampleRate / rate));
    const n = Math.floor(Math.min(buffer.length, buffer.sampleRate * 180) / hop);
    if (n < 180) return null;
    const input = buffer.getChannelData(0),
      pulses = new Float32Array(n);
    let prev = 0,
      total = 0;
    for (let i = 0; i < n; i++) {
      let power = 0;
      for (let j = i * hop; j < (i + 1) * hop; j += 3) power += input[j] * input[j];
      const amp = Math.sqrt(power);
      pulses[i] = Math.max(0, amp - prev);
      total += pulses[i];
      prev = 0.7 * amp + 0.3 * prev;
    }
    if (total < 0.001) return null;
    const correlation = (lag) => {
      let sum = 0;
      for (let i = lag; i < n; i++) sum += pulses[i] * pulses[i - lag];
      return sum;
    };
    let lag = 50,
      best = 0;
    for (let i = 31; i <= 90; i++) {
      const score = correlation(i) + 0.5 * correlation(2 * i) + 0.25 * correlation(3 * i);
      if (score > best) {
        best = score;
        lag = i;
      }
    }
    if (!best) return null;
    // Refine the tempo against peaks several beats apart to limit drift near the end.
    const span = Math.min(16, Math.floor(n / (2 * lag)));
    let peak = lag * span,
      max = 0;
    for (let i = lag * span - Math.floor(span / 2); i <= lag * span + Math.floor(span / 2); i++) {
      const score = correlation(i);
      if (score > max) {
        max = score;
        peak = i;
      }
    }
    const period = peak / span;
    let phase = 0,
      weight = 0;
    for (let i = 0; i < period; i++) {
      let mass = 0;
      for (let j = i; j < n; j += period) mass += pulses[Math.round(j)] || 0;
      if (mass > weight) {
        weight = mass;
        phase = i;
      }
    }
    return {
      ...defaults,
      bpm: Math.round((600 * buffer.sampleRate) / (period * hop)) / 10,
      offset: round((phase * hop) / buffer.sampleRate),
    };
  }
  const step = (b) => 60 / b.bpm / b.division;
  function nearest(t, b = S.doc.beats) {
    const period = step(b);
    return b.offset + Math.round((t - b.offset) / period) * period;
  }
  function magnet(t) {
    const b = S.doc.beats;
    if (!b?.snap) return t;
    const hit = nearest(t, b);
    return Math.abs(t - hit) <= Math.min(step(b) * 0.27, 0.085) ? hit : t;
  }
  function grid(b, lo = 0, hi = S.doc.duration) {
    const times = [],
      delta = step(b);
    for (let t = b.offset + Math.ceil((lo - b.offset) / delta) * delta; t <= hi + 1e-6; t += delta)
      times.push(snapTime(t));
    return [...new Set(times)];
  }
  function open() {
    stop();
    const b = S.doc.beats || detected || defaults;
    const d = modal(
      'Beat tools',
      '<p>' +
        esc(
          detected
            ? tr('Audio estimate · {0} BPM. Adjust the grid by ear or tap along.', detected.bpm)
            : tr('Set a tempo or attach audio to estimate the beat grid locally.')
        ) +
        '</p>' +
        '<div class="pair"><button type="button" id="tap">' +
        esc(tr('Tap tempo')) +
        '</button><button type="button" id="detect" ' +
        (detected ? '' : 'disabled') +
        '>' +
        esc(tr('Use estimate')) +
        '</button></div>' +
        field('bpm', 'BPM', b.bpm, 'number', 'min="20" max="320" step="any"') +
        field('offset', 'First beat (s)', b.offset, 'number', 'min="0" max="3600" step="any"') +
        '<label class="field"><span>' +
        esc(tr('Grid')) +
        '</span><select name="division">' +
        [0.25, 0.5, 1, 2, 3, 4]
          .map(
            (n) =>
              '<option value="' +
              n +
              '" ' +
              (n === b.division ? 'selected' : '') +
              '>' +
              esc(
                tr(
                  {
                    0.25: 'Every 4 beats',
                    0.5: 'Every 2 beats',
                    1: 'Every beat',
                    2: 'Half beats',
                    3: 'Triplets',
                    4: 'Quarter beats',
                  }[n]
                )
              ) +
              '</option>'
          )
          .join('') +
        '</select></label>' +
        '<label class="check"><input name="snap" type="checkbox" ' +
        (b.snap ? 'checked' : '') +
        '> ' +
        esc(tr('Snap scrubbing and key drags near beats')) +
        '</label>' +
        '<label class="field"><span>' +
        esc(tr('Apply')) +
        '</span><select name="mode"><option value="grid">' +
        esc(tr('Show grid')) +
        '</option><option value="keys">' +
        esc(tr('Quantize selected keys')) +
        '</option><option value="pulse">' +
        esc(tr('Pulse selected layers')) +
        '</option></select></label>' +
        field('amount', 'Pulse (%)', 15, 'number', 'min="1" max="150"') +
        '<p>' +
        esc(
          tr(
            'Pulse adds scale keys from the playhead to the layer’s end. Quantize moves highlighted diamonds to the nearest grid lines.'
          )
        ) +
        '</p>',
      (v) => {
        const b = { bpm: +v.bpm, offset: +v.offset, division: +v.division, snap: !!v.snap };
        if (v.mode === 'pulse' && !editable().length) throw Error('Select an unlocked layer to pulse');
        if (v.mode === 'keys' && !S.keys.length) throw Error('Select keyframes in the timeline first');
        if (v.mode === 'pulse' && grid(b, S.time).length * editable().length > 5000)
          throw Error('Shorten the pulse or use a wider grid');
        edit(() => {
          S.doc.beats = b;
          if (v.mode === 'keys') {
            const moving = S.keys.filter((a) => !frozen(a.l));
            for (const a of moving) removeKey(a);
            S.keys = moving.map(({ l, p, k }) => ({ l, p, k: put(l, p, snapTime(nearest(k.t, b)), k.v, k.e) }));
          } else if (v.mode === 'pulse')
            for (const l of editable()) {
              for (const p of ['sx', 'sy']) {
                const beats = grid(b, Math.max(l.start, S.time), l.end);
                const keys = beats.flatMap((t) => {
                  const a = snapTime(Math.max(t - Math.min(step(b) * 0.25, 0.09), l.start)),
                    z = snapTime(Math.min(t + step(b) * 0.45, l.end));
                  return [
                    [a, value(l, p, a)],
                    [t, value(l, p, t) * (1 + v.amount / 100)],
                    [z, value(l, p, z)],
                  ];
                });
                for (const [t, v] of keys) put(l, p, t, round(v), 'smooth');
              }
            }
        });
      },
      'Apply',
      S.doc.beats ? '<button data-act="clearGrid" type="button">' + esc(tr('Clear grid')) + '</button>' : ''
    );
    const f = d.querySelector('form').elements;
    let taps = [];
    $('#tap').onclick = () => {
      const t = performance.now();
      if (t - taps.at(-1) > 3000) taps = [];
      taps.push(t);
      if (taps.length > 8) taps.shift();
      if (taps.length > 1) f.bpm.value = clamp(Math.round((60000 * (taps.length - 1)) / (t - taps[0])), 20, 320);
      $('#tap').textContent = tr('Tap · {0}', taps.length);
    };
    $('#detect').onclick = () => {
      f.bpm.value = detected.bpm;
      f.offset.value = detected.offset;
    };
    controls.clearGrid = () => {
      edit(() => delete S.doc.beats);
      controls.cancel();
    };
  }
  controls.beat = open;
  return {
    magnet,
    step,
    analyse,
    load: (buffer) => (detected = buffer ? analyse(buffer) : null),
    use: (estimate) => (detected = estimate),
  };
})();
