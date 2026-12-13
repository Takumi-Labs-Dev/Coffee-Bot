require('dotenv').config({ quiet: true });
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const DB_PATH = process.env.DB_PATH || path.join(ROOT, 'data', 'coffee.sqlite');
const DATA_DIR = path.dirname(DB_PATH);
const PORT = Number(process.env.SERVER_PORT) || Number(process.env.DASHBOARD_PORT) || 3002;
const PUBLIC_URL = (process.env.PUBLIC_URL || `http://localhost:${PORT}`).replace(/\/+$/, '');

// SESSION_SECRET is optional: if unset, one is generated once and kept next to the database.
function sessionSecret() {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  const file = path.join(DATA_DIR, '.session-secret');
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(file)) fs.writeFileSync(file, crypto.randomBytes(48).toString('hex'), { mode: 0o600 });
  return fs.readFileSync(file, 'utf8').trim();
}

// True when the dashboard is only reachable from the computer running the bot.
const LOCAL_ONLY = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/i.test(PUBLIC_URL);

module.exports = { ROOT, DB_PATH, DATA_DIR, PORT, PUBLIC_URL, LOCAL_ONLY, sessionSecret };
