# GitHub and Bot-Hosting.net

## GitHub

Make a new repository named Hexo-Security (or another name you choose). Extract the ZIP. Upload the **contents**, not a nested ZIP, so package.json and index.js are at the repository root. Keep the .gitignore and package-lock.json. Do not upload .env, node_modules, data or Discord tokens. GitHub is source hosting; the running bot needs a Node service.

## Bot-Hosting.net

Create a separate Node.js 22+ service for Hexo Security. Connect the GitHub repository or upload its extracted contents. Ensure the working directory contains package.json. Use the PORT supplied by the host for its public HTTP route. Store credentials in hosting environment variables or an uncommitted .env.
- Install command: npm ci
- Startup command: npm start (or node index.js)
- Global commands sync automatically on startup. To force a refresh: npm run register:global
- Do not combine npm commands with spaces. Run separately or join with && in a shell.

Keep DATA_DIR on persistent writable storage and back it up before redeploys. Single process only. If the host offers a public HTTPS URL, configure it as the website URL in the Discord Developer Portal. Add TOS and Privacy Policy URLs there after reviewing the draft pages. Keep a separate service and token from Hexo Bot and Hexo Music. If your application is not allowed to use privileged intents, disable the corresponding flags and features.

## Add links

In your hosting environment:
- CLIENT_ID = application ID (public)
- BOT_INVITE_URL = official Discord OAuth2 bot link (optional; otherwise generated)
- SUPPORT_URL = https://discord.gg/u8djrkuZja
- GITHUB_URL = your repository URL
- DEVELOPMENT_URL = your Hexo Development website URL

The Add bot button becomes available once CLIENT_ID is set. The website polls status on page load. If hosting only the static website on GitHub Pages, set the public URLs in public/site-config.js, and publish the public folder with a GitHub Pages workflow or copy its contents into a separate static repository. Keep the running bot on Bot-Hosting.net.

## Opt-in protection checklist

- /securitycheck; /logchannel channel:your-private-mod-log; /logtest.
- /spamfilter mode:alert count:6; /mentionfilter mode:alert limit:5.
- /invitefilter mode:alert (requires content intent); /protection enabled:true.
- /raidmode enabled:true and /raidsettings joins:8 seconds:30 (requires member intent).
- /agegate days:3 alerts on newer accounts, no automatic penalties.
- Add trusted roles and exempt channels as appropriate.
- Try moderation commands on authorized test accounts and test /lock and /unlock in an unused test channel.
- Only move rules to delete or timeout after monitoring false positives. Disable message protection with /protection enabled:false and raid alerts with /raidmode enabled:false.

## V1.1 upgrade
Keep .env and persistent data, then run npm ci and npm run register:global before npm start. If using an existing installation, add Manage Nicknames and Attach Files permissions for the new moderation and export commands. The six website pages and command directory update with the new public folder.
