Plaza.game({
  slug: 'sketch-and-guess', title: 'Sketch & Guess', min: 2, max: 8,
  start(room, stage) {
    const h = Plaza.h, W = 640, H = 400, TIME = 60;
    const WORDS = ['house', 'tree', 'cat', 'sun', 'pizza', 'rocket', 'guitar', 'bicycle', 'fish', 'castle', 'robot', 'umbrella', 'snowman', 'dragon', 'banana', 'airplane', 'clock', 'flower', 'ghost', 'mountain', 'train', 'rainbow', 'spider', 'crown', 'key', 'cloud', 'whale', 'cupcake', 'lighthouse', 'butterfly', 'volcano', 'penguin', 'camera', 'pirate', 'ladder', 'planet'];
    const scores = {};
    room.players.forEach((p) => (scores[p.id] = 0));

    const status = h('div', { class: 'pz-status', text: 'Get ready…' });
    const word = h('div', { class: 'sg-word' });
    const cv = h('canvas', { width: W, height: H });
    cv.style.aspectRatio = `${W} / ${H}`;
    const ctx = cv.getContext('2d');
    const feed = h('div', { class: 'sg-feed', 'aria-live': 'polite' });
    const guess = h('input', { class: 'pz-input', style: { letterSpacing: 'normal', textAlign: 'left' }, placeholder: 'Type your guess…', autocomplete: 'off', disabled: true, 'aria-label': 'Your guess' });
    const board = h('div');
    let color = '#111111', size = 4;
    const palette = ['#111111', '#e03131', '#f59f00', '#2f9e44', '#1971c2', '#9c36b5'].map((c) => h('button', { class: 'sg-col' + (c === color ? ' sel' : ''), style: { background: c }, 'aria-label': `Colour ${c}`, onclick: (e) => { color = c; palette.forEach((p) => p.classList.remove('sel')); e.currentTarget.classList.add('sel'); } }));
    const clearBtn = h('button', { class: 'pz-btn small', onclick: () => { wipe(); room.send('clr'); } }, 'Clear');
    const sizeBtn = h('button', { class: 'pz-btn small', onclick: () => { size = size === 4 ? 10 : 4; sizeBtn.textContent = size === 4 ? 'Thin' : 'Thick'; } }, 'Thin');
    const tools = h('div', { class: 'sg-tools' }, palette, sizeBtn, clearBtn);
    stage.append(status, word, h('div', { class: 'sg-main' }, cv, h('div', { class: 'sg-side' }, tools, feed, guess, board)));

    const say = (html) => { const d = h('div'); d.append(...html); feed.append(d); feed.scrollTop = feed.scrollHeight; };
    const renderBoard = () => board.replaceChildren(room.scoreboard(scores));
    function wipe() { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H); }
    function line(c, w, pts) {
      ctx.strokeStyle = c; ctx.lineWidth = w; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.moveTo(pts[0][0] * W, pts[0][1] * H);
      pts.slice(1).forEach(([x, y]) => ctx.lineTo(x * W, y * H));
      if (pts.length === 1) ctx.lineTo(pts[0][0] * W + 0.1, pts[0][1] * H);
      ctx.stroke();
    }
    wipe(); renderBoard();

    let drawer = null, drawing = false, last = null, buf = [], solved = false, secs = TIME;
    const iAmDrawer = () => drawer && drawer.id === room.me.id;
    const norm = (e) => { const r = cv.getBoundingClientRect(); return [Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), Math.max(0, Math.min(1, (e.clientY - r.top) / r.height))]; };
    cv.addEventListener('pointerdown', (e) => { if (!iAmDrawer()) return; drawing = true; last = norm(e); buf = [last]; line(color, size, [last]); cv.setPointerCapture(e.pointerId); });
    cv.addEventListener('pointermove', (e) => { if (!drawing) return; const p = norm(e); line(color, size, [last, p]); last = p; buf.push(p); });
    const up = () => { drawing = false; flush(); };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    function flush() { if (buf.length) { room.send('seg', { c: color, w: size, p: buf.map(([x, y]) => [+x.toFixed(4), +y.toFixed(4)]) }); buf = buf.length ? [buf[buf.length - 1]] : []; if (!drawing) buf = []; } }
    room.every(60, () => { if (drawing) flush(); });

    room.on('seg', (m, from) => { if (from && drawer && from.id === drawer.id && Array.isArray(m.p) && m.p.length) line(m.c, m.w, m.p); });
    room.on('clr', (_, from) => { if (from && drawer && from.id === drawer.id) wipe(); });
    room.on('round', (m) => {
      drawer = room.byId(m.drawer); solved = false; secs = TIME; wipe(); feed.replaceChildren();
      tools.style.visibility = iAmDrawer() ? 'visible' : 'hidden';
      guess.disabled = iAmDrawer(); guess.value = '';
      word.textContent = iAmDrawer() ? '' : '_ '.repeat(m.len).trim();
      status.textContent = iAmDrawer() ? 'You are drawing!' : `${drawer.name} is drawing. Guess the word!`;
      say([`Round ${m.n} of ${room.players.length}`]);
    });
    room.on('word', (w) => { word.textContent = w.toUpperCase(); status.textContent = 'Draw this word without writing letters!'; });
    room.on('chat', (m) => say([h('b', { text: room.byId(m.id).name + ': ' }), m.text]));
    room.on('ok', (m) => {
      Object.assign(scores, m.scores); renderBoard();
      say([h('span', { class: 'ok', text: `${room.byId(m.id).name} guessed it! +${m.pts}` })]);
      if (m.id === room.me.id) { solved = true; guess.disabled = true; status.textContent = 'You got it!'; }
    });
    room.on('rend', (m) => {
      Object.assign(scores, m.scores); renderBoard(); guess.disabled = true; word.textContent = m.word.toUpperCase();
      status.textContent = `The word was “${m.word}”`;
      if (m.last) room.score(scores[room.me.id]);
    });
    guess.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || !guess.value.trim() || solved || iAmDrawer()) return;
      room.toHost('guess', guess.value.trim().slice(0, 40)); guess.value = '';
    });

    if (room.isHost) {
      let k = -1, secret = '', open = false, timer = null, t0 = 0, correct = new Set();
      const bag = [...WORDS].sort(() => Math.random() - 0.5);
      function next() {
        k++;
        if (k >= room.players.length) {
          const top = Math.max(...Object.values(scores)), w = room.players.filter((p) => scores[p.id] === top).map((p) => p.name);
          return room.after(1200, () => room.end(`${w.join(' & ')} won with ${top} points.\n` + room.players.map((p) => `${p.name}: ${scores[p.id]}`).join(' · ')));
        }
        secret = bag[k % bag.length]; correct = new Set(); open = true; t0 = Date.now();
        const d = room.players[k];
        room.all('round', { n: k + 1, drawer: d.id, len: secret.length });
        room.to(d.id, 'word', secret);
        timer = room.after(TIME * 1000, () => finish());
      }
      function finish() {
        if (!open) return;
        open = false; clearTimeout(timer);
        room.all('rend', { word: secret, scores, last: k === room.players.length - 1 });
        room.after(4000, next);
      }
      room.on('guess', (text, from) => {
        if (!open || typeof text !== 'string' || from.id === room.players[k].id || correct.has(from.id)) return;
        if (text.toLowerCase() === secret) {
          correct.add(from.id);
          const pts = Math.max(30, Math.round(100 - ((Date.now() - t0) / 1000) * 1.2));
          scores[from.id] += pts; scores[room.players[k].id] += 20;
          room.all('ok', { id: from.id, pts, scores });
          if (correct.size === room.players.length - 1) finish();
        } else room.all('chat', { id: from.id, text: text.replace(/[<>]/g, '') });
      });
      room.after(1500, next);
    }
  },
});
