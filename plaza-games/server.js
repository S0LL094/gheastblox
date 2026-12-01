'use strict';

const path = require('path');
const http = require('http');
const express = require('express');
const helmet = require('helmet');
const compression = require('compression');
const rateLimit = require('express-rate-limit');

const config = require('./config');
const { initDb, pool } = require('./database/init');
const { initSocket } = require('./sockets');

const authRoutes = require('./routes/auth');
const gameRoutes = require('./routes/games');
const userRoutes = require('./routes/users');
const friendRoutes = require('./routes/friends');
const favouriteRoutes = require('./routes/favourites');
const recentRoutes = require('./routes/recent');

const app = express();
const server = http.createServer(app);

// Render (and most hosts) put a proxy in front of the app. This makes req.ip and rate limiting use the real client IP.
app.set('trust proxy', 1);
app.disable('x-powered-by');

app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:'],
        // Community games are shown in sandboxed frames, so any https site may be framed.
        frameSrc: ["'self'", 'https:'],
        connectSrc: ["'self'", 'ws:', 'wss:'],
        fontSrc: ["'self'"],
        objectSrc: ["'none'"],
        frameAncestors: ["'self'"],
        // Upgrading requests to https breaks http://localhost in some browsers, so only do it in production.
        'upgrade-insecure-requests': config.isProd ? [] : null,
      },
    },
    crossOriginEmbedderPolicy: false,
  })
);
app.use(compression());
app.use(express.json({ limit: '10kb' }));

app.get('/healthz', (req, res) => res.json({ ok: true }));

app.use(
  '/api',
  rateLimit({
    windowMs: 60 * 1000,
    limit: 300,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'Too many requests. Please slow down.', code: 'rate_limited' },
  })
);

app.use('/api/auth', authRoutes);
app.use('/api/games', gameRoutes);
app.use('/api/users', userRoutes);
app.use('/api/friends', friendRoutes);
app.use('/api/favourites', favouriteRoutes);
app.use('/api/recent', recentRoutes);

// Anything under /api that did not match a route above.
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));

app.use(
  express.static(path.join(__dirname, 'public'), {
    maxAge: config.isProd ? '1h' : 0,
    etag: true,
  })
);

// Central error handler: never leak stack traces or internals to the client.
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err.type === 'entity.parse.failed' || err.type === 'entity.too.large') {
    return res.status(err.status || 400).json({ error: 'Invalid request body.' });
  }
  const status = Number.isInteger(err.status) && err.status >= 400 && err.status < 600 ? err.status : 500;
  if (status >= 500 && status !== 503) console.error('[error]', req.method, req.originalUrl, err);
  res.status(status).json({
    error: status === 500 ? 'Something went wrong on our side. Please try again.' : err.message,
    code: err.code,
  });
});

async function start() {
  await initDb();
  initSocket(server);
  server.listen(config.port, () => {
    console.log(`[server] listening on port ${config.port} (${config.NODE_ENV})`);
    if (!config.isProd) console.log(`[server] open http://localhost:${config.port}`);
  });
}

function shutdown(signal) {
  console.log(`[server] ${signal} received, shutting down`);
  server.close(() => pool.end().finally(() => process.exit(0)));
  setTimeout(() => process.exit(1), 10000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('unhandledRejection', (reason) => console.error('[unhandledRejection]', reason));

start().catch((err) => {
  console.error('[server] failed to start:', err.message);
  process.exit(1);
});
