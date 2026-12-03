let Database;
try { Database = require('better-sqlite3'); }
catch { try { Database = require('node:sqlite').DatabaseSync; } catch { throw new Error('No SQLite available. Run `npm install` (or use Node 22.13 or newer).'); } }
const db = new Database(process.env.DB_PATH || 'data.db');
db.exec('PRAGMA journal_mode=WAL');
db.exec(`
CREATE TABLE IF NOT EXISTS guilds(id TEXT PRIMARY KEY, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS xp(g TEXT, u TEXT, xp INTEGER DEFAULT 0, PRIMARY KEY(g,u));
CREATE TABLE IF NOT EXISTS warns(id INTEGER PRIMARY KEY AUTOINCREMENT, g TEXT, u TEXT, mod TEXT, reason TEXT, at INTEGER);
CREATE TABLE IF NOT EXISTS custombots(id TEXT PRIMARY KEY, owner TEXT, token TEXT, name TEXT, avatar TEXT, status TEXT, created INTEGER);
CREATE TABLE IF NOT EXISTS aikeys(g TEXT PRIMARY KEY, key TEXT NOT NULL, model TEXT);
CREATE TABLE IF NOT EXISTS starred(msg TEXT PRIMARY KEY);
CREATE TABLE IF NOT EXISTS eco(g TEXT, u TEXT, bal INTEGER DEFAULT 0, bank INTEGER DEFAULT 0, daily INTEGER DEFAULT 0, work INTEGER DEFAULT 0, PRIMARY KEY(g,u));
CREATE TABLE IF NOT EXISTS rroles(g TEXT, msg TEXT, emoji TEXT, role TEXT, PRIMARY KEY(msg,emoji));
CREATE TABLE IF NOT EXISTS giveaways(id TEXT PRIMARY KEY, g TEXT, ch TEXT, prize TEXT, ends INTEGER, winners INTEGER, done INTEGER DEFAULT 0, bot TEXT);
`);
try { db.exec('ALTER TABLE giveaways ADD COLUMN bot TEXT'); } catch {}
const DEFAULTS = () => ({
  prefix: process.env.DEFAULT_PREFIX || ',', color: '#5865F2', footer: '', nick: '',
  welcome: { channel: '', message: 'Welcome {user} to **{server}**! You are member #{count}.' },
  leave: { channel: '', message: '**{name}** left the server.' },
  autoroles: [], logChannel: '',
  antinuke: { enabled: false, limit: 3, whitelist: [] },
  levels: { enabled: true, channel: '', message: '{user} reached level **{level}**!' },
  starboard: { channel: '', threshold: 3 },
  autoresponders: {}, customCommands: {}, shop: {},
  economy: { currency: '🪙', daily: 200 }
});
const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
const merge = (a, b) => { for (const k in b) a[k] = isObj(b[k]) && isObj(a[k]) ? merge(a[k], b[k]) : b[k]; return a; };
const getGuild = id => { const r = db.prepare('SELECT data FROM guilds WHERE id=?').get(id); return merge(DEFAULTS(), r ? JSON.parse(r.data) : {}); };
const saveGuild = (id, d) => db.prepare('INSERT INTO guilds(id,data) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data').run(id, JSON.stringify(d));
const setGuild = (id, patch) => { const d = merge(getGuild(id), patch); saveGuild(id, d); return d; };
module.exports = { db, getGuild, setGuild, saveGuild };
