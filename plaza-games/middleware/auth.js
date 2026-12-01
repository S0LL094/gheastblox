'use strict';

const jwt = require('jsonwebtoken');
const config = require('../config');
const { query } = require('../database/init');
const { AppError, asyncHandler } = require('../utils/errors');

function signToken(user) {
  return jwt.sign({ sub: String(user.id), username: user.username }, config.jwtSecret, {
    algorithm: 'HS256',
    expiresIn: config.jwtExpiresIn,
  });
}

// Returns the user id inside a valid token, or null.
function verifyToken(token) {
  try {
    const payload = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] });
    const id = Number.parseInt(payload.sub, 10);
    return Number.isSafeInteger(id) ? id : null;
  } catch {
    return null;
  }
}

function readBearer(req) {
  const header = req.headers.authorization || '';
  return header.startsWith('Bearer ') ? header.slice(7).trim() : null;
}

async function loadUser(id) {
  const { rows } = await query('SELECT id, username, avatar, created_at FROM users WHERE id = $1', [id]);
  return rows[0] || null;
}

// Blocks the request unless it carries a valid token for a user that still exists.
const requireAuth = asyncHandler(async (req, res, next) => {
  const token = readBearer(req);
  const id = token ? verifyToken(token) : null;
  if (!id) throw new AppError(401, 'Please log in to continue.', 'unauthenticated');
  const user = await loadUser(id);
  if (!user) throw new AppError(401, 'Your session is no longer valid. Please log in again.', 'unauthenticated');
  req.user = user;
  next();
});

// Attaches req.user when a valid token is present, but never blocks.
const optionalAuth = asyncHandler(async (req, res, next) => {
  const token = readBearer(req);
  const id = token ? verifyToken(token) : null;
  req.user = id ? await loadUser(id) : null;
  next();
});

module.exports = { signToken, verifyToken, requireAuth, optionalAuth };
