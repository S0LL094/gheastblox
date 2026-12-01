// Top bar (notifications, profile menu), sidebar extras and bottom navigation.

import { state, api, esc, icon, avatar, timeAgo, hydrateIcons, toast, $, $$ } from './util.js';
import { logout } from './auth.js';

const NOTE_ICONS = {
  friend_request: 'userPlus',
  friend_accepted: 'users',
  friend_online: 'users',
  friend_activity: 'gamepad',
};

export function renderTopActions() {
  const host = $('#top-actions');
  const me = $('#bottom-me');
  if (!state.user) {
    host.innerHTML = '<a class="btn btn-ghost" href="#/login">Log in</a><a class="btn btn-primary" href="#/register">Sign up</a>';
    if (me) {
      me.setAttribute('href', '#/login');
      $('span', me).textContent = 'Log in';
    }
    return;
  }
  if (me) {
    me.setAttribute('href', '#/profile');
    $('span', me).textContent = 'Me';
  }
  host.innerHTML = `
    <div class="menu-wrap">
      <button class="icon-btn bell" id="bell-btn" type="button" aria-label="Notifications" aria-haspopup="true" aria-expanded="false">
        ${icon('bell', 22)}<span class="badge" id="bell-badge" hidden></span>
      </button>
      <div class="popover notif-panel" id="notif-panel" hidden></div>
    </div>
    <div class="menu-wrap">
      <button class="profile-btn" id="profile-btn" type="button" aria-haspopup="menu" aria-expanded="false">
        ${avatar(state.user, 36)}<span class="pname">${esc(state.user.username)}</span>
      </button>
      <div class="popover menu" id="profile-menu" role="menu" hidden>
        <a role="menuitem" href="#/profile">${icon('user', 18)}<span>My profile</span></a>
        <a role="menuitem" href="#/favourites">${icon('heart', 18)}<span>Favourites</span></a>
        <a role="menuitem" href="#/recent">${icon('clock', 18)}<span>Recently played</span></a>
        <a role="menuitem" href="#/friends">${icon('users', 18)}<span>Friends</span></a>
        <a role="menuitem" href="#/add">${icon('plus', 18)}<span>Add a game</span></a>
        <button role="menuitem" type="button" id="logout-btn">${icon('logout', 18)}<span>Log out</span></button>
      </div>
    </div>`;
  renderBell();
}

function renderBell() {
  const badge = $('#bell-badge');
  if (badge) {
    badge.hidden = state.unread === 0;
    badge.textContent = state.unread > 9 ? '9+' : String(state.unread);
  }
  const panel = $('#notif-panel');
  if (!panel) return;
  const items = state.notifications;
  panel.innerHTML = `
    <div class="pop-head"><b>Notifications</b>${items.length ? '<button type="button" class="link" id="clear-notes">Clear all</button>' : ''}</div>
    ${
      items.length
        ? `<ul>${items
            .map(
              (n) => `
          <li><a href="${esc(noteHref(n))}" data-note-link>
            <span class="note-ic">${icon(NOTE_ICONS[n.type] || 'bell', 18)}</span>
            <span><b>${esc(n.title)}</b><span>${esc(n.message)}</span><small>${timeAgo(n.createdAt)}</small></span>
          </a></li>`
            )
            .join('')}</ul>`
        : '<p class="pop-empty">You are all caught up. Friend requests and friend activity show up here.</p>'
    }`;
}

function noteHref(n) {
  if (n.type === 'friend_activity' && n.data && n.data.gameId) return `#/game/${n.data.gameId}`;
  if (n.type === 'friend_request') return '#/friends';
  return n.data && n.data.userId ? `#/profile/${n.data.userId}` : '#/friends';
}

function closePopovers(except) {
  $$('.popover').forEach((p) => {
    if (p !== except) {
      p.hidden = true;
      const trigger = p.previousElementSibling;
      if (trigger) trigger.setAttribute('aria-expanded', 'false');
    }
  });
}

function toggle(panelId, triggerEl) {
  const panel = $(panelId);
  if (!panel) return;
  const open = panel.hidden;
  closePopovers(open ? panel : null);
  panel.hidden = !open;
  triggerEl.setAttribute('aria-expanded', String(open));
  return open;
}

export async function refreshFriendBadge() {
  const badge = $('#friends-badge');
  if (!badge) return;
  if (!state.user) {
    badge.hidden = true;
    return;
  }
  try {
    const data = await api('/api/friends');
    state.incomingRequests = data.incoming.length;
    for (const f of data.friends) state.presence.set(f.id, f.online);
  } catch {
    return;
  }
  badge.hidden = state.incomingRequests === 0;
  badge.textContent = String(state.incomingRequests);
}

export function renderSideCategories(categories) {
  const section = $('#side-cats');
  if (!section || !categories || !categories.length) return;
  section.hidden = false;
  $('#side-cat-list').innerHTML = categories
    .slice(0, 8)
    .map((c) => `<a href="#/browse?category=${encodeURIComponent(c.name)}">${esc(c.name)}<small>${c.count}</small></a>`)
    .join('');
}

export function initChrome() {
  hydrateIcons();
  renderTopActions();

  document.addEventListener('click', (e) => {
    const bell = e.target.closest('#bell-btn');
    if (bell) {
      if (toggle('#notif-panel', bell)) {
        state.unread = 0;
        renderBell();
      }
      return;
    }
    const profile = e.target.closest('#profile-btn');
    if (profile) {
      toggle('#profile-menu', profile);
      return;
    }
    if (e.target.closest('#logout-btn')) {
      closePopovers();
      logout();
      return;
    }
    if (e.target.closest('#clear-notes')) {
      state.notifications = [];
      renderBell();
      return;
    }
    if (e.target.closest('#profile-menu a, [data-note-link]')) closePopovers();
    else if (!e.target.closest('.popover')) closePopovers();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closePopovers();
  });

  window.addEventListener('notifications:changed', renderBell);
  window.addEventListener('toast:notification', (e) => {
    const n = e.detail;
    toast(`${n.title}: ${n.message}`, 'info', { href: noteHref(n) });
  });
  window.addEventListener('categories:loaded', (e) => renderSideCategories(e.detail));
  window.addEventListener('session:changed', () => {
    renderTopActions();
    refreshFriendBadge();
  });
  window.addEventListener('friends:changed', refreshFriendBadge);
  window.addEventListener('profile:updated', renderTopActions);

  // Mobile drawer
  const close = () => document.body.classList.remove('nav-open');
  $('#menu-btn').addEventListener('click', () => document.body.classList.toggle('nav-open'));
  $('#scrim').addEventListener('click', close);
  window.addEventListener('hashchange', close);

  refreshFriendBadge();
}

