// The source and preview share a private draft until Apply creates one history entry.
(() => {
  'use strict';
  const label = (text) => esc(tr(text));
  const layout = () => `
    <style>
      dialog:has(#codeView) {width:min(1160px,96vw);max-height:94dvh}
      dialog:has(#codeView) footer {margin-top:6px;flex-wrap:wrap}
      #codeView {--row:20px}
      #codeView .codeTools,#codeView .codeStatus,#codeView .codeRow {display:flex;align-items:center;gap:6px}
      #codeView .codeTools {margin-bottom:12px;flex-wrap:wrap}
      #codeView select {width:auto;max-width:min(320px,48vw);height:32px}
      #codeView .codeSearch {display:flex;align-items:center;flex:1;min-width:155px;max-width:330px;
        padding:0 9px;background:var(--well);border-radius:5px;color:var(--quiet)}
      #codeView .codeSearch:focus-within {outline:1px solid var(--accent)}
      #codeView .codeSearch input {border:0;background:none}
      #codeView .codeGrid {display:grid;grid-template-columns:minmax(0,1fr) minmax(280px,33%);gap:16px}
      #codeView .codeBox {display:grid;grid-template-columns:auto minmax(0,1fr);background:#111218;
        height:clamp(240px,57dvh,680px);border:1px solid var(--line);border-radius:7px;overflow:hidden}
      #codeView .codeBox:focus-within {border-color:var(--accent)}
      #codeView textarea,#codeView pre {font:13px/var(--row) var(--mono);tab-size:2;white-space:pre;
        margin:0;border:0;padding:12px;min-height:0;letter-spacing:normal}
      #codeView textarea {user-select:text;-webkit-user-select:text;color:#e2e1f8;background:none;resize:none;height:100%;border-radius:0;overflow:auto}
      #codeView textarea::selection {background:#644bb7;color:white}
      #codeView pre {overflow:hidden;text-align:right;background:#191a21;color:#8e91a5;padding-bottom:0}
      #codeView .codeAside {min-width:0;overflow:auto;height:clamp(240px,57dvh,680px);padding:4px 1px}
      #codeView canvas {display:block;width:100%;border-radius:6px;aspect-ratio:16/9;margin:10px 0}
      #codeView .codeRow {justify-content:space-between}
      #codeView output {font:12px var(--mono);color:var(--light)}
      #codeView input[type=range] {background:none;padding:0;accent-color:var(--accent);cursor:pointer}
      #codeView input[type=range]:focus-visible {outline:1px solid var(--accent)}
      #codeView .codeAside p {margin:10px 0;color:#bebfcd;line-height:1.55}
      #codeView .codeInfo {border-top:1px solid var(--line);padding-top:12px;overflow-wrap:anywhere}
      #codeView .codeStatus {margin-top:7px;font-size:12px;min-height:28px}
      #codeView [role=status] {color:#84d6c5;overflow-wrap:anywhere}
      #codeView [role=status].bad {color:#ff9d8e}
      #codeView [role=status].checking {color:var(--quiet)}
      #codeView .codePos {margin-left:auto;white-space:nowrap}
      @media (max-width:820px) {
        #codeView .codeGrid {grid-template-columns:minmax(0,1fr)}
        #codeView .codeAside {height:auto;display:grid;grid-template-columns:150px 1fr;gap:4px 12px}
        #codeView canvas {grid-row:1/4;margin:0}
        #codeView .codeInfo,#codeView .codeAside p {display:none}
        #codeView .codeBox {height:44dvh}
      }
    </style>
    <div id="codeView">
      <div class="codeTools">
        <select id="codeScope" aria-label="${label('Edit scope')}"></select>
        <button type="button" id="codeFormat">${label('Format')}</button>
        <button type="button" id="codeCopy">${label('Copy JSON')}</button>
        <div class="spacer"></div>
        <label class="codeSearch">
          <input id="codeFind" type="search" aria-label="${label('Find in JSON')}" placeholder="${label('Find in JSON')}   Ctrl F" spellcheck="false">
          <small id="codeCount" aria-live="polite"></small>
        </label>
        <button type="button" id="codeBack" aria-label="${label('Previous match')}" title="${label('Previous match')} · Shift Enter"></button>
        <button type="button" id="codeNext" aria-label="${label('Next match')}" title="${label('Next match')} · Enter"></button>
      </div>
      <div class="codeGrid">
        <div class="codeBox">
          <pre id="codeLines" aria-hidden="true"></pre>
          <textarea id="jsonCode" aria-label="${label('Editable JSON')}" aria-describedby="codeStatus" wrap="off"
            autocapitalize="off" autocomplete="off" spellcheck="false" autocorrect="off"></textarea>
        </div>
        <div class="codeAside">
          <div class="codeRow"><strong>${label('Preview')}</strong><output id="codeTime"></output></div>
          <canvas width="768" height="432" aria-label="${label('Preview of the last valid edit')}"></canvas>
          <input type="range" id="codeSeek" min="0" step="any" aria-label="${label('Preview time in seconds')}">
          <p>${label('Scrub here to check motion without moving the playhead.')}</p>
          <div class="codeInfo"><strong id="codeSummary"></strong><p id="codeHelp"></p></div>
          <p>${tr('Times are in seconds. Keyframes use {0} for time, {1} for value and {2} for easing.', '<b>t</b>', '<b>v</b>', '<b>e</b>')}</p>
          <p>${tr('Apply with {0} or cancel with {1}. Use {2} for the next match.', '<kbd>Ctrl Enter</kbd>', '<kbd>Esc</kbd>', '<kbd>F3</kbd>')}</p>
        </div>
      </div>
      <div class="codeStatus">
        <span id="codeStatus" role="status" aria-live="polite"></span>
        <button type="button" id="codeJump" hidden>${label('Show error')}</button>
        <output class="codePos"></output>
      </div>
    </div>`;

  // Selection edits replace records in place. A group can be edited without
  // serialising its descendants or changing their order in the source project.
  function merge(draft, ids, input) {
    const records = Array.isArray(input) ? input : [input];
    const byID = new Map(records.map((l) => [l?.id, l]));
    if (records.length !== ids.length || ids.some((id) => !byID.has(id)))
      throw Error('Keep the selected layer IDs. Switch to Project to add or remove layers.');
    return { ...draft, layers: draft.layers.map((l) => byID.get(l.id) ?? l) };
  }

  function commitDraft(doc) {
    const graph = DK.tree(doc);
    edit(() => {
      if (doc.audioPath !== S.doc.audioPath) Timeline.clearAudio();
      S.doc = doc;
      S.time = DK.clamp(S.time, 0, doc.duration);
      S.sel = S.sel.filter((id) => graph.layers.has(id));
      S.keys = S.keys.flatMap(({ l, p, k }) => {
        const next = graph.layers.get(l.id);
        const key = next?.keys[p]?.find((a) => a.t === k.t);
        return key ? [{ l: next, p, k: key }] : [];
      });
    });
  }

  controls.codeView = () => {
    stop();
    const initial = S.doc;
    const ids = selected().map((l) => l.id);
    let draft = initial,
      scope = ids.length ? 'selection' : 'project';
    let preview = draft,
      tree = S.tree,
      at = S.time;
    const dialog = modal(
      'Code view',
      layout(),
      () => {
        const candidate = check(true);
        if (!candidate) return false;
        commitDraft(candidate);
      },
      'Apply changes',
      '<button type="button" id="codeReset">' + label('Reset all edits') + '</button>'
    );
    const form = dialog.querySelector('form');
    const el = (q) => form.querySelector(q);
    const editor = el('#jsonCode'),
      picker = el('#codeScope'),
      find = el('#codeFind');
    const status = el('#codeStatus'),
      jump = el('#codeJump'),
      gutter = el('#codeLines');
    const seek = el('#codeSeek'),
      canvas = el('canvas'),
      ctx = canvas.getContext('2d');
    el('#codeBack').innerHTML = icon('up');
    el('#codeNext').innerHTML = icon('down');
    el('.codeSearch').insertAdjacentHTML('afterbegin', icon('search', 15));
    if (ids.length)
      picker.add(
        new Option(tr('Selection · {0}', ids.length === 1 ? current().name : tr('{0} layers', ids.length)), 'selection')
      );
    picker.add(new Option(tr('Project · all layers'), 'project'));
    picker.value = scope;

    let text = '',
      starts = [],
      timer,
      position = 0;
    const rowHeight = parseFloat(getComputedStyle(editor).lineHeight);
    const number = (n) => n.toLocaleString();
    function rowAt(offset) {
      let lo = 0,
        hi = starts.length;
      while (hi - lo > 1) {
        const mid = (hi + lo) >> 1;
        if (starts[mid] <= offset) lo = mid;
        else hi = mid;
      }
      return lo;
    }
    function location(offset) {
      const row = rowAt(offset);
      return tr('Ln {0}   Col {1}', number(row + 1), number(offset - starts[row] + 1));
    }
    function cursor() {
      const offset = editor.selectionDirection === 'backward' ? editor.selectionStart : editor.selectionEnd;
      el('.codePos').textContent = location(offset);
    }
    function numbers() {
      const top = Math.floor(editor.scrollTop / rowHeight);
      const count = Math.ceil(editor.clientHeight / rowHeight) + 2;
      const rows = [];
      for (let i = top; i < Math.min(top + count, starts.length); i++) rows.push(i + 1);
      gutter.style.width = String(starts.length).length + 4 + 'ch';
      gutter.style.paddingTop = 12 + rowHeight - (editor.scrollTop % rowHeight) + 'px';
      gutter.style.marginTop = -rowHeight + 'px';
      gutter.textContent = rows.join('\n');
    }
    function index() {
      text = editor.value;
      starts = [0];
      for (let i = text.indexOf('\n'); i !== -1; i = text.indexOf('\n', i + 1)) starts.push(i + 1);
      numbers();
      cursor();
    }
    function reveal(offset, size = 1) {
      editor.focus({ preventScroll: true });
      editor.setSelectionRange(offset, offset + size);
      editor.scrollTop = rowAt(offset) * rowHeight - editor.clientHeight * 0.4;
      editor.scrollLeft = Math.max(0, (offset - starts[rowAt(offset)]) * 7 - editor.clientWidth * 0.35);
      cursor();
    }

    let hits = [];
    function search() {
      hits = [];
      if (find.value) {
        // Match literals and retain original UTF-16 offsets for setSelectionRange.
        const escaped = find.value.replace(/[.*+?^$()|[\]\\]/g, '\\$&');
        for (const match of text.matchAll(new RegExp(escaped, 'gi'))) hits.push(match.index);
      }
      el('#codeCount').textContent = find.value ? number(hits.length) : '';
      el('#codeBack').disabled = el('#codeNext').disabled = !hits.length;
    }
    function match(back) {
      if (!hits.length) return;
      let n = back
        ? hits.findLastIndex((i) => i < editor.selectionStart)
        : hits.findIndex((i) => i >= editor.selectionEnd);
      if (n < 0) n = back ? hits.length - 1 : 0;
      reveal(hits[n], find.value.length);
      el('#codeCount').textContent = number(n + 1) + ' / ' + number(hits.length);
    }

    function draw() {
      at = DK.clamp(at, 0, preview.duration);
      seek.max = preview.duration;
      seek.value = at;
      el('#codeTime').textContent = tr('{0} s', at.toFixed(3));
      ctx.setTransform(canvas.width / 1920, 0, 0, canvas.height / 1080, 0, 0);
      ctx.fillStyle = preview.background;
      ctx.fillRect(0, 0, 1920, 1080);
      DK.draw(ctx, DK.frameTree(preview, tree, at), preview, at);
    }
    function errorAt(err) {
      const msg = err.message;
      const pos = /position (\d+)/i.exec(msg);
      if (pos) return Number(pos[1]);
      const lc = /line (\d+) column (\d+)/i.exec(msg);
      if (lc) return (starts[+lc[1] - 1] || 0) + Number(lc[2]) - 1;
      if (/end of JSON|end of data/i.test(msg)) return text.length;
      const name = / · (.+?) on (.+)$/.exec(msg);
      if (name) {
        const i = text.indexOf(JSON.stringify(name[2]));
        if (i >= 0) {
          // The validator reports layer names. Target the offending property
          // when present in a formatted layer, otherwise jump to its name.
          const field = name[1] === 'keyframes' ? 'keys' : name[1] === 'render style' ? 'look' : name[1];
          const j = text.indexOf(JSON.stringify(field), i + JSON.stringify(name[2]).length);
          const end = text.indexOf('"name":', i);
          if (j >= 0 && (end < 0 || j < end)) return j;
          return i;
        }
      }
      const section = {
        marker: 'markers',
        'beat grid': 'beats',
        'scene style': 'look',
        'parent, nested depth or cycle': 'parent',
        layer: 'layers',
      }[msg.split(' · ')[1]];
      if (section) {
        const i = text.indexOf(JSON.stringify(section));
        if (i >= 0) return i;
      }
      return editor.selectionStart;
    }
    function check(show = false) {
      clearTimeout(timer);
      try {
        const obj = JSON.parse(text);
        const next = DK.validate(scope === 'project' ? obj : merge(draft, ids, obj));
        preview = next;
        tree = DK.tree(next);
        draw();
        jump.hidden = true;
        editor.setAttribute('aria-invalid', 'false');
        status.className = '';
        status.textContent =
          tr('Valid JSON · {0} lines', number(starts.length)) +
          (initial.audioPath !== next.audioPath && Timeline.audio()
            ? ' · ' + tr('Applying will detach the current audio')
            : '');
        el('#codeSummary').textContent = tr(
          '{0} layers · {1} s · {2} fps',
          number(next.layers.length),
          next.duration,
          next.fps
        );
        return next;
      } catch (err) {
        position = DK.clamp(errorAt(err), 0, text.length);
        status.className = 'bad';
        const msg = err.message.replace(/\s+at position \d+.*$/, '');
        status.textContent = location(position) + ' · ' + tr(msg);
        jump.hidden = false;
        editor.setAttribute('aria-invalid', 'true');
        if (show) reveal(position);
        return null;
      }
    }
    function load() {
      const map = DK.tree(draft).layers;
      const layers = ids.map((id) => map.get(id));
      if (ids.length) picker.options[0].disabled = layers.some((l) => !l);
      const data = scope === 'project' ? draft : layers.length === 1 ? layers[0] : layers;
      el('#codeHelp').textContent = tr(
        scope === 'project'
          ? 'Edit layers, timing, markers and project settings together. Apply makes one undoable change.'
          : 'Only the selected layers appear here. Keep their IDs. Use Project to add, remove or reorder layers.'
      );
      editor.value = JSON.stringify(data, null, 2);
      editor.setSelectionRange(0, 0);
      editor.scrollTop = editor.scrollLeft = 0;
      index();
      search();
      check();
      editor.focus({ preventScroll: true });
    }
    editor.oninput = () => {
      index();
      search();
      clearTimeout(timer);
      status.className = 'checking';
      status.textContent = tr('Checking…');
      jump.hidden = true;
      timer = setTimeout(() => check(), 210);
    };
    editor.onscroll = numbers;
    editor.onkeyup = editor.onclick = editor.onselect = cursor;
    find.oninput = search;
    el('#codeBack').onclick = () => match(true);
    el('#codeNext').onclick = () => match(false);
    jump.onclick = () => reveal(position);
    picker.onchange = () => {
      const next = check(true);
      if (!next) {
        picker.value = scope;
        return;
      }
      if (picker.value === 'selection' && ids.some((id) => !tree.layers.has(id))) {
        picker.value = scope;
        toast('A selected layer was removed or renamed. Restore its ID to return to Selection.');
        return;
      }
      draft = next;
      scope = picker.value;
      load();
    };
    seek.oninput = () => {
      at = +seek.value;
      draw();
    };
    el('#codeReset').onclick = () => {
      draft = initial;
      at = S.time;
      load();
    };
    el('#codeFormat').onclick = () => {
      const next = check(true);
      if (!next) return;
      const line = rowAt(editor.selectionStart);
      draft = next;
      load();
      reveal(starts[Math.min(line, starts.length - 1)], 0);
    };
    el('#codeCopy').onclick = async () => {
      try {
        await navigator.clipboard.writeText(text);
        toast('JSON copied');
      } catch {
        editor.focus();
        editor.select();
        toast(document.execCommand('copy') ? 'JSON copied' : 'Press Ctrl C to copy the selection');
      }
    };
    form.onkeydown = (e) => {
      if (e.isComposing) return;
      const command = e.ctrlKey || e.metaKey;
      if (command && e.key === 'Enter') {
        e.preventDefault();
        form.requestSubmit();
      } else if (command && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        const selected = text.slice(editor.selectionStart, editor.selectionEnd);
        if (selected && selected.length <= 128 && !selected.includes('\n')) find.value = selected;
        search();
        find.focus();
        find.select();
      } else if (e.key === 'F3' || (e.key === 'Enter' && e.target === find)) {
        e.preventDefault();
        match(e.shiftKey);
      }
    };
    const observer = new ResizeObserver(numbers);
    observer.observe(editor);
    dialog.addEventListener(
      'close',
      () => {
        clearTimeout(timer);
        observer.disconnect();
        // Discard large text buffers and draft references when the modal closes.
        if (!dialog.open) form.remove();
      },
      { once: true }
    );
    load();
  };
})();
