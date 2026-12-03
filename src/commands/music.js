const m = require('../music');
const { reply } = require('../util');
const guarded = fn => (msg, a) => { const r = m.need(msg); return r.err ? reply(msg, r.err) : fn(msg, a, r.q); };
module.exports = [
  { name: 'play', aliases: ['p'], desc: 'Play by name, YouTube link/playlist, Spotify link, or direct audio URL', usage: 'play <song name | YouTube link | Spotify link | https://...mp3>', async run(msg, a) {
    if (!a.length) return reply(msg, 'Usage: `play <song name, YouTube link, Spotify link or audio URL>`');
    await msg.channel.sendTyping().catch(() => {}); reply(msg, await m.add(msg, a.join(' '))); } },
  { name: 'skip', aliases: ['s'], desc: 'Skip the current song', run: guarded((msg, a, q) => { q.skip = true; q.player.stop(); reply(msg, '⏭️ Skipped.'); }) },
  { name: 'stop', desc: 'Stop music and clear the queue', run: guarded(msg => { m.destroy(m.key(msg)); reply(msg, '⏹️ Stopped.'); }) },
  { name: 'disconnect', aliases: ['dc', 'leavevc'], desc: 'Leave the voice channel', run: guarded(msg => { m.destroy(m.key(msg)); reply(msg, '👋 Left the voice channel.'); }) },
  { name: 'pause', desc: 'Pause playback', run: guarded((msg, a, q) => { q.player.pause(); reply(msg, '⏸️ Paused.'); }) },
  { name: 'resume', desc: 'Resume playback', run: guarded((msg, a, q) => { q.player.unpause(); reply(msg, '▶️ Resumed.'); }) },
  { name: 'queue', aliases: ['q'], desc: 'Show the queue', run: guarded((msg, a, q) => {
    const list = q.songs.slice(0, 10).map((s, i) => `**${i + 1}.** ${s.title} \`${s.dur}\``).join('\n');
    reply(msg, `**Now:** ${q.current ? q.current.title : 'nothing'}\n${list || 'Queue is empty.'}${q.songs.length > 10 ? `\n...and ${q.songs.length - 10} more` : ''}`); }) },
  { name: 'nowplaying', aliases: ['np'], desc: 'Show the current song', run: guarded((msg, a, q) => reply(msg, q.current ? `[${q.current.title}](${q.current.url}) \`${q.current.dur}\`` : 'Nothing is playing.')) },
  { name: 'volume', aliases: ['vol'], desc: 'Set volume 1-150', usage: 'volume <1-150>', run: guarded((msg, a, q) => {
    const v = parseInt(a[0]); if (!v || v < 1 || v > 150) return reply(msg, 'Give a volume from 1 to 150.');
    q.volume = v; q.res?.volume?.setVolume(v / 100); reply(msg, `🔊 Volume set to ${v}%.`); }) },
  { name: 'loop', desc: 'Loop off, the current song, or the queue', usage: 'loop off|song|queue', run: guarded((msg, a, q) => {
    if (!['off', 'song', 'queue'].includes(a[0])) return reply(msg, 'Usage: `loop off|song|queue`'); q.loop = a[0]; reply(msg, `🔁 Loop: **${a[0]}**`); }) },
  { name: 'shuffle', desc: 'Shuffle the queue', run: guarded((msg, a, q) => { q.songs.sort(() => Math.random() - 0.5); reply(msg, '🔀 Queue shuffled.'); }) }
];
