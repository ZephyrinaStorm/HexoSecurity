import 'dotenv/config';
import {REST, Routes} from 'discord.js';
import {registration} from './src/commands.js';

const {DISCORD_TOKEN, CLIENT_ID, GUILD_ID} = process.env;
const args = process.argv.slice(2);
const snowflake = value => /^\d{17,20}$/.test(value || '');
try {
  if (args.length && (args[0] !== '--clear-guild' || args.length > 2)) {
    throw Error('Unknown registration flag. Only global registration and legacy guild cleanup are supported.');
  }
  if (!DISCORD_TOKEN || !snowflake(CLIENT_ID)) throw Error('Set DISCORD_TOKEN and CLIENT_ID in .env or hosting variables.');
  const rest = new REST({version:'10'}).setToken(DISCORD_TOKEN);
  if (args[0] === '--clear-guild') {
    // Cleanup only: remove legacy commands for this application in the selected old test server.
    const guild = args[1] || GUILD_ID;
    if (!snowflake(guild)) throw Error('Provide the old server ID: npm run clear:guild -- SERVER_ID');
    await rest.put(Routes.applicationGuildCommands(CLIENT_ID, guild), {body:[]});
    console.log('Removed legacy server-specific commands. Global commands remain registered.');
  } else {
    const body = registration();
    if (!body.length) throw Error('Refusing empty command registry.');
    await rest.put(Routes.applicationCommands(CLIENT_ID), {body});
    console.log(`Registered ${body.length} GLOBAL slash commands.`);
  }
} catch (error) {
  console.error('Registration failed:', error.code || error.name || 'Error', error.status || '',
    error.name === 'DiscordAPIError' ? 'Check token, application ID, and permissions.' : error.message);
  process.exitCode = 1;
}
