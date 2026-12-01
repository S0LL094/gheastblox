'use strict';

// Preset avatars. The client renders each one as a gradient circle with a glyph.
const AVATARS = [
  { id: 'emerald', name: 'Emerald', from: '#19d68a', to: '#04783f', glyph: '🎮' },
  { id: 'rocket', name: 'Rocket', from: '#ff7a59', to: '#c2255c', glyph: '🚀' },
  { id: 'fox', name: 'Fox', from: '#ffb347', to: '#d9480f', glyph: '🦊' },
  { id: 'dragon', name: 'Dragon', from: '#6ee7b7', to: '#0f766e', glyph: '🐲' },
  { id: 'alien', name: 'Alien', from: '#a78bfa', to: '#4c1d95', glyph: '👾' },
  { id: 'robot', name: 'Robot', from: '#7dd3fc', to: '#1d4ed8', glyph: '🤖' },
  { id: 'unicorn', name: 'Unicorn', from: '#f9a8d4', to: '#9d174d', glyph: '🦄' },
  { id: 'panda', name: 'Panda', from: '#e5e7eb', to: '#4b5563', glyph: '🐼' },
  { id: 'bolt', name: 'Bolt', from: '#fde047', to: '#a16207', glyph: '⚡' },
  { id: 'flame', name: 'Flame', from: '#fb923c', to: '#b91c1c', glyph: '🔥' },
  { id: 'moon', name: 'Moon', from: '#818cf8', to: '#1e1b4b', glyph: '🌙' },
  { id: 'target', name: 'Target', from: '#f87171', to: '#7f1d1d', glyph: '🎯' },
];

const AVATAR_IDS = new Set(AVATARS.map((a) => a.id));

function randomAvatarId() {
  return AVATARS[Math.floor(Math.random() * AVATARS.length)].id;
}

module.exports = { AVATARS, AVATAR_IDS, randomAvatarId };
