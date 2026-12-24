import { Events } from 'discord.js';

// The application command manager is global unless a guild ID is passed.
// Never pass a guild ID during startup registration.
export async function syncGlobalCommands(client, definitions, expectedId = process.env.CLIENT_ID) {
  if (!client.application?.id) throw Error('Discord application not ready.');
  if (expectedId && client.application.id !== expectedId) throw Error('CLIENT_ID does not match the bot token.');
  if (!definitions.length) throw Error('Refusing to replace commands with an empty registry.');
  const manager = client.application.commands;
  const remote = await manager.fetch({cache:false, withLocalizations:true});
  if (remote.size === definitions.length &&
      definitions.every(def => remote.some(cmd => cmd.equals(def, true)))) {
    return {count: definitions.length, changed:false};
  }
  const saved = await manager.set(definitions);
  return {count:saved.size, changed:true};
}

export function enableGlobalRegistration(client, getDefinitions) {
  client.once(Events.ClientReady, async () => {
    try {
      const {count, changed} = await syncGlobalCommands(client, getDefinitions());
      console.log(changed ? `Registered ${count} GLOBAL slash commands.` : `${count} GLOBAL slash commands already up to date.`);
    } catch (error) {
      console.error('Global slash command sync failed:', error.code || error.name || 'Error',
        error.status || '', 'Check CLIENT_ID, token and Discord access; run npm run register:global to retry.');
    }
  });
}
