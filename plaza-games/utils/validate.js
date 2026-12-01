'use strict';

const { AppError } = require('./errors');
const { GENRES, EMOJIS } = require('../config/genres');

const USERNAME_RE = /^[A-Za-z0-9_]{3,20}$/;

function validateUsername(value) {
  if (typeof value !== 'string') throw new AppError(400, 'Username is required.');
  const username = value.trim();
  if (!USERNAME_RE.test(username)) {
    throw new AppError(400, 'Username must be 3 to 20 characters: letters, numbers and underscores only.');
  }
  return username;
}

function validatePassword(value) {
  if (typeof value !== 'string' || value.length < 8) {
    throw new AppError(400, 'Password must be at least 8 characters.');
  }
  // bcrypt only uses the first 72 bytes, so reject anything longer instead of silently truncating it.
  if (Buffer.byteLength(value, 'utf8') > 72) {
    throw new AppError(400, 'Password must be 72 bytes or fewer.');
  }
  return value;
}

function parsePositiveInt(value, label = 'id') {
  const str = String(value);
  if (!/^\d{1,15}$/.test(str)) throw new AppError(400, `Invalid ${label}.`);
  const n = Number(str);
  if (!Number.isSafeInteger(n) || n < 1) throw new AppError(400, `Invalid ${label}.`);
  return n;
}

function escapeLike(value) {
  return value.replace(/[\\%_]/g, (c) => `\\${c}`);
}

// Links to community games. Only public https addresses on other websites are allowed.
function validateGameUrl(raw, ownHosts = new Set()) {
  if (typeof raw !== 'string' || raw.length > 500) throw new AppError(400, 'Enter a full game link starting with https://');
  let url;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new AppError(400, 'Enter a full game link starting with https://');
  }
  if (url.protocol !== 'https:') throw new AppError(400, 'Only https:// links are allowed.');
  if (url.username || url.password) throw new AppError(400, 'Links with a username or password are not allowed.');
  const host = url.hostname.toLowerCase();
  const looksLocal =
    !host.includes('.') || host.includes(':') || /^\d+\.\d+\.\d+\.\d+$/.test(host) ||
    host.endsWith('.local') || host.endsWith('.internal') || host.endsWith('.localhost');
  if (looksLocal) throw new AppError(400, 'Use a public website address, not an IP or local address.');
  if (ownHosts.has(host)) throw new AppError(400, 'Add games hosted on other websites. This site’s own pages cannot be added.');
  return url.toString();
}

function validateGameInput(body, ownHosts) {
  const b = body || {};
  const title = typeof b.title === 'string' ? b.title.replace(/\s+/g, ' ').trim() : '';
  if (title.length < 3 || title.length > 60) throw new AppError(400, 'Title must be 3 to 60 characters.');
  const description = typeof b.description === 'string' ? b.description.trim() : '';
  if (description.length > 500) throw new AppError(400, 'Description can be up to 500 characters.');
  const genre = GENRES.includes(b.genre) ? b.genre : null;
  if (!genre) throw new AppError(400, 'Choose a genre from the list.');
  const emoji = EMOJIS.includes(b.emoji) ? b.emoji : null;
  if (!emoji) throw new AppError(400, 'Choose an icon from the list.');
  return { title, description, genre, emoji, url: validateGameUrl(b.url, ownHosts) };
}

module.exports = { validateUsername, validatePassword, parsePositiveInt, escapeLike, validateGameUrl, validateGameInput };
