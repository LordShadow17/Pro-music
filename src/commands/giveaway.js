const { PermissionFlagsBits: P } = require('discord.js');
const { db } = require('../db');
const { embed, reply, ms } = require('../util');
const g = require('../giveaway');
module.exports = [
  { name: 'gstart', desc: 'Start a giveaway', usage: 'gstart 10m 1 <prize>', perm: P.ManageGuild, async run(msg, a, { client }) {
    const t = ms(a[0]), w = parseInt(a[1]), prize = a.slice(2).join(' ');
    if (!t || t > 12096e5 || !w || !prize) return reply(msg, 'Usage: `gstart 10m 1 Nitro` (max 14d)');
    const ends = Date.now() + t;
    const m = await msg.channel.send({ embeds: [embed(msg.guild, `React with 🎉 to enter!\nEnds <t:${Math.floor(ends / 1000)}:R>\nHosted by ${msg.author}`, `🎉 ${prize}`)] });
    await m.react('🎉');
    db.prepare('INSERT INTO giveaways(id,g,ch,prize,ends,winners,done,bot) VALUES(?,?,?,?,?,?,0,?)').run(m.id, msg.guild.id, msg.channel.id, prize, ends, w, client.user.id);
    g.schedule(client, m.id, ends); } },
  { name: 'gend', desc: 'End a giveaway now', usage: 'gend <message id>', perm: P.ManageGuild, async run(msg, a, { client }) {
    reply(msg, (await g.end(client, a[0])) ? 'Giveaway ended.' : 'No active giveaway with that message ID.'); } }
];
