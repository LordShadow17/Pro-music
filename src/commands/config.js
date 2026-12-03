const { PermissionFlagsBits: P } = require('discord.js');
const { getGuild, setGuild, saveGuild } = require('../db');
const { reply, id } = require('../util');
const M = P.ManageGuild;
const chan = (msg, a) => msg.guild.channels.cache.get(id(a));
module.exports = [
  { name: 'prefix', desc: "Set this bot's server prefix", usage: 'prefix <new|reset>', perm: M, run(msg, a, { client }) {
    if (!a[0] || a[0].length > 5) return reply(msg, 'Give a prefix up to 5 characters.');
    if (a[0].toLowerCase() === 'reset') {
      const d = getGuild(msg.guild.id);
      if (d.botPrefixes) { delete d.botPrefixes[client.user.id]; saveGuild(msg.guild.id, d); }
      return reply(msg, `Prefix is now \`${getGuild(msg.guild.id, client.user.id).prefix}\``);
    }
    setGuild(msg.guild.id, { botPrefixes: { [client.user.id]: a[0] } }); reply(msg, `Prefix is now \`${a[0]}\``); } },
  { name: 'welcome', desc: 'Set welcome channel/message, or `off`', usage: 'welcome #channel [message]  ({user} {name} {server} {count})', perm: M, run(msg, a) {
    if (a[0] === 'off') { setGuild(msg.guild.id, { welcome: { channel: '' } }); return reply(msg, 'Welcome messages disabled.'); }
    const c = chan(msg, a[0]); if (!c) return reply(msg, 'Usage: `welcome #channel [message]` or `welcome off`');
    setGuild(msg.guild.id, { welcome: { channel: c.id, ...(a[1] ? { message: a.slice(1).join(' ') } : {}) } }); reply(msg, `Welcome messages go to ${c}.`); } },
  { name: 'leave', desc: 'Set leave channel/message, or `off`', usage: 'leave #channel [message]', perm: M, run(msg, a) {
    if (a[0] === 'off') { setGuild(msg.guild.id, { leave: { channel: '' } }); return reply(msg, 'Leave messages disabled.'); }
    const c = chan(msg, a[0]); if (!c) return reply(msg, 'Usage: `leave #channel [message]` or `leave off`');
    setGuild(msg.guild.id, { leave: { channel: c.id, ...(a[1] ? { message: a.slice(1).join(' ') } : {}) } }); reply(msg, `Leave messages go to ${c}.`); } },
  { name: 'autorole', desc: 'Roles given to new members', usage: 'autorole add|remove|list [@role]', perm: M, run(msg, a) {
    const s = getGuild(msg.guild.id), r = id(a[1]);
    if (a[0] === 'add' && msg.guild.roles.cache.has(r)) { setGuild(msg.guild.id, { autoroles: [...new Set([...s.autoroles, r])] }); return reply(msg, 'Autorole added.'); }
    if (a[0] === 'remove') { setGuild(msg.guild.id, { autoroles: s.autoroles.filter(x => x !== r) }); return reply(msg, 'Autorole removed.'); }
    reply(msg, s.autoroles.length ? s.autoroles.map(x => `<@&${x}>`).join(' ') : 'No autoroles. Use `autorole add @role`.'); } },
  { name: 'logs', desc: 'Set the mod/log channel, or `off`', usage: 'logs #channel', perm: M, run(msg, a) {
    const c = chan(msg, a[0]); setGuild(msg.guild.id, { logChannel: c ? c.id : '' }); reply(msg, c ? `Logging to ${c}.` : 'Logging disabled.'); } },
  { name: 'color', aliases: ['colour'], desc: 'Set the embed color (branding)', usage: 'color #5865F2', perm: M, run(msg, a) {
    if (!/^#?[0-9a-f]{6}$/i.test(a[0] || '')) return reply(msg, 'Give a hex color like `#ff5c8a`.'); setGuild(msg.guild.id, { color: '#' + a[0].replace('#', '') }); reply(msg, 'Embed color updated.'); } },
  { name: 'footer', desc: 'Set embed footer text (branding), or `off`', usage: 'footer <text>', perm: M, run(msg, a) {
    setGuild(msg.guild.id, { footer: a[0] === 'off' ? '' : a.join(' ').slice(0, 100) }); reply(msg, 'Footer updated.'); } },
  { name: 'botnick', desc: "Change the bot's nickname here (branding)", usage: 'botnick <name>', perm: M, async run(msg, a) {
    const n = a.join(' ').slice(0, 32); setGuild(msg.guild.id, { nick: n }); await msg.guild.members.me.setNickname(n || null); reply(msg, 'Bot nickname updated.'); } },
  { name: 'levels', desc: 'Toggle the leveling system', usage: 'levels on|off', perm: M, run(msg, a) {
    setGuild(msg.guild.id, { levels: { enabled: a[0] !== 'off' } }); reply(msg, `Leveling ${a[0] !== 'off' ? 'enabled' : 'disabled'}.`); } },
  { name: 'starboard', desc: 'Set starboard channel and star threshold', usage: 'starboard #channel [stars]', perm: M, run(msg, a) {
    const c = chan(msg, a[0]); setGuild(msg.guild.id, { starboard: { channel: c ? c.id : '', threshold: parseInt(a[1]) || 3 } }); reply(msg, c ? `Starboard set to ${c}.` : 'Starboard disabled.'); } },
  { name: 'autoresponder', aliases: ['ar'], desc: 'Auto replies', usage: 'autoresponder add <trigger> | <response> / remove <trigger> / list', perm: M, run(msg, a) {
    const s = getGuild(msg.guild.id), rest = a.slice(1).join(' ');
    if (a[0] === 'add') { const [t, ...r] = rest.split('|'); if (!t?.trim() || !r.length) return reply(msg, 'Usage: `ar add hello | Hi there!`'); s.autoresponders[t.trim().toLowerCase()] = r.join('|').trim(); saveGuild(msg.guild.id, s); return reply(msg, 'Autoresponder added.'); }
    if (a[0] === 'remove') { delete s.autoresponders[rest.toLowerCase()]; saveGuild(msg.guild.id, s); return reply(msg, 'Removed.'); }
    reply(msg, Object.keys(s.autoresponders).map(k => `\`${k}\``).join(', ') || 'None yet.'); } },
  { name: 'antinuke', desc: 'Auto-ban members who mass ban/kick/delete', usage: 'antinuke on|off|limit <n>|whitelist @user', perm: P.Administrator, run(msg, a) {
    const s = getGuild(msg.guild.id).antinuke;
    if (a[0] === 'on' || a[0] === 'off') { setGuild(msg.guild.id, { antinuke: { enabled: a[0] === 'on' } }); return reply(msg, `Antinuke ${a[0]}.`); }
    if (a[0] === 'limit') { setGuild(msg.guild.id, { antinuke: { limit: Math.min(Math.max(parseInt(a[1]) || 3, 1), 20) } }); return reply(msg, 'Limit updated (actions per minute).'); }
    if (a[0] === 'whitelist' && id(a[1])) { setGuild(msg.guild.id, { antinuke: { whitelist: [...new Set([...s.whitelist, id(a[1])])] } }); return reply(msg, 'Whitelisted.'); }
    reply(msg, `Antinuke is **${s.enabled ? 'on' : 'off'}**, limit **${s.limit}**/min, ${s.whitelist.length} whitelisted.`); } }
];
