// Flo's own Game Master pictures: which one a choice shows, and the page that manages them.
// A picture depends only on the game, the era and the period: nothing else of a campaign is read.
(function(){
const GAMES=[['starwars','starwars','Star Wars',[
  ['old-republic','Old Republic',['Mandalorian Wars',"Revan's Empire",'Galactic Cold War']],
  ['galactic-republic','Galactic Republic',['The High Republic','The Galactic Crisis','The Clone Wars']],
  ['galactic-empire','Galactic Empire',['The Imperial Consolidation','The Age of Rebellion','The Galactic Civil War']],
  ['new-republic','New Republic',['The Imperial Remnant','The Outer Rim Frontier','The First Order']]]],
 ['dnd','dnd','Dungeons & Dragons',[['adnd-2e','AD&D 2e · 2.5 style'],['3-5','D&D 3.5'],['5e','D&D 5e']]],
 ['middle','middle-earth','Middle-Earth',[['fall-of-arthedain','The Fall of Arthedain'],['long-twilight','The Long Twilight'],['war-of-the-ring','The War of the Ring']]],
 ['cyberpunk','cyberpunk','Cyberpunk',[['blade-runner','Blade Runner'],['night-city','Night City']]]];
const nameOf=text=>text.toLowerCase().replace(/^the /,'').replace(/'/g,'').replace(/ /g,'-');
const GM_SLOTS=GAMES.flatMap(([world,key,label,eras])=>[{slot:key,label,world,era:'',period:''},
 ...eras.flatMap(([part,era,periods=[]])=>[{slot:key+'-'+part,label:era,world,era,period:''},
  // Only Star Wars has periods inside an era.
  ...periods.map(period=>({slot:key+'-'+(period.startsWith('The First')?'first-order':nameOf(period)),label:period,world,era,period}))])]);

const TYPES='.jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp',MAX=8000000;
const NOT_AN_IMAGE='This file is not a JPEG, PNG or WebP image.';
// Shown over the gradient of a game without a picture; the book is for a game of the player's own.
const DRAWN={
 starwars:'<circle cx="12" cy="12" r="5.5"/><path d="M17.2 9.9c3 .1 4.9.7 5 1.7.2 1.8-4.9 4.1-10.6 4.9S1.6 16.3 1.5 14.5c-.1-1.1 1.8-2.4 4.9-3.4"/>',
 dnd:'<path d="M12 2.5 20.5 7.3v9.4L12 21.5l-8.5-4.8V7.3ZM12 7.5l4.8 8H7.2ZM12 2.5v5M3.5 7.3l3.7 8.2M20.5 7.3l-3.7 8.2M7.2 15.5 12 21.5l4.8-6"/>',
 middle:'<path d="M2.5 19.5 9 6.5l4.2 8 2.3-4 6 9ZM6.8 11l2.2 1.8 2.2-1.8"/>',
 cyberpunk:'<path d="M6.5 6.5h11v11h-11ZM10 10h4v4h-4ZM9.5 3v3.5M14.5 3v3.5M9.5 17.5V21M14.5 17.5V21M3 9.5h3.5M3 14.5h3.5M17.5 9.5H21M17.5 14.5H21"/>'};
const icon=world=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">'+(DRAWN[world]||'<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21.5v-16Z"/>')+'</svg>';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let pictures=null,loading=null,busy=false,stop=false,report=null;

const shown=()=>window.viAppearance.get().pictures;
const url=(slot,thumb)=>'/api/gm-pictures/'+slot+'?rev='+pictures[slot]+(thumb?'&thumb=1':'');
function keep(data){pictures=data.pictures;upgrade();redraw()}
function load(){return loading??=api('/api/gm-pictures').then(keep).catch(error=>{loading=null;throw error})}
// The period, then its era, then the game. A name that matches nothing falls to the next level.
function chain({world='starwars',era,period}){
 const own=GM_SLOTS.filter(x=>x.world===world);
 return [period&&own.find(x=>x.era===era&&x.period===period),era&&own.find(x=>x.era===era&&!x.period),own.find(x=>!x.era)].filter(Boolean);
}
const slotFor=choice=>chain(choice).find(x=>pictures?.[x.slot])?.slot||null;

const image=(slot,large)=>'<img alt="" loading="lazy" src="'+url(slot,!large)+'">';
const cover=value=>/^data:image\/jpeg;base64,[a-z0-9+/=]+$/i.test(value||'')?'<img alt="" class="gm-cover" src="'+value+'">':'';
function html({world='starwars',era,period}={},{large=false,cover:own=''}={}){
 if(!shown())return cover(own);
 if(!pictures)load().catch(()=>{});
 const slot=slotFor({world,era,period});
 return '<span class="gm-picture gm-world-'+esc(world)+'" data-picture="'+esc(JSON.stringify({world,era,period,large}))+'">'+
  (slot?image(slot,large):cover(own)||icon(world))+'</span>';
}
// Changes the picture of one era from its own card.
function control({world,era}){
 if(!shown())return '';
 const {slot,label}=GM_SLOTS.find(x=>x.world===world&&x.era===era&&!x.period);
 return '<div class="gm-pic-own"><button type="button" class="gm-btn" data-pic="own" aria-label="Change picture" title="Change picture"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 5h16v14H4ZM4 16l5-5 4 4 2.5-2.5L20 17M15 9h.01"/></svg></button><input type="file" hidden accept="'+TYPES+'" data-pic-file="'+slot+'" aria-label="Picture for '+esc(label)+'"></div>';
}
// What was drawn before the list of pictures arrived gets its picture in place.
function upgrade(){
 for(const node of document.querySelectorAll('.gm-picture[data-picture]')){
  const choice=JSON.parse(node.dataset.picture),slot=slotFor(choice);
  if(slot&&shown())node.innerHTML=image(slot,choice.large);
 }
}

function place(row){
 const has=pictures?.[row.slot],other=chain(row).find(x=>x!==row&&x.slot!==row.slot&&pictures?.[x.slot]);
 return '<article class="gm-card gm-pic-place" data-slot="'+row.slot+'"><span class="gm-pic-thumb">'+
  (has?image(row.slot):'<small>'+(other?'Uses '+esc(other.label):'No picture')+'</small>')+
  '</span><div><b>'+esc(row.label)+'</b><small class="gm-pic-file">'+row.slot+'</small></div>'+
  '<div class="gm-row"><button class="gm-btn" data-pic="change">Change picture</button>'+
  (has?'<button class="gm-btn" data-pic="remove">Remove picture</button>':'')+
  '</div><input type="file" hidden accept="'+TYPES+'" data-pic-file="'+row.slot+'" aria-label="Picture for '+esc(row.label)+'"></article>';
}
const group=(title,content)=>'<fieldset><legend>'+esc(title)+'</legend>'+content+'</fieldset>';
function reportView(){
 if(!report)return '';
 const names=list=>'<ul>'+list.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul>';
 const clashes=Object.entries(report.clash);
 return '<section class="gm-card gm-import" aria-label="Import" aria-live="polite"><b>'+(busy?'Importing… ':'')+
  report.saved+(report.saved===1?' picture':' pictures')+' saved</b>'+
  (report.filled.length?group('Already has a picture',report.filled.map((x,i)=>'<div class="gm-row"><span>'+esc(x.file.name)+'</span><label><input type="checkbox" data-pic-replace="'+i+'" '+(x.replace?'checked':'')+'> Replace</label></div>').join('')):'')+
  clashes.map(([slot,x])=>group('Two files for '+slot,x.files.map((file,i)=>'<label><input type="radio" name="pic-'+slot+'" data-pic-pick="'+slot+'" value="'+i+'" '+(x.pick===i?'checked':'')+'> '+esc(file.name)+'</label>').join(''))).join('')+
  (report.unknown.length?group('Unknown name',names(report.unknown)):'')+
  Object.entries(report.errors).map(([message,list])=>group(message,names(list))).join('')+
  (report.filled.length||clashes.length?'<div class="gm-row"><button class="gm-btn primary" data-pic="choices" '+(busy?'disabled':'')+'>Save choices</button></div>':'')+
  '</section>';
}
function body(){
 return '<div class="gm-top"><button class="gm-btn" data-act="home">← Campaigns</button><h2>Pictures</h2>'+
  '<button class="gm-btn'+(report?.filled.length||report&&Object.keys(report.clash).length?'':' primary')+'" data-pic="import" '+(busy?'disabled':'')+'>Import pictures</button>'+
  '<input type="file" hidden multiple accept="'+TYPES+'" data-pic-import aria-label="Picture files"></div>'+
  '<p class="gm-muted">Name a file after its place, for example dnd.jpg. JPEG, PNG or WebP, 8 MB at most. These pictures are not in the daily backup: keep your originals.</p>'+
  reportView()+(pictures?GAMES.map(([world,,label])=>{
   const rows=GM_SLOTS.filter(x=>x.world===world);
   return '<section class="gm-pic-game"><div class="gm-top"><h3>'+esc(label)+'</h3><span class="gm-muted gm-pic-count">'+
    rows.filter(x=>pictures[x.slot]).length+' of '+rows.length+'</span></div>'+rows.map(place).join('')+'</section>';
  }).join(''):'<p class="gm-muted">Loading pictures…</p>');
}
function redraw(){
 const page=document.querySelector('.gm-pictures-page');if(!page)return;
 const focused=page.contains(document.activeElement)&&document.activeElement;
 const slot=focused&&focused.closest('[data-slot]')?.dataset.slot,action=focused&&focused.dataset.pic;
 page.innerHTML=body();
 if(action)page.querySelector((slot?'[data-slot="'+slot+'"] ':'')+'[data-pic="'+action+'"]')?.focus({preventScroll:true});
}
// Drawn by Game Master as one of its views. The list is read again each time the page is opened.
// A picture still being saved after the page was left keeps its report.
function open(){return '<div class="gm-pictures-page">'+body()+'</div>'}
function enter(){if(!busy)report=null;loading=null;load().catch(error=>toast(error.message))}

const post=data=>api('/api/gm-pictures',{method:'POST',body:JSON.stringify(data)}).then(keep);
const base64=file=>new Promise((done,fail)=>{const r=new FileReader();r.onload=()=>done(r.result.split(',')[1]);r.onerror=fail;r.readAsDataURL(file)});
async function check(file){
 if(file.size>MAX)throw Error('The picture is larger than 8 MB.');
 const b=new Uint8Array(await file.slice(0,12).arrayBuffer()),text=String.fromCharCode(...b);
 if(!(b[0]===255&&b[1]===216&&b[2]===255)&&!text.startsWith('\x89PNG\r\n\x1a\n')&&!/^RIFF....WEBP/s.test(text))throw Error(NOT_AN_IMAGE);
}
async function save(slot,file){
 await check(file);
 const bitmap=await createImageBitmap(file).catch(()=>{throw Error(NOT_AN_IMAGE)});
 const scale=Math.min(1,640/Math.max(bitmap.width,bitmap.height));
 const canvas=document.createElement('canvas');
 canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
 const ctx=canvas.getContext('2d');
 ctx.fillStyle=getComputedStyle(document.documentElement).getPropertyValue('--vi-bg').trim();
 ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();
 await post({op:'set',slot,data:await base64(file),thumb:canvas.toDataURL('image/jpeg',.8).split(',')[1]});
}
function failed(name,error){(report.errors[error.message]??=[]).push(name)}
// One after the other: a failure does not stop the next ones.
async function saveAll(jobs){
 busy=true;stop=false;redraw();
 for(const {slot,file} of jobs){
  if(stop)break;
  try{await save(slot,file);report.saved++}catch(error){failed(file.name,error)}
  redraw();
 }
 busy=false;redraw();
}
async function importFiles(files){
 if(busy||!files.length)return;
 try{await load()}catch(error){return toast(error.message)}
 report={saved:0,filled:[],clash:{},unknown:[],errors:{}};
 const places=new Map();
 for(const file of files){
  const match=/^(.+)\.(jpe?g|png|webp)$/i.exec(file.name),slot=match?.[1].toLowerCase();
  if(!GM_SLOTS.some(x=>x.slot===slot)){report.unknown.push(file.name);continue}
  try{await check(file);places.set(slot,[...places.get(slot)||[],file])}catch(error){failed(file.name,error)}
 }
 const jobs=[];
 for(const [slot,list] of places){
  if(list.length>1)report.clash[slot]={files:list};
  else if(pictures[slot])report.filled.push({slot,file:list[0]});
  else jobs.push({slot,file:list[0]});
 }
 await saveAll(jobs);
}
async function saveChoices(){
 if(busy)return;
 const jobs=report.filled.filter(x=>x.replace);
 report.filled=report.filled.filter(x=>!x.replace);
 for(const [slot,x] of Object.entries(report.clash)){
  if(x.pick===undefined)continue;
  // A filled place is asked about once more, as for a single file.
  (pictures[slot]?report.filled:jobs).push({slot,file:x.files[x.pick]});
  delete report.clash[slot];
 }
 await saveAll(jobs);
}
async function remove(slot){
 const label=GM_SLOTS.find(x=>x.slot===slot).label;
 if(!await confirmAction('Remove picture?','The picture of '+label+' is removed from Vi Studio. Your original file is not touched.'))return;
 try{await post({op:'remove',slot})}catch(error){toast(error.message)}
}
// Asked before the page is left while pictures are still being saved.
async function leave(){
 if(!busy)return true;
 const ok=await confirmAction('Stop importing?','Pictures already saved are kept. The others are not imported.');
 if(ok)stop=true;
 return ok;
}
document.addEventListener('click',event=>{
 const button=event.target.closest('.gm-pictures-page [data-pic],.gm-pic-own [data-pic]');if(!button)return;
 const action=button.dataset.pic,row=button.closest('[data-slot]');
 if(action==='own')button.nextElementSibling.click();
 else if(action==='import')button.parentElement.querySelector('[data-pic-import]').click();
 else if(action==='change'&&!busy)row.querySelector('[data-pic-file]').click();
 else if(action==='remove'&&!busy)remove(row.dataset.slot);
 else if(action==='choices')saveChoices();
});
document.addEventListener('change',event=>{
 const t=event.target;if(!t.closest('.gm-pictures-page,.gm-pic-own'))return;
 if(t.matches('[data-pic-import]'))importFiles([...t.files]);
 else if(t.matches('[data-pic-file]')&&t.files[0])save(t.dataset.picFile,t.files[0]).catch(error=>toast(error.message));
 else if(t.dataset.picReplace!==undefined)report.filled[t.dataset.picReplace].replace=t.checked;
 else if(t.dataset.picPick)report.clash[t.dataset.picPick].pick=Number(t.value);
});
addEventListener('beforeunload',event=>{if(busy)event.preventDefault()});

window.GM_SLOTS=GM_SLOTS;
window.gmPictures={load,html,control,slotFor,open,enter,leave};
})();
