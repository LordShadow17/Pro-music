const { db } = require('./db');
const key = e => e.id || e.name;
const handle = add => async (r, u) => {
  try {
    if (u.bot) return;
    if (r.partial) r = await r.fetch().catch(() => null);
    if (!r || !r.message.guild) return;
    const row = db.prepare('SELECT role FROM rroles WHERE msg=? AND emoji=?').get(r.message.id, key(r.emoji));
    if (!row) return;
    const m = await r.message.guild.members.fetch(u.id).catch(() => null);
    if (m) await (add ? m.roles.add(row.role) : m.roles.remove(row.role)).catch(() => {});
  } catch (e) { console.error('[reactionrole]', e?.message || e); }
};
module.exports = client => { client.on('messageReactionAdd', handle(true)); client.on('messageReactionRemove', handle(false)); };
