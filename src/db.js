let Database;
try { Database = require('better-sqlite3'); }
catch { try { Database = require('node:sqlite').DatabaseSync; } catch { throw new Error('No SQLite available. Run `npm install` (or use Node 22.13 or newer).'); } }
const db = new Database(process.env.DB_PATH || 'data.db');
db.exec('PRAGMA journal_mode=WAL');
db.exec(`
CREATE TABLE IF NOT EXISTS guilds(id TEXT PRIMARY KEY, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS xp(g TEXT, u TEXT, xp INTEGER DEFAULT 0, PRIMARY KEY(g,u));
CREATE TABLE IF NOT EXISTS warns(id INTEGER PRIMARY KEY AUTOINCREMENT, g TEXT, u TEXT, mod TEXT, reason TEXT, at INTEGER);
CREATE TABLE IF NOT EXISTS custombots(id TEXT PRIMARY KEY, owner TEXT, token TEXT, name TEXT, avatar TEXT, status TEXT, created INTEGER, prefix TEXT);
CREATE TABLE IF NOT EXISTS aikeys(g TEXT PRIMARY KEY, key TEXT NOT NULL, model TEXT);
CREATE TABLE IF NOT EXISTS starred(msg TEXT PRIMARY KEY);
CREATE TABLE IF NOT EXISTS eco(g TEXT, u TEXT, bal INTEGER DEFAULT 0, bank INTEGER DEFAULT 0, daily INTEGER DEFAULT 0, work INTEGER DEFAULT 0, PRIMARY KEY(g,u));
CREATE TABLE IF NOT EXISTS rroles(g TEXT, msg TEXT, emoji TEXT, role TEXT, PRIMARY KEY(msg,emoji));
CREATE TABLE IF NOT EXISTS giveaways(id TEXT PRIMARY KEY, g TEXT, ch TEXT, prize TEXT, ends INTEGER, winners INTEGER, done INTEGER DEFAULT 0, bot TEXT);
CREATE TABLE IF NOT EXISTS ytcookies(g TEXT PRIMARY KEY, cookies TEXT NOT NULL, meta TEXT, updated INTEGER);
`);
try { db.exec('ALTER TABLE giveaways ADD COLUMN bot TEXT'); } catch {}
try { db.exec('ALTER TABLE custombots ADD COLUMN prefix TEXT'); } catch {}
const cleanPrefix = v => String(v ?? '').trim().slice(0, 5);
const DEFAULTS = () => ({
  prefix: process.env.DEFAULT_PREFIX || ',', botPrefixes: {}, color: '#5865F2', footer: '', nick: '',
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
const getRawGuild = id => { const r = db.prepare('SELECT data FROM guilds WHERE id=?').get(id); return merge(DEFAULTS(), r ? JSON.parse(r.data) : {}); };
const getBotPrefix = botId => {
  if (botId) {
    const r = db.prepare('SELECT prefix FROM custombots WHERE id=?').get(botId);
    if (r) return cleanPrefix(r.prefix) || process.env.DEFAULT_PREFIX || ',';
  }
  return cleanPrefix(getRawGuild('__global').brand?.prefix) || process.env.DEFAULT_PREFIX || ',';
};
const getGuild = (id, botId) => {
  const d = getRawGuild(id);
  if (botId && id !== '__global') {
    const rawPrefix = d.prefix;
    const serverOverride = cleanPrefix(d.botPrefixes?.[botId]);
    if (serverOverride) d.prefix = serverOverride;
    else {
      const r = db.prepare('SELECT prefix FROM custombots WHERE id=?').get(botId);
      const botOwn = r ? cleanPrefix(r.prefix) : cleanPrefix(getRawGuild('__global').brand?.prefix);
      d.prefix = botOwn || cleanPrefix(rawPrefix) || process.env.DEFAULT_PREFIX || ',';
    }
    Object.defineProperty(d, '_rawPrefix', { value: rawPrefix, enumerable: false });
  }
  return d;
};
const saveGuild = (id, d) => {
  const out = '_rawPrefix' in d ? { ...d, prefix: d._rawPrefix } : d;
  db.prepare('INSERT INTO guilds(id,data) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data').run(id, JSON.stringify(out));
};
const setGuild = (id, patch) => { const d = merge(getRawGuild(id), patch); saveGuild(id, d); return d; };
module.exports = { db, getGuild, setGuild, saveGuild, getBotPrefix };
