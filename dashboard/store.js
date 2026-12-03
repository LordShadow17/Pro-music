// Keeps dashboard logins in the SQLite database so they survive restarts.
module.exports = session => {
  const { db } = require('../src/db');
  db.exec('CREATE TABLE IF NOT EXISTS sessions(sid TEXT PRIMARY KEY, data TEXT NOT NULL, exp INTEGER NOT NULL)');
  setInterval(() => { try { db.prepare('DELETE FROM sessions WHERE exp<?').run(Date.now()); } catch {} }, 36e5).unref();
  const save = (sid, sess) => {
    const exp = sess.cookie?.expires ? new Date(sess.cookie.expires).getTime() : Date.now() + 6048e5;
    db.prepare('INSERT INTO sessions(sid,data,exp) VALUES(?,?,?) ON CONFLICT(sid) DO UPDATE SET data=excluded.data, exp=excluded.exp').run(sid, JSON.stringify(sess), exp);
  };
  return class SqliteStore extends session.Store {
    get(sid, cb) { try { const r = db.prepare('SELECT data,exp FROM sessions WHERE sid=?').get(sid); cb(null, r && r.exp > Date.now() ? JSON.parse(r.data) : null); } catch (e) { cb(e); } }
    set(sid, sess, cb) { try { save(sid, sess); cb?.(null); } catch (e) { cb?.(e); } }
    touch(sid, sess, cb) { this.set(sid, sess, cb); }
    destroy(sid, cb) { try { db.prepare('DELETE FROM sessions WHERE sid=?').run(sid); cb?.(null); } catch (e) { cb?.(e); } }
  };
};
