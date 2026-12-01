// Profile pages: your own (with avatar picker and log out) and other players'.

import { state, api, esc, icon, avatar, presenceDot, applyPresence, fmtDate, timeAgo, toast, navigate, emit, $, $$ } from './util.js';
import { gameCard, syncFavButtons } from './games.js';
import { friendAction } from './friends.js';
import { logout } from './auth.js';

function relationButtons(relation, user) {
  if (relation.status === 'self') return '';
  if (!state.user) return `<a class="btn btn-primary" href="#/login?next=${encodeURIComponent(location.hash)}">${icon('userPlus', 16)}<span>Log in to add friend</span></a>`;
  switch (relation.status) {
    case 'friends':
      return `<span class="tag good">${icon('check', 14)} Friends</span><button class="btn btn-ghost" type="button" data-fa="remove" data-id="${user.id}">Remove friend</button>`;
    case 'outgoing':
      return `<span class="tag">Request sent</span><button class="btn btn-ghost" type="button" data-fa="cancel" data-id="${relation.requestId}">Cancel request</button>`;
    case 'incoming':
      return `<button class="btn btn-primary" type="button" data-fa="accept" data-id="${relation.requestId}">Accept request</button><button class="btn btn-ghost" type="button" data-fa="decline" data-id="${relation.requestId}">Decline</button>`;
    default:
      return `<button class="btn btn-primary" type="button" data-fa="add" data-id="${user.id}">${icon('userPlus', 16)}<span>Add friend</span></button>`;
  }
}

function gamesSection(title, games, emptyMessage) {
  return `
    <section class="section">
      <div class="section-head"><div><h2>${title}</h2></div></div>
      ${games.length ? `<div class="grid">${games.map(gameCard).join('')}</div>` : `<p class="empty-line panel">${esc(emptyMessage)}</p>`}
    </section>`;
}

export async function renderProfile(view, ctx) {
  const idParam = ctx.segs[1] ? Number(ctx.segs[1]) : state.user && state.user.id;
  if (!idParam) {
    navigate('#/login?next=%23%2Fprofile', { replace: true });
    return;
  }
  if (!Number.isSafeInteger(idParam) || idParam < 1) throw Object.assign(new Error('That profile link is not valid.'), { status: 404 });

  view.innerHTML = '<div class="profile-head panel"><div class="sk avatar-sk"></div><div class="sk line w40 tall"></div></div>';
  const data = await api(`/api/users/${idParam}`);
  if (!ctx.isCurrent()) return;

  const { user, relation, favourites, recent } = data;
  const isSelf = relation.status === 'self';
  if (state.presence.get(user.id) === undefined) state.presence.set(user.id, user.online);
  const online = state.presence.get(user.id);

  const picker = isSelf
    ? `<section class="panel avatar-picker" id="avatar-picker" hidden>
         <h2>Choose your avatar</h2>
         <div class="avatar-grid">${state.avatars
           .map((a) => `<button type="button" class="avatar-opt${a.id === user.avatar ? ' selected' : ''}" data-avatar="${esc(a.id)}" aria-label="${esc(a.name)}" aria-pressed="${a.id === user.avatar}">${avatar({ avatar: a.id }, 56)}</button>`)
           .join('')}</div>
       </section>`
    : '';

  view.innerHTML = `
    <section class="profile-head panel">
      <div class="profile-av" id="profile-av">${avatar(user, 104)}${presenceDot(user.id, online)}</div>
      <div class="profile-main">
        <h1>${esc(user.username)}</h1>
        <p class="profile-meta">
          <span class="status${online ? ' is-online' : ''}" data-presence-label="${user.id}">${online ? 'Online' : 'Offline'}</span>
          ${!online && user.lastSeenAt ? `<span class="muted">Last seen ${timeAgo(user.lastSeenAt)}</span>` : ''}
        </p>
        <dl class="profile-facts">
          <div><dt>Player ID</dt><dd>${user.id}</dd></div>
          <div><dt>Joined</dt><dd>${fmtDate(user.createdAt)}</dd></div>
          <div><dt>Favourites</dt><dd>${favourites.length}</dd></div>
        </dl>
        <div class="profile-actions">
          ${
            isSelf
              ? `<button class="btn btn-ghost" type="button" id="edit-avatar">Change avatar</button><button class="btn btn-ghost" type="button" id="profile-logout">${icon('logout', 16)}<span>Log out</span></button>`
              : relationButtons(relation, user)
          }
        </div>
      </div>
    </section>
    ${picker}
    ${gamesSection('Favourite games', favourites, isSelf ? 'You have not favourited anything yet. Tap the heart on a game to save it.' : `${user.username} has no favourites yet.`)}
    ${
      recent !== null
        ? gamesSection('Recently played', recent, isSelf ? 'Games you play on Plaza show up here.' : `${user.username} has not launched any games yet.`)
        : `<section class="section"><div class="section-head"><div><h2>Recently played</h2></div></div><p class="empty-line panel">${icon('users', 16)} Recently played games are only visible to friends.</p></section>`
    }`;
  syncFavButtons();
  applyPresence(view);

  view.addEventListener('click', async (e) => {
    const fa = e.target.closest('[data-fa]');
    if (fa) {
      fa.disabled = true;
      try {
        await friendAction(fa.dataset.fa, Number(fa.dataset.id));
      } catch (err) {
        toast(err.message, 'error');
        fa.disabled = false;
      }
      return;
    }
    if (e.target.closest('#edit-avatar')) {
      const box = $('#avatar-picker');
      box.hidden = !box.hidden;
      return;
    }
    if (e.target.closest('#profile-logout')) {
      logout();
      return;
    }
    const opt = e.target.closest('[data-avatar]');
    if (opt) {
      try {
        const { user: updated } = await api('/api/users/me/avatar', { method: 'PATCH', body: { avatar: opt.dataset.avatar } });
        state.user = { ...state.user, avatar: updated.avatar };
        $('#profile-av').firstElementChild.outerHTML = avatar(updated, 104);
        $$('.avatar-opt').forEach((b) => {
          const on = b.dataset.avatar === updated.avatar;
          b.classList.toggle('selected', on);
          b.setAttribute('aria-pressed', String(on));
        });
        emit('profile:updated');
        toast('Avatar updated.', 'success');
      } catch (err) {
        toast(err.message, 'error');
      }
    }
  });

  // Keep the friend buttons in step with live changes (accepted requests, removals).
  const onChanged = () => {
    if (!isSelf && ctx.isCurrent()) ctx.reload();
  };
  window.addEventListener('friends:changed', onChanged);
  return () => window.removeEventListener('friends:changed', onChanged);
}
