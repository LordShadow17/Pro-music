const { db } = require('../db');
const { reply, member, lvl } = require('../util');
module.exports = [
  { name: 'rank', aliases: ['level'], desc: 'Show your level', usage: 'rank [@user]', async run(msg, a) {
    const m = await member(msg, a[0]) || msg.member;
    const xp = db.prepare('SELECT xp FROM xp WHERE g=? AND u=?').get(msg.guild.id, m.id)?.xp || 0, l = lvl(xp);
    reply(msg, `**${m.user.username}** is level **${l}** with **${xp} XP** (next level at ${(l + 1) ** 2 * 100} XP)`); } },
  { name: 'leaderboard', aliases: ['lb'], desc: 'Top 10 members by XP', run(msg) {
    const rows = db.prepare('SELECT u,xp FROM xp WHERE g=? ORDER BY xp DESC LIMIT 10').all(msg.guild.id);
    reply(msg, rows.length ? rows.map((r, i) => `**${i + 1}.** <@${r.u}> level ${lvl(r.xp)} (${r.xp} XP)`).join('\n') : 'Nobody has XP yet.'); } }
];
