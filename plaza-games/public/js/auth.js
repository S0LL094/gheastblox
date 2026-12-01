// Session handling plus the login and register views.

import { state, api, saveToken, toast, navigate, emit, $ } from './util.js';
import { connectSocket } from './socket.js';

export async function initAuth() {
  try {
    const { avatars } = await api('/api/users/avatars');
    state.avatars = avatars;
  } catch {
    /* avatars fall back to the default gradient */
  }
  if (!state.token) return;
  try {
    const { user } = await api('/api/auth/me');
    state.user = user;
    await loadFavouriteIds();
  } catch (err) {
    // Only drop the session when the server says it is invalid, not when the network blips.
    if (err.status === 401) endSession();
  }
}

export async function loadFavouriteIds() {
  try {
    const { ids } = await api('/api/favourites/ids');
    state.favouriteIds = new Set(ids);
  } catch {
    state.favouriteIds = new Set();
  }
}

export function endSession() {
  saveToken(null);
  state.user = null;
  state.favouriteIds = new Set();
  state.notifications = [];
  state.unread = 0;
  state.incomingRequests = 0;
  state.presence = new Map();
}

export async function logout() {
  try {
    await api('/api/auth/logout', { method: 'POST' });
  } catch {
    /* the token is discarded either way */
  }
  endSession();
  connectSocket(); // reconnect as a guest so hub stats keep updating
  emit('session:changed');
  navigate('#/');
  toast('You are logged out.', 'success');
}

async function startSession({ token, user }, next) {
  saveToken(token);
  state.user = user;
  await loadFavouriteIds();
  connectSocket();
  emit('session:changed');
  navigate(next && next.startsWith('#/') ? next : '#/');
  toast(`Welcome, ${user.username}!`, 'success');
}

function authView(mode) {
  const isLogin = mode === 'login';
  return async function render(view, ctx) {
    if (state.user) {
      navigate('#/', { replace: true });
      return;
    }
    const next = ctx.params.get('next') || '';
    view.innerHTML = `
      <div class="auth-wrap">
        <div class="auth-card">
          <img src="/assets/logo.svg" alt="" width="48" height="48">
          <h1>${isLogin ? 'Welcome back' : 'Create your account'}</h1>
          <p class="auth-sub">${isLogin ? 'Log in to see your favourites, friends and play history.' : 'Pick a username and password. No email address needed.'}</p>
          <form id="auth-form" novalidate>
            <label>Username
              <input name="username" type="text" autocomplete="username" autocapitalize="none" spellcheck="false" required minlength="3" maxlength="20" pattern="[A-Za-z0-9_]{3,20}">
              ${isLogin ? '' : '<small>3 to 20 characters. Letters, numbers and underscores.</small>'}
            </label>
            <label>Password
              <input name="password" type="password" autocomplete="${isLogin ? 'current-password' : 'new-password'}" required minlength="${isLogin ? 1 : 8}" maxlength="72">
              ${isLogin ? '' : '<small>At least 8 characters.</small>'}
            </label>
            ${isLogin ? '' : '<label>Confirm password<input name="confirm" type="password" autocomplete="new-password" required maxlength="72"></label>'}
            <p class="form-error" id="auth-error" role="alert" hidden></p>
            <button class="btn btn-primary btn-block" type="submit">${isLogin ? 'Log in' : 'Create account'}</button>
          </form>
          <p class="auth-alt">${isLogin ? `New to Plaza? <a href="#/register${next ? `?next=${encodeURIComponent(next)}` : ''}">Create an account</a>` : `Already have an account? <a href="#/login${next ? `?next=${encodeURIComponent(next)}` : ''}">Log in</a>`}</p>
        </div>
      </div>`;

    const form = $('#auth-form');
    const errorBox = $('#auth-error');
    const showError = (msg) => {
      errorBox.textContent = msg;
      errorBox.hidden = false;
    };
    $('input[name="username"]', form).focus();

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      errorBox.hidden = true;
      const data = Object.fromEntries(new FormData(form));
      const username = String(data.username || '').trim();
      if (!/^[A-Za-z0-9_]{3,20}$/.test(username)) return showError('Username must be 3 to 20 characters: letters, numbers and underscores only.');
      if (!isLogin) {
        if (String(data.password).length < 8) return showError('Password must be at least 8 characters.');
        if (data.password !== data.confirm) return showError('The two passwords do not match.');
      } else if (!data.password) {
        return showError('Enter your password.');
      }

      const button = $('button[type="submit"]', form);
      button.disabled = true;
      button.textContent = isLogin ? 'Logging in…' : 'Creating account…';
      try {
        const result = await api(`/api/auth/${isLogin ? 'login' : 'register'}`, {
          method: 'POST',
          body: { username, password: data.password },
        });
        await startSession(result, next);
      } catch (err) {
        showError(err.message);
        button.disabled = false;
        button.textContent = isLogin ? 'Log in' : 'Create account';
      }
    });
  };
}

export const renderLogin = authView('login');
export const renderRegister = authView('register');

// Pages that need an account send guests to the login form, then bring them back.
export function requireLogin(ctx) {
  if (state.user) return true;
  const next = encodeURIComponent(location.hash || '#/');
  navigate(`#/login?next=${next}`, { replace: true });
  toast('Log in to use this page.', 'info');
  return false;
}

