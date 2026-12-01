'use strict';

const express = require('express');
const rateLimit = require('express-rate-limit');
const { query } = require('../database/init');
const { requireAuth, optionalAuth } = require('../middleware/auth');
const catalog = require('../services/catalog');
const realtime = require('../services/realtime');
const { getFriendIds } = require('../services/friends');
const { AppError, asyncHandler } = require('../utils/errors');
const { parsePositiveInt } = require('../utils/validate');

const router = express.Router();
const KEEP_RECENT = 50;

const playLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many launches. Slow down for a moment.', code: 'rate_limited' },
});

router.get(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => {
    res.json({ recent: await catalog.listSaved('recently_played', req.user.id, 30) });
  })
);

// Called when someone presses Play. Counts the play (guests too) and, for members, saves it
// to their history and tells the hub and their friends.
router.post(
  '/:gameId',
  optionalAuth,
  playLimiter,
  asyncHandler(async (req, res) => {
    const gameId = parsePositiveInt(req.params.gameId, 'game id');
    const updated = await query('UPDATE games SET plays = plays + 1 WHERE id = $1 AND hidden = FALSE RETURNING id', [gameId]);
    if (!updated.rowCount) throw new AppError(404, 'That game could not be found.', 'game_not_found');
    if (!req.user) return res.status(201).json({ ok: true });

    await query(
      `INSERT INTO recently_played (user_id, game_id) VALUES ($1, $2)
       ON CONFLICT (user_id, game_id) DO UPDATE SET played_at = NOW()`,
      [req.user.id, gameId]
    );
    await query(
      `DELETE FROM recently_played
        WHERE user_id = $1
          AND id NOT IN (SELECT id FROM recently_played WHERE user_id = $1 ORDER BY played_at DESC LIMIT ${KEEP_RECENT})`,
      [req.user.id]
    );

    const game = await catalog.getVisible(gameId);
    realtime.recordLaunch({
      userId: req.user.id,
      username: req.user.username,
      avatar: req.user.avatar,
      gameId,
      title: game.title,
      emoji: game.emoji,
      at: new Date().toISOString(),
    });
    for (const friendId of await getFriendIds(req.user.id)) {
      realtime.notify(friendId, {
        type: 'friend_activity',
        title: `${req.user.username} is playing`,
        message: game.title,
        data: { userId: req.user.id, gameId },
      });
    }
    res.status(201).json({ ok: true });
  })
);

router.delete(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => {
    await query('DELETE FROM recently_played WHERE user_id = $1', [req.user.id]);
    res.json({ cleared: true });
  })
);

module.exports = router;
