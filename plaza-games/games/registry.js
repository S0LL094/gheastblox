'use strict';

/**
 * The built-in games. Each one lives in public/games/<slug>/ and is seeded into the database on start-up.
 * scoreOrder: 'high' or 'low' turns on a per-game leaderboard (scores are reported by the game client).
 */
module.exports = [
  { slug: 'connect-four', title: 'Connect Four', emoji: '🔴', genre: 'Board', min: 2, max: 2, featured: true,
    description: 'Drop discs and line up four in a row before your opponent does. Classic head-to-head strategy.' },
  { slug: 'pong-duel', title: 'Pong Duel', emoji: '🏓', genre: 'Arcade', min: 2, max: 2, featured: true,
    description: 'Real-time paddle battle to 7 points. Move with the mouse, touch or W/S and arrow keys.' },
  { slug: 'snake-arena', title: 'Snake Arena', emoji: '🐍', genre: 'Arcade', min: 2, max: 6, featured: true, scoreOrder: 'high',
    description: 'Up to six snakes share one board. Eat to grow, trap your rivals and be the last one slithering.' },
  { slug: 'bumper-sumo', title: 'Bumper Sumo', emoji: '💥', genre: 'Action', min: 2, max: 6, featured: true,
    description: 'Shove your rivals off the shrinking platform. Dash to knock them away. Last one standing wins.' },
  { slug: 'sketch-and-guess', title: 'Sketch & Guess', emoji: '🎨', genre: 'Party', min: 2, max: 8, featured: true, scoreOrder: 'high',
    description: 'Take turns drawing a secret word while everyone else races to guess it. Faster guesses score more.' },
  { slug: 'orb-rush', title: 'Orb Rush', emoji: '🔮', genre: 'Arcade', min: 2, max: 8, scoreOrder: 'high',
    description: 'Glide around the arena grabbing glowing orbs. Sixty seconds, most orbs wins.' },
  { slug: 'reversi', title: 'Reversi', emoji: '⚫', genre: 'Board', min: 2, max: 2,
    description: 'Flank your opponent’s discs to flip them. Control the corners and own the board.' },
  { slug: 'gomoku', title: 'Gomoku', emoji: '⭕', genre: 'Board', min: 2, max: 2,
    description: 'Five in a row on a 15 by 15 grid. Simple rules, deep tactics.' },
  { slug: 'memory-match', title: 'Memory Match', emoji: '🃏', genre: 'Puzzle', min: 2, max: 4,
    description: 'Flip cards to find pairs. A match earns a point and another turn.' },
  { slug: 'math-rush', title: 'Math Rush', emoji: '➗', genre: 'Puzzle', min: 2, max: 8, scoreOrder: 'high',
    description: 'Quick-fire arithmetic. The first player to type the right answer takes the point.' },
  { slug: 'type-racer', title: 'Type Racer', emoji: '⌨️', genre: 'Word', min: 2, max: 8, scoreOrder: 'high',
    description: 'Race to type the sentence perfectly. Your words per minute go on the leaderboard.' },
  { slug: 'reflex-showdown', title: 'Reflex Showdown', emoji: '⚡', genre: 'Action', min: 2, max: 8, scoreOrder: 'low',
    description: 'Wait for green, then click. Jump the gun and you lose the round. Lowest reaction time ranks.' },
  { slug: 'rock-paper-scissors', title: 'Rock Paper Scissors Arena', emoji: '✊', genre: 'Party', min: 2, max: 8,
    description: 'Everyone picks at once, then all hands are revealed. Five rounds, most wins takes it.' },
  { slug: 'tug-of-war', title: 'Tug of War', emoji: '🪢', genre: 'Party', min: 2, max: 10,
    description: 'Two teams, one rope. Tap as fast as you can and drag it over your line.' },
  { slug: 'simon-together', title: 'Simon Together', emoji: '🟩', genre: 'Puzzle', min: 1, max: 4, scoreOrder: 'high',
    description: 'Watch the pattern, then repeat it, taking turns with friends. How many rounds can your team reach?' },
];
