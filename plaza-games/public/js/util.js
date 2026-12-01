// Shared state and helpers used by every view.

export const state = {
  token: null,
  user: null,
  avatars: [],
  favouriteIds: new Set(),
  presence: new Map(), // userId -> boolean, kept fresh by Socket.IO
  notifications: [],
  unread: 0,
  incomingRequests: 0,
  hub: { online: 0, members: 0, launches: [] },
};

try {
  state.token = localStorage.getItem('plaza_token');
} catch {
  state.token = null;
}

export function saveToken(token) {
  state.token = token || null;
  try {
    if (token) localStorage.setItem('plaza_token', token);
    else localStorage.removeItem('plaza_token');
  } catch {
    /* storage can be blocked in private mode; the session then lasts until the tab closes */
  }
}

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export const emit = (name, detail) => window.dispatchEvent(new CustomEvent(name, { detail }));

export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

export function fmtNum(n) {
  if (n === null || n === undefined || !Number.isFinite(n)) return '–';
  const units = [
    [1e9, 'B'],
    [1e6, 'M'],
    [1e3, 'K'],
  ];
  for (const [size, suffix] of units) {
    if (n >= size) {
      const v = n / size;
      return `${v >= 100 ? Math.round(v) : v.toFixed(1).replace(/\.0$/, '')}${suffix}`;
    }
  }
  return String(n);
}

export const fmtFull = (n) => (Number.isFinite(n) ? n.toLocaleString() : '–');

export function fmtDate(iso) {
  if (!iso) return '–';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '–' : d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

export function timeAgo(iso) {
  if (!iso) return '';
  const secs = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (secs < 45) return 'just now';
  const mins = Math.round(secs / 60);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days}d ago`;
  return fmtDate(iso);
}

export class ApiError extends Error {
  constructor(message, status, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function api(path, { method = 'GET', body } = {}) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (state.token) headers.Authorization = `Bearer ${state.token}`;

  let res;
  try {
    res = await fetch(path, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
  } catch {
    throw new ApiError('Could not reach the server. Check your connection and try again.', 0, 'network');
  }
  if (res.status === 204) return null;

  let data = null;
  try {
    data = await res.json();
  } catch {
    /* non-JSON error body */
  }
  if (!res.ok) {
    if (res.status === 401 && state.token && data && data.code === 'unauthenticated') emit('auth:expired');
    throw new ApiError((data && data.error) || `Request failed (${res.status}).`, res.status, data && data.code);
  }
  return data;
}

export function navigate(hash, { replace = false } = {}) {
  if (replace) location.replace(hash);
  else location.hash = hash;
}

// ---------------------------------------------------------------------------
// Icons (24px grid, stroke based)
// ---------------------------------------------------------------------------

const ICONS = {
  home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  compass: '<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5z"/>',
  heart: '<path d="M12 20.5s-8-4.6-8-10.4A4.6 4.6 0 0 1 12 7.5a4.6 4.6 0 0 1 8 2.6c0 5.8-8 10.4-8 10.4z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><circle cx="17" cy="9" r="2.5"/><path d="M17.5 14.2A5.5 5.5 0 0 1 21.5 20"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 21h4"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  play: '<path d="M7 4.5v15l13-7.5z"/>',
  trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H4v2a4 4 0 0 0 4 4M16 6h4v2a4 4 0 0 1-4 4M12 13v4M8 20h8M10 17h4"/>',
  thumb: '<path d="M7 11v9H4v-9zM7 11l4-7c1.5 0 2.5 1 2.5 2.5V9H19a2 2 0 0 1 2 2.3l-1.2 6.5A2 2 0 0 1 17.8 19H7"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  logout: '<path d="M9 4H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h4M16 8l4 4-4 4M20 12H9"/>',
  grid: '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  external: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
  sparkles: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z"/>',
  userPlus: '<circle cx="10" cy="8" r="4"/><path d="M3 21a7 7 0 0 1 14 0M19 8v6M16 11h6"/>',
  chevronLeft: '<path d="m15 5-7 7 7 7"/>',
  chevronRight: '<path d="m9 5 7 7-7 7"/>',
  arrowLeft: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  alert: '<path d="M12 3 2.5 20h19z"/><path d="M12 10v4M12 17.5v.5"/>',
  refresh: '<path d="M20 11a8 8 0 0 0-14.5-4M4 4v4h4M4 13a8 8 0 0 0 14.5 4M20 20v-4h-4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  flag: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
  maximize: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  send: '<path d="M4 12 20 4l-4 16-4-7z"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  gamepad: '<rect x="3" y="7" width="18" height="11" rx="4"/><path d="M8 10.5v4M6 12.5h4M16 11.5h.01M18 13.5h.01"/>',
};

export function icon(name, size = 20) {
  const paths = ICONS[name] || '';
  const filled = name === 'play' ? ' fill' : '';
  return `<svg class="ic${filled}" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${paths}</svg>`;
}

export function hydrateIcons(root = document) {
  $$('[data-icon]', root).forEach((el) => {
    if (!el.dataset.done) {
      el.innerHTML = icon(el.dataset.icon, Number(el.dataset.size) || 20);
      el.dataset.done = '1';
    }
  });
  $$('[data-icon-btn]', root).forEach((el) => {
    if (!el.dataset.done) {
      el.innerHTML = icon(el.dataset.iconBtn, 22);
      el.dataset.done = '1';
    }
  });
}

// ---------------------------------------------------------------------------
// Avatars, thumbnails, placeholders
// ---------------------------------------------------------------------------

export function avatar(user, size = 40) {
  const preset = state.avatars.find((a) => a.id === (user && user.avatar)) || state.avatars[0];
  const from = preset ? preset.from : '#19d68a';
  const to = preset ? preset.to : '#04783f';
  const glyph = preset ? preset.glyph : '🎮';
  return `<span class="avatar" style="--s:${size}px;background:linear-gradient(135deg,${esc(from)},${esc(to)})" aria-hidden="true">${glyph}</span>`;
}

export const presenceDot = (userId, online) =>
  `<span class="dot${online ? ' on' : ''}" data-presence="${userId}" title="${online ? 'Online' : 'Offline'}"></span>`;

export function applyPresence(root = document) {
  $$('[data-presence]', root).forEach((el) => {
    const online = state.presence.get(Number(el.dataset.presence));
    if (online === undefined) return;
    el.classList.toggle('on', online);
    el.title = online ? 'Online' : 'Offline';
  });
  $$('[data-presence-label]', root).forEach((el) => {
    const online = state.presence.get(Number(el.dataset.presenceLabel));
    if (online === undefined) return;
    el.textContent = online ? 'Online' : 'Offline';
    el.classList.toggle('is-online', online);
  });
}

export function hueFor(text) {
  let h = 0;
  for (const ch of String(text)) h = (h * 31 + ch.codePointAt(0)) % 360;
  return h;
}

// Generated cover art: a gradient from the game's title and its emoji. No remote images are ever loaded.
export function cover(game, size = '') {
  return `<div class="cover ${size}" style="--hue:${hueFor(game.title)}" aria-hidden="true"><span>${esc(game.emoji)}</span></div>`;
}

export function playersLabel(g) {
  if (g.kind === 'external') return g.host || 'Community game';
  if (g.maxPlayers <= 1) return 'Solo';
  return g.minPlayers === g.maxPlayers ? `${g.maxPlayers} players` : `${g.minPlayers}–${g.maxPlayers} players`;
}

// ---------------------------------------------------------------------------
// Toasts
// ---------------------------------------------------------------------------

export function toast(message, type = 'info', { href, ms = 4200 } = {}) {
  const host = $('#toasts');
  if (!host) return;
  const el = document.createElement(href ? 'a' : 'div');
  el.className = `toast ${type}`;
  el.setAttribute('role', type === 'error' ? 'alert' : 'status');
  if (href) el.href = href;
  el.textContent = message;
  host.appendChild(el);
  requestAnimationFrame(() => el.classList.add('show'));
  setTimeout(() => {
    el.classList.remove('show');
    setTimeout(() => el.remove(), 250);
  }, ms);
  while (host.children.length > 4) host.firstElementChild.remove();
}
