// Socket.IO client: online presence, hub activity, notifications and live viewer counts.

import { state, emit, applyPresence, fmtNum, $ } from './util.js';

let socket = null;
let watching = null;

function pushNotification(n) {
  state.notifications.unshift(n);
  state.notifications.length = Math.min(state.notifications.length, 30);
  state.unread += 1;
  emit('notifications:changed');
}

function updateHubPill() {
  const pill = $('#hub-pill');
  if (!pill) return;
  pill.hidden = false;
  $('#hub-online').textContent = fmtNum(state.hub.online);
}

export function connectSocket() {
  disconnectSocket();
  if (typeof window.io !== 'function') return;

  socket = window.io({ auth: { token: state.token || '' } });

  socket.on('connect', () => {
    if (watching) socket.emit('game:view', { gameId: watching });
  });

  socket.on('hub:snapshot', (snap) => {
    state.hub = { online: snap.online, members: snap.members, launches: snap.launches || [] };
    updateHubPill();
    emit('hub:updated');
  });

  socket.on('hub:stats', (stats) => {
    state.hub.online = stats.online;
    state.hub.members = stats.members;
    updateHubPill();
    emit('hub:updated');
  });

  socket.on('activity:launch', (entry) => {
    state.hub.launches.unshift(entry);
    state.hub.launches.length = Math.min(state.hub.launches.length, 15);
    emit('hub:updated');
  });

  socket.on('presence:update', ({ userId, online }) => {
    state.presence.set(Number(userId), Boolean(online));
    applyPresence();
  });

  socket.on('notification', (n) => {
    pushNotification(n);
    emit('toast:notification', n);
    if (n.type.startsWith('friend_')) emit('friends:changed');
  });

  socket.on('friends:changed', () => emit('friends:changed'));

  socket.on('game:viewers', ({ gameId, count }) => emit('viewers:updated', { gameId, count }));
  socket.on('games:live', (counts) => emit('games:live', counts));
  socket.on('game:history', (h) => emit('chat:history', h));
  socket.on('game:chat', (m) => emit('chat:message', m));
}

export function disconnectSocket() {
  if (socket) {
    socket.removeAllListeners();
    socket.disconnect();
    socket = null;
  }
}

export function watchGame(gameId) {
  watching = gameId;
  if (socket && socket.connected) socket.emit('game:view', { gameId });
}

export function unwatchGame(gameId) {
  if (watching === gameId) watching = null;
  if (socket && socket.connected) socket.emit('game:leave');
}

export function sendChat(gameId, text) {
  if (socket && socket.connected) socket.emit('game:chat', { gameId, text });
}
