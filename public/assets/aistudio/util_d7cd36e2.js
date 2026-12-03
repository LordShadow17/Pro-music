const { EmbedBuilder, ActivityType } = require('discord.js');
const { getGuild } = require('./db');
const embed = (guild, desc, title) => {
  const s = getGuild(guild.id);
  const e = new EmbedBuilder().setColor(s.color).setDescription(desc || '\u200b');
  if (title) e.setTitle(title);
  if (s.footer) e.setFooter({ text: s.footer });
  return e;
};
// Bleed-style responses: status messages look like "✅ @you: Banned **user**" with a colored bar.
// Anything that isn't clearly a success or an error (lists, info) stays a plain embed.
const COLORS = { ok: '#8fe388', warn: '#f2c94c' };
const ERR = /^(usage|mention |give |enter |pick |join |no |nobody|nothing|you (can't|cannot|need|already|have reached|don't|lost)|that |couldn't|run this|come back|you're tired|the shop is empty|something went|command not found|i (can't|couldn't|need))/i;
const OK = /^(banned|kicked|unbanned|timed out|removed|warned|warnings cleared|deleted|added|autorole|prefix is now|welcome messages|leave messages|logging|embed color|footer updated|bot nickname|leveling|starboard|autoresponder added|slowmode|nickname|channel (un)?locked|gave|sent|deposited|withdrew|you (claimed|bought|won)|you're now afk|you .* and earned|role added|created|giveaway ended|antinuke (on|off)|limit updated|whitelisted|queued|loading|skipped|stopped|paused|resumed|loop:|volume set|queue shuffled|left the voice|reacting|reaction role|i'll remind|welcome back)/i;
const strip = t => t.replace(/^(?:\p{Extended_Pictographic}\uFE0F?\s*)+/u, '');
const status = (msg, kind, text) => {
  const e = embed(msg.guild, `${kind === 'ok' ? '✅' : '⚠️'} ${msg.author}: ${strip(text)}`).setColor(COLORS[kind]);
  e.setFooter(null);
  return msg.reply({ embeds: [e], allowedMentions: { repliedUser: false } });
};
const ok = (msg, t) => status(msg, 'ok', t), warn = (msg, t) => status(msg, 'warn', t);
const reply = (msg, text) => {
  const t = strip(text);
  if (ERR.test(t)) return warn(msg, text);
  if (OK.test(t)) return ok(msg, text);
  return msg.reply({ embeds: [embed(msg.guild, text)], allowedMentions: { repliedUser: false } });
};
const ms = s => { const m = /^(\d+)(s|m|h|d|w)$/i.exec(s || ''); return m ? +m[1] * { s: 1e3, m: 6e4, h: 36e5, d: 864e5, w: 6048e5 }[m[2].toLowerCase()] : null; };
const id = a => (a || '').replace(/\D/g, '');
const member = (msg, a) => id(a) ? msg.guild.members.fetch(id(a)).catch(() => null) : Promise.resolve(null);
const fmt = (t, v) => t.replace(/\{([\w.]+)\}/g, (_, k) => v[k] ?? `{${k}}`);
const lvl = xp => Math.floor(Math.sqrt(xp / 100));
const log = (guild, text) => {
  const ch = guild.channels.cache.get(getGuild(guild.id).logChannel);
  ch?.send({ embeds: [embed(guild, text)] }).catch(() => {});
};
const applyBrand = (client, b = getGuild('__global').brand) => {
  if (b?.status) client.user.setActivity(b.status, { type: ActivityType.Playing });
  else client.user.setPresence({ activities: [] });
};
module.exports = { embed, reply, ok, warn, ms, id, member, fmt, lvl, log, applyBrand };
