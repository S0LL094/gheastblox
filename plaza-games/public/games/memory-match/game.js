Plaza.game({
  slug: 'memory-match', title: 'Memory Match', min: 2, max: 4,
  start(room, stage) {
    const h = Plaza.h, FACES = ['🍎', '🚀', '🐙', '🎸', '🌵', '🦊', '🍕', '⚽', '🔮', '🐢', '🍩', '🎲'];
    const rng = room.makeRng(1);
    const deck = [...FACES, ...FACES];
    for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
    const n = room.players.length, scores = {};
    room.players.forEach((p) => (scores[p.id] = 0));
    const up = new Set(), done = new Set();
    let turn = 0, first = null, pending = null, over = false;

    const status = h('div', { class: 'pz-status' });
    const grid = h('div', { class: 'mm' });
    const side = h('div');
    const cards = deck.map((_, i) => h('button', { class: 'mm-card', 'aria-label': `Card ${i + 1}`, onclick: () => click(i) }));
    grid.append(...cards);
    stage.append(status, h('div', { class: 'mm-wrap' }, grid, side));

    function render() {
      cards.forEach((c, i) => {
        c.textContent = up.has(i) || done.has(i) ? deck[i] : '';
        c.className = 'mm-card' + (done.has(i) ? ' done' : up.has(i) ? ' up' : '');
        c.disabled = over || done.has(i) || up.has(i);
      });
      side.replaceChildren(room.scoreboard(scores));
      if (!over) status.textContent = turn === room.me.index ? 'Your turn: flip two cards' : `${room.players[turn].name}'s turn`;
    }
    // A mismatch stays visible until the next player flips (or ~1s passes), so every screen agrees on whose move it is.
    function resolve() {
      if (!pending) return;
      pending.forEach((i) => up.delete(i));
      pending = null; first = null; turn = (turn + 1) % n;
      render();
    }
    function flip(i, who) {
      if (over || done.has(i) || up.has(i)) return;
      if (pending) resolve();
      if (who !== turn) return;
      up.add(i);
      if (first === null) first = i;
      else if (deck[first] === deck[i]) {
        done.add(first); done.add(i); up.delete(first); up.delete(i);
        scores[room.players[turn].id]++; first = null;
        if (done.size === deck.length) finish();
      } else {
        pending = [first, i];
        const mine = pending;
        room.after(1100, () => { if (pending === mine) resolve(); });
      }
      render();
    }
    function finish() {
      over = true;
      const top = Math.max(...Object.values(scores)), winners = room.players.filter((p) => scores[p.id] === top).map((p) => p.name);
      status.textContent = winners.length > 1 ? `Tie: ${winners.join(' & ')}` : `${winners[0]} wins!`;
      room.after(2000, () => room.end((winners.length > 1 ? `Tie between ${winners.join(' & ')}` : `${winners[0]} wins`) + ` with ${top} pairs.`));
    }
    function click(i) {
      const myTurn = pending ? (turn + 1) % n === room.me.index : turn === room.me.index;
      if (!myTurn || over || done.has(i) || up.has(i) || (pending === null && first !== null && up.size >= 2)) return;
      flip(i, room.me.index);
      room.send('flip', i);
    }
    room.on('flip', (i, from) => { if (Number.isInteger(i) && i >= 0 && i < deck.length) flip(i, from.index); });
    render();
  },
});
