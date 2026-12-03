const { db } = require('./db');
const { embed } = require('./util');
async function end(client, id) {
  const g = db.prepare('SELECT * FROM giveaways WHERE id=? AND done=0').get(id);
  if (!g) return false;
  db.prepare('UPDATE giveaways SET done=1 WHERE id=?').run(id);
  const ch = await client.channels.fetch(g.ch).catch(() => null);
  const m = ch && await ch.messages.fetch(id).catch(() => null);
  if (!m) return false;
  const r = m.reactions.cache.get('🎉');
  const users = r ? [...(await r.users.fetch()).filter(u => !u.bot).values()] : [];
  const w = users.sort(() => Math.random() - 0.5).slice(0, g.winners);
  const txt = w.length ? w.map(u => `<@${u.id}>`).join(', ') : 'No valid entries.';
  await m.edit({ embeds: [embed(ch.guild, `**Winner(s):** ${txt}`, `🎉 ${g.prize} (ended)`)] });
  ch.send(w.length ? `Congratulations ${txt}! You won **${g.prize}**` : 'Nobody entered the giveaway.');
  return true;
}
const schedule = (client, id, ends) => setTimeout(() => end(client, id), Math.max(ends - Date.now(), 0));
const sweep = (client, legacy = false) => { for (const g of db.prepare('SELECT id,ends FROM giveaways WHERE done=0 AND (bot=? OR (? AND bot IS NULL))').all(client.user.id, legacy ? 1 : 0)) schedule(client, g.id, g.ends); };
module.exports = { end, schedule, sweep };
