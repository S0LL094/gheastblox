'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { RoomManager } = require('../services/rooms');

function setup() {
  const log = [];
  const games = new Map([
    ['duo', { title: 'Duo', min: 2, max: 2 }],
    ['party', { title: 'Party', min: 2, max: 4 }],
  ]);
  const rm = new RoomManager(games, { toPlayer: (id, event, payload) => log.push({ id, event, payload }) });
  const last = (id, event) => [...log].reverse().find((e) => e.id === id && e.event === event)?.payload;
  return { rm, log, last };
}

test('quick match puts two players in the same room and creates a new one when full', () => {
  const { rm } = setup();
  const a = rm.join('a', { slug: 'duo', name: 'Ann' });
  const b = rm.join('b', { slug: 'duo', name: 'Bob' });
  const c = rm.join('c', { slug: 'duo', name: 'Cy' });
  assert.equal(a.code, b.code);
  assert.notEqual(a.code, c.code);
});

test('private rooms are skipped by quick match but joinable by code', () => {
  const { rm } = setup();
  const a = rm.join('a', { slug: 'party', create: true, priv: true });
  const b = rm.join('b', { slug: 'party' });
  assert.notEqual(a.code, b.code);
  const c = rm.join('c', { slug: 'party', code: a.code.toLowerCase() });
  assert.equal(c.ok, true);
  assert.equal(c.code, a.code);
});

test('join errors: unknown game, bad code, wrong game, full room', () => {
  const { rm } = setup();
  assert.equal(rm.join('a', { slug: 'nope' }).ok, false);
  assert.equal(rm.join('a', { slug: 'duo', code: 'ZZZZ' }).ok, false);
  const r = rm.join('a', { slug: 'duo' });
  assert.equal(rm.join('b', { slug: 'party', code: r.code }).ok, false);
  rm.join('b', { slug: 'duo', code: r.code });
  assert.match(rm.join('c', { slug: 'duo', code: r.code }).error, /full/);
});

test('only the host can start, and only with enough players', () => {
  const { rm, last } = setup();
  const { code } = rm.join('a', { slug: 'duo' });
  assert.equal(rm.start('a').ok, false);
  rm.join('b', { slug: 'duo', code });
  assert.equal(rm.start('b').ok, false);
  assert.equal(rm.start('a').ok, true);
  const started = last('b', 'started');
  assert.deepEqual(started.order, ['a', 'b']);
  assert.equal(typeof started.seed, 'number');
  assert.equal(rm.join('c', { slug: 'duo', code }).ok, false);
});

test('relay: broadcast, to host, to one player, and blocked outside a running game', () => {
  const { rm, log } = setup();
  const { code } = rm.join('a', { slug: 'party' });
  rm.join('b', { slug: 'party', code });
  rm.join('c', { slug: 'party', code });
  assert.equal(rm.relay('a', { type: 'x', data: 1 }), false);
  rm.start('a');
  log.length = 0;
  rm.relay('b', { type: 'move', data: 5 });
  assert.deepEqual(log.filter((e) => e.event === 'relay').map((e) => e.id).sort(), ['a', 'c']);
  log.length = 0;
  rm.relay('b', { type: 'pick', data: 2, to: 'host' });
  assert.deepEqual(log.map((e) => e.id), ['a']);
  log.length = 0;
  rm.relay('a', { type: 'secret', data: 'w', to: 'c' });
  assert.deepEqual(log.map((e) => e.id), ['c']);
  assert.equal(rm.relay('a', { type: 'x', to: 'stranger' }), false);
  assert.equal(rm.relay('a', { type: 'a'.repeat(30) }), false);
});

test('leaving: host leaving mid-game stops it, non-host leaving continues if enough remain', () => {
  const { rm, last } = setup();
  const { code } = rm.join('a', { slug: 'party' });
  rm.join('b', { slug: 'party', code });
  rm.join('c', { slug: 'party', code });
  rm.start('a');
  rm.leave('c');
  assert.equal(last('a', 'left').id, 'c');
  assert.equal(last('a', 'room').state, 'playing');
  rm.leave('a');
  assert.match(last('b', 'ended').text, /host left/);
  assert.equal(last('b', 'room').host, 'b');
  assert.equal(last('b', 'room').state, 'lobby');
});

test('host ends the game and the room returns to the lobby; empty rooms are deleted', () => {
  const { rm, last } = setup();
  const { code } = rm.join('a', { slug: 'duo' });
  rm.join('b', { slug: 'duo', code });
  rm.start('a');
  assert.equal(rm.end('b', 'x').ok, false);
  assert.equal(rm.end('a', 'A wins').ok, true);
  assert.equal(last('b', 'ended').text, 'A wins');
  assert.equal(last('b', 'room').state, 'lobby');
  rm.leave('a');
  rm.leave('b');
  assert.equal(rm.rooms.size, 0);
});

test('names are sanitised and colours are unique within a room', () => {
  const { rm, last } = setup();
  const { code } = rm.join('a', { slug: 'party', name: '<b>Evil</b>  ' + 'x'.repeat(40) });
  rm.join('b', { slug: 'party', code, name: '' });
  const snap = last('a', 'room');
  assert.equal(/[<>]/.test(snap.players[0].name), false);
  assert.ok(snap.players[0].name.length <= 16);
  assert.equal(snap.players[1].name, 'Player');
  assert.notEqual(snap.players[0].color, snap.players[1].color);
});
