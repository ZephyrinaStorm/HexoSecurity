import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import vm from 'node:vm';
import {commands} from '../src/commands.js';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
test('website HTTP smoke test, safe public metadata, all pages and logo',async()=>{
 const data=fs.mkdtempSync(path.join(os.tmpdir(),'hexo-web-'));
 const sock=net.createServer();sock.listen(0,'127.0.0.1');await once(sock,'listening');const port=sock.address().port;await new Promise(r=>sock.close(r));
 const child=spawn(process.execPath,['index.js'],{env:{...process.env,PORT:String(port),DATA_DIR:data,DISCORD_TOKEN:'',CLIENT_ID:'123456789012345678',GITHUB_URL:'https://github.com/example/hexo-security'},stdio:['ignore','pipe','pipe']});
 let output='';child.stdout.on('data',c=>output+=c);child.stderr.on('data',c=>output+=c);
 const base='http://127.0.0.1:'+port;
 try{
  let info;
  for(let i=0;i<50;i++){try{info=await fetch(base+'/api/info').then(r=>r.json());break}catch{await sleep(100)}}
  assert(info,output);assert.equal(info.online,false);assert.equal(info.commandCount,80);assert.equal(info.clientId,'123456789012345678');assert.match(info.inviteUrl,/discord\.com\/oauth2\/authorize/);assert.equal(info.githubUrl,'https://github.com/example/hexo-security');assert(!Object.hasOwn(info,'token'));
  const catalog=await fetch(base+'/api/commands').then(r=>r.json());assert.equal(catalog.length,80);
  for(const name of ['index','botinfo','support','faq','tos','privacy-policy']){
   let r=await fetch(base+'/'+name+'.html');assert.equal(r.status,200);assert(r.headers.get('content-security-policy'));let txt=await r.text();assert.match(txt,/<h1>/);assert.match(txt,/logo.png/);
   if(name==='botinfo')for(const c of commands)assert(txt.includes('/'+c.name+'</code>'),c.name);
  }
  assert.equal((await fetch(base+'/logo.png')).headers.get('content-type'),'image/png');
  assert.equal((await fetch(base+'/.env')).status,404);assert.equal((await fetch(base+'/data/security.json')).status,404);assert.equal((await fetch(base+'/src/bot.js')).status,404);
  assert.deepEqual(await fetch(base+'/healthz').then(r=>r.json()),{website:'ok',discord:'offline'});
 }finally{let exit=once(child,'exit');child.kill('SIGTERM');await Promise.race([exit,sleep(1500)]);if(child.exitCode===null)child.kill('SIGKILL');fs.rmSync(data,{recursive:true,force:true});}
});
test('search and category filters work against a mock DOM',()=>{
 const mk=text=>({textContent:text,hidden:false}),search={value:'',addEventListener:(event,cb)=>search.cb=cb},category={value:'',addEventListener:(event,cb)=>category.cb=cb},results=mk('');
 const groups=[{dataset:{category:'Info'},commands:[mk('/ping'),mk('/help')]},{dataset:{category:'Moderation'},commands:[mk('/ban')]}];groups.forEach(g=>g.querySelectorAll=()=>g.commands);
 const document={querySelector:s=>({'#search':search,'#category':category,'#results':results})[s],querySelectorAll:()=>groups};
 vm.runInNewContext(fs.readFileSync('public/site.js','utf8'),{window:{HEXO_SITE:{}},document,location:{protocol:'file:'},URL});
 assert.equal(results.textContent,'3 matching commands');search.value='ban';search.cb();assert.equal(results.textContent,'1 matching command');search.value='';category.value='Info';category.cb();assert.equal(results.textContent,'2 matching commands');
});
