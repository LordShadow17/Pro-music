const { Events } = require('discord.js');
const { db } = require('./db');
const { createClient } = require('./bot');
const { applyBrand } = require('./util');
const { enc, dec } = require('./secret');
const safe = require('./safenet');

const bots = new Map();   // bot user id -> { client, owner }
const errors = new Map(); // bot user id -> last startup error
let main = null;

async function launch(token) {
  const client = createClient();
  try {
    await new Promise((res, rej) => {
      const t = setTimeout(() => rej(new Error('Timed out connecting to Discord.')), 30000);
      client.once(Events.ClientReady, () => { clearTimeout(t); res(); });
      client.login(token).catch(e => { clearTimeout(t); rej(e); });
    });
  } catch (e) {
    client.destroy();
    if (/intent/i.test(e.message)) throw new Error('Enable "Server Members Intent" and "Message Content Intent" in your bot settings at discord.com/developers, then try again.');
    if (/token/i.test(e.message)) throw new Error('Discord rejected that token.');
    throw e;
  }
  return client;
}
// Applies name, avatar and status. Returns a list of things that could not be applied (Discord rate-limits name and avatar changes).
async function brandIt(client, b, img, oldAvatar) {
  const notes = [];
  if (b.name && b.name !== client.user.username) await client.user.setUsername(b.name.slice(0, 32)).catch(e => notes.push(`Name not changed: ${e.message}`));
  if (img && b.avatar !== oldAvatar) await client.user.setAvatar(img).catch(e => notes.push(`Avatar not changed: ${e.message}`));
  applyBrand(client, b);
  return notes;
}

const limit = owner => owner === process.env.OWNER_ID ? Infinity : (+process.env.MAX_BOTS_PER_USER || 2);
const count = owner => db.prepare('SELECT COUNT(*) n FROM custombots WHERE owner=?').get(owner).n;
const canAdd = owner => (process.env.PUBLIC_BOT_SIGNUPS !== 'false' || owner === process.env.OWNER_ID) && count(owner) < limit(owner);

async function add(owner, token, brand) {
  if (!/^[\w-]{20,}\.[\w-]{5,}\.[\w-]{20,}$/.test(token)) throw new Error('That does not look like a bot token.');
  if (!canAdd(owner)) throw new Error('You have reached the bot limit, or signups are closed.');
  const img = brand.avatar ? await safe.image(brand.avatar) : null; // validate the avatar before connecting anything
  const client = await launch(token), id = client.user.id;
  if ((main && id === main.user.id) || bots.has(id)) { client.destroy(); throw new Error('That bot is already connected.'); }
  const b = { name: brand.name || client.user.username, avatar: brand.avatar || '', status: brand.status || '', prefix: String(brand.prefix || '').trim().slice(0, 5) };
  try { db.prepare('INSERT INTO custombots(id,owner,token,name,avatar,status,created,prefix) VALUES(?,?,?,?,?,?,?,?)').run(id, owner, enc(token), b.name, b.avatar, b.status, Date.now(), b.prefix); }
  catch (e) { client.destroy(); throw new Error('That bot is already saved.'); }
  bots.set(id, { client, owner });
  return { id, notes: await brandIt(client, b, img, '') };
}
async function update(owner, id, b) {
  const row = db.prepare('SELECT * FROM custombots WHERE id=? AND owner=?').get(id, owner);
  if (!row) throw new Error('Bot not found.');
  const c = { name: b.name || row.name, avatar: b.avatar || '', status: b.status || '', prefix: b.prefix !== undefined ? String(b.prefix || '').trim().slice(0, 5) : (row.prefix || '') };
  const img = c.avatar && c.avatar !== row.avatar ? await safe.image(c.avatar) : null;
  const client = bots.get(id)?.client;
  const notes = client ? await brandIt(client, c, img, row.avatar) : [];
  if (notes.some(n => n.startsWith('Avatar'))) c.avatar = row.avatar; // keep showing what is really applied
  db.prepare('UPDATE custombots SET name=?,avatar=?,status=?,prefix=? WHERE id=?').run(c.name, c.avatar, c.status, c.prefix, id);
  return { notes };
}
function remove(owner, id) {
  const row = db.prepare('SELECT id FROM custombots WHERE id=? AND owner=?').get(id, owner);
  if (!row) throw new Error('Bot not found.');
  bots.get(id)?.client.destroy(); bots.delete(id); errors.delete(id);
  db.prepare('DELETE FROM custombots WHERE id=?').run(id);
}
async function loadAll() {
  for (const r of db.prepare('SELECT * FROM custombots').all()) {
    try {
      let token; try { token = dec(r.token); } catch { throw new Error('Could not decrypt the saved token. Was TOKEN_KEY or the key file changed? Remove the bot and add it again.'); }
      const client = await launch(token);
      bots.set(r.id, { client, owner: r.owner }); applyBrand(client, r); require('./giveaway').sweep(client);
    } catch (e) { errors.set(r.id, e.message); console.error('custom bot', r.id, 'failed:', e.message); }
  }
}
const list = owner => db.prepare('SELECT id,name,avatar,status,prefix FROM custombots WHERE owner=? ORDER BY created').all(owner).map(r => ({ ...r, online: bots.has(r.id), error: errors.get(r.id) }));
const findGuild = id => main.guilds.cache.get(id) || [...bots.values()].map(b => b.client.guilds.cache.get(id)).find(Boolean);
const botsInGuild = id => {
  const res = [];
  if (main?.guilds.cache.has(id)) res.push(main);
  for (const b of bots.values()) if (b.client.guilds.cache.has(id)) res.push(b.client);
  return res;
};
const invite = id => `https://discord.com/oauth2/authorize?client_id=${id}&permissions=8&scope=bot%20applications.commands`;
module.exports = { setMain: c => { main = c; }, add, update, remove, loadAll, list, findGuild, botsInGuild, invite, canAdd };
