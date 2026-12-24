import {enableGlobalRegistration} from './global-registration.js';
import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {commands,catalog,inviteUrl,registration} from './src/commands.js';
import {Store} from './src/store.js';
import {createBot} from './src/bot.js';

const here=path.dirname(fileURLToPath(import.meta.url));
const validUrl=(value,host,pathname)=>{try{let u=new URL(value);return u.protocol==='https:'&&(!host||u.hostname===host)&&(!pathname||u.pathname===pathname)?u.href:'';}catch{return ''}};
const env=process.env;
const clientId=/^\d{17,20}$/.test(env.CLIENT_ID||'')?env.CLIENT_ID:'';
const settings={memberIntent:env.ENABLE_MEMBER_INTENT!=='false',contentIntent:env.ENABLE_MESSAGE_CONTENT!=='false',invite:validUrl(env.BOT_INVITE_URL,'discord.com','/oauth2/authorize'),support:validUrl(env.SUPPORT_URL)||'https://discord.gg/u8djrkuZja',github:validUrl(env.GITHUB_URL),development:validUrl(env.DEVELOPMENT_URL)};
const store=new Store(env.DATA_DIR||path.join(here,'data'));
const bot=createBot({store,config:settings});
enableGlobalRegistration(bot.client, registration);
const app=express();app.disable('x-powered-by');
app.use((req,res,next)=>{res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','strict-origin-when-cross-origin');res.setHeader('X-Frame-Options','DENY');res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");next();});
app.get('/api/info',(req,res)=>{res.set('Cache-Control','no-store').json({name:'Hexo Security',version:'1.1.1',online:bot.client.isReady(),clientId:bot.client.user?.id||clientId,inviteUrl:settings.invite||inviteUrl(bot.client.user?.id||clientId),supportUrl:settings.support,githubUrl:settings.github,developmentUrl:settings.development,commandCount:commands.length,serverCount:bot.client.isReady()?bot.client.guilds.cache.size:null});});
app.get('/api/commands',(req,res)=>res.json(catalog()));
app.get('/healthz',(req,res)=>res.json({website:'ok',discord:bot.client.isReady()?'online':'offline'}));
app.use(express.static(path.join(here,'public'),{extensions:['html'],dotfiles:'deny',index:'index.html'}));
app.use((req,res)=>res.status(404).send('Page not found.'));
const port=Number(env.PORT||3000);if(!Number.isInteger(port)||port<1||port>65535)throw Error('Invalid PORT');
const server=app.listen(port,'0.0.0.0',()=>console.log('Hexo Security website listening on port '+port));
if(env.DISCORD_TOKEN){bot.client.login(env.DISCORD_TOKEN).catch(e=>{console.error('Discord login failed:',e.code||e.name||'Error');});}else console.log('Website-only mode: configure DISCORD_TOKEN to bring the bot online.');
let stopping=false;function stop(){if(stopping)return;stopping=true;bot.stop();server.close(()=>process.exit(0));setTimeout(()=>process.exit(0),5000).unref();}
process.on('SIGTERM',stop);process.on('SIGINT',stop);
