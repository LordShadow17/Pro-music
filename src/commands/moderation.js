const { PermissionFlagsBits: P } = require('discord.js');
const { db } = require('../db');
const { member, reply, ms, id, log } = require('../util');
// Checks that the target exists, that you outrank them, and that the bot can act on them.
async function can(msg, t, flag, verb) {
  const no = text => reply(msg, text).then(() => false);
  if (!t) return no('Mention a valid member.');
  if (t.id === msg.author.id) return no(`You can't ${verb} yourself.`);
  if (t.id === msg.guild.ownerId || (msg.guild.ownerId !== msg.author.id && t.roles.highest.position >= msg.member.roles.highest.position)) return no("You can't moderate that member.");
  if (!t[flag]) return no(`I can't ${verb} that member. Move my role above theirs and check my permissions.`);
  return true;
}
const why = a => a.slice(1).join(' ').slice(0, 400) || 'No reason provided';
module.exports = [
  { name: 'ban', desc: 'Ban a member (or a user ID)', usage: 'ban @user|id [reason]', perm: P.BanMembers, async run(msg, a) {
    const t = await member(msg, a[0]), uid = id(a[0]);
    if (!t && /^\d{17,20}$/.test(uid)) { // not in the server any more: ban by ID
      try { await msg.guild.members.ban(uid, { reason: why(a) }); } catch { return reply(msg, "I couldn't ban that user."); }
      log(msg.guild, `🔨 ${msg.author} banned <@${uid}>: ${why(a)}`); return reply(msg, `Banned <@${uid}>.`);
    }
    if (!await can(msg, t, 'bannable', 'ban')) return;
    await t.ban({ reason: why(a) }); log(msg.guild, `🔨 ${msg.author} banned **${t.user.username}**: ${why(a)}`); reply(msg, `Banned **${t.user.username}**.`); } },
  { name: 'unban', desc: 'Unban a user by ID', usage: 'unban <id>', perm: P.BanMembers, async run(msg, a) {
    if (!/^\d{17,20}$/.test(id(a[0]))) return reply(msg, 'Usage: `unban <user id>`');
    await msg.guild.members.unban(id(a[0])).then(() => reply(msg, 'Unbanned.')).catch(() => reply(msg, 'That user is not banned.')); } },
  { name: 'kick', desc: 'Kick a member', usage: 'kick @user [reason]', perm: P.KickMembers, async run(msg, a) {
    const t = await member(msg, a[0]); if (!await can(msg, t, 'kickable', 'kick')) return;
    await t.kick(why(a)); log(msg.guild, `👢 ${msg.author} kicked **${t.user.username}**: ${why(a)}`); reply(msg, `Kicked **${t.user.username}**.`); } },
  { name: 'timeout', aliases: ['mute'], desc: 'Timeout a member', usage: 'timeout @user 10m [reason]', perm: P.ModerateMembers, async run(msg, a) {
    const t = await member(msg, a[0]); if (!await can(msg, t, 'moderatable', 'timeout')) return;
    const d = ms(a[1]); if (!d || d > 27 * 864e5) return reply(msg, 'Give a duration like `10m`, `2h`, `7d` (max 27d).');
    await t.timeout(d, a.slice(2).join(' ').slice(0, 400) || 'No reason provided'); reply(msg, `Timed out **${t.user.username}** for ${a[1]}.`); } },
  { name: 'untimeout', aliases: ['unmute'], desc: 'Remove a timeout', usage: 'untimeout @user', perm: P.ModerateMembers, async run(msg, a) {
    const t = await member(msg, a[0]); if (!t) return reply(msg, 'Mention a valid member.');
    await t.timeout(null); reply(msg, `Removed timeout from **${t.user.username}**.`); } },
  { name: 'warn', desc: 'Warn a member', usage: 'warn @user [reason]', perm: P.ModerateMembers, async run(msg, a) {
    const t = await member(msg, a[0]);
    if (!t) return reply(msg, 'Mention a valid member.');
    if (t.id !== msg.guild.ownerId && msg.guild.ownerId !== msg.author.id && t.roles.highest.position >= msg.member.roles.highest.position) return reply(msg, "You can't moderate that member.");
    db.prepare('INSERT INTO warns(g,u,mod,reason,at) VALUES(?,?,?,?,?)').run(msg.guild.id, t.id, msg.author.id, why(a), Date.now());
    log(msg.guild, `⚠️ ${msg.author} warned **${t.user.username}**: ${why(a)}`); reply(msg, `Warned **${t.user.username}**: ${why(a)}`); } },
  { name: 'warnings', aliases: ['warns'], desc: 'List warnings', usage: 'warnings @user', perm: P.ModerateMembers, async run(msg, a) {
    const t = await member(msg, a[0]) || msg.member;
    const rows = db.prepare('SELECT * FROM warns WHERE g=? AND u=? ORDER BY at DESC LIMIT 15').all(msg.guild.id, t.id);
    reply(msg, rows.length ? rows.map(r => `**#${r.id}** <t:${Math.floor(r.at / 1000)}:d> by <@${r.mod}>: ${r.reason}`).join('\n') : 'No warnings.'); } },
  { name: 'clearwarns', desc: 'Clear all warnings of a member', usage: 'clearwarns @user', perm: P.ModerateMembers, async run(msg, a) {
    const t = await member(msg, a[0]); if (!t) return reply(msg, 'Mention a valid member.');
    db.prepare('DELETE FROM warns WHERE g=? AND u=?').run(msg.guild.id, t.id); reply(msg, 'Warnings cleared.'); } },
  { name: 'purge', aliases: ['clear'], desc: 'Delete recent messages (1-99)', usage: 'purge <1-99>', perm: P.ManageMessages, async run(msg, a) {
    const n = parseInt(a[0]); if (!(n >= 1)) return reply(msg, 'Usage: `purge <1-99>`');
    const count = Math.min(n, 99);
    await msg.channel.bulkDelete(count + 1, true); // +1 removes the command message too
    const m = await msg.channel.send(`Deleted up to ${count} messages (Discord skips ones older than 14 days).`); setTimeout(() => m.delete().catch(() => {}), 4000); } },
  { name: 'lock', desc: 'Lock this channel', perm: P.ManageChannels, async run(msg) {
    await msg.channel.permissionOverwrites.edit(msg.guild.roles.everyone, { SendMessages: false }); reply(msg, '🔒 Channel locked.'); } },
  { name: 'unlock', desc: 'Unlock this channel', perm: P.ManageChannels, async run(msg) {
    await msg.channel.permissionOverwrites.edit(msg.guild.roles.everyone, { SendMessages: null }); reply(msg, '🔓 Channel unlocked.'); } },
  { name: 'slowmode', aliases: ['sm'], desc: 'Set slowmode in seconds', usage: 'slowmode <0-21600>', perm: P.ManageChannels, async run(msg, a) {
    const n = parseInt(a[0]); if (!(n >= 0)) return reply(msg, 'Usage: `slowmode <0-21600>`');
    await msg.channel.setRateLimitPerUser(Math.min(n, 21600)); reply(msg, 'Slowmode updated.'); } },
  { name: 'nuke', desc: 'Clone and delete this channel (wipes all messages)', perm: P.ManageChannels, async run(msg) {
    const pos = msg.channel.position, c = await msg.channel.clone(); await msg.channel.delete();
    await c.setPosition(pos).catch(() => {}); c.send('💥 Channel nuked.'); } },
  { name: 'role', desc: 'Toggle a role on a member', usage: 'role @user @role', perm: P.ManageRoles, async run(msg, a) {
    const t = await member(msg, a[0]), r = msg.guild.roles.cache.get(id(a[1]));
    if (!t || !r) return reply(msg, 'Usage: `role @user @role`');
    if (r.managed || r.id === msg.guild.id || r.position >= msg.guild.members.me.roles.highest.position) return reply(msg, "I can't manage that role. Move my role above it.");
    if (r.position >= msg.member.roles.highest.position && msg.guild.ownerId !== msg.author.id) return reply(msg, "You can't manage that role.");
    const has = t.roles.cache.has(r.id); await (has ? t.roles.remove(r) : t.roles.add(r));
    reply(msg, `${has ? 'Removed' : 'Added'} ${r} ${has ? 'from' : 'to'} **${t.user.username}**.`); } },
  { name: 'nick', desc: 'Change a member nickname', usage: 'nick @user <name>', perm: P.ManageNicknames, async run(msg, a) {
    const t = await member(msg, a[0]); if (!await can(msg, t, 'manageable', 'rename')) return;
    await t.setNickname(a.slice(1).join(' ').slice(0, 32) || null); reply(msg, 'Nickname updated.'); } }
];
