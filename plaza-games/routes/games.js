'use strict';

const crypto = require('crypto');
const express = require('express');
const rateLimit = require('express-rate-limit');
const { query } = require('../database/init');
const { requireAuth, optionalAuth } = require('../middleware/auth');
const catalog = require('../services/catalog');
const { GENRES, EMOJIS } = require('../config/genres');
const { AppError, asyncHandler } = require('../utils/errors');
const { parsePositiveInt, validateGameInput } = require('../utils/validate');

const router = express.Router();
const MAX_GAMES_PER_USER = 15;
const REPORTS_TO_HIDE = 3;

const limiter = (windowMs, limit, error) =>
  rateLimit({ windowMs, limit, standardHeaders: 'draft-7', legacyHeaders: false, message: { error, code: 'rate_limited' } });
const addLimiter = limiter(60 * 60 * 1000, 10, 'You are adding games too quickly. Try again in a while.');
const reportLimiter = limiter(60 * 60 * 1000, 30, 'Too many reports. Try again later.');
const scoreLimiter = limiter(60 * 1000, 30, 'Too many score submissions.');

// Hostnames that belong to this site, so nobody can "add" a page of ours and run it with extra privileges.
function ownHosts(req) {
  const hosts = new Set([String(req.hostname || '').toLowerCase()]);
  for (const value of [process.env.PUBLIC_URL, process.env.RENDER_EXTERNAL_URL, process.env.RENDER_EXTERNAL_HOSTNAME]) {
    if (!value) continue;
    try {
      hosts.add(new URL(value.includes('://') ? value : `https://${value}`).hostname.toLowerCase());
    } catch {
      /* ignore malformed env value */
    }
  }
  return hosts;
}

router.get('/options', (req, res) => res.json({ genres: GENRES, emojis: EMOJIS }));

router.get(
  '/overview',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const all = await catalog.listVisible();
    let favouriteIds = new Set();
    if (req.user) {
      const { rows } = await query('SELECT game_id FROM favourites WHERE user_id = $1', [req.user.id]);
      favouriteIds = new Set(rows.map((r) => r.game_id));
    }
    res.json(catalog.buildOverview(all, { favouriteIds }));
  })
);

router.get(
  '/categories',
  asyncHandler(async (req, res) => {
    res.json({ categories: catalog.buildCategories(await catalog.listVisible()) });
  })
);

router.get(
  '/search',
  asyncHandler(async (req, res) => {
    const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
    const sort = ['popular', 'live', 'newest', 'name'].includes(req.query.sort) ? req.query.sort : undefined;
    const results = catalog.search(await catalog.listVisible(), {
      q: str(req.query.q, 60),
      sort,
      category: str(req.query.category, 30),
      kind: str(req.query.kind, 10),
      players: str(req.query.players, 5),
    });
    res.json({ results, total: results.length });
  })
);

router.get(
  '/mine',
  requireAuth,
  asyncHandler(async (req, res) => {
    const all = await catalog.listVisible();
    res.json({ games: all.filter((g) => g.creator && g.creator.id === req.user.id), limit: MAX_GAMES_PER_USER });
  })
);

// Add a community game by link.
router.post(
  '/',
  requireAuth,
  addLimiter,
  asyncHandler(async (req, res) => {
    const input = validateGameInput(req.body, ownHosts(req));

    const mine = await query(`SELECT COUNT(*)::int AS n FROM games WHERE creator_id = $1 AND kind = 'external'`, [req.user.id]);
    if (mine.rows[0].n >= MAX_GAMES_PER_USER) {
      throw new AppError(400, `You can add up to ${MAX_GAMES_PER_USER} games. Delete one to add another.`);
    }
    const dupe = await query(`SELECT id FROM games WHERE url = $1 AND kind = 'external'`, [input.url]);
    if (dupe.rowCount) throw new AppError(409, 'That link has already been added.', 'duplicate_game');

    const slug = `c-${crypto.randomBytes(5).toString('hex')}`;
    let id;
    try {
      const { rows } = await query(
        `INSERT INTO games (slug, title, description, kind, url, genre, emoji, min_players, max_players, creator_id)
         VALUES ($1, $2, $3, 'external', $4, $5, $6, 1, 1, $7) RETURNING id`,
        [slug, input.title, input.description, input.url, input.genre, input.emoji, req.user.id]
      );
      id = rows[0].id;
    } catch (err) {
      if (err.code === '23505') throw new AppError(409, 'That link has already been added.', 'duplicate_game');
      throw err;
    }
    res.status(201).json({ game: await catalog.getVisible(id) });
  })
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = parsePositiveInt(req.params.id, 'game id');
    const game = await catalog.getVisible(id);
    if (!game) throw new AppError(404, 'That game could not be found. It may have been removed.', 'game_not_found');
    res.json({ game, similar: catalog.similar(await catalog.listVisible(), game) });
  })
);

router.delete(
  '/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const id = parsePositiveInt(req.params.id, 'game id');
    const { rowCount } = await query(`DELETE FROM games WHERE id = $1 AND creator_id = $2 AND kind = 'external'`, [id, req.user.id]);
    if (!rowCount) throw new AppError(404, 'You can only delete games you added.');
    res.json({ deleted: true });
  })
);

// Community members can flag a link. Enough reports from different people hide it automatically.
router.post(
  '/:id/report',
  requireAuth,
  reportLimiter,
  asyncHandler(async (req, res) => {
    const id = parsePositiveInt(req.params.id, 'game id');
    const game = await query(`SELECT id FROM games WHERE id = $1 AND kind = 'external' AND hidden = FALSE`, [id]);
    if (!game.rowCount) throw new AppError(404, 'Only community games can be reported.');
    await query('INSERT INTO game_reports (game_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [id, req.user.id]);
    const count = await query('SELECT COUNT(*)::int AS n FROM game_reports WHERE game_id = $1', [id]);
    if (count.rows[0].n >= REPORTS_TO_HIDE) await query('UPDATE games SET hidden = TRUE WHERE id = $1', [id]);
    res.json({ reported: true });
  })
);

router.get(
  '/:id/scores',
  asyncHandler(async (req, res) => {
    const id = parsePositiveInt(req.params.id, 'game id');
    const game = await query('SELECT score_order FROM games WHERE id = $1 AND hidden = FALSE', [id]);
    if (!game.rowCount) throw new AppError(404, 'That game could not be found.');
    const order = game.rows[0].score_order;
    if (!order) return res.json({ scored: false, scores: [] });
    const { rows } = await query(
      `SELECT s.score, s.updated_at, u.id AS user_id, u.username, u.avatar
         FROM game_scores s JOIN users u ON u.id = s.user_id
        WHERE s.game_id = $1 ORDER BY s.score ${order === 'low' ? 'ASC' : 'DESC'}, s.updated_at ASC LIMIT 10`,
      [id]
    );
    res.json({
      scored: true,
      order,
      scores: rows.map((r) => ({ score: r.score, at: r.updated_at, user: { id: r.user_id, username: r.username, avatar: r.avatar } })),
    });
  })
);

// Scores are reported by the game running in the player's browser, so treat the board as for fun, not a competition.
router.post(
  '/:id/scores',
  requireAuth,
  scoreLimiter,
  asyncHandler(async (req, res) => {
    const id = parsePositiveInt(req.params.id, 'game id');
    const score = req.body && req.body.score;
    if (!Number.isInteger(score) || score < 0 || score > 1000000) throw new AppError(400, 'Score must be a whole number between 0 and 1,000,000.');
    const game = await query('SELECT score_order FROM games WHERE id = $1 AND hidden = FALSE', [id]);
    const order = game.rows[0] && game.rows[0].score_order;
    if (!order) throw new AppError(400, 'This game does not have a leaderboard.');
    const better = order === 'low' ? '<' : '>';
    const pick = order === 'low' ? 'LEAST' : 'GREATEST';
    const { rows } = await query(
      `INSERT INTO game_scores (game_id, user_id, score) VALUES ($1, $2, $3)
       ON CONFLICT (game_id, user_id) DO UPDATE SET
         score = ${pick}(game_scores.score, EXCLUDED.score),
         updated_at = CASE WHEN EXCLUDED.score ${better} game_scores.score THEN NOW() ELSE game_scores.updated_at END
       RETURNING score`,
      [id, req.user.id, score]
    );
    res.json({ best: rows[0].score });
  })
);

module.exports = router;
