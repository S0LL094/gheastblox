Plaza.game({
  slug: 'snake-arena', title: 'Snake Arena', min: 2, max: 6,
  start(room, stage) {
    const h = Plaza.h, W = 32, H = 20, C = 20;
    const cv = h('canvas', { width: W * C, height: H * C });
    cv.style.width = 'min(100%, 800px)'; cv.style.height = 'auto';
    const status = h('div', { class: 'pz-status', text: 'Arrow keys, WASD or swipe. Do not hit walls or snakes.' });
    stage.append(status, cv);
    const ctx = cv.getContext('2d');
    let state = null, reported = false;

    const send = (dx, dy) => room.toHost('dir', [dx, dy]);
    room.listen(window, 'keydown', (e) => {
      const m = { ArrowUp: [0, -1], w: [0, -1], W: [0, -1], ArrowDown: [0, 1], s: [0, 1], S: [0, 1], ArrowLeft: [-1, 0], a: [-1, 0], A: [-1, 0], ArrowRight: [1, 0], d: [1, 0], D: [1, 0] }[e.key];
      if (m) { send(...m); e.preventDefault(); }
    });
    let sx, sy;
    cv.addEventListener('pointerdown', (e) => { sx = e.clientX; sy = e.clientY; });
    cv.addEventListener('pointerup', (e) => {
      const dx = e.clientX - sx, dy = e.clientY - sy;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 20) return;
      Math.abs(dx) > Math.abs(dy) ? send(Math.sign(dx), 0) : send(0, Math.sign(dy));
    });

    function draw() {
      ctx.fillStyle = '#101216'; ctx.fillRect(0, 0, W * C, H * C);
      ctx.strokeStyle = '#181b21';
      for (let x = 1; x < W; x++) { ctx.beginPath(); ctx.moveTo(x * C, 0); ctx.lineTo(x * C, H * C); ctx.stroke(); }
      for (let y = 1; y < H; y++) { ctx.beginPath(); ctx.moveTo(0, y * C); ctx.lineTo(W * C, y * C); ctx.stroke(); }
      if (!state) return;
      ctx.fillStyle = '#ffffff'; ctx.shadowColor = '#fff'; ctx.shadowBlur = 10;
      state.f.forEach(([x, y]) => { ctx.beginPath(); ctx.arc(x * C + C / 2, y * C + C / 2, C * 0.3, 0, 7); ctx.fill(); });
      ctx.shadowBlur = 0;
      state.s.forEach((sn, i) => {
        ctx.fillStyle = room.players[i].color; ctx.globalAlpha = sn.a ? 1 : 0.28;
        sn.b.forEach(([x, y], k) => { ctx.beginPath(); ctx.roundRect(x * C + 1, y * C + 1, C - 2, C - 2, k === 0 ? 7 : 4); ctx.fill(); });
        ctx.globalAlpha = 1;
      });
      const mine = state.s[room.me.index];
      status.textContent = mine.a ? `Length ${mine.b.length}. ${state.s.filter((s) => s.a).length} alive.` : `You crashed at length ${mine.b.length}. Watching…`;
      if (!mine.a && !reported) { reported = true; room.score(mine.b.length); }
    }

    if (room.isHost) {
      const n = room.players.length;
      const starts = [[4, 4, 1, 0], [W - 5, H - 5, -1, 0], [W - 5, 4, 0, 1], [4, H - 5, 0, -1], [W / 2, 3, 1, 0], [W / 2, H - 4, -1, 0]];
      const sn = room.players.map((_, i) => {
        const [x, y, dx, dy] = starts[i];
        return { b: [0, 1, 2].map((k) => [x - dx * k, y - dy * k]), d: [dx, dy], next: [dx, dy], a: true, grow: 0 };
      });
      const foods = [];
      const occupied = (x, y) => sn.some((s) => s.b.some(([a, b]) => a === x && b === y)) || foods.some(([a, b]) => a === x && b === y);
      const addFood = () => { for (let t = 0; t < 50; t++) { const x = (Math.random() * W) | 0, y = (Math.random() * H) | 0; if (!occupied(x, y)) { foods.push([x, y]); return; } } };
      for (let i = 0; i < Math.max(3, n); i++) addFood();
      room.on('dir', ([dx, dy], from) => {
        const s = sn[from.index];
        if (!s || !s.a || ![dx, dy].every((v) => v === 0 || v === 1 || v === -1) || Math.abs(dx) + Math.abs(dy) !== 1) return;
        if (dx === -s.d[0] && dy === -s.d[1]) return;
        s.next = [dx, dy];
      });
      const snap = () => ({ s: sn.map((s) => ({ b: s.b, a: s.a })), f: foods });
      let over = false;
      room.every(120, () => {
        if (over) return;
        const heads = sn.map((s) => (s.a ? [s.b[0][0] + s.next[0], s.b[0][1] + s.next[1]] : null));
        sn.forEach((s) => { if (s.a) s.d = s.next; });
        const dead = new Set();
        heads.forEach((hd, i) => {
          if (!hd) return;
          if (hd[0] < 0 || hd[0] >= W || hd[1] < 0 || hd[1] >= H) dead.add(i);
          sn.forEach((o, j) => {
            if (!o.a) return;
            const body = o.b.slice(0, o.b.length - (j === i && o.grow === 0 ? 1 : 0));
            if (body.some(([x, y]) => x === hd[0] && y === hd[1])) dead.add(i);
          });
          heads.forEach((o, j) => { if (j !== i && o && o[0] === hd[0] && o[1] === hd[1]) dead.add(i); });
        });
        sn.forEach((s, i) => {
          if (!s.a) return;
          if (dead.has(i)) { s.a = false; return; }
          s.b.unshift(heads[i]);
          const f = foods.findIndex(([x, y]) => x === heads[i][0] && y === heads[i][1]);
          if (f >= 0) { foods.splice(f, 1); addFood(); s.grow = 0; } else s.b.pop();
        });
        const alive = sn.filter((s) => s.a).length;
        state = snap(); room.send('st', state); draw();
        if (alive <= 1) {
          over = true;
          const best = sn.map((s, i) => [i, s.b.length, s.a]).sort((a, b) => Number(b[2]) - Number(a[2]) || b[1] - a[1])[0];
          if (state.s[room.me.index].a || !reported) { reported = true; room.score(sn[room.me.index].b.length); }
          room.after(1600, () => room.end(`${room.players[best[0]].name} wins with length ${best[1]}.`));
        }
      });
      state = snap(); room.send('st', state); draw();
    } else room.on('st', (s) => { state = s; draw(); });
    draw();
  },
});
