export const DAY=86400000;
export const defaults=()=>({enabled:false,logChannel:null,retentionDays:30,spam:{mode:'off',count:6},mentions:{mode:'off',limit:5},invites:{mode:'off'},links:{mode:'off'},words:{mode:'off',phrases:[]},duplicate:{mode:'off',count:3},shout:{mode:'off',percent:80},newline:{mode:'off',lines:12},attachment:{mode:'off'},botJoinAlerts:false,trustedRoles:[],ignoredChannels:[],raid:{enabled:false,joins:8,seconds:30},ageDays:0});
export function normalize(s){const d=defaults();return {...d,...s,spam:{...d.spam,...s?.spam},mentions:{...d.mentions,...s?.mentions},invites:{...d.invites,...s?.invites},links:{...d.links,...s?.links},words:{...d.words,...s?.words},duplicate:{...d.duplicate,...s?.duplicate},shout:{...d.shout,...s?.shout},newline:{...d.newline,...s?.newline},attachment:{...d.attachment,...s?.attachment},raid:{...d.raid,...s?.raid}};}
export function normalizePhrase(value){return String(value).normalize('NFKC').toLowerCase().trim();}
export const safeText=(s,max=300)=>String(s??'').replace(/[\u0000-\u001f\u007f]/g,' ').slice(0,max);
export const MODES=['off','alert','delete','timeout'];
export const maxMode=(a,b)=>MODES.indexOf(a)>=MODES.indexOf(b)?a:b;
export function pruneCases(g,now=Date.now()){g.cases=g.cases.filter(c=>c.at>=now-g.config.retentionDays*DAY).slice(-1000);}
export function addCase(g,entry,now=Date.now()){pruneCases(g,now);const result={id:g.nextCase++,at:now,type:safeText(entry.type,60),target:entry.target||null,actor:entry.actor||null,channel:entry.channel||null,reason:safeText(entry.reason||'No reason supplied'),outcome:safeText(entry.outcome||'Recorded',80),status:'open',notes:[]};g.cases.push(result);pruneCases(g,now);return result;}
export function isExempt(config,{staff=false,roleIds=[],channelId,parentId}){return staff||roleIds.some(r=>config.trustedRoles.includes(r))||config.ignoredChannels.includes(channelId)||config.ignoredChannels.includes(parentId);}
export class WindowTracker{
 constructor({limit=10000,ttl=120000}={}){this.limit=limit;this.ttl=ttl;this.records=new Map();}
 hit(key,windowMs,now=Date.now()){let prior=this.records.get(key)?.times||[];const times=prior.filter(t=>t>now-windowMs);times.push(now);if(times.length>100)times.shift();this.records.delete(key);this.records.set(key,{times,last:now});while(this.records.size>this.limit)this.records.delete(this.records.keys().next().value);return times.length;}
 count(key,windowMs,now=Date.now()){return (this.records.get(key)?.times||[]).filter(t=>t>now-windowMs).length;}
 prune(now=Date.now()){for(const [key,r] of this.records)if(now-r.last>this.ttl)this.records.delete(key);}
}
export function detect(config,{content='',mentions=0,mentionEveryone=false,rate=0,duplicateRate=0,attachments=0,hasContent=true}){
 if(!config.enabled)return null;
 const hits=[];const flag=(name,mode)=>{if(mode!=='off')hits.push({name,mode});};
 if(rate>=config.spam.count)flag('Rapid messages',config.spam.mode);
 if(mentions>=config.mentions.limit||mentionEveryone)flag('Mass mentions',config.mentions.mode);
 if(hasContent){
  const s=normalizePhrase(content);
  if(duplicateRate>=config.duplicate.count)flag('Repeated identical message',config.duplicate.mode);
  const cased=[...content].filter(x=>x.toLowerCase()!==x.toUpperCase());const uppercase=cased.filter(x=>x===x.toUpperCase()).length;
  if(cased.length>=12&&uppercase/cased.length*100>=config.shout.percent)flag('Excessive uppercase letters',config.shout.mode);
  if(content.split(/\r\n|\r|\n/).length>config.newline.lines)flag('Excessive line breaks',config.newline.mode);
  if(attachments>0)flag('Message attachment',config.attachment.mode);
  if(/(?:discord\.gg\/|discord(?:app)?\.com\/invite\/)[a-z0-9-]+/i.test(s))flag('Discord invite',config.invites.mode);
  if(/https?:\/\/[^\s<>]+/i.test(s))flag('HTTP(S) link',config.links.mode);
  if(config.words.phrases.some(p=>p&&s.includes(normalizePhrase(p))))flag('Blocked phrase',config.words.mode);
 }
 if(!hits.length)return null;
 return {mode:hits.reduce((m,x)=>maxMode(m,x.mode),'off'),rules:hits.map(x=>x.name)};
}
export class Cooldowns{
 constructor(limit=10000){this.limit=limit;this.map=new Map();}
 allow(key,ms,now=Date.now()){if((this.map.get(key)||0)>now)return false;this.map.delete(key);this.map.set(key,now+ms);while(this.map.size>this.limit)this.map.delete(this.map.keys().next().value);return true;}
 prune(now=Date.now()){for(const [key,until] of this.map)if(until<=now)this.map.delete(key);}
}
