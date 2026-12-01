Plaza.game({
  slug: 'gomoku', title: 'Gomoku', min: 2, max: 2,
  start(room, stage) {
    const h = Plaza.h, N = 15, S = 36, PAD = 22, SIZE = PAD * 2 + S * (N - 1);
    const board = Array.from({ length: N }, () => Array(N).fill(-1));
    let turn = 0, over = false, last = null;
    const status = h('div', { class: 'pz-status' });
    const cv = h('canvas', { width: SIZE, height: SIZE });
    cv.style.width = 'min(100%, 560px)'; cv.style.height = 'auto';
    stage.append(status, cv);
    const ctx = cv.getContext('2d');

    function draw() {
      ctx.clearRect(0, 0, SIZE, SIZE);
      ctx.strokeStyle = '#5b4217'; ctx.lineWidth = 1;
      for (let i = 0; i < N; i++) {
        ctx.beginPath(); ctx.moveTo(PAD, PAD + i * S); ctx.lineTo(SIZE - PAD, PAD + i * S); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(PAD + i * S, PAD); ctx.lineTo(PAD + i * S, SIZE - PAD); ctx.stroke();
      }
      for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) if (board[r][c] >= 0) {
        ctx.beginPath(); ctx.arc(PAD + c * S, PAD + r * S, S * 0.43, 0, 7);
        ctx.fillStyle = board[r][c] === 0 ? '#14161a' : '#f5f5f5'; ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,.4)'; ctx.stroke();
      }
      if (last) { ctx.beginPath(); ctx.arc(PAD + last[1] * S, PAD + last[0] * S, 5, 0, 7); ctx.fillStyle = '#ff5d7a'; ctx.fill(); }
      if (!over) status.textContent = turn === room.me.index ? `Your turn (${turn === 0 ? 'black' : 'white'})` : `${room.players[turn].name}'s turn`;
    }
    function wins(r, c, who) {
      return [[1, 0], [0, 1], [1, 1], [1, -1]].some(([dr, dc]) => {
        let n = 1;
        for (const s of [1, -1]) for (let k = 1; k < 5; k++) {
          const rr = r + dr * k * s, cc = c + dc * k * s;
          if (rr < 0 || rr >= N || cc < 0 || cc >= N || board[rr][cc] !== who) break;
          n++;
        }
        return n >= 5;
      });
    }
    function place(r, c, who) {
      if (board[r][c] >= 0) return false;
      board[r][c] = who; last = [r, c];
      if (wins(r, c, who)) {
        over = true; status.textContent = `${room.players[who].name} wins!`;
        room.after(1800, () => room.end(`${room.players[who].name} wins!`));
      } else if (board.every((row) => row.every((v) => v >= 0))) {
        over = true; room.after(1800, () => room.end('It is a draw.'));
      } else turn = 1 - turn;
      draw();
      return true;
    }
    cv.addEventListener('pointerdown', (e) => {
      if (over || turn !== room.me.index) return;
      const rect = cv.getBoundingClientRect(), k = SIZE / rect.width;
      const c = Math.round(((e.clientX - rect.left) * k - PAD) / S), r = Math.round(((e.clientY - rect.top) * k - PAD) / S);
      if (r < 0 || r >= N || c < 0 || c >= N) return;
      if (place(r, c, room.me.index)) room.send('move', [r, c]);
    });
    room.on('move', ([r, c], from) => { if (!over && from.index === turn && r >= 0 && r < N && c >= 0 && c < N) place(r, c, from.index); });
    draw();
  },
});
