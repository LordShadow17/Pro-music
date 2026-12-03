require('dotenv').config();
if (!process.env.TOKEN) { console.error('Missing TOKEN. Copy .env.example to .env and fill it in.'); process.exit(1); }
const { Events } = require('discord.js');
const { createClient } = require('./bot');
const manager = require('./botmanager');
const { applyBrand } = require('./util');
// A failed send (for example missing permissions) must never take the whole bot down.
process.on('unhandledRejection', e => console.error('Unhandled rejection:', e?.message || e));
const client = createClient();
manager.setMain(client);
client.once(Events.ClientReady, async () => {
  console.log(`Logged in as ${client.user.tag} with ${new Set(client.commands.values()).size} commands`);
  applyBrand(client);
  require('./giveaway').sweep(client, true);
  require('../dashboard/server')(client, manager);
  await manager.loadAll();
});
client.login(process.env.TOKEN).catch(e => { console.error('Login failed:', e.message); process.exit(1); });
