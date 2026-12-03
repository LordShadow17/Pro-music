const { PermissionFlagsBits: P } = require('discord.js');
const { getGuild, saveGuild } = require('../db');
const { reply } = require('../util');
module.exports = [
  { name: 'customcommand', aliases: ['cc'], desc: 'Create your own commands', usage: 'cc add <name> | <response> / cc remove <name> / cc list  ({user} {name} {server} {args})', perm: P.ManageGuild, run(msg, a, { client }) {
    const s = getGuild(msg.guild.id, client.user.id), rest = a.slice(1).join(' ');
    if (a[0] === 'add') {
      const [n, ...r] = rest.split('|'), name = (n || '').trim().toLowerCase();
      if (!/^[\w-]{1,20}$/.test(name) || !r.length) return reply(msg, 'Usage: `cc add hello | Hi {user}!`');
      if (client.commands.has(name)) return reply(msg, 'That name is already a built-in command.');
      s.customCommands[name] = r.join('|').trim().slice(0, 1500); saveGuild(msg.guild.id, s); return reply(msg, `Created \`${s.prefix}${name}\`.`);
    }
    if (a[0] === 'remove') { delete s.customCommands[rest.toLowerCase()]; saveGuild(msg.guild.id, s); return reply(msg, 'Removed.'); }
    reply(msg, Object.keys(s.customCommands).map(k => `\`${s.prefix}${k}\``).join(' ') || 'No custom commands yet.'); } }
];
