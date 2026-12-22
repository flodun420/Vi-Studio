/* Vi Core 2.0 settings: what Vi may read, and preferences shared with the server. Reading itself happens in backend/vi_context.py. */
(function(){
'use strict';
const READ='vi_core.read';
const sources=[['planner','Planner and tasks'],['weather','Weather'],['loulou','LouLou Tracker'],['writer','Writer'],['game','Game Master']];
const local={weather_location:'vi.weather.location',briefing_sources:'vi.briefing.sources.v1'};
const stored=key=>{try{return JSON.parse(localStorage.getItem(key))}catch{return null}};
const post=(api,body)=>api('/api/settings',{method:'POST',body:JSON.stringify(body)});
// A change counts as unsaved until the server confirms it, so closing the page cannot undo it.
const pendingKey='vi.preferences.unsaved';
const pending=()=>stored(pendingKey)||[];
const mark=(name,on)=>localStorage.setItem(pendingKey,JSON.stringify([...pending().filter(x=>x!==name),...(on?[name]:[])]));
// The server copy wins. A browser that already had choices, or an unsaved change, shares them.
async function sync(api,settings){
 const saved=settings.dashboard_preferences||{},missing={};
 for(const [name,key] of Object.entries(local)){
  if(saved[name]!==undefined&&!pending().includes(name))localStorage.setItem(key,JSON.stringify(saved[name]));
  else if(stored(key)!==null)missing[name]=stored(key);
 }
 // One at a time: an old invalid choice must not block the other.
 for(const name of Object.keys(missing))await share(api,name).catch(()=>{});
}
let queue=Promise.resolve();
function share(api,name){
 mark(name,true);
 // In order, always with the latest choice.
 const task=queue.then(async()=>{
  const value=JSON.stringify(stored(local[name]));
  try{await post(api,{dashboard_preferences:{[name]:JSON.parse(value)}})}catch(e){if(e.status===400)mark(name,false);throw e}
  if(JSON.stringify(stored(local[name]))===value)mark(name,false);
 });
 queue=task.catch(()=>{});return task;
}
const reads=actions=>(actions||[]).filter(a=>a?.action===READ).map(a=>a.status).join(', ');
const effects=actions=>(actions||[]).some(a=>a?.action!==READ);
function label(actions){
 const names=reads(actions);if(!names)return null;
 const note=document.createElement('small');note.className='vi-read-note';note.textContent='Vi read '+names;return note;
}
// Two choices: who chats, and who handles commands and Studio data on this computer.
async function models(host,{api,toast,all,auto,local,permission,onChange}){
 host.innerHTML='<h3>Vi models</h3>'+
  '<label class="core-model-choice">Auto model<select data-core-auto></select><small>Used for conversations, and for requests too complex for the Local model.</small></label>'+
  '<label class="core-model-choice">Local model<select data-core-local disabled></select><small>Runs commands and reads your data, without changing the model of the conversation.</small></label>'+
  '<p class="core-model" role="status"></p>';
 const autoBox=host.querySelector('[data-core-auto]'),localBox=host.querySelector('[data-core-local]'),status=host.querySelector('.core-model');
 const name=id=>all.find(m=>m.id===id)?.name||id;
 autoBox.replaceChildren(...all.map(m=>new Option(m.name,m.id)));
 if(!all.length){autoBox.add(new Option('Refresh models in Assistant first',''));autoBox.disabled=true}
 else if(all.some(m=>m.id===auto))autoBox.value=auto;
 let saved=local||'',proven=[];
 function describe(){
  if(!saved){status.textContent='No local model chosen. Only a local conversation model can open applications.';return}
  if(!proven.includes(saved)){status.textContent=name(saved)+' is not a confirmed local model right now. It cannot open applications.';return}
  const grant=permission(saved)||{};
  status.textContent=name(saved)+' · Application control: '+(grant.application_control?'on':'off')+' · System monitoring: '+(grant.system_monitor?'on':'off')+'. Change these in Settings, Assistant, Vi tools.';
 }
 autoBox.onchange=async()=>{
  try{await post(api,{selected_model:autoBox.value,vi_auto_model:autoBox.value});onChange({auto:autoBox.value});toast('Auto model saved.')}catch(e){toast(e.message)}
 };
 localBox.onchange=async()=>{
  localBox.disabled=true;
  try{saved=(await post(api,{vi_local_model:localBox.value})).vi_local_model;onChange({local:saved});toast('Local model saved.')}catch(e){toast(e.message)}
  localBox.value=saved;localBox.disabled=false;describe();
 };
 status.textContent='Checking local models…';
 try{proven=(await api('/api/core/models')).local}catch(e){status.textContent=e.message;return}
 localBox.replaceChildren(new Option('Not set',''),...proven.map(id=>new Option(name(id),id)));
 if(saved&&!proven.includes(saved))localBox.add(new Option(name(saved)+' (unavailable)',saved));
 localBox.value=saved;localBox.disabled=false;describe();
}
async function panel(host,{api,toast,all,onChange,permission}){
 host.innerHTML='<div class="core-models"></div><h3 id="core-read-title">What Vi can read</h3><p>Vi reads a source only when your question needs it. Local models can read the checked sources; cloud models only those marked Cloud. Cloud models cannot open applications, use the terminal or change settings.</p>'+
  '<label class="core-switch"><input type="checkbox" data-core-enabled> Let Vi read Studio data</label>'+
  '<div class="core-sources" role="group" aria-labelledby="core-read-title"></div><p class="core-read-status" role="status"></p><pre class="core-preview" tabindex="0" aria-label="Preview" hidden></pre>';
 const main=host.querySelector('[data-core-enabled]'),list=host.querySelector('.core-sources'),preview=host.querySelector('.core-preview'),status=host.querySelector('.core-read-status');
 let core={enabled:false,sources:[],cloud:['planner']};
 const rows=sources.map(([id,name])=>{
  const row=document.createElement('div'),text=document.createElement('label'),box=document.createElement('input'),show=document.createElement('button');
  box.type='checkbox';box.value=id;text.append(box,document.createTextNode(' '+name));
  show.type='button';show.className='button secondary';show.textContent='Preview';show.setAttribute('aria-label','Preview '+name);
  show.onclick=async()=>{
   show.disabled=true;preview.hidden=false;preview.textContent='Loading…';
   try{preview.textContent=(await api('/api/core/preview?source='+id)).text}catch(e){preview.textContent=e.message}
   draw();
  };
  box.onchange=()=>save(current());
  const share=document.createElement('input'),shared=document.createElement('label');
  share.type='checkbox';share.value=id;share.setAttribute('aria-label','Cloud models may read '+name);shared.className='core-cloud';shared.append(share,document.createTextNode(' Cloud'));
  share.onchange=()=>save({...current(),cloud:rows.filter(r=>r.share.checked).map(r=>r.share.value)});
  row.append(text,shared,show);list.append(row);return {box,share,show};
 });
 function current(){return {enabled:main.checked,sources:rows.filter(r=>r.box.checked).map(r=>r.box.value),cloud:core.cloud}}
 function draw(){
  main.checked=core.enabled;
  for(const {box,share,show} of rows){box.checked=core.sources.includes(box.value);share.checked=core.cloud.includes(box.value);box.disabled=!core.enabled;share.disabled=show.disabled=!core.enabled||!box.checked}
 }
 async function save(next){
  for(const input of host.querySelectorAll('input'))input.disabled=true;
  try{core=(await post(api,{vi_core:next})).vi_core;preview.hidden=true;toast('Vi Core settings saved.')}catch(e){toast(e.message)}
  main.disabled=false;draw();
 }
 // First activation offers every source; each one can then be removed.
 main.onchange=()=>save({enabled:main.checked,sources:main.checked&&!core.sources.length?sources.map(([id])=>id):core.sources,cloud:core.cloud});
 main.disabled=true;draw();
 try{
  const current=await api('/api/settings');core=current.vi_core;main.disabled=false;draw();
  models(host.querySelector('.core-models'),{api,toast,all,auto:current.selected_model,local:current.vi_local_model,permission,onChange});
 }catch(e){status.textContent=e.message}
}
window.viContext=Object.freeze({sync,share,label,effects,reads,personal:rows=>(rows||[]).some(m=>reads(m?.actions)),panel});
})();
