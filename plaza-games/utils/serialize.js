'use strict';

function publicUser(row, extra = {}) {
  return {
    id: row.id,
    username: row.username,
    avatar: row.avatar,
    createdAt: row.created_at,
    ...extra,
  };
}

module.exports = { publicUser };
