import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { Collection, Events, ApplicationCommand, Client, GatewayIntentBits } from 'discord.js';
import { registration } from '../src/commands.js';
import { syncGlobalCommands, enableGlobalRegistration } from '../global-registration.js';
const count = 80;
const expected = registration();
const appId = '123456789012345678';
test('registry contains only global server-context commands',()=>{
  assert.equal(expected.length,count);
  assert.equal(new Set(expected.map(x=>x.name)).size,count);
  for(const x of expected){
    assert.deepEqual(x.integration_types,[0]);
    assert.deepEqual(x.contexts,[0]);
    assert.equal(x.type,1);
    assert(!('guild_id' in x));
  }
});
function mock(remote){
  const calls=[];
  const manager={fetch:async (...args)=>{calls.push(['fetch',...args]);return remote;},
    set:async (...args)=>{calls.push(['set',...args]);return new Collection(args[0].map((x,i)=>[String(i),x]));}};
  const c = new EventEmitter();
  c.application = {id:appId,commands:manager};
  return {c,calls};
}
test('missing commands are set globally, with no guild argument',async()=>{
  const {c,calls}=mock(new Collection());
  assert.deepEqual(await syncGlobalCommands(c,expected,appId),{count,changed:true});
  assert.equal(calls[1].length,2);assert.equal(calls[1][0],'set');
  assert.deepEqual(calls[1][1],expected);
});
test('matching application commands are not rewritten',async()=>{
  const real = new Client({intents:[GatewayIntentBits.Guilds]});
  const remote = new Collection(expected.map((x,i)=>{
    const cmd=new ApplicationCommand(real,{...x,id:String(100000000000000000n+BigInt(i)),application_id:appId,version:'1',default_member_permissions:x.default_member_permissions??null,nsfw:false});
    return [cmd.id,cmd];
  }));
  const {c,calls}=mock(remote);
  assert.deepEqual(await syncGlobalCommands(c,expected,appId),{count,changed:false});
  assert.equal(calls.length,1);
  real.destroy();
});
test('rejects wrong application and empty registry',async()=>{
  const {c,calls}=mock(new Collection());
  await assert.rejects(syncGlobalCommands(c,expected,'999999999999999999'),/does not match/);
  await assert.rejects(syncGlobalCommands(c,[],appId),/empty registry/);
  assert.equal(calls.length,0);
});
