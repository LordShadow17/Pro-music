const express = require('express'), session = require('express-session');
const { PermissionFlagsBits: P, ChannelType: C } = require('discord.js');
const { getGuild, setGuild, saveGuild, getBotPrefix } = require('../src/db');
const { applyBrand } = require('../src/util');
const safe = require('../src/safenet');
const ai = require('../src/ai');
const ytcookies = require('../src/ytcookies');
const music = require('../src/music');
const crypto = require('crypto');
const { sessionSecret } = require('../src/secret');

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const API = 'https://discord.com/api/v10';

const CSS = `
:root{--a:#5865F2;--bg:#11151c;--tx:#e9e6dc;--mu:#8c93a0;--ln:#252c39}
[hidden]{display:none!important}*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--tx);font:400 15px/1.55 'Bricolage Grotesque',system-ui,sans-serif}
a{color:var(--a)}h1{font-size:36px;font-weight:800;letter-spacing:-.02em;margin:0 0 6px}h2{font-size:19px;margin:0 0 14px}
.wrap{display:grid;grid-template-columns:190px minmax(0,680px);gap:48px;max-width:980px;margin:0 auto;padding:40px 20px 120px}
.hero{max-width:560px;margin:14vh auto 0;padding:0 20px}.hero p{color:var(--mu);margin:0 0 22px}
nav{position:sticky;top:40px;align-self:start;display:flex;flex-direction:column;gap:6px}nav a{color:var(--mu);text-decoration:none}nav a:hover{color:var(--tx)}
section{padding:26px 0;border-top:1px solid var(--ln)}section:first-of-type{border-top:0;padding-top:0}
.f{display:block;margin-bottom:16px}.f span{display:block;font-weight:600;margin-bottom:4px}.f small{color:var(--mu)}
input:not([type=checkbox]),select,textarea{width:100%;background:#0b0e13;color:var(--tx);border:1px solid var(--ln);border-radius:6px;padding:9px 11px;font:inherit}
input:focus,select:focus,textarea:focus,button:focus-visible,a:focus-visible{outline:2px solid var(--a);outline-offset:1px}
input[type=color]{padding:2px;height:40px;width:80px}
.btn{display:inline-block;background:var(--a);color:#0b0e13;border:0;border-radius:6px;padding:10px 18px;text-decoration:none;cursor:pointer;font:inherit;font-weight:700}
.btn2{background:#1b2230;color:var(--tx);border:1px solid var(--ln)}
.ytbox{background:#0b0e13;border:1px solid var(--ln);border-radius:6px;padding:12px 14px;margin-top:12px}
.ytok{border-color:#2b6b45}.ytbad{border-color:#7d333b}
.bar{position:fixed;left:0;right:0;bottom:0;background:#0b0e13ee;border-top:1px solid var(--ln);padding:12px 20px;display:flex;justify-content:flex-end;gap:14px;align-items:center}
.pv{border-left:4px solid var(--a);background:#0b0e13;padding:10px 14px;border-radius:0 6px 6px 0;margin-bottom:18px}.pv small{color:var(--mu);display:block;margin-top:4px}
.row{display:flex;justify-content:space-between;align-items:center;padding:12px 0;border-bottom:1px solid var(--ln)}
@media(max-width:760px){.wrap{grid-template-columns:1fr}nav{display:none}}`;

const page = (title, body, accent = '#5865F2') => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='16' fill='%2311151c'/%3E%3Ccircle cx='32' cy='32' r='20' fill='%235865F2'/%3E%3Cpath d='M25 22h17v5H30v4h10v5H30v8h-5z' fill='%23e9e6dc'/%3E%3C/svg%3E">
<link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,400;600;800&display=swap" rel="stylesheet">
<style>${CSS}:root{--a:${/^#[0-9a-f]{6}$/i.test(accent) ? accent : '#5865F2'}}</style></head><body>${body}</body></html>`;

const field = (l, input, hint) => `<label class="f"><span>${l}</span>${input}${hint ? `<small>${hint}</small>` : ''}</label>`;
const txt = (n, v, ph = '') => `<input name="${n}" value="${esc(v)}" placeholder="${esc(ph)}">`;
const sel = (n, opts, val, multi) => `<select name="${n}" ${multi ? 'multiple size="6"' : ''}>${multi ? '' : '<option value="">None</option>'}${opts.map(o =>
  `<option value="${o.id}" ${(multi ? val.includes(o.id) : val === o.id) ? 'selected' : ''}>${esc(o.name)}</option>`).join('')}</select>`;
const chk = (n, v) => `<input type="checkbox" name="${n}" ${v ? 'checked' : ''}>`;

const SAVE_JS = url => `<div class="bar"><span id="t"></span><button class="btn" form="f">Save changes</button></div><script>
document.getElementById('f').addEventListener('submit',async e=>{e.preventDefault();const body={};
for(const el of e.target.elements){if(!el.name)continue;let v;
if(el.type==='checkbox')v=el.checked;else if(el.multiple)v=[...el.selectedOptions].map(o=>o.value);else if(el.type==='number')v=+el.value;else v=el.value;
el.name.split('.').reduce((o,k,i,a)=>o[k]=i===a.length-1?v:(o[k]||{}),body);}
const t=document.getElementById('t');t.textContent='Saving...';
try{const r=await fetch('${url}',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const j=await r.json().catch(()=>({}));
t.textContent=r.ok?'Saved changes'+(j.note?'. '+j.note:''):(j.error||'Could not save.');}catch(_){t.textContent='Network error. Try again.';}});</script>`;

// path -> type. p=prefix, c=color, s=string, id=snowflake, ids=snowflake list, b=bool, n=number
const SCHEMA = { color: 'c', footer: 's', nick: 'nick', 'welcome.channel': 'id', 'welcome.message': 's', 'leave.channel': 'id', 'levels.message': 's', 'leave.message': 's',
  autoroles: 'ids', logChannel: 'id', 'levels.enabled': 'b', 'levels.channel': 'id', 'starboard.channel': 'id', 'starboard.threshold': 'n',
  'antinuke.enabled': 'b', 'antinuke.limit': 'n', 'antinuke.whitelist': 'ids', 'economy.currency': 'cur', 'economy.daily': 'n2' };
const conv = (t, v) => {
  if (t === 'b') return !!v;
  if (t === 'n') return Math.min(50, Math.max(1, parseInt(v) || 1));
  if (t === 'n2') return Math.min(1e6, Math.max(1, parseInt(v) || 1));
  if (t === 'nick') return String(v).trim().slice(0, 32);
  if (t === 'cur') return String(v).trim().slice(0, 12) || '🪙';
  if (t === 'c') return /^#[0-9a-f]{6}$/i.test(v) ? v : undefined;
  if (t === 'p') return String(v).trim().slice(0, 5) || undefined;
  if (t === 'id') return /^\d{0,20}$/.test(v) ? v : undefined;
  if (t === 'ids') return (Array.isArray(v) ? v : String(v).split(/[\s,]+/)).filter(x => /^\d{5,20}$/.test(x)).slice(0, 50);
  return String(v).slice(0, 500);
};
const dig = (o, path) => path.split('.').reduce((x, k) => x?.[k], o);
const put = (o, path, v) => path.split('.').reduce((x, k, i, a) => x[k] = i === a.length - 1 ? v : (x[k] ||= {}), o);

module.exports = (client, manager) => {
  const { CLIENT_SECRET, OWNER_ID, PORT } = process.env;
  const CLIENT_ID = process.env.CLIENT_ID || client.user.id;
  const rawUrl = process.env.DASHBOARD_URL || process.env.APP_URL || `http://localhost:${PORT || 3000}`;
  const DASHBOARD_URL = rawUrl.replace(/\/$/, '');
  if (!CLIENT_SECRET) { console.warn('Dashboard disabled: set CLIENT_SECRET in .env (Discord Developer Portal, OAuth2 tab).'); return; }
  const secure = DASHBOARD_URL.startsWith('https') || !!process.env.K_SERVICE || !!process.env.APPLET_ID;
  const origin = new URL(DASHBOARD_URL).origin, cfgHost = new URL(DASHBOARD_URL).host.toLowerCase();
  const altHost = cfgHost.startsWith('ais-dev-') ? `ais-pre-${cfgHost.slice(8)}` : (cfgHost.startsWith('ais-pre-') ? `ais-dev-${cfgHost.slice(8)}` : '');
  const appHost = (() => { try { return process.env.APP_URL ? new URL(process.env.APP_URL).host.toLowerCase() : ''; } catch { return ''; } })();
  const appAlt = appHost.startsWith('ais-dev-') ? `ais-pre-${appHost.slice(8)}` : (appHost.startsWith('ais-pre-') ? `ais-dev-${appHost.slice(8)}` : '');
  const allowedHosts = new Set([cfgHost, altHost, appHost, appAlt].filter(Boolean));
  const isAllowedHost = h => !!h && (allowedHosts.has(h) || /^ais-(dev|pre)-v2r523pk5hgbo7caw7pg4g-[a-z0-9.-]+\.run\.app$/.test(h));
  const reqBase = req => {
    const fwd = (req.get('x-forwarded-host') || req.get('host') || '').split(',')[0].trim().toLowerCase();
    if (isAllowedHost(fwd)) {
      const proto = (req.get('x-forwarded-proto') || req.protocol || 'http').split(',')[0].trim().toLowerCase();
      return `${proto === 'https' || secure ? 'https' : 'http'}://${fwd}`;
    }
    return DASHBOARD_URL;
  };
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use((req, res, next) => { res.set({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', 'Cache-Control': 'no-store' }); next(); });
  app.use(express.json({ limit: '512kb' }));
  app.use((req, res, next) => { // block cross-site form posts
    const o = req.get('origin');
    if (req.method === 'POST' && o && o !== origin) {
      const reqHost = (req.get('x-forwarded-host') || req.get('host') || '').split(',')[0].trim().toLowerCase();
      try {
        const oHost = new URL(o).host.toLowerCase();
        if (oHost !== reqHost && !isAllowedHost(oHost)) return res.status(403).json({ error: 'Cross-site request blocked.' });
      } catch { return res.status(403).json({ error: 'Cross-site request blocked.' }); }
    }
    next();
  });
  const wrap = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
  app.use(session({ secret: sessionSecret(), store: new (require('./store')(session))(), resave: false, saveUninitialized: false, cookie: { sameSite: secure ? 'none' : 'lax', partitioned: secure, httpOnly: true, secure, maxAge: 6048e5 } }));
  app.use('/api', (req, res, next) => req.method === 'POST' && !req.is('application/json') ? res.status(415).json({ error: 'JSON only' }) : next());

  const auth = (req, res, next) => req.session.user ? next() : req.path.startsWith('/api') ? res.status(401).json({ error: 'Your login expired. Reload the page and log in again.' }) : res.redirect('/login');
  const manages = (req, id) => { const g = (req.session.guilds || []).find(x => x.id === id); return !!g && (g.owner || !!(BigInt(g.permissions) & (P.ManageGuild | P.Administrator))); };
  const guildAccess = (req, res, next) => {
    const id = req.params.id;
    if (!/^\d+$/.test(id) || !manages(req, id) || !manager.findGuild(id)) return req.path.startsWith('/api') ? res.status(403).json({ error: 'No access to that server.' }) : res.status(403).send('No access');
    req.g = manager.findGuild(id); next();
  };

  app.get('/', (req, res) => req.session.user ? res.redirect('/dashboard') : res.send(page(client.user.username, `<div class="hero"><h1>${esc(client.user.username)}</h1>
    <p>Moderation, welcome messages, levels, giveaways, tickets and antinuke. Free, with your own colors and footer on every embed.</p><a class="btn" href="/login" onclick="if(window.self!==window.top){window.open(this.href,'_blank','noopener');return false;}">Log in with Discord</a></div>`)));

  app.get('/login', (req, res) => {
    const redirectUri = `${reqBase(req)}/callback`;
    req.session.oauth = crypto.randomBytes(16).toString('hex');
    req.session.oauthRedirect = redirectUri;
    req.session.save(() => res.redirect(`https://discord.com/oauth2/authorize?client_id=${CLIENT_ID}&response_type=code&scope=identify%20guilds&state=${req.session.oauth}&redirect_uri=${encodeURIComponent(redirectUri)}`));
  });
  app.get('/logout', (req, res) => req.session.destroy(() => res.redirect('/')));
  app.get('/callback', async (req, res) => {
    try {
      if (!req.query.code || !req.query.state || req.query.state !== req.session.oauth) return res.status(400).send('Login expired or was cancelled. <a href="/login">Try again</a>');
      const redirectUri = req.session.oauthRedirect || `${reqBase(req)}/callback`;
      delete req.session.oauth; delete req.session.oauthRedirect;
      const t = await (await fetch(`${API}/oauth2/token`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ client_id: CLIENT_ID, client_secret: CLIENT_SECRET, grant_type: 'authorization_code', code: req.query.code, redirect_uri: redirectUri }) })).json();
      if (!t.access_token) throw new Error('no access token');
      const h = { Authorization: `Bearer ${t.access_token}` };
      const user = await (await fetch(`${API}/users/@me`, { headers: h })).json();
      const guilds = await (await fetch(`${API}/users/@me/guilds`, { headers: h })).json();
      if (!user.id || !Array.isArray(guilds)) throw new Error('bad response');
      req.session.user = { id: user.id, username: user.username };
      req.session.guilds = guilds.map(g => ({ id: g.id, name: g.name, owner: !!g.owner, permissions: String(g.permissions || '0') }));
      req.session.save(() => res.redirect('/dashboard'));
    } catch { res.status(500).send('Login failed. Check CLIENT_ID, CLIENT_SECRET and the redirect URL.'); }
  });

  app.get('/dashboard', auth, (req, res) => {
    const rows = req.session.guilds.filter(g => manages(req, g.id)).map(g => manager.findGuild(g.id)
      ? `<div class="row"><span>${esc(g.name)}</span><a class="btn" href="/guild/${g.id}">Manage</a></div>`
      : `<div class="row"><span>${esc(g.name)}</span><a href="https://discord.com/oauth2/authorize?client_id=${CLIENT_ID}&permissions=8&scope=bot%20applications.commands&guild_id=${g.id}" target="_blank" rel="noopener">Add the bot</a></div>`).join('');
    res.send(page('Servers', `<div class="hero"><h1>Your servers</h1><p>Signed in as ${esc(req.session.user.username)}. <a href="/bots">Your bots</a> · <a href="/logout">Log out</a>${req.session.user.id === OWNER_ID ? ' · <a href="/admin">Bot identity</a>' : ''}</p>${rows || '<p>No servers where you can manage settings.</p>'}</div>`));
  });

  app.get('/guild/:id', auth, guildAccess, (req, res) => {
    const g = req.g, s = getGuild(g.id, g.client.user.id);
    const ch = g.channels.cache.filter(c => c.type === C.GuildText).map(c => ({ id: c.id, name: '#' + c.name }));
    const roles = g.roles.cache.filter(r => r.id !== g.id && !r.managed).map(r => ({ id: r.id, name: r.name }));
    const botsHere = manager.botsInGuild(g.id);
    const prefixFields = (botsHere.length ? botsHere : [g.client]).map(bc => {
      const def = getBotPrefix(bc.user.id), override = s.botPrefixes?.[bc.user.id] || '';
      return field(`Command prefix (${esc(bc.user.username)})`, txt(`botPrefixes.${bc.user.id}`, override, `Bot default: ${def}`), `Server override (up to 5 chars). Leave empty to use ${esc(bc.user.username)}'s prefix (${esc(def)}).`);
    }).join('');
    const ytInfo = ytcookies.info(g.id);
    const ytHint = ytInfo.has
      ? `Saved for this server (${ytInfo.meta?.activeCount || 0} active cookies${ytInfo.meta?.youtubeOk === true ? ', verified working' : ytInfo.meta?.youtubeOk === false ? ', failed last check' : ''}). Paste new cookies to replace them.`
      : (ytInfo.hasGlobal ? 'Using global bot-owner cookies by default. Paste cookies here to override for this server.' : 'No cookies saved yet. Add YouTube cookies so full tracks play instead of 30s SoundCloud previews.');
    res.send(page(g.name, `<div class="wrap"><nav><b>${esc(g.name)}</b><a href="#brand">Branding</a><a href="#ai">Auto setup with AI</a><a href="#yt">YouTube cookies</a><a href="#welcome">Welcome</a><a href="#roles">Autoroles</a><a href="#logs">Logging</a><a href="#levels">Levels</a><a href="#star">Starboard</a><a href="#eco">Economy</a><a href="#nuke">Antinuke</a><a href="/dashboard">All servers</a></nav>
<form id="f"><main>
<section id="brand"><h1>Branding</h1><div class="pv"><b>Banned someone</b><br>This is how your embeds look.<small id="pf">${esc(s.footer)}</small></div>
${field('Embed color', `<input type="color" name="color" value="${esc(s.color)}">`)}${field('Embed footer', txt('footer', s.footer, 'Powered by your server'))}
${field('Bot nickname in this server', txt('nick', s.nick))}${prefixFields}</section>
<section id="ai"><h2>Auto setup with AI</h2>
<p style="color:var(--mu)">The AI reads your server name, description, channel and role names (no messages or member data), works out what kind of server it is, and proposes a setup. You review the plan before anything changes. It only adds channels, roles and settings. It never deletes or renames anything.</p>
${field('OpenAI API key', '<input type="password" id="ak" autocomplete="off" placeholder="sk-...">', (ai.info(g.id).has ? 'A key is saved for this server. Paste a new one to replace it. ' : '') + 'Stored encrypted and never shown again. Requests are billed to your OpenAI account.')}
${field('Model', `<input id="am" value="${esc(ai.info(g.id).model)}">`, 'Any chat model your key can use.')}
<button type="button" class="btn" id="aa">Analyze my server</button> <button type="button" class="btn" id="ab" hidden>Apply this setup</button> <button type="button" id="af" style="background:none;border:0;color:var(--mu);cursor:pointer;font:inherit;text-decoration:underline">Remove saved key</button>
<p id="as" style="color:var(--mu)"></p><div id="ap"></div></section>
<section id="yt"><h2>YouTube cookies</h2>
<p style="color:var(--mu)">Gives the music player YouTube cookies so YouTube and Spotify links stream full songs instead of falling back to 30-second previews. Export cookies from a signed-in YouTube tab (using Get cookies.txt LOCALLY or Cookie-Editor) and paste or load the file below.</p>
<label class="f"><span>Cookie file or paste box</span><input type="file" id="ytfile" accept=".txt,.json,text/plain,application/json" style="margin-bottom:8px;padding:6px"><textarea id="ytc" rows="5" autocomplete="off" spellcheck="false" placeholder="Paste Netscape cookies.txt, JSON cookie array, or Cookie header..."></textarea><small id="ythint">${esc(ytHint)} Stored encrypted and never shown back.</small></label>
<button type="button" class="btn" id="yta">Analyze cookies</button> <button type="button" class="btn btn2" id="yts">Save cookies</button> <button type="button" id="ytf" style="background:none;border:0;color:var(--mu);cursor:pointer;font:inherit;text-decoration:underline">Remove saved cookies</button>
<p id="ytmsg" style="color:var(--mu)"></p><div id="ytres"></div></section>
<section id="welcome"><h2>Welcome and leave</h2>${field('Welcome channel', sel('welcome.channel', ch, s.welcome.channel))}
${field('Welcome message', `<textarea name="welcome.message" rows="3">${esc(s.welcome.message)}</textarea>`, 'Variables: {user} {name} {server} {count}')}
${field('Leave channel', sel('leave.channel', ch, s.leave.channel))}${field('Leave message', `<textarea name="leave.message" rows="2">${esc(s.leave.message)}</textarea>`)}</section>
<section id="roles"><h2>Autoroles</h2>${field('Given to every new member', sel('autoroles', roles, s.autoroles, true), 'Hold Ctrl or Cmd to pick several. The bot role must sit above them.')}</section>
<section id="logs"><h2>Logging</h2>${field('Log channel', sel('logChannel', ch, s.logChannel), 'Moderation actions, deleted and edited messages, antinuke alerts.')}</section>
<section id="levels"><h2>Levels</h2>${field('Enable leveling', chk('levels.enabled', s.levels.enabled))}${field('Level-up channel', sel('levels.channel', ch, s.levels.channel), 'Empty = reply in the same channel.')}
${field('Level-up message', txt('levels.message', s.levels.message), 'Variables: {user} {level}')}</section>
<section id="star"><h2>Starboard</h2>${field('Starboard channel', sel('starboard.channel', ch, s.starboard.channel))}${field('Stars needed', `<input type="number" name="starboard.threshold" min="1" max="50" value="${s.starboard.threshold}">`)}</section>
<section id="eco"><h2>Economy</h2>${field('Currency symbol', txt('economy.currency', s.economy.currency, '🪙'))}${field('Daily reward', `<input type="number" name="economy.daily" min="1" max="1000000" value="${s.economy.daily}">`, 'Roles for sale are managed with the shopadd command.')}</section>
<section id="nuke"><h2>Antinuke</h2>${field('Enable antinuke', chk('antinuke.enabled', s.antinuke.enabled), 'Bans anyone who mass bans, kicks, or deletes channels and roles.')}
${field('Actions per minute before a ban', `<input type="number" name="antinuke.limit" min="1" max="50" value="${s.antinuke.limit}">`)}
${field('Whitelisted user IDs', txt('antinuke.whitelist', s.antinuke.whitelist.join(', ')), 'Separate IDs with commas. The server owner is always trusted.')}</section>
</main></form></div>${SAVE_JS('/api/guild/' + g.id)}
<script>const r=document.documentElement.style;document.querySelector('[name=color]').addEventListener('input',e=>r.setProperty('--a',e.target.value));
document.querySelector('[name=footer]').addEventListener('input',e=>document.getElementById('pf').textContent=e.target.value);</script>
<script>(function(){var b='/api/guild/${g.id}/ai/',$=function(i){return document.getElementById(i)};
function post(p,body){return fetch(b+p,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body||{})}).then(function(r){return r.json().catch(function(){return {};}).then(function(j){j.ok=r.ok;return j;});}).catch(function(){return {ok:false,error:'Network error. Try again.'};});}
function list(a){var u=document.createElement('ul');a.forEach(function(t){var l=document.createElement('li');l.textContent=t;u.appendChild(l);});$('ap').replaceChildren(u);}
['ak','am'].forEach(function(i){$(i).onkeydown=function(e){if(e.key==='Enter')e.preventDefault();};});
$('aa').onclick=function(){$('as').textContent='Analyzing your server...';post('plan',{key:$('ak').value,model:$('am').value}).then(function(j){if(!j.ok){$('as').textContent=j.error||'Something went wrong.';return;}list(j.lines);$('ab').hidden=false;$('ak').value='';$('as').textContent='Review the plan, then apply it.';});};
$('ab').onclick=function(){if(!confirm('Apply this setup to your server? It only adds channels, roles and settings.'))return;$('as').textContent='Applying...';post('apply').then(function(j){if(!j.ok){$('as').textContent=j.error||'Something went wrong.';return;}list(j.log.map(function(x){return (x.ok?'Done: ':'Problem: ')+x.text;}));$('ab').hidden=true;$('as').textContent='Finished. Reload this page to see the new settings.';});};
$('af').onclick=function(){post('forget').then(function(){$('as').textContent='Saved key removed.';});};})();</script>
<script>(function(){var b='/api/guild/${g.id}/yt/',$=function(i){return document.getElementById(i)};
function post(p,body){return fetch(b+p,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body||{})}).then(function(r){return r.json().catch(function(){return {};}).then(function(j){j.ok=r.ok;return j;});}).catch(function(){return {ok:false,error:'Network error. Try again.'};});}
function render(j){var box=document.createElement('div');box.className='ytbox '+(j.youtubeOk?'ytok':'ytbad');
var h=document.createElement('b');h.textContent=j.youtubeStatus||'Analysis complete';box.appendChild(h);
var u=document.createElement('ul');u.style.margin='8px 0 0';u.style.paddingLeft='18px';
var rows=['Source: '+(j.source==='saved'?'Saved cookies':'Pasted cookies')+' ('+(j.format||'unknown')+')',
'YouTube/Google cookies: '+j.ytCount+' total, '+j.activeCount+' active, '+j.expiredCount+' expired',
'Auth session cookies found: '+(j.authFound&&j.authFound.length?j.authFound.join(', '):'none'),
'Earliest auth expiry: '+(j.earliestExpiry||'session / none')];
rows.concat(j.warnings||[]).forEach(function(t){var li=document.createElement('li');li.textContent=t;u.appendChild(li);});
box.appendChild(u);$('ytres').replaceChildren(box);}
$('ytfile').onchange=function(e){var f=e.target.files&&e.target.files[0];if(!f)return;var rd=new FileReader();rd.onload=function(){$('ytc').value=String(rd.result||'');$('ytmsg').textContent='Loaded '+f.name+'. Click Analyze cookies or Save cookies.';};rd.readAsText(f);};
$('yta').onclick=function(){$('yta').disabled=true;$('ytmsg').textContent='Analyzing cookies and testing live YouTube playback...';
post('analyze',{cookies:$('ytc').value}).then(function(j){$('yta').disabled=false;if(!j.ok){$('ytmsg').textContent=j.error||'Could not analyze cookies.';$('ytres').replaceChildren();return;}$('ytmsg').textContent='';render(j);});};
$('yts').onclick=function(){$('yts').disabled=true;$('ytmsg').textContent='Saving cookies...';
post('save',{cookies:$('ytc').value}).then(function(j){$('yts').disabled=false;if(!j.ok){$('ytmsg').textContent=j.error||'Could not save cookies.';return;}$('ytc').value='';$('ytfile').value='';$('ytmsg').textContent='Saved encrypted ('+j.meta.activeCount+' active YouTube cookies).';$('ythint').textContent='Saved for this server ('+j.meta.activeCount+' active cookies). Stored encrypted and never shown back.';});};
$('ytf').onclick=function(){post('forget').then(function(j){$('ytmsg').textContent=j.ok?'Saved YouTube cookies removed.':'Could not remove cookies.';$('ytres').replaceChildren();$('ythint').textContent='No server-specific cookies saved. Stored encrypted and never shown back.';});};})();</script>`, s.color));
  });

  app.post('/api/guild/:id', auth, guildAccess, wrap(async (req, res) => {
    const patch = {};
    for (const [path, type] of Object.entries(SCHEMA)) {
      const raw = dig(req.body, path); if (raw === undefined) continue;
      const v = conv(type, raw); if (v !== undefined) put(patch, path, v);
    }
    const d = setGuild(req.g.id, patch);
    if (req.body.botPrefixes && typeof req.body.botPrefixes === 'object') {
      const nextPrefixes = { ...(d.botPrefixes || {}) };
      for (const [bid, val] of Object.entries(req.body.botPrefixes)) {
        if (!/^\d{5,20}$/.test(bid)) continue;
        const p = String(val || '').trim().slice(0, 5);
        if (p) nextPrefixes[bid] = p; else delete nextPrefixes[bid];
      }
      d.botPrefixes = nextPrefixes;
      saveGuild(req.g.id, d);
    }
    let note = '';
    if ('nick' in patch) await req.g.members.me.setNickname(d.nick || null).catch(() => { note = "Saved, but I couldn't change my nickname (I need the Change Nickname permission)."; });
    res.json({ ok: true, note });
  }));

  app.get('/admin', auth, (req, res) => {
    if (req.session.user.id !== OWNER_ID) return res.status(403).send('Owner only');
    const b = getGuild('__global').brand || {}, def = process.env.DEFAULT_PREFIX || ',', ytInfo = ytcookies.info('__global');
    const ytHint = ytInfo.has ? `Global cookies saved (${ytInfo.meta?.activeCount || 0} active${ytInfo.meta?.youtubeOk === true ? ', verified working' : ytInfo.meta?.youtubeOk === false ? ', failed last check' : ''}).` : 'No global cookies saved yet.';
    res.send(page('Bot identity', `<div class="hero" style="margin:6vh auto 110px"><h1>Bot identity</h1><p>Applies to the main bot everywhere. Discord rate-limits name changes.</p><form id="f">
${field('Bot name', txt('name', b.name || client.user.username))}${field('Command prefix', txt('prefix', b.prefix || '', def), `Up to 5 characters. Leave empty for default (${esc(def)}).`)}${field('Avatar image URL', txt('avatar', b.avatar || '', 'https://...'))}${field('Status text', txt('status', b.status || '', 'Playing ,help'))}</form>
<section style="margin-top:24px"><h2>Global YouTube cookies</h2><p style="color:var(--mu)">Used by all bots and servers that do not set their own cookies.</p>
<label class="f"><span>Cookie file or paste box</span><input type="file" id="ytfile" accept=".txt,.json,text/plain,application/json" style="margin-bottom:8px;padding:6px"><textarea id="ytc" rows="5" autocomplete="off" spellcheck="false" placeholder="Paste Netscape cookies.txt, JSON cookie array, or Cookie header..."></textarea><small id="ythint">${esc(ytHint)} Stored encrypted and never shown back.</small></label>
<button type="button" class="btn" id="yta">Analyze cookies</button> <button type="button" class="btn btn2" id="yts">Save cookies</button> <button type="button" id="ytf" style="background:none;border:0;color:var(--mu);cursor:pointer;font:inherit;text-decoration:underline">Remove saved cookies</button>
<p id="ytmsg" style="color:var(--mu)"></p><div id="ytres"></div></section>
<a href="/dashboard">Back</a></div>${SAVE_JS('/api/admin')}<script>(function(){var b='/api/admin/yt/',$=function(i){return document.getElementById(i)};
function post(p,body){return fetch(b+p,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body||{})}).then(function(r){return r.json().catch(function(){return {};}).then(function(j){j.ok=r.ok;return j;});}).catch(function(){return {ok:false,error:'Network error. Try again.'};});}
function render(j){var box=document.createElement('div');box.className='ytbox '+(j.youtubeOk?'ytok':'ytbad');
var h=document.createElement('b');h.textContent=j.youtubeStatus||'Analysis complete';box.appendChild(h);
var u=document.createElement('ul');u.style.margin='8px 0 0';u.style.paddingLeft='18px';
['Source: '+(j.source==='saved'?'Saved cookies':'Pasted cookies')+' ('+(j.format||'unknown')+')',
'YouTube/Google cookies: '+j.ytCount+' total, '+j.activeCount+' active, '+j.expiredCount+' expired',
'Auth session cookies found: '+(j.authFound&&j.authFound.length?j.authFound.join(', '):'none'),
'Earliest auth expiry: '+(j.earliestExpiry||'session / none')].concat(j.warnings||[]).forEach(function(t){var li=document.createElement('li');li.textContent=t;u.appendChild(li);});
box.appendChild(u);$('ytres').replaceChildren(box);}
$('ytfile').onchange=function(e){var f=e.target.files&&e.target.files[0];if(!f)return;var rd=new FileReader();rd.onload=function(){$('ytc').value=String(rd.result||'');$('ytmsg').textContent='Loaded '+f.name+'. Click Analyze cookies or Save cookies.';};rd.readAsText(f);};
$('yta').onclick=function(){$('yta').disabled=true;$('ytmsg').textContent='Analyzing cookies and testing live YouTube playback...';
post('analyze',{cookies:$('ytc').value}).then(function(j){$('yta').disabled=false;if(!j.ok){$('ytmsg').textContent=j.error||'Could not analyze cookies.';$('ytres').replaceChildren();return;}$('ytmsg').textContent='';render(j);});};
$('yts').onclick=function(){$('yts').disabled=true;$('ytmsg').textContent='Saving cookies...';
post('save',{cookies:$('ytc').value}).then(function(j){$('yts').disabled=false;if(!j.ok){$('ytmsg').textContent=j.error||'Could not save cookies.';return;}$('ytc').value='';$('ytfile').value='';$('ytmsg').textContent='Saved global cookies encrypted ('+j.meta.activeCount+' active).';$('ythint').textContent='Global cookies saved ('+j.meta.activeCount+' active). Stored encrypted and never shown back.';});};
$('ytf').onclick=function(){post('forget').then(function(j){$('ytmsg').textContent=j.ok?'Global YouTube cookies removed.':'Could not remove cookies.';$('ytres').replaceChildren();$('ythint').textContent='No global cookies saved yet.';});};})();</script>`));
  });
  app.post('/api/admin', auth, wrap(async (req, res) => {
    if (req.session.user.id !== OWNER_ID) return res.status(403).json({ error: 'Owner only.' });
    const old = getGuild('__global').brand || {}, notes = [];
    const name = String(req.body.name || '').trim().slice(0, 32), status = String(req.body.status || '').trim().slice(0, 128);
    const prefix = String(req.body.prefix || '').trim().slice(0, 5);
    let avatar = String(req.body.avatar || '').trim().slice(0, 500);
    if (name && name !== client.user.username) await client.user.setUsername(name).catch(e => notes.push(`Name not changed: ${e.message}`));
    if (avatar && avatar !== old.avatar) {
      try { await client.user.setAvatar(await safe.image(avatar)); } catch (e) { notes.push(`Avatar not changed: ${e.message}`); avatar = old.avatar || ''; }
    }
    setGuild('__global', { brand: { name, avatar, status, prefix } });
    applyBrand(client); res.json({ ok: true, note: notes.join(' ') });
  }));

  // ---- White-label bots: users connect their own bot token with their own branding ----
  const attempts = new Map();
  const throttle = u => { const a = (attempts.get(u) || []).filter(t => Date.now() - t < 6e5); a.push(Date.now()); attempts.set(u, a); return a.length <= 6; };
  const brandOf = b => ({ name: String(b.name || '').trim().slice(0, 32), avatar: String(b.avatar || '').trim().slice(0, 500), status: String(b.status || '').trim().slice(0, 128), prefix: String(b.prefix || '').trim().slice(0, 5) });

  app.get('/bots', auth, (req, res) => {
    const u = req.session.user.id, mine = manager.list(u), def = process.env.DEFAULT_PREFIX || ',';
    const cards = mine.map(b => `<section><h2>${esc(b.name)} <small style="color:var(--mu)">${b.online ? 'online' : 'offline' + (b.error ? ': ' + esc(b.error) : '')}</small></h2>
<form data-url="/api/bots/${b.id}">${field('Name', txt('name', b.name))}${field('Command prefix', txt('prefix', b.prefix || '', def), `Up to 5 characters. Leave empty for default (${esc(def)}).`)}${field('Avatar image URL', txt('avatar', b.avatar, 'https://...'))}${field('Status text', txt('status', b.status))}
<button class="btn">Save changes</button> <button type="button" class="btn" style="background:#3a2024;color:#f2c4c4" data-del="${b.id}">Remove bot</button> <span class="msg"></span></form>
<p><a href="${manager.invite(b.id)}" target="_blank" rel="noopener">Invite this bot to a server</a></p></section>`).join('');
    const add = manager.canAdd(u) ? `<section><h2>Add your own bot</h2>
<p style="color:var(--mu)">Create an application at discord.com/developers, add a Bot, turn on <b>Server Members Intent</b> and <b>Message Content Intent</b>, then paste its token. Only add bots you own.</p>
<form data-url="/api/bots" data-reload="1">${field('Bot token', '<input type="password" name="token" autocomplete="off" required>', 'Stored encrypted. Only you can use it, and it is never shown again.')}
${field('Bot name', txt('name', ''))}${field('Command prefix', txt('prefix', '', def), `Up to 5 characters (optional, defaults to ${esc(def)}).`)}${field('Avatar image URL', txt('avatar', '', 'https://...'))}${field('Status text', txt('status', '', 'Playing ,help'))}
<button class="btn">Connect bot</button> <span class="msg"></span></form></section>` : `<section><p>You can't add more bots right now (limit reached or signups are closed).</p></section>`;
    res.send(page('Your bots', `<div class="hero" style="max-width:640px"><h1>Your bots</h1><p>Run this bot under your own name and avatar. <a href="/dashboard">Back to servers</a></p>${cards}${add}</div><script>
async function send(url,body){try{const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const j=await r.json().catch(()=>({}));return{...j,ok:r.ok};}catch(_){return{ok:false,error:'Network error. Try again.'};}}
document.querySelectorAll('form[data-url]').forEach(f=>f.addEventListener('submit',async e=>{e.preventDefault();const o=f.querySelector('.msg');o.textContent='Working...';
const j=await send(f.dataset.url,Object.fromEntries(new FormData(f)));o.textContent=j.ok?('Done'+(j.note?'. '+j.note:'')):(j.error||'Something went wrong');if(j.ok&&f.dataset.reload&&!j.note)location.reload();}));
document.querySelectorAll('button[data-del]').forEach(x=>x.addEventListener('click',async()=>{if(!confirm('Remove this bot? Its token is deleted.'))return;await send('/api/bots/'+x.dataset.del+'/delete',{});location.reload();}));
</script>`));
  });
  app.post('/api/bots', auth, async (req, res) => {
    const u = req.session.user.id;
    if (!throttle(u)) return res.status(429).json({ error: 'Too many attempts. Try again in a few minutes.' });
    try { const r = await manager.add(u, String(req.body.token || '').trim(), brandOf(req.body)); attempts.get(u)?.pop(); res.json({ ok: true, note: r.notes.join(' ') }); }
    catch (e) { res.status(400).json({ error: e.message }); }
  });
  app.post('/api/bots/:id', auth, async (req, res) => {
    try { const r = await manager.update(req.session.user.id, req.params.id, brandOf(req.body)); res.json({ ok: true, note: r.notes.join(' ') }); }
    catch (e) { res.status(400).json({ error: e.message }); }
  });
  app.post('/api/bots/:id/delete', auth, (req, res) => {
    try { manager.remove(req.session.user.id, req.params.id); res.json({ ok: true }); }
    catch (e) { res.status(400).json({ error: e.message }); }
  });


  // ---- Auto setup with AI (the server's own OpenAI key; plan is previewed, then applied) ----
  const aiRate = new Map();
  app.post('/api/guild/:id/ai/plan', auth, guildAccess, async (req, res) => {
    const a = (aiRate.get(req.g.id) || []).filter(t => Date.now() - t < 36e5);
    if (a.length >= 6) return res.status(429).json({ error: 'Too many analyses. Try again in an hour.' });
    try {
      const given = String(req.body.key || '').trim(), stored = ai.getKey(req.g.id);
      const key = given || stored?.key, model = String(req.body.model || '').trim() || stored?.model || ai.DEFAULT_MODEL;
      if (!key) return res.status(400).json({ error: 'Paste your OpenAI API key first.' });
      if (given && !ai.validKey(given)) return res.status(400).json({ error: 'That does not look like an OpenAI API key (it starts with sk-).' });
      a.push(Date.now()); aiRate.set(req.g.id, a);
      const plan = await ai.plan(req.g, key, model);
      ai.saveKey(req.g.id, given, model);
      req.session.aiPlan = { g: req.g.id, plan, at: Date.now() };
      res.json({ lines: ai.describe(plan) });
    } catch (e) { res.status(400).json({ error: e.message }); }
  });
  app.post('/api/guild/:id/ai/apply', auth, guildAccess, async (req, res) => {
    const p = req.session.aiPlan;
    if (!p || p.g !== req.g.id || Date.now() - p.at > 36e5) return res.status(400).json({ error: 'Analyze the server first.' });
    try { const log = await ai.apply(req.g, p.plan); delete req.session.aiPlan; res.json({ log }); }
    catch (e) { res.status(400).json({ error: e.message }); }
  });
  app.post('/api/guild/:id/ai/forget', auth, guildAccess, (req, res) => { ai.forget(req.g.id); res.json({ ok: true }); });

  // ---- YouTube cookies (encrypted per server or globally, with live yt-dlp analyzer) ----
  const ytRate = new Map();
  const ytThrottle = k => { const a = (ytRate.get(k) || []).filter(t => Date.now() - t < 6e5); if (a.length >= 10) return false; a.push(Date.now()); ytRate.set(k, a); return true; };
  app.post('/api/guild/:id/yt/analyze', auth, guildAccess, wrap(async (req, res) => {
    if (!ytThrottle(req.g.id)) return res.status(429).json({ error: 'Too many cookie checks. Try again in a few minutes.' });
    try {
      const r = await ytcookies.analyzeCookies(req.g.id, req.body?.cookies);
      if (r.youtubeOk && r.source === 'saved') music.clearYtBlock(req.g.id);
      res.json(r);
    } catch (e) { res.status(400).json({ error: e.message }); }
  }));
  app.post('/api/guild/:id/yt/save', auth, guildAccess, (req, res) => {
    try {
      const meta = ytcookies.saveCookies(req.g.id, req.body?.cookies);
      music.clearYtBlock(req.g.id);
      res.json({ ok: true, meta });
    } catch (e) { res.status(400).json({ error: e.message }); }
  });
  app.post('/api/guild/:id/yt/forget', auth, guildAccess, (req, res) => { ytcookies.forget(req.g.id); res.json({ ok: true }); });

  app.post('/api/admin/yt/analyze', auth, wrap(async (req, res) => {
    if (req.session.user.id !== OWNER_ID) return res.status(403).json({ error: 'Owner only.' });
    if (!ytThrottle('__global')) return res.status(429).json({ error: 'Too many cookie checks. Try again in a few minutes.' });
    try {
      const r = await ytcookies.analyzeCookies('__global', req.body?.cookies);
      if (r.youtubeOk && r.source === 'saved') music.clearYtBlock();
      res.json(r);
    } catch (e) { res.status(400).json({ error: e.message }); }
  }));
  app.post('/api/admin/yt/save', auth, (req, res) => {
    if (req.session.user.id !== OWNER_ID) return res.status(403).json({ error: 'Owner only.' });
    try {
      const meta = ytcookies.saveCookies('__global', req.body?.cookies);
      music.clearYtBlock();
      res.json({ ok: true, meta });
    } catch (e) { res.status(400).json({ error: e.message }); }
  });
  app.post('/api/admin/yt/forget', auth, (req, res) => {
    if (req.session.user.id !== OWNER_ID) return res.status(403).json({ error: 'Owner only.' });
    ytcookies.forget('__global'); res.json({ ok: true });
  });

  app.use((err, req, res, next) => {
    console.error('[dashboard]', err?.message || err);
    if (res.headersSent) return next(err);
    return req.path.startsWith('/api') ? res.status(500).json({ error: 'Something went wrong. Try again.' }) : res.status(500).send('Something went wrong.');
  });
  const server = app.listen(PORT || 3000, () => console.log(`Dashboard running at ${DASHBOARD_URL}`));
  server.on('error', e => console.error('Dashboard could not start:', e.code === 'EADDRINUSE' ? `port ${PORT || 3000} is already in use` : e.message));
};
