const { execFile, spawn, spawnSync } = require('child_process');
const { PassThrough } = require('stream');
const { ChannelType, PermissionFlagsBits } = require('discord.js');
const { db } = require('./db');
const { embed } = require('./util');
const safe = require('./safenet');
const queues = new Map();
const key = msg => msg.client.user.id + ':' + msg.guild.id;
const MAX_TRACKS = 50;
try { db.exec('CREATE TABLE IF NOT EXISTS stayvc(k TEXT PRIMARY KEY, bot TEXT, guild TEXT, vc TEXT, text TEXT)'); } catch {}
const saveStay = (gid, bot, guild, vc, text = '') => { try { db.prepare('INSERT INTO stayvc(k,bot,guild,vc,text) VALUES(?,?,?,?,?) ON CONFLICT(k) DO UPDATE SET vc=excluded.vc,text=excluded.text').run(gid, bot, guild, vc, text); } catch {} };
const clearStay = gid => { try { db.prepare('DELETE FROM stayvc WHERE k=?').run(gid); } catch {} };
// Loaded lazily so a missing music dependency never stops the rest of the bot.
let V, play, scReady = null, ytBlockedUntil = 0;
const voice = () => V || (V = require('@discordjs/voice'));
const yt = () => play || (play = require('play-dl'));
const userError = m => Object.assign(new Error(m), { user: m });
const fmtDur = s => { s = Math.floor(s || 0); return s > 0 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : '?'; };

// ---- yt-dlp: optional, but the most reliable audio backend. Used automatically when installed. ----
const YTDLP = () => process.env.YTDLP_PATH || 'yt-dlp';
let ytdlpOk;
const hasYtdlp = () => ytdlpOk ?? (ytdlpOk = (() => { try { return spawnSync(YTDLP(), ['--version'], { timeout: 5000 }).status === 0; } catch { return false; } })());
const cookieArgs = () => process.env.YTDLP_COOKIES ? ['--cookies', process.env.YTDLP_COOKIES] : [];
const ytAllowed = () => process.env.YTDLP_COOKIES || Date.now() >= ytBlockedUntil;
const ytdlpSearch = q => new Promise((res, rej) => execFile(YTDLP(), ['--no-playlist', '--quiet', '--no-warnings', ...cookieArgs(), '--print', '%(title)s\t%(id)s\t%(duration_string)s', '--', 'ytsearch1:' + q], { timeout: 25000 }, (e, out) => {
  if (e) return rej(e);
  const [title, id, dur] = String(out).trim().split('\n')[0].split('\t');
  res(/^[\w-]{11}$/.test(id || '') ? { title, url: `https://www.youtube.com/watch?v=${id}`, dur: dur || '?' } : null);
}));
async function initSc() {
  if (!scReady) scReady = (async () => {
    const cid = await yt().getFreeClientID();
    await yt().setToken({ soundcloud: { client_id: cid } });
  })().catch(e => { scReady = null; throw e; });
  return scReady;
}
const isAltTitle = (q, t) => !/\b(remix|cover|nightcore|slowed|reverb|sped up|8d|instrumental|karaoke)\b/i.test(q) && /\b(remix|cover|nightcore|slowed|reverb|sped up|8d|instrumental|karaoke)\b/i.test(t || '');
async function scSearch(q) {
  let fallback = null;
  try {
    await initSc();
    const rows = await yt().search(q, { limit: 12, source: { soundcloud: 'tracks' } });
    if (rows?.length) {
      const full = rows.filter(r => r.durationInSec > 45 && r.permalink && !r.snipped && r.policy !== 'SNIP');
      const clean = full.find(r => !isAltTitle(q, r.name));
      const pick = clean || full[0];
      if (pick) return { title: pick.name, url: pick.permalink, dur: fmtDur(pick.durationInSec) };
      const any = rows.find(r => r.permalink);
      if (any) fallback = { title: any.name, url: any.permalink, dur: fmtDur(any.durationInSec) };
    }
  } catch {}
  if (!hasYtdlp()) return fallback;
  return new Promise((res, rej) => execFile(YTDLP(), ['--flat-playlist', '--no-playlist', '--quiet', '--no-warnings', '--print', '%(duration)s\t%(title)s\t%(webpage_url)s', '--', 'scsearch12:' + q], { timeout: 25000 }, (e, out) => {
    if (e) return fallback ? res(fallback) : rej(e);
    const rows = String(out).trim().split('\n').filter(Boolean).map(line => {
      const [secRaw, title, url] = line.split('\t');
      const sec = parseFloat(secRaw) || 0;
      return { sec, title, url, dur: fmtDur(sec) };
    }).filter(r => r.url);
    const full = rows.filter(r => r.sec > 45);
    const clean = full.find(r => !isAltTitle(q, r.title));
    const pick = clean || full[0] || rows[0] || null;
    res(pick ? { title: pick.title, url: pick.url, dur: pick.dur } : fallback);
  }));
}
function ytdlpStream(url) {
  return new Promise((resolve, reject) => {
    const args = ['-N', '4', '-f', 'bestaudio/best', '-o', '-', '--no-playlist', '--no-warnings', '--socket-timeout', '10', '--retries', 'infinite', '--fragment-retries', 'infinite', '--retry-sleep', 'fragment:exp=1:5', ...cookieArgs(), '--', url];
    const p = spawn(YTDLP(), args, { stdio: ['ignore', 'pipe', 'pipe'] });
    const out = new PassThrough({ highWaterMark: 16 << 20 });
    let started = false, killed = false, errText = '';
    const kill = () => { killed = true; try { p.kill(); } catch {} try { out.destroy(); } catch {} };
    const timer = setTimeout(() => {
      if (!started) { kill(); reject(new Error('Timed out loading audio stream.')); }
    }, 25000);
    p.stderr.on('data', d => { if (errText.length < 600) errText += d.toString(); });
    p.on('error', e => { clearTimeout(timer); if (!started) reject(e); else out.destroy(e); });
    p.stdout.on('data', chunk => {
      if (!started) {
        started = true;
        clearTimeout(timer);
        resolve({ stream: out, kill });
      }
      if (!out.write(chunk)) p.stdout.pause();
    });
    out.on('drain', () => p.stdout.resume());
    p.stdout.on('end', () => out.end());
    p.on('close', code => {
      clearTimeout(timer);
      if (!started) {
        const msg = errText.trim().split('\n').filter(l => !l.startsWith('[')).pop() || `yt-dlp exited with code ${code}`;
        if (/bot|sign in|cookies/i.test(errText) && /(youtube\.com|youtu\.be)/i.test(url)) ytBlockedUntil = Date.now() + 1800000;
        reject(new Error(msg));
      } else if (code && code !== 0 && !killed) {
        console.error('ytdlp mid-exit:', code, errText.trim().split('\n').slice(-2).join(' | '));
      }
    });
  });
}

// ---- Finding songs ----
function ytId(u) {
  let id = null; const h = u.hostname.replace(/^(www|m|music)\./, '');
  if (h === 'youtu.be') id = u.pathname.slice(1, 12);
  else if (h === 'youtube.com') id = u.searchParams.get('v') || (u.pathname.match(/^\/(?:shorts|embed|live|v)\/([\w-]{11})/) || [])[1];
  return /^[\w-]{11}$/.test(id || '') ? id : null;
}
async function search(q) {
  if (!ytAllowed()) {
    const sc = await scSearch(q).catch(() => null);
    if (sc) return sc;
  }
  try { const r = await yt().search(q, { limit: 1, source: { youtube: 'video' } }); if (r[0]) return { title: r[0].title, url: r[0].url, dur: r[0].durationRaw }; }
  catch (e) { if (!hasYtdlp()) throw e; }
  if (!hasYtdlp()) return null;
  try { const r = await ytdlpSearch(q); if (r) return r; } catch {}
  return scSearch(q).catch(() => null);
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

// Spotify: read the public embed page (no login or API key needed), then find each track when it is about to play.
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
    if (/(^|\.)soundcloud\.com$/i.test(u.hostname)) return { songs: [{ title: decodeURIComponent(u.pathname.split('/').filter(Boolean).pop() || u.hostname).replace(/-/g, ' ').slice(0, 80), url: q, dur: '?', soundcloud: true }] };
    if (/(^|\.)spotify\.(com|link)$/i.test(u.hostname)) throw userError('That Spotify link type is not supported. Use a track, album or playlist link.');
    return { songs: [{ title: (decodeURIComponent(u.pathname.split('/').pop() || '') || u.hostname).slice(0, 80), url: q, dur: 'stream', direct: true }] };
  }
  const s = await search(q); return { songs: s ? [s] : [] };
}

// ---- Playing ----
function destroy(gid) {
  clearStay(gid);
  const q = queues.get(gid); if (!q) return;
  clearTimeout(q.timer); queues.delete(gid);
  try { q.res?.cleanup?.(); q.player.stop(true); q.conn.destroy(); } catch {}
}
const vcHumans = (guild, channelId) => {
  if (!channelId || !guild) return 0;
  let n = 0;
  for (const s of guild.voiceStates.cache.values()) {
    if (s.channelId === channelId && !s.member?.user?.bot) n++;
  }
  return n;
};
async function ensureReady(q) {
  const V = voice(), conn = q.conn;
  if (q.movingTo && conn.joinConfig.channelId !== q.movingTo) {
    await new Promise(r => setTimeout(r, 350));
    if (conn.joinConfig.channelId === q.movingTo) q.movingTo = null;
  }
  if (conn.state.status === V.VoiceConnectionStatus.Ready) return;
  if (conn.state.status === V.VoiceConnectionStatus.Destroyed) throw new Error('Voice connection was closed.');
  if (conn.state.status === V.VoiceConnectionStatus.Disconnected) conn.rejoin();
  const ac = new AbortController();
  const onDestroy = () => ac.abort();
  conn.once(V.VoiceConnectionStatus.Destroyed, onDestroy);
  const nudge = setTimeout(() => {
    if (conn.state.status === V.VoiceConnectionStatus.Signalling || conn.state.status === V.VoiceConnectionStatus.Disconnected) {
      try { conn.rejoin(); } catch {}
    }
  }, 6000);
  const timer = setTimeout(() => ac.abort(), 20000);
  try {
    await V.entersState(conn, V.VoiceConnectionStatus.Ready, ac.signal);
  } catch {
    const info = [conn.state.status, q.dcReason, q.lastErr].filter(Boolean).join(' / ');
    console.error('voice ready failed:', info);
    throw Object.assign(new Error(`Could not connect to the voice channel (${info || 'timed out'}). Check Connect & Speak permissions.`), { voiceFail: true });
  } finally {
    clearTimeout(nudge);
    clearTimeout(timer);
    conn.off(V.VoiceConnectionStatus.Destroyed, onDestroy);
  }
  if (q.isStage) {
    const v = q.guild?.members.me?.voice;
    v?.setSuppressed?.(false).catch(() => v?.setRequestToSpeak?.(true).catch(() => {}));
  }
}
async function resource(song) {
  const V = voice();
  if (song.direct) return V.createAudioResource(await safe.audio(song.url), { inputType: V.StreamType.Arbitrary, inlineVolume: true });
  if (hasYtdlp()) {
    const isYt = /(youtube\.com|youtu\.be)/i.test(song.url || '');
    const fallbackQuery = (song.query || '').replace(/\s+audio$/i, '') || (song.title && !/^https?:\/\//i.test(song.title) ? song.title : '');
    if (isYt && !ytAllowed() && fallbackQuery) {
      const sc = await scSearch(fallbackQuery).catch(() => null);
      if (sc) {
        Object.assign(song, { url: sc.url, dur: sc.dur, title: song.title || sc.title });
        const y = await ytdlpStream(sc.url);
        const r = V.createAudioResource(y.stream, { inputType: V.StreamType.Arbitrary, inlineVolume: true });
        r.cleanup = y.kill;
        return r;
      }
    }
    try {
      const y = await ytdlpStream(song.url);
      const r = V.createAudioResource(y.stream, { inputType: V.StreamType.Arbitrary, inlineVolume: true });
      r.cleanup = y.kill;
      return r;
    } catch (e) {
      if (isYt && fallbackQuery) {
        const sc = await scSearch(fallbackQuery).catch(() => null);
        if (sc) {
          Object.assign(song, { url: sc.url, dur: sc.dur, title: song.title || sc.title });
          const y = await ytdlpStream(sc.url);
          const r = V.createAudioResource(y.stream, { inputType: V.StreamType.Arbitrary, inlineVolume: true });
          r.cleanup = y.kill;
          return r;
        }
      }
      throw e;
    }
  }
  const s = await yt().stream(song.url); return V.createAudioResource(s.stream, { inputType: s.type, inlineVolume: true });
}
async function next(gid) {
  const q = queues.get(gid); if (!q) return;
  const seq = ++q.seq;
  if (q.current) {
    if (q.loop === 'song' && !q.skip) q.songs.unshift(q.current);
    else if (q.loop === 'queue') q.songs.push(q.current);
  }
  try { q.res?.cleanup?.(); } catch {}
  q.res = null; q.skip = false; q.current = q.songs.shift() || null;
  if (!q.current) { q.loading = false; return; } // stay in VC forever until called again or stopped
  clearTimeout(q.timer);
  q.loading = true;
  const song = q.current;
  let res = null;
  try {
    if (song.lazy) {
      const r = await search(song.query).catch(() => null);
      if (!r) throw new Error('no match found');
      Object.assign(song, { url: r.url, dur: r.dur, lazy: false });
    }
    const V = voice();
    let cancelled = false;
    const readyP = ensureReady(q);
    const resP = resource(song).then(r => {
      if (cancelled || queues.get(gid) !== q || q.seq !== seq) { try { r?.cleanup?.(); } catch {} return null; }
      res = r; return r;
    });
    try { await Promise.all([readyP, resP]); }
    catch (err) { cancelled = true; throw err; }
    if (queues.get(gid) !== q || q.seq !== seq || !res) { res?.cleanup?.(); return; }
    res.volume.setVolume(q.volume / 100); q.res = res; q.loading = false; q.player.play(res);
    if (q.loop !== 'song') q.channel?.send({ embeds: [embed(q.guild, `[${song.title}](${song.url}) \`${song.dur}\``, '🎶 Now playing')] }).catch(() => {});
  } catch (e) {
    try { res?.cleanup?.(); } catch {}
    if (queues.get(gid) !== q || q.seq !== seq) return;
    q.loading = false;
    console.error('music:', e.message);
    q.channel?.send(`Couldn't play **${song.title}**: ${e.message}`).catch(() => {});
    const V = voice();
    if (q.conn.state.status === V.VoiceConnectionStatus.Destroyed || (e.voiceFail && !q.guild?.members.me?.voice?.channelId)) { destroy(gid); return; }
    q.current = null; next(gid);
  }
}
function createQueue(gid, guild, vc, textCh, botId) {
  const V = voice();
  const conn = V.joinVoiceChannel({ channelId: vc.id, guildId: guild.id, group: botId, adapterCreator: guild.voiceAdapterCreator });
  const player = V.createAudioPlayer({ behaviors: { noSubscriber: V.NoSubscriberBehavior.Play, maxMissedFrames: 3000 } });
  conn.subscribe(player);
  const q = { conn, player, guild, songs: [], current: null, loop: 'off', volume: 60, channel: textCh, skip: false, loading: false, seq: 0, lastErr: '', dcReason: '', movingTo: null, vcId: vc.id, isStage: vc.type === ChannelType.GuildStageVoice };
  queues.set(gid, q);
  saveStay(gid, botId, guild.id, vc.id, textCh?.id || '');
  conn.on('error', e => { q.lastErr = e.message; console.error('voice:', e.message); });
  conn.on('stateChange', (_o, n) => { if (n.status === V.VoiceConnectionStatus.Disconnected) q.dcReason = `dc:${n.reason ?? ''}${n.closeCode ? ':' + n.closeCode : ''}`; });
  player.on(V.AudioPlayerStatus.Idle, () => { if (!q.loading) next(gid); });
  player.on('error', e => console.error('player:', e.message));
  conn.on(V.VoiceConnectionStatus.Disconnected, async () => {
    try { await Promise.race([V.entersState(conn, V.VoiceConnectionStatus.Signalling, 3000), V.entersState(conn, V.VoiceConnectionStatus.Connecting, 3000)]); return; }
    catch {}
    if (queues.get(gid) !== q || conn.state.status === V.VoiceConnectionStatus.Destroyed) return;
    await new Promise(r => setTimeout(r, 1500));
    if (queues.get(gid) !== q || conn.state.status !== V.VoiceConnectionStatus.Disconnected) return;
    const state = conn.state;
    const myCh = guild.members.me?.voice?.channelId;
    if (state.reason === V.VoiceConnectionDisconnectReason.WebSocketClose && state.closeCode === 4014 && !myCh) {
      destroy(gid);
      return;
    }
    try { conn.rejoin({ channelId: myCh || q.vcId, selfDeaf: true, selfMute: false }); }
    catch { destroy(gid); }
  });
  return q;
}
function restore(client) {
  setTimeout(async () => {
    try {
      const rows = db.prepare('SELECT guild, vc, text FROM stayvc WHERE bot=?').all(client.user.id);
      for (const r of rows) {
        const guild = client.guilds.cache.get(r.guild) || await client.guilds.fetch(r.guild).catch(() => null);
        const vc = guild?.channels.cache.get(r.vc);
        if (!guild || !vc || !vc.isVoiceBased?.()) { clearStay(client.user.id + ':' + r.guild); continue; }
        const me = guild.members.me || await guild.members.fetch(client.user.id).catch(() => null);
        const perms = me && vc.permissionsFor(me);
        if (perms && (!perms.has(PermissionFlagsBits.ViewChannel) || !perms.has(PermissionFlagsBits.Connect))) continue;
        const gid = client.user.id + ':' + guild.id;
        if (queues.has(gid)) continue;
        const textCh = guild.channels.cache.get(r.text) || null;
        const q = createQueue(gid, guild, vc, textCh, client.user.id);
        ensureReady(q).catch(() => {});
      }
    } catch (e) { console.error('voice restore:', e.message); }
  }, 2500).unref();
}
async function add(msg, query) {
  let V; try { V = voice(); } catch { return 'Music is not installed. Run `npm install` again.'; }
  const vc = msg.member.voice.channel; if (!vc) return 'Join a voice channel first.';
  const me = msg.guild.members.me || await msg.guild.members.fetch(msg.client.user.id).catch(() => null);
  const perms = me && vc.permissionsFor(me);
  if (perms) {
    if (!perms.has(PermissionFlagsBits.ViewChannel)) return 'I cannot view your voice channel.';
    if (!perms.has(PermissionFlagsBits.Connect)) return 'I need the **Connect** permission in that voice channel.';
    if (vc.full && !perms.has(PermissionFlagsBits.MoveMembers) && me.voice?.channelId !== vc.id) return 'That voice channel is full.';
    if (vc.type !== ChannelType.GuildStageVoice && !perms.has(PermissionFlagsBits.Speak)) return 'I need the **Speak** permission in that voice channel.';
  }
  initSc().catch(() => {});
  const gid = key(msg); let q = queues.get(gid);
  if (q && q.conn.joinConfig.channelId !== vc.id) {
    const busy = q.current && vcHumans(msg.guild, q.conn.joinConfig.channelId) > 0;
    if (busy) return 'I am currently playing in another voice channel. Join that channel or wait until it finishes or empties.';
  }
  let found; try { found = await resolve(query.trim()); } catch (e) { return e.user || "I couldn't look that up right now. Try again, or use a direct audio link."; }
  if (!found.songs.length) return 'No results found. Try different words or a link.';
  q = queues.get(gid);
  if (q && q.conn.state.status === V.VoiceConnectionStatus.Destroyed) {
    destroy(gid); q = null;
  }
  if (!q) {
    q = createQueue(gid, msg.guild, vc, msg.channel, msg.client.user.id);
  } else {
    q.channel = msg.channel;
    if (q.conn.joinConfig.channelId !== vc.id) {
      q.seq++;
      q.songs = []; q.current = null; q.skip = false; q.loading = false;
      try { q.res?.cleanup?.(); q.res = null; q.player.stop(true); } catch {}
      q.isStage = vc.type === ChannelType.GuildStageVoice;
      q.movingTo = vc.id;
      q.vcId = vc.id;
      saveStay(gid, msg.client.user.id, msg.guild.id, vc.id, msg.channel.id);
      q.conn.rejoin({ channelId: vc.id, selfDeaf: true, selfMute: false });
    } else {
      saveStay(gid, msg.client.user.id, msg.guild.id, vc.id, msg.channel.id);
      if (q.conn.state.status === V.VoiceConnectionStatus.Disconnected) {
        q.conn.rejoin({ channelId: vc.id, selfDeaf: true, selfMute: false });
      }
    }
  }
  q.songs.push(...found.songs);
  const label = found.name ? `**${found.songs.length}** tracks from **${found.name}**` : `**${found.songs[0].title}**`;
  if (!q.current && !q.loading) { next(gid); return `Loading ${label}...`; }
  return `Queued ${label}${found.songs.length === 1 ? ` (position ${q.songs.length})` : ''}`;
}
const need = msg => {
  const q = queues.get(key(msg));
  if (!q) return { err: 'Nothing is playing.' };
  if (msg.member.voice.channelId !== q.conn.joinConfig.channelId) return { err: 'Join my voice channel first.' };
  return { q };
};
module.exports = { add, need, destroy, restore, queues, key };
