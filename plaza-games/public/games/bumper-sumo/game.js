Plaza.game({
  slug: 'bumper-sumo', title: 'Bumper Sumo', min: 2, max: 6,
  start(room, stage) {
    const h = Plaza.h, S = 520, C = S / 2, PR = 20;
    const cv = h('canvas', { width: S, height: S });
    cv.style.width = 'min(100%, 600px)'; cv.style.height = 'auto';
    const status = h('div', { class: 'pz-status', text: 'Aim with the mouse or WASD. Click or press Space to dash.' });
    stage.append(status, cv);
    const ctx = cv.getContext('2d');
    let state = { p: room.players.map(() => [C, C, 1, 0]), r: 230 };

    let dir = [0, 0], dash = false;
    cv.addEventListener('pointermove', (e) => {
      const r = cv.getBoundingClientRect(), me = state.p[room.me.index];
      const dx = ((e.clientX - r.left) / r.width) * S - me[0], dy = ((e.clientY - r.top) / r.height) * S - me[1], d = Math.hypot(dx, dy) || 1;
      dir = d < 14 ? [0, 0] : [dx / d, dy / d];
    });
    cv.addEventListener('pointerdown', () => { dash = true; });
    const held = new Set();
    room.listen(window, 'keydown', (e) => { if (e.key === ' ') { dash = true; e.preventDefault(); } held.add(e.key.toLowerCase()); });
    room.listen(window, 'keyup', (e) => held.delete(e.key.toLowerCase()));
    room.every(33, () => {
      let d = dir;
      const kx = (held.has('d') || held.has('arrowright') ? 1 : 0) - (held.has('a') || held.has('arrowleft') ? 1 : 0);
      const ky = (held.has('s') || held.has('arrowdown') ? 1 : 0) - (held.has('w') || held.has('arrowup') ? 1 : 0);
      if (kx || ky) { const m = Math.hypot(kx, ky); d = [kx / m, ky / m]; }
      room.toHost('in', { d, dash });
      dash = false;
    });

    function draw() {
      ctx.fillStyle = '#101216'; ctx.fillRect(0, 0, S, S);
      ctx.fillStyle = '#1b1e25'; ctx.beginPath(); ctx.arc(C, C, state.r, 0, 7); ctx.fill();
      ctx.strokeStyle = '#ff5d7a'; ctx.lineWidth = 4; ctx.stroke();
      state.p.forEach(([x, y, alive, cd], i) => {
        ctx.globalAlpha = alive ? 1 : 0.2;
        ctx.fillStyle = room.players[i].color; ctx.beginPath(); ctx.arc(x, y, PR, 0, 7); ctx.fill();
        if (i === room.me.index) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.stroke(); }
        if (alive && cd > 0) { ctx.strokeStyle = 'rgba(255,255,255,.5)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x, y, PR + 5, 0, 7 * (1 - cd)); ctx.stroke(); }
        ctx.globalAlpha = 1; ctx.fillStyle = '#fff'; ctx.font = '600 12px system-ui'; ctx.textAlign = 'center';
        ctx.fillText(room.players[i].name, x, y - PR - 8);
      });
      const me = state.p[room.me.index];
      status.textContent = me[2] ? `${state.p.filter((p) => p[2]).length} left standing` : 'You fell off. Watching…';
    }

    if (room.isHost) {
      const n = room.players.length;
      const ps = room.players.map((_, i) => { const a = (i / n) * Math.PI * 2; return { x: C + Math.cos(a) * 120, y: C + Math.sin(a) * 120, vx: 0, vy: 0, d: [0, 0], alive: true, cd: 0 }; });
      let R = 230, t = 0, over = false, acc = 0;
      room.on('in', (m, from) => {
        const p = ps[from.index];
        if (!p || !p.alive || !m || !Array.isArray(m.d)) return;
        const [dx, dy] = m.d, len = Math.hypot(dx, dy);
        if (!Number.isFinite(len) || len > 1.01) return;
        p.d = [dx, dy];
        if (m.dash === true && p.cd <= 0 && len > 0) { p.vx += (dx / len) * 520; p.vy += (dy / len) * 520; p.cd = 1.5; }
      });
      room.raf((dt) => {
        if (over) return;
        t += dt;
        if (t > 8) R = Math.max(110, R - 6 * dt);
        ps.forEach((p) => {
          if (!p.alive) return;
          p.vx += p.d[0] * 520 * dt; p.vy += p.d[1] * 520 * dt;
          const damp = Math.pow(0.5, dt * 2.2); p.vx *= damp; p.vy *= damp;
          p.x += p.vx * dt; p.y += p.vy * dt; p.cd = Math.max(0, p.cd - dt);
        });
        for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) {
          const a = ps[i], b = ps[j];
          if (!a.alive || !b.alive) continue;
          const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 0.01;
          if (d < PR * 2) {
            const nx = dx / d, ny = dy / d, overlap = (PR * 2 - d) / 2;
            a.x -= nx * overlap; a.y -= ny * overlap; b.x += nx * overlap; b.y += ny * overlap;
            const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
            if (rel < 0) { const j2 = -rel * 1.15; a.vx -= j2 * nx; a.vy -= j2 * ny; b.vx += j2 * nx; b.vy += j2 * ny; }
          }
        }
        ps.forEach((p) => { if (p.alive && Math.hypot(p.x - C, p.y - C) > R + PR * 0.4) p.alive = false; });
        const alive = ps.filter((p) => p.alive);
        state = { p: ps.map((p) => [Math.round(p.x), Math.round(p.y), p.alive ? 1 : 0, +(p.cd / 1.5).toFixed(2)]), r: Math.round(R) };
        acc += dt;
        if (acc > 0.033 || alive.length <= 1) { acc = 0; room.send('st', state); }
        draw();
        if (alive.length <= 1) {
          over = true;
          const w = ps.findIndex((p) => p.alive);
          room.after(1800, () => room.end(w >= 0 ? `${room.players[w].name} is the last one standing!` : 'Everyone fell off. Draw!'));
        }
      });
    } else {
      room.on('st', (s) => { state = s; });
      room.raf(draw);
    }
  },
});
