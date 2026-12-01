'use strict';

/**
 * Multiplayer rooms for the built-in games. Pure logic with no socket code, so it can be unit tested.
 *
 * The server is a relay. One player in each room is the host. Games decide who is authoritative
 * (usually the host runs the simulation and everyone else sends it their input).
 * The server enforces: who can start or end a game, room size, and basic message validation.
 *
 * `out.toPlayer(playerId, event, payload)` is how this class talks to clients.
 */

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const COLORS = ['#ff5d7a', '#4da3ff', '#19d68a', '#ffb84d', '#b38cff', '#ff8a4d', '#3dd6d0', '#f2d83d', '#ff7ad9', '#a4e05a'];

function cleanName(raw) {
  const name = String(raw || '').replace(/[^\p{L}\p{N} _-]/gu, '').trim().slice(0, 16);
  return name || 'Player';
}

class RoomManager {
  constructor(games, out) {
    this.games = games; // Map slug -> { title, min, max }
    this.out = out;
    this.rooms = new Map(); // code -> room
    this.roomOf = new Map(); // playerId -> code
  }

  newCode() {
    for (;;) {
      let code = '';
      for (let i = 0; i < 4; i++) code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
      if (!this.rooms.has(code)) return code;
    }
  }

  snapshot(room) {
    return {
      code: room.code,
      slug: room.slug,
      state: room.state,
      host: room.host,
      min: room.min,
      max: room.max,
      private: room.priv,
      players: [...room.players.values()].map((p) => ({ id: p.id, name: p.name, color: p.color })),
    };
  }

  broadcast(room, event, payload, exceptId) {
    for (const id of room.players.keys()) if (id !== exceptId) this.out.toPlayer(id, event, payload);
  }

  sendRoom(room) {
    this.broadcast(room, 'room', this.snapshot(room));
  }

  /** Join a room by code, or quick match, or create one. Returns { ok, code } or { ok:false, error }. */
  join(playerId, { slug, code, name, create, priv } = {}) {
    const game = this.games.get(slug);
    if (!game) return { ok: false, error: 'Unknown game.' };
    this.leave(playerId);

    let room = null;
    if (code) {
      room = this.rooms.get(String(code).toUpperCase().trim());
      if (!room || room.slug !== slug) return { ok: false, error: 'Room not found. Check the code.' };
      if (room.state !== 'lobby') return { ok: false, error: 'That game has already started.' };
      if (room.players.size >= room.max) return { ok: false, error: 'That room is full.' };
    } else if (!create) {
      // Quick match: the open public lobby with the most players.
      let best = null;
      for (const r of this.rooms.values()) {
        if (r.slug === slug && !r.priv && r.state === 'lobby' && r.players.size < r.max) {
          if (!best || r.players.size > best.players.size) best = r;
        }
      }
      room = best;
    }
    if (!room) {
      room = {
        code: this.newCode(), slug, state: 'lobby', host: playerId, priv: Boolean(create && priv),
        min: game.min, max: game.max, players: new Map(), seed: 0,
      };
      this.rooms.set(room.code, room);
    }

    const used = new Set([...room.players.values()].map((p) => p.color));
    const color = COLORS.find((c) => !used.has(c)) || COLORS[room.players.size % COLORS.length];
    room.players.set(playerId, { id: playerId, name: cleanName(name), color });
    this.roomOf.set(playerId, room.code);
    this.sendRoom(room);
    return { ok: true, code: room.code };
  }

  leave(playerId) {
    const code = this.roomOf.get(playerId);
    if (!code) return;
    this.roomOf.delete(playerId);
    const room = this.rooms.get(code);
    if (!room) return;
    room.players.delete(playerId);
    if (room.players.size === 0) {
      this.rooms.delete(code);
      return;
    }
    const hostLeft = room.host === playerId;
    if (hostLeft) room.host = room.players.keys().next().value;

    if (room.state === 'playing') {
      if (hostLeft || room.players.size < room.min) {
        room.state = 'lobby';
        this.broadcast(room, 'ended', { text: hostLeft ? 'The host left, so the game was stopped.' : 'Not enough players to continue.' });
      } else {
        this.broadcast(room, 'left', { id: playerId });
      }
    }
    this.sendRoom(room);
  }

  start(playerId) {
    const room = this.rooms.get(this.roomOf.get(playerId));
    if (!room || room.host !== playerId || room.state !== 'lobby') return { ok: false, error: 'Only the host can start a lobby.' };
    if (room.players.size < room.min) return { ok: false, error: `Need at least ${room.min} players.` };
    room.state = 'playing';
    room.seed = Math.floor(Math.random() * 2 ** 31);
    const snap = this.snapshot(room);
    this.broadcast(room, 'started', { ...snap, seed: room.seed, order: snap.players.map((p) => p.id) });
    this.sendRoom(room);
    return { ok: true };
  }

  end(playerId, text) {
    const room = this.rooms.get(this.roomOf.get(playerId));
    if (!room || room.host !== playerId || room.state !== 'playing') return { ok: false };
    room.state = 'lobby';
    this.broadcast(room, 'ended', { text: String(text || 'Game over').slice(0, 300) });
    this.sendRoom(room);
    return { ok: true };
  }

  /** Forward a game message. `to` is undefined (everyone else), 'host', or a player id in the same room. */
  relay(playerId, { type, data, to } = {}) {
    const room = this.rooms.get(this.roomOf.get(playerId));
    if (!room || room.state !== 'playing') return false;
    if (typeof type !== 'string' || type.length === 0 || type.length > 24) return false;
    const msg = { from: playerId, type, data };
    if (to === undefined || to === null) {
      this.broadcast(room, 'relay', msg, playerId);
    } else if (to === 'host') {
      if (room.host !== playerId) this.out.toPlayer(room.host, 'relay', msg);
    } else if (typeof to === 'string' && room.players.has(to) && to !== playerId) {
      this.out.toPlayer(to, 'relay', msg);
    } else {
      return false;
    }
    return true;
  }

  /** Number of players currently inside rooms, per game slug. */
  playersBySlug() {
    const out = {};
    for (const room of this.rooms.values()) out[room.slug] = (out[room.slug] || 0) + room.players.size;
    return out;
  }
}

module.exports = { RoomManager, cleanName };
