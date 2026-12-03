const { embed, reply, ms, member, id } = require('../util');
const ts = d => `<t:${Math.floor(d / 1000)}:R>`;
module.exports = [
  { name: 'help', aliases: ['h', 'commands'], desc: 'List commands', usage: 'help [command]', run(msg, a, { client, s }) {
    if (a[0]) { const c = client.commands.get(a[0].toLowerCase());
      return reply(msg, c ? `**${s.prefix}${c.usage || c.name}**\n${c.desc}${c.aliases ? `\nAliases: ${c.aliases.join(', ')}` : ''}` : 'Command not found.'); }
    const cats = {}; for (const c of new Set(client.commands.values())) (cats[c.category] ??= []).push(c.name);
    msg.reply({ embeds: [embed(msg.guild, `Prefix: \`${s.prefix}\`. Use \`${s.prefix}help <command>\` for details.`, client.user.username)
      .addFields(Object.entries(cats).map(([k, v]) => ({ name: k, value: v.map(x => `\`${x}\``).join(' ') })))], allowedMentions: { repliedUser: false } }); } },
  { name: 'ping', desc: 'Bot latency', run: (msg, a, { client }) => reply(msg, `🏓 ${Math.round(client.ws.ping)}ms`) },
  { name: 'avatar', aliases: ['av', 'pfp'], desc: 'Show an avatar', usage: 'avatar [@user]', async run(msg, a) {
    const m = await member(msg, a[0]) || msg.member;
    msg.reply({ embeds: [embed(msg.guild, '', m.user.username).setImage(m.displayAvatarURL({ size: 1024 }))], allowedMentions: { repliedUser: false } }); } },
  { name: 'banner', desc: 'Show a user banner', usage: 'banner [@user]', async run(msg, a, { client }) {
    const u = await client.users.fetch(id(a[0]) || msg.author.id, { force: true }).catch(() => null);
    const b = u?.bannerURL({ size: 1024 }); if (!b) return reply(msg, 'No banner found.');
    msg.reply({ embeds: [embed(msg.guild, '', u.username).setImage(b)], allowedMentions: { repliedUser: false } }); } },
  { name: 'userinfo', aliases: ['ui', 'whois'], desc: 'Info about a user', usage: 'userinfo [@user]', async run(msg, a) {
    const m = await member(msg, a[0]) || msg.member;
    msg.reply({ embeds: [embed(msg.guild, '', m.user.username).setThumbnail(m.displayAvatarURL()).addFields(
      { name: 'ID', value: m.id }, { name: 'Created', value: ts(m.user.createdTimestamp), inline: true }, { name: 'Joined', value: ts(m.joinedTimestamp), inline: true },
      { name: 'Roles', value: m.roles.cache.filter(r => r.id !== msg.guild.id).map(r => `${r}`).join(' ') || 'None' })], allowedMentions: { repliedUser: false } }); } },
  { name: 'serverinfo', aliases: ['si'], desc: 'Info about this server', run(msg) {
    const g = msg.guild;
    msg.reply({ embeds: [embed(g, '', g.name).setThumbnail(g.iconURL()).addFields(
      { name: 'Owner', value: `<@${g.ownerId}>`, inline: true }, { name: 'Members', value: `${g.memberCount}`, inline: true },
      { name: 'Channels', value: `${g.channels.cache.size}`, inline: true }, { name: 'Roles', value: `${g.roles.cache.size}`, inline: true },
      { name: 'Boosts', value: `${g.premiumSubscriptionCount || 0}`, inline: true }, { name: 'Created', value: ts(g.createdTimestamp), inline: true })], allowedMentions: { repliedUser: false } }); } },
  { name: 'membercount', aliases: ['mc'], desc: 'Server member count', run: msg => reply(msg, `**${msg.guild.memberCount}** members`) },
  { name: 'snipe', desc: 'Show the last deleted message here', run(msg, a, { client }) {
    const s = client.snipes.get(msg.channel.id); reply(msg, s ? `**${s.author}** ${ts(s.at)}\n${s.content || '*(no text)*'}` : 'Nothing to snipe.'); } },
  { name: 'afk', desc: 'Set yourself AFK', usage: 'afk [reason]', run(msg, a, { client }) {
    client.afk.set(msg.author.id, a.join(' ') || 'AFK'); reply(msg, `You're now AFK: ${a.join(' ') || 'AFK'}`); } },
  { name: 'remind', desc: 'Remind you later (max 24h, not saved on restart)', usage: 'remind 10m <text>', run(msg, a) {
    const t = ms(a[0]); if (!t || t > 864e5 || !a[1]) return reply(msg, 'Usage: `remind 10m take out the trash`');
    setTimeout(() => msg.channel.send(`${msg.author} ⏰ ${a.slice(1).join(' ')}`), t); reply(msg, `I'll remind you in ${a[0]}.`); } }
];
