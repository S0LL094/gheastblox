Plaza.game({
  slug: 'connect-four', title: 'Connect Four', min: 2, max: 2,
  start(room, stage) {
    const h = Plaza.h, W = 7, H = 6;
    const board = Array.from({ length: H }, () => Array(W).fill(-1));
    let turn = 0, over = false;
    const status = h('div', { class: 'pz-status' });
    const cols = [], cells = [];
    for (let c = 0; c < W; c++) {
      const col = h('button', { class: 'c4-col', 'aria-label': `Drop in column ${c + 1}`, onclick: () => play(c) });
      cells.push([]);
      for (let r = 0; r < H; r++) { const cell = h('div', { class: 'c4-cell' }); cells[c].push(cell); col.append(cell); }
      cols.push(col);
    }
    stage.append(status, h('div', { class: 'c4' }, cols));

    function render() {
      for (let c = 0; c < W; c++) {
        for (let r = 0; r < H; r++) cells[c][r].style.background = board[r][c] < 0 ? '' : room.players[board[r][c]].color;
        cols[c].disabled = over || turn !== room.me.index || board[0][c] >= 0;
      }
      if (!over) status.textContent = turn === room.me.index ? 'Your turn' : `${room.players[turn].name}'s turn`;
    }
    function wins(r, c, who) {
      return [[1, 0], [0, 1], [1, 1], [1, -1]].some(([dr, dc]) => {
        let n = 1;
        for (const s of [1, -1]) for (let k = 1; k < 4; k++) {
          const rr = r + dr * k * s, cc = c + dc * k * s;
          if (rr < 0 || rr >= H || cc < 0 || cc >= W || board[rr][cc] !== who) break;
          n++;
        }
        return n >= 4;
      });
    }
    function drop(c, who) {
      let r = H - 1;
      while (r >= 0 && board[r][c] >= 0) r--;
      if (r < 0) return false;
      board[r][c] = who;
      if (wins(r, c, who)) {
        over = true;
        status.textContent = `${room.players[who].name} wins!`;
        room.after(1800, () => room.end(`${room.players[who].name} wins!`));
      } else if (board[0].every((_, cc) => board[0][cc] >= 0)) {
        over = true;
        status.textContent = 'Draw!';
        room.after(1800, () => room.end('It is a draw.'));
      } else turn = 1 - turn;
      render();
      return true;
    }
    function play(c) {
      if (over || turn !== room.me.index) return;
      if (drop(c, room.me.index)) room.send('move', c);
    }
    room.on('move', (c, from) => { if (!over && from.index === turn && c >= 0 && c < W) drop(c, from.index); });
    render();
  },
});
