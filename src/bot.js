const { Client, Events, GatewayIntentBits: I, Partials } = require('discord.js');
const fs = require('fs'), path = require('path');
let commands = null;
function loadCommands() {
  if (commands) return commands;
  commands = new Map();
  for (const f of fs.readdirSync(path.join(__dirname, 'commands'))) {
    for (const c of require('./commands/' + f)) {
      c.category = f.replace('.js', '');
      commands.set(c.name, c);
      for (const a of c.aliases || []) commands.set(a, c);
    }
  }
  return commands;
}
// One Discord client per bot token (the main bot and every white-label bot use this).
function createClient() {
  const client = new Client({
    intents: [I.Guilds, I.GuildMembers, I.GuildMessages, I.MessageContent, I.GuildMessageReactions, I.GuildModeration, I.GuildVoiceStates],
    partials: [Partials.Message, Partials.Channel, Partials.Reaction]
  });
  client.on('error', e => console.error('Discord client error:', e.message));
  client.commands = loadCommands(); client.snipes = new Map(); client.afk = new Map();
  require('./events')(client);
  require('./extras')(client);
  client.once(Events.ClientReady, () => require('./music').restore(client));
  return client;
}
module.exports = { createClient };
