Plaza.game({
  slug: 'rock-paper-scissors', title: 'Rock Paper Scissors Arena', min: 2, max: 8,
  start(room, stage) {
    const h = Plaza.h, ROUNDS = 5, HANDS = ['✊', '✋', '✌️']; // 0 rock, 1 paper, 2 scissors
    const scores = {};
    room.players.forEach((p) => (scores[p.id] = 0));
    const status = h('div', { class: 'pz-status', text: 'Get ready…' });
    const reveal = h('div', { class: 'rps-reveal' });
    const board = h('div');
    const btns = HANDS.map((x, i) => h('button', { class: 'rps-btn', disabled: true, 'aria-label': ['Rock', 'Paper', 'Scissors'][i], onclick: () => pick(i) }, x));
    stage.append(status, h('div', { class: 'rps-wrap' }, h('div', { class: 'pz-center' }, h('div', { class: 'rps-hands' }, btns), reveal), board));
    const renderBoard = () => board.replaceChildren(room.scoreboard(scores));
    renderBoard();
    let picked = false;
    function pick(i) {
      if (picked) return;
      picked = true; btns.forEach((b, k) => { b.disabled = true; b.classList.toggle('sel', k === i); });
      status.textContent = 'Locked in. Waiting for the others…';
      room.toHost('pick', i);
    }
    room.on('round', (m) => {
      picked = false; reveal.replaceChildren(); btns.forEach((b) => { b.disabled = false; b.classList.remove('sel'); });
      status.textContent = `Round ${m.n} of ${ROUNDS}: choose your hand`;
    });
    room.on('reveal', (m) => {
      btns.forEach((b) => (b.disabled = true));
      Object.assign(scores, m.scores); renderBoard();
      reveal.replaceChildren(...room.players.map((p) => h('div', { class: 'rps-r' }, h('b', { text: m.picks[p.id] === undefined ? '💤' : HANDS[m.picks[p.id]] }), p.name)));
      status.textContent = m.won.length ? `Round ${m.n}: ${m.won.map((id) => room.byId(id).name).join(' & ')} scored` : `Round ${m.n}: nobody scored`;
      if (m.n === ROUNDS) room.score(scores[room.me.id]);
    });

    if (room.isHost) {
      let n = 0, picks = {}, open = false, timer = null;
      function start() {
        if (n >= ROUNDS) {
          const top = Math.max(...Object.values(scores)), w = room.players.filter((p) => scores[p.id] === top).map((p) => p.name);
          return room.after(1500, () => room.end(`${w.join(' & ')} won with ${top} point${top === 1 ? '' : 's'}.`));
        }
        n++; picks = {}; open = true;
        room.all('round', { n });
        timer = room.after(12000, resolve);
      }
      function resolve() {
        if (!open) return;
        open = false; clearTimeout(timer);
        const won = [];
        room.players.forEach((p) => {
          if (picks[p.id] === undefined) return;
          let pts = 0;
          room.players.forEach((q) => { if (q !== p && picks[q.id] !== undefined && (picks[p.id] - picks[q.id] + 3) % 3 === 1) pts++; });
          if (pts) { scores[p.id] += pts; won.push(p.id); }
        });
        room.all('reveal', { n, picks, scores, won });
        room.after(3200, start);
      }
      room.on('pick', (i, from) => {
        if (!open || ![0, 1, 2].includes(i) || picks[from.id] !== undefined) return;
        picks[from.id] = i;
        if (Object.keys(picks).length === room.players.length) resolve();
      });
      room.after(1500, start);
    }
  },
});
