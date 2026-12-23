const icons={dashboard:"⌂",assistant:"◈",writer:"✎",game:"◇",library:"▤",settings:"⚙"};
const state={route:"dashboard",models:[],model:"",chat:null,chats:[],watcherTimer:null,toastTimer:null,search:"",voicePrefs:{auto_play:false,speed:1,voices:{}},voices:[],audio:null,recorder:null,micStream:null,audioContext:null,voiceMode:"idle",voiceChunks:[],voiceFrame:0,voiceStarted:0,voiceUrl:null,heldPointer:null,holdStarted:0,voiceSession:0,sending:false,modelToolPermissions:{}};
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
function escapeHtml(value){return String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
async function api(path,options={}){const response=await fetch(path,{cache:"no-store",...options,headers:{...(options.body?{"Content-Type":"application/json"}:{}),...(options.headers||{})}});let data={};try{data=await response.json()}catch{}if(!response.ok){const error=new Error(data?.error?.message||`Request failed (${response.status}).`);error.status=response.status;error.code=data?.error?.code;if(path==="/api/game-master"){error.gmStats=data?.gmStats;error.gmTrace=data?.gmTrace;}throw error}return data}
function toast(message){const node=$("#toast");node.textContent=message;node.classList.add("show");clearTimeout(state.toastTimer);state.toastTimer=setTimeout(()=>node.classList.remove("show"),3600)}
function confirmAction(title,message){
  const dialog=$("#confirm-dialog");
  if(!dialog?.showModal)return Promise.resolve(window.confirm(title+"\n"+message));
  if(dialog.open)return Promise.resolve(false);
  $("#confirm-title").textContent=title;
  $("#confirm-message").textContent=message;
  return new Promise(resolve=>{
    dialog.returnValue="";
    $("#confirm-accept").onclick=()=>dialog.close("yes");
    $("#confirm-cancel").onclick=()=>dialog.close("");
    dialog.addEventListener("close",()=>resolve(dialog.returnValue==="yes"),{once:true});
    dialog.showModal();
  });
}
async function loadSettings(){try{const s=await api("/api/settings");state.model=s.selected_model||"";state.modelToolPermissions=s.model_tool_permissions||{};state.hiddenModels=s.hidden_models||[];updateModelSelects();state.viLocalModel=s.vi_local_model||'';window.viContext.sync(api,s).catch(()=>{});state.voicePrefs={auto_play:s.voice_preferences?.auto_play===true,speed:Number(s.voice_preferences?.speed||1),voices:s.voice_preferences?.voices||{}};$("#watcher-state").textContent=s.watcher_enabled?"Enabled":"Paused";$("#status-watcher").textContent=`Watcher · ${s.watcher_enabled?"Enabled":"Paused"}`;$("#watcher-dot").className="status-dot";if(s.watcher_enabled)startWatcherPolling();else stopWatcherPolling()}catch(e){toast(e.message)}}
let viBackendOnline=null;
async function health(){try{const h=await api("/api/health");viBackendOnline=h.openwebui.status==="online";$("#status-overall").innerHTML=`<i class="status-dot ${h.openwebui.status==="online"?"online":"offline"}"></i> Open WebUI · ${h.openwebui.status==="online"?"Online":"Unavailable"}`}catch{viBackendOnline=false;$("#status-overall").innerHTML='<i class="status-dot offline"></i> Local services unavailable'}finally{if(!state.sending&&state.voiceMode==="idle"&&(!state.audio||state.audio.paused))setOrbState("idle")}}
async function refreshModels(show=true){try{const result=await api("/api/models");state.models=result.models||[];if(state.model&&!state.models.some(m=>m.id===state.model)){state.models.unshift({id:state.model,name:`${state.model} (currently selected)`})}updateModelSelects();if(show)toast(`Model list refreshed · ${result.models.length} model${result.models.length===1?"":"s"} available.`);return result.models}catch(e){if(show)toast(e.message);throw e}}
// Unchecked in Settings → Assistant: left out of the Assistant and Game Master lists only.
function shownModels(){return state.models.filter(m=>!(state.hiddenModels||[]).includes(m.id))}
function updateModelSelects(){if(state.models.length&&(state.hiddenModels||[]).includes(state.model))state.model=shownModels()[0]?.id||'';const select=$("#assistant-model");if(select){const old=state.model;const shown=shownModels();select.innerHTML=shown.length?shown.map(m=>`<option value="${escapeHtml(m.id)}">${escapeHtml(m.name)}</option>`).join(""):'<option value="">No models available</option>';select.value=old;select.disabled=!shown.length}modelVisibilityList();$("#status-model").textContent=`Assistant · ${state.models.find(m=>m.id===state.model)?.name||state.model||"No model selected"}`}
async function persistModel(){const select=$("#assistant-model");state.model=select.value;await api("/api/settings",{method:"POST",body:JSON.stringify({selected_model:state.model})});$("#status-model").textContent=`Assistant · ${state.models.find(m=>m.id===state.model)?.name||state.model||"No model selected"}`}
function pageHead(kicker,title,description,action=""){return `<div class="page-heading"><div><span class="eyebrow">${kicker}</span><h1>${title}</h1><p>${description}</p></div>${action}</div>`}
let disposeDashboard;
/* LouLou: local journal, opened from the dashboard widget. */
const louKinds={walk:'Walk',meal:'Meal',mood:'Mood',weight:'Weight',vet:'Vet reminder'};
const louMoods=['Very low','Low','Okay','Good','Great'];
function louNow(){const d=new Date();return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16)}
function louShift(day,offset){const d=new Date(day+'T12:00');d.setDate(d.getDate()+offset);return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,10)}
function louDuration(seconds){const n=Math.max(0,Math.floor(seconds));return Math.floor(n/60)+'m '+String(n%60).padStart(2,'0')+'s'}
function louRead(day=louNow().slice(0,10),signal){return api('/api/loulou?day='+encodeURIComponent(day),{signal})}
function louWrite(data){return api('/api/loulou',{method:'POST',body:JSON.stringify(data)})}
function louSummary(data){const due=data.reminders.filter(e=>e.moment<=louNow()).length;return (data.active?'Walk in progress · ':'')+data.walks+(data.walks===1?' walk · ':' walks · ')+Math.round((data.totals.walk||0)/60)+' min · '+(data.totals.meal||0)+' g'+(due?' · '+due+' due':data.reminders.length?' · Next vet '+data.reminders[0].moment.slice(5,10):'')}
function louEntryValue(e){return e.kind==='walk'?louDuration(e.value):e.kind==='meal'?e.value+' g':e.kind==='weight'?e.value+' kg':e.kind==='mood'?louMoods[e.value-1]:e.done?'Done':'Reminder'}
function louOpen(onClose){
 const dialog=document.createElement('dialog');dialog.className='lou-dialog';dialog.setAttribute('aria-labelledby','lou-title');
 dialog.innerHTML='<header class="lou-header"><div><span class="eyebrow">PERSONAL DASHBOARD</span><h2 id="lou-title">LouLou Tracker</h2></div><div class="lou-actions"><a class="button secondary" href="/api/loulou/export.csv" download>Export CSV</a><button type="button" class="button secondary" data-lou-close aria-label="Close LouLou Tracker">×</button></div></header><div class="lou-content"><p role="status">Loading…</p></div>';
 document.body.append(dialog);dialog.showModal();
 const host=dialog.querySelector('.lou-content');let selected=louNow().slice(0,10),view='today',data=null,edit=null,request=null,busy=false,timer=null;
 dialog.querySelector('[data-lou-close]').onclick=()=>dialog.close();
 dialog.addEventListener('close',()=>{clearInterval(timer);document.removeEventListener('visibilitychange',visibility);request?.abort();dialog.remove();onClose?.()},{once:true});
 function tick(){if(document.hidden||!data)return;const node=host.querySelector('[data-lou-timer]');if(node&&data.active)node.textContent=louDuration(Date.now()/1000-data.active.started);const due=host.querySelector('[data-lou-due]');if(due){const count=data.reminders.filter(e=>e.moment<=louNow()).length;due.textContent=count+' due reminders';due.classList.toggle('lou-due',count>0)}}
 function visibility(){clearInterval(timer);if(!document.hidden){tick();timer=setInterval(tick,1000)}}
 document.addEventListener('visibilitychange',visibility);visibility();
 const esc=escapeHtml;
 const btn=(label,action,cls='secondary')=>'<button type="button" class="button '+cls+'" data-lou="'+action+'"'+(action==='prev'?' aria-label="Previous period"':action==='next'?' aria-label="Next period"':'')+'>'+label+'</button>';
 function entry(e){
  return '<li><div><strong>'+esc(louKinds[e.kind])+' · '+esc(louEntryValue(e))+'</strong><small>'+esc(e.moment.replace('T',' · '))+'</small>'+(e.note?'<p>'+esc(e.note)+'</p>':'')+'</div><div class="lou-actions">'+(e.kind==='vet'?btn(e.done?'Reopen':'Done','done:'+e.id):'')+btn('Edit','edit:'+e.id)+btn('Delete','delete:'+e.id)+'</div></li>';
 }
 function list(entries,empty){return entries.length?'<ul class="lou-list">'+entries.map(entry).join('')+'</ul>':'<p class="lou-empty">'+empty+'</p>'}
 function graph(){
  const days=Array.from({length:7},(_,i)=>louShift(selected,i-6));
  const stats=days.map(day=>({day,walk:Math.round(data.entries.filter(e=>e.kind==='walk'&&!e.started&&e.moment.startsWith(day)).reduce((a,e)=>a+e.value,0)/60),meal:data.entries.filter(e=>e.kind==='meal'&&e.moment.startsWith(day)).reduce((a,e)=>a+e.value,0),mood:data.entries.find(e=>e.kind==='mood'&&e.moment.startsWith(day))?.value}));
  return ['walk','meal','mood'].map(kind=>{
   const max=kind==='mood'?5:Math.max(1,...stats.map(d=>d[kind]||0));
   return '<section class="lou-chart"><h3>'+({walk:'Walk minutes',meal:'Food · g',mood:'Mood · /5'}[kind])+'</h3><div class="lou-bars">'+stats.map(d=>'<div><span>'+esc(d[kind]??'–')+'</span><i style="height:'+((d[kind]||0)/max*100)+'%"></i><small>'+d.day.slice(5)+'</small></div>').join('')+'</div></section>';
  }).join('');
 }
 function weights(){
  const rows=[...data.weights].reverse();if(!rows.length)return '<p class="lou-empty">No weight measurements yet.</p>';
  const lo=Math.min(...rows.map(e=>e.value)),hi=Math.max(...rows.map(e=>e.value)),points=rows.map((e,i)=>[rows.length===1?150:12+i*276/(rows.length-1),hi===lo?55:100-(e.value-lo)/(hi-lo)*90]);
  return '<div class="lou-weight"><strong>'+rows.at(-1).value+' kg</strong><small>Latest measurement · '+esc(rows.at(-1).moment.slice(0,10))+'</small><svg viewBox="0 0 300 110" role="img" aria-label="Weight history"><path d="M12 100H288 M12 55H288 M12 10H288" stroke="#304655" fill="none"/><polyline points="'+points.map(p=>p.join(',')).join(' ')+'" fill="none" stroke="#8bded7" stroke-width="2"/>'+points.map(p=>'<circle cx="'+p[0]+'" cy="'+p[1]+'" r="3" fill="#8bded7"/>').join('')+'</svg><small>'+lo+'–'+hi+' kg · '+rows.length+' measurement(s)</small></div>';
 }
 function editor(){
  if(!edit)return '';
  const k=edit.kind, value=edit.value??'', when=edit.moment||selected+louNow().slice(10),unit={walk:'Duration (minutes)',meal:'Quantity (g)',mood:'Mood',weight:'Weight (kg)'}[k];
  const field=k==='vet'?'':k==='mood'?'<label>Mood<select name="value" aria-label="Mood">'+louMoods.map((m,i)=>'<option value="'+(i+1)+'" '+(Number(value)===i+1?'selected':'')+'>'+m+'</option>').join('')+'</select></label>':'<label>'+unit+'<input name="value" type="number" min="'+(k==='walk'?0.016:0.01)+'" step="any" required value="'+esc(k==='walk'&&value!==''?Number((value/60).toFixed(3)):value)+'"></label>';
  return '<form class="lou-editor"><div class="lou-section-title"><h3>'+(edit.id?'Edit ':'Add ')+louKinds[k]+'</h3>'+btn('Cancel','cancel')+'</div><div class="lou-fields"><label>Date and time<input name="moment" type="datetime-local" required value="'+esc(when)+'"></label>'+field+'</div>'+(k==='meal'?'<div class="lou-actions lou-presets">'+[50,100,150].map(n=>btn(n+' g','portion:'+n)).join('')+'</div>':'')+'<label>'+(k==='vet'?'Appointment / reminder':'Notes')+'<textarea name="note" rows="2" maxlength="2000" '+(k==='vet'?'required':'')+'>'+esc(edit.note||'')+'</textarea></label><button class="button" type="submit">Save entry</button></form>';
 }
 function draw(){
  if(!data)return;
  const today=view==='today',health=view==='health';
  const entries=data.entries.filter(e=>!e.started&&(today?e.moment.startsWith(selected):true));
  const due=data.reminders.filter(e=>e.moment<=louNow()).length;
  host.innerHTML='<div class="lou-toolbar"><div class="lou-tabs" role="group" aria-label="Journal view">'+['today','week','health'].map(v=>'<button type="button" class="button secondary" data-lou="view:'+v+'" aria-pressed="'+(view===v)+'">'+v[0].toUpperCase()+v.slice(1)+'</button>').join('')+'</div><div class="lou-actions">'+btn('‹','prev')+'<input type="date" aria-label="Journal date" value="'+selected+'">'+btn('›','next')+'</div></div><div class="lou-metrics"><article><small>Walks</small><strong>'+data.walks+'</strong><small>'+louDuration(data.totals.walk||0)+'</small></article><article><small>Food</small><strong>'+(data.totals.meal||0)+' <span>g</span></strong><small>Daily total</small></article><article><small>Mood</small><strong>'+esc(louMoods[(data.totals.mood||0)-1]||'—')+'</strong><small data-lou-due class="'+(due?'lou-due':'')+'">'+due+' due reminders</small></article></div><div class="lou-walk"><div><strong>'+(data.active?'Walk in progress':'Walk timer')+'</strong><p data-lou-timer>'+(data.active?louDuration(Date.now()/1000-data.active.started):'Ready when you are.')+'</p></div>'+btn(data.active?'End walk':'Start walk',data.active?'end':'start','primary')+'</div><div class="lou-actions lou-quick">'+btn('+ Walk','add:walk')+btn('+ 15 min walk','quickwalk')+btn('+ Meal','add:meal')+btn('+ Mood','add:mood')+btn('+ Weight','add:weight')+btn('+ Vet reminder','add:vet')+'</div><div class="lou-error" role="alert"></div>'+editor()+(view==='week'?'<div class="lou-charts">'+graph()+'</div>':'')+(health?'<div class="lou-health"><section><h3>Weight history</h3>'+weights()+'</section><section><h3>Open reminders</h3>'+list(data.reminders,'No open reminders.')+'</section></div>':'')+'<h3>'+(health?'Health journal':today?'Daily journal':'Seven-day journal')+'</h3>'+list(entries.filter(e=>!health||e.kind==='weight'||e.kind==='vet'),'No entries for this period.')+(data.truncated?'<p>Showing the latest 2,000 entries. Export CSV for the full journal.</p>':'');
  if(edit)host.querySelector('.lou-editor input, .lou-editor select')?.focus();
 }
 async function load(){
  request?.abort();const job=request=new AbortController();
  try{const result=await louRead(selected,job.signal);if(!job.signal.aborted&&dialog.open){data=result;draw()}}
  catch(e){if(!job.signal.aborted&&dialog.open){host.innerHTML='<p role="alert">'+esc(e.message)+'</p>'+btn('Retry','retry')}}
 }
 function error(e){const node=host.querySelector('.lou-error');if(node)node.textContent=e.message;else toast(e.message)}
 async function mutate(payload){if(busy)return;busy=true;try{await louWrite(payload);edit=null;await load()}catch(e){error(e)}finally{busy=false}}
 host.addEventListener('change',e=>{if(e.target.type==='date'){if(!busy&&e.target.value){selected=e.target.value;edit=null;load()}}});
 host.addEventListener('submit',e=>{if(!e.target.matches('.lou-editor'))return;e.preventDefault();const f=new FormData(e.target);let value=Number(f.get('value'));if(edit.kind==='walk')value=Math.round(value*60);mutate({op:'save',id:edit.id,kind:edit.kind,moment:f.get('moment'),note:f.get('note'),value})});
 host.addEventListener('click',async e=>{
  const b=e.target.closest('[data-lou]');if(!b||busy)return;const [action,arg]=b.dataset.lou.split(':');
  if(action==='retry')return load();
  if(action==='prev'||action==='next'){selected=louShift(selected,(action==='prev'?-1:1)*(view==='week'?7:1));edit=null;return load()}
  if(action==='view'){view=arg;edit=null;return draw()}
  if(action==='cancel'){edit=null;return draw()}
  if(action==='portion'){host.querySelector('[name=value]').value=arg;return}
  if(action==='start'||action==='end')return mutate({op:action,moment:louNow()});
  if(action==='quickwalk')return mutate({op:'save',kind:'walk',moment:selected+louNow().slice(10),value:900});
  if(action==='add'){edit=arg==='mood'?data.entries.find(x=>x.kind==='mood'&&x.moment.startsWith(selected))||{kind:arg,value:3}:{kind:arg};return draw()}
  if(action==='edit'){edit=[...data.entries,...data.reminders,...data.weights].find(x=>x.id===arg);return draw()}
  if(action==='done')return mutate({op:'done',id:arg});
  if(action==='delete'&&window.confirm('Delete this LouLou entry?'))return mutate({op:'delete',id:arg});
 });
 load();
}

const dashboardModules=[
 {id:'weather',title:'Weather',side:0,source:'weather',actions:['configure-weather'],label:'Set location',permissions:['weather'],interval:1800},
 {id:'briefing',title:'Daily Briefing',side:0,source:'clock',actions:['/go assistant'],label:'Open Assistant',permissions:['clock','navigate'],interval:60},
 {id:'writer',title:'Writer',side:0,source:'documents',actions:['/go writer'],label:'Open Writer',permissions:['documents','navigate'],interval:0},
 {id:'game',title:'Game Master',side:1,source:'campaigns',actions:['/go game-master'],label:'Open Game Master',permissions:['campaigns','navigate'],interval:0},
 {id:'loulou',title:'LouLou Tracker',side:0,source:'loulou',actions:['open-loulou'],label:'Open tracker',permissions:['loulou'],interval:60},
 {id:'planner',title:'Planner',side:1,source:'planner',actions:['open-planner'],label:'Open planner',permissions:['planner'],interval:60},
 {id:'tasks',title:'Tasks',side:1,source:'tasks',actions:['open-tasks'],label:'Open tasks',permissions:['tasks'],interval:60},
 {id:'note',title:'Quick Note',side:1,source:'capture',actions:['/note'],label:'Open Quick Note',permissions:['capture','note'],interval:0}
];
const briefingSources=[['planner','Agenda'],['tasks','Tasks'],['writer','Writer'],['game','Game Master'],['loulou','LouLou Tracker'],['weather','Weather']];
const briefingKey='vi.briefing.sources.v1';
function getBriefingSources(){
 try{const saved=JSON.parse(localStorage.getItem(briefingKey));if(Array.isArray(saved))return saved.filter(id=>briefingSources.some(([k])=>k===id))}catch{}
 return ['planner','tasks','writer','game'];
}
function briefingChoices(host){
 const group=document.createElement('fieldset'),legend=document.createElement('legend');
 group.className='briefing-choices';legend.textContent='Briefing sources';group.append(legend);
 for(const [id,title] of briefingSources){
  const label=document.createElement('label'),box=document.createElement('input');
  box.type='checkbox';box.checked=getBriefingSources().includes(id);box.value=id;
  box.onchange=()=>{
   const selected=[...group.querySelectorAll('input:checked')].map(b=>b.value);
   try{localStorage.setItem(briefingKey,JSON.stringify(selected));window.viContext.share(api,'briefing_sources').catch(e=>toast(e.message))}catch{box.checked=!box.checked;toast('Could not save briefing settings.')}
  };
  label.append(box,document.createTextNode(' '+title));group.append(label);
 }
 host.append(group);
}
function mountDashboardWidgets(root,options,toggle,modules=dashboardModules){
 const columns=[...root.querySelectorAll('.daily-column')],key='vi.dashboard.layout.v1';
 const sources={
  weather:async signal=>{const loc=JSON.parse(localStorage.getItem('vi.weather.location')||'null');if(!loc)return 'Set your location to see the forecast.';const d=await api('/api/weather?lat='+encodeURIComponent(loc.lat)+'&lon='+encodeURIComponent(loc.lon),{signal});const c=d.current,days=d.daily;if(!c||!days)throw Error('Weather unavailable');return loc.name+' · '+Math.round(c.temperature_2m)+' °C · Today '+Math.round(days.temperature_2m_min[0])+'–'+Math.round(days.temperature_2m_max[0])+' °C · Rain '+days.precipitation_probability_max[0]+'%';},
  clock:()=>new Date().toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'})+' · '+(viBackendOnline===false?'Open WebUI offline':viBackendOnline?'Open WebUI online':'Checking services…'),
  documents:async signal=>{
   const data=await api('/api/writer',{method:'POST',body:JSON.stringify({op:'catalog'}),signal});
   const docs=data.docs.filter(d=>!d.deleted&&!d.attachment);
   return docs.length?docs.length+' saved '+(docs.length===1?'document':'documents'):'No documents yet';
  },
  campaigns:()=>{
   const runs=JSON.parse(localStorage.getItem('vi-studio-gm-v1')||'{}').campaigns||[];
   const n=runs.filter(c=>!c.archivedAt).length;
   return n?n+' saved '+(n===1?'campaign':'campaigns'):'No campaigns yet';
  },
  loulou:signal=>louRead(undefined,signal),
  planner:signal=>api('/api/planner?mode=summary&day='+louNow().slice(0,10),{signal}),
  tasks:signal=>api('/api/planner?mode=tasks_summary&day='+louNow().slice(0,10),{signal}),
  capture:()=>'Capture an idea.'
 };
 let saved=[],legacy=[],drag=null,dead=false;
 try{const data=JSON.parse(localStorage.getItem(key)||'null');if(Array.isArray(data))saved=data;else legacy=JSON.parse(localStorage.getItem('vi.dashboard.hidden')||'[]')}catch{}
 const rows=modules.map((m,i)=>{
  const v=saved.find(r=>r?.id===m.id)||{};
  return {m,id:m.id,side:[0,1].includes(v.side)?v.side:m.side,hidden:v.hidden??(Array.isArray(legacy)&&legacy.includes(m.id)),fold:v.fold===true,
   size:v.size==='roomy'?'roomy':'compact',interval:[0,60,300].includes(v.interval)?v.interval:m.interval,
   rank:saved.includes(v)?saved.indexOf(v):saved.length+i};
 }).sort((a,b)=>a.rank-b.rank);
 const save=()=>{try{localStorage.setItem(key,JSON.stringify(rows.map(({id,side,hidden,fold,size,interval})=>({id,side,hidden,fold,size,interval}))))}catch{toast('Could not save dashboard settings.')}};
 function stop(r){clearTimeout(r.timer);r.request?.abort();r.request=null}
 async function refresh(r){
  stop(r);
  if(dead||document.hidden||r.hidden||r.fold||!root.isConnected)return;
  const job=r.request=new AbortController();
  r.card.dataset.state='loading';
  try{
   if(!r.m.permissions.includes(r.m.source)||!Object.hasOwn(sources,r.m.source))throw Error();
   const text=await sources[r.m.source](job.signal);
   if(job.signal.aborted)return;
   r.body.textContent=r.id==='loulou'?louSummary(text):['planner','tasks'].includes(r.id)?window.viPlanner.summary(r.id,text):text;
   if(r.id==='loulou'){r.quick.hidden=false;r.quick.textContent=text.active?'End walk':'Start walk';r.quick.dataset.running=String(!!text.active)}
   r.card.dataset.state='ready';r.retry.hidden=true;
  }catch{
   if(job.signal.aborted)return;
   if(r.quick)r.quick.hidden=true;
   r.body.textContent='Data unavailable.';r.card.dataset.state='error';r.retry.hidden=false;
  }
  if(r.interval&&!job.signal.aborted)r.timer=setTimeout(()=>refresh(r),r.interval*1000);
 }
 function sync(r){
  r.card.hidden=!!r.hidden;r.card.open=!r.fold;r.card.dataset.size=r.size;
  r.life.setOpen(!r.hidden&&!r.fold);
 }
 function move(r,side,before){
  if(before===r)return;
  rows.splice(rows.indexOf(r),1);r.side=side;
  rows.splice(before?rows.indexOf(before):rows.length,0,r);
  columns[side].insertBefore(r.card,before?.card||null);save();controls();
 }
 function button(parent,name,fn){
  const b=document.createElement('button');b.type='button';b.textContent=name;b.className='dashboard-link';b.onclick=fn;parent.append(b);return b;
 }
 function controls(){
  options.replaceChildren();
  for(const r of rows){
   const line=document.createElement('div');line.className='dw-line';line.dataset.widgetConfig=r.id;options.append(line);
   const label=document.createElement('label'),check=document.createElement('input');check.type='checkbox';check.checked=!r.hidden;
   check.onchange=()=>{r.hidden=!check.checked;sync(r);save()};
   label.append(check,document.createTextNode(r.m.title));line.append(label);
   const group=rows.filter(x=>x.side===r.side),i=group.indexOf(r);
   function shift(name,fn,disabled){
    const b=button(line,name,()=>{fn();options.querySelector('[data-focus="'+r.id+'"]')?.focus()});
    b.disabled=disabled;b.setAttribute('aria-label',name+' · '+r.m.title);return b;
   }
   shift(r.side?'Move left':'Move right',()=>move(r,1-r.side)).dataset.focus=r.id;
   shift('Up',()=>move(r,r.side,group[i-1]),!i);
   shift('Down',()=>move(r,r.side,group[i+2]),i===group.length-1);
   const config=document.createElement('details');config.innerHTML='<summary>Settings</summary>';line.append(config);
   function select(title,values,value,change){
    const l=document.createElement('label'),s=document.createElement('select');
    s.setAttribute('aria-label',title);for(const [v,t] of values)s.add(new Option(t,v));s.value=String(value);s.onchange=()=>{change(s.value);save()};
    l.append(document.createTextNode(title),s);config.append(l);
   }
   if(r.id==='briefing')briefingChoices(config);
   select('Size',[['compact','Compact'],['roomy','Roomy']],r.size,v=>{r.size=v;sync(r)});
   select('Refresh',[['0','On open'],['60','Every minute'],['300','Every 5 minutes']],r.interval,v=>{r.interval=Number(v);refresh(r)});
   button(config,r.fold?'Expand':'Collapse',()=>{r.fold=!r.fold;sync(r);save();controls()});
   button(config,'Refresh now',()=>refresh(r));
  }
  button(options,'Restore defaults',()=>{
   rows.sort((a,b)=>modules.indexOf(a.m)-modules.indexOf(b.m));
   for(const r of rows){Object.assign(r,{hidden:false,fold:false,side:r.m.side,size:'compact',interval:r.m.interval});columns[r.side].append(r.card);stop(r);r.life.setOpen(false);sync(r)}
   save();controls();toggle.focus();
  });
 }
 for(const r of rows){
  const card=r.card=document.createElement('details');card.className='daily-widget';card.dataset.widget=r.id;
  const title=document.createElement('summary');title.textContent=r.m.title;title.draggable=true;title.title='Drag to move or use Customize';
  title.ondragstart=e=>{drag=r;e.dataTransfer.setData('text/plain',r.id);root.classList.add('dw-moving')};
  title.ondragend=()=>{drag=null;root.classList.remove('dw-moving')};
  r.body=document.createElement('p');r.body.textContent='Loading…';card.append(title,r.body);
  r.retry=button(card,'Retry',()=>refresh(r));r.retry.hidden=true;
  const action=button(card,r.m.label,async()=>{
   try{
    if(r.id==='weather'){
     const name=window.prompt('Location name (coordinates are sent to Open-Meteo)');if(!name)return;
     const lat=window.prompt('Latitude (for example 43.88)');if(lat===null)return;
     const lon=window.prompt('Longitude (for example 4.85)');if(lon===null)return;
     if(!lat.trim()||!lon.trim()||!Number.isFinite(Number(lat))||!Number.isFinite(Number(lon))||Math.abs(Number(lat))>90||Math.abs(Number(lon))>180){toast('Invalid coordinates.');return}
     localStorage.setItem('vi.weather.location',JSON.stringify({name:name.slice(0,80),lat:Number(lat),lon:Number(lon)}));window.viContext.share(api,'weather_location').catch(e=>toast(e.message));await refresh(r);return;
    }
    if(r.id==='loulou'){louOpen(()=>refresh(r));return}
    if(['planner','tasks'].includes(r.id)){window.viPlanner.open(api,r.id,()=>rows.filter(x=>['planner','tasks'].includes(x.id)).forEach(refresh));return}
    const cmd=r.m.actions[0];
    if(!r.m.permissions.includes(cmd==='/note'?'note':'navigate')||!['/go writer','/go assistant','/go game-master','/note'].includes(cmd))throw Error();
    await window.viCore.run(cmd,'widget');
   }catch{toast('Widget action unavailable.')}
  });
  if(r.id==='loulou'){
   r.quick=button(card,'Start walk',async()=>{
    r.quick.disabled=true;
    try{await louWrite({op:r.quick.dataset.running==='true'?'end':'start',moment:louNow()});await refresh(r)}catch(e){toast(e.message)}finally{r.quick.disabled=false}
   });r.quick.hidden=true;
  }
  if(r.id==='briefing'){
   const read=button(card,'Read briefing',async()=>{
    if(read.dataset.epoch===String(playbackEpoch)){stopAssistantAudio();return}
    const date=new Intl.DateTimeFormat('en',{weekday:'long',month:'long',day:'numeric'}).format(new Date());
    const time=new Date().toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'});
    const selected=getBriefingSources();
    read.disabled=true;read.textContent='Preparing briefing…';
    const mapping={planner:'planner',tasks:'tasks',writer:'documents',game:'campaigns',loulou:'loulou',weather:'weather'};
    const summary=await Promise.all(selected.map(async id=>{
     const title=briefingSources.find(([k])=>k===id)?.[1];
     try{
      const data=await sources[mapping[id]](window.AbortSignal.timeout(10000));
      const text=id==='loulou'?louSummary(data):['planner','tasks'].includes(id)?window.viPlanner.summary(id,data):data;
      return title+'. '+text;
     }catch{return title+' is unavailable.'}
    }));
    read.disabled=false;read.textContent='Read briefing';
    if(dead||document.hidden||window.viAudio.capturing())return;
    const task=playAssistantAudio(['Hello Flo. Today is '+date+'. It is '+time+'.',...summary].join(' '),state.model,null,null,null,'briefing');
    if(!window.viAudio.capturing()){
     read.dataset.epoch=String(playbackEpoch);read.textContent='Stop briefing';
     const reset=()=>{delete read.dataset.epoch;read.textContent='Read briefing'};
     briefingReset=reset;
    }
    await task;
   });
  }
  if(r.id==='note')action.id='dashboard-note';
  columns[r.side].append(card);
  r.life=window.viCore.register('dashboard.'+r.id,{open:()=>refresh(r),close:()=>stop(r),suspend:()=>stop(r),resume:()=>refresh(r),dispose:()=>stop(r)});
  card.ontoggle=()=>{if(dead||card.open===!r.fold)return;r.fold=!card.open;sync(r);save();if(!options.hidden)controls()};
  sync(r);
 }
 columns.forEach((col,side)=>{
  col.ondragover=e=>{if(drag)e.preventDefault()};
  col.ondrop=e=>{
   if(!drag)return;e.preventDefault();
   const before=rows.find(x=>x!==drag&&x.side===side&&!x.hidden&&e.clientY<x.card.getBoundingClientRect().top+x.card.offsetHeight/2);
   move(drag,side,before);drag=null;root.classList.remove('dw-moving');
  };
 });
 controls();
 function close(){options.hidden=true;toggle.setAttribute('aria-expanded','false')}
 function outside(e){if(!options.contains(e.target)&&!toggle.contains(e.target))close()}
 function escape(e){if(e.key==='Escape'&&!options.hidden){close();toggle.focus()}}
 document.addEventListener('pointerdown',outside);document.addEventListener('keydown',escape);
 return ()=>{dead=true;document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',escape);for(const r of rows)r.life.dispose()};
}
function dashboard(){
 const date=new Intl.DateTimeFormat('en',{weekday:'long',month:'long',day:'numeric'}).format(new Date());
 const portrait=viFx.portrait.slice(viFx.portrait.indexOf("<svg"),viFx.portrait.indexOf("</svg>")+6).replaceAll("vxGradient","dashboardGradient");
 return `<div class="daily-dashboard"><header class="daily-head"><div><h1>Welcome back, Flo</h1><p>${escapeHtml(date)}</p></div><button class="button secondary" id="dashboard-customize" aria-expanded="false" aria-controls="dashboard-options">Customize</button><div id="dashboard-options" class="dashboard-options" hidden></div></header>
 <div class="daily-grid"><aside class="daily-column"></aside>
 <section class="daily-center" aria-label="Vi"><div class="vi-hologram vi-hologram-large daily-hologram" data-orb data-state="idle" role="img" aria-label="Vi hologram">${portrait}</div></section>
 <aside class="daily-column"></aside></div>
 <form id="dashboard-compose" class="dashboard-compose"><button type="button" class="button secondary" data-dash-action="vi-attach" aria-label="Attach text files">${line27("clip")}</button><button type="button" class="button secondary" data-dash-action="vi-emoji" aria-label="Emoji"><svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><circle cx="12" cy="12" r="9.5"/><path d="M8 14q4 5 8 0M9 9v.5M15 9v.5"/></svg></button><label class="sr-only" for="dashboard-message">Message Vi</label><textarea id="dashboard-message" rows="1" maxlength="100000" placeholder="Write a message…"></textarea><button type="button" class="button secondary" data-dash-action="vi-web">Web search</button><button type="button" class="button secondary" data-dash-action="vi-engine-menu" aria-label="Choose search engine"><svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7"><path d="m6 9 6 6 6-6"/></svg></button><button type="button" class="button secondary" data-dash-action="voice-record" aria-label="Record a voice message">${line27("mic")}</button><button type="button" class="button secondary" data-dash-action="vi-talk" aria-label="Voice chat">${line27("talk")}</button><button class="button primary" type="submit">Send</button></form></div>`
}
function bindDashboard(){
 const form=$('#dashboard-compose'),input=$('#dashboard-message'),options=$('#dashboard-options'),toggle=$('#dashboard-customize');
 disposeDashboard=mountDashboardWidgets($('.daily-dashboard'),options,toggle);
 for(const button of form.querySelectorAll('[data-dash-action]')){
  button.onclick=()=>{
   if(state.sending||state.replaying){toast('Finish the current request first.');return}
   const action=button.dataset.dashAction,draft=input.value;
   state.route='assistant';render();
   const target=$('#'+action),composer=$('#message-input');
   if(composer){composer.value=draft;composer.dispatchEvent(new Event('input',{bubbles:true}))}
   if(target)target.click();else composer?.focus();
  };
 }
 toggle.onclick=()=>{options.hidden=!options.hidden;toggle.setAttribute('aria-expanded',String(!options.hidden))};

 form.onsubmit=async e=>{
  e.preventDefault();const text=input.value.trim();if(!text)return;
  if(state.sending||state.replaying){toast('Finish the current request first.');return}
  // A command needs no new conversation.
  const custom=await viTypedCommand(text);
  if(custom===true){input.value='';input.dispatchEvent(new Event('input',{bubbles:true}));return}
  state.route='assistant';render();const draft=$('#message-input');draft.value=text;draft.dispatchEvent(new Event('input',{bubbles:true}));
  const previous=state.chat;state.chat=null;
  await createChat();
  if(!state.chat){state.chat=previous;renderMessages();toast('Could not create a conversation. Your message is kept in the composer.');return}
  if($("#vi-access")&&!$("#vi-access").hidden){toast("Unlock the vault before sending. Your message is ready in Assistant.");return}
  await sendMessage(null);
 };
 input.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();form.requestSubmit()}});
}

function assistant(){return `${pageHead("LOCAL MODEL WORKSPACE","Assistant","Your conversations stay in the local Vi Studio database.")}<div class="assistant-layout" id="assistant-layout"><section class="card chat-panel"><div class="chat-head"><div class="vi-title"><span class="eyebrow">ACTIVE CONVERSATION</span><div id="chat-title" class="muted">${escapeHtml(state.chat?.title||"New chat")}</div></div><div class="select-wrap"><label class="vi-label" for="assistant-model">Model</label><select id="assistant-model" aria-label="Select a model"></select><button id="model-refresh" class="button secondary" type="button" title="Refresh model list" aria-label="Refresh model list">${iconSvg("refresh")}</button></div><div class="vi-chat-actions"><button class="button secondary widget-icon" id="resume-vi-widget" type="button" title="Resume in Vi Widget" aria-label="Resume in Vi Widget">${widgetActionIcon("resume")}</button><button class="button secondary" id="new-chat" type="button" title="New chat" aria-label="New chat">${iconSvg('chatAdd')}</button><button class="button secondary" id="new-project" type="button" title="New project" aria-label="New project">${iconSvg('projectAdd')}</button></div></div><div id="chat-messages" class="chat-messages" aria-live="polite"></div><div id="vi-access" hidden role="status"><span></span><button type="button" class="button secondary">Unlock vault</button></div><div id="vi-followup" hidden><span>Follow-up · Include the last search and Vi’s question</span><button type="button">New topic</button></div><div id="talk-banner" hidden><span>Voice chat · Stop recording to review each turn</span><button type="button" id="talk-exit">End voice chat</button></div><form id="composer" class="composer"><label class="sr-only" for="message-input">Message</label><div class="composer-start"><input type="file" id="vi-file" hidden multiple accept=".txt,.md,.csv,.log,.json,.srt"><button class="button" id="vi-attach" type="button" title="Add text files · TXT, MD, CSV, LOG, JSON, SRT" aria-label="Attach text files">${line27("clip")}</button><button type="button" class="button secondary" id="vi-emoji" title="Emoji" aria-label="Emoji" aria-controls="emoji-picker" aria-expanded="false"><svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><circle cx="12" cy="12" r="9.5"/><path d="M8 14q4 5 8 0M9 9v.5M15 9v.5"/></svg></button> </div><textarea rows="1" id="message-input" maxlength="100000" placeholder="Write a message…" required></textarea><div class="composer-actions"><button type="button" class="button secondary" id="vi-web" aria-label="Web search" aria-pressed="false" title="Search the web for the next message"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><circle cx="12" cy="12" r="10"/><ellipse cx="12" cy="12" rx="4" ry="10"/><path d="M2 12h20"/></svg><span>Web</span></button><button type="button" class="button secondary" id="vi-engine-menu" aria-label="Choose search engine" title="Choose search engine">${iconSvg("down")}</button><button class="button secondary" id="voice-record" type="button" aria-label="Record a voice message" title="Hold to record or click for hands-free recording">${line27("mic")}</button><button id="vi-talk" type="button" class="button" title="Voice chat · review each turn" aria-label="Voice chat" aria-pressed="false">${line27("talk")}</button><button class="button primary" id="send-button" aria-label="Send" title="Send · Enter" type="submit">Send</button></div></form><div id="emoji-picker" popover="auto" role="dialog" aria-label="Choose an emoji"><nav aria-label="Emoji categories"></nav><div class="emoji-grid"></div></div><section id="voice-panel" class="voice-panel" hidden aria-live="polite"><div class="voice-meter"><canvas id="voice-waveform" width="600" height="72" aria-label="Live audio waveform"></canvas><span id="voice-duration">00:00</span><span id="voice-state">Ready</span></div><audio id="voice-preview" controls hidden></audio><div class="inline-actions"><button class="button secondary" id="voice-stop" type="button">Stop recording</button><button class="button secondary" id="voice-cancel" type="button">Cancel</button><button class="button secondary" id="voice-transcribe" type="button" hidden>Transcribe</button><button class="button primary" id="voice-send" type="button" hidden>Transcribe & Send</button></div><label class="field" id="voice-transcript-wrap" hidden><span>Transcription · edit before sending</span><textarea id="voice-transcript" rows="3"></textarea></label></section></section><aside class="card history" id="vi-history-panel"><div class="history-head"><h2><button type="button" id="vi-fold" title="Collapse chat history" aria-label="Collapse chat history">History</button></h2></div><div class="history-tabs" role="group" aria-label="History view"><button type="button" data-history-tab="chats" title="Chats" aria-label="Chats">${iconSvg('chat')}</button><button type="button" data-history-tab="projects" title="Projects" aria-label="Projects">${iconSvg('folder')}</button></div><div id="history-project-name"><span></span><button type="button" title="Project settings" aria-label="Project settings">${projectGear()}</button></div><label class="sr-only" for="history-search">Search conversations</label><div class="finder27">${line27("search")}<input id="history-search" class="text-input history-search" type="search" placeholder="Search conversations…" value="${escapeHtml(state.search)}"></div><div id="row-options" popover="auto"><button data-pin>Pin conversation</button><button data-move>Move to project…</button><button data-remove>Delete…</button></div><div id="history-list" class="history-list"></div></aside></div>`}
function modelVisibilityList(){
 const host=$('#model-visibility-list');if(!host)return;
 if(!state.models.length){host.textContent='No models loaded. Check the Open WebUI connection.';return}
 host.replaceChildren(...state.models.map(m=>{
  const row=document.createElement('label'),box=document.createElement('input');
  box.type='checkbox';box.value=m.id;box.checked=!(state.hiddenModels||[]).includes(m.id);
  box.onchange=async()=>{
   const boxes=[...host.querySelectorAll('input')],listed=boxes.map(b=>b.value);
   // Hidden models that Open WebUI does not list right now stay hidden.
   const hidden=[...(state.hiddenModels||[]).filter(id=>!listed.includes(id)),...boxes.filter(b=>!b.checked).map(b=>b.value)];
   boxes.forEach(b=>b.disabled=true);
   try{state.hiddenModels=(await api('/api/settings',{method:'POST',body:JSON.stringify({hidden_models:hidden})})).hidden_models;updateModelSelects();document.dispatchEvent(new Event('vi:models-shown'))}
   catch(e){toast(e.message);modelVisibilityList()}
  };
  row.append(box,document.createTextNode(' '+m.name));return row;
 }));
}
function sessionStartCard(){
 const card=document.createElement('section');card.className='card session-start';
 card.innerHTML='<h2>When Vi Studio opens</h2><label class="check-row"><input type="checkbox" name="briefing" disabled> Read the Daily Briefing aloud</label><p>The briefing uses the sources chosen in its Dashboard widget.</p>';
 const boxes=[...card.querySelectorAll('input')];
 const show=saved=>boxes.forEach(b=>{b.checked=saved[b.name];b.disabled=false});
 for(const box of boxes)box.onchange=async()=>{
  const wanted=box.checked;box.disabled=true;
  try{
   show((await api('/api/settings',{method:'POST',body:JSON.stringify({session_start:{[box.name]:wanted}})})).session_start);
  }catch(e){if(box.disabled){box.checked=!wanted;box.disabled=false}toast(e.message)}
 };
 api('/api/settings').then(s=>show(s.session_start)).catch(e=>toast(e.message));
 return card;
}
// Once per window: a reload keeps sessionStorage, so nothing is replayed.
async function startSession(){
 if(sessionStorage.getItem('vi.session.started'))return;
 const {session_start:start}=await api('/api/settings');
 sessionStorage.setItem('vi.session.started','1'); // only once read: a failed read is tried again on reload
 if(!start?.briefing)return;
 // Kokoro may still be starting with the other services.
 for(let tries=0;tries<30;tries++){
  try{await api('/api/voice/voices');break}catch{await new Promise(done=>setTimeout(done,2000))}
 }
 if(state.route!=='dashboard')return toast('The Daily Briefing is ready on the Dashboard.');
 await window.viPerform('briefing').catch(()=>toast('Show the Daily Briefing widget on the Dashboard to hear it at start.'));
}
function remindersCard(){
 const card=document.createElement('section');card.className='card reminders-card';
 card.innerHTML='<h2>Reminders</h2><label class="check-row"><input type="checkbox" name="enabled" disabled> Desktop reminders</label><label class="check-row"><input type="checkbox" name="speak" disabled> Speak reminders</label><p>Planner events, due tasks and LouLou vet visits, while the Vi Studio server runs. With Full shutdown, closing the window stops it: choose Keep services running to stay reminded.</p><p class="reminders-missing" role="status" hidden>Desktop notifications are unavailable: notify-send was not found.</p>';
 const boxes=[...card.querySelectorAll('input')];
 const show=saved=>boxes.forEach(b=>{b.checked=saved[b.name];b.disabled=false});
 for(const box of boxes)box.onchange=async()=>{
  const wanted=box.checked;box.disabled=true;
  try{show((await api('/api/settings',{method:'POST',body:JSON.stringify({desktop_reminders:{[box.name]:wanted}})})).desktop_reminders)}
  catch(e){box.checked=!wanted;box.disabled=false;toast(e.message)}
 };
 api('/api/settings').then(s=>{show(s.desktop_reminders);card.querySelector('.reminders-missing').hidden=s.reminders_available}).catch(e=>toast(e.message));
 return card;
}
function backupCard(){
 const card=document.createElement('section');card.className='card backup-card';
 card.innerHTML='<h2>Daily backup</h2><p role="status">Checking…</p><p>One copy a day of the database and the encrypted vault, in ~/.local/share/vi-studio/backups/daily. The last seven are kept, on the same disk as the originals.</p>';
 const line=card.querySelector('[role=status]');
 api('/api/settings').then(s=>{line.textContent=s.last_backup?'Last backup: '+s.last_backup:'No daily backup yet.'}).catch(e=>{line.textContent=e.message});
 return card;
}
function organizeSettingsTabs(){
 const view=$('#view'), groups=[...view.querySelectorAll('.settings-group')];
 if(!groups.length)return;
 const cards=groups.flatMap(g=>[...g.querySelector('.settings-grid').children]);
 const names=['Appearance','Assistant','Connections','Workplace and data','Vi Core'];
 const headings=[[],['Models shown','Web search','Kokoro playback','Vi tools'],['Model connection','Local services','Vi Watcher'],['Game Master','Watcher panel','Conversation history','Project context']];
 const assigned=new Map();
 for(const card of cards){
  const title=card.querySelector('h2')?.textContent.trim();
  const index=headings.findIndex(list=>list.includes(title));
  assigned.set(card,index<0?3:index);
 }
 const shell=document.createElement('div');shell.className='settings-tabs';
 const nav=document.createElement('div');nav.className='settings-tablist';nav.setAttribute('role','tablist');nav.setAttribute('aria-label','Settings');
 shell.append(nav);
 const panels=[],tabs=[];
 names.forEach((name,i)=>{
  const tab=document.createElement('button');tab.type='button';tab.id='settings-tab-'+i;tab.textContent=name;tab.setAttribute('role','tab');tab.setAttribute('aria-controls','settings-panel-'+i);
  const panel=document.createElement('section');panel.id='settings-panel-'+i;panel.className='settings-tabpanel';panel.setAttribute('role','tabpanel');panel.setAttribute('aria-labelledby',tab.id);
  if(i===4){
   panel.innerHTML='<section class="card core-overview"><h2>Vi Core</h2><div class="core-reading"></div><h3>Status</h3><div class="core-summary"></div><h3>Widget lifecycle</h3><dl class="core-widgets"></dl><h3>Model permissions</h3><p>Each model uses its own grants in Assistant → Vi tools.</p><dl class="core-grants"></dl></section>';
   const row=(list,key,value)=>{
    const label=document.createElement('dt'),data=document.createElement('dd');
    label.textContent=key;data.textContent=value;list.append(label,data);
   };
   window.viContext.panel(panel.querySelector('.core-reading'),{api,toast,all:state.models,permission:id=>state.modelToolPermissions[id],onChange:({auto,local})=>{if(auto!==undefined)state.model=auto;if(local!==undefined)state.viLocalModel=local}});
   const [commands,listening]=voiceCommandsCard();panel.prepend(sessionStartCard(),listening);panel.append(commands);
   const core=window.viCore;
   for(const cap of core.catalog){
    if(cap.shortcut)row(panel.querySelector('.core-commands'),cap.title,cap.shortcut);
    else row(panel.querySelector('.core-grants'),cap.id,cap.permission.replaceAll('_',' '));
   }
   function refreshCore(){
    const snapshot=core.snapshot(),list=panel.querySelector('.core-widgets');
    panel.querySelector('.core-summary').textContent='Vi · '+snapshot.mode+'  /  Widget · '+snapshot.widgetMode+'  /  '+snapshot.route;
    list.replaceChildren();
    for(const [name,phase] of Object.entries(snapshot.widgets))row(list,name.replaceAll('-',' '),phase);
   }
   refreshCore();
   const remove=[core.on('state',refreshCore),core.on('lifecycle',refreshCore)];
   const teardown=new MutationObserver(()=>{if(!panel.isConnected){teardown.disconnect();remove.forEach(off=>off())}});
   teardown.observe(view,{childList:true});
  }else if(i===0){
   const placeholder=document.createElement('div');placeholder.className='card appearance-placeholder';
   placeholder.innerHTML='<span class="eyebrow">APPEARANCE</span><h2>Appearance</h2><p>App colors, typography and text sizes will be customizable here in a future update.</p>';
   panel.append(placeholder);
   const library=document.createElement('details');library.className='card builder-config';
   library.innerHTML='<summary>Widget library</summary><div class="grid">'+dashboardModules.map(m=>`<article class="card"><h3>${escapeHtml(m.title)}</h3><details class="builder-config"><summary>Configure widget</summary><div data-config-widget="${m.id}"></div></details></article>`).join('')+'</div>';
   panel.append(library);
  }else{
   const grid=document.createElement('div');grid.className='grid settings-grid';
   for(const [card,index] of assigned)if(index===i)grid.append(card);
   panel.append(grid);
  }
  if(i===3)panel.append(remindersCard(),backupCard());
  tabs.push(tab);panels.push(panel);nav.append(tab);shell.append(panel);
 });
 function select(i,focus=false){
  tabs.forEach((tab,j)=>{tab.setAttribute('aria-selected',String(j===i));tab.tabIndex=j===i?0:-1;panels[j].hidden=j!==i});
  try{sessionStorage.setItem('vi-settings-tab',String(i))}catch{}
  if(focus)tabs[i].focus();
 }
 tabs.forEach((tab,i)=>{
  tab.addEventListener('click',()=>select(i));
  tab.addEventListener('keydown',e=>{
   const next=({ArrowRight:(i+1)%tabs.length,ArrowLeft:(i+tabs.length-1)%tabs.length,Home:0,End:tabs.length-1})[e.key];
   if(next!==undefined){e.preventDefault();select(next,true)}
  });
 });
 groups[0].before(shell);groups.forEach(g=>g.remove());
 let initial=0;try{const saved=Number(sessionStorage.getItem('vi-settings-tab'));if(Number.isInteger(saved)&&saved>=0&&saved<tabs.length)initial=saved}catch{}
 select(initial);modelVisibilityList();
}
function settings(){return `${pageHead("PREFERENCES","Settings","Configure local connections and privacy controls.")}<div class="callout" id="vault-notice" hidden><strong>Vault locked</strong> · Your saved keys cannot be checked yet. <button class="button secondary" type="button">Go to unlock</button></div><section class="settings-group" aria-labelledby="sg-connections"><div class="settings-group-head"><h2 id="sg-connections">Connections</h2><p>Services Vi Studio uses on this computer.</p></div><div class="grid settings-grid"><section class="card"><span class="eyebrow">OPEN WEBUI</span><h2>Model connection</h2><p>Connect to Open WebUI running locally at 127.0.0.1:3000.</p><div class="field"><label for="owui-key">API key</label><input id="owui-key" class="text-input" type="password" autocomplete="new-password" placeholder="${credentialLabel("openwebui")}" aria-describedby="owui-note"></div><div id="owui-note" class="callout">Choose where credentials are stored below. Keys are never saved in browser storage or chat history.</div><div class="field"><label for="credential-storage">Credential storage</label><select id="credential-storage" class="text-input"><option value="encrypted_vault">Encrypted local vault (recommended)</option><option value="system_keyring">System keyring (KDE Wallet / Secret Service)</option></select><small class="muted">The selected storage is used exclusively. Vi Studio will not copy credentials between storage options.</small></div><section class="vault-box" aria-labelledby="vault-heading"><span class="eyebrow">ENCRYPTED LOCAL VAULT</span><h3 id="vault-heading">Credential vault</h3><p class="muted">The master password is never saved. Use at least 12 characters. Unlock once after each Vi Studio server restart; it stays unlocked for that server session.</p><div class="field"><label for="vault-password">Vault master password</label><input id="vault-password" class="text-input" type="password" autocomplete="new-password" minlength="12"></div><div id="vault-confirm-wrap" class="field"><label for="vault-password-confirm">Confirm master password</label><input id="vault-password-confirm" class="text-input" type="password" autocomplete="new-password" minlength="12"></div><div class="inline-actions"><button id="vault-create" class="button secondary" type="button">Create encrypted vault</button><button id="vault-unlock" class="button secondary" type="button">Unlock vault</button><button id="vault-lock" class="button secondary" type="button">Lock vault</button></div><label class="check-row"><input id="vault-remember" type="checkbox"> Unlock automatically at startup</label><small>Uses your system keyring. Vi Studio asks for the vault password again if the keyring is unavailable.</small><div id="vault-status" class="callout" role="status" aria-live="polite" style="margin-top:12px"></div></section><div class="inline-actions"><button id="save-owui" class="button primary" type="button">Save API key</button><button id="clear-owui" class="button secondary" type="button">Remove saved key</button><button id="settings-refresh-models" class="button secondary" type="button">Refresh models</button></div><div id="model-summary" class="muted" style="margin-top:14px"></div></section>${serviceUI.card}<section class="card"><span class="eyebrow">READ-ONLY TELEMETRY</span><h2>Vi Watcher</h2><p>Read local system metrics through Vi Bridge. No screen capture, app control or external transmission.</p><label class="check-row"><input id="watcher-enabled" type="checkbox"> Enable Watcher polling</label><div class="field"><label for="bridge-key">Vi Bridge API key</label><input id="bridge-key" class="text-input" type="password" autocomplete="new-password" placeholder="${credentialLabel("bridge")}"></div><div class="inline-actions"><button id="save-bridge" class="button primary" type="button">Save API key</button><button id="clear-bridge" class="button secondary" type="button">Remove saved key</button></div><div class="callout" style="margin-top:14px">Polling runs every 60 seconds only while enabled. Requests are limited to read-only report, system, GPU and temperature endpoints.</div></section></div></section><section class="settings-group" aria-labelledby="sg-assistant"><div class="settings-group-head"><h2 id="sg-assistant">Assistant</h2><p>How replies are found, spoken and allowed to act.</p></div><div class="grid settings-grid"><section class="card model-visibility"><span class="eyebrow">ASSISTANT</span><h2>Models shown</h2><p>Unchecked models do not appear in the Assistant or the Game Master.</p><div id="model-visibility-list" role="group" aria-label="Models shown"></div></section><section class="card vi-search-settings"><span class="eyebrow">ASSISTANT</span><h2>Web search</h2><label class="field">Search engine<select id="search-engine"><option value="news">Google News · dated headlines</option><option value="duckduckgo">DuckDuckGo</option><option value="google">Google via Serper</option><option value="openwebui">Open WebUI</option></select></label><p id="search-note"></p><div id="serper-fields" hidden><label class="field">Serper API key<input id="serper-key" type="password" autocomplete="off" placeholder="Enter a new key"></label><button class="button primary" id="serper-save">Save key</button> <button class="button secondary" id="serper-remove">Remove key</button></div><p>When Follow-up is visible, the search uses terms from the last web exchange and your reply. Choose New topic to start fresh. Web search contacts the selected provider and public source sites. General US news requests also check US publisher feeds. Paste a public HTTPS article URL alone to read it directly. The selected model receives extracted passages. Switch off Web search before sending private information or desktop commands.</p></section><section class="card"><span class="eyebrow">VOICE</span><h2>Kokoro playback</h2><label class="check-row"><input id="voice-auto-play" type="checkbox"> Automatically play assistant responses</label><div class="field"><label for="voice-assistant">Assistant voice profile</label><select id="voice-assistant" class="text-input"></select></div><div class="field"><label for="voice-select">Kokoro voice</label><select id="voice-select" class="text-input"><option>Loading voices…</option></select></div><div class="field"><label for="voice-speed">Playback speed</label><select id="voice-speed" class="text-input"><option value="0.75">0.75×</option><option value="1">1×</option><option value="1.25">1.25×</option><option value="1.5">1.5×</option></select></div><div class="inline-actions"><button id="voice-preview-button" class="button secondary" type="button">Preview voice</button></div><div id="voice-settings-status" class="callout" role="status" aria-live="polite" style="margin-top:12px">Voice services are checked when settings are opened.</div></section><section class="card"><span class="eyebrow">TOOLS & PERMISSIONS</span><h2>Vi tools</h2><p>Read-only monitoring and desktop actions have separate per-model permissions. New models start with both disabled. Desktop actions use only the allowlisted Vi Bridge application API.</p><div class="inline-actions"><button id="tools-refresh" class="button secondary" type="button">Refresh available tools</button><button id="tools-test" class="button secondary" type="button">Test connections</button></div><div id="diagnostic-list" class="diagnostic-list" aria-live="polite"><div class="empty-state">Connection status has not been tested.</div></div><div id="tools-status" class="callout" role="status" aria-live="polite" style="margin-top:12px">Use Refresh available tools to inspect Open WebUI and Vi Bridge.</div><div id="tool-model-permissions" class="tool-permissions"></div><div class="field"><label for="tool-model">Model for desktop actions</label><select id="tool-model" class="text-input"></select></div><div class="field"><label for="tool-application">Available application</label><select id="tool-application" class="text-input"><option value="">Refresh tools to load applications</option></select></div><div class="inline-actions"><button id="app-open" class="button secondary" type="button">Open application</button><button id="app-close" class="button secondary" type="button">Close application</button></div><div id="app-action-status" class="muted" aria-live="polite"></div></section></div></section><section class="settings-group" aria-labelledby="sg-workspace"><div class="settings-group-head"><h2 id="sg-workspace">Workplace and data</h2><p>Interface, history and local storage.</p></div><div class="grid settings-grid"><section class="card" aria-labelledby="sg-gm"><h2 id="sg-gm">Game Master</h2><label>Generation profile<select id="gm-profile"><option>Fast</option><option selected>Balanced</option><option>Immersive</option></select></label><label>Auto routing<select id="gm-auto-order"><option value="cloud">Cloud first</option><option value="local">Local first</option><option value="local-only">Local only</option></select></label><p>Auto uses the available preferred models. Cloud fallback may send campaign context to Open WebUI.</p><p>Fast for short turns · Balanced for everyday play · Immersive for more detail. Applies to all campaigns on this device.</p></section><section class="card vi-search-settings"><span class="eyebrow">Appearance</span><h2>Watcher panel</h2><label class="field">Display mode<select id="wt-mode"><option value="minimal">Minimal</option><option value="standard">Standard</option><option value="expanded">Expanded</option></select></label></section><section class="card"><span class="eyebrow">PORTABILITY</span><h2>Conversation history</h2><p>Import a JSON export created from your original Vi widget. Imported conversations are deduplicated and a database backup is created first.</p><div class="inline-actions"><button id="import-legacy" class="button secondary" type="button">Import Vi history export</button><button id="export-legacy-help" class="button secondary" type="button">How to export</button></div></section><section class="card"><span class="eyebrow">LOCAL STORAGE</span><h2>Project context</h2><p>Chats belong to the Personal workspace. Each conversation keeps its exact model identifier and project context in SQLite.</p><div class="stat-line"><span>Database</span><strong>~/.local/share/vi-studio</strong></div><div class="stat-line"><span>Application ID</span><strong>org.vi.studio</strong></div><div class="callout">This is a manual-start development preview. It does not configure boot autostart.</div></section></div></section>`}
function featurePage(route){if(route==='game-master')return '';if(route==='library')return `<div class="builder-page"><header class="builder-head"><div><h1>Builder</h1><p>Create tools for Vi Studio.</p></div><span class="builder-status">Coming soon</span></header><section class="card"><h2>Your tools</h2><p>Custom tool creation will be available in a future update.</p></section></div>`;const names={writer:["WRITER","A considered place for your words.","Document editing and model-assisted suggestions will be developed in this workspace."],library:["BUILDER","Build and test ideas.","Prototype features here before integrating them into Vi Studio."]};const [name,headline,description]=names[route];return `${pageHead(name,headline,description)}<section class="card feature-placeholder"><div><strong>PLANNED MILESTONE</strong><p>This area is a preview placeholder. No sample content is presented as saved work.</p></div></section>`}
function bindWidgetLibrary(){
  for(const host of document.querySelectorAll('[data-config-widget]')){
   const id=host.dataset.configWidget,key='vi.dashboard.layout.v1',m=dashboardModules.find(x=>x.id===id);
   let rows=[];try{rows=JSON.parse(localStorage.getItem(key)||'[]');if(!Array.isArray(rows))rows=[]}catch{}
   if(!rows.length)rows=dashboardModules.map(x=>({id:x.id,side:x.side,hidden:false,fold:false,size:'compact',interval:x.interval}));
   let row=rows.find(x=>x.id===id);if(!row){row={id,side:m.side,size:'compact',interval:m.interval};rows.push(row)}
   const save=()=>{try{localStorage.setItem(key,JSON.stringify(rows))}catch{toast('Could not save widget settings.')}};
   const field=(label,values,value,change)=>{
    const l=document.createElement('label'),select=document.createElement('select');
    l.append(document.createTextNode(label+' '),select);
    for(const [v,t] of values)select.add(new Option(t,v));select.value=String(value);
    select.onchange=()=>{change(select.value);save()};host.append(l);
   };
   const l=document.createElement('label'),check=document.createElement('input');check.type='checkbox';check.checked=!row.hidden;
   check.onchange=()=>{row.hidden=!check.checked;save()};l.append(check,document.createTextNode(' Show on Dashboard'));host.append(l);
   if(id==='briefing')briefingChoices(host);
   field('Size',[['compact','Compact'],['roomy','Roomy']],row.size,v=>row.size=v);
   field('Position',[['0','Left'],['1','Right']],row.side,v=>row.side=Number(v));
   field('Refresh',[['0','On open'],['60','Every minute'],['300','Every 5 minutes']],row.interval,v=>row.interval=Number(v));
   const fold=document.createElement('label'),box=document.createElement('input');box.type='checkbox';box.checked=!!row.fold;
   box.onchange=()=>{row.fold=box.checked;save()};fold.append(box,document.createTextNode(' Start collapsed'));host.append(fold);
  }

}
function render(){if(briefingReset)stopAssistantAudio();disposeDashboard?.();disposeDashboard=null;endTalk();panels.before();viFx.route();const routes={dashboard,assistant,settings,writer};$("#view").innerHTML=routes[state.route]?routes[state.route]():featurePage(state.route);panels.update();const title=({"game-master":"Game Master",library:"Builder"}[state.route]||state.route[0].toUpperCase()+state.route.slice(1));$("#page-title").textContent=title;$$(".nav-item").forEach(b=>{b.classList.toggle("active",b.dataset.route===state.route);if(b.dataset.route===state.route)b.setAttribute("aria-current","page");else b.removeAttribute("aria-current")});if(state.route==="assistant"){$('#resume-vi-widget').onclick=()=>window.viResume?.();viFx.mount();drawWave();updateModelSelects();renderMessages();bindProjectUI();loadChats();$("#assistant-model").addEventListener("change",()=>persistModel().catch(e=>toast(e.message)));$("#model-refresh").addEventListener("click",()=>requestModels(true));$("#new-chat").addEventListener("click",async e=>{if(state.sending||state.replaying)return;const b=e.currentTarget;b.disabled=true;try{await createChat()}finally{b.disabled=false}});$("#history-search").addEventListener("input",e=>{state.search=e.target.value;loadChats()});$("#composer").addEventListener("submit",sendMessage);bindVoiceRecorder();bindComposerKeys();bindStudio27()}if(state.route==="dashboard")bindDashboard();if(state.route==="settings"){organizeSettingsTabs();bindWidgetLibrary();bindSettings()}if(state.route==="writer")setupNotes()}
function iconButtonLabel(button,icon,label){
 button.innerHTML=iconSvg(icon);button.title=label;button.setAttribute('aria-label',label);button.classList.add('action-icon');
}
function widgetActionIcon(name){
 const paths={continue:'<path d="M13 5h6v6M19 5l-9 9"/><path d="M11 5H5v14h14v-6"/>',
 save:'<path d="M6 4h12v16l-6-4-6 4z"/>',
 resume:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M12 9h6v6M18 9l-7 7"/>'};
 return '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+paths[name]+'</svg>';
}
// The Dashboard's glowing V, without its rings, with room for the Vi Ear dot.
let viBadges=0;
function viBadge(){
 const holder=document.createElement('template');holder.innerHTML=viFx.portrait;
 const drawing=holder.content.querySelector('svg'),logo=drawing.cloneNode(false),id='vi-badge-gradient-'+(++viBadges);
 const defs=drawing.querySelector('defs').cloneNode(true),glyph=drawing.querySelector('path.vi-mark').cloneNode(true);
 defs.querySelector('linearGradient').id=id;glyph.setAttribute('fill','url(#'+id+')');
 logo.setAttribute('viewBox','180 69 114 114');logo.append(defs,glyph);
 const badge=document.createElement('b'),dot=document.createElement('b');
 badge.className='vi-badge';dot.className='vi-badge-dot';badge.append(logo,dot);return badge;
}
function iconSvg(name){const paths={
 fileAdd:'<path d="M5 3h10l4 4v5M5 3v18h9M14 3v5h5m-1 7v7m-3.5-3.5h7"/>',
 projectAdd:'<path d="M3 7a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v3M3 7v12h10M18 15v7m-3.5-3.5h7"/>',
 more:'<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
 chatAdd:'<path d="M20 11V6a3 3 0 0 0-3-3H6a3 3 0 0 0-3 3v9a3 3 0 0 0 3 3h2l-1 4 6-4h2M19 14v8m-4-4h8"/>',
 chat:'<path d="M20 15a3 3 0 0 1-3 3h-5l-5 4v-4H6a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3h11a3 3 0 0 1 3 3z"/>',
 x:'<path d="m6 6 12 12M18 6 6 18"/>',
 up:'<path d="m6 15 6-6 6 6"/>',
 clear:'<path d="M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13M10 10v7m4-7v7"/>',
 save:'<path d="M4 3h13l4 4v14H3V3zM7 3v6h10V3M7 21v-8h10v8"/>',
 folder:'<path d="M3 7a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
 notes:'<path d="M5 3h14v18H5zM8 8h8M8 12h8M8 16h5"/>',
 quickOpen:'<path d="M12 4H4v16h16v-8M8 9h5m-5 4h3m3-9h7v7m0-7-8 8"/>',
 quick:'<path d="M12 4H4v16h16v-8M9 15l1-4L19 2l3 3-9 9z"/>',
 mic:'<rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v4m-4 0h8"/>',
 voice:'<path d="M3 10v4m4-8v12m5-15v18m5-15v12m4-8v4"/>',
 send:'<path d="m3 3 19 9-19 9 4-9-4-9zm4 9h15"/>',
 terminal:'<path d="m4 6 6 6-6 6m8 0h8"/>',
 file:'<path d="M5 3h10l4 4v14H5zM14 3v5h5M8 12h8m-8 4h6"/>',
 back:'<path d="M20 12H4m7-7-7 7 7 7"/>',
 add:'<path d="M12 4v16M4 12h16"/>',
 erase:'<path d="M9 20h11M4 15l9-10 7 7-8 8H9z"/>',
 link:'<path d="M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-2 2M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l2-2"/>',
 move:'<path d="M12 3v18M3 12h18m-12-6 3-3 3 3m-6 12 3 3 3-3M6 9l-3 3 3 3m12-6 3 3-3 3"/>',
 playNext:'<path d="m6 4 12 8-12 8z"/>',
 projectMemory:'<path d="M6 4h12v17l-6-4-6 4zM9 10h6m-3-3v6"/>',copy:'<rect x="4" y="4" width="12" height="14" rx="2"/><path d="M8 4V3a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3"/>',check:'<path d="m4 12 5 5L20 6"/>',listen:'<path d="M3 10v4h4l5 4V6l-5 4H3Z"/><path d="M16 9a5 5 0 0 1 0 6M18 5a10 10 0 0 1 0 14"/>',pause:'<path d="M8 5v14M16 5v14"/>',play:'<path d="m7 4 13 8-13 8V4Z"/>',stop:'<rect x="5" y="5" width="14" height="14" rx="2"/>',regen:'<path d="M20 7v5h-5M4 17v-5h5"/><path d="M5.5 9A7 7 0 0 1 18 6l2 2M4 16l2 2a7 7 0 0 0 12.5-3"/>',edit:'<path d="m4 16-.8 4.8L8 20l11-11-4-4L4 16Z"/><path d="m13.10 6.5 4 4"/>',resend:'<path d="M4 12V8a3 3 0 0 1 3-3h12"/><path d="m15 2 4 3-4 3M20 12v4a3 3 0 0 1-3 3H5"/><path d="m9 22-4-3 4-3"/>',left:'<path d="m14 5-7 7 7 7"/>',right:'<path d="m10 5 7 7-7 7"/>',refresh:'<path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/>',down:'<path d="m6 9 6 6 6-6"/>'};return `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]||""}</svg>`}
function iconButton(icon,label,action){const button=document.createElement("button");button.type="button";button.className="message-action";button.dataset.action=action;button.title=label;button.setAttribute("aria-label",label);button.innerHTML=iconSvg(icon);return button}
async function copyMessage(text,button){try{await navigator.clipboard.writeText(text);button.innerHTML=iconSvg("check");button.title="Copied";button.setAttribute("aria-label","Copied");button.classList.add("copied");setTimeout(()=>{if(button.isConnected){button.innerHTML=iconSvg("copy");button.title="Copy message";button.setAttribute("aria-label","Copy message");button.classList.remove("copied")}},1400)}catch{toast("Clipboard access is unavailable in this browser.")}}
function messageHasSideEffects(message){return message.side_effects_possible===true||window.viContext.effects(message.tool_actions)||[state.model,state.viLocalModel].some(id=>state.modelToolPermissions[id]?.application_control===true)}
async function confirmRepeat(message){return !messageHasSideEffects(message)||await confirmAction("Repeat desktop action?","This conversation may have opened or closed an application. Continue and allow the action to run again?")}
async function selectMessageVersion(messageId,index){try{const result=await api(`/api/chats/${encodeURIComponent(state.chat.id)}/messages/${messageId}/version`,{method:"POST",body:JSON.stringify({version_index:index})});state.chat=result.chat;renderMessages()}catch(e){toast(e.message)}}
function beginMessageEdit(message,node){const body=node.querySelector(".message-content"),toolbar=node.querySelector(".message-toolbar"),form=document.createElement("div"),textarea=document.createElement("textarea"),actions=document.createElement("div"),save=document.createElement("button"),cancel=document.createElement("button");textarea.className="message-edit-input";textarea.value=message.content;textarea.rows=Math.max(2,Math.min(8,message.content.split("\n").length));textarea.setAttribute("aria-label","Edit your message");save.type=cancel.type="button";save.className="button primary compact";save.textContent="Save";cancel.className="button secondary compact";cancel.textContent="Cancel";actions.className="message-edit-actions";actions.append(save,cancel);form.className="message-edit-form";form.append(textarea,actions);body.replaceWith(form);toolbar.hidden=true;textarea.focus();textarea.setSelectionRange(textarea.value.length,textarea.value.length);const close=()=>renderMessages();const submit=async()=>{const text=textarea.value.trim();if(!text){toast("Messages cannot be empty.");return}if(text===message.content){close();return}if(!await confirmRepeat(message))return;save.disabled=true;try{const branch=await api(`/api/chats/${encodeURIComponent(state.chat.id)}/messages/${message.id}/branch`,{method:"POST",body:JSON.stringify({model_id:state.model,confirmed_repeat:messageHasSideEffects(message)})});state.chat=branch.chat;renderMessages();await loadChats();await sendMessage(null,text)}catch(e){save.disabled=false;toast(e.message)}};save.onclick=submit;cancel.onclick=close;textarea.addEventListener("keydown",event=>{if(event.key==="Escape"){event.preventDefault();close()}else if(event.key==="Enter"&&event.ctrlKey&&!event.isComposing){event.preventDefault();submit()}})}
async function runMessageAction(button,workingTitle,action){
  if(state.sending||state.replaying){toast("A response is already in progress.");return}
  state.replaying=true;
  const original=button.title;
  button.disabled=true;
  button.title=workingTitle;
  button.setAttribute("aria-label",workingTitle);
  button.classList.add("is-working");
  try{await action()}catch(error){toast(error.message||"The message action failed.");setOrbState("error")}
  finally{state.replaying=false;button.disabled=false;button.title=original;button.setAttribute("aria-label",original);button.classList.remove("is-working")}
}
async function replay(m,kind){
  const chat=state.chat, model=state.model;
  if(!chat?.id||!Number.isInteger(m.id))throw Error("Wait for the current turn to finish.");
  if(!model||!state.models.some(x=>x.id===model))throw Error("Select an available model first.");
  const settings=await api("/api/settings");
  state.modelToolPermissions=settings.model_tool_permissions||{};
  if(state.chat!==chat||state.model!==model||state.route!=="assistant")throw Error("The active conversation changed.");

  const repeat=messageHasSideEffects(m);
  if(repeat&&!await confirmRepeat(m)){toast("Cancelled. No request sent.");return}
  if(state.chat!==chat||state.model!==model||state.route!=="assistant")return;
  if(kind==="regenerate"){
    await sendMessage(null,null,{type:kind,message_id:m.id,confirmed_repeat:repeat});
  }else{
    const branch=await api("/api/chats/"+encodeURIComponent(chat.id)+"/messages/"+m.id+"/branch",{
      method:"POST",body:JSON.stringify({model_id:model,confirmed_repeat:repeat})
    });
    if(!branch.chat?.id)throw Error("Unable to create the conversation branch.");
    if(state.chat!==chat||state.model!==model||state.route!=="assistant")return;
    state.chat=branch.chat;
    $("#chat-title").textContent=branch.chat.title;
    renderMessages();
    await sendMessage(null,m.content,{type:kind});
  }
}
function renderMessages(){globalThis.viRefreshLinked?.();const host=$("#chat-messages");if(!host)return;followupNote();host.replaceChildren();const messages=state.chat?.messages||[];if(!messages.length){host.innerHTML='<div class="empty-state">Choose a model and send a message to begin.</div>';return}for(const m of messages){const node=document.createElement("article");node.className=`message ${m.role}`;node.dataset.messageId=m.id;const role=document.createElement("div");role.className="role";role.textContent=m.role==="assistant"?(state.models.find(o=>o.id===m.model_id)?.name?.replace(/^Vi \(Clone\)$/i,'Vi')||m.model_id||'Vi'):'You' ;const body=document.createElement("div");body.className="message-content";body.textContent=m.content;if(m.role==="assistant")formatted27(body,m.content);node.append(role,body);const readNote=window.viContext.label(m.tool_actions);if(readNote)node.append(readNote);const toolbar=document.createElement("div");toolbar.className="message-toolbar";toolbar.setAttribute("role","group");toolbar.setAttribute("aria-label",m.role==="assistant"?"Assistant message actions":"Your message actions");const copy=iconButton("copy","Copy message","copy");copy.onclick=()=>copyMessage(m.content,copy);toolbar.append(copy);
 const remember=iconButton('projectMemory','Remember in project','project-memory');
 remember.onclick=()=>editProject(state.chat.project_id||'personal',m.content);
 toolbar.append(remember);if(m.role==="assistant"){attachAudioControls(node,{...m,content:sourceLinks(body,m.content)},toolbar);const regenerate=iconButton("regen","Regenerate response","regenerate");regenerate.onclick=()=>runMessageAction(regenerate,"Regenerating…",()=>replay(m,"regenerate"));toolbar.append(regenerate);const versions=m.versions||[];if(versions.length>1){const versionNav=document.createElement("span");versionNav.className="message-version-nav";const previous=iconButton("left","Previous response version","previous-version"),next=iconButton("right","Next response version","next-version"),label=document.createElement("span");previous.disabled=m.active_version<=0;next.disabled=m.active_version>=versions.length-1;label.textContent=`${m.active_version+1} / ${versions.length}`;previous.onclick=()=>selectMessageVersion(m.id,m.active_version-1);next.onclick=()=>selectMessageVersion(m.id,m.active_version+1);versionNav.append(previous,label,next);toolbar.append(versionNav)}}else{const edit=iconButton("edit","Edit message","edit"),resend=iconButton("resend","Resend message","resend");edit.onclick=()=>beginMessageEdit(m,node);resend.onclick=()=>runMessageAction(resend,"Resending…",()=>replay(m,"resend"));toolbar.append(edit,resend)}node.append(toolbar);host.append(node)}host.scrollTop=host.scrollHeight}
const art27={
 dashboard:'M3 10 12 3l9 7v11h-7v-7h-4v7H3z',
 assistant:'M6 4h12q3 0 3 3v8q0 3-3 3H9l-6 4V7q0-3 3-3Z',
 writer:'m4 15 12-12q1-1 2 0l3 3q1 1 0 2L9 20l-6 1zM14 5l5 5',
 game:'M7 6h10q3 0 4 5l1 7q-1 4-5 0l-2-2H9l-2 2q-4 4-5 0l1-7q1-5 4-5ZM6 11h4m-2-2v4m7-1h.2M18 10h.2',
 library:'M12 2 3 7v10l9 5 9-5V7zM3 7l9 5 9-5M12 12v10M7.5 4.5l9 5',
 pin:'M7 3h10l-1 8 3 4H5l3-4zM12 15v7',
 file:'M5 2h10l4 4v16H5zM14 2v5h5M8 12h8m-8 4h6',
 clip:'M20 11 11 20a5.7 5.7 0 0 1-8-8l9-9a4 4 0 0 1 6 6l-9 9a2 2 0 0 1-3-3l8-8',
 mic:'M9 5a3 3 0 1 1 6 0v7a3 3 0 1 1-6 0zM5 11v1a7 7 0 0 0 14 0v-1M12 19v3m-4 0h8',
 talk:'M3 10v4m4-8v12m5-15v18m5-14v10m4-7v4',
 send:'M12 20V4m-7 7 7-7 7 7',
 clock:'M3 4v6h6M3 10a9 9 0 1 1 2 8M12 7v6l4 2',
 search:'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0ZM15 15l6 6',
 model:'M12 2 2 12l10 10 10-10zM12 2v20M8 8v8'
};
function line27(key){return '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+art27[key]+'"/></svg>'}
function readPins(){
 try{const a=JSON.parse(localStorage.getItem('vi.pinnedChats')||'[]');return new Set(a.map(String))}catch{return new Set()}
}
let historyRequest=0,activeProject='personal',historyTab='chats',projectList=[];
function projectGear(){
 return '<svg viewBox="0 0 24 24" width="16" height="16" stroke="currentColor" stroke-width="1.7" fill="none" stroke-linecap="round" aria-hidden="true"><path d="M3 7h3m6 0h9M3 17h9m6 0h3"/><circle cx="9" cy="7" r="3"/><circle cx="15" cy="17" r="3"/></svg>'
}
function projectDialog(title, body, action, submit){
 const d=document.createElement('dialog');
 d.className='dialog-card project-dialog';
 d.setAttribute('aria-labelledby','project-dialog-title');
 d.innerHTML='<form><h2 id="project-dialog-title"></h2>'+body+
  '<p role="alert"></p><footer><button type="button" class="button" data-cancel>Cancel</button><button type="submit" class="button primary"></button></footer></form>';
 const form=d.querySelector('form'),save=form.querySelector('[type=submit]'),err=form.querySelector('[role=alert]');
 form.querySelector('h2').textContent=title;save.textContent=action;
 form.querySelector('[data-cancel]').onclick=()=>d.close();
 d.onclose=()=>d.remove();
 d.oncancel=e=>{if(form.inert)e.preventDefault()};
 form.onsubmit=async e=>{
  e.preventDefault();if(form.inert||save.disabled)return;
  form.inert=true;err.textContent='';
  try{await submit(form);d.close()}
  catch(error){err.textContent=error.message}
  finally{form.inert=false}
 };
 document.body.append(d);d.showModal();return d
}
function projectPost(path,body){
 return api(path,{method:'POST',body:JSON.stringify(body)})
}
function projectBusy(){return state.sending||state.replaying||globalThis.viLinkedBusy?.()}
function projectCaption(){
 const caption=$('#history-project-name');
 if(!caption)return;
 caption.hidden=historyTab!=='chats';
 caption.querySelector('span').textContent=projectList.find(p=>p.id===activeProject)?.name||(activeProject==='personal'?'Personal workspace':'Project');
}
function bindProjectUI(){
 $('#history-project-name button').onclick=()=>editProject(activeProject);
 $('#new-project').onclick=()=>{
  if(projectBusy())return toast('Finish the current turn first.');
  projectDialog('New project','<label>Project name<input class="text-input" name="projectName" maxlength="100" required autofocus></label>','Create project',async form=>{
   const name=form.elements.projectName.value.trim();
   if(!name)throw Error('Enter a project name.');
   const {project}=await projectPost('/api/projects',{name});
   projectList.push({...project,chat_count:0});
   await selectProject(project.id);
   if(!$('#assistant-layout')?.classList.contains('history-open'))$('#vi-history')?.click();
   toast('Project created.')
  })
 };
 $('#history-search').value=state.search;
 $$('[data-history-tab]').forEach(b=>b.onclick=()=>{
  historyTab=b.dataset.historyTab;state.search='';$('#history-search').value='';loadChats()
 });
}
async function editProject(id,remember=''){
 try{
  const path='/api/projects/'+encodeURIComponent(id)+'/settings',profile=await api(path);
  const files=profile.files.slice();
  const d=projectDialog('Project settings',`
   <label>Project name<input class="text-input" name="projectName" maxlength="100" required></label>
   <label>Instructions<textarea name="instructions" maxlength="1500" rows="3" placeholder="How should Vi respond in this project?"></textarea></label>
   <label>Project memory<textarea name="memory" maxlength="2000" rows="4" placeholder="Facts and decisions to remember across chats…"></textarea></label>
   <div class="project-files"><div><strong>Reference files</strong><button class="button" type="button" data-add>Add files</button></div>
    <input type="file" accept=".txt,.md,.csv,.json,.srt,.log" multiple hidden>
    <small>Up to 10 UTF-8 files, 200 KB each · TXT, MD, CSV, JSON, SRT, LOG</small>
    <div data-files></div>
   </div>
   <p class="project-notice">Stored locally. The selected model, including cloud models, receives instructions, memory and matching file excerpts with project messages. Keep secrets out of this project.</p>`,
   'Save changes',async form=>{
    const data={name:form.elements.projectName.value.trim(),instructions:form.elements.instructions.value,
     memory:form.elements.memory.value,files,revision:profile.revision};
    if(data.memory.length>2000)throw Error('Shorten the memory to 2,000 characters.');
    const saved=await projectPost(path,data);
    projectList=projectList.filter(p=>p.id!==id);projectList.push(saved);
    await loadChats();toast('Project settings saved.')
   });
  const form=d.querySelector('form'),fields=form.elements;
  fields.projectName.value=profile.name;fields.instructions.value=profile.instructions;
  fields.memory.value=[profile.memory,remember].filter(Boolean).join('\n');
  const err=d.querySelector('[role=alert]'),save=d.querySelector('[type=submit]');
  if(remember){fields.memory.focus();fields.memory.scrollTop=fields.memory.scrollHeight}
  if(fields.memory.value.length>2000)err.textContent='Review and shorten this memory to 2,000 characters before saving.';
  const pick=d.querySelector('[type=file]'),list=d.querySelector('[data-files]'),add=d.querySelector('[data-add]');
  function drawFiles(){
   list.replaceChildren();
   files.forEach((f,i)=>{
    const row=document.createElement('div'),detail=document.createElement('details'),label=document.createElement('summary');
    label.textContent=f.name;detail.append(label);
    detail.ontoggle=()=>{
     if(detail.open&&!detail.querySelector('pre')){
      const pre=document.createElement('pre');pre.textContent=f.text;detail.append(pre)
     }
    };
    const remove=document.createElement('button');remove.type='button';remove.textContent='Remove';
    remove.setAttribute('aria-label','Remove '+f.name);
    remove.onclick=()=>{files.splice(i,1);drawFiles()};
    row.append(detail,remove);list.append(row)
   });
   add.disabled=files.length>=10
  }
  drawFiles();add.onclick=()=>pick.click();
  pick.onchange=async()=>{
   const batch=[...pick.files];pick.value='';err.textContent='';
   save.disabled=add.disabled=true;
   try{
    if(batch.length+files.length>10)throw Error('Use up to 10 files.');
    const pending=[];
    for(const f of batch){
     if(!/\.(txt|md|csv|json|srt|log)$/i.test(f.name)||f.size>200000||f.name.length>180)throw Error('Check the file type, name and size.');
     if([...files,...pending].some(old=>old.name.toLowerCase()===f.name.toLowerCase()))throw Error('Remove the existing file before replacing '+f.name+'.');
     const text=new TextDecoder('utf-8',{fatal:true}).decode(await f.arrayBuffer());
     if(!text.trim()||text.includes('\0'))throw Error('Choose a non-empty UTF-8 text file.');
     pending.push({name:f.name,text})
    }
    files.push(...pending);
   }catch(e){err.textContent=e.message}
   finally{save.disabled=false;drawFiles()}
  };
 }catch(e){toast(e.message)}
}
async function moveToProject(chat){
 if(!chat||projectBusy())return toast('Finish the current turn first.');
 try{
  const {projects}=await api('/api/projects');
  const targets=projects.filter(p=>p.id!==chat.project_id);
  if(!targets.length)return toast('Create another project first with + Project.');
  const d=projectDialog('Move to project','<p class="move-title"></p><label>Destination<select name="destination"></select></label><p class="project-notice">The conversation keeps its entire history. Future replies use the destination’s settings.</p>','Move conversation',async form=>{
   if(projectBusy())throw Error('Finish the current turn first.');
   const dest=form.elements.destination.value;
   await projectPost('/api/chats/'+encodeURIComponent(chat.id)+'/move',{from_project:chat.project_id,project_id:dest});
   projectList=projects;
   if(state.chat?.id===chat.id){
    state.chat.project_id=dest;activeProject=dest;state.search='';$('#history-search').value='';
   }
   await loadChats();toast('Moved to '+projects.find(p=>p.id===dest).name)
  });
  d.querySelector('.move-title').textContent=chat.title;
  for(const p of targets)d.querySelector('select').add(new Option(p.name,p.id))
 }catch(e){toast(e.message)}
}
async function selectProject(id){
 if(state.sending||state.replaying||globalThis.viLinkedBusy?.())return;
 if(id!==activeProject){
  if($('#message-input')?.value.trim()&&!await confirmAction('Switch project?','The unsent Assistant draft will be cleared.'))return;
  endTalk();activeProject=id;state.chat=null;
  const input=$('#message-input');if(input)input.value='';
  renderMessages();if($('#chat-title'))$('#chat-title').textContent='New chat';
 }
 historyTab='chats';state.search='';const search=$('#history-search');if(search)search.value='';await loadChats();
}
async function loadProjectHistory(request){
 const {projects}=await api('/api/projects');
 if(request!==historyRequest||state.route!=='assistant')return;
 projectList=projects;
 const host=$('#history-list'),q=($('#history-search')?.value||'').trim().toLowerCase();
 if(!host)return;
 host.innerHTML=projects.filter(p=>p.name.toLowerCase().includes(q)).map(p=>
  '<div class="project-entry"><button type="button" class="project-row" data-project-id="'+escapeHtml(p.id)+'"><span>'+escapeHtml(p.name)+'</span>'+(Number.isInteger(p.chat_count)?'<small>'+p.chat_count+(p.chat_count===1?' chat':' chats')+'</small>':'')+'</button><button type="button" data-project-settings="'+escapeHtml(p.id)+'" title="Project settings" aria-label="Settings for '+escapeHtml(p.name)+'">'+projectGear()+'</button></div>'
 ).join('')||'<div class="empty-state">No projects found.</div>';
 $$('[data-project-settings]').forEach(b=>b.onclick=()=>editProject(b.dataset.projectSettings));
 $$('[data-project-id]').forEach(b=>b.onclick=()=>selectProject(b.dataset.projectId));
}

async function loadChats(){
 if(state.route!=='assistant')return;
 const request=++historyRequest;
 $$('[data-history-tab]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.historyTab===historyTab)));
 projectCaption();
 const box=$('#history-search');if(box)box.placeholder=historyTab==='projects'?'Search projects…':'Search conversations…';
 try{
  if(historyTab==='projects'){await loadProjectHistory(request);return}
  if(!projectList.some(p=>p.id===activeProject)){
   const result=await api('/api/projects');
   if(request!==historyRequest||state.route!=='assistant')return;
   projectList=result.projects;projectCaption()
  }
  const data=await api('/api/chats?project_id='+encodeURIComponent(activeProject)+'&q='+encodeURIComponent(state.search));
  if(request!==historyRequest||state.route!=='assistant')return;
  state.chats=data.chats;const host=$('#history-list');if(!host)return;
  const pins=readPins(),y=new Date();y.setDate(y.getDate()-1);
  const pinned=c=>pins.has(String(c.id));
  const items=[...data.chats].sort((a,b)=>Number(pinned(b))-Number(pinned(a)));
  let last='';
  host.innerHTML=items.map(c=>{
   const d=new Date(c.updated_at),key=d.toDateString();
   const group=pinned(c)?'Pinned':key===new Date().toDateString()?'Today':key===y.toDateString()?'Yesterday':d.toLocaleDateString('en-GB',{month:'short',day:'numeric',year:'numeric'});
   const heading=group===last?'':'<div class="history-date">'+escapeHtml(group)+'</div>';last=group;
   const title=escapeHtml(c.title),id=escapeHtml(String(c.id));
   return heading+'<div class="chat-row '+(state.chat?.id===c.id?'active':'')+'"><button class="chat-open" data-chat-id="'+id+'" title="'+title+' · '+escapeHtml(c.model_id||'')+' · '+c.message_count+' messages">'+(pinned(c)?line27('pin'):'')+'<span>'+title+'</span></button><button type="button" class="chat-more" aria-label="Options for '+title+'" data-options="'+id+'">⋯</button></div>'
  }).join('')||'<div class="empty-state">No conversations yet.</div>';
  $$('[data-chat-id]').forEach(b=>b.onclick=()=>{endTalk();openChat(b.dataset.chatId)});
  $$('[data-options]').forEach(b=>b.onclick=()=>{
   const id=b.dataset.options,menu=$('#row-options'),r=b.getBoundingClientRect();
   menu.style.top=Math.max(6,Math.min(innerHeight-152,r.bottom))+'px';menu.style.left=Math.max(6,r.right-166)+'px';
   const pin=menu.querySelector('[data-pin]');pin.textContent=pins.has(id)?'Unpin':'Pin conversation';
   pin.onclick=()=>{
    menu.hidePopover();
    try{const saved=readPins();if(saved.has(id))saved.delete(id);else saved.add(id);localStorage.setItem('vi.pinnedChats',JSON.stringify([...saved]));loadChats()}catch{toast('Could not save your pins.')}
   };
   menu.querySelector('[data-move]').onclick=()=>{menu.hidePopover();moveToProject(data.chats.find(c=>c.id===id))};
   menu.querySelector('[data-remove]').onclick=()=>{menu.hidePopover();deleteChat(id)};
   menu.showPopover()
  })
 }catch(e){toast(e.message)}
}
function formatted27(body,text){
 if(!document.createTextNode||text.includes('\n\nWeb sources:\n')||text.includes('```'))return;
 const lines=text.split('\n');if(lines.length>500)return;
 body.replaceChildren();
 for(const line of lines){
  const block=document.createElement('div'),m=line.match(/^\s*(\d{1,3}\.|[-*•])\s+(.+)/);
  if(m){block.className='message-list-point';block.dataset.marker=m[1].length===1?'•':m[1].slice(0,-1).padStart(2,'0')}
  const content=m?m[2]:line;
  const heading=/^#{1,4} /.test(content);
  if(heading)block.className='vi-subhead';
  const parts=content.replace(/^#{1,4} /,'').split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  for(const part of parts){
   if(part.startsWith('**')&&part.endsWith('**')&&part.length>4||part.startsWith('`')&&part.endsWith('`')&&part.length>2){
    const code=part.startsWith('`'),el=document.createElement(code?'code':'strong');
    el.textContent=code?part.slice(1,-1):part.slice(2,-2);block.append(el)
   }else block.append(document.createTextNode(part))
  }
  if(!line)block.className='vi-break';
  body.append(block)
 }
}
function drawWave(){
 const face=$('#vx-face');if(!face)return;
 const holder=document.createElement('div');holder.className='vi-wave';holder.setAttribute('aria-hidden','true');
 const paths=Array.from({length:15},(_,i)=>'<path d="M0 40 C90 '+(2+i*3)+' 130 '+(90-i*2)+' 225 40 S360 '+(95-i*4)+' 460 40 S550 '+(15+i*3)+' 640 40"/>').join('');
 holder.innerHTML='<svg viewBox="0 0 640 80" preserveAspectRatio="none"><defs><linearGradient id="wave27"><stop stop-color="#4efaff" stop-opacity="0"/><stop offset=".25" stop-color="#5aeeff"/><stop offset=".6" stop-color="#bf8dff"/><stop offset="1" stop-color="#8561ff" stop-opacity="0"/></linearGradient></defs><g stroke="url(#wave27)" fill="none" stroke-width="1" opacity=".27">'+paths+'</g></svg>';
 face.append(holder);
 const necklace=face.querySelector('#vx-necklace'),front=face.querySelector('path[stroke="#473175"]');
 if(necklace&&front){
  const tmp=document.createElement('template');tmp.innerHTML=signInFace();
  const coat=tmp.content.querySelector('#vi-leather');
  if(coat){necklace.remove();front.before(coat)}
 }
}
let talkMode=false;
const voiceRequests=new Map();
function acceptVoice(text){return /^(oui|yes|confirm|je confirme|confirme)$/i.test(text.trim().replace(/[.!?]+$/,'').trim())}
async function voiceDecision(channel,text,model){
 const pending=voiceRequests.get(channel);voiceRequests.delete(channel);
 if(pending){
  if(acceptVoice(text)&&pending.model===model&&Date.now()<pending.until){
   viFx.log('Voice · confirmed · close '+pending.target);return {text:pending.text,approved:true}
  }
  viFx.log('Voice · cancelled');return {reply:'Cancelled.'}
 }
 if(!/\b(close|exit|quit|ferme|fermer|quitte|quitter)\b/i.test(text))return {text};
 const plan=await api('/api/commands/preview',{method:'POST',body:JSON.stringify({text})});
 if(plan.kind!=='close')return {text};
 if(plan.confirm===false)return {text,approved:true};
 voiceRequests.set(channel,{model,text,target:plan.target,until:Date.now()+30000});
 viFx.log('Voice · awaiting confirmation · '+plan.target);
 return {reply:'Close '+plan.target+'? Say yes or no.'}
}
function endTalk(){
 voiceRequests.delete('assistant');
 if(!talkMode)return;
 talkMode=false;
 if($('#talk-banner'))$('#talk-banner').hidden=true;
 $('#vi-talk')?.setAttribute('aria-pressed','false');
 if($('#voice-panel')&&state.voiceMode!=='idle')cancelVoiceRecording();
 stopAssistantAudio();window.viAudio?.hold("assistant-talk",false)
}
async function beginTalk(){
 if(talkMode){endTalk();return}
 if(state.sending||state.voiceMode!=='idle'||!state.model||webOn){toast('Choose a model, finish recording and turn off web search first.');return}
 if($('#message-input').value.trim()){toast('Finish your draft before starting voice chat.');return}
 
 talkMode=true;window.viAudio?.hold('assistant-talk',true);$('#talk-banner').hidden=false;$('#vi-talk').setAttribute('aria-pressed','true');await startVoiceRecording();
 if(state.voiceMode==='idle')endTalk()
}
function bindStudio27(){
 const input=$('#message-input'),file=$('#vi-file'),form=$('#composer');
 $('#vi-talk').onclick=beginTalk;
 $('#talk-exit').onclick=endTalk;
 $('#vi-web').addEventListener('click',endTalk,true);
 $('#vi-engine-menu').addEventListener('click',endTalk,true);
 $('#voice-cancel').onclick=()=>{if(talkMode)endTalk();else cancelVoiceRecording()};
 $('#vi-attach').onclick=()=>file.click();
 async function insert(files){
  if(!files.length)return;
  const chat=state.chat?.id;
  try{
   if(webOn||talkMode)throw Error('Turn off web search and voice chat before attaching text.');
   if(files.length>5||files.some(f=>!/[.](txt|md|csv|json|log|srt)$/i.test(f.name))||files.reduce((n,f)=>n+f.size,0)>64000)throw Error('Choose up to 5 text files, 64 KB total (TXT, MD, CSV, JSON, LOG, SRT).');
   const parts=[];
   for(const f of files){
    const text=await f.text();if(text.includes('\0'))throw Error('Choose a plain text file.');
    parts.push('[File: '+f.name+']\n'+text+'\n[End of file]')
   }
   if(!input.isConnected||chat!==state.chat?.id||webOn||state.sending||talkMode)return;
   const val=(input.value?'\n\n':'')+parts.join('\n\n')+'\n\n';
   if(val.length+input.value.length>input.maxLength)throw Error('This draft is too long.');
   input.value+=val;input.focus();input.dispatchEvent(new Event('input',{bubbles:true}));input.scrollTop=input.scrollHeight;
   toast('Text added to draft. Review before sending to the selected model.')
  }catch(e){toast(e.message)}
 }
 file.onchange=()=>{insert([...file.files]);file.value=''};
 form.ondragover=e=>{if(e.dataTransfer.types.includes('Files'))e.preventDefault()};
 form.ondrop=e=>{if(e.dataTransfer.files.length){e.preventDefault();insert([...e.dataTransfer.files])}};
 $('#new-chat').addEventListener('click',endTalk,true);
 $('#assistant-model').addEventListener('change',endTalk,true);
}

async function createChat(){try{const result=await api("/api/chats",{method:"POST",body:JSON.stringify({model_id:state.model,project_id:activeProject})});state.chat=result.chat;historyTab='chats';state.search='';$('#history-search').value='';renderMessages();$("#chat-title").textContent=state.chat.title;await loadChats();$("#message-input").focus()}catch(e){toast(e.message)}}
async function openChat(id){try{state.chat=(await api(`/api/chats/${encodeURIComponent(id)}`)).chat;activeProject=state.chat.project_id||'personal';renderMessages();$("#chat-title").textContent=state.chat.title;await loadChats()}catch(e){toast(e.message)}}
async function deleteChat(id){endTalk();const chat=state.chats.find(c=>c.id===id);if(!await confirmAction("Delete conversation",`Delete “${chat?.title||"this conversation"}” and its messages? This cannot be undone.`))return;try{await api(`/api/chats/${encodeURIComponent(id)}`,{method:"DELETE"});if(state.chat?.id===id)state.chat=null;renderMessages();await loadChats();toast("Conversation deleted.")}catch(e){toast(e.message)}}
function studioShortcut(raw){
 const t=raw.toLowerCase().trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/^\//,'').replace(/^(?:hey )?vi[, ]+/,'').replace(/[.!?]+$/,'').trim().replace(/\s+/g,' ');
 const alias={'go builder':'go library','aller a builder':'go library','aller a game master':'go game-master','go to game master':'go game-master','ouvre le journal':'log all','affiche le journal':'log all','montre les logs':'log all','ouvre une note rapide':'note','ouvre une nouvelle note':'note','nouvelle note':'note','ouvre les parametres':'go settings','go library':'go library','ouvre la bibliotheque':'go library','ouvre la bibliotheque de vi':'go library','ouvrir game master':'go game-master','va sur game master':'go game-master','ouvre vi watcher':'watcher','affiche vi watcher':'watcher','show vi watcher':'watcher','open watcher':'watcher','open quick notes':'note','sauvegarde':'save','decharge les modeles':'unload','ouvre les commandes':'help','commandes':'help','commands':'help','game master':'go game-master','go game master':'go game-master','open quick note':'note','ouvre une note':'note','ouvre quick note':'note','open vi':'ask','ouvre vi':'ask','show logs':'log all','open logs':'log all','ouvre les logs':'log all','affiche les logs':'log all','show watcher':'watcher','ouvre watcher':'watcher','free memory':'unload','libere la memoire':'unload','new conversation':'new','nouvelle conversation':'new','save document':'save','enregistre le document':'save','aide':'help','recherche':'search','affiche les erreurs':'log errors'};
 const page=window.viCore.pageCommand(raw);
 if(page)return page;
 if(Object.hasOwn(alias,t))return '/'+alias[t];
 return /^(help|note|ask|save|search|log errors|log all|watcher|unload|new)$/.test(t)?'/'+t:null
}
async function viShortcut(cmd){
 const start=performance.now();viFx.log('Command requested · '+cmd);
 try{const result=await window.viRunShortcut(cmd,'assistant');viFx.log(cmd+' · '+result.slice(0,100)+' · '+Math.round(performance.now()-start)+' ms');toast(result);if(talkMode)await playAssistantAudio(result,state.model);return true}
 catch(e){viFx.log(cmd+' · '+e.message,true);toast(e.message);return false}
}
async function reviewStudioCommand(text,approved=false){
 await window.viPermissionQueue;
 const plan=await api('/api/commands/preview',{method:'POST',body:JSON.stringify({text})});
 if(plan.kind==='file_unavailable'){toast('Vi cannot open files yet.');return false}
 if(plan.kind==='typing_unavailable'){
  toast('Text input requires a verified Vi Bridge typing integration.');return false;
 }
 if(plan.confirm&&plan.kind!=='open'&&!(approved&&plan.kind==='close')){
  const accepted=await confirmAction('Review system command',plan.kind+' · '+plan.target+'\nContinue?');
  if(!accepted){viFx.log('Command · cancelled');return false}
  viFx.log('Command approved · '+plan.kind+' · '+plan.target);
 }
 return true;
}
async function sendMessage(event,textOverride=null,operation=null,approved=false){event?.preventDefault();if(globalThis.viLinkedBusy?.()||state.sending||(!operation&&state.replaying)){toast("Please wait for the current request.");return}const input=$("#message-input"),button=$("#send-button"),regenerate=operation?.type==="regenerate",text=(textOverride??input.value).trim();if(!regenerate&&!text)return;
if(!operation){const custom=await viTypedCommand(text);if(custom===true){input.value='';input.dispatchEvent(new Event('input'));if(talkMode)await playAssistantAudio('Done.',state.model);return}if(custom){input.value=custom;return sendMessage(null)}}if(!operation&&studioShortcut(text)){if(await viShortcut(studioShortcut(text))&&input.value.trim()===text){input.value='';input.dispatchEvent(new Event('input'))}return}
if(webOn&&text.includes('[End of file]')){toast('Turn off web search before sending a file.');return}
if($("#vi-access")?.isConnected&&!$("#vi-access").hidden){$("#vi-access button").click();return}
if(!state.models.length||!state.model){toast("Refresh the model list and select an available model in Settings.");return}const webSearch=!operation&&webOn,provider=engine,followup=webSearch&&followupNote();
if(webSearch&&text.length>500&&!/^https:\/\/\S{1,2040}$/.test(text)){toast("Use a search query of up to 500 characters.");return}
if(!operation&&!webSearch&&!await reviewStudioCommand(text,approved).catch(e=>{toast(e.message);return false}))return;
state.sending=true;button.disabled=true;let confirmedSwitch=false;try{if(!regenerate&&!state.chat)await createChat();if(!state.chat)return;if(state.chat.messages?.length&&state.chat.model_id!==state.model){confirmedSwitch=true}if(webSearch)viFx.log("Web search · "+engines[provider]);
setOrbState("thinking");if(!regenerate){if(textOverride===null){input.value="";input.style.height="auto";}const temp={id:`pending-${Date.now()}`,role:"user",content:text,model_id:state.model,versions:[]};state.chat.messages=[...(state.chat.messages||[]),temp];renderMessages()}const assistantNode=document.createElement("article");assistantNode.className="message assistant pending-message";assistantNode.innerHTML='<div class="role">Assistant</div><div class="message-content">Thinking…</div>';if(webSearch)assistantNode.querySelector(".message-content").textContent="Finding sources and reading accessible articles…";const host=$("#chat-messages");
const target=regenerate?host.querySelector('[data-message-id="'+operation.message_id+'"]'):null;
if(target)target.after(assistantNode);else host.append(assistantNode);
assistantNode.scrollIntoView({block:"nearest"});
const started=performance.now(),kind=regenerate?'Regenerate':operation?.type==='resend'?'Resend':'Message';
viFx.log(kind+' requested · '+viFx.name(state.model));const requestId=state.chat.id;let assistantText="";const response=await fetch(webSearch?"/api/chat/web-stream":"/api/chat/stream",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({search_provider:provider,followup,web_search:webSearch,direct_bridge:!webSearch,chat_id:requestId,model_id:state.model,message:regenerate?"":text,confirm_model_switch:confirmedSwitch,operation:regenerate?"regenerate":"send",message_id:operation?.message_id,confirmed_repeat:operation?.confirmed_repeat===true})});if(!response.ok){const err=await response.json().catch(()=>({}));if(response.status===428){
 if(!input.value&&!regenerate)input.value=text;
 await checkAccess();viFx.log("Chat · Open WebUI key unavailable. Check the vault.",true)
}
throw Object.assign(new Error(err.error?.message||`Request failed (${response.status}).`),{status:response.status,code:err.error?.code})}const reader=response.body.getReader(),decoder=new TextDecoder();let buffer="";const consumePacket=packet=>{const line=packet.split("\n").find(x=>x.startsWith("data: "));if(!line)return;const item=JSON.parse(line.slice(6));if(item.type==="delta"){assistantText+=item.text;const content=assistantNode.querySelector(".message-content");content.textContent=assistantText}if(item.type==="error")throw new Error(item.message);if(item.type==="web_sources")viFx.log("Web search · "+Number(item.read||0)+" article excerpts / "+Number(item.count)+" sources");if(item.type==="action"&&item.action!=="vi_core.read")setOrbState("executing")};while(true){const {value,done}=await reader.read();if(done)break;buffer+=decoder.decode(value,{stream:true});const packets=buffer.split("\n\n");buffer=packets.pop()||"";for(const packet of packets)consumePacket(packet)}buffer+=decoder.decode();if(buffer.trim())consumePacket(buffer);if(!assistantText.trim())throw new Error("Open WebUI completed the request without returning a response. Check that the selected model has its authorized tool enabled.");const updated=(await api("/api/chats/"+encodeURIComponent(requestId))).chat;
viFx.log('Reply received · '+((performance.now()-started)/1000).toFixed(1)+' s · '+assistantText.length+' characters');
const latest=regenerate?updated.messages.find(m=>m.id===operation.message_id):updated.messages.at(-1);
if(Array.isArray(latest?.tool_actions))latest.tool_actions.forEach(viFx.action);
if(state.chat?.id!==requestId||state.route!=="assistant"){setOrbState("idle");return}
state.chat=updated;viFx.feel(assistantText);renderMessages();$("#chat-title").textContent=updated.title;
if(regenerate){
 const current=updated.messages.find(x=>x.id===operation.message_id);
 host.querySelector('[data-message-id="'+operation.message_id+'"]')?.scrollIntoView({block:"nearest"});
 viFx.log("Response version "+(current.active_version+1)+" saved");toast("Response version "+(current.active_version+1)+" saved.");
}else if(operation?.type==="resend"){viFx.log("Resent in a new branch · Original preserved");toast("Resent in a new branch. Original chat preserved.");}
await loadChats();if((talkMode||state.voicePrefs.auto_play)&&assistantText)playAssistantAudio(assistantText,state.model);else setOrbState("idle")}catch(error){if(talkMode)endTalk();if(!regenerate&&textOverride===null&&!input.value&&input.isConnected){input.value=text;input.dispatchEvent(new Event("input"))}if(webSearch&&error.status!==428){viFx.log(engines[provider]+" · "+(["provider_http","provider_down","challenge","serper_key","no_sources","search_failed"].includes(error.code)?error.message:"Search request failed"),true);if(!input.value)input.value=text;if(error.code==="challenge")$("#vi-engine-menu")?.classList.add("attention")}setOrbState("error");toast(error.message);if(state.chat?.id){try{state.chat=(await api(`/api/chats/${encodeURIComponent(state.chat.id)}`)).chat;renderMessages()}catch{}}}finally{state.sending=false;globalThis.viRefreshLinked?.();button.disabled=false;input.focus({preventScroll:true})}}
const engines={news:'Google News',duckduckgo:'DuckDuckGo',google:'Google via Serper',openwebui:'Open WebUI'};
let engine='duckduckgo',webOn=false;
try{
 const pref=localStorage.getItem('vi.engine');
 if(Object.hasOwn(engines,pref))engine=pref;
 webOn=sessionStorage.getItem('vi.webOn')==='yes'
}catch{}
function webPreferences(){
 const pick=$('#search-engine');if(!pick)return;
 const draw=()=>{
  $('#serper-fields').hidden=engine!=='google';
  $('#search-note').textContent=({news:'Dated headlines from the last 24 hours. Today uses your computer’s local date. No Serper key required.',duckduckgo:'No key required. Uses DuckDuckGo HTML results. Requests may be rate limited.',google:'Uses Serper to retrieve Google results. A separate Serper API key is required. Usage may incur charges.',openwebui:'Uses the search engine already configured in Open WebUI. Web Search must be enabled there.'})[engine];
 };
 pick.value=engine;draw();
 pick.onchange=()=>{
  engine=pick.value;draw();
  try{localStorage.setItem('vi.engine',engine);toast('Search engine saved · '+engines[engine])}catch{toast('Saved for this session only.')}
 };
 const key=$('#serper-key');
 for(const action of ['save','remove'])$('#serper-'+action).onclick=async()=>{
  try{
   if(action==='remove'&&!await confirmAction('Remove Serper key?','Remove this key from the selected credential store?'))return;
   await api('/api/credentials/serper',action==='save'?{method:'POST',body:JSON.stringify({secret:key.value.trim()})}:{method:'DELETE'});
   key.value='';toast(action==='save'?'Serper key saved.':'Serper key removed.')
  }catch(e){toast(e.message)}
 };
}
let dismissedFollowup=null;
function followupNote(){
 const bar=$("#vi-followup");
 if(!bar?.isConnected)return false;
 const last=state.chat?.messages?.at(-1),key=state.chat?.id+'/'+last?.id;
 const parts=(last?.content||'').split('\n\nWeb sources:\n');
 const show=webOn&&last?.role==='assistant'&&parts.length>1&&/\?(?:\s*\[[\d, ]+\]|[\s*])*$/.test(parts[0])&&key!==dismissedFollowup;
 bar.hidden=!show;
 if(show)bar.querySelector('button').onclick=()=>{dismissedFollowup=key;bar.hidden=true;$('#message-input').focus()};
 return show
}

function bindWeb(){
 const btn=$("#vi-web"),input=$("#message-input");
 function draw(){
  followupNote();btn.setAttribute('aria-pressed',String(webOn));
  input.placeholder=webOn?'Search with '+engines[engine]+'…':'Write a message…';
  btn.title='Web search '+(webOn?'on':'off')+' · '+engines[engine];
  btn.querySelector('span').textContent=webOn?engines[engine]:'Web search';
 }
 const menu=$("#vi-engine-menu");
 menu.onclick=()=>{
  const dialog=document.createElement("dialog");dialog.className="dialog-card vi-engines";
  dialog.innerHTML='<h2>Search engine</h2><p>Selecting an engine turns on web search. Press Send to submit your question.</p>';
  for(const [id,name] of Object.entries(engines)){
   const choice=document.createElement("button");choice.type="button";choice.className="button secondary";
   choice.textContent=(engine===id?"✓ ":"")+name+({news:" · dated headlines",google:" · API key",duckduckgo:" · web",openwebui:" · configured engine"})[id];
   choice.onclick=()=>{
    if(state.sending)return;
    engine=id;webOn=true;menu.classList.remove("attention");
    try{localStorage.setItem("vi.engine",engine);sessionStorage.setItem("vi.webOn","yes")}catch{}
    draw();dialog.close();input.focus();
   };
   dialog.append(choice)
  }
  const cancel=document.createElement("button");cancel.className="button secondary";cancel.textContent="Cancel";cancel.onclick=()=>dialog.close();dialog.append(cancel);
  document.body.append(dialog);dialog.onclose=()=>dialog.remove();dialog.showModal()
 };
 draw();
 btn.onclick=()=>{
  webOn=!webOn;try{sessionStorage.setItem('vi.webOn',webOn?'yes':'no')}catch{}
  draw();input.focus();
  toast(webOn?'Web search on · Each new message goes to '+engines[engine]+' until switched off.':'Web search off · Normal chat restored.')
 };
 checkAccess().catch(e=>toast(e.message))
}
async function checkAccess(){
 const host=$('#vi-access');if(!host?.isConnected)return true;
 const access=await api('/api/chat/access');
 if(!host.isConnected)return false;
 host.hidden=access.ready;
 if(access.ready)return true;
 host.querySelector('span').textContent=access.locked?'Unlock your vault to chat.':'Open WebUI key unavailable. Check Settings.';
 const button=host.querySelector('button');
 button.textContent=access.locked?'Unlock vault':'Settings';
 button.onclick=()=>access.locked?showUnlock():$('.nav-item[data-route="settings"]').click();
 return false
}
function showUnlock(){
 if($('#quick-unlock'))return;
 const d=document.createElement('dialog');d.className='dialog-card';d.id='quick-unlock';
 d.innerHTML='<form><h2>Unlock vault</h2><p>Enter your Vi Studio vault password to resume this session.</p><input class="history-search" type="password" autocomplete="off" required aria-label="Vault password"><p role="alert"></p><div class="dialog-actions"><button type="button" class="button secondary">Cancel</button><button type="submit" class="button primary">Unlock</button></div></form>';
 document.body.append(d);
 d.onclose=()=>d.remove();d.querySelector('button').onclick=()=>d.close();
 d.querySelector('form').onsubmit=async e=>{
  e.preventDefault();const password=d.querySelector('input'),submit=d.querySelector('[type=submit]');
  submit.disabled=true;
  try{
   await vaultRequest('unlock',password.value);password.value='';d.close();
   if(await checkAccess()){await refreshModels(false);setOrbState('idle');toast('Vault unlocked. You can send your message.');$('#message-input')?.focus()}
  }catch(err){password.value='';if(d.open)d.querySelector('[role=alert]').textContent=err.message;else toast(err.message)}
  finally{submit.disabled=false}
 };d.showModal()
}
function sourceLinks(body,raw){
 const cut=raw.lastIndexOf("\n\nWeb sources:\n");
 if(cut<0)return raw;
 const lines=raw.slice(cut+"\n\nWeb sources:\n".length).split("\n");
 if(lines.length>5)return raw;
 const sources=[];
 for(const [i,line] of lines.entries()){
  const m=line.match(/^\[(\d)\] (https?:\/\/\S+)(?: (.+))?$/);
  if(!m||Number(m[1])!==i+1)return raw;
  try{
   const url=new URL(m[2]);if(url.username||url.password||!['https:','http:'].includes(url.protocol))return raw;
   const parts=(m[3]||'').split(' · ');
   const type=/^(Article excerpt|Feed summary|Search snippet|Headline)$/.test(parts[0])?parts.shift():'';
   const publisher=(type&&parts.shift())||url.hostname.replace(/^www\./,'');
   const date=/^\d{4}-\d\d-\d\d/.test(parts[0]||'')?parts.shift():'';
   sources.push({url:url.href,publisher,date,type,title:parts.join(' · ')||publisher});
  }catch{return raw}
 }
 const text=raw.slice(0,cut);
 if(!document.createTextNode)return text;
 function add(parent,tag,cls,value){
  const n=document.createElement(tag);if(cls)n.className=cls;if(value)n.textContent=value;parent.append(n);return n
 }
 function link(parent,id,label,cls){
  const s=sources[id-1],a=add(parent,'a',cls,label);
  a.href=s.url;a.target='_blank';a.rel='noopener noreferrer';a.title=s.title+' · '+s.url;return a
 }
 function citations(line){
  return [...new Set([...line.matchAll(/\[([1-5](?:\s*,\s*[1-5])*)\]/g)].flatMap(m=>m[1].split(',').map(Number)).filter(id=>sources[id-1]))]
 }
 function inline(parent,line){
  line=line.replace(/\[([1-5](?:\s*,\s*[1-5])+)\]/g,(_,v)=>v.split(',').map(n=>'['+n.trim()+']').join(''));
  const re=/\*\*([^*\n]+)\*\*|\*([^*\n]+)\*|`([^`\n]+)`|\[([1-5])\]/g;
  let start=0;
  for(const m of line.matchAll(re)){
   parent.append(document.createTextNode(line.slice(start,m.index)));
   if(m[4]&&sources[m[4]-1])link(parent,+m[4],m[4],'vr-ref');
   else if(m[4])parent.append(document.createTextNode(m[0]));
   else add(parent,m[1]?'strong':m[2]?'em':'code','',m[1]||m[2]||m[3]);
   start=m.index+m[0].length
  }
  parent.append(document.createTextNode(line.slice(start)))
 }
 const view=document.createElement('div');view.className='vr-read';
 const headings=[...text.matchAll(/^[ \t]*(?:#{1,4}\s*)?(\d{1,2})[.)][ \t]+\*\*([^*\n]+)\*\*/gm)];
 function paragraphs(parent,content){
  for(const part of content.trim().split(/\n\s*\n/)){
   if(!part)continue;
   for(const chunk of part.trim().split(/\n(?=\s*[-•*]\s+\*\*)/)){
    const row=add(parent,'p'),m=chunk.match(/^\s*(?:[-•*]\s+|#{1,4}\s+)?\*\*([^*\n]+)\*\*/);
    const id=citations(chunk)[0];
    if(m&&id){
     link(row,id,m[1],'vr-title');inline(row,chunk.slice(m[0].length))
    }else inline(row,chunk)
   }
  }
 }
 if(!headings.length||text.includes('```')){
  if(text.includes('```'))add(view,'p','',text);else paragraphs(view,text)
 }else{
  paragraphs(view,text.slice(0,headings[0].index));
  for(const [i,h] of headings.entries()){
   const section=add(view,'section','vr-story');
   const title=add(section,'h3');add(title,'span','vr-num',h[1].padStart(2,'0'));
   let summary=text.slice(h.index+h[0].length,headings[i+1]?.index??text.length).trim();
   const ids=citations(h[2]+' '+summary);
   const name=h[2].replace(/\s*\[[\d, ]+\]/g,'').trim();
   const id=ids[0]||sources.findIndex(s=>s.title.toLowerCase()===name.toLowerCase())+1;
   if(id)link(title,id,name,'vr-title');else inline(add(title,'span'),name);
   let publication='';
   summary=summary.replace(/\*?\((?:Published|Publié(?:e)?(?: le)?|Publication)\s*:?\s*([^()\n]{1,160})\)\*?/i,(_,v)=>{publication=v;return ''});
   summary=summary.replace(/^\s*\[[\d, ]+\]\s*/,'');
   if(ids.length===1)summary=summary.replaceAll('['+ids[0]+']','').replace(/[ \t]+([.,;!?])/g,'$1').trim();
   paragraphs(section,summary);
   if(ids.length||publication){
    const meta=add(section,'div','vr-meta');
    for(const id of ids){
     const s=sources[id-1];link(meta,id,s.publisher+' ↗','vr-pub');
     if(s.date)add(meta,'span','vr-date',s.date)
    }
    if(publication&&!ids.some(id=>sources[id-1].date)){
     const pub=ids.length===1?sources[ids[0]-1].publisher:'';
     if(pub&&publication.endsWith(', '+pub))publication=publication.slice(0,-pub.length-2);
     add(meta,'span','vr-date',publication)
    }
   }
  }
 }
 const list=add(view,'details','vr-list');
 add(list,'summary','',sources.length+' source'+(sources.length===1?'':'s'));
 const box=add(list,'div','vi-sources');
 sources.forEach((s,i)=>{
  const a=link(box,i+1,'','vi-news');
  add(a,'small','',[(i+1)+'. '+s.publisher,s.type,s.date].filter(Boolean).join(' · '));
  if(s.title!==s.publisher)add(a,'span','',s.title+' ↗')
 });
 body.replaceChildren(view);
 return text
}
function bindEmoji(input){
 const trigger=$('#vi-emoji'),picker=$('#emoji-picker');
 if(!trigger||!picker)return;
 const groups={
  Smileys:'😀 😃 😄 😁 😆 😅 😂 🤣 🥲 😊 😇 🙂 🙃 😉 😌 😍 🥰 😘 😋 😛 😜 🤪 🤨 🧐 🤓 😎 🥸 🤩 🥳 😏 😒 😞 😔 😟 😕 🙁 😣 😫 🥺 😢 😭 😤 😠 😡 🤯 😳 🥵 🥶 😱 😰 🤗 🤔 🫡 🤭 🤫 🫠 😐 🙄 😬 😮 🥱 😴 🤤 😵 🤐 🤢 🤧 😷 🤠 😈 👻 💀 👽 🤖 😺',
  Gestures:'👋 🤚 ✋ 🖖 👌 ✌️ 🤞 🫰 🤟 🤘 🤙 👈 👉 👆 👇 ☝️ 👍 👎 ✊ 👊 👏 🙌 🫶 🤝 🙏 💪 ✍️ 👀 💅 🤦 🤷 🧠 🫂',
  Hearts:'❤️ 🧡 💛 💚 💙 💜 🖤 🤍 🤎 🩵 🩷 💔 ❤️‍🔥 💕 💞 💓 💗 💖 💘 💝 💟 💯 💋 💌 🥀 🌹 🌻',
  Nature:'🐱 🐶 🦊 🐺 🦁 🐯 🐰 🐻 🐼 🐸 🐔 🦉 🐦 🦋 🐍 🐉 🐬 🐳 🐾 🌵 🌲 🌿 🍀 🍄 🌸 🌍 🌙 🌞 ⭐ 🌟 🌈 ⚡ 🔥 ❄️ 💧 🌊',
  Objects:'☕ 🍺 🍷 🍕 🍔 🍜 🎂 🎁 🎉 🏆 ⚽ 🎲 🎮 🕹️ 🎧 🎤 🎵 🎸 🎬 📷 📚 ✏️ 📝 💻 🖥️ 📱 💡 🔋 ⚙️ 🔧 🔑 🔒 🛡️ ⚔️ 🚀 🛸 🪐 💎 ✨ 💥 ✅ ❌ ⚠️ ❓ ❗ 💬'
 };
 const tabs=picker.querySelector('nav'),grid=picker.querySelector('.emoji-grid');
 const valid=new Set(Object.values(groups).join(' ').split(' '));
 let recent=[];
 try{recent=JSON.parse(localStorage.getItem('vi.recentEmoji')||'[]').filter(x=>valid.has(x)).slice(0,16)}catch{}
 function draw(name){
  grid.replaceChildren();
  for(const tab of tabs.children)tab.setAttribute('aria-pressed',String(tab.textContent===name));
  const values=name==='Recent'?recent:groups[name].split(' ');
  for(const emoji of values){
   const b=document.createElement('button');b.type='button';b.textContent=emoji;
   b.onclick=()=>{
    if(input.value.length-input.selectionEnd+input.selectionStart+emoji.length>input.maxLength){toast('Message is too long.');return}
    input.setRangeText(emoji,input.selectionStart,input.selectionEnd,'end');
    recent=[emoji,...recent.filter(x=>x!==emoji)].slice(0,16);
    try{localStorage.setItem('vi.recentEmoji',JSON.stringify(recent))}catch{}
    picker.hidePopover();input.focus({preventScroll:true});input.dispatchEvent(new Event('input',{bubbles:true}))
   };
   grid.append(b)
  }
  grid.scrollTop=0
 }
 function position(){
  const r=trigger.getBoundingClientRect(),w=picker.offsetWidth,h=picker.offsetHeight;
  picker.style.left=Math.max(6,Math.min(innerWidth-w-6,r.right-w))+'px';
  picker.style.top=Math.max(6,Math.min(innerHeight-h-6,r.top-h-8))+'px'
 }
 const observer=new ResizeObserver(position);
 picker.addEventListener('toggle',e=>{
  const open=e.newState==='open';trigger.setAttribute('aria-expanded',String(open));
  if(open){observer.observe(document.documentElement);observer.observe(picker);position()}else observer.disconnect()
 });
 trigger.setAttribute('popovertarget','emoji-picker');
 picker.onbeforetoggle=e=>{
  if(e.newState!=='open')return
  tabs.replaceChildren();
  for(const name of [...(recent.length?['Recent']:[]),...Object.keys(groups)]){
   const tab=document.createElement('button');tab.type='button';tab.textContent=name;tab.onclick=()=>draw(name);tabs.append(tab)
  }
  draw('Smileys');requestAnimationFrame(()=>{if(picker.matches(':popover-open'))position()})
 }
}

function bindComposerKeys(){bindWeb();bindEmoji($("#message-input"));const input=$("#message-input");if(!input)return;const resize=()=>{input.style.height="auto";input.style.height=`${Math.min(input.scrollHeight+2,168)}px`};input.addEventListener("input",resize);input.addEventListener("keydown",event=>{if(event.key!=="Enter"||event.shiftKey||event.isComposing||event.keyCode===229)return;event.preventDefault();if(!state.sending)$("#composer").requestSubmit()});resize()}
function credentialLabel(kind){return "Checking credential store…"}
function gmAutoOrder(){try{const v=localStorage.getItem('vi.gm.autoOrder');if(['local','local-only'].includes(v))return v}catch{}return 'cloud'}
async function bindSettings(){
 const autoSelect=$('#gm-auto-order');
 if(autoSelect){autoSelect.value=gmAutoOrder();autoSelect.onchange=()=>{try{localStorage.setItem('vi.gm.autoOrder',autoSelect.value)}catch{toast('Could not save routing preference.')}};}
 const gmSelect=$('#gm-profile');
 if(gmSelect){
  try{gmSelect.value=localStorage.getItem('vi.gm.profile')||'Balanced'}catch{}
  if(!gmSelect.value)gmSelect.value='Balanced';
  gmSelect.onchange=()=>{try{localStorage.setItem('vi.gm.profile',gmSelect.value)}catch{toast('Could not save generation profile.')}};
 }
 serviceUI.settings();const mode=$('#wt-mode');mode.value=dockPrefs.mode;mode.onchange=()=>dockMode(mode.value);webPreferences();let s={watcher_enabled:false,credential_storage_mode:"encrypted_vault",voice_preferences:{},encrypted_vault:{exists:false,unlocked:false,algorithm:"scrypt + AES-256-GCM"},model_tool_permissions:{}};try{s=await api("/api/settings");if(!$("#watcher-enabled"))return;vaultNotice(s);$("#watcher-enabled").checked=s.watcher_enabled;$("#credential-storage").value=s.credential_storage_mode||"encrypted_vault";state.voicePrefs={auto_play:s.voice_preferences?.auto_play===true,speed:Number(s.voice_preferences?.speed||1),voices:s.voice_preferences?.voices||{}};$("#owui-key").placeholder=s.openwebui_credential_saved===null?"Unlock vault to check saved key":s.openwebui_credential_saved?"A key is saved in secure storage":"No key saved";$("#bridge-key").placeholder=s.bridge_credential_saved===null?"Unlock vault to check saved key":s.bridge_credential_saved?"A key is saved in secure storage":"No key saved";$("#vault-confirm-wrap").hidden=s.encrypted_vault.exists;$("#vault-password-confirm").required=!s.encrypted_vault.exists;$("#vault-create").hidden=s.encrypted_vault.exists;$("#vault-unlock").hidden=!s.encrypted_vault.exists;$("#vault-lock").disabled=!s.encrypted_vault.unlocked;
 const remember=$("#vault-remember");
 remember.checked=s.remember_vault_session;
 remember.disabled=s.credential_storage_mode!=="encrypted_vault"||!s.encrypted_vault.unlocked;
 remember.onchange=async()=>{
  const enabled=remember.checked;
  remember.disabled=true;
  try{
   const result=await api("/api/vault/remember",{method:"POST",body:JSON.stringify({enabled})});
   remember.checked=result.enabled;
   toast(enabled?"Automatic unlock enabled.":"Automatic unlock disabled.");
  }catch(error){remember.checked=!enabled;toast(error.message)}
  finally{remember.disabled=false}
 };
 renderVaultStatus(s)}catch(e){toast(e.message)}$('.quiet-close')?.remove();$('#tool-model-permissions')?.closest('.card')?.after(quietCloseCard());$("#save-owui").onclick=()=>saveCredential("openwebui");$("#clear-owui").onclick=()=>clearCredential("openwebui");$("#save-bridge").onclick=()=>saveCredential("bridge");$("#clear-bridge").onclick=()=>clearCredential("bridge");$("#vault-create").onclick=createVault;$("#vault-unlock").onclick=unlockVault;$("#vault-lock").onclick=lockVault;$("#credential-storage").onchange=async e=>{const previous=e.target.value;try{const result=await api("/api/settings",{method:"POST",body:JSON.stringify({credential_storage_mode:e.target.value})});e.target.value=result.credential_storage_mode;renderVaultStatus(result);toast("Credential storage preference saved.");bindSettings()}catch(error){e.target.value=previous;toast(error.message)}};$("#settings-refresh-models").onclick=async()=>{try{const models=await requestModels(true);if(!models)return;$("#model-summary").textContent=`${models.length} accessible model${models.length===1?"":"s"} found.`;bindToolSettings(s);bindVoiceSettings()}catch{}};$("#watcher-enabled").onchange=async e=>{try{const status=await api("/api/settings",{method:"POST",body:JSON.stringify({watcher_enabled:e.target.checked})});if($("#watcher-state"))$("#watcher-state").textContent=status.watcher_enabled?"Enabled":"Paused";if($("#watcher-dot"))$("#watcher-dot").className="status-dot";if($("#status-watcher"))$("#status-watcher").textContent=`Watcher · ${status.watcher_enabled?"Enabled":"Paused"}`;if(status.watcher_enabled)startWatcherPolling();else stopWatcherPolling();toast(status.watcher_enabled?"Watcher enabled.":"Watcher paused.")}catch(error){e.target.checked=!e.target.checked;toast(error.message)}};bindToolSettings(s);bindVoiceSettings();$("#import-legacy").onclick=()=>$("#legacy-import-file").click();$("#legacy-import-file").onchange=importLegacy;$("#export-legacy-help").onclick=()=>toast("Open the original widget at http://127.0.0.1:8766 and use its history export in the browser developer console. See LEGACY-IMPORT.md.")}
function renderVaultStatus(settings){const v=settings.encrypted_vault;const node=$("#vault-status");const vaultSelected=settings.credential_storage_mode==="encrypted_vault";$("#vault-heading").textContent=vaultSelected?"Credential vault":"Optional encrypted local vault";$("#vault-password").disabled=!vaultSelected;$("#vault-password-confirm").disabled=!vaultSelected;$("#vault-create").disabled=!vaultSelected;$("#vault-unlock").disabled=!vaultSelected;$("#vault-lock").disabled=!vaultSelected||!v.unlocked;if(!vaultSelected){node.textContent="System keyring selected. The local vault is not accessed while this option is active.";return}if(v.unlocked){node.textContent=`Encrypted vault unlocked · ${v.algorithm}. It will remain available for this server session.`;return}if(v.exists){node.textContent="Encrypted vault found and locked. Unlock it to use saved credentials.";return}node.textContent="Create an encrypted local vault to store credentials with a master password."}
async function vaultRequest(action,password){return api(`/api/vault/${action}`,{method:"POST",body:JSON.stringify({password})})}
async function createVault(){const password=$("#vault-password").value,confirm=$("#vault-password-confirm").value;if(password!==confirm){toast("The master passwords do not match.");return}try{const result=await vaultRequest("create",password);$("#vault-password").value="";$("#vault-password-confirm").value="";const settings=await api("/api/settings");settings.encrypted_vault=result.vault;renderVaultStatus(settings);toast("Encrypted vault created and unlocked.");bindSettings()}catch(e){$("#vault-password").value="";$("#vault-password-confirm").value="";toast(e.message)}}
async function unlockVault(){const password=$("#vault-password").value;if(!password){toast("Enter the vault master password.");return}try{const result=await vaultRequest("unlock",password);$("#vault-password").value="";const settings=await api("/api/settings");settings.encrypted_vault=result.vault;renderVaultStatus(settings);vaultNotice(settings);await requestModels(false);setOrbState("idle");toast("Encrypted vault unlocked.");if(state.route==="settings"){await bindSettings();const host=$("#diagnostic-list");if(host)host.replaceChildren();if($("#tools-status"))$("#tools-status").textContent="Vault unlocked. Run Test connections again."}}catch(e){$("#vault-password").value="";toast(e.message)}}
async function lockVault(){try{await vaultRequest("lock","");location.reload()}catch(e){toast(e.message)}}
async function saveCredential(kind){const input=$(kind==="openwebui"?"#owui-key":"#bridge-key"),service=kind==="openwebui"?"openwebui":"bridge",value=input.value;if(!value.trim()){toast("Enter a credential first.");return}try{await api(`/api/credentials/${service}`,{method:"POST",body:JSON.stringify({secret:value})});input.value="";if(kind==="openwebui")await requestModels(false);toast("Credential saved to secure storage.");bindSettings()}catch(e){toast(e.message)}}
async function clearCredential(service){if(!await confirmAction("Remove saved credential?","This removes the saved credential from secure storage."))return;try{await api(`/api/credentials/${service}`,{method:"DELETE"});toast("Saved credential removed.");bindSettings()}catch(e){toast(e.message)}}
async function importLegacy(event){const file=event.target.files?.[0];event.target.value="";if(!file)return;try{const payload=JSON.parse(await file.text());if(!await confirmAction("Import Vi history?","A backup of the current Vi Studio database will be created before import. Existing conversations will be deduplicated."))return;const result=await api("/api/import/legacy",{method:"POST",body:JSON.stringify(payload)});toast(`Imported ${result.imported} conversations · ${result.skipped} skipped · database backup created.`)}catch(e){toast(e.message||"The selected file is not valid JSON.")}}
function signInFace(){
 const svg=viFx.portrait.slice(viFx.portrait.indexOf('<svg'),viFx.portrait.indexOf('</svg>')+6);
 return svg.replace(/<g id="vx-necklace">.*?<\/g>/,'').replace('<path fill="url(#vxSkin)" stroke="#473175"',`<g id="vi-leather">
<defs>
<linearGradient id="black-hide"><stop stop-color="#01030a"/><stop offset=".18" stop-color="#273548"/><stop offset=".27" stop-color="#0b1019"/><stop offset=".49" stop-color="#030409"/><stop offset=".72" stop-color="#141320"/><stop offset=".84" stop-color="#332941"/><stop offset="1" stop-color="#040510"/></linearGradient>
<linearGradient id="lapel" x2=".28" y2="1"><stop stop-color="#44485a"/><stop offset=".24" stop-color="#0f121e"/><stop offset=".62" stop-color="#03050b"/><stop offset=".85" stop-color="#232939"/><stop offset="1" stop-color="#050911"/></linearGradient>
</defs>
<path fill="url(#black-hide)" stroke="#516585" d="M104 280Q118 246 145 241L202 223L199 199L209 197Q240 236 271 197L281 200L278 223L335 241Q364 246 377 280Z"/>
<path fill="url(#lapel)" stroke="#566478" d="M199 199Q218 205 239 231L239 259L201 233Z M281 199Q262 205 241 231L241 259L279 233Z"/>
<path fill="#060911" stroke="#424c68" d="M201 225L187 238L219 251L211 254L237 272Z M279 225L293 238L261 251L269 254L243 272Z"/>
<path fill="none" stroke="#9eecff" stroke-width="1.5" d="M200 200Q213 204 226 218M191 239L208 246"/>
<path fill="none" stroke="#c492ff" stroke-width="1.5" d="M280 200Q267 204 254 218M289 239L272 246"/>
<path stroke="#909bac" stroke-width="2" stroke-dasharray="1 2" d="M240 231V270"/>
<rect x="238" y="231" width="4" height="9" rx="1" fill="#8091a6"/>
</g>
<path fill="url(#vxSkin)" stroke="#473175"`).replace('<defs>',`<defs><linearGradient id="glass" x2=".28" y2="1"><stop stop-color="#314363"/><stop offset=".34" stop-color="#070d1d"/><stop offset=".8" stop-color="#100f24"/><stop offset="1" stop-color="#453569"/></linearGradient>`)
 .replace(/<g id="vx-eyes">.*?<\/g>/,`<g stroke="#0a1125" stroke-width="2.5" fill="url(#glass)">
 <path d="M167 111 Q198 106 233 116 C235 133 220 141 201 139 Q175 137 167 111 Z"/>
 <path d="M313 111 Q282 106 247 116 C245 133 260 141 279 139 Q305 137 313 111 Z"/>
 <path d="M232 119 Q240 115 248 119" fill="none" stroke-width="4"/>
 <path d="M175 114 Q201 110 228 118 M253 118 Q276 111 303 114" fill="none" stroke="#90fbff" stroke-width="1.2"/>
 <path d="M194 114 L181 128 L187 132 L204 114 M275 116 L258 133 L265 136 L287 114" fill="#bddaff" opacity=".23" stroke="none"/>
 </g>`);
}
async function welcome(){
 const screen=$('#vi-entry'),form=$('#vi-entry form'),input=$('#entry-key'),note=$('#entry-note'),go=$('#entry-go');
 $('#entry-face').innerHTML=signInFace();
 let retry=false;
 async function probe(){
  go.disabled=true;note.textContent='Checking vault…';
  try{
   const status=await api('/api/chat/access');
   if(!status.locked)return true;
   retry=false;input.hidden=false;input.required=true;go.textContent='Unlock';
   note.textContent='';input.focus();
  }catch{
   retry=true;input.hidden=true;input.required=false;go.textContent='Try again';
   note.textContent='Vi Studio is not responding. Check the local server.';
  }
  go.disabled=false;return false
 }
 if(!await probe())await new Promise(resolve=>{
  form.onsubmit=async e=>{
   e.preventDefault();if(go.disabled)return;
   if(retry){if(await probe())resolve();return}
   go.disabled=true;input.disabled=true;go.textContent='Unlocking…';note.textContent='';
   try{
    await vaultRequest('unlock',input.value);
    input.value='';resolve()
   }catch(error){
    input.value='';input.disabled=false;go.disabled=false;go.textContent='Unlock';
    note.textContent=error.status===403?'Could not unlock. Check your vault password.':error.message;
    input.focus()
   }
  }
 });
 screen.remove();$('#app').hidden=false;
}
const meterValue=m=>{
 const s=String(m.value).trim(),num=s.match(/^(-?\d+(?:[.,]\d+)?)\s*([%°a-zA-Z/]+)?$/);
 if(!num)return null;
 const n=Number(num[1].replace(',','.')),k=m.label.toLowerCase().replace(/[^a-z0-9]+/g,' ');
 const suffix=(num[2]||'').toLowerCase();
 let unit=suffix||'',limit=0;
 if(suffix==='%'||(!suffix&&/percent|utilization|pct|usage$/.test(k))){unit='%';limit=100}
 else if(/temp|thermal/.test(k)||m.source==='temperatures'||suffix==='°c'||suffix==='°f'){unit=/^(?:°?f)$/.test(suffix)||(!suffix&&/ f$/.test(k))?'°F':'°C';limit=unit==='°C'?100:212}
 else{
  const match=k.match(/\b(gib|gb|mb|mib|tb|kb|mhz|ghz|rpm|watts|w|seconds|hours)\b/);
  unit=unit||(match?.[1]||(/power/.test(k)?'w':''));
  unit=({mib:'MiB',gib:'GiB',gb:'GB',mb:'MB',tb:'TB',kb:'KB',w:'W',watts:'W',rpm:'RPM',mhz:'MHz',ghz:'GHz',seconds:'s',hours:'h'})[unit]||unit
 }
 const title=m.label.replace(/_/g,' ').replace(/\b(cpu|gpu|ram|vram|r2d2|ssd)\b/gi,x=>x.toUpperCase()).replace(/\s+(gb|mb|tb|gib|mib|percent|pct|c|watts|mhz|rpm)$/i,'');
 return {n,unit,k,limit,title,source:m.source}
};
function meterScale(m,all){
 let max=m.limit;
 if(!max){
  const family=k=>k.replace(/\b(used|usage|total|free|available|limit|maximum|max|capacity|current|draw)\b/g,'').replace(/ +/g,' ').trim();
  const total=all.find(x=>x.source===m.source&&x.unit===m.unit&&family(x.k)===family(m.k)&&/\b(total|limit|max|capacity)\b/.test(x.k)&&x.n>0);
  max=total?.n||0;
 }
 const relative=!max;
 if(relative){
  const top=Math.max(1,...all.filter(x=>x.unit===m.unit&&!x.limit).map(x=>Math.abs(x.n)));
  const base=10**Math.floor(Math.log10(top));
  max=Math.ceil(top/base)*base;
 }
 const fraction=Math.max(0,Math.min(1,m.n/max));
 return {fraction,max,relative}
}
function gauge(m,scale){
 const f=scale.fraction,idx=Math.min(4,Math.floor(f*5));
 const tint=['#61e4ff','#69e7cd','#c4a0ff','#ffb45c','#ff7186'][idx];
 const label=m.title,unit=m.unit,cap=scale.max;
 const card=document.createElement('div');card.className='wt-gauge';
 card.style.setProperty('--level',(100*f).toFixed(2)+'%');card.style.setProperty('--tint',tint);
 card.innerHTML='<div class="wt-track" aria-hidden="true"><div></div></div><strong></strong><span></span><small></small>';
 card.querySelector('strong').textContent=String(m.n)+(unit==='%'?'':' ')+unit;
 card.querySelector('span').textContent=label;
 card.querySelector('small').textContent='0–'+Number(cap.toPrecision(5))+unit+(scale.relative?' · relative':'');
 card.title=label+' · '+card.querySelector('strong').textContent;
 return card
}
function watcherCards(all){
 const visible=[],temps=[];
 for(const m of all){
  if(/\btotal\b/.test(m.k)&&/\b(ram|vram|disk|r2d2|memory|storage)\b/.test(m.k))continue;
  if(m.source==='temperatures'){
   if(!/\b(fan|rpm|threshold|critical|crit|limit|high|low|max|min|trip|power|voltage|alarm|count)\b/.test(m.k)&&['°C','°F'].includes(m.unit)&&Number.isFinite(m.n))
    temps.push(m.unit==='°F'?(m.n-32)*5/9:m.n);
  }else visible.push(m);
 }
 if(temps.length)visible.push({source:'temperatures',title:'Average',unit:'°C',limit:100,k:'average',n:Math.round(10*temps.reduce((a,b)=>a+b,0)/temps.length)/10});
 return visible
}
function drawWatcher(data,host){
 const metrics=data.metrics||[],all=metrics.map(meterValue).filter(Boolean);
 const graph=document.createDocumentFragment();
 const legend=document.createElement('div');legend.className='wt-legend';legend.innerHTML='<span>LOW</span><i></i><span>HIGH</span>';graph.append(legend);
 function group(name,list,core=false){
  if(!list.length)return;
  const section=document.createElement('section'),title=document.createElement('h3'),bars=document.createElement('div');
  title.textContent=name;bars.className='wt-bars'+(core?' wt-cores':'');
  if(core)section.className='wt-cpu';list.forEach(m=>bars.append(gauge(m,meterScale(m,all))));section.append(title,bars);graph.append(section)
 }
 const cores=(data.logical_cpus||[]).map(c=>({title:'CPU '+c.index,n:c.load,unit:'%',limit:100,k:'cpu',source:'Linux'}));
 group('CPU · Logical processors',cores,true);
 const cards=watcherCards(all);
 const buckets=new Map();
 for(const m of cards){
  const key=m.source==='temperatures'?'Thermal sensors':m.source==='gpu'||/gpu|vram/.test(m.k)?'GPU':/disk|storage|r2d2/.test(m.k)?'Storage':/ram|memory/.test(m.k)?'Memory':'System';
  if(!buckets.has(key))buckets.set(key,[]);
  buckets.get(key).push(m)
 }
 for(const [name,items] of buckets)group(name,items);
 const foot=document.createElement('p');foot.className='wt-info';
 foot.textContent=[...metrics.filter(m=>m.source!=='temperatures'&&!meterValue(m)&&!/total/i.test(m.label)).map(m=>m.label+' · '+m.value),...(data.sampled_at?['Sampled '+data.sampled_at]:[])].join('   /   ');
 if(!cores.length&&!cards.length)foot.textContent='No readings available.';
 graph.append(foot);host.replaceChildren(graph)
}
const dockPrefs=(()=>{
 let mode='standard',height=260;
 try{
  const v=JSON.parse(localStorage.getItem('vi.dock')||'{}');
  if(['minimal','standard','expanded'].includes(v.mode))mode=v.mode;
  if(Number.isFinite(v.height))height=v.height
 }catch{}
 return {mode,height,save(){try{localStorage.setItem('vi.dock',JSON.stringify({height:this.height,mode:this.mode}))}catch{}}}
})();
let watcherBusy=false,watcherPrompt='',watchEpoch=0;
function shortReadings(data){
 const all=(data.metrics||[]).map(meterValue).filter(Boolean);
 const cards=watcherCards(all);
 const rows=[];
 for(const [name,re] of [['CPU',/\bcpu\b/],['GPU',/\bgpu\b/],['VRAM',/vram|gpu.*memory|memory.*gpu/],['RAM',/\bram\b|memory/],['Disk',/disk|storage/],['R2D2',/r2d2/],['Temp',/^average$/]]){
  const pool=cards.filter(m=>re.test(m.k)&&!(name==='RAM'&&/gpu|vram/.test(m.k))&&!(name==='Disk'&&/r2d2/.test(m.k))&&!(name==='GPU'&&/memory|vram|fan|power|temp/.test(m.k)));
  if(name==='CPU'&&!pool.length&&data.logical_cpus?.length){
   const f=data.logical_cpus.reduce((a,c)=>a+c.load,0)/data.logical_cpus.length/100;
   rows.push({label:'CPU',value:Math.round(f*100)+'%',f});continue
  }
  const m=pool.find(x=>x.unit==='%')||pool.find(x=>/used|free|available/.test(x.k))||(name==='Temp'?pool[0]:null);
  if(!m)continue;
  const scale=meterScale(m,all),free=/free|available/.test(m.k);
  let value=m.n+m.unit,f=scale.fraction,label=name;
  if(free&&scale.relative){label+=' free';f=0}
  else if(free){f=1-f;value=Math.round(f*100)+'%'}
  else if(!scale.relative&&m.unit!=='%'&&name!=='Temp')value=m.n+'/'+scale.max+m.unit;
  rows.push({label,value,f})
 }
 return rows
}
function dockStatus(message){
 renderDockReadings([],message);$('#watcher-content').textContent=message;
 $('#wt-ask').disabled=true;watcherPrompt=''
}
function reportWatcher(data){
 updateWorkspaceMemory(data);
 const rows=shortReadings(data);
 const summary=watcherCards((data.metrics||[]).map(meterValue).filter(Boolean)).map(m=>m.title+' '+m.n+m.unit);
 for(const cpu of data.logical_cpus||[])summary.push('CPU '+cpu.index+' '+cpu.load+'%');
 watcherPrompt=summary.length?'Analyze this performance snapshot. Explain likely bottlenecks and suggest safe next steps. Temperature is an average across sensors.\n'+summary.join(' · '):'';
 $('#wt-ask').disabled=!watcherPrompt;
 renderDockReadings(rows,'System monitor · current readings');
}
function renderDockReadings(rows,status){
 const strip=$('#vi-strip');
 const primary=['CPU','GPU','RAM','VRAM'];
 const values=primary.map(label=>rows.find(r=>r.label===label)||{label,value:'—',f:0});
 if(strip.children.length!==values.length||strip.dataset.key!==primary.join(',')){
  strip.dataset.key=primary.join(',');strip.replaceChildren();
  for(const row of values){
   const el=document.createElement('span');el.dataset.metric=row.label;
   el.innerHTML='<b></b><i></i><strong></strong>';el.firstChild.textContent=row.label;strip.append(el)
  }
 }
 values.forEach(({value,f},i)=>{
  const el=strip.children[i];el.lastChild.textContent=value;
  el.style.setProperty('--fill',100*f+'%');
  el.style.setProperty('--tone',value==='—'?'var(--vi-muted)':['#69dfff','#6deaca','#bea7ff','#ffbf75','#ff8294'][Math.min(4,Math.max(0,Math.floor(f*5)))])
 });
 const button=$('#watcher-open');
 button.dataset.readings=values.map(r=>r.label+' '+r.value).join(', ')+'. '+status;
 updateMonitorLabel();
}
async function watcherSnapshot(){
 if(document.hidden||watcherBusy)return;
 const epoch=watchEpoch;watcherBusy=true;
 try{
  const data=await api('/api/watcher');
  if(epoch!==watchEpoch)return;
  if(data.status==='paused')dockStatus('Watcher paused');
  else if(data.status==='credential_missing')dockStatus('Watcher · Add Bridge key in Settings');
  else if(!data.metrics?.length&&!data.logical_cpus?.length)dockStatus('Watcher · No readings');
  else{drawWatcher(data,$('#watcher-content'));reportWatcher(data)}
 }catch(e){if(epoch===watchEpoch)dockStatus('Watcher · Unavailable')}
 finally{watcherBusy=false;if(epoch!==watchEpoch&&state.watcherTimer)watcherSnapshot()}
}
function watchTimer(){
 clearInterval(state.watcherTimer);
 state.watcherTimer=setInterval(()=>{if(!document.hidden)watcherSnapshot()},dockPrefs.mode==='expanded'?8000:15000)
}
let telemetryModule;
function startWatcherPolling(){telemetryModule?.setOpen(true);if(!document.hidden){watchTimer();watcherSnapshot()}}
function stopWatcherPolling(){telemetryModule?.setOpen(false);watchEpoch++;clearInterval(state.watcherTimer);state.watcherTimer=null;dockStatus('Watcher paused')}
function dockSize(){
 const h=Math.min(Math.max(128,dockPrefs.height),Math.max(92,Math.min(innerHeight*.48,innerHeight-335)));
 $('#wt-detail').style.height=(dockPrefs.mode==='expanded'?h:0)+'px';
 $('#wt-grip').setAttribute('aria-valuenow',Math.round(h))
}
function updateMonitorLabel(){
 const button=$('#watcher-open'),action=dockPrefs.mode==='expanded'?'Collapse':'Expand';
 const label=action+' system monitor'+(button.dataset.readings?' · '+button.dataset.readings:'');
 button.title=label;button.setAttribute('aria-label',label);
}
function dockMode(mode){
 const open=mode==='expanded';
 if(!open)$('#vi-dock').dataset.closed=mode;
 dockPrefs.mode=mode;dockPrefs.save();
 $('#vi-dock').dataset.mode=mode;$('#wt-detail').inert=!open;
 $('#watcher-open').setAttribute('aria-expanded',String(open));
 updateMonitorLabel();
 if($('#wt-mode'))$('#wt-mode').value=mode;
 dockSize();if(state.watcherTimer)watchTimer();
 if(open)watcherSnapshot()
}
function bindWatcher(){
 const grip=$('#wt-grip'),detail=$('#wt-detail');
 const collapse=()=>dockMode($('#vi-dock').dataset.closed||'standard');
 $('#watcher-open').onclick=()=>dockPrefs.mode==='expanded'?collapse():dockMode('expanded');
 $('#watcher-refresh').onclick=watcherSnapshot;
 $('#wt-ask').onclick=()=>{
  if(watcherPrompt)window.viWatcherAsk?.(watcherPrompt);
 };

 let drag;
 grip.onpointerdown=e=>{
  if(e.button!==0)return;
  drag={y:e.clientY,h:detail.offsetHeight};grip.setPointerCapture(e.pointerId);detail.classList.add('sizing')
 };
 grip.onpointermove=e=>{if(drag){dockPrefs.height=Math.max(128,Math.min(innerHeight*.48,drag.h+drag.y-e.clientY));dockSize()}};
 grip.onlostpointercapture=()=>{drag=null;detail.classList.remove('sizing');dockPrefs.save()};
 grip.ondblclick=()=>{dockPrefs.height=260;dockSize();dockPrefs.save()};
 grip.onkeydown=e=>{if(['ArrowUp','ArrowDown'].includes(e.key)){e.preventDefault();dockPrefs.height=Math.max(128,detail.offsetHeight+(e.key==='ArrowUp'?16:-16));dockSize();dockPrefs.save()}};
 window.addEventListener('resize',dockSize);
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&dockPrefs.mode==='expanded'&&!$('dialog[open]')&&!$('#watcher-mode-menu:not([hidden])')&&$('#vx-log')?.hidden)collapse()});
 window.viCore.track('watcher',$('#watcher-open'),'aria-expanded');
 telemetryModule=window.viCore.register('telemetry',{
  suspend(){clearInterval(state.watcherTimer);state.watcherTimer=null;watchEpoch++},
  resume(){watchTimer();watcherSnapshot()},
  dispose(){clearInterval(state.watcherTimer)}
 },false);
 dockMode(dockPrefs.mode)
}
// Floating workspace panels share one stacking order, including keyboard focus.
const workspacePanelStack=(()=>{
 const selectors=['#pocket-panel','.pocket-note','#ask-vi-panel','#vx-log'];
 let order=[];
 function arrange(){order.forEach((p,i)=>{p.style.zIndex=String(90+i)})}
 function release(panel){
  order=order.filter(p=>p!==panel&&p.isConnected);
  panel?.style.removeProperty('z-index');arrange();
 }
 function raise(panel){
  if(!panel||panel.hidden||!selectors.some(s=>panel.matches(s)))return;
  if(panel.id==='vx-log'&&!panel.classList.contains('free-log'))return;
  order=order.filter(p=>p!==panel&&p.isConnected);
  order.push(panel);arrange();
 }
 function fromEvent(e){const panel=e.target instanceof Element?e.target.closest(selectors.join(',')):null;if(panel)raise(panel)}
 function boot(){
  document.addEventListener('pointerdown',fromEvent,true);
  document.addEventListener('focusin',fromEvent,true);
 }
 return {boot,raise,release}
})();
const logWindow=(()=>{
 let box=null,drag=null;
 const key='vi.logWindow.v2';
 const clip=(v,l,h)=>Math.max(l,Math.min(v,h));
 function restore(){
  try{
   const v=JSON.parse(localStorage.getItem(key));
   if(v&&['x','y','w','h'].every(k=>Number.isFinite(v[k])))box=v
  }catch{}
 }
 function persist(){
  try{if(box)localStorage.setItem(key,JSON.stringify(box));else localStorage.removeItem(key)}catch{}
 }
 function apply(){
  const p=$('#vx-log');if(!p||!box)return;
  const maxW=Math.max(1,innerWidth-12),maxH=Math.max(1,innerHeight-52);
  const w=clip(box.w,Math.min(230,maxW),maxW),h=clip(box.h,Math.min(142,maxH),maxH);
  const x=clip(box.x,6,innerWidth-w-6),y=clip(box.y,6,innerHeight-h-40);
  Object.assign(p.style,{width:w+'px',height:h+'px',left:x+'px',top:y+'px'});
 }
 function sync(){
  const p=$('#vx-log');if(!p)return;
  p.classList.toggle('free-log',!!box);
  if(box){
   if(p.parentNode!==document.body)document.body.append(p);
   apply()
  }else{
   for(const k of ['width','height','left','top'])p.style.removeProperty(k)
  }
 }
 function float(){
  const p=$('#vx-log');if(!p||p.hidden)return;
  if(!box){
   const w=Math.min(410,Math.max(1,innerWidth-12)),h=Math.min(440,Math.max(1,innerHeight-52));
   box={x:Math.max(6,innerWidth-w-14),y:Math.max(6,innerHeight-h-52),w,h};
   persist();sync();panels.update()
  }
  workspacePanelStack.raise(p)
 }
 function dock(){box=null;persist();sync();workspacePanelStack.release($('#vx-log'));panels.update()}
 function boot(){
  workspacePanelStack.boot();
  const p=$('#vx-log'),bar=p.querySelector('header'),grip=bar.querySelector('b');
  bar.insertAdjacentHTML('beforeend','<button id="vx-reset" title="Reset size and dock" aria-label="Reset size and dock">↺</button>');
  $('#vx-reset').onclick=dock;grip.ondblclick=dock;
  grip.title='Drag to move · Double-click to dock';grip.tabIndex=0;
  grip.setAttribute('aria-label','Logs. Arrow keys move. Shift and arrows resize. Home docks.');
  for(const dir of ['n','e','s','w','ne','nw','se','sw']){
   const handle=document.createElement('i');handle.dataset.edge=dir;handle.className='log-edge log-'+dir;handle.style.cursor=dir+'-resize';p.append(handle)
  }
  const pos=()=>{const r=p.getBoundingClientRect();return {x:r.left,y:r.top,w:r.width,h:r.height}};
  function change(b,dir,dx,dy){
   const mx=Math.max(1,innerWidth-12),my=Math.max(1,innerHeight-52);
   box={...b};
   if(dir==='move'){box.x+=dx;box.y+=dy}
   else{
    if(dir.includes('e'))box.w=clip(b.w+dx,Math.min(230,mx),innerWidth-b.x-6);
    if(dir.includes('s'))box.h=clip(b.h+dy,Math.min(142,my),innerHeight-b.y-40);
    if(dir.includes('w')){box.x=clip(b.x+dx,6,b.x+b.w-Math.min(230,mx));box.w=b.x+b.w-box.x}
    if(dir.includes('n')){box.y=clip(b.y+dy,6,b.y+b.h-Math.min(142,my));box.h=b.y+b.h-box.y}
   }
   if(!p.classList.contains('free-log')){sync();panels.update()}else apply()
  }
  p.addEventListener('pointerdown',e=>{
   const dir=e.target===grip?'move':e.target.dataset.edge;
   if(!dir||e.button!==0)return;
   drag={dir,b:pos(),x:e.clientX,y:e.clientY,id:e.pointerId};
   e.target.setPointerCapture(e.pointerId)
  });
  document.addEventListener('pointermove',e=>{
   if(!drag||drag.id!==e.pointerId)return;
   const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
   if(Math.abs(dx)+Math.abs(dy)<3)return;
   change(drag.b,drag.dir,dx,dy);
   if(!p.hasPointerCapture(e.pointerId)&&e.buttons)p.setPointerCapture(e.pointerId)
  });
  function end(e){if(drag&&e.pointerId===drag.id){drag=null;if(box){box=pos();persist()}}}
  document.addEventListener('pointerup',end);document.addEventListener('pointercancel',end);
  grip.onkeydown=e=>{
   if(e.key==='Home'){dock();return}
   const d={ArrowLeft:[-16,0],ArrowRight:[16,0],ArrowDown:[0,16],ArrowUp:[0,-16]}[e.key];if(!d)return;
   e.preventDefault();change(pos(),e.shiftKey?'se':'move',...d);box=pos();persist()
  };
  window.addEventListener('resize',apply);restore();sync()
 }
 return {boot,sync,float,free:()=>!!box}
})();
function bindGlobal(){document.addEventListener("visibilitychange",()=>document.documentElement.classList.toggle("vi-background",document.hidden));document.addEventListener("keydown",e=>{if(e.key==="Escape"&&talkMode)endTalk()});document.addEventListener("visibilitychange",()=>{if(document.hidden)endTalk()});$$("[data-icon]").forEach(n=>n.innerHTML=art27[n.dataset.icon]?line27(n.dataset.icon):"•");document.addEventListener("click",e=>{const route=e.target.closest("[data-route]")?.dataset.route;if(route){if(state.route==="assistant"&&route!=="assistant"&&state.voiceMode!=="idle")cancelVoiceRecording();if(route==="settings"||route==="assistant"||["dashboard","writer","game-master","library"].includes(route)){state.route=route;render();$("#main-content").focus()}}const close=e.target.closest("[data-close-dialog]")?.dataset.closeDialog;if(close)$(`#${close}`).close()});document.addEventListener("visibilitychange",()=>{if(document.hidden){setOrbState("sleeping");if(state.voiceMode==="recording")stopVoiceRecording();if(briefingReset)stopAssistantAudio();else if(state.audio&&!state.audio.paused)state.audio.pause()}else{setOrbState("idle");if(state.route==="assistant")loadChats()}})}

function setOrbState(value){if(value==="idle"&&viBackendOnline===false)value="offline";viFx.set(value);for(const node of document.querySelectorAll("[data-orb]")){node.dataset.state=value;node.title=`Assistant ${value}`}const badge=$("#orb-state");if(badge)badge.textContent=value[0].toUpperCase()+value.slice(1);const daily=$("#daily-vi-status");if(daily)daily.textContent="Vi · "+value[0].toUpperCase()+value.slice(1)}
let playbackEpoch=0,briefingReset=null;
function stopAssistantAudio(){briefingReset?.();briefingReset=null;playbackEpoch++;window.viAudio?.cancelSpeech("assistant");document.querySelectorAll(".is-playing27").forEach(n=>n.classList.remove("is-playing27"));if(state.audio){const src=state.audio.src;const old=state.audio;old.onpause=old.onplay=old.onended=old.onerror=old.ontimeupdate=null;old.pause();window.viAudio?.releaseVoice(old);state.audio.removeAttribute("src");state.audio.load();if(src.startsWith("blob:"))URL.revokeObjectURL(src);state.audio=null}setOrbState("idle")}
function attachAudioControls(node,message,toolbar){const text=message.content,modelId=message.model_id;const play=iconButton("listen","Read aloud","read-aloud"),progress=document.createElement("input"),speed=document.createElement("select"),stop=iconButton("stop","Stop playback","stop-audio");play.classList.add("audio-play-action");progress.type="range";progress.min="0";progress.max="100";progress.value="0";progress.setAttribute("aria-label","Audio playback progress");progress.title="Audio playback progress";speed.setAttribute("aria-label","Playback speed");speed.title="Playback speed";for(const value of ["0.75","1","1.25","1.5"]){const option=new Option(`${value}×`,value);option.selected=Number(state.voicePrefs.speed||1)===Number(value);speed.add(option)}let local=null;play.onclick=async()=>{if(state.audio&&state.audio===local&&!local.paused){local.pause();play.innerHTML=iconSvg("play");play.title="Resume playback";play.setAttribute("aria-label","Resume playback");setOrbState("idle");return}if(state.audio&&state.audio===local&&local.paused){try{await window.viAudio.startVoice(local)}catch(e){toast(e.message);return}play.innerHTML=iconSvg("pause");play.title="Pause playback";play.setAttribute("aria-label","Pause playback");setOrbState("speaking");return}await playAssistantAudio(text,modelId,play,progress,speed)};stop.onclick=()=>{if(talkMode)endTalk();if(state.audio===local)stopAssistantAudio();if(local){local.pause();local.currentTime=0}play.innerHTML=iconSvg("listen");play.title="Read aloud";play.setAttribute("aria-label","Read aloud");progress.value="0"};speed.onchange=()=>{state.voicePrefs.speed=Number(speed.value);if(local)local.playbackRate=state.voicePrefs.speed;saveVoicePreferences().catch(e=>toast(e.message))};toolbar.append(play,progress,speed,stop);node._audioControls={getLocal:()=>local,setLocal:value=>{local=value}}}
async function playAssistantAudio(text,modelId,button=null,progress=null,speed=null,source='assistant'){
 if(!text?.trim())return;
 if(window.viAudio.capturing())return toast('Finish recording before playing voice audio.');
 if(talkMode&&(button||source!=='assistant'))endTalk();
 window.viEndWidgetVoice?.();
 stopAssistantAudio();
 const currentPlayback=playbackEpoch,prefs=state.voicePrefs;
 const voice=(prefs.voices||{})[modelId]||state.voices[0]||'af_heart';
 const controlNode=button?.closest('.message')||(source==='assistant'?[...document.querySelectorAll('.message.assistant')].at(-1):null);
 const label=(icon,title)=>{if(button){button.innerHTML=iconSvg(icon);button.title=title;button.setAttribute('aria-label',title)}};
 const failed=error=>{
  if(currentPlayback!==playbackEpoch)return;
  stopAssistantAudio();endTalk();label('listen','Read aloud');setOrbState('warning');
  toast('Voice playback unavailable: '+error.message);
 };
 try{
  const blob=await window.viAudio.synthesize('assistant',text,voice);
  if(!blob||currentPlayback!==playbackEpoch)return;
  const audio=new Audio(URL.createObjectURL(blob));
  state.audio=audio;viFx.track(audio,blob);controlNode?._audioControls?.setLocal(audio);
  audio.playbackRate=Number(speed?.value||prefs.speed||1);
  audio.onplay=()=>{controlNode?.classList.add('is-playing27');viFx.log('Voice · Playback started');label('pause','Pause playback');setOrbState('speaking')};
  audio.onpause=()=>{if(!audio.ended)label('play','Resume playback');setOrbState('idle')};
  audio.onerror=()=>failed(Error('Audio could not be decoded.'));
  audio.ontimeupdate=()=>{if(progress&&audio.duration)progress.value=String(Math.round(audio.currentTime/audio.duration*100))};
  audio.onended=()=>{
   if(state.audio!==audio||currentPlayback!==playbackEpoch)return;
   briefingReset?.();briefingReset=null;viFx.log('Voice · Playback finished');label('listen','Read aloud again');
   if(progress)progress.value='100';
   URL.revokeObjectURL(audio.src);controlNode?.classList.remove('is-playing27');state.audio=null;setOrbState('idle');
   if(talkMode&&!button&&!document.hidden&&state.route==='assistant'&&state.voiceMode==='idle'&&!webOn)
    startVoiceRecording().then(()=>{if(state.voiceMode==='idle')endTalk()});
  };
  if(progress)progress.oninput=()=>{if(audio.duration)audio.currentTime=audio.duration*Number(progress.value)/100};
  await window.viAudio.startVoice(audio);
 }catch(error){
  const blocked=source==='briefing'&&error.name==='NotAllowedError'&&currentPlayback===playbackEpoch;
  failed(error);
  if(blocked)readBriefingOnClick();
 }
}
// A window opened by the launcher has had no click yet, so the browser refuses sound until one.
function readBriefingOnClick(){
 toast('Click anywhere to hear the Daily Briefing.');
 document.addEventListener('click',e=>{
  const read=[...document.querySelectorAll('button')].find(b=>b.textContent==='Read briefing');
  if(read&&!read.contains(e.target))read.click();
 },{once:true,capture:true});
}
function attachHistoricalAudio(){document.querySelectorAll(".message.assistant").forEach(node=>{const text=node.querySelector(".message-content")?.textContent;if(text&&!node.querySelector(".message-audio"))attachAudioControls(node,text,node.querySelector(".role")?.textContent)})}
async function loadKokoroVoices(){const select=$("#voice-select"),status=$("#voice-settings-status");try{const data=await api("/api/voice/voices");const values=data.voices||data.data||[];state.voices=values.map(v=>typeof v==="string"?v:v?.id||v?.name).filter(Boolean);select.replaceChildren(...state.voices.map(name=>new Option(name,name)));const model=$("#voice-assistant")?.value||state.model;select.value=state.voicePrefs.voices?.[model]||state.voices[0]||"";status.textContent=state.voices.length?`${state.voices.length} Kokoro voices available.`:"Kokoro returned no voices."}catch(error){select.replaceChildren(new Option("Voice service unavailable",""));status.textContent=`Kokoro is unavailable: ${error.message}`}}
function saveVoicePreferences(){return api("/api/settings",{method:"POST",body:JSON.stringify({voice_preferences:state.voicePrefs})})}
async function bindVoiceSettings(){const models=state.models||[];const assistantSelect=$("#voice-assistant");assistantSelect.replaceChildren(...models.map(m=>new Option(m.name,m.id)));if(!models.length)assistantSelect.add(new Option("No models loaded",""));assistantSelect.value=state.model||models[0]?.id||"";$("#voice-auto-play").checked=state.voicePrefs.auto_play===true;$("#voice-speed").value=String(state.voicePrefs.speed||1);assistantSelect.onchange=()=>{const model=assistantSelect.value;$("#voice-select").value=state.voicePrefs.voices?.[model]||state.voices[0]||""};$("#voice-select").onchange=async()=>{const model=assistantSelect.value;state.voicePrefs.voices={...(state.voicePrefs.voices||{}),[model]:$("#voice-select").value};try{await saveVoicePreferences()}catch(e){toast(e.message)}};$("#voice-auto-play").onchange=async()=>{state.voicePrefs.auto_play=$("#voice-auto-play").checked;try{await saveVoicePreferences()}catch(e){toast(e.message)}};$("#voice-speed").onchange=async()=>{state.voicePrefs.speed=Number($("#voice-speed").value);try{await saveVoicePreferences()}catch(e){toast(e.message)}};$("#voice-preview-button").onclick=()=>playAssistantAudio("Hello. This is a preview of the selected Vi Studio voice.",assistantSelect.value);loadKokoroVoices()}
function renderConnectionDiagnostics(payload){const host=$("#diagnostic-list"),items=payload.connections||{},labels={openwebui:"Open WebUI",ollama:"Ollama",vi_bridge:"Vi Bridge",kokoro:"Kokoro",whisper:"Whisper",vi_system_monitor:"Vi System Monitor",credential_storage:"Credential storage",selected_model:"Selected model",desktop_control:"Desktop control"};host.replaceChildren();for(const [key,label] of Object.entries(labels)){const item=items[key]||{status:"not_tested"},row=document.createElement("div"),dot=document.createElement("span"),name=document.createElement("span"),detail=document.createElement("small");row.className="diagnostic-row";dot.className=`diagnostic-dot ${["online","enabled","available"].includes(item.status)?"green":["error","unauthorized"].includes(item.status)?"red":["limited","unavailable","credential_missing"].includes(item.status)?"orange":"grey"}`;dot.setAttribute("aria-hidden","true");name.textContent=label;detail.textContent=key==="selected_model"&&item.id?`${item.id} · ${item.message||item.status}`:item.message||item.status.replaceAll("_"," ");row.append(dot,name,detail);host.append(row)}}
async function bindToolSettings(settings){const host=$("#tool-model-permissions"),modelSelect=$("#tool-model"),appSelect=$("#tool-application");let perms=settings.model_tool_permissions||{};host.replaceChildren();
const activeModels=new Set([state.model,document.querySelector('#ask-vi-panel .presence select')?.value].filter(Boolean));
const hint=document.createElement('p');hint.textContent='Active models first · Enable Application control for desktop commands and System monitor for live readings.';host.append(hint);
modelSelect.replaceChildren(...state.models.map(m=>new Option(m.name,m.id)));if(!state.models.length)modelSelect.add(new Option("Refresh models first",""));const viModels=state.models.filter(m=>["vi","vi (clone)"].includes(String(m.name).trim().toLocaleLowerCase())).map(m=>({id:m.id,name:m.name}));if(!settings.vi_permissions_initialized&&viModels.length===2){try{const granted=await api("/api/settings",{method:"POST",body:JSON.stringify({initialize_vi_permissions:true,vi_models:viModels})});perms=granted.model_tool_permissions||perms;state.modelToolPermissions=perms;settings.vi_permissions_initialized=granted.vi_permissions_initialized===true;settings.model_tool_permissions=perms}catch(e){toast(`Could not initialize Vi model permissions: ${e.message}`)}}const savedDesktopModel=settings.desktop_action_model||"";const preferredVi=viModels.find(m=>m.name.trim().toLocaleLowerCase()==="vi")?.id||"";modelSelect.value=state.models.some(m=>m.id===savedDesktopModel)?savedDesktopModel:preferredVi;if(!modelSelect.value&&savedDesktopModel)modelSelect.add(new Option(`${savedDesktopModel} (unavailable)`,savedDesktopModel));if(!modelSelect.value&&!preferredVi)modelSelect.add(new Option("Select a model",""));if(!settings.desktop_action_model&&preferredVi){try{await api("/api/settings",{method:"POST",body:JSON.stringify({desktop_action_model:preferredVi})});settings.desktop_action_model=preferredVi}catch(e){toast(`Could not save the default desktop model: ${e.message}`)}}modelSelect.onchange=async()=>{try{await api("/api/settings",{method:"POST",body:JSON.stringify({desktop_action_model:modelSelect.value})});settings.desktop_action_model=modelSelect.value;toast("Desktop action model saved.")}catch(e){toast(e.message);modelSelect.value=settings.desktop_action_model||preferredVi}};for(const model of [...state.models].sort((a,b)=>Number(activeModels.has(b.id))-Number(activeModels.has(a.id)))){const row=document.createElement("div");row.className="tool-permission-row";const title=document.createElement("strong");title.textContent=model.name+(activeModels.has(model.id)?" · Active":"");title.title=model.id;const monitor=document.createElement("label"),monitorInput=document.createElement("input");monitorInput.type="checkbox";monitorInput.checked=perms[model.id]?.system_monitor===true;monitor.append(monitorInput,document.createTextNode(" System monitoring"));const actions=document.createElement("label"),actionsInput=document.createElement("input");actionsInput.type="checkbox";actionsInput.checked=perms[model.id]?.application_control===true;actions.append(actionsInput,document.createTextNode(" Application control"));let queue=window.viPermissionQueue||Promise.resolve();const save=async()=>{const next={...(settings.model_tool_permissions||{}),[model.id]:{system_monitor:monitorInput.checked,application_control:actionsInput.checked}};try{const saved=await api("/api/settings",{method:"POST",body:JSON.stringify({model_tool_permissions:next})});settings.model_tool_permissions=saved.model_tool_permissions;state.modelToolPermissions=saved.model_tool_permissions;toast("Model tool permissions saved.")}catch(e){const previous=settings.model_tool_permissions?.[model.id];monitorInput.checked=!!previous?.system_monitor;actionsInput.checked=!!previous?.application_control;toast(e.message)}};monitorInput.onchange=actionsInput.onchange=()=>{window.viPermissionQueue=(window.viPermissionQueue||queue).then(save,save)};row.append(title,monitor,actions);host.append(row)}$("#tools-refresh").onclick=async()=>{if(vaultClosed(settings)){$("#vault-notice button")?.click();return}try{const data=await api("/api/tools");appSelect.replaceChildren(...data.applications.map(a=>new Option(`${a.name} · ${a.permission}`,a.id)));const toolText=data.openwebui_tools.map(t=>t.id).join(", ")||"No Open WebUI tools found";const legacyStatus=data.status.openwebui_tools==="online"?(data.legacy_monitor_available?"available":"not found in tool list"):`could not be checked (${data.status.openwebui_tools})`;$("#tools-status").textContent=`Open WebUI tools: ${toolText}. Vi Bridge: ${data.status.bridge}. Legacy monitor tool: ${legacyStatus}. ${data.applications.length} applications listed.`;setOrbState("idle")}catch(e){$("#tools-status").textContent=`Tool refresh failed: ${e.message}`}};$("#tools-test").onclick=async()=>{const host=$("#diagnostic-list");if(vaultClosed(settings)){host.replaceChildren();$("#tools-status").textContent="Vault locked. Unlock before testing saved credentials.";$("#vault-notice button")?.click();return}host.innerHTML="<div class=\"empty-state\">Testing local connections…</div>";try{const data=await api("/api/tools/test",{method:"POST",body:JSON.stringify({})});renderConnectionDiagnostics(data);$("#tools-status").textContent="Connection test completed. Credentials are never shown.";setOrbState(Object.values(data.connections||{}).some(v=>["error","unavailable","unauthorized"].includes(v.status))?"warning":"idle")}catch(e){host.textContent=`Connection test failed: ${e.message}`;setOrbState("error")}};for(const [id,action] of [["app-open","open"],["app-close","close"]])$("#"+id).onclick=async()=>{const modelId=modelSelect.value,appId=appSelect.value;if(!modelId||!appId){toast("Select a model and an available application first.");return}if(settings.model_tool_permissions?.[modelId]?.application_control!==true){toast("Enable application control for this model first.");return}if(!(action==="close"&&(await api('/api/settings')).quiet_close?.includes(appId))&&!await confirmAction(`${action==="open"?"Open":"Close"} application?`,`Send a ${action} request to Vi Bridge for ${appSelect.selectedOptions[0]?.textContent}?`))return;setOrbState("executing");try{const result=await api("/api/tools/application",{method:"POST",body:JSON.stringify({model_id:modelId,app_id:appId,action})});viFx.action({action,application:result.application});$("#app-action-status").textContent=`Vi Bridge confirmed the ${action} request for ${result.application}.`;setOrbState("idle")}catch(e){$("#app-action-status").textContent=`Action failed: ${e.message}`;setOrbState("error")}}}
function bindVoiceRecorder(){const button=$("#voice-record");if(!button)return;const preview=$("#voice-preview");if(preview)window.viAudio?.trackVoice(preview);const release=e=>{if(state.heldPointer!==e.pointerId)return;state.heldPointer=null;const held=performance.now()-state.holdStarted;if(state.gestureStarted&&held>=350&&state.voiceMode==="recording")stopVoiceRecording();else if(state.gestureStarted&&held>=350&&state.voiceMode==="starting")state.stopOnStart=true;else if(!state.gestureStarted&&state.voiceMode==="recording")stopVoiceRecording();state.gestureStarted=false};button.onpointerdown=e=>{if(e.button!==0)return;e.preventDefault();state.heldPointer=e.pointerId;state.holdStarted=performance.now();state.gestureStarted=state.voiceMode==="idle";if(state.voiceMode==="idle")startVoiceRecording();else if(state.voiceMode==="recording")state.gestureStarted=false};button.onpointerup=release;window.onpointerup=release;window.onpointercancel=e=>{if(state.heldPointer===e.pointerId){state.heldPointer=null;if(state.voiceMode==="recording")stopVoiceRecording()}};button.onclick=e=>{if(e.detail!==0)return;if(state.voiceMode==="idle")startVoiceRecording();else if(state.voiceMode==="recording")stopVoiceRecording()};$("#voice-stop").onclick=stopVoiceRecording;$("#voice-cancel").onclick=cancelVoiceRecording;$("#voice-transcribe").onclick=()=>transcribeVoice(false);$("#voice-send").onclick=()=>state.voiceMode==="preview"?transcribeVoice(true):sendVoiceTranscript()}
async function startVoiceRecording(){if(window.viAudio?.capturing())return;if(state.voiceMode!=="idle"||!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder){toast("Voice recording is not supported in this browser context.");return}const session=++state.voiceSession;window.viAudio?.hold("assistant-mic",true);window.viEndWidgetVoice?.();stopAssistantAudio();state.voiceMode="starting";state.voiceChunks=[];state.recordingCancelled=false;state.stopOnStart=false;$("#voice-transcript").value="";$("#voice-transcript-wrap").hidden=true;$("#voice-send").disabled=false;$("#voice-transcribe").disabled=false;$("#voice-send").textContent="Transcribe & Send";$("#voice-send").onclick=()=>state.voiceMode==="preview"?transcribeVoice(true):sendVoiceTranscript();$("#voice-panel").hidden=false;$("#composer").classList.add("voice-recording");$("#voice-state").textContent="Requesting microphone permission…";try{const stream=await navigator.mediaDevices.getUserMedia({audio:true});if(session!==state.voiceSession){stream.getTracks().forEach(t=>t.stop());return}state.micStream=stream;state.audioContext=new AudioContext();await state.audioContext.resume();if(session!==state.voiceSession)return;const analyser=state.audioContext.createAnalyser();analyser.fftSize=512;state.audioContext.createMediaStreamSource(state.micStream).connect(analyser);const values=new Uint8Array(analyser.fftSize),canvas=$("#voice-waveform"),ctx=canvas.getContext("2d");state.recorder=new MediaRecorder(state.micStream);state.recorder.ondataavailable=event=>{if(event.data.size)state.voiceChunks.push(event.data)};state.recorder.onstop=()=>{if(session!==state.voiceSession)return;releaseMicResources();if(state.recordingCancelled||session!==state.voiceSession){return}if(!state.voiceChunks.length){cancelVoiceRecording();return}const blob=new Blob(state.voiceChunks,{type:state.recorder.mimeType||"audio/webm"});if(state.voiceUrl)URL.revokeObjectURL(state.voiceUrl);state.voiceUrl=URL.createObjectURL(blob);$("#voice-preview").src=state.voiceUrl;$("#voice-preview").hidden=false;$("#voice-state").textContent="Preview recording";$("#voice-stop").hidden=true;$("#voice-transcribe").hidden=false;$("#voice-send").hidden=false;state.voiceMode="preview";setOrbState("idle");if(talkMode)transcribeVoice(true)};state.recorder.onerror=()=>{releaseMicResources();state.voiceStateError=true;state.voiceMode="idle";if(talkMode)endTalk();$("#voice-state").textContent="Recording failed. Check microphone permissions.";setOrbState("error")};state.recorder.start(200);state.voiceStarted=performance.now();state.voiceMode="recording";$("#voice-state").textContent="Recording · hold to preview or click once for hands-free recording";$("#voice-stop").hidden=false;$("#voice-transcribe").hidden=true;$("#voice-send").hidden=true;setOrbState("listening");if(talkMode)watchSpeechEnd(analyser,()=>{if(talkMode&&state.voiceMode==="recording")stopVoiceRecording()},()=>talkMode&&state.voiceMode==="recording"&&session===state.voiceSession);if(state.stopOnStart)stopVoiceRecording();const draw=()=>{if(state.voiceMode!=="recording")return;analyser.getByteTimeDomainData(values);let energy=0;for(const sample of values)energy+=Math.abs(sample-128);document.documentElement.style.setProperty("--vi-audio-level",String(Math.min(1,energy/values.length/18)));ctx.clearRect(0,0,canvas.width,canvas.height);ctx.strokeStyle="#71b8ff";ctx.lineWidth=2;ctx.beginPath();for(let i=0;i<values.length;i++){const x=i*canvas.width/values.length,y=values[i]/255*canvas.height;i?ctx.lineTo(x,y):ctx.moveTo(x,y)}ctx.stroke();const seconds=Math.floor((performance.now()-state.voiceStarted)/1000);$("#voice-duration").textContent=`${String(Math.floor(seconds/60)).padStart(2,"0")}:${String(seconds%60).padStart(2,"0")}`;state.voiceFrame=requestAnimationFrame(draw)};draw()}catch(error){if(session!==state.voiceSession)return;releaseMicResources();state.voiceMode="idle";$("#voice-state").textContent=error.name==="NotAllowedError"?"Microphone permission denied. Allow microphone access for Brave and reload Vi Studio.":error.name==="NotFoundError"?"No microphone was found.":`Microphone unavailable: ${error.message}`;setOrbState("error")}}
function releaseMicResources(){cancelAnimationFrame(state.voiceFrame);if(state.micStream){state.micStream.getTracks().forEach(track=>track.stop());state.micStream=null}if(state.audioContext){state.audioContext.close().catch(()=>{});state.audioContext=null}window.viAudio?.hold("assistant-mic",false)}
function stopVoiceRecording(){if(state.voiceMode==="starting")return;if(state.voiceMode!=="recording")return;state.voiceMode="stopping";$("#voice-stop").disabled=true;state.recorder.stop();$("#voice-stop").disabled=false}
function cancelVoiceRecording(){state.recordingCancelled=true;state.voiceSession++;if(state.recorder&&["recording","starting","stopping"].includes(state.voiceMode)){state.voiceMode="cancelled";try{if(state.recorder.state!=="inactive")state.recorder.stop()}catch{}releaseMicResources()}state.voiceMode="idle";state.voiceChunks=[];releaseMicResources();if(state.voiceUrl){URL.revokeObjectURL(state.voiceUrl);state.voiceUrl=null}$("#voice-panel").hidden=true;$("#voice-preview").pause();$("#voice-preview").removeAttribute("src");$("#voice-preview").hidden=true;$("#composer").classList.remove("voice-recording");setOrbState("idle")}
async function transcribeVoice(sendAfter){const activeTurn=state.voiceSession;if(!state.voiceUrl)return;const button=$("#voice-transcribe");button.disabled=true;$("#voice-send").disabled=true;$("#voice-state").textContent="Transcribing with local Open WebUI Whisper…";try{const fd=new FormData();fd.append("file",await(await fetch(state.voiceUrl)).blob(),"recording.webm");const response=await fetch("/api/voice/transcribe",{method:"POST",body:fd});const data=await response.json();if(activeTurn!==state.voiceSession)return;if(!response.ok)throw Error(data.error?.message||"Whisper transcription failed.");$("#voice-transcript").value=(data.text||"").trim();if(!$("#voice-transcript").value)throw Error("No speech was detected.");viFx.log("Whisper · Transcript ready");$("#voice-transcript-wrap").hidden=false;$("#voice-state").textContent="Review or edit the transcription before sending.";state.voiceMode="transcribed";$("#voice-send").disabled=false;$("#voice-send").textContent="Send transcript";$("#voice-send").onclick=sendVoiceTranscript;if(sendAfter)await sendVoiceTranscript()}catch(error){if(activeTurn!==state.voiceSession)return;if(talkMode){endTalk();toast("Transcription failed. Voice chat stopped.");return}$("#voice-state").textContent=`Transcription failed: ${error.message}`;button.disabled=false;$("#voice-send").disabled=false}}
async function sendVoiceTranscript(){const text=$("#voice-transcript").value.trim();if(!text){toast("Transcribe the recording or enter its text first.");return}cancelVoiceRecording();if(talkMode&&window.viIsStop(text)){endTalk();return}const decision=talkMode?await voiceDecision('assistant',text,state.model):{text};
 if(decision.reply){if(!talkMode){voiceRequests.delete('assistant');return}if(talkMode)await playAssistantAudio(decision.reply,state.model);return}
 if(decision.approved&&!talkMode)return;
 $("#message-input").value=decision.text;await sendMessage(new Event("submit",{cancelable:true}),null,null,decision.approved)}

const viFx=(()=>{
let mode='idle',emotion='',timer,rows=[],filter='activity',lastRoute='',small=false;
const health=new Map(),levels=new WeakMap();
const el=id=>document.getElementById(id);
const cleared=new WeakSet();
function draw(){
 const list=el('vx-list');if(!list)return;
 const items=rows.filter(x=>!cleared.has(x)).filter(x=>filter==='errors'?x.bad:filter==='technical'?x.tech:!x.text.includes('Game Master ·')||x.bad);
 list.textContent=items.length?'':'No events';
 for(const item of items.slice().reverse()){
 const line=document.createElement('div');const stamp=document.createElement('time');stamp.textContent=item.text.slice(0,8);line.append(stamp,document.createTextNode(item.text.slice(10)));if(item.bad)line.className='vx-bad';list.append(line);
 }
}
function log(label,bad=false,tech=false){
 rows.push({text:new Date().toTimeString().slice(0,8)+'  '+label,bad,tech});
 if(rows.length>150)rows.shift();
 try{sessionStorage.setItem('vi.events.13',JSON.stringify(rows))}catch{}
 if(el('vx-log')&&!el('vx-log').hidden)draw();
 if(bad)el('vx-toggle')?.classList.add('vx-bad');
}
function boot(){
 if(el('vx-log'))return;
 try{small=localStorage.getItem('vi.hidePortrait')==='true'}catch{}
 try{rows=JSON.parse(sessionStorage.getItem('vi.events.13')||'[]').filter(i=>typeof i?.text==='string').slice(-150)}catch{rows=[]}
 document.querySelector('.status-app').outerHTML='<button id="vx-toggle" type="button" aria-label="Logs" title="Logs" aria-expanded="false" aria-controls="vx-log"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><path d="M5 6h14M5 12h14M5 18h14"/></svg><span>Logs</span></button>';
 document.body.insertAdjacentHTML('beforeend','<section hidden id="vx-log" aria-label="Logs"><header><b>Logs</b><select id="vx-filter" aria-label="Log view"><option value="activity">Activity</option><option value="errors">Errors only</option><option value="technical">Technical</option></select><button id="vx-copy">Copy</button><button id="vx-clear">Clear</button><button id="vx-hide" aria-label="Collapse log">'+iconSvg('down')+'</button></header><div id="vx-list" tabindex="0"></div></section>');

 window.viCore.track('activity-logs',el('vx-log'));
 const toggle=()=>{const p=el('vx-log'),b=el('vx-toggle');p.hidden=!p.hidden;logWindow.sync();panels.update();b.setAttribute('aria-expanded',String(!p.hidden));b.classList.remove('vx-bad');if(!p.hidden){logWindow.float();draw()}else b.focus()};
 el('vx-toggle').onclick=el('vx-hide').onclick=toggle;
 el('vx-filter').onchange=e=>{filter=e.target.value;draw()};
 el('vx-copy').onclick=async e=>{const b=e.currentTarget;try{await navigator.clipboard.writeText(Array.from(el('vx-list').children,x=>x.firstChild.textContent+'  '+x.lastChild.textContent).join('\n'));b.title='Copied'}catch{b.title='Copy failed'}setTimeout(()=>b.title='Copy',1500)};
 el('vx-clear').onclick=()=>{rows.forEach(x=>cleared.add(x));draw()};
 iconButtonLabel(el('vx-copy'),'copy','Copy logs');iconButtonLabel(el('vx-clear'),'clear','Clear logs');
 const logTrigger=el('vx-toggle');iconButtonLabel(logTrigger,'terminal','Logs');
 window.addEventListener('keydown',e=>{if(e.key==='Escape'&&!el('vx-log').hidden)toggle()});
 window.addEventListener('error',e=>log(state.route==='game-master'?'Game Master · Interface error · line '+e.lineno:'Interface error',true,state.route==='game-master'));
 window.addEventListener('unhandledrejection',()=>log(state.route==='game-master'?'Game Master · Unhandled task failure':'Unhandled task failure',true,state.route==='game-master'));
 const request=window.fetch.bind(window);
 window.fetch=async(...args)=>{
 let path='';
 try{const u=new URL(args[0]?.url||args[0],location.href);if(u.origin===location.origin&&u.pathname.startsWith('/api/'))path=u.pathname}catch{}
 if(!path || path==='/api/terminal')return request(...args);
 if(path==='/api/game-master')return request(...args); // sceneRequest owns the sanitized event.
 const category=['health','watcher','system','gpu','bridge','applications','desktop','chat','chats','models','voice','tools','settings','vault','build'].find(k=>path.split('/').includes(k))||'service';
 const label=({'/api/voice/speech':'Speech synthesis','/api/voice/transcribe':'Transcription','/api/tools/application':'Desktop request','/api/tools/test':'Connection test','/api/chat/web-stream':'Web search','/api/chat/stream':'Chat stream'})[path]||category[0].toUpperCase()+category.slice(1);
 const start=performance.now();
 try{const r=await request(...args);
 if(health.get(category)!==r.status||!['watcher','health'].includes(category)){
 const hint=({401:'Check credentials',403:'Check permissions',404:'Resource not found',409:'Conflicting change',428:'Check vault or Open WebUI key',429:'Rate limit reached',503:'Service unavailable'})[r.status];
 log(label+' · HTTP '+r.status+' · '+Math.round(performance.now()-start)+' ms'+(hint?' · '+hint:''),!r.ok,true);
 }
 if(r.ok&&health.get(category)>=400)log(label+' · Connection restored');
 if(r.ok&&path==='/api/chats'&&r.status===201)log('New conversation created');
 if(r.ok&&path==='/api/tools/test')log('Connection checks completed · See Settings for results');
 health.set(category,r.status);return r
 }catch(e){if(e.name!=='AbortError')log(label+' · Connection failed',true);throw e}
 };
 log('Vi Studio started');
}
function route(){
 if(lastRoute===state.route)return;
 lastRoute=state.route;globalThis.viCore?.route(lastRoute);
 if(['dashboard','assistant','library','settings','writer','game-master'].includes(lastRoute))log('View · '+lastRoute,false,true);
}
function refresh(){
 const box=el('vx-face');if(!box)return;
 box.dataset.mode=mode;box.dataset.mood=emotion;
 const label=mode==='idle'&&emotion?emotion:mode;el('vx-state').textContent=label[0].toUpperCase()+label.slice(1);
}
function set(v){
 if(mode!==v&&['idle','speaking','thinking','listening','sleeping','executing','error','offline'].includes(v)){
 mode=v;globalThis.viCore?.setMode(v);if(v==='thinking')emotion='';if(v==='listening')log('Microphone · Recording started');else if(v==='error')log('Assistant operation failed · Check the latest error',true);refresh()
 }
}
function feel(t){
 emotion=/sorry|unavailable|failed|désolé|impossible/i.test(t)?'concerned':/\?\s*$/.test(t)?'curious':/great|happy|perfect|merci|parfait|glad|excellent|avec plaisir|!/.test(t.toLowerCase())?'happy':'';
 refresh();clearTimeout(timer);timer=setTimeout(()=>{emotion='';refresh()},9500)
}
async function track(audio,blob){
 window.viAudio?.trackVoice(audio);
 const lip=()=>{const mouth=el('vx-mouth');
 const power=levels.get(audio)?.[Math.floor(audio.currentTime*25)]??0;
 if(mouth)mouth.setAttribute('ry',audio.paused||audio.ended?1:1+power*6);document.documentElement.style.setProperty('--vi-audio-level',String(audio.paused||audio.ended?0:power))};
 let tick;audio.addEventListener('playing',()=>{clearInterval(tick);tick=setInterval(()=>{if(!document.hidden)lip()},40)});
 const stop=()=>{clearInterval(tick);lip()};audio.addEventListener('pause',stop);audio.addEventListener('ended',stop);
 try{if(blob.size>12000000)return;
 const ctx=new OfflineAudioContext(1,1,16000),buf=await ctx.decodeAudioData(await blob.arrayBuffer()),d=buf.getChannelData(0),a=[];
 for(let i=0;i<d.length;i+=640){let sum=0;for(let j=i;j<Math.min(i+640,d.length);j+=4)sum+=d[j]*d[j];a.push(Math.min(1,Math.sqrt(sum/160)*7))}
 levels.set(audio,a)
 }catch{}
}
function mount(){
 if(el('vx-face'))return;
 el('chat-messages').insertAdjacentHTML('beforebegin',portrait);
 const compact=()=>{el('vx-face').classList.toggle('vx-small',small);el('vx-size').textContent=small?'Show portrait':'';el('vx-size').title=small?'Show portrait':'Hide portrait';el('vx-size').setAttribute('aria-label',el('vx-size').title);el('vx-size').setAttribute('aria-expanded',String(!small))};
 el('vx-size').onclick=()=>{small=!small;try{localStorage.setItem("vi.hidePortrait",String(small))}catch{}compact()};compact();refresh();conversationFit.start();
}
const portrait=`<div id="vx-face"><span id="vx-state"></span><button id="vx-size"></button>
<svg viewBox="0 0 480 260" aria-hidden="true"><defs><linearGradient id="vxGradient" x1="0" x2="1" y1="0" y2="1"><stop stop-color="#81f6ed"/><stop offset="1" stop-color="#a993ff"/></linearGradient></defs><g fill="none" stroke="url(#vxGradient)" class="vi-rings"><ellipse cx="240" cy="130" rx="120" ry="43"/><ellipse cx="240" cy="130" rx="94" ry="75" transform="rotate(-32 240 130)"/><ellipse cx="240" cy="130" rx="94" ry="75" transform="rotate(32 240 130)"/></g><circle cx="240" cy="130" r="112" fill="none" stroke="#90d5ff" stroke-width=".8" opacity=".36" stroke-dasharray="74 12 2 6 2 8 33 39"/>
<path fill="none" stroke="#89fff6" stroke-width="1.4" d="M136 130a104 104 0 0 1 43-84 M301 214a104 104 0 0 0 43-84"/>
<path class="vi-mark" transform="translate(-6 0)" stroke="#d4ffff" stroke-width=".6" d="M192 87h20l25 62 25-48h20l-38 73h-18z M267 91l7-13h20l-7 13z" fill="url(#vxGradient)"/><circle class="vi-orbit-point" cx="357" cy="119" r="3" fill="#b9faff"/><ellipse id="vx-mouth" cx="240" cy="130" rx="1" ry="1" opacity="0"/></svg></div>`;
function name(v){return String(v||'').replace(/[^a-zA-Z0-9 ._():/-]/g,'').slice(0,48)}
function action(a){if(['open','close'].includes(a?.action))log('Vi Bridge · '+a.action+' request accepted · '+name(a.application))}
return {boot,route,set,feel,track,mount,log,name,action,portrait}
})();

const conversationFit=(()=>{
 let size,changes;
 function stop(){size?.disconnect();changes?.disconnect()}
 function start(){
  stop();
  const host=document.getElementById('chat-messages'),face=document.getElementById('vx-face');
  if(!host||!face||!window.ResizeObserver)return;
  function fit(){
   const first=host.firstElementChild,last=host.lastElementChild;
   let rise=0;
   if(first?.matches('.message.user')&&host.childElementCount<=2&&host.clientWidth>=450&&face.offsetHeight>40){
    const status=document.getElementById('vx-state');
    const space=first.getBoundingClientRect().left-status.getBoundingClientRect().right;
    face.style.setProperty('--wave-end',Math.max(0,space-18)+'px');
    if(space>18){
     const height=face.offsetHeight;
     const limit=Math.min(height,first.offsetHeight);
     const needed=last.getBoundingClientRect().bottom-first.getBoundingClientRect().top+24;
     const available=host.clientHeight+parseFloat(getComputedStyle(host).marginTop);
     if(needed<=available+limit-2)rise=limit;
    }
   }
   if(!rise)face.style.setProperty('--wave-end','36cqw');const margin=(-rise)+'px';
   if(host.style.marginTop!==margin)host.style.marginTop=margin;
  }
  size=new ResizeObserver(fit);
  function observe(){
   size.disconnect();size.observe(host);size.observe(face);size.observe(document.getElementById('vx-state'));
   if(host.childElementCount<=2)for(const m of host.children)size.observe(m);
   fit();
  }
  changes=new MutationObserver(observe);changes.observe(host,{childList:true});
  observe();
 }
 return {start,stop}
})();

const panels=(()=>{
 const get=(k,d)=>{try{return localStorage.getItem('vi14.'+k)??d}catch{return d}};
 const save=(k,v)=>{try{localStorage.setItem('vi14.'+k,String(v))}catch{}};
 const narrow=globalThis.matchMedia?matchMedia('(max-width: 760px)'):{matches:false};
 let menu=get('menu',globalThis.innerWidth>1050?'1':'0')==='1',history=get('history','1')==='1',mobile=false;
 function rail(){
  $('#app').classList.remove('folded');
  for(const b of document.querySelectorAll('#primary-nav button')){
   const t=b.querySelector('.nav-text');
   if(b.dataset.route==='library'&&t)t.textContent='Builder';
   b.title=t?.textContent.trim()||b.title;
   b.setAttribute('aria-label',b.title);
  }
 }
 function update(){
  const layout=$('#assistant-layout'),panel=$('#vx-log'),btn=$('#vi-history');
  if(!btn)return;
  btn.hidden=!layout;
  $('#shell-new-chat').hidden=true;
  $('#page-title').hidden=!!layout;
  if(!layout)return;
  const head=$('.vi-chat-actions');
  if(btn.parentNode!==head)head.append(btn);
  if(panel&&!logWindow.free()&&panel.parentNode!==layout)layout.append(panel);
  const log=panel&&!panel.hidden;
  const show=narrow.matches?mobile:history;
  const fold=$('#vi-fold');
  if(fold)fold.onclick=()=>btn.click();
  btn.setAttribute('aria-controls','vi-history-panel');
  layout.classList.toggle('history-open',show);
  layout.classList.toggle('log-up',!!log&&!logWindow.free());
  btn.setAttribute('aria-expanded',String(show));btn.title=show?'Hide chat history':'Show chat history';
  btn.setAttribute('aria-label',btn.title);
 }
 function before(){conversationFit.stop();
  const btn=$('#vi-history');if(btn){btn.hidden=true;$('.topbar-actions').prepend(btn)}
  const p=$('#vx-log');if(p&&p.parentNode!==document.body)document.body.append(p);
 }
 function boot(){
  
  rail();
  $('#shell-new-chat').innerHTML=iconSvg('add');
  $('#shell-new-chat').onclick=()=>$('#new-chat')?.click();
  $('#shell-gm-new').innerHTML=iconSvg('add');
  $('#shell-gm-new').onclick=()=>$('#gm-root [data-act="new"]')?.click();
  $('.topbar-actions').insertAdjacentHTML('afterbegin','<button id="vi-history" type="button" hidden><svg width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><rect x="2" y="3" width="16" height="14" rx="2"/><path d="M12 3v14"/></svg><span>History</span></button>');
  $('#vi-history').onclick=()=>{
   if(narrow.matches)mobile=!mobile;
   else{history=!history;save('history',history?1:0)}
   update();$('#vi-history').focus()
  };
  narrow.addEventListener('change',()=>{mobile=false;update()});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&narrow.matches){mobile=false;menu=false;rail();update()}});

 }
 return {boot,before,update}
})();

function vaultClosed(s){
 return s.credential_storage_mode==='encrypted_vault'&&s.encrypted_vault?.exists&&!s.encrypted_vault.unlocked
}
function vaultNotice(s){
 const slot=$('#vault-notice');
 if(!slot)return;
 slot.hidden=!vaultClosed(s);
 if(slot.hidden)return;
 slot.querySelector('button').onclick=()=>{
  const field=$('#vault-password');
  if(field){field.scrollIntoView({block:'center'});field.focus({preventScroll:true})}
 };
}
async function requestModels(show=false){
 try{
  const s=await api('/api/settings');
  if(vaultClosed(s)||s.openwebui_credential_saved===false){
   state.models=[];updateModelSelects();
   const msg=vaultClosed(s)?'Vault locked. Unlock it to load models.':'Open WebUI key unavailable. Check Settings.';
   if(show)toast(msg);
   if($('#model-summary'))$('#model-summary').textContent=msg;
   if(state.route==='assistant')await checkAccess();
   return null
  }
  return await refreshModels(show)
 }catch(e){
  if(e.status===428&&state.route==='assistant')await checkAccess().catch(()=>{});
  if(show)toast(e.status===428?'Check your vault and Open WebUI key in Settings.':e.message);
  return null
 }
}
function installErrorClose(){
 const panel=$('#startup-error');
 if(!panel||panel.querySelector('button'))return;
 const close=document.createElement('button');close.type='button';close.className='button secondary';close.textContent='Dismiss';
 close.onclick=()=>{panel.hidden=true};panel.append(close);
}

const serviceUI=(()=>{
 let last=null,timer,tab;
 const names=['Ollama','Open WebUI','Kokoro','Whisper','Vosk','Vi Bridge'];
 const card=`<section class="card vi-search-settings" id="ops-card"><span class="eyebrow">Smart Launcher</span><h2>Local services</h2><div id="ops-list"></div><p>Services start in this order. Whisper runs inside Open WebUI and is loaded as soon as that answers.</p>
 <div class="ops-buttons"><button data-op="check">Check</button><button data-op="retry">Start missing</button><button data-op="choose">Choose Bridge launcher</button></div>
 <label class="field">On exit<select id="op-mode"><option value="keep">Keep services running</option><option value="owned">Stop services started by Vi Studio</option><option value="full">Full shutdown · ask first</option></select></label>
 <p>Only managed processes can be stopped. Other apps may share these services. Use Quit for a reliable exit.</p>
 <div class="ops-buttons"><button data-op="quit">Quit Vi Studio</button></div>
 <h2>Diagnostics</h2><p>Automatic on launch. Screenshots use a separate test profile and fictional chats. Live errors include type and location only.</p>
 <div class="ops-buttons"><button data-op="diagnose">Run checks</button><span id="op-result"></span><a id="op-report" hidden href="/api/diagnostic.zip" download>Download ZIP</a></div></section>`;
 function show(d){
  last=d;
  const entry=$('#startup-services');
  if(entry)entry.textContent=names.map(n=>n+' · '+d.services[n]).join('\n');
  const pills=$('#op-pills');
  if(pills&&!pills.hidden){
   for(const [i,n] of names.entries()){
    const b=pills.children[i];b.textContent=n+' · '+d.services[n]+' ↻';b.disabled=d.busy;b.title='Restart '+n
   }
  }
  const list=$('#ops-list');
  if(!list)return;
  if(!list.childElementCount)names.forEach((name,i)=>{
    const row=document.createElement('div');row.innerHTML='<b></b><span></span><button data-op="restart" data-i="'+i+'">Restart</button>';
    row.firstChild.textContent=name;list.append(row)
  });
  names.forEach((n,i)=>{
   const row=list.children[i];row.children[1].textContent=d.services[n];row.lastChild.disabled=d.busy;
   row.dataset.up=String(/^(Online|Reachable)/.test(d.services[n]))
  });
  if(document.activeElement!==$('#op-mode'))$('#op-mode').value=d.mode;
  $('#op-result').textContent=d.diagnostics;
  $('#op-report').hidden=['Running','Not run','Report failed'].includes(d.diagnostics)
 }
 async function refresh(){
  try{
   const d=await api('/api/ops');if(!d.services)return;
   const before=last;show(d);
   // Open WebUI is used as soon as it answers, without waiting for the other services.
   const webuiUp=before&&before.services['Open WebUI']!=='Online'&&d.services['Open WebUI']==='Online';
   if((webuiUp||before?.busy&&!d.busy)&&!$('#vi-entry')){health().catch(()=>{});if(!state.models.length)requestModels(false).catch(()=>{})}
  }catch{}
 }
 async function act(action,extra={}){
  try{
   const data=await api('/api/ops',{method:'POST',body:JSON.stringify({action,...extra})});
   if(data.busyExit)throw Error('Wait for the current service check before quitting.');if(!data.services)throw Error('Operation unavailable.');
   show(data);if(action==='quit'){document.body.replaceChildren();const message=document.createElement('p');message.style.padding='10vw';message.textContent='Vi Studio is closing. You can close this window.';document.body.append(message);clearInterval(timer)}
  }catch(e){toast(e.message)}
 }
 function settings(){
  const target=$('#ops-card');if(!target)return;
  if(location.port!=='8776'){
   target.innerHTML='<h2>Local services</h2><div id="ops-list" aria-live="polite"></div><button class="button secondary" type="button">Check services</button>';
   const check=target.querySelector('button'),list=target.querySelector('#ops-list');
   check.onclick=async()=>{
    if(check.disabled||document.hidden)return;
    check.disabled=true;list.textContent='Checking…';
    try{
     const data=await api('/api/ops');list.replaceChildren();
     for(const name of names){
      const row=document.createElement('div'),label=document.createElement('b'),value=document.createElement('span');
      label.textContent=name;value.textContent=data.services[name]||'Unknown';row.append(label,value);list.append(row);
     }
    }catch{list.textContent='Service status unavailable.'}
    finally{check.disabled=false}
   };
   check.click();return;
  }
  if(last)show(last);refresh();
  $('#op-mode').onchange=e=>act('mode',{mode:e.target.value});
  target.onclick=async e=>{
   const btn=e.target.closest('[data-op]');if(!btn)return;
   const action=btn.dataset.op,name=names[+btn.dataset.i];
   if(action==='restart'&&!await confirmAction('Restart '+name+'?','This can interrupt other applications using the service.'))return;
   if(action==='quit'&&!await confirmAction('Quit Vi Studio?',(last?.mode==='full'?'Stop all managed Vi services, including those already running. ':last?.mode==='owned'?'Stop services started by this session. ':'Leave services running. ')+'Unsaved drafts may be lost.'))return;
   act(action,{name,confirmed:true})
  }
 }
 function boot(){
  if(location.port!=='8776'&&location.hash!=='#ui-test'){const b=$('#wt-services');if(b)b.onclick=()=>$('.nav-item[data-route="settings"]').click();return}
  tab=crypto.randomUUID();
  const notify=open=>{try{navigator.sendBeacon('/api/presence',new Blob([JSON.stringify({tab,open})],{type:'application/json'}))}catch{}};
  notify(true);window.addEventListener('pagehide',()=>notify(false));window.addEventListener('pageshow',e=>{if(e.persisted)notify(true)});
  refresh();timer=setInterval(()=>{if(!document.hidden&&($('#op-pills:not([hidden])')||$('#vi-entry')||$('#ops-card')||last?.busy||last?.diagnostics==='Running'))refresh()},1800);
  const pills=$('#op-pills');
  for(const name of names){
   const b=document.createElement('button');b.textContent=name;
   b.onclick=async()=>{if(await confirmAction('Restart '+name+'?','This can interrupt other applications using this service.'))act('restart',{name,confirmed:true})};
   pills.append(b)
  }
  $('#wt-services').onclick=()=>{
   pills.hidden=!pills.hidden;
   if(!pills.hidden){if(last)show(last);act('check');$('#wt-scroll').scrollTop=0}
  }
 }
 async function quit(){
  const mode=last?.mode;
  const services={full:'All managed Vi services will stop.',owned:'Services started by Vi Studio will stop.',keep:'Local services will stay running.'};
  if(!await confirmAction('Quit Vi Studio?', 'The Vi Studio server will stop. '+(services[mode]||'Local services follow the On exit setting.')))return;
  if(noteGuard?.root.isConnected&&noteGuard.pending()){
   if(!await noteGuard.save()||noteGuard.pending()){toast('Finish saving in Writer before quitting.');return}
  }
  if(location.port!=='8776'){
   try{await api('/api/studio/quit',{method:'POST',body:'{}'});document.body.replaceChildren();const message=document.createElement('p');message.textContent='Vi Studio is closing. You can close this window.';document.body.append(message)}catch(e){toast(e.message)}
  }else await act('quit',{confirmed:true});
 }
 return {settings,card,boot,quit}
})();

 function imageViewer(preview,actions,file,url,view={},fullSize=true,attachPin=null){
  const article=preview.closest('article')||preview.closest('#wside');
  if(fullSize)article.closest('.desk').classList.add('image-desk');
  const readOnly=fullSize&&article.querySelector(':scope > small');if(readOnly)actions.prepend(readOnly);
  const title=fullSize&&article.querySelector('h1');
  if(title)title.title=file.name;
  const viewport=document.createElement('div'),image=document.createElement('img');
  const controls=document.createElement('div'),status=document.createElement('output');
  viewport.style.cssText='position:relative;display:grid;place-items:center;overflow:hidden;min-height:240px;flex:1;background:#090f17;border-radius:8px;cursor:grab;touch-action:none';
  preview.style.cssText='flex:1;min-height:240px;display:flex;flex-direction:column';
  image.alt=file.name;image.draggable=false;
  image.style.cssText='display:block;position:absolute;max-width:none;max-height:none;user-select:none;pointer-events:none';
  controls.style.cssText='display:flex;flex-wrap:wrap;align-items:center;gap:6px';
  status.setAttribute('aria-live','polite');
  let {zoom=1,angle=0,x=0,y=0}=view,drag=null;
  function draw(){
   if(!image.naturalWidth)return;
   const turned=angle%180!==0;
   const width=turned?image.naturalHeight:image.naturalWidth;
   const height=turned?image.naturalWidth:image.naturalHeight;
   const fit=Math.min(viewport.clientWidth/width,viewport.clientHeight/height);
   image.style.width=(image.naturalWidth*fit)+'px';
   image.style.height=(image.naturalHeight*fit)+'px';
   image.style.transform='translate('+x+'px,'+y+'px) rotate('+angle+'deg) scale('+zoom+')';
   status.textContent=Math.round(zoom*100)+'%';
   updatePin?.();
  }
  function changeZoom(factor){
   zoom=Math.min(8,Math.max(0.25,zoom*factor));draw();
  }
  function button(label,fn){
   const el=document.createElement('button');el.type='button';el.textContent=label;el.onclick=fn;controls.append(el);return el;
  }
  button('Zoom −',()=>changeZoom(1/1.2));
  button('Zoom +',()=>changeZoom(1.2));
  button('Rotate left',()=>{angle=(angle+270)%360;x=y=0;draw()});
  button('Rotate right',()=>{angle=(angle+90)%360;x=y=0;draw()});
  button('Fit image',()=>{zoom=1;x=y=0;draw()});
  controls.append(status);
  button('Full screen',async()=>{
   try{
    if(document.fullscreenElement===article)await document.exitFullscreen();
    else await article.requestFullscreen();
   }catch{toast('Full screen is unavailable.')}
  });
  const fullscreen=controls.lastElementChild;
  article.onfullscreenchange=()=>{fullscreen.textContent=document.fullscreenElement===article?'Exit full screen':'Full screen'};

  actions.append(controls);viewport.append(image);preview.append(viewport);
  const updatePin=attachPin?.(viewport,image,button,draw,()=>angle);
  viewport.addEventListener('wheel',e=>{
   if(e.deltaY){e.preventDefault();changeZoom(e.deltaY<0?1.2:1/1.2)}
  },{passive:false});
  viewport.onpointerdown=e=>{
   if(!e.isPrimary||e.button!==0)return;
   viewport.setPointerCapture(e.pointerId);
   drag={id:e.pointerId,x:e.clientX-x,y:e.clientY-y};viewport.style.cursor='grabbing';
  };
  viewport.onpointermove=e=>{
   if(drag?.id!==e.pointerId)return;
   x=e.clientX-drag.x;y=e.clientY-drag.y;draw();
  };
  viewport.onlostpointercapture=()=>{drag=null;viewport.style.cursor='grab'};
  image.onload=draw;
  image.onerror=()=>{viewport.textContent='Image preview unavailable.'};
  const resize=new ResizeObserver(draw);resize.observe(viewport);
  image.src=url;
  return {dispose:()=>resize.disconnect(),view:()=>({zoom,angle,x,y})};
 }

function writer(){return '<section id="notes"><div id="book">Opening Writer…</div><dialog id="paper"></dialog></section>'}
let noteGuard=null,quickFolder=null;
async function copyWriterText(value){
 try{await navigator.clipboard.writeText(value);toast('Copied')}
 catch{toast('Clipboard unavailable. Check clipboard permissions.')}
}
function setupNotes(){
 const root=$('#notes'),book=$('#book'),dialog=$('#paper'),q=id=>root.querySelector('#w'+id);
 const call=(op,data={})=>api('/api/writer',{method:'POST',body:JSON.stringify({op,...data})});
 const esc=t=>String(t??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const writerIcons={removeUniverse:'clear',removeNoteFolder:'clear',writerBack:'back',save:'save',copyDocument:'copy',copyField:'copy',delete:'clear',deleteChoice:'clear',deleteRevision:'clear',eraseFolder:'clear',emptyTrash:'clear',purge:'clear',removeFolder:'clear',removeDoc:'clear',refs:'folder',linkedFiles:'link',details:'file',new:'add',add:'add',project:'add',import:'folder',transfer:'move',restore:'refresh',restoreFolder:'refresh',recover:'refresh',activate:'refresh',archive:'back',cancel:'stop',close:'x',outline:'file',edit:'edit',fileBatch:'move'};
 const btn=(action,text,id='',cls='')=>{
  const icon=['project','universe','noteFolder'].includes(action)?'projectAdd':action==='new'?'fileAdd':action==='tools'?'more':writerIcons[action];
  const labeled=cls.includes('writer-labeled');
  return `<button type="button" class="${cls} ${icon&&!labeled?'action-icon':''} ${['project','new'].includes(action)&&!labeled?'writer-create-icon':''}" data-wact="${action}" data-wid="${esc(id)}" ${icon?'title="'+esc(action==='close'?'Close panel':text)+'" aria-label="'+esc(action==='close'?'Close panel':text)+'"':''}>${icon?iconSvg(icon)+(labeled?'<span>'+esc(text)+'</span>':''):esc(text)}</button>`;
 };
 const options=(xs,value)=>xs.map(x=>{const [id,label]=Array.isArray(x)?x:[x,x];return '<option value="'+esc(id)+'"'+(id===value?' selected':'')+'>'+esc(label)+'</option>'}).join('');
 const projectCategories={Novel:'Novels','Short story':'Short Stories',Play:'Plays',Screenplay:'Screenplays',Blank:'Blank Projects'};
 const formats=['Novel','Short story','Play','Screenplay','Blank'];
 const fields={Character:['Identity','Goals','Narrative arc','Relationships','Appearances'],Location:['Atmosphere','Geography','Sensory details','Related scenes'],Lore:['Rules','History','Systems','Institutions','Timeline'],Reference:['Source','Related documents'],Scene:['Characters present','Stage directions','Visual & directing notes'],Text:[]};
 const characterGroups={
 'Overview':['Story role','Age','Gender','One sentence description','Long descriptions'],
 'Story':['Short term goal','Long term goal','Initial beliefs','What leads to change','First appearance','Plot involvement','Conflict','Most defining moment'],
 'Personal info':['Real name','Date of birth','Place of birth','Ethnicity','Family'],
 'Physique':['Height','Weight','Body','Skin tone','Hair style','Hair color','Eye shape','Eye color','Facial shape','Distinguishing features','Other facial features','Posture','Other physical appearance'],
 'Life':['Skills','How skills developed','Incompetence','Strengths and talents','Weaknesses','Hobbies','Habits','Health','Speech','Pets','Dress','Items always carried, weapons and tools','Accessories','Area of residence and environment','Home description','Neighborhood','Organizations','Income','Job or occupation','Rank or position','Job satisfaction'],
 'Attitude':['Personality','Morals','Motivation','Discouragement','Philosophy','Greatest fear','Intelligence level','Confidence level'],
 'Biography':['Childhood','Important past event','Best accomplishment','Worst moment','Failures','Secrets','Best memories','Worst memories'],
 'Connections & continuity':['Relationships','Appearances','Identity','Goals','Narrative arc']
 };
 fields.Character=Object.values(characterGroups).flat();
 function photo(m){
  return m.avatar?.startsWith('data:image/jpeg;base64,')?'<img alt="Character portrait" src="'+esc(m.avatar)+'">':'<span aria-hidden="true">◇</span>'
 }
 async function portraitFile(file){
  if(!file)return;
  if(!['image/jpeg','image/webp','image/png'].includes(file.type)||file.size>12582912)throw Error('Choose a JPEG, PNG or WebP up to 12 MB.');
  const bitmap=await createImageBitmap(file,{imageOrientation:'from-image'});
  try{
   if(bitmap.width*bitmap.height>50000000)throw Error('Choose a smaller image.');
   const c=document.createElement('canvas'),scale=Math.min(1,600/bitmap.width,750/bitmap.height);
   c.width=Math.max(1,Math.round(bitmap.width*scale));c.height=Math.max(1,Math.round(bitmap.height*scale));
   const ctx=c.getContext('2d');ctx.fillStyle='#122331';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(bitmap,0,0,c.width,c.height);
   return c.toDataURL('image/jpeg',.88)
  }finally{bitmap.close()}
 }
 function sheet(){
  const m=active.meta;
  let idx=0;
  const compact=new Set(['Story role','Age','Gender','Real name','Date of birth','Place of birth','Ethnicity','Height','Weight','Body','Skin tone','Hair style','Hair color','Eye shape','Eye color','Facial shape','Posture','Pets','Income','Rank or position','Job or occupation']);
  const sections=Object.entries(characterGroups).map(([group,names])=>{
   const cells=names.map(f=>{
    const id='wfield'+idx++,short=compact.has(f);
    return '<label class="'+(short?'brief':'long')+'">'+f+(short?'<input id="'+id+'" maxlength="8000">':btn('copyField','Copy',id,'w-copy-field')+'<textarea id="'+id+'" rows="'+(f==='Long descriptions'?5:2)+'" maxlength="8000"></textarea>')+'</label>'
   }).join('');
   return '<details '+(group==='Overview'?'open':'')+'><summary>'+group+'<small></small></summary><div class="cells">'+cells+'</div></details>'
  }).join('');
  const scroll=document.createElement('div');scroll.className='character';
  scroll.innerHTML='<div class="profileTop"><div id="wphoto">'+photo(m)+'</div><div><small>CHARACTER SHEET</small><label>Full name<input id="wfull" maxlength="160" placeholder="Character name"></label><div class="portraitActions"><button type="button" id="wupload" class="action-icon" title="Choose avatar" aria-label="Choose avatar">'+iconSvg('folder')+'</button><button type="button" id="wremovePhoto" class="action-icon" title="Remove avatar" aria-label="Remove avatar">'+iconSvg('clear')+'</button><input hidden type="file" id="wimage" accept="image/jpeg,image/png,image/webp"></div><small>JPEG, PNG or WebP · 12 MB max</small></div></div><div class="sheetTools"><input id="wlookup" placeholder="Find a field…" aria-label="Find a field"><button type="button" id="wexpand" class="action-icon" title="Expand all" aria-label="Expand all">'+iconSvg('down')+'</button></div>'+sections+'<label class="extra">Additional notes</label>';
  const b=q('b');b.before(scroll);scroll.append(b);b.placeholder='Free notes, dialogue, references…';b.setAttribute('aria-label','Additional notes');
  q('t').hidden=true;q('full').value=q('t').value;
  q('full').oninput=()=>{q('t').value=q('full').value;dirty()};
  const blocks=[...scroll.querySelectorAll('details')];
  function progress(el){const n=[...el.querySelectorAll('textarea,input')];el.querySelector('summary small').textContent=n.filter(v=>v.value.trim()).length+' / '+n.length}
  fields.Character.forEach((f,i)=>{const a=q('field'+i);a.value=m[f]||'';a.oninput=()=>{m[f]=a.value;progress(a.closest('details'));dirty()}});
  blocks.forEach(progress);
  q('lookup').oninput=e=>{const term=e.target.value.trim().toLowerCase();blocks.forEach((el,i)=>{
   let found=false;for(const label of el.querySelectorAll('label')){
    label.hidden=!!term&&!label.textContent.toLowerCase().includes(term)&&!el.querySelector('summary').firstChild.textContent.toLowerCase().includes(term);if(!label.hidden)found=true
   }el.hidden=!found;el.open=term?found:i===0
  });q('expand').textContent=term?'Collapse all':'Expand all'};
  q('expand').onclick=e=>{const open=e.target.textContent==='Expand all';blocks.forEach(el=>el.open=open);e.target.textContent=open?'Collapse all':'Expand all'};
  function preview(){q('photo').innerHTML=photo(m);q('removePhoto').hidden=!m.avatar}
  preview();q('upload').onclick=()=>q('image').click();
  q('image').onchange=e=>{const file=e.target.files[0];e.target.value='';if(!file)return;
   run(async()=>{m.avatar=await portraitFile(file);preview();dirty();await save()})};
  q('removePhoto').onclick=()=>{delete m.avatar;preview();dirty()};
 }
 function exportText(){
  const m=active.meta;
  if(m.type!=='Character')return q('b').value;
  const sections=Object.entries(characterGroups).map(([group,names])=>group.toUpperCase()+'\n'+names.filter(k=>m[k]).map(k=>k+': '+m[k]).join('\n')).join('\n\n');
  return 'CHARACTER SHEET\nFull Name: '+q('t').value+'\n\n'+sections+'\n\nAdditional notes\n'+q('b').value
 }
 const resources=['Character','Location','Lore','Reference'],types=Object.keys(fields);
 let nodes=[],docs=[],here='',screen='hub',active=null,busy=false,pending=false,timer,saveJob,editId=0,drawerId=0,scope='',filter='',term='';
 const tree=document.createElement('aside');tree.className='wtree';tree.setAttribute('aria-label','Writer projects');
 root.classList.add('writer-layout');root.prepend(tree);
 let treeOpen=localStorage.getItem('vi.writer.tree')!=='closed',expanded=new Set();
 const treeGrip=document.createElement('div');
 treeGrip.className='writer-tree-grip';
 treeGrip.tabIndex=0;
 treeGrip.setAttribute('role','separator');
 treeGrip.setAttribute('aria-orientation','vertical');
 treeGrip.setAttribute('aria-label','Resize Writer sidebar');
 treeGrip.title='Resize sidebar';
 let treeWidth=236,treeDrag=null;
 try{
  const saved=Number(localStorage.getItem('vi.writer.treeWidth'));
  if(saved>=170&&saved<=560)treeWidth=saved;
 }catch{}
 function resizeTree(width,remember=false){
  const max=Math.min(560,Math.max(170,Math.floor(root.clientWidth*.46)));
  treeWidth=Math.round(Math.max(170,Math.min(width,max)));
  root.style.setProperty('--writer-tree-width',treeWidth+'px');
  treeGrip.setAttribute('aria-valuemin','170');
  treeGrip.setAttribute('aria-valuemax',String(max));
  treeGrip.setAttribute('aria-valuenow',String(treeWidth));
  if(remember)try{localStorage.setItem('vi.writer.treeWidth',String(treeWidth))}catch{}
 }
 root.style.setProperty('--writer-tree-width',treeWidth+'px');
 treeGrip.onfocus=()=>resizeTree(tree.getBoundingClientRect().width);
 treeGrip.onpointerdown=e=>{
  if(e.button!==0)return;
  treeDrag={x:e.clientX,width:tree.getBoundingClientRect().width};
  treeGrip.setPointerCapture(e.pointerId);e.preventDefault();
 };
 treeGrip.onpointermove=e=>{if(treeDrag)resizeTree(treeDrag.width+e.clientX-treeDrag.x)};
 treeGrip.onlostpointercapture=()=>{if(treeDrag)resizeTree(treeWidth,true);treeDrag=null};
 treeGrip.ondblclick=()=>resizeTree(236,true);
 treeGrip.onkeydown=e=>{
  if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
  e.preventDefault();
  const width=e.key==='Home'?170:e.key==='End'?560:treeWidth+(e.key==='ArrowRight'?16:-16);
  resizeTree(width,true);
 };

 const rank=x=>x?.meta?.sortOrder??x?.sortOrder??'';
 const priority=n=>{const t=n.name.toLowerCase();return ['outline','manuscript','manuscripts','script','acts','characters','locations','world & lore','visual notes','notes & documents'].indexOf(t)};
 function ordered(xs,folders=false){return [...xs].sort((a,b)=>{
  const x=rank(a),y=rank(b);if(x!==''||y!=='')return (x===''?1:y===''?-1:Number(x)-Number(y));
  if(folders){const i=priority(a),j=priority(b);if(i!==j)return (i<0?99:i)-(j<0?99:j)}
  return (a.name||a.title||'').localeCompare(b.name||b.title||'',undefined,{numeric:true})
 })}
 function treeRender(){
  root.classList.toggle('tree-closed',!treeOpen);
  const inNotes=isNoteFolder(node(here));
  const primary=inNotes?'notes':screen==='folder'||screen==='edit'&&here?'projects':screen==='edit'?(active?.meta.imported||active?.meta.attachment?'resources':'notes'):screen;
  const nav=(action,label,icon)=>'<button type="button" class="writer-nav-link" data-wact="'+action+'" '+(primary===action?'aria-current="page"':'')+'>'+icon+'<span>'+label+'</span></button>';
  const branch=(parent,depth,seen=new Set(),kind,pick)=>{
   if(depth>32)return '';
   let html='';
   for(const n of ordered(nodes.filter(n=>(n.parent||'')===parent&&!seen.has(n.id)&&!n.meta.paused&&(!kind||n.kind===kind)&&(!pick||pick(n))),true)){
    const next=new Set(seen);next.add(n.id);
    if(n.parent===project(n.id)?.id&&/^outline$/i.test(n.name))continue;
    const open=expanded.has(n.id),activeNode=here===n.id;
    html+='<div class="tree-row" style="--depth:'+depth+'"><button data-tree-toggle="'+esc(n.id)+'" aria-label="Expand or collapse" aria-expanded="'+open+'">'+(open?'▾':'▸')+'</button><button data-wact="folder" data-wid="'+esc(n.id)+'" '+(activeNode?'aria-current="true"':'')+'>'+iconSvg('folder')+'<span class="writer-tree-name">'+esc(n.name)+(n.parent?'':'<small>'+esc(n.kind)+'</small>')+'</span></button></div>';
    if(open){
     if(!n.parent){
      const outline=docs.find(d=>d.node===n.id&&d.outline&&visible(d));
      html+='<div class="tree-row" style="--depth:'+(depth+1)+'">'+
       (outline?btn('edit','Outline',outline.id):btn('outline','Outline',n.id))+'</div>';
     }
     html+=branch(n.id,depth+1,next)
    }
   }
   for(const d of ordered(docs.filter(d=>d.node===parent&&!d.outline&&visible(d)))){
    if(!parent)continue;
    html+='<div class="tree-row tree-doc" style="--depth:'+depth+'"><button data-wact="edit" data-wid="'+esc(d.id)+'" '+(active?.note.id===d.id?'aria-current="true"':'')+'>'+iconSvg('file')+'<span class="writer-tree-name">'+esc(label(d))+'</span></button></div>';
   }
   return html
  };
  const panelLabel=treeOpen?'Collapse Writer sidebar':'Expand Writer sidebar';
  const toggleButton='<button type="button" class="writer-tree-toggle" data-tree-panel aria-label="'+panelLabel+'" aria-expanded="'+treeOpen+'" aria-controls="writer-navigation" title="'+panelLabel+'">'+iconSvg(treeOpen?'left':'right')+'</button>';
  tree.innerHTML='<header class="writer-tree-head">'+(treeOpen?'<strong>Workspace</strong>':'')+toggleButton+'</header><div id="writer-navigation" class="tree-list" '+(treeOpen?'':'hidden')+'>'+
   (treeOpen?nav('hub','Overview',line27('dashboard'))+
   '<div class="tree-row writer-projects-root"><button type="button" aria-label="Expand or collapse Quick Notes" data-tree-toggle="notes" aria-expanded="'+expanded.has('notes')+'">'+iconSvg(expanded.has('notes')?'down':'right')+'</button>'+nav('notes','Quick Notes',iconSvg('notes'))+'</div>'+
   (expanded.has('notes')?noteTree():'')+
   '<div class="tree-row writer-projects-root"><button type="button" aria-label="Expand or collapse projects" data-tree-toggle="projects" aria-expanded="'+expanded.has('projects')+'">'+iconSvg(expanded.has('projects')?'down':'right')+'</button>'+nav('projects','Projects',iconSvg('folder'))+'</div>'+
   (expanded.has('projects')?(universes().length?'<div class="tree-row" style="--depth:0"><strong class="writer-tree-category">Folders</strong></div>':'')+universes().map(u=>{const open=expanded.has(u.id);
     return '<div class="tree-row" style="--depth:0"><button data-tree-toggle="'+esc(u.id)+'" aria-label="Expand or collapse" aria-expanded="'+open+'">'+(open?'▾':'▸')+'</button><button data-wact="folder" data-wid="'+esc(u.id)+'" '+(here===u.id?'aria-current="true"':'')+'>'+iconSvg('folder')+'<span class="writer-tree-name">'+esc(u.name)+'<small>Folder</small></span></button></div>'+
      (open?branch('',1,new Set(),undefined,n=>universeOf(n)===u):'')}).join('')+formats.map(kind=>{const content=branch('',1,new Set(),kind,n=>!universeOf(n));return content?'<div class="tree-row" style="--depth:0"><strong class="writer-tree-category">'+esc(projectCategories[kind]||kind)+'</strong></div>'+content:''}).join(''):'')+
   nav('resources','World & Files',iconSvg('file'))+nav('archive','Archive',iconSvg('folder'))+nav('trash','Trash',iconSvg('clear'))+
   '<button type="button" class="writer-search-shortcut" data-wact="search" title="Search Writer (Ctrl+X)">'+line27('search')+'<span>Search</span><kbd>Ctrl X</kbd></button>':'')+'</div>';
  if(treeOpen)tree.append(treeGrip);
  markReorderRows(tree,'.tree-row');
 }
 function treeDoc(d,depth){
  return '<div class="tree-row tree-doc" style="--depth:'+depth+'"><button data-wact="edit" data-wid="'+esc(d.id)+'" '+(active?.note.id===d.id?'aria-current="true"':'')+'>'+iconSvg('file')+'<span class="writer-tree-name">'+esc(label(d))+'</span></button></div>';
 }
 function noteTree(){
  const inside=id=>ordered(docs.filter(d=>(d.node||'')===id&&visible(d)&&!isImported(d)));
  return noteFolders().map(f=>{const open=expanded.has(f.id);
   return '<div class="tree-row" style="--depth:0"><button data-tree-toggle="'+esc(f.id)+'" aria-label="Expand or collapse" aria-expanded="'+open+'">'+(open?'▾':'▸')+'</button><button data-wact="folder" data-wid="'+esc(f.id)+'" '+(here===f.id?'aria-current="true"':'')+'>'+iconSvg('folder')+'<span class="writer-tree-name">'+esc(f.name)+'</span></button></div>'+
    (open?inside(f.id).map(d=>treeDoc(d,1)).join(''):'')}).join('')+inside('').map(d=>treeDoc(d,0)).join('');
 }
 function toggleTree(){
  treeOpen=!treeOpen;
  localStorage.setItem('vi.writer.tree',treeOpen?'open':'closed');
  treeRender();
  tree.querySelector('[data-tree-panel]').focus();
 }
 tree.tabIndex=0;
 tree.title='Click the panel background to collapse or expand';
 tree.addEventListener('click',e=>{
  if(e.target.closest('[data-tree-panel]')){toggleTree();return}
  const toggle=e.target.closest('[data-tree-toggle]');
  if(toggle){
   const id=toggle.dataset.treeToggle;expanded.has(id)?expanded.delete(id):expanded.add(id);treeRender();
   [...tree.querySelectorAll('[data-tree-toggle]')].find(button=>button.dataset.treeToggle===id)?.focus();
  }else if(!e.target.closest('button, input, select, a, .writer-tree-grip, strong, em')){
   toggleTree();
  }
 });
 tree.addEventListener('keydown',e=>{
  if(e.target!==tree||!['Enter',' '].includes(e.key))return;
  e.preventDefault();toggleTree();
 });
 const node=id=>nodes.find(n=>n.id===id);
 function path(id){const result=[];for(let n=node(id);n&&result.length<=nodes.length;n=node(n.parent))result.unshift(n);return result}
 const project=id=>path(id)[0],where=id=>{const chain=path(id);return (chain[0]?.kind==='NoteFolder'?'Quick Notes / ':'')+chain.map(n=>n.name).join(' / ')||'Quick Notes'};
 // A folder is a top-level node that only groups projects.
 const isUniverse=n=>n?.kind==='Universe';
 const universes=()=>ordered(nodes.filter(isUniverse),true);
 const universeOf=n=>{const u=node(n?.meta?.universe);return isUniverse(u)?u:null};
 // A note folder is a top-level node that only sorts Quick Notes.
 const isNoteFolder=n=>n?.kind==='NoteFolder';
 const noteFolders=()=>ordered(nodes.filter(isNoteFolder),true);
 const inQuickNotes=d=>!d.node||isNoteFolder(node(d.node));
 const projectNodes=()=>nodes.filter(n=>!n.parent&&!isUniverse(n)&&!isNoteFolder(n));
 const universeField=selected=>universes().length?'<label>Folder<select id="wuniverse">'+options([['','None'],...universes().map(u=>[u.id,u.name])],selected)+'</select></label>':'';
 let binFolders=[],library={},marks=[],fileLinks=[],fileProjects=[];
 const selectedFiles=new Set();
 const isImported=d=>!!(d.imported||d.attachment);
 const visible=d=>!d.deleted&&d.status==='Active'&&!project(d.node)?.meta.paused;
 const category=id=>node(id)?.meta.category||({Characters:'Character',Locations:'Location','World & Lore':'Lore',Notes:'Reference',Sources:'Reference'})[node(id)?.name];
 const label=d=>d.title||'Untitled';
 let hits=new Set(),searchId=0;
 const match=t=>String(t).toLowerCase().includes(term.toLowerCase());
 const crumb=()=>{
  if(!here&&screen!=='edit')return '';
  const trail=here?path(here):[];
  if(universeOf(trail[0]))trail.unshift(universeOf(trail[0]));
  const quickTrail=isNoteFolder(trail[0])?btn('notes','Quick Notes')+'<span aria-hidden="true">/</span>':'';
  return '<nav class="writer-path" aria-label="Document location">'+btn('hub','Writer')+'<span aria-hidden="true">/</span>'+quickTrail+
   (trail.length?trail.map((n,i)=>screen==='folder'&&i===trail.length-1?'<span aria-current="page">'+esc(n.name)+'</span>':btn('folder',n.name,n.id)).join('<span aria-hidden="true">/</span>'):btn(isImported(active?.meta||{})?'resources':'notes',isImported(active?.meta||{})?'World & Files':'Quick Notes'))+'</nav>';
 };
 function row(a,b,c,id){
 const holder=isUniverse(node(id))?'removeUniverse':isNoteFolder(node(id))?'removeNoteFolder':'',title=holder?'Delete folder '+b:'Move '+b+' to Trash';
 return '<div class="witem"><button class="line" data-wact="'+a+'" data-wid="'+esc(id)+'"><span class="writer-row-icon">'+iconSvg(a==='folder'||a==='unpause'?'folder':'file')+'</span><b>'+esc(b)+'</b><small>'+esc(c)+'</small><span class="writer-row-arrow" aria-hidden="true">'+iconSvg('right')+'</span></button>'+(a==='outline'?'':'<button class="wdelete" data-wact="'+(holder||(a==='edit'?'removeDoc':'removeFolder'))+'" data-wid="'+esc(id)+'" aria-label="'+esc(title)+'" title="'+esc(title)+'">×</button>')+'</div>'
 }
 const docRow=d=>row('edit',label(d),[d.type,where(d.node),d.words.toLocaleString()+' words',d.status==='Active'?'':d.status,d.goal?Math.min(100,Math.round(d.words/d.goal*100))+'%':''].filter(Boolean).join(' · '),d.id);
 const empty='<p class="dim writer-empty">Nothing here yet.</p>';
 function message(e){if(dialog.open)q('error').textContent=e.message;else toast(e.message)}
 async function refresh(){const r=await call('catalog');if(!r.nodes||!r.docs)throw Error('Restart the Vi Studio server to load Writer 3.2.');nodes=r.nodes;docs=r.docs;links=graph();treeRender();binFolders=r.binFolders||[];library=r.library||{};marks=r.marks||[];fileLinks=r.fileLinks||[];fileProjects=r.fileProjects||[]}
 function hub(){
 const recent=docs.filter(d=>visible(d)&&!isImported(d)&&(d.words||d.title||d.rev>1)).slice(0,5),last=recent[0];
 const count=(n,singular,plural=singular+'s')=>n.toLocaleString()+' '+(n===1?singular:plural);
 const cards=[
 ['notes','Quick Notes',count(docs.filter(d=>visible(d)&&inQuickNotes(d)&&!isImported(d)).length,'note'),iconSvg('notes')],
 ['projects','Projects',count(projectNodes().filter(n=>!n.meta.paused).length,'project'),iconSvg('folder')],
 ['resources','World & Files',count(docs.filter(d=>visible(d)&&isImported(d)).length,'file'),iconSvg('file')],
 ['archive','Archive',count(docs.filter(d=>!d.deleted&&d.status!=='Active').length+projectNodes().filter(n=>n.meta.paused).length,'item'),iconSvg('folder')],
 ['trash','Trash',count(docs.filter(d=>d.deleted).length+binFolders.length,'item'),iconSvg('clear')]];
 const meta=d=>esc(where(d.node)+' · '+count(d.words,'word'));
 book.innerHTML='<section class="hub"><header class="writer-hub-head"><h1>Writer</h1>'+btn('new','New note','','writer-labeled')+btn('project','New project','','main writer-labeled')+'</header>'+
  '<section class="writer-continue"><div class="writer-section-title"><h2>Continue writing</h2></div>'+
  (last?'<button type="button" class="writer-resume" data-wact="resume" data-wid="'+esc(last.id)+'"><span class="writer-resume-icon">'+iconSvg('file')+'</span><span class="writer-resume-name"><strong>'+esc(label(last))+'</strong><small>'+meta(last)+'</small></span><span class="writer-resume-action">Open document '+iconSvg('right')+'</span></button>':'<div class="writer-blank"><p>No documents yet.</p>'+btn('new','Create a note','','writer-labeled')+'</div>')+'</section>'+
  '<section class="writer-collections"><h2>Library</h2><div class="tiles">'+cards.map(([a,t,h,icon])=>'<button type="button" data-wact="'+a+'"><span class="writer-tile-icon">'+icon+'</span><span class="writer-tile-info"><strong>'+t+'</strong><small>'+esc(h)+'</small></span>'+iconSvg('right')+'</button>').join('')+'</div></section>'+
  (recent.length>1?'<section class="writer-recent"><h2>Recently edited</h2><div>'+recent.slice(1).map(d=>'<button type="button" data-wact="edit" data-wid="'+esc(d.id)+'">'+iconSvg('file')+'<span><strong>'+esc(label(d))+'</strong><small>'+meta(d)+'</small></span>'+iconSvg('right')+'</button>').join('')+'</div></section>':'')+'</section>';
 }
 function browse(){
 const p=project(here),names={projects:'Projects',resources:'World & Files',archive:'Archive',trash:'Trash',notes:'Quick Notes',folder:node(here)?.name};
 const choices=screen==='projects'?formats:screen==='archive'?['Archived','Paused']:screen==='resources'?resources:types;
 const roots=projectNodes().filter(n=>!n.meta.paused);
 const collections=[...new Set(roots.map(n=>n.meta.collection).filter(Boolean))].sort();
 const scopes=screen==='projects'?collections:screen==='resources'?roots.map(n=>[n.id,n.name]):[];
 let actions=screen==='projects'?btn('project','New project','','main writer-labeled')+btn('universe','New folder','','writer-labeled'):screen==='notes'?btn('new','New note','','main writer-labeled')+btn('noteFolder','New folder','','writer-labeled'):screen==='folder'?btn('new','New document','','main writer-labeled')+btn('add','New folder','','writer-labeled'):screen==='resources'?btn('import','Import files','','main writer-labeled'):'';
 
 const inUniverse=screen==='folder'&&isUniverse(node(here)),inNoteFolder=screen==='folder'&&isNoteFolder(node(here));
 if(screen==='folder'&&p&&!inUniverse&&!inNoteFolder){
  actions=btn('new','Add to project','','main writer-labeled')+
   (inNotesAndDocuments(here)||['notes','sources'].includes(node(here)?.name.toLowerCase())?btn('import','Import files','','writer-labeled'):'')+btn('manage','Organize')+btn('order','Reorder');
 }
 if(screen==='resources')actions+=btn('fileBatch','Organize selected','','writer-labeled');
 if(screen==='trash'&&(binFolders.length||docs.some(d=>d.deleted)))actions+=btn('emptyTrash','Empty Trash','','danger');
 if(inUniverse)actions=btn('project','New project','','main writer-labeled')+btn('manage','Organize')+btn('removeUniverse','Delete folder',here,'danger');
 else if(inNoteFolder)actions=btn('new','New note','','main writer-labeled')+btn('manage','Organize')+btn('removeNoteFolder','Delete folder',here,'danger');
 else if(screen==='folder'&&node(here))actions+=btn('removeFolder','Move to Trash',here,'danger');
 let info='';
 if(p&&!inUniverse&&!inNoteFolder){
  const all=docs.filter(d=>project(d.node)?.id===p.id&&visible(d)),total=all.filter(d=>!resources.includes(d.type)).reduce((a,d)=>a+d.words,0);
  info='<p class="dim">'+esc(p.kind)+' · '+total.toLocaleString()+' words'+(p.kind==='Short story'?' · Target 3,000–7,000 words':'')+'</p>';
 }
 book.innerHTML=crumb()+'<section class="shelf"><header class="writer-list-head"><h1>'+esc(names[screen])+'</h1>'+actions+'</header>'+info+'<header class="filters"><input id="wfind" aria-label="Search" placeholder="Find by title, folder or text…" maxlength="200"><select id="wfilter" aria-label="Filter">'+options([['','All '+(screen==='projects'?'formats':'types')],...choices])+'</select>'+(scopes.length?'<select id="wscope" aria-label="Scope">'+options([['',screen==='projects'?'All collections':'All projects'],...scopes])+'</select>':'')+'</header><div id="wrows"></div></section>';
 if(screen==='folder')q('filter')?.remove();
 if(screen==='resources'){
  q('filter').innerHTML=options([['','All file types'],['pdf','PDF'],['image','Images'],['document','Documents'],['text','Text']]);
  q('filter').closest('header').insertAdjacentHTML('beforeend','<select id="wlibraryMode" aria-label="File collection">'+options([['','All files'],['favorite','Favorites'],['recent','Recent']])+'</select>');
  q('libraryMode').onchange=rows;
 }
 q('find').oninput=e=>{
  term=e.target.value.trim();hits.clear();rows();
  const ticket=++searchId;
  if(term)setTimeout(async()=>{if(ticket!==searchId||!root.isConnected)return;
   try{const r=await call('find',{query:term});if(ticket===searchId&&q('rows')){hits=new Set(r.ids);rows()}}catch(e){if(ticket===searchId)message(e)}
  },260)
 };if(q('filter'))q('filter').onchange=e=>{filter=e.target.value;rows()};if(q('scope'))q('scope').onchange=e=>{scope=e.target.value;rows()};rows()
 }
 function projectContents(id){
  const folders=ordered(nodes.filter(n=>n.parent===id&&!(id===here&&/^outline$/i.test(n.name))),true);
  const documents=ordered(docs.filter(d=>d.node===id&&visible(d)));
  const outline=documents.find(d=>d.outline);
  let html=id===here?(outline?docRow(outline):row('outline','Outline','Project outline',id)):'';
  for(const folder of folders){
   html+='<details class="writer-project-folder" open><summary data-project-folder="'+esc(folder.id)+'">'+esc(folder.name)+'</summary>'+
    projectContents(folder.id)+'</details>';
  }
  return html+documents.filter(d=>d!==outline||id!==here).map(docRow).join('');
 }
 function projectRow(p){
  return row('folder',p.name,[p.meta.collection,p.kind,docs.filter(d=>project(d.node)?.id===p.id&&visible(d)).length+' documents'].filter(Boolean).join(' · '),p.id)
 }
 function rows(){
 const currentProject=project(here);
 if(screen==='folder'&&isUniverse(currentProject)){
  q('rows').innerHTML=ordered(projectNodes().filter(n=>universeOf(n)?.id===here&&!n.meta.paused&&match(n.name)),true).map(projectRow).join('')||empty;
  markReorderRows(q('rows'),'.witem');
  return;
 }
 const noteFolder=screen==='folder'&&isNoteFolder(currentProject);
 if(screen==='folder'&&!noteFolder&&here===currentProject?.id&&!term&&!filter){
  q('rows').innerHTML=projectContents(here);
  markReorderRows(q('rows'),'.witem, [data-project-folder]');
  return;
 }
 let html='';
 if(screen==='trash')for(const x of binFolders.filter(x=>match(x.name)&&!filter)){
 html+='<div class="trashline"><div><b>'+esc(x.name)+'</b><small>'+esc(x.kind)+' · '+x.folders+' folders · '+x.documents+' documents</small></div>'+btn('restoreFolder','Restore',x.id)+btn('eraseFolder','Delete forever',x.id,'danger')+'</div>'
 }
 if(screen==='archive'){
  for(const p of ordered(projectNodes().filter(n=>n.meta.paused&&match(n.name)),true))if(!filter||filter==='Paused')html+=row('unpause',p.name,'Paused · Restore project',p.id);
 }
 if(screen==='projects'){
  if(!filter&&!scope)for(const u of universes().filter(u=>match(u.name)))html+=row('folder',u.name,'Folder · '+projectNodes().filter(n=>universeOf(n)===u&&!n.meta.paused).length+' projects',u.id);
  let lastKind;
  // A search also finds projects that live inside a folder.
  for(const p of ordered(projectNodes().filter(n=>match(n.name+' '+(n.meta.collection||''))&&(term||!universeOf(n))),true).sort((a,b)=>formats.indexOf(a.kind)-formats.indexOf(b.kind))){
   if(p.meta.paused||filter&&filter!==p.kind||scope&&p.meta.collection!==scope)continue;
   if(lastKind!==p.kind){html+='<h2 style="font-size:1.125rem">'+esc(projectCategories[p.kind]||p.kind)+'</h2>';lastKind=p.kind}
   html+=projectRow(p)
  }
 }
 if(screen==='notes'&&!filter)for(const f of noteFolders().filter(f=>match(f.name)))html+=row('folder',f.name,'Folder · '+docs.filter(d=>d.node===f.id&&visible(d)).length+(docs.filter(d=>d.node===f.id&&visible(d)).length===1?' note':' notes'),f.id);
 if(screen==='folder'&&!noteFolder&&!filter){
  if(here===currentProject?.id&&!docs.some(d=>d.node===here&&d.outline))html+=row('outline','Outline','Project outline',here);
  html+='<h2>Folders</h2>';
  for(const n of ordered(nodes.filter(n=>n.parent===here&&match(n.name)&&!(n.parent===project(n.id)?.id&&/^outline$/i.test(n.name))),true)){
   const inside=docs.filter(d=>visible(d)&&path(d.node).some(f=>f.id===n.id));
   const words=inside.reduce((a,d)=>a+d.words,0),goal=inside.reduce((a,d)=>a+d.goal,0);
   html+=row('folder','▸ '+n.name,inside.length+' documents · '+words+' words'+(goal?' · '+Math.round(100*words/goal)+'% of goal':''),n.id)
  }
 }
 const collection=screen==='resources'?q('libraryMode')?.value:'';
 const listing=ordered(docs);
 if(collection==='recent')listing.sort((a,b)=>(library[b.id]?.recent||0)-(library[a.id]?.recent||0));
 for(const d of listing){
  if(!match(label(d)+' '+where(d.node)+' '+(library[d.id]?.tags||[]).join(' '))&&!hits.has(d.id))continue;
  if(screen==='trash'){
   if(d.deleted&&(!filter||d.type===filter))html+='<div class="trashline"><div><b>'+esc(label(d))+'</b><small>'+esc(d.type+' · '+where(d.node))+'</small></div>'+btn('recover','Restore',d.id)+btn('purge','Delete forever',d.id,'danger')+'</div>';
   continue
  }
  if(d.deleted)continue;
  if(screen==='archive'){
   if(project(d.node)?.meta.paused||d.status==='Active'||filter&&d.status!==filter)continue;
   html+='<div class="trashline"><div><b>'+esc(label(d))+'</b><small>'+esc(d.type+' · '+where(d.node))+'</small></div>'+btn('edit','Open',d.id)+btn('activate','Restore',d.id)+'</div>';
   continue
  }
  else{
   if(!visible(d)||screen!=='resources'&&filter&&filter!==d.type)continue;
   if(screen==='projects'||screen==='notes'&&(d.node&&!(term&&inQuickNotes(d))||d.imported||d.attachment))continue;
   if(screen==='resources'){
    const ext=(d.attachment||d.title||'').split('.').pop().toLowerCase();
    const type=ext==='pdf'?'pdf':/^(png|jpe?g|gif|webp)$/.test(ext)?'image':/^(txt|md)$/.test(ext)?'text':'document';
    if(!isImported(d)||filter&&filter!==type||collection==='favorite'&&!library[d.id]?.favorite||
      collection==='recent'&&!library[d.id]?.recent)continue;
    if(scope&&project(d.node)?.id!==scope&&!fileProjects.some(link=>link.file===d.id&&link.project===scope)&&!fileLinks.some(link=>link.file===d.id&&docs.some(owner=>owner.id===link.owner&&visible(owner)&&project(owner.node)?.id===scope)))continue;
   }
   if(screen==='folder'&&d.node!==here)continue;
  }
  if(screen==='resources'){
   html+='<div style="display:flex;align-items:center;gap:8px"><input type="checkbox" data-file-pick="'+esc(d.id)+'" aria-label="Select '+esc(label(d))+'" '+(selectedFiles.has(d.id)?'checked':'')+'><div style="flex:1;min-width:0">'+docRow(d)+'</div></div>';
  }else html+=docRow(d)
 }
 q('rows').innerHTML=html||(term||filter||scope?'<p class="dim writer-empty">No matching items.</p>':empty); 
 if(screen==='resources')q('rows').onchange=e=>{
  const id=e.target.dataset.filePick;
  if(id){if(e.target.checked)selectedFiles.add(id);else selectedFiles.delete(id)}
 };
 markReorderRows(q('rows'),'.witem');
 }
 // What a row stands for when it is dragged; folders that only group things stay put.
 function dragKind(id){
  const n=node(id);
  if(!n)return docs.some(d=>d.id===id&&!d.outline)?'doc':'';
  return isUniverse(n)||isNoteFolder(n)?'':n.parent?'folder':'project';
 }
 function markReorderRows(container,selector){
  for(const row of container.querySelectorAll(selector)){
   const action=row.querySelector('[data-wact="folder"],[data-wact="edit"]');
   const headingId=row.dataset.projectFolder;
   if(!action&&!headingId)continue;
   const id=headingId||action.dataset.wid;
   if(!dragKind(id))continue;
   const folder=!!headingId||action.dataset.wact==='folder';
   const parent=folder?node(id)?.parent:docs.find(doc=>doc.id===id)?.node;
   row.draggable=true;
   row.dataset.dragId=id;
   row.style.cursor='grab';
   const quickNote=!folder&&(screen==='notes'&&!parent||isNoteFolder(node(parent)));
   if(!quickNote&&(!parent||!path(parent).some(n=>/^(manuscripts?|script|acts|characters)$/i.test(n.name))))continue;
   row.dataset.dragParent=parent||'';
   row.dataset.dragGroup=folder?'folders':'documents';
  }
 }
 // The call that drops an item into the folder or section under the pointer, if that is allowed.
 function moveCall(id,action,target){
  const kind=dragKind(id),to=node(target),n=node(id),doc=docs.find(d=>d.id===id);
  if(kind==='project'){
   if(action==='projects')return universeOf(n)?['projectMeta',{node:id,universe:''}]:null;
   return action==='folder'&&isUniverse(to)&&universeOf(n)!==to?['projectMeta',{node:id,universe:target}]:null;
  }
  if(kind==='folder')return action==='folder'&&to&&!isUniverse(to)&&!isNoteFolder(to)&&target!==n.parent&&!path(target).some(x=>x.id===id)?['relocate',{id,node:target}]:null;
  if(kind!=='doc')return null;
  if(action==='notes')return doc.node?['move',{id,rev:doc.rev,node:''}]:null;
  return action==='folder'&&to&&!isUniverse(to)&&target!==doc.node&&!project(target).meta.paused?['move',{id,rev:doc.rev,node:target}]:null;
 }
 function form(heading,inner,ok,fn,permanent,permanentInner=inner){
 dialog.innerHTML='<form><header><h2>'+esc(heading)+'</h2>'+btn('cancel','×')+'</header>'+inner+'<small id="werror" role="alert"></small><footer>'+btn('cancel','Cancel')+(permanent?btn('deleteChoice','Delete forever','','danger'):'')+'<button class="main action-icon" type="submit" title="'+esc(ok)+'" aria-label="'+esc(ok)+'">'+iconSvg('check')+'</button></footer></form>';
 dialog.querySelector('form').onsubmit=e=>{e.preventDefault();run(async()=>{if(!await save()){q('error').textContent='Save failed. Close this window and export your text.';return}const next=await fn();dialog.close();if(next)await go(...next)})};
 if(permanent)dialog.querySelector('[data-wact="deleteChoice"]').onclick=()=>{
  dialog.close();
  form('Delete forever?',permanentInner+'<p>This cannot be undone.</p>','Delete forever',permanent);
 };
 dialog.showModal();
 }
 const nameBox=(v='')=>'<label>Name<input id="wname" required maxlength="80" value="'+esc(v)+'" autofocus></label>';
 const coll=(v='')=>'<label>Collection / subfolder<input id="wcollection" maxlength="240" value="'+esc(v)+'" list="wpaths" placeholder="Winter cycle / Volume 1"></label><datalist id="wpaths">'+options([...new Set(nodes.map(n=>n.meta.collection).filter(Boolean))])+'</datalist>';
 function wizard(){
 form('New project',nameBox()+'<label>Format<select id="wkind">'+options(formats)+'</select></label>'+universeField(isUniverse(node(here))?here:'')+coll()+'<label>Starting structure<select id="wstarter"><option value="yes">Guided</option><option value="no">Resource folders only</option></select></label><label id="wgroupBox">Organize by<select id="wgroup">'+options(['Chapters','Parts','Acts'])+'</select></label><p id="wpreview"></p>','Create project',async()=>{
 const r=await call('project',{guided:true,name:q('name').value,collection:q('collection').value,kind:q('kind').value,group:q('group').value,starter:q('starter').value==='yes',universe:q('universe')?.value||''});return ['folder',r.node]});
 const preview=()=>{const k=q('kind').value,starter=q('starter').value==='yes';q('groupBox').hidden=k!=='Novel'||!starter;
 q('preview').textContent=(starter?({Novel:'Manuscript · '+q('group').value+' · Outline','Short story':'Draft · Version 1 · Revision · Intentions',Play:'Acts · Act 1 · Outline',Screenplay:'Script · Acts · Act 1 · Visual notes',Blank:''})[k]:'')+'\nCharacters · Locations · World & Lore · Notes & Documents'};
 for(const id of ['kind','group','starter'])q(id).onchange=preview;preview()
 }
 const destinations=(exclude='',quick=false)=>options([...(quick?[['','Quick Notes']]:[]),...nodes.filter(n=>!isUniverse(n)&&(quick||!isNoteFolder(n))&&!project(n.id)?.meta.paused&&(!exclude||!path(n.id).some(x=>x.id===exclude))).map(n=>[n.id,where(n.id)]).sort((a,b)=>a[1].localeCompare(b[1]))],here);
 function reorderDialog(){
  const groups=[['folders',ordered(nodes.filter(n=>(n.parent||'')===here),true)]];
  if(here)groups.push(['documents',ordered(docs.filter(d=>d.node===here&&!d.deleted))]);
  const lists=Object.fromEntries(groups.map(([k,x])=>[k,x.map(y=>y.id)]));
  const names=new Map([...nodes.map(n=>[n.id,n.name]),...docs.map(d=>[d.id,label(d)])]);
  form('Reorder folder contents','<div id="worderlist"></div>','Save order',async()=>{
   for(const [group,ids] of Object.entries(lists))await call('reorder',{node:here,group,ids});
   return here?['folder',here]:['projects']
  });
  const host=q('orderlist');
  function draw(){
   host.innerHTML=Object.entries(lists).map(([group,ids])=>'<h3>'+group+'</h3>'+ids.map((id,i)=>'<div class="order-row"><span>'+esc(names.get(id))+'</span><button type="button" data-ord="'+group+':'+i+':-1" '+(!i?'disabled':'')+' class="action-icon" title="Move up" aria-label="Move up">'+iconSvg('up')+'</button><button type="button" data-ord="'+group+':'+i+':1" '+(i===ids.length-1?'disabled':'')+' class="action-icon" title="Move down" aria-label="Move down">'+iconSvg('down')+'</button></div>').join('')).join('')
  }
  host.onclick=e=>{const b=e.target.closest('[data-ord]');if(!b)return;const [g,i,delta]=b.dataset.ord.split(':');const a=lists[g],j=+i+(+delta);if(j<0||j>=a.length)return;[a[+i],a[j]]=[a[j],a[+i]];draw()};draw()
 }
 function importDialog(){
  const external=screen==='resources';
  const targets=nodes.filter(n=>n.parent&&['notes & documents','notes','sources'].includes(n.name.toLowerCase()));
  form('Import files',(external?'<label>Destination<select id="wimportdest">'+options([['','World & Files'],...targets.map(n=>[n.id,where(n.id)])],scope?targets.find(n=>n.parent===scope&&n.name.toLowerCase()==='notes & documents')?.id:'')+'</select></label>':'')+'<label>Files<input id="wimport" type="file" multiple accept=".txt,.md,.png,.jpg,.jpeg,.webp,.gif,.pdf,.doc,.docx,.odt"></label><small>UTF-8 text, Markdown, images, PDF, Word (DOC or DOCX) or ODT. Up to 8 MB per file.</small>','Import',async()=>{
   const files=[...q('import').files];if(!files.length)throw Error('Choose a file.');
   if(files.some(f=>f.size>8*1024*1024||! /\.(txt|md|png|jpe?g|webp|gif|pdf|docx?|odt)$/i.test(f.name)))throw Error('Check file formats and sizes.');
   let done=0;
   try{for(const f of files){
    const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=reject;reader.readAsDataURL(f)});
    await call('importFile',{node:external?q('importdest').value:here,name:f.name,mime:f.type,data,checkDuplicate:true}).then(async result=>{
     if(result.duplicate&&await confirmAction('File already in World & Files','Import a separate copy of '+f.name+'?')){
      await call('importFile',{node:external?q('importdest').value:here,name:f.name,mime:f.type,data});
     }
    });done++;q('error').textContent=done+' / '+files.length+' imported';
   }}catch(e){await refresh();throw Error(done+' imported. '+e.message+' Remove completed files from your selection before retrying.')}
   return external?['resources']:['folder',here]
  })
 }
 async function assetBlob(id){
  const r=await call('asset',{id});const bytes=Uint8Array.from(atob(r.data),c=>c.charCodeAt(0));
  return {blob:new Blob([bytes],{type:r.mime}),name:r.name,mime:r.mime}
 }
 async function openAsset(id){
  try{
   const r=await assetBlob(id),url=URL.createObjectURL(r.blob);
   if(r.mime.startsWith('image/')){
    side('Attachment','<img class="asset-preview" alt="Imported image"><button type="button" id="wdownload">Download original</button>');
    q('side').querySelector('img').src=url;
    q('download').onclick=()=>downloadAsset(url,r.name);
    const observer=new MutationObserver(()=>{if(!q('side')?.contains(observer.host)){URL.revokeObjectURL(url);observer.disconnect()}});
    observer.host=q('side').querySelector('img');observer.observe(q('side'),{childList:true});
   }else{downloadAsset(url,r.name);setTimeout(()=>URL.revokeObjectURL(url),5000)}
  }catch(e){message(e)}
 }
 function downloadAsset(url,name){const a=document.createElement('a');a.href=url;a.download=name;a.click()}
 function organize(){
 const n=node(here);
 if(isUniverse(n)||isNoteFolder(n))return form('Organize folder',nameBox(n.name),'Save',async()=>{
  if(n.name!==q('name').value)await call('rename',{node:here,name:q('name').value});
  return ['folder',here]});
 if(n.parent){
 form('Organize folder',nameBox(n.name)+'<label>Move to<select id="wdest">'+destinations(here)+'</select></label><small>Moves the entire folder, including its documents and files.</small>','Save',async()=>{
 const dest=q('dest').value;
 if(n.name!==q('name').value&&dest!==n.parent)throw Error('Rename and move in separate steps.');
 if(n.name!==q('name').value)await call('rename',{node:here,name:q('name').value});
 if(dest!==n.parent)await call('relocate',{id:here,node:dest});
 return ['folder',here]});q('dest').value=n.parent
 }else form('Organize project',nameBox(n.name)+universeField(universeOf(n)?.id||'')+coll(n.meta.collection)+'<label><input id="wpause" type="checkbox"> Pause and move to Archives</label>','Save',async()=>{
 if(n.name!==q('name').value)await call('rename',{node:here,name:q('name').value});
 const paused=q('pause').checked;await call('projectMeta',{node:here,paused,collection:q('collection').value,...(q('universe')?{universe:q('universe').value}:{})});return paused?['archive']:['folder',here]})
 }
 function transfer(){
 form('Move, copy or convert','<label>Action<select id="wmethod">'+options(['Move','Copy'])+'</select></label><label>Destination<select id="wdest">'+destinations('',true)+'</select></label><label>Save as<select id="wtype">'+options(types,active.meta.type||'Text')+'</select></label><small>Move keeps revisions. Copy starts a separate history. Structured fields are retained.</small>','Confirm',async()=>{
 const r=await call(q('method').value.toLowerCase(),{id:active.note.id,rev:active.note.rev,node:q('dest').value,meta:{...active.meta,type:q('type').value,status:'Active'}});return ['edit',r.id]});
 q('dest').onchange=()=>{const cat=category(q('dest').value);if(cat)q('type').value=cat}
 }
 async function projectFolder(parent,name){
  const existing=nodes.find(folder=>folder.parent===parent&&folder.name.toLowerCase()===name.toLowerCase());
  return existing?.id||(await call('folder',{node:parent,name})).node;
 }
 function addToProject(){
  const current=project(here),names=path(here).map(n=>n.name.toLowerCase());
  if(!current)return;
  const play=current.kind==='Play',screenplay=current.kind==='Screenplay';
  const destinations={Text:'Notes & Documents',Character:'Characters',Location:'Locations',Lore:'World & Lore'};
  const choices=[];
  const hasActs=play||screenplay;
  if(hasActs)choices.push(['Act','Act']);
  if(current.kind==='Novel')choices.push(['Chapter','Chapter']);
  choices.push(['Scene','Scene'],['Character','Character'],['Location','Location'],
   ['Lore','Lore'],['Text','Note'],['Folder','Folder']);
  const manuscript=nodes.find(n=>n.parent===current.id&&/^manuscripts?$/i.test(n.name));
  const script=screenplay?nodes.find(n=>n.parent===current.id&&n.name.toLowerCase()==='script'):null;
  const actsParent=screenplay?script?.id:current.id;
  const sections=hasActs?nodes.find(n=>n.parent===actsParent&&n.name.toLowerCase()==='acts'):manuscript;
  const ensureActs=async()=>projectFolder(screenplay?await projectFolder(current.id,'Script'):current.id,'Acts');
  const sceneFolders=sections?ordered(nodes.filter(n=>n.parent===sections.id),true):[];
  const currentSection=path(here).find(n=>sceneFolders.some(folder=>folder.id===n.id));
  const preferred=names.includes('characters')?'Character':names.includes('locations')?'Location':
   names.includes('world & lore')?'Lore':names.some(n=>/^(manuscripts?|script|acts)$/.test(n))?'Scene':'Text';
  form('Add to '+current.name,'<label>Type<select id="wtype">'+options(choices,preferred)+'</select></label>'+
   nameBox()+'<label id="wsceneChoice" hidden>'+ (hasActs?'Act':'Section')+
   '<select id="wsceneDest">'+options([['',hasActs?'Act 1':'Manuscript'],...sceneFolders.map(n=>[n.id,n.name])],currentSection?.id||'')+
   '</select></label><small id="waddDestination"></small>','Create',async()=>{
   const type=q('type').value,title=q('name').value.trim();
   if(['Act','Chapter','Folder'].includes(type)){
    if(!title)throw Error('Enter a name.');
    const parent=type==='Folder'?here:type==='Act'?await ensureActs():
     manuscript?.id||await projectFolder(current.id,'Manuscript');
    return ['folder',(await call('folder',{node:parent,name:title})).node];
   }
   let destination;
   if(type!=='Scene')destination=await projectFolder(current.id,destinations[type]);
   else if(q('sceneDest').value)destination=q('sceneDest').value;
   else if(hasActs)destination=await projectFolder(await ensureActs(),'Act 1');
   else destination=manuscript?.id||await projectFolder(current.id,'Manuscript');
   const created=await call('new',{node:destination,title,meta:{type}});
   return ['edit',created.note.id];
  });
  const updateDestination=()=>{
   const type=q('type').value;
   q('sceneChoice').hidden=type!=='Scene'||(!hasActs&&!sceneFolders.length);
   q('name').required=['Act','Chapter','Folder'].includes(type);
   q('addDestination').textContent=destinations[type]||({Act:screenplay?'Script / Acts':'Acts',Chapter:'Manuscript',Folder:where(here),
    Scene:(screenplay?'Script / Acts / ':'')+(q('sceneDest').selectedOptions[0]?.text||(hasActs?'Act 1':'Manuscript'))})[type];
  };
  q('type').onchange=q('sceneDest').onchange=updateDestination;
  updateDestination();
 }
 function newDoc(file=false){
 const names=path(here).map(n=>n.name.toLowerCase());
 const type=names.includes('characters')?'Character':names.includes('locations')?'Location':names.includes('world & lore')?'Lore':names.some(n=>/^(manuscripts?|script|acts)$/.test(n))?'Scene':'Text';
 const world=type==='Lore'&&!file;
 form(world?'Add to World & Lore':'New '+type,nameBox()+(world?'<label>Type<select id="wtype">'+options([['Lore','Lore'],['Reference','Note']])+'</select></label>':'')+
 '<label>Word goal (optional)<input type="number" id="wgoal" min="0" max="10000000"></label>','Create',async()=>{
 const selected=world?q('type').value:type;
 const destination=['Text','Reference'].includes(selected)&&project(here)?await projectFolder(project(here).id,'Notes & Documents'):here;
 const r=await call('new',{node:destination,title:q('name').value,meta:{type:selected,goal:Number(q('goal').value)}});return ['edit',r.note.id]});
 q('name').maxLength=160;
 }
 function segments(t,g){let n=0;for(const x of new Intl.Segmenter(undefined,{granularity:g}).segment(t))if(g==='grapheme'||x.isWordLike)n++;return n}
 function inNotesAndDocuments(id){
  return path(id).slice(1).some(folder=>folder.name.toLowerCase()==='notes & documents');
 }
 function counts(){
 if(inNotesAndDocuments(here)&&(active.meta.type||'Text')==='Text')return;
 const b=q('b'),t=b.value,sel=t.slice(b.selectionStart,b.selectionEnd);
 const words=segments(t,'word'),goal=active.meta.goal;
 const chars=x=>segments(q('spaces').checked?x:x.replace(/\s/gu,''),'grapheme');
 q('c').textContent=(active.meta.type==='Character'?'Notes · ':'')+words.toLocaleString()+(goal?' / '+goal:'')+' words · '+chars(t).toLocaleString()+' characters · '+Math.ceil(words/220)+' min'+(sel?'    /    Selected · '+segments(sel,'word')+' words · '+chars(sel)+' characters':'')
 }
 function versions(){
  const history=q('historyButton');
  history.textContent='History'+(active.versions.length?' · '+active.versions.length:'');
 }
 async function versionHistory(){
  const documentId=active?.note.id;if(!documentId)return;
  side('Version history','<small>Loading history…</small>');
  const ticket=drawerId;
  try{
   const {revisions}=await call('history',{id:documentId});
   if(ticket!==drawerId||active?.note.id!==documentId)return;
   const panel=q('side');
   const list=document.createElement('div'),preview=document.createElement('section');
   list.style.cssText='display:grid;gap:6px;max-height:34vh;overflow:auto';
   preview.style.cssText='display:grid;gap:8px;min-height:0';
   panel.querySelector('small')?.remove();
   panel.append(list,preview);
   if(!revisions.length){list.textContent='No saved versions yet.';return}
   const selected=new Set();
   const toolbar=document.createElement('div'),selectAll=document.createElement('input');
   const allLabel=document.createElement('label'),remove=document.createElement('button');
   toolbar.style.cssText='display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap';
   selectAll.type='checkbox';selectAll.setAttribute('aria-label','Select all versions');
   allLabel.append(selectAll,document.createTextNode(' Select all versions'));
   remove.type='button';remove.className='danger';
   toolbar.append(allLabel,remove);panel.insertBefore(toolbar,list);
   function updateSelection(){
    selectAll.checked=selected.size===revisions.length;
    selectAll.indeterminate=selected.size>0&&!selectAll.checked;
    remove.disabled=!selected.size;remove.textContent='Delete selected'+(selected.size?' · '+selected.size:'');
   }
   selectAll.onchange=()=>{
    selected.clear();
    if(selectAll.checked)for(const version of revisions)selected.add(version.rev);
    draw();
   };
   remove.onclick=()=>{
    const targets=[...selected];if(!targets.length)return;
    form('Delete '+targets.length+' saved '+(targets.length===1?'version':'versions')+'?',
     '<p>This permanently deletes the selected versions. The current document stays available.</p>',
     'Delete forever',async()=>{
      const result=await call('deleteRevision',{id:documentId,targets,confirm:true});
      if(active?.note.id===documentId){
       active.versions=result.versions;versions();await versionHistory();
      }
     });
   };
   const date=new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'});
   let chosen=0,all=false,previewRequest=0;
   async function show(version){
    chosen=version.rev;draw();
    const request=++previewRequest;
    preview.textContent='Loading preview…';
    try{
     const snapshot=await call('revision',{id:documentId,target:version.rev});
     if(request!==previewRequest||ticket!==drawerId||!preview.isConnected)return;
     preview.innerHTML='<h2>Version '+version.rev+' · Preview</h2><strong>'+esc(snapshot.title||'Untitled')+
      '</strong><pre style="white-space:pre-wrap;overflow-wrap:anywhere;max-height:28vh;overflow:auto;margin:0">'+esc(snapshot.body||'')+
      '</pre>'+btn('restore','Restore this version',String(version.rev))+btn('deleteRevision','Delete version',String(version.rev),'danger');
    }catch(error){if(request===previewRequest&&preview.isConnected)preview.textContent=error.message}
   }
   function draw(){
    list.replaceChildren();updateSelection();
    for(const version of (all?revisions:revisions.slice(0,5))){
     const item=document.createElement('button');item.type='button';
     item.style.cssText='display:grid;text-align:left;gap:3px;white-space:normal;overflow-wrap:anywhere';
     item.setAttribute('aria-pressed',String(chosen===version.rev));
     const when=version.time?date.format(new Date(version.time)):'';
     item.innerHTML='<strong>Version '+version.rev+'</strong>'+
      (when?'<small>'+esc(when)+'</small>':'')+'<small>'+esc(version.excerpt.trim()||version.title||'Empty document')+'</small>';
     const row=document.createElement('div'),check=document.createElement('input');
     row.style.cssText='display:grid;grid-template-columns:auto minmax(0,1fr);align-items:center;gap:8px';
     check.type='checkbox';check.checked=selected.has(version.rev);
     check.setAttribute('aria-label','Select version '+version.rev);
     check.onchange=()=>{if(check.checked)selected.add(version.rev);else selected.delete(version.rev);updateSelection()};
     item.onclick=()=>show(version);row.append(check,item);list.append(row);
    }
    if(revisions.length>5){
     const more=document.createElement('button');more.type='button';
     more.textContent=all?'Show recent versions':'Show '+(revisions.length-5)+' older versions';
     more.onclick=()=>{all=!all;draw()};list.append(more);
    }
   }
   draw();preview.textContent='Choose a version to preview it.';
  }catch(error){if(ticket===drawerId)q('side').querySelector('small').textContent=error.message}
 }
 function dirty(){pending=true;editId++;q('s').dataset.state='pending';q('s').textContent='Unsaved';clearTimeout(timer);timer=setTimeout(save,750);if(q('y'))q('y').disabled=true}
 async function save(checkpoint=false){
 clearTimeout(timer);
 if(saveJob){
  if(!checkpoint)return saveJob;
  if(!await saveJob)return false;
  return save(true);
 }
 if(!pending&&!checkpoint)return true;
 saveJob=(async()=>{try{while(pending||checkpoint){
 const rev=editId;q('s').dataset.state='pending';q('s').textContent='Saving…';
 const r=await call('save',{id:active.note.id,rev:active.note.rev,title:q('t').value,body:q('b').value,meta:active.meta,checkpoint:checkpoint===true});
 checkpoint=false;
 active.note=r.note;active.versions=r.versions;versions();reindex(r);window.noteChanged?.(r);
 pending=rev!==editId;if(!pending){q('s').dataset.state='saved';q('s').textContent='Saved · v'+active.note.rev}
 }return true}catch(e){q('s').dataset.state='error';q('s').textContent=e.message;message(e);return false}finally{saveJob=null}})();return saveJob
 }
 // Resolve wikilinks against the current catalog. Duplicate titles can be pinned to an ID.
 const norm=s=>String(s||'').trim().normalize('NFC').toLowerCase();
 const fold=s=>norm(s).normalize('NFD').replace(/\p{M}/gu,'');
 const usable=d=>!d.deleted&&d.title?.trim()&&!/[\[\]\r\n]/.test(d.title);
 function graph(){
  const titles=new Map(),ids=new Map(),incoming=new Map();
  for(const d of docs.filter(usable)){
   const k=norm(d.title);
   if(!titles.has(k))titles.set(k,[]);
   titles.get(k).push(d);ids.set(d.id,d)
  }
  function resolve(name,from){
   const key=norm(name),pin=key.match(/#([a-f0-9]{32})$/);
   if(pin&&ids.has(pin[1]))return ids.get(pin[1]);
   const list=titles.get(key)||[];
   if(list.length===1)return list[0];
   const local=list.filter(d=>project(d.node)?.id===project(from?.node)?.id);
   if(local.length===1)return local[0]
  }
  for(const d of docs)if(!d.deleted)for(const name of d.links||[]){
   const target=resolve(name,d);if(!target||target.id===d.id)continue;
   if(!incoming.has(target.id))incoming.set(target.id,new Set());
   incoming.get(target.id).add(d)
  }
  return {resolve,incoming,ids,titles}
 }
 let links=graph(),dismiss=()=>{},redraw=()=>{};
 function backlinkBox(id){
  const list=Array.from(links.incoming.get(id)||[]);
  return '<section class="wmentions" data-for="'+esc(id)+'"><strong>Mentioned in (Backlinks)</strong>'+
    (list.length?list.map(d=>btn('edit',label(d)+' · '+where(d.node),d.id)).join(''):'<small>No mentions yet</small>')+'</section>'
 }
 function reindex(r){
  const d=docs.find(x=>x.id===r.note.id);
  if(d)Object.assign(d,{title:r.note.title,links:r.links||[],rev:r.note.rev});
  links=graph();
  root.querySelectorAll('.wmentions').forEach(el=>{el.outerHTML=backlinkBox(el.dataset.for)});
  redraw()
 }
 const searchDialog=document.createElement('dialog');
 searchDialog.id='wsearch';searchDialog.setAttribute('aria-label','Writer search');
 searchDialog.innerHTML='<header><input aria-label="Search Writer" type="search" placeholder="Search projects, files and notes…" autocomplete="off"><button type="button" aria-label="Close search">×</button></header><div class="wresults"></div>';
 root.append(searchDialog);
 const query=searchDialog.querySelector('input'),results=searchDialog.querySelector('.wresults');
 searchDialog.querySelector('button').onclick=()=>searchDialog.close();
 searchDialog.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();searchDialog.close()}});
 dialog.addEventListener('close',()=>{if(queuedSearch&&!busy&&root.isConnected)search()});
 searchDialog.onclick=e=>{if(e.target===searchDialog)searchDialog.close()};
 function listPicker(el,items,choose){
  let selected=0;
  el.replaceChildren();
  if(!items.length)el.textContent='No matches';
  items.forEach((v,i)=>{
   const b=document.createElement('button');b.type='button';
   b.innerHTML='<span>'+esc(v.name)+'</span><small>'+esc(v.info)+'</small>';
   b.onmousedown=e=>e.preventDefault();b.onclick=()=>choose(v);
   b.classList.toggle('picked',!i);el.append(b)
  });
  el.scrollTop=0;
  return e=>{
   if(e.isComposing||!items.length)return;
   if(e.key==='Enter'){e.preventDefault();choose(items[selected]);return}
   if(!['ArrowDown','ArrowUp'].includes(e.key))return;
   e.preventDefault();el.children[selected].classList.remove('picked');
   selected=(selected+(e.key==='ArrowDown'?1:-1)+items.length)%items.length;
   el.children[selected].classList.add('picked');el.children[selected].scrollIntoView({block:'nearest'})
  }
 }
 const entry=d=>({id:d.id,name:label(d),info:d.type+' · '+where(d.node),action:'edit'});
 function matches(items,text){
  const k=fold(text);
  return items.filter(v=>fold(v.name+' '+v.info).includes(k)).sort((a,b)=>Number(fold(b.name).startsWith(k))-Number(fold(a.name).startsWith(k)))
 }
 let queuedSearch=false;
 function search(){
  if(!root.isConnected||searchDialog.open)return;
  if(busy||dialog.open){queuedSearch=true;return}
  queuedSearch=false;
  dismiss();query.value='';searchDialog.showModal();query.focus();
  const renderResults=()=>{
   const all=[...docs.filter(d=>!d.deleted).map(entry),...nodes.map(n=>({action:'folder',id:n.id,name:n.name,info:n.kind+' · '+where(n.parent||n.id)}))];
   query.onkeydown=listPicker(results,matches(all,query.value),v=>{
    if(busy)return;searchDialog.close();run(()=>go(v.action,v.id))
   })
  };
  query.oninput=renderResults;renderResults()
 }


 function wireEditor(){
  const b=q('b'),m=active.meta,editorDoc=docs.find(d=>d.id===active.note.id);
  const wrap=document.createElement('div'),mirror=document.createElement('div'),menu=document.createElement('div');
  wrap.className='wsource';mirror.className='wmirror';mirror.setAttribute('aria-hidden','true');
  menu.className='wresults wcomplete';menu.hidden=true;
  b.before(wrap);wrap.append(mirror,b,menu);
  if(resources.includes(m.type))wrap.insertAdjacentHTML('afterend',backlinkBox(active.note.id));
  const syncScroll=()=>{mirror.scrollTop=b.scrollTop;mirror.scrollLeft=b.scrollLeft};
  function size(){
   if(!b.isConnected)return;
   const css=getComputedStyle(b);
   for(const p of ['padding','font','letterSpacing','wordSpacing','tabSize','textAlign','direction'])mirror.style[p]=css[p];
   mirror.style.width=b.clientWidth+'px';mirror.style.height=b.clientHeight+'px';syncScroll()
  }
  const observer=new ResizeObserver(()=>{if(!b.isConnected)observer.disconnect();else size()});observer.observe(b);
  b.addEventListener('scroll',syncScroll);
  redraw=()=>{
   mirror.replaceChildren();let last=0;
   const source=b.value;
   for(const hit of source.matchAll(/\[\[([^\[\]\r\n]{1,256})\]\]/g)){
    mirror.append(source.slice(last,hit.index));
    const mark=document.createElement('span');mark.textContent=hit[0];
    const dest=links.resolve(hit[1],editorDoc);
    if(dest)mark.dataset.link=dest.id;
    mirror.append(mark);last=hit.index+hit[0].length
   }
   wrap.classList.toggle('hasLinks',!!last);
   if(last)mirror.append(source.slice(last)+(source.endsWith('\n')?'\u200b':''));
   size()
  };
  dismiss=()=>{menu.hidden=true;menu.replaceChildren()};
  let control;
  function suggest(){
   dismiss();const end=b.selectionStart;
   if(end!==b.selectionEnd)return;
   const windowStart=Math.max(0,end-258),partial=b.value.slice(windowStart,end);
   const offset=partial.lastIndexOf('[[');if(offset<0)return;
   const start=windowStart+offset;
   if(start<0||end-start>258||end<start+2)return;
   const word=b.value.slice(start+2,end);
   if(/[\[\]\n\r]/.test(word))return;
   const candidates=docs.filter(d=>usable(d)&&d.id!==active.note.id);
   candidates.sort((a,c)=>Number(project(c.node)?.id===project(here)?.id)-Number(project(a.node)?.id===project(here)?.id));
   menu.hidden=false;
   control=listPicker(menu,matches(candidates.map(entry),word).slice(0,40),v=>{
    const ref=v.name.trim()+((links.titles.get(norm(v.name))?.length||0)>1?'#'+v.id:'');
    const stop=b.value.startsWith(']]',end)?end+2:end;
    if(b.value.length+ref.length+4-(stop-start)>b.maxLength){toast('Document too long.');return}
    b.setRangeText('[['+ref+']]',start,stop,'end');b.focus();b.dispatchEvent(new Event('input',{bubbles:true}))
   })
  }
  b.addEventListener('input',e=>{redraw();if(!e.isComposing)suggest()});
  b.addEventListener('blur',dismiss);
  b.addEventListener('keydown',e=>{
   if(!menu.hidden){
    if(e.key==='Escape'){dismiss();e.preventDefault();return}
    if(['ArrowLeft','ArrowRight','Home','End','Tab'].includes(e.key))dismiss();
    else control(e)
   }
  });
  b.addEventListener('click',e=>{
   dismiss();if(b.selectionStart!==b.selectionEnd)return;
   for(const span of mirror.querySelectorAll('span')){
    if(!Array.from(span.getClientRects()).some(r=>e.clientX>=r.left&&e.clientX<=r.right&&e.clientY>=r.top&&e.clientY<=r.bottom))continue;
    if(span.dataset.link)references(span.dataset.link);else toast('No unique match. Type [[ to select a file.');
    break
   }
  });
  const grip=document.createElement('div'),sidePanel=q('side'),desk=sidePanel.parentElement;
  grip.className='wgrip';grip.tabIndex=0;grip.setAttribute('role','separator');grip.setAttribute('aria-label','Resize panel');grip.setAttribute('aria-orientation','vertical');
  sidePanel.before(grip);
  function width(px){
   const w=Math.min(desk.clientWidth*.6,Math.max(230,px));
   sidePanel.style.setProperty('--split',w+'px');grip.setAttribute('aria-valuenow',Math.round(100*w/desk.clientWidth))
  }
  grip.onpointerdown=e=>{grip.setPointerCapture(e.pointerId);e.preventDefault()};
  grip.onpointermove=e=>{if(grip.hasPointerCapture(e.pointerId))width(desk.getBoundingClientRect().right-e.clientX)};
  grip.onkeydown=e=>{if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();width(sidePanel.offsetWidth+(e.key==='ArrowLeft'?20:-20))}};
  q('format').onchange=async e=>{
   const ext=e.target.value;if(!ext)return;
   if(['docx','pdf','odt','html'].includes(ext)){
    e.target.value='';
    try{await exportDocument(ext,b.value)}catch(error){toast(error.message)}
    return;
   }
   const a=document.createElement('a');
   const raw=ext==='md'?b.value:exportText();
   a.href=URL.createObjectURL(new Blob([raw],{type:(ext==='md'?'text/markdown':'text/plain')+';charset=utf-8'}));
   a.download=(q('t').value.trim()||'Note').replace(/[\\/:*?"<>|]/g,'_')+'.'+ext;
   a.click();e.target.value='';setTimeout(()=>URL.revokeObjectURL(a.href),3000)
  };
  redraw()
 }
 function importedFileEditor(){
  const {note,meta}=active;
  book.innerHTML=crumb()+'<section class="desk"><article><header>'+btn('writerBack','← Back')+
   '<h1>'+esc(label(note))+'</h1><small class="writer-readonly">Read only</small>'+btn('delete','Delete','','danger')+'</header>'+
   '<div id="wfileActions"></div><div id="wfilePreview"></div></article></section>';
  showFileLibrary(note.id,q('fileActions'),q('filePreview'));
 }
 function showFileLibrary(id,actions,preview,owner='',selection=''){
  const file=docs.find(d=>d.id===id);
  if(!file)return;
  const favorite=library[id]?.favorite;
  const availableMarks=marks.filter(m=>m.file===id);
  const links=fileLinks.filter(l=>l.file===id);
  const controls=document.createElement('div'),media=document.createElement('div');
  actions.replaceChildren();
  preview.replaceChildren(media);
  preview.style.cssText='display:flex;flex-direction:column;flex:1;min-height:320px';
  media.style.cssText='flex:1;min-height:320px;display:flex;flex-direction:column';
  controls.style.cssText='display:flex;align-items:center;gap:8px;flex-wrap:wrap';
  actions.append(controls);
  const button=(label,fn)=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=fn;controls.append(b);return b};
  const mutate=(op,payload,next=selection)=>run(async()=>{
   await call(op,{file:id,...payload});await refresh();
   if(actions.isConnected){if(owner)q('linkedFiles')?.dispatchEvent(new Event('writer-links-updated'));showFileLibrary(id,actions,preview,owner,next);}
  });
  button(favorite?'★ Favorite':'☆ Favorite',()=>mutate('fileLibrary',{favorite:!favorite}));
  button('Tags',()=>form('Edit tags','<label>Tags, separated by commas<input id="wfileTags" maxlength="800" value="'+esc((library[id]?.tags||[]).join(', '))+'"></label>','Save',async()=>{
   await call('fileLibrary',{file:id,tags:q('fileTags').value.split(',').map(t=>t.trim()).filter(Boolean)});await refresh();
   if(actions.isConnected)showFileLibrary(id,actions,preview,owner,selection);
  }));
  function selectBookmark(mark){
   showFileLibrary(id,actions,preview,owner,mark);
  }
  if(availableMarks.length){
   const select=document.createElement('select');select.setAttribute('aria-label','Bookmark');
   select.innerHTML=options([['','Original view'],...availableMarks.map(m=>[m.id,m.label])],selection);
   select.onchange=()=>selectBookmark(select.value);controls.append(select);
  }
  if(owner){
   const linked=links.some(l=>l.owner===owner&&l.mark===selection);
   button(linked?'Unlink reference':'Link reference',()=>mutate('fileLink',{owner,mark:selection,remove:linked}));
  }else{
   const related=[...new Set(links.map(l=>l.owner))].map(id=>docs.find(d=>d.id===id)).filter(d=>d&&visible(d));
   if(related.length){
    const select=document.createElement('select');select.setAttribute('aria-label','Referenced by');
    select.innerHTML=options([['','Referenced by'],...related.map(d=>[d.id,label(d)+' · '+where(d.node)])]);
    select.onchange=()=>{if(select.value)run(()=>go('edit',select.value))};controls.append(select);
   }
  }
  // Recording a recent file is independent of the current editor state.
  call('fileLibrary',{file:id,recent:true}).catch(()=>{});
  const valid=()=>controls.isConnected;
  const selected=availableMarks.find(m=>m.id===selection)?.view||{};
  Promise.all([call('get',{id}),file.attachment?assetBlob(id):null]).then(([documentData,asset])=>{
   if(!valid())return;
   if(documentData.note.body){
    const text=document.createElement('pre');text.style.whiteSpace='pre-wrap';
    text.textContent=documentData.note.body;media.append(text);
   }
   if(!asset)return;
   const url=URL.createObjectURL(asset.blob);
   const download=document.createElement('a');download.href=url;download.download=asset.name;download.textContent='Download original';controls.append(download);
   let dispose=()=>{};
   function addBookmark(view,page){
    form('Add bookmark','<label>Name<input id="wmarkName" required maxlength="120"></label>'+
     (page?'<label>PDF page<input id="wmarkPage" type="number" min="1" max="100000" required value="'+(selected.page||1)+'"></label>':''),'Save',async()=>{
     const r=await call('fileMark',{file:id,label:q('markName').value,view:page?{page:Number(q('markPage').value)}:view});
     await refresh();
     if(valid())selectBookmark(r.id);
    });
   }
   if(asset.mime.startsWith('image/')){
    const viewer=imageViewer(media,actions,asset,url,selected,!owner);dispose=viewer.dispose;
    button('Bookmark image view',()=>addBookmark(viewer.view(),false));
   }else if(asset.mime==='application/pdf'){
    const reader=document.createElement('iframe');reader.title='PDF reader — '+asset.name;
    reader.style.cssText='flex:1;min-height:320px;width:100%;border:0';
    reader.src=url+'#page='+(selected.page||1)+'&view=FitH';media.append(reader);
    button('Bookmark page',()=>addBookmark({},true));
    button('Full screen',()=>{media.requestFullscreen().catch(()=>toast('Full screen is unavailable.'))});
    if(!owner)preview.closest('.desk').classList.add('pdf-desk');
   }
   const observer=new MutationObserver(()=>{
    if(!valid()){dispose();URL.revokeObjectURL(url);observer.disconnect()}
   });
   observer.observe(book,{childList:true,subtree:true});
  }).catch(error=>{if(valid())media.textContent=error.message});
 }
 function organizeFiles(){
  const files=[...selectedFiles].filter(id=>docs.some(d=>d.id===id&&isImported(d)&&visible(d)));
  if(!files.length)return toast('Select files to organize.');
  const projects=ordered(projectNodes().filter(n=>!n.meta.paused),true);
  form('Organize '+files.length+' files','<label>Add to project<select id="wbatchProject">'+options([['','Keep current projects'],...projects.map(p=>[p.id,p.name])])+'</select></label>'+
   '<label>Add tags, separated by commas<input id="wbatchTags" maxlength="800"></label>','Apply',async()=>{
   await call('fileBatch',{files,project:q('batchProject').value,tags:q('batchTags').value.split(',').map(t=>t.trim()).filter(Boolean)});
   selectedFiles.clear();await refresh();rows();
  });
 }
 function linkedFiles(){
  const owner=active?.note.id;if(!owner)return;
  const files=ordered(docs.filter(d=>isImported(d)&&visible(d)));
  let linked=fileLinks.filter(l=>l.owner===owner&&files.some(f=>f.id===l.file));
  side('References',
   '<label>Linked references<select id="wlinkedFiles">'+options([['','Choose a linked reference'],...linked.map((l,i)=>[String(i),label(files.find(f=>f.id===l.file))+(l.mark?' · '+(marks.find(m=>m.id===l.mark)?.label||'Bookmark'):'')])])+'</select></label>'+
   '<label>World &amp; Files<select id="wreferencePick">'+options([['','Choose a file'],...files.map(f=>[f.id,label(f)+' · '+where(f.node)])])+'</select></label>'+
   '<div id="wreferenceActions"></div><div id="wreferencePreview"></div>');
  const show=(id,mark)=>{if(id)showFileLibrary(id,q('referenceActions'),q('referencePreview'),owner,mark)};
  q('referencePick').onchange=e=>show(e.target.value,'');
  q('referencePreview').style.minHeight='320px';
  q('referencePreview').style.flex='1';
  q('linkedFiles').addEventListener('writer-links-updated',e=>{
   linked=fileLinks.filter(l=>l.owner===owner&&files.some(f=>f.id===l.file));
   e.target.innerHTML=options([['','Choose a linked reference'],...linked.map((l,i)=>[String(i),label(files.find(f=>f.id===l.file))+(l.mark?' · '+(marks.find(m=>m.id===l.mark)?.label||'Bookmark'):'')])]);
  });
  q('linkedFiles').onchange=e=>{if(e.target.value!==''){const link=linked[Number(e.target.value)];show(link.file,link.mark)}};
  if(linked.length){q('linkedFiles').value='0';show(linked[0].file,linked[0].mark)}
 }
 function editor(){
 const m=active.meta,k=m.type||'Text',n=active.note;
 if(m.imported||m.attachment)return importedFileEditor();
 book.innerHTML=crumb()+'<section class="desk"><article><header>'+btn('writerBack','← Back')+'<input aria-label="Title" id="wt" maxlength="160" placeholder="Untitled">'+btn('refs','Files')+btn('linkedFiles','References')+(['Location','Scene'].includes(k)?btn('details',k+' details'):'')+btn('tools','Document options')+'<button type="button" class="writer-ai" data-wact="assist" title="Edit with Vi" aria-label="Edit with Vi"><svg viewBox="0 0 36 36" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M3 5h8l10 19-4 8z M26 14h7L22 33h-8z M29 5h6l-3 6h-6z"/></svg><span>Edit with Vi</span></button></header><textarea id="wb" placeholder="Start writing…" aria-label="Document" maxlength="500000"></textarea><footer class="writer-counts"><small id="wc"></small><label><input id="wspaces" type="checkbox" checked> Spaces</label></footer><footer class="writer-actions"><small id="ws" role="status" data-state="saved">Saved · v'+n.rev+'</small>'+btn('copyDocument',k==='Character'?'Copy notes':'Copy')+btn('delete','Delete','','danger')+btn('save','Save','','writer-save writer-labeled')+'<select id="wformat" aria-label="Export"><option value="" disabled selected>Export ↓</option><option value="docx">Word (.docx)</option><option value="pdf">PDF</option><option value="odt">OpenDocument (.odt)</option><option value="html">HTML</option><option value="md">.md</option><option value="txt">.txt</option></select><button id="whistoryButton" data-wact="versionHistory">History</button></footer></article><aside id="wside" hidden></aside></section>';
 q('t').value=n.title;q('b').value=n.body;versions();
 if(['Note','Text'].includes(k)){const button=document.createElement('button');button.title='Open in Quick Note';button.setAttribute('aria-label',button.title);button.innerHTML=iconSvg('quickOpen');button.onclick=()=>window.openPocketDoc(n.id);button.className='quick-note-link';q('t').after(button);requestAnimationFrame(()=>{if(button.isConnected)button.previousElementSibling.style.setProperty('font-size',getComputedStyle(button.closest('article').querySelector('#wb')).fontSize,'important')})}
 if(k==='Text'&&inNotesAndDocuments(here))q('c').closest('footer').style.display='none';
 let frame;q('b').oninput=()=>{dirty();cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>{if(q('b'))counts()})};q('t').oninput=dirty;q('b').onselect=q('b').onclick=q('spaces').onchange=counts;counts();
 if(k==='Character'){
  q('b').closest('article').classList.add('sheetArticle');
  sheet()
 }else{if(fields[k].length)details();requestAnimationFrame(()=>q('b')?.focus())}
 wireEditor();
 if(m.attachment){const a=document.createElement('button');a.type='button';a.textContent='View / download '+m.attachment;a.dataset.wact='asset';a.dataset.wid=n.id;q('b').before(a)}
 if(active.note.id&&m.attachment)q('side').hidden=true;
 if(project(here))projectFormat()
 }
 async function exportDocument(format,body){
  const title=q('t').value.trim()||'Untitled';
  const filename=title.replace(/[\\/:*?"<>|]/g,'_');
  const character=active.meta.type==='Character';
  const paperback=project(here),key='vi.writer.format.'+paperback?.id;
  let cfg={align:'left',font:'serif',size:12};
  if(paperback)try{Object.assign(cfg,JSON.parse(localStorage.getItem(key)||'{}'))}catch{}
  const align=choice=>['left','right','center','justify'].includes(choice)?choice:'left';
  const fonts={serif:'Liberation Serif','system-ui':'Liberation Sans',monospace:'Liberation Mono'};
  const font=fonts[cfg.font]||fonts.serif;
  const screenplay=paperback?.kind==='Screenplay';
  const points=Number.isFinite(Number(cfg.size))?Math.max(9,Math.min(24,Math.round(Number(cfg.size)*.75))):12;
  const blocks=paragraphBlocks(character?exportText():body,character?'':active.meta.blockLayout);
  const paragraphs=[];
  for(const block of blocks){
   const lines=block.value.split('\n');
   if(block.style==='dialogue')paragraphs.push({text:lines.shift()||'',align:'center',kind:'cue'});
   paragraphs.push({text:lines.join('\n'),align:align(block.align||(block.style==='text'?cfg.align:'left')),
    kind:block.style==='dialogue'?(screenplay?'screenplay':'play'):'text'});
  }
  if(format==='docx'||format==='odt'){
   const data=await call('exportDocument',{format,title,font,points,paragraphs});
   const bytes=Uint8Array.from(atob(data.data),c=>c.charCodeAt(0));
   const url=URL.createObjectURL(new Blob([bytes],{type:data.mime}));
   downloadAsset(url,filename+'.'+format);setTimeout(()=>URL.revokeObjectURL(url),5000);return;
  }
  const styles='@page{size:A4;margin:20mm}body{max-width:175mm;margin:auto;padding:16px;color:#111;background:#fff;font:'+points+'pt/1.5 "'+font+'",serif}h1{font-size:1.55em;overflow-wrap:anywhere}p{white-space:pre-wrap;overflow-wrap:anywhere;margin:0 0 .85em}.cue{font-weight:bold;break-after:avoid;margin-bottom:.15em}.screenplay{max-width:38ch;margin-inline:auto}.play{max-width:54ch;margin-inline:auto}@media print{body{padding:0}}';
  const html='<!doctype html><html lang="fr"><meta charset="utf-8"><title>'+esc(title)+'</title><style>'+styles+'</style><body><h1>'+esc(title)+'</h1>'+
   paragraphs.map(p=>'<p class="'+p.kind+'" style="text-align:'+p.align+'">'+esc(p.text)+'</p>').join('')+'</body></html>';
  if(format==='html'){
   const url=URL.createObjectURL(new Blob([html],{type:'text/html;charset=utf-8'}));
   downloadAsset(url,filename+'.html');setTimeout(()=>URL.revokeObjectURL(url),5000);return;
  }
  const frame=document.createElement('iframe');frame.title='PDF print preview';
  frame.style.cssText='position:fixed;left:-10000px;top:0;width:800px;height:1100px;border:0';
  frame.onload=()=>{
   const preview=frame.contentWindow;
   if(!preview){frame.remove();toast('Print preview unavailable.');return}
   preview.addEventListener('afterprint',()=>frame.remove(),{once:true});
   try{preview.print()}catch{frame.remove();toast('Print preview unavailable.')}
  };
  frame.srcdoc=html;document.body.append(frame);
 }
 function paragraphFingerprint(text){
  let hash=2166136261;
  for(let i=0;i<text.length;i++)hash=Math.imul(hash^text.charCodeAt(i),16777619);
  return (hash>>>0).toString(36);
 }
 function paragraphBlocks(text,layout){
  let saved=[];
  try{const parsed=JSON.parse(layout||'[]');if(Array.isArray(parsed))saved=parsed}catch{}
  const alignments=['','left','center','right','justify'];
  const styles=['text','dialogue','narration'];
  const unpack=(value,separator,entry)=>({value,separator,
   align:alignments[entry?.[3]]||'',style:styles[entry?.[4]]||'text'});
  let offset=0;
  const exact=[];
  for(const entry of saved){
   if(!Array.isArray(entry)||!Number.isInteger(entry[0])||entry[0]<0||!Number.isInteger(entry[1])||entry[1]<0)break;
   const value=text.slice(offset,offset+entry[0]);offset+=entry[0];
   const separator=text.slice(offset,offset+entry[1]);offset+=entry[1];
   if(value.length!==entry[0]||separator.length!==entry[1]||paragraphFingerprint(value)!==entry[2]||/[^\n \t]/.test(separator))break;
   exact.push(unpack(value,separator,entry));
  }
  if(exact.length&&exact.length===saved.length&&offset===text.length)return exact;
  const parts=text.split(/(\n[ \t]*\n(?:[ \t]*\n)*)/);
  const known=new Map();
  for(const entry of saved){
   if(!Array.isArray(entry))continue;
   known.set(entry[2],known.has(entry[2])?null:entry);
  }
  const blocks=[];
  for(let i=0;i<parts.length;i+=2){
   const value=parts[i],fingerprint=paragraphFingerprint(value);
   const entry=saved[i/2]?.[2]===fingerprint?saved[i/2]:known.get(fingerprint);
   blocks.push(unpack(value,parts[i+1]||'',entry));
  }
  return blocks;
 }
 function dialogueCue(value){
  const line=value.trim().normalize('NFC');
  if(line.length<2||line.length>32||!/^[\p{Lu}][\p{Lu}\p{M}]*(?:[-’'][\p{Lu}][\p{Lu}\p{M}]*)*$/u.test(line))return '';
  return /^(INT|EXT|FIN|END|ACTE|ACT|SCENE|SCÈNE|FADE|CUT|NOIR|BLACKOUT)$/.test(line)?'':line;
 }
 function blockControls(bar,wrap,b,align,appearance,scripted){
  const alignments=['','left','center','right','justify'];
  const styles=['text','dialogue','narration'];
  const blockPane=document.createElement('div');
  blockPane.hidden=true;
  blockPane.style.cssText='flex:1;min-height:180px;overflow:auto;background:#0d1926;border:1px solid var(--edge);border-radius:9px;padding:12px;box-sizing:border-box';
  wrap.after(blockPane);
  function button(label,fn){
   const action=document.createElement('button');action.type='button';action.textContent=label;
   action.onclick=fn;bar.append(action);return action;
  }
  let blocks=[],current=0,editors=[];
  const toggle=button('Edit blocks',()=>{
   if(blockPane.hidden)openBlocks();
   else{blockPane.hidden=true;wrap.hidden=false;toggle.textContent='Edit blocks';redraw();b.focus()}
  });
  if(scripted){
   button('Add dialogue',()=>insert('dialogue'));
   button('Add narration',()=>insert('narration'));
  }
  function applyAppearance(){
   const cfg=appearance();
   blockPane.style.fontFamily=cfg.font;
   blockPane.style.fontSize=cfg.size+'px';
   blockPane.style.lineHeight=cfg.spacing;
   for(const area of blockPane.querySelectorAll('textarea')){
    area.style.textIndent=cfg.indent&&area.dataset.paragraph==='text'?'2em':'0';
    area.style.textAlign=area.dataset.alignment||cfg.align;
    fit(area);
   }
  }
  function fit(area){
   area.style.height='0px';area.style.height=Math.max(42,area.scrollHeight+2)+'px';
  }
  function serialize(){
   const text=blocks.map(block=>block.value+block.separator).join('');
   if(text.length>500000){toast('The document has reached its text limit.');return false}
   const state=blocks.map(block=>[block.value.length,block.separator.length,paragraphFingerprint(block.value),
    alignments.indexOf(block.align),styles.indexOf(block.style)]);
   const encoded=JSON.stringify(state);
   if(encoded.length>120000){toast('Too many formatted blocks.');return false}
   b.value=text;active.meta.blockLayout=encoded;dirty();counts();return true;
  }
  function showAlignment(){
   align.value=blocks[current]?.align||(blocks[current]?.style==='text'?appearance().align:'left');
  }
  function renderBlocks(){
   blockPane.replaceChildren();editors=[];
   blocks.forEach((block,index)=>{
    const row=document.createElement('div');
    row.style.cssText='margin:0 auto 8px;max-width:'+(block.style==='dialogue'?(appearance().screenplay?'38ch':'54ch'):'none');
    const area=document.createElement('textarea');
    area.rows=1;area.maxLength=500000;
    area.style.cssText='width:100%;display:block;resize:none;overflow:hidden;background:transparent';
    area.dataset.paragraph=block.style;
    area.dataset.alignment=block.align||(block.style==='text'?'':'left');
    area.setAttribute('aria-label',(block.style==='narration'?'Narration':block.style==='dialogue'?'Dialogue':'Paragraph')+' '+(index+1));
    area.placeholder=block.style==='dialogue'?'Write dialogue…':block.style==='narration'?'Describe the action…':'Write a paragraph…';
    let cue=null,action=null;
    function populateDialogue(value){
     const newline=value.indexOf('\n');
     cue.value=newline<0?value:value.slice(0,newline);
     const rest=newline<0?'':value.slice(newline+1);
     const direction=action?/^(\([^\n]*\))\n/.exec(rest):null;
     if(action)action.value=direction?.[1]||'';
     area.value=direction?rest.slice(direction[0].length):rest;
    }
    if(block.style==='dialogue'){
     cue=document.createElement('input');cue.type='text';cue.maxLength=120;
     cue.placeholder='CHARACTER';cue.setAttribute('aria-label','Character name');
     cue.style.cssText='display:block;width:100%;background:transparent;text-align:center;text-transform:uppercase;font-weight:650';
     row.append(cue);
     if(scripted){
      action=document.createElement('input');action.type='text';action.maxLength=180;
      action.placeholder='(Action or delivery, optional)';action.setAttribute('aria-label','Optional dialogue action');
      action.style.cssText='display:block;width:90%;margin:3px auto;background:transparent;font-style:italic';
      action.onkeydown=e=>{
       if(!plainEnter(e))return;
       e.preventDefault();
       const value=action.value.trim().replace(/^\(/,'').replace(/\)$/,'').trim();
       action.value=value?'('+value+')':'';
       update();area.focus();
      };
      row.append(action);
     }
     populateDialogue(block.value);
     cue.onkeydown=e=>{if(plainEnter(e)){e.preventDefault();(action||area).focus()}};
    }else area.value=block.value;
    const select=()=>{current=index;showAlignment()};
    const update=()=>{
     const before=block.value;
     const direction=action?.value.trim().replace(/^\(/,'').replace(/\)$/,'').trim();
     block.value=cue?cue.value.toUpperCase()+'\n'+(direction?'('+direction+')\n':'')+area.value:area.value;
     if(!serialize()){
      block.value=before;
      if(cue)populateDialogue(before);
      else area.value=before;
     }
     fit(area);
    };
    area.onfocus=select;area.oninput=update;
    if(scripted&&!cue)area.onkeydown=e=>{
     if(!plainEnter(e)||area.selectionStart!==area.selectionEnd||area.selectionEnd!==area.value.length)return;
     const split=cueAtEnd(area.value);if(!split)return;
     e.preventDefault();convertCue(index,split);
    };
    if(cue){cue.onfocus=select;cue.oninput=update}
    if(action){action.onfocus=select;action.oninput=update}
    const copy=document.createElement('button');
    copy.type='button';copy.className='w-copy-block';iconButtonLabel(copy,'copy','Copy');
    copy.setAttribute('aria-label','Copy block '+(index+1));
    copy.onclick=()=>copyWriterText(block.value);
    row.className='w-copy-row';row.append(area,copy);blockPane.append(row);editors.push({area,cue,action});
   });
   applyAppearance();showAlignment();
  }
  function openBlocks(focus=true){
   const start=b.selectionStart,end=b.selectionEnd;
   blocks=paragraphBlocks(b.value,active.meta.blockLayout);
   let from=0;const covered=[];
   blocks.forEach((block,i)=>{
    const to=from+block.value.length+block.separator.length;
    if(end>start?start<to&&end>from:start>=from&&(start<to||i===blocks.length-1))covered.push(i);
    from=to;
   });
   current=covered[0]??0;
   wrap.hidden=true;blockPane.hidden=false;toggle.textContent='Edit plain text';
   renderBlocks();
   if(focus)editors[current]?.area.focus();
   return covered;
  }
  const plainEnter=e=>e.key==='Enter'&&!e.defaultPrevented&&!e.isComposing&&!e.shiftKey&&!e.ctrlKey&&!e.altKey&&!e.metaKey;
  function cueAtEnd(value){
   const boundary=value.lastIndexOf('\n')+1;
   const name=dialogueCue(value.slice(boundary));
   return name?{name,prefix:value.slice(0,boundary).replace(/\n$/,'')}:null;
  }
  function convertCue(index,split){
   const before=blocks,original=blocks[index];
   const dialogue={value:split.name+'\n',separator:original.separator,align:'',style:'dialogue'};
   const replacements=split.prefix?[{...original,value:split.prefix,separator:'\n\n'},dialogue]:[dialogue];
   blocks=[...blocks.slice(0,index),...replacements,...blocks.slice(index+1)];
   if(!serialize()){blocks=before;return}
   current=index+replacements.length-1;
   renderBlocks();(editors[current].action||editors[current].area).focus();
  }
  if(scripted)b.addEventListener('keydown',e=>{
   if(!plainEnter(e)||b.selectionStart!==b.selectionEnd)return;
   const raw=b.value,position=b.selectionEnd;
   // Only convert a cue at the end of a block, without consuming existing prose.
   if(position<raw.length&&!/^\n[ \t]*\n/.test(raw.slice(position)))return;
   const split=cueAtEnd(raw.slice(0,position));if(!split)return;
   const parsed=paragraphBlocks(raw,active.meta.blockLayout);
   let offset=0;
   const index=parsed.findIndex(block=>{
    const ends=offset+block.value.length;
    offset=ends+block.separator.length;
    return ends===position;
   });
   if(index<0||parsed[index].style==='dialogue')return;
   const local=cueAtEnd(parsed[index].value);if(!local)return;
   e.preventDefault();openBlocks(false);convertCue(index,local);
  },true);
  function insert(style){
   if(blockPane.hidden)openBlocks(false);
   const position=blocks[current].value.trim()||blocks[current].style!=='text'?current+1:current;
   const block={value:style==='dialogue'?'\n':'',separator:'',align:'',style};
   const next=blocks.slice();
   if(position===current)next[current]={...block,separator:blocks[current].separator};
   else{
    const previous=next[position-1];
    if(!previous.separator)next[position-1]={...previous,separator:'\n\n'};
    block.separator=position<next.length?'\n\n':'';
    next.splice(position,0,block);
   }
   const before=blocks;blocks=next;
   if(!serialize()){blocks=before;return}
   current=position;renderBlocks();(editors[current].cue||editors[current].area).focus();
  }
  align.onchange=()=>{
   const value=align.value,targets=blockPane.hidden?openBlocks(false):[current];
   const touched=targets.length?targets:[current];
   const before=touched.map(i=>blocks[i].align);
   touched.forEach(i=>{blocks[i].align=value});
   if(!serialize())touched.forEach((i,j)=>{blocks[i].align=before[j]});
   touched.forEach(i=>{editors[i].area.dataset.alignment=blocks[i].align});
   applyAppearance();editors[current]?.area.focus();showAlignment();
  };
  if(active.meta.blockLayout)openBlocks(false);
  return applyAppearance;
 }
 function projectFormat(){
  const b=q('b'),wrap=b.closest('.wsource'),key='vi.writer.format.'+project(here).id;
  let cfg={align:'justify',indent:true,font:'serif',size:17,spacing:'1.85'};
  try{Object.assign(cfg,JSON.parse(localStorage.getItem(key)||'{}'))}catch{}
  const bar=document.createElement('div');bar.className='wformatting';
  bar.innerHTML='<label>Font <select aria-label="Font"><option value="serif">Serif</option><option value="system-ui">Sans serif</option><option value="monospace">Monospace</option></select></label><label>Size <select aria-label="Font size">'+[13,14,15,16,17,18,20,22,24,28,32].map(n=>'<option>'+n+'</option>').join('')+'</select></label><label>Spacing <select aria-label="Line spacing"><option>1.3</option><option>1.6</option><option>1.85</option><option>2</option><option>2.5</option></select></label><label>Alignment <select aria-label="Paragraph alignment"><option value="justify">Justified</option><option value="left">Left</option><option value="center">Center</option><option value="right">Right</option></select></label><label><input type="checkbox"> First-line indent</label>';
  wrap.before(bar);
  const align=bar.querySelector('[aria-label="Paragraph alignment"]'),indent=bar.querySelector('input'),font=bar.querySelector('[aria-label="Font"]'),size=bar.querySelector('[aria-label="Font size"]'),spacing=bar.querySelector('[aria-label="Line spacing"]');
  font.value=['serif','system-ui','monospace'].includes(cfg.font)?cfg.font:'serif';size.value=String(cfg.size||17);spacing.value=cfg.spacing||'1.85';
  align.value=['justify','left','center','right'].includes(cfg.align)?cfg.align:'justify';indent.checked=cfg.indent!==false;
  const kind=project(here).kind,screenplay=kind==='Screenplay';
  let updateBlocks=()=>{};
  function apply(){
   cfg={...cfg,indent:indent.checked,font:font.value,size:Number(size.value),spacing:spacing.value};
   wrap.style.setProperty('--font',cfg.font);wrap.style.setProperty('--size',cfg.size+'px');wrap.style.setProperty('--leading',cfg.spacing);
   localStorage.setItem(key,JSON.stringify(cfg));
   wrap.classList.add('project-format');wrap.style.setProperty('--align',cfg.align);
   wrap.style.setProperty('--indent',cfg.indent?'2em':'0px');
   redraw();updateBlocks();
  }
  font.onchange=size.onchange=spacing.onchange=apply;indent.onchange=()=>{
   if(wrap.hidden){apply();return}
   if(indent.checked){
    const old=b.value, next=old.replace(/^(?![\s#>*+\-\d]|$)(?=.)/gm,(m,offset)=>offset===0?m:'\u2003');
    if(next!==old){b.value=next;dirty();redraw();counts()}
   }
   if(!indent.checked){const next=b.value.replace(/^ /gm,'');if(next!==b.value){b.value=next;dirty();redraw();counts()}}
   apply()
  };apply();
  updateBlocks=blockControls(bar,wrap,b,align,()=>({...cfg,screenplay}),
   ['Play','Screenplay'].includes(kind)&&active.meta.type==='Scene');
  // Normalize paragraph indentation on the next edit, preserving the selection.
  b.addEventListener('input',()=>{
   if(!indent.checked||!b.value.includes('\n'))return;
   const old=b.value, start=b.selectionStart,end=b.selectionEnd;
   const pattern=/^(?![\s#>*+\-\d]|$)(?=.)/gm;
   const adjust=pos=>pos+[...old.matchAll(pattern)].filter(m=>m.index>0&&m.index<pos).length;
   const next=old.replace(pattern,(m,offset)=>offset===0?m:'\u2003');
   if(next!==old){b.value=next;b.setSelectionRange(adjust(start),adjust(end));redraw()}
  },true);
  // Indent new paragraphs with a Unicode em space, valid Markdown text.
  b.addEventListener('keydown',e=>{
   if(e.key!=='Enter'||e.shiftKey||e.isComposing||!indent.checked||e.ctrlKey||e.metaKey||e.altKey)return;
   if(e.defaultPrevented)return;
   e.preventDefault();b.setRangeText('\n\u2003',b.selectionStart,b.selectionEnd,'end');
   b.dispatchEvent(new Event('input',{bubbles:true}))
  });
 }
 
 function side(title,inner){
 drawerId++;const el=q('side');el.hidden=false;el.innerHTML='<header><b>'+esc(title)+'</b>'+btn('close','×')+'</header>'+inner;
 }
 function details(){
 const type=active.meta.type||'Text';
 side(type+' details',fields[type].map((f,i)=>'<label>'+f+btn('copyField','Copy','wfield'+i,'w-copy-field')+'<textarea id="wfield'+i+'" maxlength="2500" rows="3"></textarea></label>').join('')+'<label>Word goal<input id="wtarget" type="number" min="0" max="10000000"></label>');
 fields[type].forEach((f,i)=>{const a=q('field'+i);a.value=active.meta[f]||'';a.oninput=()=>{active.meta[f]=a.value;dirty()}});
 q('target').value=active.meta.goal||'';q('target').oninput=()=>{active.meta.goal=Math.min(10000000,Math.max(0,Math.floor(+q('target').value)));dirty();counts()}
 }
 function references(target){
 const files=docs.filter(d=>d.id===target||here&&project(d.node)?.id===project(here)?.id&&resources.includes(d.type)&&visible(d)&&d.id!==active.note.id);
 side('Project files',files.length?'<select id="wref" aria-label="File">'+options(files.map(d=>[d.id,d.type+' · '+label(d)]))+'</select><div id="wcard"></div>':'<small>No other files in this project.</small>');
 if(!files.length)return;
 if(target)q('ref').value=target;
 const show=async()=>{const ticket=++drawerId;try{const r=await call('get',{id:q('ref').value});if(ticket!==drawerId)return;
 q('card').innerHTML=(r.meta.type==='Character'&&r.meta.avatar?'<div class="miniPhoto">'+photo(r.meta)+'</div>':'')+'<h2>'+esc(label(r.note))+'</h2>'+fields[r.meta.type].filter(k=>r.meta[k]).map(k=>'<b>'+k+'</b><p>'+esc(r.meta[k])+'</p>').join('')+'<p>'+esc(r.note.body)+'</p>'+backlinkBox(r.note.id)
 }catch(e){if(ticket===drawerId)message(e)}};q('ref').onchange=show;show()
 }
 function ai(){
  const b=q('b');
  if(!b||b.closest('[hidden]')){toast('Open an editable document and switch to plain text first.');return null}
  const v=b.value,all=b.selectionStart===b.selectionEnd,a=all?0:b.selectionStart,z=all?v.length:b.selectionEnd,text=v.slice(a,z);
  if(!text.trim()||text.length>4000){toast('Select a passage of 1–4,000 characters.');return null}
  const base=editId;
  return {text,async apply(replacement){
   if(!b.isConnected||q('b')!==b||base!==editId)throw Error('Document changed. Select the passage again.');
   if(!await save())throw Error('Save failed. Try again.');
   if(!b.isConnected||q('b')!==b||base!==editId)throw Error('Document changed. Select the passage again.');
   b.setRangeText(replacement,a,z,'select');redraw();dirty();counts();await save();
  }};
 }

 const navigation=[];
 async function go(to,id='',back=false){
 if(!await save())return;
 await refresh();
 if(to==='folder'&&id&&!node(id))throw Error('Folder unavailable.');
 const d=to==='edit'?docs.find(x=>x.id===id):null;
 if(to==='edit'&&!d)throw Error('Document unavailable.');
 const r=d?await call('get',{id}):null;
 if(back)navigation.pop();
 else{
  const previousId=active?.note.id||(screen==='folder'?here:'');
  if(to!==screen||id!==previousId)navigation.push([screen,previousId]);
 }
 active=r;here=d?d.node:to==='folder'?id:'';if(here){expanded.add('projects');path(here).forEach(n=>expanded.add(n.id));const u=universeOf(path(here)[0]);if(u)expanded.add(u.id);}screen=to;root.dataset.screen=screen;treeRender();scope=filter=term='';hits.clear();searchId++;drawerId++;
 if(to==='hub')hub();else if(d)editor();else browse()
 }
 async function spoken(fn){while(busy)await new Promise(ok=>setTimeout(ok,50));await run(fn)}
 async function run(fn){
 if(busy)return;busy=true;book.inert=true;
 try{await fn()}catch(e){message(e);if(book.textContent==='Opening Writer…')book.innerHTML='<p>'+esc(e.message)+'</p>'+btn('hub','Retry')}
 finally{busy=false;book.inert=false;if(queuedSearch&&!dialog.open&&root.isConnected)search()}
 }
 function tools(){
 side('Document',(active.meta.type==='Character'?'':btn('details','Details & word goal'))+btn('transfer','Move, copy or convert')+'<small>Current status · '+esc(active.meta.status||'Active')+'</small>'+(active.meta.status&&active.meta.status!=='Active'?btn('status','Return to workspace','Active'):btn('status','Archive','Archived'))+btn('delete','Move to Trash','','danger'))
 }
 let dragged=null;
 const dragRow=event=>event.target.closest?.('[data-drag-id][draggable=true]');
 const canDrop=row=>dragged&&row&&dragged.dragGroup&&row.dataset.dragParent===dragged.dragParent&&row.dataset.dragGroup===dragged.dragGroup;
 const clearDrop=()=>root.querySelectorAll('.drop-target').forEach(x=>x.classList.remove('drop-target'));
 // A drop either moves the item into what is under the pointer, or reorders it beside a sibling.
 function dropPlan(event){
  const el=event.target.closest?.('.tree-row,.witem,summary[data-project-folder],.writer-nav-link');
  if(!dragged||!el)return null;
  const button=el.matches('[data-wact]')?el:el.querySelector('[data-wact="folder"],[data-wact="edit"],[data-wact="notes"],[data-wact="projects"]');
  const id=el.dataset.projectFolder||button?.dataset.wid||'',action=el.dataset.projectFolder?'folder':button?.dataset.wact;
  const move=moveCall(dragged.dragId,action,id),row=dragRow(event);
  const reorder=canDrop(row)&&row.dataset.dragId!==dragged.dragId?row:null;
  const {top,height}=el.getBoundingClientRect(),edge=event.clientY<top+height/4||event.clientY>top+height*3/4;
  if(move&&!(reorder&&edge))return {el,move};
  return reorder?{el,reorder}:null;
 }
 root.addEventListener('dragstart',e=>{
  const row=dragRow(e);if(!row)return;
  dragged={...row.dataset};
  e.dataTransfer.effectAllowed='move';
  e.dataTransfer.setData('text/plain',dragged.dragId);
 });
 root.addEventListener('dragover',e=>{
  const plan=dropPlan(e);clearDrop();
  if(!plan)return;
  e.preventDefault();e.dataTransfer.dropEffect='move';
  if(plan.move)plan.el.classList.add('drop-target');
 });
 root.addEventListener('dragend',()=>{dragged=null;clearDrop()});
 root.addEventListener('drop',e=>{
  const plan=dropPlan(e),source=dragged;clearDrop();
  if(!plan)return;
  e.preventDefault();
  dragged=null;
  if(plan.move)return run(async()=>{
   if(!await save())return;
   const [op,data]=plan.move;
   // Saving an open document changes its revision, so read it again just before moving.
   await refresh();
   if(op==='move')data.rev=docs.find(d=>d.id===data.id).rev;
   await call(op,data);
   await refresh();
   if(active?.note.id===source.dragId)await go('edit',source.dragId);
   else if(!active){if(screen==='hub')hub();else browse()}
  });
  const target=plan.reorder,parent=source.dragParent,group=source.dragGroup,folders=group==='folders';
  const siblings=folders?nodes.filter(n=>n.parent===parent):docs.filter(d=>d.node===parent&&visible(d));
  const ids=ordered(siblings,folders).map(item=>item.id);
  const from=ids.indexOf(source.dragId);
  if(from<0||!ids.includes(target.dataset.dragId))return;
  ids.splice(from,1);
  const {top,height}=target.getBoundingClientRect();
  const after=e.clientY>=top+height/2;
  ids.splice(ids.indexOf(target.dataset.dragId)+Number(after),0,source.dragId);
  run(async()=>{
   await call('reorder',{node:parent,group,ids});
   await refresh();
   if(q('rows'))rows();
  });
 });
 root.onclick=e=>{
 const b=e.target.closest('[data-wact]');if(!b||busy)return;
 const a=b.dataset.wact,id=b.dataset.wid;
 if(a==='search')return search();
 if(a==='assist')return window.viEditWriter?.();
 if(a==='copyDocument')return copyWriterText(q('b').value);
 if(a==='copyField')return copyWriterText(root.querySelector('#'+id).value);
 if(a==='cancel'){dialog.close();return}
 // Handled by the dialog button itself; it must not be read as a screen name.
 if(a==='deleteChoice')return;
 if(a==='close'){drawerId++;q('side').hidden=true;q('b').focus();return}

 if(a==='emptyTrash')return form('Empty Trash?', '<p>All documents and folders in Trash will be permanently deleted. This cannot be undone.</p>','Empty Trash',async()=>{
  await call('emptyTrash',{confirm:true});
  return ['trash'];
 });
 if(a==='universe')return form('New folder',nameBox(),'Create',async()=>['folder',(await call('universe',{name:q('name').value})).node]);
 if(a==='noteFolder')return form('New folder',nameBox(),'Create',async()=>['folder',(await call('noteFolder',{name:q('name').value})).node]);
 if(a==='removeNoteFolder')return form('Delete folder?','<p>'+esc(node(id).name)+'</p><small>Notes inside are kept and return to Quick Notes.</small>','Delete folder',async()=>{
  await call('removeNoteFolder',{id});toast('Folder deleted.');
  if(here===id)return ['notes'];
  await refresh();rows();
 });
 if(a==='removeUniverse')return form('Delete folder?','<p>'+esc(node(id).name)+'</p><small>Projects inside are kept and return to Projects.</small>','Delete folder',async()=>{
  await call('removeUniverse',{id});toast('Folder deleted.');
  if(here===id)return ['projects'];
  await refresh();rows();
 });
 if(a==='removeDoc'||a==='removeFolder'){
 const folder=a==='removeFolder',x=folder?node(id):docs.find(d=>d.id===id);
 const counts=folder?[nodes.filter(n=>n.id!==id&&path(n.id).some(f=>f.id===id)).length,docs.filter(d=>path(d.node).some(f=>f.id===id)).length]:[];
 return form('Move to Trash?', '<p>'+esc(folder?x.name:label(x))+'</p><small>'+(folder?counts[0]+' subfolders · '+counts[1]+' documents. ':'')+'Restore from Trash.</small>','Move to Trash',async()=>{
 await call(folder?'binFolder':'trash',{id,rev:x.rev,name:x.name,counts});
 toast('Moved to Trash.');
 if(folder&&here===id)return x.parent?['folder',x.parent]:['projects'];
 await refresh();rows();
 },async()=>{
  await call(folder?'deleteFolder':'deleteDocument',{id,rev:x.rev,name:x.name,counts,confirm:true});
  if(folder&&here===id)return x.parent?['folder',x.parent]:['projects'];
  await refresh();rows();
 })
 }
 if(a==='eraseFolder'||a==='restoreFolder'){
 const x=binFolders.find(f=>f.id===id);
 const act=async()=>{await call(a,{id,stamp:x.stamp,confirm:a==='eraseFolder'});return ['trash']};
 if(a==='restoreFolder')return run(async()=>{await act();await go('trash')});
 return form('Delete forever?', '<p>'+esc(x.name)+'</p><small>Deletes '+x.folders+' subfolders and '+x.documents+' documents including revisions, portraits and previously trashed files inside. This cannot be undone.</small>','Delete forever',act)
 }
 if(a==='activate')return run(async()=>{
  const r=await call('get',{id});await call('save',{id,rev:r.note.rev,title:r.note.title,body:r.note.body,meta:{...r.meta,status:'Active'},checkpoint:false});await go('archive')
 });
 if(a==='delete'){
  const opened=active?.note;
  if(!opened)return toast('Open a document before deleting it.');
  const documentId=opened.id,folderId=here;
  const title='<p>'+esc(q('t')?.value||opened.title||'Untitled')+'</p>';
  const revision=()=>active?.note?.id===documentId?active.note.rev:opened.rev;
  return form('Move to Trash?',title+'<small>Restore this file from Trash.</small>','Move to Trash',async()=>{
   await call('trash',{id:documentId,rev:revision()});
   return ['trash'];
  },async()=>{
   await call('deleteDocument',{id:documentId,rev:revision(),confirm:true});
   return folderId?['folder',folderId]:['notes'];
  },title);
 }
 if(a==='deleteRevision'){
  const documentId=active?.note.id,target=Number(id);
  if(!documentId||!Number.isInteger(target)||target<1)return;
  return form('Delete version '+target+'?', '<p>This permanently deletes this saved version. The current document stays available.</p>',
   'Delete forever',async()=>{
    const result=await call('deleteRevision',{id:documentId,target,confirm:true});
    if(active?.note.id===documentId){
     active.versions=result.versions;versions();await versionHistory();
    }
   });
 }
 if(a==='purge')return form('Delete forever?', '<p>'+esc(label(docs.find(d=>d.id===id)))+'</p><small>This permanently deletes this document, its portrait and all its revisions from Writer.</small>','Delete forever',async()=>{
   await call('purge',{id,rev:docs.find(d=>d.id===id).rev,confirm:true});return ['trash']
 });
 if(a==='outline')return run(async()=>{const r=await call('outline',{id});await go('edit',r.id)});
 if(a==='chapter'){
  const p=project(here);if(!p)return;
  return form('Add a chapter',nameBox()+'<small>Placed in Manuscript.</small>','Create',async()=>{
   let m=nodes.find(n=>n.parent===p.id&&/^manuscripts?$/i.test(n.name));
   const dest=m?.id||(await call('folder',{node:p.id,name:'Manuscript'})).node;
   const r=await call('folder',{node:dest,name:q('name').value});
   expanded.add(p.id);expanded.add(dest);return ['folder',r.node]
  })
 }
 if(a==='order')return reorderDialog();
 if(a==='import')return importDialog();
 if(a==='asset')return openAsset(id);
 if(a==='new'&&here&&!isNoteFolder(node(here)))return addToProject();
 if(a==='resource')return newDoc(true);
 if(a==='add')return form('New folder',nameBox(),'Create',async()=>['folder',(await call('folder',{node:here,name:q('name').value})).node]);
 const actions={project:wizard,manage:organize,tools,details,transfer,refs:references,linkedFiles,versionHistory,fileBatch:organizeFiles,ai};
 if(actions[a])return actions[a]();
 run(async()=>{
 if(a==='recover'){await call('recover',{id,rev:docs.find(d=>d.id===id).rev});toast('Restored to original location.');return go('trash')}
 if(a==='writerBack'){const [view,key]=navigation.at(-1)||(here?['folder',here]:['notes','']);return go(view,key,true)}
 if(a==='save')return save(true);
 if(a==='new'){
  const parent=project(here);
  const destination=parent&&!isNoteFolder(parent)?await projectFolder(parent.id,'Notes & Documents'):here;
  const created=await call('new',destination?{node:destination,meta:{type:'Text'}}:{});
  return go('edit',created.note.id);
 }
 if(a==='unpause'){await call('projectMeta',{node:id,paused:false});return go('folder',id)}
 if(a==='status'){active.meta.status=id;dirty();return go(id==='Active'?(here?'folder':'notes'):'archive',here)}
 if(a==='restore'){
 const target=Number(id);
 if(confirm('Restore this revision?')&&await save()){const r=await call('restore',{id:active.note.id,rev:active.note.rev,target,checkpoint:false});active=r;drawerId++;reindex(r);editor()}return}
 await go(a==='resume'?'edit':a,id)
 })
 };
 const openDestination=id=>run(()=>go(id?'folder':'notes',id));
 noteGuard={root,search,save,openNote:id=>run(()=>go('edit',id)),openFolder:id=>spoken(()=>go('folder',id)),openSection:id=>spoken(()=>go(id)),receive(r){if(active?.note.id===r.note.id&&!pending&&!saveJob&&q('b')){active.note=r.note;active.versions=r.versions;q('t').value=r.note.title;q('b').value=r.note.body;versions();counts();reindex(r);q('s').textContent='Saved · v'+r.note.rev}else if(!active)this.sync().catch(e=>toast(e.message))},openDestination,edit:ai,context:()=>active?.note.id||here||screen,destination:()=>here,
 noteDestination:async()=>{const p=project(here);if(isNoteFolder(p))return p.id;return p&&!isUniverse(p)?projectFolder(p.id,'Notes & Documents'):''},
 async sync(){if(!busy&&!active&&root.isConnected&&!dialog.open){await refresh();if(root.isConnected&&!active){if(screen==='hub')hub();else rows()}}},
 pending:()=>pending||saveJob||busy};
 const target=quickFolder;quickFolder=null;
 if(target!==null)openDestination(target);else run(()=>go('hub'))
}
function mountViPresets(panel,msg){
 const label=document.createElement('label'),select=document.createElement('select');
 label.className='vi-presets';label.append('Command · Presets',select);
 select.setAttribute('aria-label','Command presets');
 const labelFor=k=>k.slice(1).replace('game-master','game master');
 const commands=Object.fromEntries(window.viCore.catalog.filter(c=>c.scope==='interface').map(c=>[c.shortcut,c.title]));
 select.append(new Option('Choose a preset',''),...Object.entries(commands).map(([v,n])=>new Option(labelFor(v)+' — '+n,labelFor(v))));
 msg.before(label);
 select.onchange=()=>{if(select.value){msg.value=select.value;msg.dispatchEvent(new Event('input',{bubbles:true}));msg.focus();select.value=''}};
 window.viCore.bind(async (request,context,capability)=>{
  const command=capability.shortcut;
  if(request.capability==='writer.save'&&context.route!=='writer')throw Error('Open Writer first.');
  if(command==='/new'){
   if(state.sending)throw Error('Please wait.');
   if(context.route!=='assistant'){
    if(noteGuard?.root.isConnected&&noteGuard.pending()&&(!await noteGuard.save()||noteGuard.pending()))throw Error('Save your document first.');
    $('#primary-nav [data-route=assistant]').click();
   }
   if(!$('#message-input'))throw Error('Open Assistant first.');
   const previous=state.chat?.id;
   await createChat();
   if(!state.chat?.id||state.chat.id===previous)throw Error('Conversation could not be created.');
   return 'New conversation created.';
  }
  if(command==='/watcher'){if($('#watcher-open').getAttribute('aria-expanded')!=='true')$('#watcher-open').click();return 'Watcher requested.'}
  if(command==='/unload')return await window.viUnload();
  if(command==='/help')return Object.entries(commands).map(([v,n])=>labelFor(v)+' — '+n).join('\n');
  if(!Object.hasOwn(commands,command))return 'Unknown command. Use help.';
  if(command.startsWith('/go ')){
   const target=$('.nav-item[data-route="'+command.slice(4)+'"]');
   if(!target)throw Error('Section unavailable.');
   target.click();return 'Navigation requested.';
  }
  if(command==='/note'||command==='/ask'){
   const button=command==='/note'?$('#vi-pocket button[aria-label="Quick Note"]'):$('#vi-pocket button[aria-label="Vi"]');
   if(!button)throw Error('Widget unavailable.');
   if(button.getAttribute('aria-expanded')!=='true')button.click();
   return command==='/note'?'Quick Note is open.':'Vi is open.';
  }
  if(command==='/save'||command==='/search'){
   const w=noteGuard?.root.isConnected?noteGuard:null;
   if(!w)throw Error('Open Writer first.');
   if(command==='/search'){w.search();return 'Writer search opened.'}
   if(!$('#wb'))throw Error('Open an editable document first.');
   return await w.save()?'Document saved.':'Save failed.';
  }
  const filter=$('#vx-filter');if(!filter)throw Error('Logs unavailable.');
  if($('#vx-log').hidden)$('#vx-toggle').click();document.querySelector('.vx-modes button')?.click();filter.value=command==='/log errors'?'errors':'activity';filter.dispatchEvent(new Event('change'));
  return 'Logs filter updated.';
 });
 return (command,source='widget')=>window.viCore.run(command,source);
}

function bindNotes(){
 const power=$('#studio-power');
 if(power&&!$('#vi-quit')){
  const quitButton=document.createElement('button');
  quitButton.type='button';
  quitButton.id='vi-quit';
  quitButton.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><path d="M12 3v9M6 6a9 9 0 1 0 12 0"/></svg>';
  quitButton.title='Quit Vi Studio';
  quitButton.setAttribute('aria-label','Quit Vi Studio');
  quitButton.onclick=()=>serviceUI.quit();
  const restart=document.createElement('button');restart.id='vi-restart';restart.title='Reload Vi Studio · Shift+click to restart server';restart.setAttribute('aria-label',restart.title);restart.type='button';restart.innerHTML=iconSvg('regen');power.append(restart,quitButton);
  restart.onclick=async event=>{
   if(state.sending||talkMode||state.voiceMode!=='idle'||$('#message-input')?.value.trim()||window.viLinkedBusy?.()||window.quickBusy?.())return toast('Finish the request or save your draft first.');
   if(noteGuard?.root.isConnected&&noteGuard.pending()&&(!await noteGuard.save()||noteGuard.pending()))return;
   restart.disabled=true;
   try{sessionStorage.setItem('studio.restore',state.route);if(!event.shiftKey){
    const status=await api('/api/studio/reload',{method:'POST',body:'{}'});
    viFx.log('Studio · Reload '+status.count+'/5'+(status.locked?' · Vault locked':''));
    location.reload();return
   }
   viFx.log('Studio restart requested');const r=await api('/api/studio/restart',{method:'POST',body:'{}'});
    for(let i=0;i<60;i++){await new Promise(done=>setTimeout(done,500));try{const info=await fetch('/api/build',{cache:'no-store'}).then(x=>x.json());if(info.instance&&info.instance!==r.instance){viFx.log('Studio restarted');location.reload();return}}catch{}}
    throw Error('Restart timed out.')
   }catch(e){sessionStorage.removeItem('studio.restore');viFx.log(e.message,true);toast(e.message);restart.disabled=false}
  };
 }
 document.addEventListener('keydown',e=>{
  if(noteGuard?.root.isConnected&&(e.ctrlKey||e.metaKey)&&!e.altKey&&e.key.toLowerCase()==='x'&&(!(e.target instanceof Element)||!e.target.closest('input,textarea,[contenteditable=true]')||!(e.target.selectionStart!==e.target.selectionEnd))){
   e.preventDefault();noteGuard.search()
  }
 });
 function mountTools(){
 const dock=$('#vi-dock'),app=$('#app');
 const bar=document.createElement('div');bar.id='vi-pocket';
 bar.innerHTML='<button aria-label="Quick Note" title="Quick Note" aria-expanded="false"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M12 4H4v16h16v-8M9 15l1-4L19 2l3 3-9 9z"/></svg><span>Quick Note</span></button><button aria-label="Ask Vi" title="Ask Vi" aria-expanded="false"><i></i><span>Ask Vi</span></button>';
 $('.shell-dock-right').prepend(bar);
 
 const [quick,vi]=bar.querySelectorAll('button');
 quick.classList.add('action-icon');quick.innerHTML=iconSvg('quick');quick.title='Quick Note';quick.setAttribute('aria-label','Quick Note');
 const logButton=$('#vx-toggle');if(logButton)bar.append(logButton);
 vi.title='Vi · contextual widget';vi.setAttribute('aria-label','Vi');vi.replaceChildren(viBadge());
 const box=document.createElement('section');box.id='pocket-panel';box.hidden=true;box.setAttribute('aria-label','Quick Note');app.append(box);
 box.innerHTML=`<header><strong class="note-hidden-title">Quick Note</strong><button title="Minimize" aria-label="Minimize">${iconSvg('x')}</button></header>
 <section class="capture"><input maxlength="160" placeholder="Title (optional)" aria-label="Note title">
 <textarea placeholder="Capture an idea…" aria-label="Quick note text" maxlength="500000"></textarea>
 <label>Save to<select aria-label="Save to"></select></label><small role="status"></small>
 <footer class="note-actions"><button type="button" data-note-clear aria-label="Clear" title="Clear"></button><button type="button" class="accent" aria-label="Continue to Quick Note" title="Continue to Quick Note"></button><button type="button" data-copy-draft aria-label="Copy" title="Copy"></button><button type="button" data-open-destination aria-label="Open folder" title="Open folder"></button><button type="button" class="accent" data-note-save aria-label="Save" title="Save"></button></footer></section>
 <section class="companion" hidden><div class="presence"><div class="mini-vi"></div><div><b>Vi</b><small role="status">Ready</small><select aria-label="Local Ollama model"></select></div></div>
 <div class="thread" role="log"></div><textarea maxlength="4000" aria-label="Message Vi" placeholder="Message Vi…"></textarea>
 <footer><button type="button" data-vi-clear title="Clear conversation">Clear</button><button type="button" data-vi-edit title="Edit the selected Writer text">Edit text</button><button type="button" data-vi-send class="accent">Send</button></footer></section>`;
 const svg=viFx.portrait.slice(viFx.portrait.indexOf('<svg'),viFx.portrait.indexOf('</svg>')+6).replaceAll('vx','pocketVX');
 box.querySelector('.mini-vi').innerHTML=svg.replace('0 0 480 260','104 -6 272 272');
 box.querySelector('.mini-vi').insertAdjacentHTML('beforeend','<b class="vi-badge-dot"></b>');
 const pane=box.querySelector('.capture'),chat=box.querySelector('.companion'),title=pane.querySelector('input'),body=pane.querySelector('textarea'),dest=pane.querySelector('select'),info=pane.querySelector('small'),thread=chat.querySelector('.thread'),msg=chat.querySelector('textarea'),model=chat.querySelector('select'),mood=chat.querySelector('small');

 // Interactive Markdown preview for Quick Note drafts and saved notes.
 const askBox=document.createElement('section');
 askBox.id='ask-vi-panel';askBox.hidden=true;askBox.setAttribute('aria-label','Vi');
 askBox.append(box.querySelector('header').cloneNode(true),chat);
 askBox.querySelector('strong').textContent='Vi';chat.hidden=false;app.append(askBox);window.viEarMount?.();

 const clear=pane.querySelector('[data-note-clear]'),commit=pane.querySelector('button[title="Continue to Quick Note"]'),reset=chat.querySelector('[data-vi-clear]'),edit=chat.querySelector('[data-vi-edit]'),send=chat.querySelector('[data-vi-send]');
 const forwardIcon=widgetActionIcon('continue');
 commit.innerHTML=forwardIcon;
 box.querySelector('header [aria-label="Minimize"]').before(commit);
 const noteIcons={
  clear:'<path d="M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13M10 10v7m4-7v7"/>',
  copy:'<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h3"/>',
  folder:'<path d="M3 7a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  save:'<path d="M4 3h13l4 4v14H3V3zM7 3v6h10V3M7 21v-8h10v8"/>'
 };
 const saveBtn=pane.querySelector('[data-note-save]');
 for(const [selector,icon] of [['[data-note-clear]','clear'],['[data-copy-draft]','copy'],['[data-open-destination]','folder'],['[data-note-save]','save']]){
  pane.querySelector(selector).innerHTML='<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+noteIcons[icon]+'</svg>';
 }
 async function copyNote(value){try{await navigator.clipboard.writeText(value);toast('Copied')}catch{toast('Clipboard unavailable')}}
 pane.querySelector('[data-copy-draft]').onclick=()=>copyNote(body.value);
 async function continueNote(id,closePrimary=true){
   if(!writer())$('.nav-item[data-route="writer"]')?.click();
   for(let i=0;i<60;i++){
    const current=writer();
    if(current&&!current.pending()){await current.openNote(id);if(current.context()===id){if(closePrimary)closeWindow(box,quick);return}break}
    await new Promise(resolve=>setTimeout(resolve,50));
   }
   toast('Note saved. Open it in Writer when ready.');
 }
 const runViCommand=window.viRunShortcut=mountViPresets(chat,msg);
 window.viCore.track('quick-note',box);
 window.viCore.track('vi',askBox,'hidden',{suspend:()=>{if(widgetReady)stopConversation()}});

 // Initialize shared widget state before binding or rendering any controls.
 let moving=false,widgetReady=false;
 let speechTicket=0,discardRecording=false,speechPending=false;
 let pendingController=null,widgetAudio=null,recorder=null,micStream=null,voiceBusy=false;
 const footer=chat.querySelector('footer');


 const call=(op,data={})=>api('/api/writer',{method:'POST',body:JSON.stringify({op,...data})});
 const writer=()=>noteGuard?.root.isConnected?noteGuard:null;
 let paths=new Map(),saving=false,request=0,preferred='',saved='',chosen=false,modelRequest=0;
 const sessions=new Map();
 function context(){return 'temporary-widget'}
 function editLocation(){return state.route+'|'+(writer()?.context()||'')}
 let session;
 function updateWriterEdit(){
  edit.hidden=state.route!=='writer';
  edit.disabled=!(writer()&&$('#wb'));
 }
 function sync(){
  const k=context();if(!sessions.has(k))sessions.set(k,{turns:[],draft:'',status:'Ready',waiting:false});
  if(typeof closeTextEdit==='function'&&editPassage&&editLocation()!==editContext)closeTextEdit();
  session=sessions.get(k);updateWriterEdit();
  msg.value=session.draft;display()
 }
 function display(){
  thread.replaceChildren();
  // Keep the conversation area empty until the first message.
  for(let i=0;i<session.turns.length;i++){
   const readNote=window.viContext.label(session.records?.[i]?session.records[i].tool_actions:session.metadata?.[i]?.actions);
   const reply=session.records?.[i]?session.records[i].role==='assistant':!!(i%2);
   const item=document.createElement('article');item.className='vi-message '+(reply?'reply':'prompt');
   const label=document.createElement('small');label.textContent=reply?'Vi':'You';
   const body=document.createElement('div');body.textContent=session.turns[i];
   const bar=document.createElement('div');bar.className='vi-message-actions';
   const add=(icon,title,fn)=>{const b=iconButton(icon,title,icon);b.onclick=fn;bar.append(b);return b};
   add('copy','Copy message',b=>copyMessage(session.turns[i],b));
   if(reply){
    const listen=add('listen','Listen',()=>playReply(session.turns[i],listen));
    listen.dataset.listen='true';
    if(i===session.turns.length-1)add('regen','Regenerate response',async()=>{
     if(session.waiting||voiceBusy||voiceConversation)return;
     if(session.chatId)return toast('Regenerate this saved response in Assistant.');
     if(i<1)return;
     if(!await confirmAction('Regenerate response?','A repeated request may run tools again. Check Logs first.'))return;
     const previous=session.turns[i-1];
     session.turns.splice(i-1);session.metadata?.splice(i-1);
     msg.value=previous;session.draft=previous;await send.onclick()
    });
   }else{
    add('edit','Edit message',()=>{
     if(session.chatId||i!==session.turns.length-2)return toast('Edit this message in Assistant or start a new draft.');
     if(session.waiting||voiceConversation||voiceBusy)return;
     msg.value=session.turns[i];session.draft=msg.value;msg.dispatchEvent(new Event('input'));msg.focus()
    });
    add('resend','Resend message',()=>{
     if(session.waiting||voiceConversation||voiceBusy)return;
     msg.value=session.turns[i];msg.dispatchEvent(new Event('input'));msg.focus();
     toast('Review and send the message.')
    });
   }
   item.append(label,body);if(readNote)item.append(readNote);item.append(bar);thread.append(item)
  }
  thread.scrollTop=thread.scrollHeight;mood.textContent=session.status;
  const face=askBox.querySelector('.mini-vi');if(face)face.dataset.mode=session.waiting?'thinking':session.status==='Listening'?'listening':session.status==='Speaking'?'speaking':/unavailable/i.test(session.status)?'offline':/failed|error/i.test(session.status)?'error':'idle';
  if(face)window.viCore.setWidgetMode(face.dataset.mode);
  chat.dataset.state=session.waiting?'thinking':session.turns.length?'awake':'idle';
  updateSend();msg.disabled=reset.disabled=session.waiting
 }
 async function models(){
  const ticket=++modelRequest,old=model.value;
  try{
   if(!state.models.length)await refreshModels(false);
   if(ticket!==modelRequest)return;
   model.replaceChildren(...state.models.map(m=>new Option(m.name,m.id)));
   if(session.chatId)model.value=session.savedModel||old;else if(state.models.some(m=>m.id===old))model.value=old;
   else if(state.models.some(m=>m.id===state.model))model.value=state.model;
   if(!model.value)session.status='Select a model in Assistant.';
   else if(!session.waiting&&!session.turns.length)session.status='Ready';
   display();updateEditModel()
  }catch(e){if(ticket===modelRequest){session.status=e.message;display()}}
 }
 model.setAttribute('aria-label','Assistant model');
 model.onchange=()=>{
  if(session.waiting)return;
  session.status='Ready';display();updateEditModel();
 };
 function destinationPaths(nodes){
  const lookup=new Map(nodes.map(n=>[n.id,n])),found=new Map([['',[]]]);
  for(const n of nodes){
   const chain=[];let x=n;while(x){chain.unshift(x);x=lookup.get(x.parent)}
   if(chain.length===1&&n.kind==='NoteFolder'||!chain[0].meta.paused&&chain.length===2&&['Notes & Documents','World & Lore'].includes(n.name))
    found.set(n.id,chain.map(t=>t.name))
  }
  return found;
 }
 const placeOptions=found=>[...found].sort((a,b)=>a[1].join('/').localeCompare(b[1].join('/'))).map(([id,path])=>new Option(path.join(' / ')||'Main Quick Notes',id));
 async function places(){
  if(saving)return;
  const ticket=++request;
  dest.disabled=commit.disabled=saveBtn.disabled=true;info.textContent='Loading destinations…';
  try{
   const defaultDestination=!chosen&&!body.value&&!title.value?await writer()?.noteDestination():undefined;
   const r=await call('destinations');if(ticket!==request)return;
   paths=destinationPaths(r.nodes);
   dest.replaceChildren(...placeOptions(paths));
   if(!chosen&&!body.value&&!title.value)preferred=paths.has(defaultDestination)?defaultDestination:'';
   dest.disabled=false;
   if(!paths.has(preferred)){dest.selectedIndex=-1;info.textContent='Destination unavailable. Choose another folder.';return}
   dest.value=preferred;commit.disabled=saveBtn.disabled=false;info.textContent=saved||'Destination · '+dest.selectedOptions[0].text
  }catch(e){info.textContent=e.message}
 }
 function openWriterFolder(id,report,done){
  const current=writer();
  if(current){
   if(current.pending()){report.textContent='Writer is busy. Try again after saving.';return}
   current.openDestination(id);
  }else{
   const target=$('.nav-item[data-route="writer"]');
   if(!target){report.textContent='Writer unavailable.';return}
   quickFolder=id;
   try{target.click()}finally{quickFolder=null}
   if(!writer()){report.textContent='Could not open Writer.';return}
  }
  done();
 }
 pane.querySelector('[data-open-destination]').onclick=()=>{
  if(saving||dest.disabled||dest.selectedIndex<0||!paths.has(dest.value)){info.textContent='Choose an available destination first.';return}
  openWriterFolder(dest.value,info,()=>closeWindow(box,quick));
 };
 dest.onchange=()=>{chosen=true;preferred=dest.value;saved='';commit.disabled=saveBtn.disabled=false;info.textContent='Destination · '+dest.selectedOptions[0].text};
 body.oninput=title.oninput=()=>{saved='';chosen=true;quick.classList.toggle('draft',!!(title.value||body.value));if(!dest.disabled&&dest.selectedIndex>=0)info.textContent='Destination · '+dest.selectedOptions[0].text};
 clear.onclick=()=>{if((body.value||title.value)&&!confirm('Discard this unsaved note?'))return;body.value=title.value='';body.oninput();body.focus()};
 async function saveDraft(openAfter=false){
  if(saving||dest.disabled||dest.selectedIndex<0||!paths.has(dest.value))return;
  if(!body.value.trim()){info.textContent='Write a note first.';return}
  saving=true;dest.disabled=commit.disabled=saveBtn.disabled=clear.disabled=body.readOnly=title.readOnly=true;
  const location=dest.selectedOptions[0].text;
  try{
   const captured=await call('capture',{body:body.value,title:title.value,node:dest.value,path:paths.get(dest.value)});
   body.value=title.value='';quick.classList.remove('draft');chosen=true;saved='Saved in '+location;info.textContent=saved;toast(saved);
   if(openAfter)await continueNote(captured.id)
  }catch(e){info.textContent=e.message}
  finally{saving=false;dest.disabled=commit.disabled=saveBtn.disabled=clear.disabled=body.readOnly=title.readOnly=false}
 }
 commit.onclick=()=>primary.entry&&!library.hidden?primary.entry.continue():saveDraft(true);
 saveBtn.onclick=()=>saveDraft(false);
 const noteWindow=panelControls(box,'note'),askWindow=panelControls(askBox,'vi');
 function mountTextSize(panel,key,base){
  const storageKey='vi.widget.textSize.'+key,group=document.createElement('span');
  group.className='widget-text-size';group.setAttribute('role','group');group.setAttribute('aria-label','Text size');
  let size=base;try{const saved=Number(localStorage.getItem(storageKey));if(saved>=11&&saved<=28)size=saved}catch{}
  const minus=document.createElement('button'),plus=document.createElement('button');
  for(const [button,label,symbol] of [[minus,'Decrease text size','−'],[plus,'Increase text size','+']]){
   button.type='button';button.textContent=symbol;button.title=label;button.setAttribute('aria-label',label);
  }
  function apply(){
   panel.style.setProperty('--widget-text-size',size+'px');
   panel.querySelectorAll('textarea').forEach(field=>field.style.setProperty('font-size',size+'px','important'));
   minus.disabled=size<=11;plus.disabled=size>=28;
   try{localStorage.setItem(storageKey,String(size))}catch{}
  }
  // Notes opened from My Notes create a new textarea after the widget mounts.
  const observer=new MutationObserver(records=>{
   for(const record of records)for(const node of record.addedNodes){
    if(node.nodeType!==1)continue;
    if(node.matches('textarea'))node.style.setProperty('font-size',size+'px','important');
    node.querySelectorAll('textarea').forEach(field=>field.style.setProperty('font-size',size+'px','important'));
   }
  });
  observer.observe(panel,{childList:true,subtree:true});
  minus.onclick=()=>{size=Math.max(11,size-1);apply()};
  plus.onclick=()=>{size=Math.min(28,size+1);apply()};
  group.append(minus,plus);panel.querySelector('header [data-note-close],header [aria-label="Minimize"]').before(group);apply();
 }
 mountTextSize(box,'note',17);mountTextSize(askBox,'vi',14);
 const browse=document.createElement('button'),library=document.createElement('section');
 browse.type='button';iconButtonLabel(browse,'notes','My notes');browse.className='pocket-browse action-icon';
 box.querySelector('header strong').after(browse);
 library.className='pocket-library';library.hidden=true;box.append(library);
 let readTicket=0;
 // A note can be edited in the first window or in an extra one; unsaved notes get a temporary key.
 const noteWindows=new Map(),opening=new Set();
 const anyNoteDirty=()=>[...noteWindows.values()].some(w=>w.dirty);
 window.quickBusy=()=>!!(anyNoteDirty()||body.value||title.value||session?.waiting||voiceConversation||voiceBusy||saving||msg.value.trim());
 window.addEventListener('beforeunload',e=>{if(window.quickBusy()){e.preventDefault();e.returnValue=''}});
 function noteButton(name,label,icon){
  const button=document.createElement('button');button.type='button';button.title=label;button.setAttribute('aria-label',label);
  button.innerHTML=name?'<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+noteIcons[name]+'</svg>':iconSvg(icon);
  return button;
 }
 // A vertical drawer unfolding at the pointer; resolves to 'here', 'window' or ''.
 function closeDrawer(host,value=''){
  const open=host.drawer;if(!open)return;
  host.drawer=null;document.removeEventListener('pointerdown',open.outside,true);open.element.remove();open.resolve(value);
 }
 function chooseTarget(host,name,at){
  closeDrawer(host);
  const drawer=document.createElement('div'),text=document.createElement('p'),actions=document.createElement('div');
  drawer.className='note-drawer';drawer.setAttribute('role','group');drawer.setAttribute('aria-label','Open note');
  text.textContent=name;actions.className='note-drawer-actions';
  for(const [label,value,cls] of [['Open here','here',''],['New window','window','accent'],['Cancel','','']]){
   const button=document.createElement('button');button.type='button';button.className=cls;button.textContent=label;
   button.onclick=()=>closeDrawer(host,value);actions.append(button);
  }
  drawer.append(text,actions);
  drawer.onkeydown=e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();closeDrawer(host);host.slot.querySelector('input')?.focus()}};
  // On the page body: the widget's blur would otherwise trap a fixed position inside it.
  document.body.append(drawer);
  const {offsetWidth:width,offsetHeight:height}=drawer;
  drawer.style.left=Math.max(4,Math.min(at.x,innerWidth-width-4))+'px';
  drawer.style.top=Math.max(4,Math.min(at.y,innerHeight-height-4))+'px';
  actions.firstChild.focus({preventScroll:true});
  const outside=event=>{if(!drawer.contains(event.target))closeDrawer(host)};
  document.addEventListener('pointerdown',outside,true);
  return new Promise(resolve=>host.drawer={element:drawer,resolve,outside});
 }
 function createEditor(doc){
  const name=document.createElement('input'),field=document.createElement('textarea'),place=document.createElement('label'),select=document.createElement('select'),status=document.createElement('small'),bar=document.createElement('footer');
  bar.className='note-actions';status.setAttribute('role','status');
  name.maxLength=160;name.placeholder='Title (optional)';name.setAttribute('aria-label','Note title');
  field.maxLength=500000;field.placeholder='Capture an idea…';field.setAttribute('aria-label','Edit note');
  select.setAttribute('aria-label','Save to');select.disabled=true;place.append('Save to',select);
  name.value=doc?.note.title||'';field.value=doc?.note.body||'';
  const erase=noteButton('clear','Clear','x'),copy=noteButton('copy','Copy'),folder=noteButton('folder','Open folder'),remove=noteButton('clear','Delete note'),store=noteButton('save','Save');
  erase.innerHTML=iconSvg('erase');
  bar.append(erase,copy,folder,remove,store);

  const entry={key:doc?.note.id||'new-'+crypto.randomUUID(),id:doc?.note.id||null,doc,name,field,select,status,host:null,dirty:false,autoTitle:!doc,node:''};
  entry.parts=[name,field,place,status,bar];
  let job,timer,places=new Map([['',[]]]);
  const label=()=>{const text=name.value.trim()||field.value.trim().split('\n')[0].slice(0,40)||'New note';if(entry.host?.heading)entry.host.heading.textContent=text;return text};
  entry.label=label;
  async function loadPlaces(){
   try{
    const [r,catalog]=await Promise.all([call('destinations'),entry.id?call('catalog'):null]);
    places=destinationPaths(r.nodes);
    if(entry.id)entry.node=catalog.docs.find(d=>d.id===entry.id)?.node||'';
    const options=placeOptions(places);
    // A note filed elsewhere in Writer keeps its place in the list.
    if(!places.has(entry.node))options.push(new Option('Current folder',entry.node));
    select.replaceChildren(...options);select.value=entry.node;select.disabled=false;
   }catch(e){status.textContent=e.message}
  }
  async function persist(){
   clearTimeout(timer);if(job)return job;
   job=(async()=>{try{while(entry.dirty){
    if(!entry.id){
     if(!field.value.trim()){status.textContent='Write a note first.';return false}
     const sent=[name.value,field.value];status.textContent='Saving…';
     const captured=await call('capture',{title:sent[0],body:sent[1],node:entry.node,path:places.get(entry.node)});
     entry.doc=await call('get',{id:captured.id});entry.id=captured.id;
     noteWindows.delete(entry.key);entry.key=entry.id;noteWindows.set(entry.key,entry);
     entry.dirty=sent[0]!==name.value||sent[1]!==field.value;
     noteGuard?.root.isConnected&&noteGuard.sync().catch(e=>toast(e.message));
     continue;
    }
    // Until a title is typed, keep following the first line of the note.
    const heading=entry.autoTitle?field.value.trim().split('\n')[0].slice(0,64):name.value,text=field.value,typed=name.value;status.textContent='Saving…';
    const r=await call('save',{id:entry.id,rev:entry.doc.note.rev,title:heading,body:text,meta:entry.doc.meta,checkpoint:false});
    entry.doc.note=r.note;entry.dirty=typed!==name.value||text!==field.value;
    if(noteGuard?.root.isConnected)noteGuard.receive(r);
   }status.textContent='Saved';return true}catch(e){status.textContent=e.message+' · Edit to retry or copy your text.';return false}finally{job=null}})();return job
  }
  const changed=()=>{entry.dirty=true;status.textContent='Unsaved';label();clearTimeout(timer);timer=setTimeout(persist,700)};
  field.oninput=changed;name.oninput=()=>{entry.autoTitle=false;changed()};
  select.onchange=async()=>{
   const target=select.value;
   if(!entry.id){entry.node=target;status.textContent='Destination · '+select.selectedOptions[0].text;return}
   select.disabled=true;
   try{
    if(entry.dirty&&!await persist())throw Error('Save the note first.');
    if(writer()?.context()===entry.id&&!await writer().save())throw Error('Save Writer first.');
    const latest=await call('get',{id:entry.id});
    await call('move',{id:entry.id,rev:latest.note.rev,node:target});
    entry.doc=await call('get',{id:entry.id});entry.node=target;status.textContent='Moved to '+select.selectedOptions[0].text;
    if(writer()?.context()===entry.id)await writer().openNote(entry.id);else await writer()?.sync();
   }catch(e){select.value=entry.node;status.textContent=e.message}
   finally{select.disabled=false}
  };
  // Saves what it can, then lets go of the note. False keeps it open.
  entry.release=async()=>{
   if(entry.dirty&&!await persist()){
    if(entry.id||!await confirmAction('Discard this unsaved note?','Its text has not been saved.'))return false;
   }
   entry.drop();return true;
  };
  entry.drop=()=>{clearTimeout(timer);entry.dirty=false;noteWindows.delete(entry.key);if(entry.host)entry.host.entry=null};
  entry.continue=async()=>{
   if(!entry.id)entry.dirty=true;
   if(entry.dirty&&!await persist())return;
   const host=entry.host;
   await continueNote(entry.id,host.primary);
   if(writer()?.context()===entry.id){entry.drop();host.close()}
  };
  erase.onclick=()=>{if((name.value||field.value)&&!confirm('Clear this note?'))return;name.value=field.value='';changed();field.focus()};
  copy.onclick=()=>copyNote(field.value);
  folder.onclick=()=>{if(select.disabled)return;openWriterFolder(entry.node,status,()=>entry.host?.primary&&closeWindow(box,quick))};
  store.onclick=async()=>{if(!entry.id)entry.dirty=true;if(await persist())toast('Note saved.')};
  remove.onclick=async()=>{
   if(!await confirmAction('Move to Trash?',label()+' can be restored from Writer Trash.'))return;
   clearTimeout(timer);if(job)await job;
   const host=entry.host;
   try{
    if(entry.id){
     const open=writer()?.context()===entry.id;
     if(open&&!await writer().save())throw Error('Save Writer first.');
     const latest=await call('get',{id:entry.id});
     await call('trash',{id:entry.id,rev:latest.note.rev});
     toast('Moved to Trash.');
     if(open)await writer()?.openSection('notes');else await writer()?.sync();
    }
    entry.drop();host.discard();
   }catch(e){status.textContent=e.message}
  };
  loadPlaces();
  return entry;
 }
 function attach(entry,host){
  entry.host=host;host.entry=entry;noteWindows.set(entry.key,entry);
  host.showEditor();entry.label();entry.field.focus();
 }
 // The list of existing notes, shown inside whichever window asked for it.
 async function showNoteList(host){
  const ticket=host.ticket=++readTicket,slot=host.slot;
  slot.textContent='Loading…';
  try{
   const {docs,nodes}=await call('catalog');if(ticket!==host.ticket)return;
   const folders=new Map(nodes.map(n=>[n.id,n]));
   const search=document.createElement('input'),list=document.createElement('div');
   search.type='search';search.placeholder='Find a note…';search.setAttribute('aria-label','Find a note');
   search.oninput=()=>{
    list.replaceChildren();
    for(const d of docs){
     if(d.deleted||d.status!=='Active'||d.imported||d.attachment||d.outline||!['Text','Note'].includes(d.type))continue;
     const path=[];let n=folders.get(d.node);
     while(n&&path.length<64){path.unshift(n.name);n=folders.get(n.parent)}
     const name=d.title||'Untitled',where=path.join(' / ')||'Main Quick Notes';
     if(!(name+' '+where).toLowerCase().includes(search.value.trim().toLowerCase()))continue;
     const btn=document.createElement('button'),hint=document.createElement('small');
     btn.type='button';btn.textContent=name;hint.textContent=where;btn.append(hint);list.append(btn);
     btn.onclick=event=>{
      // A keyboard activation has no pointer, so anchor to the note instead.
      const row=btn.getBoundingClientRect();
      pickNote(d.id,name,host,event.detail?{x:event.clientX,y:event.clientY}:{x:row.left+24,y:row.bottom});
     };
    }
    if(!list.children.length)list.textContent='No notes found.';
   };
   search.oninput();slot.replaceChildren(search,list);search.focus();
  }catch(e){if(ticket===host.ticket)slot.textContent=e.message}
 }
 async function pickNote(id,name,host,at){
  const open=noteWindows.get(id);
  if(open)return open.host.reveal();
  const choice=await chooseTarget(host,name,at);
  if(!choice||noteWindows.has(id))return;
  if(choice==='window'){
   await openPocketDoc(id);
   // The window that was asked stays on what it was showing.
   if(host.entry)host.showEditor();
   return;
  }
  try{
   if(writer()?.context()===id&&!await writer().save())throw Error('Save Writer first.');
   const doc=await call('get',{id});
   if(host.entry&&!await host.entry.release())return;
   attach(createEditor(doc),host);
  }catch(e){toast(e.message)}
 }
 function createNoteWindow(){
  const panel=document.createElement('section');panel.className='pocket-note';panel.setAttribute('aria-label','Quick Note window');
  const head=document.createElement('header'),heading=document.createElement('strong');
  const notes=noteButton('','My notes','notes'),add=noteButton('','New note','fileAdd'),forward=noteButton('','Continue to Quick Note','x'),close=noteButton('','Close note','x');
  heading.className='pocket-note-title';notes.className='pocket-browse action-icon';close.dataset.noteClose='';add.dataset.noteNew='';forward.innerHTML=forwardIcon;
  head.append(heading,notes,add,forward,close);
  const slot=document.createElement('section');slot.className='pocket-library';
  panel.append(head,slot);app.append(panel);

  const host={panel,heading,slot,entry:null,primary:false,listing:false};
  const listMode=on=>{host.listing=on;forward.disabled=on;iconButtonLabel(notes,on?'edit':'notes',on?'Back to note':'My notes')};
  host.showEditor=()=>{closeDrawer(host);host.ticket=++readTicket;listMode(false);slot.replaceChildren(...host.entry.parts)};
  host.close=()=>{closeDrawer(host);workspacePanelStack.release(panel);panel.remove()};
  host.discard=host.close;
  host.reveal=()=>{host.controls.raise();host.showEditor();host.entry.field.focus()};
  notes.onclick=()=>{if(host.listing)return host.showEditor();listMode(true);showNoteList(host)};
  add.onclick=()=>openNoteWindow(null);
  forward.onclick=()=>host.entry.continue();
  close.onclick=async()=>{if(await host.entry.release())host.close()};
  return host;
 }
 function placeNoteWindow(host){
  const controls=panelControls(host.panel,'note'),step=document.querySelectorAll('.pocket-note').length*44-44;
  mountTextSize(host.panel,'note',17);controls.restoreSize();
  const {width,height}=host.panel.getBoundingClientRect();
  const edge=box.hidden?innerWidth-14:box.getBoundingClientRect().left-12;
  host.panel.style.left=Math.max(4,edge-width-step)+'px';
  host.panel.style.top=Math.max(4,innerHeight-height-52-step)+'px';
  host.panel.style.right=host.panel.style.bottom='auto';
  host.panel.addEventListener('pointerdown',()=>controls.raise());
  host.controls=controls;controls.raise();
 }
 function openNoteWindow(doc){
  const existing=doc&&noteWindows.get(doc.note.id);
  if(existing)return existing.host.reveal();
  const host=createNoteWindow(),entry=createEditor(doc);
  attach(entry,host);placeNoteWindow(host);entry.field.focus();
 }
 async function openPocketDoc(id){
  if(noteWindows.has(id))return noteWindows.get(id).host.reveal();
  if(opening.has(id))return;
  opening.add(id);
  try{
   if(noteGuard?.root.isConnected&&noteGuard.context()===id&&!(await noteGuard.save()))throw Error('Save Writer first.');
   openNoteWindow(await call('get',{id}));
  }catch(e){toast(e.message)}finally{opening.delete(id)}
 }
 window.openPocketDoc=openPocketDoc;
 window.noteChanged=r=>{const open=noteWindows.get(r.note.id);if(open&&!open.dirty){open.doc.note=r.note;open.doc.meta=r.meta||open.doc.meta;open.field.value=r.note.body;open.name.value=r.note.title}};
 const addNote=noteButton('','New note','fileAdd');addNote.dataset.noteNew='';addNote.onclick=()=>openNoteWindow(null);browse.after(addNote);

 // The first window: a draft, or a note opened here.
 const primary={panel:box,slot:library,entry:null,primary:true,listing:false};
 function primaryView(view){
  closeDrawer(primary);
  primary.listing=view==='list';
  library.hidden=view==='draft';pane.hidden=view!=='draft';commit.hidden=view==='list';
  iconButtonLabel(browse,view==='list'?'edit':'notes',view==='list'?'Draft':'My notes');
 }
 primary.showEditor=()=>{primary.ticket=++readTicket;primaryView('note');library.replaceChildren(...primary.entry.parts)};
 primary.showDraft=()=>{primary.ticket=++readTicket;primaryView('draft');places();body.focus()};
 primary.close=primary.discard=()=>primary.showDraft();
 primary.reveal=()=>{if(box.hidden)quick.click();noteWindow.raise();primary.showEditor();primary.entry.field.focus()};
 browse.onclick=async()=>{
  if(!primary.listing){primaryView('list');return showNoteList(primary)}
  if(primary.entry&&!await primary.entry.release())return;
  primary.showDraft();
 };

 function toggleWindow(panel,trigger,controls,focus,prepare){
  panel.hidden=!panel.hidden;
  trigger.setAttribute('aria-expanded',String(!panel.hidden));
  if(panel.hidden){if(panel===askBox)stopConversation();return;}
  controls.restoreSize();controls.clamp();controls.raise();
  prepare();focus.focus();
 }
 quick.onclick=()=>toggleWindow(box,quick,noteWindow,body,places);
 vi.onclick=()=>toggleWindow(askBox,vi,askWindow,msg,()=>{sync();models()});
 window.viWatcherAsk=async prompt=>{
  if(askBox.hidden){askBox.hidden=false;vi.setAttribute('aria-expanded','true');sync();askWindow.restoreSize();askWindow.clamp();askWindow.raise()}
  if(voiceBusy||voiceConversation||session.waiting||msg.value.trim()){toast('Finish the current Ask Vi message first.');msg.focus();return}
  msg.value=prompt;msg.dispatchEvent(new Event('input',{bubbles:true}));
  await models();controls();
  if(!model.value){toast('Choose an Assistant model to send the snapshot.');return}
  if(msg.value!==prompt||session.waiting||voiceBusy||voiceConversation)return toast('Finish voice chat before sending the snapshot.');
  viFx.log('Watcher · Snapshot analysis · '+model.value);await send.onclick();
 };

 function closeWindow(panel,trigger){
  if(panel===box)closeDrawer(primary);
  if(panel===askBox){
   stopConversation();speechTicket++;speechPending=false;stopVoice();
   if(recorder?.state==='recording'){discardRecording=true;recorder.stop()}
  }
  panel.hidden=true;trigger.setAttribute('aria-expanded','false');trigger.focus();
 }
 for(const [panel,trigger] of [[box,quick],[askBox,vi]]){
  panel.querySelector('header button[aria-label="Minimize"]').onclick=()=>closeWindow(panel,trigger);
  panel.onkeydown=e=>{if(e.key==='Escape'){e.stopPropagation();closeWindow(panel,trigger)}};
 }
 const updateSend=()=>{send.disabled=voiceConversation||session.waiting||!msg.value.trim()};
 msg.addEventListener('input',()=>{session.draft=msg.value;controls()});
 msg.addEventListener('change',updateSend);
 send.addEventListener('pointerdown',updateSend);
 reset.onclick=()=>{session.chatId=null;session.turns=[];session.status='Ready';session.draft=msg.value='';display()};
 let editPassage=null,editTicket=0,editContext='',editGenerating=false;
 const editPane=document.createElement('section');
 editPane.className='ask-text-editor';editPane.hidden=true;
 editPane.innerHTML='<strong>Edit text</strong><small class="edit-source"></small>'+
  '<label>Instruction<input maxlength="500" aria-label="Edit instruction" value="Improve clarity. Keep my voice."></label>'+
  '<button type="button" class="edit-generate">Suggest edit</button><small class="edit-status" role="status"></small>'+
  '<label>Suggestion<textarea aria-label="Edit suggestion"></textarea></label>'+
  '<footer><button type="button" class="edit-cancel">Cancel</button><button type="button" class="edit-apply" disabled>Apply replacement</button></footer>';
  msg.before(editPane);
 const editStatus=editPane.querySelector('.edit-status'),
  generate=editPane.querySelector('.edit-generate'),apply=editPane.querySelector('.edit-apply'),
  suggestion=editPane.querySelector('textarea');
 function closeTextEdit(){
  editTicket++;editPassage=null;editGenerating=false;editPane.hidden=true;thread.hidden=false;msg.hidden=false;
 }
 function openTextEdit(){
  if(!writer()||!$('#wb'))return;
  if(session.waiting||voiceBusy||voiceConversation||editGenerating){toast('Finish the current Vi request first.');return}
  const passage=writer().edit();if(!passage)return;
  if(askBox.hidden)vi.click();
  editPassage=passage;editContext=editLocation();++editTicket;
  editPane.hidden=false;thread.hidden=true;msg.hidden=true;
  editPane.querySelector('.edit-source').textContent=passage.text;
  suggestion.value='';apply.disabled=true;
  generate.disabled=!model.value||session.waiting;
  editStatus.textContent=model.value?'Using '+model.selectedOptions[0].textContent:'Choose a model in Ask Vi first.';
  editPane.querySelector('input').focus();
 }
 edit.onclick=openTextEdit;window.viEditWriter=openTextEdit;
 function updateEditModel(){
  if(!editPassage||editPane.hidden||editGenerating)return;
  generate.disabled=!model.value||session.waiting;
  editStatus.textContent=model.value?'Using '+model.selectedOptions[0].textContent:'Choose a model in Ask Vi first.';
 }
 editPane.querySelector('.edit-cancel').onclick=closeTextEdit;
 generate.onclick=async()=>{
  if(!editPassage||!model.value||session.waiting||editGenerating)return;
  const ticket=editTicket;editGenerating=true;generate.disabled=apply.disabled=true;editStatus.textContent='Writing…';
  try{
   const r=await call('assistant-edit',{text:editPassage.text,task:editPane.querySelector('input').value,model:model.value});
   if(ticket!==editTicket)return;
   suggestion.value=r.text;apply.disabled=!r.text?.trim();editStatus.textContent='Review before applying.';
  }catch(e){if(ticket===editTicket)editStatus.textContent=e.message}
  finally{if(ticket===editTicket){editGenerating=false;generate.disabled=!model.value||session.waiting}}
 };
 suggestion.oninput=()=>{apply.disabled=editGenerating||!suggestion.value.trim()};
 apply.onclick=async()=>{
  if(!editPassage||editGenerating||!suggestion.value.trim())return;
  apply.disabled=true;
  try{await editPassage.apply(suggestion.value);closeTextEdit();toast('Text updated.')}
  catch(e){editStatus.textContent=e.message;apply.disabled=false}
 };

 // Command history remains available in Logs.
 const makeButton=(label,fn)=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=fn;return b};
 const stop=makeButton('Stop',()=>{if(voiceConversation)stopConversation();pendingController?.abort();session.status='Stopped · check Logs for any action already started.';display()});
 let activeReply=null;
 function stopVoice(){
  window.viAudio?.cancelSpeech("widget");
  if(finishVoicePlayback){const finish=finishVoicePlayback;finishVoicePlayback=null;finish(false)}
  if(widgetAudio){widgetAudio.onerror=widgetAudio.onended=null;widgetAudio.pause();window.viAudio?.releaseVoice(widgetAudio);URL.revokeObjectURL(widgetAudio.src);widgetAudio=null}
  if(activeReply){activeReply.innerHTML=iconSvg('listen');activeReply.title='Listen';activeReply=null}
  if(session.status==='Speaking')session.status='Ready';
 }
 async function playReply(text,button){
  if(window.viAudio.capturing())return toast("Finish recording before playing voice audio.");
  if(voiceConversation)stopConversation();
  endTalk();stopAssistantAudio();const wasActive=activeReply===button;
  ++speechTicket;speechPending=false;stopVoice();
  if(wasActive)return;
  const token=++speechTicket;activeReply=button;button.innerHTML=iconSvg('stop');button.title='Stop playback';speechPending=true;
  try{
   const blob=await window.viAudio.synthesize('widget',text,state.voicePrefs.voices?.[model.value]||state.voices[0]||'af_heart');
   if(token!==speechTicket)return;
   if(!blob){speechPending=false;stopVoice();return}
   widgetAudio=new Audio(URL.createObjectURL(blob));viFx.track(widgetAudio,blob);speechPending=false;session.status='Speaking';display();
   widgetAudio.onended=()=>{stopVoice();display()};
   widgetAudio.onerror=()=>{if(token===speechTicket){stopVoice();session.status='Voice playback unavailable.';display()}};
   await window.viAudio.startVoice(widgetAudio);
  }catch(e){if(token===speechTicket){speechPending=false;stopVoice();session.status=e.message;mood.textContent=session.status}}
 }
 let voiceConversation=false,voiceEpoch=0,finishVoicePlayback=null;
 function stopConversation(){voiceRequests.delete('widget');
  voiceConversation=false;voiceEpoch++;
  iconButtonLabel(voiceChat,'voice','Voice chat');voiceChat.setAttribute('aria-pressed','false');
  ++speechTicket;speechPending=false;stopVoice();
  if(recorder?.state==='recording'){discardRecording=true;recorder.stop()}
  window.viAudio?.hold("widget-talk",false);controls();
 }
 async function speakConversation(text,epoch){
  const token=++speechTicket;
  const blob=await window.viAudio.synthesize('widget',text,state.voicePrefs.voices?.[model.value]||state.voices[0]||'af_heart');
  if(!blob||!voiceConversation||epoch!==voiceEpoch||token!==speechTicket)return false;
  widgetAudio=new Audio(URL.createObjectURL(blob));viFx.track(widgetAudio,blob);session.status='Speaking';display();
  return await new Promise(resolve=>{
   finishVoicePlayback=resolve;
   widgetAudio.onended=()=>{if(finishVoicePlayback){const finish=finishVoicePlayback;finishVoicePlayback=null;finish(true)}stopVoice();display()};
   widgetAudio.onerror=()=>{stopVoice();display()};
   window.viAudio.startVoice(widgetAudio).catch(()=>{if(token===speechTicket){stopVoice();mood.textContent=session.status}});
  });
 }
 const voiceChat=makeButton('Voice chat',async()=>{
  if(voiceConversation){stopConversation();return}
  if(voiceBusy||session.waiting||!model.value||msg.value.trim()){
   toast('Choose a model and finish the current draft first.');return
  }
  if(talkMode||state.voiceMode!=='idle')return toast('End Assistant recording first.');stopAssistantAudio();voiceConversation=true;window.viAudio?.hold("widget-talk",true);voiceEpoch++;
  iconButtonLabel(voiceChat,'stop','End voice chat');voiceChat.setAttribute('aria-pressed','true');controls();
  await mic.onclick();
  if(!recorder&&voiceConversation)stopConversation();
 });
 iconButtonLabel(voiceChat,'voice','Voice chat');voiceChat.setAttribute('aria-pressed','false');voiceChat.title='Automatically send speech and read replies until stopped';
 // One turn of the voice chat: what is in the composer is sent, the reply is read, then Vi listens again.
 async function converse(){
      const epoch=voiceEpoch,turnCount=session.turns.length;
      voiceBusy=false;recorder=null;
      const decision=await voiceDecision('widget',msg.value.trim(),model.value);
      if(!voiceConversation||epoch!==voiceEpoch){voiceRequests.delete('widget');return}
      if(decision.reply){
       msg.value=session.draft='';session.status='Ready';display();
       if(await speakConversation(decision.reply,epoch)&&voiceConversation&&epoch===voiceEpoch)setTimeout(()=>{if(voiceConversation&&epoch===voiceEpoch)mic.onclick()},0);
       else stopConversation();return
      }
      msg.value=session.draft=decision.text;
      const linkedReply=await send.onclick(decision.approved===true);
      if(voiceConversation&&epoch===voiceEpoch){
       if(!linkedReply&&(session.turns.length!==turnCount+2||session.status!=='Ready')){stopConversation();return}
       const played=await speakConversation(linkedReply||session.turns.at(-1),epoch);
       if(played&&voiceConversation&&epoch===voiceEpoch)setTimeout(()=>{if(voiceConversation&&epoch===voiceEpoch)mic.onclick()},0);
       else if(voiceConversation&&epoch===voiceEpoch)stopConversation();
      }
 }
 window.viWidgetTalking=()=>voiceConversation;
 window.viWidgetChat=async text=>{
  await window.viCore.run('/ask','widget');
  for(let i=0;i<50&&!model.value;i++)await new Promise(ok=>setTimeout(ok,100));
  if(!model.value){toast('Choose a model in the Vi widget first.');return}
  if(voiceConversation||voiceBusy||session.waiting||talkMode||state.voiceMode!=='idle')return;
  stopAssistantAudio();voiceConversation=true;window.viAudio?.hold("widget-talk",true);voiceEpoch++;
  iconButtonLabel(voiceChat,'stop','End voice chat');voiceChat.setAttribute('aria-pressed','true');controls();
  if(!text){await mic.onclick();if(!recorder&&voiceConversation)stopConversation();return}
  msg.value=session.draft=text;
  try{await converse()}catch(e){session.status=e.message;stopConversation();display()}
 };
 const mic=makeButton('Microphone',async()=>{
  if(recorder&&recorder.state==='recording'){recorder.stop();return}
  if(voiceBusy||state.voiceMode!=='idle'||talkMode||window.viAudio.capturing())return;
  stopAssistantAudio();
  if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder){toast('Microphone unavailable in this browser.');return}
  voiceBusy=true;window.viAudio?.hold("widget-mic",true);
  const captureEpoch=voiceEpoch,autoEpoch=voiceConversation?voiceEpoch:null;
  ++speechTicket;speechPending=false;stopVoice();
  try{
   discardRecording=false;micStream=await navigator.mediaDevices.getUserMedia({audio:true});
   if(captureEpoch!==voiceEpoch||askBox.hidden||document.hidden||autoEpoch!==null&&(!voiceConversation||autoEpoch!==voiceEpoch)){
    micStream.getTracks().forEach(t=>t.stop());micStream=null;voiceBusy=false;window.viAudio?.hold("widget-mic",false);display();return
   }
   const chunks=[];recorder=new MediaRecorder(micStream);
   let levelContext=null;
   try{
    levelContext=new AudioContext();await levelContext.resume();
    const level=levelContext.createAnalyser();level.fftSize=512;
    levelContext.createMediaStreamSource(micStream).connect(level);
    const current=recorder;
    const widgetSamples=new Uint8Array(level.fftSize);
    const widgetMeter=()=>{
     if(current.state!=='recording'||askBox.hidden||document.hidden)return;
     level.getByteTimeDomainData(widgetSamples);
     let energy=0;for(const sample of widgetSamples)energy+=Math.abs(sample-128);
     document.documentElement.style.setProperty('--vi-audio-level',String(Math.min(1,energy/widgetSamples.length/18)));
     requestAnimationFrame(widgetMeter);
    };
    setTimeout(widgetMeter,0);
    setTimeout(()=>watchSpeechEnd(level,heard=>{if(!heard)discardRecording=true;if(current.state==='recording')current.stop()},()=>current.state==='recording'),0);
   }catch{if(levelContext)levelContext.close().catch(()=>{});levelContext=null}

   if(captureEpoch!==voiceEpoch){levelContext?.close();micStream.getTracks().forEach(t=>t.stop());micStream=null;voiceBusy=false;recorder=null;window.viAudio?.hold("widget-mic",false);display();return}
   recorder.onerror=()=>{discardRecording=true;micStream?.getTracks().forEach(t=>t.stop());micStream=null;window.viAudio?.hold('widget-mic',false)};
   recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
   recorder.onstop=async()=>{
    if(levelContext)levelContext.close().catch(()=>{});micStream?.getTracks().forEach(t=>t.stop());micStream=null;window.viAudio?.hold('widget-mic',false);iconButtonLabel(mic,'mic','Microphone');
    if(discardRecording){voiceBusy=false;recorder=null;session.status='Ready';if(voiceConversation)stopConversation();display();return}
    session.status='Transcribing…';display();
    try{
     const fd=new FormData();fd.append('file',new Blob(chunks,{type:recorder.mimeType||'audio/webm'}),'widget.webm');
     const r=await fetch('/api/voice/transcribe',{method:'POST',body:fd});const data=await r.json();
     if(!r.ok)throw Error(data.error?.message||'Transcription failed.');
     if(captureEpoch!==voiceEpoch||askBox.hidden||document.hidden||autoEpoch!==null&&autoEpoch!==voiceEpoch)return;const transcript=data.text||data.transcript||'';msg.value+=(msg.value?' ':'')+transcript;
     session.draft=msg.value;session.status='Review transcript';msg.focus();
     if(voiceConversation&&window.viIsStop(transcript)){msg.value=session.draft='';session.status='Ready';stopConversation();return}
     if(voiceConversation&&transcript.trim()){
      await converse();
     }else if(voiceConversation){stopConversation()}
    }catch(e){session.status=e.message;if(voiceConversation)stopConversation()}
    finally{voiceBusy=false;recorder=null;display()}
   };
   recorder.start();iconButtonLabel(mic,'stop','Stop recording');session.status='Listening';display()
  }catch(e){micStream?.getTracks().forEach(t=>t.stop());micStream=null;window.viAudio?.hold('widget-mic',false);voiceBusy=false;session.status=e.message;if(voiceConversation)stopConversation();display()}
 });
 iconButtonLabel(reset,'clear','Clear');iconButtonLabel(edit,'edit','Edit text');iconButtonLabel(send,'send','Send');
 reset.onclick=()=>{if(session.waiting||voiceBusy)return;stopConversation();speechTicket++;speechPending=false;stopVoice();session.turns=[];session.status='Ready';session.draft=msg.value='';display()};
 const rightControls=document.createElement('span');
 rightControls.style.cssText='display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-left:auto';
 footer.style.cssText='display:flex;align-items:center;gap:6px;flex-wrap:wrap';
 // Preserve editing and copying in the header.
 const minimize=askBox.querySelector('header button[aria-label="Minimize"]');
 rightControls.append(mic,voiceChat,send,stop);
 footer.replaceChildren(reset,rightControls);
 iconButtonLabel(stop,'stop','Stop generation');
 iconButtonLabel(mic,'mic','Microphone');iconButtonLabel(send,'send','Send');
 send.classList.add('accent');
 const resume=makeButton('Continue in Assistant',()=>transfer());
 function setWidgetIcon(button,icon,label){
  button.classList.add('widget-icon');button.innerHTML=widgetActionIcon(icon);
  button.title=label;button.setAttribute('aria-label',label);
 }
 setWidgetIcon(resume,'continue','Continue in Assistant');
 resume.classList.add('continue-assistant');
 askBox.querySelector('header button[aria-label="Minimize"]').before(resume);
 // Writer editing remains available only when a document is open.
 rightControls.prepend(edit);

 function adopt(c){
  session.savedModel=c.model_id;session.chatId=c.id;session.title=c.title;session.records=c.messages;
  session.turns=c.messages.map(m=>m.content);session.metadata=[];
  model.value=c.model_id;
  session.status=model.value?'Ready':'Model unavailable · open Assistant';
  display()
 }
 function detach(){
  session.chatId=null;session.records=null;session.metadata=[];session.turns=[];
  session.draft=msg.value='';session.status='Ready';display()
 }
 async function transfer(){
  if(moving||session.waiting||state.sending||voiceBusy||voiceConversation)return;
  if($('#message-input')?.value.trim()||state.voiceMode!=='idle')return toast('Finish your Assistant draft first.');
  moving=true;controls();
  try{
   const turns=session.turns.map((content,i)=>({role:i%2?'assistant':'user',content}));
   const {chat:c}=session.chatId?await api('/api/chats/'+encodeURIComponent(session.chatId)):
    await api('/api/widget/save',{method:'POST',body:JSON.stringify({turns,metadata:turns.map((_,i)=>session.metadata?.[i]||{}),model_id:model.value})});
   {
    if(noteGuard?.root.isConnected&&noteGuard.pending()&&!await noteGuard.save()){adopt(c);toast('Conversation saved. Finish saving Writer first.');return}
    adopt(c);state.chat=c;state.model=c.model_id;activeProject=c.project_id||'personal';historyTab='chats';
    closeWindow(askBox,vi);
    $('.nav-item[data-route="assistant"]').click();
    if($('#chat-title'))$('#chat-title').textContent=c.title;
   }
  }catch(e){toast(e.message)}finally{moving=false;controls()}
 }
 window.viResume=async()=>{
  const id=state.chat?.id;
  if(!id||moving||session.waiting||state.sending||voiceBusy||voiceConversation||talkMode)return toast('Open a saved conversation and finish the current turn first.');
  if(msg.value.trim()||(!session.chatId&&session.turns.length))return toast('Continue in Assistant or clear the widget first.');
  moving=true;
  try{
   if(askBox.hidden)vi.click();
   await models();
   const {chat:c}=await api('/api/chats/'+encodeURIComponent(id));
   adopt(c);msg.focus()
  }catch(e){toast(e.message)}finally{moving=false;controls()}
 };
 globalThis.viLinkedBusy=()=>session.chatId&&session.waiting;
 globalThis.viRefreshLinked=()=>{if(session.chatId&&session.chatId===state.chat?.id&&!state.sending&&!session.waiting)adopt(state.chat)};
 reset.onclick=()=>{if(session.waiting||moving)return;stopConversation();detach()};
 window.viEndWidgetVoice=stopConversation;window.addEventListener('pagehide',stopConversation);

 // Controls reflect the current temporary session without touching Assistant history.
 function controls(){
  if(!widgetReady)return;
  updateSend();stop.hidden=!session.waiting;
  const linked=!!session.chatId,busy=session.waiting||moving||voiceBusy||voiceConversation;
  resume.disabled=busy||!session.turns.length||!!msg.value.trim()&&!linked;
  const resumeLabel=linked?'Open in Assistant':'Continue in Assistant';
  resume.title=resumeLabel;resume.setAttribute('aria-label',resumeLabel);
  iconButtonLabel(reset,linked?'link':'clear',linked?'Detach':'Clear');
  chat.querySelector('.vi-presets').hidden=linked;

  reset.disabled=session.waiting||voiceBusy;model.disabled=busy||linked;
  msg.disabled=busy;
  mic.disabled=voiceConversation;
  voiceChat.disabled=(!voiceConversation&&(session.waiting||voiceBusy));
  stop.hidden=!session.waiting;
  if(!voiceConversation&&voiceChat.getAttribute('aria-pressed')!=='true')iconButtonLabel(voiceChat,'voice','Voice chat');
 }
 const statusObserver=new MutationObserver(controls);
 statusObserver.observe(mood,{childList:true,characterData:true,subtree:true});widgetReady=true;sync();controls();
 send.onclick=async(approved=false)=>{
  const text=msg.value.trim(),s=session,modelId=model.value;
  if(!text||s.waiting||moving||state.sending)return;
  const custom=await viTypedCommand(text,modelId);
  if(custom===true){s.draft=msg.value='';controls();return 'Command completed.'}
  if(custom){msg.value=custom;return send.onclick(approved)}
  const shortcut=studioShortcut(text);
  if(shortcut&&s.chatId){if(await viShortcut(shortcut)){s.draft=msg.value='';controls();return 'Command completed.'}return}
  if(s.chatId&&text.startsWith('/'))return toast('Unknown command.');
  if(!modelId&&!shortcut&&!text.startsWith('/'))return toast('Choose a model first.');
  const actions=[];s.metadata??=[];
  let answeredBy='';
const mark=()=>s.metadata.push({model:modelId,effect:window.viContext.effects(actions)},{model:answeredBy||actions.find(a=>a.model)?.model||modelId,actions});

  if(shortcut||text.startsWith('/')){
   const start=performance.now();viFx.log('Vi command requested · '+text.split(' ')[0]);
   s.turns.push(text);s.waiting=true;s.draft=msg.value='';display();
   try{
    const result=await runViCommand(shortcut||text);s.turns.push(result||'Command completed.');
    viFx.log('Vi command · '+text.split(' ')[0]+' · '+Math.round(performance.now()-start)+' ms · '+result.slice(0,200));
    s.status='Ready';
   }catch(e){s.turns.push(e.message);s.status=e.message;viFx.log('Vi command error · '+e.message,true)}
   finally{actions.push({action:'shortcut',status:s.status});mark();s.waiting=false;display();controls()}
   return;
  }
  if(!modelId){toast('Choose an Assistant model.');return}
  const epoch=voiceConversation?voiceEpoch:null;
  if(!await reviewStudioCommand(text,approved===true&&voiceConversation).catch(e=>{toast(e.message);return false}))return;
  if(epoch!==null&&epoch!==voiceEpoch||s.waiting||state.sending||msg.value.trim()!==text)return;
  const previous=s.turns.map((content,i)=>({role:i%2?'assistant':'user',content}));
  s.turns.push(text);s.waiting=true;s.status='Thinking…';s.draft=msg.value='';
  const started=performance.now();viFx.log('Vi request · model '+modelId);
  pendingController=new AbortController();display();
  let answer='',done=false;
  try{
   const response=await fetch(s.chatId?'/api/chat/stream':'/api/widget/stream',{method:'POST',headers:{'Content-Type':'application/json'},signal:pendingController.signal,
    body:JSON.stringify({chat_id:s.chatId,turns:s.chatId?undefined:previous,model_id:modelId,message:text,personal:window.viContext.personal(s.metadata),history:s.metadata?.map(m=>({model:m.model,read:window.viContext.reads(m.actions)})),direct_bridge:!text.startsWith('Analyze this performance snapshot.')})});
   if(!response.ok){const err=await response.json().catch(()=>({}));throw Error(err.error?.message||'Request failed ('+response.status+').')}
   const reader=response.body.getReader(),decoder=new TextDecoder();let buffer='';
   function consume(packet){
    const line=packet.split('\n').find(x=>x.startsWith('data: '));if(!line)return;
    const item=JSON.parse(line.slice(6));
    if(item.type==='delta'){answer+=item.text;s.status='Responding…';}
    if(item.type==='done')answeredBy=item.model||'';
    if(item.type==='action'){actions.push(item);s.status=item.action==='vi_core.read'?'Reading…':'Executing';viFx.log('Vi tool · '+(item.action||'tool')+' · '+(item.status||'result')+(item.application?' · '+item.application:''),item.status==='failed');}
    if(item.type==='error')throw Error(item.message);
    if(item.type==='done')done=item.status==='complete';
   }
   while(true){const {value,done:end}=await reader.read();if(end)break;
    buffer+=decoder.decode(value,{stream:true});const packets=buffer.split('\n\n');buffer=packets.pop()||'';packets.forEach(consume)}
   buffer+=decoder.decode();if(buffer.trim())consume(buffer);
   if(!done||!answer.trim())throw Error('Response incomplete. Check Logs before repeating an action.');
   s.turns.push(answer);if(!s.chatId)mark();s.status='Ready';

  }catch(e){
   s.turns.pop();s.draft=text;
   if(e.name==='AbortError'){s.status='Stopped · action may already have started. Check Logs.'}
   else{s.status=e.message}
  }finally{
   viFx.log('Vi request · '+modelId+' · '+Math.round(performance.now()-started)+' ms · '+s.status,s.status!=='Ready');
   if(s.chatId){
    try{
     const {chat:c}=await api('/api/chats/'+encodeURIComponent(s.chatId));
     const status=s.status;adopt(c);if(status!=='Ready')s.status=status;
     if(state.chat?.id===c.id){state.chat=c;if(state.route==='assistant'){renderMessages();loadChats()}}
    }catch(e){s.status='Cannot sync · check Assistant before retrying.'}
   }
   s.waiting=false;pendingController=null;display();msg.value=s.draft;controls();
  }
 };
 msg.onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();send.click()}};
 window.addEventListener("beforeunload",e=>{if(body.value||title.value||saving){e.preventDefault();e.returnValue=''}});
 const watch=new MutationObserver(()=>{
  updateWriterEdit();
  if(!askBox.hidden&&sessions.get(context())!==session)sync();
 });
 watch.observe($('#view'),{childList:true,subtree:true});
 function panelControls(box,mode){
 const head=box.querySelector('header');
 const grip=mode==='vi'?box.querySelector('.mini-vi'):document.createElement('button');
 if(mode==='vi'){head.classList.add('studio-vi-head');grip.tabIndex=0;grip.setAttribute('role','button');head.prepend(grip);box.querySelector('.presence b').remove()}
 else{grip.type='button';grip.className='pocket-resize';grip.innerHTML=iconSvg('quick')}
 // The Vi logo is named by Vi Ear: it is the listening switch as well as the grip.
 if(mode!=='vi'){grip.title='Resize (drag or use arrow keys)';grip.setAttribute('aria-label','Resize panel')}
 head.prepend(grip);grip.ondblclick=()=>{localStorage.removeItem(sizeKey());restoreSize();clamp()};
 const sizeKey=()=> 'vi.pocket.size.'+mode;
 let drag,resize;
 function setSize(width,height){
  box.style.width=Math.max(Math.min(280,innerWidth-12),Math.min(width,innerWidth-12))+'px';
  box.style.height=Math.max(Math.min(190,innerHeight-60),Math.min(height,innerHeight-60))+'px';
  box.classList.add('pocket-sized');
 }
 function restoreSize(){
  box.style.width=box.style.height='';
  box.classList.remove('pocket-sized');
  try{
   const saved=JSON.parse(localStorage.getItem(sizeKey()));const pos=JSON.parse(localStorage.getItem(sizeKey()+'.position'));if(pos?.every(Number.isFinite))clamp(...pos);
   if(Number.isFinite(saved?.width)&&Number.isFinite(saved?.height))setSize(saved.width,saved.height);
  }catch{}
 }
 function rememberSize(){
  const {width,height}=box.getBoundingClientRect();
  try{localStorage.setItem(sizeKey(),JSON.stringify({width,height}))}catch{}
 }
 function resizeFromCorner(width,height,right,bottom){
  setSize(width,height);
  if(box.style.left){const r=box.getBoundingClientRect();clamp(right-r.width,bottom-r.height)}
 }
 grip.onpointerdown=e=>{
  if(e.button!==0)return;
  const r=box.getBoundingClientRect();
  resize={x:e.clientX,y:e.clientY,width:r.width,height:r.height,right:r.right,bottom:r.bottom};
  grip.setPointerCapture(e.pointerId);e.preventDefault();
 };
 grip.onpointermove=e=>{
  if(resize)resizeFromCorner(resize.width+resize.x-e.clientX,resize.height+resize.y-e.clientY,resize.right,resize.bottom);
 };
 grip.onlostpointercapture=()=>{if(resize&&mode)rememberSize();resize=null};
 grip.onkeydown=e=>{
  if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;
  e.preventDefault();
  const r=box.getBoundingClientRect();
  resizeFromCorner(r.width+(e.key==='ArrowLeft'?16:e.key==='ArrowRight'?-16:0),
   r.height+(e.key==='ArrowUp'?16:e.key==='ArrowDown'?-16:0),r.right,r.bottom);
  rememberSize();
 };
 function clamp(x,y){
  if(box.hidden)return;const r=box.getBoundingClientRect();
  if(x===undefined&&!box.style.left)return;
  box.style.left=Math.max(4,Math.min(x??r.left,innerWidth-r.width-4))+'px';
  box.style.top=Math.max(4,Math.min(y??r.top,innerHeight-r.height-46))+'px';
  box.style.bottom=box.style.right='auto'
 }
 head.onpointerdown=e=>{if(e.target.closest('button,.mini-vi'))return;const r=box.getBoundingClientRect();drag=[e.clientX-r.left,e.clientY-r.top];head.setPointerCapture(e.pointerId)};
 head.onpointermove=e=>{if(drag)clamp(e.clientX-drag[0],e.clientY-drag[1])};
 head.onlostpointercapture=()=>{drag=null;try{localStorage.setItem(sizeKey()+'.position',JSON.stringify([box.offsetLeft,box.offsetTop]))}catch{}};
 function raise(){
  workspacePanelStack.raise(box);
 }
 box.addEventListener('pointerdown',raise);
 window.addEventListener('resize',()=>clamp());new ResizeObserver(()=>clamp()).observe(box);
 return {restoreSize,clamp,raise};
 }
 }
 const appHost=$('#app');
 const bootTools=()=>{try{mountTools()}catch(e){console.error('Studio widgets unavailable',e)}};
 if(appHost.hidden){const ready=new MutationObserver(()=>{if(!appHost.hidden){ready.disconnect();bootTools()}});ready.observe(appHost,{attributes:true,attributeFilter:['hidden']})}else bootTools();

window.addEventListener('beforeunload',e=>{if(noteGuard?.root.isConnected&&noteGuard.pending()){e.preventDefault();e.returnValue=''}});
document.addEventListener('click',async e=>{
 const b=e.target.closest('[data-route]'),g=noteGuard;
 if(!b||!g?.root.isConnected||!g.pending())return;
 e.preventDefault();e.stopImmediatePropagation();if(await g.save()&&!g.pending()&&g.root.isConnected)b.click();
},true);
}
async function init(){
  if(typeof window.viCore?.track!=="function" || !window.viCore.catalog?.length){
    window.viReportStartupError?.("Vi Core could not load. Quit the old Studio server, relaunch Vi Studio, then reload this page.");
    return;
  }
  bindNotes();
  const restore=sessionStorage.getItem('studio.restore');sessionStorage.removeItem('studio.restore');
  installErrorClose();
  try{
    serviceUI.boot();await welcome();
    try{viFx.boot();logWindow.boot()}catch(e){console.warn("Logs unavailable")}
    panels.boot();bindGlobal();bindWatcher();
    window.viMusic?.boot();
    api("/api/build").then(result=>{
      if(result.build!=="vi-studio-23")throw Error();
    }).catch(()=>toast("Restart Vi Studio to load R2.3."));
    render();
    if(restore&&restore!=='dashboard')Array.from(document.querySelectorAll('.nav-item')).find(b=>b.dataset.route===restore)?.click();
    // Keep the shell usable while optional local services are checked.
    await Promise.allSettled([health(),loadSettings(),requestModels(false)]);
    if(state.route==="dashboard")render();
    startSession().catch(e=>toast(e.message));
  }catch(error){
    window.viReportStartupError?.(error);
  }
}
init().catch(error=>window.viReportStartupError?.(error));

/* >>> vi-gm */
;/* Vi Studio · Game Master: dice animation and turn choices. No dependencies.
 *
 * ViDice.roll("1d20+5", {label, mode})  rolls here (crypto RNG) and animates. mode: "adv" | "dis" (single d20 only)
 * ViDice.show({label, expr, dice:[{sides,value,dropped?}], modifier, total?})  animates a roll made by the backend (preferred)
 * Both return a Promise<{total, modifier, dice, crit}>; crit is "crit" (natural 20), "fumble" (natural 1) or null.
 * Rolls are queued, so several calls play one after the other.
 *
 * ViChoices.mount(el, {onPick}) -> {set(choices), setBusy(bool), destroy()}
 * choices: 4 to 7 items {id?, label, tag?, roll?}. A free action is always added as choice 8 (key 8).
 * onPick({id, label, tag, roll, custom}) where custom is true for the free action.
 */
(() => {
  const SIDES = [4, 6, 8, 10, 12, 20, 100];
  const rnd = n => { const m = Math.floor(4294967296 / n) * n; let x; do { x = crypto.getRandomValues(new Uint32Array(1))[0]; } while (x >= m); return x % n + 1; };
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

  function parse(expr) {
    const m = /^\s*(\d*)d(\d+)\s*([+-]\s*\d+)?\s*$/i.exec(expr || '');
    if (!m) throw new Error('Invalid dice expression: ' + expr);
    const count = +(m[1] || 1), sides = +m[2], mod = m[3] ? +m[3].replace(/\s/g, '') : 0;
    if (!SIDES.includes(sides) || count < 1 || count > 10) throw new Error('Unsupported dice: ' + expr);
    return { count, sides, mod };
  }

  function roll(expr, o = {}) {
    const { count, sides, mod } = parse(expr);
    const two = (o.mode === 'adv' || o.mode === 'dis') && sides === 20 && count === 1;
    const dice = Array.from({ length: two ? 2 : count }, () => ({ sides, value: rnd(sides) }));
    if (two) {
      const v = dice.map(d => d.value), keep = o.mode === 'adv' ? Math.max(...v) : Math.min(...v);
      let done = false;
      dice.forEach(d => { if (!done && d.value === keep) done = true; else d.dropped = true; });
    }
    return show({ label: o.label, expr: expr + (two ? (o.mode === 'adv' ? ' with advantage' : ' with disadvantage') : ''), dice, modifier: mod }, o);
  }

  let chain = Promise.resolve();
  function show(r, o = {}) {
    const run = chain.then(() => play(r, o));
    chain = run.then(x => x.done, () => {});
    return run.then(x => x.result);
  }

  async function play(r, o) {
    const kept = r.dice.filter(d => !d.dropped), mod = r.modifier || 0;
    const total = r.total ?? kept.reduce((a, d) => a + d.value, 0) + mod;
    const n20 = kept.length === 1 && kept[0].sides === 20 ? kept[0].value : null;
    const crit = n20 === 20 ? 'crit' : n20 === 1 ? 'fumble' : null;
    const quick = reduced();

    const tray = el('div', 'vd-tray'); tray.setAttribute('role', 'status');
    const head = el('div', 'vd-head'); head.append(el('b', '', r.label || 'Roll'), el('span', '', r.expr || ''));
    const row = el('div', 'vd-row'), out = el('div', 'vd-total');
    tray.append(head, row, out);
    const faces = r.dice.map(d => {
      const slot = el('div', 'vd-slot'), die = el('div', 'vd-die' + (quick ? '' : ' vd-roll'));
      die.dataset.s = d.sides; die.style.setProperty('--t', (0.42 + Math.random() * 0.25).toFixed(2) + 's');
      die.style.animationDelay = '-' + (Math.random() * 0.5).toFixed(2) + 's';
      const face = el('span', '', '?'); die.append(face); slot.append(die); row.append(slot);
      return { d, die, face };
    });
    const checkBox=o.anchor?.closest('.gm-check');
    if(checkBox?.isConnected){
      checkBox.append(tray);
      tray.scrollIntoView({block:'nearest',inline:'nearest'});
    }else document.body.append(tray);
    void tray.offsetWidth; tray.classList.add('vd-on');

    const flicker = quick ? 0 : setInterval(() => faces.forEach(f => { if (f.die.classList.contains('vd-roll')) f.face.textContent = rnd(f.d.sides); }), 70);
    for (let i = 0; i < faces.length; i++) {
      await wait(quick ? 120 : i === 0 ? 850 : 190);
      const f = faces[i];
      f.face.textContent = f.d.value; f.die.classList.remove('vd-roll'); f.die.classList.add('vd-set');
      if (f.d.dropped) f.die.classList.add('vd-drop');
    }
    clearInterval(flicker);
    if (crit) tray.classList.add('vd-' + crit);

    const big = el('span', '', quick ? String(total) : '0'), note = el('small', '',
      [mod ? 'modifier ' + (mod > 0 ? '+' : '') + mod : '', n20 === 20 ? 'Natural 20' : n20 === 1 ? 'Natural 1' : ''].filter(Boolean).join(' · '));
    out.append(big, note); void out.offsetWidth; out.classList.add('vd-show');
    if (!quick) {
      const t0 = performance.now(), dur = 420;
      await new Promise(res => { const step = t => { const k = Math.min(1, (t - t0) / dur); big.textContent = Math.round(total * k); k < 1 ? requestAnimationFrame(step) : res(); }; requestAnimationFrame(step); });
    }
    await wait(checkBox ? 950 : 250);
    const done = (async () => { if (!checkBox) await wait(o.hold ?? 1800); tray.classList.remove('vd-on'); await wait(300); tray.remove(); })();
    return { result: { total, modifier: mod, dice: r.dice, crit }, done };
  }

  /* Prompt snippet for the GM model: paste into the system prompt. */
  const PROMPT = 'End every turn with one JSON block and nothing after it: {"choices":[{"label":"short action","tag":"combat|social|explore|risky|calm","roll":"d20+2 or null"}]}. ' +
    'Give 4 to 7 distinct choices that fit the scene. Never add a free-form option: the app adds it.';

  function mount(host, { onPick } = {}) {
    host.classList.add('vc');
    let items = [], free;
    const pick = c => onPick && onPick(c);
    function set(choices) {
      items = (choices || []).filter(c => c && c.label).slice(0, 7);
      if (items.length < 4) console.warn('ViChoices: expected 4 to 7 choices, got ' + items.length);
      host.replaceChildren();
      items.forEach((c, i) => {
        const b = el('button', 'vc-item'); b.type = 'button';
        const tags = el('span', 'vc-tags');
        if (c.tag) tags.append(el('span', 'vc-tag', c.tag));
        if (c.roll) tags.append(el('span', 'vc-tag vc-roll', c.roll));
        b.append(el('span', 'vc-key', String(i + 1)), el('span', '', c.label), tags);
        b.onclick = () => pick({ id: c.id ?? i, label: c.label, tag: c.tag || null, roll: c.roll || null, custom: false });
        host.append(b);
      });
      const row = el('div', 'vc-item vc-free'); free = el('input'); free.type = 'text'; free.maxLength = 400;
      free.placeholder = 'Something else: describe what you do'; free.setAttribute('aria-label', 'Your own action');
      const go = el('button', 'vc-go', 'Do it'); go.type = 'button';
      const send = () => { const t = free.value.trim(); if (t) { free.value = ''; pick({ id: null, label: t, tag: null, roll: null, custom: true }); } };
      go.onclick = send; free.onkeydown = e => { if (e.key === 'Enter') send(); };
      row.append(el('span', 'vc-key', '8'), free, go); host.append(row);
    }
    const onKey = e => {
      if (e.ctrlKey || e.metaKey || e.altKey || !host.isConnected || host.getAttribute('aria-busy') === 'true') return;
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
      if (e.key === '8') { e.preventDefault(); free && free.focus(); }
      else if (/^[1-7]$/.test(e.key) && items[+e.key - 1]) host.querySelectorAll('.vc-item')[+e.key - 1].click();
    };
    document.addEventListener('keydown', onKey);
    return { set, setBusy: v => host.setAttribute('aria-busy', v ? 'true' : 'false'), destroy: () => { document.removeEventListener('keydown', onKey); host.replaceChildren(); } };
  }

  window.ViDice = { roll, show, parse };
  window.ViChoices = { mount, PROMPT };
})();

/* Vi Studio · Game Master (solo play, step 1): campaigns, character sheet, checks with animated dice, journal. */
;(function(){
'use strict';
if(window.__viGm)return;window.__viGm=true;
const PACK={"name":"Star Wars","era_default":"Rebellion era: the Empire rules, the Rebellion is small and hunted.","attributes":[{"id":"might","name":"Might"},{"id":"reflex","name":"Reflex"},{"id":"grit","name":"Grit"},{"id":"wits","name":"Wits"},{"id":"insight","name":"Insight"},{"id":"presence","name":"Presence"}],"attribute_array":[3,2,1,1,0,-1],"skills":[{"id":"blasters","name":"Blasters","attr":"reflex"},{"id":"melee","name":"Melee","attr":"might"},{"id":"piloting","name":"Piloting","attr":"reflex"},{"id":"stealth","name":"Stealth","attr":"reflex"},{"id":"tech","name":"Tech","attr":"wits"},{"id":"medicine","name":"Medicine","attr":"wits"},{"id":"survival","name":"Survival","attr":"grit"},{"id":"persuasion","name":"Persuasion","attr":"presence"},{"id":"deception","name":"Deception","attr":"presence"},{"id":"perception","name":"Perception","attr":"insight"},{"id":"streetwise","name":"Streetwise","attr":"wits"},{"id":"lore","name":"Lore","attr":"wits"},{"id":"force","name":"The Force","attr":"insight"}],"dc":{"easy":8,"routine":10,"moderate":12,"hard":15,"very_hard":18,"heroic":21},"derived":{"vitality_base":12,"vitality_per_grit":2,"guard_base":10},"start_credits":200,"meters":[{"id":"light_dark","name":"Light and dark","min":-5,"max":5,"start":0,"low":"Dark","high":"Light"},{"id":"attention","name":"Imperial attention","min":0,"max":5,"start":0}],"force":{"trait":"force_sensitive","pool":3},"archetypes":[{"id":"smuggler","name":"Smuggler","summary":"A pilot with a past and a fast ship.","skill_ranks":{"piloting":2,"deception":1,"streetwise":1,"blasters":1},"gear":["blaster_pistol","comlink","padded_vest"],"trait":{"id":"always_an_exit","name":"Always an exit","text":"Once per scene the GM offers a way out of a bad spot, for a price."}},{"id":"bounty_hunter","name":"Bounty hunter","summary":"Tracks people for pay, with or without a badge.","skill_ranks":{"blasters":2,"survival":1,"perception":1,"streetwise":1},"gear":["blaster_rifle","vibroknife","comlink"],"trait":{"id":"patient_hunter","name":"Patient hunter","text":"Gain a clear lead when tracking a target you have studied."}},{"id":"rebel_operative","name":"Rebel operative","summary":"Quiet work for a hunted cause.","skill_ranks":{"stealth":2,"deception":1,"tech":1,"blasters":1},"gear":["blaster_pistol","datapad","comlink"],"trait":{"id":"cell_contact","name":"Cell contact","text":"The Rebellion has a contact on most worlds, who may help or be watched."}},{"id":"mechanic","name":"Mechanic","summary":"Keeps ships and droids alive on scrap and stubbornness.","skill_ranks":{"tech":3,"piloting":1,"lore":1},"gear":["toolkit","datapad","vibroknife"],"trait":{"id":"jury_rig","name":"Jury-rig","text":"Can attempt repairs with almost nothing, at a harder difficulty."}},{"id":"envoy","name":"Envoy","summary":"Talks for a living, in rooms where mistakes are fatal.","skill_ranks":{"persuasion":3,"lore":1,"perception":1},"gear":["datapad","comlink","padded_vest"],"trait":{"id":"silver_tongue","name":"Silver tongue","text":"Gain a clear lead when negotiating with someone who wants to be convinced."}},{"id":"hidden_adept","name":"Hidden adept","summary":"Force-sensitive and hiding it from an Empire that hunts them.","skill_ranks":{"force":2,"melee":1,"perception":1,"persuasion":1},"gear":["vibroknife","comlink"],"trait":{"id":"force_sensitive","name":"Force-sensitive","text":"Has a Force pool and access to the Force powers. Using them openly raises Imperial attention."}}],"items":[{"id":"blaster_pistol","name":"Blaster pistol","kind":"weapon","cost":150},{"id":"blaster_rifle","name":"Blaster rifle","kind":"weapon","cost":300},{"id":"vibroknife","name":"Vibroknife","kind":"weapon","cost":80},{"id":"lightsaber","name":"Lightsaber","kind":"weapon","cost":null},{"id":"padded_vest","name":"Padded vest","kind":"armor","cost":100,"guard":1},{"id":"combat_armor","name":"Combat armor","kind":"armor","cost":350,"guard":2},{"id":"comlink","name":"Comlink","kind":"gear","cost":25},{"id":"datapad","name":"Datapad","kind":"gear","cost":60},{"id":"toolkit","name":"Toolkit","kind":"gear","cost":90},{"id":"medpac","name":"Medpac","kind":"consumable","cost":50}],"scenario_seeds":[{"id":"cold_cargo","title":"Cold cargo","text":"A sealed crate that is warm to the touch and slightly too heavy. The buyer is late; someone else is on time."},{"id":"quiet_beacon","title":"The quiet beacon","text":"A dead cell's distress beacon switches on after two years of silence. Nobody who answered it last time came back."},{"id":"tarvos_debt","title":"Debt on Tarvos Station","text":"A debt you did not make comes due at a trading station where every door has a camera."}]};
const KEY='vi-studio-gm-v1';
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,6);
const fmt=n=>(n>0?'+':'')+n;
const A=PACK.attributes,SK=PACK.skills,AR=[...PACK.archetypes];
const arch=id=>AR.find(a=>a.id===id)||AR[0];
const item=id=>PACK.items.find(i=>i.id===id)||{id:id,name:String(id).replace(/^custom:/,''),kind:'story'};
const dcLabel=k=>k.charAt(0).toUpperCase()+k.slice(1).replace('_',' ');
const DEG={critical:'Critical success',strong:'Strong success',success:'Success',fail:'Failure',complication:'Complication'};
const PRIO={smuggler:['reflex','presence','wits','grit','might','insight'],bounty_hunter:['reflex','grit','might','insight','wits','presence'],
  rebel_operative:['reflex','wits','presence','insight','grit','might'],mechanic:['wits','reflex','grit','insight','presence','might'],
  envoy:['presence','wits','insight','grit','reflex','might'],hidden_adept:['insight','reflex','presence','grit','might','wits']};

AR.push(
 {id:'mandalorian',oldOnly:true,name:'Mandalorian',summary:'A clan warrior skilled in close combat, marksmanship and survival.',skill_ranks:{melee:2,blasters:2,survival:1},gear:['blaster_rifle','combat_armor','vibroknife'],trait:{id:'clan',name:'Clan training',text:'Trained to fight in armor and survive behind enemy lines.'}},
 {id:'custom',oldOnly:true,name:'Custom class',summary:'Define your role and adjust your starting scores.',skill_ranks:{perception:1,tech:1,survival:1,streetwise:1,persuasion:1},gear:['comlink','medpac','datapad'],trait:{id:'specialist',name:'Background',text:'Independent specialist.'}},
 {id:'agent',oldOnly:true,name:'Imperial Agent',summary:'Infiltrate hostile networks and uncover double agents.',skill_ranks:{deception:2,tech:2,perception:1},gear:['datapad','comlink','blaster_pistol'],trait:{id:'cover',name:'Deep cover',text:'Specializes in surveillance and false identities.'}},
 {id:'thief',oldOnly:true,name:'Thief',summary:'Slip past patrols, bypass locks and find a discreet buyer.',skill_ranks:{stealth:2,tech:2,streetwise:1},gear:['toolkit','vibroknife','comlink'],trait:{id:'bypass',name:'Light touch',text:'Trained in covert entry and theft.'}},
 {id:'republic_medic',oldOnly:true,name:'Republic Medic',summary:'Stabilize wounded allies and organize battlefield evacuations.',skill_ranks:{medicine:3,perception:1,survival:1},gear:['medpac','comlink','blaster_pistol'],trait:{id:'triage',name:'Field triage',text:'Trained to treat casualties under fire.'}},
 {id:'jedi',name:'Jedi',summary:'A guardian trained in diplomacy, perception and the Force.',
  skill_ranks:{force:2,persuasion:2,perception:1},gear:['lightsaber','comlink','medpac'],
  trait:{id:'force_sensitive',name:'Jedi training',text:'Uses the Force to protect and guide.'}},
 {id:'sith',name:'Sith',summary:'A Force wielder trained in combat and manipulation.',
  skill_ranks:{force:2,melee:2,deception:1},gear:['lightsaber','comlink','datapad'],
  trait:{id:'force_sensitive',name:'Sith training',text:'Draws on ambition and passion.'}},
 {id:'assassin',name:'Assassin',summary:'A covert specialist trained in stealth and precision.',
  skill_ranks:{stealth:3,melee:1,blasters:1},gear:['vibroknife','blaster_pistol','comlink'],
  trait:{id:'silent_step',name:'Silent step',text:'Specializes in approaching unseen.'}}
);
PRIO.mandalorian=['might','grit','reflex','insight','wits','presence'];
PRIO.custom=['might','reflex','grit','wits','insight','presence'];
PRIO.agent=['presence','wits','insight','reflex','grit','might'];
PRIO.thief=['reflex','wits','presence','insight','grit','might'];
PRIO.republic_medic=['wits','insight','grit','reflex','presence','might'];
PRIO.jedi=['insight','presence','reflex','grit','might','wits'];
PRIO.sith=['might','insight','grit','presence','reflex','wits'];
PRIO.assassin=['reflex','might','wits','insight','grit','presence'];

let gmSequence=0,draftWrites=0,draftTimer;
function gmDraftSaved(){
 draftWrites++;
 clearTimeout(draftTimer);
 draftTimer=setTimeout(()=>{gmLog('Draft · '+draftWrites+' local writes · OK',false);draftWrites=0},800);
}
let gmBatch=false;
const store=window.viGameStore({key:KEY,api,log:gmLog,notify:toast,newId:uid,busy:()=>gmBatch||!!(ui.busy||ui.playing||ui.uploading)});
let S=load(),root=null,ui={view:'home',form:null,msg:null,skill:'stealth',dc:'moderate',mode:'',busy:false};
function gmConfirm(operation,prompt){
 const approved=confirm(prompt);
 gmLog('Confirmation · '+operation+(approved?' · Approved':' · Cancelled'),false);
 return approved;
}
function gmLog(label,bad=true){
  try{if(typeof viFx!=='undefined')viFx.log('Game Master · '+label,bad,true)}catch{/* Logs never block a save. */}
}
function load(){try{const s=store.load();if(s&&s.v===1&&Array.isArray(s.campaigns)){gmLog('Campaigns · Read local storage · OK',false);return s}
 if(s)gmLog('Campaigns · Invalid local data');else gmLog('Campaigns · Empty local storage',false)}catch(e){gmLog('Campaigns · Could not read browser storage')}return{v:1,campaigns:[],current:null}}
function save(operation='Campaign save'){
 if(gmBatch)return true;
 const started=Date.now();
 try{store.write(S);
  if(operation==='draft')gmDraftSaved();
  else gmLog((typeof operation==='string'?operation:'Campaign save')+' · Local · '+(Date.now()-started)+' ms · OK',false);
  return true}catch(e){gmLog(e.name==='QuotaExceededError'?'Save · Browser storage full':'Save · Browser storage unavailable');ui.msg={bad:1,t:'Could not save: browser storage is unavailable.'}}}
const cur=()=>S.campaigns.find(c=>c.id===S.current);

/* views */
const opt=(rows,sel)=>rows.map(r=>'<option value="'+esc(r[0])+'"'+(String(r[0])===String(sel)?' selected':'')+'>'+esc(r[1])+'</option>').join('');
const msg=()=>ui.msg?'<p class="'+(ui.msg.bad?'gm-err':'gm-ok')+'" role="alert">'+esc(ui.msg.t)+'</p>':'';
const worlds={
  custom:['Custom setting','',''],
  dnd:['Dungeons & Dragons','The impossible coin','A messenger disappears beneath the city. The only clue is a coin minted tomorrow.'],
  middle:['Middle-Earth','The last ford','The ford is rising. A wounded courier begs you to carry a sealed letter across.'],
  starwars:['Star Wars','Cold cargo','The buyer is late. A patrol arrives at the hangar just as your cargo starts humming.'],
  cyberpunk:['Cyberpunk','Dead drop','Your contact has vanished. Their implant is still broadcasting from a locked lift.'],
  scifi:['Sci-fi','Lost signal on Io','Your airlock opens on its own. A distress signal is coming from beneath your landing gear.'],
  mystery:['Mystery','The silent witness','The chief witness slides you a ticket and abruptly denies ever seeing you.'],
  horror:['Horror','The room upstairs','Someone upstairs knocks three times. The floor plan shows no room above you.']
};
const quick={world:'starwars',tone:'epic',duration:'campaign',lines:'',veils:''};
const tones=[['epic','Epic'],['dark','Dark'],['light','Light']];
const durations=[['oneshot','One-shot · ~15 min'],['campaign','Campaign']];
const worldOf=c=>worlds[c.setup?.world] || worlds.starwars;
const gameState=c=>c.worldState || {location:'',objective:'',npcs:[],factions:[],keys:[],clock:0};
const activeCampaigns=()=>S.campaigns.filter(c=>!c.archivedAt);
function campaignDate(c){
 return Math.max(0,...[c.lastPlayedAt,c.created,c.scene?.at(-1)?.t,c.hostTurns?.at(-1)?.t,c.journal?.[0]?.t].filter(t=>Number.isFinite(t)&&t>0&&t<8640000000000000));
}
const latest=()=>activeCampaigns().slice().sort((a,b)=>campaignDate(b)-campaignDate(a))[0];
function campaignDateLabel(c){const t=campaignDate(c);return t?new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'}).format(t):'Date not recorded'}
const gmPrefs={provider:['auto','ollama','gemini'],language:['English','Français'],speech:['manual','off']};
function gmPreference(key){try{const v=localStorage.getItem('vi.gm.default.'+key);if(gmPrefs[key].includes(v))return v}catch{}return gmPrefs[key][0]}
const newGMAnswers=()=>({language:gmPreference('language'),provider:gmPreference('provider')});
function gmIcon(name){
 const paths={export:'M12 15V3m-5 5 5-5 5 5M4 16v5h16v-5',import:'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',settings:'M4 6h16M4 12h16M4 18h16M8 3v6m8 0v6m-6 0v6',add:'M12 4v16M4 12h16',folder:'M3 7h7l2 3h9v10H3z',file:'M5 3h10l4 4v14H5zM14 3v5h5M8 12h8m-8 4h6',book:'M12 6Q7 3 3 5v15q4-2 9 1 5-3 9-1V5q-4-2-9 1v15',right:'m10 5 7 7-7 7',back:'M20 12H4m7-7-7 7 7 7',up:'m6 15 6-6 6 6',down:'m6 9 6 6 6-6',listen:'M3 10v4h4l5 4V6l-5 4H3zm13-1a5 5 0 0 1 0 6m2-8a8 8 0 0 1 0 10',stop:'M6 6h12v12H6z'};
 return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+(paths[name]||'')+'"/></svg>';
}
function gmCover(value){return typeof value==='string'&&value.length<=180000&&/^data:image\/jpeg;base64,[a-z0-9+/=]+$/i.test(value)?'<img alt="" class="gm-cover" src="'+value+'">':''}
function coverField(x){
 return '<label>Cover image (optional) · JPEG or PNG<input type="file" data-setting-cover accept="image/jpeg,image/png"></label>'+
 (gmCover(x.cover)?'<div class="gm-cover-edit">'+gmCover(x.cover)+libraryButton('remove-cover','','Remove cover')+'</div>':'');
}
async function readCover(x,file){
 if(!file||ui.uploading)return;
 ui.uploading=true;
 try{
  if(!['image/jpeg','image/png'].includes(file.type)||file.size>8*1024*1024)throw Error();
  const bitmap=await createImageBitmap(file);
  try{
   const scale=Math.min(1,640/Math.max(bitmap.width,bitmap.height));
   const cv=document.createElement('canvas');cv.width=Math.max(1,Math.round(bitmap.width*scale));cv.height=Math.max(1,Math.round(bitmap.height*scale));
   const ctx=cv.getContext('2d');ctx.fillStyle='#101b28';ctx.fillRect(0,0,cv.width,cv.height);ctx.drawImage(bitmap,0,0,cv.width,cv.height);
   const image=cv.toDataURL('image/jpeg',.72);if(!gmCover(image))throw Error();
   x.cover=image;ui.msg=null;
  }finally{bitmap.close()}
 }catch{ui.msg={bad:1,t:'Choose a readable JPEG or PNG under 8 MB.'}}
 finally{ui.uploading=false;render()}
}
function useWorld(id){
 const prefs=changes(id);
 if(prefs.name)Object.assign(quick,{tone:prefs.tone,duration:prefs.duration,lines:prefs.lines,veils:prefs.veils});
}
let selectedDefaults=false;
function launchBar(){
 if(!selectedDefaults){useWorld(quick.world);selectedDefaults=true}
 const choices=worldOptions();
 if(!choices.some(row=>row[0]===quick.world))quick.world=choices[0]?.[0]||'custom';
 return '<section class="gm-card gm-launch" aria-label="Game settings"><h3>Game settings</h3>'+
 '<label>Setting<select data-quick="world">'+opt(choices,quick.world)+'</select></label>'+
 '<div class="gm-row gm-launch-pair"><label>Tone<select data-quick="tone">'+opt(tones,quick.tone)+'</select></label>'+
 '<label>Length<select data-quick="duration">'+opt(durations,quick.duration)+'</select></label></div>'+
 '<label>Default narrator<select data-gm-default="provider">'+opt([['auto','Auto'],['ollama','Local · Ollama'],['gemini','Cloud · Open WebUI']],gmPreference('provider'))+'</select></label>'+
 '<label>Default language<select data-gm-default="language">'+opt(gmPrefs.language.map(v=>[v,v]),gmPreference('language'))+'</select></label>'+
 gmProfilePicker(false)+'<label>Auto routing<select data-gm-routing>'+opt([['cloud','Cloud first'],['local','Local first'],['local-only','Local only']],gmAutoOrder())+'</select></label>'+
 '<label>Narration audio<select data-gm-default="speech">'+opt([['manual','Read aloud on demand'],['off','Disabled']],gmPreference('speech'))+'</select></label>'+
 '<small class="gm-muted">Narrator and language defaults apply to new games. Profile, routing and audio are global. Choose the model and rules in your campaign.</small>'+
 '</section>';
}
const eras=[
 ['Old Republic','From the Mandalorian advance to a fragile peace with the Sith, wars divide the Jedi and turn yesterday’s allies into enemies.'],
 ['Galactic Republic','From the first frontier beacons to the battlefields of the Clone Wars, the Jedi struggle to hold a changing Republic together.'],
 ['Galactic Empire','Star Destroyers loom over occupied worlds. A forged pass, a quiet act of defiance or a single betrayal can decide the fate of a rebel cell.'],
 ['New Republic','The Empire has fallen, but its warlords still control distant systems. On the frontier, fragile alliances hold a new government together.']
];
const periods=[
 {name:'Mandalorian Wars',dates:'3976–3960 BBY',context:"The Mandalorian Neo-Crusaders, led by Mandalore the Ultimate, sweep across the Outer Rim. The Republic is overwhelmed, yet the Jedi Council refuses to intervene, fearing the Dark Side's influence.",
 atmosphere:"Total, brutal, and desperate warfare. A deep moral rift divides the Jedi loyal to the Council (urging caution) from the Revanchists, led by Revan and Malak, who shatter dogma to save the galaxy."},
 {name:"Revan's Empire",dates:'3959–3956 BBY',context:"One year after the Mandalorian defeat, Revan and Malak return from the Unknown Regions… as Sith Lords. Using the Star Forge, an ancient super-factory, they raise a massive fleet and turn a large portion of Republic veterans against their own government.",
 atmosphere:"An exhausted galaxy, barely recovered from one war, plunged straight back into chaos. The enemy is no longer a foreign invader, but former allies, friends, and Jedi protectors. It is an era of paranoia, betrayal, and colossal naval battles."},
 {name:'Galactic Cold War',dates:'3653–3642 BBY',context:"Three hundred years after Revan, the true Sith Empire—hidden for centuries under Emperor Vitiate—strikes the Republic and sacks Coruscant. A fragile truce (the Treaty of Coruscant) freezes the frontlines, splitting the galaxy between two superpowers.",
 atmosphere:"More politicized, peace is a facade: spies, smugglers, bounty hunters, and rogue factions thrive in the gray zones, while the Jedi and Sith Academies rebuild full armies."}
];
periods.push(...[{"era": 1, "name": "The High Republic", "dates": "c. 382–228 BBY", "classes": ["nihil_marauder", "jedi", "hunter", "republic_pathfinder", "bounty_hunter", "smuggler"], "context": "Republic Pathfinders chart hyperspace lanes alongside the Jedi. In the later frontier years, the Nihil turn those routes into weapons. For the main Nihil conflict, start around 232–228 BBY.", "atmosphere": "A beacon comes online and a hundred worlds feel closer. Then the first distress call reaches it."}, {"era": 1, "name": "The Galactic Crisis", "dates": "24–22 BBY", "classes": ["dark_jedi", "jedi", "separatist_agent", "republic_agent", "thief", "mechanic", "bounty_hunter", "smuggler"], "context": "Count Dooku rallies systems to leave the Republic. As the Senate debates an army, the Jedi shuttle between failing negotiations, unaware of the Sith design behind the crisis.", "atmosphere": "In the Senate corridors, a missing witness can cost a sector its peace. Every delegation has a price and someone is keeping receipts."}, {"era": 1, "name": "The Clone Wars", "dates": "22–19 BBY", "classes": ["dark_jedi", "jedi", "separatist_agent", "clone_trooper", "thief", "mechanic", "bounty_hunter", "smuggler"], "context": "After Geonosis, Jedi generals lead clone troops against Separatist droid armies. Neutral systems face pressure from both sides as emergency powers reshape the Republic.", "atmosphere": "Gunships skim the rooftops. The clones know each other by name, and every order to hold the line costs someone a friend."}, {"era": 2, "name": "The Imperial Consolidation", "dates": "19–5 BBY", "classes": ["inquisitor", "jedi_survivor", "isb_agent", "partisan_fighter", "thief", "mechanic", "bounty_hunter", "smuggler"], "context": "Order 66 has scattered the surviving Jedi. The Empire phases out clone units, hunts Separatist holdouts and brings independent worlds under military rule.", "atmosphere": "Old uniforms disappear overnight. A chain code, an overheard name or a familiar lightsaber hilt can bring the authorities to your door."}, {"era": 2, "name": "The Age of Rebellion", "dates": "5–0 BBY", "classes": ["inquisitor", "force_sensitive", "isb_agent", "rebel_spy", "thief", "mechanic", "bounty_hunter", "smuggler"], "context": "Isolated resistance cells begin to coordinate. As the Rebel Alliance takes shape, evidence of a secret Imperial weapons project surfaces piece by piece.", "atmosphere": "A stolen manifest changes hands in a crowded market. Somewhere above, a fleet is waiting for one coded signal."}, {"era": 2, "name": "The Galactic Civil War", "dates": "0–5 ABY", "classes": ["inquisitor", "force_sensitive", "isb_agent", "rebel_fighter", "thief", "mechanic", "bounty_hunter", "smuggler"], "context": "Yavin proves the Empire can bleed. The Alliance fights to keep its bases hidden until Endor fractures Imperial command in 4 ABY. The war reaches Jakku a year later. Treat an Inquisitor as a rare surviving operative.", "atmosphere": "Hope travels faster than the fleet. Every liberated port risks retaliation, and every evacuation is a race against the next blockade."}, {"era": 3, "name": "The Imperial Remnant", "dates": "5–9 ABY", "classes": ["dark_cultist", "jedi_apprentice", "death_trooper", "ranger", "thief", "mandalorian", "bounty_hunter", "smuggler"], "context": "After Jakku and the Galactic Concordance, Imperial commanders carve out hidden strongholds. The New Republic pursues fugitives while local governors quietly bargain with them.", "atmosphere": "A peace treaty hangs in the customs office. Outside, the same soldiers collect the toll beneath a different flag."}, {"era": 3, "name": "The Outer Rim Frontier", "dates": "9–12 ABY", "classes": ["dark_cultist", "jedi_apprentice", "death_trooper", "ranger", "thief", "mandalorian", "bounty_hunter", "smuggler"], "context": "New Republic patrols cover vast distances with too few ships. Syndicates, Mandalorian clans and independent settlements negotiate their own uneasy borders.", "atmosphere": "A lonely landing pad, a cantina full of witnesses and a bounty nobody wants to claim. Your reputation usually arrives first."}, {"era": 3, "name": "The First Order", "dates": "c. 28–34 ABY", "classes": ["trooper", "jedi", "spy", "ranger", "thief", "mechanic", "bounty_hunter", "smuggler"], "context": "As the Senate divides, the First Order emerges from the Unknown Regions. Leia builds the Resistance to investigate its growing military reach. A Jedi after the destruction of Luke’s temple must be an isolated survivor or independent student.", "atmosphere": "Cargo records vanish and border posts fall silent. In the capital, diplomats still insist the peace will hold."}]);
const availablePeriods=f=>periods.filter(p=>eras[p.era||0]===f.era);
const pathsByWorld={
 middle:[
 ['The Fall of Arthedain','T.A. 1974–1975','The Witch-king has taken Fornost. Refugees flee across the ice while Lindon waits for sails from Gondor. A winter journey through a kingdom losing its roads, its records and its king.','west'],
 ['The Long Twilight','T.A. 2965–2977','Bard’s Dale trades with Erebor again, but the forest paths are closing. Carry news between scattered hearths, bargain for shelter and learn what stirs behind the walls of Dol Guldur.','wild'],
 ['The War of the Ring','T.A. 3018–3019','The Nine ride abroad. As the great hosts gather, an unguarded bridge or a warning delivered at dawn could save a village the chronicles will never mention.','ring']],
 cyberpunk:[
 ['Blade Runner','Los Angeles · 2037','Rain washes the ash off the towers of the Wallace Corporation. A Nexus-9 can carry a badge and a childhood that belongs to someone else. Work a case across crowded precincts and abandoned districts. Decide what evidence to put on record.','br'],
 ['Night City','2077','The corporations own the skyline. Below it, fixers trade in favors, ripperdocs install second chances and every crew wants a way into the Afterlife. Take a contract, choose your approach and live with the fallout.','nc']]
};
const systems={
 me:{names:['Strength','Heart','Wits'],values:[6,5,3],min:2,max:7,die:12,dc:[8,10,12,14,16,18],money:'Silver pennies',pressure:'Shadow',
 skills:'melee:0 archery:2 travel:0 healing:1 courage:1 persuasion:1 lore:2 perception:2 stealth:2',
 rules:'Vi rules · d12 + attribute + training. Trained heroes add a d6. A failed story check adds Shadow and advances Peril. At 3 Shadow you suffer −1. A successful Courage check lifts one Shadow. Combat failure costs 2 Endurance.',
 roles:[
 ['Warden',0,'melee travel','Spear|Round shield','Hold a crossing or escort travellers.'],
 ['Scholar',2,'lore healing','Herb pouch|Old maps','Read old scripts and tend wounds.'],
 ['Champion',0,'melee courage','Long sword|Mail','Stand firm when others falter.'],
 ['Messenger',1,'persuasion travel','Sealed letters|Travel cloak','Carry news and win an audience.'],
 ['Scout',2,'archery stealth','Bow|Hunting knife','Move unseen and pick out a distant target.'],
 ['Counsellor',1,'courage persuasion','Staff|Token of friendship','Rally a company and settle disputes.']]},
 br:{names:['Strength','Agility','Intelligence','Empathy'],values:[5,4,3,2],min:2,max:5,die:6,dc:[7,9,11,13,15,17],money:'Chinyen',pressure:'Stress',
 skills:'melee:0 firearms:1 stealth:1 driving:1 investigation:2 forensics:2 technology:2 empathy:3 interrogation:3',
 rules:'Vi noir rules · 2d6 + attribute + training. Failure adds Stress and advances Exposure. At 3 Stress take −1. Successful Empathy eases one Stress. Failed combat costs 2 HP. A failed investigation still reveals a lead at a price.',
 roles:[
 ['Blade Runner',1,'firearms investigation','Blaster|Spinner pass','Track a suspect across precinct boundaries.'],
 ['Analyst',2,'forensics technology','ESPER terminal|Evidence kit','Reconstruct a scene from damaged records.'],
 ['Interrogator',3,'interrogation empathy','Recorder|Case files','Test testimony without assuming guilt.'],
 ['Enforcer',0,'melee firearms','Protective vest|Sidearm','Protect witnesses during an extraction.'],
 ['Street Contact',3,'stealth empathy','Burner handset|Forged papers','Find safe passage through the underground.'],
 ['Memory Specialist',2,'investigation technology','Memory reader|Optical archive','Trace the origin of an implanted memory.']]},
 nc:{names:['Body','Reflexes','Technical Ability','Intelligence','Cool'],values:[6,5,4,4,3],min:3,max:6,die:10,dc:[7,9,11,13,15,17],money:'Eurodollars',pressure:'Heat',
 skills:'melee:0 athletics:0 firearms:1 driving:1 engineering:2 explosives:2 quickhacking:3 breach:3 persuasion:4 stealth:4',
 rules:'2077 build · start at 3 and allocate 7 points, maximum 6. Vi checks use d10 + attribute + training. A failed story check raises Heat and Exposure. At 3 Heat take −1. Successful Stealth drops Heat by one. Combat failure costs 2 HP. Quickhacking requires a cyberdeck.',
 roles:[
 ['Solo',0,'melee athletics','Gorilla Arms|Armoured jacket','Break through obstacles and fight up close.'],
 ['Netrunner',3,'quickhacking breach','Cyberdeck|Optical scanner','Breach a local subnet and deploy quickhacks.'],
 ['Techie',2,'engineering explosives','Toolkit|EMP grenade','Rewire a device or improvise a distraction.'],
 ['Gunslinger',1,'firearms driving','Power pistol|Kerenzikov','Shoot on the move and escape a tail.'],
 ['Fixer',4,'persuasion stealth','Encrypted shard|Smartphone','Negotiate a contract and disappear quietly.'],
 ['Shinobi',1,'melee stealth','Katana|Optical camo','Cross a guarded floor without raising the alarm.']]}
};
pathsByWorld.dnd=[
 ['AD&D 2e · 2.5 style','Sword Coast · 1368–1369 DR','Iron breaks in the hands of caravan guards. Merchants hoard sound steel and Amnian patrols mass along the border. Follow the coast south as the guilds of Athkatla trade secrets for favours.','ad2'],
 ['D&D 3.5','Neverwinter · 1374 DR','In the wake of war with Luskan, Neverwinter needs builders, scouts and discreet agents. Beyond its walls the Mere of Dead Men is stirring, and old Illefarn ruins draw rival expeditions.','dd35'],
 ['D&D 5e','Baldur’s Gate · 1492 DR','Refugees crowd the roads from Elturel. The Flaming Fist guards the gates while rival patriars, cults and smugglers compete for power along the Chionthar.','dd5']
];
const classicRaces=['Human','Dwarf','Elf','Gnome','Half-Elf','Half-Orc','Halfling'];
const diceRaces={ad2:classicRaces,dd35:[...classicRaces,'Aasimar','Tiefling','Drow','Duergar','Deep Gnome','Wood Elf','Sun Elf','Strongheart Halfling'],dd5:[...classicRaces,'Dragonborn','Drow','Githyanki','Tiefling']};
const diceRoles={
 Fighter:[0,10,'athletics perception','Longsword|Chain mail|Shield','Hold the line with armour and steel.'],
 Ranger:[1,10,'survival archery','Longbow|Leather armour|Shortsword','Track prey and strike from cover.'],
 Paladin:[0,10,'persuasion religion','Longsword|Chain mail|Holy symbol','Defend a sworn oath and confront the undead.'],
 Barbarian:[0,12,'athletics survival','Greataxe|Hide armour','Break enemy lines in a rage.'],
 Bard:[5,8,'performance persuasion','Lute|Rapier|Leather armour','Turn song and gossip into influence.'],
 Cleric:[4,8,'religion healing','Mace|Scale mail|Holy symbol','Channel divine magic and tend the wounded.'],
 Druid:[4,8,'survival healing','Quarterstaff|Leather armour|Mistletoe','Read the wild and call on nature.'],
 Monk:[1,8,'athletics stealth','Quarterstaff|Robes','Fight unarmed with discipline and speed.'],
 Rogue:[1,8,'stealth locks','Shortsword|Leather armour|Thieves’ tools','Scout ahead and disable traps.'],
 Wizard:[3,6,'arcana investigation','Spellbook|Quarterstaff|Robes','Study spells and decipher ancient wards.'],
 Sorcerer:[5,6,'arcana persuasion','Dagger|Arcane focus','Shape magic through innate power.'],
 Warlock:[5,8,'arcana deception','Arcane focus|Leather armour','Draw power from a dangerous pact.']
};
diceRoles.Thief=diceRoles.Rogue;diceRoles.Mage=diceRoles.Wizard;
diceRoles.Illusionist=[3,4,'arcana deception','Spellbook|Dagger','Weave illusions and misdirection.'];
const classicClasses={Human:'Fighter Ranger Paladin Barbarian Bard Cleric Druid Monk Thief Mage Sorcerer',Dwarf:'Fighter Barbarian Cleric Thief',Elf:'Fighter Ranger Thief Mage Sorcerer',Gnome:'Fighter Cleric Thief Illusionist','Half-Elf':'Fighter Ranger Bard Cleric Druid Thief Mage Sorcerer','Half-Orc':'Fighter Barbarian Cleric Thief',Halfling:'Fighter Cleric Thief'};
const isDn=key=>['ad2','dd35','dd5'].includes(key);
const narrativeModes={free20:['d20',20,[6,9,12,15,18,21]],free10:['d10',10,[4,6,8,10,12,14]],free6:['2d6',6,[5,7,9,11,13,15]]};
const skillList='melee:0 athletics:0 archery:1 stealth:1 locks:1 endurance:2 arcana:3 investigation:3 religion:3 perception:4 survival:4 healing:4 persuasion:5 deception:5 performance:5';
for(const key of Object.keys(diceRaces)){
 const old=key==='ad2',third=key==='dd35';
 const names=old?[...new Set(Object.values(classicClasses).join(' ').split(' '))]:Object.keys(diceRoles).slice(0,12);
 systems[key]={names:['Strength','Dexterity','Constitution','Intelligence','Wisdom','Charisma'],values:[15,14,13,12,10,8],min:8,max:third||old?18:15,die:20,money:'Gold',pressure:'Danger',skills:skillList,
 dc:old?[12,11,10,9,8,7]:[5,8,12,15,20,25],
 rules:'Vi adaptation · Level 1. '+(old?'Attacks need d20 + bonus ≥ THAC0 − enemy AC. Lower AC is better. Other checks roll at or under the adjusted ability on d20.':third?'Attack with d20 + base attack + ability vs AC. Trained skills add 4 ranks. Fortitude, Reflex and Will use class saves.':'Attack with d20 + ability + 2 proficiency vs AC. Trained skills add 2. Advantage and disadvantage keep the higher or lower d20.')+' Story attacks target a single foe. A survivor retaliates. Other failures advance danger. Spells, travel and features are adjudicated by the GM.',
 roles:names.map(n=>{const [i,,skills,gear,t]=diceRoles[n];return [n,i,skills,gear,t]})};
}
for(const [id,[label,die,dc]] of Object.entries(narrativeModes)){
 systems[id]={names:['Might','Agility','Mind','Presence'],values:[4,3,2,1],min:1,max:5,die,dc,money:'Funds',pressure:'Pressure',
 skills:'melee:0 athletics:0 ranged:1 stealth:1 investigation:2 technology:2 perception:2 persuasion:3 deception:3 empathy:3',
 rules:label+' + attribute + training vs difficulty. A failed story roll increases pressure. At 3 pressure take −1. A successful Empathy check relieves one point.',roles:[]};
}

for(const [key,r] of Object.entries(systems)){
 r.skills=r.skills.split(' ').map(pair=>{const [id,i]=pair.split(':');return {id,name:id[0].toUpperCase()+id.slice(1),attr:r.names[i]}});
 r.dc=Object.fromEntries(Object.keys(PACK.dc).map((k,i)=>[k,r.dc[i]]));
 r.items=[...new Set(r.roles.flatMap(row=>row[3].split('|')))].map(name=>({name,id:'custom:'+name}));
 r.classes=r.roles.map(([name,primary,skills,gear,summary],i)=>{
  const id=key+'_'+i;
  AR.push({id,name,primary,oldOnly:true,summary,trait:{id,name:'Specialty',text:summary},gear:gear.split('|').map(v=>'custom:'+v),skill_ranks:Object.fromEntries(skills.split(' ').map(v=>[v,2]))});
  return id;
 });
}
const {validateStar,combatLoss,profile,gear,validateProfile,effectiveAC,protection,tickCover,coverBonus,checks,mod,guard,preset,newSheet,weapon,diceTarget,exchange,canRoll,rollCheck,describeCheck,customRoll,actionRoll}=
 globalThis.ViGmRules.create({PACK,systems,PRIO,arch,item,isDn,fmt});
// Older D&D sheets already include their starting armor in AC.
function restoreLoadout(sh){
 if(!sh||!isDn(sh.system)||sh.baseProtection!=null||!Array.isArray(sh.inv))return;
 const initial=arch(sh.arch);
 if(initial.id!==sh.arch)return;
 sh.worn={...sh.worn};
 for(const id of initial.gear){
  const spec=gear(sh,id);
  if(spec.guard&&sh.inv.some(i=>i.id===id&&i.qty>0))sh.worn[spec.kind]??=id;
 }
 sh.baseProtection=protection(sh);
}
for(const c of S.campaigns){
 restoreLoadout(c.sheet);
 for(const player of c.hostPlayers||[])restoreLoadout(player.sheet);
}
function pointCost(key,n){
 if(key==='dd5')return [0,1,2,3,4,5,7,9][n-8];
 if(key==='dd35')return prices[n-8];
 return n-systems[key].min;
}
function ancestry(f){
 const names=systems[f.system].names;
 if(f.system==='dd5'){
  const high=f.plusTwo||names[arch(f.arch).primary],other=f.plusOne&&f.plusOne!==high?f.plusOne:'Constitution';
  return {[high]:2,[other===high?'Dexterity':other]:1};
 }
 const old=f.system==='ad2',n=old?1:2;
 const shifts={Dwarf:[2,5],Elf:[1,2],Halfling:[1,0],Gnome:[old?3:2,old?4:0],'Half-Orc':[0,3],Drow:[1,2],'Wood Elf':[0,3],'Sun Elf':[3,2],Tiefling:[1,5],Duergar:[2,5],'Strongheart Halfling':[1,0]};
 const pair=shifts[f.species];
 const changes=pair?{[names[pair[0]]]:n,[names[pair[1]]]:-n}:{};
 if(f.species==='Half-Orc')Object.assign(changes,old?{Constitution:1,Intelligence:-2}:{Charisma:-2});
 if(f.species==='Aasimar')Object.assign(changes,{Wisdom:2,Charisma:2});
 if(f.species==='Tiefling')changes.Intelligence=2;
 if(f.species==='Drow')Object.assign(changes,{Charisma:2,Intelligence:2});
 if(f.species==='Deep Gnome')Object.assign(changes,{Dexterity:2,Wisdom:2,Strength:-2,Charisma:-4});
 return changes;
}
function diceSheet(f){
 const sh=realmSheet(f),n=arch(f.arch).name,old=f.system==='ad2',third=f.system==='dd35';
 sh.baseScores={...sh.scores};
 for(const [k,v] of Object.entries(ancestry(f)))sh.scores[k]+=v;
 sh.attrs=Object.fromEntries(Object.entries(sh.scores).map(([k,v])=>[k,Math.floor((v-10)/2)]));
 const a=sh.attrs,war=['Fighter','Ranger','Paladin','Barbarian'].includes(n);
 const hd=(old?{Mage:4,Thief:6,Bard:6,Sorcerer:4}:third?{Wizard:4,Sorcerer:4,Warlock:6,Rogue:6,Bard:6,Ranger:8}:{})[n]||diceRoles[n]?.[1]||8;
 sh.hp=sh.hpMax=Math.max(1,hd+(old?Math.max(-1,sh.scores[profile(sh).hpAttr]-14):a[profile(sh).hpAttr]));
 const heavy=['Fighter','Paladin'].includes(n),leather=sh.inv.some(i=>i.id.includes('Leather'));
 const dex=profile(sh).defAttr;
 sh.ac=old?(heavy?4:leather?8:n==='Cleric'?6:10)-Math.max(0,sh.scores[dex]-14):third?(heavy?17:leather?12:n==='Cleric'?14:10)+Math.min(heavy?2:6,a[dex]):heavy?18:n==='Cleric'?14+Math.min(2,a[dex]):(leather?11:10)+a[dex];
 sh.worn={};
 for(const i of sh.inv){const spec=gear(sh,i.id);if(spec.guard)sh.worn[spec.kind]=i.id}
 sh.baseProtection=protection(sh);
 sh.bab=old?0:third?Number(war):2;
 sh.thac0=old?20:undefined;
 sh.damage=['Mage','Illusionist','Sorcerer','Wizard'].includes(n)?4:war?8:6;
 if(third)for(const id in sh.skills)sh.skills[id]*=profile(sh).training/2;
 if(third){
 sh.skills.fortitude=war||['Cleric','Druid','Monk'].includes(n)?2:0;
 sh.skills.reflex=['Bard','Rogue','Monk','Ranger'].includes(n)?2:0;
 sh.skills.will=['Bard','Wizard','Sorcerer','Druid','Monk','Warlock','Cleric'].includes(n)?2:0;
 }
 return sh;
}
systems.dd35.skills.push({id:'fortitude',name:'Fortitude',attr:'Constitution'},{id:'reflex',name:'Reflex',attr:'Dexterity'},{id:'will',name:'Will',attr:'Wisdom'});
const templateFields={
 name:['Setting name',60,'Name your world'],period:['Period / place',80,'Year, city or alternate timeline'],description:['World & atmosphere',1600,'What is normal here? What has just changed?'],stakes:['Factions & conflict',600,'Who wants what, and who stands in their way?'],opening:['Opening premise',500,'Optional. Leave blank for the GM to decide.'],rules:['GM instructions & house rules',1500,'Powers, limits, social customs and consequences. The GM interprets this text. Dice and HP use the controls below.'],origins:['Origins / species',400,'Comma-separated, e.g. Human, Android'],money:['Currency',24,'Funds'],lines:['Lines · exclude',500,'Never include…'],veils:['Veils · offscreen',500,'Fade to black…']
};
const settingsList=()=>Array.isArray(S.settings)?S.settings:[];
const cloneData=x=>JSON.parse(JSON.stringify(x));
function blankRole(name=''){return {name,description:'',focus:'Mind',skill:'investigation',gear:''}}
function newSetting(world){
 const starter={scifi:['Sci-fi','A frontier of scattered colonies, long delays and fragile supply lines.'],mystery:['Mystery','A close-knit town where every witness is protecting someone.'],horror:['Horror','An isolated community. Something impossible has become routine.']}[world]||['',''];
 return {name:starter[0],period:'',description:starter[1],stakes:'',opening:'',rules:'',origins:'Human',money:'Funds',lines:quick.lines,veils:quick.veils,system:'free20',level:'moderate',cost:'1',tone:quick.tone,duration:quick.duration,roles:[blankRole('Investigator')]};
}
function editorView(){
 const x=ui.template;
 const field=k=>{
  const [label,max,hint]=templateFields[k],attrs='data-template="'+k+'" maxlength="'+max+'" placeholder="'+esc(hint)+'"';
  return '<label>'+label+(['name','description'].includes(k)?' *':'')+(max>200?'<textarea '+attrs+' rows="'+(max>=1000?4:2)+'">'+esc(x[k])+'</textarea>':'<input '+attrs+' value="'+esc(x[k])+'">')+'</label>';
 };
 const select=(k,label,list)=>'<label>'+label+'<select data-template="'+k+'">'+opt(list,x[k])+'</select></label>';
 const role=(a,i)=>{
  const attrs=k=>'data-job="'+i+'" data-field="'+k+'"';
  return `<fieldset><legend>Class ${i+1}</legend><label>Name *<input ${attrs('name')} maxlength="45" value="${esc(a.name)}"></label>
  <label>Special ability & limits<textarea rows="2" ${attrs('description')} maxlength="320">${esc(a.description)}</textarea></label>
  <div class="gm-row"><label>Primary attribute<select ${attrs('focus')}>${opt(systems.free20.names.map(n=>[n,n]),a.focus)}</select></label>
  <label>Training +2<select ${attrs('skill')}>${opt(systems.free20.skills.map(s=>[s.id,s.name]),a.skill)}</select></label></div>
  <label>Starting items · comma-separated<input ${attrs('gear')} maxlength="240" value="${esc(a.gear)}"></label>
  ${x.roles.length>1?'<button class="gm-btn" data-act="remove-job" data-id="'+i+'">Remove class</button>':''}</fieldset>`;
 };
 return `<div class="gm-top"><button class="gm-btn" data-act="home">← Campaigns</button><h2>${x.id?'Edit setting':'Add setting'}</h2>${x.id?'':libraryButton('instant','','Quick setting')}</div>
 <div class="gm-setting-grid"><section class="gm-card gm-form"><h3>World</h3>${['name','period','description','stakes','opening','origins','money'].map(field).join('')}${coverField(x)}</section>
 <section class="gm-card gm-form"><h3>Rules & pacing</h3>
 <div class="gm-row">${select('system','Dice',Object.entries(narrativeModes).map(([id,v])=>[id,v[0]]))}${select('level','Default difficulty',Object.entries(systems[x.system].dc).map(([k,v])=>[k,dcLabel(k)+' · '+v]))}${select('cost','HP lost on failure',[0,1,2,3].map(n=>[n,String(n)]))}</div>
 <small>${systems[x.system].rules} The HP cost applies to player story checks only.</small>
 <div class="gm-row">${select('tone','Tone',tones)}${select('duration','Length',durations)}</div>${field('rules')}${atlasField(x)}</section>
 <section class="gm-card gm-form"><h3>Playable classes</h3>${x.roles.map(role).join('')}<button class="gm-btn" data-act="add-job"${disabled(x.roles.length>=20)}>+ Add class</button></section></div>
 <div class="gm-setting-actions">${msg()}<div class="gm-row"><button class="gm-btn" data-act="try-setting">Play once</button><button class="gm-btn primary" data-act="save-setting">${x.id?'Save changes':'Save setting'}</button><small>Saved settings appear on this device. Existing sessions keep their own rules.</small></div></div>`;
}
function validSetting(x){
 const r=systems.free20;
 return x&&Object.hasOwn(narrativeModes,x.system)&&Object.hasOwn(PACK.dc,x.level)&&['0','1','2','3'].includes(x.cost)&&tones.some(a=>a[0]===x.tone)&&durations.some(a=>a[0]===x.duration)&&
 Object.entries(templateFields).every(([k,[,max]])=>typeof x[k]==='string'&&x[k].length<=max)&&x.name.trim()&&x.description.trim()&&Array.isArray(x.roles)&&x.roles.length>0&&x.roles.length<=20&&
 x.roles.every(a=>a&&typeof a.name==='string'&&a.name.trim()&&a.name.length<=45&&typeof a.description==='string'&&a.description.length<=320&&typeof a.gear==='string'&&a.gear.length<=240&&r.names.includes(a.focus)&&r.skills.some(s=>s.id===a.skill))&&new Set(x.roles.map(a=>a.name.trim().toLowerCase())).size===x.roles.length;
}
const entries=t=>t.split(',').map(x=>x.trim()).filter(Boolean);
function startSetting(x){
 const setting=cloneData(x);
 ui.hero={world:'custom',setting,system:x.system,name:'',arch:'job0',era:[x.name,x.period||'Custom adventure',x.description],species:entries(x.origins)[0]||'Human',answers:{...newGMAnswers(),period:x.period||'Custom adventure',tone:setting.tone||quick.tone,duration:setting.duration||quick.duration}};
 ui.view='new';ui.express=false;render();
}
function jobList(f){
 return f.setting.roles.map((job,i)=>({id:'job'+i,name:job.name,summary:job.description||'Training · '+job.skill,primary:systems.free20.names.indexOf(job.focus),gear:entries(job.gear).map(x=>'custom:'+x),skill_ranks:{[job.skill]:2}}));
}
const selectedRole=f=>f.setting&&f.arch!=='custom'?jobList(f).find(a=>a.id===f.arch):arch(f.arch);
function settingAction(a,id){
 const found=settingsList().find(x=>x.id===id);
 if(a==='use-setting'&&found)return startSetting(found);
 if(a==='add-setting'||a==='edit-setting'){
  ui.template=found?cloneData(found):newSetting();ui.view='setting';
 }else if(a==='delete-setting'&&found){
  if(!gmConfirm('Remove setting','Remove '+found.name+'? Saved campaigns will stay playable.'))return;
  const old=S.settings;S.settings=old.filter(x=>x.id!==id);if(!save())S.settings=old;
  if(quick.world===id)quick.world='custom';
 }else if(a==='add-job'&&ui.template.roles.length<20)ui.template.roles.push(blankRole());
 else if(a==='remove-job'&&ui.template.roles.length>1)ui.template.roles.splice(Number(id),1);
 else if(a==='save-setting'||a==='try-setting'){
  const x=cloneData(ui.template);
  if(!validSetting(x)){ui.msg={bad:true,t:'Enter a setting name, a description and a unique name for every class.'};render();return}
  x.name=x.name.trim();
  if(a==='try-setting')return startSetting(x);
  const old=settingsList();
  if(old.some(y=>y.id!==x.id&&y.name.toLowerCase()===x.name.toLowerCase())){ui.msg={bad:true,t:'Choose a different setting name.'};render();return}
  x.id=x.id||'set_'+uid();
  S.settings=[...old.filter(y=>y.id!==x.id),x];
  if(!save()){S.settings=old;render();return}
  quick.world=x.id;ui.view='home';
 }
 render();
}

function origins(f){
 if(f.setting)return entries(f.setting.origins).length?entries(f.setting.origins):['Human'];
 if(isDn(f.system))return diceRaces[f.system];
 return ({west:['Dúnadan of Arthedain','Elf of Lindon','Dwarf of the Blue Mountains','Hobbit of the Shire','Man of Gondor'],
 wild:['Barding','Beorning','Woodman','Dwarf of Erebor','Elf of Mirkwood','Hobbit of the Shire'],
 ring:['Dúnadan of the North','Man of Gondor','Rider of Rohan','Elf of Lórien','Hobbit of the Shire','Dwarf of Erebor'],
 br:['Human','Nexus-9 Replicant','Nexus-8 Replicant (fugitive)'],nc:['Nomad','Streetkid','Corpo']})[f.era?.[3]]||speciesList;
}
function realmStats(sh,editing,left){
 const r=systems[sh.system];
 return (isDn(sh.system)?'<p>Level 1 · AC '+effectiveAC(sh)+(sh.thac0?' · THAC0 20':sh.system==='dd35'?' · BAB '+fmt(sh.bab):' · Proficiency +2')+'</p>':'')+'<div class="sw-stats">'+r.names.map(id=>{
 const n=(sh.baseScores||sh.scores)[id],v=sh.scores[id];
 return '<div><span>'+id+'</span><b>'+v+'</b>'+(editing&&n!==v?'<small>'+n+' '+fmt(v-n)+'</small>':'')+(editing?['decrease','increase'].map((act,i)=>'<button class="gm-btn" data-act="'+act+'" data-id="'+id+'" aria-label="'+act+' '+id+'"'+disabled(i?n>=r.max||left<pointCost(sh.system,n+1)-pointCost(sh.system,n):n<=r.min)+'>'+(i?'+':'−')+'</button>').join(''):'')+'</div>'
 }).join('')+'</div>';
}
function realmSheet(f){
 const r=systems[f.system],ar=selectedRole(f),scores={...allocation(f)},policy=profile(f),hp=policy.hpBase+policy.hpScale*scores[policy.hpAttr];
 const skills=Object.fromEntries(r.skills.map(s=>[s.id,ar.skill_ranks[s.id]||0]));
 const bonus=f.system==='nc'?{Corpo:'persuasion',Streetkid:'stealth',Nomad:'driving'}[f.species]:f.system==='br'?(f.species==='Human'?'empathy':'melee'):(/Elf/.test(f.species)?'perception':/Dwarf/.test(f.species)?'lore':/Hobbit/.test(f.species)?'stealth':/Dúnadan|Woodman/.test(f.species)?'travel':'courage');
 if(bonus&&['nc','me','br'].includes(f.system))skills[bonus]++;
 return {name:f.name.trim(),arch:f.arch,job:f.setting&&f.arch!=='custom'?{name:ar.name,text:ar.summary}:null,system:f.system,species:f.system==='nc'?'Human':f.species,lifepath:f.system==='nc'?f.species:undefined,gender:f.gender,scores,attrs:scores,skills,hp,hpMax:hp,credits:policy.start,meters:{pressure:0},inv:ar.gear.map(id=>({id,qty:1})),...(f.arch==='custom'?{customClass:{name:f.customName?.trim(),description:f.customDescription?.trim()}}:{})};
}
function realmSkill(sh,action){
 const words=[
 ['locks',/pick.*lock|crochet/i],['arcana',/spell|magic|sortilège|cast a/i],['survival',/forage|surviv|hunt|chass/i],['performance',/perform|sing|chant/i],['investigation',/fouill|inspect|investig|examin/i],
 ['breach',/breach|subnet/i],['quickhacking',/quickhack|hack|pirat/i],['melee',/sword|blade|épée|ép[eé]e|dagger|katana/i],['investigation',/investig|enquêt|search|fouill/i],['forensics',/analy|autops/i],['interrogation',/interrog/i],['archery',/arrow|bow|flèche|tir à l.arc/i],['travel',/track|pist|travers|cross the/i],['courage',/rally|ralli|brav/i],['healing',/heal|soign/i],['lore',/decipher|déchiffr/i],['driving',/drive|condui/i],['engineering',/repair|répar/i],['empathy',/comfort|rassur/i],...actionRules];
 const mapped={blasters:isDn(sh.system)?(/attack|attaque|combat/i.test(action)?'melee':'archery'):sh.system.startsWith('free')?'ranged':sh.system==='me'?(/attack|attaque|combat/i.test(action)?'melee':'archery'):'firearms',tech:sh.system==='nc'?'breach':'technology',deception:'persuasion'};
 const skill=words.find(([k,re])=>re.test(action)&&Object.hasOwn(sh.skills,mapped[k]||k))?.[0];
 return skill?mapped[skill]||skill:null;
}
function realmPlan(c,action){
 const sh=c.sheet,r=systems[sh.system],id=realmSkill(sh,action);
 if(!id)return false;
 if(!canRoll(sh,id)){ui.msg={bad:1,t:'Equip a cyberdeck first.'};render();toast('Equip a cyberdeck first.');return true}
 const combat=['melee','archery','firearms','ranged'].includes(id);
 const baseLoss=c.setup.setting?Number(c.setup.setting.cost):combat?2:0;
 const cost=combat?combatLoss(sh,baseLoss):baseLoss;
 c.pendingCheck={action,skill:id,dc:c.setup.setting?.level||'moderate',stakes:action+(isDn(sh.system)&&weapon(id)?' · A surviving foe strikes back.':' · Failure raises '+r.pressure+(cost?' and costs '+cost+' HP.':'.'))};
 save();render();return true;
}


const periodFor=f=>availablePeriods(f).find(p=>p.name===f.answers?.period);
for(const [id,name,base,skills,summary] of [["republic_pathfinder", "Republic Pathfinder", "mechanic", ["survival", "perception", "tech"], "Survey new routes and make first contact."], ["hunter", "Hunter", "bounty_hunter", ["survival", "stealth", "perception"], "Follow quarry through unfamiliar terrain."], ["nihil_marauder", "Nihil Marauder", "smuggler", ["piloting", "blasters", "deception"], "Ambush convoys and escape through hidden routes."], ["republic_agent", "Republic Agent", "agent", ["perception", "persuasion", "tech"], "Investigate threats to the Senate."], ["separatist_agent", "Separatist Agent", "agent", ["deception", "stealth", "tech"], "Recruit informants for the Separatist cause."], ["dark_jedi", "Dark Jedi", "sith", ["force", "melee", "deception"], "Use forbidden teachings outside the Jedi Order."], ["clone_trooper", "Clone Trooper", "mandalorian", ["blasters", "survival", "medicine"], "Coordinate fire and protect your squad."], ["jedi_survivor", "Jedi Survivor", "jedi", ["force", "stealth", "perception"], "Hide your training while protecting fugitives."], ["partisan_fighter", "Partisan Fighter", "bounty_hunter", ["stealth", "blasters", "tech"], "Sabotage occupation forces behind the lines."], ["isb_agent", "ISB Agent", "agent", ["perception", "deception", "persuasion"], "Trace dissident networks for Imperial Security."], ["inquisitor", "Inquisitor", "sith", ["force", "perception", "melee"], "Track fugitives trained in the Force."], ["force_sensitive", "Force Sensitive", "jedi", ["force", "perception", "survival"], "Sense danger without formal Jedi training."], ["rebel_spy", "Rebel Spy", "agent", ["stealth", "deception", "tech"], "Extract intelligence from Imperial installations."], ["rebel_fighter", "Rebel Fighter", "bounty_hunter", ["blasters", "piloting", "survival"], "Strike Imperial targets and extract allies."], ["jedi_apprentice", "Jedi Apprentice", "jedi", ["force", "perception", "persuasion"], "Recover fragments of Jedi teaching under a mentor."], ["ranger", "Ranger", "bounty_hunter", ["perception", "survival", "blasters"], "Patrol remote settlements and track fugitives."], ["death_trooper", "Death Trooper", "mandalorian", ["blasters", "stealth", "perception"], "Guard remnant officers and conduct covert raids."], ["dark_cultist", "Dark Cultist", "sith", ["force", "deception", "survival"], "Seek forbidden relics and interpret visions."], ["spy", "Spy", "agent", ["deception", "perception", "stealth"], "Uncover covert supply chains."], ["trooper", "Trooper", "mandalorian", ["blasters", "melee", "survival"], "Hold a position under heavy fire."]]){
 const parent=arch(base);
 const gear=['force_sensitive','dark_cultist'].includes(id)?['comlink','medpac','datapad']:parent.gear;
 AR.push({...parent,id,name,gear,summary,oldOnly:true,skill_ranks:Object.fromEntries(skills.map((k,i)=>[k,i===2?1:2])),trait:{...parent.trait,name,text:summary}});
 PRIO[id]=PRIO[base];
}
function periodPicker(f){
 const p=periodFor(f);
 if(!p)return '';
 return `<div class="gm-period"><label>Story period<select data-brief="period">${opt(availablePeriods(f).map(x=>[x.name,x.name+(x.dates?' · '+x.dates:'')]),p.name)}</select></label>
 <div aria-live="polite"><p><b>Context</b> ${esc(p.context)}</p><p><b>Atmosphere</b> ${esc(p.atmosphere)}</p></div></div>`;
}
const prompts=[
 ['focus','What draws you into the story?',['Exploration','Espionage','Survival','Political intrigue','The Force','Underworld']],
 ['ties','Who do you answer to?',['Independent','Local community','Military command','Criminal syndicate','A Force tradition']],
 ['setting','Where would you like to begin?',['Dense city','Remote frontier','Aboard a ship','Orbital station','Ancient ruins']],
 ['company','Who is with you?',['Alone','A trusted companion','A small crew','An uneasy ally']],
 ['pace','How should the opening feel?',['Slow burn','Immediate danger','A mystery unfolding','Social encounter']],
 ['language','Narration language',['English','Français']]
];
function adventureBrief(f){
 const top='<div class="gm-top"><button class="gm-btn" data-act="eras">← Settings</button><h2>'+esc(f.era[0])+' · Your adventure</h2></div>';
 if(!f.roleChosen)return top+'<p class="gm-muted">Choose who controls the story.</p><div class="gm-list gm-suggestions">'+
   '<article class="gm-card"><h3>I am the Player</h3><p>Create your character. The AI narrates and runs NPCs. Write your own actions or use cloud suggestions.</p><button class="gm-btn primary" data-act="role-player">Play as player</button></article>'+
   '<article class="gm-card"><h3>I am the Game Master</h3><p>Write the scenes and consequences. AI players decide what their characters do.</p><button class="gm-btn primary" data-act="role-gm">Run the game</button></article></div>';
 const host=f.answers.role==='gm';
 const selectors=prompts.map(([id,label,options])=>{
   const values=id==='language'?options:[host?'Let player decide':'Let GM decide',...options];
   const current=values.includes(f.answers[id])?f.answers[id]:values[0];
   return '<label>'+label+'<select data-brief="'+id+'">'+opt(values.map(v=>[v,v]),current)+'</select></label>';
 }).join('');
 return top+'<section class="gm-card sw-brief"><div class="gm-top"><h3>'+(host?'Game Master setup':'Player setup')+'</h3><button class="gm-btn" data-act="role-back">Change role</button></div>'+
 (host?'<label>Number of AI players<select data-brief="partySize">'+opt([1,2,3,4].map(n=>[String(n),String(n)]),f.answers.partySize||'1')+'</select></label>'+
 '<label>Player characters<textarea data-brief="partyDescription" maxlength="1600" rows="4" placeholder="Describe the party, or leave blank for the players to decide.">'+esc(f.answers.partyDescription||'')+'</textarea></label>':'')+
 (f.system?'<div class="gm-period"><b>'+esc(f.era[1])+'</b><p>'+esc(f.era[2])+'</p><p>'+systems[f.system].rules+'</p></div>':periodPicker(f))+
 '<div class="gm-row"><label>Story tone<select data-brief="tone">'+opt(tones,f.answers.tone||quick.tone)+'</select></label><label>Campaign length<select data-brief="duration">'+opt(durations,f.answers.duration||quick.duration)+'</select></label></div>'+selectors+
 '<label>'+(host?'Adventure premise':'What do you want, and why?')+'<textarea rows="3" maxlength="400" data-brief="motivation" placeholder="Optional">'+esc(f.answers.motivation||'')+'</textarea></label>'+
 '<label>'+(host?'World notes for the players':'Anything else the GM should know?')+'<textarea rows="3" maxlength="400" data-brief="background" placeholder="Optional">'+esc(f.answers.background||'')+'</textarea></label>'+
 '<label>'+(host?'AI players':'Game Master')+'<select data-brief="provider">'+opt([['auto','Auto · Cloud → Local'],['gemini','Cloud · Open WebUI'],['ollama','Local · Ollama']],f.answers.provider)+'</select></label>'+
 '<button class="gm-btn primary" data-act="'+(host?'host-start':'hero')+'">'+(host?'Open GM session':'Create character →')+'</button></section>';
}
async function startOpening(c){
 if(ui.models===undefined || ui.modelProvider!==gmProvider() || !ui.models.length) await loadGMModels();
 if(cur()!==c || ui.view!=='play' || !ui.models?.length || c.scene.length)return;
 if(gmProvider()==='gemini'&&!ui.models.includes(c.model)&&!ui.models[0].toLowerCase().replace(/[^a-z0-9]/g,'').includes('gemini35flashlite'))return;
 c.model=ui.models.find(m=>m===c.model) || ui.models[0];
 save();
 return playTurn(c,'');
}
const gmCards=[
 ['dnd','Dungeons & Dragons','Choose your edition and a corner of the Forgotten Realms. From the iron crisis to the crowded gates of Baldur’s Gate, the Sword Coast changes with each generation.'],
  ['starwars','Star Wars','From crowded spaceports to forgotten temples, smugglers and Force users navigate a galaxy divided by war and shifting loyalties.'],
  ['middle','Middle-Earth','Beyond the warm light of village inns, ancient roads wind through ruined kingdoms. Companionship and small acts of courage keep the growing shadow at bay.'],
  ['cyberpunk','Cyberpunk','Investigate memories in the rain of Los Angeles, 2037, or build a reputation among the mercenaries of Night City, 2077.']
 ];
function campaignMood(c){if(c.setup?.profile?.instant)return c.setup.profile.context||c.setup.profile.atmosphere||'Narrator’s choice';if(c.setup?.guide?.description)return c.setup.guide.description.slice(0,200);if(c.setup?.setting)return c.setup.setting.description.slice(0,200);
 const period=periods.find(p=>p.name===c.setup?.profile?.period);
 const era=eras.find(e=>e[0]===c.setup?.era?.[0]);
 const world=gmCards.find(card=>card[0]===(c.setup?.world||'starwars'));
 if(c.sheet.system){const path=pathsByWorld[c.setup.world]?.find(row=>row[0]===c.setup.era[0]);if(path)return path[1]+' · '+path[2]}
 if(period)return period.name+' · '+period.atmosphere.split('. ')[0].replace(/\.?$/,'.');
 if(era)return era[0]+' · '+era[1];
 return world?world[1]+' · '+world[2]:worldOf(c)[0];
}
const stock=id=>gmCards.find(row=>row[0]===id);
const changes=id=>S.catalog?.[id]||{};
function cards(){
 const rows=gmCards.map(([id,name,description])=>({id,name,description,...changes(id),native:true})).filter(x=>!x.hidden)
  .concat(settingsList().map(x=>({...x,native:false})));
 const order=new Map((S.cardOrder||[]).map((id,i)=>[id,i]));
 return rows.sort((a,b)=>(order.get(a.id)??Infinity)-(order.get(b.id)??Infinity));
}
const worldOptions=()=>[...cards().map(x=>[x.id,x.name]),...Object.entries(worlds).filter(([id])=>!stock(id)).map(([id,w])=>[id,w[0]])];
function commitLibrary(patch){
 const old=Object.fromEntries(Object.keys(patch).map(k=>[k,S[k]]));
 Object.assign(S,patch);
 if(save('Campaign library'))return true;
 Object.assign(S,old);return false;
}
function saveStock(id,x){return commitLibrary({catalog:{...S.catalog,[id]:x}})}
function moveCard(kind,from,to){
 const list=kind==='world'?cards().map(x=>x.id):S.campaigns.slice();
 if(![from,to].every(n=>Number.isInteger(n)&&n>=0&&n<list.length)||from===to)return;
 list.splice(to,0,list.splice(from,1)[0]);
 commitLibrary(kind==='world'?{cardOrder:list}:{campaigns:list});render();
}
function bindCardDrag(el){
 let drag=null,over=null;
 const clean=()=>{over?.classList.remove('gm-drop');drag?.classList.remove('gm-lift');drag=over=null};
 const target=e=>e.target.closest('[data-gm-stack]');
 el.addEventListener('dragstart',e=>{
  clean();const tile=target(e);if(!tile)return;
  drag=tile;e.dataTransfer.setData('text/plain',tile.dataset.gmIndex);e.dataTransfer.effectAllowed='move';tile.classList.add('gm-lift')
 });
 el.addEventListener('dragover',e=>{
  const tile=target(e);if(!drag||tile?.dataset.gmStack!==drag.dataset.gmStack)return;
  e.preventDefault();e.dataTransfer.dropEffect='move';
  over?.classList.remove('gm-drop');over=tile;if(tile!==drag)tile.classList.add('gm-drop')
 });
 el.addEventListener('drop',e=>{
  const tile=target(e);
  if(drag&&tile?.dataset.gmStack===drag.dataset.gmStack){
   e.preventDefault();moveCard(drag.dataset.gmStack,+drag.dataset.gmIndex,+tile.dataset.gmIndex)
  }
  clean()
 });
 el.addEventListener('dragend',clean);
 el.addEventListener('keydown',e=>{
  const t=target(e);if(!t||t!==e.target||!e.altKey||!['ArrowLeft','ArrowRight'].includes(e.key))return;
  e.preventDefault();const n=+t.dataset.gmIndex+(e.key==='ArrowLeft'?-1:1);
  moveCard(t.dataset.gmStack,+t.dataset.gmIndex,n);
  el.querySelector('[data-gm-stack="'+t.dataset.gmStack+'"][data-gm-index="'+n+'"]')?.focus()
 })
}
const tile=(kind,i)=>`<article class="gm-card gm-sortable" draggable="true" tabindex="0" data-gm-stack="${kind}" data-gm-index="${i}" aria-keyshortcuts="Alt+ArrowLeft Alt+ArrowRight"><span class="gm-grip" title="Drag to reorder · Alt + ← / →">⠿</span>`;
const libraryButton=(act,id,label)=>`<button class="gm-btn${label==='New Game'?' primary':''}" data-act="${act}" data-id="${esc(id)}">${label}</button>`;
function presets(){
 const hidden=gmCards.filter(([id])=>changes(id).hidden);
 return '<div class="gm-list gm-suggestions gm-setting-list">'+cards().map((x,i)=>tile('world',i)+
 `<div class="gm-setting-art gm-world-${esc(x.id)}">${gmCover(x.cover)||gmIcon('book')}</div><div class="gm-setting-copy"><h3 class="${x.native?'gm-gold':''}">${esc(x.name)}</h3>${x.native?'':'<small>'+esc(x.period)+' · '+(narrativeModes[x.system]?.[0]||'Custom rules')+'</small>'}<p>${esc(x.description.slice(0,240))}</p></div><div class="gm-row gm-setting-card-actions">${libraryButton(x.native?'preset':'use-setting',x.id,'New Game')}<details class="gm-card-options"><summary aria-label="Setting options" title="Setting options">⋯</summary><div>${libraryButton(x.native?'edit-stock':'edit-setting',x.id,'Edit')}${libraryButton(x.native?'hide-stock':'delete-setting',x.id,'Delete')}</div></details></div></article>`).join('')+'</div>'+
 (hidden.length?'<details class="gm-card"><summary>Restore built-in settings</summary><div class="gm-row">'+hidden.map(([id,name])=>libraryButton('restore-stock',id,esc(changes(id).name||name))).join('')+'</div></details>':'');
}
function inputFor(k,label,max=160,multi=false,hint=''){
 const attrs=`data-draft-key="${k}" maxlength="${max}" placeholder="${esc(hint)}"`;
 return '<label>'+label+(multi?`<textarea rows="4" ${attrs}>${esc(ui.draft[k])}</textarea>`:`<input ${attrs} value="${esc(ui.draft[k])}">`)+'</label>'
}
const pickFor=(k,label,list)=>`<label>${label}<select data-draft-key="${k}">${opt(list,ui.draft[k])}</select></label>`;
function draftView(){
 const x=ui.draft,q=ui.view==='instant',stockMode=ui.view==='stock';
 const content=q?
 '<p class="gm-muted">Everything is optional. Leave a field blank for the narrator to decide.</p>'+
 inputFor('context','Context',1600,true,'Where and when does the story begin?')+inputFor('atmosphere','Atmosphere',500,true,'Quiet suspense, absurd comedy, slow-burn horror…')+inputFor('party','Character or group',1200,true,'Who are you playing? What do they want?')+
 '<div class="gm-row">'+pickFor('language','Language',[['English','English'],['Français','Français']])+pickFor('provider','Narrator',[['auto','Auto · Cloud → Local'],['ollama','Local · Ollama'],['gemini','Cloud · Open WebUI']])+'</div><small>One shared sheet · d20 · no setting saved</small>':
 inputFor('name',stockMode?'Setting name':'Campaign title',100)+
 (stockMode?inputFor('description','World & atmosphere',1600,true)+inputFor('opening','Opening instructions',600,true):
 inputFor('character','Character or group name',60)+inputFor('bio','Biography',1200,true)+(ui.view==='runEdit'?pickFor('gender','Gender',genders)+
 '<div>'+portrait(x.photo)+'<label>Portrait · JPEG / PNG<input type="file" accept="image/jpeg,image/png" data-edit-photo></label><button class="gm-btn" data-act="remove-photo">Remove portrait</button></div>':'')+inputFor('location','Current location',240)+inputFor('objective','Active objective',400))+
 inputFor('rules','Narrator instructions & house rules',1500,true,'Story guidance. The existing dice system stays active.')+
 '<div class="gm-row">'+pickFor('tone','Tone',tones)+pickFor('duration','Length',durations)+'</div>'+(stockMode?coverField(x)+atlasField(x):'')+
 (stockMode?'<small>These defaults apply to new games. Original eras, classes and dice stay available.</small><div class="gm-row">'+libraryButton('branch-stock',x.id,'Create custom variant')+libraryButton('reset-stock',x.id,'Reset defaults')+'</div>':'<small>Updates future turns. Past scenes and rolls stay unchanged.</small>');
 return `<div class="gm-top">${libraryButton(q?'full-form':'home','',q?'← Add setting':'← Campaigns')}<h2>${q?'Quick setting':stockMode?'Edit setting':'Edit campaign'}</h2></div><section class="gm-form gm-card gm-draft">${content}${msg()}<div class="gm-row"><button class="gm-btn primary" data-act="commit-draft">${q?'Start adventure':'Save changes'}</button>${q?libraryButton('expand-quick','','Continue in full editor'):''}</div></section>`
}
function quickGame(x){
 if(['gemini','auto'].includes(x.provider)&&!gmConfirm('Cloud access','Allow campaign context to be sent to configured cloud providers? Provider charges may apply.'))return;
 const t=ui.template;
 const profile={language:x.language,provider:x.provider,instant:true,party:x.party.trim(),atmosphere:x.atmosphere.trim(),context:x.context.trim()};
 const title=x.context.trim().split('\n')[0].slice(0,64)||'Quick adventure '+(S.campaigns.length+1);
 const f={system:'free20',arch:'custom',customName:'Protagonist',customDescription:'Use the character or group described in the adventure.',name:'Player',species:'Unspecified',gender:'Unspecified',organic:{custom:{Might:2,Agility:3,Mind:3,Presence:2}}};
 const sheet=realmSheet(f);sheet.bio=profile.party;
 const camp=launchCampaign({world:'custom',era:[title],profile,lines:t.lines,veils:t.veils,tone:t.tone,duration:t.duration},sheet);
 render();return startOpening(camp);
}
function catalogAction(a,id){
 const x=ui.draft;
 if(a==='instant'){
  ui.draft={context:ui.template.description,party:'',atmosphere:'',...newGMAnswers()};ui.view='instant'
 }else if(a==='full-form'||a==='expand-quick'){
  if(a==='expand-quick'){
   ui.template.description=[x.context,x.atmosphere].filter(Boolean).join('\n').slice(0,1600);
   ui.template.opening=x.party.slice(0,500);if(x.party.length>500)ui.template.rules=(ui.template.rules+' '+x.party.slice(500)).slice(0,1500)
  }
  ui.view='setting'
 }else if(a==='edit-stock'||a==='reset-stock'){
  if(a==='reset-stock'&&!gmConfirm('Reset setting','Load the original defaults? Save changes to apply.'))return;
  const [,name,description]=stock(id);
  ui.draft={id,name,description,opening:'',rules:'',tone:'epic',duration:'campaign',lines:'',veils:'',...(a==='edit-stock'?changes(id):{})};ui.view='stock'
 }else if(a==='branch-stock'){
  const {name,description,rules,opening,tone,duration,lines,veils}=x;
  ui.template={...newSetting(),atlasKey:x.atlasKey,atlasName:x.atlasName,cover:x.cover,name:(name+' variant').slice(0,60),description,rules,opening,tone,duration,lines,veils};ui.view='setting'
 }else if(a==='hide-stock'||a==='restore-stock'){
  if(a==='hide-stock'&&!gmConfirm('Hide setting','Remove this setting from Game Master? Existing campaigns remain playable. You can restore the setting later.'))return;
  if(saveStock(id,{...changes(id),hidden:a==='hide-stock'})&&quick.world===id)quick.world='custom';
 }else if(a==='edit-run'){
  const c=S.campaigns.find(v=>v.id===id);if(!c)return;
  ui.draft={id,name:c.name,character:c.sheet.name,bio:c.sheet.bio||'',gender:c.sheet.gender||'Unspecified',photo:c.sheet.photo||'',location:gameState(c).location,objective:gameState(c).objective,rules:c.directives||'',tone:c.setup?.tone||'epic',duration:c.setup?.duration||'campaign',lines:c.setup?.lines||'',veils:c.setup?.veils||''};ui.view='runEdit'
 }else if(a==='commit-draft'){
  if(ui.draft?.loading)return;
  if(ui.view==='instant')return quickGame(x);
  if(!x.name.trim()||!(ui.view==='stock'?x.description:x.character).trim()){ui.msg={bad:true,t:'Complete the name and description or character name.'};render();return}
  if(ui.view==='stock'){
   if(!saveStock(x.id,cloneData(x))){render();return}
   if(quick.world===x.id)Object.assign(quick,{tone:x.tone,duration:x.duration,lines:x.lines,veils:x.veils})
  }else{
   const campaigns=S.campaigns.map(c=>c.id!==x.id?c:{...c,name:x.name.trim(),directives:x.rules,
    sheet:{...c.sheet,name:x.character.trim(),bio:x.bio,gender:x.gender,photo:x.photo},setup:{world:'starwars',...c.setup,tone:x.tone,duration:x.duration,lines:x.lines,veils:x.veils},
    worldState:{...gameState(c),environment:x.location===gameState(c).location?gameState(c).environment:'',location:x.location,objective:x.objective},recap:''});
   if(!commitLibrary({campaigns})){render();return}
  }
  ui.view='home'
 }
 render()
}
const abilities=['Strength','Dexterity','Constitution','Intelligence','Wisdom','Charisma'];
function defenses(sh){if(isDn(sh.system))return {HP:sh.hpMax,AC:effectiveAC(sh),THAC0:sh.thac0,BAB:sh.bab};if(sh.system)return {HP:sh.hpMax};
 return {Vitality:sh.hpMax,Defense:guard(sh),Fortitude:2+sh.attrs.grit,Reflex:2+sh.attrs.reflex,Will:2+sh.attrs.insight};
}
function portrait(value){
 return /^data:image\/(jpeg|png);base64,[a-z0-9+/=]+$/i.test(value || '')?
   '<img class="sw-face" alt="Character portrait" src="'+value+'">':'';
}
const oldClasses=['bounty_hunter','smuggler','agent','mechanic','thief','republic_medic','sith','jedi'];
const speciesList=['Aqualish','Bith','Chiss','Droid','Ewok','Geonosian','Gungan','Human','Hutt','Jawa','Kaminoan','Mon Calamari','Rodian',"Twi'lek",'Wookiee','Zabrak'];
const genders=['Female','Male','Non-binary','Agender','Unspecified'];
const prices=[0,1,2,3,4,5,6,8,10,13,16];
function classesFor(f){
 if(f.setting)return [...jobList(f),arch('custom')];
 if(isDn(f.system))return systems[f.system].classes.map(arch).filter(a=>f.system!=='ad2'||classicClasses[f.species].split(' ').includes(a.name));
 if(f.system)return [...systems[f.system].classes,'custom'].map(arch);
 const chosen=periodFor(f);if(chosen?.classes)return [...chosen.classes,'custom'].map(arch);
 const war=chosen===periods[0];
 return [...oldClasses.map(id=>war && id==='sith'?'mandalorian':id),'custom'].map(arch);
}
function classOf(sh){if(sh.job)return {name:sh.job.name,trait:{name:'Specialty',text:sh.job.text}};
 const ar=arch(sh.arch);
 if(sh.arch!=='custom'||!sh.customClass)return ar;
 return {...ar,name:sh.customClass.name,trait:{...ar.trait,text:sh.customClass.description}};
}
function customFields(f){
 return `<div class="gm-form gm-custom"><label>Class name<input data-custom="name" maxlength="60" required value="${esc(f.customName)}"></label>
 <label>Class description<textarea data-custom="description" rows="4" maxlength="600" required placeholder="Training, background and specialties…">${esc(f.customDescription)}</textarea></label></div>`;
}
function recommendations(f){if(f.system)return Object.entries(freshScores(f)).sort((a,b)=>b[1]-a[1]).slice(0,2).map(([k,v])=>k+' '+v).join(' · ');
 const scores=freshScores(f);
 return Object.entries(scores).slice(0,2).map(([id,n])=>abilities[A.findIndex(a=>a.id===id)]+' '+n).join(' · ');
}
function budget(f){if(f.system==='dd5')return 27;if(f.system==='dd35')return 32;if(f.system){const r=systems[f.system];return r.values.reduce((a,b)=>a+b)-r.names.length*r.min}return f.species==='Droid'?21:25}
function freshScores(f){
 if(f.system){
  const r=systems[f.system],order=[...r.names];
  if(isDn(f.system)){
   const primary=selectedRole(f).primary;
   const priorities=[primary,2,1,4,0,3,5];
   return Object.fromEntries([...new Set(priorities)].map((index,i)=>[r.names[index],(f.system==='dd35'?[16,14,14,14,12,8]:r.values)[i]]))
  }
  order.unshift(...order.splice(selectedRole(f).primary||0,1));
  return Object.fromEntries(order.map((key,i)=>[key,r.values[i]]))
 }
 const droid=f.species==='Droid';
 const values=f.arch==='custom'?(droid?[13,13,12,12,11]:[13,13,13,12,12,10]):(droid?[15,14,13,10,8]:[15,14,13,12,10,8]);
 return Object.fromEntries(PRIO[f.arch].filter(id=>!droid||id!=='grit').map((id,i)=>[id,values[i]]));
}
function allocation(f){
 f.species??='Human';
 f.gender??='Unspecified';
 const pool=f.system|| (f.species==='Droid'?'machine':'organic');
 f[pool]??={};
 return f[pool][f.arch]??=freshScores(f);
}
function balance(f){
 const scores=allocation(f);
 if(f.system)return budget(f)-Object.values(scores).reduce((a,v)=>a+pointCost(f.system,v),0);
 return budget(f)-Object.values(scores).reduce((sum,n)=>sum+prices[n-8],0);
}
function heroSheet(f){if(isDn(f.system))return diceSheet(f);if(f.system)return realmSheet(f);

 const scores={...allocation(f)};
 const mods=Object.fromEntries(A.map(({id})=>[id,Math.floor(((scores[id]??10)-10)/2)]));
 return {...newSheet(f.name.trim(),f.arch,mods),species:f.species,gender:f.gender,scores,
   ...(f.arch==='custom'?{customClass:{name:(f.customName||'').trim(),description:(f.customDescription||'').trim()}}:{})};
}
function identityFields(f){
 const field=(label,key,list,value)=>`<label>${label}<select data-identity="${key}">${opt(list.map(x=>[x,x]),value)}</select></label>`;
 const bonus=f.system==='dd5'?Object.keys(ancestry(f)):[];
 return field(({me:'Culture',br:'Origin',nc:'Lifepath'})[f.system]||'Species','species',origins(f),f.species)+field('Gender','gender',genders,f.gender)+(bonus.length?field('Ability bonus +2','plusTwo',systems.dd5.names,bonus[0])+field('Ability bonus +1','plusOne',systems.dd5.names.filter(k=>k!==bonus[0]),bonus[1]):'');
}
function pointControls(id,i,score,left){
 const minus=score<=8, cost=prices[score-7]-prices[score-8];
 const plus=score>=18 || left<cost;
 return `<button class="gm-btn" data-act="decrease" data-id="${id}" aria-label="Decrease ${abilities[i]}"${disabled(minus)}>−</button><button class="gm-btn" data-act="increase" data-id="${id}" aria-label="Increase ${abilities[i]}" title="${score===18?'Maximum': 'Cost: '+cost}"${disabled(plus)}>+</button>`;
}
function stats(sh,editing=false,left=0){if(sh.system)return realmStats(sh,editing,left);
 const rows=A.map(({id},i)=>sh.scores && !(id in sh.scores)?'':`<div><span>${abilities[i]}</span><b>${sh.scores?.[id]??(10+2*sh.attrs[id])}</b><small>${fmt(sh.attrs[id])}</small>
 ${editing&&sh.scores?pointControls(id,i,sh.scores[id],left):editing?'<button class="gm-btn" data-act="shift" data-id="'+i+'" title="Swap with next attribute">↕</button>':''}</div>`);
 return '<div class="sw-stats">'+rows.join('')+Object.entries(defenses(sh)).map(([k,v],i)=>
  '<div><span>'+k+'</span><b>'+(i<2?v:fmt(v))+'</b></div>').join('')+'</div>';
}
function creation(){
 const f=ui.hero;
 if(!f.era&&pathsByWorld[f.world])return `<div class="gm-top"><button class="gm-btn" data-act="home">← Campaigns</button><h2>New Game · ${worlds[f.world][0]}</h2></div>
 <h3>Choose a ${f.world==='middle'?'period':f.world==='dnd'?'edition':'setting'}</h3><div class="gm-list gm-suggestions">${pathsByWorld[f.world].map(([title,date,hook],i)=>`<article class="gm-card"><h3>${title}</h3><small>${date}</small><p>${hook}</p><button class="gm-btn" data-act="era" data-id="${i}">Choose ${f.world==='middle'?'period':f.world==='dnd'?'edition':'setting'}</button></article>`).join('')}</div>`;
 if(!f.era) return `<div class="gm-top"><button class="gm-btn" data-act="home">← Campaigns</button><h2>New Game · Star Wars</h2></div>
 <h3>Choose an era</h3><div class="gm-list gm-suggestions">${eras.map(([era,hook],i)=>
 `<article class="gm-card"><h3>${era}</h3><p>${hook}</p><button class="gm-btn" data-act="era" data-id="${i}">Choose era</button></article>`).join('')}</div>`;
 if(!f.ready)return adventureBrief(f);
 const sh=heroSheet(f);
 return `<div class="gm-top"><button class="gm-btn" data-act="brief">← Your adventure</button><h2>${esc(f.era[0])} · ${esc(f.answers.period)}</h2></div>${msg()}
 <div class="sw-builder sw-old"><section class="gm-card gm-form">
 ${portrait(f.photo)||'<div class="sw-face sw-empty">Portrait</div>'}
 <label>JPEG / PNG<input type="file" accept="image/jpeg,image/png" data-photo></label>
 <label>Name<input maxlength="60" data-hero value="${esc(f.name)}"></label>
 ${identityFields(f)}
 <label>Biography (optional)<textarea data-bio maxlength="1200" rows="5" placeholder="What brought you here? The GM will use this in your opening scene.">${esc(f.bio)}</textarea></label>
 </section><section class="gm-card"><h3>Class</h3>
 <div class="gm-classes" role="group" aria-label="Class">${classesFor(f).map(a=>
   `<button type="button" class="gm-btn" data-role="${a.id}" data-act="class" data-id="${a.id}" aria-pressed="${f.arch===a.id}">${a.id==='bounty_hunter'?'Bounty Hunter':esc(a.name)}</button>`).join('')}</div>
 ${f.arch==='custom'?customFields(f):'<p>'+esc(selectedRole(f).summary)+'</p>'}
 
 <h3>Attributes</h3><p class="gm-budget"><b>${balance(f)} / ${budget(f)} points left</b> · ${f.system?'Scores '+systems[f.system].min+'–'+systems[f.system].max:'Scores 8–18'}</p><button class="gm-btn" data-act="reset-scores">Reset to class defaults</button><p class="gm-muted">Selecting a class restores its recommended scores. Use − to free points, then + to spend them. ${isDn(f.system)?'Base scores shown with ancestry bonuses. Higher scores can cost more points.':f.system?'Each increase costs one point.':'+1 costs 1 up to 14, 2 up to 16, then 3.'}${f.species==='Droid'?' Droids have no Constitution.':''}</p>${stats(sh,true,balance(f))}</section>
 <section class="gm-card"><h3>${esc(periodFor(f)?.dates || f.era[1])}</h3><p>${esc(periodFor(f)?.context || f.era[2] || f.era[1])}</p><h3>Training</h3>${f.system?'<p class="gm-muted">Vitality '+sh.hpMax+' · '+systems[f.system].pressure+' 0 · '+sh.credits+' '+esc(f.setting?.money||systems[f.system].money)+'</p>':''}
 ${(systems[f.system]?.skills||SK).filter(s=>sh.skills[s.id]).map(s=>'<p>'+esc(s.name)+' '+fmt(mod(sh,s.id))+'</p>').join('')}
 <h3>Equipment</h3><p>${sh.inv.map(i=>esc(item(i.id).name)).join(' · ')}</p>
 <button class="gm-btn primary" data-act="begin" ${f.loading?'disabled':''}>Start game</button></section></div>`;
}
async function readPortrait(file, target=ui.hero){
 const f=target;
 f.loading=true;
 render();
 try{
  if(!['image/jpeg','image/png'].includes(file.type)) throw Error();
  const bitmap=await createImageBitmap(file);
  const canvas=document.createElement('canvas');
  const ratio=Math.min(1,420/Math.max(bitmap.width,bitmap.height));
  const width=Math.max(1,Math.round(bitmap.width*ratio)),height=Math.max(1,Math.round(bitmap.height*ratio));
  canvas.width=420;canvas.height=420;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#08121c';ctx.fillRect(0,0,420,420);
  ctx.drawImage(bitmap,(420-width)/2,(420-height)/2,width,height);
  bitmap.close();
  f.photo=canvas.toDataURL('image/jpeg',.84);gmLog('Portrait · Image processed',false);
  ui.msg=null;
 }catch{gmLog('Portrait · Could not read image');ui.msg={bad:1,t:'Choose a readable JPEG or PNG.'}}
 finally{f.loading=false;if(f===ui.hero||f===ui.draft)render()}
}
const premades={
  dnd:['Mira','rebel_operative'], middle:['Aerin','rebel_operative'], starwars:['Kol','smuggler'],
  cyberpunk:['Nyx','mechanic'], scifi:['Sera','mechanic'], mystery:['Ada','envoy'], horror:['Rowan','hidden_adept']
};
const openingChoices={
  dnd:['Examine the coin','Follow the trail','Visit the mint','Question a witness'],
  middle:['Take the sealed letter','Help the courier across','Search for higher ground','Ask who is pursuing them'],
  starwars:['Talk to the patrol','Hide the cargo','Follow the buyer’s last signal','Inspect the crate'],
  cyberpunk:['Open the lift','Trace the implant signal','Call the contact’s backup','Find the security feed'],
  scifi:['Seal the airlock','Scan beneath the lander','Answer the distress call','Send a probe outside'],
  mystery:['Read the ticket','Follow the witness','Check where the ticket was issued','Ask who is watching'],
  horror:['Knock back','Check the attic access','Compare the original plans','Step outside and look up']
};
function launchCampaign(setup,sheet){
  const w=worlds[setup.world], t=Date.now();
  const camp={id:uid(),name:setup.era?sheet.name+" · "+setup.era[0]:w[1],created:t,sheet,setup,provider:setup.profile?.provider || "ollama",journal:[],scene:setup.era?[]:[{t,action:'',narration:w[2],
    choices:openingChoices[setup.world]}],
    worldState:{location:'',objective:setup.era?'':'Respond to the immediate danger.',keys:[],npcs:[],factions:[],clock:0}};
  S.campaigns.unshift(camp);
  S.current=camp.id;
  ui.view='play';
  ui.panel=null;ui.rightPanel=null;
  ui.showLog=false;
  save('Create campaign');
  return camp;
}
function episode(c){
  const st=gameState(c), turn=c.scene?.at(-1);
  return [
    'Last scene · '+(readableScene(turn?.narration).replace(/\s+/g,' ').slice(0,220) || 'The adventure is about to begin.'),
    'Situation · '+[st.location,st.objective].filter(Boolean).join(' — '),
    'Next · '+(c.pendingCheck?'Resolve the pending check.':(c.provider==='gemini'&&turn?.choices?.[0]) || 'Write your next action.')
  ].join('\n');
}
function encodeCampaign(c,mapFiles=[]){
 const bytes=new TextEncoder().encode(JSON.stringify({v:1,campaigns:[c],mapFiles}));
 let binary='';for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
 return btoa(binary);
}
function decodeCampaign(encoded){
 return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(atob(encoded),c=>c.charCodeAt(0))));
}
function markdownState(c,mapFiles=[]){return '\n\n<!-- vi-studio-gm-state-v1:'+encodeCampaign(c,mapFiles)+' -->\n'}
async function exportEpisode(c){
  let mapFiles;
  try{mapFiles=await collectBackupMaps({campaigns:[c]})}
  catch{ui.msg={bad:1,t:'Could not export all campaign maps.'};gmLog('Markdown export · Map collection failed');render();return}
  gmLog('Export · Markdown requested',false);
  if(hosted(c)){
    const md=['# '+c.name,'',...(c.hostTurns||[]).flatMap(t=>['## Narration',t.narration,'',...t.decisions.map((v,i)=>'- '+(c.hostPlayers[i]?.name||'Player')+' · '+v.action+' — '+v.reason),''])].join('\n')+markdownState(c,mapFiles);
    const link=document.createElement('a'),url=URL.createObjectURL(new Blob([md],{type:'text/markdown;charset=utf-8'}));
    link.href=url;link.download=c.name.replace(/[^\p{L}\p{N}-]+/gu,'-')+'.md';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);return;
  }
  const md=['# '+c.name,'',c.recap || episode(c),'',...(c.scene || []).flatMap(t=>
    [t.action?'### Action · '+t.action:'### Opening', '', readableScene(t.narration), '']),
    '## Decision and dice journal','',...c.journal.slice().reverse().filter(e=>e.kind!=='scene').map(e=>'- '+(e.actor?e.actor+' · ':'')+e.text)].join('\n')+markdownState(c,mapFiles);
  const link=document.createElement('a');
  const url=URL.createObjectURL(new Blob([md],{type:'text/markdown;charset=utf-8'}));
  link.href=url;
  link.download=(c.name.replace(/[^\p{L}\p{N}-]+/gu,'-') || 'session')+'.md';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function worldPanel(c){
  const st=gameState(c);
  const label=({dnd:'Siege',middle:'Peril',starwars:'Alert',cyberpunk:'Exposure',scifi:'Storm',mystery:'Pressure',horror:'Dread'})[c.setup?.world || 'starwars'];
  return '<section class="gm-card gm-world"><h3>Campaign state</h3>'+
    '<p>'+esc(st.location || 'Location to discover')+'</p>'+
    '<h4>Active objective</h4><p>'+esc(st.objective || 'Play to discover an objective.')+'</p>'+
    '<h4>'+label+' · '+st.clock+'/6</h4><meter aria-label="'+label+'" min="0" max="6" value="'+st.clock+'"></meter>'+
    '<h4>Key objects</h4><p>'+esc(st.keys.join(', ') || 'None recorded')+'</p>'+
    '<h4>Factions</h4><p>'+esc(st.factions.join(', ') || 'None encountered')+'</p>'+
    '<h4>NPCs</h4>'+(st.npcs.map(n=>'<p><b>'+esc(n.name)+'</b> · '+esc(n.attitude||'Unknown')+'<br>'+esc(n.goal||'')+'</p>').join('') || '<p>None encountered</p>')+'<button class="gm-btn" data-act="npc-roster">NPC relationships</button>'+
    '</section>';
}
let gameSettingsExpanded=false;
let campaignsExpanded=true,archivesExpanded=false,settingsExpanded=true;
function campaignSummary(c){
 const turns=hosted(c)?(c.hostTurns||[]).length:(c.scene||[]).length;
 return esc(c.sheet.name)+' · '+esc(classOf(c.sheet).name)+' · '+turns+' '+(turns===1?'turn':'turns');
}
function campaignArt(c){
 const image=portrait(c.sheet.photo);
 return '<div class="gm-campaign-art">'+(image||gmIcon('file'))+'</div>';
}
function campaignCard(c,i){
 const archived=!!c.archivedAt;
 return tile('run',i)+campaignArt(c)+'<div class="gm-campaign-copy"><h3>'+esc(c.name)+'</h3><p class="gm-muted">'+campaignSummary(c)+'</p><p class="gm-campaign-date">'+esc(campaignDateLabel(c))+'</p></div>'+
 '<div class="gm-row">'+(archived?libraryButton('restore-run',c.id,'Restore'):libraryButton('open',c.id,'Continue'))+
 '<details class="gm-card-options"><summary aria-label="Campaign options" title="Campaign options">⋯</summary><div>'+libraryButton('edit-run',c.id,'Edit')+
 (archived?'':libraryButton('archive-run',c.id,'Archive'))+libraryButton('del',c.id,'Delete')+'</div></details></div></article>';
}
function vHome(){
 const last=latest(),active=activeCampaigns(),archived=S.campaigns.filter(c=>c.archivedAt);
 return '<header class="gm-home-head"><h1>Game Master</h1><div class="gm-row gm-game-files">'+
 '<button class="gm-btn" data-act="export-game" aria-label="Export" title="Export"'+disabled(!S.campaigns.length)+'>'+gmIcon('export')+'</button>'+
 '<button class="gm-btn" data-act="import" aria-label="Import" title="Import">'+gmIcon('import')+'</button><input type="file" data-file accept="application/json,text/markdown,.json,.md,.markdown" hidden>'+
 '<details class="gm-settings-menu" data-game-settings '+(gameSettingsExpanded?'open':'')+'><summary class="gm-btn">'+gmIcon('settings')+'<span>Game settings</span>'+gmIcon('down')+'</summary>'+launchBar()+'</details><button class="gm-btn primary" data-act="new">'+gmIcon('add')+'<span>New campaign</span></button></div></header>'+msg()+
 '<div class="gm-home-grid"><div class="gm-home-main"><section class="gm-last"><h2>Last played</h2>'+
 (last?'<article class="gm-card gm-resume-card">'+campaignArt(last)+'<div class="gm-resume-copy"><h3>'+esc(last.name)+'</h3><p class="gm-muted">'+campaignSummary(last)+'</p><p>'+esc(readableScene(last.scene?.at(-1)?.narration||last.hostTurns?.at(-1)?.narration).replace(/\s+/g,' ').slice(0,180)||gameState(last).objective||'Ready for the next turn.')+'</p><small>'+esc(campaignDateLabel(last))+'</small></div><button class="gm-btn primary" data-act="resume">Resume '+gmIcon('right')+'</button></article>':
 '<div class="gm-card gm-empty"><p>No campaign played yet.</p><span>Choose a setting to begin.</span></div>')+'</section>'+
 '<details class="gm-campaigns" data-campaigns '+(campaignsExpanded?'open':'')+'><summary>Saved campaigns <span>'+active.length+'</span></summary><div class="gm-campaign-grid">'+
 (S.campaigns.map((c,i)=>!c.archivedAt?campaignCard(c,i):'').join('')||'<p class="gm-muted gm-empty">No saved campaigns.</p>')+'</div></details>'+
 '<details class="gm-campaigns gm-archives" data-archives '+(archivesExpanded?'open':'')+'><summary>Archived campaigns <span>'+archived.length+'</span></summary><div class="gm-campaign-grid">'+
 (S.campaigns.map((c,i)=>c.archivedAt?campaignCard(c,i):'').join('')||'<p class="gm-muted gm-empty">No archived campaigns.</p>')+'</div></details></div>'+
 '<aside class="gm-home-settings"><details class="gm-settings-fold" data-settings-fold '+(settingsExpanded?'open':'')+'><summary>Games <span>'+cards().length+'</span></summary><button class="gm-btn gm-wide" data-act="add-setting">'+gmIcon('add')+'<span>Add game</span></button>'+presets()+'</details></aside></div>';
}
function vNew(){
  if(ui.hero) return creation();
  if(ui.express) return '<div class="gm-head"><h2>New Game</h2><p>'+esc(worlds[quick.world][0])+'</p></div>'+
    '<form class="gm-card gm-form" data-gm-express>'+msg()+'<label>Character concept<input name="concept" required maxlength="60" placeholder="A disgraced navigator"></label>'+
    '<label>Strength<input name="strength" required maxlength="100"></label>'+
    '<label>Flaw<input name="flaw" required maxlength="100"></label>'+
    '<div class="gm-row"><button type="submit" class="gm-btn primary">Start adventure</button><label class="gm-import-sheet">Import Vi character<input type="file" data-gm-sheet accept=".json,application/json"></label><button type="button" class="gm-btn" data-act="home">Cancel</button></div></form>';
  const f=ui.form,ar=arch(f.arch),vals=[...PACK.attribute_array].sort((a,b)=>b-a).filter((v,i,x)=>x.indexOf(v)===i);
  return '<div class="gm-head"><h2>New campaign</h2><p>'+esc(PACK.name)+'. '+esc(PACK.era_default)+'</p></div>'+msg()+
  '<div class="gm-card gm-form">'+
  '<label>Campaign name<input data-f="camp" value="'+esc(f.camp)+'" maxlength="80" placeholder="Optional"></label>'+
  '<label>Scenario<select data-f="seed">'+opt([['','Start with a blank page']].concat(PACK.scenario_seeds.map(s=>[s.id,s.title])),f.seed)+'</select></label>'+
  '<label>Character name<input data-f="name" value="'+esc(f.name)+'" maxlength="60"></label>'+
  '<label>Archetype<select data-f="arch">'+opt(AR.filter(a=>!a.oldOnly).map(a=>[a.id,a.name]),f.arch)+'</select></label>'+
  '<p class="gm-muted">'+esc(ar.summary)+' <b>'+esc(ar.trait.name)+':</b> '+esc(ar.trait.text)+'</p>'+
  '<fieldset><legend>Attributes: use each value once ('+PACK.attribute_array.map(fmt).join(', ')+')</legend><div class="gm-attrs">'+
  A.map(a=>'<label>'+esc(a.name)+'<select data-a="'+a.id+'">'+vals.map(v=>'<option value="'+v+'"'+(f.attrs[a.id]===v?' selected':'')+'>'+fmt(v)+'</option>').join('')+'</select></label>').join('')+'</div></fieldset>'+
  '<div class="gm-row"><button class="gm-btn primary" data-act="create">Create campaign</button><button class="gm-btn" data-act="home">Cancel</button></div></div>'}
const steps=(k,list)=>list.map(n=>'<button class="gm-btn" data-act="adj" data-k="'+k+'" data-n="'+n+'" aria-label="'+(n>0?'Add ':'Remove ')+Math.abs(n)+'">'+fmt(n)+'</button>').join('');
function gmModelName(model){
 return String(model||'').replace(/[^a-z0-9._:/-]/gi,'').slice(0,70);
}
function logGMTrace(trace,tag){
 if(!Array.isArray(trace))return;
 for(const row of trace){
  const stage=({catalog:'Model list',generation:'Generation',scene:'Scene check'})[row.stage];
  if(!stage||!['ok','limit','error','obstacle','combat','cleaned','conflict'].includes(row.status))continue;
  const parts=[tag,stage,row.status];
  if(['hit','miss','refresh'].includes(row.cache))parts.push('cache '+row.cache);
  if(Number.isFinite(row.ms))parts.push(row.ms+' ms');
  if(Number.isFinite(row.input))parts.push('in '+row.input);
  if(Number.isFinite(row.output))parts.push('out '+row.output);
  if(row.stage==='generation'&&row.ms>0&&Number.isFinite(row.output))parts.push('end-to-end '+Math.round(row.output*10000/row.ms)/10+' tok/s');
  gmLog(parts.join(' · '),row.status==='error');
 }
}
function logLocalTurns(stats,model,tag){
 if(!Array.isArray(stats))return;
 const name=gmModelName(model);
 for(const [index,row] of stats.entries()){
  const parts=[tag,name,index?'Retry':'Turn',row.outcome,'ctx '+row.ctx];
  const add=(label,n,unit='')=>{if(Number.isFinite(n))parts.push(label+' '+n+unit)};
  add('total',row.elapsedMs,' ms');add('load',row.loadMs,' ms');
  add('prompt',row.promptMs,' ms');add('generation',row.generationMs,' ms');
  add('in',row.input);add('out',row.output);add('cap',row.limit);
  if(row.diagnosis)parts.push('Ollama '+row.diagnosis);
  if(row.generationMs>0)add('speed',Math.round(row.output*10000/row.generationMs)/10,' tok/s');
  gmLog(parts.join(' · '),false);
 }
}

function gmRankModels(models,provider){
 const preferred=m=>provider==='ollama'?/^gemma3:4b(?:$|-)/i.test(m):/gemini35flashlite/i.test(m.replace(/[^a-z0-9]/gi,''));
 return [...new Set(models)].filter(m=>typeof m==='string'&&!/:batch$/i.test(m)).sort((a,b)=>Number(preferred(b))-Number(preferred(a)));
}
function gmProfile(){
 try{const p=localStorage.getItem('vi.gm.profile');if(['Fast','Immersive'].includes(p))return p}catch{}
 return 'Balanced'
}
function gmProfilePicker(waiting){
 return '<label>Generation profile<select data-gm-profile'+disabled(waiting)+'>'+opt(['Fast','Balanced','Immersive'].map(v=>[v,v]),gmProfile())+'</select></label>'
}
async function sceneRequest(data,fallback=false){
  data={...data,profile:gmProfile()};
  if(data.context?.campaignMemory)gmLog('Memory · '+data.provider+' · '+data.op+' · '+data.context.campaignMemory.recent.length+' records',false);
  const operation=({models:'Load models',turn:data.context?.continuing?'Continue narration':'Narration',players:'Generate players',player_decision:'Player decision'})[data.op];
  const provider=({gemini:/gemini/i.test(data.model||'')?'Gemini / Open WebUI':'Open WebUI'})[data.provider]||'Ollama';
  const started=Date.now();
  const id='#'+started.toString(36).slice(-5)+'-'+(++gmSequence);
  const title=[id,operation,provider,gmModelName(data.model),data.profile].filter(Boolean).join(' · ');
  const label=()=>title+' · '+(Date.now()-started)+' ms';
  gmLog(title+(fallback?' · Fallback':'')+' · Started',false);
  try{
    const reply=await api('/api/game-master',{method:'POST',body:JSON.stringify({...data,technical:true})});
    logGMTrace(reply?.gmTrace,id);
    logLocalTurns(reply?.gmStats,data.model,id);
    if(reply){delete reply.gmStats;delete reply.gmTrace}
    if(data.op==='models'){
      if(!Array.isArray(reply?.models)) throw new SyntaxError();
      gmLog(id+' · Available models · '+reply.models.length,false);
      if(!reply.models.length){
        gmLog(label()+' · No compatible model found');
        return reply;
      }
    }else if(data.op==='players'||data.op==='player_decision'){
      const rows=data.op==='players'?reply?.players:reply?.decisions;
      if(!Array.isArray(rows)||rows.length!==data.context.count)throw new SyntaxError();
    }else if(!reply?.narration || !Array.isArray(reply.choices)) throw new SyntaxError();
    gmLog(label()+' · HTTP 200 · OK',false);
    return reply;
  }catch(error){
    logGMTrace(error.gmTrace,id);
    logLocalTurns(error.gmStats,data.model,id);
    const reasons={
      gm_conflict:'Narrative contradiction',gm_repeat:'Repeated scene rejected',gm_turn:'Incomplete or invalid model reply',gm_context:'Campaign context too large',
      gm_key:'Missing Open WebUI key',gm_model:'Model unavailable',gm_cloud:'Open WebUI request failed',
      gm_http:'Ollama request rejected',gm_timeout:'Ollama timed out',gm_offline:'Ollama unreachable',
      gm_invalid:'Unreadable Ollama reply',openwebui_auth:'Open WebUI access denied',
      openwebui_unavailable:'Open WebUI unreachable',credential_missing:'Missing Open WebUI key'
    };
    const status=error.status?' · HTTP '+error.status:'';
    const reason=Object.hasOwn(reasons,error.code)?reasons[error.code]:
      error.name==='SyntaxError'?'Invalid response format':error.status?'Request rejected':'Connection failed';
    const upstream=error.message?.match(/returned HTTP (\d{3})/);
    gmLog(label()+status+' · '+reason+(upstream?' · Upstream HTTP '+upstream[1]:''));
    throw error;
  }
}
const disabled = value => value ? ' disabled' : '';
const viewTabs = {character:'Character',inventory:'Inventory',npcs:'NPCs',cheats:'Cheats & checks',map:'Map',history:'History'};
const rightTab=id=>['map','history'].includes(id);
const activeLeft=()=>ui.panel||(root?.clientWidth<960?'closed':'character');
const activeRight=()=>ui.rightPanel||(root?.clientWidth<960?'closed':'map');
const drafts = new Map();

function campaignDraft(c){
  if(!drafts.has(c.id)) drafts.set(c.id, {});
  return drafts.get(c.id);
}

function gmProvider(){
  return cur()?.provider==='groq'?'auto':['gemini','auto'].includes(cur()?.provider)?cur().provider:'ollama';
}
const gmShown=models=>models.filter(m=>!(state.hiddenModels||[]).includes(m));
// The list is filtered when loaded, so a new choice means loading it again.
// The rules engine is also loaded without a page, by the parity tests.
document.addEventListener?.('vi:models-shown',()=>{ui.models=undefined});
async function loadGMModels(refresh=false){
  const provider=gmProvider();
  const request=Symbol();
  ui.modelRequest=request;
  ui.loadingModels=true;
  ui.models=[];
  ui.modelProvider=provider;
  ui.modelError='';
  render();
  try{
    let result;
    if(provider==='auto'){
      const order=gmAutoOrder();const providers=order==='local-only'?['ollama']:order==='local'?['ollama','gemini']:['gemini','ollama'];
      let supported=false;
      const results=await Promise.all(providers.map(async p=>{
        try{
          const r=await sceneRequest({op:'models',provider:p,refresh});
          if(r.playersVersion===2)supported=true;
          const models=gmRankModels(gmShown(r.models),p).slice(0,1);
          return models.map(m=>p+'::'+m);
        }catch{return []}
      }));
      result={playersVersion:supported?2:0,models:results.flat()};gmLog('Auto routing · '+order+' · '+result.models.map(gmModelName).join(' → '),false);
    }else{
      result=await sceneRequest({op:'models',provider,refresh});
      result={...result,models:gmShown(result.models)};
    }
    if(ui.modelRequest===request){
      ui.models=result.models;
      if(provider!=='auto')ui.playerSupport=result.playersVersion===2;
      else ui.playerSupport=result.playersVersion===2;
      const c=cur();
      if(c && provider!=='auto' && !ui.models.includes(c.model)){c.model=provider==='gemini'?(ui.models.find(m=>m.toLowerCase().replace(/[^a-z0-9]/g,'').includes('gemini35flashlite'))||''):ui.models[0]||'';save()}
    }
  }catch(error){
    if(ui.modelRequest===request) ui.modelError=error.message;
  }finally{
    if(ui.modelRequest===request){
      ui.loadingModels=false;
      render();
    }
  }
}

function readableScene(text){
  return String(text || '').split(/(?:^|<start_of_image>)\s*(?:turns played\s*:|dice roll\s*:|\d+\s+credits awarded|1[.)]\s+)/im)[0]
    .replace(/<(?:start|end)_of_image>/gi,' ').trim().replace(/\}+$/,'');
}
const journalFilters=[['all','All'],['scene','Narration'],['decision','Decisions'],['roll','Dice'],['damage','Damage'],['event','World'],['note','Notes'],['direction','Director']];
function journalEvents(c){
 const turns=[...(c.scene||[]),...(c.resolved?.started?[c.resolved]:[])];
 const events=c.journal.slice().reverse().concat(turns.filter(t=>t.action).map(t=>({t:t.started||t.t,kind:'decision',text:t.action})));
 const order=e=>e.kind==='decision'?-1:e.kind==='scene'?1:0;
 return events.sort((a,b)=>a.t-b.t || order(a)-order(b));
}
function logView(c){
  const events=journalEvents(c);
  const filter=ui.journalFilter||'all';
  const visible=events.filter(e=>filter==='all'||e.kind===filter);
  const rows=visible.map(e=>`<li class="gm-kind-${esc(e.kind)} deg-${esc(e.degree||'')}"><time>${new Date(e.t).toTimeString().slice(0,5)}</time><span><b>${esc(e.kind==='roll'?(e.actor||c.sheet.name):e.kind==='decision'?'Decision':e.kind==='damage'?'Damage':e.kind==='event'?'World':e.kind==='scene'?'Narration':e.kind==='direction'?'Director':'Note')}</b> · ${esc(e.text)}</span></li>`).join('');
  return `<section class="gm-card gm-ledger"><h3>Journal</h3><label>Filter <select data-journal-filter aria-label="Filter journal">${opt(journalFilters,filter)}</select></label><ol class="gm-log" role="log" tabindex="0">${rows||'<li>No entries in this view.</li>'}</ol>
    <div class="gm-row gm-note"><textarea data-j data-gm-draft="note" rows="1" aria-label="Journal note" placeholder="Add a note…">${esc(campaignDraft(c).note||'')}</textarea><button class="gm-btn" data-act="note">Add</button></div>
    <div class="gm-row gm-note gm-direct"><textarea data-gm-draft="director" rows="2" maxlength="1600" aria-label="Director instructions" placeholder="Instructions">${esc(campaignDraft(c).director||'')}</textarea><button class="gm-btn" data-act="direct">Queue</button></div>
    ${c.directorQueue?.length?'<div class="gm-direct-queue">'+c.directorQueue.map((v,i)=>'<p>'+esc(v)+' <button class="gm-btn" data-act="unqueue" data-index="'+i+'">Remove</button></p>').join('')+'</div>':''}</section>`;
}
const actionRules=[
 ['save_reflex',/\b(take cover|duck behind|step aside|roll aside|me mets a couvert|mets a couvert|me mets à couvert|roule sur le cote|roule sur le côté)\b/i],
 ['blasters',/\b(fire my blaster|fire the blaster|fire my rifle|squeeze the trigger|tire au blaster|tire au fusil|ouvre le feu)\b/i],
 ['tech',/\b(disable the terminal|override the console|bypass the lock|neutralise le terminal|contourne le verrou)\b/i],
 ['perception',/\b(look around|check my surroundings|listen for|regarde autour|ecoute attentivement|écoute attentivement)\b/i],
 ['save_reflex',/\b(leap|leag|dodge|evade|roll away|disengage|recule|esquive|bondis|fuis|saute)\b/i],
 ['melee',/\b(vibroknife|melee|stab|slash|punch|parry|frappe|poignarde|pare|sabre)\b/i],
 ['blasters',/\b(blast|shoot|fire at|open fire|attack|engage in direct combat|tire|tirer|attaque|abats|mitraille)\b/i],
 ['tech',/\b(hack|slice|bypass|repair|pirate|répare|déverrouille)\b/i],
 ['stealth',/\b(sneak|hide|slip past|infiltrate|cache|infiltre|discrètement)\b/i],
 ['persuasion',/\b(persuade|convince|negotiate|intimidate|convaincs|négocie|intimide)\b/i],
 ['deception',/\b(bluff|deceive|lie to|trompe|mens)\b/i],
 ['perception',/\b(scan|search|inspect|detect|fouille|inspecte|repère)\b/i]
];
// Resolve explicit self-treatment locally. The narrator receives the committed result.
const medpacName=name=>/^med\s*-?\s*pack?$/i.test(name.trim());
function speculativeAction(action){
 return /\b(?:don['’]?t|do not|never|ne pas|sans|pas de|if I|si je|refuse to|refuse de|should I|could I|what if|j.hésite|je ne .*pas|je n.*pas)\b/i.test(action||'') ||
  /^\s*(?:(?:I |je )?(?:ask|tell|discuss|demande|parle)\b|[“"«])/i.test(action||'');
}
const plain=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/['’]/g,' ').replace(/[.!?]+$/,'').trim().replace(/\s+/g,' ').trim();
const worn=sh=>sh.worn||{armor:sh.inv.filter(i=>i.qty&&item(i.id).guard).sort((a,b)=>item(b.id).guard-item(a.id).guard)[0]?.id};
function loadout(sh){
 const names=Object.values(worn(sh)).filter(id=>id&&sh.inv.some(i=>i.id===id)).map(id=>item(id).name);
 return '<p class="gm-muted">Equipped · '+esc(names.join(', ')||'None')+(sh.cover?' · Cover +'+coverBonus(sh)+' · remaining: '+(sh.coverLeft||1):'')+'</p>';
}
function resources(c){
 const {inv,credits,worn,cover,coverLeft}=c.sheet;
 return cloneData({inv,credits,worn,cover,coverLeft,hostEnemies:c.hostEnemies,hostDraft:c.hostDraft,
  allies:(c.hostPlayers||[]).slice(1).map(({sheet:s})=>s)});
}
function restoreResources(c,r){
 for(const k of ['inv','credits','worn','cover','coverLeft'])if(k in r)c.sheet[k]=r[k];else delete c.sheet[k];
 if(r.hostEnemies)c.hostEnemies=r.hostEnemies;
 if(r.hostDraft)c.hostDraft=r.hostDraft;
 if(c.hostPlayers)c.hostPlayers=c.hostPlayers.map((p,i)=>i&&r.allies?.[i-1]?{...p,sheet:r.allies[i-1]}:i?p:{...p,sheet:c.sheet});
}
async function applyHostEffects(c){
 const count=c.hostPlayers?.length||0;
 if(ui.hostEffectTarget!==-1||count<2)return medpacIntent(c,c.hostDraft?.action,true);
 const previous=rollSnapshot(c),point=beforeAction(c,'action'),raw=c.hostDraft?.action;
 if(!raw)return false;
 point.resources=resources(c);
 let ok=true,message='';
 gmBatch=true;
 try{
  for(let i=0;i<count;i++){
   ui.hostEffectTarget=i;ui.msg=null;c.hostDraft={...c.hostDraft,action:raw};
   if(!await medpacIntent(c,raw,true)||ui.msg?.bad){ok=false;message=ui.msg?.t||'Could not apply effects.';break}
  }
 }catch(e){ok=false;message=e.message}
 finally{gmBatch=false;ui.hostEffectTarget=-1}
 if(!ok){
  for(const key of Object.keys(c))if(!Object.hasOwn(previous,key))delete c[key];
  Object.assign(c,previous);ui.msg={bad:1,t:message};gmLog('All players · Effects rolled back');return true;
 }
 c.undoSteps=previous.undoSteps||[];rememberAction(c,point);
 if(saveRoll(c,previous,'Apply effects to all players'))ui.msg={t:'Effects applied to all players.'};
 return true;
}
function medpacIntent(c,raw,host=false){
 if(!raw||ui.busy||ui.playing||c.pendingCheck||c.intent||c.resolved||speculativeAction(raw)||raw.includes('?'))return false;
 const parts=plain(raw).split(/\s*(?:[,;]\s*(?:(?:and|then|puis|et)\s+)?|\s+(?:and then|et puis|and|then|puis|et|ensuite)\s+)\s*/).map(s=>s.replace(/^(?:i |je |j )/,'').replace(/^m (injecte|equipe)/,'$1'));
 const cover=/^(?:take cover|duck behind|hide behind|me mets a couvert|me cache derriere|me mets derriere|prends couverture)\b/;
 const kind=s=>/^(?:eat|mange|manger)\b/.test(s)?'food':cover.test(s)?'cover':/^(?:buy|purchase|sell|give|pay|repay|rembourse|send|transfer|trade|exchange|donne|achete|vends|paie|paye|transfere|echange|equip|unequip|wear|equipe|desequipe|enfile|drink|bois|consume|consomme|inject|injecte|heal|soigne|me soigne|leave cover|quitte la couverture)\b/.test(s)||/^(?:use|utilise|apply|applique|take|prends|administer) .*?(?:med[ -]?pac|stimpa|trousse|bandage|potion|medkit|maxdoc|herbs|herbes|first aid kit)/.test(s);
 const skill=s=>shSystem?realmSkill(c.sheet,s):actionRules.find(([,re])=>re.test(s))?.[0];
 const shSystem=!!c.sheet.system;
 if(!parts.some(kind)&&!(parts.length>1&&parts.some(skill)))return false;
 const refuse=t=>{ui.msg={bad:1,t};gmLog('Action · Refused · '+t,false);render();return true};
 if(parts.length>4||parts.some(s=>/\b(?:not|never|refuse|might|maybe|if|si|pas|sans|pourrais|should|could|would)\b/.test(s)))return refuse('Clarify your intent. Use up to four explicit steps.');
 const party=cloneData(c.hostPlayers||[]);
 const targetIndex=host?Math.min(Math.max(0,Number(ui.hostEffectTarget??ui.hostCharacterIndex)||0),Math.max(0,party.length-1)):0;
 const sh=cloneData(targetIndex?party[targetIndex].sheet:c.sheet),world=cloneData(gameState(c)),foes=cloneData((host?c.hostEnemies:c.enemies)||[]);
 sh.worn={...worn(sh)};
 const limits=profile(sh),currency=c.setup?.setting?.money||limits.money;
 const events=[],outcomes=[],started=Date.now();
 const paid={...(c.paidCommitments||{})},payments=[];
 let approval=host,roll,success=true;
 const fail=t=>{throw Error(t)};
 function person(name){
  const allies=host?[c.sheet,...party.slice(1).map(p=>p.sheet)].filter((_,i)=>i!==targetIndex):party.slice(1).map(p=>p.sheet);
  const found=[...(world.npcs||[]),...allies,...(host?foes:[])].filter(p=>p&&plain(p.name)===name);
  if(found.length!==1)fail('Specify one known NPC or ally by exact name.');
  return found[0];
 }
 const aliases=new Map(Object.entries({medpack:'medpac','med pack':'medpac','med pac':'medpac','med-pac':'medpac','trousse de soins':'medpac',stimpack:'medpac',stimpak:'medpac','pistolet blaster':'blaster pistol','fusil blaster':'blaster rifle','armure de combat':'combat armor','gilet rembourre':'padded vest','vibrolame':'vibroknife'}));
 function goods(text,list=sh.inv){
  const [,count,label]=text.match(/^(?:(\d+|a|an|the|my|un|une|mon|ma|le|la|du|des|les|l) )?(.+)$/);
  const q=/^\d+$/.test(count)?Number(count):1;
  if(q<1||q>limits.qty)fail('Quantity outside system limits.');
  const names=[label,label.replace(/s$/,'')].flatMap(n=>[n,aliases.get(n)]);
  if(['potion de soin','potion de soins','herbes de soin','trousse de secours'].includes(label))names.push(plain(gear(sh,limits.supply).name));
  const ids=list.filter(i=>names.includes(plain(item(i.id).name))||names.includes(plain(i.id.replace(/_/g,' '))));
  if(ids.length!==1)fail('Specify one available item. Check inventory and spelling.');
  return {id:ids[0].id,q};
 }
 function move(bag,g,sign){
  const row=bag.find(i=>i.id===g.id),n=(row?.qty??0)+sign*g.q;
  if(!Number.isSafeInteger(n)||n<0||n>999)fail('Insufficient stock or inventory limit.');
  if(!n)bag.splice(bag.indexOf(row),1);else if(row)row.qty=n;else bag.push({id:g.id,qty:n});
 }
 const spend=g=>{if(Object.values(worn(sh)).includes(g.id))fail('Unequip this item first.');move(sh.inv,g,-1)};
 function money(p,d){
  const n=p.credits+d;
  if(!Number.isSafeInteger(n)||n<0||n>9999999||Math.abs(d)>limits.max)fail('Insufficient funds or transfer outside system limits.');
  p.credits=n;
 }
 function step(s,i){
  const food=s.match(/^(?:eat|mange|manger) (.+)$/);
  if(food){
   const g=goods(food[1]),entry=item(g.id),name=plain(entry.name);
   const edible=/^(?:apples?|pommes?|bread|pain|berries|baies|fruit|fruits|ration[s]?|food|nourriture|meal|repas|banana|banane|cheese|fromage|meat|viande|fish|poisson|rice|riz|nuts|noix|snack[s]?|carrot[s]?|carotte[s]?)$/.test(name);
   if(!edible)fail('Specify a food item from this character’s inventory.');
   spend(g);return 'Ate '+g.q+' × '+entry.name+' · '+sh.name
  }
  if(cover.test(s)){if(host)fail("Use the defense modifier in a hosted check.");sh.cover=limits.cover;sh.coverLeft=limits.duration;return 'Cover · +'+limits.cover+' · exchanges: '+limits.duration}
  if(/^(leave cover|quitte la couverture)$/.test(s)){delete sh.cover;delete sh.coverLeft;return 'Cover ended'}
  let m=s.match(/^(equip|unequip|wear|equipe|desequipe|enfile) (.+)$/);
  if(m){
   const {id,q}=goods(m[2].replace(/^de /,"")),slot=gear(sh,id).kind;
   if(q!==1||slot==='consumable'||slot==='story')fail('Choose one wearable item.');
   sh.worn={...worn(sh)};
   if(/^(unequip|desequipe)$/.test(m[1])){
    if(sh.worn[slot]!==id)fail('That item is not equipped.');
    delete sh.worn[slot];return 'Unequipped · '+item(id).name
   }
   sh.worn[slot]=id;return 'Equipped · '+item(id).name
  }
  m=s.match(/^(buy|purchase|sell|achete|vends) (.+?)(?: (?:from|to|a|chez) (.+))?$/);
  if(m){
   const buy=!/^(sell|vends)$/.test(m[1]);
   
   const traders=(world.npcs||[]).filter(n=>/merchant|vendor|trader|marchand|vendeur/i.test([n.name,n.role,n.relationship,n.goal].join(' ')));
   const seller=m[3]?person(m[3]):traders.length===1?traders[0]:null;
   if(!seller||!traders.includes(seller)||seller.attitude==='hostile')fail('Specify an available NPC trader by name.');
   const g=goods(m[2],buy?limits.catalog:sh.inv),cost=gear(sh,g.id).cost;
   if(!Number.isSafeInteger(cost)||cost<1)fail('No catalog price.');
   const price=(buy?cost:Math.floor(cost/2))*g.q;
   money(sh,buy?-price:price);
   if(buy)move(sh.inv,g,1);else spend(g);
   approval=true;return (buy?'Buy ':'Sell ')+g.q+' × '+item(g.id).name+' · '+seller.name+' · '+(buy?'−':'+')+price+' '+currency
  }
  // Accept both recipient-first and amount-first payments.
  const direct=s.match(/^(?:pay|repay|paie|paye|rembourse) (.+?) (\d+) (credits?|coins?|pieces?|gold|or|chinyen|eurodollars?|silver pennies|funds)$/);
  m=direct?[s,direct[2]+' '+direct[3],direct[1]]:s.match(/^(?:give|send|pay|repay|transfer|donne|paie|paye|rembourse|transfere) (.+?) (?:to|a) (.+)$/);
  if(m){
   const p=person(m[2]),cash=m[1].match(/^(\d+) (?:credits?|coins?|pieces?|gold|or|chinyen|eurodollars?|silver pennies|funds)$/);
   approval=true;
   if(cash){
    const n=Number(cash[1]);if(n<1)fail('Enter a positive amount.');
    const debts=/^(?:give|donne) /.test(s)?[]:continuity(c).tracked.filter(x=>x.payment&&plain(x.payment.name)===plain(p.name)&&!c.closedTasks?.includes(x.id));
    const outstanding=debts.filter(x=>(paid[x.id]||0)<x.payment.amount);
    if(debts.length&&!outstanding.length)fail('Commitment already paid. Use give for a new gift.');
    if(outstanding.length>1)fail('Multiple commitments to this recipient. Resolve the ambiguity in Memory first.');
    if(outstanding.length){
     const x=outstanding[0],remaining=x.payment.amount-(paid[x.id]||0);
     if(n>remaining)fail('Payment exceeds remaining commitment: '+remaining);
     paid[x.id]=(paid[x.id]||0)+n;payments.push({name:p.name,n,remaining:remaining-n});
    }
    money(sh,-n);p.credits??=0;money(p,n);return 'Transfer · '+n+' → '+p.name
   }
   const g=goods(m[1]);spend(g);p.inv??=[];move(p.inv,g,1);return 'Give '+g.q+' × '+item(g.id).name+' → '+p.name
  }
  m=s.match(/^(?:trade|exchange|echange) (.+?) (?:for|contre) (.+?) (?:with|avec) (.+)$/);
  if(m){
   const p=person(m[3]),give=goods(m[1]),get=goods(m[2],p.inv||[]);
   spend(give);move(p.inv,get,-1);move(p.inv,give,1);move(sh.inv,get,1);approval=true;
   return 'Trade with '+p.name+' · −'+give.q+' '+item(give.id).name+' / +'+get.q+' '+item(get.id).name
  }
  if(kind(s)){
   m=s.match(/^(?:heal|soigne) (.+?)(?: (?:with|avec) (.+))?$/);
   const use=s.match(/^(?:use|take|inject|apply|administer|drink|consume|injecte|utilise|applique|prends|bois|consomme) (.+?)(?: (?:on|to|sur|a|pour) (.+))?$/);
   if(!m&&!use&&s!=='me soigne')fail('Specify the item and recipient.');
   const name=m?.[1]||use?.[2];
   const p=name&&!/^(me|myself|moi|moi meme|up)$/.test(name)?person(name):sh;
   const g=goods(use?.[1]||m?.[2]||plain(gear(sh,limits.supply).name));
   if(g.id!==limits.supply&&(!g.id.startsWith('custom:')||!/^(med[ -]?pack?|stimpack?|stimpak|medkit|bandage|healing potion|potion of healing|potion de soin[s]?|trousse de soins)$/i.test(item(g.id).name)))fail('Unknown consumable effect.');
   const max=p.hpMax??p.max;
   if(!Number.isSafeInteger(max)||!Number.isSafeInteger(p.hp)||p.hp<0)fail('Set current and maximum HP for this target first.');
   if(p.hp>=max)return 'Full HP · nothing consumed';
   const qty=Math.min(g.q,Math.ceil((max-p.hp)/limits.heal)),amount=Math.min(max-p.hp,qty*limits.heal);
   move(sh.inv,{...g,q:qty},-1);p.hp+=amount;
   return item(g.id).name+' × '+qty+' · '+p.name+' +'+amount+' HP → '+p.hp+'/'+max
  }
  if(skill(s)&&!host&&i===parts.length-1){
   if(sh.system){if(!canRoll(sh,skill(s)))fail('Equip a cyberdeck first.');roll={id:skill(s),realm:true};return 'Check requested · '+roll.id}
   const id=skill(s),attack=['blasters','melee'].includes(id),living=foes.filter(e=>e.hp>0);
   const named=living.filter(e=>(' '+s+' ').includes(' '+plain(e.name)+' '));
   const target=attack?(named.length===1?named[0]:living.length===1?living[0]:null):null;
   if(attack&&!target)fail('Specify one active enemy by name or attack separately.');
   roll={id,target};approval=true;return 'Roll · '+id+(target?' → '+target.name:'')
  }
  fail('Clarify the action or separate the steps. Put one dice check last.');
 }
 try{parts.forEach((s,i)=>events.push(step(s,i)))}
 catch(e){return refuse(e instanceof TypeError?'Invalid campaign data. Check inventory and targets.':e.message)}
 gmLog('Action · Detected '+events.length+' steps · '+parts.map(s=>s.split(' ')[0]).join(' + '),false);
 if(approval&&!gmConfirm('Action plan',events.join('\n')+'\nApply these consequences?'))return true;
 const commit=()=>{
 const previous=rollSnapshot(c),point=beforeAction(c,'action');
 point.resources=resources(c);
 if(!targetIndex)c.sheet=sh;
 if(host&&party[targetIndex])party[targetIndex].sheet=sh;
 c.worldState=world;
 if(payments.length)c.paidCommitments=paid;
 if(host){c.hostPlayers=party;c.hostEnemies=foes;c.hostDraft={...c.hostDraft,action:''}}
 else if(roll?.realm){
  c.enemies=foes;c.pendingCheck={action:raw,skill:roll.id,dc:c.setup?.setting?.level||'moderate',stakes:raw};
 }else{c.enemies=foes;c.resolved={action:raw,started,results:events,success,outcomes,effects:events.slice(0,parts.length)}}
 for(const text of events)c.journal.unshift({kind:'event',text,t:started});
 rememberAction(c,point);
 if(saveRoll(c,previous,'Action applied')){
  for(const p of payments){gmLog('Economy · Payment · '+p.name+' · −'+p.n+' '+currency,false);gmLog('Memory · '+p.name+' · '+(p.remaining?'Remaining '+p.remaining:'Paid'),false)}
  gmLog('Action · '+parts.length+' steps · '+outcomes.length+' rolls · '+(success?'OK':'Partial'),false);
  ui.msg={t:events.join(' · ')};
 }
 render();return true
 };
 if(!roll||roll.realm)return commit();
 return (async()=>{
 if(roll){
  async function check(actor,id,bonus,dc,target){
   const hp=target?.hp;
   const r=await actionCheck(actor,id,bonus,dc,target,sh);
   outcomes.push({actor,skill:id,hit:r.hit,target:target?.name,damage:target?hp-target.hp:0,hpAfter:target?.hp});
   events.push(actor+' · '+r.text);return r.hit;
  }
  success=await check(sh.name,roll.id,mod(sh,roll.id),roll.target?.defense||12,roll.target);
  if(!success)world.clock=Math.min(6,(world.clock||0)+1);
  if(roll.target||!success)for(const e of foes)if(e.hp>0&&sh.hp>0)await check(e.name,'Counterattack',3,guard(sh),sh);
  if(roll.target||outcomes.length>1)tickCover(sh);
 }

 return commit();
 })().catch(e=>{ui.msg={bad:1,t:'Rules service unavailable. No action was applied.'};gmLog('Rules · Action failed');render();return true});
}

function planAction(c,action){
 if(action?.includes('?')||speculativeAction(action))return false;
 if(action&&c.sheet.system&&!c.pendingCheck&&!c.resolved)return realmPlan(c,action);
 if(!action || (c.setup && c.setup.world!=='starwars') || c.resolved || c.pendingCheck) return false;
 const active=c.enemies?.some(e=>e.hp>0);
 const match=actionRules.find(([,pattern])=>pattern.test(action));
 if(!match) return false;
 const skill=match[0];
 const attack=['blasters','melee'].includes(skill);
 const combat=active || attack || skill==='save_reflex';
 const recent=(c.scene||[]).slice(-3).map(t=>t.narration).join(' ');
 const count=/\b(two|2|deux) (sith |imperial )?(troopers|guards|soldats|gardes)/i.test(recent)?2:1;
 const name=/sith trooper/i.test(recent)?'Sith Trooper':'Opponent';
 const enemies=active?c.enemies:combat?Array.from({length:count},(_,i)=>({name:name+' '+(i+1),hp:8,defense:13})):[];
 const named=enemies.filter(e=>e.hp>0&&(' '+plain(action)+' ').includes(' '+plain(e.name)+' '));
 c.intent={action,skill,attack,enemies,target:named.length===1?enemies.indexOf(named[0]):enemies.findIndex(e=>e.hp>0),
   dc:attack?(enemies.find(e=>e.hp>0)?.defense||12):12,
   stakes:attack?'A hit damages the target. Surviving enemies may counterattack.':'Failure advances the threat clock and may trigger enemy attacks.'};
 save();
 render();
 return true;
}
function combatPanel(c){
 const plan=c.intent;
 const enemies=plan?.enemies || c.enemies || [];
 const status=enemies.map(e=>esc(e.name)+' · '+e.hp+' HP').join(' / ');
 if(c.resolved) return '<div class="gm-check">'+status+' <button class="gm-btn" data-act="resolve-again"'+disabled(ui.playing)+'>Continue narration</button></div>';
 if(!plan) return status?'<p>'+status+'</p>':'';
 const target=plan.attack?'<select aria-label="Target" data-target>'+opt(enemies.flatMap((e,i)=>e.hp?[[i,e.name]]:[]),plan.target)+'</select>':'';
 return `<div class="gm-check"><p>${esc(plan.action)}</p>${status}<div class="gm-row">${target}
 <b>${esc(plan.skill==='save_reflex'?'Reflex':plan.skill)} · d20 ${fmt(mod(c.sheet,plan.skill))} vs ${plan.attack?'Defense '+(enemies[plan.target]?.defense||12):'DC '+(plan.dc||12)}</b>
 <button class="gm-btn primary" data-act="resolve">Roll d20</button><button class="gm-btn" data-act="cancel-plan">Cancel</button></div>
 <small>${esc(plan.stakes||(plan.attack?'Hit damages the target. Survivors may counterattack.':enemies.length?'Failure triggers enemy attacks.':'Failure raises tension.'))}</small></div>`;
}
// Campaign facts are derived from recorded actions and confirmed state changes.
function memoryOf(c){
 if(c.memory)return c.memory;
 const facts=(c.scene||[]).filter(t=>t.action).slice(-24).map(t=>({kind:'decision',text:String(t.action).slice(0,400),t:t.t}));
 return {facts,notes:[]}
}
function continuity(c,query=''){
 const turns=(hosted(c)?c.hostTurns:c.scene)||[],people=new Map(),timeline=[],tasks=[];
 let goal='',location='';
 const key=s=>String(s||'').trim().toLowerCase();
 const update=n=>{
  if(!n?.name)return;
  const id=key(n.name),old=people.get(id)||{name:n.name,visits:[]};
  for(const field of ['role','attitude','relationship','goal','lastInteraction'])if(n[field])old[field]=String(n[field]).slice(0,100);
  people.set(id,old);return old;
 };
 turns.forEach((turn,i)=>{
  const next=turns[i+1]?.previousState||gameState(c);
  const state=turn.record||(!hosted(c)?next:{});
  const action=[turn.action,turn.adjudication,...(turn.decisions||[]).map(x=>x.action)].filter(Boolean).join(' · ');
  const story=[turn.narration,...(turn.dialogue||[]).map(d=>d.npc+' '+d.line)].join(' ');
  const text=(action+' '+story).replace(/\s+/g,' ').trim();
  const changes=[];
  if(state.location&&location!==state.location){location=state.location;changes.push(location)}
  if(state.objective&&goal!==state.objective){goal=state.objective;changes.push('Objective · '+goal)}
  const seen=new Set();
  for(const n of [...(state.npcs||[]),...(turn.dialogue||[]).map(d=>({name:d.npc}))]){
   if(!n.name)continue;
   const old=people.get(key(n.name)),before=old?.attitude;
   const person=update(n);
   if(before!==person.attitude&&person.attitude)changes.push(person.name+' · '+person.attitude);
   if(turn.record||key(text).includes(key(n.name)))seen.add(person);
  }
  for(const person of people.values())if(key(text).includes(key(person.name)))seen.add(person);
  for(const person of seen)person.visits.push(i+1);
  const detail=[...changes,action||story].filter(Boolean).join(' · ').slice(0,240);
  timeline.push({turn:i+1,text:detail});
  for(const phrase of text.split(/(?<=[.!?])\s+/)){
   const debt=/\b(owe[sd]?|debt|dette|dois rembourser)\b/i.test(phrase);
   if(!debt&&!/\b(promis(?:e[sd]?|es)?|promets|promesse|swear|pledge|je jure|engage à)\b/i.test(phrase))continue;
   const payment=plain(action).match(/^(?:i promise|i owe|je promets|je dois) (?:to pay |de payer |de rembourser )?(.+?) (\d+) (?:credits?|coins?|pieces?|gold|or|chinyen|eurodollars?|silver pennies|funds)(?:\s|$)/);
   const entry={id:String(turn.t)+'-'+i+'-'+tasks.length,turn:i+1,text:(debt?'Debt · ':'Promise · ')+phrase.slice(0,180)};
   if(payment&&!tasks.some(x=>x.turn===i+1&&x.payment)&&Number.isSafeInteger(Number(payment[2]))&&Number(payment[2])>0)entry.payment={name:payment[1],amount:Number(payment[2])};
   tasks.push(entry);
  }
 });
 for(const n of gameState(c).npcs||[])update(n);
 const next=turns.length+1;
 const tracked=[...tasks,...(c.reminders||[]).filter(r=>!r.anchor||turns.some(t=>t.t===r.anchor))];
 const active=tracked.filter(x=>!c.closedTasks?.includes(x.id)&&(!x.payment||(c.paidCommitments?.[x.id]||0)<x.payment.amount)&&(!x.due||x.due<=next));
 const words=key(query).split(/[^\p{L}\p{N}]+/u).filter(w=>w.length>3);
 const score=t=>words.reduce((n,w)=>n+Number(key(t).includes(w)),0);
 const npcs=[...people.values()].sort((a,b)=>Number(key(query).includes(key(b.name)))-Number(key(query).includes(key(a.name)))||(b.visits.at(-1)||0)-(a.visits.at(-1)||0));
 const relevant=timeline.filter(x=>score(x.text)).reverse().sort((a,b)=>score(b.text)-score(a.text))[0];
 const summary=[gameState(c).objective||goal,location,relevant?.text,timeline.at(-1)?.text].filter(Boolean).join(' · ').slice(0,350);
 const recent=[
  ...active.slice().reverse().sort((a,b)=>Number(!!b.due)-Number(!!a.due)||score(b.text)-score(a.text)).slice(0,2).map(x=>({kind:x.due?'due':'possible commitment',text:x.text+(x.payment?' · Remaining '+Math.max(0,x.payment.amount-(c.paidCommitments?.[x.id]||0)):'')})),
  ...npcs.slice(0,2).map(n=>({kind:'contact',text:[n.name,n.role,n.attitude,n.relationship,n.goal,n.lastInteraction].filter(Boolean).join(' · ').slice(0,180)}))
 ];
 return {summary,timeline,npcs,tracked,recent,next};
}
function memoryContext(c,query=''){
 const m=memoryOf(c),v=continuity(c,query);
 const terms=String(query).toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(w=>w.length>3);
 const score=f=>terms.reduce((n,w)=>n+Number(String(f.text).toLowerCase().includes(w)),0);
 const relevant=m.facts.slice(0,-4).filter(f=>score(f)>0).sort((a,b)=>score(b)-score(a)).slice(0,2);
 const mechanics=(c.journal||[]).filter(e=>['roll','damage','economy','inventory','heal','effect'].includes(e.kind)).slice(0,2).reverse().map(e=>({kind:'recorded consequence',text:[e.actor,e.text].filter(Boolean).join(' · ').slice(0,180)}));
 const recent=[...relevant,...m.facts.slice(-2),...mechanics,...v.recent];
 const result={pinned:m.notes.slice(0,12),checkpoints:v.summary?[{turn:v.next-1,scene:v.summary}]:[],recent:recent.slice(-8)};
 gmLog('Memory · '+(hosted(c)?'Player AI':'Narrator')+' · '+v.npcs.length+' contacts · '+v.recent.length+' selected · '+JSON.stringify(result).length+' chars',false);
 return result;
}
function memoryPanel(dialog,c){
 const v=continuity(c),box=document.createElement('div');
 gmLog('Memory · Open · '+v.tracked.length+' commitments',false);
 const row=(tag,text)=>{const e=document.createElement(tag);e.textContent=text;box.append(e);return e};
 row('h3','Campaign summary');row('p',v.summary||'No recorded events yet.');
 row('h3','Contacts & reputation');
 for(const n of v.npcs)row('p',[n.name,n.role,n.attitude,n.relationship,n.goal,n.lastInteraction,n.visits.length?'Mentioned on turns '+n.visits.join(', '):''].filter(Boolean).join(' · '));
 row('h3','Commitments & reminders');
 row('p','Detected promises and debts are suggestions. Mark resolved or dismiss inaccurate entries. Reminders inform the narrator without changing stats.');
 const closed=new Set(c.closedTasks||[]);
 for(const x of v.tracked.slice().reverse()){
  const line=row('label',''),check=document.createElement('input');check.type='checkbox';check.checked=closed.has(x.id)||Boolean(x.payment&&(c.paidCommitments?.[x.id]||0)>=x.payment.amount);if(x.payment&&(c.paidCommitments?.[x.id]||0)>=x.payment.amount)check.disabled=true;
  check.onchange=()=>check.checked?closed.add(x.id):closed.delete(x.id);
  line.append(check,document.createTextNode(' Resolved · '+(x.due?'Due turn '+x.due:'Turn '+x.turn)+' · '+x.text+(x.payment?' · Paid '+(c.paidCommitments?.[x.id]||0)+' / '+x.payment.amount:'')));box.append(document.createElement('br'));
 }
 const note=row('input','');note.placeholder='Future consequence';note.maxLength=180;
 const delay=row('input','');delay.type='number';delay.min=1;delay.max=100;delay.value=1;delay.setAttribute('aria-label','Turns until due');
 row('small','Turns until due · 1 means next turn');
 const history=row('details','');const title=document.createElement('summary');title.textContent='Timeline · '+v.timeline.length;history.append(title);
 for(const x of v.timeline.reverse()){const line=document.createElement('p');line.textContent='#'+x.turn+' · '+x.text;history.append(line)}
 dialog.querySelector('section').before(box);
 return ()=>{
  if(note.value.trim()&&!delay.valueAsNumber){delay.focus();return false}
  if(!delay.reportValidity())return false;
  c.closedTasks=[...closed];
  if(note.value.trim())c.reminders=[...(c.reminders||[]),{id:uid(),text:note.value.trim(),due:v.next-1+delay.valueAsNumber,anchor:(hosted(c)?c.hostTurns:c.scene)?.at(-1)?.t}];
  return true;
 };
}
function recordMemory(c,action,previous,patch){
 const m=memoryOf(c), facts=[...m.facts];
 const add=(kind,text)=>{
  text=String(text||'').trim().slice(0,400);if(!text)return;
  if(facts.at(-1)?.kind===kind&&facts.at(-1)?.text===text)return;
  facts.push({kind,text,t:Date.now()})
 };
 if(action)add('decision',action);
 for(const k of ['location','objective'])if(patch[k]&&patch[k]!==previous[k])add(k,patch[k]);
 for(const npc of patch.npcs||[]){
  const old=(previous.npcs||[]).find(n=>n.name.toLowerCase()===npc.name.toLowerCase());
  if(!old||(npc.goal&&old.goal!==npc.goal))add('npc',npc.name+(npc.goal?' · Goal: '+npc.goal:' · Encountered'));
  if(npc.attitude&&old?.attitude!==npc.attitude)add('relationship',npc.name+' · '+npc.attitude+(npc.relationship?' · '+npc.relationship:''));
  else if(npc.relationship&&old?.relationship!==npc.relationship)add('relationship',npc.name+' · '+npc.relationship);
 }
 c.memory={...m,facts:facts.slice(-80)};
 gmLog('Memory · Recorded · '+facts.length+' facts',false)
}
function npcRoster(c){
 const dialog=document.createElement('dialog');dialog.className='gm-memory gm-galaxy';
 dialog.innerHTML='<article><header><strong>NPC relationships</strong><button class="gm-btn">×</button></header><section></section></article>';
 const list=dialog.querySelector('section');
 for(const npc of gameState(c).npcs||[]){
  const card=document.createElement('div'),title=document.createElement('h3');
  title.textContent=npc.name;card.append(title);
  for(const [label,key] of [['Attitude','attitude'],['Goal','goal'],['Relationship','relationship'],['Last interaction','lastInteraction']]){
   const line=document.createElement('p');line.textContent=label+' · '+(npc[key]||'Unknown');card.append(line)
  }
  list.append(card)
 }
 if(!list.children.length)list.textContent='No NPCs encountered yet.';
 document.body.append(dialog);dialog.querySelector('button').onclick=()=>dialog.close();
 dialog.onclose=()=>dialog.remove();dialog.showModal()
}
function editMemory(c){
 if(!c)return;
 const dialog=document.createElement('dialog');dialog.className='gm-memory gm-galaxy';
 dialog.innerHTML='<article><header><strong>Campaign memory</strong><button class="gm-btn" data-close>×</button></header>'+
 '<p>Automatic records follow your actions and changes. Pin up to 12 facts for the narrator.</p>'+
 '<label>Pinned facts · one per line<textarea rows="7" maxlength="2400"></textarea></label>'+
 '<h3>Recent records</h3><section></section><footer><button class="gm-btn" data-save>Save memory</button></footer></article>';
 document.body.append(dialog);
 const m=memoryOf(c),input=dialog.querySelector('textarea'),list=dialog.querySelector('section');
 const applyMemory=memoryPanel(dialog,c);
 input.value=m.notes.join('\n');
 for(const f of [...m.facts].reverse()){
  const row=document.createElement('p'),pin=document.createElement('button');
  row.textContent=f.kind+' · '+f.text+' ';pin.textContent='Pin';pin.className='gm-btn';
  pin.onclick=()=>{const lines=input.value.split('\n').filter(Boolean);if(lines.length<12&&!lines.includes(f.text))input.value=[...lines,f.text].join('\n')};
  row.append(pin);list.append(row)
 }
 dialog.querySelector('[data-close]').onclick=()=>dialog.close();
 dialog.querySelector('[data-save]').onclick=()=>{
  const old={...c};if(!applyMemory())return;
  c.memory={...memoryOf(c),notes:[...new Set(input.value.split('\n').map(x=>x.trim().slice(0,200)).filter(Boolean))].slice(0,12)};
  if(!saveRoll(c,old,'Campaign memory'))return;dialog.close();render()
 };
 dialog.onclose=()=>dialog.remove();dialog.showModal()
}
// Turns append scenes and prepend journal entries. Never duplicate the campaign or portrait.
function beforeAction(c,kind){
 return JSON.parse(JSON.stringify({
   kind, hostCount:c.hostTurns?.length||0, sceneCount:c.scene?.length || 0, journalCount:c.journal.length,
   memory:memoryOf(c), paidCommitments:c.paidCommitments||{}, world:gameState(c), enemies:c.enemies, intent:c.intent, check:c.pendingCheck,
   pressure:c.sheet.meters?.pressure,draft:campaignDraft(c).action || '', hp:c.sheet.hp
 }));
}
// Snapshot only mutable game fields. Scenes, maps and portraits stay shared.
function rollSnapshot(c){
 return {...cloneData(c),journal:c.journal.slice(),sheet:cloneData(c.sheet),
   ...(c.enemies?{enemies:cloneData(c.enemies)}:{}),...(c.intent?{intent:cloneData(c.intent)}:{})};
}
function saveRoll(c,previous,operation='Dice result'){
 if(save(operation))return true;
 gmLog('Action · Rolled back after save failure');
 for(const key of Object.keys(c))if(!Object.hasOwn(previous,key))delete c[key];
 Object.assign(c,previous);
 return false;
}
function rememberAction(c,point){
 point.damage=point.hp-c.sheet.hp;
 c.undoSteps=[...(c.undoSteps || []).slice(-9),point];
}
function undoAction(c){
 const point=c?.undoSteps?.at(-1);
 if(!point || ui.busy || ui.playing || c.intent)return;
 if(point.hostCount!=null&&point.hostCount!==(c.hostTurns?.length||0)){ui.msg={bad:1,t:'Rewind the newer decision in History first.'};render();return}
 const added=c.journal.length-point.journalCount;
 if(added<0 || point.sceneCount>(c.scene?.length || 0))return;
 const prev={...c,sheet:cloneData(c.sheet)},hp=c.sheet.hp;
 c.scene=(c.scene || []).slice(0,point.sceneCount);
 c.journal=c.journal.filter((entry,i)=>i>=added || entry.kind==='note');
 c.sheet.hp=Math.min(c.sheet.hpMax, Math.max(0,hp+point.damage));
 if(point.resources){restoreResources(c,point.resources);if(isDn(c.sheet.system)&&!c.sheet.worn){delete c.sheet.baseProtection;restoreLoadout(c.sheet)}}
 if(point.usedItem){
  const entry=c.sheet.inv.find(i=>i.id===point.usedItem);
  if(entry)entry.qty++;else c.sheet.inv.push({id:point.usedItem,qty:1});
 }
 if(point.pressure!=null)c.sheet.meters.pressure=point.pressure;
 c.worldState=point.world;
 if(point.paidCommitments)c.paidCommitments=point.paidCommitments;
 if(point.memory)c.memory=point.memory;else delete c.memory;
 c.enemies=point.enemies;
 c.pendingCheck=point.check || null;
 c.intent=point.intent;
 c.resolved=undefined;
 c.recap='';
 c.undoSteps=c.undoSteps.slice(0,-1);
 if(saveRoll(c,prev,'Undo action')){
   const draft=campaignDraft(c);
   if(!draft.action)draft.action=point.draft;
   ui.msg={t:point.intent || point.check?'Roll undone. You can roll again.':'Last action undone.'};
 }
 render();
}
async function resolveAction(c){
 const plan=cloneData(c.intent);
 if(!plan || ui.playing || ui.busy) return;
 const point=beforeAction(c,'roll'),previous=rollSnapshot(c);
 point.resources=resources(c);
 const staged=cloneData(c.sheet),journal=[];
 const results=[],started=Date.now(),outcomes=[];
 ui.busy=true;
 let animation;
 async function roll(actor,label,bonus,dc,target){
  const before=target?.hp;
  const {hit,text,display}=await actionCheck(actor,label,bonus,dc,target,staged);
  if(!animation)animation=display;
  results.push(actor+' · '+text);
  const damage=target?before-target.hp:0,t=Date.now();
  outcomes.push({actor,skill:label,hit,target:target?.name,damage,hpAfter:target?.hp});
  const split=damage?text.lastIndexOf(' · '+target.name+' −'):-1;
  journal.unshift({kind:'roll',actor,degree:hit?'success':'fail',text:split<0?text:text.slice(0,split),t});
  if(damage)journal.unshift({kind:'damage',text:target.name+' −'+damage+' HP → '+target.hp+' HP',t});

  return hit;
 }
 const foe=plan.attack?plan.enemies[plan.target]:null;
 try{
 const success=await roll(staged.name,plan.skill,mod(staged,plan.skill),foe?.defense || plan.dc || 12,foe);
 const nextWorld=!success?{...gameState(c),clock:Math.min(6,gameState(c).clock+1)}:null;
 if(plan.attack || !success){
  for(const enemy of plan.enemies){
   if(enemy.hp && staged.hp) await roll(enemy.name,'Counterattack',3,guard(staged),staged);
  }
 }
 c.enemies=plan.skill==='save_reflex'&&!plan.attack&&success?[]:plan.enemies;
 if(nextWorld)c.worldState=nextWorld;
 if(plan.attack||outcomes.length>1)tickCover(staged);
 Object.assign(c.sheet,staged);c.journal.unshift(...journal);
 ui.busy=false;
 c.resolved={action:plan.action,started,results,success,outcomes};
 delete c.intent;
 rememberAction(c,point);
 if(!saveRoll(c,previous,'Resolve action')){render();return}
 for(const row of outcomes)gmLog('Dice · '+(row.skill==='Counterattack'?'Counterattack':'Action')+' · '+(row.hit?'Success':'Failure')+' · Damage '+row.damage,false);
 ui.busy=true;
 root?.querySelectorAll('button,select').forEach(el=>el.disabled=true);
 try{await window.ViDice?.show(animation,{anchor:root?.querySelector('[data-act=resolve]')})}
 catch{gmLog('Dice · Animation failed')}
 finally{ui.busy=false}
 render();
 if(cur()===c && ui.view==='play' && c.resolved) return playTurn(c,plan.action);
 }catch(e){ui.busy=false;ui.msg={bad:1,t:'Rules service unavailable. No action was applied.'};gmLog('Rules · Action failed');render()}

}

function atlasField(x){
 return '<label>Setting map · PNG, JPEG or WebP<input type="file" data-map-upload accept="image/png,image/jpeg,image/webp"></label>'+
 (x.atlasKey?'<div class="gm-row">'+esc(x.atlasName)+' <button type="button" class="gm-btn" data-act="clear-atlas">Remove map</button></div>':'')
}
async function attachAtlas(x,file){
 if(!file||ui.uploading)return;
 ui.uploading=true;
 try{
  if(!['image/png','image/jpeg','image/webp'].includes(file.type))throw Error();
  const bitmap=await createImageBitmap(file);bitmap.close();
  const key='atlas:'+crypto.randomUUID();
  await galaxyImage(key,file);x.atlasKey=key;x.atlasName=file.name;ui.msg=null
 }catch{gmLog('Map · Upload failed');ui.msg={bad:true,t:'Cannot store this map. Check the image format and local storage.'}}
 finally{ui.uploading=false;render()}
}
const mapName=c=>!c.setup?.world||c.setup.world==='starwars'?'Galaxy Map':'World Map';
const mapButton=c=>'<button class="gm-btn gm-atlas" data-act="galaxy">Maps</button>';
function mapInfo(c){
 const w=gameState(c);
 const maps=(c.maps||[]).slice().sort((a,b)=>['Galaxy Map','World Map','Local Map'].indexOf(a.type)-['Galaxy Map','World Map','Local Map'].indexOf(b.type));
 return '<h3>Current location</h3><strong>'+esc(w.location||'Not established yet')+'</strong><p>'+esc(w.environment||'')+'</p>'+
 '<h3>Maps</h3><div class="gm-map-list">'+(maps.map(m=>'<button class="gm-btn" data-act="open-map" data-id="'+esc(m.id)+'"><img class="gm-map-thumb" data-map-thumb="'+esc(m.id)+'" alt=""><small>'+esc(m.type)+'</small><span>'+esc(m.name)+'</span></button>').join('')||'<p>No maps saved yet.</p>')+'</div>'+
 '<button class="gm-btn" data-act="galaxy">Manage maps</button>'
}
const mapMigrations=new Set();
async function discoverMaps(c){
 if(c.maps||mapMigrations.has(c.id)||typeof indexedDB==='undefined')return;
 mapMigrations.add(c.id);
 try{
  const setting=c.setup?.setting;
  const defaults=setting?(settingsList().find(x=>x.id===setting.id)||setting):changes(c.setup?.world||'starwars');
  const ids=['session:'+c.id,defaults.atlasKey,...(mapName(c)==='Galaxy Map'?[galaxyKey(c)]:[])].filter(Boolean);
  const found=[];
  for(const id of new Set(ids)){const file=await galaxyImage(id);if(file)found.push({id,type:mapName(c),name:file.name})}
  if(!c.maps&&S.campaigns.includes(c)){c.maps=found;if(!save())delete c.maps;else if(cur()===c&&ui.view==='play'&&activeRight()==='map')render()}
 }catch{gmLog('Map library · Could not load existing maps')}
 finally{mapMigrations.delete(c.id)}
}
const mapThumbCache=new Map();
async function loadMapThumb(id){
 if(!mapThumbCache.has(id)){
  const task=(async()=>{
   const file=await galaxyImage(id);if(!file)return '';
   const bitmap=await createImageBitmap(file);
   try{
    const scale=Math.min(700/bitmap.width,400/bitmap.height,1);
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
    canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);
    return canvas.toDataURL('image/webp',.82);
   }finally{bitmap.close()}
  })().catch(()=>{gmLog('Map · Thumbnail failed');mapThumbCache.delete(id);return ''});
  if(mapThumbCache.size>=64)mapThumbCache.delete(mapThumbCache.keys().next().value);
  mapThumbCache.set(id,task);
 }
 return mapThumbCache.get(id);
}
function hydrateMapThumbs(){
 for(const img of root?.querySelectorAll('[data-map-thumb]')||[]){
  loadMapThumb(img.dataset.mapThumb).then(src=>{
   if(src&&img.isConnected)img.src=src;
  });
 }
}
function galaxyKey(c){
  return JSON.stringify([c.setup?.world || 'starwars', c.setup?.era?.[0] || (c.setup?'default':'Galactic Empire')]);
}
async function galaxyImage(key,file){
 const start=Date.now(),label='Map · IndexedDB '+(file?'write':'read');
 try{
  const result=await gmMapStore(key,file);
  gmLog(label+' · '+(Date.now()-start)+' ms · '+(result===undefined?'Empty':'OK'),false);
  return result;
 }catch(error){gmLog(label+' · Failed');throw error}
}
function gmMapStore(key,file){
  return new Promise((resolve,reject)=>{
    const open=indexedDB.open('vi-galaxy-maps',1);
    open.onupgradeneeded=()=>open.result.createObjectStore('maps');
    open.onerror=()=>reject(open.error);
    open.onsuccess=()=>{
      const db=open.result;
      const tx=db.transaction('maps',file?'readwrite':'readonly');
      const maps=tx.objectStore('maps');
      const request=file?maps.put(file,key):maps.get(key);
      tx.oncomplete=()=>resolve(request.result);
      tx.onabort=()=>reject(tx.error);
      db.close();
    };
  });
}
function rotatePoint(u,v,angle){
  switch((angle+360)%360){
    case 90:return [1-v,u];
    case 180:return [1-u,1-v];
    case 270:return [v,1-u];
    default:return [u,v];
  }
}
function mapPin(c,file,status,mapId){
  const identity=mapId||JSON.stringify([galaxyKey(c),file.name,file.size,file.lastModified]);
  const siteKey=JSON.stringify([identity,(gameState(c).location||'').trim().toLowerCase()]);
  const pins=c.locationPins??={};
  if(c.galaxyPin?.image===identity&&!c.legacyPinSite)c.legacyPinSite=siteKey;
  let point=pins[siteKey]||(c.legacyPinSite===siteKey?c.galaxyPin:null);
  return function attach(viewport,image,button,draw,angle){
    const pin=document.createElement('span');
    pin.className='gm-position';
    pin.textContent='You are here · '+(gameState(c).location||'Current location');
    pin.hidden=true;
    viewport.append(pin);
    let placing=false;
    function update(){
      pin.hidden=!point;
      if(!point)return;
      const rect=image.getBoundingClientRect();
      const bounds=viewport.getBoundingClientRect();
      const [u,v]=rotatePoint(point.u,point.v,angle());
      pin.style.left=(rect.left-bounds.left+rect.width*u)+'px';
      pin.style.top=(rect.top-bounds.top+rect.height*v)+'px';
    }
    function mode(active){
      placing=active;
      place.textContent=active?'Cancel':point?'Move pin':'Place pin';
      place.setAttribute('aria-pressed',String(active));
      remove.hidden=!point;
      viewport.style.cursor=active?'crosshair':'grab';
      status.textContent=active?'Click to place '+(gameState(c).location||'the current location')+'.':file.name+' · '+(gameState(c).location||'Current location');
    }
    function commit(next){
      const previous=pins[siteKey],legacy=c.galaxyPin;
      if(c.legacyPinSite===siteKey)delete c.galaxyPin;
      if(next)pins[siteKey]=next;else delete pins[siteKey];
      if(!save()){
        pins[siteKey]=previous;c.galaxyPin=legacy;
        status.textContent='Could not save your position.';
        return;
      }
      point=next;
      mode(false);
      draw();
    }
    const place=button('Place pin',()=>{
      if(!gameState(c).location){status.textContent='Establish a location in the story first.';return}
      mode(!placing)
    });
    const remove=button('Remove pin',()=>commit(null));
    mode(false);
    viewport.addEventListener('pointerdown',event=>{
      if(!placing || !event.isPrimary || event.button!==0)return;
      event.stopImmediatePropagation();
      const rect=image.getBoundingClientRect();
      if(!rect.width || !rect.height)return;
      const x=(event.clientX-rect.left)/rect.width;
      const y=(event.clientY-rect.top)/rect.height;
      if(x<0 || x>1 || y<0 || y>1)return;
      const [u,v]=rotatePoint(x,y,-angle());
      commit({image:identity,u,v});
    },true);
    return update;
  };
}

async function openGalaxy(c,initialId){
 const legacyKey='session:'+c.id;
 const setting=c.setup?.setting;
 const defaults=setting?(settingsList().find(x=>x.id===setting.id)||setting):changes(c.setup?.world||'starwars');
 const kinds=mapName(c)==='Galaxy Map'?['Galaxy Map','World Map','Local Map']:['World Map','Local Map'];
 const dialog=document.createElement('dialog');
 dialog.className='gm-galaxy'+(initialId?' gm-map-full':'');dialog.dataset.location=gameState(c).location||'';
 dialog.setAttribute('aria-label','Map library');
 dialog.innerHTML='<article><header><strong>Maps · '+esc(gameState(c).location||'Current location')+'</strong><button class="gm-btn" aria-label="Close">×</button></header>'+
 '<div class="map-library"><label>Map type<select></select></label><label>Saved maps<select></select></label>'+
 '<label class="gm-btn">Add map<input type="file" accept="image/png,image/jpeg,image/webp" hidden></label>'+
 '<button class="gm-btn" data-remove>Remove selected</button></div><div class="map-tools"></div><small role="status"></small><section></section></article>';
 document.body.append(dialog);
 const [type,list]=dialog.querySelectorAll('select'),input=dialog.querySelector('input'),status=dialog.querySelector('small'),tools=dialog.querySelector('.map-tools'),preview=dialog.querySelector('section');
 const remove=dialog.querySelector('[data-remove]');
 let viewer,url,selected,seq=0;
 function clear(){viewer?.dispose();viewer=null;if(url)URL.revokeObjectURL(url);url=null;tools.replaceChildren();preview.replaceChildren()}
 function persist(next){const old=c.maps;c.maps=next;if(!save()){c.maps=old;throw Error('Could not save map library.')}}
 function options(){
  list.replaceChildren(...(c.maps||[]).filter(m=>m.type===type.value).map(m=>new Option(m.name,m.id)));
  remove.disabled=!list.options.length;
 }
 async function display(){
  const ticket=++seq;clear();selected=list.value;remove.disabled=!selected;
  if(!selected){status.textContent='Add a map image to this category.';return}
  status.textContent='Loading…';
  try{
   const file=await galaxyImage(selected);
   if(ticket!==seq||!dialog.open)return;
   if(!file){status.textContent='Map image unavailable in local storage.';return}
   url=URL.createObjectURL(file);
   viewer=imageViewer(preview,tools,file,url,{},false,mapPin(c,file,status,selected));
   const known=Object.keys(c.locationPins||{}).flatMap(key=>{
     try{const [id,place]=JSON.parse(key);return id===selected&&c.locationPins[key]&&place?[place]:[]}catch{return []}
   });
   if(known.length){const index=document.createElement('small');index.textContent='Mapped locations · '+known.join(' / ');tools.append(index)}
   status.textContent=file.name;
  }catch{if(ticket===seq)status.textContent='Could not load map.'}
 }
 function refresh(id){options();if(id&&Array.from(list.options).some(o=>o.value===id))list.value=id;display()}
 type.replaceChildren(...kinds.map(k=>new Option(k,k)));
 type.onchange=()=>refresh();list.onchange=display;
 dialog.querySelector('button').onclick=()=>dialog.close();
 dialog.onclose=()=>{seq++;clear();dialog.remove();if(root?.isConnected&&cur()===c&&ui.view==='play'&&activeRight()==='map')render()};
 input.onchange=async()=>{
  const file=input.files[0];input.value='';if(!file)return;
  const kind=type.value;input.disabled=type.disabled=true;
  try{
   if(!['image/png','image/jpeg','image/webp'].includes(file.type))throw Error();
   const bitmap=await createImageBitmap(file);bitmap.close();
   if(!dialog.open)return;
   const id='map:'+crypto.randomUUID();
   await galaxyImage(id,file);
   persist([...(c.maps||[]),{id,type:kind,name:file.name}]);
   if(dialog.open)refresh(id);
  }catch{status.textContent='Could not save map. Check image format and storage.'}
  finally{input.disabled=type.disabled=false}
 };
 remove.onclick=()=>{
  const id=list.value;if(!id||!gmConfirm('Remove map','Remove this map from the campaign?'))return;
  try{persist(c.maps.filter(m=>m.id!==id));refresh()}catch(e){status.textContent=e.message}
 };
 dialog.showModal();
 // Keep maps installed by earlier versions available without replacing them.
 if(!c.maps){
  try{
   const candidates=[legacyKey,defaults.atlasKey,...(mapName(c)==='Galaxy Map'?[galaxyKey(c)]:[])].filter(Boolean);
   const found=[];
   for(const id of [...new Set(candidates)]){
    const file=await galaxyImage(id);
    if(file)found.push({id,type:mapName(c),name:file.name});
   }
   if(!c.maps&&dialog.open)persist(found);
  }catch{status.textContent='Could not migrate existing maps.'}
 }
 if(dialog.open){
   const initial=(c.maps||[]).find(m=>m.id===initialId);
   if(initial)type.value=initial.type;
   refresh(initial?.id);
 }
}

function hosted(c){return c.setup?.profile?.role==='gm'}
function startHostedGame(f){
  if(!f?.era || ui.playing)return;
  if(['gemini','auto'].includes(f.answers.provider) && !gmConfirm('Cloud access','Allow campaign context to be sent to configured cloud providers via Open WebUI? Provider charges may apply.'))return;
  const builder=cloneData(f);
  builder.arch=classesFor(builder).find(x=>x.id!=='custom').id;
  builder.name='AI party';builder.gender='Unspecified';
  const sheet=heroSheet(builder);
  const prefs=f.setting?{world:'custom',setting:cloneData(f.setting),lines:f.setting.lines,veils:f.setting.veils}:{};
  const guide=changes(f.world);
  const camp=launchCampaign({...quick,...prefs,tone:f.answers.tone||quick.tone,duration:f.answers.duration||quick.duration,
    guide:guide.name?{name:guide.name,description:guide.description,rules:guide.rules,opening:guide.opening}:undefined,
    era:[f.era[0]],profile:{...f.answers}},sheet);
  camp.hostBuilder=builder;camp.hostPlayers=[];camp.hostDraft={};save();render();return loadGMModels();
}
function hostView(c){
  const d=c.hostDraft||{}, players=c.hostPlayers||[], waiting=Boolean(ui.playing);
  const model=gmProvider()==='auto'?ui.models?.[0]:(ui.models?.includes(c.model)?c.model:gmProvider()==='gemini'?'':ui.models?.[0]);
  const ready=!!model && !waiting && !ui.loadingModels && ui.playerSupport!==false;
  const field=(key,label,max,rows)=>'<label>'+label+'<textarea data-host-field="'+key+'" maxlength="'+max+'" rows="'+rows+'">'+esc(d[key]||'')+'</textarea></label>';
  const last=c.hostTurns?.at(-1), st=gameState(c);
  const rollIndex=Math.min(Math.max(0,ui.hostRollPlayer||0),Math.max(0,players.length-1));
  const rollSheet=rollIndex===0?c.sheet:players[rollIndex]?.sheet;
  const skills=rollSheet?checks({...c,sheet:rollSheet}).filter(sk=>canRoll(rollSheet,sk.id)):[];
  const rollTools=players.length?'<details><summary>Player dice checks</summary><div class="gm-row">'+
    '<select data-host-roll="player" aria-label="Player">'+opt(players.map((p,i)=>[String(i),p.name]),String(rollIndex))+'</select>'+
    '<select data-host-roll="skill" aria-label="Skill">'+opt(skills.map(k=>[k.id,k.name]),ui.hostRollSkill||skills[0]?.id)+'</select>'+
    '<select data-host-roll="dc" aria-label="Difficulty">'+opt(Object.keys(PACK.dc).map(k=>[k,dcLabel(k)+' ('+(systems[rollSheet?.system]?.dc||PACK.dc)[k]+')']),ui.hostRollDc||'moderate')+'</select>'+
    '<button class="gm-btn" data-act="host-roll"'+disabled(waiting||ui.busy||!skills.length)+'>Roll check</button></div></details>':'';

  const tools='<details class="gm-host-tools"><summary>Game Tool</summary>'+
    '<details><summary>Add an enemy / NPC</summary><label>Name<input data-host-tool="enemyName" maxlength="80" value="'+esc(d.enemyName||'')+'"></label>'+
    '<label>Role / motivation<textarea data-host-tool="enemyReason" rows="2" maxlength="600">'+esc(d.enemyReason||'')+'</textarea></label>'+
    '<label>Vitality<input data-host-tool="enemyHp" type="number" min="1" max="999" value="'+esc(d.enemyHp||'10')+'"></label>'+
    '<button class="gm-btn" data-act="host-add-enemy">Add to scene</button>'+
    (c.hostEnemies||[]).map((n,i)=>'<div class="gm-stat"><span>'+esc(n.name)+' · '+n.hp+'/'+n.max+'</span><button class="gm-btn" data-act="host-remove-enemy" data-id="'+i+'">Remove</button></div>').join('')+'</details>'+
    '<details><summary>Request a dice check</summary><label>Reason<textarea data-host-tool="reason" maxlength="1000" rows="2" placeholder="Why is this check needed?">'+esc(d.reason||'')+'</textarea></label>'+
    '<label>Check type<select data-host-tool="checkType">'+opt([['skill','System skill'],['custom','Custom dice']],d.checkType||'skill')+'</select></label>'+
    (players.length?'<label>Player<select data-host-roll="player">'+opt(players.map((p,i)=>[String(i),p.name]),String(rollIndex))+'</select></label>'+
      '<label>Skill<select data-host-roll="skill">'+opt(skills.map(k=>[k.id,k.name]),ui.hostRollSkill||skills[0]?.id)+'</select></label>'+
      '<label>Difficulty<select data-host-roll="dc">'+opt(Object.keys(PACK.dc).map(k=>[k,dcLabel(k)]),ui.hostRollDc||'moderate')+'</select></label>':'')+
    '<label>Custom dice (e.g. 2d6+3)<input data-host-tool="formula" value="'+esc(d.formula||'2d6')+'" maxlength="16"></label>'+
    '<button class="gm-btn" data-act="host-request-roll"'+disabled(waiting||ui.busy)+'>Request and roll</button>'+
    (c.hostCheck?'<p>'+esc(c.hostCheck.reason)+' · '+esc(c.hostCheck.result)+'</p>':'')+'</details></details>';
  const stateField=(key,label,value)=>'<label>'+label+'<input data-host-state="'+key+'" maxlength="180" value="'+esc(value||'')+'"></label>';
  return '<section class="gm-card gm-scene gm-form"><div class="gm-scene-head"><h3>You are the Game Master</h3>'+
    '<select data-provider aria-label="Player AI provider"'+disabled(waiting)+'>'+opt([['auto','Auto · Cloud → Local'],['gemini','Cloud · Open WebUI'],['ollama','Local · Ollama']],gmProvider())+'</select>'+
    '<select data-gm-model aria-label="Player AI model"'+disabled(gmProvider()==='auto'||waiting)+'>'+opt([['','Choose a model'],...(ui.models||[]).map(m=>[m,m])],model||'')+'</select>'+
    gmProfilePicker(waiting)+'<button class="gm-btn" data-act="models"'+disabled(ui.loadingModels||waiting)+'>Refresh models</button></div>'+
    '<div class="gm-row gm-session-actions"><button class="gm-btn" data-act="rules">Rules</button><button class="gm-btn" data-act="host-rewind"'+disabled(waiting||!c.hostTurns?.length)+'>Rewind</button><button class="gm-btn" data-act="pause"'+disabled(waiting)+'>Pause</button><button class="gm-btn" data-act="episode">Export Markdown</button></div>'+
    (ui.rules?'<section class="gm-rulebox"><h4>Game rules</h4><p>'+rulesText(c)+'</p></section>':'')+
    (gmProvider()!=='ollama'?'<p class="gm-muted">Cloud requests send campaign context to the configured provider and may incur charges.</p>':'')+
    (ui.playerSupport===false?'<p class="gm-err">The server does not support AI players yet. Fully restart Vi Studio after installing this update.</p>':
     !ui.loadingModels&&!model?'<p class="gm-muted">No model available. Refresh models or change provider. You can still write your scene below.</p>':'')+
    (!players.length?'<p>Generate the AI party from your setup, or let the model create it.</p><button class="gm-btn primary" data-act="host-players"'+disabled(!ready)+'>Generate players</button> <button class="gm-btn" data-act="host-manual"'+disabled(waiting)+'>Create players manually</button>':
      '')+
    tools.replace('</details></details>','</details>')+rollTools+'<details><summary>World controls</summary>'+stateField('location','Current location',st.location)+stateField('objective','Active objective',st.objective)+'</details></details>'+
    (last?'<details><summary>Last player decisions</summary>'+last.decisions.map((v,i)=>'<p><b>'+esc(players[i]?.name||'Player')+'</b> · '+esc(v.action)+' <small>'+esc(v.reason)+'</small></p>').join('')+'</details>':'')+
    '<h4>Describe the situation</h4>'+field('narration','Your narration',4000,6)+
    field('action','Action / adjudication',2000,3)+
    (players.length?'<p class="gm-muted">Inventory · '+esc(players[Math.min(Math.max(0,ui.hostEffectTarget??ui.hostCharacterIndex??0),players.length-1)]?.name||'Player')+' · '+esc(((ui.hostEffectTarget===-1?[]:(Number(ui.hostEffectTarget??ui.hostCharacterIndex)||0)===0?c.sheet:players[Number(ui.hostEffectTarget??ui.hostCharacterIndex)||0]?.sheet)?.inv||[]).map(i=>item(i.id).name+' ×'+i.qty).join(', ')||(ui.hostEffectTarget===-1?'Each player uses their own inventory':'Empty'))+'</p>':'')+
    '<div class="gm-row gm-apply-effects">'+(players.length?'<label>Apply to<select data-host-target aria-label="Apply effects to"'+disabled(waiting)+'>'+opt([...(players.length>1?[['-1','All players']]:[]),...players.map((p,i)=>[String(i),p.name])],String(ui.hostEffectTarget??Math.min(ui.hostCharacterIndex||0,players.length-1)))+'</select></label>':'')+'<button class="gm-btn" data-act="apply-effects"'+disabled(waiting||!players.length)+'>Apply effects</button><button class="gm-btn" data-act="undo-action"'+disabled(waiting||!c.undoSteps?.length)+'>Undo action</button></div>'+loadout(c.sheet)+
    '<p class="gm-muted">Record the NPC response, defense and consequences here. This is passed to the players with the scene.</p>'+
    [0,1,2,3].map(i=>field('choice'+i,'Choice '+(i+1),600,1)).join('')+
    '<p class="gm-muted">Each AI player chooses one option or invents a fifth. You decide the consequences.</p>'+
    '<button class="gm-btn primary" data-act="host-decide"'+disabled(!ready||!players.length)+'>Ask players</button>'+
    (waiting?'<p>Players are thinking…</p>':'')+
    (ui.hostHistory && c.hostTurns?.length?'<h4>Session history</h4>'+c.hostTurns.slice().reverse().map(t=>'<article class="gm-card"><p>'+esc(t.narration)+'</p>'+t.decisions.map((v,i)=>'<p>'+esc(players[i]?.name||'Player')+' · '+esc(v.action)+'</p>').join('')+'</article>').join(''):'')+
    '</section>';
}
function manualHostPlayers(c){
  if(!c||!hosted(c)||c.hostPlayers?.length)return;
  c.hostManual??=Array.from({length:Math.max(1,Math.min(4,Number(c.setup.profile.partySize)||1))},()=>({}));
  render();
}
function manualHostForm(c){
  if(!c.hostManual||c.hostPlayers?.length)return '';
  const classes=classesFor(c.hostBuilder).filter(x=>x.id!=='custom'), species=origins(c.hostBuilder);
  return '<section class="gm-card gm-form"><h4>Manual player sheets</h4>'+c.hostManual.map((p,i)=>{
    const field=(k,label)=>'<label>'+label+'<input data-manual-index="'+i+'" data-manual-field="'+k+'" maxlength="300" value="'+esc(p[k]||'')+'"></label>';
    return '<fieldset><legend>Player '+(i+1)+'</legend>'+field('name','Name')+field('concept','Concept')+field('personality','Personality')+field('goal','Goal')+field('bio','Biography')+
      '<label>Class<select data-manual-index="'+i+'" data-manual-field="classId">'+opt(classes.map(x=>[x.id,x.name]),p.classId||classes[0].id)+'</select></label>'+
      '<label>Species / origin<select data-manual-index="'+i+'" data-manual-field="species">'+opt(species.map(x=>[x,x]),p.species||species[0])+'</select></label></fieldset>';
  }).join('')+'<button class="gm-btn primary" data-act="host-manual-save">Save players</button> <button class="gm-btn" data-act="host-manual-cancel">Cancel</button></section>';
}
function saveManualHost(c){
  if(!c?.hostManual)return;
  try{
    const classes=classesFor(c.hostBuilder).filter(x=>x.id!=='custom'), species=origins(c.hostBuilder);
    const players=c.hostManual.map(p=>{
      if(!p.name?.trim())throw Error('Enter a name for each player.');
      const f=cloneData(c.hostBuilder);f.arch=p.classId||classes[0].id;f.species=p.species||species[0];
      if(!classes.some(x=>x.id===f.arch)||!species.includes(f.species))throw Error('Choose a valid class and species.');
      f.name=p.name.trim();const sheet=heroSheet(f);sheet.bio=p.bio||'';
      return {name:f.name,concept:p.concept||classOf(sheet).name,personality:p.personality||'',goal:p.goal||'',bio:p.bio||'',classId:f.arch,species:f.species,sheet};
    });
    c.hostPlayers=players;c.sheet=players[0].sheet;c.name=players[0].name+' · '+c.setup.era[0];delete c.hostManual;save();render();
  }catch(e){ui.msg={bad:1,t:e.message};render()}
}
function hostAddEnemy(c){
  if(!hosted(c))return;
  const d=c.hostDraft||{},name=(d.enemyName||'').trim(),hp=Number(d.enemyHp||10);
  if(!name||!Number.isInteger(hp)||hp<1||hp>999){ui.msg={bad:1,t:'Enter a name and valid vitality.'};render();return}
  c.hostEnemies??=[];c.hostEnemies.push({name,reason:d.enemyReason||'',hp,max:hp});
  c.journal.unshift({t:Date.now(),kind:'note',text:'NPC added: '+name});
  delete d.enemyName;delete d.enemyReason;delete d.enemyHp;save();render();
}
async function hostRequestRoll(c){
  if(!hosted(c)||ui.busy||ui.playing)return;
  const draft=c.hostDraft||{},reason=(draft.reason||'').trim();
  if(!reason){gmLog('Dice check · Missing reason',false);ui.msg={bad:1,t:'Enter the reason for the check.'};render();return}
  if(draft.checkType!=='custom'){
    if(!c.hostPlayers?.length){ui.msg={bad:1,t:'Create players before requesting a system check.'};render();return}
    return hostRoll(c,reason);
  }
  let result;
  try{result=(await api('/api/game-master/roll',{method:'POST',body:JSON.stringify({kind:'pool',formula:draft.formula||'2d6'})})).result}catch{}
  if(!result){gmLog('Custom roll · Invalid formula');ui.msg={bad:1,t:'Use 1–20 dice with 2–100 sides, e.g. 2d6+3.'};render();return}
  const previous=rollSnapshot(c);
  c.hostCheck={reason,result,sourceAction:draft.action};
  c.journal.unshift({t:Date.now(),kind:'roll',text:(draft.formula||'2d6')+' · '+result+' · '+reason});
  saveRoll(c,previous,'Custom dice check');render();
}
async function prepareExchange(c,hit,critical){
 const sh=c.sheet,enemy=c.enemies?.find(x=>x.hp>0)||{name:'Opponent',hp:8,defense:sh.system==='ad2'?7:13};
 const result=await api('/api/game-master/roll',{method:'POST',body:JSON.stringify({
  kind:'exchange',system:sh.system,hit,critical:!!critical,damage_die:sh.damage||6,
  enemy_hp:enemy.hp,hp:sh.hp,ac:effectiveAC(sh)
 })});
 return {result,enemy};
}
function applyExchange(c,prepared){
 const {result:r,enemy}=prepared,sh=c.sheet;
 if(!c.enemies?.includes(enemy))c.enemies=[enemy];
 enemy.hp=r.enemy_hp;sh.hp=r.hp;
 const notes=['Damage '+r.damage+' · foe '+enemy.hp+' HP'];
 if(r.counter){
  const k=r.counter;
  if(k.confirmation)notes.push('Foe confirmation · '+k.confirmation);
  const text='Counterattack · d20 ['+k.face+'] '+fmt(k.bonus)+' vs '+k.target+' · −'+k.lost+' HP';
  c.journal.unshift({kind:'roll',actor:enemy.name,text,t:Date.now(),degree:k.lost?'success':'fail'});notes.push(text);
 }
 return notes.join(' · ');
}
async function actionCheck(actor,label,bonus,dc,target,sheet){
 const check={system:'starwars',action:true,skill:label,counter:label==='Counterattack',
  target:dc,hasTarget:!!target,sheet:{attrs:sheet.attrs,skills:sheet.skills}};
 const r=await api('/api/game-master/roll',{method:'POST',body:JSON.stringify({check})});
 if(!Array.isArray(r.dice)||!Array.isArray(r.damage))throw Error('Invalid rules response.');
 const hit=['success','strong','critical'].includes(r.degree);
 const display={label:actor+' · '+label,expr:'1d20 '+fmt(r.modifier),dice:r.dice,modifier:r.modifier,total:r.total,dc,degree:r.degree};
 let text=label+' · d20 ['+r.dice[0].value+'] '+fmt(r.modifier)+' = '+r.total+' vs '+dc+(hit?' · Success':' · Failure');
 if(hit&&target){
  target.hp=Math.max(0,target.hp-r.damage.reduce((a,b)=>a+b,0));
  text+=' · '+target.name+' −'+r.damage.join(' −')+' HP → '+target.hp+' HP';
 }
 gmLog('Rules · starwars · '+label+' · Python · '+r.degree,false);
 return {hit,text,display};
}
async function systemCheck(sh,skill,dc,options={}){
 const {spec,label}=describeCheck(sh,skill,dc,options),started=Date.now();
 const check={system:spec.system,skill,difficulty:dc,npc:!!options.npc,mode:options.mode||'',pending:!!options.pending,
  sheet:{attrs:sh.attrs,skills:sh.skills,scores:sh.scores,bab:sh.bab,meters:sh.meters}};
 try{
  const result=await api('/api/game-master/roll',{method:'POST',body:JSON.stringify({check})});
  if(!Array.isArray(result.dice)||!Number.isInteger(result.total)||!result.degree)throw Error('Invalid rules response.');
  const expr=result.dice.map(d=>'1d'+d.sides).join('+')+' '+fmt(result.modifier)+(spec.mode?(spec.mode==='adv'?' with advantage':' with disadvantage'):'');
  gmLog('Rules · '+spec.system+' · '+skill+' · Python · '+result.degree+' · '+(Date.now()-started)+' ms',false);
  return {...result,label,expr};
 }catch(e){
  gmLog('Rules · '+spec.system+' · '+skill+' · Python unavailable',true);
  throw Error('Rules service unavailable. No dice were applied. Try again.');
 }
}
async function hostRoll(c,reason=''){
  if(!hosted(c)||ui.busy||ui.playing)return;
  const i=Math.min(Math.max(0,ui.hostRollPlayer||0),c.hostPlayers.length-1), sh=i===0?c.sheet:c.hostPlayers[i].sheet;
  const skills=checks({...c,sheet:sh}).filter(sk=>canRoll(sh,sk.id));
  const skill=skills.find(x=>x.id===ui.hostRollSkill)?.id||skills[0]?.id, dc=ui.hostRollDc||'moderate';
  if(!skill)return;
  ui.busy=true;render();
  try{
    const roll=await systemCheck(sh,skill,dc);
    try{if(window.ViDice)await window.ViDice.show(roll)}catch{gmLog('Dice · Animation failed')}
    const previous=rollSnapshot(c);
    c.journal.unshift({t:Date.now(),kind:'roll',actor:sh.name,degree:roll.degree,text:skill+' · '+roll.dice.map(d=>d.value).join(' + ')+' '+fmt(roll.modifier||0)+' = '+roll.total+' vs '+roll.dc});
    if(reason){
      const entry=c.journal[0];
      entry.text+=' · '+reason;
      c.hostCheck={reason,result:entry.text,sourceAction:c.hostDraft?.action};
    }
    saveRoll(c,previous,'AI player check · '+roll.degree);
  }catch(e){gmLog('AI player check · Failed');ui.msg={bad:1,t:'Could not finish the roll.'}}
  finally{ui.busy=false;render()}
}
function requestFromAction(text){
 const match=/^(?:(?:you must|please|can you|you should)\s+)?(?:roll|request|make)\s+(?:(?:a|the)\s+)?(?:dice\s+check|check|dice|a d20)(?:\s+for\s+(.+?))?[.!?]*$/i.exec(text.trim())
   || /^(?:fais|demande|lance) (?:un |le )?jet(?: de dés?)?(?: (?:de |pour )?(.+?))?[.!?]*$/i.exec(text.trim());
 return match?(match[1]||text.trim()):'';
}
async function hostedRequest(c,op){
  if(!c || !hosted(c) || ui.playing)return;
  const count=Math.max(1,Math.min(4,Number(c.setup.profile.partySize)||1));
  const d=c.hostDraft||{}, choices=[0,1,2,3].map(i=>(d['choice'+i]||'').trim());
  if(op==='player_decision' && (!(d.narration||'').trim() && !(d.action||'').trim())){
    ui.msg={bad:1,t:'Enter a narration or an action.'};render();return;
  }
  if(op==='player_decision' && choices.some(Boolean) && choices.some(x=>!x)){
    ui.msg={bad:1,t:'Leave all choices blank for a free reaction, or fill all four.'};render();return;
  }
  const reason=op==='player_decision'&&requestFromAction(d.action||'');
  if(reason && c.hostCheck?.sourceAction!==d.action){
    d.reason=reason;d.checkType='skill';
    ui.msg={t:'Choose the player and skill, then select Request and roll. Click Ask players again for their reaction.'};
    render();
    const input=root?.querySelector('[data-host-tool="reason"]');
    if(input){
      input.closest('.gm-host-tools').open=true;
      input.closest('details').open=true;
      input.focus();input.scrollIntoView({block:'center'});
    }
    return;
  }
  const provider=gmProvider();
  const selected=ui.models?.includes(c.model)?c.model:provider==='gemini'?'':ui.models?.[0];
  const candidates=provider==='auto'?(ui.models||[]).map(m=>[m.split('::')[0],m.split('::').slice(1).join('::')]):
    [[provider,selected]];
  if(!candidates.length || !candidates[0][1]){gmLog('AI player · No model selected');return}
  ui.playing=c.id;render();
  try{
    let result, failure;
    const context={count,setting:c.setup.setting?.name||worldOf(c)[0],era:c.setup.era?.[0],
      period:c.setup.profile.period,tone:c.setup.tone,duration:c.setup.duration,language:c.setup.profile.language,
      description:c.setup.profile.partyDescription||'',premise:c.setup.profile.motivation||'',worldNotes:c.setup.profile.background||'',preferences:Object.fromEntries(prompts.map(([id])=>[id,c.setup.profile[id]])),guide:c.setup.guide,
      settingGuide:c.setup.setting?{description:c.setup.setting.description,rules:c.setup.setting.rules}:undefined,
      worldState:gameState(c),hostEnemies:c.hostEnemies||[],requestedCheck:c.hostCheck,
      sheets:(c.hostPlayers||[]).map((p,i)=>{const sh=i===0?c.sheet:p.sheet;return {name:sh.name,hp:sh.hp,hpMax:sh.hpMax,scores:sh.scores,skills:sh.skills,inventory:sh.inv,credits:sh.credits}}),
      recentJournal:(c.journal||[]).slice(0,8),
      classes:classesFor(c.hostBuilder).filter(x=>x.id!=='custom').map(x=>[x.id,x.name]),species:origins(c.hostBuilder),
      players:(c.hostPlayers||[]).map(({name,concept,personality,goal,bio})=>({name,concept,personality,goal,bio})),
      narration:op==='player_decision'?d.narration:undefined,adjudication:op==='player_decision'?d.action||'':undefined,choices:op==='player_decision'?choices.filter(Boolean):undefined,
      campaignMemory:op==='player_decision'?memoryContext(c,[d.action,d.narration].join(' ')):undefined,history:op==='player_decision'?(c.hostTurns||[]).slice(-4).map(t=>({narration:t.narration.slice(0,600),decisions:t.decisions})):undefined};
    for(const [p,m] of candidates){
      try{
        result=await sceneRequest({op,provider:p,model:m,context},!!failure);break;
      }catch(e){failure=e}
    }
    if(!result)throw failure||Error('No model available');
    const rollback=rollSnapshot(c);
    if(op==='players'){
      const players=result.players.map(p=>{
        const f=cloneData(c.hostBuilder);
        if(!classesFor(f).some(x=>x.id===p.classId && x.id!=='custom') || !origins(f).includes(p.species))throw Error('Invalid character class or species');
        f.arch=p.classId;f.species=p.species;
        f.name=p.name;const sheet=heroSheet(f);sheet.bio=p.bio;
        return {...p,sheet};
      });
      c.hostPlayers=players;c.sheet=players[0].sheet;c.name=players[0].name+' · '+c.setup.era[0];
    }else{
      const decisionId=uid();const decisionTime=Date.now();
      c.hostTurns??=[];c.hostTurns.push({decisionId,record:{location:gameState(c).location,objective:gameState(c).objective,npcs:[]},t:decisionTime,narration:(d.narration||'').trim(),adjudication:d.action||'',choices:choices.filter(Boolean),decisions:result.decisions});
      c.journal.unshift({t:decisionTime,decisionId,kind:'decision',text:result.decisions.map((v,i)=>c.hostPlayers[i].name+': '+v.action).join(' · ')});
      c.hostDraft={};delete c.hostCheck;
    }
    if(!saveRoll(c,rollback,op==='players'?'AI party':'AI decision'))return;
  }catch(e){gmLog('AI player · Operation failed');ui.msg={bad:1,t:e.message||'AI player request failed. Your draft is preserved.'}}
  finally{ui.playing=null;render()}
}
function rulesDescription(c){
 const key=c.sheet.system||'starwars';
 const descriptions={
 starwars:'Vi Star Wars rules. Roll d20 + ability modifier + skill rank against the announced difficulty. A natural 20 is a critical success and doubles damage dice in combat. A natural 1 causes a complication. Equipped armor adds to Guard. A medpac restores up to 5 HP. The GM sets the stakes before each roll.',
 me:'Vi Middle-Earth adaptation. Roll d12 + attribute + training. Trained heroes add a d6. Failure raises Shadow and Peril. At 3 Shadow, checks take −1. A successful Courage check removes one Shadow. Healing herbs restore up to 4 HP. Cover lasts two exchanges.',
 br:'Vi Blade Runner adaptation. Roll 2d6 + attribute + training against the difficulty. Failure raises Stress and Exposure. At 3 Stress, checks take −1. Successful Empathy removes one Stress. Failed combat checks can cost HP. The published RPG uses a different dice system.',
 nc:'Vi Cyberpunk 2077 adaptation. Roll d10 + attribute + training. The five attributes are Body, Reflexes, Technical Ability, Intelligence and Cool. Failure raises Heat and Exposure. At 3 Heat, checks take −1. Successful Stealth reduces Heat. Quickhacking requires a cyberdeck.',
 ad2:'AD&D 2e inspired. Lower AC is better. Weapon attacks use d20 + bonus against 20 − target AC, reflecting THAC0. Other checks roll at or below an adjusted ability. Vi uses level-one story encounters and simplified damage.',
 dd35:'D&D 3.5 inspired. Roll d20 + attack bonus against AC. A natural 20 threatens a critical and requires a confirmation roll. Skills and saves use their relevant modifiers. Vi uses simplified level-one encounters.',
 dd5:'D&D 5e inspired. Roll d20 + ability modifier + proficiency when applicable against DC or AC. Advantage keeps the higher d20 and disadvantage the lower. A natural 20 weapon attack rolls damage dice twice. Vi uses simplified encounters.',
 free20:'Custom d20 rules. Roll d20 + attribute + training against the selected difficulty. Failed checks raise Pressure. At 3 Pressure, checks take −1. Successful Empathy reduces Pressure.',
 free10:'Custom d10 rules. Roll d10 + attribute + training against the selected difficulty. Failed checks raise Pressure. At 3 Pressure, checks take −1. Successful Empathy reduces Pressure.',
 free6:'Custom 2d6 rules. Roll two d6 + attribute + training against the selected difficulty. Failed checks raise Pressure. At 3 Pressure, checks take −1. Successful Empathy reduces Pressure.'
 };
 return (descriptions[key]||'Use the campaign difficulty and skill settings.')+(c.setup?.setting?.rules?'\nSetting guidance · '+c.setup.setting.rules:'');
}
function rulesText(c){return esc(rulesDescription(c)).replace(/\n/g,'<br>')}
let gmSpeechEpoch=null;
function stopGMSpeech(){if(gmSpeechEpoch!==null&&gmSpeechEpoch===playbackEpoch)stopAssistantAudio();gmSpeechEpoch=null}
function sceneView(c){
  if(hosted(c))return hostView(c)+manualHostForm(c);
  const story=c.scene || [];
  const last=story.at(-1);
  const model=gmProvider()==='auto'?ui.models?.[0]:(c.model || (gmProvider()==='gemini'?'':ui.models?.[0]));
  const waiting=Boolean(ui.playing);
  const draft=campaignDraft(c);
  const canPlay=model && (ui.models || []).includes(model) && !waiting && !ui.busy && !c.pendingCheck && !c.intent && !c.resolved && c.sheet.hp>0;
  const opening=!last && c.setup?.era && c.setup.profile;
  const localTurn=gmProvider()==='ollama'||(gmProvider()==='auto'&&c.lastNarrator?.startsWith('ollama::'));
  const checkInfo=c.pendingCheck;
  const system=systems[c.sheet.system];
  const formula=checkInfo&&isDn(c.sheet.system)?(c.sheet.system==='ad2'&&!weapon(checkInfo.skill)?'d20 ≤ ':'d20 '+fmt(checkInfo.npc?3:mod(c.sheet,checkInfo.skill))+' ≥ '):checkInfo&&system?(system.die===6?'2d6':system.die===12&&!checkInfo.npc&&c.sheet.skills[checkInfo.skill]?'d12 + d6':'d'+system.die)+' '+fmt(checkInfo.npc?3:mod(c.sheet,checkInfo.skill))+' · ':'';
  const recap=c.recap?'<p class="gm-recap">'+esc(readableScene(c.recap))+'</p>':'';
  const checkBanner=checkInfo?'<div class="gm-check"><b>'+esc(checkInfo.npc || c.sheet.name)+' · '+esc(checks(c).find(sk=>sk.id===checkInfo.skill)?.name)+' · '+formula+(isDn(c.sheet.system)?diceTarget(c.sheet,checkInfo.skill,checkInfo.dc,checkInfo.npc):'DC '+(systems[c.sheet.system]?.dc||PACK.dc)[checkInfo.dc])+'</b> · '+esc(checkInfo.stakes)+(c.sheet.system==='dd5'?'<select data-r="mode" aria-label="Story roll mode">'+opt([['','Normal'],['adv','Advantage'],['dis','Disadvantage']],ui.mode)+'</select>':'')+' <button class="gm-btn primary" data-act="story-roll"'+disabled(ui.busy || waiting)+'>Roll check</button>'+(checkInfo.action?'<button class="gm-btn" data-act="cancel-test"'+disabled(ui.busy)+'>Cancel</button>':'')+'</div>':'';
  const speech=last&&gmPreference('speech')==='manual'?'<button class="gm-btn gm-icon-btn" data-act="read-scene" aria-label="Read latest scene aloud" title="Read latest scene aloud">'+gmIcon('listen')+'</button><button class="gm-btn gm-icon-btn" data-act="stop-scene" aria-label="Stop narration audio" title="Stop narration audio">'+gmIcon('stop')+'</button>':'';
  const storyActions='<div class="gm-row gm-session-actions"><button class="gm-btn" data-act="rules" aria-expanded="'+Boolean(ui.rules)+'" aria-controls="gm-rules">Rules</button><button class="gm-btn" data-act="pause"'+disabled(waiting || ui.busy)+'>Pause</button><button class="gm-btn" data-act="rewind" title="Rewind the last narration and keep dice rolls"'+disabled(!last?.previousState || waiting || ui.busy || c.intent || c.resolved)+'>Rewind</button><button class="gm-btn gm-export-action" data-act="episode">Export Markdown</button>'+speech+'</div>';
  const turns=story.slice(-6).map(turn=>'<div class="gm-turn">'+
    (turn.action?'<p class="gm-action">'+esc(turn.action)+'</p>':'')+
    '<p class="gm-narration">'+esc(readableScene(turn.narration)).replace(/\*([^*]+)\*/g,'<em>$1</em>')+'</p>'+ (turn.dialogue || []).map(line=>'<blockquote><strong>'+esc(line.npc.replace(/^world\.npcs\./i,''))+'</strong><p>'+esc(readableScene(line.line))+'</p></blockquote>').join('')+'</div>').join('');
  return '<section class="gm-card gm-scene"><div class="gm-scene-head"><h3>Scene</h3>'+
    '<select data-provider aria-label="Game Master provider"'+disabled(waiting)+'>'+opt([['auto','Auto · Cloud → Local'],['gemini','Cloud · Open WebUI'],['ollama','Local · Ollama']],gmProvider())+'</select>'+
    '<select data-gm-model aria-label="Game Master model"'+disabled(gmProvider()==='auto')+'>'+opt([['','Choose a model'],...(ui.models || []).map(m=>[m,m])],model || '')+'</select>'+
    gmProfilePicker(waiting)+'<button class="gm-btn" data-act="models"'+disabled(ui.loadingModels)+'>Refresh models</button></div>'+(gmProvider()==='gemini'?'<p class="gm-muted">Campaign context goes to the selected Open WebUI model. Provider charges may apply.</p>':'')+storyActions+(gmProvider()==='auto'?'<p class="gm-muted">Automatic fallback · '+esc(c.lastNarrator||'No narrator used yet')+'</p>':'')+recap+
    (ui.modelError?'<p class="gm-err" role="status">'+esc(ui.modelError)+'</p>':'')+
    (!ui.loadingModels && !ui.modelError && ui.models?.length===0?(gmProvider()==='gemini'?'<p class="gm-muted">No chat model found in Open WebUI. Check Assistant and refresh.</p>':'<p class="gm-muted">Install a local Ollama model to play with the GM.</p>'):'')+
    (ui.rules?'<section class="gm-rulebox" id="gm-rules"><h4>Game rules</h4><p>'+rulesText(c)+'</p></section>':'')+
    '<div class="gm-story" tabindex="0" aria-label="Scene narration">'+(turns || (opening?'<p class="gm-muted">'+(waiting?'The GM is writing your introduction…':'Choose a model and start your introduction.')+'</p>':'<p class="gm-muted">Start the scene or describe what your character does.</p>'))+'</div>'+
    (waiting?'<div class="gm-generation" role="progressbar" aria-label="Narrator generating"><span></span></div>':'')+
    '<div class="gm-row"><button type="button" class="gm-btn" data-act="undo-action" title="Undo the last action and its consequences. Cancel any planned action first."'+disabled(waiting || ui.busy || c.intent || !c.undoSteps?.length)+'>↶ Undo action</button><button type="button" class="gm-btn" data-act="continue-story" title="Continue the scene without taking an action"'+disabled(!canPlay||!last)+'>Continue</button></div>'+
    checkBanner+combatPanel(c)+(c.sheet.hp===0?'<p class="gm-err">Incapacitated · recover vitality in Cheats before acting.</p>':'')+
    (last&&!localTurn&&last.choices?.length?'<div class="gm-choices" aria-label="Suggested actions">'+last.choices.map((choice,i)=>
      '<button class="gm-btn" data-act="choice" data-index="'+i+'"'+disabled(!canPlay)+'><span class="gm-choice-key" aria-hidden="true">'+(i+1)+'</span><span>'+esc(choice)+'</span></button>').join('')+'</div>':'')+
    '<div class="gm-row gm-note gm-action-bar"><textarea data-gm-draft="action" aria-label="Free action" title="Enter to play · Shift+Enter for a new line" rows="2" maxlength="1600" '+(opening?'hidden disabled':'')+' placeholder="What do you do?">'+esc(draft.action || '')+'</textarea>'+
    '<button class="gm-btn primary" data-act="play"'+disabled(!canPlay)+'>'+
    (waiting?'GM is writing…':last?'Play action':opening?'Generate introduction':'Start scene')+'</button>'+
    (last&&!localTurn?'<button class="gm-btn" data-act="delay"'+disabled(!canPlay)+'>Wait · +1 tension</button>':'')+'</div></section>';
}

function recentSpeakers(story){
 const cast=new Map();
 for(const turn of story.slice(-5)){
  for(const entry of turn.dialogue||[]){
   const name=String(entry.npc||'').trim();
   if(!name)continue;
   const key=name.toLowerCase(),first=cast.get(key)?.intro;
   const text=readableScene(turn.narration),pos=text.toLowerCase().indexOf(key);
   const intro=first||(pos<0?'':text.slice(Math.max(0,pos-35),pos+100));
   cast.delete(key);
   cast.set(key,{name,intro,lastLine:String(entry.line||'').slice(0,100)});
  }
 }
 return [...cast.values()].slice(-4);
}
function continueStory(c){
 if(!c?.scene?.length||hosted(c)||c.intent||c.resolved||c.pendingCheck||ui.busy||ui.playing||c.sheet.hp<=0)return;
 return playTurn(c,'',true);
}
async function playTurn(c, action,continuing=false){
  const model=gmProvider()==='auto'?ui.models?.[0]:(c.model || (gmProvider()==='gemini'?'':ui.models?.[0]));
  if(ui.playing || ui.busy || c.pendingCheck || !model || !ui.models?.includes(model)) return;
  const story=c.scene || [];
  const since=story.at(-1)?.t || 0;
  ui.playing=c.id;
  render();
  try{
    const point=!c.resolved && (story.length || action) ? beforeAction(c,'action') : null;
    const previousState=gameState(c);
    const queued=continuing?[]:(c.directorQueue||[]).slice();
    const context={
      setting:c.setup?.setting?'Custom setting':c.sheet.system==='br'?'Blade Runner':c.sheet.system==='nc'?'Night City':worldOf(c)[0], era:c.setup?.era?.[0] || ((!c.setup || c.setup.world==='starwars')?PACK.era_default:''),
      campaignInstructions:c.directives,worldGuide:c.setup?.guide,settingGuide:c.setup?.setting?Object.fromEntries(['name','period','description','stakes','opening','rules','money','level','cost'].map(k=>[k,c.setup.setting[k]])):undefined,
      resolution:c.resolved,equipped:worn(c.sheet),cover:c.sheet.cover,enemies:c.enemies,defenses:defenses(c.sheet), attributes:c.sheet.attrs,
      tone:c.setup?.tone, duration:c.setup?.duration, boundaries:{lines:c.setup?.lines,veils:c.setup?.veils},
      opening:!story.length && Boolean(c.setup?.era && c.setup.profile),
      period:c.setup?.profile?.period, classDescription:c.sheet.job?.text||c.sheet.customClass?.description,
      species:c.sheet.species,gender:c.sheet.gender,abilityScores:c.sheet.scores,biography:c.sheet.bio,archetypeProfile:c.setup?.profile,training:c.sheet.skills,trait:classOf(c.sheet).trait.name,
      campaignMemory:memoryContext(c,action),recentSpeakers:recentSpeakers(story),
      directorInstructions:queued,
      worldState:{...previousState,npcs:previousState.npcs.slice(-6),factions:previousState.factions.slice(-6)}, 
      rules:{skills:checks(c).filter(sk=>canRoll(c.sheet,sk.id)).map(sk=>sk.id),difficulty:systems[c.sheet.system]?.dc||PACK.dc,system:systems[c.sheet.system]?.rules},lifepath:c.sheet.lifepath,
      turnsPlayed:story.length,
      premise:PACK.scenario_seeds.find(seed=>seed.id===c.seed)?.text || '',
      campaign:c.name, character:c.sheet.name, archetype:classOf(c.sheet).name,
      vitality:c.sheet.hp, credits:c.sheet.credits, meters:c.sheet.meters,
      inventory:c.sheet.inv.slice(0,20).map(i=>[item(i.id).name,i.qty]),
      map:(c.map || '').slice(0,1200),
      previous:story.slice(-2).map(t=>[String(t.action||'').slice(0,300),readableScene(t.narration).slice(-600)]),
      journal:c.journal.filter(e=>e.kind!=='scene' && (!['roll','damage'].includes(e.kind) || e.t>since))
        .slice(0,8).map(e=>[e.kind,(e.actor?e.actor+' · ':'')+e.text.slice(0,320)]),
      continuing,action:continuing?'Continue the current scene. No player action.':action || (story.length?'Continue after the latest recorded roll.':'Open the first scene.'),
    };
    let reply,activeModel=model;
    const automatic=gmProvider()==='auto';
    const candidates=automatic?ui.models:[model];
    // Try the preferred provider first on each turn. No state is committed until a reply validates.
    for(const candidate of candidates){
      const split=automatic?candidate.indexOf('::'):-1;
      const provider=automatic?candidate.slice(0,split):gmProvider();
      const actual=automatic?candidate.slice(split+2):candidate;
      try{
        reply=await sceneRequest({op:'turn',model:actual,provider,context},candidate!==candidates[0]);
        activeModel=candidate;break;
      }catch(error){
        if(error.code==='gm_repeat'||!automatic || (error.status && error.status<500 && ![408,429].includes(error.status) && !['gm_model','gm_key','openwebui_auth','credential_missing'].includes(error.code)))throw error;
      }
    }
    if(!reply)throw Error('All configured narrators are unavailable. Refresh models or try again later.');
    if(!S.campaigns.includes(c)) return;
    if(continuing&&readableScene(reply.narration).trim()===readableScene(story.at(-1).narration).trim())throw Error('The narrator repeated the scene. Try Continue again.');
    if(automatic){c.lastNarrator=activeModel;gmLog('Narrator · '+gmModelName(activeModel),false)}
    const rollback=rollSnapshot(c);
    const rewindMeta={undoCount:(c.undoSteps||[]).length,queue:cloneData(c.directorQueue||[]),check:c.pendingCheck||null};
    if(queued.length){
      c.directorQueue=(c.directorQueue||[]).filter(v=>!queued.includes(v));
      for(const instruction of queued)c.journal.unshift({kind:'direction',t:Date.now(),text:instruction});
    }
    const t=Date.now();
    const worldPatch=reply.world || {};
    const memoryBefore=memoryOf(c);recordMemory(c,action,previousState,worldPatch);
    const facts=[];
    if(point&&point.hp!==c.sheet.hp)facts.push('Vitality '+point.hp+' → '+c.sheet.hp);
    if(c.resolved)facts.push('Resolution · '+JSON.stringify(c.resolved).slice(0,300));
    if(facts.length){const m=memoryOf(c);c.memory={...m,facts:[...m.facts,...facts.map(text=>({kind:'consequence',text,t}))].slice(-80)}}
    const npcs=new Map(previousState.npcs.map(npc=>[npc.name.toLowerCase(),npc]));
    for(const npc of worldPatch.npcs || []){
      const key=npc.name.trim().toLowerCase(),old=npcs.get(key)||{};
      const next={...old,...Object.fromEntries(Object.entries(npc).filter(([,v])=>typeof v==='string'&&v.trim()))};
      if(next.attitude&&!['hostile','wary','neutral','friendly','allied'].includes(next.attitude.toLowerCase()))delete next.attitude;
      else if(next.attitude)next.attitude=next.attitude.toLowerCase();
      npcs.delete(key);npcs.set(key,next);
    }
    const factions=[...new Set([...previousState.factions,...(worldPatch.factions || [])])].slice(-12);
    c.scene=[...story,{...reply,world:undefined,action,started:c.resolved?.started||t,t,previousState,previousMemory:memoryBefore,rewindMeta,record:{location:worldPatch.location,objective:worldPatch.objective,npcs:worldPatch.npcs||[]}}];
    c.worldState={...previousState,environment:worldPatch.location&&worldPatch.location!==previousState.location?'':previousState.environment,...worldPatch,npcs:[...npcs.values()].slice(-12),factions,clock:previousState.clock};
    const atlas=document.querySelector?.("dialog.gm-galaxy[open]");if(atlas&&atlas.dataset.location!==(c.worldState.location||""))atlas.close();
    c.pendingCheck=c.resolved || (!story.length && c.setup?.era && c.setup.profile)?null:reply.check || null;
    delete c.resolved;
    if(c.pendingCheck?.npc && !c.worldState.npcs.some(n=>n.name===c.pendingCheck.npc)) c.pendingCheck=null;
    for(const key of ['location','objective']){
      if(c.worldState[key] && c.worldState[key]!==previousState[key])
        c.journal.unshift({kind:'event',t,text:key+' · '+c.worldState[key]});
    }
    if(action==='Wait and accept the delay.') c.worldState.clock=Math.min(6,c.worldState.clock+1);
    c.recap='';
    c.journal.unshift({kind:'scene',t,text:[reply.narration,...(reply.dialogue||[]).map(line=>line.npc+' · '+line.line)].join('\n')});
    if(point)rememberAction(c,point);
    if(saveRoll(c,rollback,continuing?'Continue narration':'Narration saved')&&campaignDraft(c).action===action)delete campaignDraft(c).action;
  }catch(error){
    if(cur()===c) ui.msg={bad:1,t:error.message};
  }finally{
    ui.playing=null;
    render();
  }
}

const widthKey='vi-studio-gm-panel-widths';
const widths={};
try{
 const saved=JSON.parse(localStorage.getItem(widthKey));gmLog('Layout · Read panel widths',false);
 for(const side of ['left','right'])if(Number.isFinite(saved?.[side]))widths[side]=saved[side];
}catch{gmLog('Layout · Cannot read panel widths')}
function splitter(side){
 return '<div class="gm-split" role="separator" aria-orientation="vertical" aria-label="Resize '+side+' panel" tabindex="0" data-split="'+side+'" title="Drag to resize · Double-click to reset"></div>';
}
function sizePanels(grid){
 if(!grid || !grid.clientWidth)return;
 const w=grid.clientWidth, leftOn=!grid.classList.contains('gm-no-character'),rightOn=!grid.classList.contains('gm-no-world');
 const minL=leftOn?205:0,minR=rightOn?230:0;
 const space=Math.max(minL+minR,w-440);
 const clamp=(v,min,max)=>Math.round(Math.max(min,Math.min(v,max)));
 const left=leftOn?clamp(widths.left??w*.21,minL,space-minR):0;
 const r=rightOn?clamp(widths.right??Math.max(250,w*.24),minR,space-left):0;
 const sizes={left:[left,minL,space-r],right:[r,minR,space-left]};
 for(const handle of grid.querySelectorAll('[data-split]')){
   const side=handle.dataset.split,[value,min,max]=sizes[side];
   grid.style.setProperty('--gm-'+side,value+'px');
   handle.setAttribute('aria-valuenow',value);
   handle.setAttribute('aria-valuemin',min);
   handle.setAttribute('aria-valuemax',max);
 }
}
let panelObserver;
function bindWidths(host){
 panelObserver?.disconnect();
 if(typeof ResizeObserver!=='undefined'){
   panelObserver=new ResizeObserver(()=>sizePanels(host.querySelector('.gm-session')));
   panelObserver.observe(host);
 }
 function saveWidths(){
   try{localStorage.setItem(widthKey,JSON.stringify(widths));gmLog('Layout · Panel widths saved',false)}catch{gmLog('Could not save panel widths')}
 }
 function resize(h,value){
   const side=h.dataset.split;
   if(value===null)delete widths[side];
   else widths[side]=Math.round(Math.max(+h.getAttribute('aria-valuemin'),Math.min(+h.getAttribute('aria-valuemax'),value)));
   sizePanels(h.parentElement);
 }
 host.addEventListener('pointerdown',e=>{
   const h=e.target.closest('[data-split]');
   if(!h || e.button!==0 || !e.isPrimary)return;
   e.preventDefault();
   const x=e.clientX, start=+h.getAttribute('aria-valuenow'),sign=h.dataset.split==='left'?1:-1;
   h.setPointerCapture(e.pointerId);
   h.classList.add('dragging');
   h.onpointermove=ev=>{if(ev.pointerId===e.pointerId)resize(h,start+sign*(ev.clientX-x))};
   h.onlostpointercapture=()=>{
     h.classList.remove('dragging');
     h.onpointermove=h.onlostpointercapture=null;
     saveWidths();
   };
 });
 host.addEventListener('dblclick',e=>{
   const h=e.target.closest('[data-split]');
   if(h){resize(h,null);saveWidths()}
 });
 host.addEventListener('keydown',e=>{
   const h=e.target.closest('[data-split]');
   if(!h || !['ArrowLeft','ArrowRight','Home','End','Enter'].includes(e.key))return;
   e.preventDefault();
   const sign=h.dataset.split==='left'?1:-1;
   const delta=(e.key==='ArrowRight'?1:-1)*sign*(e.shiftKey?40:10);
   resize(h,e.key==='Enter'?null:e.key==='Home'?0:e.key==='End'?Infinity:+h.getAttribute('aria-valuenow')+delta);
   saveWidths();
 });
}

function vPlay(){
  const c=cur(), party=hosted(c)?(c.hostPlayers||[]):[];
  const pi=Math.min(ui.hostCharacterIndex||0,Math.max(0,party.length-1));
  const sh=pi===0?c.sheet:party[pi].sheet, ar=classOf(sh);
  const r=systems[sh.system];
  if(!checks(c).some(s=>s.id===ui.skill)) ui.skill='stealth';
  const character='<section class="gm-card">'+(party.length>1?'<div class="gm-row gm-character-tabs">'+party.map((p,i)=>'<button class="gm-btn" data-act="host-character" data-id="'+i+'" aria-pressed="'+(i===pi)+'">'+esc(p.name)+'</button>').join('')+'</div>':'')+portrait(sh.photo)+'<h3>'+esc(sh.name)+'</h3>'+libraryButton('edit-run',c.id,'Edit character')+'<p class="gm-muted">'+esc(ar.name)+'. '+esc(ar.trait.name)+': '+esc(c.setup?.era && sh.force?'Force pool available. Public use attracts attention.':ar.trait.text)+'</p>'+
    '<div class="gm-stat"><span>'+(sh.system==='me'?'Endurance':'Vitality')+'</span><b>'+sh.hp+' / '+sh.hpMax+'</b></div><div class="gm-meter" role="progressbar" aria-label="Vitality" aria-valuenow="'+sh.hp+'" aria-valuemin="0" aria-valuemax="'+sh.hpMax+'"><i style="width:'+Math.round(100*sh.hp/sh.hpMax)+'%"></i></div>'+
    (c.setup?.era?stats(sh):'<div class="gm-stat"><span>Guard</span><b>'+guard(sh)+'</b></div>')+
    '<div class="gm-stat">'+esc(c.setup?.setting?.money||r?.money||'Credits')+' <b>'+sh.credits+'</b></div>'+
    (sh.force?'<div class="gm-stat">Force pool <b>'+sh.force.pool+' / '+sh.force.max+'</b></div>':'')+
    (r?'<div class="gm-stat">'+r.pressure+' <b>'+sh.meters.pressure+'</b></div>':PACK.meters.map(m=>'<div class="gm-stat">'+esc(m.id==='attention'?'Faction attention':m.name)+'<b>'+fmt(sh.meters[m.id])+'</b></div>').join(''))+
    (sh.species?'<p>'+esc(sh.species)+(sh.lifepath?' · '+esc(sh.lifepath):'')+' · '+esc(sh.gender)+'</p>':'')+
    (sh.bio?'<details><summary>Biography</summary><p class="gm-bio">'+esc(sh.bio)+'</p></details>':'')+'<button class="gm-btn gm-wide" data-act="panel" data-id="inventory">Inventory · '+sh.inv.length+' items</button></section>';
  function adjust(label,value,key,amounts){
    return '<div class="gm-stat"><span>'+esc(label)+'</span><b>'+esc(value)+'</b></div><div class="gm-row">'+steps(key,amounts)+'</div>';
  }
  const adjustments='<section class="gm-card"><h3>Cheats</h3>'+
    adjust(sh.system==='me'?'Endurance':'Vitality',sh.hp+' / '+sh.hpMax,'hp',[-5,-1,1,5])+
    adjust(c.setup?.setting?.money||r?.money||'Credits',sh.credits,'credits',[-50,-10,10,50])+
    (sh.force?adjust('Force pool',sh.force.pool,'force',[-1,1]):'')+
    (r?adjust(r.pressure,sh.meters.pressure,'pressure',[-1,1]):PACK.meters.map(m=>adjust(m.id==='attention'?'Faction attention':'Light and dark',fmt(sh.meters[m.id]),'m:'+m.id,[-1,1])).join(''))+
    '<h4>Skills</h4>'+(r?.skills||SK).map(skill=>adjust(skill.name,fmt(mod(sh,skill.id)),'skill:'+skill.id,[-1,1])).join('')+'</section>';
  const inventory='<section class="gm-card"><h3>Inventory</h3>'+(party.length>1?'<div class="gm-row gm-character-tabs">'+party.map((p,i)=>'<button class="gm-btn" data-act="host-character" data-id="'+i+'" aria-pressed="'+(i===pi)+'">'+esc(p.name)+'</button>').join('')+'</div>':'')+loadout(sh)+'<ul class="gm-inv">'+sh.inv.map(i=>'<li><span>'+esc(item(i.id).name)+(gear(sh,i.id).kind==='story'?' · Story item':'')+(i.qty>1?' ×'+i.qty:'')+'</span><button class="gm-btn" data-act="idel" data-id="'+esc(i.id)+'" aria-label="Remove one '+esc(item(i.id).name)+'">Remove</button></li>').join('')+'</ul>'+
    '<div class="gm-row"><select data-add aria-label="Inventory item">'+opt(profile(sh).catalog.map(i=>[i.id,i.name+(i.cost?' · '+i.cost:'')]),'')+'</select><button class="gm-btn" data-act="iadd">Add</button></div>'+
    '<div class="gm-row"><input data-c aria-label="Custom inventory item" placeholder="Custom item (apple, key, map…)" maxlength="40"><button class="gm-btn" data-act="icustom">Add</button></div></section>';
  const participants=gameState(c).npcs;
  if(!participants.some(n=>n.name===ui.roller)) ui.roller='';
  const dice='<section class="gm-card" data-panel-key="Dice"><h3>Roll a check</h3><p class="gm-muted">Optional manual roll for you or an NPC ('+(r?'+3':'+0')+'). Recorded in the journal. Resolve story checks in Scene.</p>'+
    '<div class="gm-row"><select aria-label="Roll for" data-r="roller">'+opt([['',sh.name],...participants.map(n=>[n.name,n.name])],ui.roller)+'</select><select data-r="skill" aria-label="Skill">'+opt(checks(c).map(s=>[s.id,s.name+' '+fmt(ui.roller?(r?3:0):mod(sh,s.id))]),ui.skill)+'</select>'+
    '<select data-r="dc" aria-label="Difficulty">'+opt(Object.keys(PACK.dc).map(k=>[k,dcLabel(k)+' ('+(r?.dc||PACK.dc)[k]+')']),ui.dc)+'</select>'+
    (r&&sh.system!=='dd5'?'':'<select data-r="mode" aria-label="Mode">'+opt([['','Normal'],['adv','Advantage'],['dis','Disadvantage']],ui.mode)+'</select>')+
    '<button class="gm-btn primary" data-act="roll"'+disabled(ui.busy || ui.playing || c.intent || c.resolved)+'>Roll</button></div></section>';
  const tab=activeLeft(),right=activeRight();
  const map='<section class="gm-card gm-map-panel" data-panel-key="Map">'+mapInfo(c)+'</section>';
  const stateOn=c.panels?.state??!(root?.clientWidth<610), logOn=c.panels?.log??!(root?.clientWidth<610);
  const tabs='<div class="gm-tabs gm-row" role="group" aria-label="Session panels">'+
    '<button class="gm-btn" data-act="state-toggle" aria-pressed="'+stateOn+'">Campaign state</button>'+
    '<button class="gm-btn" data-act="journal" aria-pressed="'+logOn+'">Journal</button>'+
    Object.entries(viewTabs).map(([id,label])=>
    '<button class="gm-btn" data-act="panel" data-id="'+id+'" aria-pressed="'+((rightTab(id)?right:tab)===id)+'">'+label+'</button>').join('')+'<button class="gm-btn" data-act="memory">Memory</button></div>';
  const npcs=[...(c.hostEnemies||[]),...gameState(c).npcs];
  const ni=Math.min(ui.hostNpcIndex||0,Math.max(0,npcs.length-1)), npc=npcs[ni];
  const npcPanel='<section class="gm-card"><h3>NPCs</h3><div class="gm-row gm-character-tabs">'+npcs.map((n,i)=>'<button class="gm-btn" data-act="host-npc" data-id="'+i+'" aria-pressed="'+(i===ni)+'">'+esc(n.name)+'</button>').join('')+'</div>'+
    (npc?'<h4>'+esc(npc.name)+'</h4>'+(gameState(c).npcs.includes(npc)?'<button class="gm-btn" data-act="npc-vitals" data-id="'+gameState(c).npcs.indexOf(npc)+'"'+disabled(ui.playing||c.resolved||c.intent)+'>Set HP</button>':'')+Object.entries(npc).filter(([k,v])=>k!=='name'&&v!==''&&v!=null).map(([k,v])=>'<p><b>'+esc(k)+'</b> · '+esc(typeof v==='object'?JSON.stringify(v):v)+'</p>').join(''):'<p>No NPCs yet. Add one using Game Master tools.</p>')+'</section>';
  const history='<section class="gm-card" data-panel-key="History"><h3>Session history</h3>'+(hosted(c)&&c.hostTurns?.length?'<button class="gm-btn" data-act="host-rewind">Rewind last decision</button>':'')+(
    hosted(c)?(c.hostTurns||[]).slice().reverse().map(t=>'<article class="gm-card"><p>'+esc(t.narration||'')+'</p><p>'+esc(t.adjudication||'')+'</p>'+(t.decisions||[]).map((v,i)=>'<p>'+esc(c.hostPlayers?.[i]?.name||'Player')+' · '+esc(v.action)+'</p>').join('')+'</article>').join(''):
    (c.scene||[]).slice().reverse().map(t=>'<article class="gm-card"><p>'+esc(t.action||'')+'</p><p>'+esc(readableScene(t.narration))+'</p></article>').join(''))+
    ((!c.hostTurns?.length && !c.scene?.length)?'<p>No sessions recorded yet.</p>':'')+'</section>';
  const content={history,character,npcs:npcPanel,inventory,map,cheats:adjustments+dice}[tab];
  const sidebar=content?'<aside class="gm-col gm-panel" aria-label="'+viewTabs[tab]+'">'+content+'</aside>':'';
  const rightContent=(right==='map'?map:right==='history'?history: '')+(stateOn?worldPanel(c):'')+(logOn?logView(c):'');
  return '<header class="gm-session-head"><button class="gm-btn gm-back" data-act="home">'+gmIcon('back')+'<span>Campaigns</span></button><div class="gm-session-name"><h1>'+esc(c.name)+'</h1><small>'+esc(c.setup?.profile?.period||c.setup?.era?.[0]||(c.setup?worldOf(c)[0]:PACK.name))+' · '+(hosted(c)?'Game Master':'Player')+'</small></div>'+gmCompanion()+'</header>'+tabs+msg()+
    '<div class="gm-grid gm-session'+(rightContent?' has-panel':'')+(sidebar?' show-log':' no-left')+'">'+sidebar+'<section class="gm-col gm-play" aria-label="Play session">'+sceneView(c)+'</section>'+(rightContent?'<aside class="gm-col gm-left">'+rightContent+'</aside>':'')+'</div>'}
function gmCompanion(){
 const svg=viFx.portrait.slice(viFx.portrait.indexOf('<svg'),viFx.portrait.indexOf('</svg>')+6).replaceAll('vx','gmVX').replace('0 0 480 260','104 -6 272 272');
 return '<button class="gm-companion" data-act="companion" aria-label="Open Vi companion" title="Open Vi companion"><span class="mini-vi" data-mode="idle">'+svg+'</span><span>Vi</span></button>';
}
function arrangePanels(c){
 const session=root?.querySelector('.gm-session');if(!session)return;
 const character=session.querySelector('.gm-panel'), world=session.querySelector('.gm-left'), center=session.querySelector('.gm-play');
 if(!center)return;
 const slots={};
 for(const [side,anchor] of [['left',character],['right',world]]){
  const col=document.createElement('aside');col.className='gm-col gm-arranged';col.dataset.side=side;
  col.setAttribute('aria-label',side==='left'?'Character panels':'World panels');
  session.insertBefore(col,side==='left'?center:center.nextSibling);slots[side]=col;
  if(anchor){while(anchor.firstChild)col.append(anchor.firstChild);anchor.remove()}
 }
 const layout=c.panelLayout||{},cards=[...slots.left.children,...slots.right.children];
 const key=el=>el.dataset.panelKey||(el.classList.contains('gm-world')?'state':el.classList.contains('gm-ledger')?'journal':(activeLeft()==='cheats'?'Cheats':viewTabs[activeLeft()])||'');
 for(const card of cards){
  const id=key(card);if(!id)continue;
  card.dataset.panelKey=id;
  const heading=card.querySelector('h3,h4,header')||card.firstElementChild;
  if(heading){heading.draggable=true;heading.dataset.gmHandle=id;heading.title='Drag to move panel'}
  card.addEventListener('dragstart',e=>{if(!e.target.closest('[data-gm-handle]'))return;e.dataTransfer.setData('text/plain',id);e.dataTransfer.effectAllowed='move';session.classList.add('gm-dragging-panels')});
  card.addEventListener('dragend',()=>session.classList.remove('gm-dragging-panels'));
  const position=layout[id]||(id==='Dice'?layout.Cheats:null);
  if(position)slots[position.side==='left'?'left':'right'].append(card);
  // A local, reversible fold leaves the panel title visible and preserves its data.
  const closed=Boolean(c.panelFolds?.[id]);
  const fold=document.createElement('button');fold.className='gm-btn gm-panel-fold';fold.type='button';
  fold.setAttribute('aria-expanded',String(!closed));fold.setAttribute('aria-label',(closed?'Expand ':'Collapse ')+id);fold.title=fold.getAttribute('aria-label');fold.innerHTML=gmIcon(closed?'down':'up');
  const body=document.createElement('div');body.className='gm-panel-body';body.hidden=closed;
  // Keep the first heading in the title area; all other content stays in the body.
  const header=document.createElement('header');header.className='gm-panel-heading';
  if(heading)header.append(heading);else header.append(document.createTextNode(id));
  header.append(fold);while(card.firstChild)body.append(card.firstChild);card.append(header,body);
  fold.onclick=()=>{
   const before=c.panelFolds;c.panelFolds={...before,[id]:!body.hidden};
   if(!save('Panel fold')){c.panelFolds=before;return}
   body.hidden=!body.hidden;fold.setAttribute('aria-expanded',String(!body.hidden));fold.setAttribute('aria-label',(body.hidden?'Expand ':'Collapse ')+id);fold.title=fold.getAttribute('aria-label');fold.innerHTML=gmIcon(body.hidden?'down':'up');
  };
 }
 for(const [side,col] of Object.entries(slots)){
  col.addEventListener('dragover',e=>{if(e.dataTransfer.types.includes('text/plain'))e.preventDefault()});
  col.addEventListener('drop',e=>{
   const id=e.dataTransfer.getData('text/plain'),card=cards.find(x=>x.dataset.panelKey===id);
   if(!card)return;e.preventDefault();
   const target=e.target.closest('[data-panel-key]');
   if(target&&target!==card)col.insertBefore(card,target);else col.append(card);
   const old=c.panelLayout;c.panelLayout={...old};
   for(const [name,slot] of Object.entries(slots))[...slot.children].forEach((el,i)=>{if(el.dataset.panelKey)c.panelLayout[el.dataset.panelKey]={side:name,order:i}});
   if(!save('Panel layout'))c.panelLayout=old;render();
  });
  [...col.children].sort((a,b)=>(layout[a.dataset.panelKey]?.order??999)-(layout[b.dataset.panelKey]?.order??999)).forEach(el=>col.append(el));
 }
 session.classList.add('gm-arranged-grid');
 session.classList.toggle('gm-no-character',!slots.left.children.length);
 session.classList.toggle('gm-no-world',!slots.right.children.length);
 if(slots.left.children.length)center.insertAdjacentHTML('beforebegin',splitter('left'));
 if(slots.right.children.length)slots.right.insertAdjacentHTML('beforebegin',splitter('right'));
 sizePanels(session);
}
function arrangeSessionButtons(){
 const session=root?.querySelector('.gm-session');if(!session)return;
 const rewind=root.querySelector('[data-act="rewind"]'),undo=root.querySelector('[data-act="undo-action"]'),next=root.querySelector('[data-act="continue-story"]');
 if(rewind){if(undo)rewind.after(undo);if(next)(undo||rewind).after(next)}
 const glyphs={'host-rewind':'<path d="M9 5l-6 7 6 7M3 12h16"/>',rules:'<path d="M4 4h7v16H4zm9 0h7v16h-7z"/>',pause:'<path d="M8 5v14m8-14v14"/>',rewind:'<path d="M9 5l-6 7 6 7M3 12h16"/>','undo-action':'<path d="M9 5l-6 6 6 6M3 11h12a5 5 0 0 1 5 5"/>','continue-story':'<path d="M5 5l12 7-12 7z"/>',episode:'<path d="M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4"/>'};
 for(const id of Object.keys(glyphs)){
  const b=root.querySelector('[data-act="'+id+'"]');if(!b)continue;
  const label=b.textContent.trim().replace(/^[↶↩]\s*/,'');
  b.setAttribute('aria-label',label);b.title=label;b.classList.add('gm-icon-btn');b.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+glyphs[id]+'</svg>';
 }
}
function render(){
  if(!root)return;
  const offsets=Object.fromEntries([...root.querySelectorAll('.gm-arranged')].map(col=>[col.dataset.side,col.scrollTop]));
  const v=ui.view==='play'&&!cur()?'home':ui.view,changed=root.dataset.gmView!==v;if(v!=='play')stopGMSpeech();
  root.classList.toggle('gm-home-page',v==='home');root.dataset.gmView=v;root.dataset.gmVersion='15.1.2';
  root.innerHTML=['stock','runEdit','instant'].includes(v)?draftView():v==='setting'?editorView():v==='new'?vNew():v==='play'?vPlay():vHome();
  hydrateMapThumbs();
  const campaigns=root.querySelector('[data-campaigns]');
  const gameSettings=root.querySelector('[data-game-settings]');if(gameSettings)gameSettings.ontoggle=()=>{if(gameSettings.isConnected)gameSettingsExpanded=gameSettings.open};
  if(campaigns)campaigns.ontoggle=()=>{if(campaigns.isConnected)campaignsExpanded=campaigns.open};
  const archives=root.querySelector('[data-archives]');if(archives)archives.ontoggle=()=>{if(archives.isConnected)archivesExpanded=archives.open};
  const settings=root.querySelector('[data-settings-fold]');if(settings)settings.ontoggle=()=>{if(settings.isConnected)settingsExpanded=settings.open};
  if(v==='play'){arrangeSessionButtons();arrangePanels(cur());if(root.isConnected&&activeRight()==='map')discoverMaps(cur())}
  for(const col of root.querySelectorAll('.gm-arranged'))col.scrollTop=offsets[col.dataset.side]||0;
  const story=root.querySelector('.gm-story');
  const log=root.querySelector('.gm-ledger .gm-log');
  if(log) log.scrollTop=log.scrollHeight;
  if(story) story.scrollTop=story.scrollHeight;
  if(changed)root.closest('#main-content')?.scrollTo(0,0);
}

/* actions */
function hostedSafe(c){return !!c && hosted(c)}
async function onClick(e){
  const b=e.target.closest('[data-act]');if(!b)return;const a=b.dataset.act,c=cur();
  const index=hostedSafe(c)?Math.min(Math.max(0,ui.hostCharacterIndex||0),Math.max(0,(c.hostPlayers||[]).length-1)):0;
  const sh=c&&(index&&['iadd','icustom','idel','adj'].includes(a)?c.hostPlayers[index].sheet:c.sheet);
  if(ui.busy||ui.uploading)return;
  if(a==='remove-photo'){ui.draft.photo='';render();return}
  if(a==='remove-cover'){delete (ui.view==='stock'?ui.draft:ui.template).cover;render();return}
  if(a==='archive-run'||a==='restore-run'){
   const found=S.campaigns.find(x=>x.id===b.dataset.id);if(!found||ui.playing)return;
   const next={...found};if(a==='archive-run')next.archivedAt=Date.now();else delete next.archivedAt;
   if(commitLibrary({campaigns:S.campaigns.map(x=>x===found?next:x),current:a==='archive-run'&&S.current===found.id?null:S.current})){
    if(a==='archive-run')archivesExpanded=true;
    ui.msg={t:a==='archive-run'?'Campaign archived. All progress is kept.':'Campaign restored.'};
   }render();return;
  }
  if(a==='clear-atlas'){const x=ui.view==='stock'?ui.draft:ui.template;delete x.atlasKey;delete x.atlasName;render();return}
  if(a!=='roll'&&a!=='export')ui.msg=null;
  if(['edit-stock','reset-stock','branch-stock','hide-stock','restore-stock','edit-run','instant','full-form','expand-quick','commit-draft'].includes(a))return catalogAction(a,b.dataset.id);
  if(a==='companion'){const panel=document.querySelector('#ask-vi-panel');if(panel?.hidden)document.querySelector('#vi-pocket [aria-label="Vi"]')?.click();else panel?.querySelector('textarea')?.focus();return}
  if(a==='npc-roster')return npcRoster(c);
  if(a==='memory')return editMemory(c);
  if(a==='open-map')return openGalaxy(c,b.dataset.id);
  if(a==='galaxy') return openGalaxy(c);
  if(a==='models') return loadGMModels(true);
  if(a==='apply-effects'&&hosted(c)){
   if(!await applyHostEffects(c)){ui.msg={bad:1,t:'Specify an item, transaction or cover action.'};render()}return
  }
  if(a==='npc-vitals'){
   const npc=gameState(c).npcs[Number(b.dataset.id)];if(!npc)return;
   const val=prompt('Current / maximum HP',String(npc.hp??'')+'/'+String(npc.hpMax??''));
   if(!val)return;
   const m=val.match(/^([0-9]{1,4}) *\/ *([1-9][0-9]{0,3})$/);
   if(!m||+m[1]>+m[2]){ui.msg={bad:1,t:'Use HP like 4/12.'};render();return}
   const previous=rollSnapshot(c),point=beforeAction(c,'action');
   c.worldState=cloneData(gameState(c));Object.assign(c.worldState.npcs[Number(b.dataset.id)],{hp:+m[1],hpMax:+m[2]});
   c.journal.unshift({kind:'event',text:npc.name+' · HP '+val,t:Date.now()});rememberAction(c,point);saveRoll(c,previous,'NPC health');render();return
  }
  if(a==='undo-action')return undoAction(c);
  if(a==='resolve') return resolveAction(c);
  if(a==='continue-story')return continueStory(c);
  if(a==='resolve-again' && !ui.busy && c.resolved) return playTurn(c,c.resolved.action);
  if(a==='cancel-plan'){const previous=rollSnapshot(c);delete c.intent;saveRoll(c,previous,'Cancel plan');render();return}
  if(a==='cancel-test'&&c.pendingCheck?.action&&!ui.busy){const previous=rollSnapshot(c);c.pendingCheck=null;saveRoll(c,previous,'Cancel test');render();return}
  if(a==='story-roll'){
    const check=c.pendingCheck;
    if(check) return doRoll(c,check);
    return;
  }
  if(a==='pause' && !ui.playing && !ui.busy){
    const previous=rollSnapshot(c);c.recap=hosted(c)?(c.hostTurns||[]).at(-1)?.narration||'':episode(c);
    if(!saveRoll(c,previous,'Pause campaign')){render();return}
    ui.view='home';
    render();
    return;
  }
  if(a==='read-scene'){const last=c?.scene?.at(-1);if(last&&gmPreference('speech')==='manual'){const text=[readableScene(last.narration),...(last.dialogue||[]).map(line=>line.npc+': '+readableScene(line.line))].join('\n');const playback=playAssistantAudio(text,c.model||state.model,null,null,null,"game-master");gmSpeechEpoch=playbackEpoch;return playback}return}
  if(a==='stop-scene'){stopGMSpeech();return}
  if(a==='episode') return exportEpisode(c);
  if(a==='rules'){
    ui.rules=!ui.rules;
    render();
    return;
  }
  if(a==='host-rewind' && hosted(c))return rewindHost(c);
  if(a==='rewind')return rewindScene(c);
  if(['add-setting','edit-setting','delete-setting','use-setting','add-job','remove-job','save-setting','try-setting'].includes(a))return settingAction(a,b.dataset.id);
  if(a==='preset' || a==='new'){
    if(a==='preset'){
     if(quick.world!==b.dataset.id)useWorld(b.dataset.id);
     quick.world=b.dataset.id;
    }
    const template=settingsList().find(x=>x.id===quick.world);
    if(template)return startSetting(template);
    if(['custom','scifi','mystery','horror'].includes(quick.world)){ui.view='setting';ui.template=newSetting(quick.world);render();return}
    ui.hero=['starwars','middle','cyberpunk','dnd'].includes(quick.world)?{world:quick.world,name:'',arch:'smuggler',attrs:preset('smuggler')}:null;
    ui.express=!ui.hero;
    ui.view='new';
    render();
    return;
  }
  if(a==='era'){
    const f=ui.hero;
    f.roleChosen=false;
    f.era=(pathsByWorld[f.world]||eras)[Number(b.dataset.id)];
    if(pathsByWorld[f.world]){
      f.system=f.world==='middle'?'me':f.era[3];
      f.answers={...f.answers,language:f.answers?.language||gmPreference('language'),provider:f.answers?.provider||gmPreference('provider'),period:f.era[1],tone:f.answers?.tone||f.setting?.tone||quick.tone,duration:f.answers?.duration||f.setting?.duration||quick.duration};
      f.species=origins(f)[0];f.arch=systems[f.system].classes[0];f.ready=false;render();return;
    }
    f.answers ??= newGMAnswers();
    f.answers.period=f.byEra?.[f.era[0]]||(f.era===eras[0]?periods[1]:availablePeriods(f)[0]).name;
    if(!classesFor(f).some(a=>a.id===f.arch)){
      f.arch='smuggler';
      f.attrs=preset(f.arch);
    }
  }
  if(a==='eras'&&ui.hero.setting){ui.template=cloneData(ui.hero.setting);ui.view='setting';render();return}
  if(a==='eras') ui.hero.era=null;
  if(a==='brief') ui.hero.ready=false;
  if(a==='role-player'||a==='role-gm'){
    ui.hero.answers.role=a==='role-gm'?'gm':'player';ui.hero.roleChosen=true;
    for(const [id,,options] of prompts)if(!options.includes(ui.hero.answers[id]))ui.hero.answers[id]=id==='language'?gmPreference('language'):(a==='role-gm'?'Let player decide':'Let GM decide');
    render();return;
  }
  if(a==='role-back'){ui.hero.roleChosen=false;render();return}
  if(a==='hero') ui.hero.ready=true;
  if(a==='reset-scores' && ui.hero){
    Object.assign(allocation(ui.hero),freshScores(ui.hero));
    render();
    return;
  }
  if(a==='increase'||a==='decrease'){
    const f=ui.hero,id=b.dataset.id;
    if(!f || !f.era)return;
    const scores=allocation(f);
    if(!Object.hasOwn(scores,id))return;
    const n=scores[id],next=n+(a==='increase'?1:-1);
    if(f.system?(next<systems[f.system].min||next>systems[f.system].max||pointCost(f.system,next)-pointCost(f.system,n)>balance(f)):next<8 || next>18 || prices[next-8]-prices[n-8]>balance(f))return;
    scores[id]=next;
    render();
    root?.querySelector('[data-act="'+a+'"][data-id="'+id+'"]')?.focus({preventScroll:true});
    return;
  }
  if(a==='class'){
    const id=b.dataset.id;
    if(!ui.hero || !classesFor(ui.hero).some(ar=>ar.id===id))return;
    ui.hero.arch=id;
    Object.assign(allocation(ui.hero),freshScores(ui.hero));
    render();
    root?.querySelector('[data-role="'+id+'"]')?.focus({preventScroll:true});
    return;
  }
  if(a==='shift'){
    const i=Number(b.dataset.id), x=A[i].id,y=A[(i+1)%6].id;
    const attrs=ui.hero.attrs;
    [attrs[x],attrs[y]]=[attrs[y],attrs[x]];
  }
  if(a==='host-start')return startHostedGame(ui.hero);
  if(a==='host-manual')return manualHostPlayers(c);
  if(a==='host-manual-save')return saveManualHost(c);
  if(a==='host-manual-cancel'){delete c.hostManual;save();render();return}
  if(a==='host-history'){ui.hostHistory=!ui.hostHistory;render();return}
  if(a==='host-character'){ui.hostCharacterIndex=Number(b.dataset.id);render();return}
  if(a==='host-npc'){ui.hostNpcIndex=Number(b.dataset.id);render();return}
  if(a==='host-add-enemy')return hostAddEnemy(c);
  if(a==='host-remove-enemy'){c.hostEnemies?.splice(Number(b.dataset.id),1);save();render();return}
  if(a==='host-request-roll')return hostRequestRoll(c);
  if(a==='host-roll')return hostRoll(c);
  if(a==='host-players')return hostedRequest(c,'players');
  if(a==='host-decide')return hostedRequest(c,'player_decision');
  if(a==='begin'){
    const f=ui.hero;
    if(!f.name.trim()){ui.msg={bad:1,t:'Enter a character name.'};render();return}
    if(!(balance(f)>=0) || !classesFor(f).some(item=>item.id===f.arch))return;
    if(f.arch==='custom' && (!f.customName?.trim() || !f.customDescription?.trim())){
      ui.msg={bad:1,t:'Enter a class name and description.'};render();
      root?.querySelector('[data-custom="'+(!f.customName?.trim()?'name':'description')+'"]')?.focus();return;
    }
    const sheet=heroSheet(f);
    sheet.photo=f.photo;
    sheet.bio=(f.bio || '').trim();
    if(ui.view!=='new' || ui.playing || f.loading)return;
    if(['gemini','auto'].includes(f.answers.provider) && !gmConfirm('Cloud access','Allow your campaign context to be sent to configured cloud providers via Open WebUI? Provider charges may apply.'))return;
    const prefs=f.setting?{world:'custom',setting:cloneData(f.setting),tone:f.setting.tone,duration:f.setting.duration,lines:f.setting.lines,veils:f.setting.veils}:{}; 
    const guide=changes(f.world);
    const camp=launchCampaign({...quick,...prefs,tone:f.answers.tone||prefs.tone||quick.tone,duration:f.answers.duration||prefs.duration||quick.duration,guide:guide.name?{name:guide.name,description:guide.description,rules:guide.rules,opening:guide.opening}:undefined,era:[f.era[0]],profile:{...f.answers}},sheet);
    render();
    return startOpening(camp);
  }
  if(a==='resume' || a==='open'){ui.panel=null;ui.rightPanel=null;ui.showLog=false}
  if(a==='resume' && latest()){
    S.current=latest().id;
    cur().lastPlayedAt=Date.now();
    ui.view='play';
    save();
  }

  if(a==='delay'){const wait='Wait and accept the delay.';if(!planAction(c,wait))return playTurn(c,wait);return}
  if(a==='play' && hosted(c)){render();return}
  if(a==='play' && !c.scene?.length && c.setup?.era && c.setup.profile)return startOpening(c);
  if(a==='play' || a==='choice'){
    const action=a==='choice'?c.scene.at(-1).choices[Number(b.dataset.index)]:(campaignDraft(c).action || '').trim();
    if(!action && c.scene?.length && !c.journal.some(e=>e.kind==='roll' && e.t>c.scene.at(-1).t)){
      ui.msg={bad:1,t:'Write your action or roll a check first.'};
      render();
      return;
    }
    if(c.resolved||c.intent||c.pendingCheck||ui.playing)return;
    if(await medpacIntent(c,action)){if(c.resolved)return playTurn(c,action);return}
    if(planAction(c,action)) return;
    return playTurn(c,action);
  }
  if(a==='journal'||a==='state-toggle'){
    const k=a==='journal'?'log':'state', old=c.panels;
    c.panels={...old,[k]:!(old?.[k]??!(root.clientWidth<610))};
    if(!save())c.panels=old;render();return
  }
  if(a==='panel'){
    const id=b.dataset.id,key=rightTab(id)?'rightPanel':'panel',openTab=rightTab(id)?activeRight():activeLeft();
    ui[key]=openTab===id?'closed':id;
    if(ui.rightPanel==='map')discoverMaps(c);
    ui.showLog=false;
  }
  else if(a==='save-map'){const previous=rollSnapshot(c);c.map=campaignDraft(c).map ?? c.map ?? ''; if(saveRoll(c,previous,'Map saved'))ui.msg={t:'Map saved.'}}
  else if(a==='home'){ui.roller='';ui.view='home'}
  
  else if(a==='classic'){ui.hero=null;ui.express=false;ui.form={camp:'',seed:PACK.scenario_seeds[0].id,name:'',arch:AR[0].id,attrs:preset(AR[0].id)};ui.view='new'}
  else if(a==='create'){const f=ui.form,vals=A.map(x=>f.attrs[x.id]).sort((x,y)=>x-y).join(),want=[...PACK.attribute_array].sort((x,y)=>x-y).join();
    if(!f.name.trim())ui.msg={bad:1,t:'Give your character a name.'};
    else if(vals!==want)ui.msg={bad:1,t:'Use each attribute value exactly once: '+PACK.attribute_array.map(fmt).join(', ')+'.'};
    else{const seed=PACK.scenario_seeds.find(s=>s.id===f.seed),n=f.name.trim();
      const camp={id:uid(),name:f.camp.trim()||n+'’s story',created:Date.now(),seed:f.seed,sheet:newSheet(n,f.arch,Object.assign({},f.attrs)),journal:[]};
      if(seed)camp.journal.push({t:Date.now(),kind:'note',text:'Scenario: '+seed.title+'. '+seed.text});
      S.campaigns.unshift(camp);S.current=camp.id;ui.view='play';save('Create campaign')}}
  else if(a==='open'){const target=S.campaigns.find(x=>x.id===b.dataset.id&&!x.archivedAt);if(!target)return;S.current=target.id;target.lastPlayedAt=Date.now();ui.hostCharacterIndex=0;ui.hostRollPlayer=0;ui.hostEffectTarget=undefined;ui.view='play';save('Open campaign')}
  else if(a==='del'){if(gmConfirm('Delete campaign','Delete this campaign and its journal? This cannot be undone.')){commitLibrary({campaigns:S.campaigns.filter(x=>x.id!==b.dataset.id),current:S.current===b.dataset.id?null:S.current})}}
  else if(a==='adj'){const n=+b.dataset.n,k=b.dataset.k;
    if(k==='hp')sh.hp=Math.max(0,Math.min(sh.hpMax,sh.hp+n));
    else if(k==='pressure'&&sh.system)sh.meters.pressure=Math.max(0,sh.meters.pressure+n);else if(k==='credits')sh.credits=Math.max(0,sh.credits+n);
    else if(k==='force'&&sh.force)sh.force.pool=Math.max(0,Math.min(sh.force.max,sh.force.pool+n));
    else if(k.startsWith('skill:')){
      const id=k.slice(6);
      if(checks(c).some(skill=>skill.id===id))sh.skills[id]=Math.max(0,(sh.skills[id]||0)+n);
    }
    else if(k.slice(0,2)==='m:'){const m=PACK.meters.find(x=>x.id===k.slice(2));sh.meters[m.id]=Math.max(m.min,Math.min(m.max,sh.meters[m.id]+n))}
    save('Character adjustment')}
  else if(a==='skill'){ui.skill=b.dataset.id}
  else if(a==='iadd'){sh.worn={...worn(sh)};const id=root.querySelector('[data-add]').value,r=sh.inv.find(i=>i.id===id);if(r)r.qty++;else sh.inv.push({id:id,qty:1});save('Inventory change')}
  else if(a==='icustom'){const t=root.querySelector('[data-c]').value.trim().slice(0,40);if(t){const id=!sh.system&&medpacName(t)?'medpac':'custom:'+t,r=sh.inv.find(i=>i.id===id);if(r)r.qty++;else sh.inv.push({id:id,qty:1});save('Inventory change')}}
  else if(a==='idel'){sh.worn={...worn(sh)};const r=sh.inv.find(i=>i.id===b.dataset.id);if(r){r.qty--;if(!r.qty)for(const slot in sh.worn)if(sh.worn[slot]===r.id)delete sh.worn[slot];sh.inv=sh.inv.filter(i=>i.qty>0);save('Inventory change')}}
  else if(a==='direct'){
    const t=(campaignDraft(c).director||'').trim();
    if(t){const previous=rollSnapshot(c);c.directorQueue=[...(c.directorQueue||[]),t].slice(0,12);if(saveRoll(c,previous,'Journal instruction'))delete campaignDraft(c).director}
  }
  else if(a==='unqueue'){c.directorQueue=(c.directorQueue||[]).filter((_,i)=>i!==Number(b.dataset.index));save()}
  else if(a==='note'){const t=root.querySelector('[data-j]').value.trim();if(t){const previous=rollSnapshot(c);c.journal.unshift({t:Date.now(),kind:'note',text:t});if(saveRoll(c,previous,'Journal note'))delete campaignDraft(c).note}}
  else if(a==='roll'){if(!c.intent && !c.resolved)return doRoll(c);return}
  else if(a==='export-game'){return exportGame()}
  else if(a==='import'){return root.querySelector('[data-file]').click()}
  if(ui.view==='play' && (ui.models===undefined || ui.modelProvider!==gmProvider())) return loadGMModels();
  render()}
async function importCharacter(file){
  try{
    if(file.size>2_000_000) throw Error();
    const decoded=JSON.parse(await file.text());
    if(!ui.express || ui.view!=='new') return;
    const source=decoded.sheet || decoded.campaigns?.[0]?.sheet || decoded;
    const values=A.map(a=>source.attrs?.[a.id]);
    const sorted=values.slice().sort((x,y)=>x-y);
    if(!AR.some(a=>a.id===source.arch&&a.primary===undefined) || typeof source.name!=='string' || !source.name.trim()
        || sorted.join()!==PACK.attribute_array.slice().sort((x,y)=>x-y).join()
        || values.some(value=>!Number.isInteger(value))) throw Error();
    const sheet=newSheet(source.name.slice(0,60),source.arch,Object.fromEntries(A.map((a,i)=>[a.id,values[i]])));
    if(typeof source.bio==='string') sheet.bio=source.bio.slice(0,1200);
    if(Number.isInteger(source.hp)) sheet.hp=Math.max(0,Math.min(sheet.hpMax,source.hp));
    if(Number.isInteger(source.credits)) sheet.credits=Math.max(0,source.credits);
    if(Array.isArray(source.inv)) sheet.inv=source.inv.slice(0,100).filter(entry=>entry
      && typeof entry.id==='string' && entry.id.length<64 && (entry.id.startsWith('custom:') || PACK.items.some(i=>i.id===entry.id))
      && Number.isInteger(entry.qty) && entry.qty>0).map(({id,qty})=>({id,qty}));
    launchCampaign({...quick},sheet);gmLog('Import · Character read',false);
    if(ui.models===undefined || ui.modelProvider!==gmProvider()) await loadGMModels();
    else render();
  }catch{
    gmLog('Import · Invalid character sheet');ui.msg={bad:1,t:'Choose a valid Vi Studio character JSON or Game Master backup.'};
    render();
  }
}
function onInput(e){
  const t=e.target;
  if(t.hasAttribute?.('data-journal-filter')){if(e.type==='change'){ui.journalFilter=t.value;render()}return}

  if(t.dataset.gmDefault){if(e.type==='change'&&gmPrefs[t.dataset.gmDefault]?.includes(t.value)){try{localStorage.setItem('vi.gm.default.'+t.dataset.gmDefault,t.value)}catch{ui.msg={bad:1,t:'Could not save Game Master preferences.'};render()}}return}
  if(t.hasAttribute('data-gm-routing')){if(e.type==='change'&&['cloud','local','local-only'].includes(t.value)){try{localStorage.setItem('vi.gm.autoOrder',t.value);ui.modelProvider=null}catch{ui.msg={bad:1,t:'Could not save routing preference.'};render()}}return}
  if(t.hasAttribute('data-setting-cover')){if(e.type==='change')return readCover(ui.view==='stock'?ui.draft:ui.template,t.files[0]);return}
  if(t.dataset.mapUpload!==undefined){if(e.type==='change')return attachAtlas(ui.view==='stock'?ui.draft:ui.template,t.files[0]);return}
  if(['stock','runEdit','instant'].includes(ui.view)&&t.dataset.draftKey){ui.draft[t.dataset.draftKey]=t.value;return}
  if(ui.view==='setting'){
   const k=t.dataset.template;
   if(k&&Object.hasOwn(ui.template,k)){ui.template[k]=t.value;if(k==='system'&&e.type==='change')render()}
   if(t.dataset.job!==undefined)ui.template.roles[Number(t.dataset.job)][t.dataset.field]=t.value;
   return
  }
  const c=cur();
  if(c?.intent && t.hasAttribute('data-target')) c.intent.target=Number(t.value);
  if(t.hasAttribute('data-gm-profile')){
    if(e.type==='change'){
      try{localStorage.setItem('vi.gm.profile',t.value)}catch{gmLog('Could not save generation profile.');render()}
    }
    return
  }
  if(c && t.hasAttribute('data-provider')){
    if(e.type!=='change' || ui.playing) return;
    if(['gemini','auto'].includes(t.value) && !gmConfirm('Cloud access','Send this campaign’s context, including recent notes and safety preferences, to the selected Open WebUI model? Your provider may charge for use.')){
      t.value=gmProvider();
      return;
    }
    if(c.model) c[gmProvider()+'Model']=c.model;
    c.provider=t.value;
    c.model=c[c.provider+'Model'] || '';
    save();
    return loadGMModels();
  }
  if(t.hasAttribute('data-edit-photo') && t.files?.[0] && e.type==='change') return readPortrait(t.files[0],ui.draft);
  if(t.hasAttribute('data-photo') && t.files?.[0] && e.type==='change') return readPortrait(t.files[0]);
  if(t.dataset.identity){
    if(e.type!=='change')return;
    const key=t.dataset.identity;
    if(ui.hero.system==='dd5'&&['plusTwo','plusOne'].includes(key)&&systems.dd5.names.includes(t.value))ui.hero[key]=t.value;
    if(key==='species' && origins(ui.hero).includes(t.value))ui.hero.species=t.value;
    if(key==='species'&&ui.hero.system==='ad2'&&!classesFor(ui.hero).some(v=>v.id===ui.hero.arch))ui.hero.arch=classesFor(ui.hero)[0].id;
    if(key==='gender' && genders.includes(t.value))ui.hero.gender=t.value;
    render();
    root?.querySelector('[data-identity="'+key+'"]')?.focus({preventScroll:true});
    return;
  }
  if(t.hasAttribute('data-bio')) ui.hero.bio=t.value;
  if(t.dataset.custom==='name')ui.hero.customName=t.value;
  if(t.dataset.custom==='description')ui.hero.customDescription=t.value;
  if(t.dataset.brief==='period'){
    if(e.type!=='change' || !availablePeriods(ui.hero).some(p=>p.name===t.value))return;
    const f=ui.hero;
    (f.byEra??={})[f.era[0]]=f.answers.period=t.value;
    if(!classesFor(f).some(x=>x.id===f.arch))f.arch=periodFor(f)?.classes?'smuggler':periodFor(f)===periods[0]?'mandalorian':'sith';
    render();
    root?.querySelector('[data-brief="period"]')?.focus({preventScroll:true});
    return;
  }
  if(t.dataset.brief){
    ui.hero.answers[t.dataset.brief]=t.value;
    if(t.dataset.brief==='role' && e.type==='change'){render();return}
  }
  if(c && t.dataset.hostTool){c.hostDraft??={};c.hostDraft[t.dataset.hostTool]=t.value;save('draft');return}
  if(c && t.dataset.manualField){
    const p=c.hostManual?.[Number(t.dataset.manualIndex)];if(p){p[t.dataset.manualField]=t.value;save()}return;
  }
  if(t.dataset.hostRoll && e.type==='change'){
    if(t.dataset.hostRoll==='player'){ui.hostRollPlayer=Number(t.value);ui.hostRollSkill='';render()}
    if(t.dataset.hostRoll==='skill')ui.hostRollSkill=t.value;
    if(t.dataset.hostRoll==='dc')ui.hostRollDc=t.value;
    return;
  }
  if(c && t.dataset.hostState && e.type==='change' && ['location','objective'].includes(t.dataset.hostState)){
    c.worldState={...gameState(c),[t.dataset.hostState]:t.value.trim()};save('World updated');return;
  }
  if(c && t.dataset.hostField){
    c.hostDraft??={};c.hostDraft[t.dataset.hostField]=t.value;save('draft');return;
  }
  if(c?.hostPlayers && t.hasAttribute('data-host-target')){
    if(e.type==='change'){ui.hostEffectTarget=Number(t.value);render()}return;
  }
  if(c?.hostPlayers && t.dataset.hostHp!==undefined && e.type==='change'){
    const i=Number(t.dataset.hostHp), sh=i===0?c.sheet:c.hostPlayers[i]?.sheet;
    if(sh){sh.hp=Math.max(0,Math.min(sh.hpMax,Number(t.value)||0));save('Player HP adjusted');render()}return;
  }
  if(t.hasAttribute('data-hero')) ui.hero.name=t.value;

  if(t.hasAttribute('data-gm-sheet')){
    if(e.type==='change' && t.files?.[0]) importCharacter(t.files[0]);
  }else if(t.dataset.quick){quick[t.dataset.quick]=t.value;if(t.dataset.quick==='world' && e.type==='change'){useWorld(t.value);render()}}
  else if(c && t.dataset.gmDraft) campaignDraft(c)[t.dataset.gmDraft]=t.value;
  else if(c && t.hasAttribute('data-gm-model')){c.model=t.value;save('Select model');render()}
  else if(t.dataset.f&&ui.form){ui.form[t.dataset.f]=t.value;if(t.dataset.f==='arch'&&e.type==='change'){ui.form.attrs=preset(t.value);render()}}
  else if(t.dataset.a&&ui.form){ui.form.attrs[t.dataset.a]=+t.value}
  else if(t.dataset.r){ui[t.dataset.r]=t.value;if(t.dataset.r==='roller' && e.type==='change')render()}
  else if(t.hasAttribute('data-file')&&t.files&&t.files[0]&&e.type==='change'){importData(t.files[0]);t.value=''}}
async function doRoll(c, pending){
  if(!c||ui.busy||ui.playing)return;ui.busy=true;render();
  const point=beforeAction(c,'roll');
  const dc=pending?.dc || ui.dc;
  const skill=pending?.skill || ui.skill;
  const npc=pending?pending.npc:ui.roller;
  const actor=npc || c.sheet.name;
  if(c.sheet.system&&!npc&&!canRoll(c.sheet,skill)){ui.busy=false;render();toast('Equip a cyberdeck first.');return}
  let p;
  try{p=await systemCheck(c.sheet,skill,dc,{npc,mode:ui.mode,pending:!!pending})}
  catch(e){gmLog('Dice · Check failed');ui.busy=false;ui.msg={bad:1,t:e.message||'Check the skill and difficulty for this character.'};render();return}
  let exchangeResult;
  if(pending&&c.sheet.system&&isDn(c.sheet.system)&&weapon(skill)&&!npc){
   try{exchangeResult=await prepareExchange(c,p.degree!=='fail',p.critical)}
   catch{ui.busy=false;ui.msg={bad:1,t:'Rules service unavailable. No dice were applied.'};gmLog('Rules · Exchange failed');render();return}
  }
  p.label=actor+' · '+p.label;
  root?.querySelectorAll('button,select').forEach(el=>el.disabled=true);
  try{if(window.ViDice)await window.ViDice.show(p,{anchor:pending?root?.querySelector('[data-act=story-roll]'):null})}catch(e){gmLog('Dice · Animation failed')}
  const previous=rollSnapshot(c);
  const dice=p.dice.map(d=>d.value+(d.dropped?' (dropped)':'')).join(', ');
  c.journal.unshift({t:Date.now(),kind:'roll',actor,degree:p.degree,text:p.label.slice(actor.length+3)+' · ['+dice+'] '+(p.modifier===0?'+0':fmt(p.modifier))+' = '+p.total+(p.low?' · roll under or equal to ':' vs DC ')+p.dc+' · '+DEG[p.degree]+'.'+(pending?' Stakes: '+pending.stakes:'')});
  if(p.confirmation)c.journal[0].text+=' · Confirmation d20 ['+p.confirmation+']';
  gmLog('Rules · '+profile(c.sheet).id+' · '+skill+' · '+p.degree,false);
  if(pending){
    c.pendingCheck=null;
    if(!pending.npc && ['fail','complication'].includes(p.degree)){
      c.worldState={...gameState(c),clock:Math.min(6,gameState(c).clock+1)};
    }
  }
  if(pending&&c.sheet.system){
    const sh=c.sheet,failed=p.degree==='fail';
    if(!npc){
     if(failed){
      sh.meters.pressure++;
      if(c.setup?.setting)sh.hp=Math.max(0,sh.hp-Math.max(0,Number(c.setup.setting.cost)-(['melee','ranged'].includes(skill)?coverBonus(sh):0)));
      else if(!isDn(sh.system)&&['melee','archery','firearms'].includes(skill))sh.hp=Math.max(0,sh.hp-combatLoss(sh,2));
     }else if(skill===({me:'courage',br:'empathy',nc:'stealth'})[sh.system])sh.meters.pressure=Math.max(0,sh.meters.pressure-1);
     if(!isDn(sh.system)&&['melee','archery','firearms','ranged'].includes(skill)){point.resources=resources(c);tickCover(sh)}
     if(isDn(sh.system)&&weapon(skill)){point.resources=resources(c);const entry=c.journal[0];entry.text+=' · '+applyExchange(c,exchangeResult);tickCover(sh)}
     c.journal[0].text+=' · '+systems[sh.system].pressure+' '+sh.meters.pressure+' · HP '+sh.hp;
    }
    c.resolved={action:pending.action||'Continue after the recorded check.',started:c.journal[0].t,results:c.journal.slice(0,c.journal.length-point.journalCount).reverse().map(v=>v.actor+' · '+v.text),success:!failed};
  }
  rememberAction(c,point);const saved=saveRoll(c,previous,'Dice check · '+p.degree);ui.busy=false;render();
  if(!saved)return;
  if(pending&&c.sheet.system&&cur()===c&&ui.view==='play')return playTurn(c,c.resolved.action);
}
function rewindHost(c){
 const last=c.hostTurns?.at(-1);if(!last||ui.playing||ui.busy||!gmConfirm('Undo decision','Remove the last AI decision and restore your draft?'))return;
 const previous=rollSnapshot(c);
 const text=(last.decisions||[]).map((v,i)=>(c.hostPlayers?.[i]?.name||'')+': '+v.action).join(' · ');
 const index=c.journal.findIndex(e=>e.kind==='decision'&&(last.decisionId?e.decisionId===last.decisionId:e.text===text&&Math.abs(e.t-last.t)<1000));
 c.hostTurns=c.hostTurns.slice(0,-1);if(index>=0)c.journal=c.journal.filter((_,i)=>i!==index);
 c.hostDraft={narration:last.narration,action:last.adjudication||''};(last.choices||[]).forEach((v,i)=>c.hostDraft['choice'+i]=v);
 saveRoll(c,previous,'Rewind AI decision');render();
}
function rewindScene(c){
 const last=c.scene?.at(-1);
 if(c.intent||c.resolved||ui.playing||ui.busy||!last?.previousState||!gmConfirm('Rewind','Rewind the last narrated turn? Recorded rolls and sheet edits are kept.'))return;
 const previous=rollSnapshot(c),count=c.scene.length-1;
 c.worldState={...last.previousState,clock:gameState(c).clock};
 if(last.previousMemory)c.memory=last.previousMemory;else delete c.memory;
 c.scene=c.scene.slice(0,-1);
 // Retain earlier mechanical undo points; discard only points invalidated by the removed scene.
 c.undoSteps=(c.undoSteps||[]).filter(p=>p.sceneCount<count||(p.sceneCount===count&&p.kind!=='action')); 
 c.journal=c.journal.filter(e=>!(['scene','event'].includes(e.kind)&&e.t===last.t));
 c.pendingCheck=last.rewindMeta?.check||null;c.recap='';
 if(last.rewindMeta?.queue)c.directorQueue=[...new Set([...last.rewindMeta.queue,...(c.directorQueue||[])])].slice(0,12);
 if(saveRoll(c,previous,'Rewind turn'))campaignDraft(c).action=last.action;
 render();
}
function validateBackup(j){
 if(!j||j.v!==1||!Array.isArray(j.campaigns))throw Error('Invalid backup');
 const ids=new Set();
 for(const c of j.campaigns){
  if(!c||typeof c.id!=='string'||!c.id||ids.has(c.id)||!c.sheet||!c.sheet.attrs||typeof c.sheet.attrs!=='object'||!Array.isArray(c.journal)||!Array.isArray(c.sheet.inv)||!Number.isFinite(c.sheet.hp)||!Number.isFinite(c.sheet.hpMax)||c.sheet.hpMax<0||c.sheet.hp<0||c.sheet.hp>c.sheet.hpMax)throw Error('Invalid campaign');
  ids.add(c.id);
  for(const key of ['scene','hostTurns','undoSteps','maps'])if(c[key]!==undefined&&!Array.isArray(c[key]))throw Error('Invalid campaign history');
  if(c.maps?.some(m=>!m||typeof m.id!=='string'||typeof m.name!=='string'))throw Error('Invalid map reference');
 }
 if(j.settings!==undefined&&(!Array.isArray(j.settings)||j.settings.some(x=>!validSetting(x))))throw Error('Invalid settings');
 if(j.catalog!==undefined&&(!j.catalog||typeof j.catalog!=='object'||Array.isArray(j.catalog)))throw Error('Invalid catalog');
 if(j.mapFiles!==undefined&&(!Array.isArray(j.mapFiles)||j.mapFiles.length>500))throw Error('Invalid map archive');
}
function backupMapKeys(j){
 const keys=new Set();const add=k=>{if(typeof k==='string'&&k)keys.add(k)};
 for(const x of [...Object.values(j.catalog||{}),...(j.settings||[])])add(x?.atlasKey);
 for(const c of j.campaigns){for(const m of c.maps||[])add(m.id);add(c.setup?.setting?.atlasKey);add('session:'+c.id);if(mapName(c)==='Galaxy Map')add(galaxyKey(c))}
 return keys;
}
async function collectBackupMaps(data){
 const files=[];
 for(const key of backupMapKeys(data)){
  const file=await galaxyImage(key);if(!file)continue;
  const bytes=new Uint8Array(await file.arrayBuffer());let binary='';for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
  files.push({key,name:file.name,type:file.type,lastModified:file.lastModified,data:btoa(binary)});
 }
 return files;
}
function exportGame(){
 if(!S.campaigns.length||ui.uploading)return;
 const dialog=document.createElement('dialog');dialog.className='gm-dialog gm-game-export';
 dialog.innerHTML='<form method="dialog"><h3>Export game</h3><label>Campaign<select name="campaign">'+opt(S.campaigns.map(c=>[c.id,c.name]),S.current||S.campaigns[0].id)+'</select></label><label>Format<select name="format"><option value="json">JSON · Full game</option><option value="md">Markdown · Story and full game</option></select></label><div class="gm-row"><button type="button" data-cancel>Cancel</button><button type="submit" class="gm-btn primary">Export</button></div></form>';
 document.body.append(dialog);
 dialog.querySelector('[data-cancel]').onclick=()=>dialog.close();
 dialog.onclose=()=>dialog.remove();
 dialog.querySelector('form').onsubmit=async e=>{
  e.preventDefault();const f=new FormData(e.target),c=S.campaigns.find(x=>x.id===f.get('campaign'));
  if(!c)return;
  const format=f.get('format');dialog.close();
  if(format==='md')return exportEpisode(c);
  ui.uploading=true;
  try{
   const data={v:1,campaigns:[cloneData(c)],settings:c.setup?.setting?[cloneData(c.setup.setting)]:[]};
   data.mapFiles=await collectBackupMaps(data);
   const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
   const link=document.createElement('a');link.href=url;link.download=(c.name.replace(/[^\p{L}\p{N}-]+/gu,'-')||'game')+'.json';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);
   gmLog('Export game · Full campaign · OK',false);
  }catch{gmLog('Export game · Failed');ui.msg={bad:1,t:'Could not export the complete game.'}}
  finally{ui.uploading=false;render()}
 };
 dialog.showModal();
}
async function exportData(){
 if(ui.uploading||ui.playing||ui.busy)return;ui.uploading=true;
 try{
  const data=cloneData(S);data.mapFiles=await collectBackupMaps(data);
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,1)],{type:'application/json'}));
  a.download='vi-studio-gm-backup-'+new Date().toISOString().slice(0,10)+'.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),1500);gmLog('Export · Backup with '+data.mapFiles.length+' maps · OK',false);
 }catch(e){gmLog('Export · Failed');ui.msg={bad:1,t:'Could not export complete backup: '+e.message}}
 finally{ui.uploading=false;render()}
}
async function restoreBackupMaps(j){
 const keys=backupMapKeys(j),seen=new Set(),files=[];
 for(const m of j.mapFiles||[]){
  if(!m||!keys.has(m.key)||seen.has(m.key)||typeof m.name!=='string'||!['image/png','image/jpeg','image/webp'].includes(m.type)||typeof m.data!=='string'||m.data.length>40000000)throw Error('Invalid map data');
  seen.add(m.key);const bytes=Uint8Array.from(atob(m.data),c=>c.charCodeAt(0));const file=new File([bytes],m.name,{type:m.type,lastModified:m.lastModified});
  const bitmap=await createImageBitmap(file);bitmap.close();files.push([m.key,file]);
 }
 for(const [key,file] of files){const old=await galaxyImage(key);if(old){const a=new Uint8Array(await old.arrayBuffer()),b=new Uint8Array(await file.arrayBuffer());if(a.length!==b.length||a.some((v,i)=>v!==b[i]))throw Error('Map conflict: existing map preserved');}}
 const missing=[];for(const [key,file] of files)if(!await galaxyImage(key))missing.push([key,file]);
 if(missing.length)await new Promise((resolve,reject)=>{const open=indexedDB.open('vi-galaxy-maps',1);open.onupgradeneeded=()=>open.result.createObjectStore('maps');open.onerror=()=>reject(open.error);open.onsuccess=()=>{const db=open.result,tx=db.transaction('maps','readwrite');tx.oncomplete=()=>{db.close();resolve()};tx.onabort=()=>{db.close();reject(tx.error)};for(const [key,file] of missing)tx.objectStore('maps').add(file,key)}});
}
function importData(file){
  if(ui.uploading||ui.playing||ui.busy)return;ui.uploading=true;
  return file.text().then(async txt=>{
    let j;
    if(/\.(md|markdown)$/i.test(file.name||'')){
      const match=txt.match(/<!-- vi-studio-gm-state-v1:([A-Za-z0-9+/=]+) -->/);
      if(match)j=decodeCampaign(match[1]);
      else{
        const title=txt.match(/^#\s+(.+)$/m)?.[1]?.trim()||file.name.replace(/\.[^.]+$/,'');
        const prose=txt.trim();if(!prose)throw Error('Empty Markdown');
        if(!gmConfirm('Import narrative','This Markdown has no campaign data. Create a new Star Wars campaign with a default character and the text as a journal note?'))return;
        const t=Date.now(),sheet=newSheet('Imported character',AR[0].id,preset(AR[0].id));
        j={v:1,campaigns:[{id:uid(),name:title.slice(0,100),created:t,sheet,setup:{world:'starwars'},provider:'ollama',scene:[],journal:[{t,kind:'note',text:prose}],worldState:{location:'',objective:'',npcs:[],factions:[],keys:[],clock:0}}]};
      }
    }else j=JSON.parse(txt);
    validateBackup(j);
    await restoreBackupMaps(j);
    const previous=cloneData(S);
    const duplicates=j.campaigns.filter(c=>S.campaigns.some(x=>x.id===c.id));
    if(duplicates.length && gmConfirm('Import duplicate','Create separate copies of the matching campaigns? Existing campaigns will be kept.')){
      const ids=new Set([...S.campaigns,...j.campaigns].map(c=>c.id));
      for(const c of duplicates){let id;do{id=uid()}while(ids.has(id));ids.add(id);c.id=id;c.name=(c.name||'Campaign')+' (imported)';}
    }
    let n=0;
    if(!S.cardOrder&&Array.isArray(j.cardOrder))S.cardOrder=j.cardOrder.filter(k=>typeof k==='string');
    for(const [key] of gmCards){
     const x=j.catalog?.[key];
     if(!S.catalog?.[key]&&x&&typeof x==='object'&&['name','description','rules','opening','tone','duration','lines','veils','cover'].every(k=>x[k]===undefined||typeof x[k]==='string')){
      (S.catalog??={})[key]=x;n++;
     }
    }
    for(const x of Array.isArray(j.settings)?j.settings:[]){
      if(validSetting(x)&&/^set_[a-z0-9]+$/.test(x.id)&&!settingsList().some(y=>y.id===x.id)){(S.settings??=[]).push(x);n++}
    }
    j.campaigns.forEach(c=>{if(c&&typeof c.id==='string'&&c.sheet&&c.sheet.attrs&&Array.isArray(c.journal)&&!S.campaigns.some(x=>x.id===c.id)){S.campaigns.push(c);n++}});
    if(!save('Backup import')){Object.assign(S,previous);for(const k of Object.keys(S))if(!Object.hasOwn(previous,k))delete S[k];render();return}gmLog('Import · '+n+' items · OK',false);ui.msg={t:n?'Imported '+n+' item'+(n>1?'s':'')+'.':'Nothing new to import. Matching campaigns may already exist in My campaigns.'};render()
  }).catch(error=>{gmLog('Import · Failed · '+(error instanceof SyntaxError?'Invalid JSON or Markdown':'Invalid campaign data'));ui.msg={bad:1,t:'Could not import this campaign. Check the file format and campaign data.'};render()}).finally(()=>{ui.uploading=false;render()})}

/* mount: replaces the placeholder whenever the Game Master page is shown */
const route=()=>{const n=document.querySelector('#primary-nav .nav-item.active');return n&&n.dataset.route};
function sync(){
  const v=document.getElementById('view');if(route()!=='game-master'){stopGMSpeech();return}store.connect(S,()=>{if(root?.isConnected)render()});if(!v||v.querySelector('#gm-root'))return;
  root=document.createElement('div');root.id='gm-root';root.className='gm-root';
  root.addEventListener('submit',event=>{
    if(!event.target.matches('[data-gm-express]')) return;
    event.preventDefault();
    const profile=Object.fromEntries(new FormData(event.target));
    for(const key of Object.keys(profile)) profile[key]=profile[key].trim();
    if(Object.values(profile).some(value=>!value)) return;
    const [,archId]=premades[quick.world];
    launchCampaign({...quick,profile},newSheet(profile.concept,archId,preset(archId)));
    if(ui.models===undefined || ui.modelProvider!==gmProvider()) loadGMModels();
    else render();
  });
  root.addEventListener('keydown',event=>{
    if(event.key==='Enter'&&!event.defaultPrevented&&!event.isComposing&&event.keyCode!==229&&
       !event.shiftKey&&!event.ctrlKey&&!event.metaKey&&!event.altKey){
      const field=event.target;
      const key=field.dataset?.gmDraft;
      if(field.matches('textarea[data-gm-draft="note"],textarea[data-gm-draft="director"]')){
        event.preventDefault();event.stopPropagation();
        if(event.repeat||ui.playing||ui.busy)return;
        const button=root.querySelector('button[data-act="'+(key==='note'?'note':'direct')+'"]');
        if(button&&!button.disabled)button.click();
        return;
      }
    }
    if(event.key!=='Enter'||event.defaultPrevented||event.isComposing||event.keyCode===229||
       event.shiftKey||event.ctrlKey||event.metaKey||event.altKey||
       !event.target.matches('textarea[data-gm-draft="action"]'))return;
    event.preventDefault();
    event.stopPropagation();
    if(event.repeat||ui.playing||ui.busy)return;
    const play=root.querySelector('button[data-act="play"]');
    if(play&&!play.disabled)play.click();
  });
  root.addEventListener('click',onClick);root.addEventListener('input',onInput);root.addEventListener('change',onInput);
  const soon=document.querySelector('[data-route="game-master"] .nav-soon');if(soon)soon.remove();
  bindCardDrag(root);bindWidths(root);
  v.replaceChildren(root);
  render();
  // A dropped model list (the choice of shown models changed) is loaded again.
  if(ui.view==='play' && ui.models===undefined && cur()) loadGMModels();
  const host=root;
  let warned=false;
  function warn(detail){
    if(!host.isConnected || warned)return;
    warned=true;
    const alert=document.createElement('p');
    alert.className='gm-err';
    alert.setAttribute('role','alert');
    alert.textContent='GM 15.1.2 · '+detail+' Fully stop Vi Studio, then relaunch it.';
    host.prepend(alert);
    gmLog(detail);
  }
  if(getComputedStyle(host).getPropertyValue('--gm-build').trim()!=='14')warn('Different stylesheet loaded.');
  api('/api/build').then(info=>{
    if(info.game_master!=='GM15.4')warn('Previous server still running.');
    else if(host.isConnected && !warned)gmLog('GM 15.4 · Interface and server ready',false);
  }).catch(()=>warn('Server version unavailable.'));
}
let tm=0;const later=()=>{clearTimeout(tm);tm=setTimeout(sync,40)};
function start(){
  const v=document.getElementById('view'),n=document.getElementById('primary-nav');if(!v||!n)return false;
  new MutationObserver(later).observe(v,{childList:true});
  new MutationObserver(later).observe(n,{attributes:true,attributeFilter:['class','aria-current'],subtree:true});later();return true}
if(!start())document.addEventListener('DOMContentLoaded',start);
})();

/* Logs terminal: explicit local shell access, never started automatically. */
(function(){
 if(!document.documentElement || typeof TextDecoder==='undefined')return;
 let id=null,timer=null,decoder=new TextDecoder(),mounted=false;
 const call=async(op,extra={})=>{
   const r=await fetch('/api/terminal',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({op,id,...extra})});
   const data=await r.json();if(!r.ok)throw Error(data.error?.message||'Terminal unavailable');return data;
 };
 function mount(){
  const panel=document.getElementById('vx-log');if(!panel||mounted)return false;
  mounted=true;
  const tabs=document.createElement('div'),term=document.createElement('section'),out=document.createElement('pre'),input=document.createElement('textarea');
  tabs.className='vx-modes';term.className='vx-terminal';term.hidden=true;
  const button=(label,fn)=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=fn;
   const icon=({'Start Shell':'playNext','Close Shell':'stop'})[label];if(icon)iconButtonLabel(b,icon,label);return b};
  const logs=button('Logs',()=>show(false)),terminal=button('Terminal',()=>show(true));
  const copy=document.getElementById('vx-copy'),clear=document.getElementById('vx-clear'),copyLog=copy.onclick,clearLog=clear.onclick;
  tabs.append(logs,terminal,copy,clear);
  copy.onclick=async e=>{if(term.hidden)return copyLog(e);try{await navigator.clipboard.writeText(out.textContent);toast('Copied')}catch{toast('Copy unavailable')}};
  clear.onclick=()=>{if(term.hidden)clearLog();else out.textContent=''};panel.querySelector('header').after(tabs);
  out.className='vx-terminal-output';out.tabIndex=0;
  input.rows=3;input.placeholder='Enter a shell command or paste Python code…';input.setAttribute('aria-label','Terminal input');
  const controls=document.createElement('div');controls.className='vx-shell-controls';
  const start=button('Start Shell',async()=>{
   if(!confirm('Start a local shell with your user permissions? Commands can modify your files.'))return;
   try{id=(await call('start')).id;start.disabled=true;poll();timer=setInterval(poll,700)}catch(e){out.textContent+=e.message+'\n'}
  });
  const sendCommand=async()=>{if(!id)return;try{await call('input',{text:input.value+'\n'});input.value=''}catch(e){out.textContent+=e.message+'\n'}};
  const stop=button('Close Shell',async()=>{if(id)try{await call('close')}catch{};id=null;clearInterval(timer);start.disabled=false});
  const interrupt=button('Ctrl+C',async()=>{if(id)await call('input',{text:'\x03'})});
  input.addEventListener('keydown',e=>{if(e.ctrlKey&&e.key.toLowerCase()==='c'&&input.selectionStart===input.selectionEnd){e.preventDefault();interrupt.onclick().catch(e=>toast(e.message))}});
  controls.append(start,stop);term.append(out,input,controls);panel.append(term);
  function show(t){term.hidden=!t;for(const x of ['vx-list','vx-filter'])document.getElementById(x).hidden=t;terminal.setAttribute('aria-pressed',String(t));logs.setAttribute('aria-pressed',String(!t));if(t)input.focus()}
  async function poll(){
   if(!id)return;
   try{const r=await call('poll');if(r.output){const bytes=Uint8Array.from(atob(r.output),c=>c.charCodeAt(0));
    out.textContent=(out.textContent+decoder.decode(bytes,{stream:true}).replace(/\x1b\[[0-?]*[ -/]*[@-~]/g,'').replace(/\r/g,'')).slice(-100000);out.scrollTop=out.scrollHeight}
    if(r.closed){id=null;clearInterval(timer);start.disabled=false}
   }catch(e){out.textContent+=e.message+'\n';id=null;clearInterval(timer);start.disabled=false}
  }
  input.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();sendCommand()}});
  show(false);return true;
 }
 if(!mount()){const observer=new MutationObserver(()=>{if(mount())observer.disconnect()});observer.observe(document.documentElement,{childList:true,subtree:true})}
})();
/* Vi Workspace: compact floating Watcher and command placement. */
(function(){
 if(!document.documentElement)return;
 function apply(){
  const commands=document.querySelector('#ask-vi-panel #vx-prompts');
  const message=document.querySelector('#ask-vi-panel textarea[aria-label="Message Vi"]');
  if(commands&&message&&commands.nextElementSibling!==message){
   message.before(commands);
  }
  const detail=document.getElementById('wt-detail');
  if(detail&&!detail.classList.contains('workspace-watcher')){
   detail.classList.add('workspace-watcher');
   const head=detail.querySelector('.wt-head');
   const grip=document.createElement('button');
   grip.type='button';grip.className='workspace-watcher-resize';grip.textContent='⤢';
   grip.title='Resize Watcher (drag or use arrow keys)';grip.setAttribute('aria-label','Resize Vi Watcher');
   detail.append(grip);
   const sizeKey='vi.workspace.watcher.size';
   const setSize=(w,h)=>{
    detail.style.width=Math.max(Math.min(280,innerWidth-16),Math.min(w,innerWidth-16))+'px';
    detail.style.height=Math.max(Math.min(160,innerHeight-60),Math.min(h,innerHeight-60))+'px';
    detail.style.setProperty('--watcher-height',detail.style.height);
    detail.classList.add('watcher-sized');
   };
   const saveSize=()=>{try{const r=detail.getBoundingClientRect();localStorage.setItem(sizeKey,JSON.stringify({w:r.width,h:r.height}))}catch{}};
   try{const size=JSON.parse(localStorage.getItem(sizeKey));if(Number.isFinite(size?.w)&&Number.isFinite(size?.h))setSize(size.w,size.h)}catch{}
   let resize=null;
   grip.onpointerdown=e=>{
    if(e.button!==0)return;
    const r=detail.getBoundingClientRect();resize={x:e.clientX,y:e.clientY,w:r.width,h:r.height};
    detail.style.left=r.left+'px';detail.style.top=r.top+'px';detail.style.right=detail.style.bottom='auto';
    grip.setPointerCapture(e.pointerId);e.preventDefault();
   };
   grip.onpointermove=e=>{if(resize)setSize(resize.w+e.clientX-resize.x,resize.h+e.clientY-resize.y)};
   grip.onlostpointercapture=()=>{if(resize)saveSize();resize=null};
   grip.onkeydown=e=>{
    if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;
    e.preventDefault();const r=detail.getBoundingClientRect();
    setSize(r.width+(e.key==='ArrowRight'?16:e.key==='ArrowLeft'?-16:0),r.height+(e.key==='ArrowDown'?16:e.key==='ArrowUp'?-16:0));saveSize();
   };

   let drag=null;
   const clamp=(x,y)=>{
    const r=detail.getBoundingClientRect();
    detail.style.left=Math.max(4,Math.min(x,innerWidth-r.width-4))+'px';
    detail.style.top=Math.max(4,Math.min(y,innerHeight-r.height-42))+'px';
    detail.style.right=detail.style.bottom='auto';
   };
   head?.addEventListener('pointerdown',e=>{
    if(e.button!==0||e.target.closest('button'))return;
    const r=detail.getBoundingClientRect();drag=[e.clientX-r.left,e.clientY-r.top];
    head.setPointerCapture(e.pointerId);e.preventDefault();
   });
   head?.addEventListener('pointermove',e=>{if(drag)clamp(e.clientX-drag[0],e.clientY-drag[1])});
   head?.addEventListener('lostpointercapture',()=>{drag=null});
   window.addEventListener('resize',()=>{if(detail.style.left&&!detail.inert){const r=detail.getBoundingClientRect();clamp(r.left,r.top)}});
  }
 }
 const observer=new MutationObserver(apply);
 observer.observe(document.documentElement,{childList:true,subtree:true});apply();
})();
/* Workspace resource control */
(function(){
 if(!document.documentElement)return;
 function mount(){
  const pocket=document.getElementById('vi-pocket');
  if(!pocket||document.getElementById('workspace-release'))return;
  const button=document.createElement('button');
  button.id='workspace-release';button.type='button';
  button.innerHTML='<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><rect x="5" y="6" width="14" height="12" rx="2"/><path d="M8 3v3m4-3v3m4-3v3M8 18v3m4-3v3m4-3v3M8 10h8m-8 4h8"/></svg>';
  button.title='Unload local Ollama models';button.setAttribute('aria-label','Free local model memory');
  const clock=document.createElement('time');clock.id='studio-clock';
  const date=document.createElement('span'),time=document.createElement('span');
  date.className='studio-date';time.className='studio-time';clock.append(date,time);
  const tick=()=>{const d=new Date(),two=n=>String(n).padStart(2,'0');
   const day=[two(d.getDate()),two(d.getMonth()+1),two(d.getFullYear()%100)].join('-');
   const hours=[two(d.getHours()),two(d.getMinutes()),two(d.getSeconds())].join(':');
   if(date.textContent!==day)date.textContent=day;
   if(time.textContent!==hours)time.textContent=hours;
   clock.title=day+'  '+hours;clock.dateTime=d.toISOString()
  };
  tick();setInterval(tick,1000);pocket.prepend(clock,button);
  button.onclick=()=>window.viUnload().catch(()=>{});
  window.viUnload=async()=>{
   if(button.disabled)return 'Unload in progress.';
   const start=performance.now();viFx.log('Unload · requested');button.disabled=true;
   try{
    const r=await api('/api/workspace/release',{method:'POST',body:JSON.stringify({})});
    const result=(r.released.length?'Unloaded: '+r.released.join(', '):'No Ollama models were loaded.');
    viFx.log('Unload · '+result+' · '+Math.round(performance.now()-start)+' ms');toast(result);
    if(typeof watcherSnapshot==='function')watcherSnapshot();return result;
   }catch(e){viFx.log('Unload · '+e.message,true);toast(e.message);throw e}finally{button.disabled=false}
  };
 }
 const observer=new MutationObserver(mount);observer.observe(document.documentElement,{childList:true,subtree:true});mount();
})();
// Game Master is an available workspace.
document.querySelector('.nav-item[data-route="game-master"] .nav-soon')?.remove();

function updateWorkspaceMemory(data){
 const button=document.getElementById('workspace-release');if(!button)return;
 const rows=shortReadings(data);
 const values=rows.filter(r=>r.label==='RAM'||r.label==='VRAM').map(r=>r.f).filter(Number.isFinite);
 const level=values.length?Math.max(...values):null;
 button.dataset.pressure=level===null?'unknown':level>=.9?'critical':level>=.75?'medium':'light';
 button.title=level===null?'Unload Ollama models · memory reading unavailable':
  'Unload Ollama models · RAM/VRAM peak '+Math.round(level*100)+'%';
 if(button.draggable)button.title+=' · Drag or Alt+Left/Right to reorder';
}
/* <<< vi-gm */

// Speech endpoint detection for the opt-in conversation mode.
function watchSpeechEnd(analyser,onEnd,isActive){
 const samples=new Float32Array(analyser.fftSize);
 const started=performance.now();let lastVoice=started,voiceSince=0,heard=false;
 function tick(){
  if(!isActive())return;
  analyser.getFloatTimeDomainData(samples);
  const rms=Math.sqrt(samples.reduce((sum,v)=>sum+v*v,0)/samples.length);
  const now=performance.now();
  if(rms>0.018/1.3){if(!voiceSince)voiceSince=now;if(now-voiceSince>120)heard=true;lastVoice=now}
  else voiceSince=0;
  if((heard&&now-lastVoice>1100)||now-started>30000){onEnd(heard);return}
  setTimeout(tick,80);
 }
 tick();
}

// Reorder status controls without changing their click handlers.
(function(){
 const ids=['studio-clock','workspace-release','quick','vi','vx-toggle'];
 function init(){
  const pocket=document.getElementById('vi-pocket');
  if(!pocket)return false;
  const quick=pocket.querySelector('[aria-label="Quick Note"]');
  const vi=pocket.querySelector('[aria-label="Vi"]');
  const items=[document.getElementById(ids[0]),document.getElementById(ids[1]),quick,vi,document.getElementById(ids[4])];
  if(items.some(x=>!x))return false;
  const map=new Map(ids.map((id,i)=>[id,items[i]]));
  let order=ids.slice();
  try{const saved=JSON.parse(localStorage.getItem('vi-status-order'));if(Array.isArray(saved))order=[...new Set([...saved.filter(x=>map.has(x)),...ids])]}catch{}
  function apply(){order.forEach(id=>{const el=map.get(id);el.style.order="0";pocket.append(el)})}
  apply();
  function persist(){try{localStorage.setItem('vi-status-order',JSON.stringify(order))}catch{}}
  let dragged=null;
  for(const [id,el] of map){
   el.draggable=true;el.title=(el.title||id)+' · Drag or Alt+Left/Right to reorder';
   el.setAttribute('aria-keyshortcuts','Alt+ArrowLeft Alt+ArrowRight');
   if(id==='studio-clock'){el.tabIndex=0;el.setAttribute('aria-label','Clock · Alt+Left/Right to reorder')}
   el.addEventListener('keydown',e=>{
    if(!e.altKey||!['ArrowLeft','ArrowRight'].includes(e.key))return;
    e.preventDefault();const from=order.indexOf(id),to=from+(e.key==='ArrowLeft'?-1:1);
    if(to<0||to>=order.length)return;
    [order[from],order[to]]=[order[to],order[from]];apply();persist();el.focus();
   });
   el.addEventListener('dragstart',e=>{dragged=id;e.dataTransfer.setData('text/plain',id);e.dataTransfer.effectAllowed='move'});
   el.addEventListener('dragover',e=>{if(dragged){e.preventDefault();e.dataTransfer.dropEffect='move'}});
   el.addEventListener('drop',e=>{
    if(!dragged)return;e.preventDefault();
    if(dragged!==id){
     order=order.filter(x=>x!==dragged);
     const rect=el.getBoundingClientRect();
     const index=order.indexOf(id)+(e.clientX>rect.left+rect.width/2?1:0);
     order.splice(index,0,dragged);apply();
     persist();
    }
    dragged=null;
   });
   el.addEventListener('dragend',()=>dragged=null);
  }
  return true;
 }
 if(!init()){
  const observer=new MutationObserver(()=>{if(init())observer.disconnect()});
  observer.observe(document.documentElement,{childList:true,subtree:true});
 }
})();

(function(){
 function init(){
  const chevron=document.getElementById('watcher-mode');
  if(!chevron)return;
  const menu=document.createElement('div');menu.id='watcher-mode-menu';menu.hidden=true;
  menu.setAttribute('role','menu');document.body.append(menu);
  chevron.setAttribute('aria-expanded','false');
  chevron.setAttribute('aria-controls',menu.id);
  function close(restore=false){menu.hidden=true;chevron.setAttribute('aria-expanded','false');if(restore)chevron.focus()}
  function toggle(e){
   e.preventDefault();e.stopPropagation();
   if(!menu.hidden){close();return}
   const r=chevron.getBoundingClientRect();
   menu.style.left=Math.max(8,Math.min(innerWidth-160,r.left))+'px';
   menu.style.bottom=(innerHeight-r.top+6)+'px';
   for(const b of menu.querySelectorAll('button'))b.setAttribute('aria-checked',String(b.dataset.mode===dockPrefs.mode));
   menu.hidden=false;chevron.setAttribute('aria-expanded','true');
   (menu.querySelector('[aria-checked=true]')||menu.firstElementChild).focus();
  }
  for(const mode of ['minimal','standard','expanded']){
   const b=document.createElement('button');b.type='button';b.textContent=mode[0].toUpperCase()+mode.slice(1);
   b.dataset.mode=mode;b.setAttribute('role','menuitemradio');
   b.onclick=()=>{dockMode(mode);close(true)};menu.append(b);
  }
  chevron.addEventListener('click',toggle);
  menu.addEventListener('keydown',e=>{
   const buttons=[...menu.querySelectorAll('button')],i=buttons.indexOf(document.activeElement);
   if(['ArrowDown','ArrowUp','Home','End'].includes(e.key)){e.preventDefault();buttons[e.key==='Home'?0:e.key==='End'?buttons.length-1:(i+(e.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length].focus()}
   if(e.key==='Tab')close();
  });
  document.addEventListener('click',e=>{if(!menu.contains(e.target)&&e.target!==chevron)close()});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!menu.hidden){e.preventDefault();e.stopImmediatePropagation();close(true)}},true);
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();

// Vi Ear: the Commands card, the light, and the actions spoken commands ask of this page.
async function saveQuietClose(id,quiet){
 const chosen=new Set((await api('/api/settings')).quiet_close||[]);
 if(quiet)chosen.add(id);else chosen.delete(id);
 await api('/api/settings',{method:'POST',body:JSON.stringify({quiet_close:[...chosen]})});
}
function quietCloseCard(){
 const card=document.createElement('section');card.className='card quiet-close';
 card.innerHTML='<span class="eyebrow">ASSISTANT</span><h2>Close without confirmation</h2>'
  +'<p>Checked applications close as soon as you ask, by voice or by text. Every other one still asks first. Only applications Vi Bridge marks full control are listed.</p>'
  +'<p>By voice: "stop asking before closing Spotify" · "ne me demande plus pour fermer Spotify". To restore: "ask before closing Spotify" · "demande confirmation pour fermer Spotify".</p>'
  +'<div class="quiet-close-list"></div><button type="button" class="button secondary" data-load>Reload applications</button><p role="status"></p>';
 const list=card.querySelector('.quiet-close-list'),note=card.querySelector('[role="status"]');
 async function load(){
  try{
   const [settings,tools]=await Promise.all([api('/api/settings'),api('/api/tools')]);
   const apps=tools.applications.filter(a=>a.permission==='full_control');
   list.replaceChildren(...apps.map(a=>{
    const label=document.createElement('label'),box=document.createElement('input'),name=a.name||a.id;
    box.type='checkbox';box.checked=(settings.quiet_close||[]).includes(a.id);
    let queue=Promise.resolve();
    box.onchange=()=>{const quiet=box.checked;queue=(window.viQuietQueue||queue).then(async()=>{
     try{await saveQuietClose(a.id,quiet);note.textContent=quiet?name+' closes without confirmation.':'Vi asks before closing '+name+'.'}
     catch(e){box.checked=!quiet;note.textContent=e.message}
    });window.viQuietQueue=queue};
    label.append(box,document.createTextNode(' '+name));return label;
   }));
   note.textContent=apps.length?'':'No application found. Unlock the vault, start Vi Bridge, then reload.';
  }catch(e){note.textContent=e.message}
 }
 card.querySelector('[data-load]').onclick=load;load();
 return card;
}
function voiceCommandsCard(){
 const card=document.createElement('section');card.className='card ear-settings';
 card.innerHTML='<h2>Commands</h2><p>Type a shortcut, or say a wake word then a command. Every voice command works in English and in French.</p>'
  +'<details><summary>Typed shortcuts</summary><dl class="core-commands"></dl></details><div class="ear-builtin"></div>'
  +'<h3>My commands</h3><ul class="ear-custom" aria-label="My commands"></ul>'
  +'<div class="ear-row"><label class="field">When I say<input class="text-input" name="phrase" type="text" maxlength="60" autocomplete="off"></label>'
  +'<label class="field">Vi does<select name="target"></select></label><button type="button" class="button secondary" data-add>Add command</button></div>'
  +'<h3>Try a phrase</h3><div class="ear-row"><label class="field">Try a phrase<input class="text-input" name="try" type="text" maxlength="200" autocomplete="off"></label>'
  +'<button type="button" class="button secondary" data-try>Test phrase</button></div><p class="ear-try" role="status"></p><p class="ear-note" role="status"></p>';
 const listen=document.createElement('section');listen.className='card listening-settings';
 listen.innerHTML='<h2>Listening</h2><p>Click the Vi logo at the top left of the window or of the Vi widget to start or stop listening.</p><label class="check-row"><input type="checkbox" role="switch" name="listening" data-ear-switch> Listening</label>'
  +'<ul class="vi-badge-legend" aria-label="Dot on the Vi icon"></ul><label class="field">Wake words<input class="text-input" name="wake" type="text" autocomplete="off"></label>'
  +'<label class="field">Stop words<input class="text-input" name="stop" type="text" autocomplete="off"></label>'
  +'<label class="field">Seconds to answer "Anything else?"<input class="text-input" name="follow_up" type="number" min="1" max="10" step="1"></label>'
  +'<p>Separate words with commas. "stop" and "arrête" always end a voice chat.</p>'
  +'<button type="button" class="button secondary" data-save>Save voice settings</button><p class="listening-note" role="status"></p><p class="ear-heard"></p>';
 const field=name=>card.querySelector('[name="'+name+'"]')||listen.querySelector('[name="'+name+'"]'),note=card.querySelector('.ear-note'),custom=card.querySelector('.ear-custom');
 const listenNote=listen.querySelector('.listening-note');
 const buttons=[...card.querySelectorAll('button'),...listen.querySelectorAll('button')];
 let voice=null,targets=[];
 const element=(tag,text)=>{const node=document.createElement(tag);node.textContent=text;return node};
 listen.querySelector('.vi-badge-legend').append(...[['listening','Listening for commands: dot at the top right'],['standby','Waiting for the wake word: dot at the bottom left'],['off','Off: no dot']].map(([state,text])=>{
  const item=element('li','');item.dataset.ear=state;item.append(viBadge(),element('span',text));return item;
 }));
 const listening=field('listening');listening.checked=window.viEarState()!=='off';
 listening.onchange=async()=>{listening.disabled=true;await window.viEarToggle();listening.disabled=false};
 function show(){
  field('wake').value=voice.wake.join(', ');field('stop').value=voice.stop.join(', ');field('follow_up').value=voice.follow_up;
  custom.replaceChildren(...Object.entries(voice.shortcuts).map(([phrase,command])=>{
   const item=element('li',''),text=element('span',phrase+' → '+(targets.find(t=>t.value.toLowerCase()===command)?.label||command));
   const remove=element('button','Remove');remove.type='button';remove.className='button secondary';remove.setAttribute('aria-label','Remove '+phrase);
   remove.onclick=()=>{const shortcuts={...voice.shortcuts};delete shortcuts[phrase];store({...voice,shortcuts},'Command removed.')};
   item.append(text,remove);return item;
  }));
 }
 async function store(next,done,out=note){
  buttons.forEach(b=>b.disabled=true);
  try{
   const saved=await api('/api/settings',{method:'POST',body:JSON.stringify({vi_voice:next})});
   voice=saved.vi_voice;show();
   const ear=await api('/api/ear');
   out.textContent=ear.unknown_words.length?'Saved. Vosk does not know: '+ear.unknown_words.join(', ')+'.':done;
   return true;
  }catch(e){out.textContent=e.message;return false}finally{buttons.forEach(b=>b.disabled=false)}
 }
 const list=name=>field(name).value.split(',').map(x=>x.trim()).filter(Boolean);
 listen.querySelector('[data-save]').onclick=()=>store({...voice,wake:list('wake'),stop:list('stop'),follow_up:Number(field('follow_up').value)},'Voice settings saved.',listenNote);
 card.querySelector('[data-add]').onclick=async()=>{
  const phrase=field('phrase').value.trim(),command=field('target').value;
  if(!phrase||!command){note.textContent='Enter a phrase and choose what Vi does.';return}
  if(await store({...voice,shortcuts:{...voice.shortcuts,[phrase]:command}},'Command added.'))field('phrase').value='';
 };
 card.querySelector('[data-try]').onclick=async()=>{
  const out=card.querySelector('.ear-try');
  try{out.textContent='Vi would do: '+(await api('/api/voice/commands',{method:'POST',body:JSON.stringify({text:field('try').value})})).label}
  catch(e){out.textContent=e.message}
 };
 buttons.forEach(b=>b.disabled=true);
 Promise.all([api('/api/settings'),api('/api/voice/commands'),api('/api/ear')]).then(([settings,catalog,ear])=>{
  voice=settings.vi_voice;targets=catalog.targets;
  const groups=new Map();
  for(const row of catalog.commands){if(!groups.has(row.group))groups.set(row.group,[]);groups.get(row.group).push(row)}
  card.querySelector('.ear-builtin').replaceChildren(...[...groups].map(([name,rows])=>{
   const box=element('details',''),items=element('ul','');box.append(element('summary',name),items);
   for(const row of rows){
    const item=element('li',''),text=element('div','');
    text.append(element('strong',row.label),element('small','EN: '+row.en.join(' · ')),element('small','FR: '+row.fr.join(' · ')));
    item.append(text);items.append(item);
   }
   return box;
  }));
  const names=element('p','Writer folders, projects and documents, Assistant projects, campaigns and applications: say "open" or "ouvre" then the name.');
  card.querySelector('.ear-builtin').append(names);
  const options=new Map();
  for(const t of targets){
   if(!options.has(t.group)){const group=document.createElement('optgroup');group.label=t.group;options.set(t.group,group)}
   options.get(t.group).append(new Option(t.label,t.value));
  }
  field('target').replaceChildren(new Option('Choose an action',''),...options.values());
  if(ear.message)listen.querySelector('.ear-heard').textContent='Last: '+ear.message;
  show();buttons.forEach(b=>b.disabled=false);
 }).catch(e=>{note.textContent=listenNote.textContent=e.message});
 return [card,listen];
}
// A typed command: true when it was handled here, or what a custom phrase stands for.
async function viTypedCommand(text,model=state.model){
 if(!text||text.length>2000||text.startsWith('/'))return null;
 if(text.length>200)return await viCapture(text,model)?true:null;
 let found;
 try{found=await api('/api/voice/commands',{method:'POST',body:JSON.stringify({text})})}catch{return null}
 if(found.ui){
  // A failure is reported here: a command is never passed on to the model.
  try{await window.viPerform(found.ui,found.arg)}catch(e){toast(e.message)}
  return true;
 }
 if(found.say){toast(found.say);return true}
 const command=found.custom&&found.command!==text?found.command:null;
 return await viCapture(command||text,model)?true:command;
}
// The server decides: null means an ordinary message.
async function viCapture(text,model){
 let say,log;
 try{({say,log}=await api('/api/capture',{method:'POST',body:JSON.stringify({text,model})}))}catch{return false}
 for(const line of log||[])viFx.log(line);
 if(!say)return false;
 toast(say);return true;
}
(()=>{
 const labels={off:'Vi is not listening. Click to start listening.',standby:'Vi is waiting for the wake word. Click to stop listening.',listening:'Vi is listening to you. Click to stop listening.',busy:'Vi is working. Click to stop listening.'};
 const sleep=ms=>new Promise(ok=>setTimeout(ok,ms));
 const dotStates={off:'Not listening',standby:'Waiting for the wake word',listening:'Listening for commands',busy:'Listening for commands'};
 // The logo top left is the switch; it and the Vi icon carry the same dot.
 const brand=$('.brand');
 let current='off',chatting=false,starting=false,heard='';
 window.viIsStop=text=>['stop','arrete','stop stop'].includes(String(text).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z ]+/g,' ').trim());
 function show(data){
  current=labels[data.state]?data.state:'off';
  heard=data.message||'';
  // From the wake word until Vi Ear is back in standby, the music is lowered.
  window.viAudio?.hold('ear',current==='listening'||current==='busy');
  paint();
 }
 function paint(){
  const title=heard?labels[current]+'\n'+heard:labels[current],face=$('#ask-vi-panel .mini-vi');
  for(const logo of [brand,face]){
   if(!logo)continue;
   logo.dataset.ear=current;logo.setAttribute('aria-label',labels[current]);
   logo.title=logo===face?title+'\nDrag or use the arrow keys to resize.':title;
  }
  const icon=$('#vi-pocket [aria-label="Vi"]');
  if(icon){icon.dataset.ear=current;icon.setAttribute('aria-description',dotStates[current])}
  for(const box of document.querySelectorAll('[data-ear-switch]'))box.checked=current!=='off';
 }
 async function until(find){
  for(let i=0;i<60;i++){const found=find();if(found)return found;await sleep(50)}
  throw Error('That page is not ready.');
 }
 const route=name=>$('.nav-item[data-route="'+name+'"]')?.click();
 function expanded(button,open){if(button&&(button.getAttribute('aria-expanded')==='true')!==open)button.click()}
 // The Game Master page is driven through its own buttons, as a click would.
 async function game({op,id,stock}){
  document.querySelectorAll('dialog[open]').forEach(d=>d.close());
  route('game-master');
  const root=await until(()=>$('#gm-root')?.querySelector('.gm-home-head,[data-act]')&&$('#gm-root'));
  if(!root.querySelector('.gm-home-head'))(await until(()=>root.querySelector('[data-act="home"]'))).click();
  await until(()=>root.querySelector('.gm-home-head'));
  const unfold=selector=>{const box=root.querySelector(selector);if(box){box.open=true;box.scrollIntoView({block:'nearest'})}};
  if(op==='settings')unfold('[data-game-settings]');
  else if(op==='campaigns')unfold('[data-campaigns]');
  else if(op==='new')root.querySelector('[data-act="new"]').click();
  else if(op==='last'){const resume=root.querySelector('[data-act="resume"]');if(resume)resume.click();else toast('No campaign played yet.')}
  else{
   unfold('[data-settings-fold]');
   const button=[...root.querySelectorAll('[data-act="preset"],[data-act="use-setting"]')].find(b=>b.dataset.id===id);
   if(!button)toast('That game is hidden or no longer exists.');
   else if(op==='new-game')button.click();
   else{button.scrollIntoView({block:'center'});button.focus()}
  }
 }
 // Only a typed custom phrase arrives here; a spoken one is handled by the backend.
 async function quietClose({app,quiet}){
  const found=(await api('/api/tools')).applications.find(a=>[a.name,a.id].some(v=>String(v).toLowerCase()===app));
  if(!found){toast("I can't find "+app+' in Vi Bridge.');return}
  if(quiet&&!await confirmAction('Close without confirmation?','Vi will close '+(found.name||found.id)+' without asking.'))return;
  await saveQuietClose(found.id,quiet);
 }
 const setChat=async active=>{chatting=active;try{await api('/api/ear',{method:'POST',body:JSON.stringify({action:'chat',active})})}catch{}};
 const talking=()=>talkMode||!!window.viWidgetTalking?.();
 async function chat(text){
  starting=true;await setChat(true);
  try{
   if(state.route!=='assistant')await window.viWidgetChat(text);
   else if(!state.model)toast('Choose a model first.');
   else if(!text){if(!talkMode)await beginTalk()}
   else{
    talkMode=true;window.viAudio?.hold('assistant-talk',true);$('#talk-banner').hidden=false;$('#vi-talk').setAttribute('aria-pressed','true');
    $('#message-input').value=text;$('#composer').requestSubmit();
   }
  }finally{starting=false}
 }
 window.viPerform=async(ui,arg)=>{
  if(['page','folder','result','settings','briefing'].includes(ui))document.querySelectorAll('dialog[open]').forEach(d=>d.close());
  if(ui==='page')route(arg);
  else if(ui==='log')viFx.log(arg);
  else if(ui==='quicknote')expanded($('#vi-pocket [aria-label="Quick Note"]'),arg==='open');
  else if(ui==='music'){
   if(arg==='open'||arg==='close')expanded($('[data-mp="open"]'),arg==='open');else await window.viMusic.command(arg);
  }
  else if(ui==='planner')window.viPlanner.open(api,arg,()=>{});
  else if(ui==='loulou'){if(arg==='open')louOpen(()=>{});else await louWrite({op:arg,moment:louNow()})}
  else if(ui==='shortcut'){
   if(arg==='/search'&&state.route!=='writer'){route('writer');await until(()=>noteGuard?.root.isConnected&&noteGuard)}
   toast(await window.viCore.run(arg,'widget'));
  }
  else if(ui==='search')$('.shell-dock-right button[title^="Global search"]')?.click();
  else if(ui==='settings'){route('settings');(await until(()=>$('#settings-tab-'+arg))).click()}
  else if(ui==='briefing'){route('dashboard');(await until(()=>[...document.querySelectorAll('button')].find(b=>b.textContent==='Read briefing'))).click()}
  else if(ui==='folder'){route('writer');await (await until(()=>noteGuard?.root.isConnected&&noteGuard)).openFolder(arg)}
  else if(ui==='result')await window.viOpenResult(arg);
  else if(ui==='writer'){route('writer');await (await until(()=>noteGuard?.root.isConnected&&noteGuard)).openSection(arg)}
  else if(ui==='game')await game(arg);
  else if(ui==='quiet_close')await quietClose(arg);
  else if(ui==='chat')await chat(arg);
 };
 async function refresh(){try{show(await api('/api/ear'))}catch{show({state:'off'})}}
 // One switch at a time, so that two quick clicks end where they started.
 let switching=Promise.resolve();
 const toggle=()=>switching=switching.then(flip);
 async function flip(){
  try{
   const data=await api('/api/ear',{method:'POST',body:JSON.stringify({action:current==='off'?'start':'stop'})});
   show(data);if(data.state==='off'&&data.message)toast(data.message);
  }catch(e){toast(e.message);paint()}
 }
 // The widget logo is also the resize grip: a drag is not a click.
 function bindFace(face){
  if(face.dataset.earSwitchBound)return;
  face.dataset.earSwitchBound='true';
  let from=null;
  face.addEventListener('pointerdown',e=>{from=[e.clientX,e.clientY]});
  face.addEventListener('click',e=>{if(!from||Math.hypot(e.clientX-from[0],e.clientY-from[1])<5)toggle();from=null});
  face.addEventListener('keydown',e=>{if(e.key!=='Enter'&&e.key!==' ')return;e.preventDefault();if(!e.repeat)toggle()});
 }
 brand.onclick=toggle;window.viEarState=()=>current;window.viEarToggle=toggle;
 // Long poll: the server holds the request until something changes, so a covered window stays responsive.
 async function listen(){
  // The last command taken by this tab survives a reload, so a queued one still runs, once.
  let version=null,last=null;
  try{const saved=sessionStorage.getItem('vi.ear.last');if(saved!==null)last=Number(saved)}catch{}
  for(;;){
   let wait=0;const started=performance.now();
   try{
    const data=await api('/api/ear'+(version===null?'':'?since='+version));
    show(data);
    if(last===null||data.sequence<last){
     last=data.sequence;
     try{sessionStorage.setItem('vi.ear.last',last)}catch{}
    }
    for(const action of data.actions.filter(a=>a.seq>last)){
     last=action.seq;
     try{sessionStorage.setItem('vi.ear.last',last)}catch{}
     await built;
     window.viPerform(action.ui,action.arg).catch(e=>toast(e.message));
    }
    if(data.version===version&&performance.now()-started<500)wait=700;
    version=data.version;
   }catch{show({state:'off'});wait=2000}
   await sleep(wait);
  }
 }
 // While a voice chat runs, however it was started, Vi Ear stops listening for the wake word.
 setInterval(()=>{if(!starting&&talking()!==chatting)setChat(talking())},700);
 // A spoken capture is done by the model the open Vi widget shows.
 let told='';
 setInterval(()=>{
  const panel=document.querySelector('#ask-vi-panel'),model=panel&&!panel.hidden?panel.querySelector('.presence select')?.value||'':'';
  if(model===told)return;
  told=model;
  api('/api/ear',{method:'POST',body:JSON.stringify({action:'model',model})}).catch(()=>{told=null});
 },700);
 // The toolbar and the Vi widget are built after this script; they call this once ready.
 // Commands wait for them, or one queued during a reload would find nothing to act on.
 let ready;const built=new Promise(done=>{ready=done});
 window.viEarMount=()=>{
  if(document.querySelector('#vi-pocket'))ready();
  const face=document.querySelector('#ask-vi-panel .mini-vi');
  if(face)bindFace(face);
  paint();
 };
 window.viEarMount();
 show({state:'off'});listen();
})();
