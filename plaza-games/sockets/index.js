'use strict';

const { Server } = require('socket.io');
const { query } = require('../database/init');
const { verifyToken } = require('../middleware/auth');
const realtime = require('../services/realtime');
const { getFriendIds } = require('../services/friends');
const { initPlay } = require('./play');

const OFFLINE_GRACE_MS = 8000; // a page refresh should not flash friends offline
const offlineTimers = new Map();
const chatHistory = new Map(); // gameId -> last messages
const MAX_HISTORY = 30;

async function broadcastPresence(userId, online) {
  try {
    const friendIds = await getFriendIds(userId);
    for (const friendId of friendIds) realtime.emitToUser(friendId, 'presence:update', { userId, online });
    return friendIds;
  } catch (err) {
    console.warn('[socket] presence broadcast failed:', err.message);
    return [];
  }
}

function initSocket(httpServer) {
  // Game messages are small. 100 KB is plenty for a batch of drawing strokes.
  const io = new Server(httpServer, { serveClient: true, pingTimeout: 30000, maxHttpBufferSize: 1e5 });
  realtime.attach(io);
  initPlay(io);

  // Visitors without an account may connect (for live hub stats). A valid token identifies the member.
  io.use(async (socket, next) => {
    const token = socket.handshake.auth && socket.handshake.auth.token;
    if (typeof token === 'string' && token) {
      const id = verifyToken(token);
      if (id) {
        try {
          const { rows } = await query('SELECT id, username, avatar FROM users WHERE id = $1', [id]);
          if (rows[0]) socket.data.user = rows[0];
        } catch (err) {
          console.warn('[socket] auth lookup failed:', err.message);
        }
      }
    }
    next();
  });

  // Push live "here now" counts to everyone whenever they change.
  let lastLive = '';
  const liveTimer = setInterval(() => {
    const obj = Object.fromEntries(realtime.viewerCounts());
    const json = JSON.stringify(obj);
    if (json !== lastLive) {
      lastLive = json;
      io.emit('games:live', obj);
    }
  }, 4000);
  liveTimer.unref();

  const viewers = (gameId) => {
    const room = io.sockets.adapter.rooms.get(`game:${gameId}`);
    return room ? room.size : 0;
  };
  const announceViewers = (gameId) => io.to(`game:${gameId}`).emit('game:viewers', { gameId, count: viewers(gameId) });

  io.on('connection', async (socket) => {
    const user = socket.data.user;

    if (user) {
      socket.join(`user:${user.id}`);
      const pending = offlineTimers.get(user.id);
      if (pending) {
        clearTimeout(pending);
        offlineTimers.delete(user.id);
      }
      const cameOnline = realtime.addSocket(user.id, socket.id) && !pending;
      if (cameOnline) {
        const friendIds = await broadcastPresence(user.id, true);
        for (const friendId of friendIds) {
          realtime.notify(friendId, {
            type: 'friend_online',
            title: `${user.username} is online`,
            message: 'Your friend just joined the hub.',
            data: { userId: user.id },
          });
        }
      }
    }

    socket.emit('hub:snapshot', { ...realtime.getSnapshot(), authenticated: Boolean(user) });
    io.emit('hub:stats', realtime.getStats());

    const leaveGameRooms = () => {
      for (const room of socket.rooms) {
        if (room.startsWith('game:')) {
          socket.leave(room);
          announceViewers(room.slice(5));
        }
      }
    };

    // The game page tells us which game it is showing, for "here now" counts and the game chat.
    socket.on('game:view', (payload) => {
      const gameId = Number(payload && payload.gameId);
      if (!Number.isSafeInteger(gameId) || gameId < 1) return;
      leaveGameRooms();
      socket.join(`game:${gameId}`);
      announceViewers(gameId);
      socket.emit('game:history', { gameId, messages: chatHistory.get(gameId) || [] });
    });
    socket.on('game:leave', leaveGameRooms);

    let lastChat = 0;
    socket.on('game:chat', (payload) => {
      if (!user || !payload) return;
      const gameId = Number(payload.gameId);
      const text = typeof payload.text === 'string' ? payload.text.replace(/\s+/g, ' ').trim().slice(0, 200) : '';
      if (!text || !socket.rooms.has(`game:${gameId}`)) return;
      const now = Date.now();
      if (now - lastChat < 800) return;
      lastChat = now;
      const message = { gameId, user: { id: user.id, username: user.username, avatar: user.avatar }, text, at: new Date().toISOString() };
      const history = chatHistory.get(gameId) || [];
      history.push(message);
      if (history.length > MAX_HISTORY) history.shift();
      chatHistory.set(gameId, history);
      io.to(`game:${gameId}`).emit('game:chat', message);
    });

    socket.on('disconnecting', () => {
      for (const room of socket.rooms) {
        if (room.startsWith('game:')) {
          io.to(room).emit('game:viewers', { gameId: Number(room.slice(5)), count: Math.max(0, viewers(room.slice(5)) - 1) });
        }
      }
    });

    socket.on('disconnect', () => {
      if (user) {
        const wasLast = realtime.removeSocket(user.id, socket.id);
        if (wasLast) {
          const timer = setTimeout(() => {
            offlineTimers.delete(user.id);
            if (realtime.isOnline(user.id)) return;
            query('UPDATE users SET last_seen_at = NOW() WHERE id = $1', [user.id]).catch(() => {});
            broadcastPresence(user.id, false);
          }, OFFLINE_GRACE_MS);
          offlineTimers.set(user.id, timer);
        }
      }
      io.emit('hub:stats', realtime.getStats());
    });
  });

  return io;
}

module.exports = { initSocket };
