Plaza.game({
  slug: 'reversi', title: 'Reversi', min: 2, max: 2,
  start(room, stage) {
    const h = Plaza.h, N = 8, DIRS = [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]];
    const b = Array.from({ length: N }, () => Array(N).fill(-1));
    b[3][3] = 1; b[3][4] = 0; b[4][3] = 0; b[4][4] = 1;
    let turn = 0, over = false, last = null;
    const status = h('div', { class: 'pz-status' });
    const score = h('div', { class: 'pz-muted' });
    const grid = h('div', { class: 'rv' });
    const cells = [];
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
      const cell = h('button', { class: 'rv-cell', 'aria-label': `Row ${r + 1}, column ${c + 1}`, onclick: () => mine(r, c) });
      cells.push(cell); grid.append(cell);
    }
    stage.append(status, grid, score);

    function flips(r, c, who) {
      if (b[r][c] >= 0) return [];
      const out = [];
      for (const [dr, dc] of DIRS) {
        const line = [];
        let rr = r + dr, cc = c + dc;
        while (rr >= 0 && rr < N && cc >= 0 && cc < N && b[rr][cc] === 1 - who) { line.push([rr, cc]); rr += dr; cc += dc; }
        if (line.length && rr >= 0 && rr < N && cc >= 0 && cc < N && b[rr][cc] === who) out.push(...line);
      }
      return out;
    }
    const moves = (who) => { const m = []; for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) if (flips(r, c, who).length) m.push([r, c]); return m; };
    const count = (who) => b.flat().filter((v) => v === who).length;
    const discName = (i) => (i === 0 ? 'black' : 'white');

    function render() {
      const valid = !over && turn === room.me.index ? new Set(moves(turn).map(([r, c]) => r * N + c)) : new Set();
      cells.forEach((cell, i) => {
        const r = (i / N) | 0, c = i % N, v = b[r][c];
        cell.replaceChildren(v >= 0 ? h('div', { class: 'rv-disc', style: { background: v === 0 ? '#16181c' : '#f4f4f4' } }) : valid.has(i) ? h('div', { class: 'rv-hint' }) : null);
        cell.disabled = !valid.has(i);
        cell.classList.toggle('rv-last', Boolean(last && last[0] === r && last[1] === c));
      });
      score.textContent = `Black ${count(0)} · White ${count(1)}`;
      if (!over) status.textContent = turn === room.me.index ? `Your turn (${discName(turn)})` : `${room.players[turn].name}'s turn (${discName(turn)})`;
    }
    function finish() {
      over = true;
      const a = count(0), w = count(1);
      const text = a === w ? `Draw, ${a} each.` : `${room.players[a > w ? 0 : 1].name} wins ${Math.max(a, w)} to ${Math.min(a, w)}.`;
      status.textContent = text; render();
      room.after(2200, () => room.end(text));
    }
    function apply(r, c, who) {
      const f = flips(r, c, who);
      if (!f.length) return false;
      b[r][c] = who; f.forEach(([rr, cc]) => (b[rr][cc] = who)); last = [r, c];
      const next = 1 - who;
      if (moves(next).length) turn = next;
      else if (moves(who).length) { turn = who; status.textContent = `${room.players[next].name} has no move and passes.`; }
      else return finish(), true;
      render();
      return true;
    }
    function mine(r, c) { if (!over && turn === room.me.index && apply(r, c, turn)) room.send('move', [r, c]); }
    room.on('move', ([r, c], from) => { if (!over && from.index === turn && Number.isInteger(r) && Number.isInteger(c) && r >= 0 && r < N && c >= 0 && c < N) apply(r, c, turn); });
    render();
  },
});
