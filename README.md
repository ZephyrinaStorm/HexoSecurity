# Hexo Security 1.1.1

A standalone, guild-installed Discord moderation/security bot with a six-page website. Original teal Hexo Security logo included. **Release candidate:** tested locally, not authenticated against a live Discord application. Do not promise complete raid prevention or public-production readiness.

## Quick start (Node.js 22+)

1. Create a separate Hexo Security application at https://discord.com/developers/applications. Add a bot and upload `public/logo.png` as the application/bot profile icon.
2. On the Bot page, enable **Server Members Intent** (join alerts) and **Message Content Intent** (link and blocked-phrase checks) if authorized for your application. If an intent is unavailable, set its matching environment flag to false. No presence intent is required.
3. In Installation, use Guild Install and the `bot` and `applications.commands` scopes. The generated invite requests individual permissions for moderation and channel management, not Administrator. Give the bot a role above members it is authorized to moderate. Keep Discord's native safety tools enabled.
4. Copy `.env.example` to `.env` and set `DISCORD_TOKEN`, `CLIENT_ID` and the host-provided `PORT`. Optionally set a private persistent `DATA_DIR`, `SUPPORT_URL`, `BOT_INVITE_URL`, `GITHUB_URL` and `DEVELOPMENT_URL`. **Never put tokens in GitHub or website JavaScript.**
5. Run these commands separately:
   ```sh
   npm ci
   npm test
    npm start
   ```
6. Install using the generated invite button once CLIENT_ID is configured, or use the Developer Portal installation link. Website listens on `0.0.0.0:3000` by default. `/healthz` reports website health separately from Discord state.
7. In a test server, try `/help`, `/ping`, `/securitycheck`, `/logchannel`, `/logtest`. Configure rules in **alert** mode and only activate them with `/protection enabled:true` after reviewing expected results.

## Features and safeguards

80 global slash commands: Anti-Commands 30, Moderation 15, Utility 10, Info 5, Case Management 10, Warnings 10. The Anti-Commands category includes the existing protection settings, logs and exemptions plus five new rule controls. All have handler code. See the website Bot Info page for descriptions and options. All command replies are private to the command invoker by default. Case logs are delivered only to a configured channel. Permission, hierarchy and capability checks run before manual actions. Automatic rules exempt staff, trusted roles, ignored channels and bots; they never auto-ban or auto-kick. The timeout mode attempts message deletion and a five-minute timeout, subject to Discord permissions and rate limits. Raid/new-account/bot-join alerts are independent and alert-only. Duplicate detection uses a short-lived in-memory hash of normalized text, not persistent message content. Attachment rules detect attachments in general and do not inspect or classify their contents. Uppercase detection applies only to cased letters, and newline detection uses a configurable line limit. Content matching is basic literal phrase and link detection, not a comprehensive anti-phishing or anti-raid platform. Message edit checks cover events the client receives. Some actions may be rate-limited or fail due to Discord permissions/outages; review cases and real server behavior. A channel lock only denies @everyone Send Messages: role/member overwrites and administrator privileges may bypass it. Backup values allow /unlock to restore the previous override, while ignoring conflicting manual changes.

## Storage and scaling

Uses a single-process, atomic local JSON store; Node.js writes `DATA_DIR/security.json`. Retain and backup the data directory on Bot-Hosting.net. Keep only one bot process connected to the data directory. Cases expire after a configurable 1–90 days (default 30) and are capped at 1,000 per server; configuration and lock backups persist. Cases contain IDs, type, timing, manual reason and action outcome; automatic matches store rule labels instead of raw message content. Discord log posts and hosting backups are separate from local deletion. Raid and spam windows and command cooldowns are bounded, in memory, and reset when the process restarts. Cases/alert posts can be throttled during floods, so the log is not a complete audit trail. For large deployments, migrate to shared durable storage and coordinated sharding. Review actual retention, privacy/terms and Discord privileged intent requirements before launch.


## Global slash commands

All commands are registered at **application/global scope**. No GUILD_ID is required for normal operation. These commands are usable in Discord servers where the bot is installed (subject to server permissions); direct messages remain disabled because the handlers require a server.

The bot syncs the global command catalog automatically when Discord reports the client ready, whether the startup command is `npm start` or `node index.js`. It checks whether the catalog matches before writing. You can also force registration with `npm run register:global`. Registration replaces this application's global command list only; use separate bot tokens/applications for Main, Music and Security. Discord may take time to display updated slash commands.

Old server-specific commands can shadow global commands. After global registration succeeds, remove historical commands from **each old test server** with:
```sh
npm run clear:guild -- YOUR_OLD_SERVER_ID
```
This explicitly deletes only this application's old guild commands for that server, not global commands, settings or messages. You can also use the old GUILD_ID variable as a cleanup-only fallback. There is no guild registration mode. Never put credentials in the repository.

## Website

Express serves the website from `public/` alongside the Discord bot. The six pages work as static pages too; live status and runtime invitation data require the running Node service. The public API returns only non-secret app information and the command directory. Website links are configurable using environment variables; for static hosting use `public/site-config.js` (public links only). If changing the registry, regenerate the directory with `node scripts/build-site.js`. The legal pages are drafts to review.

## Test status

`npm test` checks command registry, rule evaluation, cooldowns, persistent guild isolation, retention, mocked Discord moderation events, local HTTP routes and command search. Test real Discord registration, permissions, message events, lock restoration and moderation in a private test guild before promoting the bot. No bot token or actual Discord API session is included. Dependency lockfile included.

## Updating from 1.0
The existing 45 commands remain; their categories were reorganized and 35 handlers added. Back up DATA_DIR, retain .env and data/security.json, install dependencies, and run npm run register:global. If the bot is already installed grant **Manage Nicknames** for /nickname and /resetnickname and **Attach Files** for private case exports. No Administrator permission is required. Warning records still use the same shared case number sequence. The Case Management category now excludes warnings: /clearcases preserves them, and /clearwarnings or /warningremove handles warning deletion. Existing cases without a status are considered open. /caseclose and /casereopen only mark the local review status; they never reverse Discord actions. Exports are private to authorized server managers and may contain confidential moderator data. Keep exported files private. Case notes are capped at ten per case. /warningedit replaces the retained reason and stores editor ID/time; it does not change previous Discord logs. New protection rules are disabled by default. Utility commands show public account data or data the invoking user is authorized to view.
