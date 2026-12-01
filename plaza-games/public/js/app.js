// Entry point: hash router, page chrome wiring and start-up.

import { state, navigate, toast, hydrateIcons, $, $$ } from './util.js';
import { initAuth, renderLogin, renderRegister, requireLogin, endSession } from './auth.js';
import { initChrome, renderTopActions, refreshFriendBadge } from './chrome.js';
import { connectSocket } from './socket.js';
import {
  bindGameActions, renderHome, renderGame, renderBrowse, renderCategories,
  renderFavourites, renderRecent, renderAdd, stateBox, syncFavButtons,
} from './games.js';
import { renderFriends } from './friends.js';
import { renderProfile } from './profile.js';

const view = $('#view');
const SITE_TITLE = 'Plaza: play games together';

const routes = {
  '': { render: renderHome, nav: 'home' },
  browse: { render: renderBrowse, nav: 'browse' },
  categories: { render: renderCategories, nav: 'categories' },
  game: { render: renderGame, nav: '' },
  favourites: { render: renderFavourites, nav: 'favourites', auth: true },
  recent: { render: renderRecent, nav: 'recent', auth: true },
  add: { render: renderAdd, nav: 'add', auth: true },
  friends: { render: renderFriends, nav: 'friends', auth: true },
  profile: { render: renderProfile, nav: 'profile' },
  login: { render: renderLogin, nav: '' },
  register: { render: renderRegister, nav: '' },
};

let cleanup = null;
let routeToken = 0;

function parseHash() {
  const raw = location.hash.slice(1) || '/';
  const [pathPart, queryPart = ''] = raw.split('?');
  return { segs: pathPart.split('/').filter(Boolean), params: new URLSearchParams(queryPart) };
}

function setActiveNav(name) {
  $$('[data-nav]').forEach((a) => {
    const active = a.dataset.nav === name;
    a.classList.toggle('active', active);
    if (active) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
}

function showError(err) {
  const offline = err.code === 'network';
  const notFound = err.status === 404;
  view.innerHTML = stateBox({
    title: notFound ? 'We could not find that' : offline ? 'You appear to be offline' : 'Something went wrong',
    message: err.message || 'Please try again.',
    action: notFound ? null : 'Try again',
  });
  if (notFound) view.insertAdjacentHTML('beforeend', '<p class="center"><a class="btn btn-ghost" href="#/">Back to home</a></p>');
}

async function route() {
  const token = ++routeToken;
  if (cleanup) {
    try {
      cleanup();
    } catch {
      /* ignore cleanup errors */
    }
    cleanup = null;
  }

  const { segs, params } = parseHash();
  const entry = routes[segs[0] || ''];
  const ctx = { segs, params, isCurrent: () => token === routeToken, reload: () => route() };

  window.scrollTo({ top: 0 });
  document.title = SITE_TITLE;
  setActiveNav(entry ? entry.nav : '');

  const input = $('#search-input');
  if (input && document.activeElement !== input) input.value = segs[0] === 'browse' ? params.get('q') || '' : '';

  if (!entry) {
    showError(Object.assign(new Error('This page does not exist.'), { status: 404 }));
    return;
  }
  if (entry.auth && !requireLogin(ctx)) return;

  try {
    const result = await entry.render(view, ctx);
    if (typeof result === 'function') {
      if (ctx.isCurrent()) cleanup = result;
      else result();
    }
  } catch (err) {
    if (ctx.isCurrent()) showError(err);
  }
  if (ctx.isCurrent()) {
    hydrateIcons(view);
    view.focus({ preventScroll: true });
  }
}

function bindSearch() {
  const form = $('#search-form');
  const input = $('#search-input');
  let timer;
  const go = () => {
    const q = input.value.trim();
    const current = parseHash();
    const next = new URLSearchParams(current.segs[0] === 'browse' ? current.params : '');
    if (q) next.set('q', q);
    else next.delete('q');
    if (!q && current.segs[0] !== 'browse') return;
    const qs = next.toString();
    navigate(`#/browse${qs ? `?${qs}` : ''}`);
  };
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    clearTimeout(timer);
    go();
  });
  input.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (input.value.trim().length >= 2 || input.value.trim() === '') go();
    }, 450);
  });
}

function bindGlobalClicks() {
  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-retry]')) route();
    if (e.target.closest('[data-back]')) {
      if (history.length > 1) history.back();
      else navigate('#/');
    }
  });
}

async function boot() {
  hydrateIcons();
  bindGameActions();
  bindGlobalClicks();
  bindSearch();
  initChrome();

  window.addEventListener('hashchange', route);
  window.addEventListener('auth:expired', () => {
    if (!state.user) return;
    endSession();
    renderTopActions();
    refreshFriendBadge();
    connectSocket();
    toast('Your session expired. Please log in again.', 'info');
    navigate('#/login');
  });
  window.addEventListener('favourites:changed', syncFavButtons);

  await initAuth();
  renderTopActions();
  refreshFriendBadge();
  connectSocket();
  await route();
}

boot().catch((err) => {
  console.error(err);
  view.innerHTML = stateBox({ title: 'Plaza failed to start', message: 'Reload the page to try again.' });
});
