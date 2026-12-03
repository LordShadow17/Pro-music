const { ChannelType, ActionRowBuilder, ButtonBuilder, ButtonStyle, PermissionFlagsBits: P, PermissionsBitField, OverwriteType: O, AuditLogEvent: A } = require('discord.js');
const { db, getGuild } = require('./db');
const { embed, reply, fmt, log, lvl } = require('./util');
const xpCool = new Map(), nukes = new Map();
const BAD = [A.MemberBanAdd, A.MemberKick, A.ChannelDelete, A.RoleDelete, A.WebhookCreate];
const STAFF = [P.ManageMessages, P.ManageChannels, P.ModerateMembers];

setInterval(() => { // keep memory flat on long runs
  const now = Date.now();
  for (const [k, t] of xpCool) if (now - t > 60000) xpCool.delete(k);
  for (const [k, a] of nukes) if (!a.some(t => now - t < 60000)) nukes.delete(k);
}, 6e5).unref();

module.exports = client => {
  // A bug or a Discord hiccup inside one handler must never take the whole bot down.
  const on = (ev, fn) => client.on(ev, async (...a) => { try { await fn(...a); } catch (e) { console.error(`[${ev}]`, e?.message || e); } });

  on('messageCreate', async msg => {
    if (msg.author.bot || !msg.guild || !msg.member) return;
    const s = getGuild(msg.guild.id, client.user.id);
    const perms = msg.channel.permissionsFor?.(client.user);
    const canSend = !perms || perms.has(P.SendMessages);
    if (client.afk.delete(msg.author.id) && canSend) reply(msg, 'Welcome back, your AFK was removed.').catch(() => {});
    if (canSend) for (const u of msg.mentions.users.values()) { const r = client.afk.get(u.id); if (r) msg.reply({ embeds: [embed(msg.guild, `**${u.username}** is AFK: ${r}`)], allowedMentions: { repliedUser: false } }).catch(() => {}); }
    const ar = s.autoresponders[msg.content.toLowerCase()];
    if (ar && canSend) return msg.channel.send({ content: fmt(ar, { user: msg.author.toString() }), allowedMentions: { parse: [] } });

    let used = null;
    if (msg.content.startsWith(s.prefix)) used = s.prefix.length;
    else { const m = msg.content.match(new RegExp(`^<@!?${client.user.id}>\\s*`)); if (m) used = m[0].length; }
    if (used === null) {
      if (s.levels.enabled && Date.now() - (xpCool.get(msg.guild.id + msg.author.id) || 0) > 60000) {
        xpCool.set(msg.guild.id + msg.author.id, Date.now());
        const add = 15 + Math.floor(Math.random() * 11);
        const old = db.prepare('SELECT xp FROM xp WHERE g=? AND u=?').get(msg.guild.id, msg.author.id)?.xp || 0;
        db.prepare('INSERT INTO xp(g,u,xp) VALUES(?,?,?) ON CONFLICT(g,u) DO UPDATE SET xp=xp+?').run(msg.guild.id, msg.author.id, add, add);
        if (lvl(old + add) > lvl(old)) {
          const ch = msg.guild.channels.cache.get(s.levels.channel) || msg.channel;
          ch.send({ content: fmt(s.levels.message, { user: msg.author.toString(), level: lvl(old + add) }), allowedMentions: { users: [msg.author.id] } }).catch(() => {});
        }
      }
      return;
    }
    const args = msg.content.slice(used).trim().split(/\s+/), name = (args.shift() || '').toLowerCase();
    const cmd = client.commands.get(name);
    if (!cmd) {
      const cc = s.customCommands[name];
      if (cc && canSend) msg.channel.send({ content: fmt(cc, { user: msg.author.toString(), name: msg.author.username, server: msg.guild.name, args: args.join(' ') }), allowedMentions: { parse: [] } }).catch(() => {});
      return;
    }
    if (!canSend) return;
    if (perms && !perms.has(P.EmbedLinks)) return void msg.reply('I need the **Embed Links** permission in this channel to answer.').catch(() => {});
    if (cmd.perm && !msg.member.permissions.has(cmd.perm))
      return reply(msg, `You need **${new PermissionsBitField(cmd.perm).toArray().join(', ')}** to use that.`);
    try { await cmd.run(msg, args, { client, s }); }
    catch (e) { console.error(`[${name}]`, e?.message || e); reply(msg, 'Something went wrong running that command. Check my permissions and role position.').catch(() => {}); }
  });

  on('guildMemberAdd', m => {
    const s = getGuild(m.guild.id);
    for (const r of s.autoroles) m.roles.add(r).catch(() => {});
    m.guild.channels.cache.get(s.welcome.channel)?.send({ content: fmt(s.welcome.message, { user: m.toString(), name: m.user.username, server: m.guild.name, count: m.guild.memberCount }), allowedMentions: { users: [m.id] } }).catch(() => {});
  });
  on('guildMemberRemove', m => {
    const s = getGuild(m.guild.id);
    m.guild.channels.cache.get(s.leave.channel)?.send({ content: fmt(s.leave.message, { user: m.toString(), name: m.user?.username ?? 'Someone', server: m.guild.name, count: m.guild.memberCount }), allowedMentions: { parse: [] } }).catch(() => {});
  });

  on('messageDelete', msg => {
    if (!msg.guild || msg.partial || !msg.author || msg.author.bot) return;
    client.snipes.set(msg.channelId, { content: msg.content, author: msg.author.username, at: Date.now() });
    log(msg.guild, `🗑️ Message by **${msg.author.username}** deleted in ${msg.channel}:\n${(msg.content || '(no text)').slice(0, 800)}`);
  });
  on('messageUpdate', (o, n) => {
    if (!n.guild || n.partial || o.partial || !n.author || n.author.bot || !o.content || o.content === n.content) return;
    log(n.guild, `✏️ **${n.author.username}** edited a message in ${n.channel}:\n**Before:** ${o.content.slice(0, 400)}\n**After:** ${(n.content || '').slice(0, 400)}`);
  });

  on('messageReactionAdd', async (r, u) => {
    if (u.bot || r.emoji.name !== '⭐') return;
    if (r.partial) r = await r.fetch().catch(() => null);
    if (!r) return;
    const m = r.message.partial ? await r.message.fetch().catch(() => null) : r.message;
    if (!m?.guild || !m.author) return;
    const s = getGuild(m.guild.id).starboard, ch = m.guild.channels.cache.get(s.channel);
    if (!ch || m.channelId === ch.id || r.count < s.threshold) return;
    if (db.prepare('INSERT OR IGNORE INTO starred(msg) VALUES(?)').run(m.id).changes === 0) return; // already on the starboard
    const e = embed(m.guild, `${m.content || ''}\n\n[Jump to message](${m.url})`, `⭐ ${r.count} | ${m.author.username}`);
    const img = m.attachments?.find(a => a.contentType?.startsWith('image/')); if (img) e.setImage(img.url);
    await ch.send({ embeds: [e] }).catch(() => {});
  });

  on('interactionCreate', async i => {
    if (!i.isButton() || !i.guild) return;
    const no = content => i.reply({ content, flags: 64 }).catch(() => {});
    try {
      if (i.customId === 'ticket_open') {
        const name = `ticket-${i.user.username}`.toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 90) || 'ticket';
        const old = i.guild.channels.cache.find(c => c.type === ChannelType.GuildText && c.topic === i.user.id);
        if (old) return no(`You already have a ticket: ${old}`);
        const staff = i.guild.roles.cache.filter(r => !r.managed && r.id !== i.guild.id && r.permissions.any(STAFF)).first(10)
          .map(r => ({ id: r.id, type: O.Role, allow: [P.ViewChannel, P.SendMessages, P.ReadMessageHistory] }));
        const c = await i.guild.channels.create({ name, topic: i.user.id, type: ChannelType.GuildText, parent: i.channel.parentId, permissionOverwrites: [
          { id: i.guild.id, type: O.Role, deny: [P.ViewChannel] },
          { id: i.user.id, type: O.Member, allow: [P.ViewChannel, P.SendMessages, P.AttachFiles, P.ReadMessageHistory] },
          { id: client.user.id, type: O.Member, allow: [P.ViewChannel, P.SendMessages, P.ManageChannels] }, ...staff] });
        await c.send({ content: `${i.user} a staff member will be with you shortly.`, components: [new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('ticket_close').setLabel('Close').setStyle(ButtonStyle.Danger))] });
        await i.reply({ content: `Ticket opened: ${c}`, flags: 64 });
      } else if (i.customId === 'ticket_close') {
        const owner = i.channel.topic || '';
        if (!/^\d+$/.test(owner)) return no('This is not a ticket channel.');
        if (owner !== i.user.id && !i.memberPermissions?.has(P.ManageChannels)) return no('Only the ticket owner or staff can close this.');
        await i.reply('Closing this ticket in 5 seconds.');
        setTimeout(() => i.channel.delete().catch(() => {}), 5000);
      }
    } catch (e) {
      console.error('[ticket]', e?.message || e);
      no('I could not do that. Check that I have the Manage Channels permission.');
    }
  });

  on('guildAuditLogEntryCreate', async (en, guild) => {
    const s = getGuild(guild.id).antinuke, who = en.executorId;
    if (!s.enabled || !BAD.includes(en.action) || !who || who === client.user.id || who === guild.ownerId || s.whitelist.includes(who)) return;
    const k = guild.id + who, arr = (nukes.get(k) || []).filter(t => Date.now() - t < 60000);
    arr.push(Date.now()); nukes.set(k, arr);
    if (arr.length >= s.limit) {
      nukes.delete(k);
      const m = await guild.members.fetch(who).catch(() => null);
      if (m?.bannable) await m.ban({ reason: 'Antinuke: mass destructive actions' }).catch(() => {});
      log(guild, `🛡️ Antinuke triggered by <@${who}> for mass destructive actions${m?.bannable ? ' and they were banned' : ' (I could not ban them, check my role position)'}.`);
    }
  });
};
