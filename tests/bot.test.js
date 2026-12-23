import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {Events,PermissionsBitField,PermissionFlagsBits,ChannelType,Collection} from 'discord.js';
import {createBot} from '../src/bot.js';
import {Store} from '../src/store.js';
const guildId='123456789012345678',botId='123456789012345679',targetId='123456789012345680',channelId='123456789012345681';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const all=new PermissionsBitField(PermissionFlagsBits.Administrator),none=new PermissionsBitField(0n);
function setup(){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'hexo-bot-'));const store=new Store(dir);const bot=createBot({store,config:{memberIntent:true,contentIntent:true,invite:''}});
 Object.defineProperty(bot.client,'user',{value:{id:botId,tag:'FakeBot'},configurable:true});
 let actor=10,memberRank=3,botRank=20,deleted=0,timeout=0,banned=0,override=null,nickname=null,deletedIds=[];
 const high=n=>({comparePositionTo:o=>n-o.rank,rank:n});
 const member={id:targetId,roles:{highest:high(memberRank),cache:new Map()},permissions:none,moderatable:true,bannable:true,kickable:true,manageable:true,setNickname:async value=>{nickname=value},ban:async()=>{banned++},timeout:async(ms)=>{timeout=ms}};
 const guild={id:guildId,ownerId:'999999999999999999',members:{me:{permissions:all,roles:{highest:high(botRank)}},fetch:async()=>member},roles:{everyone:{id:guildId}}};
 const recent=Date.now();
 const sample=new Collection([
 ['one',{author:{id:targetId,bot:false},createdTimestamp:recent,pinned:false,attachments:new Map()}],
 ['two',{author:{id:targetId,bot:false},createdTimestamp:recent,pinned:true,attachments:new Map()}],
 ['three',{author:{id:botId,bot:true},createdTimestamp:recent,pinned:false,attachments:new Map()}],
 ['four',{author:{id:targetId,bot:false},createdTimestamp:recent-16*86400000,pinned:false,attachments:new Map()}]
 ]);
 const channel={id:channelId,guildId,guild,type:ChannelType.GuildText,messages:{fetch:async()=>sample},bulkDelete:async hits=>{deletedIds=[...hits.keys()];return hits;},permissionsFor:()=>all,permissionOverwrites:{cache:{get:()=>({deny:{has:()=>override===false},allow:{has:()=>override===true}})},edit:async(_,value)=>{override=value.SendMessages;}}};
 guild.channels={fetch:async()=>null};
 function call(name,args={},permission=all,actorRank=actor){
  let resolve;const result=new Promise(r=>resolve=r);const actorId='34567890123456'+String(++actor).padStart(4,'0');
  const i={commandName:name,guildId,guild,channel,client:bot.client,user:{id:actorId},member:{roles:{highest:high(actorRank)}},memberPermissions:permission,isChatInputCommand:()=>true,inGuild:()=>true,
   options:{getBoolean:n=>args[n]??null,getInteger:n=>args[n]??null,getString:n=>args[n]??null,getUser:()=>({id:targetId}),getChannel:()=>channel,getRole:()=>null},
   deferReply:async()=>{i.deferred=true},editReply:async p=>{resolve(p);return p;},reply:async p=>{resolve(p);return p;}};
  bot.client.emit(Events.InteractionCreate,i);return Promise.race([result,sleep(1500).then(()=>{throw Error('No response '+name)})]);
 }
 function msg(content,memberPermissions=none){
  const m={id:'123456789012345684',guild,author:{id:targetId,bot:false},channel,member:{...member,permissions:memberPermissions},system:false,mentions:{users:new Map(),roles:new Map(),everyone:false},content,deletable:true,delete:async()=>{deleted++}};bot.client.emit(Events.MessageCreate,m);
 }
 return {store,bot,call,msg,guild,stats:()=>({deleted,timeout,banned,override,nickname,deletedIds}),close(){bot.stop();fs.rmSync(dir,{recursive:true,force:true});}};
}
test('permission denial, configuration, and moderation hierarchy',async()=>{
 const t=setup();try{
 assert.match((await t.call('protection',{enabled:true},none)).content,/permission/i);
 assert.equal(t.store.get(guildId).config.enabled,false);
 assert.match((await t.call('protection',{enabled:true})).content,/enabled/);
 assert.equal(t.store.get(guildId).config.enabled,true);
 assert.match((await t.call('ban',{reason:'test'},all,2)).content,/equal or higher/);
 assert.equal(t.stats().banned,0);
 assert.match((await t.call('ban',{reason:'test'},all,10)).content,/Case #/);
 assert.equal(t.stats().banned,1);
 }finally{t.close();}
});
test('lock persists original override, then unlock restores it',async()=>{
 const t=setup();try{
 assert.match((await t.call('lock',{},all)).content,/Case #/);
 assert.equal(t.stats().override,false);assert.equal(t.store.get(guildId).locks[channelId].prior,null);
 assert.match((await t.call('unlock',{},all)).content,/restored/);
 assert.equal(t.stats().override,null);assert(!Object.hasOwn(t.store.get(guildId).locks,channelId));
 }finally{t.close();}
});
test('message alert is not destructive, delete/timeout modes are opt-in and staff exempt',async()=>{
 const t=setup();try{
 const g=t.store.get(guildId);g.config.words={mode:'alert',phrases:['bad phrase']};t.msg('bad phrase');await sleep(25);assert.equal(g.cases.length,0);g.config.enabled=true;t.msg('bad phrase');await sleep(25);assert.equal(g.cases.length,1);assert.equal(t.stats().deleted,0);
 g.config.words.mode='timeout';t.msg('bad phrase',all);await sleep(25);assert.equal(t.stats().deleted,0);
 t.msg('bad phrase');await sleep(25);assert.equal(t.stats().deleted,1);assert.equal(t.stats().timeout,300000);
 }finally{t.close();}
});

test('new anti rule configuration, duplicate detection and bot-join alert are opt-in',async()=>{
 const t=setup();try{
 const g=t.store.get(guildId);
 await t.call('antiduplicate',{mode:'alert',count:2});
 assert.equal(g.config.duplicate.count,2);assert.equal(g.config.duplicate.mode,'alert');
 await t.call('protection',{enabled:true});
 t.msg('same text');await sleep(25);assert.equal(g.cases.length,0);
 t.msg('same text');await sleep(25);assert.equal(g.cases.length,1);assert.match(g.cases[0].reason,/Repeated identical message/);assert.equal(t.stats().deleted,0);
 await t.call('antibot',{enabled:true});
 t.bot.client.emit(Events.GuildMemberAdd,{id:botId,guild:t.guild,user:{bot:true,createdTimestamp:Date.now()}});
 await sleep(25);assert(g.cases.some(c=>c.type==='bot join alert'&&c.outcome==='Alert only'));
 }finally{t.close();}
});
test('nickname and targeted purge enforce permissions, skip pinned and old messages',async()=>{
 const t=setup();try{
 assert.match((await t.call('nickname',{nickname:'test'},none)).content,/permission/i);
 assert.equal(t.stats().nickname,null);
 assert.match((await t.call('nickname',{nickname:'test'},all,10)).content,/Nickname updated/);assert.equal(t.stats().nickname,'test');
 assert.match((await t.call('resetnickname',{},all,10)).content,/Nickname updated/);assert.equal(t.stats().nickname,null);
 assert.match((await t.call('purgeuser',{amount:100})).content,/Deleted 1/);assert.deepEqual(t.stats().deletedIds,['one']);
 assert.match((await t.call('purgebots',{amount:100})).content,/Deleted 1/);assert.deepEqual(t.stats().deletedIds,['three']);
 }finally{t.close();}
});
test('case workflow, private exports and warning isolation',async()=>{
 const t=setup();try{
 await t.call('ban',{reason:'test'},all,10);
 await t.call('warn',{reason:'old warning'},all,10);
 const g=t.store.get(guildId);const caseId=g.cases.find(c=>c.type==='ban').id,warningId=g.cases.find(c=>c.type==='warn').id;
 assert.match((await t.call('casenote',{number:caseId,note:'Reviewed'})).content,/Note added/);
 assert.match((await t.call('caseclose',{number:caseId})).content,/closed/);
 assert.equal(g.cases.find(c=>c.id===caseId).status,'closed');
 assert.match((await t.call('casereopen',{number:caseId})).content,/open/);
 const cases=await t.call('caseexport');
 assert.equal(JSON.parse(cases.files[0].attachment.toString()).length,1);
 assert.match((await t.call('warningedit',{number:warningId,reason:'corrected'})).content,/corrected/);
 assert.match((await t.call('warningsearch',{query:'corrected'})).content,/corrected/);
 assert.match((await t.call('warningcount')).content,/1/);
 const warnings=await t.call('warningexport');assert.equal(JSON.parse(warnings.files[0].attachment.toString())[0].reason,'corrected');
 assert.match((await t.call('clearcases',{confirm:true})).content,/Removed 1/);
 assert.equal(g.cases.length,1);assert.equal(g.cases[0].type,'warn');
 assert.match((await t.call('warningremove',{number:warningId,confirm:true})).content,/deleted/);assert.equal(g.cases.length,0);
 }finally{t.close();}
});
test('utility conversion rejects invalid dates and decodes Discord snowflakes',async()=>{
 const t=setup();try{
 assert.match((await t.call('timestamp',{date:'2026-01-01T12:00:00Z'})).content,/<t:1767268800:F>/);
 assert.match((await t.call('timestamp',{date:'tomorrow'})).content,/ISO/);
 assert.match((await t.call('snowflake',{id:'123456789012345678'})).content,/Encoded creation time/);
 assert.match((await t.call('uptime')).content,/\d+d \d+h/);
 }finally{t.close();}
});
