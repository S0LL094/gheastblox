Plaza.game({
  slug: 'tug-of-war', title: 'Tug of War', min: 2, max: 10,
  start(room, stage) {
    const h = Plaza.h, TEAM = ['#ff5d7a', '#4da3ff'], NAMES = ['Red', 'Blue'], DURATION = 30;
    const myTeam = room.me.index % 2;
    const status = h('div', { class: 'pz-status' });
    const knot = h('div', { class: 'tw-knot' });
    const rope = h('div', { class: 'tw-rope' }, h('div', { class: 'tw-line' }), h('div', { class: 'tw-l' }), h('div', { class: 'tw-r' }), knot);
    const btn = h('button', { class: 'tw-btn', style: { background: TEAM[myTeam] }, text: `PULL for ${NAMES[myTeam]}!` });
    const teams = h('div', { class: 'tw-teams' }, [0, 1].map((t) => h('span', { text: `${NAMES[t]}: ${room.players.filter((p) => p.index % 2 === t).map((p) => p.name).join(', ')}` })));
    stage.append(status, rope, btn, teams);
    let pos = 0, t = DURATION, lastSend = 0;

    function draw() {
      knot.style.left = `${50 + pos * 0.38}%`;
      knot.style.background = pos < -3 ? TEAM[0] : pos > 3 ? TEAM[1] : '#fff';
      status.textContent = `You are on the ${NAMES[myTeam]} team. ${Math.ceil(t)}s left`;
    }
    const pull = () => { const now = performance.now(); if (now - lastSend > 80) { lastSend = now; room.toHost('pull', 1); } };
    btn.addEventListener('pointerdown', (e) => { e.preventDefault(); pull(); });
    room.listen(window, 'keydown', (e) => { if (e.key === ' ' && !e.repeat) { e.preventDefault(); pull(); } });
    room.on('st', (m) => { pos = m.p; t = m.t; draw(); });
    draw();

    if (room.isHost) {
      let over = false, time = DURATION, acc = 0;
      const lastPull = {};
      room.on('pull', (_, from) => {
        if (over) return;
        const now = performance.now();
        if (now - (lastPull[from.id] || 0) < 70) return; // cap each player at about 14 pulls a second
        lastPull[from.id] = now;
        pos += from.index % 2 === 0 ? -1.4 : 1.4;
        pos = Math.max(-100, Math.min(100, pos));
      });
      room.raf((dt) => {
        if (over) return;
        time -= dt; acc += dt; t = Math.max(0, time);
        const win = pos <= -100 ? 0 : pos >= 100 ? 1 : time <= 0 ? (pos < 0 ? 0 : pos > 0 ? 1 : -1) : null;
        if (acc > 0.066 || win !== null) { acc = 0; room.send('st', { p: pos, t }); }
        draw();
        if (win !== null) {
          over = true;
          const text = win < 0 ? 'The rope did not move. It is a draw!' : `Team ${NAMES[win]} wins!`;
          status.textContent = text;
          room.after(1800, () => room.end(text));
        }
      });
    }
  },
});
