/* Vi Studio · Game Master (solo play, step 1): campaigns, character sheet, checks with animated dice, journal. */
;(function(){
'use strict';
if(window.__viGm)return;window.__viGm=true;
const PACK={"name":"Star Wars","era_default":"Rebellion era: the Empire rules, the Rebellion is small and hunted.","attributes":[{"id":"might","name":"Might"},{"id":"reflex","name":"Reflex"},{"id":"grit","name":"Grit"},{"id":"wits","name":"Wits"},{"id":"insight","name":"Insight"},{"id":"presence","name":"Presence"}],"attribute_array":[3,2,1,1,0,-1],"skills":[{"id":"blasters","name":"Blasters","attr":"reflex"},{"id":"melee","name":"Melee","attr":"might"},{"id":"piloting","name":"Piloting","attr":"reflex"},{"id":"stealth","name":"Stealth","attr":"reflex"},{"id":"tech","name":"Tech","attr":"wits"},{"id":"medicine","name":"Medicine","attr":"wits"},{"id":"survival","name":"Survival","attr":"grit"},{"id":"persuasion","name":"Persuasion","attr":"presence"},{"id":"deception","name":"Deception","attr":"presence"},{"id":"perception","name":"Perception","attr":"insight"},{"id":"streetwise","name":"Streetwise","attr":"wits"},{"id":"lore","name":"Lore","attr":"wits"},{"id":"force","name":"The Force","attr":"insight"}],"dc":{"easy":8,"routine":10,"moderate":12,"hard":15,"very_hard":18,"heroic":21},"derived":{"vitality_base":12,"vitality_per_grit":2,"guard_base":10},"start_credits":200,"meters":[{"id":"light_dark","name":"Light and dark","min":-5,"max":5,"start":0,"low":"Dark","high":"Light"},{"id":"attention","name":"Imperial attention","min":0,"max":5,"start":0}],"force":{"trait":"force_sensitive","pool":3},"archetypes":[{"id":"smuggler","name":"Smuggler","summary":"A pilot with a past and a fast ship.","skill_ranks":{"piloting":2,"deception":1,"streetwise":1,"blasters":1},"gear":["blaster_pistol","comlink","padded_vest"],"trait":{"id":"always_an_exit","name":"Always an exit","text":"Once per scene the GM offers a way out of a bad spot, for a price."}},{"id":"bounty_hunter","name":"Bounty hunter","summary":"Tracks people for pay, with or without a badge.","skill_ranks":{"blasters":2,"survival":1,"perception":1,"streetwise":1},"gear":["blaster_rifle","vibroknife","comlink"],"trait":{"id":"patient_hunter","name":"Patient hunter","text":"Gain a clear lead when tracking a target you have studied."}},{"id":"rebel_operative","name":"Rebel operative","summary":"Quiet work for a hunted cause.","skill_ranks":{"stealth":2,"deception":1,"tech":1,"blasters":1},"gear":["blaster_pistol","datapad","comlink"],"trait":{"id":"cell_contact","name":"Cell contact","text":"The Rebellion has a contact on most worlds, who may help or be watched."}},{"id":"mechanic","name":"Mechanic","summary":"Keeps ships and droids alive on scrap and stubbornness.","skill_ranks":{"tech":3,"piloting":1,"lore":1},"gear":["toolkit","datapad","vibroknife"],"trait":{"id":"jury_rig","name":"Jury-rig","text":"Can attempt repairs with almost nothing, at a harder difficulty."}},{"id":"envoy","name":"Envoy","summary":"Talks for a living, in rooms where mistakes are fatal.","skill_ranks":{"persuasion":3,"lore":1,"perception":1},"gear":["datapad","comlink","padded_vest"],"trait":{"id":"silver_tongue","name":"Silver tongue","text":"Gain a clear lead when negotiating with someone who wants to be convinced."}},{"id":"hidden_adept","name":"Hidden adept","summary":"Force-sensitive and hiding it from an Empire that hunts them.","skill_ranks":{"force":2,"melee":1,"perception":1,"persuasion":1},"gear":["vibroknife","comlink"],"trait":{"id":"force_sensitive","name":"Force-sensitive","text":"Has a Force pool and access to the Force powers. Using them openly raises Imperial attention."}}],"items":[{"id":"blaster_pistol","name":"Blaster pistol","kind":"weapon","cost":150},{"id":"blaster_rifle","name":"Blaster rifle","kind":"weapon","cost":300},{"id":"vibroknife","name":"Vibroknife","kind":"weapon","cost":80},{"id":"lightsaber","name":"Lightsaber","kind":"weapon","cost":null},{"id":"padded_vest","name":"Padded vest","kind":"armor","cost":100,"guard":1},{"id":"combat_armor","name":"Combat armor","kind":"armor","cost":350,"guard":2},{"id":"comlink","name":"Comlink","kind":"gear","cost":25},{"id":"datapad","name":"Datapad","kind":"gear","cost":60},{"id":"toolkit","name":"Toolkit","kind":"gear","cost":90},{"id":"medpac","name":"Medpac","kind":"consumable","cost":50}],"scenario_seeds":[{"id":"cold_cargo","title":"Cold cargo","text":"A sealed crate that is warm to the touch and slightly too heavy. The buyer is late; someone else is on time."},{"id":"quiet_beacon","title":"The quiet beacon","text":"A dead cell's distress beacon switches on after two years of silence. Nobody who answered it last time came back."},{"id":"tarvos_debt","title":"Debt on Tarvos Station","text":"A debt you did not make comes due at a trading station where every door has a camera."}]};
const KEY='vi-studio-gm-v1';
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,6);
const fmt=n=>(n>0?'+':'')+n;
const d=n=>{const m=Math.floor(4294967296/n)*n;let x;do{x=crypto.getRandomValues(new Uint32Array(1))[0]}while(x>=m);return x%n+1};
const A=PACK.attributes,SK=PACK.skills,AR=PACK.archetypes;
const arch=id=>AR.find(a=>a.id===id)||AR[0];
const item=id=>PACK.items.find(i=>i.id===id)||{id:id,name:String(id).replace(/^custom:/,''),kind:'story'};
const dcLabel=k=>k.charAt(0).toUpperCase()+k.slice(1).replace('_',' ');
const DEG={critical:'Critical success',strong:'Strong success',success:'Success',fail:'Failure',complication:'Complication'};
const PRIO={smuggler:['reflex','presence','wits','grit','might','insight'],bounty_hunter:['reflex','grit','might','insight','wits','presence'],
  rebel_operative:['reflex','wits','presence','insight','grit','might'],mechanic:['wits','reflex','grit','insight','presence','might'],
  envoy:['presence','wits','insight','grit','reflex','might'],hidden_adept:['insight','reflex','presence','grit','might','wits']};

let S=load(),root=null,ui={view:'home',form:null,msg:null,skill:'stealth',dc:'moderate',mode:'',busy:false};
function load(){try{const s=JSON.parse(localStorage.getItem(KEY));if(s&&s.v===1&&Array.isArray(s.campaigns))return s}catch(e){}return{v:1,campaigns:[],current:null}}
function save(){try{localStorage.setItem(KEY,JSON.stringify(S))}catch(e){ui.msg={bad:1,t:'Could not save: browser storage is unavailable.'}}}
const cur=()=>S.campaigns.find(c=>c.id===S.current);

/* rules (same logic as backend/gm_rules.py) */
const mod=(sh,sk)=>sh.attrs[SK.find(s=>s.id===sk).attr]+(sh.skills[sk]||0);
const guard=sh=>PACK.derived.guard_base+sh.attrs.reflex+Math.max(0,...sh.inv.map(i=>item(i.id).guard||0));
function preset(a){const v=[...PACK.attribute_array].sort((x,y)=>y-x),o={};PRIO[a].forEach((k,i)=>{o[k]=v[i]});return o}
function newSheet(name,a,attrs){const ar=arch(a),hp=PACK.derived.vitality_base+PACK.derived.vitality_per_grit*attrs.grit;
  const sh={name:name,arch:a,attrs:attrs,skills:Object.fromEntries(SK.map(s=>[s.id,ar.skill_ranks[s.id]||0])),hp:hp,hpMax:hp,credits:PACK.start_credits,
    inv:ar.gear.map(id=>({id:id,qty:1})),meters:Object.fromEntries(PACK.meters.map(m=>[m.id,m.start]))};
  if(ar.trait.id===PACK.force.trait)sh.force={pool:PACK.force.pool,max:PACK.force.pool};return sh}
function check(sh,sk,dcName,mode){
  const dc=PACK.dc[dcName],m=mod(sh,sk),dice=[{sides:20,value:d(20)}];
  if(mode){dice.push({sides:20,value:d(20)});const v=dice.map(x=>x.value),k=mode==='adv'?Math.max(...v):Math.min(...v);let done=false;
    dice.forEach(x=>{if(!done&&x.value===k)done=true;else x.dropped=true})}
  const k=dice.find(x=>!x.dropped).value,total=k+m,gap=total-dc;
  const degree=k===20?'critical':(k===1||gap<=-5)?'complication':gap>=5?'strong':gap>=0?'success':'fail';
  return{label:SK.find(s=>s.id===sk).name+' check',expr:'1d20'+(m<0?'-':'+')+Math.abs(m)+(mode?(mode==='adv'?' with advantage':' with disadvantage'):''),
    dice:dice,modifier:m,total:total,dc:dc,degree:degree}}

/* views */
const opt=(rows,sel)=>rows.map(r=>'<option value="'+esc(r[0])+'"'+(String(r[0])===String(sel)?' selected':'')+'>'+esc(r[1])+'</option>').join('');
const msg=()=>ui.msg?'<p class="'+(ui.msg.bad?'gm-err':'gm-ok')+'" role="alert">'+esc(ui.msg.t)+'</p>':'';
function vHome(){
  return '<div class="gm-head"><h2>Game Master</h2><p>Play solo with a character sheet, dice and a journal. Campaigns are stored in this browser: export a backup now and then.</p></div>'+msg()+
  '<div class="gm-list">'+(S.campaigns.map(c=>'<article class="gm-card"><h3>'+esc(c.name)+'</h3><p class="gm-muted">'+esc(c.sheet.name)+', '+esc(arch(c.sheet.arch).name)+' · '+c.journal.length+' journal entries</p>'+
    '<div class="gm-row"><button class="gm-btn primary" data-act="open" data-id="'+c.id+'">Continue</button><button class="gm-btn" data-act="del" data-id="'+c.id+'">Delete</button></div></article>').join('')||
    '<p class="gm-muted">No campaign yet. Create one to build your character and start playing.</p>')+'</div>'+
  '<div class="gm-row"><button class="gm-btn primary" data-act="new">New campaign</button><button class="gm-btn" data-act="export">Export backup</button><button class="gm-btn" data-act="import">Import backup</button>'+
  '<input type="file" data-file accept="application/json,.json" hidden></div>'}
function vNew(){
  const f=ui.form,ar=arch(f.arch),vals=[...PACK.attribute_array].sort((a,b)=>b-a).filter((v,i,x)=>x.indexOf(v)===i);
  return '<div class="gm-head"><h2>New campaign</h2><p>'+esc(PACK.name)+'. '+esc(PACK.era_default)+'</p></div>'+msg()+
  '<div class="gm-card gm-form">'+
  '<label>Campaign name<input data-f="camp" value="'+esc(f.camp)+'" maxlength="80" placeholder="Optional"></label>'+
  '<label>Scenario<select data-f="seed">'+opt([['','Start with a blank page']].concat(PACK.scenario_seeds.map(s=>[s.id,s.title])),f.seed)+'</select></label>'+
  '<label>Character name<input data-f="name" value="'+esc(f.name)+'" maxlength="60"></label>'+
  '<label>Archetype<select data-f="arch">'+opt(AR.map(a=>[a.id,a.name]),f.arch)+'</select></label>'+
  '<p class="gm-muted">'+esc(ar.summary)+' <b>'+esc(ar.trait.name)+':</b> '+esc(ar.trait.text)+'</p>'+
  '<fieldset><legend>Attributes: use each value once ('+PACK.attribute_array.map(fmt).join(', ')+')</legend><div class="gm-attrs">'+
  A.map(a=>'<label>'+esc(a.name)+'<select data-a="'+a.id+'">'+vals.map(v=>'<option value="'+v+'"'+(f.attrs[a.id]===v?' selected':'')+'>'+fmt(v)+'</option>').join('')+'</select></label>').join('')+'</div></fieldset>'+
  '<div class="gm-row"><button class="gm-btn primary" data-act="create">Create campaign</button><button class="gm-btn" data-act="home">Cancel</button></div></div>'}
const steps=(k,list)=>list.map(n=>'<button class="gm-btn" data-act="adj" data-k="'+k+'" data-n="'+n+'" aria-label="'+(n>0?'Add ':'Remove ')+Math.abs(n)+'">'+fmt(n)+'</button>').join('');
function vPlay(){
  const c=cur(),sh=c.sheet,ar=arch(sh.arch);
  const left='<section class="gm-card"><h3>'+esc(sh.name)+'</h3><p class="gm-muted">'+esc(ar.name)+'. '+esc(ar.trait.name)+': '+esc(ar.trait.text)+'</p>'+
    '<div class="gm-stat"><span>Vitality</span><b>'+sh.hp+' / '+sh.hpMax+'</b></div><div class="gm-meter" role="progressbar" aria-valuenow="'+sh.hp+'" aria-valuemin="0" aria-valuemax="'+sh.hpMax+'"><i style="width:'+Math.round(100*sh.hp/sh.hpMax)+'%"></i></div>'+
    '<div class="gm-row">'+steps('hp',[-5,-1,1,5])+'</div>'+
    '<div class="gm-stat"><span>Guard</span><b>'+guard(sh)+'</b></div>'+
    '<div class="gm-stat"><span>Credits</span><b>'+sh.credits+'</b></div><div class="gm-row">'+steps('credits',[-50,-10,10,50])+'</div>'+
    (sh.force?'<div class="gm-stat"><span>Force pool</span><b>'+sh.force.pool+' / '+sh.force.max+'</b></div><div class="gm-row">'+steps('force',[-1,1])+'</div>':'')+
    PACK.meters.map(m=>'<div class="gm-stat"><span>'+esc(m.name)+(m.low?' ('+esc(m.low)+' / '+esc(m.high)+')':'')+'</span><b>'+fmt(sh.meters[m.id])+'</b></div><div class="gm-row">'+steps('m:'+m.id,[-1,1])+'</div>').join('')+'</section>'+
    '<section class="gm-card"><h3>Skills</h3><div class="gm-skills">'+SK.map(s=>'<button class="gm-chip" data-act="skill" data-id="'+s.id+'">'+esc(s.name)+' <b>'+fmt(mod(sh,s.id))+'</b></button>').join('')+'</div></section>'+
    '<section class="gm-card"><h3>Inventory</h3><ul class="gm-inv">'+sh.inv.map(i=>'<li><span>'+esc(item(i.id).name)+(i.qty>1?' ×'+i.qty:'')+'</span><button class="gm-btn" data-act="idel" data-id="'+esc(i.id)+'" aria-label="Remove one '+esc(item(i.id).name)+'">Remove</button></li>').join('')+'</ul>'+
    '<div class="gm-row"><select data-add>'+opt(PACK.items.filter(i=>i.cost!=null).map(i=>[i.id,i.name]),'')+'</select><button class="gm-btn" data-act="iadd">Add</button></div>'+
    '<div class="gm-row"><input data-c placeholder="Story item (a key, a map…)" maxlength="40"><button class="gm-btn" data-act="icustom">Add</button></div></section>';
  const right='<section class="gm-card"><h3>Roll a check</h3><p class="gm-muted">The GM asks for a check, you pick the skill and difficulty. Dice are rolled here, never by an AI.</p>'+
    '<div class="gm-row"><select data-r="skill" aria-label="Skill">'+opt(SK.map(s=>[s.id,s.name+' '+fmt(mod(sh,s.id))]),ui.skill)+'</select>'+
    '<select data-r="dc" aria-label="Difficulty">'+opt(Object.keys(PACK.dc).map(k=>[k,dcLabel(k)+' ('+PACK.dc[k]+')']),ui.dc)+'</select>'+
    '<select data-r="mode" aria-label="Mode">'+opt([['','Normal'],['adv','Advantage'],['dis','Disadvantage']],ui.mode)+'</select>'+
    '<button class="gm-btn primary" data-act="roll"'+(ui.busy?' disabled':'')+'>Roll</button></div></section>'+
    '<section class="gm-card"><h3>Journal</h3>'+
    '<div class="gm-row gm-note"><textarea data-j rows="2" placeholder="Write what happens…"></textarea><button class="gm-btn" data-act="note">Add</button></div>'+
    '<ol class="gm-log">'+(c.journal.map(e=>'<li class="deg-'+esc(e.degree||'')+'"><time>'+new Date(e.t).toTimeString().slice(0,5)+'</time><span>'+esc(e.text)+'</span></li>').join('')||'<li class="gm-muted">Nothing yet. Add a note or roll a check.</li>')+'</ol></section>';
  return '<div class="gm-top"><button class="gm-btn" data-act="home">Campaigns</button><strong>'+esc(c.name)+'</strong><span class="gm-muted">'+esc(PACK.era_default)+'</span></div>'+msg()+
    '<div class="gm-grid"><div class="gm-col">'+left+'</div><div class="gm-col">'+right+'</div></div>'}
function render(){if(!root)return;const v=ui.view==='play'&&!cur()?'home':ui.view;root.innerHTML=v==='new'?vNew():v==='play'?vPlay():vHome()}

/* actions */
function onClick(e){
  const b=e.target.closest('[data-act]');if(!b)return;const a=b.dataset.act,c=cur(),sh=c&&c.sheet;
  if(a!=='roll'&&a!=='export')ui.msg=null;
  if(a==='home'){ui.view='home'}
  else if(a==='new'){ui.form={camp:'',seed:PACK.scenario_seeds[0].id,name:'',arch:AR[0].id,attrs:preset(AR[0].id)};ui.view='new'}
  else if(a==='create'){const f=ui.form,vals=A.map(x=>f.attrs[x.id]).sort((x,y)=>x-y).join(),want=[...PACK.attribute_array].sort((x,y)=>x-y).join();
    if(!f.name.trim())ui.msg={bad:1,t:'Give your character a name.'};
    else if(vals!==want)ui.msg={bad:1,t:'Use each attribute value exactly once: '+PACK.attribute_array.map(fmt).join(', ')+'.'};
    else{const seed=PACK.scenario_seeds.find(s=>s.id===f.seed),n=f.name.trim();
      const camp={id:uid(),name:f.camp.trim()||n+'’s story',created:Date.now(),seed:f.seed,sheet:newSheet(n,f.arch,Object.assign({},f.attrs)),journal:[]};
      if(seed)camp.journal.push({t:Date.now(),kind:'note',text:'Scenario: '+seed.title+'. '+seed.text});
      S.campaigns.unshift(camp);S.current=camp.id;ui.view='play';save()}}
  else if(a==='open'){S.current=b.dataset.id;ui.view='play';save()}
  else if(a==='del'){if(confirm('Delete this campaign and its journal? This cannot be undone.')){S.campaigns=S.campaigns.filter(x=>x.id!==b.dataset.id);save()}}
  else if(a==='adj'){const n=+b.dataset.n,k=b.dataset.k;
    if(k==='hp')sh.hp=Math.max(0,Math.min(sh.hpMax,sh.hp+n));
    else if(k==='credits')sh.credits=Math.max(0,sh.credits+n);
    else if(k==='force'&&sh.force)sh.force.pool=Math.max(0,Math.min(sh.force.max,sh.force.pool+n));
    else if(k.slice(0,2)==='m:'){const m=PACK.meters.find(x=>x.id===k.slice(2));sh.meters[m.id]=Math.max(m.min,Math.min(m.max,sh.meters[m.id]+n))}
    save()}
  else if(a==='skill'){ui.skill=b.dataset.id}
  else if(a==='iadd'){const id=root.querySelector('[data-add]').value,r=sh.inv.find(i=>i.id===id);if(r)r.qty++;else sh.inv.push({id:id,qty:1});save()}
  else if(a==='icustom'){const t=root.querySelector('[data-c]').value.trim().slice(0,40);if(t){const id='custom:'+t,r=sh.inv.find(i=>i.id===id);if(r)r.qty++;else sh.inv.push({id:id,qty:1});save()}}
  else if(a==='idel'){const r=sh.inv.find(i=>i.id===b.dataset.id);if(r){r.qty--;sh.inv=sh.inv.filter(i=>i.qty>0);save()}}
  else if(a==='note'){const t=root.querySelector('[data-j]').value.trim();if(t){c.journal.unshift({t:Date.now(),kind:'note',text:t});save()}}
  else if(a==='roll'){return doRoll(c)}
  else if(a==='export'){return exportData()}
  else if(a==='import'){return root.querySelector('[data-file]').click()}
  render()}
function onInput(e){
  const t=e.target;
  if(t.dataset.f&&ui.form){ui.form[t.dataset.f]=t.value;if(t.dataset.f==='arch'&&e.type==='change'){ui.form.attrs=preset(t.value);render()}}
  else if(t.dataset.a&&ui.form){ui.form.attrs[t.dataset.a]=+t.value}
  else if(t.dataset.r){ui[t.dataset.r]=t.value}
  else if(t.dataset.file&&t.files&&t.files[0]){importData(t.files[0]);t.value=''}}
async function doRoll(c){
  if(!c||ui.busy)return;ui.busy=true;render();
  const p=check(c.sheet,ui.skill,ui.dc,ui.mode);
  try{if(window.ViDice)await window.ViDice.show(p)}catch(e){}
  c.journal.unshift({t:Date.now(),kind:'roll',degree:p.degree,text:p.label+' vs '+ui.dc.replace('_',' ')+' ('+p.dc+'): '+p.total+'. '+DEG[p.degree]+'.'});
  save();ui.busy=false;render()}
function exportData(){
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(S,null,1)],{type:'application/json'}));
  a.download='vi-studio-gm-backup-'+new Date().toISOString().slice(0,10)+'.json';document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(a.href),1500)}
function importData(file){
  file.text().then(txt=>{
    const j=JSON.parse(txt);if(!j||j.v!==1||!Array.isArray(j.campaigns))throw new Error('x');
    let n=0;j.campaigns.forEach(c=>{if(c&&typeof c.id==='string'&&c.sheet&&c.sheet.attrs&&Array.isArray(c.journal)&&!S.campaigns.some(x=>x.id===c.id)){S.campaigns.push(c);n++}});
    save();ui.msg={t:n?'Imported '+n+' campaign'+(n>1?'s':'')+'.':'Nothing new to import.'};render()
  }).catch(()=>{ui.msg={bad:1,t:'This file is not a Vi Studio Game Master backup.'};render()})}

/* mount: replaces the placeholder whenever the Game Master page is shown */
const route=()=>{const n=document.querySelector('#primary-nav .nav-item.active');return n&&n.dataset.route};
function sync(){
  const v=document.getElementById('view');if(!v||route()!=='game-master'||v.querySelector('#gm-root'))return;
  root=document.createElement('div');root.id='gm-root';root.className='gm-root';
  root.addEventListener('click',onClick);root.addEventListener('input',onInput);root.addEventListener('change',onInput);
  const soon=document.querySelector('[data-route="game-master"] .nav-soon');if(soon)soon.remove();
  v.replaceChildren(root);render()}
let tm=0;const later=()=>{clearTimeout(tm);tm=setTimeout(sync,40)};
function start(){
  const v=document.getElementById('view'),n=document.getElementById('primary-nav');if(!v||!n)return false;
  new MutationObserver(later).observe(v,{childList:true});
  new MutationObserver(later).observe(n,{attributes:true,attributeFilter:['class','aria-current'],subtree:true});later();return true}
if(!start())document.addEventListener('DOMContentLoaded',start);
})();
