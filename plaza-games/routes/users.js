'use strict';

const express = require('express');
const { query } = require('../database/init');
const { requireAuth, optionalAuth } = require('../middleware/auth');
const { AVATARS, AVATAR_IDS } = require('../config/avatars');
const realtime = require('../services/realtime');
const { getRelation } = require('../services/friends');
const catalog = require('../services/catalog');
const { AppError, asyncHandler } = require('../utils/errors');
const { parsePositiveInt, escapeLike } = require('../utils/validate');
const { publicUser } = require('../utils/serialize');

const router = express.Router();

router.get('/avatars', (req, res) => {
  res.json({ avatars: AVATARS });
});

// Find people to add as friends. Each result says how you are already connected to them.
router.get(
  '/search',
  requireAuth,
  asyncHandler(async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (q.length < 2 || q.length > 20) throw new AppError(400, 'Type 2 to 20 characters to search for a username.');

    const { rows } = await query(
      `SELECT u.id, u.username, u.avatar, u.created_at, f.id AS request_id, f.status, f.requester_id
         FROM users u
         LEFT JOIN friendships f
           ON LEAST(f.requester_id, f.addressee_id) = LEAST(u.id, $2::int)
          AND GREATEST(f.requester_id, f.addressee_id) = GREATEST(u.id, $2::int)
        WHERE u.id <> $2::int AND u.username ILIKE $1 ESCAPE '\\'
        ORDER BY (LOWER(u.username) = LOWER($3)) DESC, LOWER(u.username)
        LIMIT 15`,
      [`%${escapeLike(q)}%`, req.user.id, q]
    );

    const users = rows.map((r) => {
      let relation = 'none';
      if (r.status === 'accepted') relation = 'friends';
      else if (r.status === 'pending') relation = r.requester_id === req.user.id ? 'outgoing' : 'incoming';
      return publicUser(r, { online: realtime.isOnline(r.id), relation, requestId: r.request_id || null });
    });
    res.json({ users });
  })
);

router.patch(
  '/me/avatar',
  requireAuth,
  asyncHandler(async (req, res) => {
    const avatar = req.body && req.body.avatar;
    if (typeof avatar !== 'string' || !AVATAR_IDS.has(avatar)) throw new AppError(400, 'Choose one of the preset avatars.');
    const { rows } = await query(
      'UPDATE users SET avatar = $1 WHERE id = $2 RETURNING id, username, avatar, created_at',
      [avatar, req.user.id]
    );
    res.json({ user: publicUser(rows[0]) });
  })
);

// Public profile. Favourites are public; recently played is visible to the owner and their friends.
router.get(
  '/:id',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const id = parsePositiveInt(req.params.id, 'user id');
    const { rows } = await query('SELECT id, username, avatar, created_at, last_seen_at FROM users WHERE id = $1', [id]);
    if (!rows.length) throw new AppError(404, 'That player could not be found.', 'user_not_found');
    const user = rows[0];

    const relation = req.user ? await getRelation(req.user.id, id) : { status: 'none' };
    const canSeeRecent = relation.status === 'self' || relation.status === 'friends';

    const favourites = await catalog.listSaved('favourites', id, 50);
    const recent = canSeeRecent ? await catalog.listSaved('recently_played', id, 20) : null;

    res.json({
      user: publicUser(user, { online: realtime.isOnline(id), lastSeenAt: user.last_seen_at }),
      relation,
      favourites,
      recent,
    });
  })
);

module.exports = router;
