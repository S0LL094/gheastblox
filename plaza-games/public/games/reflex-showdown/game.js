Plaza.game({
  slug: 'reflex-showdown', title: 'Reflex Showdown', min: 2, max: 8,
  start(room, stage) {
    const h = Plaza.h, ROUNDS = 5;
    const scores = {};
    room.players.forEach((p) => (scores[p.id] = 0));
    const status = h('div', { class: 'pz-status', text: 'Get ready…' });
    const pad = h('button', { class: 'rx-pad idle', text: '…', 'aria-live': 'polite' });
    const times = h('div', { class: 'rx-times' });
    const board = h('div');
    stage.append(status, h('div', { class: 'rx-wrap' }, h('div', { class: 'pz-center' }, pad, times), board));
    let phase = 'idle', round = 0, greenAt = 0, reported = false, best = Infinity;
    const renderBoard = () => board.replaceChildren(room.scoreboard(scores));
    renderBoard();

    const set = (cls, label) => { pad.className = `rx-pad ${cls}`; pad.textContent = label; };
    function report(msg) { if (reported) return; reported = true; room.toHost('rt', { n: round, ...msg }); }
    pad.addEventListener('pointerdown', () => {
      if (phase === 'wait') { phase = 'early'; set('idle', 'Too early!'); report({ early: true }); }
      else if (phase === 'go') {
        const ms = Math.round(performance.now() - greenAt);
        phase = 'done'; set('idle', `${ms} ms`); best = Math.min(best, ms); report({ ms });
      }
    });
    room.listen(window, 'keydown', (e) => { if (e.key === ' ') { e.preventDefault(); pad.dispatchEvent(new Event('pointerdown')); } });

    room.on('arm', (m) => {
      round = m.n; reported = false; phase = 'wait'; times.textContent = '';
      status.textContent = `Round ${m.n} of ${ROUNDS}`; set('wait', 'Wait for green…');
      room.after(m.delay, () => { if (phase === 'wait') { phase = 'go'; greenAt = performance.now(); set('go', 'CLICK!'); } });
    });
    room.on('res', (m) => {
      if (phase === 'go' || phase === 'wait') { phase = 'done'; set('idle', 'Too slow'); }
      Object.assign(scores, m.scores); renderBoard();
      status.textContent = m.winner ? `${room.byId(m.winner).name} wins round ${m.n}` : `No winner in round ${m.n}`;
      times.textContent = room.players.map((p) => `${p.name}: ${m.times[p.id] === 'early' ? 'too early' : m.times[p.id] ? m.times[p.id] + ' ms' : 'no click'}`).join('\n');
      if (m.n === ROUNDS && Number.isFinite(best)) room.score(best);
    });

    if (room.isHost) {
      let n = 0, got = {}, timer = null, open = false;
      function arm() {
        if (n >= ROUNDS) {
          const top = Math.max(...Object.values(scores)), winners = room.players.filter((p) => scores[p.id] === top).map((p) => p.name);
          return room.after(1200, () => room.end(`${winners.join(' & ')} won with ${top} round${top === 1 ? '' : 's'}.`));
        }
        n++; got = {}; open = true;
        const delay = 1500 + Math.random() * 3500;
        room.all('arm', { n, delay: Math.round(delay) });
        timer = room.after(delay + 3500, finish);
      }
      function finish() {
        if (!open) return;
        open = false; clearTimeout(timer);
        const valid = Object.entries(got).filter(([, v]) => typeof v === 'number').sort((a, b) => a[1] - b[1]);
        const winner = valid.length ? valid[0][0] : null;
        if (winner) scores[winner]++;
        const t = {};
        room.players.forEach((p) => (t[p.id] = got[p.id] ?? null));
        room.all('res', { n, winner, times: t, scores });
        room.after(3000, arm);
      }
      room.on('rt', (m, from) => {
        if (!open || !m || m.n !== n || got[from.id] !== undefined) return;
        got[from.id] = m.early ? 'early' : Number.isFinite(m.ms) && m.ms > 80 ? Math.round(m.ms) : 'early';
        if (Object.keys(got).length === room.players.length) finish();
      });
      room.after(1500, arm);
    }
  },
});
