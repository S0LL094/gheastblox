'use strict';

const crypto = require('crypto');

// In-memory presence and hub activity. Fine for one Render instance; a multi-instance
// deployment would move this into Redis with the Socket.IO Redis adapter.
const onlineUsers = new Map(); // userId -> Set(socketId)
const recentLaunches = [];
const MAX_LAUNCHES = 15;
let io = null;

function attach(ioInstance) {
  io = ioInstance;
}

const isOnline = (userId) => onlineUsers.has(Number(userId));
const onlineUserCount = () => onlineUsers.size;
const socketCount = () => (io ? io.engine.clientsCount : 0);

function addSocket(userId, socketId) {
  const set = onlineUsers.get(userId) || new Set();
  const wasOffline = set.size === 0;
  set.add(socketId);
  onlineUsers.set(userId, set);
  return wasOffline;
}

// Returns true when this was the user's last open connection.
function removeSocket(userId, socketId) {
  const set = onlineUsers.get(userId);
  if (!set) return false;
  set.delete(socketId);
  if (set.size === 0) {
    onlineUsers.delete(userId);
    return true;
  }
  return false;
}

function emitToUser(userId, event, payload) {
  if (io) io.to(`user:${userId}`).emit(event, payload);
}

function broadcast(event, payload) {
  if (io) io.emit(event, payload);
}

function notify(userId, { type, title, message, data = {} }) {
  emitToUser(userId, 'notification', {
    id: crypto.randomUUID(),
    type,
    title,
    message,
    data,
    createdAt: new Date().toISOString(),
  });
}

function recordLaunch(entry) {
  recentLaunches.unshift(entry);
  recentLaunches.length = Math.min(recentLaunches.length, MAX_LAUNCHES);
  broadcast('activity:launch', entry);
}

// How many people have each game's page open right now: Map(gameId -> count).
function viewerCounts() {
  const counts = new Map();
  if (!io) return counts;
  for (const [room, sockets] of io.sockets.adapter.rooms) {
    if (room.startsWith('game:')) counts.set(Number(room.slice(5)), sockets.size);
  }
  return counts;
}

const getStats = () => ({ online: socketCount(), members: onlineUserCount() });
const getSnapshot = () => ({ ...getStats(), launches: recentLaunches });

module.exports = {
  attach,
  isOnline,
  addSocket,
  removeSocket,
  emitToUser,
  broadcast,
  notify,
  recordLaunch,
  viewerCounts,
  getStats,
  getSnapshot,
};
