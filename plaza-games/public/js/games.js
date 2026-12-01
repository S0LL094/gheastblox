// Game views: home, game page (with the playable frame), browse, categories, favourites, recent and "add a game".

import {
  state, api, esc, fmtNum, fmtFull, fmtDate, timeAgo, icon, cover, hueFor, playersLabel, toast, navigate,
  avatar, emit, $, $$,
} from './util.js';
import { watchGame, unwatchGame, sendChat } from './socket.js';

const SITE_TITLE = 'Plaza: play games together';

// ---------------------------------------------------------------------------
// Shared building blocks
// ---------------------------------------------------------------------------

const kindChip = (g) => (g.kind === 'external' ? '<span class="chip community">Community</span>' : '<span class="chip builtin">Plaza original</span>');

function favButton(game, { withLabel = false } = {}) {
  const on = state.favouriteIds.has(game.id);
  return `<button class="icon-btn fav ${withLabel ? 'with-label' : ''}" type="button" data-fav="${game.id}" aria-pressed="${on}" aria-label="Favourite ${esc(game.title)}" title="Favourite">${icon('heart', 20)}${withLabel ? '<span class="fav-label"></span>' : ''}</button>`;
}

const playLink = (game, { size = '', label = 'Play' } = {}) =>
  `<a class="btn btn-play ${size}" href="#/game/${game.id}?play=1" aria-label="${label} ${esc(game.title)}">${icon('play', 16)}<span>${label}</span></a>`;

const liveBadge = (game) =>
  `<span class="live" data-live-badge="${game.id}"${game.live ? '' : ' hidden'}><i class="pulse"></i><b data-live="${game.id}">${game.live}</b> here now</span>`;

export function gameCard(game) {
  return `
    <article class="card">
      <a class="card-thumb" href="#/game/${game.id}" aria-label="Open ${esc(game.title)}">
        ${cover(game)}
        ${liveBadge(game)}
        ${game.kind === 'external' ? '<span class="card-tag">Community</span>' : ''}
      </a>
      <div class="card-body">
        <a class="card-title" href="#/game/${game.id}">${esc(game.title)}</a>
        <div class="card-meta">
          <span class="meta-item">${icon('users', 15)}${esc(playersLabel(game))}</span>
          <span class="meta-item">${icon('play', 12)}${fmtNum(game.plays)} plays</span>
        </div>
        <p class="card-desc">${esc(game.description) || '<span class="muted">No description.</span>'}</p>
        <div class="card-actions">
          ${playLink(game)}
          ${favButton(game)}
        </div>
      </div>
    </article>`;
}

const skeletonCards = (n = 5) =>
  Array.from({ length: n }, () => '<div class="card skeleton-card"><div class="card-thumb sk"></div><div class="card-body"><div class="sk line w70"></div><div class="sk line w40"></div><div class="sk line w90"></div></div></div>').join('');

function rowSection(id, title, subtitle, games) {
  if (!games || !games.length) return '';
  return `
    <section class="section" aria-labelledby="h-${id}">
      <div class="section-head">
        <div><h2 id="h-${id}">${title}</h2>${subtitle ? `<p>${subtitle}</p>` : ''}</div>
        <div class="row-arrows">
          <button class="icon-btn sm" type="button" data-scroll="-1" data-target="row-${id}" aria-label="Scroll ${title} left">${icon('chevronLeft', 18)}</button>
          <button class="icon-btn sm" type="button" data-scroll="1" data-target="row-${id}" aria-label="Scroll ${title} right">${icon('chevronRight', 18)}</button>
        </div>
      </div>
      <div class="row" id="row-${id}">${games.map(gameCard).join('')}</div>
    </section>`;
}

export function stateBox({ title, message, action }) {
  return `
    <div class="state-box">
      <div class="state-icon">${icon('alert', 28)}</div>
      <h2>${esc(title)}</h2>
      <p>${esc(message)}</p>
      ${action ? `<button class="btn btn-primary" type="button" data-retry>${icon('refresh', 16)}<span>${esc(action)}</span></button>` : ''}
    </div>`;
}

// ---------------------------------------------------------------------------
// Favourites and live counts (shared behaviour wired once at start-up)
// ---------------------------------------------------------------------------

export function syncFavButtons() {
  $$('[data-fav]').forEach((btn) => {
    const on = state.favouriteIds.has(Number(btn.dataset.fav));
    btn.setAttribute('aria-pressed', String(on));
    btn.title = on ? 'Remove from favourites' : 'Add to favourites';
    const label = $('.fav-label', btn);
    if (label) label.textContent = on ? 'Favourited' : 'Favourite';
  });
}

function applyLive(counts) {
  $$('[data-live]').forEach((el) => {
    el.textContent = counts[el.dataset.live] || 0;
  });
  $$('[data-live-badge]').forEach((el) => {
    el.hidden = !(counts[el.dataset.liveBadge] > 0);
  });
}

async function toggleFavourite(gameId) {
  if (!state.user) {
    toast('Log in to save favourites.', 'info');
    navigate(`#/login?next=${encodeURIComponent(location.hash || '#/')}`);
    return;
  }
  const wasFav = state.favouriteIds.has(gameId);
  if (wasFav) state.favouriteIds.delete(gameId);
  else state.favouriteIds.add(gameId);
  syncFavButtons();
  try {
    await api(`/api/favourites/${gameId}`, { method: wasFav ? 'DELETE' : 'POST' });
    toast(wasFav ? 'Removed from favourites.' : 'Added to favourites.', 'success');
    emit('favourites:changed');
  } catch (err) {
    if (wasFav) state.favouriteIds.add(gameId);
    else state.favouriteIds.delete(gameId);
    syncFavButtons();
    toast(err.message, 'error');
  }
}

export function bindGameActions() {
  document.addEventListener('click', (e) => {
    const fav = e.target.closest('[data-fav]');
    if (fav) {
      e.preventDefault();
      toggleFavourite(Number(fav.dataset.fav));
      return;
    }
    const scroller = e.target.closest('[data-scroll]');
    if (scroller) {
      const row = document.getElementById(scroller.dataset.target);
      if (row) row.scrollBy({ left: Number(scroller.dataset.scroll) * row.clientWidth * 0.85, behavior: 'smooth' });
    }
  });
  window.addEventListener('games:live', (e) => applyLive(e.detail));
}

// ---------------------------------------------------------------------------
// Home
// ---------------------------------------------------------------------------

function heroSlide(g, index) {
  return `
    <article class="hero-slide${index === 0 ? ' active' : ''}" style="--hue:${hueFor(g.title)}" ${index === 0 ? '' : 'aria-hidden="true"'}>
      <div class="hero-bg-grad"></div>
      <div class="hero-shade"></div>
      <div class="hero-inner">
        <div class="hero-copy">
          <div class="chips">${kindChip(g)}<span class="chip">${esc(g.genre)}</span><span class="chip">${esc(playersLabel(g))}</span></div>
          <h1><a href="#/game/${g.id}">${esc(g.title)}</a></h1>
          <p class="hero-desc">${esc(g.description)}</p>
          <div class="hero-live"><b>${fmtNum(g.plays)}</b><span>plays</span><span class="hero-sep">·</span><i class="pulse"></i><b data-live="${g.id}">${g.live}</b><span>here now</span></div>
          <div class="hero-actions">
            ${playLink(g, { size: 'lg' })}
            <a class="btn btn-ghost lg" href="#/game/${g.id}">Details</a>
            ${favButton(g)}
          </div>
        </div>
        <a class="hero-art" href="#/game/${g.id}" aria-label="Open ${esc(g.title)}">${cover(g, 'xl')}</a>
      </div>
    </article>`;
}

function heroHTML(featured) {
  if (!featured.length) return '';
  return `
    <section class="hero" id="hero" aria-label="Featured games" aria-roledescription="carousel">
      <div class="hero-slides">${featured.map(heroSlide).join('')}</div>
      ${featured.length > 1 ? `<div class="hero-dots" role="tablist" aria-label="Choose featured game">${featured.map((g, i) => `<button type="button" role="tab" class="${i === 0 ? 'active' : ''}" data-dot="${i}" aria-label="Show ${esc(g.title)}" aria-selected="${i === 0}"></button>`).join('')}</div>` : ''}
    </section>`;
}

function startHero() {
  const hero = $('#hero');
  if (!hero) return () => {};
  const slides = $$('.hero-slide', hero);
  const dots = $$('[data-dot]', hero);
  if (slides.length < 2) return () => {};
  let index = 0;
  let timer = null;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const show = (i) => {
    index = (i + slides.length) % slides.length;
    slides.forEach((s, n) => {
      s.classList.toggle('active', n === index);
      s.setAttribute('aria-hidden', String(n !== index));
    });
    dots.forEach((d, n) => {
      d.classList.toggle('active', n === index);
      d.setAttribute('aria-selected', String(n === index));
    });
  };
  const stop = () => clearInterval(timer);
  const play = () => {
    stop();
    if (!reduce) timer = setInterval(() => show(index + 1), 7000);
  };
  hero.addEventListener('click', (e) => {
    const dot = e.target.closest('[data-dot]');
    if (dot) {
      show(Number(dot.dataset.dot));
      play();
    }
  });
  hero.addEventListener('mouseenter', stop);
  hero.addEventListener('mouseleave', play);
  hero.addEventListener('focusin', stop);
  hero.addEventListener('focusout', play);
  play();
  return stop;
}

function leaderboardRows(games) {
  return games
    .map(
      (g) => `
      <li class="lb-row${g.rank <= 3 ? ' top' : ''}">
        <span class="lb-rank">${g.rank}</span>
        <a class="lb-thumb" href="#/game/${g.id}" aria-label="Open ${esc(g.title)}">${cover(g, 'sm')}</a>
        <div class="lb-main">
          <a class="lb-title" href="#/game/${g.id}">${esc(g.title)}</a>
          <span class="lb-by">${esc(g.genre)} · ${esc(playersLabel(g))}</span>
        </div>
        <div class="lb-stat"><b>${fmtNum(g.plays)}</b><small>plays</small></div>
        <div class="lb-stat hide-sm"><b data-live="${g.id}">${g.live}</b><small>here now</small></div>
        <div class="lb-actions">${playLink(g, { size: 'sm' })}${favButton(g)}</div>
      </li>`
    )
    .join('');
}

function livePanelHTML() {
  const { online, members, launches } = state.hub;
  const feed = launches.length
    ? launches
        .slice(0, 6)
        .map(
          (l) => `
        <li>
          ${avatar(l, 34)}
          <div><a href="#/profile/${l.userId}"><b>${esc(l.username)}</b></a> started <a href="#/game/${l.gameId}">${esc(l.emoji)} ${esc(l.title)}</a><small>${timeAgo(l.at)}</small></div>
        </li>`
        )
        .join('')
    : '<li class="empty">Nobody has started a game yet. Press Play on anything to kick off the feed.</li>';
  return `
    <div class="live-head">
      <div class="live-count"><i class="pulse"></i><b>${fmtNum(online)}</b></div>
      <div><h2>Live on Plaza</h2><p>${fmtNum(members)} signed-in ${members === 1 ? 'member' : 'members'} online</p></div>
    </div>
    <ul class="feed">${feed}</ul>`;
}

const addCta = (total) => `
  <section class="section">
    <div class="cta panel">
      <div class="cta-art">${icon('plus', 28)}</div>
      <div><h2>${total ? 'Got a game of your own?' : 'Be the first to add a game'}</h2>
        <p>Paste a link to any game that runs in a browser and everyone on Plaza can play it right here, with chat and a spot in the hub.</p></div>
      <a class="btn btn-primary" href="#/add">Add a game</a>
    </div>
  </section>`;

export async function renderHome(view, ctx) {
  view.innerHTML = `<div class="hero sk-hero sk"></div><section class="section"><div class="row">${skeletonCards(5)}</div></section>`;
  const data = await api('/api/games/overview');
  if (!ctx.isCurrent()) return;
  emit('categories:loaded', data.categories);

  const recSub = data.recommendedReason === 'favourites' ? 'Based on the genres of your favourites' : state.user ? 'Popular picks. Favourite a few games to personalise this.' : 'Popular picks. Log in to personalise this.';
  view.innerHTML = `
    ${heroHTML(data.featured)}
    <div class="split">
      <section class="panel leaderboard" aria-labelledby="h-top10">
        <div class="section-head tight">
          <div><h2 id="h-top10">${icon('trophy', 20)} Top 10 most played</h2><p>Real play counts from everyone on Plaza.</p></div>
        </div>
        <ol class="lb" id="lb-list">${leaderboardRows(data.top10)}</ol>
      </section>
      <aside class="panel live-panel" id="live-panel" aria-label="Live activity">${livePanelHTML()}</aside>
    </div>
    ${rowSection('newest', 'New and updated', 'The newest games on Plaza', data.newest)}
    ${rowSection('community', 'Community games', 'Added by players, playable right here', data.community)}
    ${rowSection('recommended', 'Recommended for you', recSub, data.recommended)}
    ${addCta(data.totals.community)}
    ${
      data.categories.length
        ? `<section class="section"><div class="section-head"><div><h2>Browse by category</h2></div><a class="link" href="#/categories">See all</a></div>
           <div class="cat-chips">${data.categories.map((c) => `<a class="cat-chip" href="#/browse?category=${encodeURIComponent(c.name)}">${esc(c.name)}<small>${c.count}</small></a>`).join('')}</div></section>`
        : ''
    }`;
  syncFavButtons();

  const stopHero = startHero();
  const onHub = () => {
    const panel = $('#live-panel');
    if (panel) panel.innerHTML = livePanelHTML();
  };
  window.addEventListener('hub:updated', onHub);

  const refresh = setInterval(async () => {
    try {
      const fresh = await api('/api/games/overview');
      if (!ctx.isCurrent()) return;
      const list = $('#lb-list');
      if (list) list.innerHTML = leaderboardRows(fresh.top10);
      syncFavButtons();
    } catch {
      /* keep the last data */
    }
  }, 60000);

  return () => {
    stopHero();
    clearInterval(refresh);
    window.removeEventListener('hub:updated', onHub);
  };
}

// ---------------------------------------------------------------------------
// Game page: details, the playable frame, leaderboard and chat
// ---------------------------------------------------------------------------

function frameHTML(game) {
  const external = game.kind === 'external';
  return `
    <div class="frame-bar">
      <b class="frame-title">${esc(game.emoji)} ${esc(game.title)}</b>
      <span class="chip room-chip" id="room-chip" hidden></span>
      <div class="frame-tools">
        <button class="btn btn-ghost sm" type="button" id="copy-invite" hidden>${icon('link', 15)}<span>Copy invite link</span></button>
        ${external ? `<a class="btn btn-ghost sm" href="${esc(game.url)}" target="_blank" rel="noopener noreferrer">${icon('external', 15)}<span>Open in new tab</span></a>` : ''}
        <button class="btn btn-ghost sm" type="button" id="fs-btn">${icon('maximize', 15)}<span>Fullscreen</span></button>
        <button class="btn btn-ghost sm" type="button" id="quit-btn">${icon('x', 15)}<span>Quit</span></button>
      </div>
    </div>
    <div class="frame-wrap"><iframe id="game-frame" title="${esc(game.title)}" allow="fullscreen; autoplay; gamepad; clipboard-write" allowfullscreen></iframe></div>
    ${external ? '<p class="frame-note">Blank or an error? Some websites do not allow being shown inside other sites. Use <b>Open in new tab</b> to play there.</p>' : ''}`;
}

function detailHTML(game, similar) {
  const external = game.kind === 'external';
  const owner = state.user && game.creator && game.creator.id === state.user.id;
  return `
    <button class="back" type="button" data-back>${icon('arrowLeft', 18)}<span>Back</span></button>
    <section class="gp-head" style="--hue:${hueFor(game.title)}">
      <div class="gp-cover">${cover(game, 'xl')}</div>
      <div class="gp-info">
        <div class="chips">${kindChip(game)}<span class="chip">${esc(game.genre)}</span><span class="chip">${esc(playersLabel(game))}</span></div>
        <h1>${esc(game.title)}</h1>
        <p class="gp-by">${
          external
            ? `Added by ${game.creator ? `<a href="#/profile/${game.creator.id}">${esc(game.creator.username)}</a>` : 'a former member'} · hosted on <b>${esc(game.host || 'another site')}</b> · added ${fmtDate(game.createdAt)}`
            : 'A Plaza original with real-time multiplayer. Find an opponent with quick match, or play with friends using a room code.'
        }</p>
        <p class="gp-desc">${esc(game.description) || '<span class="muted">No description.</span>'}</p>
        <div class="gp-stats">
          <span><b id="plays-count">${fmtFull(game.plays)}</b> plays</span>
          <span class="gp-live"><i class="pulse"></i><b data-live="${game.id}" id="viewers-count">${game.live}</b> here now</span>
        </div>
        <div class="gp-actions">
          <button class="btn btn-play lg" type="button" id="play-btn">${icon('play', 18)}<span>Play now</span></button>
          ${favButton(game, { withLabel: true })}
          ${external && state.user && !owner ? `<button class="btn btn-ghost" type="button" id="report-btn">${icon('flag', 16)}<span>Report</span></button>` : ''}
          ${owner ? `<button class="btn btn-ghost danger-text" type="button" id="delete-btn">${icon('trash', 16)}<span>Delete</span></button>` : ''}
        </div>
      </div>
    </section>
    ${external ? `<div class="notice warn">${icon('alert', 18)}<span>This is a community game running on another website. Plaza does not control its content. Never enter passwords or payment details in it, and report anything harmful.</span></div>` : ''}
    <section class="stage" id="stage" hidden></section>
    <div class="gp-cols">
      <section class="panel chat" aria-label="Game chat">
        <h2>Chat</h2>
        <div class="chat-log" id="chat-log" aria-live="polite"></div>
        <form class="chat-form" id="chat-form">
          <input id="chat-input" maxlength="200" autocomplete="off" placeholder="${state.user ? 'Say something…' : 'Log in to chat'}" ${state.user ? '' : 'disabled'} aria-label="Chat message">
          <button class="icon-btn" type="submit" aria-label="Send" ${state.user ? '' : 'disabled'}>${icon('send', 18)}</button>
        </form>
      </section>
      ${game.scoreOrder ? `<section class="panel scores" aria-label="Leaderboard"><h2>${icon('trophy', 18)} Leaderboard</h2><ol class="score-list" id="score-list"><li class="muted">Loading…</li></ol><p class="muted small-note">Scores come from members playing in their own browsers. ${game.scoreOrder === 'low' ? 'Lower is better.' : 'Higher is better.'}</p></section>` : ''}
    </div>
    ${rowSection('similar', 'More games like this', '', similar)}`;
}

async function loadScores(game) {
  const list = $('#score-list');
  if (!list) return;
  try {
    const data = await api(`/api/games/${game.id}/scores`);
    const unit = game.slug === 'reflex-showdown' ? ' ms' : game.slug === 'type-racer' ? ' wpm' : '';
    list.innerHTML = data.scores.length
      ? data.scores.map((s, i) => `<li><span class="rk">${i + 1}</span>${avatar(s.user, 28)}<a href="#/profile/${s.user.id}">${esc(s.user.username)}</a><b>${fmtFull(s.score)}${unit}</b></li>`).join('')
      : '<li class="muted">No scores yet. Be the first!</li>';
  } catch {
    list.innerHTML = '<li class="muted">Leaderboard unavailable right now.</li>';
  }
}

export async function renderGame(view, ctx) {
  const id = Number(ctx.segs[1]);
  if (!Number.isSafeInteger(id) || id < 1) throw Object.assign(new Error('That game link is not valid.'), { status: 404 });

  view.innerHTML = '<div class="gp-head sk-detail"><div class="gp-cover sk"></div><div class="gp-info"><div class="sk line w40"></div><div class="sk line w70 tall"></div><div class="sk line w50"></div></div></div>';
  const { game, similar } = await api(`/api/games/${id}`);
  if (!ctx.isCurrent()) return;

  document.title = `${game.title} · Plaza`;
  view.innerHTML = detailHTML(game, similar);
  syncFavButtons();
  watchGame(id);
  loadScores(game);

  // ----- chat -----
  const log = $('#chat-log');
  const addMessage = (m) => {
    const row = document.createElement('div');
    row.className = 'chat-msg';
    row.innerHTML = `${avatar(m.user, 24)}<div><a href="#/profile/${m.user.id}"><b>${esc(m.user.username)}</b></a> <span>${esc(m.text)}</span></div>`;
    log.append(row);
    log.scrollTop = log.scrollHeight;
  };
  log.innerHTML = '<p class="muted small-note">Chat with everyone on this game page. Be kind.</p>';
  const onHistory = (e) => { if (e.detail.gameId === id) e.detail.messages.forEach(addMessage); };
  const onMessage = (e) => { if (e.detail.gameId === id) addMessage(e.detail); };
  const onViewers = (e) => {
    if (e.detail.gameId !== id) return;
    const el = $('#viewers-count');
    if (el) el.textContent = e.detail.count;
  };
  window.addEventListener('chat:history', onHistory);
  window.addEventListener('chat:message', onMessage);
  window.addEventListener('viewers:updated', onViewers);
  $('#chat-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const input = $('#chat-input');
    const text = input.value.trim();
    if (text) sendChat(id, text);
    input.value = '';
  });

  // ----- playing -----
  let frameLive = false;
  let roomCode = null;
  const stage = $('#stage');

  const onMessageFromFrame = async (e) => {
    const frame = $('#game-frame');
    if (!frame || e.origin !== location.origin || e.source !== frame.contentWindow || !e.data || !e.data.plaza) return;
    if (e.data.type === 'room') {
      roomCode = typeof e.data.code === 'string' ? e.data.code.slice(0, 8) : null;
      const chip = $('#room-chip');
      chip.hidden = !roomCode;
      chip.textContent = roomCode ? `Room ${roomCode}` : '';
      $('#copy-invite').hidden = !roomCode;
    } else if (e.data.type === 'score' && state.user && game.scoreOrder && e.data.slug === game.slug) {
      const value = Number(e.data.value);
      if (!Number.isInteger(value) || value < 0 || value > 1000000) return;
      try {
        const { best } = await api(`/api/games/${id}/scores`, { method: 'POST', body: { score: value } });
        toast(`Score ${fmtFull(value)} submitted. Your best: ${fmtFull(best)}.`, 'success');
        loadScores(game);
      } catch {
        /* a failed score never interrupts play */
      }
    }
  };
  window.addEventListener('message', onMessageFromFrame);

  function startPlaying(room) {
    if (frameLive) return;
    frameLive = true;
    stage.hidden = false;
    stage.innerHTML = frameHTML(game);
    const frame = $('#game-frame');
    if (game.kind === 'external') {
      // Sandboxed: the community game cannot touch Plaza's page, storage or session.
      frame.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms allow-popups allow-pointer-lock allow-modals');
      frame.setAttribute('referrerpolicy', 'no-referrer');
      frame.src = game.url;
    } else {
      const q = new URLSearchParams();
      if (state.user) q.set('name', state.user.username);
      if (room) q.set('room', room);
      frame.src = `${game.playPath}?${q}`;
    }
    $('#play-btn span').textContent = 'Restart game';
    stage.scrollIntoView({ behavior: 'smooth', block: 'start' });
    api(`/api/recent/${id}`, { method: 'POST' })
      .then(() => {
        const plays = $('#plays-count');
        if (plays) plays.textContent = fmtFull(Number(plays.textContent.replace(/,/g, '')) + 1);
        emit('recent:changed');
      })
      .catch(() => {});
  }
  function stopPlaying() {
    frameLive = false;
    roomCode = null;
    stage.hidden = true;
    stage.innerHTML = '';
    $('#play-btn span').textContent = 'Play now';
  }

  view.addEventListener('click', async (e) => {
    if (e.target.closest('#play-btn')) {
      if (frameLive) stopPlaying();
      startPlaying();
    } else if (e.target.closest('#quit-btn')) {
      stopPlaying();
    } else if (e.target.closest('#fs-btn')) {
      const wrap = $('.frame-wrap');
      if (wrap && wrap.requestFullscreen) wrap.requestFullscreen().catch(() => {});
    } else if (e.target.closest('#copy-invite') && roomCode) {
      const link = `${location.origin}/#/game/${id}?room=${roomCode}`;
      try {
        await navigator.clipboard.writeText(link);
        toast('Invite link copied. Send it to a friend.', 'success');
      } catch {
        toast(link, 'info', { ms: 9000 });
      }
    } else if (e.target.closest('#report-btn')) {
      try {
        await api(`/api/games/${id}/report`, { method: 'POST' });
        toast('Thanks. Enough reports hide a game automatically.', 'success');
      } catch (err) {
        toast(err.message, 'error');
      }
    } else if (e.target.closest('#delete-btn')) {
      if (!confirm(`Delete “${game.title}”? This cannot be undone.`)) return;
      try {
        await api(`/api/games/${id}`, { method: 'DELETE' });
        toast('Game deleted.', 'success');
        navigate('#/add');
      } catch (err) {
        toast(err.message, 'error');
      }
    }
  });

  if (ctx.params.get('play') === '1' || ctx.params.get('room')) startPlaying(ctx.params.get('room'));

  return () => {
    window.removeEventListener('chat:history', onHistory);
    window.removeEventListener('chat:message', onMessage);
    window.removeEventListener('viewers:updated', onViewers);
    window.removeEventListener('message', onMessageFromFrame);
    unwatchGame(id);
    document.title = SITE_TITLE;
  };
}

// ---------------------------------------------------------------------------
// Browse and search
// ---------------------------------------------------------------------------

const SORT_OPTIONS = [['popular', 'Most played'], ['live', 'Online now'], ['newest', 'Newest'], ['name', 'A to Z']];
const KIND_OPTIONS = [['', 'All games'], ['builtin', 'Plaza originals'], ['external', 'Community games']];
const PLAYER_OPTIONS = [['', 'Any'], ['solo', 'Solo friendly'], ['multi', 'Multiplayer']];
const options = (list, current) => list.map(([v, l]) => `<option value="${esc(v)}"${String(current) === v ? ' selected' : ''}>${esc(l)}</option>`).join('');

export async function renderBrowse(view, ctx) {
  const p = ctx.params;
  const f = { q: (p.get('q') || '').trim(), sort: p.get('sort') || '', category: p.get('category') || '', kind: p.get('kind') || '', players: p.get('players') || '' };

  view.innerHTML = `
    <div class="page-head"><h1>${f.q ? `Results for “${esc(f.q)}”` : f.category ? esc(f.category) : 'Discover'}</h1><p id="browse-count">Loading…</p></div>
    <form class="filters panel" id="filters">
      <label>Sort by<select name="sort">${options(f.q ? [['', 'Best match'], ...SORT_OPTIONS] : SORT_OPTIONS, f.sort)}</select></label>
      <label>Category<select name="category" id="cat-select"><option value="">All categories</option>${f.category ? `<option value="${esc(f.category)}" selected>${esc(f.category)}</option>` : ''}</select></label>
      <label>Type<select name="kind">${options(KIND_OPTIONS, f.kind)}</select></label>
      <label>Players<select name="players">${options(PLAYER_OPTIONS, f.players)}</select></label>
      <button class="btn btn-ghost" type="button" id="clear-filters">Clear</button>
    </form>
    <div id="browse-results" class="grid">${skeletonCards(8)}</div>`;

  const form = $('#filters');
  form.addEventListener('change', () => {
    const data = new FormData(form);
    const next = new URLSearchParams();
    if (f.q) next.set('q', f.q);
    for (const key of ['sort', 'category', 'kind', 'players']) if (data.get(key)) next.set(key, data.get(key));
    const qs = next.toString();
    navigate(`#/browse${qs ? `?${qs}` : ''}`);
  });
  $('#clear-filters').addEventListener('click', () => navigate(`#/browse${f.q ? `?q=${encodeURIComponent(f.q)}` : ''}`));

  api('/api/games/categories')
    .then(({ categories }) => {
      const select = $('#cat-select');
      if (!ctx.isCurrent() || !select) return;
      select.innerHTML = `<option value="">All categories</option>${categories.map((c) => `<option value="${esc(c.name)}"${c.name === f.category ? ' selected' : ''}>${esc(c.name)} (${c.count})</option>`).join('')}`;
    })
    .catch(() => {});

  const query = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) if (v) query.set(k, v);
  const data = await api(`/api/games/search?${query}`);
  if (!ctx.isCurrent()) return;
  const results = $('#browse-results');
  $('#browse-count').textContent = `${fmtFull(data.total)} ${data.total === 1 ? 'game' : 'games'}`;
  if (!data.results.length) {
    results.className = '';
    results.innerHTML = `<div class="state-box"><div class="state-icon">${icon('search', 28)}</div><h2>No games found</h2><p>Try different words or remove a filter. Or add the game you are looking for.</p><a class="btn btn-primary" href="#/add">Add a game</a></div>`;
    return;
  }
  results.innerHTML = data.results.map(gameCard).join('');
  syncFavButtons();
}

// ---------------------------------------------------------------------------
// Categories
// ---------------------------------------------------------------------------

export async function renderCategories(view, ctx) {
  view.innerHTML = `<div class="page-head"><h1>Categories</h1><p>Pick a genre.</p></div><div class="cat-grid">${Array.from({ length: 8 }, () => '<div class="cat-tile sk"></div>').join('')}</div>`;
  const { categories } = await api('/api/games/categories');
  if (!ctx.isCurrent()) return;
  emit('categories:loaded', categories);
  view.innerHTML = `
    <div class="page-head"><h1>Categories</h1><p>Pick a genre.</p></div>
    <div class="cat-grid">${categories
      .map(
        (c) => `
      <a class="cat-tile" href="#/browse?category=${encodeURIComponent(c.name)}" style="--hue:${hueFor(c.name)}">
        <span class="cat-emoji" aria-hidden="true">${esc(c.emoji)}</span>
        <span class="cat-name">${esc(c.name)}<small>${c.count} ${c.count === 1 ? 'game' : 'games'}</small></span>
      </a>`
      )
      .join('')}</div>`;
}

// ---------------------------------------------------------------------------
// Favourites and recently played
// ---------------------------------------------------------------------------

function emptyState(iconName, title, message) {
  return `<div class="state-box"><div class="state-icon">${icon(iconName, 28)}</div><h2>${esc(title)}</h2><p>${esc(message)}</p><a class="btn btn-primary" href="#/browse">Discover games</a></div>`;
}

export async function renderFavourites(view, ctx) {
  view.innerHTML = `<div class="page-head"><h1>Favourites</h1><p>Your saved games.</p></div><div class="grid">${skeletonCards(6)}</div>`;
  const { favourites } = await api('/api/favourites');
  if (!ctx.isCurrent()) return;
  const draw = (list) => {
    view.innerHTML = `<div class="page-head"><h1>Favourites</h1><p>${list.length} saved ${list.length === 1 ? 'game' : 'games'}</p></div>${
      list.length ? `<div class="grid" id="fav-grid">${list.map(gameCard).join('')}</div>` : emptyState('heart', 'No favourites yet', 'Tap the heart on any game to keep it here.')
    }`;
    syncFavButtons();
  };
  draw(favourites);
  const onChange = () => {
    const remaining = favourites.filter((g) => state.favouriteIds.has(g.id));
    if (remaining.length !== $$('#fav-grid .card').length) draw(remaining);
  };
  window.addEventListener('favourites:changed', onChange);
  return () => window.removeEventListener('favourites:changed', onChange);
}

export async function renderRecent(view, ctx) {
  view.innerHTML = `<div class="page-head"><h1>Recently played</h1><p>Games you played on Plaza.</p></div><div class="grid">${skeletonCards(6)}</div>`;
  const { recent } = await api('/api/recent');
  if (!ctx.isCurrent()) return;
  view.innerHTML = `
    <div class="page-head split-head"><div><h1>Recently played</h1><p>${recent.length ? 'Newest first.' : 'Games you play show up here.'}</p></div>
      ${recent.length ? `<button class="btn btn-ghost" type="button" id="clear-recent">${icon('trash', 16)}<span>Clear history</span></button>` : ''}</div>
    ${recent.length ? `<div class="grid">${recent.map(gameCard).join('')}</div>` : emptyState('clock', 'Nothing played yet', 'Press Play on any game and it will be remembered here.')}`;
  syncFavButtons();
  const clear = $('#clear-recent');
  if (clear) {
    clear.addEventListener('click', async () => {
      try {
        await api('/api/recent', { method: 'DELETE' });
        toast('Play history cleared.', 'success');
        ctx.reload();
      } catch (err) {
        toast(err.message, 'error');
      }
    });
  }
}

// ---------------------------------------------------------------------------
// Add a game by link
// ---------------------------------------------------------------------------

export async function renderAdd(view, ctx) {
  view.innerHTML = '<div class="page-head"><h1>Add a game</h1><p>Loading…</p></div>';
  const [{ genres, emojis }, mine] = await Promise.all([api('/api/games/options'), api('/api/games/mine')]);
  if (!ctx.isCurrent()) return;

  view.innerHTML = `
    <div class="page-head"><h1>Add a game</h1><p>Paste a link to a game that runs in a web browser. Everyone on Plaza can then play it here.</p></div>
    <div class="add-layout">
      <form class="panel add-form" id="add-form" novalidate>
        <label><span>Game link</span><input name="url" type="url" inputmode="url" required maxlength="500" placeholder="https://example.com/my-game" autocomplete="off"><small>Must start with https:// and be hosted on another website.</small></label>
        <label><span>Title</span><input name="title" required minlength="3" maxlength="60" placeholder="Space Blasters"></label>
        <label><span>Description <span class="muted">(optional)</span></span><textarea name="description" maxlength="500" rows="3" placeholder="What is it, and how do you play?"></textarea></label>
        <label><span>Genre</span><select name="genre">${genres.map((g) => `<option>${esc(g)}</option>`).join('')}</select></label>
        <fieldset><legend>Icon</legend><div class="emoji-grid">${emojis.map((e, i) => `<label class="emoji-opt"><input type="radio" name="emoji" value="${esc(e)}"${i === 0 ? ' checked' : ''}><span>${esc(e)}</span></label>`).join('')}</div></fieldset>
        <label class="check"><input type="checkbox" name="agree" required><span>I own this game or have permission to share it, and it is safe for everyone. I understand it can be hidden if people report it.</span></label>
        <p class="form-error" id="add-error" role="alert" hidden></p>
        <button class="btn btn-primary lg" type="submit">${icon('plus', 18)}<span>Add to Plaza</span></button>
      </form>
      <aside class="add-side">
        <div class="panel"><h2>Preview</h2><div id="add-preview"></div></div>
        <div class="panel tips"><h2>Good to know</h2><ul>
          <li>Some websites refuse to be shown inside other sites. If yours is one of them, players get an <b>Open in new tab</b> button instead.</li>
          <li>Your game runs in a sandboxed frame. It cannot read Plaza or anyone's account.</li>
          <li>Multiplayer inside a community game is up to that game. On Plaza, players can chat on its page.</li>
          <li>You can add up to ${mine.limit} games and delete them any time.</li>
        </ul></div>
      </aside>
    </div>
    <section class="section"><div class="section-head"><div><h2>Your games</h2></div></div>
      ${mine.games.length ? `<div class="grid">${mine.games.map(gameCard).join('')}</div>` : '<p class="empty-line panel">You have not added any games yet.</p>'}
    </section>`;
  syncFavButtons();

  const form = $('#add-form');
  const errorBox = $('#add-error');
  const hostOf = (u) => {
    try {
      return new URL(u).hostname;
    } catch {
      return 'your-site.com';
    }
  };
  const renderPreview = () => {
    const d = Object.fromEntries(new FormData(form));
    const game = { id: 0, title: d.title || 'Your game title', emoji: d.emoji, description: d.description || 'Your description appears here.', genre: d.genre, kind: 'external', host: hostOf(d.url), minPlayers: 1, maxPlayers: 1, plays: 0, live: 0 };
    $('#add-preview').innerHTML = gameCard(game).replace(/href="[^"]*"/g, 'href="#/add"').replace(/<button[^>]*data-fav[\s\S]*?<\/button>/, '');
  };
  form.addEventListener('input', renderPreview);
  renderPreview();

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    errorBox.hidden = true;
    const d = Object.fromEntries(new FormData(form));
    if (!d.agree) {
      errorBox.textContent = 'Please confirm you have permission to share this game.';
      errorBox.hidden = false;
      return;
    }
    const button = $('button[type="submit"]', form);
    button.disabled = true;
    try {
      const { game } = await api('/api/games', { method: 'POST', body: { url: d.url, title: d.title, description: d.description, genre: d.genre, emoji: d.emoji } });
      toast('Your game is live on Plaza!', 'success');
      navigate(`#/game/${game.id}`);
    } catch (err) {
      errorBox.textContent = err.message;
      errorBox.hidden = false;
      button.disabled = false;
    }
  });
}
