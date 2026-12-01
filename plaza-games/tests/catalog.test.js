'use strict';

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-test-secret';
const test = require('node:test');
const assert = require('node:assert/strict');
const catalog = require('../services/catalog');
const registry = require('../games/registry');
const { validateGameUrl, validateGameInput } = require('../utils/validate');

const row = (id, o = {}) => ({
  id, slug: `g${id}`, title: `Game ${id}`, description: 'desc', kind: 'builtin', url: null, genre: 'Arcade', emoji: '🎮',
  min_players: 2, max_players: 2, featured: false, score_order: null, plays: 0, created_at: new Date(2026, 0, id), creator_id: null, creator_name: null, ...o,
});
const games = (rows) => rows.map((r) => catalog.toGame(r, new Map([[3, 4]])));

test('registry: 15 unique built-in games, each with a folder of files', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  assert.equal(registry.length, 15);
  assert.equal(new Set(registry.map((g) => g.slug)).size, 15);
  for (const g of registry) {
    assert.ok(g.min >= 1 && g.max >= g.min, g.slug);
    for (const f of ['index.html', 'game.js']) assert.ok(fs.existsSync(path.join(__dirname, '..', 'public', 'games', g.slug, f)), `${g.slug}/${f}`);
  }
});

test('toGame: built-ins get a play path, community games get a url and host, live counts come from the map', () => {
  const [a, b] = games([row(3), row(4, { kind: 'external', url: 'https://games.example.org/x', creator_id: 9, creator_name: 'ann' })]);
  assert.equal(a.playPath, '/games/g3/index.html');
  assert.equal(a.url, null);
  assert.equal(a.live, 4);
  assert.equal(b.url, 'https://games.example.org/x');
  assert.equal(b.host, 'games.example.org');
  assert.equal(b.playPath, null);
  assert.deepEqual(b.creator, { id: 9, username: 'ann' });
});

test('overview: top 10 is ranked by real plays, community list only has external games', () => {
  const all = games([row(1, { plays: 5 }), row(2, { plays: 50 }), row(3, { plays: 20, kind: 'external', url: 'https://a.example/x', creator_id: 1, creator_name: 'u' }), row(4, { featured: true })]);
  const o = catalog.buildOverview(all);
  assert.deepEqual(o.top10.map((g) => g.id), [2, 3, 1, 4]);
  assert.deepEqual(o.top10.map((g) => g.rank), [1, 2, 3, 4]);
  assert.deepEqual(o.community.map((g) => g.id), [3]);
  assert.deepEqual(o.featured.map((g) => g.id), [4]);
  assert.equal(o.totals.community, 1);
});

test('overview: recommendations follow favourite genres and skip favourites', () => {
  const all = games([1, 2, 3, 4, 5, 6].map((i) => row(i, { genre: i <= 4 ? 'Board' : 'Party', plays: i })));
  const o = catalog.buildOverview(all, { favouriteIds: new Set([1]) });
  assert.equal(o.recommendedReason, 'favourites');
  assert.ok(o.recommended.every((g) => g.genre === 'Board' && g.id !== 1));
});

test('search: text, category, kind, players filters and sorting', () => {
  const all = games([
    row(1, { title: 'Pong Duel', genre: 'Arcade', plays: 3 }),
    row(2, { title: 'Super Pong Party', genre: 'Party', plays: 9 }),
    row(3, { title: 'Chess', genre: 'Board', min_players: 1, max_players: 1, kind: 'external', url: 'https://c.example/x', creator_id: 1, creator_name: 'zoe' }),
  ]);
  assert.deepEqual(catalog.search(all, { q: 'pong' }).map((g) => g.id), [1, 2]); // title starts-with ranks first
  assert.deepEqual(catalog.search(all, { q: 'pong', sort: 'popular' }).map((g) => g.id), [2, 1]);
  assert.deepEqual(catalog.search(all, { q: 'zoe' }).map((g) => g.id), [3]); // matches creator
  assert.deepEqual(catalog.search(all, { category: 'party' }).map((g) => g.id), [2]);
  assert.deepEqual(catalog.search(all, { kind: 'external' }).map((g) => g.id), [3]);
  assert.deepEqual(catalog.search(all, { players: 'solo' }).map((g) => g.id), [3]);
  assert.deepEqual(catalog.search(all, { players: 'multi', sort: 'name' }).map((g) => g.id), [1, 2]);
});

test('similar: same genre first, never includes the game itself', () => {
  const all = games([row(1, { genre: 'Board' }), row(2, { genre: 'Party', plays: 9 }), row(3, { genre: 'Board', plays: 1 })]);
  assert.deepEqual(catalog.similar(all, all[0]).map((g) => g.id), [3, 2]);
});

test('community links: only public https addresses on other sites', () => {
  const own = new Set(['plaza.example']);
  assert.equal(validateGameUrl('https://games.example.org/play?x=1', own), 'https://games.example.org/play?x=1');
  for (const bad of ['http://games.example.org', 'javascript:alert(1)', 'https://localhost/x', 'https://127.0.0.1/x', 'https://192.168.1.5/x',
    'https://[::1]/x', 'https://intranet/x', 'https://printer.local/x', 'https://user:pw@games.example.org/', 'https://plaza.example/api', 'ftp://x.example/', 'not a url', '', 'https://a.example/' + 'x'.repeat(500)]) {
    assert.throws(() => validateGameUrl(bad, own), { status: 400 }, bad);
  }
});

test('community game input: title, genre and icon are validated', () => {
  const ok = { title: ' Space   Blasters ', description: 'fun', genre: 'Arcade', emoji: '🚀', url: 'https://games.example.org/space' };
  assert.equal(validateGameInput(ok, new Set()).title, 'Space Blasters');
  assert.throws(() => validateGameInput({ ...ok, title: 'ab' }, new Set()), { status: 400 });
  assert.throws(() => validateGameInput({ ...ok, genre: 'Hacks' }, new Set()), { status: 400 });
  assert.throws(() => validateGameInput({ ...ok, emoji: '<script>' }, new Set()), { status: 400 });
  assert.throws(() => validateGameInput({ ...ok, description: 'x'.repeat(501) }, new Set()), { status: 400 });
  assert.throws(() => validateGameInput(null, new Set()), { status: 400 });
});
