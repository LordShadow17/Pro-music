const { execFile, spawn, spawnSync } = require('child_process');
const { embed } = require('./util');
const safe = require('./safenet');
const queues = new Map();
const key = msg => msg.client.user.id + ':' + msg.guild.id;
const MAX_TRACKS = 50;
// Loaded lazily so a missing music dependency never stops the rest of the bot.
let V, play;
const voice = () => V || (V = require('@discordjs/voice'));
const yt = () => play || (play = require('play-dl'));
const userError = m => Object.assign(new Error(m), { user: m });

// ---- yt-dlp: optional, but the most reliable YouTube backend. Used automatically when installed. ----
const YTDLP = () => process.env.YTDLP_PATH || 'yt-dlp';
let ytdlpOk;
const hasYtdlp = () => ytdlpOk ?? (ytdlpOk = (() => { try { return spawnSync(YTDLP(), ['--version'], { timeout: 5000 }).status === 0; } catch { return false; } })());
const ytdlpSearch = q => new Promise((res, rej) => execFile(YTDLP(), ['--no-playlist', '--quiet', '--no-warnings', '--print', '%(title)s\t%(id)s\t%(duration_string)s', '--', 'ytsearch1:' + q], { timeout: 25000 }, (e, out) => {
  if (e) return rej(e);
  const [title, id, dur] = String(out).trim().split('\n')[0].split('\t');
  res(/^[\w-]{11}$/.test(id || '') ? { title, url: `https://www.youtube.com/watch?v=${id}`, dur: dur || '?' } : null);
}));
function ytdlpStream(url) {
  const p = spawn(YTDLP(), ['-f', 'bestaudio/best', '-o', '-', '--no-playlist', '--quiet', '--no-warnings', '--', url], { stdio: ['ignore', 'pipe', 'ignore'] });
  p.on('error', () => {}); p.stdout.on('close', () => p.kill());
  return { stream: p.stdout, kill: () => { try { p.kill(); } catch {} } };
}

// ---- Finding songs ----
function ytId(u) {
  let id = null; const h = u.hostname.replace(/^(www|m|music)\./, '');
  if (h === 'youtu.be') id = u.pathname.slice(1, 12);
  else if (h === 'youtube.com') id = u.searchParams.get('v') || (u.pathname.match(/^\/(?:shorts|embed|live|v)\/([\w-]{11})/) || [])[1];
  return /^[\w-]{11}$/.test(id || '') ? id : null;
}
async function search(q) {
  try { const r = await yt().search(q, { limit: 1, source: { youtube: 'video' } }); if (r[0]) return { title: r[0].title, url: r[0].url, dur: r[0].durationRaw }; }
  catch (e) { if (!hasYtdlp()) throw e; }
  return hasYtdlp() ? ytdlpSearch(q) : null;
}
async function video(id) {
  const url = `https://www.youtube.com/watch?v=${id}`;
  try { const d = (await yt().video_info(url)).video_details; return { title: d.title, url, dur: d.durationRaw }; }
  catch {
    const title = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(url)}`, { signal: AbortSignal.timeout(8000) }).then(r => r.json()).then(j => j.title).catch(() => null);
    if (!title && !hasYtdlp()) throw userError("I couldn't open that video. It may be private or blocked.");
    return { title: title || url, url, dur: '?' };
  }
}
async function youtube(u) {
  const id = ytId(u), list = u.searchParams.get('list');
  if (!id && list && /^[\w-]{10,64}$/.test(list)) {
    let pl; try { pl = await yt().playlist_info(`https://www.youtube.com/playlist?list=${list}`, { incomplete: true }); } catch { throw userError("I couldn't read that playlist. It may be private."); }
    return { songs: (pl.videos || []).slice(0, MAX_TRACKS).map(v => ({ title: v.title, url: v.url, dur: v.durationRaw })), name: pl.title || 'the playlist' };
  }
  if (!id) throw userError('That YouTube link has no video in it.');
  return { songs: [await video(id)] };
}

// Spotify: read the public embed page (no login or API key needed), then find each track on YouTube when it is about to play.
const SP = /^(?:https?:\/\/open\.spotify\.com\/(?:intl-[a-z-]{2,8}\/|embed\/)?(track|album|playlist)\/([A-Za-z0-9]{22})|spotify:(track|album|playlist):([A-Za-z0-9]{22}))/i;
const spotifyRef = q => { const m = SP.exec(q); return m ? { type: (m[1] || m[3]).toLowerCase(), id: m[2] || m[4] } : null; };
const walk = (o, f, d = 0) => { if (!o || typeof o !== 'object' || d > 9) return; if (f(o)) return o; for (const v of Object.values(o)) { const r = walk(v, f, d + 1); if (r) return r; } };
const tidy = s => String(s ?? '').replace(/\u00a0/g, ' ').trim();
async function spotify({ type, id }) {
  let name = '', tracks = [];
  try {
    const r = await fetch(`https://open.spotify.com/embed/${type}/${id}`, { headers: { 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64)' }, signal: AbortSignal.timeout(10000), redirect: 'error' });
    const m = r.ok && /<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/.exec(await r.text());
    if (m) {
      const data = JSON.parse(m[1]);
      const list = walk(data, o => Array.isArray(o.trackList) && o.trackList.length);
      if (list) { name = tidy(list.name || list.title); tracks = list.trackList.map(t => ({ title: tidy(t.title), artist: tidy(t.subtitle) })); }
      else { const one = walk(data, o => typeof o.name === 'string' && Array.isArray(o.artists) && o.artists.length); if (one) tracks = [{ title: tidy(one.name), artist: one.artists.map(a => tidy(a.name)).join(', ') }]; }
    }
  } catch {}
  if (!tracks.length && type === 'track') {
    const j = await fetch(`https://open.spotify.com/oembed?url=${encodeURIComponent(`https://open.spotify.com/track/${id}`)}`, { signal: AbortSignal.timeout(8000) }).then(r => r.json()).catch(() => null);
    if (j?.title) tracks = [{ title: tidy(j.title), artist: '' }];
  }
  tracks = tracks.filter(t => t.title).slice(0, MAX_TRACKS);
  if (!tracks.length) throw userError("I couldn't read that Spotify link. It may be private, or Spotify changed something.");
  return { name: type === 'track' ? '' : (name || `the ${type}`), songs: tracks.map(t => { const label = [t.artist, t.title].filter(Boolean).join(' - '); return { title: label, query: label + ' audio', dur: '?', lazy: true }; }) };
}

async function resolve(q) {
  const sp = spotifyRef(q); if (sp) return spotify(sp);
  if (/^https?:\/\//i.test(q)) {
    let u; try { u = new URL(q); } catch { throw userError('That link is not valid.'); }
    if (/(^|\.)(youtube\.com|youtu\.be)$/i.test(u.hostname)) return youtube(u);
    if (/(^|\.)spotify\.(com|link)$/i.test(u.hostname)) throw userError('That Spotify link type is not supported. Use a track, album or playlist link.');
    return { songs: [{ title: (decodeURIComponent(u.pathname.split('/').pop() || '') || u.hostname).slice(0, 80), url: q, dur: 'stream', direct: true }] };
  }
  const s = await search(q); return { songs: s ? [s] : [] };
}

// ---- Playing ----
function destroy(gid) {
  const q = queues.get(gid); if (!q) return;
  clearTimeout(q.timer); queues.delete(gid);
  try { q.res?.cleanup?.(); q.player.stop(); q.conn.destroy(); } catch {}
}
async function resource(song) {
  const V = voice();
  if (song.direct) return V.createAudioResource(await safe.audio(song.url), { inputType: V.StreamType.Arbitrary, inlineVolume: true });
  if (hasYtdlp()) { const y = ytdlpStream(song.url), r = V.createAudioResource(y.stream, { inputType: V.StreamType.Arbitrary, inlineVolume: true }); r.cleanup = y.kill; return r; }
  const s = await yt().stream(song.url); return V.createAudioResource(s.stream, { inputType: s.type, inlineVolume: true });
}
async function next(gid) {
  const q = queues.get(gid); if (!q) return;
  if (q.current) {
    if (q.loop === 'song' && !q.skip) q.songs.unshift(q.current);
    else if (q.loop === 'queue') q.songs.push(q.current);
  }
  try { q.res?.cleanup?.(); } catch {}
  q.skip = false; q.current = q.songs.shift() || null;
  if (!q.current) { q.timer = setTimeout(() => destroy(gid), 120000); return; }
  clearTimeout(q.timer);
  const song = q.current;
  try {
    if (song.lazy) { // Spotify track: find it on YouTube now
      const r = await search(song.query).catch(() => null);
      if (!r) throw new Error('no match found on YouTube');
      Object.assign(song, { url: r.url, dur: r.dur, lazy: false });
    }
    const res = await resource(song);
    res.volume.setVolume(q.volume / 100); q.res = res; q.player.play(res);
    if (q.loop !== 'song') q.channel.send({ embeds: [embed(q.channel.guild, `[${song.title}](${song.url}) \`${song.dur}\``, '🎶 Now playing')] }).catch(() => {});
  } catch (e) {
    console.error('music:', e.message);
    q.channel.send(song.direct || song.query ? `Couldn't play **${song.title}**: ${e.message}` : `Couldn't play **${song.title}**. YouTube may be blocking the bot right now. Installing yt-dlp on the host fixes this. Skipping.`).catch(() => {});
    q.current = null; next(gid);
  }
}
async function add(msg, query) {
  let V; try { V = voice(); } catch { return 'Music is not installed. Run `npm install` again.'; }
  const vc = msg.member.voice.channel; if (!vc) return 'Join a voice channel first.';
  let found; try { found = await resolve(query.trim()); } catch (e) { return e.user || "I couldn't look that up right now. Try again, or use a direct audio link."; }
  if (!found.songs.length) return 'No results found. Try different words or a link.';
  const gid = key(msg); let q = queues.get(gid);
  if (!q) {
    const conn = V.joinVoiceChannel({ channelId: vc.id, guildId: msg.guild.id, group: msg.client.user.id, adapterCreator: msg.guild.voiceAdapterCreator });
    const player = V.createAudioPlayer({ behaviors: { noSubscriber: V.NoSubscriberBehavior.Play } });
    conn.subscribe(player);
    q = { conn, player, songs: [], current: null, loop: 'off', volume: 60, channel: msg.channel, skip: false };
    queues.set(gid, q);
    player.on(V.AudioPlayerStatus.Idle, () => next(gid));
    player.on('error', e => console.error('player:', e.message));
    conn.on(V.VoiceConnectionStatus.Disconnected, async () => {
      try { await Promise.race([V.entersState(conn, V.VoiceConnectionStatus.Signalling, 5000), V.entersState(conn, V.VoiceConnectionStatus.Connecting, 5000)]); }
      catch { destroy(gid); }
    });
  }
  q.songs.push(...found.songs);
  const label = found.name ? `**${found.songs.length}** tracks from **${found.name}**` : `**${found.songs[0].title}**`;
  if (!q.current) { next(gid); return `Loading ${label}...`; }
  return `Queued ${label}${found.songs.length === 1 ? ` (position ${q.songs.length})` : ''}`;
}
const need = msg => {
  const q = queues.get(key(msg));
  if (!q) return { err: 'Nothing is playing.' };
  if (msg.member.voice.channelId !== q.conn.joinConfig.channelId) return { err: 'Join my voice channel first.' };
  return { q };
};
module.exports = { add, need, destroy, queues, key };
