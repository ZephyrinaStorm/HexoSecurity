const local=window.HEXO_SITE||{};
const search=document.querySelector('#search'),category=document.querySelector('#category'),count=document.querySelector('#results');
function filter(){
 const q=(search?.value||'').trim().toLowerCase(),cat=category?.value||'';
 let total=0;
 for(const group of document.querySelectorAll('[data-category]')){
  let shown=0;
  for(const command of group.querySelectorAll('[data-command]')){
   const visible=(!cat||cat===group.dataset.category)&&(!q||command.textContent.toLowerCase().includes(q)||group.dataset.category.toLowerCase().includes(q));
   command.hidden=!visible;if(visible)shown++;
  }group.hidden=!shown;total+=shown;
 }
 if(count)count.textContent=total+' matching command'+(total===1?'':'s');
}
search?.addEventListener('input',filter);category?.addEventListener('change',filter);if(search)filter();
function setLink(selector,url,{invite=false}={}){
 if(!url)return false;
 try{const p=new URL(url);if(p.protocol!=='https:'||(invite&&(p.hostname!=='discord.com'||p.pathname!=='/oauth2/authorize')))return false;
  for(const a of document.querySelectorAll(selector)){a.href=p.href;a.hidden=false;}return true;
 }catch{return false;}
}
function update(d){
 if(setLink('[data-invite]',d.inviteUrl,{invite:true}))for(const el of document.querySelectorAll('[data-invite-pending]'))el.hidden=true;
 setLink('[data-support]',d.supportUrl);setLink('[data-github]',d.githubUrl);setLink('[data-development]',d.developmentUrl);
 const status=document.querySelector('#status');if(status&&typeof d.online==='boolean')status.textContent=d.online?'Bot online':'Bot offline';
}
update(local);
if(location.protocol!=='file:')fetch('./api/info',{headers:{Accept:'application/json'},signal:AbortSignal.timeout(5000)}).then(r=>{if(!r.ok||!r.headers.get('content-type')?.includes('application/json'))throw Error('Status unavailable');return r.json()}).then(update).catch(()=>{});
