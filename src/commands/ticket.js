const { PermissionFlagsBits: P, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const { embed, reply } = require('../util');
module.exports = [
  { name: 'ticket', desc: 'Post a ticket panel in this channel', usage: 'ticket setup', perm: P.ManageGuild, async run(msg, a) {
    if (a[0] !== 'setup') return reply(msg, 'Usage: `ticket setup`');
    await msg.channel.send({ embeds: [embed(msg.guild, 'Press the button to open a private support ticket.', 'Support')],
      components: [new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('ticket_open').setLabel('Open ticket').setStyle(ButtonStyle.Primary))] });
    msg.delete().catch(() => {}); } }
];
