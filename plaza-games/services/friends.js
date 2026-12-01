'use strict';

const { query } = require('../database/init');

async function getFriendIds(userId) {
  const { rows } = await query(
    `SELECT CASE WHEN requester_id = $1 THEN addressee_id ELSE requester_id END AS friend_id
       FROM friendships
      WHERE status = 'accepted' AND (requester_id = $1 OR addressee_id = $1)`,
    [userId]
  );
  return rows.map((r) => r.friend_id);
}

// How the viewer relates to another user: self, friends, outgoing, incoming or none.
async function getRelation(viewerId, otherId) {
  if (viewerId === otherId) return { status: 'self' };
  const { rows } = await query(
    `SELECT id, requester_id, status
       FROM friendships
      WHERE LEAST(requester_id, addressee_id) = LEAST($1::int, $2::int)
        AND GREATEST(requester_id, addressee_id) = GREATEST($1::int, $2::int)`,
    [viewerId, otherId]
  );
  if (!rows.length) return { status: 'none' };
  const row = rows[0];
  if (row.status === 'accepted') return { status: 'friends', requestId: row.id };
  return { status: row.requester_id === viewerId ? 'outgoing' : 'incoming', requestId: row.id };
}

module.exports = { getFriendIds, getRelation };
