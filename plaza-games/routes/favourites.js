'use strict';

const express = require('express');
const { query } = require('../database/init');
const { requireAuth } = require('../middleware/auth');
const catalog = require('../services/catalog');
const { AppError, asyncHandler } = require('../utils/errors');
const { parsePositiveInt } = require('../utils/validate');

const router = express.Router();
const MAX_FAVOURITES = 200;

// Every route below only ever touches rows where user_id = the authenticated user.
router.use(requireAuth);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    res.json({ favourites: await catalog.listSaved('favourites', req.user.id, MAX_FAVOURITES) });
  })
);

router.get(
  '/ids',
  asyncHandler(async (req, res) => {
    const { rows } = await query('SELECT game_id FROM favourites WHERE user_id = $1', [req.user.id]);
    res.json({ ids: rows.map((r) => r.game_id) });
  })
);

router.post(
  '/:gameId',
  asyncHandler(async (req, res) => {
    const gameId = parsePositiveInt(req.params.gameId, 'game id');
    const count = await query('SELECT COUNT(*)::int AS n FROM favourites WHERE user_id = $1', [req.user.id]);
    if (count.rows[0].n >= MAX_FAVOURITES) throw new AppError(400, `You can favourite up to ${MAX_FAVOURITES} games.`);
    if (!(await catalog.getVisible(gameId))) throw new AppError(404, 'That game could not be found.', 'game_not_found');
    await query('INSERT INTO favourites (user_id, game_id) VALUES ($1, $2) ON CONFLICT (user_id, game_id) DO NOTHING', [req.user.id, gameId]);
    res.status(201).json({ favourited: true, gameId });
  })
);

router.delete(
  '/:gameId',
  asyncHandler(async (req, res) => {
    const gameId = parsePositiveInt(req.params.gameId, 'game id');
    await query('DELETE FROM favourites WHERE user_id = $1 AND game_id = $2', [req.user.id, gameId]);
    res.json({ favourited: false, gameId });
  })
);

module.exports = router;
