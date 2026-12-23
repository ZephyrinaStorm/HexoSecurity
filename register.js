import 'dotenv/config';
import {REST,Routes} from 'discord.js';
import {registration,guildRegistration} from './src/commands.js';
const {DISCORD_TOKEN,CLIENT_ID,GUILD_ID}=process.env;
if(!DISCORD_TOKEN||!/^\d{17,20}$/.test(CLIENT_ID||''))throw Error('Set DISCORD_TOKEN and CLIENT_ID in .env or hosting variables.');
const rest=new REST({version:'10'}).setToken(DISCORD_TOKEN);
try{
 if(process.argv.includes('--test-guild')||process.argv.includes('--clear-guild')){
  if(!/^\d{17,20}$/.test(GUILD_ID||''))throw Error('Set GUILD_ID to your test server ID.');
  const clear=process.argv.includes('--clear-guild');let payload=clear?[]:guildRegistration();
  await rest.put(Routes.applicationGuildCommands(CLIENT_ID,GUILD_ID),{body:payload});console.log(clear?'Removed this application’s guild-specific commands.':'Registered '+payload.length+' test-guild commands.');
 }else{let payload=registration();await rest.put(Routes.applicationCommands(CLIENT_ID),{body:payload});console.log('Registered '+payload.length+' global commands.');}
}catch(e){console.error('Registration failed:',e.code||e.name||'Error',e.status||'');process.exitCode=1;}
