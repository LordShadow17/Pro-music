const { PermissionFlagsBits: P } = require('discord.js');
const { db, getGuild, saveGuild } = require('../db');
const { reply, member, id } = require('../util');
const row = (g, u) => { db.prepare('INSERT OR IGNORE INTO eco(g,u) VALUES(?,?)').run(g, u); return db.prepare('SELECT * FROM eco WHERE g=? AND u=?').get(g, u); };
const add = (g, u, n) => { row(g, u); db.prepare('UPDATE eco SET bal=bal+? WHERE g=? AND u=?').run(n, g, u); };
const money = (g, n) => `**${n.toLocaleString()}** ${getGuild(g).economy.currency}`;
const amt = (x, max) => x === 'all' ? max : parseInt(x);
const valid = (n, max) => Number.isInteger(n) && n > 0 && n <= max;
const left = ms => { const m = Math.ceil(ms / 60000); return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`; };
const pick = a => a[Math.floor(Math.random() * a.length)];
const bad = (msg, r) => reply(msg, r < 1 ? "You don't have any money for that." : `Enter an amount between 1 and ${r.toLocaleString()} (or \`all\`).`);
module.exports = [
  { name: 'balance', aliases: ['bal', 'money'], desc: 'Show your balance', usage: 'balance [@user]', async run(msg, a) {
    const t = await member(msg, a[0]) || msg.member, r = row(msg.guild.id, t.id);
    reply(msg, `**${t.user.username}**\nWallet: ${money(msg.guild.id, r.bal)}\nBank: ${money(msg.guild.id, r.bank)}`); } },
  { name: 'daily', desc: 'Claim your daily reward', run(msg, a, { s }) {
    const g = msg.guild.id, u = msg.author.id, r = row(g, u), wait = r.daily + 864e5 - Date.now();
    if (wait > 0) return reply(msg, `Come back in **${left(wait)}**.`);
    add(g, u, s.economy.daily); db.prepare('UPDATE eco SET daily=? WHERE g=? AND u=?').run(Date.now(), g, u); reply(msg, `You claimed ${money(g, s.economy.daily)}!`); } },
  { name: 'work', desc: 'Work for some money (every hour)', run(msg) {
    const g = msg.guild.id, u = msg.author.id, r = row(g, u), wait = r.work + 36e5 - Date.now();
    if (wait > 0) return reply(msg, `You're tired. Rest for **${left(wait)}**.`);
    const n = 50 + Math.floor(Math.random() * 101); add(g, u, n); db.prepare('UPDATE eco SET work=? WHERE g=? AND u=?').run(Date.now(), g, u);
    reply(msg, `You ${pick(['fixed bugs', 'delivered pizzas', 'walked dogs', 'mowed lawns', 'streamed games'])} and earned ${money(g, n)}.`); } },
  { name: 'deposit', aliases: ['dep'], desc: 'Move money to your bank', usage: 'deposit <amount|all>', run(msg, a) {
    const g = msg.guild.id, r = row(g, msg.author.id), n = amt(a[0], r.bal); if (!valid(n, r.bal)) return bad(msg, r.bal);
    db.prepare('UPDATE eco SET bal=bal-?,bank=bank+? WHERE g=? AND u=?').run(n, n, g, msg.author.id); reply(msg, `Deposited ${money(g, n)}.`); } },
  { name: 'withdraw', aliases: ['with'], desc: 'Take money from your bank', usage: 'withdraw <amount|all>', run(msg, a) {
    const g = msg.guild.id, r = row(g, msg.author.id), n = amt(a[0], r.bank); if (!valid(n, r.bank)) return bad(msg, r.bank);
    db.prepare('UPDATE eco SET bal=bal+?,bank=bank-? WHERE g=? AND u=?').run(n, n, g, msg.author.id); reply(msg, `Withdrew ${money(g, n)}.`); } },
  { name: 'pay', desc: 'Send money to someone', usage: 'pay @user <amount>', async run(msg, a) {
    const t = await member(msg, a[0]), g = msg.guild.id; if (!t || t.user.bot || t.id === msg.author.id) return reply(msg, 'Mention another member to pay.');
    const r = row(g, msg.author.id), n = amt(a[1], r.bal); if (!valid(n, r.bal)) return bad(msg, r.bal);
    add(g, msg.author.id, -n); add(g, t.id, n); reply(msg, `Sent ${money(g, n)} to **${t.user.username}**.`); } },
  { name: 'gamble', aliases: ['bet'], desc: '50/50 double or nothing', usage: 'gamble <amount|all>', run(msg, a) {
    const g = msg.guild.id, r = row(g, msg.author.id), n = amt(a[0], r.bal); if (!valid(n, r.bal)) return bad(msg, r.bal);
    const win = Math.random() < 0.5; add(g, msg.author.id, win ? n : -n); reply(msg, win ? `You won ${money(g, n)}! 🎉` : `You lost ${money(g, n)}.`); } },
  { name: 'slots', desc: 'Spin the slot machine', usage: 'slots <amount|all>', run(msg, a) {
    const g = msg.guild.id, r = row(g, msg.author.id), n = amt(a[0], r.bal); if (!valid(n, r.bal)) return bad(msg, r.bal);
    const s = [0, 0, 0].map(() => pick(['🍒', '🍋', '🍇', '💎', '7️⃣'])), same = new Set(s).size;
    const d = same === 1 ? n * 4 : same === 2 ? 0 : -n; add(g, msg.author.id, d);
    reply(msg, `${s.join(' ')}\n${d > 0 ? `Jackpot! You won ${money(g, d)}` : d === 0 ? 'Two match. You got your bet back.' : `You lost ${money(g, n)}.`}`); } },
  { name: 'richest', aliases: ['baltop'], desc: 'Top 10 richest members', run(msg) {
    const rows = db.prepare('SELECT u, bal+bank AS t FROM eco WHERE g=? ORDER BY t DESC LIMIT 10').all(msg.guild.id);
    reply(msg, rows.length ? rows.map((r, i) => `**${i + 1}.** <@${r.u}> ${money(msg.guild.id, r.t)}`).join('\n') : 'Nobody has money yet.'); } },
  { name: 'shop', desc: 'Roles you can buy', run(msg, a, { s }) {
    const e = Object.entries(s.shop); reply(msg, e.length ? e.map(([r, p], i) => `**${i + 1}.** <@&${r}> for ${money(msg.guild.id, p)}`).join('\n') + `\nBuy with \`${s.prefix}buy <number>\`` : 'The shop is empty.'); } },
  { name: 'buy', desc: 'Buy a role from the shop', usage: 'buy <number>', async run(msg, a, { s }) {
    const e = Object.entries(s.shop)[parseInt(a[0]) - 1]; if (!e) return reply(msg, 'Pick an item number from the shop.');
    const [rid, price] = e, g = msg.guild.id, r = row(g, msg.author.id);
    if (msg.member.roles.cache.has(rid)) return reply(msg, 'You already have that role.');
    if (r.bal < price) return reply(msg, `You need ${money(g, price)} in your wallet.`);
    await msg.member.roles.add(rid); add(g, msg.author.id, -price); reply(msg, `You bought <@&${rid}> for ${money(g, price)}.`); } },
  { name: 'shopadd', desc: 'Add a role to the shop', usage: 'shopadd @role <price>', perm: P.ManageGuild, run(msg, a, { s }) {
    const rid = id(a[0]), p = parseInt(a[1]); if (!msg.guild.roles.cache.has(rid) || !(p > 0)) return reply(msg, 'Usage: `shopadd @role 5000`');
    s.shop[rid] = p; saveGuild(msg.guild.id, s); reply(msg, 'Role added to the shop.'); } },
  { name: 'shopremove', desc: 'Remove a role from the shop', usage: 'shopremove @role', perm: P.ManageGuild, run(msg, a, { s }) {
    delete s.shop[id(a[0])]; saveGuild(msg.guild.id, s); reply(msg, 'Removed from the shop.'); } },
  { name: 'addmoney', desc: 'Give a member money (staff)', usage: 'addmoney @user <amount>', perm: P.ManageGuild, async run(msg, a) {
    const t = await member(msg, a[0]), n = parseInt(a[1]); if (!t || !(n > 0)) return reply(msg, 'Usage: `addmoney @user 500`');
    add(msg.guild.id, t.id, n); reply(msg, `Gave ${money(msg.guild.id, n)} to **${t.user.username}**.`); } }
];
