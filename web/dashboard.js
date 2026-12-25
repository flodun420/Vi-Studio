// The Dashboard: its widgets, the greeting, the page itself and Settings → Widget library.
let disposeDashboard;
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
// The server picks one message per run; a redraw of the Dashboard carries its entrance on.
// It welcomes the opening only: once another tab has been shown, greetingDone stays set.
let greetingSince=0,greetingDone=false;
function showGreeting(){
 const title=$('.daily-greeting h1');
 if(!title)return;
 title.parentElement.hidden=greetingDone;
 if(greetingDone||!state.greeting)return;
 greetingSince||=performance.now();
 title.textContent=state.greeting;title.style.animationDelay=(greetingSince-performance.now())+'ms';
}
function sizeGreeting(percent){document.documentElement.style.setProperty('--greeting-scale',percent/100)}
function dashboard(){
 const portrait=viFx.portrait.slice(viFx.portrait.indexOf("<svg"),viFx.portrait.indexOf("</svg>")+6).replaceAll("vxGradient","dashboardGradient");
 return `<div class="daily-dashboard"><header class="daily-head"><button class="button secondary" id="dashboard-customize" aria-expanded="false" aria-controls="dashboard-options">Customize</button><div id="dashboard-options" class="dashboard-options" hidden></div></header>
 <div class="daily-grid"><aside class="daily-column"></aside>
 <section class="daily-center" aria-label="Vi"><div class="vi-hologram vi-hologram-large daily-hologram" data-orb data-state="idle" role="img" aria-label="Vi hologram">${portrait}</div><div class="daily-greeting"><h1></h1></div></section>
 <aside class="daily-column"></aside></div>
 <form id="dashboard-compose" class="dashboard-compose">${composerParts.start}<label class="sr-only" for="dashboard-message">Message Vi</label><textarea id="dashboard-message" rows="1" maxlength="100000" placeholder="Write a message…"></textarea>${composerParts.actions}</form>${composerParts.panels}</div>`
}
// Reads the widgets again without touching the message bar, where a draft or a recording may be under way.
function refreshDashboardWidgets(){
 disposeDashboard?.();
 for(const column of $$('.daily-column'))column.replaceChildren();
 disposeDashboard=mountDashboardWidgets($('.daily-dashboard'),$('#dashboard-options'),$('#dashboard-customize'));
}
function bindDashboard(){
 const form=$('#dashboard-compose'),input=$('#dashboard-message'),options=$('#dashboard-options'),toggle=$('#dashboard-customize');
 refreshDashboardWidgets();
 showGreeting();
 bindVoiceRecorder();bindComposerKeys();bindAttachments();$('#vi-talk').onclick=beginTalk;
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
}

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
