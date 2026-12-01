Plaza.game({
  slug: 'orb-rush', title: 'Orb Rush', min: 2, max: 8,
  start(room, stage) {
    const h = Plaza.h, W = 800, H = 500, R = 16, DURATION = 60, SPEED = 250;
    const cv = h('canvas', { width: W, height: H });
    cv.style.width = 'min(100%, 900px)'; cv.style.height = 'auto';
    const status = h('div', { class: 'pz-status' });
    stage.append(status, cv);
    const ctx = cv.getContext('2d');
    let state = { p: room.players.map(() => [W / 2, H / 2, 0]), o: [], t: DURATION };
    let target = [W / 2, H / 2], reported = false;

    const aim = (e) => { const r = cv.getBoundingClientRect(); target = [((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H]; };
    cv.addEventListener('pointermove', aim);
    cv.addEventListener('pointerdown', aim);
    const held = new Set();
    room.listen(window, 'keydown', (e) => { held.add(e.key.toLowerCase()); if (e.key.startsWith('Arrow')) e.preventDefault(); });
    room.listen(window, 'keyup', (e) => held.delete(e.key.toLowerCase()));
    room.every(40, () => {
      const dx = (held.has('d') || held.has('arrowright') ? 1 : 0) - (held.has('a') || held.has('arrowleft') ? 1 : 0);
      const dy = (held.has('s') || held.has('arrowdown') ? 1 : 0) - (held.has('w') || held.has('arrowup') ? 1 : 0);
      const me = state.p[room.me.index];
      if (dx || dy) target = [me[0] + dx * 120, me[1] + dy * 120];
      room.toHost('in', target);
    });

    function draw() {
      ctx.fillStyle = '#101216'; ctx.fillRect(0, 0, W, H);
      state.o.forEach(([x, y]) => {
        const g = ctx.createRadialGradient(x, y, 2, x, y, 14);
        g.addColorStop(0, '#fff'); g.addColorStop(0.4, '#7bf5c0'); g.addColorStop(1, 'rgba(25,214,138,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, 14, 0, 7); ctx.fill();
      });
      state.p.forEach(([x, y, s], i) => {
        ctx.fillStyle = room.players[i].color; ctx.beginPath(); ctx.arc(x, y, R, 0, 7); ctx.fill();
        if (i === room.me.index) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.stroke(); }
        ctx.fillStyle = '#fff'; ctx.font = '600 13px system-ui'; ctx.textAlign = 'center';
        ctx.fillText(`${room.players[i].name} ${s}`, x, y - R - 6);
      });
      const mine = state.p[room.me.index][2];
      status.textContent = state.t > 0 ? `Time ${Math.ceil(state.t)}s · Your orbs: ${mine}` : `Time up! You collected ${mine}.`;
      if (state.t <= 0 && !reported) { reported = true; room.score(mine); }
    }

    if (room.isHost) {
      const sim = room.players.map((_, i) => ({ x: 120 + ((i * 97) % (W - 240)), y: 120 + ((i * 151) % (H - 240)), tx: W / 2, ty: H / 2, s: 0 }));
      const orbs = [];
      let t = DURATION, spawn = 0, over = false, acc = 0;
      room.on('in', ([x, y], from) => { const s = sim[from.index]; if (s && Number.isFinite(x) && Number.isFinite(y)) { s.tx = Math.max(0, Math.min(W, x)); s.ty = Math.max(0, Math.min(H, y)); } });
      room.raf((dt) => {
        if (over) return;
        t -= dt; spawn -= dt;
        if (spawn <= 0 && orbs.length < 10) { orbs.push([40 + Math.random() * (W - 80), 40 + Math.random() * (H - 80)]); spawn = 0.45; }
        sim.forEach((s) => {
          const dx = s.tx - s.x, dy = s.ty - s.y, d = Math.hypot(dx, dy);
          if (d > 4) { const step = Math.min(d, SPEED * dt); s.x += (dx / d) * step; s.y += (dy / d) * step; }
          for (let k = orbs.length - 1; k >= 0; k--) if (Math.hypot(orbs[k][0] - s.x, orbs[k][1] - s.y) < R + 10) { orbs.splice(k, 1); s.s++; }
        });
        state = { p: sim.map((s) => [Math.round(s.x), Math.round(s.y), s.s]), o: orbs.map((o) => [Math.round(o[0]), Math.round(o[1])]), t: Math.max(0, t) };
        acc += dt;
        if (acc > 0.05 || t <= 0) { acc = 0; room.send('st', state); }
        draw();
        if (t <= 0) {
          over = true;
          const top = Math.max(...sim.map((s) => s.s)), winners = room.players.filter((_, i) => sim[i].s === top).map((p) => p.name);
          room.after(2000, () => room.end(`${winners.join(' & ')} won with ${top} orbs.\n` + room.players.map((p, i) => `${p.name}: ${sim[i].s}`).join(' · ')));
        }
      });
    } else {
      room.on('st', (s) => { state = s; });
      room.raf(draw);
    }
  },
});
