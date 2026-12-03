const { reply, member } = require('../util');
const pick = a => a[Math.floor(Math.random() * a.length)];
const hash = s => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 101, 7);
module.exports = [
  { name: '8ball', desc: 'Ask the magic 8ball', usage: '8ball <question>', run: msg => reply(msg, `🎱 ${pick(['Yes.', 'No.', 'Maybe.', 'Definitely.', 'Not likely.', 'Ask again later.', 'Without a doubt.', 'Very doubtful.'])}`) },
  { name: 'coinflip', aliases: ['cf'], desc: 'Flip a coin', run: msg => reply(msg, `🪙 ${pick(['Heads', 'Tails'])}`) },
  { name: 'roll', desc: 'Roll a die', usage: 'roll [sides]', run: (msg, a) => reply(msg, `🎲 ${1 + Math.floor(Math.random() * Math.min(Math.max(parseInt(a[0]) || 6, 2), 1000))}`) },
  { name: 'choose', desc: 'Pick one option', usage: 'choose a | b | c', run(msg, a) { const o = a.join(' ').split('|').map(x => x.trim()).filter(Boolean); reply(msg, o.length > 1 ? `I choose **${pick(o)}**` : 'Give at least two options separated by `|`.'); } },
  { name: 'ship', desc: 'Ship two users', usage: 'ship @a @b', async run(msg, a) {
    const x = await member(msg, a[0]), y = await member(msg, a[1]) || msg.member; if (!x) return reply(msg, 'Mention someone to ship.');
    reply(msg, `💞 **${x.user.username}** + **${y.user.username}** = **${hash(x.id + y.id)}%**`); } },
  { name: 'rate', desc: 'Rate anything', usage: 'rate <thing>', run: (msg, a) => reply(msg, `I rate **${a.join(' ') || 'that'}** a **${hash(a.join(' '))}/100**`) }
];
