'use strict';

/** Reads games from PostgreSQL and builds the lists shown on the home page and in search. */

const { query } = require('../database/init');
const realtime = require('./realtime');

const COLS = `g.id, g.slug, g.title, g.description, g.kind, g.url, g.genre, g.emoji, g.min_players, g.max_players,
  g.featured, g.score_order, g.plays, g.created_at, g.creator_id, u.username AS creator_name`;
const FROM = 'FROM games g LEFT JOIN users u ON u.id = g.creator_id';

function toGame(row, live = new Map()) {
  const external = row.kind === 'external';
  let host = null;
  if (external) {
    try {
      host = new URL(row.url).hostname;
    } catch {
      host = null;
    }
  }
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    description: row.description,
    kind: row.kind,
    url: external ? row.url : null,
    host,
    playPath: external ? null : `/games/${row.slug}/index.html`,
    genre: row.genre,
    emoji: row.emoji,
    minPlayers: row.min_players,
    maxPlayers: row.max_players,
    featured: row.featured,
    scoreOrder: row.score_order,
    plays: row.plays,
    live: live.get(row.id) || 0,
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at,
    creator: row.creator_id ? { id: row.creator_id, username: row.creator_name } : null,
    ...(row.saved_at ? { savedAt: row.saved_at } : {}),
  };
}

async function listVisible(limit = 1000) {
  const { rows } = await query(`SELECT ${COLS} ${FROM} WHERE g.hidden = FALSE ORDER BY g.id LIMIT $1`, [limit]);
  const live = realtime.viewerCounts();
  return rows.map((r) => toGame(r, live));
}

async function getVisible(id) {
  const { rows } = await query(`SELECT ${COLS} ${FROM} WHERE g.id = $1 AND g.hidden = FALSE`, [id]);
  return rows[0] ? toGame(rows[0], realtime.viewerCounts()) : null;
}

const SAVED = { favourites: 'created_at', recently_played: 'played_at' };

// Games a user saved (favourites) or launched (recently_played), newest first.
async function listSaved(table, userId, limit = 100) {
  const col = SAVED[table];
  if (!col) throw new Error('Unknown table');
  const { rows } = await query(
    `SELECT ${COLS}, t.${col} AS saved_at
       FROM ${table} t JOIN games g ON g.id = t.game_id LEFT JOIN users u ON u.id = g.creator_id
      WHERE t.user_id = $1 AND g.hidden = FALSE ORDER BY t.${col} DESC LIMIT $2`,
    [userId, limit]
  );
  const live = realtime.viewerCounts();
  return rows.map((r) => toGame(r, live));
}

const byId = (a, b) => a.id - b.id;
const SORTS = {
  popular: (a, b) => b.plays - a.plays || b.live - a.live || byId(a, b),
  live: (a, b) => b.live - a.live || b.plays - a.plays || byId(a, b),
  newest: (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || b.id - a.id,
  name: (a, b) => a.title.localeCompare(b.title),
};
const sorted = (list, key) => [...list].sort(SORTS[key] || SORTS.popular);

function buildCategories(games) {
  const counts = new Map();
  for (const g of games) counts.set(g.genre, (counts.get(g.genre) || 0) + 1);
  return [...counts.entries()]
    .map(([name, count]) => ({ name, count, emoji: games.find((g) => g.genre === name).emoji }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

function buildOverview(all, { favouriteIds = new Set() } = {}) {
  const featured = all.filter((g) => g.featured).slice(0, 6);
  const top10 = sorted(all, 'popular').slice(0, 10).map((g, i) => ({ ...g, rank: i + 1 }));
  const newest = sorted(all, 'newest').slice(0, 20);
  const community = sorted(all.filter((g) => g.kind === 'external'), 'newest').slice(0, 20);

  const favGenres = new Set(all.filter((g) => favouriteIds.has(g.id)).map((g) => g.genre));
  const pool = all.filter((g) => !favouriteIds.has(g.id));
  const personal = favGenres.size ? sorted(pool.filter((g) => favGenres.has(g.genre)), 'popular') : [];
  const recommended = (personal.length >= 3 ? personal : sorted(pool, 'popular')).slice(0, 12);

  return {
    featured: featured.length ? featured : top10.slice(0, 5),
    top10,
    newest,
    community,
    recommended,
    recommendedReason: personal.length >= 3 ? 'favourites' : 'popular',
    categories: buildCategories(all),
    totals: { games: all.length, community: all.filter((g) => g.kind === 'external').length },
  };
}

function search(all, { q = '', sort, category = '', kind = '', players = '' } = {}) {
  let list = all;
  const needle = q.trim().toLowerCase();
  if (needle) {
    list = list.filter((g) =>
      [g.title, g.description, g.genre, g.creator && g.creator.username, g.host].some((f) => f && f.toLowerCase().includes(needle))
    );
  }
  if (category) list = list.filter((g) => g.genre.toLowerCase() === category.toLowerCase());
  if (kind === 'builtin' || kind === 'external') list = list.filter((g) => g.kind === kind);
  if (players === 'solo') list = list.filter((g) => g.minPlayers <= 1);
  if (players === 'multi') list = list.filter((g) => g.maxPlayers >= 2);
  if (needle && !sort) {
    // Best match first: title matches, then the rest by popularity.
    const title = (g) => (g.title.toLowerCase().startsWith(needle) ? 0 : g.title.toLowerCase().includes(needle) ? 1 : 2);
    return [...list].sort((a, b) => title(a) - title(b) || SORTS.popular(a, b));
  }
  return sorted(list, sort || 'popular');
}

function similar(all, game, limit = 12) {
  const others = all.filter((g) => g.id !== game.id);
  const same = sorted(others.filter((g) => g.genre === game.genre), 'popular');
  const rest = sorted(others.filter((g) => g.genre !== game.genre), 'popular');
  return [...same, ...rest].slice(0, limit);
}

module.exports = { toGame, listVisible, getVisible, listSaved, buildOverview, buildCategories, search, similar };
