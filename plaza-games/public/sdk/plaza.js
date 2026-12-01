/*
 * Plaza game SDK. Every built-in game loads this file.
 *
 *   Plaza.game({ slug, title, min, max, start(room, stage) { ... } })
 *
 * The SDK shows the menu (quick match, private room, join by code) and the lobby, then calls start()
 * when the host presses Start. The `room` object gives the game:
 *   room.me, room.players, room.isHost, room.seed, room.code
 *   room.send(type, data)      to everyone else      room.all(type, data)  everyone including me
 *   room.toHost(type, data)    to the host           room.to(id, type, data)
 *   room.on(type, fn(data, fromPlayer))              room.onLeave(fn(player))
 *   room.every(ms, fn)  room.after(ms, fn)  room.raf(fn(dt))   timers that stop automatically
 *   room.listen(target, type, fn)   an event listener that is removed when the game stops
 *   room.end(text)             host only: finish the game for everyone
 *   room.score(n)              report a score for the leaderboard (members only)
 *   room.makeRng(n)            deterministic random numbers that match on every player's screen
 */
(function () {
  'use strict';

  const qs = new URLSearchParams(location.search);

  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === false || v === null || v === undefined) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat()) {
      if (kid === null || kid === undefined || kid === false) continue;
      el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
    }
    return el;
  }

  function mulberry32(seed) {
    let a = seed | 0;
    return function () {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

  function game(def) {
    const root = document.getElementById('game');
    const name = (qs.get('name') || `Guest${100 + Math.floor(Math.random() * 900)}`).replace(/[^\p{L}\p{N} _-]/gu, '').slice(0, 16) || 'Guest';
    const socket = window.io('/play');
    let info = null; // latest room snapshot from the server
    let session = null; // the running game
    let notice = ''; // result or message shown in the lobby
    let everConnected = false;

    const bar = h('div', { class: 'pz-bar' });
    const stage = h('div', { class: 'pz-stage' });
    const overlay = h('div', { class: 'pz-overlay' });
    root.replaceChildren(h('div', { class: 'pz-shell' }, bar, stage, overlay));
    document.title = `${def.title} · Plaza`;

    const post = (msg) => {
      try {
        window.parent.postMessage({ plaza: true, ...msg }, location.origin);
      } catch {
        /* not framed */
      }
    };
    const showOverlay = (...kids) => {
      overlay.className = 'pz-overlay show';
      overlay.replaceChildren(h('div', { class: 'pz-card' }, ...kids));
    };
    const hideOverlay = () => {
      overlay.className = 'pz-overlay';
      overlay.replaceChildren();
    };
    const range = def.min === def.max ? plural(def.max, 'player') : `${def.min} to ${plural(def.max, 'player')}`;

    function stopSession() {
      if (!session) return;
      session.alive = false;
      session.cleanups.forEach((fn) => {
        try {
          fn();
        } catch {
          /* ignore */
        }
      });
      session = null;
      stage.replaceChildren();
    }

    function renderBar() {
      if (!info) return bar.replaceChildren();
      bar.replaceChildren(
        h('span', { class: 'pz-code', title: 'Room code', text: info.code }),
        ...info.players.map((p) =>
          h('span', { class: 'pz-chip' }, h('i', { style: { background: p.color } }), p.name + (p.id === info.host ? ' ★' : '') + (p.id === socket.id ? ' (you)' : ''))
        ),
        h('button', { class: 'pz-btn small ghost pz-leave', onclick: leave }, 'Leave')
      );
    }

    function leave() {
      socket.emit('leave');
      notice = '';
      showMenu();
    }

    function join(opts) {
      socket.emit('join', { slug: def.slug, name, ...opts }, (res) => {
        if (!res || !res.ok) showMenu((res && res.error) || 'Could not join.');
      });
    }

    function showMenu(message) {
      stopSession();
      info = null;
      renderBar();
      post({ type: 'room', code: null });
      const code = h('input', { class: 'pz-input', maxlength: '4', placeholder: 'CODE', autocapitalize: 'characters', autocomplete: 'off', 'aria-label': 'Room code' });
      code.addEventListener('input', () => (code.value = code.value.toUpperCase()));
      showOverlay(
        h('h1', { text: def.title }),
        h('p', { class: 'pz-sub', text: range }),
        message && h('p', { class: 'pz-error', role: 'alert', text: message }),
        h('button', { class: 'pz-btn primary', onclick: () => join({}) }, 'Quick match'),
        h('button', { class: 'pz-btn', onclick: () => join({ create: true, priv: true }) }, 'Create private room'),
        h('div', { class: 'pz-row' }, code, h('button', { class: 'pz-btn', onclick: () => (code.value.trim() ? join({ code: code.value }) : showMenu('Type a room code first.')) }, 'Join')),
        h('p', { class: 'pz-hint', text: `Playing as ${name}` })
      );
    }

    function showLobby() {
      renderBar();
      const isHost = info.host === socket.id;
      const missing = info.min - info.players.length;
      const startBtn = h('button', { class: 'pz-btn primary', disabled: missing > 0, onclick: () => socket.emit('start', null, (r) => r && !r.ok && showMenu(r.error)) }, 'Start game');
      showOverlay(
        h('h1', { text: def.title }),
        notice && h('p', { class: 'pz-result', text: notice }),
        h('p', { class: 'pz-sub', text: 'Room code' }),
        h('div', { class: 'pz-bigcode', text: info.code }),
        h('button', { class: 'pz-btn small', onclick: (e) => { navigator.clipboard && navigator.clipboard.writeText(info.code).catch(() => {}); e.target.textContent = 'Copied'; } }, 'Copy code'),
        h('ul', { class: 'pz-players' }, info.players.map((p) => h('li', {}, h('i', { style: { background: p.color } }), p.name + (p.id === info.host ? ' ★ host' : '')))),
        isHost
          ? [startBtn, missing > 0 && h('p', { class: 'pz-hint', text: `Waiting for ${plural(missing, 'more player')}. Share the code, or wait for a quick-match opponent.` })]
          : h('p', { class: 'pz-hint', text: 'Waiting for the host to start…' }),
        h('p', { class: 'pz-hint', text: `${range}. Up to ${info.max} can join this room.` })
      );
    }

    function startSession(s) {
      stopSession();
      const players = s.order.map((id, i) => {
        const p = s.players.find((x) => x.id === id);
        return { id, name: p.name, color: p.color, index: i };
      });
      const me = players.find((p) => p.id === socket.id);
      const handlers = {};
      const sess = { alive: true, cleanups: [], handlers, players };
      const dispatch = (type, data, from) => {
        if (!sess.alive) return;
        (handlers[type] || []).slice().forEach((fn) => {
          try {
            fn(data, from);
          } catch (err) {
            console.error(err);
          }
        });
      };
      const local = (type, data) => queueMicrotask(() => dispatch(type, data, me));
      const room = {
        me, players, seed: s.seed, code: s.code, h,
        isHost: s.host === socket.id,
        host: players.find((p) => p.id === s.host),
        byId: (id) => players.find((p) => p.id === id),
        makeRng: (n = 0) => mulberry32(s.seed + n * 7919),
        send: (type, data) => socket.emit('relay', { type, data }),
        to: (id, type, data) => (id === me.id ? local(type, data) : socket.emit('relay', { type, data, to: id })),
        toHost: (type, data) => (room.isHost ? local(type, data) : socket.emit('relay', { type, data, to: 'host' })),
        all: (type, data) => { socket.emit('relay', { type, data }); local(type, data); },
        on: (type, fn) => { (handlers[type] = handlers[type] || []).push(fn); },
        onLeave: (fn) => room.on('__left', fn),
        every: (ms, fn) => { const t = setInterval(fn, ms); sess.cleanups.push(() => clearInterval(t)); return t; },
        after: (ms, fn) => { const t = setTimeout(fn, ms); sess.cleanups.push(() => clearTimeout(t)); return t; },
        raf: (fn) => {
          let id; let last = performance.now();
          const loop = (now) => {
            if (!sess.alive) return;
            const dt = Math.min(0.05, (now - last) / 1000);
            last = now;
            fn(dt, now);
            id = requestAnimationFrame(loop);
          };
          id = requestAnimationFrame(loop);
          sess.cleanups.push(() => cancelAnimationFrame(id));
        },
        onStop: (fn) => sess.cleanups.push(fn),
        listen: (target, type, fn, opts) => { target.addEventListener(type, fn, opts); sess.cleanups.push(() => target.removeEventListener(type, fn, opts)); },
        end: (text) => room.isHost && socket.emit('end', { text }),
        score: (value) => post({ type: 'score', slug: def.slug, value: Math.round(value) }),
        scoreboard: (scores) =>
          h('ol', { class: 'pz-scores' },
            [...players].sort((a, b) => (scores[b.id] || 0) - (scores[a.id] || 0)).map((p) =>
              h('li', {}, h('i', { style: { background: p.color } }), h('span', { text: p.name + (p.id === me.id ? ' (you)' : '') }), h('b', { text: String(scores[p.id] || 0) })))),
      };
      sess.room = room;
      sess.dispatch = dispatch;
      session = sess;
      notice = '';
      hideOverlay();
      renderBar();
      def.start(room, stage);
    }

    socket.on('connect', () => {
      if (everConnected) return showMenu('The connection dropped. Please rejoin.');
      everConnected = true;
      if (qs.get('room')) join({ code: qs.get('room') });
      else showMenu();
    });
    socket.on('disconnect', () => {
      stopSession();
      showOverlay(h('h1', { text: 'Reconnecting…' }), h('p', { class: 'pz-sub', text: 'Lost connection to the server.' }));
    });
    socket.on('connect_error', () => showOverlay(h('h1', { text: 'Cannot reach the server' }), h('p', { class: 'pz-sub', text: 'Retrying…' })));
    socket.on('room', (r) => {
      info = r;
      post({ type: 'room', code: r.code });
      if (r.state === 'lobby') {
        stopSession();
        showLobby();
      } else {
        renderBar();
      }
    });
    socket.on('started', startSession);
    socket.on('ended', ({ text }) => {
      notice = text || '';
      stopSession();
    });
    socket.on('relay', ({ from, type, data }) => session && session.dispatch(type, data, session.room.byId(from)));
    socket.on('left', ({ id }) => session && session.dispatch('__left', session.room.byId(id), null));
  }

  window.Plaza = { game, h, mulberry32, plural };
})();
