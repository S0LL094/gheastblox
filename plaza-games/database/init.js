'use strict';

const { Pool } = require('pg');
const config = require('../config');
const registry = require('../games/registry');

// Neon, Render and most hosted Postgres providers require TLS. Local Postgres usually does not.
// Override with DATABASE_SSL=true or DATABASE_SSL=false if your setup differs.
function shouldUseSsl() {
  if (process.env.DATABASE_SSL) return process.env.DATABASE_SSL !== 'false';
  return config.isProd || /sslmode=|neon\.tech|render\.com/i.test(config.databaseUrl);
}

const pool = new Pool({
  connectionString: config.databaseUrl || undefined,
  ssl: shouldUseSsl() ? { rejectUnauthorized: false } : false,
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 15000,
});

pool.on('error', (err) => console.error('[db] idle client error:', err.message));

const query = (text, params) => pool.query(text, params);

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id            SERIAL PRIMARY KEY,
  username      VARCHAR(20) NOT NULL,
  password_hash TEXT        NOT NULL,
  avatar        VARCHAR(32) NOT NULL DEFAULT 'emerald',
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_seen_at  TIMESTAMPTZ
);
CREATE UNIQUE INDEX IF NOT EXISTS users_username_lower_idx ON users (LOWER(username));

CREATE TABLE IF NOT EXISTS friendships (
  id           SERIAL PRIMARY KEY,
  requester_id INTEGER     NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  addressee_id INTEGER     NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status       VARCHAR(10) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted')),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  responded_at TIMESTAMPTZ,
  CHECK (requester_id <> addressee_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS friendships_pair_idx
  ON friendships (LEAST(requester_id, addressee_id), GREATEST(requester_id, addressee_id));
CREATE INDEX IF NOT EXISTS friendships_addressee_idx ON friendships (addressee_id, status);
CREATE INDEX IF NOT EXISTS friendships_requester_idx ON friendships (requester_id, status);

CREATE TABLE IF NOT EXISTS games (
  id          SERIAL PRIMARY KEY,
  slug        VARCHAR(40)  NOT NULL UNIQUE,
  title       VARCHAR(60)  NOT NULL,
  description VARCHAR(500) NOT NULL DEFAULT '',
  kind        VARCHAR(10)  NOT NULL CHECK (kind IN ('builtin', 'external')),
  url         TEXT,
  genre       VARCHAR(30)  NOT NULL DEFAULT 'Other',
  emoji       VARCHAR(16)  NOT NULL DEFAULT '🎮',
  min_players INTEGER      NOT NULL DEFAULT 1,
  max_players INTEGER      NOT NULL DEFAULT 1,
  featured    BOOLEAN      NOT NULL DEFAULT FALSE,
  score_order VARCHAR(4)   CHECK (score_order IN ('high', 'low')),
  creator_id  INTEGER      REFERENCES users(id) ON DELETE SET NULL,
  plays       INTEGER      NOT NULL DEFAULT 0,
  hidden      BOOLEAN      NOT NULL DEFAULT FALSE,
  created_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS games_visible_plays_idx ON games (hidden, plays DESC);
CREATE INDEX IF NOT EXISTS games_creator_idx ON games (creator_id);
CREATE UNIQUE INDEX IF NOT EXISTS games_external_url_idx ON games (url) WHERE kind = 'external';

CREATE TABLE IF NOT EXISTS favourites (
  id         SERIAL PRIMARY KEY,
  user_id    INTEGER     NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  game_id    INTEGER     NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, game_id)
);
CREATE INDEX IF NOT EXISTS favourites_user_created_idx ON favourites (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS recently_played (
  id        SERIAL PRIMARY KEY,
  user_id   INTEGER     NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  game_id   INTEGER     NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  played_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, game_id)
);
CREATE INDEX IF NOT EXISTS recently_played_user_played_idx ON recently_played (user_id, played_at DESC);

CREATE TABLE IF NOT EXISTS game_scores (
  id         SERIAL PRIMARY KEY,
  game_id    INTEGER     NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  user_id    INTEGER     NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  score      INTEGER     NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (game_id, user_id)
);
CREATE INDEX IF NOT EXISTS game_scores_game_score_idx ON game_scores (game_id, score DESC);

CREATE TABLE IF NOT EXISTS game_reports (
  id         SERIAL PRIMARY KEY,
  game_id    INTEGER     NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  user_id    INTEGER     NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (game_id, user_id)
);
`;

// Earlier versions of this project stored Roblox universe IDs in favourites and recently_played.
// Those columns no longer fit, so the old tables are dropped once and recreated.
const MIGRATE_OLD_TABLES = `
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'favourites' AND column_name = 'universe_id') THEN
    DROP TABLE IF EXISTS favourites;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'recently_played' AND column_name = 'universe_id') THEN
    DROP TABLE IF EXISTS recently_played;
  END IF;
END $$;
`;

async function seedBuiltinGames() {
  for (const g of registry) {
    await pool.query(
      `INSERT INTO games (slug, title, description, kind, genre, emoji, min_players, max_players, featured, score_order)
       VALUES ($1, $2, $3, 'builtin', $4, $5, $6, $7, $8, $9)
       ON CONFLICT (slug) DO UPDATE SET
         title = EXCLUDED.title, description = EXCLUDED.description, genre = EXCLUDED.genre, emoji = EXCLUDED.emoji,
         min_players = EXCLUDED.min_players, max_players = EXCLUDED.max_players,
         featured = EXCLUDED.featured, score_order = EXCLUDED.score_order`,
      [g.slug, g.title, g.description, g.genre, g.emoji, g.min, g.max, Boolean(g.featured), g.scoreOrder || null]
    );
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Creates every table and index. Safe to run on every start. Retries because free-tier
// databases (Neon, Render) can take a few seconds to wake up.
async function initDb() {
  if (!config.databaseUrl) {
    throw new Error('DATABASE_URL is not set. Copy .env.example to .env and add your PostgreSQL connection string.');
  }
  let lastErr;
  for (let attempt = 1; attempt <= 5; attempt++) {
    try {
      await pool.query(MIGRATE_OLD_TABLES);
      await pool.query(SCHEMA);
      await seedBuiltinGames();
      console.log(`[db] schema ready, ${registry.length} built-in games seeded`);
      return;
    } catch (err) {
      lastErr = err;
      console.warn(`[db] connection attempt ${attempt}/5 failed: ${err.message}`);
      await sleep(attempt * 1500);
    }
  }
  throw lastErr;
}

module.exports = { pool, query, initDb };
