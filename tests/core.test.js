import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {commands,registration,guildRegistration,inviteUrl,BOT_PERMISSIONS} from '../src/commands.js';
import {defaults,detect,isExempt,WindowTracker,Cooldowns,normalizePhrase,addCase,pruneCases,DAY} from '../src/core.js';
import {Store} from '../src/store.js';
import {PermissionFlagsBits,SlashCommandBuilder} from 'discord.js';

test('80 valid guild-only global definitions, distinct, administrator not requested',()=>{
 const defs=registration();assert.equal(defs.length,80);assert.equal(new Set(defs.map(x=>x.name)).size,80);
 for(const c of defs){assert.match(c.name,/^[a-z0-9_-]{1,32}$/);assert(c.description.length<=100);assert.deepEqual(c.contexts,[0]);assert.deepEqual(c.integration_types,[0]);assert(c.options.length<=25);let optional=false;for(const o of c.options){if(!o.required)optional=true;else assert(!optional);assert(o.description.length<=100);}}
 assert.deepEqual(Object.fromEntries(Object.entries(Object.groupBy(commands,c=>c.category)).map(([k,v])=>[k,v.length])),{'Anti-Commands':30,Moderation:15,Utility:10,Info:5,'Case Management':10,Warnings:10});
 assert(guildRegistration().every(c=>!('contexts'in c)&&!('integration_types'in c)));
 assert.equal(BigInt(BOT_PERMISSIONS)&PermissionFlagsBits.Administrator,0n);
 assert.equal(inviteUrl(''), '');assert.match(inviteUrl('123456789012345678'),/permissions=/);
});
test('disabled by default; most severe matching mode selected',()=>{
 const c=defaults();c.spam.mode='timeout';assert.equal(detect(c,{rate:100}),null);
 c.enabled=true;c.mentions.mode='alert';c.invites.mode='delete';c.links.mode='alert';
 const hit=detect(c,{rate:6,mentions:10,content:'https://discord.gg/example'});
 assert.equal(hit.mode,'timeout');assert.equal(hit.rules.length,4);
 assert.equal(detect(c,{content:'normal message',rate:1}),null);
});
test('word and link rules require content; normalized literal phrase and thresholds',()=>{
 const c=defaults();c.enabled=true;c.words={mode:'delete',phrases:['hello world']};c.mentions={mode:'alert',limit:4};c.links={mode:'alert'};
 assert.equal(detect(c,{content:'ＨＥＬＬＯ WORLD'}).mode,'delete');
 assert.equal(detect(c,{content:'https://example.com',hasContent:false}),null);
 assert.equal(detect(c,{mentionEveryone:true}).mode,'alert');assert.equal(normalizePhrase('  ＴＥＳＴ  '),'test');
});
test('role, channel, thread parent and staff exemptions',()=>{
 const c=defaults();c.trustedRoles=['trusted'];c.ignoredChannels=['ignored'];
 for(const subject of [{staff:true},{roleIds:['trusted']},{channelId:'ignored'},{parentId:'ignored'}])assert(isExempt(c,subject));
 assert(!isExempt(c,{roleIds:['ordinary'],channelId:'normal'}));
});
test('bounded time windows and independent rate limits',()=>{
 const tracker=new WindowTracker({limit:2});assert.equal(tracker.hit('a',100,1000),1);assert.equal(tracker.hit('a',100,1050),2);assert.equal(tracker.count('a',100,1100),1);tracker.hit('b',100,1100);tracker.hit('c',100,1100);assert.equal(tracker.records.size,2);assert.equal(tracker.count('a',100,1100),0);
 const cd=new Cooldowns(2);assert(cd.allow('a',100,1000));assert(!cd.allow('a',100,1040));assert(cd.allow('b',100,1040));assert(cd.allow('a',100,1100));
});
test('case retention and cap, persistent isolated settings and lock recovery',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'hexo-test-'));
 try{let s=new Store(dir),a='123456789012345678',b='123456789012345679',g=s.get(a);g.config.retentionDays=1;g.config.enabled=true;g.locks['123456789012345680']={prior:null,at:Date.now()};
 const old=addCase(g,{type:'warn',target:'123'},Date.now()-2*DAY);addCase(g,{type:'warn',reason:'recent'});
 pruneCases(g);assert.equal(g.cases.length,1);assert(g.cases[0].id>old.id);
 for(let n=0;n<1005;n++)addCase(g,{type:'alert'});
 assert.equal(g.cases.length,1000);assert.equal(s.get(b).config.enabled,false);s.save();s=new Store(dir);assert.equal(s.get(a).config.enabled,true);assert.equal(s.get(a).locks['123456789012345680'].prior,null);assert.equal(s.get(a).cases.length,1000);s.remove(a);assert.equal(Object.hasOwn(s.data,a),false);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});

test('new opt-in rules honor content intent and independent thresholds',()=>{
 const c=defaults();c.enabled=true;c.duplicate={mode:'alert',count:3};c.shout={mode:'alert',percent:80};c.newline={mode:'delete',lines:4};c.attachment={mode:'alert'};
 assert.equal(detect(c,{content:'normal text',duplicateRate:2}),null);
 assert.deepEqual(detect(c,{duplicateRate:3}).rules,['Repeated identical message']);
 assert.deepEqual(detect(c,{content:'THIS IS LOUD TEXT'}).rules,['Excessive uppercase letters']);
 assert.equal(detect(c,{content:'a\nb\nc\nd\ne'}).mode,'delete');
 assert.deepEqual(detect(c,{attachments:1}).rules,['Message attachment']);
 assert.equal(detect(c,{attachments:1,duplicateRate:4,content:'THIS IS LOUD TEXT',hasContent:false}),null);
});
test('legacy 1.0 data loads with new protection defaults without losing previous rules',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'hexo-upgrade-'));
 try{const id='123456789012345678';fs.writeFileSync(path.join(dir,'security.json'),JSON.stringify({[id]:{config:{enabled:true,spam:{mode:'alert',count:9}},cases:[{id:1,type:'warn',at:Date.now(),reason:'old'}],nextCase:2,locks:{}}}));
 const g=new Store(dir).get(id);assert.equal(g.config.spam.count,9);assert.equal(g.config.enabled,true);assert.equal(g.config.duplicate.mode,'off');assert.equal(g.config.botJoinAlerts,false);assert.equal(g.cases[0].reason,'old');assert.equal(g.nextCase,2);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
