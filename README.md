# FreeBleed

A free, self-hosted multipurpose Discord bot with a web dashboard and per-server branding (embed color, footer, bot nickname). The owner can also change the bot's name, avatar and status.

## Setup
1. Create an app at https://discord.com/developers/applications and add a Bot.
2. Bot tab: enable **Server Members Intent** and **Message Content Intent**.
3. OAuth2 tab: copy the Client ID and Secret, and add this redirect: `http://localhost:3000/callback` (use your real URL when hosting).
4. Copy `.env.example` to `.env` and fill it in.
5. Install Node.js 22.12 or newer, then run:
   ```
   npm install
   npm start
   ```
6. Open the dashboard URL, log in, and add the bot to your server. The default prefix is `,` (`,help` lists commands).

## Add your own commands
Drop a file in `src/commands/` that exports an array of `{ name, aliases, desc, usage, perm, run(msg, args, { client, s }) }`. It loads automatically and shows in `help`.

## Included
- Moderation: ban, unban, kick, timeout, untimeout, warn, warnings, clearwarns, purge, lock, unlock, slowmode, nuke, role, nick
- Utility: help, ping, avatar, banner, userinfo, serverinfo, membercount, snipe, afk, remind
- Fun: 8ball, coinflip, roll, choose, ship, rate
- Config: prefix, welcome, leave, autorole, logs, color, footer, botnick, levels, starboard, autoresponder, antinuke
- Economy: balance, daily, work, deposit, withdraw, pay, gamble, slots, richest, shop, buy, shopadd, shopremove, addmoney
- Music: play, skip, stop, pause, resume, queue, nowplaying, volume, loop, shuffle, disconnect
- Custom commands: `cc add name | response`. Reaction roles: `rr add <messageId> <emoji> @role`
- Levels: rank, leaderboard. Giveaways: gstart, gend. Tickets: ticket setup
- Dashboard: Discord login, per-server settings with a live branding preview, owner-only bot identity page

## Auto setup with AI
In a server's dashboard page, open **Auto setup with AI**, paste an OpenAI API key (billed to that key's owner) and press Analyze. The AI sees only the server name, description, and channel and role names, then proposes a setup (roles, categories and channels, welcome and log channels, rules, ticket panel, levels, antinuke, economy and branding). You review the plan, then apply it. It only adds things: nothing is deleted or renamed, existing settings are kept, new roles have no permissions, and the log channel is created private. The key is stored encrypted with `TOKEN_KEY`. The bot needs Manage Channels and Manage Roles.

## White-label bots
Users open the dashboard, go to **Your bots**, and paste their own bot token plus a name, avatar and status. The token is encrypted in `data.db` with `TOKEN_KEY` (set it once and never change it) and is only usable by the account that added it. Each bot runs with all the same commands.
- `PUBLIC_BOT_SIGNUPS=false` limits this to `OWNER_ID`. `MAX_BOTS_PER_USER` sets the per-user cap (default 2).
- Settings are stored per server, so do not put the main bot and a white-label bot in the same server. Use one or the other.

## Music
`,play <anything>` accepts:
- a **song name** (searches YouTube)
- a **YouTube** link: watch, youtu.be, shorts, music.youtube.com, or a playlist link (first 50 videos)
- a **Spotify** track, album or playlist link (first 50 tracks). No Spotify login or API key is needed: each track is looked up on YouTube when it is about to play
- a **direct audio URL** (`https://.../song.mp3`)

Other commands: skip, stop, pause, resume, queue, nowplaying, volume, loop, shuffle, disconnect. The bot needs Connect and Speak in the voice channel.

**Strongly recommended: install [yt-dlp](https://github.com/yt-dlp/yt-dlp) on the machine that runs the bot** (`pip install -U yt-dlp`, or your package manager) and keep it updated. When it is installed the bot uses it automatically for YouTube, which keeps working when YouTube changes. Without it the bot falls back to `play-dl`, which breaks from time to time (fix: `npm update play-dl`). Spotify reading depends on the format of Spotify's public embed page, so it can break if Spotify changes it; private and Spotify-made playlists may not load.

## Hosting note
Run it on any always-on machine or VPS (or a free host that supports Node). Keep `.env`, `data.db` and `.freebleed-key` private and backed up together (the key decrypts saved bot tokens and OpenAI keys). Without `better-sqlite3` the bot uses Node's built-in SQLite automatically.
