'use strict';

const express = require('express');
const bcrypt = require('bcryptjs');
const rateLimit = require('express-rate-limit');
const config = require('../config');
const { query } = require('../database/init');
const { randomAvatarId } = require('../config/avatars');
const { signToken, requireAuth } = require('../middleware/auth');
const { AppError, asyncHandler } = require('../utils/errors');
const { validateUsername, validatePassword } = require('../utils/validate');
const { publicUser } = require('../utils/serialize');

const router = express.Router();

// Used to keep login timing the same whether or not the username exists.
const DUMMY_HASH = bcrypt.hashSync('plaza-timing-guard', config.bcryptRounds);

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many attempts. Please wait a few minutes and try again.', code: 'rate_limited' },
});

router.post(
  '/register',
  authLimiter,
  asyncHandler(async (req, res) => {
    const username = validateUsername(req.body && req.body.username);
    const password = validatePassword(req.body && req.body.password);

    const existing = await query('SELECT 1 FROM users WHERE LOWER(username) = LOWER($1)', [username]);
    if (existing.rowCount) throw new AppError(409, 'That username is taken. Try another one.', 'username_taken');

    const hash = await bcrypt.hash(password, config.bcryptRounds);
    let row;
    try {
      const result = await query(
        `INSERT INTO users (username, password_hash, avatar) VALUES ($1, $2, $3)
         RETURNING id, username, avatar, created_at`,
        [username, hash, randomAvatarId()]
      );
      row = result.rows[0];
    } catch (err) {
      if (err.code === '23505') throw new AppError(409, 'That username is taken. Try another one.', 'username_taken');
      throw err;
    }
    res.status(201).json({ token: signToken(row), user: publicUser(row) });
  })
);

router.post(
  '/login',
  authLimiter,
  asyncHandler(async (req, res) => {
    const username = validateUsername(req.body && req.body.username);
    if (typeof (req.body && req.body.password) !== 'string') throw new AppError(400, 'Password is required.');

    const { rows } = await query(
      'SELECT id, username, avatar, created_at, password_hash FROM users WHERE LOWER(username) = LOWER($1)',
      [username]
    );
    const row = rows[0];
    const ok = await bcrypt.compare(req.body.password, row ? row.password_hash : DUMMY_HASH);
    if (!row || !ok) throw new AppError(401, 'Invalid username or password.', 'bad_credentials');

    res.json({ token: signToken(row), user: publicUser(row) });
  })
);

router.get('/me', requireAuth, (req, res) => {
  res.json({ user: publicUser(req.user) });
});

// Tokens are stateless, so logging out is done by the client discarding its token.
// This endpoint exists so the client has one place to call, and returns 204.
router.post('/logout', requireAuth, (req, res) => {
  res.status(204).end();
});

module.exports = router;
