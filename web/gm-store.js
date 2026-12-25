/* Game Master persistence. localStorage is the synchronous working copy; SQLite receives every saved change.
   `sync` records, per item, the database revision and the hash of the text last shared with it. */
(function(){
'use strict';
const LIBRARY='@library',PATH='/api/game-master/campaigns',shared=['settings','catalog','cardOrder','startLog','contexts','exams'];
function hash(text){
 let a=0xdeadbeef,b=0x41c6ce57;
 for(let i=0;i<text.length;i++){const c=text.charCodeAt(i);a=Math.imul(a^c,2654435761);b=Math.imul(b^c,1597334677)}
 a=Math.imul(a^a>>>16,2246822507)^Math.imul(b^b>>>13,3266489909);
 b=Math.imul(b^b>>>16,2246822507)^Math.imul(a^a>>>13,3266489909);
 return (b>>>0).toString(36)+(a>>>0).toString(36)+text.length.toString(36);
}
function items(s){
 const rows=new Map(s.campaigns.filter(c=>c&&typeof c.id==='string').map(c=>[c.id,JSON.stringify(c)]));
 const library={};for(const key of shared)if(s[key]!==undefined)library[key]=s[key];
 if(Object.keys(library).length)rows.set(LIBRARY,JSON.stringify(library));
 return rows;
}
// Replace contents without changing the reference held by an open game.
function assign(target,source){for(const key of Object.keys(target))if(!Object.hasOwn(source,key))delete target[key];return Object.assign(target,source)}
function mergeLibrary(s,other){
 if(other.settings)s.settings=[...(s.settings||[]),...other.settings.filter(x=>!(s.settings||[]).some(y=>y.id===x.id))];
 if(other.catalog)s.catalog={...other.catalog,...s.catalog};
 for(const key of ['cardOrder','startLog','contexts','exams'])if(other[key]&&!s[key])s[key]=other[key];
}
/* Combine database rows with the browser copy. Never discards content changed on both sides. */
function merge(s,base,remote,newId){
 const mine=items(s),next={...base},copies=[],seen=new Set();let changed=false;
 for(const row of remote){
  seen.add(row.id);
  const text=mine.get(row.id),known=base[row.id],clean=known&&text!==undefined&&hash(text)===known.hash,library=row.id===LIBRARY;
  if(row.deleted){
   if(text===undefined)delete next[row.id];
   else if(clean&&!library){s.campaigns=s.campaigns.filter(c=>c.id!==row.id);delete next[row.id];changed=true}
   else next[row.id]={rev:row.rev,hash:''};
   continue;
  }
  if(known&&known.rev===row.rev)continue;
  next[row.id]={rev:row.rev,hash:hash(row.data)};
  if(text===row.data)continue;
  const data=JSON.parse(row.data);changed=true;
  if(library){if(clean)for(const key of shared){if(data[key]===undefined)delete s[key];else s[key]=data[key]}else mergeLibrary(s,data)}
  else if(text===undefined)s.campaigns.push(data);
  else if(clean)assign(s.campaigns.find(c=>c.id===row.id),data);
  else copies.push({...data,id:newId(),name:(data.name||'Campaign')+' (other copy)'});
 }
 for(const id of Object.keys(next))if(!seen.has(id))delete next[id];
 s.campaigns.push(...copies);
 return {base:next,changed,copies:copies.length};
}
window.viGameStore=function({key,api,log,notify,busy,newId,delay=1000,retry=15000}){
 let base={},body='',text='',state='idle',timer=null,running=false,again=false,failed=false;
 const held=new Set();
 const post=data=>api(PATH,{method:'POST',body:JSON.stringify(data)});
 function load(){
  const raw=localStorage.getItem(key);if(!raw)return null;
  let parsed=null;try{parsed=JSON.parse(raw)}catch{/* Set aside below. */}
  if(!parsed||parsed.v!==1||!Array.isArray(parsed.campaigns)){
   // An unreadable copy is not an empty one: forget its revisions so nothing looks deleted.
   try{localStorage.setItem(key+'.unreadable',raw)}catch{/* The database copy is still intact. */}
   return {};
  }
  const {sync,...saved}=parsed;
  if(sync&&typeof sync==='object')base=sync;
  text=raw;body=JSON.stringify(saved);
  return saved;
 }
 function store(nextBody,nextBase){
  const value=Object.keys(nextBase).length?'{"sync":'+JSON.stringify(nextBase)+','+nextBody.slice(1):nextBody;
  localStorage.setItem(key,value);
  text=value;body=nextBody;base=nextBase;
 }
 // Throws when browser storage is unavailable, so the game can roll the action back.
 function write(s){store(JSON.stringify(s),base);plan(delay)}
 function plan(wait){
  if(state==='idle'||timer&&wait!==delay)return;
  clearTimeout(timer);timer=setTimeout(()=>{timer=null;(state==='ready'?push():pull()).catch(offline)},wait);
 }
 function offline(){if(!failed)log('Campaigns · Database unavailable · Kept in this browser',true);failed=true;plan(retry)}
 // Another window may have saved since. Its campaigns and its revisions belong together, so leave them.
 function remember(next){base=next;if(localStorage.getItem(key)===text)try{store(body,next)}catch{/* The next save records it. */}}
 let current=null,refresh=null;
 function connect(s,done){
  if(state!=='idle')return;
  current=s;refresh=done;state='waiting';pull().catch(offline);
 }
 async function pull(){
  if(running)return;running=true;
  try{
   if(body&&!Object.keys(base).length&&JSON.parse(body).campaigns.length)await post({op:'backup',data:body});
   const {items:remote}=await api(PATH);
   while(busy())await new Promise(resolve=>setTimeout(resolve,500));
   const before=JSON.stringify(current),result=merge(current,base,remote,newId);
   try{if(result.changed||body)store(JSON.stringify(current),result.base)}
   catch(e){assign(current,JSON.parse(before));throw e}
   state='ready';failed=false;log('Campaigns · Database connected · '+remote.filter(x=>!x.deleted&&x.id!==LIBRARY).length+' saved',false);
   if(result.copies)notify('Campaigns changed in two places. Both copies were kept.');
   if(result.changed)refresh();
  }finally{running=false}
  await push();
 }
 async function push(){
  if(running){again=true;return}
  running=true;
  try{
   do{
    again=false;if(!body)break;
    const saved=items(JSON.parse(body));let count=0;
    const share=async(id,request,done)=>{
     if(held.has(id))return;
     try{const {rev}=await post({id,rev:base[id]?.rev||0,...request});done({...base},rev);count++}
     catch(e){if(e.status!==409)throw e;held.add(id);notify('This campaign changed in another window. Reload Vi Studio to keep both copies.')}
    };
    for(const [id,data] of saved){
     const mark=hash(data);if(base[id]?.hash===mark)continue;
     await share(id,{op:'save',data},(next,rev)=>{next[id]={rev,hash:mark};remember(next)});
    }
    for(const id of Object.keys(base))if(!saved.has(id))
     await share(id,{op:'delete'},next=>{delete next[id];remember(next)});
    if(count)log('Campaigns · Database · '+count+' saved · OK',false);
    failed=false;
   }while(again);
  }finally{running=false}
 }
 return {load,write,connect};
};
})();
