Plaza.game({
  slug: 'math-rush', title: 'Math Rush', min: 2, max: 8,
  start(room, stage) {
    const h = Plaza.h, TOTAL = 10, LIMIT = 12;
    const scores = {};
    room.players.forEach((p) => (scores[p.id] = 0));
    const status = h('div', { class: 'pz-status', text: 'Get ready…' });
    const q = h('div', { class: 'mr-q' });
    const bar = h('div', { class: 'mr-bar' }, h('i'));
    const input = h('input', { class: 'pz-input mr-in', type: 'number', inputmode: 'numeric', autocomplete: 'off', placeholder: '?', disabled: true, 'aria-label': 'Your answer' });
    const board = h('div');
    stage.append(status, h('div', { class: 'mr-wrap' }, h('div', { class: 'pz-center' }, q, bar, input), board));
    let current = null, lockUntil = 0;

    function renderBoard() { board.replaceChildren(room.scoreboard(scores)); }
    renderBoard();

    input.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || !current || input.value === '' || Date.now() < lockUntil) return;
      room.toHost('ans', { n: current.n, v: Number(input.value) });
      input.value = '';
    });
    room.on('q', (m) => {
      current = m; q.textContent = m.text; status.textContent = `Question ${m.n} of ${TOTAL}`;
      input.disabled = false; input.value = ''; input.focus();
      const fill = bar.firstChild; fill.style.transition = 'none'; fill.style.width = '100%';
      requestAnimationFrame(() => requestAnimationFrame(() => { fill.style.transition = `width ${LIMIT}s linear`; fill.style.width = '0%'; }));
    });
    room.on('res', (m) => {
      current = null; input.disabled = true; Object.assign(scores, m.scores); renderBoard();
      status.textContent = m.winner ? `${room.byId(m.winner).name} got it: ${m.text} = ${m.ans}` : `Time up! ${m.text} = ${m.ans}`;
      if (m.n === TOTAL) room.score(scores[room.me.id]);
    });
    room.on('wrong', () => { lockUntil = Date.now() + 1000; status.textContent = 'Not quite. Wait a second…'; });

    if (room.isHost) {
      let n = 0, open = null, timer = null;
      const rand = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
      function make(k) {
        const t = k < 4 ? 0 : k < 7 ? rand(1, 2) : rand(0, 3);
        if (t === 0) { const a = rand(10, 60), b = rand(10, 60); return { text: `${a} + ${b}`, ans: a + b }; }
        if (t === 1) { const a = rand(30, 99), b = rand(10, a - 1); return { text: `${a} − ${b}`, ans: a - b }; }
        if (t === 2) { const a = rand(3, 12), b = rand(3, 12); return { text: `${a} × ${b}`, ans: a * b }; }
        const a = rand(12, 40), b = rand(3, 9); return { text: `${a} × ${b}`, ans: a * b };
      }
      function next() {
        if (n >= TOTAL) {
          const top = Math.max(...Object.values(scores)), winners = room.players.filter((p) => scores[p.id] === top).map((p) => p.name);
          return room.after(1500, () => room.end(`${winners.join(' & ')} won with ${top} point${top === 1 ? '' : 's'}.`));
        }
        n++; open = { n, ...make(n) };
        room.all('q', { n, text: open.text });
        timer = room.after(LIMIT * 1000, () => close(null));
      }
      function close(winner) {
        if (!open) return;
        const done = open; open = null; clearTimeout(timer);
        if (winner) scores[winner]++;
        room.all('res', { n: done.n, winner, ans: done.ans, text: done.text, scores });
        room.after(1800, next);
      }
      room.on('ans', (m, from) => {
        if (!open || !m || m.n !== open.n) return;
        if (m.v === open.ans) close(from.id); else room.to(from.id, 'wrong', 1);
      });
      room.after(1500, next);
    }
  },
});
