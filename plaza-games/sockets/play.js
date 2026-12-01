'use strict';

const { RoomManager } = require('../services/rooms');
const registry = require('../games/registry');

// Socket.IO namespace "/play": multiplayer rooms for the built-in games.
function initPlay(io) {
  const nsp = io.of('/play');
  const games = new Map(registry.map((g) => [g.slug, { title: g.title, min: g.min, max: g.max }]));
  const rooms = new RoomManager(games, { toPlayer: (id, event, payload) => nsp.to(id).emit(event, payload) });

  nsp.on('connection', (socket) => {
    // Simple token bucket: bursts of 150 messages, refilling at 100 per second.
    let tokens = 150;
    let last = Date.now();
    const allow = () => {
      const now = Date.now();
      tokens = Math.min(150, tokens + ((now - last) / 1000) * 100);
      last = now;
      if (tokens < 1) return false;
      tokens -= 1;
      return true;
    };
    const reply = (cb, payload) => typeof cb === 'function' && cb(payload);

    socket.on('join', (payload, cb) => {
      if (!allow() || !payload || typeof payload !== 'object') return reply(cb, { ok: false, error: 'Bad request.' });
      reply(cb, rooms.join(socket.id, {
        slug: String(payload.slug || ''),
        code: payload.code ? String(payload.code).slice(0, 8) : undefined,
        name: payload.name,
        create: Boolean(payload.create),
        priv: Boolean(payload.priv),
      }));
    });
    socket.on('leave', () => rooms.leave(socket.id));
    socket.on('start', (_, cb) => reply(cb, allow() ? rooms.start(socket.id) : { ok: false, error: 'Slow down.' }));
    socket.on('end', (payload) => allow() && rooms.end(socket.id, payload && payload.text));
    socket.on('relay', (payload) => {
      if (!allow() || !payload || typeof payload !== 'object') return;
      rooms.relay(socket.id, { type: payload.type, data: payload.data, to: payload.to });
    });
    socket.on('disconnect', () => rooms.leave(socket.id));
  });

  return rooms;
}

module.exports = { initPlay };
