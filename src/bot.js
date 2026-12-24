import {createHash} from 'node:crypto';
import {Client,Events,GatewayIntentBits as I,PermissionFlagsBits as D,ChannelType,MessageFlags,EmbedBuilder} from 'discord.js';
import {commands,byName,P,inviteUrl} from './commands.js';
import {defaults,addCase,normalizePhrase,detect,isExempt,WindowTracker,Cooldowns,pruneCases,DAY,safeText} from './core.js';

const ACTION_TIMEOUT=5*60*1000;
const NO_MENTIONS={parse:[]};
const err=message=>{const e=new Error(message);e.userFacing=true;throw e;};
const own=(i)=>i.guild.ownerId===i.user.id;
const perms=(i)=>i.memberPermissions;
const has=(member,bits)=>!!member?.permissions?.has(bits);
const limited=(value,n=1900)=>String(value||'No results.').slice(0,n);
const snowflake=/^\d{17,20}$/;
const createdFromId=id=>Number((BigInt(id)>>22n)+1420070400000n);
const stamp=ms=>'<t:'+Math.floor(ms/1000)+':F>';
const status=c=>c.status==='closed'?'closed':'open';
const caseRows=g=>{pruneCases(g);return g.cases.filter(c=>c.type!=='warn');};
const warningRows=g=>{pruneCases(g);return g.cases.filter(c=>c.type==='warn');};
const findRecord=(rows,i,kind)=>{const c=rows.find(x=>x.id===i.options.getInteger('number',true));if(!c)err(kind+' not found or expired.');return c;};
const fileReply=(name,rows)=>({content:'Private export: '+rows.length+' retained records. Treat this file as confidential moderator data.',files:[{attachment:Buffer.from(JSON.stringify(rows,null,2)),name}]});
function detail(c){const notes=(c.notes||[]).slice(-5).map(n=>'• '+safeText(n.text,200)+' (by '+n.actor+')').join('\n');return fmtCase(c)+'\nReason: '+c.reason+(c.actor?'\nActor: '+c.actor:'')+(c.channel?'\nChannel: '+c.channel:'')+(c.editedAt?'\nLast edited: '+stamp(c.editedAt):'')+(notes?'\nRecent notes:\n'+notes:'');}
function fmtCase(c){return '#'+c.id+' · '+c.type+' · '+(c.type==='warn'?'':status(c)+' · ')+c.outcome+' · '+(c.target?'User '+c.target+' · ':'')+new Date(c.at).toISOString().slice(0,16).replace('T',' ')+' UTC';}
function overrideSend(ch){const ow=ch.permissionOverwrites.cache.get(ch.guild.id);if(ow?.deny.has(D.SendMessages))return false;if(ow?.allow.has(D.SendMessages))return true;return null;}
function channelCheck(i,ch,actorBits,botBits){
 if(!ch||ch.guildId!==i.guildId||![ChannelType.GuildText,ChannelType.GuildAnnouncement].includes(ch.type))err('Choose a text or announcement channel in this server.');
 if(!ch.permissionsFor(i.member)?.has(actorBits))err('You lack the required permissions in this channel.');
 if(!ch.permissionsFor(i.guild.members.me)?.has(botBits))err('Hexo Security lacks the required permissions in this channel.');
 return ch;
}
async function targetMember(i,user){
 if(!user||user.id===i.user.id||user.id===i.client.user.id||user.id===i.guild.ownerId)err('That member cannot be targeted.');
 const member=await i.guild.members.fetch(user.id).catch(()=>null);
 if(!member)err('That user is not a current server member.');
 if(!own(i)&&member.roles.highest.comparePositionTo(i.member.roles.highest)>=0)err('That member has an equal or higher role than yours.');
 if(member.roles.highest.comparePositionTo(i.guild.members.me.roles.highest)>=0)err('Move Hexo Security’s role above that member before moderating.');
 return member;
}
function autoExempt(member,config,channelId,parentId){
 return isExempt(config,{staff:has(member,D.Administrator)||has(member,D.ManageGuild)||has(member,D.ManageMessages)||has(member,D.ManageRoles)||has(member,D.KickMembers)||has(member,D.BanMembers)||has(member,D.ModerateMembers),roleIds:[...(member?.roles?.cache?.keys()||[])],channelId,parentId});
}
function configSummary(c){
 return ['Protection: '+(c.enabled?'enabled':'disabled'),'Security logs: '+(c.logChannel?'<#'+c.logChannel+'>':'not set'),'Spam: '+c.spam.mode+' ('+c.spam.count+'/10 sec)','Mentions: '+c.mentions.mode+' (limit '+c.mentions.limit+')','Invites: '+c.invites.mode,'HTTP(S) links: '+c.links.mode,'Blocked phrases: '+c.words.mode+' ('+c.words.phrases.length+' phrases)','Duplicates: '+c.duplicate.mode+' ('+c.duplicate.count+'/20 sec)','Uppercase: '+c.shout.mode+' ('+c.shout.percent+'%)','Newlines: '+c.newline.mode+' (max '+c.newline.lines+' lines)','Attachments: '+c.attachment.mode,'Bot-join alerts: '+(c.botJoinAlerts?'on':'off'),'Trusted roles: '+c.trustedRoles.length,'Ignored channels: '+c.ignoredChannels.length,'Raid alerts: '+(c.raid.enabled?'on':'off')+' ('+c.raid.joins+' joins/'+c.raid.seconds+' sec)','New account alert: '+(c.ageDays?c.ageDays+' days':'off'),'Case retention: '+c.retentionDays+' days'].join('\n');
}
export function createBot({store,config}){
 const intents=[I.Guilds,I.GuildMessages];
 if(config.memberIntent)intents.push(I.GuildMembers);
 if(config.contentIntent)intents.push(I.MessageContent);
 const client=new Client({intents,allowedMentions:NO_MENTIONS});
 const cmdLimit=new Cooldowns(),alertLimit=new Cooldowns(),actionLimit=new Cooldowns(),rates=new WindowTracker(),duplicates=new WindowTracker(),joins=new WindowTracker({ttl:180000}),logLimit=new Cooldowns(),channelLocks=new Set();
 let recentActions=0;
 async function sendLog(guild,content,{force=false}={}){
  const id=store.get(guild.id).config.logChannel;
  if(!id)return false;
  if(!force&&!logLimit.allow(guild.id,500))return false;
  try{
   const ch=await guild.channels.fetch(id).catch(()=>null);
   if(!ch||![ChannelType.GuildText,ChannelType.GuildAnnouncement].includes(ch.type)||!ch.permissionsFor(guild.members.me)?.has([D.ViewChannel,D.SendMessages]))return false;
   await ch.send({content:limited(content),allowedMentions:NO_MENTIONS});return true;
  }catch{return false;}
 }
 async function record(guild,entry,{log=true}={}){
  const g=store.get(guild.id);const c=addCase(g,entry);store.save();recentActions++;
  if(log)await sendLog(guild,'**Hexo Security case**\n'+fmtCase(c)+'\nReason: '+c.reason+(c.actor?'\nActor: '+c.actor:''));
  return c;
 }
 const handlers={};
 const add=(names,fn)=>{for(const n of names.split(' ')){if(handlers[n])throw Error('Duplicate handler '+n);handlers[n]=fn;}};
 add('help',async ({reply})=>{let categories={};for(const c of commands)(categories[c.category]??=[]).push('/'+c.name);const embed=new EmbedBuilder().setColor(0x39e1d2).setTitle('Hexo Security — '+commands.length+' slash commands').setDescription('Protection is opt-in. Configure a private security log channel, review rules, then enable protection.');for(const [name,list] of Object.entries(categories))embed.addFields({name,value:list.join(' · ')});await reply({embeds:[embed]});});
 add('ping',async ({reply})=>reply('Discord gateway: '+client.ws.ping+' ms.'));
 add('botinfo',async ({reply})=>reply('Hexo Security 1.1.0 · '+commands.length+' global commands · '+client.guilds.cache.size+' connected servers.\nProtection is configured independently by each server.'));
 add('invite',async ({reply})=>reply(config.invite||inviteUrl(client.user.id)||'Invite not configured.'));
 add('securitycheck',async ({i,g,reply})=>{
  const me=i.guild.members.me;const missing=Object.entries(P).filter(([n,b])=>n!=='ManageGuild'&&!me.permissions.has(b)).map(([n])=>n);
  return reply('**Security check**\n'+(missing.length?'Missing bot permissions: '+missing.join(', '):'Requested bot permissions available at guild level.')+'\nMember intent: '+(config.memberIntent?'enabled in app configuration':'disabled')+'\nMessage content intent: '+(config.contentIntent?'enabled in app configuration':'disabled')+'\n'+configSummary(g.config)+'\nChannel overwrites and role hierarchy may still limit individual actions.');
 });
 add('securityconfig',async ({g,reply})=>reply(configSummary(g.config)));
 add('logchannel',async ({i,g,reply})=>{const ch=channelCheck(i,i.options.getChannel('channel',true),D.ViewChannel|D.SendMessages,D.ViewChannel|D.SendMessages);g.config.logChannel=ch.id;store.save();const publicView=ch.permissionsFor(i.guild.roles.everyone)?.has(D.ViewChannel);return reply('Log channel set to <#'+ch.id+'>.'+(publicView?' Consider using a private moderator channel so case details are not public.':''));});
 add('clearlogchannel',async ({g,reply})=>{g.config.logChannel=null;store.save();return reply('Security log posts disabled. Local cases remain available.');});
 add('logtest',async ({i,reply})=>reply(await sendLog(i.guild,'Hexo Security — test log notification.',{force:true})?'Test log sent.':'No accessible log channel is configured.'));
 add('protection',async ({i,g,reply})=>{g.config.enabled=i.options.getBoolean('enabled',true);store.save();return reply('Automatic message protection '+(g.config.enabled?'enabled. Review individual rule modes.':'disabled.'));});
 add('retention',async ({i,g,reply})=>{g.config.retentionDays=i.options.getInteger('days',true);pruneCases(g);store.save();return reply('Retention set to '+g.config.retentionDays+' days. Older cases were removed from local storage; existing Discord log messages are unaffected.');});
 add('resetconfig',async ({i,g,reply})=>{if(!i.options.getBoolean('confirm',true))return reply('Canceled.');g.config={...defaults(),retentionDays:g.config.retentionDays};store.save();return reply('Protection configuration reset. Cases, retention and channel-lock recovery records are preserved.');});
 add('spamfilter mentionfilter invitefilter linkfilter wordfilter antiduplicate antishout antinewline antiattachment',async ({i,g,n,reply})=>{const keys={spamfilter:'spam',mentionfilter:'mentions',invitefilter:'invites',linkfilter:'links',wordfilter:'words',antiduplicate:'duplicate',antishout:'shout',antinewline:'newline',antiattachment:'attachment'};const k=keys[n];let mode=i.options.getString('mode',true);if(['invites','links','words','duplicate','shout','newline','attachment'].includes(k)&&mode!=='off'&&!config.contentIntent)err('This rule requires ENABLE_MESSAGE_CONTENT=true and the Message Content intent in the Discord Developer Portal.');g.config[k].mode=mode;if(k==='spam')g.config.spam.count=i.options.getInteger('count')??g.config.spam.count;if(k==='mentions')g.config.mentions.limit=i.options.getInteger('limit')??g.config.mentions.limit;if(k==='duplicate')g.config.duplicate.count=i.options.getInteger('count')??g.config.duplicate.count;if(k==='shout')g.config.shout.percent=i.options.getInteger('percent')??g.config.shout.percent;if(k==='newline')g.config.newline.lines=i.options.getInteger('lines')??g.config.newline.lines;store.save();return reply(k+' rule set to '+mode+'. '+(!g.config.enabled?'Run /protection enabled:true to activate message rules.':'Message protection is enabled.')+(mode==='timeout'?' Timeouts are limited to five minutes; staff and trusted roles are exempt.':''));});
 add('wordadd wordremove',async ({i,g,n,reply})=>{const phrase=normalizePhrase(i.options.getString('phrase',true));if(!phrase||phrase.length>80)err('Enter a phrase of 1–80 characters.');const list=g.config.words.phrases;if(n==='wordadd'){if(list.includes(phrase))return reply('Already listed.');if(list.length>=50)err('Limit of 50 phrases reached.');list.push(phrase);}else g.config.words.phrases=list.filter(x=>x!==phrase);store.save();return reply(n==='wordadd'?'Phrase added.':'Phrase removed if present.');});
 add('wordlist',async ({g,reply})=>reply(g.config.words.phrases.length?g.config.words.phrases.map((p,i)=>String(i+1)+'. '+p).join('\n'):'No blocked phrases.'));
 add('trustedrole untrustedrole',async ({i,g,n,reply})=>{const role=i.options.getRole('role',true);if(role.id===i.guildId)err('The @everyone role cannot be exempted.');if(n==='trustedrole'){if(!own(i)&&role.comparePositionTo(i.member.roles.highest)>=0)err('Select a role lower than your highest role.');if(g.config.trustedRoles.length>=50&&!g.config.trustedRoles.includes(role.id))err('Maximum 50 trusted roles.');g.config.trustedRoles=[...new Set([...g.config.trustedRoles,role.id])];}else g.config.trustedRoles=g.config.trustedRoles.filter(id=>id!==role.id);store.save();return reply('Trusted role list updated.');});
 add('trustedroles',async ({g,reply})=>reply(g.config.trustedRoles.map(id=>'<@&'+id+'>').join('\n')||'No trusted roles.'));
 add('ignorechannel unignorechannel',async ({i,g,n,reply})=>{const ch=channelCheck(i,i.options.getChannel('channel',true),D.ViewChannel,D.ViewChannel);if(n==='ignorechannel'){if(g.config.ignoredChannels.length>=100&&!g.config.ignoredChannels.includes(ch.id))err('Maximum 100 ignored channels.');g.config.ignoredChannels=[...new Set([...g.config.ignoredChannels,ch.id])];}else g.config.ignoredChannels=g.config.ignoredChannels.filter(id=>id!==ch.id);store.save();return reply('Ignored channel list updated.');});
 add('ignoredchannels',async ({g,reply})=>reply(g.config.ignoredChannels.map(id=>'<#'+id+'>').join('\n')||'No ignored channels.'));
 add('raidmode',async ({i,g,reply})=>{const enabled=i.options.getBoolean('enabled',true);if(enabled&&!config.memberIntent)err('Enable Server Members intent in the Developer Portal and set ENABLE_MEMBER_INTENT=true.');g.config.raid.enabled=enabled;store.save();return reply('Rapid-join alerts '+(enabled?'enabled. No automatic bans occur.':'disabled.'));});
 add('raidsettings',async ({i,g,reply})=>{g.config.raid.joins=i.options.getInteger('joins',true);g.config.raid.seconds=i.options.getInteger('seconds',true);store.save();return reply('Raid threshold set to '+g.config.raid.joins+' joins in '+g.config.raid.seconds+' seconds.');});
 add('raidstatus',async ({i,g,reply})=>reply('Rapid-join alerts: '+(g.config.raid.enabled?'enabled':'disabled')+'\nThreshold: '+g.config.raid.joins+' joins / '+g.config.raid.seconds+' seconds\nRecent joins tracked: '+joins.count(i.guildId,g.config.raid.seconds*1000)));
 add('agegate',async ({i,g,reply})=>{const days=i.options.getInteger('days',true);if(days&&!config.memberIntent)err('New-account alerts require the Server Members intent.');g.config.ageDays=days;store.save();return reply(days?'Alerts enabled for accounts younger than '+days+' days. No automatic kicks or bans.':'New-account alerts disabled.');});
 add('antibot',async ({i,g,reply})=>{const enabled=i.options.getBoolean('enabled',true);if(enabled&&!config.memberIntent)err('Bot-join alerts require the Server Members intent.');g.config.botJoinAlerts=enabled;store.save();return reply('Bot-join alerts '+(enabled?'enabled. This rule only alerts; it never removes bots.':'disabled.'));});
 add('ban kick timeout untimeout warn',async ({i,n,reply})=>{
  const user=i.options.getUser('user',true);const m=await targetMember(i,user);const reason=i.options.getString('reason')||'No reason supplied';const audit=safeText(reason,300)+' | requested by '+i.user.id;
  if(n==='ban'){if(!m.bannable)err('Hexo Security cannot ban this user.');await m.ban({reason:audit});}
  if(n==='kick'){if(!m.kickable)err('Hexo Security cannot kick this user.');await m.kick(audit);}
  if(n==='timeout'||n==='untimeout'){if(!m.moderatable)err('Hexo Security cannot timeout this user.');await m.timeout(n==='timeout'?i.options.getInteger('minutes',true)*60000:null,audit);}
  const c=await record(i.guild,{type:n,target:m.id,actor:i.user.id,reason:n==='timeout'?i.options.getInteger('minutes',true)+' min | '+reason:reason,outcome:n==='warn'?'Warning recorded':'Completed'});
  return reply('Case #'+c.id+': '+c.type+' — '+c.outcome+'.');
 });
 add('unban',async ({i,reply})=>{const id=i.options.getString('userid',true).trim();if(!snowflake.test(id))err('Enter a valid Discord user ID.');const reason=i.options.getString('reason')||'No reason supplied';await i.guild.bans.remove(id,safeText(reason)+' | requested by '+i.user.id);const c=await record(i.guild,{type:'unban',target:id,actor:i.user.id,reason,outcome:'Completed'});return reply('Unbanned user. Case #'+c.id+'.');});
 add('nickname resetnickname',async ({i,n,reply})=>{const m=await targetMember(i,i.options.getUser('user',true));if(!m.manageable||!i.guild.members.me.permissions.has(D.ManageNicknames))err('Hexo Security cannot change this nickname. Check permissions and role hierarchy.');const nick=n==='nickname'?i.options.getString('nickname',true).trim():null;if(n==='nickname'&&!nick)err('Enter a non-empty nickname.');const reason=i.options.getString('reason')||'No reason supplied';await m.setNickname(nick,safeText(reason)+' | requested by '+i.user.id);const c=await record(i.guild,{type:n,target:m.id,actor:i.user.id,reason,outcome:'Completed'});return reply('Nickname updated. Case #'+c.id+'.');});
 add('purgeuser purgebots purgeattachments',async ({i,n,reply})=>{const ch=channelCheck(i,i.channel,D.ManageMessages|D.ViewChannel|D.ReadMessageHistory,D.ManageMessages|D.ViewChannel|D.ReadMessageHistory);if(n==='purgeattachments'&&!config.contentIntent)err('Attachment filtering requires the Message Content intent.');const amount=i.options.getInteger('amount',true),selected=n==='purgeuser'?i.options.getUser('user',true).id:null;const messages=await ch.messages.fetch({limit:amount,cache:false});const matches=messages.filter(m=>!m.pinned&&Date.now()-m.createdTimestamp<14*DAY&&(n==='purgeuser'?m.author?.id===selected:n==='purgebots'?m.author?.bot===true:(m.attachments?.size||0)>0));if(!matches.size)return reply('No eligible matching messages in the inspected history. Pinned and old messages are skipped.');const deleted=await ch.bulkDelete(matches,true);const c=await record(i.guild,{type:n,target:selected,actor:i.user.id,channel:ch.id,reason:'Inspected up to '+amount+' recent messages',outcome:deleted.size+' deleted'});return reply('Deleted '+deleted.size+' matching messages. Pinned and old messages skipped. Case #'+c.id+'.');});
 add('purge',async ({i,reply})=>{const ch=channelCheck(i,i.channel,D.ManageMessages|D.ViewChannel,D.ManageMessages|D.ViewChannel|D.ReadMessageHistory);const amount=i.options.getInteger('amount',true);const deleted=await ch.bulkDelete(amount,true);const c=await record(i.guild,{type:'purge',actor:i.user.id,channel:ch.id,reason:'Requested '+amount+' recent messages',outcome:deleted.size+' deleted'});return reply('Removed '+deleted.size+' eligible messages. Case #'+c.id+'. Messages older than 14 days are skipped.');});
 add('slowmode slowmodeoff',async ({i,n,reply})=>{const ch=channelCheck(i,i.options.getChannel('channel',true),D.ManageChannels,D.ManageChannels);const seconds=n==='slowmodeoff'?0:i.options.getInteger('seconds',true);await ch.setRateLimitPerUser(seconds,'Hexo Security: '+i.user.id);const c=await record(i.guild,{type:n,actor:i.user.id,channel:ch.id,reason:'Set to '+seconds+' seconds',outcome:'Completed'});return reply('Slowmode set to '+seconds+' seconds. Case #'+c.id+'.');});
 add('lock unlock',async ({i,g,n,reply})=>{
  const ch=channelCheck(i,i.options.getChannel('channel',true),D.ManageRoles|D.ManageChannels,D.ManageRoles|D.ManageChannels);
  if(channelLocks.has(ch.id))err('Another lock operation is running. Retry shortly.');
  channelLocks.add(ch.id);
  try{
   const prior=overrideSend(ch);const reason=i.options.getString('reason')||'No reason supplied';
   if(n==='lock'){
    if(Object.hasOwn(g.locks,ch.id))err('Hexo already has a recovery record for this channel. Use /unlock first.');
    if(prior===false)err('The @everyone send-message override is already denied. Hexo will not overwrite another lock.');
    g.locks[ch.id]={prior,at:Date.now()};store.save();
    try{await ch.permissionOverwrites.edit(i.guild.roles.everyone,{SendMessages:false},{reason:'Hexo lock: '+safeText(reason)});}catch(e){err('Lock request failed or was uncertain. The recovery record was kept for /unlock.');}
   }else{
    if(!Object.hasOwn(g.locks,ch.id))err('No Hexo lock recovery record. Use Discord channel permissions to manage other locks.');
    const saved=g.locks[ch.id].prior;
    if(prior!==false){if(prior===saved){delete g.locks[ch.id];store.save();return reply('The original send-message setting is already restored. Recovery record cleared.');}err('The override has changed since Hexo locked the channel. Review it manually; Hexo will not replace your change.');}
    await ch.permissionOverwrites.edit(i.guild.roles.everyone,{SendMessages:saved},{reason:'Hexo unlock: '+safeText(reason)});
    delete g.locks[ch.id];store.save();
   }
   const c=await record(i.guild,{type:n,actor:i.user.id,channel:ch.id,reason,outcome:'Completed'});
   return reply('Case #'+c.id+'. '+(n==='lock'?'@everyone sending denied. Role or member overrides and admins may still allow sending.':'Original @everyone send-message override restored.'));
  }finally{channelLocks.delete(ch.id);}
 });
 add('avatar',async ({i,reply})=>{const u=i.options.getUser('user')||i.user;return reply(u.displayAvatarURL({size:1024}));});
 add('userinfo',async ({i,reply})=>{const u=i.options.getUser('user')||i.user;const m=i.guild.members.cache.get(u.id);return reply('User: '+safeText(u.username,80)+'\nID: '+u.id+'\nAccount created: '+stamp(u.createdTimestamp)+'\nBot account: '+(u.bot?'yes':'no')+(m?.joinedTimestamp?'\nServer joined: '+stamp(m.joinedTimestamp):''));});
 add('serverinfo',async ({i,reply})=>reply('Server: '+safeText(i.guild.name,100)+'\nID: '+i.guildId+'\nMembers: '+i.guild.memberCount+'\nCreated: '+stamp(i.guild.createdTimestamp)));
 add('roleinfo',async ({i,reply})=>{const role=i.options.getRole('role',true);return reply('Role: '+safeText(role.name,100)+'\nID: '+role.id+'\nPosition: '+role.position+'\nManaged: '+(role.managed?'yes':'no')+'\nColor: '+role.hexColor);});
 add('channelinfo',async ({i,reply})=>{const ch=channelCheck(i,i.options.getChannel('channel',true),D.ViewChannel,D.ViewChannel);return reply('Channel: '+safeText(ch.name,100)+'\nID: '+ch.id+'\nType: '+(ch.type===ChannelType.GuildText?'Text':'Announcement')+'\nSlowmode: '+(ch.rateLimitPerUser||0)+' seconds');});
 add('timestamp',async ({i,reply})=>{const raw=i.options.getString('date',true);if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?(?:Z|[+-]\d{2}:\d{2})$/i.test(raw))err('Use ISO 8601 with a time zone, e.g. 2026-01-01T12:00:00Z.');const time=Date.parse(raw);if(!Number.isFinite(time))err('Invalid date or time.');const t=Math.floor(time/1000);return reply('Full: <t:'+t+':F>\nRelative: <t:'+t+':R>\nCopy: `<t:'+t+':F>`');});
 add('snowflake',async ({i,reply})=>{const id=i.options.getString('id',true).trim();if(!snowflake.test(id)||BigInt(id)>18446744073709551615n)err('Enter a valid 17–20 digit Discord snowflake ID.');return reply('Encoded creation time: '+stamp(createdFromId(id))+'\nThis decodes the ID only; it does not confirm the object exists.');});
 add('permissions',async ({i,reply})=>reply('Your effective permissions here:\n'+i.memberPermissions.toArray().join(', ')));
 add('uptime',async ({reply})=>{const sec=Math.floor(process.uptime());return reply(Math.floor(sec/86400)+'d '+Math.floor(sec%86400/3600)+'h '+Math.floor(sec%3600/60)+'m '+sec%60+'s');});
 add('membercount',async ({i,reply})=>reply('Reported server member count: '+i.guild.memberCount));

 // Case Management intentionally separates warnings from other retained cases.
 add('case',async ({i,g,reply})=>reply(detail(findRecord(caseRows(g),i,'Case'))));
 add('cases',async ({g,reply})=>reply(caseRows(g).slice(-12).reverse().map(fmtCase).join('\n')||'No current non-warning cases.'));
 add('caseuser',async ({i,g,reply})=>{const id=i.options.getUser('user',true).id;return reply(caseRows(g).filter(c=>c.target===id).slice(-12).reverse().map(fmtCase).join('\n')||'No current non-warning cases for that user.');});
 add('casestats',async ({g,reply})=>{const rows=caseRows(g),types=new Map();for(const c of rows)types.set(c.type,(types.get(c.type)||0)+1);return reply('Total: '+rows.length+' | Open: '+rows.filter(c=>status(c)==='open').length+' | Closed: '+rows.filter(c=>status(c)==='closed').length+'\n'+[...types.entries()].map(([k,v])=>k+': '+v).join('\n'));});
 add('casenote',async ({i,g,reply})=>{const c=findRecord(caseRows(g),i,'Case');const note=i.options.getString('note',true).trim();if(!note)err('Enter a non-empty note.');c.notes??=[];if(c.notes.length>=10)err('This case has reached its 10-note limit. Export or review it separately.');c.notes.push({text:safeText(note,200),actor:i.user.id,at:Date.now()});store.save();await sendLog(i.guild,'Case #'+c.id+' received a moderator note by '+i.user.id+'.');return reply('Note added to case #'+c.id+'.');});
 add('caseclose casereopen',async ({i,g,n,reply})=>{const c=findRecord(caseRows(g),i,'Case');c.status=n==='caseclose'?'closed':'open';c.statusBy=i.user.id;c.statusAt=Date.now();store.save();await sendLog(i.guild,'Case #'+c.id+' marked '+c.status+' by '+i.user.id+'.');return reply('Case #'+c.id+' marked '+c.status+'. Discord moderation actions are not reversed.');});
 add('casedelete',async ({i,g,reply})=>{if(!i.options.getBoolean('confirm',true))return reply('Canceled.');const c=findRecord(caseRows(g),i,'Case');g.cases=g.cases.filter(x=>x.id!==c.id);store.save();return reply('Case #'+c.id+' deleted locally. Discord logs and moderation actions are unchanged.');});
 add('clearcases',async ({i,g,reply})=>{if(!i.options.getBoolean('confirm',true))return reply('Canceled.');const count=caseRows(g).length;g.cases=g.cases.filter(c=>c.type==='warn');store.save();return reply('Removed '+count+' non-warning cases. Warnings, Discord log posts and lock recovery records are unchanged.');});
 add('caseexport',async ({g,reply})=>reply(fileReply('hexo-security-cases.json',caseRows(g))));

 add('warnings',async ({i,g,reply})=>{const id=i.options.getUser('user',true).id;const list=warningRows(g).filter(c=>c.target===id).slice(-10).reverse();return reply(list.map(c=>fmtCase(c)+'\n'+c.reason).join('\n')||'No current warning records.');});
 add('clearwarnings',async ({i,g,reply})=>{if(!i.options.getBoolean('confirm',true))return reply('Canceled.');const id=i.options.getUser('user',true).id;warningRows(g);const before=g.cases.length;g.cases=g.cases.filter(c=>c.type!=='warn'||c.target!==id);store.save();return reply('Deleted '+(before-g.cases.length)+' local warning records. Discord log posts are unchanged.');});
 add('warning',async ({i,g,reply})=>reply(detail(findRecord(warningRows(g),i,'Warning'))));
 add('warningremove',async ({i,g,reply})=>{if(!i.options.getBoolean('confirm',true))return reply('Canceled.');const c=findRecord(warningRows(g),i,'Warning');g.cases=g.cases.filter(x=>x.id!==c.id);store.save();return reply('Warning #'+c.id+' deleted locally. Discord log posts are unchanged.');});
 add('warningcount',async ({i,g,reply})=>{const id=i.options.getUser('user',true).id;return reply('Retained warnings: '+warningRows(g).filter(c=>c.target===id).length);});
 add('warningedit',async ({i,g,reply})=>{const c=findRecord(warningRows(g),i,'Warning');const reason=i.options.getString('reason',true).trim();if(!reason)err('Enter a corrected reason.');c.reason=safeText(reason);c.editedBy=i.user.id;c.editedAt=Date.now();store.save();await sendLog(i.guild,'Warning #'+c.id+' reason corrected by '+i.user.id+'.');return reply('Warning #'+c.id+' reason corrected locally. Earlier Discord log posts are unchanged.');});
 add('warningstats',async ({g,reply})=>{const rows=warningRows(g);return reply('Retained warnings: '+rows.length+'\nDistinct warned users: '+new Set(rows.map(c=>c.target).filter(Boolean)).size);});
 add('warningsearch',async ({i,g,reply})=>{const q=normalizePhrase(i.options.getString('query',true));if(!q)err('Enter search text.');const rows=warningRows(g).filter(c=>normalizePhrase(c.reason).includes(q));return reply(rows.slice(-10).reverse().map(c=>fmtCase(c)+'\n'+c.reason).join('\n')||'No matching warnings.');});
 add('warningexport',async ({i,g,reply})=>{const id=i.options.getUser('user',true).id;return reply(fileReply('hexo-security-warnings.json',warningRows(g).filter(c=>c.target===id)));});
 if(Object.keys(handlers).length!==commands.length||commands.some(c=>!handlers[c.name]))throw Error('Command registry and implementations differ.');

 // Each interaction gets a private reply by default; raw tokens and unexpected exceptions never go to Discord.
 client.on(Events.InteractionCreate,async i=>{
  if(!i.isChatInputCommand()||!i.inGuild()||!i.guild||!i.memberPermissions)return;
  const n=i.commandName,def=byName.get(n);if(!def)return;
  if(!cmdLimit.allow(i.guildId+':'+i.user.id,1500)){await i.reply({content:'Please wait a moment before using another command.',flags:MessageFlags.Ephemeral}).catch(()=>{});return;}
  if(def.permission&&!perms(i).has(def.permission)){await i.reply({content:'You do not have the required permission.',flags:MessageFlags.Ephemeral}).catch(()=>{});return;}
  try{
   await i.deferReply({flags:MessageFlags.Ephemeral});
   const reply=content=>i.editReply(typeof content==='string'?{content:limited(content),allowedMentions:NO_MENTIONS}:{...content,allowedMentions:NO_MENTIONS});
   await handlers[n]({i,n,g:store.get(i.guildId),reply});
  }catch(e){console.error('Command failed:',n,e.code||e.name||'Error');const content=e.userFacing?e.message:'Request failed. Check the bot’s role, Discord permissions and hosting console.';if(i.deferred||i.replied)await i.editReply({content,allowedMentions:NO_MENTIONS}).catch(()=>{});else await i.reply({content,flags:MessageFlags.Ephemeral}).catch(()=>{});}
 });

 async function moderateMessage(m,{edited=false}={}){
  if(!m.guild||m.author?.bot||m.webhookId||!m.member||m.system)return;
  const g=store.get(m.guild.id),c=g.config;
  if(!c.enabled||autoExempt(m.member,c,m.channel.id,m.channel.parentId))return;
  const key=m.guild.id+':'+m.author.id;
  const rate=edited?0:(c.spam.mode!=='off'?rates.hit(key,10000):0);
  const mentionIds=new Set([...m.mentions.users.keys(),...m.mentions.roles.keys()]);
  let duplicateRate=0;const normalized=config.contentIntent&&c.duplicate.mode!=='off'&&!edited?normalizePhrase(m.content||''):'';
  if(normalized)duplicateRate=duplicates.hit(key+':'+createHash('sha256').update(normalized).digest('hex'),20000);
  const hit=detect(c,{content:m.content||'',duplicateRate,attachments:m.attachments?.size||0,mentions:mentionIds.size,mentionEveryone:m.mentions.everyone,rate,hasContent:config.contentIntent});
  if(!hit)return;
  let outcome='Alert only';
  const allowed=hit.mode!=='alert'&&actionLimit.allow(key,1500);
  if(hit.mode!=='alert'&&allowed){
   if(m.deletable){try{await m.delete();outcome='Message deleted';}catch{outcome='Delete failed';}}else outcome='Missing delete permission';
   if(hit.mode==='timeout'){
    if(m.member.moderatable){
     if((m.member.communicationDisabledUntilTimestamp||0)>Date.now()+ACTION_TIMEOUT)outcome+='; longer timeout preserved';
     else if(actionLimit.allow('timeout:'+key,30000)){try{await m.member.timeout(ACTION_TIMEOUT,'Hexo Security: '+hit.rules.join(', '));outcome+='; timed out 5 min';}catch{outcome+='; timeout failed';}}
    }else outcome+='; member not moderatable';
   }
  }else if(hit.mode!=='alert')outcome='Action rate-limited';
  if(alertLimit.allow('message:'+key,10000)&&alertLimit.allow('guild-message:'+m.guild.id,500)){
   await record(m.guild,{type:'automod',target:m.author.id,channel:m.channel.id,reason:hit.rules.join(', '),outcome});
  }
 }
 const eventError=(label,e)=>console.error(label,e.code||e.name||'Error');
 client.on(Events.MessageCreate,m=>moderateMessage(m).catch(e=>eventError('Message protection failed',e)));
 client.on(Events.MessageUpdate,(old,m)=>moderateMessage(m,{edited:true}).catch(e=>eventError('Edited-message protection failed',e)));
 client.on(Events.GuildMemberAdd,async m=>{
  try{
   const c=store.get(m.guild.id).config;
   if(m.user.bot){if(c.botJoinAlerts&&alertLimit.allow('bot-join:'+m.guild.id,3000))await record(m.guild,{type:'bot join alert',target:m.id,reason:'Bot account joined the server',outcome:'Alert only'});return;}
   joins.hit(m.guild.id,Math.max(120000,c.raid.seconds*1000));
   const recent=joins.count(m.guild.id,c.raid.seconds*1000);
   if(c.raid.enabled&&recent>=c.raid.joins&&alertLimit.allow('raid:'+m.guild.id,Math.max(30000,c.raid.seconds*1000)))await record(m.guild,{type:'rapid join alert',reason:recent+' human joins within '+c.raid.seconds+' seconds',outcome:'Alert only'});
   if(c.ageDays&&Date.now()-m.user.createdTimestamp<c.ageDays*DAY&&alertLimit.allow('age:'+m.guild.id,3000))await record(m.guild,{type:'new account alert',target:m.id,reason:'Account younger than '+c.ageDays+' days',outcome:'Alert only'});
  }catch(e){eventError('Join tracking failed',e);}
 });
 client.on(Events.GuildDelete,g=>{if(g.available===false)return;try{store.remove(g.id);}catch(e){eventError('Guild cleanup failed',e);}});
 client.once(Events.ClientReady,c=>console.log('Hexo Security ready: '+c.user.tag+' | '+commands.length+' commands'));
 client.on(Events.Error,e=>eventError('Discord client error',e));
 const maintenance=setInterval(()=>{try{rates.prune();duplicates.prune();joins.prune();cmdLimit.prune();actionLimit.prune();alertLimit.prune();logLimit.prune();store.prune();}catch(e){eventError('Storage maintenance failed',e);}},60000);maintenance.unref();
 return {client,get recentActions(){return recentActions;},stop(){clearInterval(maintenance);client.destroy();}};
}
