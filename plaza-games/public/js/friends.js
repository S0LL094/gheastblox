// Friends page: search players, manage requests, see who is online and what they played last.

import { state, api, esc, icon, avatar, presenceDot, applyPresence, timeAgo, toast, cover, $, emit } from './util.js';

// One place for every friend action, used by this page and by profile pages.
export async function friendAction(action, id) {
  switch (action) {
    case 'add':
      await api('/api/friends/request', { method: 'POST', body: { userId: id } });
      toast('Friend request sent.', 'success');
      break;
    case 'accept':
      await api(`/api/friends/${id}/accept`, { method: 'POST' });
      toast('Friend added.', 'success');
      break;
    case 'decline':
      await api(`/api/friends/${id}/decline`, { method: 'POST' });
      break;
    case 'cancel':
      await api(`/api/friends/requests/${id}`, { method: 'DELETE' });
      break;
    case 'remove':
      await api(`/api/friends/${id}`, { method: 'DELETE' });
      toast('Friend removed.', 'info');
      break;
    default:
      return;
  }
  emit('friends:changed');
}

const statusLine = (f) =>
  `<span class="status" data-presence-label="${f.id}">${f.online ? 'Online' : 'Offline'}</span>`;

function friendRow(f) {
  const played = f.lastPlayed
    ? `<a class="played" href="#/game/${f.lastPlayed.gameId}">Played ${esc(f.lastPlayed.title)} · ${timeAgo(f.lastPlayed.playedAt)}</a>`
    : '<span class="muted">No games launched yet</span>';
  return `
    <li class="person">
      <a class="person-av" href="#/profile/${f.id}">${avatar(f, 44)}${presenceDot(f.id, f.online)}</a>
      <div class="person-main"><a class="person-name" href="#/profile/${f.id}">${esc(f.username)}</a>${statusLine(f)}${played}</div>
      <button class="icon-btn sm danger" type="button" data-fa="remove" data-id="${f.id}" aria-label="Remove ${esc(f.username)} from friends" title="Remove friend">${icon('x', 16)}</button>
    </li>`;
}

function requestRow(r, kind) {
  return `
    <li class="person">
      <a class="person-av" href="#/profile/${r.id}">${avatar(r, 40)}</a>
      <div class="person-main"><a class="person-name" href="#/profile/${r.id}">${esc(r.username)}</a><span class="muted">${kind === 'incoming' ? 'wants to be your friend' : 'request sent'} · ${timeAgo(r.createdAt)}</span></div>
      <div class="person-actions">
        ${
          kind === 'incoming'
            ? `<button class="btn btn-primary sm" type="button" data-fa="accept" data-id="${r.requestId}">Accept</button><button class="btn btn-ghost sm" type="button" data-fa="decline" data-id="${r.requestId}">Decline</button>`
            : `<button class="btn btn-ghost sm" type="button" data-fa="cancel" data-id="${r.requestId}">Cancel</button>`
        }
      </div>
    </li>`;
}

function activityItem(f) {
  const g = f.lastPlayed;
  return `
    <a class="activity" href="#/game/${g.gameId}">
      <span class="activity-thumb">${cover(g)}</span>
      <span class="activity-text">${avatar(f, 22)}<span><b>${esc(f.username)}</b> played <b>${esc(g.title)}</b><small>${timeAgo(g.playedAt)}</small></span></span>
    </a>`;
}

function searchResultRow(u) {
  const action = {
    none: `<button class="btn btn-primary sm" type="button" data-fa="add" data-id="${u.id}">${icon('userPlus', 16)}<span>Add friend</span></button>`,
    outgoing: '<span class="tag">Request sent</span>',
    incoming: `<a class="btn btn-ghost sm" href="#/friends">Respond to request</a>`,
    friends: '<span class="tag good">Friends</span>',
  }[u.relation];
  return `
    <li class="person">
      <a class="person-av" href="#/profile/${u.id}">${avatar(u, 40)}${presenceDot(u.id, u.online)}</a>
      <div class="person-main"><a class="person-name" href="#/profile/${u.id}">${esc(u.username)}</a>${statusLine(u)}</div>
      <div class="person-actions">${action}</div>
    </li>`;
}

export async function renderFriends(view, ctx) {
  view.innerHTML = `
    <div class="page-head"><h1>Friends</h1><p>See who is online and what they have been playing.</p></div>
    <div class="friends-layout">
      <div class="col">
        <section class="panel">
          <h2>Add friends</h2>
          <form id="friend-search" class="inline-form" role="search">
            <input type="search" id="friend-q" placeholder="Search by username" maxlength="20" autocomplete="off" aria-label="Search players by username">
          </form>
          <ul class="people" id="search-results" aria-live="polite"></ul>
          <p class="muted hint" id="search-hint">Type at least 2 letters of a username.</p>
        </section>
        <section class="panel" id="requests-panel" hidden></section>
      </div>
      <div class="col wide">
        <section class="panel"><h2>Friend activity</h2><div id="activity" class="activity-list"></div></section>
        <section class="panel"><h2 id="friends-title">Your friends</h2><ul class="people" id="friend-list"><li class="muted">Loading…</li></ul></section>
      </div>
    </div>`;

  let alive = true;

  async function load() {
    const data = await api('/api/friends');
    if (!alive || !ctx.isCurrent()) return;
    for (const f of data.friends) state.presence.set(f.id, f.online);

    const friends = [...data.friends].sort((a, b) => Number(state.presence.get(b.id)) - Number(state.presence.get(a.id)) || a.username.localeCompare(b.username));
    $('#friends-title').textContent = `Your friends (${friends.length})`;
    $('#friend-list').innerHTML = friends.length
      ? friends.map(friendRow).join('')
      : '<li class="empty-line">No friends yet. Search for a username to send your first request.</li>';

    const active = friends.filter((f) => f.lastPlayed).sort((a, b) => new Date(b.lastPlayed.playedAt) - new Date(a.lastPlayed.playedAt)).slice(0, 6);
    $('#activity').innerHTML = active.length ? active.map(activityItem).join('') : '<p class="empty-line">When your friends launch a game, it shows up here.</p>';

    const panel = $('#requests-panel');
    const hasRequests = data.incoming.length || data.outgoing.length;
    panel.hidden = !hasRequests;
    panel.innerHTML = hasRequests
      ? `<h2>Requests</h2><ul class="people">${data.incoming.map((r) => requestRow(r, 'incoming')).join('')}${data.outgoing.map((r) => requestRow(r, 'outgoing')).join('')}</ul>`
      : '';
    applyPresence(view);
  }

  async function search() {
    const q = $('#friend-q').value.trim();
    const list = $('#search-results');
    const hint = $('#search-hint');
    if (q.length < 2) {
      list.innerHTML = '';
      hint.hidden = false;
      hint.textContent = 'Type at least 2 letters of a username.';
      return;
    }
    try {
      const { users } = await api(`/api/users/search?q=${encodeURIComponent(q)}`);
      if ($('#friend-q').value.trim() !== q) return; // a newer search is already running
      list.innerHTML = users.map(searchResultRow).join('');
      hint.hidden = users.length > 0;
      hint.textContent = `No players found for “${q}”.`;
      applyPresence(view);
    } catch (err) {
      hint.hidden = false;
      hint.textContent = err.message;
    }
  }

  let timer;
  $('#friend-q').addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(search, 350);
  });
  $('#friend-search').addEventListener('submit', (e) => {
    e.preventDefault();
    clearTimeout(timer);
    search();
  });

  view.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-fa]');
    if (!btn) return;
    btn.disabled = true;
    try {
      await friendAction(btn.dataset.fa, Number(btn.dataset.id));
      if ($('#friend-q').value.trim().length >= 2) search();
    } catch (err) {
      toast(err.message, 'error');
      btn.disabled = false;
    }
  });

  const onChanged = () => load().catch(() => {});
  window.addEventListener('friends:changed', onChanged);

  await load();
  return () => {
    alive = false;
    clearTimeout(timer);
    window.removeEventListener('friends:changed', onChanged);
  };
}
