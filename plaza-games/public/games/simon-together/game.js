Plaza.game({
  slug: 'simon-together', title: 'Simon Together', min: 1, max: 4,
  start(room, stage) {
    const h = Plaza.h, COLORS = ['#19d68a', '#ff5d7a', '#4da3ff', '#ffb84d'];
    const rng = room.makeRng(5);
    const seq = Array.from({ length: 80 }, () => Math.floor(rng() * 4));
    const status = h('div', { class: 'pz-status', text: 'Get ready…' });
    const pads = COLORS.map((c, i) => h('button', { class: 'sm-pad', disabled: true, style: { background: c, color: c }, 'aria-label': `Pad ${i + 1}`, onclick: () => press(i) }));
    stage.append(status, h('div', { class: 'sm-pads' }, pads), h('div', { class: 'pz-muted', text: room.players.length > 1 ? 'Players take turns repeating the pattern.' : 'Solo run: how far can you go?' }));
    let round = 0, pos = 0, phase = 'idle', over = false;
    const turnOf = () => room.players[(round - 1) % room.players.length];
    const flash = (i, ms = 420) => { pads[i].classList.add('lit'); room.after(ms, () => pads[i].classList.remove('lit')); };
    const setPads = (on) => pads.forEach((p) => (p.disabled = !on));

    function press(i) {
      if (phase !== 'input' || turnOf().id !== room.me.id) return;
      room.all('press', i);
    }
    room.on('round', (r) => {
      round = r; pos = 0; phase = 'show'; setPads(false);
      status.textContent = `Round ${r}: watch the pattern`;
      for (let k = 0; k < r; k++) room.after(700 + k * 650, () => flash(seq[k]));
      room.after(700 + r * 650, () => {
        phase = 'input';
        const mine = turnOf().id === room.me.id;
        setPads(mine);
        status.textContent = mine ? 'Your turn: repeat it!' : `${turnOf().name}'s turn`;
      });
    });
    room.on('press', (i, from) => {
      if (phase !== 'input' || !from || from.id !== turnOf().id) return;
      flash(i, 250);
      if (i !== seq[pos]) {
        phase = 'over'; setPads(false); status.textContent = `Wrong pad! Your team reached round ${round - 1}.`;
        room.score(round - 1);
        if (room.isHost) room.after(1800, () => room.end(`Wrong pad! The team completed ${round - 1} round${round - 1 === 1 ? '' : 's'}.`));
        return;
      }
      pos++;
      if (pos === round) {
        phase = 'wait'; setPads(false); status.textContent = 'Nice! Next round…';
        if (room.isHost) room.after(1200, () => room.all('round', round + 1));
      }
    });
    if (room.isHost) room.after(1200, () => room.all('round', 1));
  },
});
