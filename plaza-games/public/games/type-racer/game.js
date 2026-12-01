Plaza.game({
  slug: 'type-racer', title: 'Type Racer', min: 2, max: 8,
  start(room, stage) {
    const h = Plaza.h;
    const TEXTS = [
      'The quick brown fox jumps over the lazy dog while the sun sets slowly behind the distant mountains.',
      'Every great journey begins with a single step, but it is the steady pace that carries you to the end.',
      'A calm sea never made a skilled sailor, so welcome the wind and learn to read the waves ahead of you.',
      'Bright ideas often arrive when we are walking, washing dishes, or staring out of a rainy window.',
      'Practice does not make perfect, but it makes progress, and progress is worth celebrating every day.',
      'The library was silent except for the soft turning of pages and the faint ticking of an old clock.',
      'Small habits repeated daily build bigger results than grand plans that are abandoned by the weekend.',
      'Pack a map, a flashlight, and plenty of snacks, because the best trails are rarely the shortest ones.',
    ];
    const text = TEXTS[Math.floor(room.makeRng(3)() * TEXTS.length)];
    const results = {}, progress = {};
    room.players.forEach((p) => (progress[p.id] = 0));

    const status = h('div', { class: 'pz-status', text: 'Get ready…' });
    const box = h('div', { class: 'tr-text' });
    const input = h('input', { class: 'pz-input tr-in', disabled: true, autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', 'aria-label': 'Type the sentence here' });
    const lanes = h('div', { class: 'tr-lanes' });
    stage.append(status, box, input, lanes);
    let t0 = 0, finished = false;

    function renderText(typed) {
      let k = 0;
      while (k < typed.length && typed[k] === text[k]) k++;
      box.replaceChildren(...[
        h('span', { class: 'tr-ok', text: text.slice(0, k) }),
        typed.length > k && h('span', { class: 'tr-bad', text: text.slice(k, typed.length) }),
        h('span', { class: 'tr-cur', text: text[typed.length] || '' }),
        text.slice(typed.length + 1),
      ].filter(Boolean));
    }
    function renderLanes() {
      lanes.replaceChildren(...room.players.map((p) =>
        h('div', { class: 'tr-lane' }, h('span', { text: p.name }), h('div', { class: 'tr-track' }, h('i', { style: { width: `${Math.round((results[p.id] ? 1 : progress[p.id]) * 100)}%`, background: p.color } })),
          h('b', { text: results[p.id] ? `${results[p.id].wpm} wpm` : '' }))));
    }
    renderText(''); renderLanes();

    let countdown = 3;
    status.textContent = `Starting in ${countdown}…`;
    room.every(1000, function tick() {
      if (countdown > 0) {
        countdown--;
        if (countdown === 0) { status.textContent = 'Go!'; input.disabled = false; input.focus(); t0 = performance.now(); }
        else status.textContent = `Starting in ${countdown}…`;
      }
    });
    input.addEventListener('paste', (e) => e.preventDefault());
    input.addEventListener('input', () => {
      if (finished) return;
      const typed = input.value;
      renderText(typed);
      if (typed === text) {
        finished = true; input.disabled = true;
        const ms = performance.now() - t0, wpm = Math.round(text.split(' ').length / (ms / 60000));
        status.textContent = `Finished! ${wpm} wpm`;
        if (wpm <= 250) room.score(wpm); // ignore impossible speeds (pasted text)
        room.all('fin', { ms: Math.round(ms), wpm });
      }
    });
    room.every(250, () => {
      if (finished || !t0) return;
      let k = 0; while (k < input.value.length && input.value[k] === text[k]) k++;
      room.send('p', k / text.length);
    });
    room.on('p', (v, from) => { if (from && Number.isFinite(v)) { progress[from.id] = Math.max(0, Math.min(1, v)); renderLanes(); } });
    room.on('fin', (m, from) => {
      if (!from || results[from.id]) return;
      results[from.id] = m; renderLanes();
      if (room.isHost && Object.keys(results).length === room.players.length) conclude();
    });
    function conclude() {
      const ranked = Object.entries(results).sort((a, b) => a[1].ms - b[1].ms);
      const lines = ranked.map(([id, r], i) => `${i + 1}. ${room.byId(id).name}: ${r.wpm} wpm`);
      room.after(1500, () => room.end(lines.join('\n') || 'Time is up.'));
    }
    if (room.isHost) room.after(100000, conclude);
  },
});
