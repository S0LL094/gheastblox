Plaza.game({
  slug: 'pong-duel', title: 'Pong Duel', min: 2, max: 2,
  start(room, stage) {
    const h = Plaza.h, W = 640, H = 400, PH = 80, PW = 10, WIN = 7;
    const cv = h('canvas', { width: W, height: H });
    cv.style.width = 'min(100%, 760px)'; cv.style.height = 'auto';
    const status = h('div', { class: 'pz-status', text: 'First to 7 wins. Move the mouse, touch, or use W/S and arrow keys.' });
    stage.append(status, cv);
    const ctx = cv.getContext('2d');
    const side = room.me.index; // 0 = left, 1 = right
    let myY = H / 2 - PH / 2, keyDir = 0;
    let st = { ball: { x: W / 2, y: H / 2 }, p: [H / 2 - PH / 2, H / 2 - PH / 2], s: [0, 0], msg: '' };

    cv.addEventListener('pointermove', (e) => {
      const r = cv.getBoundingClientRect();
      myY = Math.max(0, Math.min(H - PH, ((e.clientY - r.top) / r.height) * H - PH / 2));
    });
    const keys = (down) => (e) => {
      const up = ['ArrowUp', 'w', 'W'].includes(e.key), dn = ['ArrowDown', 's', 'S'].includes(e.key);
      if (up) keyDir = down ? -1 : keyDir === -1 ? 0 : keyDir;
      if (dn) keyDir = down ? 1 : keyDir === 1 ? 0 : keyDir;
      if (up || dn) e.preventDefault();
    };
    room.listen(window, 'keydown', keys(true)); room.listen(window, 'keyup', keys(false));

    function draw() {
      ctx.fillStyle = '#101216'; ctx.fillRect(0, 0, W, H);
      ctx.setLineDash([8, 12]); ctx.strokeStyle = '#2a2e36'; ctx.beginPath(); ctx.moveTo(W / 2, 0); ctx.lineTo(W / 2, H); ctx.stroke(); ctx.setLineDash([]);
      const ys = [st.p[0], st.p[1]]; ys[side] = myY;
      [0, 1].forEach((i) => { ctx.fillStyle = room.players[i].color; ctx.fillRect(i === 0 ? 14 : W - 14 - PW, ys[i], PW, PH); });
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(st.ball.x, st.ball.y, 8, 0, 7); ctx.fill();
      ctx.font = '700 40px system-ui'; ctx.textAlign = 'center';
      ctx.fillStyle = room.players[0].color; ctx.fillText(st.s[0], W / 2 - 60, 54);
      ctx.fillStyle = room.players[1].color; ctx.fillText(st.s[1], W / 2 + 60, 54);
      if (st.msg) { ctx.fillStyle = '#9aa1ad'; ctx.font = '600 18px system-ui'; ctx.fillText(st.msg, W / 2, H - 20); }
    }

    if (room.isHost) {
      let vx = 0, vy = 0, pause = 1.2, over = false, ox = 0;
      let guestY = H / 2 - PH / 2;
      const serve = (dir) => { st.ball = { x: W / 2, y: H / 2 }; const a = (Math.random() - 0.5) * 0.9; vx = Math.cos(a) * 300 * dir; vy = Math.sin(a) * 300; pause = 1; st.msg = 'Get ready'; };
      serve(Math.random() < 0.5 ? 1 : -1);
      room.on('pad', (y) => { if (Number.isFinite(y)) guestY = Math.max(0, Math.min(H - PH, y)); });
      let acc = 0;
      room.raf((dt) => {
        if (over) return;
        myY = Math.max(0, Math.min(H - PH, myY + keyDir * 420 * dt));
        st.p[0] = myY; st.p[1] = guestY;
        if (pause > 0) { pause -= dt; if (pause <= 0) st.msg = ''; }
        else {
          st.ball.x += vx * dt; st.ball.y += vy * dt;
          if (st.ball.y < 8) { st.ball.y = 8; vy = Math.abs(vy); }
          if (st.ball.y > H - 8) { st.ball.y = H - 8; vy = -Math.abs(vy); }
          const hit = (i, px) => {
            const py = st.p[i];
            if (st.ball.y > py - 6 && st.ball.y < py + PH + 6 && Math.abs(st.ball.x - px) < PW / 2 + 8) {
              const rel = (st.ball.y - (py + PH / 2)) / (PH / 2), sp = Math.min(620, Math.hypot(vx, vy) * 1.06);
              const ang = rel * 0.95; vx = Math.cos(ang) * sp * (i === 0 ? 1 : -1); vy = Math.sin(ang) * sp;
              st.ball.x = i === 0 ? px + PW / 2 + 9 : px - PW / 2 - 9;
            }
          };
          if (vx < 0) hit(0, 14 + PW / 2); else hit(1, W - 14 - PW / 2);
          const scorer = st.ball.x < -10 ? 1 : st.ball.x > W + 10 ? 0 : -1;
          if (scorer >= 0) {
            st.s[scorer]++;
            if (st.s[scorer] >= WIN) {
              over = true; st.msg = `${room.players[scorer].name} wins!`;
              room.send('s', st); draw();
              room.after(1800, () => room.end(`${room.players[scorer].name} wins ${st.s[0]} to ${st.s[1]}.`));
            } else serve(scorer === 0 ? -1 : 1);
          }
        }
        acc += dt;
        if (acc >= 0.033) { acc = 0; room.send('s', st); }
        draw();
      });
    } else {
      room.on('s', (s) => { st = s; });
      room.raf((dt) => { myY = Math.max(0, Math.min(H - PH, myY + keyDir * 420 * dt)); draw(); });
      room.every(33, () => room.toHost('pad', myY));
    }
  },
});
