'use strict';

require('dotenv').config();
const crypto = require('crypto');

const NODE_ENV = process.env.NODE_ENV || 'development';
const isProd = NODE_ENV === 'production';

let jwtSecret = process.env.JWT_SECRET;
if (!jwtSecret || jwtSecret.length < 16) {
  if (isProd) {
    console.error('FATAL: JWT_SECRET must be set to a random string of 16+ characters in production.');
    process.exit(1);
  }
  jwtSecret = crypto.randomBytes(48).toString('hex');
  console.warn('[config] JWT_SECRET is missing or too short. Using a temporary secret, so logins reset on every restart.');
}

module.exports = {
  NODE_ENV,
  isProd,
  port: Number(process.env.PORT) || 3000,
  databaseUrl: process.env.DATABASE_URL || '',
  jwtSecret,
  jwtExpiresIn: '30d',
  bcryptRounds: 10, // pure-JS bcryptjs is slow on free-tier CPUs; 10 keeps logins responsive
};
