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
async function loadSettings(){try{const s=await api("/api/settings");state.model=s.selected_model||"";state.modelToolPermissions=s.model_tool_permissions||{};const hidden=s.hidden_models||[],changed=hidden.join()!==(state.hiddenModels||[]).join();state.hiddenModels=hidden;state.greeting=s.greeting;sizeGreeting(s.greeting_size);showGreeting();updateModelSelects();if(changed)document.dispatchEvent(new Event("vi:models-shown"));state.viLocalModel=s.vi_local_model||'';window.viContext.sync(api,s).catch(()=>{});state.voicePrefs={auto_play:s.voice_preferences?.auto_play===true,speed:Number(s.voice_preferences?.speed||1),voices:s.voice_preferences?.voices||{}};$("#watcher-state").textContent=s.watcher_enabled?"Enabled":"Paused";$("#status-watcher").textContent=`Watcher · ${s.watcher_enabled?"Enabled":"Paused"}`;$("#watcher-dot").className="status-dot";if(s.watcher_enabled)startWatcherPolling();else stopWatcherPolling()}catch(e){state.greeting||='Welcome back, Flo';showGreeting();toast(e.message)}}
let viBackendOnline=null;
async function health(){try{const h=await api("/api/health");viBackendOnline=h.openwebui.status==="online";$("#status-overall").innerHTML=`<i class="status-dot ${h.openwebui.status==="online"?"online":"offline"}"></i> Open WebUI · ${h.openwebui.status==="online"?"Online":"Unavailable"}`}catch{viBackendOnline=false;$("#status-overall").innerHTML='<i class="status-dot offline"></i> Local services unavailable'}finally{if(!state.sending&&state.voiceMode==="idle"&&(!state.audio||state.audio.paused))setOrbState("idle")}}
async function refreshModels(show=true){try{const result=await api("/api/models");state.models=result.models||[];if(state.model&&!state.models.some(m=>m.id===state.model)){state.models.unshift({id:state.model,name:`${state.model} (currently selected)`})}updateModelSelects();if(show)toast(`Model list refreshed · ${result.models.length} model${result.models.length===1?"":"s"} available.`);return result.models}catch(e){if(show)toast(e.message);throw e}}
// Unchecked in Settings → Assistant: left out of the Assistant, Vi widget and Game Master lists only.
function shownModels(){return state.models.filter(m=>!(state.hiddenModels||[]).includes(m.id))}
function updateModelSelects(){if(state.models.length&&(state.hiddenModels||[]).includes(state.model))state.model=shownModels()[0]?.id||'';const shown=shownModels();for(const select of $$('select.composer-model, #assistant-model')){select.innerHTML=shown.length?shown.map(m=>`<option value="${escapeHtml(m.id)}">${escapeHtml(m.name)}</option>`).join(""):`<option value="">${select.id?'No models available':'No model available'}</option>`;select.value=state.model;select.disabled=!shown.length}modelVisibilityList();$("#status-model").textContent=`Assistant · ${state.models.find(m=>m.id===state.model)?.name||state.model||"No model selected"}`}
async function persistModel(select){state.model=select.value;for(const other of $$('select.composer-model, #assistant-model'))other.value=state.model;await api("/api/settings",{method:"POST",body:JSON.stringify({selected_model:state.model})});$("#status-model").textContent=`Assistant · ${state.models.find(m=>m.id===state.model)?.name||state.model||"No model selected"}`}
function pageHead(kicker,title,description,action=""){return `<div class="page-heading"><div><span class="eyebrow">${kicker}</span><h1>${title}</h1><p>${description}</p></div>${action}</div>`}
/* LouLou: local journal, opened from the dashboard widget. */
const louKinds={walk:'Walk',meal:'Meal',mood:'Mood',weight:'Weight',vet:'Vet reminder'};
const louMoods=['Very low','Low','Okay','Good','Great'];
// A scene without the dice and choice lines the narrator sometimes adds after it.
function readableScene(text){
  return String(text || '').split(/(?:^|<start_of_image>)\s*(?:turns played\s*:|dice roll\s*:|\d+\s+credits awarded|1[.)]\s+)/im)[0]
    .replace(/<(?:start|end)_of_image>/gi,' ').trim().replace(/\}+$/,'');
}
function louNow(){const d=new Date();return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16)}
function louShift(day,offset){const d=new Date(day+'T12:00');d.setDate(d.getDate()+offset);return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,10)}
function louDuration(seconds){const n=Math.max(0,Math.floor(seconds));return Math.floor(n/60)+'m '+String(n%60).padStart(2,'0')+'s'}
function louRead(day=louNow().slice(0,10),signal){return api('/api/loulou?day='+encodeURIComponent(day),{signal})}
function louWrite(data){return api('/api/loulou',{method:'POST',body:JSON.stringify(data)})}
function louSummary(data){const due=data.reminders.filter(e=>e.moment<=louNow()).length;return (data.active?'Walk in progress · ':'')+data.walks+(data.walks===1?' walk · ':' walks · ')+Math.round((data.totals.walk||0)/60)+' min · '+(data.totals.meal||0)+' g'+(due?' · '+due+' due':data.reminders.length?' · Next vet '+data.reminders[0].moment.slice(5,10):'')}
function louEntryValue(e){return e.kind==='walk'?louDuration(e.value):e.kind==='meal'?e.value+' g':e.kind==='weight'?e.value+' kg':e.kind==='mood'?louMoods[e.value-1]:e.done?'Done':'Reminder'}
function louOpen(onClose,add){
 const dialog=document.createElement('dialog');dialog.className='lou-dialog';dialog.dataset.space='loulou';dialog.setAttribute('aria-labelledby','lou-title');
 dialog.innerHTML='<header class="lou-header"><div><span class="eyebrow">PERSONAL DASHBOARD</span><h2 id="lou-title">LouLou Tracker</h2></div><div class="lou-actions"><a class="button secondary" href="/api/loulou/export.csv" download>Export CSV</a><button type="button" class="button secondary" data-lou-close aria-label="Close LouLou Tracker">'+iconSvg('x')+'</button></div></header><div class="lou-content"><p role="status">Loading…</p></div>';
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
  host.innerHTML='<div class="lou-toolbar"><div class="lou-tabs" role="group" aria-label="Journal view">'+['today','week','health'].map(v=>'<button type="button" class="button secondary" data-lou="view:'+v+'" aria-pressed="'+(view===v)+'">'+v[0].toUpperCase()+v.slice(1)+'</button>').join('')+'</div><div class="lou-actions">'+btn('‹','prev')+'<input type="date" aria-label="Journal date" value="'+selected+'">'+btn('›','next')+'</div></div><div class="lou-metrics"><article><small>Walks</small><strong>'+data.walks+'</strong><small>'+louDuration(data.totals.walk||0)+'</small></article><article><small>Food</small><strong>'+(data.totals.meal||0)+' <span>g</span></strong><small>Daily total</small></article><article><small>Mood</small><strong>'+esc(louMoods[(data.totals.mood||0)-1]||'—')+'</strong><small data-lou-due class="'+(due?'lou-due':'')+'">'+due+' due reminders</small></article></div><div class="lou-walk"><div><strong>'+(data.active?'Walk in progress':'Walk timer')+'</strong><p data-lou-timer>'+(data.active?louDuration(Date.now()/1000-data.active.started):'Ready when you are.')+'</p></div>'+btn(data.active?'End walk':'Start walk',data.active?'end':'start','primary')+'</div><div class="lou-actions lou-quick">'+btn('+ 15 min walk','quickwalk:15')+btn('+ 30 min walk','quickwalk:30')+btn('+ Meal','add:meal')+btn('+ Mood','add:mood')+btn('+ Weight','add:weight')+btn('+ Vet reminder','add:vet')+'</div><div class="lou-error" role="alert"></div>'+editor()+(view==='week'?'<div class="lou-charts">'+graph()+'</div>':'')+(health?'<div class="lou-health"><section><h3>Weight history</h3>'+weights()+'</section><section><h3>Open reminders</h3>'+list(data.reminders,'No open reminders.')+'</section></div>':'')+'<h3>'+(health?'Health journal':today?'Daily journal':'Seven-day journal')+'</h3>'+list(entries.filter(e=>!health||e.kind==='weight'||e.kind==='vet'),'No entries for this period.')+(data.truncated?'<p>Showing the latest 2,000 entries. Export CSV for the full journal.</p>':'');
  if(edit)host.querySelector('.lou-editor input, .lou-editor select')?.focus();
 }
 async function load(){
  request?.abort();const job=request=new AbortController();
  try{const result=await louRead(selected,job.signal);if(!job.signal.aborted&&dialog.open){data=result;if(add){edit=newEntry(add);add=null}draw()}}
  catch(e){if(!job.signal.aborted&&dialog.open){host.innerHTML='<p role="alert">'+esc(e.message)+'</p>'+btn('Retry','retry')}}
 }
 const newEntry=kind=>kind==='mood'?data.entries.find(x=>x.kind==='mood'&&x.moment.startsWith(selected))||{kind,value:3}:{kind};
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
  if(action==='quickwalk')return mutate({op:'save',kind:'walk',moment:selected+louNow().slice(10),value:Number(arg)*60});
  if(action==='add'){edit=newEntry(arg);return draw()}
  if(action==='edit'){edit=[...data.entries,...data.reminders,...data.weights].find(x=>x.id===arg);return draw()}
  if(action==='done')return mutate({op:'done',id:arg});
  if(action==='delete'&&window.confirm('Delete this LouLou entry?'))return mutate({op:'delete',id:arg});
 });
 load();
}

// The Dashboard and the Assistant show one message bar each, never together: same controls, same ids, same code.
const composerInput=()=>$('#message-input,#dashboard-message');
const composerParts={
 get start(){return `<div class="composer-start"><input type="file" id="vi-file" hidden multiple accept=".txt,.md,.csv,.log,.json,.srt"><button type="button" class="button secondary" id="vi-add" title="Add files or emoji" aria-label="Add" aria-haspopup="menu" aria-expanded="false" popovertarget="vi-add-menu"><svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg></button><div id="vi-add-menu" class="composer-add" popover="auto" role="menu" aria-label="Add"><button type="button" role="menuitem" id="vi-attach" autofocus title="Add text files · TXT, MD, CSV, LOG, JSON, SRT" aria-label="Attach text files">${line27("clip")}<span>Attach text files</span></button><button type="button" role="menuitem" id="vi-emoji" aria-label="Emoji" aria-controls="emoji-picker" aria-expanded="false"><svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><circle cx="12" cy="12" r="9.5"/><path d="M8 14q4 5 8 0M9 9v.5M15 9v.5"/></svg><span>Emoji</span></button></div></div>`},
 model:(id,label='Model')=>`<select class="composer-model"${id?` id="${id}"`:''} aria-label="${label}" title="Model" disabled><option value="">${id?'No models available':'No model available'}</option></select>`,
 get actions(){return `<div class="composer-actions"><button type="button" class="button secondary" id="vi-web" aria-label="Web search" aria-pressed="false" title="Search the web for the next message"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><circle cx="12" cy="12" r="10"/><ellipse cx="12" cy="12" rx="4" ry="10"/><path d="M2 12h20"/></svg><span>Web</span></button><button type="button" class="button secondary" id="vi-engine-menu" aria-label="Choose search engine" title="Choose search engine">${iconSvg("down")}</button><button class="button secondary" id="voice-record" type="button" aria-label="Record a voice message" title="Hold to record or click for hands-free recording">${line27("mic")}</button><button id="vi-talk" type="button" class="button" title="Voice chat · review each turn" aria-label="Voice chat" aria-pressed="false">${line27("talk")}</button><button class="button primary" id="send-button" aria-label="Send" title="Send · Enter" type="submit">Send</button></div>`},
 panels:`<div id="emoji-picker" popover="auto" role="dialog" aria-label="Choose an emoji"><nav aria-label="Emoji categories"></nav><div class="emoji-grid"></div></div><section id="voice-panel" class="voice-panel" hidden aria-live="polite"><div class="voice-meter"><canvas id="voice-waveform" width="600" height="72" aria-label="Live audio waveform"></canvas><span id="voice-duration">00:00</span><span id="voice-state">Ready</span></div><audio id="voice-preview" controls hidden></audio><div class="inline-actions"><button class="button secondary" id="voice-stop" type="button">Stop recording</button><button class="button secondary" id="voice-cancel" type="button">Cancel</button><button class="button secondary" id="voice-transcribe" type="button" hidden>Transcribe</button><button class="button primary" id="voice-send" type="button" hidden>Transcribe & Send</button></div><label class="field" id="voice-transcript-wrap" hidden><span>Transcription · edit before sending</span><textarea id="voice-transcript" rows="3"></textarea></label></section>`
};
function assistant(){return `${pageHead("LOCAL MODEL WORKSPACE","Assistant","Your conversations stay in the local Vi Studio database.")}<div class="assistant-layout" id="assistant-layout"><section class="card chat-panel"><div class="chat-column"><div class="chat-head"><div class="vi-title"><span class="eyebrow">ACTIVE CONVERSATION</span><div id="chat-title" class="muted">${escapeHtml(state.chat?.title||"New chat")}</div></div><div class="vi-chat-actions"><button class="button secondary widget-icon" id="resume-vi-widget" type="button" title="Resume in Vi Widget" aria-label="Resume in Vi Widget">${widgetActionIcon("resume")}</button><button class="button secondary" id="new-chat" type="button" title="New chat" aria-label="New chat">${iconSvg('chatAdd')}</button><button class="button secondary" id="new-project" type="button" title="New project" aria-label="New project">${iconSvg('projectAdd')}</button></div></div><div id="chat-messages" class="chat-messages" aria-live="polite"></div><div id="vi-access" hidden role="status"><span></span><button type="button" class="button secondary">Unlock vault</button></div><div id="vi-followup" hidden><span>Follow-up · Include the last search and Vi’s question</span><button type="button">New topic</button></div><div id="talk-banner" hidden><span>Voice chat · Stop recording to review each turn</span><button type="button" id="talk-unmute" hidden>Unmute</button><button type="button" id="talk-focus" title="Only Vi and the voice · Escape to come back">Focus mode</button><button type="button" id="talk-exit">End voice chat</button></div><form id="composer" class="composer dashboard-compose"><label class="sr-only" for="message-input">Message</label><textarea rows="1" id="message-input" maxlength="100000" placeholder="Write a message…" required></textarea>${composerParts.start}${composerParts.model('assistant-model','Select a model')}<button id="model-refresh" class="button secondary" type="button" title="Refresh model list" aria-label="Refresh model list">${iconSvg("refresh")}</button>${composerParts.actions}</form>${composerParts.panels}</div></section><aside class="card history" id="vi-history-panel"><div class="history-head"><h2><button type="button" id="vi-fold" title="Collapse chat history" aria-label="Collapse chat history">History</button></h2></div><div class="history-tabs" role="group" aria-label="History view"><button type="button" data-history-tab="chats" title="Chats" aria-label="Chats">${iconSvg('chat')}</button><button type="button" data-history-tab="projects" title="Projects" aria-label="Projects">${iconSvg('folder')}</button></div><div id="history-project-name"><span></span><button type="button" title="Project settings" aria-label="Project settings">${projectGear()}</button></div><label class="sr-only" for="history-search">Search conversations</label><div class="finder27">${line27("search")}<input id="history-search" class="text-input history-search" type="search" placeholder="Search conversations…" value="${escapeHtml(state.search)}"></div><div id="row-options" popover="auto"><button data-pin>Pin conversation</button><button data-rename>Rename…</button><button data-move>Move to project…</button><button data-export title="Export conversation" aria-label="Export conversation">${iconSvg("export")}</button><button data-remove title="Delete conversation" aria-label="Delete conversation">${iconSvg("clear")}</button></div><div id="history-list" class="history-list"></div></aside></div>`}
function modelVisibilityList(){
 const host=$('#model-visibility-list');if(!host)return;
 if(!state.models.length){host.textContent='No models loaded. Check the Open WebUI connection.';foldValue(host,'');return}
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
 foldValue(host,counted(host.querySelectorAll('input:checked').length,'model')+' shown');
}
function behaviourCard(){
 const card=document.createElement('details');card.className='card behaviour-settings';
 const fields=[['personality','Personality',4],['assistant','In Assistant',4],['widget','In Vi Widget',4]];
 card.innerHTML='<summary>Vi behaviour</summary><p>How Vi talks. Personality applies everywhere; the two other texts set the style of each place. An empty field brings the built-in text back.</p>'+fields.map(([key,label,rows])=>'<label class="field">'+label+'<textarea name="'+key+'" rows="'+rows+'" maxlength="1500" disabled></textarea></label>').join('')+'<div class="inline-actions"><button type="button" class="button primary" name="save" disabled>Save</button><button type="button" class="button secondary" name="defaults" disabled>Reset to defaults</button></div><p>Safety rules are always applied and cannot be edited.</p>';
 const boxes=[...card.querySelectorAll('textarea')],[save,defaults]=card.querySelectorAll('button');
 const busy=on=>[...boxes,save,defaults].forEach(n=>n.disabled=on);
 const show=saved=>{boxes.forEach(box=>box.value=saved.vi_behaviour[box.name]);busy(false)};
 const send=async(texts,done)=>{
  busy(true);
  try{show(await api('/api/settings',{method:'POST',body:JSON.stringify({vi_behaviour:texts})}));toast(done)}
  catch(e){busy(false);toast(e.message)}
 };
 save.onclick=()=>send(Object.fromEntries(boxes.map(box=>[box.name,box.value])),'Vi behaviour saved.');
 defaults.onclick=async()=>{if(await confirmAction('Reset Vi behaviour?','Your own texts are replaced by the built-in ones.'))send(Object.fromEntries(boxes.map(box=>[box.name,''])),'Vi behaviour reset.')};
 api('/api/settings').then(show).catch(e=>toast(e.message));
 boxes[0].closest('label').after(filesBlock('behaviour'));
 return card;
}
// Text files read together with the box above them.
function filesBlock(section){
 const block=document.createElement('div');
 block.innerHTML='<label class="field">Add text files (.txt or .md), read with the text above<input type="file" accept=".txt,.md" multiple></label><ul class="vi-files"></ul>';
 const input=block.querySelector('input'),list=block.querySelector('ul');
 const send=async body=>{
  input.disabled=true;
  try{show(await api('/api/settings',{method:'POST',body:JSON.stringify({vi_files:{section,...body}})}))}catch(e){toast(e.message)}
  input.disabled=false;
 };
 const show=saved=>list.replaceChildren(...saved.vi_files[section].map(file=>{
  const item=document.createElement('li'),name=document.createElement('span'),remove=document.createElement('button');
  name.textContent=file.name;remove.type='button';remove.className='button secondary';remove.innerHTML=iconSvg('clear');
  remove.title='Remove '+file.name;remove.setAttribute('aria-label',remove.title);remove.onclick=()=>send({remove:file.name});
  item.append(name,remove);return item;
 }));
 input.onchange=async()=>{for(const file of input.files)await send({name:file.name,text:await file.text()});input.value=''};
 api('/api/settings').then(show).catch(e=>toast(e.message));
 return block;
}
// One box for what cloud models may know: personal information and everything Vi reads in Vi Studio.
function personalCard(){
 const card=document.createElement('details');card.className='card personal-settings';
 card.innerHTML='<summary>Personal information</summary><p>What Vi should know about you. Stored on this computer. Models that run here always receive it.</p><label class="field">About you<textarea name="text" rows="8" maxlength="2000" placeholder="Your name, where you live, your work, what you like…" disabled></textarea></label><div class="inline-actions"><button type="button" class="button primary" disabled>Save</button></div><label class="check-row"><input type="checkbox" name="cloud" disabled> Share with cloud models such as Claude: my personal information and everything Vi reads</label><p role="status"></p><p>Unticked, cloud models also lose the earlier exchanges where Vi used any of it.</p>';
 const text=card.querySelector('textarea'),cloud=card.querySelector('input'),save=card.querySelector('button'),status=card.querySelector('[role=status]');
 const busy=on=>[text,cloud,save].forEach(n=>n.disabled=on);
 const show=saved=>{
  cloud.checked=saved.personal_info.cloud;
  foldValue(card,cloud.checked?'Shared with cloud':'Not shared with cloud');
  status.textContent=cloud.checked?'Cloud models receive your personal information and everything Vi reads.':'Cloud models receive nothing about you or your work, except projects you chose to share.';
  busy(false);
 };
 const send=async(body,done)=>{
  const before=cloud.checked;busy(true);
  try{show(await api('/api/settings',{method:'POST',body:JSON.stringify(body)}));toast(done)}
  catch(e){cloud.checked=before;busy(false);toast(e.message)}
 };
 save.onclick=()=>send({personal_info:{text:text.value}},'Personal information saved.');
 cloud.onchange=()=>send({personal_info:{cloud:cloud.checked}},'Cloud sharing saved.');
 api('/api/settings').then(saved=>{text.value=saved.personal_info.text;show(saved)}).catch(e=>toast(e.message));
 text.closest('label').after(filesBlock('personal'));
 return card;
}
function greetingsCard(entry=false){
 const field=entry?'entry_greetings':'greetings',id=entry?'entry-greeting-list':'greeting-list';
 const title=entry?'Unlock screen messages':'Greeting messages',place=entry?'unlock screen':'Dashboard';
 const card=document.createElement('details');card.className='card message-settings '+(entry?'entry-greeting-settings':'greeting-settings');
 card.innerHTML='<summary>'+title+'</summary><p>One message per line, up to 100 messages of 80 characters. The '+place+' shows one of them and picks another each time Vi Studio restarts.</p><label for="'+id+'">Messages</label><textarea id="'+id+'" rows="'+(entry?5:12)+'" disabled></textarea><div class="inline-actions"><button type="button" class="button primary" name="save" disabled>Save messages</button><button type="button" class="button secondary" name="defaults" disabled>Restore defaults</button></div>'+(entry?'':'<label for="greeting-size">Text size <output for="greeting-size">100%</output></label><input id="greeting-size" type="range" min="50" max="250" step="5" disabled><p class="greeting-preview" aria-hidden="true"></p>');
 const list=card.querySelector('textarea'),[save,defaults]=card.querySelectorAll('button');
 const size=card.querySelector('input[type=range]'),percent=card.querySelector('output');
 let savedSize=100;
 const resize=value=>{size.value=value;percent.textContent=value+'%';sizeGreeting(value)};
 const busy=on=>[list,save,defaults].forEach(n=>n.disabled=on);
 const show=saved=>{
  list.value=saved[field].join('\n');busy(false);
  foldValue(card,counted(saved[field].length,'message'));
  if(entry)return;
  state.greeting=saved.greeting;
  savedSize=saved.greeting_size;resize(savedSize);size.disabled=false;
  card.querySelector('.greeting-preview').textContent=saved.greeting;
 };
 if(size)size.oninput=()=>resize(Number(size.value));
 if(size)size.onchange=async()=>{
  try{savedSize=(await api('/api/settings',{method:'POST',body:JSON.stringify({greeting_size:Number(size.value)})})).greeting_size}
  catch(e){resize(savedSize);toast(e.message)}
 };
 const send=async greetings=>{
  busy(true);
  try{show(await api('/api/settings',{method:'POST',body:JSON.stringify({[field]:greetings})}));toast(title+' saved.')}
  catch(e){busy(false);toast(e.message)}
 };
 save.onclick=()=>send(list.value.split('\n').filter(line=>line.trim()));
 defaults.onclick=async()=>{if(await confirmAction('Restore the default messages?','Your own list of messages is replaced.'))send([])};
 api('/api/settings').then(show).catch(e=>toast(e.message));
 return card;
}
function sessionStartCard(){
 const card=document.createElement('section');card.className='card session-start';
 card.innerHTML='<h2>When Vi Studio opens</h2><label class="check-row"><input type="checkbox" name="briefing" disabled> Read the Daily Briefing aloud</label><p>The briefing uses the sources chosen in its Dashboard widget.</p>';
 const boxes=[...card.querySelectorAll('input')];
 const show=saved=>{boxes.forEach(b=>{b.checked=saved[b.name];b.disabled=false});foldValue(card,saved.briefing?'Reads the briefing':'Briefing off')};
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
 const show=saved=>{boxes.forEach(b=>{b.checked=saved[b.name];b.disabled=false});foldValue(card,saved.enabled?'On':'Off')};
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
 api('/api/settings').then(s=>{line.textContent=s.last_backup?'Last backup: '+s.last_backup:'No daily backup yet.';foldValue(card,s.last_backup?'Last backup: '+String(s.last_backup).slice(0,10):'No backup yet')}).catch(e=>{line.textContent=e.message});
 return card;
}
// The spreadsheet and folder of Quest Log; the IGDB keys for covers go to the credential store.
function gamesCard(){
 const card=document.createElement('section');card.className='card games-card';
 card.innerHTML='<h2>Games</h2><p>The spreadsheet of your collection and the folder holding its covers. Both stay where they are.</p><p>The covers folder is your Mes Jeux app folder, the one holding “jaquettes” and “categories.json”, not the folder where games are installed.</p><form novalidate><label class="field">Excel file<input class="text-input" name="file" autocomplete="off" placeholder="/path/to/GAMES.xlsx"></label><label class="field">Covers folder<input class="text-input" name="folder" autocomplete="off" placeholder="/path/to/mes-jeux"></label><label class="field">IGDB client ID<input class="text-input" name="ident" autocomplete="off" placeholder="Optional"></label><label class="field">IGDB client secret<input class="text-input" name="secret" type="password" autocomplete="off" placeholder="Optional"></label><p>With IGDB keys, more covers are found. They are saved in your credential store.</p><button class="button primary">Save games settings</button> <button class="button secondary" type="button">Remove IGDB keys</button><p role="status"></p></form>';
 const form=card.querySelector('form'),[save,remove]=form.querySelectorAll('button'),status=form.querySelector('[role=status]'),fields=form.elements;
 const chosen=file=>foldValue(card,file?'Spreadsheet chosen':'Not set up');
 api('/api/settings').then(s=>{chosen(s.games_file);fields.file.value||=s.games_file||'';fields.folder.value||=s.games_folder||''}).catch(e=>{status.textContent=e.message});
 form.onsubmit=async e=>{
  e.preventDefault();
  const [file,folder,ident,secret]=['file','folder','ident','secret'].map(name=>fields[name].value.trim());
  if(!ident!==!secret){status.textContent='Enter both the IGDB client ID and the client secret.';return}
  save.disabled=true;status.textContent='Saving…';
  try{
   const {games}=await api('/api/games',{method:'POST',body:JSON.stringify({op:'paths',file,folder})});
   if(ident){await api('/api/credentials/igdb',{method:'POST',body:JSON.stringify({secret:ident+':'+secret})});fields.ident.value=fields.secret.value=''}
   chosen(file);status.textContent='Saved. '+games.length+(games.length===1?' game':' games')+' found.';
  }catch(x){status.textContent=x.message}finally{save.disabled=false}
 };
 remove.onclick=async()=>{
  if(!await confirmAction('Remove IGDB keys?','Remove them from the selected credential store?'))return;
  try{await api('/api/credentials/igdb',{method:'DELETE'});status.textContent='IGDB keys removed.'}catch(e){status.textContent=e.message}
 };
 return card;
}
// The Culture Corn keys: the page only learns whether each one is saved, never its value.
function cultureCard(){
 const card=document.createElement('section');card.className='card culture-card';
 card.innerHTML='<h2>Culture Corn</h2><p>Films are looked up on OMDb, which needs a free key from omdbapi.com. American comics can also be looked up on Comic Vine with a free key. Series, books, manga and music need no key.</p><form novalidate><label class="field">OMDb key<input class="text-input" name="omdb" type="password" autocomplete="off" placeholder="Optional"></label><label class="field">Comic Vine key<input class="text-input" name="comicvine" type="password" autocomplete="off" placeholder="Optional"></label><button class="button primary">Save keys</button> <button class="button secondary" type="button">Remove keys</button> <a class="button secondary" href="/api/culture/export.csv" download>Export to CSV</a><p role="status">Checking…</p></form>';
 const form=card.querySelector('form'),[save,remove]=form.querySelectorAll('button'),status=form.querySelector('[role=status]'),fields=form.elements;
 const saved=keys=>(keys.omdb?'OMDb key saved.':'No OMDb key.')+' '+(keys.comicvine?'Comic Vine key saved.':'No Comic Vine key.');
 const count=keys=>{const n=[keys.omdb,keys.comicvine].filter(Boolean).length;foldValue(card,n?counted(n,'key')+' saved':'No keys')};
 const recount=()=>api('/api/culture').then(s=>count(s.keys)).catch(()=>foldValue(card,''));
 api('/api/culture').then(s=>{status.textContent=saved(s.keys);count(s.keys)}).catch(e=>{status.textContent=e.message});
 form.onsubmit=async e=>{
  e.preventDefault();
  const sent=[['omdb','/api/credentials/omdb'],['comicvine','/api/credentials/comicvine']].filter(([name])=>fields[name].value.trim());
  if(!sent.length){status.textContent='Enter a key first.';return}
  save.disabled=true;status.textContent='Saving…';
  try{
   for(const [name,path] of sent){
    await api(path,{method:'POST',body:JSON.stringify({secret:fields[name].value.trim()})});
    fields[name].value='';
   }
   status.textContent='Saved.';
  }catch(x){status.textContent=x.message}finally{save.disabled=false;recount()}
 };
 remove.onclick=async()=>{
  if(!await confirmAction('Remove keys?','Remove the OMDb and Comic Vine keys from the selected credential store?'))return;
  remove.disabled=true;status.textContent='Removing…';
  try{
   for(const path of ['/api/credentials/omdb','/api/credentials/comicvine'])await api(path,{method:'DELETE'});
   status.textContent='Keys removed.';
  }catch(x){status.textContent=x.message}finally{remove.disabled=false;recount()}
 };
 return card;
}
// Where a Weather tile without a location sends to: its card in the Widget library, ready to type in.
function openWeatherSettings(){
 try{sessionStorage.setItem('vi-settings-tab','0')}catch{}
 $('.nav-item[data-route="settings"]').click();
 const field=$('[data-config-widget="weather"] input[name="name"]');
 for(let fold=field.closest('details');fold;fold=fold.parentElement.closest('details'))fold.open=true;
 field.focus();
}
// Where the Quest Log tile and its page send to: the Games card, ready to type in.
function openGamesSettings(){
 try{sessionStorage.setItem('vi-settings-tab','3')}catch{}
 $('.nav-item[data-route="settings"]').click();
 const card=$('.games-card');
 card.closest('details').open=true;card.querySelector('input').focus();
}
// Where a Culture Corn tile or page sends to: the Culture Corn card, ready to type in.
function openCultureSettings(){
 try{sessionStorage.setItem('vi-settings-tab','3')}catch{}
 $('.nav-item[data-route="settings"]').click();
 const card=$('.culture-card');
 card.closest('details').open=true;card.querySelector('input').focus();
}
// Every Settings card is a closed <details>; its heading becomes the line that opens it.
function foldCard(card){
 if(card.matches('details')){card.classList.add('settings-fold');return card}
 const fold=document.createElement('details'),summary=document.createElement('summary');
 fold.className='card settings-fold';summary.append(card.querySelector('h2'));
 card.replaceWith(fold);card.classList.add('fold-body');fold.append(summary,card);
 return fold;
}
// A few words on a folded card. Only words written here, choices from a fixed list, counts and a date:
// never what a field holds, a key, an address or a personal text.
// The stylesheet draws them, so the line's text and name stay the card's title; they describe it.
function foldValue(node,text){
 const summary=node?.closest('details.settings-fold')?.querySelector(':scope>summary');
 if(!summary)return;
 summary.dataset.value=text;summary.setAttribute('aria-description',text);
}
const counted=(n,word)=>n+' '+word+(n===1?'':'s');
const APPEARANCE=[['motion','Reduce animations','Stops movement, Vi\'s orbits included.'],['solid','Solid panels','Panels without transparency.'],['pictures','Show Game Master pictures','Shows your pictures in Game Master.']];
function appearanceCard(){
 const card=document.createElement('section');card.className='card appearance-card';
 card.innerHTML='<h2>Appearance</h2>'+APPEARANCE.map(([key,label,help])=>'<label class="check-row"><input type="checkbox" role="switch" name="'+key+'" aria-labelledby="look-'+key+'" aria-describedby="look-'+key+'-help"> <span id="look-'+key+'">'+label+'</span></label><small id="look-'+key+'-help">'+help+'</small>').join('')+'<p class="appearance-system" hidden>Your system already reduces animations.</p>';
 for(const box of card.querySelectorAll('input'))box.onchange=()=>window.viAppearance.set({[box.name]:box.checked});
 // The same function every time, so it is only registered once.
 document.addEventListener('vi:appearance',showAppearance);
 return card;
}
function showAppearance(){
 const card=$('.appearance-card');if(!card)return;
 const look=window.viAppearance.get();
 for(const box of card.querySelectorAll('input'))box.checked=look[box.name];
 card.querySelector('.appearance-system').hidden=!matchMedia('(prefers-reduced-motion: reduce)').matches;
 const changes=[look.motion,look.solid,!look.pictures].filter(Boolean).length;
 foldValue(card,changes?counted(changes,'change'):'Default look');
}
function foldPanel(panel){
 const grid=document.createElement('div');grid.className='grid settings-grid';
 const columns=[0,1].map(()=>{const column=document.createElement('div');column.className='settings-column';return column});
 const folds=[...panel.querySelectorAll('.card')].filter(card=>!card.parentElement.closest('.card')).map(foldCard);
 // Down the first column, then the second: neighbours in the list stay stacked.
 folds.forEach((fold,i)=>columns[i<Math.ceil(folds.length/2)?0:1].append(fold));
 grid.append(...columns);panel.replaceChildren(grid);
}
function organizeSettingsTabs(){
 const view=$('#view'), groups=[...view.querySelectorAll('.settings-group')];
 if(!groups.length)return;
 const cards=groups.flatMap(g=>[...g.querySelector('.settings-grid').children]);
 const names=['Appearance','Assistant','Connections','Workplace and data','Vi Core'];
 const headings=[[],['Models shown','Web search','Kokoro playback','Vi tools'],['Model connection','Claude API','Local services','Vi Watcher'],['Game Master','Watcher panel','Conversation history','Project context']];
 const assigned=new Map();
 for(const card of cards){
  const title=card.querySelector('h2')?.textContent.trim();
  const index=headings.findIndex(list=>list.includes(title));
  assigned.set(card,index<0?3:index);
 }
 const shell=document.createElement('div');shell.className='settings-tabs';
 const nav=document.createElement('div');nav.className='settings-tablist';nav.setAttribute('role','tablist');nav.setAttribute('aria-label','Settings');nav.setAttribute('aria-orientation','vertical');
 const side=document.createElement('div'),body=document.createElement('div');side.className='settings-side';body.className='settings-panels';
 side.innerHTML='<input type="search" class="text-input settings-search" aria-label="Search settings" placeholder="Search settings" autocomplete="off" spellcheck="false">';
 side.append(nav);shell.append(side,body);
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
   const [commands,listening]=voiceCommandsCard();panel.prepend(sessionStartCard(),listening,writerKeysCard());panel.append(commands,greetingsCard(true));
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
   panel.append(appearanceCard());
   const library=document.createElement('details');library.className='card builder-config';
   library.innerHTML='<summary>Widget library</summary><div class="grid">'+dashboardModules.map(m=>`<article class="card"><h3>${escapeHtml(m.title)}</h3><details class="builder-config"><summary>Configure widget</summary><div data-config-widget="${m.id}"></div></details></article>`).join('')+'</div>';
   panel.append(library);
  }else{
   const grid=document.createElement('div');grid.className='grid settings-grid';
   for(const [card,index] of assigned)if(index===i)grid.append(card);
   panel.append(grid);
  }
  if(i===1)panel.append(behaviourCard(),personalCard(),greetingsCard());
  if(i===3)panel.append(remindersCard(),backupCard(),gamesCard(),cultureCard());
  tabs.push(tab);panels.push(panel);nav.append(tab);body.append(panel);
 });
 let current=0,find=null;
 function select(i,focus=false){
  find?.clear();current=i;
  tabs.forEach((tab,j)=>{tab.setAttribute('aria-selected',String(j===i));tab.tabIndex=j===i?0:-1;panels[j].hidden=j!==i});
  try{sessionStorage.setItem('vi-settings-tab',String(i))}catch{}
  if(focus)tabs[i].focus();
 }
 tabs.forEach((tab,i)=>{
  tab.addEventListener('click',()=>select(i));
  tab.addEventListener('keydown',e=>{
   const next=({ArrowDown:(i+1)%tabs.length,ArrowUp:(i+tabs.length-1)%tabs.length,Home:0,End:tabs.length-1})[e.key];
   if(next!==undefined){e.preventDefault();select(next,true)}
  });
 });
 panels.forEach(foldPanel);
 groups[0].before(shell);groups.forEach(g=>g.remove());
 let initial=0;try{const saved=Number(sessionStorage.getItem('vi-settings-tab'));if(Number.isInteger(saved)&&saved>=0&&saved<tabs.length)initial=saved}catch{}
 find=settingsSearch(side.querySelector('input'),body,names,panels,()=>select(current));
 select(initial);modelVisibilityList();showAppearance();
 foldValue($('.writer-keys'),focusKey()?'Shortcut set':'No shortcut');
 foldValue($('[data-config-widget]'),counted(dashboardModules.length,'widget'));
}
const plain=text=>text.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
// What the search reads: titles, labels and help texts. Never what a field holds, nor what is written
// from the user's own data: status lines, greetings, file names, spoken words, own commands.
const SEARCHED='h2,h3,h4,legend,label,p,small,dt,summary';
const UNSEARCHED='select,textarea,output,[role=status],[aria-live],.greeting-preview,.ear-custom,.ear-heard,.core-reading,.core-summary,.core-widgets,.vi-files';
// Only what stands inside the card counts: the page around it is a live region too.
const unsearched=(node,fold)=>fold.contains(node.closest(UNSEARCHED));
function helpText(node,fold){
 const walk=document.createTreeWalker(node,window.NodeFilter.SHOW_TEXT);
 let text='';
 while(walk.nextNode())if(!unsearched(walk.currentNode.parentElement,fold))text+=walk.currentNode.textContent;
 return plain(text).replace(/\s+/g,' ');
}
// Matching cards of all categories, under their category's name. Cards are only hidden and opened,
// never redrawn, so nothing typed in them is lost.
function settingsSearch(input,body,names,panels,restore){
 const heads=panels.map((panel,i)=>{const head=document.createElement('h2');head.className='settings-result-head';head.textContent=names[i];head.hidden=true;panel.prepend(head);return head});
 const none=document.createElement('div');none.className='settings-none';none.hidden=true;
 none.innerHTML='<p role="status">No setting matches.</p><button type="button" class="button secondary">Clear search</button>';
 body.append(none);
 let folds=null; // how each <details> was before the search
 function reset(){
  for(const [details,open] of folds||[])details.open=open;
  body.querySelectorAll('.settings-match').forEach(n=>n.classList.remove('settings-match'));
  body.querySelectorAll('.settings-nomatch').forEach(n=>n.classList.remove('settings-nomatch'));
 }
 function clear(){
  if(!folds){input.value='';return}
  input.value='';reset();folds=null;none.hidden=true;body.classList.remove('searching');
  heads.forEach(h=>h.hidden=true);
 }
 input.addEventListener('input',()=>{
  const query=plain(input.value.trim()).replace(/\s+/g,' ');
  if(!query){if(folds){clear();restore()}return}
  if(folds)reset();
  else folds=[...body.querySelectorAll('details')].map(d=>[d,d.open]);
  body.classList.add('searching');
  let total=0;
  panels.forEach((panel,i)=>{
   let found=0;
   for(const fold of panel.querySelectorAll('.settings-fold')){
    const title=fold.querySelector(':scope>summary');
    let match=helpText(title,fold).includes(query)?title:null;
    match||=[...fold.querySelectorAll(SEARCHED)].find(n=>n!==title&&!fold.contains(n.closest('[hidden]'))&&!unsearched(n,fold)&&helpText(n,fold).includes(query));
    fold.classList.toggle('settings-nomatch',!match);
    if(!match)continue;
    found++;
    if(match===title)continue;
    match.classList.add('settings-match');
    for(let box=match.closest('details');box&&fold.contains(box);box=box.parentElement.closest('details'))box.open=true;
   }
   panel.hidden=!found;heads[i].hidden=!found;total+=found;
  });
  none.hidden=total>0;
 });
 input.addEventListener('keydown',e=>{
  if(e.key!=='Escape'||!input.value&&!folds)return;
  e.preventDefault();e.stopPropagation();clear();restore();
 });
 none.querySelector('button').onclick=()=>{clear();restore();input.focus()};
 return {clear};
}
function settings(){return `${pageHead("PREFERENCES","Settings","Configure local connections and privacy controls.")}<div class="callout" id="vault-notice" hidden><strong>Vault locked</strong> · Your saved keys cannot be checked yet. <button class="button secondary" type="button">Go to unlock</button></div><section class="settings-group" aria-labelledby="sg-connections"><div class="settings-group-head"><h2 id="sg-connections">Connections</h2><p>Services Vi Studio uses on this computer.</p></div><div class="grid settings-grid"><section class="card"><span class="eyebrow">OPEN WEBUI</span><h2>Model connection</h2><p>Connect to Open WebUI running locally at 127.0.0.1:3000.</p><div class="field"><label for="owui-key">API key</label><input id="owui-key" class="text-input" type="password" autocomplete="new-password" placeholder="${credentialLabel("openwebui")}" aria-describedby="owui-note"></div><div id="owui-note" class="callout">Choose where credentials are stored below. Keys are never saved in browser storage or chat history.</div><div class="field"><label for="credential-storage">Credential storage</label><select id="credential-storage" class="text-input"><option value="encrypted_vault">Encrypted local vault (recommended)</option><option value="system_keyring">System keyring (KDE Wallet / Secret Service)</option></select><small class="muted">The selected storage is used exclusively. Vi Studio will not copy credentials between storage options.</small></div><section class="vault-box" aria-labelledby="vault-heading"><span class="eyebrow">ENCRYPTED LOCAL VAULT</span><h3 id="vault-heading">Credential vault</h3><p class="muted">The master password is never saved. Use at least 12 characters. Unlock once after each Vi Studio server restart; it stays unlocked for that server session.</p><div class="field"><label for="vault-password">Vault master password</label><input id="vault-password" class="text-input" type="password" autocomplete="new-password" minlength="12"></div><div id="vault-confirm-wrap" class="field"><label for="vault-password-confirm">Confirm master password</label><input id="vault-password-confirm" class="text-input" type="password" autocomplete="new-password" minlength="12"></div><div class="inline-actions"><button id="vault-create" class="button secondary" type="button">Create encrypted vault</button><button id="vault-unlock" class="button secondary" type="button">Unlock vault</button><button id="vault-lock" class="button secondary" type="button">Lock vault</button></div><label class="check-row"><input id="vault-remember" type="checkbox"> Unlock automatically at startup</label><small>Uses your system keyring. Vi Studio asks for the vault password again if the keyring is unavailable.</small><div id="vault-status" class="callout" role="status" aria-live="polite" style="margin-top:12px"></div></section><div class="inline-actions"><button id="save-owui" class="button primary" type="button">Save API key</button><button id="clear-owui" class="button secondary" type="button">Remove saved key</button><button id="settings-refresh-models" class="button secondary" type="button">Refresh models</button></div><div id="model-summary" class="muted" style="margin-top:14px"></div></section>${serviceUI.card}<section class="card"><span class="eyebrow">READ-ONLY TELEMETRY</span><h2>Vi Watcher</h2><p>Read local system metrics through Vi Bridge. No screen capture, app control or external transmission.</p><label class="check-row"><input id="watcher-enabled" type="checkbox"> Enable Watcher polling</label><div class="field"><label for="bridge-key">Vi Bridge API key</label><input id="bridge-key" class="text-input" type="password" autocomplete="new-password" placeholder="${credentialLabel("bridge")}"></div><div class="inline-actions"><button id="save-bridge" class="button primary" type="button">Save API key</button><button id="clear-bridge" class="button secondary" type="button">Remove saved key</button></div><div class="callout" style="margin-top:14px">Polling runs every 60 seconds only while enabled. Requests are limited to read-only report, system, GPU and temperature endpoints.</div></section></div></section><section class="settings-group" aria-labelledby="sg-assistant"><div class="settings-group-head"><h2 id="sg-assistant">Assistant</h2><p>How replies are found, spoken and allowed to act.</p></div><div class="grid settings-grid"><section class="card model-visibility"><span class="eyebrow">ASSISTANT</span><h2>Models shown</h2><p>Unchecked models do not appear in the Assistant, the Vi widget or the Game Master.</p><div id="model-visibility-list" role="group" aria-label="Models shown"></div></section><section class="card vi-search-settings"><span class="eyebrow">ASSISTANT</span><h2>Web search</h2><label class="field">Search engine<select id="search-engine"><option value="news">Google News · dated headlines</option><option value="duckduckgo">DuckDuckGo</option><option value="google">Google via Serper</option><option value="openwebui">Open WebUI</option></select></label><p id="search-note"></p><div id="serper-fields" hidden><label class="field">Serper API key<input id="serper-key" type="password" autocomplete="off" placeholder="Enter a new key"></label><button class="button primary" id="serper-save">Save key</button> <button class="button secondary" id="serper-remove">Remove key</button></div><p>When Follow-up is visible, the search uses terms from the last web exchange and your reply. Choose New topic to start fresh. Web search contacts the selected provider and public source sites. General US news requests also check US publisher feeds. Paste a public HTTPS article URL alone to read it directly. The selected model receives extracted passages. Switch off Web search before sending private information or desktop commands.</p></section><section class="card"><span class="eyebrow">VOICE</span><h2>Kokoro playback</h2><label class="check-row"><input id="voice-auto-play" type="checkbox"> Automatically play assistant responses</label><div class="field"><label for="voice-assistant">Assistant voice profile</label><select id="voice-assistant" class="text-input"></select></div><div class="field"><label for="voice-select">Kokoro voice</label><select id="voice-select" class="text-input"><option>Loading voices…</option></select></div><div class="field"><label for="voice-speed">Playback speed</label><select id="voice-speed" class="text-input"><option value="0.75">0.75×</option><option value="1">1×</option><option value="1.25">1.25×</option><option value="1.5">1.5×</option></select></div><div class="inline-actions"><button id="voice-preview-button" class="button secondary" type="button">Preview voice</button></div><div id="voice-settings-status" class="callout" role="status" aria-live="polite" style="margin-top:12px">Voice services are checked when settings are opened.</div></section><section class="card"><span class="eyebrow">TOOLS & PERMISSIONS</span><h2>Vi tools</h2><p>Read-only monitoring and desktop actions have separate per-model permissions. New models start with both disabled. Desktop actions use only the allowlisted Vi Bridge application API.</p><div class="inline-actions"><button id="tools-refresh" class="button secondary" type="button">Refresh available tools</button><button id="tools-test" class="button secondary" type="button">Test connections</button></div><div id="diagnostic-list" class="diagnostic-list" aria-live="polite"><div class="empty-state">Connection status has not been tested.</div></div><div id="tools-status" class="callout" role="status" aria-live="polite" style="margin-top:12px">Use Refresh available tools to inspect Open WebUI and Vi Bridge.</div><div id="tool-model-permissions" class="tool-permissions"></div><div class="field"><label for="tool-model">Model for desktop actions</label><select id="tool-model" class="text-input"></select></div><div class="field"><label for="tool-application">Available application</label><select id="tool-application" class="text-input"><option value="">Refresh tools to load applications</option></select></div><div class="inline-actions"><button id="app-open" class="button secondary" type="button">Open application</button><button id="app-close" class="button secondary" type="button">Close application</button></div><div id="app-action-status" class="muted" aria-live="polite"></div></section></div></section><section class="settings-group" aria-labelledby="sg-workspace"><div class="settings-group-head"><h2 id="sg-workspace">Workplace and data</h2><p>Interface, history and local storage.</p></div><div class="grid settings-grid"><section class="card"><span class="eyebrow">ANTHROPIC</span><h2>Claude API</h2><p>Optional. Lets the Game Master use Claude directly. Scenes are sent to Anthropic and billed to your account, only in campaigns where you choose it.</p><label class="field">Anthropic API key<input id="anthropic-key" class="text-input" type="password" autocomplete="off" placeholder="Enter a new key"></label><button class="button primary" id="anthropic-save">Save key</button> <button class="button secondary" id="anthropic-remove">Remove key</button></section><section class="card" aria-labelledby="sg-gm"><h2 id="sg-gm">Game Master</h2><label>Generation profile<select id="gm-profile"><option>Fast</option><option selected>Balanced</option><option>Immersive</option></select></label><label>Auto routing<select id="gm-auto-order"><option value="cloud">Cloud first</option><option value="local">Local first</option><option value="local-only">Local only</option></select></label><p>Auto uses the available preferred models. Cloud fallback may send campaign context to Open WebUI.</p><p>Fast for short turns · Balanced for everyday play · Immersive for more detail. Applies to all campaigns on this device.</p></section><section class="card vi-search-settings"><span class="eyebrow">Appearance</span><h2>Watcher panel</h2><label class="field">Display mode<select id="wt-mode"><option value="minimal">Minimal</option><option value="standard">Standard</option><option value="expanded">Expanded</option></select></label></section><section class="card"><span class="eyebrow">PORTABILITY</span><h2>Conversation history</h2><p>Import a JSON export created from your original Vi widget. Imported conversations are deduplicated and a database backup is created first.</p><div class="inline-actions"><button id="import-legacy" class="button secondary" type="button">Import Vi history export</button><button id="export-legacy-help" class="button secondary" type="button">How to export</button></div></section><section class="card"><span class="eyebrow">LOCAL STORAGE</span><h2>Project context</h2><p>Chats belong to the Personal workspace. Each conversation keeps its exact model identifier and project context in SQLite.</p><div class="stat-line"><span>Database</span><strong>~/.local/share/vi-studio</strong></div><div class="stat-line"><span>Application ID</span><strong>org.vi.studio</strong></div><div class="callout">This is a manual-start development preview. It does not configure boot autostart.</div></section></div></section>`}
function featurePage(route){if(route==='game-master')return '';if(route==='library')return `<div class="builder-page"><header class="builder-head"><div><h1>Builder</h1><p>Create tools for Vi Studio.</p></div><span class="builder-status">Coming soon</span></header><section class="card"><h2>Your tools</h2><p>Custom tool creation will be available in a future update.</p></section></div>`;const names={writer:["WRITER","A considered place for your words.","Document editing and model-assisted suggestions will be developed in this workspace."],library:["BUILDER","Build and test ideas.","Prototype features here before integrating them into Vi Studio."]};const [name,headline,description]=names[route];return `${pageHead(name,headline,description)}<section class="card feature-placeholder"><div><strong>PLANNED MILESTONE</strong><p>This area is a preview placeholder. No sample content is presented as saved work.</p></div></section>`}
function render(){document.documentElement.dataset.space=state.route;if(state.voiceMode!=="idle"&&$("#voice-panel"))cancelVoiceRecording();if(state.route!=='dashboard')greetingDone=true;if(briefingReset)stopAssistantAudio();disposeDashboard?.();disposeDashboard=null;endTalk();panels.before();viFx.route();const routes={dashboard,assistant,settings,writer};$("#view").innerHTML=routes[state.route]?routes[state.route]():featurePage(state.route);panels.update();$$(".nav-item").forEach(b=>{b.classList.toggle("active",b.dataset.route===state.route);if(b.dataset.route===state.route)b.setAttribute("aria-current","page");else b.removeAttribute("aria-current")});if(state.route==="assistant"){$('#resume-vi-widget').onclick=()=>window.viResume?.();viFx.mount();drawWave();updateModelSelects();renderMessages();bindProjectUI();loadChats();$("#assistant-model").addEventListener("change",e=>persistModel(e.target).catch(err=>toast(err.message)));$("#model-refresh").addEventListener("click",()=>requestModels(true));$("#new-chat").addEventListener("click",async e=>{if(state.sending||state.replaying)return;const b=e.currentTarget;b.disabled=true;try{await createChat()}finally{b.disabled=false}});$("#history-search").addEventListener("input",e=>{state.search=e.target.value;loadChats()});$("#composer").addEventListener("submit",sendMessage);bindVoiceRecorder();bindComposerKeys();bindStudio27();globalThis.bindStoryCheck?.()}if(state.route==="dashboard")bindDashboard();if(state.route==="settings"){organizeSettingsTabs();bindWidgetLibrary();bindSettings()}if(state.route==="writer")setupNotes()}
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
 palette:'<path d="M12 3a9 9 0 0 0 0 18c1.6 0 2-1 1.6-2.2-.5-1.4.3-2.3 1.7-2.3H18a3 3 0 0 0 3-3C21 7 17 3 12 3z"/><circle cx="7.5" cy="12" r="1"/><circle cx="10" cy="7.5" r="1"/><circle cx="15" cy="7.5" r="1"/>',
 export:'<path d="M12 15V3m-5 5 5-5 5 5M4 16v5h16v-5"/>',
 fileAdd:'<path d="M5 3h10l4 4v5M5 3v18h9M14 3v5h5m-1 7v7m-3.5-3.5h7"/>',
 projectAdd:'<path d="M3 7a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v3M3 7v12h10M18 15v7m-3.5-3.5h7"/>',
 more:'<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
 chatAdd:'<path d="M20 11V6a3 3 0 0 0-3-3H6a3 3 0 0 0-3 3v9a3 3 0 0 0 3 3h2l-1 4 6-4h2M19 14v8m-4-4h8"/>',
 chat:'<path d="M20 15a3 3 0 0 1-3 3h-5l-5 4v-4H6a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3h11a3 3 0 0 1 3 3z"/>',
 x:'<path d="m6 6 12 12M18 6 6 18"/>',
 up:'<path d="m6 15 6-6 6 6"/>',
 deleteForever:'<path d="M6 12V3h9l3 3v6M3 12h18M7 16v5m3.3-5v2.5m3.4-2.5v5M17 16v2.5"/>',
 bookAdd:'<path d="M12 19H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11v8M5 17a2 2 0 0 1 2-2h5M18 14v8m-4-4h8"/>',
 import:'<path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/>',
 reorder:'<path d="M7 20V4M3 8l4-4 4 4M17 4v16m-4-4 4 4 4-4"/>',
 star:'<path d="m12 3 2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.8l-5.4 2.9 1.1-6.1L3.2 9.4l6.1-.8z"/>',
 tag:'<path d="M3 4h8l10 10-7 7L3 11zM7.5 8h.01"/>',
 unlink:'<path d="M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-2 2M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l2-2M4 4l16 16"/>',
 zoomIn:'<circle cx="10" cy="10" r="7"/><path d="m15 15 6 6M10 7v6m-3-3h6"/>',
 zoomOut:'<circle cx="10" cy="10" r="7"/><path d="m15 15 6 6M7 10h6"/>',
 rotateLeft:'<path d="M4 4v6h6M4.5 10a8 8 0 1 1-.4 4"/>',
 rotateRight:'<path d="M20 4v6h-6M19.5 10a8 8 0 1 0 .4 4"/>',
 fit:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 12h10M9 10l-2 2 2 2m6-4 2 2-2 2"/>',
 dailyGoal:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4.5"/><path d="M11.6 12h.8"/>',
 bold:'<path d="M7 5h6a3.5 3.5 0 0 1 0 7H7zM7 12h7a3.5 3.5 0 0 1 0 7H7z"/>',italic:'<path d="M11 5h7M6 19h7M14.5 5l-5 14"/>',
 storyCheck:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5M7.5 10.5l2 2 4-4"/>',
 fullscreen:'<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>',
 exitFullscreen:'<path d="M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5"/>',
 blocks:'<rect x="4" y="4" width="16" height="6" rx="1"/><rect x="4" y="14" width="16" height="6" rx="1"/>',
 lines:'<path d="M4 6h16M4 12h16M4 18h10"/>',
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
 archive:'<path d="M3 4h18v5H3zM5 9v11h14V9M10 13h4"/>',
 add:'<path d="M12 4v16M4 12h16"/>',
 erase:'<path d="M9 20h11M4 15l9-10 7 7-8 8H9z"/>',
 link:'<path d="M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-2 2M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l2-2"/>',
 move:'<path d="M12 3v18M3 12h18m-12-6 3-3 3 3m-6 12 3 3 3-3M6 9l-3 3 3 3m12-6 3 3-3 3"/>',
 playNext:'<path d="m6 4 12 8-12 8z"/>',
 projectMemory:'<path d="M6 4h12v17l-6-4-6 4zM9 10h6m-3-3v6"/>',copy:'<rect x="4" y="4" width="12" height="14" rx="2"/><path d="M8 4V3a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3"/>',check:'<path d="m4 12 5 5L20 6"/>',listen:'<path d="M3 10v4h4l5 4V6l-5 4H3Z"/><path d="M16 9a5 5 0 0 1 0 6M18 5a10 10 0 0 1 0 14"/>',pause:'<path d="M8 5v14M16 5v14"/>',play:'<path d="m7 4 13 8-13 8V4Z"/>',stop:'<rect x="5" y="5" width="14" height="14" rx="2"/>',regen:'<path d="M20 7v5h-5M4 17v-5h5"/><path d="M5.5 9A7 7 0 0 1 18 6l2 2M4 16l2 2a7 7 0 0 0 12.5-3"/>',edit:'<path d="m4 16-.8 4.8L8 20l11-11-4-4L4 16Z"/><path d="m13.10 6.5 4 4"/>',resend:'<path d="M4 12V8a3 3 0 0 1 3-3h12"/><path d="m15 2 4 3-4 3M20 12v4a3 3 0 0 1-3 3H5"/><path d="m9 22-4-3 4-3"/>',left:'<path d="m14 5-7 7 7 7"/>',right:'<path d="m10 5 7 7-7 7"/>',refresh:'<path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/>',down:'<path d="m6 9 6 6 6-6"/>'};return `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]||""}</svg>`}
function iconButton(icon,label,action){const button=document.createElement("button");button.type="button";button.className="message-action";button.dataset.action=action;button.title=label;button.setAttribute("aria-label",label);button.innerHTML=iconSvg(icon);return button}
async function copyMessage(text,button,label="Copy message"){try{await navigator.clipboard.writeText(text);button.innerHTML=iconSvg("check");button.title="Copied";button.setAttribute("aria-label","Copied");button.classList.add("copied");setTimeout(()=>{if(button.isConnected){button.innerHTML=iconSvg("copy");button.title=label;button.setAttribute("aria-label",label);button.classList.remove("copied")}},1400)}catch{toast("Clipboard access is unavailable in this browser.")}}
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
// Why an answer is not finished, or nothing. The Vi widget and the export use the same words.
function answerNotice(m){
 if(m?.cut)return 'The model reached its length limit. This answer is not finished.';
 return {interrupted:'This answer was interrupted.',error:'This answer ended with an error.'}[m?.status]||'';
}
function noticeNode(m){
 const text=answerNotice(m);if(!text)return null;
 const node=document.createElement('div');node.className='answer-notice';node.textContent=text;return node;
}
function continueButton(m){
 const button=document.createElement('button');button.type='button';button.className='button secondary compact';button.textContent='Continue';
 button.onclick=async()=>{
  button.disabled=true;
  try{await sendMessage(null,'Continue exactly where you stopped.',{type:'continue',model_id:m.model_id})}finally{button.disabled=false}
 };
 return button;
}
function renderMessages(){globalThis.viRefreshLinked?.();const host=$("#chat-messages");if(!host)return;followupNote();host.replaceChildren();const messages=state.chat?.messages||[];if(!messages.length){host.innerHTML='<div class="empty-state"></div>';return}for(const m of messages){const node=document.createElement("article");node.className=`message ${m.role}`;node.dataset.messageId=m.id;const role=document.createElement("div");role.className="role";role.textContent=m.role==="assistant"?(state.models.find(o=>o.id===m.model_id)?.name?.replace(/^Vi \(Clone\)$/i,'Vi')||m.model_id||'Unknown model'):'You' ;const body=document.createElement("div");body.className="message-content";body.textContent=m.content;if(m.role==="assistant")formatted27(body,m.content);node.append(role,body);const readNote=window.viContext.label(m.tool_actions);if(readNote)node.append(readNote);const cited=globalThis.storyDocuments?.(m);if(cited)node.append(cited);const notice=m.role==='assistant'&&noticeNode(m);if(notice){if(m.cut&&m===messages.at(-1))notice.append(continueButton(m));node.append(notice)}const toolbar=document.createElement("div");toolbar.className="message-toolbar";toolbar.setAttribute("role","group");toolbar.setAttribute("aria-label",m.role==="assistant"?"Assistant message actions":"Your message actions");const copy=iconButton("copy","Copy message","copy");copy.onclick=()=>copyMessage(m.content,copy);toolbar.append(copy);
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
// Asked once per project: what is kept here decides every later message to a cloud model. '' means cancelled.
function askProjectShare(id,model){
 return new Promise(resolve=>{
  let choice='';
  const keep=async cloud=>{await projectPost('/api/projects/'+encodeURIComponent(id)+'/cloud',{cloud});choice=cloud};
  const d=projectDialog('Share this project with cloud models?','<p class="project-share"></p>','Share this project',()=>keep('yes'));
  d.querySelector('.project-share').textContent=(state.models.find(m=>m.id===model)?.name||model)+" runs outside this computer. It would receive this project's instructions, memory and matching parts of its files. Earlier messages of this conversation are sent in both cases.";
  const form=d.querySelector('form'),without=document.createElement('button');
  without.type='button';without.className='button';without.textContent='Send without it';
  without.onclick=async()=>{
   if(form.inert)return;
   form.inert=true;
   try{await keep('no');d.close()}catch(e){d.querySelector('[role=alert]').textContent=e.message}finally{form.inert=false}
  };
  d.querySelector('[type=submit]').before(without);
  d.addEventListener('close',()=>resolve(choice),{once:true});
 });
}
// Before a voice chat listens. False: do not start.
async function projectAllowsTalk(id,model){
 try{
  const {ask}=await api('/api/projects/'+encodeURIComponent(id)+'/cloud?model_id='+encodeURIComponent(model));
  return !ask||!!await askProjectShare(id,model);
 }catch(e){toast(e.message);return false}
}
// A refused turn was neither saved nor sent: once the question is answered, the same one leaves again.
async function sendTurn(path,options,projectId,model){
 const response=await fetch(path,options);
 if(response.status!==409)return response;
 const refused=await response.clone().json().catch(()=>({}));
 if(refused.error?.code!=='project_share_needed')return response;
 if(!await askProjectShare(projectId,model))throw Object.assign(Error('Cancelled. Nothing was sent.'),{code:'cancelled'});
 return fetch(path,options);
}
function projectBusy(){return state.sending||state.replaying||globalThis.viLinkedBusy?.()}
function projectCaption(){
 const caption=$('#history-project-name');
 if(!caption)return;
 caption.hidden=historyTab!=='chats';
 const project=projectList.find(p=>p.id===activeProject);
 caption.querySelector('span').textContent=project?.name||(activeProject==='personal'?'Personal workspace':'Project');
 paintColor(caption,project?.color);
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
  const files=profile.files.slice();let color=profile.color,cloud=profile.cloud;
  const d=projectDialog('Project settings',`
   <label>Project name<input class="text-input" name="projectName" maxlength="100" required></label>
   <div class="project-color"><span>Color</span></div>
   <label>Instructions<textarea name="instructions" maxlength="1500" rows="3" placeholder="How should Vi respond in this project?"></textarea></label>
   <label>Project memory<textarea name="memory" maxlength="2000" rows="4" placeholder="Facts and decisions to remember across chats…"></textarea></label>
   <div class="project-files"><div><strong>Reference files</strong><button class="button" type="button" data-add>Add files</button></div>
    <input type="file" accept=".txt,.md,.csv,.json,.srt,.log" multiple hidden>
    <small>Up to 10 UTF-8 files, 200 KB each · TXT, MD, CSV, JSON, SRT, LOG</small>
    <div data-files></div>
   </div>
   <label class="check-row"><input type="checkbox" name="cloud"> Share with cloud models</label>
   <p class="project-notice">Stored locally. Models that run on this computer always receive the instructions, memory and matching parts of the files. Cloud models receive them only when the box is ticked. Until you choose, Vi asks before the first message. Keep secrets out of this project.</p>`,
   'Save changes',async form=>{
    const data={name:form.elements.projectName.value.trim(),instructions:form.elements.instructions.value,
     memory:form.elements.memory.value,color,files,cloud,revision:profile.revision};
    if(data.memory.length>2000)throw Error('Shorten the memory to 2,000 characters.');
    const saved=await projectPost(path,data);
    projectList=projectList.filter(p=>p.id!==id);projectList.push(saved);
    await loadChats();toast('Project settings saved.')
   });
  const form=d.querySelector('form'),fields=form.elements;
  d.querySelector('.project-color').append(colorSwatches('Project color',color,value=>{color=value}));
  // An untouched box keeps the question for later.
  fields.cloud.checked=cloud==='yes';fields.cloud.onchange=()=>{cloud=fields.cloud.checked?'yes':'no'};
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
function renameChat(chat){
 const d=projectDialog('Rename conversation','<label>Name<input name="title" maxlength="120" autocomplete="off"></label>','Rename',async form=>{
  const {title}=await projectPost('/api/chats/'+encodeURIComponent(chat.id)+'/rename',{title:form.elements.title.value});
  if(state.chat?.id===chat.id){state.chat.title=title;$('#chat-title').textContent=title}
  await loadChats();$('[data-options="'+chat.id+'"]')?.focus()
 });
 const name=d.querySelector('input');name.value=chat.title;name.focus();name.select()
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
  '<div class="project-entry"'+colorAttributes(p.color)+'><button type="button" class="project-row" data-project-id="'+escapeHtml(p.id)+'"><span>'+escapeHtml(p.name)+'</span>'+(Number.isInteger(p.chat_count)?'<small>'+p.chat_count+(p.chat_count===1?' chat':' chats')+'</small>':'')+'</button><button type="button" data-project-settings="'+escapeHtml(p.id)+'" title="Project settings" aria-label="Settings for '+escapeHtml(p.name)+'">'+projectGear()+'</button></div>'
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
   return heading+'<div class="chat-row '+(state.chat?.id===c.id?'active':'')+'"'+colorAttributes(c.color)+'><button class="chat-open" data-chat-id="'+id+'" title="'+title+' · '+escapeHtml(c.model_id||'')+' · '+c.message_count+' messages">'+(pinned(c)?line27('pin'):'')+'<span>'+title+'</span></button><button type="button" class="chat-more" aria-label="Options for '+title+'" data-options="'+id+'">⋯</button></div>'
  }).join('')||'<div class="empty-state">No conversations yet.</div>';
  $$('[data-chat-id]').forEach(b=>b.onclick=()=>{endTalk();openChat(b.dataset.chatId)});
  $$('[data-options]').forEach(b=>b.onclick=()=>{
   const id=b.dataset.options,menu=$('#row-options'),chat=data.chats.find(c=>c.id===id);
   const pin=menu.querySelector('[data-pin]');pin.textContent=pins.has(id)?'Unpin':'Pin conversation';
   pin.onclick=()=>{
    menu.hidePopover();
    try{const saved=readPins();if(saved.has(id))saved.delete(id);else saved.add(id);localStorage.setItem('vi.pinnedChats',JSON.stringify([...saved]));loadChats()}catch{toast('Could not save your pins.')}
   };
   menu.querySelector('[data-rename]').onclick=()=>{menu.hidePopover();renameChat(chat)};
   menu.querySelector('[data-move]').onclick=()=>{menu.hidePopover();moveToProject(chat)};
   menu.querySelector('.color-swatches')?.remove();
   menu.querySelector('[data-export]').before(colorSwatches('Conversation color',chat.color,async color=>{
    menu.hidePopover();
    try{await projectPost('/api/chats/'+encodeURIComponent(id)+'/color',{color});await loadChats();$('[data-options="'+id+'"]')?.focus()}catch(e){toast(e.message)}
   }));
   menu.querySelector('[data-export]').onclick=()=>{menu.hidePopover();exportChat(id)};
   menu.querySelector('[data-remove]').onclick=()=>{menu.hidePopover();deleteChat(id)};
   menu.showPopover();placeDrawer(menu,b)
  })
 }catch(e){toast(e.message)}
}
// The whole conversation as plain text, saved by the browser.
async function exportChat(id){
 try{
  const chat=(await api('/api/chats/'+encodeURIComponent(id))).chat;
  const lines=[chat.title,'Exported from Vi Studio on '+new Date().toLocaleDateString('en-CA'),''];
  for(const m of chat.messages)lines.push((m.role==='user'?'You':viFx.name(m.model_id)||'Unknown model')+':',m.content,...(m.role==='assistant'&&answerNotice(m)?['['+answerNotice(m)+']']:[]),'');
  const url=URL.createObjectURL(new Blob([lines.join('\n')],{type:'text/plain;charset=utf-8'}));
  const link=document.createElement('a');link.href=url;link.download=(chat.title.replace(/[\\/:*?"<>|]/g,'_').trim()||'Conversation')+'.txt';link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
 }catch(e){toast(e.message)}
}
// Cuts a reply into plain text and fenced code. A fence still open at the end holds the rest.
function codeParts(text){
 const parts=[{lines:[]}];let fence=null;
 for(const line of text.split('\n')){
  if(fence){
   if(new RegExp('^\\s*'+fence.mark[0]+'{'+fence.mark.length+',}\\s*$').test(line)){fence=null;parts.push({lines:[]})}
   // Code inside a list is indented with its fence.
   else parts.at(-1).lines.push(line.slice(Math.min(fence.indent,line.length-line.trimStart().length)));
   continue;
  }
  const open=line.match(/^(\s*)(`{3,}|~{3,})\s*([^\s`]*)[^`]*$/);
  if(open){fence={indent:open[1].length,mark:open[2]};parts.push({code:true,language:open[3],lines:[]})}
  else parts.at(-1).lines.push(line);
 }
 return parts.map(({lines,...part})=>({...part,text:part.code?lines.join('\n'):lines.join('\n').replace(/^\n+|\s+$/g,'')})).filter(part=>part.code||part.text);
}
function codeBlock(language,code){
 const block=document.createElement('div'),head=document.createElement('header'),name=document.createElement('span'),pre=document.createElement('pre'),body=document.createElement('code');
 const copy=iconButton('copy','Copy code','copy-code');copy.onclick=()=>copyMessage(code,copy,'Copy code');
 block.className='code-block';name.textContent=language||'code';body.textContent=code;
 pre.tabIndex=0;pre.setAttribute('role','region');pre.setAttribute('aria-label','Code · '+name.textContent);
 pre.append(body);head.append(name,copy);block.append(head,pre);return block
}
function formatted27(body,text){
 if(!document.createTextNode||text.includes('\n\nWeb sources:\n'))return;
 body.replaceChildren();formattedParts(body,text)
}
function formattedParts(body,text){
 // Without code the text is kept as it is, blank lines included.
 const parts=/^\s*(```|~~~)/m.test(text)?codeParts(text):[{text}];
 for(const part of parts)if(part.code)body.append(codeBlock(part.language,part.text));else formattedLines(body,part.text)
}
function formattedLines(body,text){
 const lines=text.split('\n');if(lines.length>500){body.append(document.createTextNode(text));return}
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
// What a voice chat is doing: listening, thinking, speaking, starting (the microphone opens) or off.
let talkTurns=0;
function talkState(){
 if(state.voiceMode==='recording')return 'listening';
 if(state.voiceMode==='starting')return 'starting';
 // A sound that ends is paused for a moment before it is cleared: nobody is thinking then.
 if(state.audio&&(!state.audio.paused||state.audio.ended))return 'speaking';
 return talkTurns||state.sending||state.audio||state.voiceMode!=='idle'||state.speechWait===playbackEpoch?'thinking':'off'
}
function showTalkMuted(muted){
 state.talkMuted=muted;
 if(!$('#talk-banner'))return;
 $('#talk-banner span').textContent=muted?'Microphone off':'Voice chat · Stop recording to review each turn';
 $('#talk-unmute').hidden=!muted
}
// The take under way is thrown away; an answer under way goes on.
function muteTalk(){
 if(!talkMode||state.talkMuted)return;
 showTalkMuted(true);
 if(['starting','recording'].includes(state.voiceMode))cancelVoiceRecording()
}
function unmuteTalk(){
 if(!talkMode)return;
 showTalkMuted(false);
 if(talkState()==='off')listenTalk()
}
async function listenTalk(){
 const problem=await startVoiceRecording();
 if(state.voiceMode==='idle'&&!state.talkMuted)endTalk(problem)
}
function interruptTalk(){
 if(!talkMode||talkState()!=='speaking')return;
 stopAssistantAudio();
 if(!state.talkMuted)listenTalk()
}
// problem: the message of the error that ends it, if any. Also a click handler, hence the check.
function endTalk(problem){
 voiceRequests.delete('assistant');
 if(!talkMode)return;
 talkMode=false;showTalkMuted(false);
 if($('#talk-banner'))$('#talk-banner').hidden=true;
 $('#vi-talk')?.setAttribute('aria-pressed','false');
 if($('#voice-panel')&&state.voiceMode!=='idle')cancelVoiceRecording();
 stopAssistantAudio();window.viAudio?.hold("assistant-talk",false);
 if(typeof problem==='string'&&problem)window.viFocus?.fail(problem);else window.viFocus?.close()
}
let talkAsking=false;
async function beginTalk(){
 if(talkMode){endTalk();return}
 if(talkAsking)return;
 if(state.sending||state.voiceMode!=='idle'||!state.model||webOn){toast('Choose a model, finish recording and turn off web search first.');return}
 if(composerInput().value.trim()){toast('Finish your draft before starting voice chat.');return}
 const chat=state.chat,model=state.model,project=chat?.project_id||activeProject;
 talkAsking=true;
 try{if(!await projectAllowsTalk(project,model))return}finally{talkAsking=false}
 if(talkMode||state.sending||state.voiceMode!=='idle'||webOn||state.chat!==chat||state.model!==model)return;
 // The conversation is followed in the Assistant.
 if(state.route!=='assistant'){state.route='assistant';render()}
 talkMode=true;window.viAudio?.hold('assistant-talk',true);$('#talk-banner').hidden=false;$('#vi-talk').setAttribute('aria-pressed','true');await listenTalk()
}
function bindStudio27(){
 $('#vi-talk').onclick=beginTalk;
 $('#talk-exit').onclick=endTalk;
 $('#talk-unmute').onclick=unmuteTalk;
 $('#talk-focus').onclick=()=>window.viFocus.open();
 $('#vi-web').addEventListener('click',endTalk,true);
 $('#vi-engine-menu').addEventListener('click',endTalk,true);
 $('#voice-cancel').onclick=()=>{if(talkMode)endTalk();else cancelVoiceRecording()};
 $('#new-chat').addEventListener('click',endTalk,true);
 $('#assistant-model').addEventListener('change',endTalk,true);
 bindAttachments()
}
function bindAttachments(){
 const input=composerInput(),file=$('#vi-file'),form=input.form;
 $('#vi-attach').onclick=()=>{$('#vi-add-menu').hidePopover();file.click()};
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
async function sendMessage(...turn){talkTurns++;try{return await sendOneMessage(...turn)}finally{talkTurns--}}
async function sendOneMessage(event,textOverride=null,operation=null,approved=false){event?.preventDefault();if(globalThis.viLinkedBusy?.()||state.sending||(!operation&&state.replaying)){toast("Please wait for the current request.");return}const input=$("#message-input"),button=$("#send-button"),regenerate=operation?.type==="regenerate",text=(textOverride??input.value).trim();if(!regenerate&&!text)return;
if(!operation){const custom=await viTypedCommand(text);if(custom===true){input.value='';input.dispatchEvent(new Event('input'));if(talkMode)await playAssistantAudio('Done.',state.model);return}if(custom){input.value=custom;return sendMessage(null)}}if(!operation&&studioShortcut(text)){if(await viShortcut(studioShortcut(text))&&input.value.trim()===text){input.value='';input.dispatchEvent(new Event('input'))}return}
if(webOn&&text.includes('[End of file]')){toast('Turn off web search before sending a file.');return}
if($("#vi-access")?.isConnected&&!$("#vi-access").hidden){$("#vi-access button").click();return}
if(!state.models.length||!state.model){toast("Refresh the model list and select an available model in Settings.");return}// An answer is continued by the model that wrote it, whatever the list shows.
const modelId=operation?.model_id||state.model;
if(!state.models.some(m=>m.id===modelId)){toast("The model that wrote this answer is not available.");return}
const webSearch=!operation&&webOn,provider=engine,followup=webSearch&&followupNote();
if(webSearch&&text.length>500&&!/^https:\/\/\S{1,2040}$/.test(text)){toast("Use a search query of up to 500 characters.");return}
if(!operation&&!webSearch&&!await reviewStudioCommand(text,approved).catch(e=>{toast(e.message);return false}))return;
state.sending=true;button.disabled=true;let confirmedSwitch=false;try{if(!regenerate&&!state.chat)await createChat();if(!state.chat)return;if(state.chat.messages?.length&&state.chat.model_id!==modelId){confirmedSwitch=true}if(webSearch)viFx.log("Web search · "+engines[provider]);
setOrbState("thinking");if(!regenerate){if(textOverride===null){input.value="";input.style.height="auto";}const temp={id:`pending-${Date.now()}`,role:"user",content:text,model_id:modelId,versions:[]};state.chat.messages=[...(state.chat.messages||[]),temp];renderMessages()}const assistantNode=document.createElement("article");assistantNode.className="message assistant pending-message";assistantNode.innerHTML='<div class="role">Assistant</div><div class="message-content">Thinking…</div>';if(webSearch)assistantNode.querySelector(".message-content").textContent="Finding sources and reading accessible articles…";const host=$("#chat-messages");
const target=regenerate?host.querySelector('[data-message-id="'+operation.message_id+'"]'):null;
if(target)target.after(assistantNode);else host.append(assistantNode);
assistantNode.scrollIntoView({block:"nearest"});
const started=performance.now(),kind=regenerate?'Regenerate':operation?.type==='resend'?'Resend':'Message';
viFx.log(kind+' requested · '+viFx.name(modelId));const requestId=state.chat.id;let assistantText="",finished=false;const response=await sendTurn(webSearch?"/api/chat/web-stream":"/api/chat/stream",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({search_provider:provider,followup,web_search:webSearch,direct_bridge:!webSearch,voice:talkMode,chat_id:requestId,model_id:modelId,message:regenerate?"":text,confirm_model_switch:confirmedSwitch,operation:regenerate?"regenerate":"send",message_id:operation?.message_id,confirmed_repeat:operation?.confirmed_repeat===true})},state.chat.project_id||"personal",modelId);if(!response.ok){const err=await response.json().catch(()=>({}));if(response.status===428){
 if(!input.value&&!regenerate)input.value=text;
 await checkAccess();viFx.log("Chat · Open WebUI key unavailable. Check the vault.",true)
}
throw Object.assign(new Error(err.error?.message||`Request failed (${response.status}).`),{status:response.status,code:err.error?.code})}const reader=response.body.getReader(),decoder=new TextDecoder();let buffer="";const consumePacket=packet=>{const line=packet.split("\n").find(x=>x.startsWith("data: "));if(!line)return;const item=JSON.parse(line.slice(6));if(item.type==="delta"){assistantText+=item.text;const content=assistantNode.querySelector(".message-content");content.textContent=assistantText}if(item.type==="done")finished=true;if(item.type==="error")throw new Error(item.message);if(item.type==="web_sources")viFx.log("Web search · "+Number(item.read||0)+" article excerpts / "+Number(item.count)+" sources");if(item.type==="action"&&item.action!=="vi_core.read")setOrbState("executing")};while(true){const {value,done}=await reader.read();if(done)break;buffer+=decoder.decode(value,{stream:true});const packets=buffer.split("\n\n");buffer=packets.pop()||"";for(const packet of packets)consumePacket(packet)}buffer+=decoder.decode();if(buffer.trim())consumePacket(buffer);if(regenerate&&!finished)throw new Error("The new answer was interrupted. The previous one is kept.");if(!assistantText.trim())throw new Error("Open WebUI completed the request without returning a response. Check that the selected model has its authorized tool enabled.");const updated=(await api("/api/chats/"+encodeURIComponent(requestId))).chat;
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
await loadChats();if((talkMode||state.voicePrefs.auto_play)&&assistantText)playAssistantAudio(assistantText,modelId);else setOrbState("idle")}catch(error){const cancelled=error.code==="cancelled";if(talkMode)endTalk(cancelled?"":error.message);if(!regenerate&&(textOverride===null||cancelled&&operation?.type!=="continue")&&!input.value&&input.isConnected){input.value=text;input.dispatchEvent(new Event("input"))}if(webSearch&&!cancelled&&error.status!==428){viFx.log(engines[provider]+" · "+(["provider_http","provider_down","challenge","serper_key","no_sources","search_failed"].includes(error.code)?error.message:"Search request failed"),true);if(!input.value)input.value=text;if(error.code==="challenge")$("#vi-engine-menu")?.classList.add("attention")}setOrbState(cancelled?"idle":"error");toast(error.message);if(state.chat?.id){try{state.chat=(await api(`/api/chats/${encodeURIComponent(state.chat.id)}`)).chat;renderMessages()}catch{}}}finally{state.sending=false;globalThis.viRefreshLinked?.();button.disabled=false;input.focus({preventScroll:true})}}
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
  foldValue(pick,engines[engine]);
  $('#search-note').textContent=({news:'Dated headlines from the last 24 hours. Today uses your computer’s local date. No Serper key required.',duckduckgo:'No key required. Uses DuckDuckGo HTML results. Requests may be rate limited.',google:'Uses Serper to retrieve Google results. A separate Serper API key is required. Usage may incur charges.',openwebui:'Uses the search engine already configured in Open WebUI. Web Search must be enabled there.'})[engine];
 };
 pick.value=engine;draw();
 pick.onchange=()=>{
  engine=pick.value;draw();
  try{localStorage.setItem('vi.engine',engine);toast('Search engine saved · '+engines[engine])}catch{toast('Saved for this session only.')}
 };
 for(const [id,name] of [['serper','Serper'],['anthropic','Anthropic']])for(const action of ['save','remove'])$('#'+id+'-'+action).onclick=async()=>{
  const key=$('#'+id+'-key');
  try{
   if(action==='remove'&&!await confirmAction('Remove '+name+' key?','Remove this key from the selected credential store?'))return;
   await api('/api/credentials/'+id,action==='save'?{method:'POST',body:JSON.stringify({secret:key.value.trim()})}:{method:'DELETE'});
   key.value='';toast(name+(action==='save'?' key saved.':' key removed.'))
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
 const btn=$("#vi-web"),input=composerInput();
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
   if(await checkAccess()){await refreshModels(false);setOrbState('idle');toast('Vault unlocked. You can send your message.');composerInput()?.focus()}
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
  if(text.includes('```'))formattedParts(view,text);else paragraphs(view,text)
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
// `Add` holds the files and the emoji: arrows move between them, Escape gives the focus back.
function bindAddMenu(){
 const add=$('#vi-add'),menu=$('#vi-add-menu');
 if(!add||!menu)return;
 menu.addEventListener('toggle',e=>{
  const open=e.newState==='open';add.setAttribute('aria-expanded',String(open));
  if(!open)return;
  const r=add.getBoundingClientRect();
  menu.style.left=Math.max(6,Math.min(innerWidth-menu.offsetWidth-6,r.left))+'px';
  menu.style.top=Math.max(6,r.top-menu.offsetHeight-8)+'px'
 });
 menu.onkeydown=e=>{
  if(!['ArrowUp','ArrowDown'].includes(e.key))return;
  e.preventDefault();
  const items=[...menu.querySelectorAll('[role=menuitem]')];
  items[(items.indexOf(document.activeElement)+(e.key==='ArrowDown'?1:-1)+items.length)%items.length].focus()
 };
}
function bindEmoji(input){
 const trigger=$('#vi-emoji'),picker=$('#emoji-picker'),add=$('#vi-add');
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
  const r=add.getBoundingClientRect(),w=picker.offsetWidth,h=picker.offsetHeight;
  picker.style.left=Math.max(6,Math.min(innerWidth-w-6,r.right-w))+'px';
  picker.style.top=Math.max(6,Math.min(innerHeight-h-6,r.top-h-8))+'px'
 }
 const observer=new ResizeObserver(position);
 picker.addEventListener('toggle',e=>{
  const open=e.newState==='open';trigger.setAttribute('aria-expanded',String(open));
  if(open){observer.observe(document.documentElement);observer.observe(picker);position()}else observer.disconnect()
 });
 trigger.onclick=()=>{$('#vi-add-menu').hidePopover();picker.showPopover()};
 picker.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();picker.hidePopover();add.focus()}});
 picker.onbeforetoggle=e=>{
  if(e.newState!=='open')return
  tabs.replaceChildren();
  for(const name of [...(recent.length?['Recent']:[]),...Object.keys(groups)]){
   const tab=document.createElement('button');tab.type='button';tab.textContent=name;tab.onclick=()=>draw(name);tabs.append(tab)
  }
  draw('Smileys');requestAnimationFrame(()=>{if(picker.matches(':popover-open'))position()})
 }
}

function bindComposerKeys(){const input=composerInput();if(!input)return;bindWeb();bindAddMenu();bindEmoji(input);const resize=()=>{input.style.height="auto";input.style.height=`${Math.min(input.scrollHeight+2,168)}px`};input.addEventListener("input",resize);input.addEventListener("keydown",event=>{if(event.key!=="Enter"||event.shiftKey||event.isComposing||event.keyCode===229)return;event.preventDefault();if(!state.sending)input.form.requestSubmit()});resize()}
function credentialLabel(kind){return "Checking credential store…"}
function gmAutoOrder(){try{const v=localStorage.getItem('vi.gm.autoOrder');if(['local','local-only'].includes(v))return v}catch{}return 'cloud'}
async function bindSettings(){
 const autoSelect=$('#gm-auto-order');
 if(autoSelect){autoSelect.value=gmAutoOrder();autoSelect.onchange=()=>{try{localStorage.setItem('vi.gm.autoOrder',autoSelect.value)}catch{toast('Could not save routing preference.')}};}
 const gmSelect=$('#gm-profile');
 if(gmSelect){
  try{gmSelect.value=localStorage.getItem('vi.gm.profile')||'Balanced'}catch{}
  if(!gmSelect.value)gmSelect.value='Balanced';
  foldValue(gmSelect,gmSelect.value);
  gmSelect.onchange=()=>{foldValue(gmSelect,gmSelect.value);try{localStorage.setItem('vi.gm.profile',gmSelect.value)}catch{toast('Could not save generation profile.')}};
 }
 serviceUI.settings();const mode=$('#wt-mode');mode.value=dockPrefs.mode;const modeValue=()=>foldValue(mode,mode.selectedOptions[0]?.textContent||'');modeValue();mode.onchange=()=>{dockMode(mode.value);modeValue()};webPreferences();let s={watcher_enabled:false,credential_storage_mode:"encrypted_vault",voice_preferences:{},encrypted_vault:{exists:false,unlocked:false,algorithm:"scrypt + AES-256-GCM"},model_tool_permissions:{}};try{s=await api("/api/settings");if(!$("#watcher-enabled"))return;vaultNotice(s);$("#watcher-enabled").checked=s.watcher_enabled;foldValue($("#watcher-enabled"),s.watcher_enabled?"Enabled":"Paused");foldValue($("#owui-key"),s.openwebui_credential_saved===true?"Key saved":s.openwebui_credential_saved===false?"No key":"");$("#credential-storage").value=s.credential_storage_mode||"encrypted_vault";state.voicePrefs={auto_play:s.voice_preferences?.auto_play===true,speed:Number(s.voice_preferences?.speed||1),voices:s.voice_preferences?.voices||{}};$("#owui-key").placeholder=s.openwebui_credential_saved===null?"Unlock vault to check saved key":s.openwebui_credential_saved?"A key is saved in secure storage":"No key saved";$("#bridge-key").placeholder=s.bridge_credential_saved===null?"Unlock vault to check saved key":s.bridge_credential_saved?"A key is saved in secure storage":"No key saved";$("#vault-confirm-wrap").hidden=s.encrypted_vault.exists;$("#vault-password-confirm").required=!s.encrypted_vault.exists;$("#vault-create").hidden=s.encrypted_vault.exists;$("#vault-unlock").hidden=!s.encrypted_vault.exists;$("#vault-lock").disabled=!s.encrypted_vault.unlocked;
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
 renderVaultStatus(s)}catch(e){toast(e.message)}$('.quiet-close')?.closest('.settings-fold').remove();$('#tool-model-permissions')?.closest('.settings-fold')?.after(foldCard(quietCloseCard()));$("#save-owui").onclick=()=>saveCredential("openwebui");$("#clear-owui").onclick=()=>clearCredential("openwebui");$("#save-bridge").onclick=()=>saveCredential("bridge");$("#clear-bridge").onclick=()=>clearCredential("bridge");$("#vault-create").onclick=createVault;$("#vault-unlock").onclick=unlockVault;$("#vault-lock").onclick=lockVault;$("#credential-storage").onchange=async e=>{const previous=e.target.value;try{const result=await api("/api/settings",{method:"POST",body:JSON.stringify({credential_storage_mode:e.target.value})});e.target.value=result.credential_storage_mode;renderVaultStatus(result);toast("Credential storage preference saved.");bindSettings()}catch(error){e.target.value=previous;toast(error.message)}};$("#settings-refresh-models").onclick=async()=>{try{const models=await requestModels(true);if(!models)return;$("#model-summary").textContent=`${models.length} accessible model${models.length===1?"":"s"} found.`;bindToolSettings(s);bindVoiceSettings()}catch{}};$("#watcher-enabled").onchange=async e=>{try{const status=await api("/api/settings",{method:"POST",body:JSON.stringify({watcher_enabled:e.target.checked})});foldValue(e.target,status.watcher_enabled?"Enabled":"Paused");if($("#watcher-state"))$("#watcher-state").textContent=status.watcher_enabled?"Enabled":"Paused";if($("#watcher-dot"))$("#watcher-dot").className="status-dot";if($("#status-watcher"))$("#status-watcher").textContent=`Watcher · ${status.watcher_enabled?"Enabled":"Paused"}`;if(status.watcher_enabled)startWatcherPolling();else stopWatcherPolling();toast(status.watcher_enabled?"Watcher enabled.":"Watcher paused.")}catch(error){e.target.checked=!e.target.checked;toast(error.message)}};bindToolSettings(s);bindVoiceSettings();$("#import-legacy").onclick=()=>$("#legacy-import-file").click();$("#legacy-import-file").onchange=importLegacy;$("#export-legacy-help").onclick=()=>toast("Open the original widget at http://127.0.0.1:8766 and use its history export in the browser developer console. See LEGACY-IMPORT.md.")}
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
// A copy of the sign-in V, laid over the page, flies to the Dashboard while the page waits underneath, ready.
// A click, a key or a resized window ends the flight at once, and does nothing else.
function viFlight(portrait){
 if(!portrait||window.viAppearance.reduced())return null;
 const app=$('#app'),box=portrait.viewBox.baseVal,from=portrait.getBoundingClientRect();
 const scale=Math.min(from.width/box.width,from.height/box.height),width=box.width*scale,height=box.height*scale;
 const x=from.x+from.width/2,y=from.y+from.height/2;
 const layer=document.createElement('div'),copy=portrait.cloneNode(true);
 layer.className='vi-flight';layer.setAttribute('aria-hidden','true');
 Object.assign(copy.style,{left:x-width/2+'px',top:y-height/2+'px',width:width+'px',height:height+'px'});
 layer.append(copy);document.body.append(layer);app.style.opacity='0';
 let frame,over=false;
 const end=()=>{
  if(over)return;over=true;cancelAnimationFrame(frame);layer.remove();
  window.removeEventListener('keydown',key,true);window.removeEventListener('resize',end);
  app.style.opacity='';app.animate([{opacity:0},{opacity:1}],200);
 };
 const key=e=>{e.preventDefault();e.stopImmediatePropagation();end()};
 window.addEventListener('keydown',key,true);window.addEventListener('resize',end);
 layer.onclick=end;layer.oncontextmenu=e=>{e.preventDefault();end()};
 // The place is read at every frame: the Dashboard may still be settling.
 const land=()=>{
  let start;
  const step=now=>{
   const place=$('.daily-hologram svg')?.getBoundingClientRect();
   start??=now;const t=Math.min(1,(now-start)/1200),eased=t<.5?4*t**3:1-(2-2*t)**3/2;
   if(!place?.width)return end();
   const k=1+(place.width/width-1)*eased;
   copy.style.transform=`translate(${(place.x+place.width/2-x)*eased}px,${(place.y+place.height/2-y)*eased}px) scale(${k})`;
   frame=requestAnimationFrame(t<1?step:end);
  };
  if(!over)frame=requestAnimationFrame(step);
 };
 return {land,end};
}
async function welcome(){
 const screen=$('#vi-entry'),form=$('#vi-entry form'),input=$('#entry-key'),note=$('#entry-note'),go=$('#entry-go'),eye=$('#entry-eye');
 const reveal=shown=>{input.type=shown?'text':'password';const label=shown?'Hide password':'Show password';eye.setAttribute('aria-pressed',String(shown));eye.setAttribute('aria-label',label);eye.title=label};
 eye.onmousedown=e=>e.preventDefault();
 eye.onclick=()=>reveal(input.type==='password');
 $('#entry-face').innerHTML=signInFace();
 const title=$('#vi-entry h1'),fallback='Welcome back, Flo';
 let retry=false,unlocked=false;
 async function probe(){
  go.disabled=true;note.textContent='Checking vault…';
  try{
   const status=await api('/api/chat/access');
   if(!status.locked)return true;
   title.textContent=status.entry_greeting||fallback;
   retry=false;input.hidden=eye.hidden=false;input.required=true;go.textContent='Unlock';
   note.textContent='';input.focus();
  }catch{
   title.textContent||=fallback;retry=true;input.hidden=eye.hidden=true;input.required=false;go.textContent='Try again';
   note.textContent='Vi Studio is not responding. Check the local server.';
  }
  go.disabled=false;return false
 }
 if(await probe()){screen.remove();$('#app').hidden=false;return null}
 await new Promise(resolve=>{
  form.onsubmit=async e=>{
   e.preventDefault();if(go.disabled)return;
   if(retry){if(await probe())resolve();return}
   go.disabled=true;input.disabled=true;go.textContent='Unlocking…';note.textContent='';note.classList.remove('refused');reveal(false);
   try{
    await vaultRequest('unlock',input.value);
    input.value='';unlocked=true;resolve()
   }catch(error){
    input.value='';input.disabled=false;go.disabled=false;go.textContent='Unlock';
    note.textContent=error.status===403?'Could not unlock. Check your vault password.':error.message;
    note.classList.add('refused');input.focus()
   }
  }
 });
 const flight=unlocked?viFlight($('#entry-face svg')):null;
 screen.remove();$('#app').hidden=false;
 return flight;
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
// What the floating buttons take at the bottom of the window: see --dock-space in shell.css.
const dockSpace=()=>parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--dock-space'))||0;
// Under this width, the monitor is one icon: the same limit as in shell.css.
const smallMonitor=globalThis.matchMedia?matchMedia('(max-width:820px)'):{matches:false};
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
 button.title=label;button.setAttribute('aria-label',smallMonitor.matches?'Toggle system monitor':label);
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
 smallMonitor.addEventListener?.('change',updateMonitorLabel);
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
  const maxW=Math.max(1,innerWidth-12),maxH=Math.max(1,innerHeight-dockSpace()-6);
  const w=clip(box.w,Math.min(230,maxW),maxW),h=clip(box.h,Math.min(142,maxH),maxH);
  const x=clip(box.x,6,innerWidth-w-6),y=clip(box.y,6,innerHeight-h-dockSpace());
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
   const w=Math.min(410,Math.max(1,innerWidth-12)),h=Math.min(440,Math.max(1,innerHeight-dockSpace()-6));
   box={x:Math.max(6,innerWidth-w-14),y:Math.max(6,innerHeight-h-dockSpace()),w,h};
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
   const mx=Math.max(1,innerWidth-12),my=Math.max(1,innerHeight-dockSpace()-6);
   box={...b};
   if(dir==='move'){box.x+=dx;box.y+=dy}
   else{
    if(dir.includes('e'))box.w=clip(b.w+dx,Math.min(230,mx),innerWidth-b.x-6);
    if(dir.includes('s'))box.h=clip(b.h+dy,Math.min(142,my),innerHeight-b.y-dockSpace());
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
function bindGlobal(){document.addEventListener("visibilitychange",()=>document.documentElement.classList.toggle("vi-background",document.hidden));document.addEventListener("keydown",e=>{if(e.key==="Escape"&&talkMode)endTalk()});document.addEventListener("visibilitychange",()=>{if(document.hidden)endTalk()});$$("[data-icon]").forEach(n=>n.innerHTML=art27[n.dataset.icon]?line27(n.dataset.icon):"•");document.addEventListener("click",e=>{const route=e.target.closest("[data-route]")?.dataset.route;if(route){if(route==="settings"||route==="assistant"||["dashboard","writer","game-master","library"].includes(route)){state.route=route;render();$("#main-content").focus()}}const close=e.target.closest("[data-close-dialog]")?.dataset.closeDialog;if(close)$(`#${close}`).close()});document.addEventListener("visibilitychange",()=>{if(document.hidden){setOrbState("sleeping");if(state.voiceMode==="recording")stopVoiceRecording();if(briefingReset)stopAssistantAudio();else if(state.audio&&!state.audio.paused)state.audio.pause()}else{setOrbState("idle");if(state.route==="assistant")loadChats()}})}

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
 const currentPlayback=state.speechWait=playbackEpoch,prefs=state.voicePrefs;
 const voice=(prefs.voices||{})[modelId]||state.voices[0]||'af_heart';
 const controlNode=button?.closest('.message')||(source==='assistant'?[...document.querySelectorAll('.message.assistant')].at(-1):null);
 const label=(icon,title)=>{if(button){button.innerHTML=iconSvg(icon);button.title=title;button.setAttribute('aria-label',title)}};
 const failed=error=>{
  if(currentPlayback!==playbackEpoch)return;
  const problem='Voice playback unavailable: '+error.message;
  stopAssistantAudio();endTalk(problem);label('listen','Read aloud');setOrbState('warning');
  toast(problem);
 };
 try{
  const blob=await window.viAudio.synthesize('assistant',text,voice);
  if(currentPlayback===playbackEpoch)state.speechWait=null;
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
   if(talkMode&&!state.talkMuted&&!button&&!document.hidden&&state.route==='assistant'&&state.voiceMode==='idle'&&!webOn)listenTalk();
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
  // A click on the button itself already reads it.
  if(e.target.closest?.('button')?.textContent!=='Read briefing')window.viReadBriefing?.();
 },{once:true,capture:true});
}
function attachHistoricalAudio(){document.querySelectorAll(".message.assistant").forEach(node=>{const text=node.querySelector(".message-content")?.textContent;if(text&&!node.querySelector(".message-audio"))attachAudioControls(node,text,node.querySelector(".role")?.textContent)})}
async function loadKokoroVoices(){const select=$("#voice-select"),status=$("#voice-settings-status");try{const data=await api("/api/voice/voices");const values=data.voices||data.data||[];state.voices=values.map(v=>typeof v==="string"?v:v?.id||v?.name).filter(Boolean);select.replaceChildren(...state.voices.map(name=>new Option(name,name)));const model=$("#voice-assistant")?.value||state.model;select.value=state.voicePrefs.voices?.[model]||state.voices[0]||"";status.textContent=state.voices.length?`${state.voices.length} Kokoro voices available.`:"Kokoro returned no voices."}catch(error){select.replaceChildren(new Option("Voice service unavailable",""));status.textContent=`Kokoro is unavailable: ${error.message}`}}
function saveVoicePreferences(){return api("/api/settings",{method:"POST",body:JSON.stringify({voice_preferences:state.voicePrefs})})}
async function bindVoiceSettings(){const models=state.models||[];const assistantSelect=$("#voice-assistant");assistantSelect.replaceChildren(...models.map(m=>new Option(m.name,m.id)));if(!models.length)assistantSelect.add(new Option("No models loaded",""));assistantSelect.value=state.model||models[0]?.id||"";$("#voice-auto-play").checked=state.voicePrefs.auto_play===true;const voiceValue=()=>foldValue($("#voice-speed"),($("#voice-auto-play")?.checked?"Auto-play on":"Auto-play off")+" · "+($("#voice-speed")?.selectedOptions[0]?.textContent||""));$("#voice-speed").closest(".settings-fold").onchange=voiceValue;$("#voice-speed").value=String(state.voicePrefs.speed||1);voiceValue();assistantSelect.onchange=()=>{const model=assistantSelect.value;$("#voice-select").value=state.voicePrefs.voices?.[model]||state.voices[0]||""};$("#voice-select").onchange=async()=>{const model=assistantSelect.value;state.voicePrefs.voices={...(state.voicePrefs.voices||{}),[model]:$("#voice-select").value};try{await saveVoicePreferences()}catch(e){toast(e.message)}};$("#voice-auto-play").onchange=async()=>{state.voicePrefs.auto_play=$("#voice-auto-play").checked;try{await saveVoicePreferences()}catch(e){toast(e.message)}};$("#voice-speed").onchange=async()=>{state.voicePrefs.speed=Number($("#voice-speed").value);try{await saveVoicePreferences()}catch(e){toast(e.message)}};$("#voice-preview-button").onclick=()=>playAssistantAudio("Hello. This is a preview of the selected Vi Studio voice.",assistantSelect.value);loadKokoroVoices()}
function renderConnectionDiagnostics(payload){const host=$("#diagnostic-list"),items=payload.connections||{},labels={openwebui:"Open WebUI",ollama:"Ollama",vi_bridge:"Vi Bridge",kokoro:"Kokoro",whisper:"Whisper",vi_system_monitor:"Vi System Monitor",credential_storage:"Credential storage",selected_model:"Selected model",desktop_control:"Desktop control"};host.replaceChildren();for(const [key,label] of Object.entries(labels)){const item=items[key]||{status:"not_tested"},row=document.createElement("div"),dot=document.createElement("span"),name=document.createElement("span"),detail=document.createElement("small");row.className="diagnostic-row";dot.className=`diagnostic-dot ${["online","enabled","available"].includes(item.status)?"green":["error","unauthorized"].includes(item.status)?"red":["limited","unavailable","credential_missing"].includes(item.status)?"orange":"grey"}`;dot.setAttribute("aria-hidden","true");name.textContent=label;detail.textContent=key==="selected_model"&&item.id?`${item.id} · ${item.message||item.status}`:item.message||item.status.replaceAll("_"," ");row.append(dot,name,detail);host.append(row)}}
async function bindToolSettings(settings){const host=$("#tool-model-permissions"),modelSelect=$("#tool-model"),appSelect=$("#tool-application");let perms=settings.model_tool_permissions||{};host.replaceChildren();
const activeModels=new Set([state.model,document.querySelector('#ask-vi-panel .presence select')?.value].filter(Boolean));
const hint=document.createElement('p');hint.textContent='Active models first · Enable Application control for desktop commands and System monitor for live readings.';host.append(hint);
modelSelect.replaceChildren(...state.models.map(m=>new Option(m.name,m.id)));if(!state.models.length)modelSelect.add(new Option("Refresh models first",""));const viModels=state.models.filter(m=>["vi","vi (clone)"].includes(String(m.name).trim().toLocaleLowerCase())).map(m=>({id:m.id,name:m.name}));if(!settings.vi_permissions_initialized&&viModels.length===2){try{const granted=await api("/api/settings",{method:"POST",body:JSON.stringify({initialize_vi_permissions:true,vi_models:viModels})});perms=granted.model_tool_permissions||perms;state.modelToolPermissions=perms;settings.vi_permissions_initialized=granted.vi_permissions_initialized===true;settings.model_tool_permissions=perms}catch(e){toast(`Could not initialize Vi model permissions: ${e.message}`)}}const savedDesktopModel=settings.desktop_action_model||"";const preferredVi=viModels.find(m=>m.name.trim().toLocaleLowerCase()==="vi")?.id||"";modelSelect.value=state.models.some(m=>m.id===savedDesktopModel)?savedDesktopModel:preferredVi;if(!modelSelect.value&&savedDesktopModel)modelSelect.add(new Option(`${savedDesktopModel} (unavailable)`,savedDesktopModel));if(!modelSelect.value&&!preferredVi)modelSelect.add(new Option("Select a model",""));if(!settings.desktop_action_model&&preferredVi){try{await api("/api/settings",{method:"POST",body:JSON.stringify({desktop_action_model:preferredVi})});settings.desktop_action_model=preferredVi}catch(e){toast(`Could not save the default desktop model: ${e.message}`)}}modelSelect.onchange=async()=>{try{await api("/api/settings",{method:"POST",body:JSON.stringify({desktop_action_model:modelSelect.value})});settings.desktop_action_model=modelSelect.value;toast("Desktop action model saved.")}catch(e){toast(e.message);modelSelect.value=settings.desktop_action_model||preferredVi}};for(const model of [...state.models].sort((a,b)=>Number(activeModels.has(b.id))-Number(activeModels.has(a.id)))){const row=document.createElement("div");row.className="tool-permission-row";const title=document.createElement("strong");title.textContent=model.name+(activeModels.has(model.id)?" · Active":"");title.title=model.id;const monitor=document.createElement("label"),monitorInput=document.createElement("input");monitorInput.type="checkbox";monitorInput.checked=perms[model.id]?.system_monitor===true;monitor.append(monitorInput,document.createTextNode(" System monitoring"));const actions=document.createElement("label"),actionsInput=document.createElement("input");actionsInput.type="checkbox";actionsInput.checked=perms[model.id]?.application_control===true;actions.append(actionsInput,document.createTextNode(" Application control"));let queue=window.viPermissionQueue||Promise.resolve();const save=async()=>{const next={...(settings.model_tool_permissions||{}),[model.id]:{system_monitor:monitorInput.checked,application_control:actionsInput.checked}};try{const saved=await api("/api/settings",{method:"POST",body:JSON.stringify({model_tool_permissions:next})});settings.model_tool_permissions=saved.model_tool_permissions;state.modelToolPermissions=saved.model_tool_permissions;toast("Model tool permissions saved.")}catch(e){const previous=settings.model_tool_permissions?.[model.id];monitorInput.checked=!!previous?.system_monitor;actionsInput.checked=!!previous?.application_control;toast(e.message)}};monitorInput.onchange=actionsInput.onchange=()=>{window.viPermissionQueue=(window.viPermissionQueue||queue).then(save,save)};row.append(title,monitor,actions);host.append(row)}$("#tools-refresh").onclick=async()=>{if(vaultClosed(settings)){$("#vault-notice button")?.click();return}try{const data=await api("/api/tools");appSelect.replaceChildren(...data.applications.map(a=>new Option(`${a.name} · ${a.permission}`,a.id)));const toolText=data.openwebui_tools.map(t=>t.id).join(", ")||"No Open WebUI tools found";const legacyStatus=data.status.openwebui_tools==="online"?(data.legacy_monitor_available?"available":"not found in tool list"):`could not be checked (${data.status.openwebui_tools})`;$("#tools-status").textContent=`Open WebUI tools: ${toolText}. Vi Bridge: ${data.status.bridge}. Legacy monitor tool: ${legacyStatus}. ${data.applications.length} applications listed.`;setOrbState("idle")}catch(e){$("#tools-status").textContent=`Tool refresh failed: ${e.message}`}};$("#tools-test").onclick=async()=>{const host=$("#diagnostic-list");if(vaultClosed(settings)){host.replaceChildren();$("#tools-status").textContent="Vault locked. Unlock before testing saved credentials.";$("#vault-notice button")?.click();return}host.innerHTML="<div class=\"empty-state\">Testing local connections…</div>";try{const data=await api("/api/tools/test",{method:"POST",body:JSON.stringify({})});renderConnectionDiagnostics(data);$("#tools-status").textContent="Connection test completed. Credentials are never shown.";setOrbState(Object.values(data.connections||{}).some(v=>["error","unavailable","unauthorized"].includes(v.status))?"warning":"idle")}catch(e){host.textContent=`Connection test failed: ${e.message}`;setOrbState("error")}};for(const [id,action] of [["app-open","open"],["app-close","close"]])$("#"+id).onclick=async()=>{const modelId=modelSelect.value,appId=appSelect.value;if(!modelId||!appId){toast("Select a model and an available application first.");return}if(settings.model_tool_permissions?.[modelId]?.application_control!==true){toast("Enable application control for this model first.");return}if(!(action==="close"&&(await api('/api/settings')).quiet_close?.includes(appId))&&!await confirmAction(`${action==="open"?"Open":"Close"} application?`,`Send a ${action} request to Vi Bridge for ${appSelect.selectedOptions[0]?.textContent}?`))return;setOrbState("executing");try{const result=await api("/api/tools/application",{method:"POST",body:JSON.stringify({model_id:modelId,app_id:appId,action})});viFx.action({action,application:result.application});$("#app-action-status").textContent=`Vi Bridge confirmed the ${action} request for ${result.application}.`;setOrbState("idle")}catch(e){$("#app-action-status").textContent=`Action failed: ${e.message}`;setOrbState("error")}}}
function bindVoiceRecorder(){const button=$("#voice-record");if(!button)return;const preview=$("#voice-preview");if(preview)window.viAudio?.trackVoice(preview);const release=e=>{if(state.heldPointer!==e.pointerId)return;state.heldPointer=null;const held=performance.now()-state.holdStarted;if(state.gestureStarted&&held>=350&&state.voiceMode==="recording")stopVoiceRecording();else if(state.gestureStarted&&held>=350&&state.voiceMode==="starting")state.stopOnStart=true;else if(!state.gestureStarted&&state.voiceMode==="recording")stopVoiceRecording();state.gestureStarted=false};button.onpointerdown=e=>{if(e.button!==0)return;e.preventDefault();state.heldPointer=e.pointerId;state.holdStarted=performance.now();state.gestureStarted=state.voiceMode==="idle";if(state.voiceMode==="idle")startVoiceRecording();else if(state.voiceMode==="recording")state.gestureStarted=false};button.onpointerup=release;window.onpointerup=release;window.onpointercancel=e=>{if(state.heldPointer===e.pointerId){state.heldPointer=null;if(state.voiceMode==="recording")stopVoiceRecording()}};button.onclick=e=>{if(e.detail!==0)return;if(state.voiceMode==="idle")startVoiceRecording();else if(state.voiceMode==="recording")stopVoiceRecording()};$("#voice-stop").onclick=stopVoiceRecording;$("#voice-cancel").onclick=cancelVoiceRecording;$("#voice-transcribe").onclick=()=>transcribeVoice(false);$("#voice-send").onclick=()=>state.voiceMode==="preview"?transcribeVoice(true):sendVoiceTranscript()}
async function startVoiceRecording(){if(window.viAudio?.capturing())return;if(state.talkMuted)showTalkMuted(false);if(state.voiceMode!=="idle"||!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder){const problem="Voice recording is not supported in this browser context.";toast(problem);return problem}const session=++state.voiceSession;window.viAudio?.hold("assistant-mic",true);window.viEndWidgetVoice?.();stopAssistantAudio();state.voiceMode="starting";state.voiceChunks=[];state.recordingCancelled=false;state.stopOnStart=false;$("#voice-transcript").value="";$("#voice-transcript-wrap").hidden=true;$("#voice-send").disabled=false;$("#voice-transcribe").disabled=false;$("#voice-send").textContent="Transcribe & Send";$("#voice-send").onclick=()=>state.voiceMode==="preview"?transcribeVoice(true):sendVoiceTranscript();$("#voice-panel").hidden=false;composerInput().form.classList.add("voice-recording");$("#voice-state").textContent="Requesting microphone permission…";try{const stream=await navigator.mediaDevices.getUserMedia({audio:true});if(session!==state.voiceSession){stream.getTracks().forEach(t=>t.stop());return}state.micStream=stream;state.audioContext=new AudioContext();await state.audioContext.resume();if(session!==state.voiceSession)return;const analyser=state.audioContext.createAnalyser();analyser.fftSize=512;state.audioContext.createMediaStreamSource(state.micStream).connect(analyser);const values=new Uint8Array(analyser.fftSize),canvas=$("#voice-waveform"),ctx=canvas.getContext("2d");state.recorder=new MediaRecorder(state.micStream);state.recorder.ondataavailable=event=>{if(event.data.size)state.voiceChunks.push(event.data)};state.recorder.onstop=()=>{if(session!==state.voiceSession)return;releaseMicResources();if(state.recordingCancelled||session!==state.voiceSession){return}if(!state.voiceChunks.length){cancelVoiceRecording();return}const blob=new Blob(state.voiceChunks,{type:state.recorder.mimeType||"audio/webm"});if(state.voiceUrl)URL.revokeObjectURL(state.voiceUrl);state.voiceUrl=URL.createObjectURL(blob);$("#voice-preview").src=state.voiceUrl;$("#voice-preview").hidden=false;$("#voice-state").textContent="Preview recording";$("#voice-stop").hidden=true;$("#voice-transcribe").hidden=false;$("#voice-send").hidden=false;state.voiceMode="preview";setOrbState("idle");if(talkMode)transcribeVoice(true)};state.recorder.onerror=()=>{releaseMicResources();state.voiceStateError=true;state.voiceMode="idle";const problem="Recording failed. Check microphone permissions.";if(talkMode)endTalk(problem);$("#voice-state").textContent=problem;setOrbState("error")};state.recorder.start(200);state.voiceStarted=performance.now();state.voiceMode="recording";$("#voice-state").textContent="Recording · hold to preview or click once for hands-free recording";$("#voice-stop").hidden=false;$("#voice-transcribe").hidden=true;$("#voice-send").hidden=true;setOrbState("listening");if(talkMode)watchSpeechEnd(analyser,()=>{if(talkMode&&state.voiceMode==="recording")stopVoiceRecording()},()=>talkMode&&state.voiceMode==="recording"&&session===state.voiceSession);if(state.stopOnStart)stopVoiceRecording();const draw=()=>{if(state.voiceMode!=="recording")return;analyser.getByteTimeDomainData(values);let energy=0;for(const sample of values)energy+=Math.abs(sample-128);document.documentElement.style.setProperty("--vi-audio-level",String(Math.min(1,energy/values.length/18)));ctx.clearRect(0,0,canvas.width,canvas.height);ctx.strokeStyle="#71b8ff";ctx.lineWidth=2;ctx.beginPath();for(let i=0;i<values.length;i++){const x=i*canvas.width/values.length,y=values[i]/255*canvas.height;i?ctx.lineTo(x,y):ctx.moveTo(x,y)}ctx.stroke();const seconds=Math.floor((performance.now()-state.voiceStarted)/1000);$("#voice-duration").textContent=`${String(Math.floor(seconds/60)).padStart(2,"0")}:${String(seconds%60).padStart(2,"0")}`;state.voiceFrame=requestAnimationFrame(draw)};draw()}catch(error){if(session!==state.voiceSession)return;releaseMicResources();state.voiceMode="idle";composerInput()?.form.classList.remove("voice-recording");$("#voice-state").textContent=error.name==="NotAllowedError"?"Microphone permission denied. Allow microphone access for Brave and reload Vi Studio.":error.name==="NotFoundError"?"No microphone was found.":`Microphone unavailable: ${error.message}`;setOrbState("error");return $("#voice-state").textContent}}
function releaseMicResources(){cancelAnimationFrame(state.voiceFrame);if(state.micStream){state.micStream.getTracks().forEach(track=>track.stop());state.micStream=null}if(state.audioContext){state.audioContext.close().catch(()=>{});state.audioContext=null}window.viAudio?.hold("assistant-mic",false)}
function stopVoiceRecording(){if(state.voiceMode==="starting")return;if(state.voiceMode!=="recording")return;state.voiceMode="stopping";$("#voice-stop").disabled=true;state.recorder.stop();$("#voice-stop").disabled=false}
function cancelVoiceRecording(){state.recordingCancelled=true;state.voiceSession++;if(state.recorder&&["recording","starting","stopping"].includes(state.voiceMode)){state.voiceMode="cancelled";try{if(state.recorder.state!=="inactive")state.recorder.stop()}catch{}releaseMicResources()}state.voiceMode="idle";state.voiceChunks=[];releaseMicResources();if(state.voiceUrl){URL.revokeObjectURL(state.voiceUrl);state.voiceUrl=null}$("#voice-panel").hidden=true;$("#voice-preview").pause();$("#voice-preview").removeAttribute("src");$("#voice-preview").hidden=true;composerInput().form.classList.remove("voice-recording");setOrbState("idle")}
async function transcribeVoice(sendAfter){talkTurns++;try{await transcribeTake(sendAfter)}finally{talkTurns--}}
async function transcribeTake(sendAfter){const activeTurn=state.voiceSession;if(!state.voiceUrl)return;const button=$("#voice-transcribe");button.disabled=true;$("#voice-send").disabled=true;$("#voice-state").textContent="Transcribing with local Open WebUI Whisper…";try{const fd=new FormData();fd.append("file",await(await fetch(state.voiceUrl)).blob(),"recording.webm");const response=await fetch("/api/voice/transcribe",{method:"POST",body:fd});const data=await response.json();if(activeTurn!==state.voiceSession)return;if(!response.ok)throw Error(data.error?.message||"Whisper transcription failed.");$("#voice-transcript").value=(data.text||"").trim();if(!$("#voice-transcript").value)throw Error("No speech was detected.");viFx.log("Whisper · Transcript ready");$("#voice-transcript-wrap").hidden=false;$("#voice-state").textContent="Review or edit the transcription before sending.";state.voiceMode="transcribed";$("#voice-send").disabled=false;$("#voice-send").textContent="Send transcript";$("#voice-send").onclick=sendVoiceTranscript;if(sendAfter)await sendVoiceTranscript()}catch(error){if(activeTurn!==state.voiceSession)return;if(talkMode){const problem="Transcription failed. Voice chat stopped.";endTalk(problem);toast(problem);return}$("#voice-state").textContent=`Transcription failed: ${error.message}`;button.disabled=false;$("#voice-send").disabled=false}}
async function sendVoiceTranscript(){const text=$("#voice-transcript").value.trim();if(!text){toast("Transcribe the recording or enter its text first.");return}cancelVoiceRecording();if(talkMode&&window.viIsStop(text)){endTalk();return}const decision=talkMode?await voiceDecision('assistant',text,state.model):{text};
 if(decision.reply){if(!talkMode){voiceRequests.delete('assistant');return}if(talkMode)await playAssistantAudio(decision.reply,state.model);return}
 if(decision.approved&&!talkMode)return;
 if(state.route==="dashboard"){const input=composerInput();input.value=decision.text;input.form.requestSubmit();return}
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
   const beside=parseFloat(getComputedStyle(face).marginBottom)<0;
   if(!beside&&first?.matches('.message.user')&&host.childElementCount<=2&&host.clientWidth>=450&&face.offsetHeight>40){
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
  if(!field)return;
  $('#'+field.closest('[role=tabpanel]')?.getAttribute('aria-labelledby'))?.click();
  for(let box=field.closest('details');box;box=box.parentElement.closest('details'))box.open=true;
  field.scrollIntoView({block:'center'});field.focus({preventScroll:true});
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
  foldValue(list,list.querySelectorAll('[data-up=true]').length+' of '+names.length+' online');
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

async function init(){
  if(typeof window.viCore?.track!=="function" || !window.viCore.catalog?.length){
    window.viReportStartupError?.("Vi Core could not load. Quit the old Studio server, relaunch Vi Studio, then reload this page.");
    return;
  }
  bindNotes();
  installErrorClose();
  let flight;
  try{
    serviceUI.boot();flight=await welcome();
    try{viFx.boot();logWindow.boot()}catch(e){console.warn("Logs unavailable")}
    panels.boot();bindGlobal();bindWatcher();
    window.viMusic?.boot();
    api("/api/build").then(result=>{
      if(result.build!=="vi-studio-23")throw Error();
    }).catch(()=>toast("Restart Vi Studio to load R2.3."));
    render();flight?.land();
    // Keep the shell usable while optional local services are checked.
    await Promise.allSettled([health(),loadSettings(),requestModels(false)]);
    if(state.route==="dashboard")refreshDashboardWidgets();
    startSession().catch(e=>toast(e.message));
  }catch(error){
    flight?.end();window.viReportStartupError?.(error);
  }
}
// The scripts after this one still have to run: shell-autohide.js changes the room of the Dashboard, and a first
// visit keeps the layout made for the room it finds.
document.addEventListener('DOMContentLoaded',()=>init().catch(error=>window.viReportStartupError?.(error)));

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
    // Pulled down from where it stands, it stops at the floating buttons.
    const most=innerHeight-dockSpace()-(parseFloat(detail.style.top)||8);
    detail.style.height=Math.max(Math.min(160,most),Math.min(h,most))+'px';
    detail.style.setProperty('--watcher-height',detail.style.height);
    detail.classList.add('watcher-sized');
   };
   // The size asked for: the one on screen is still moving towards it.
   const sizeNow=()=>{const r=detail.getBoundingClientRect(),sized=detail.classList.contains('watcher-sized');
    return {w:sized&&parseFloat(detail.style.width)||r.width,h:sized&&parseFloat(detail.style.getPropertyValue('--watcher-height'))||r.height}};
   const saveSize=()=>{try{localStorage.setItem(sizeKey,JSON.stringify(sizeNow()))}catch{}};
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
    e.preventDefault();const {w,h}=sizeNow();
    setSize(w+(e.key==='ArrowRight'?16:e.key==='ArrowLeft'?-16:0),h+(e.key==='ArrowDown'?16:e.key==='ArrowUp'?-16:0));saveSize();
   };

   let drag=null;
   const clamp=(x,y)=>{
    const r=detail.getBoundingClientRect();
    detail.style.left=Math.max(4,Math.min(x,innerWidth-r.width-4))+'px';
    detail.style.top=Math.max(4,Math.min(y,innerHeight-r.height-dockSpace()))+'px';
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
  const part=(name,label)=>{const b=document.createElement('button');b.type='button';b.className=name;b.setAttribute('aria-label',label);b.title=label;clock.append(b);return b};
  const date=part('studio-date','Open calendar'),time=part('studio-time','Timer');
  date.onclick=()=>window.viPlanner.open(api,'calendar',()=>{if(state.route==='dashboard')refreshDashboardWidgets()},undefined,undefined,{view:'month'});
  time.onclick=()=>window.viTimer?.open(time);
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
    e.preventDefault();const focused=document.activeElement,from=order.indexOf(id),to=from+(e.key==='ArrowLeft'?-1:1);
    if(to<0||to>=order.length)return;
    [order[from],order[to]]=[order[to],order[from]];apply();persist();focused.focus();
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
 const count=()=>{const n=list.querySelectorAll('input:checked').length;foldValue(card,n?counted(n,'application'):'Always asks')};
 async function load(){
  try{
   const [settings,tools]=await Promise.all([api('/api/settings'),api('/api/tools')]);
   const apps=tools.applications.filter(a=>a.permission==='full_control');
   list.replaceChildren(...apps.map(a=>{
    const label=document.createElement('label'),box=document.createElement('input'),name=a.name||a.id;
    box.type='checkbox';box.checked=(settings.quiet_close||[]).includes(a.id);
    let queue=Promise.resolve();
    box.onchange=()=>{const quiet=box.checked;queue=(window.viQuietQueue||queue).then(async()=>{
     try{await saveQuietClose(a.id,quiet);count();note.textContent=quiet?name+' closes without confirmation.':'Vi asks before closing '+name+'.'}
     catch(e){box.checked=!quiet;note.textContent=e.message}
    });window.viQuietQueue=queue};
    label.append(box,document.createTextNode(' '+name));return label;
   }));
   note.textContent=apps.length?'':'No application found. Unlock the vault, start Vi Bridge, then reload.';
   if(apps.length)count();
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
 listen.innerHTML='<h2>Listening</h2><p>Click the Vi logo at the top left of the Vi widget to start or stop listening. The listening shortcut makes Vi listen for a command at once, without the wake word; press it again while Vi listens to stop.</p><label class="check-row"><input type="checkbox" role="switch" name="listening" data-ear-switch> Listening</label>'
  +'<label class="field">Listening shortcut<input class="text-input" name="hotkey" type="text" readonly placeholder="Off"></label>'
  +'<p>Select the field, then press the keys. Backspace turns the shortcut off. It works while Vi Studio has the keyboard.</p>'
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
 const heard=()=>foldValue(listen,listening.checked?'On':'Off');
 listening.onchange=async()=>{listening.disabled=true;await window.viEarToggle();listening.disabled=false;heard()};
 function show(){
  const own=Object.keys(voice.shortcuts).length;
  foldValue(card,own?own+' of your own':'Built-in only');heard();
  field('wake').value=voice.wake.join(', ');field('stop').value=voice.stop.join(', ');field('follow_up').value=voice.follow_up;field('hotkey').value=voice.hotkey;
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
   voice=saved.vi_voice;show();window.viEarHotkey(voice.hotkey);
   const ear=await api('/api/ear');
   out.textContent=ear.unknown_words.length?'Saved. Vosk does not know: '+ear.unknown_words.join(', ')+'.':done;
   return true;
  }catch(e){out.textContent=e.message;return false}finally{buttons.forEach(b=>b.disabled=false)}
 }
 const list=name=>field(name).value.split(',').map(x=>x.trim()).filter(Boolean);
 listen.querySelector('[data-save]').onclick=()=>store({...voice,wake:list('wake'),stop:list('stop'),follow_up:Number(field('follow_up').value),hotkey:field('hotkey').value},'Voice settings saved.',listenNote);
 field('hotkey').onkeydown=e=>{
  if(e.key==='Tab'||e.key==='Escape')return;
  e.preventDefault();
  if(e.key==='Backspace'||e.key==='Delete'){e.target.value='';return}
  const combo=viCombo(e);if(combo)e.target.value=combo;
 };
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
function writerKeysCard(){
 const card=document.createElement('section');card.className='card writer-keys';
 card.innerHTML='<h2>Writer</h2><label class="field">Focus shortcut<input class="text-input" name="focusKey" type="text" readonly placeholder="Off"></label><p>Select the field, then press a key from F1 to F12, or a key with Ctrl, Alt or Meta. Backspace turns the shortcut off. In an open Writer document, it enters and leaves Focus.</p>';
 const field=card.querySelector('input');field.value=focusKey();
 field.onkeydown=e=>{
  if(e.key==='Tab'||e.key==='Escape')return;
  e.preventDefault();
  const off=e.key==='Backspace'||e.key==='Delete',next=off?'':keyPress(e);
  if(!off&&!next)return;
  field.value=next;localStorage.setItem('vi.writer.focusKey',next);
 };
 return card;
}
// 'Ctrl+Q' for a key press, or '' when it cannot be a shortcut. Digits go by
// position, so that AZERTY keyboards need no Shift.
function viCombo(e){
 const key=/^Digit\d$/.test(e.code)?e.code.slice(5):e.code==='Space'?'Space':/^([a-z0-9]|f([1-9]|1[0-2]))$/i.test(e.key)?e.key.toUpperCase():'';
 if(!key||!(e.ctrlKey||e.altKey||e.metaKey))return '';
 return [e.ctrlKey&&'Ctrl',e.altKey&&'Alt',e.shiftKey&&'Shift',e.metaKey&&'Meta',key].filter(Boolean).join('+');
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
 // The widget logo is the switch; it and the Vi icon in the dock carry the same dot.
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
  const face=$('#ask-vi-panel .mini-vi');
  if(face){
   face.dataset.ear=current;face.setAttribute('aria-label',labels[current]);
   face.title=labels[current]+(heard?'\n'+heard:'')+'\nDrag or use the arrow keys to resize.';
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
  else if(ui==='quicknote'){if(arg==='open')window.viShowQuickNote();else expanded($('#vi-pocket [aria-label="Quick Note"]'),false)}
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
  else if(ui==='briefing'){route('dashboard');(await until(()=>window.viReadBriefing))()}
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
 const toggle=()=>switching=switching.then(()=>ask(current==='off'?'start':'stop'));
 // The shortcut skips the wake word; pressed while Vi listens, it stops.
 const shortcut=()=>switching=switching.then(()=>ask(current==='listening'||current==='busy'?'stop':'listen'));
 async function ask(action){
  try{
   const data=await api('/api/ear',{method:'POST',body:JSON.stringify({action})});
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
 window.viEarState=()=>current;window.viEarToggle=toggle;
 let hotkey='';
 window.viEarHotkey=combo=>{hotkey=combo};
 api('/api/settings').then(settings=>{hotkey=settings.vi_voice.hotkey}).catch(()=>{});
 // Capture phase: the shortcut works in fields and dialogs too, except in its own setting.
 document.addEventListener('keydown',e=>{
  if(!hotkey||e.defaultPrevented||e.isComposing||viCombo(e)!==hotkey||e.target.name==='hotkey')return;
  e.preventDefault();e.stopImmediatePropagation();
  if(!e.repeat)shortcut();
 },true);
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
