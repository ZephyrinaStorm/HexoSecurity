import fs from 'node:fs';
import path from 'node:path';
import {normalize,pruneCases} from './core.js';
export class Store {
 constructor(dir){this.dir=path.resolve(dir);fs.mkdirSync(this.dir,{recursive:true,mode:0o700});this.file=path.join(this.dir,'security.json');this.data={};if(fs.existsSync(this.file)){this.data=JSON.parse(fs.readFileSync(this.file,'utf8'));if(!this.data||Array.isArray(this.data)||typeof this.data!=='object')throw Error('Invalid security database. Restore a valid backup.');}for(const g of Object.values(this.data)){g.config=normalize(g.config);g.cases??=[];g.nextCase??=1;g.locks??={};pruneCases(g);} }
 get(id){if(!/^\d{17,20}$/.test(id))throw Error('Invalid guild ID');return this.data[id]??={config:normalize({}),cases:[],nextCase:1,locks:{}};}
 save(){const tmp=this.file+'.tmp';fs.writeFileSync(tmp,JSON.stringify(this.data,null,2),{mode:0o600});fs.renameSync(tmp,this.file);}
 prune(){for(const g of Object.values(this.data))pruneCases(g);this.save();}
 remove(id){if(Object.hasOwn(this.data,id)){delete this.data[id];this.save();}}
}
