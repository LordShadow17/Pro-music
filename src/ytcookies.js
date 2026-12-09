const { execFile } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { db } = require('./db');
const { enc, dec } = require('./secret');

const YTDLP = () => process.env.YTDLP_PATH || 'yt-dlp';
const YT_DOMAIN_RX = /(^|\.)(youtube\.com|youtu\.be|google\.com|googlevideo\.com|ytimg\.com)$/i;
const AUTH_NAMES = new Set([
  'SAPISID', '__Secure-3PAPISID', '__Secure-1PAPISID',
  'SID', 'HSID', 'SSID', 'APISID',
  '__Secure-1PSID', '__Secure-3PSID', 'LOGIN_INFO'
]);
const CORE_AUTH = ['SAPISID', '__Secure-3PAPISID', 'SID', 'HSID', 'LOGIN_INFO'];
const cleanField = v => String(v ?? '').replace(/[\r\n\t\0]/g, '').trim();

function normalizeDomain(raw) {
  const httpOnly = raw.startsWith('#HttpOnly_');
  const d = cleanField(httpOnly ? raw.slice(10) : raw).toLowerCase();
  if (!d || !YT_DOMAIN_RX.test(d.replace(/^\./, ''))) return null;
  return { raw: (httpOnly ? '#HttpOnly_' : '') + d, bare: d.replace(/^\./, '') };
}

function parseCookies(rawInput) {
  const input = String(rawInput ?? '').trim();
  if (!input) throw new Error('Paste your YouTube cookies first.');
  if (input.length > 400000) throw new Error('Cookie input is too large (max 400 KB).');

  const nowSec = Math.floor(Date.now() / 1000);
  const rows = [];
  let format = 'Netscape cookies.txt';
  let totalParsed = 0;

  if (input.startsWith('[') || input.startsWith('{')) {
    let parsed;
    try { parsed = JSON.parse(input); } catch { throw new Error('Invalid JSON cookie format.'); }
    const list = Array.isArray(parsed) ? parsed : (Array.isArray(parsed?.cookies) ? parsed.cookies : null);
    if (!list) throw new Error('JSON must be an array of cookie objects.');
    format = 'JSON cookie export';
    for (const c of list) {
      if (!c || typeof c !== 'object') continue;
      const name = cleanField(c.name), val = cleanField(c.value), dom = cleanField(c.domain);
      if (!name || !dom) continue;
      totalParsed++;
      const d = normalizeDomain(dom);
      if (!d) continue;
      const flag = d.raw.replace(/^#HttpOnly_/, '').startsWith('.') ? 'TRUE' : 'FALSE';
      const p = cleanField(c.path) || '/';
      const sec = c.secure ? 'TRUE' : 'FALSE';
      const exp = Math.max(0, Math.floor(Number(c.expirationDate ?? c.expiry ?? c.expires ?? 0) || 0));
      rows.push({ domain: d.raw, bare: d.bare, flag, path: p, secure: sec, exp, name, value: val });
    }
  } else {
    const lines = input.split(/\r?\n/);
    const looksHeader = lines.length <= 2 && /=/.test(input) && !/\t/.test(input) && !lines.some(l => /^\.?[\w.-]+\s+(?:TRUE|FALSE)\s+\//i.test(l.trim()));
    if (looksHeader) {
      format = 'Cookie header';
      const cleaned = input.replace(/^cookie\s*:\s*/i, '');
      for (const pair of cleaned.split(';')) {
        const eq = pair.indexOf('=');
        if (eq <= 0) continue;
        const name = cleanField(pair.slice(0, eq)), val = cleanField(pair.slice(eq + 1));
        if (!name) continue;
        totalParsed++;
        rows.push({ domain: '.youtube.com', bare: 'youtube.com', flag: 'TRUE', path: '/', secure: 'TRUE', exp: 0, name, value: val });
      }
    } else {
      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line) continue;
        if (line.startsWith('#') && !line.startsWith('#HttpOnly_')) continue;
        const parts = line.includes('\t') ? line.split('\t') : line.split(/\s+/);
        if (parts.length < 7) continue;
        totalParsed++;
        const d = normalizeDomain(parts[0]);
        if (!d) continue;
        const flag = String(parts[1]).toUpperCase() === 'FALSE' ? 'FALSE' : 'TRUE';
        const p = cleanField(parts[2]) || '/';
        const sec = String(parts[3]).toUpperCase() === 'TRUE' ? 'TRUE' : 'FALSE';
        const exp = Math.max(0, Math.floor(Number(parts[4]) || 0));
        const name = cleanField(parts[5]);
        const val = cleanField(parts.slice(6).join(' '));
        if (!name) continue;
        rows.push({ domain: d.raw, bare: d.bare, flag, path: p, secure: sec, exp, name, value: val });
      }
    }
  }

  if (!rows.length) {
    throw new Error(totalParsed > 0
      ? 'Found cookies, but none were for youtube.com or google.com. Export cookies while on youtube.com.'
      : 'Could not read cookies. Use Netscape cookies.txt or JSON format.');
  }

  const dedup = new Map();
  for (const r of rows.slice(0, 300)) {
    dedup.set(`${r.bare}|${r.path}|${r.name}`, r);
  }
  const kept = [...dedup.values()].slice(0, 250);
  const active = kept.filter(r => r.exp === 0 || r.exp > nowSec);
  const expired = kept.length - active.length;
  const authFound = [...new Set(active.filter(r => AUTH_NAMES.has(r.name)).map(r => r.name))];
  const missingAuth = CORE_AUTH.filter(n => !authFound.includes(n));
  const timedExps = active.filter(r => r.exp > 0 && AUTH_NAMES.has(r.name)).map(r => r.exp);
  const earliestExp = timedExps.length ? new Date(Math.min(...timedExps) * 1000).toISOString().slice(0, 10) : null;

  const netscape = ['# Netscape HTTP Cookie File', ...kept.map(r =>
    `${r.domain}\t${r.flag}\t${r.path}\t${r.secure}\t${r.exp}\t${r.name}\t${r.value}`
  )].join('\n') + '\n';

  if (netscape.length > 160000) throw new Error('Filtered YouTube cookies exceed 160 KB limit.');

  const warnings = [];
  if (format === 'Cookie header') warnings.push('Raw Cookie headers miss domain/expiry flags; Netscape cookies.txt or JSON export works much better.');
  if (!authFound.length) warnings.push('No YouTube/Google login session cookies detected (make sure you are signed in to YouTube before exporting).');
  if (expired > 0) warnings.push(`${expired} cookie${expired === 1 ? ' is' : 's are'} already expired.`);
  if (!active.length) warnings.push('All parsed YouTube cookies are expired.');

  return {
    format,
    totalParsed,
    ytCount: kept.length,
    activeCount: active.length,
    expiredCount: expired,
    authFound,
    missingAuth,
    earliestExpiry: earliestExp,
    warnings,
    netscape
  };
}

function liveTest(netscapeText) {
  return new Promise(resolve => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-ck-'));
    const file = path.join(dir, 'cookies.txt');
    const clean = () => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} };
    try { fs.writeFileSync(file, netscapeText, { mode: 0o600 }); }
    catch (e) { clean(); return resolve({ youtubeOk: false, status: 'Could not stage temporary cookie check.', detail: e.message }); }

    execFile(YTDLP(), [
      '--no-playlist', '--no-warnings', '--cookies', file,
      '-f', 'bestaudio/best', '-g', '--', 'https://www.youtube.com/watch?v=jNQXAC9IVRw'
    ], { timeout: 20000 }, (err, out, stderr) => {
      clean();
      if (!err && String(out || '').trim().startsWith('http')) {
        return resolve({
          youtubeOk: true,
          status: 'YouTube accepted these cookies — full YouTube audio streams work.'
        });
      }
      const msg = String(stderr || err?.message || '').trim().split('\n').filter(Boolean).pop() || 'YouTube check failed.';
      if (/bot|sign in|cookies/i.test(msg)) {
        return resolve({
          youtubeOk: false,
          status: 'YouTube rejected these cookies (asked to sign in / bot check). Export fresh cookies from a signed-in incognito YouTube tab.'
        });
      }
      return resolve({ youtubeOk: false, status: `YouTube check failed: ${msg.slice(0, 180)}` });
    });
  });
}

function getRawRow(g) {
  const r = db.prepare('SELECT cookies, meta, updated FROM ytcookies WHERE g=?').get(g);
  if (!r) return null;
  try { return { text: dec(r.cookies), meta: r.meta ? JSON.parse(r.meta) : null, updated: r.updated }; }
  catch { return null; }
}

function getCookies(guildId) {
  if (guildId) {
    const own = getRawRow(guildId);
    if (own) return { text: own.text, scope: 'server' };
  }
  const glob = getRawRow('__global');
  if (glob) return { text: glob.text, scope: 'global' };
  return null;
}

const hasOwn = g => !!db.prepare('SELECT 1 FROM ytcookies WHERE g=?').get(g);
const hasAny = g => !!(g && hasOwn(g)) || hasOwn('__global') || !!process.env.YTDLP_COOKIES;

function info(guildId) {
  const row = db.prepare('SELECT meta, updated FROM ytcookies WHERE g=?').get(guildId);
  const glob = guildId !== '__global' ? db.prepare('SELECT meta, updated FROM ytcookies WHERE g=?').get('__global') : null;
  let meta = null;
  try { meta = row?.meta ? JSON.parse(row.meta) : null; } catch {}
  return {
    has: !!row,
    updated: row?.updated || 0,
    meta,
    hasGlobal: !!glob
  };
}

function saveCookies(g, rawInput, extraMeta = null) {
  const p = parseCookies(rawInput);
  if (!p.activeCount) throw new Error('All YouTube cookies in this export are expired. Export fresh cookies first.');
  const meta = {
    format: p.format,
    ytCount: p.ytCount,
    activeCount: p.activeCount,
    expiredCount: p.expiredCount,
    authFound: p.authFound,
    earliestExpiry: p.earliestExpiry,
    ...(extraMeta || {})
  };
  db.prepare('INSERT INTO ytcookies(g,cookies,meta,updated) VALUES(?,?,?,?) ON CONFLICT(g) DO UPDATE SET cookies=excluded.cookies, meta=excluded.meta, updated=excluded.updated')
    .run(g, enc(p.netscape), JSON.stringify(meta), Date.now());
  return meta;
}

function forget(g) {
  db.prepare('DELETE FROM ytcookies WHERE g=?').run(g);
}

async function analyzeCookies(g, rawInput) {
  let text = String(rawInput ?? '').trim();
  let source = 'pasted';
  if (!text) {
    const saved = getRawRow(g);
    if (!saved) throw new Error('Paste YouTube cookies above (or save cookies first) to analyze.');
    text = saved.text;
    source = 'saved';
  }
  const p = parseCookies(text);
  const live = p.activeCount > 0
    ? await liveTest(p.netscape)
    : { youtubeOk: false, status: 'Skipped live YouTube test because all cookies are expired.' };

  if (source === 'saved') {
    const nextMeta = {
      format: p.format,
      ytCount: p.ytCount,
      activeCount: p.activeCount,
      expiredCount: p.expiredCount,
      authFound: p.authFound,
      earliestExpiry: p.earliestExpiry,
      youtubeOk: live.youtubeOk,
      testedAt: Date.now()
    };
    try { db.prepare('UPDATE ytcookies SET meta=? WHERE g=?').run(JSON.stringify(nextMeta), g); } catch {}
  }

  return {
    source,
    format: p.format,
    totalParsed: p.totalParsed,
    ytCount: p.ytCount,
    activeCount: p.activeCount,
    expiredCount: p.expiredCount,
    authFound: p.authFound,
    missingAuth: p.missingAuth,
    earliestExpiry: p.earliestExpiry,
    warnings: p.warnings,
    youtubeOk: live.youtubeOk,
    youtubeStatus: live.status
  };
}

module.exports = { parseCookies, analyzeCookies, saveCookies, getCookies, hasOwn, hasAny, info, forget };
