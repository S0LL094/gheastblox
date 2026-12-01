'use strict';

const express = require('express');
const { query } = require('../database/init');
const { requireAuth } = require('../middleware/auth');
const realtime = require('../services/realtime');
const { getRelation } = require('../services/friends');
const { AppError, asyncHandler } = require('../utils/errors');
const { parsePositiveInt } = require('../utils/validate');

const router = express.Router();
router.use(requireAuth);

const person = (row) => ({
  id: row.id,
  username: row.username,
  avatar: row.avatar,
  online: realtime.isOnline(row.id),
});

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const me = req.user.id;

    const friends = await query(
      `SELECT u.id, u.username, u.avatar, u.last_seen_at, f.created_at AS since,
              lp.game_id, lp.title, lp.emoji, lp.played_at
         FROM friendships f
         JOIN users u ON u.id = CASE WHEN f.requester_id = $1 THEN f.addressee_id ELSE f.requester_id END
         LEFT JOIN LATERAL (
           SELECT g.id AS game_id, g.title, g.emoji, rp.played_at
             FROM recently_played rp JOIN games g ON g.id = rp.game_id
            WHERE rp.user_id = u.id AND g.hidden = FALSE ORDER BY rp.played_at DESC LIMIT 1
         ) lp ON TRUE
        WHERE f.status = 'accepted' AND (f.requester_id = $1 OR f.addressee_id = $1)
        ORDER BY LOWER(u.username)`,
      [me]
    );

    const incoming = await query(
      `SELECT f.id AS request_id, f.created_at, u.id, u.username, u.avatar
         FROM friendships f JOIN users u ON u.id = f.requester_id
        WHERE f.addressee_id = $1 AND f.status = 'pending' ORDER BY f.created_at DESC`,
      [me]
    );
    const outgoing = await query(
      `SELECT f.id AS request_id, f.created_at, u.id, u.username, u.avatar
         FROM friendships f JOIN users u ON u.id = f.addressee_id
        WHERE f.requester_id = $1 AND f.status = 'pending' ORDER BY f.created_at DESC`,
      [me]
    );

    res.json({
      friends: friends.rows.map((r) => ({
        ...person(r),
        since: r.since,
        lastSeenAt: r.last_seen_at,
        lastPlayed: r.game_id ? { gameId: r.game_id, title: r.title, emoji: r.emoji, playedAt: r.played_at } : null,
      })),
      incoming: incoming.rows.map((r) => ({ ...person(r), requestId: r.request_id, createdAt: r.created_at })),
      outgoing: outgoing.rows.map((r) => ({ ...person(r), requestId: r.request_id, createdAt: r.created_at })),
    });
  })
);

router.post(
  '/request',
  asyncHandler(async (req, res) => {
    const me = req.user;
    const targetId = parsePositiveInt(req.body && req.body.userId, 'user id');
    if (targetId === me.id) throw new AppError(400, 'You cannot send a friend request to yourself.');

    const target = await query('SELECT id, username FROM users WHERE id = $1', [targetId]);
    if (!target.rowCount) throw new AppError(404, 'That player could not be found.', 'user_not_found');

    const relation = await getRelation(me.id, targetId);
    if (relation.status === 'friends') throw new AppError(409, `You and ${target.rows[0].username} are already friends.`);
    if (relation.status === 'outgoing') throw new AppError(409, 'You already sent this player a friend request.');

    if (relation.status === 'incoming') {
      // They already asked you, so adding them back simply accepts their request.
      await query(
        `UPDATE friendships SET status = 'accepted', responded_at = NOW() WHERE id = $1 AND addressee_id = $2`,
        [relation.requestId, me.id]
      );
      realtime.notify(targetId, {
        type: 'friend_accepted',
        title: 'New friend',
        message: `${me.username} accepted your friend request.`,
        data: { userId: me.id },
      });
      return res.json({ relation: 'friends' });
    }

    try {
      await query('INSERT INTO friendships (requester_id, addressee_id) VALUES ($1, $2)', [me.id, targetId]);
    } catch (err) {
      if (err.code === '23505') throw new AppError(409, 'A friend request already exists between you two.');
      throw err;
    }
    realtime.notify(targetId, {
      type: 'friend_request',
      title: 'Friend request',
      message: `${me.username} wants to be your friend.`,
      data: { userId: me.id },
    });
    res.status(201).json({ relation: 'outgoing' });
  })
);

router.post(
  '/:requestId/accept',
  asyncHandler(async (req, res) => {
    const requestId = parsePositiveInt(req.params.requestId, 'request id');
    const { rows } = await query(
      `UPDATE friendships SET status = 'accepted', responded_at = NOW()
        WHERE id = $1 AND addressee_id = $2 AND status = 'pending'
        RETURNING requester_id`,
      [requestId, req.user.id]
    );
    if (!rows.length) throw new AppError(404, 'That friend request no longer exists.');
    realtime.notify(rows[0].requester_id, {
      type: 'friend_accepted',
      title: 'New friend',
      message: `${req.user.username} accepted your friend request.`,
      data: { userId: req.user.id },
    });
    res.json({ relation: 'friends' });
  })
);

router.post(
  '/:requestId/decline',
  asyncHandler(async (req, res) => {
    const requestId = parsePositiveInt(req.params.requestId, 'request id');
    const { rows } = await query(
      `DELETE FROM friendships WHERE id = $1 AND addressee_id = $2 AND status = 'pending' RETURNING requester_id`,
      [requestId, req.user.id]
    );
    if (!rows.length) throw new AppError(404, 'That friend request no longer exists.');
    realtime.emitToUser(rows[0].requester_id, 'friends:changed', {});
    res.json({ relation: 'none' });
  })
);

// Cancel a request you sent.
router.delete(
  '/requests/:requestId',
  asyncHandler(async (req, res) => {
    const requestId = parsePositiveInt(req.params.requestId, 'request id');
    const { rows } = await query(
      `DELETE FROM friendships WHERE id = $1 AND requester_id = $2 AND status = 'pending' RETURNING addressee_id`,
      [requestId, req.user.id]
    );
    if (!rows.length) throw new AppError(404, 'That friend request no longer exists.');
    realtime.emitToUser(rows[0].addressee_id, 'friends:changed', {});
    res.json({ relation: 'none' });
  })
);

router.delete(
  '/:userId',
  asyncHandler(async (req, res) => {
    const otherId = parsePositiveInt(req.params.userId, 'user id');
    const { rowCount } = await query(
      `DELETE FROM friendships
        WHERE status = 'accepted'
          AND ((requester_id = $1 AND addressee_id = $2) OR (requester_id = $2 AND addressee_id = $1))`,
      [req.user.id, otherId]
    );
    if (!rowCount) throw new AppError(404, 'You are not friends with that player.');
    realtime.emitToUser(otherId, 'friends:changed', {});
    res.json({ relation: 'none' });
  })
);

module.exports = router;
