const { PermissionFlagsBits: P } = require('discord.js');
const { db } = require('../db');
const { reply, id } = require('../util');
const key = e => (/<a?:\w+:(\d+)>/.exec(e || '') || [])[1] || e;
module.exports = [
  { name: 'reactionrole', aliases: ['rr'], desc: 'Give roles when members react to a message', usage: 'rr add <messageId> <emoji> @role / rr remove <messageId> <emoji> / rr list', perm: P.ManageRoles, async run(msg, a) {
    if (a[0] === 'add') {
      const m = await msg.channel.messages.fetch(a[1]).catch(() => null), role = msg.guild.roles.cache.get(id(a[3]));
      if (!m || !a[2] || !role) return reply(msg, 'Run this in the same channel as the message: `rr add <messageId> 🎮 @role`');
      if (role.position >= msg.guild.members.me.roles.highest.position) return reply(msg, 'That role is above my highest role.');
      await m.react(a[2]).catch(() => null);
      db.prepare('INSERT OR REPLACE INTO rroles(g,msg,emoji,role) VALUES(?,?,?,?)').run(msg.guild.id, m.id, key(a[2]), role.id);
      return reply(msg, `Reacting ${a[2]} on that message now gives ${role}.`);
    }
    if (a[0] === 'remove') { db.prepare('DELETE FROM rroles WHERE msg=? AND emoji=?').run(a[1], key(a[2])); return reply(msg, 'Reaction role removed.'); }
    const rows = db.prepare('SELECT * FROM rroles WHERE g=?').all(msg.guild.id);
    reply(msg, rows.length ? rows.map(r => `Message \`${r.msg}\`: ${/^\d+$/.test(r.emoji) ? `emoji ${r.emoji}` : r.emoji} gives <@&${r.role}>`).join('\n') : 'No reaction roles yet.'); } }
];
