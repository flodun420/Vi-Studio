// The Dashboard: its widgets, the greeting, the page itself and Settings → Widget library.
let disposeDashboard;
// In the display order of the default layout.
const dashboardModules=[
 {id:'weather',title:'Weather',defaultSize:'medium',defaultSide:'left',source:'weather',actions:['configure-weather'],label:'Set location',permissions:['weather'],interval:1800},
 {id:'writer',title:'Writer',defaultSize:'medium',defaultSide:'left',source:'documents',actions:['/go writer'],label:'Open Writer',permissions:['documents','navigate'],interval:0},
 {id:'loulou',title:'LouLou Tracker',defaultSize:'medium',defaultSide:'left',source:'loulou',actions:['open-loulou'],label:'Open tracker',permissions:['loulou'],interval:60},
 {id:'briefing',title:'Daily Briefing',defaultSize:'small',defaultSide:'left',source:'clock',actions:['/go assistant'],label:'Open Assistant',permissions:['clock','navigate'],interval:60},
 {id:'planner',title:'Planner',defaultSize:'medium',defaultSide:'right',source:'planner',actions:['open-planner'],label:'Open planner',permissions:['planner'],interval:60},
 {id:'tasks',title:'Tasks',defaultSize:'medium',defaultSide:'right',source:'tasks',actions:['open-tasks'],label:'Open tasks',permissions:['tasks'],interval:60},
 {id:'game',title:'Game Master',defaultSize:'medium',defaultSide:'right',source:'campaigns',actions:['/go game-master'],label:'Open Game Master',permissions:['campaigns','navigate'],interval:0},
 {id:'note',title:'Quick Note',defaultSize:'small',defaultSide:'right',source:'capture',actions:['/note'],label:'Open Quick Note',permissions:['capture','note'],interval:0}
];
const dashboardIcons={
 weather:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
 writer:'<path d="m4 16-.8 4.8L8 20l11-11-4-4zM13 7l4 4"/>',
 loulou:'<circle cx="7" cy="10" r="1.6"/><circle cx="10.5" cy="6" r="1.6"/><circle cx="14.5" cy="6" r="1.6"/><circle cx="17.5" cy="10" r="1.6"/><path d="M8 17c0-2.3 2-4.5 4.2-4.5s4.3 2.2 4.3 4.5c0 2.7-3 1.6-4.3 1.6S8 19.7 8 17z"/>',
 briefing:'<path d="M5 3h14v18H5zM8 8h8M8 12h8M8 16h5"/>',
 planner:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4m8-4v4"/>',
 tasks:'<path d="m3 6 2 2 3-3M3 17l2 2 3-3M12 7h9M12 18h9"/>',
 game:'<path d="m12 3 8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9"/>',
 note:'<path d="M5 3h14v12l-6 6H5zM19 15h-6v6M8 8h8M8 12h5"/>'
};
const dashboardSizes=[['small','Small'],['medium','Medium'],['large','Large']];
const dashboardIntervals=[['0','On open'],['60','Every minute'],['300','Every 5 minutes']];
// Read by showGreeting once the message arrives.
let placeDashboard;
// The room the Dashboard last had, so that Settings can refuse what would not fit there.
let dashboardRoom;
const noRoom='Not enough room. Make another widget smaller or hide it.';
function fitsDashboard(rows){
 return !dashboardRoom||window.viLayout.pack({...dashboardRoom,tiles:rows.filter(r=>!r.hidden)}).fits;
}
// The rows after a change to one of them; `before` moves it in front of another, null to the end.
function changedRows(rows,row,patch,before){
 const next=rows.map(r=>r===row?{...r,...patch}:r),moved=next[rows.indexOf(row)];
 if(before===undefined||before===row)return next;
 next.splice(next.indexOf(moved),1);
 next.splice(before?next.findIndex(r=>r.id===before.id):next.length,0,moved);
 return next;
}
// Enlarging, adding and moving must leave Vi its room; making smaller or hiding is always allowed.
function refused(rows,row,patch,before){
 const rank=size=>dashboardSizes.findIndex(([v])=>v===size),next=changedRows(rows,row,patch,before);
 const grows=(patch.size&&rank(patch.size)>rank(row.size))||(patch.hidden===false&&row.hidden)||(patch.side&&patch.side!==row.side)||next.some((r,i)=>r.id!==rows[i].id);
 if(!grows||patch.hidden===true||fitsDashboard(next))return false;
 toast(noRoom);return true;
}
function loadDashboardRows(area){
 return window.viLayout.load(dashboardModules,area);
}
function saveDashboardRows(rows){
 try{window.viLayout.save(rows)}catch{toast('Could not save dashboard settings.')}
}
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
 const stage=root.querySelector('.daily-stage'),center=root.querySelector('.daily-center'),greeting=root.querySelector('.daily-greeting');
 const bar=root.querySelector('.daily-bar'),form=bar.querySelector('form'),main=root.closest('main');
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
 let rows=[],drag=null,dropAt=null,noticeTimer=0,dead=false,barRoom=0,frame=0,placedFor='';
 // The room left for the tiles and Vi: it never depends on what is placed there.
 function area(){
  const box=getComputedStyle(main),gap=parseFloat(getComputedStyle(root).rowGap)||0;
  // A longer draft makes the page scroll instead of moving the tiles; so does the recorder, which lies over them.
  if(form.offsetHeight)barRoom=form.offsetHeight+parseFloat(getComputedStyle(form).marginBottom)-Math.max(0,$('#dashboard-message').offsetHeight-40);
  bar.style.minHeight=barRoom+'px';
  const height=main.clientHeight-parseFloat(box.paddingTop)-parseFloat(box.paddingBottom)-root.querySelector('.daily-head').offsetHeight-barRoom-2*gap;
  return {width:stage.clientWidth,height:Math.max(0,Math.floor(height))};
 }
 function place(){
  if(dead||!root.isConnected)return;
  const space=area(),tiles=rows.filter(r=>!r.hidden).map(({id,size,side})=>({id,size,side}));
  const scale=parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--greeting-scale'))||1;
  const apply=room=>{
   const result=window.viLayout.pack({...space,tiles,greeting:room});
   for(const t of result.tiles)Object.assign(rows.find(r=>r.id===t.id).card.style,{left:t.x+'px',top:t.y+'px',width:t.width+'px',height:t.height+'px'});
   Object.assign(center.style,{left:result.vi.x+'px',top:result.vi.y+'px',width:result.vi.width+'px'});
   center.style.setProperty('--vi-fit',result.vi.width/810);
   greeting.style.width=result.vi.width+'px';
   return result;
  };
  // The greeting keeps its room even once it has left, and takes more when it wraps.
  const room=Math.round(20+32*scale);
  let taken=Math.max(room,greeting.offsetHeight),result=apply(taken);
  if(greeting.offsetHeight>room)result=apply(taken=greeting.offsetHeight);
  dashboardRoom={...space,greeting:taken};
  stage.style.height=Math.max(space.width<700?0:space.height,result.contentHeight)+'px';
  // Under the tiles of neither side, the recorder covers none of them.
  const boxes=side=>result.tiles.filter(t=>rows.find(r=>r.id===t.id).side===side);
  const left=Math.max(0,...boxes('left').map(t=>t.x+t.width+12)),right=Math.max(0,...boxes('right').map(t=>space.width-t.x+12));
  const narrow=space.width<700||space.width-left-right<360;
  bar.style.setProperty('--zone-left',(narrow?0:left)+'px');bar.style.setProperty('--zone-right',(narrow?0:right)+'px');
  // Only later changes of size are animated, not the first placing.
  center.getBoundingClientRect();center.classList.add('vi-placed');
 }
 // Places again only when the window, the message bar or the greeting's words changed.
 function watch(){
  const space=area(),key=[space.width,space.height,greeting.textContent].join('|');
  if(key===placedFor)return;
  placedFor=key;place();
 }
 const observer=new ResizeObserver(()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(watch)});
 const fresh=localStorage.getItem('vi.dashboard.layout.v2')===null;
 rows=loadDashboardRows(area()).map(row=>({...row,m:modules.find(m=>m.id===row.id)}));
 const save=()=>saveDashboardRows(rows);
 if(fresh)save();
 function stop(r){clearTimeout(r.timer);r.request?.abort();r.request=null}
 async function refresh(r){
  stop(r);
  if(dead||document.hidden||r.hidden||!root.isConnected)return;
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
  r.card.hidden=r.hidden;r.card.dataset.size=r.size;r.card.dataset.side=r.side;
  r.life.setOpen(!r.hidden);
 }
 // The one way a tile is resized, moved or hidden. False when there is no room for it.
 function change(r,patch,before){
  if(refused(rows,r,patch,before))return false;
  const order=changedRows(rows,r,patch,before).map(x=>x.id);
  Object.assign(r,patch);rows.sort((a,b)=>order.indexOf(a.id)-order.indexOf(b.id));
  // Only a new order moves the cards: moving one takes the focus from what it holds.
  if([...stage.querySelectorAll('.daily-widget')].some((card,i)=>card!==rows[i].card))for(const x of rows)stage.append(x.card);
  sync(r);place();save();return true;
 }
 function move(r,side,before){
  if(before===r)return false;
  const done=change(r,{side},before);
  if(done)controls();
  return done;
 }
 const neighbours=r=>rows.filter(x=>x.side===r.side&&!x.hidden);
 // The message after Hide. It stays while the pointer or the focus is on it.
 const notice=document.createElement('div');notice.className='dw-notice';notice.hidden=true;root.append(notice);
 function expire(){
  clearTimeout(noticeTimer);
  noticeTimer=setTimeout(()=>{if(notice.matches(':hover,:focus-within'))expire();else notice.hidden=true},8000);
 }
 function hide(r){
  change(r,{hidden:true});controls();
  const text=document.createElement('span');text.setAttribute('role','status');notice.replaceChildren(text);
  const undo=button(notice,'Undo',()=>{
   // It goes back where it was, even if the window has shrunk since.
   notice.hidden=true;r.hidden=false;sync(r);place();save();controls();r.more.focus();
  });
  notice.hidden=false;text.textContent=r.m.title+' hidden.';undo.focus();expire();
 }
 // The `…` menu of a tile, filled with the current settings each time it opens.
 function tileMenu(r){
  const menu=document.createElement('div');menu.className='dw-menu';menu.popover='auto';menu.setAttribute('role','menu');menu.setAttribute('aria-label',r.m.title+' settings');
  const more=r.more=document.createElement('button');more.type='button';more.className='dw-more';
  more.setAttribute('aria-label','More actions for '+r.m.title);more.title='More actions';more.setAttribute('aria-haspopup','menu');more.setAttribute('aria-expanded','false');
  more.innerHTML='<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>';
  more.popoverTargetElement=menu;
  // An entry closes the menu first, so that the focus can go back to the tile.
  function item(parent,name,fn,checked){
   const b=button(parent,'',()=>{menu.hidePopover();more.focus();fn()});b.className='dw-item';b.tabIndex=-1;
   b.setAttribute('role',checked===undefined?'menuitem':'menuitemradio');
   if(checked!==undefined)b.setAttribute('aria-checked',String(checked));
   const mark=document.createElement('span');mark.setAttribute('aria-hidden','true');mark.textContent=checked?'✓':'';
   b.append(mark,document.createTextNode(name));return b;
  }
  function group(name){
   const g=document.createElement('div');g.setAttribute('role','group');g.setAttribute('aria-label',name);
   const title=document.createElement('p');title.setAttribute('aria-hidden','true');title.textContent=name;
   g.append(title);menu.append(g);return g;
  }
  function fill(){
   menu.replaceChildren();
   const size=group('Size');
   for(const [v,t] of dashboardSizes)item(size,t,()=>{if(change(r,{size:v}))controls()},r.size===v);
   const to=group('Move'),line=neighbours(r),i=line.indexOf(r);
   for(const [side,t] of [['left','Left side'],['right','Right side'],['below','Under Vi']])item(to,t,()=>{if(r.side!==side&&move(r,side,null))more.focus()},r.side===side);
   item(to,'Earlier',()=>{if(move(r,r.side,line[i-1]))more.focus()}).disabled=i<1;
   item(to,'Later',()=>{if(move(r,r.side,line[i+2]||null))more.focus()}).disabled=i===line.length-1;
   const often=group('Refresh');
   item(often,'Refresh now',()=>refresh(r));
   for(const [v,t] of dashboardIntervals)item(often,t,()=>{r.interval=Number(v);save();controls();refresh(r)},String(r.interval)===v);
   item(menu,'Hide',()=>hide(r));
  }
  menu.addEventListener('beforetoggle',e=>{if(e.newState==='open')fill()});
  menu.addEventListener('toggle',e=>{
   const open=e.newState==='open';more.setAttribute('aria-expanded',String(open));
   if(open){placeDrawer(menu,more);menu.querySelector('button:not(:disabled)').focus()}
  });
  menu.addEventListener('keydown',e=>{
   if(e.key==='Tab'){menu.hidePopover();return}
   const items=[...menu.querySelectorAll('button:not(:disabled)')],i=items.indexOf(document.activeElement);
   const next={ArrowDown:i+1,ArrowUp:i-1,Home:0,End:items.length-1}[e.key];
   if(next===undefined)return;
   e.preventDefault();items[(next+items.length)%items.length].focus();
  });
  document.body.append(menu);r.menu=menu;return more;
 }
 // Where a dragged tile would go: a side or under Vi, and in front of which tile.
 function target(e){
  const vi=center.getBoundingClientRect(),others=rows.filter(x=>x!==drag&&!x.hidden),box=x=>x.card.getBoundingClientRect();
  const left=Math.max(stage.getBoundingClientRect().left,...others.filter(x=>x.side==='left').map(x=>box(x).right));
  const right=Math.min(stage.getBoundingClientRect().right,...others.filter(x=>x.side==='right').map(x=>box(x).left));
  const side=e.clientY>vi.bottom&&e.clientX>left&&e.clientX<right?'below':e.clientX<vi.x+vi.width/2?'left':'right';
  // Under Vi the tiles read along rows, on the sides down columns.
  const before=others.find(x=>{
   if(x.side!==side)return false;
   const b=box(x),x2=b.x+b.width/2,y2=b.y+b.height/2;
   return side==='below'?e.clientY<b.top||(e.clientY<b.bottom&&e.clientX<x2):e.clientX<b.left||(e.clientX<b.right&&e.clientY<y2);
  })||null;
  return {side,before};
 }
 const marker=document.createElement('div');marker.className='dw-drop';marker.hidden=true;marker.setAttribute('aria-hidden','true');stage.append(marker);
 function mark(at){
  dropAt=at;
  const next=changedRows(rows,drag,{side:at.side},at.before);
  const result=window.viLayout.pack({...dashboardRoom,tiles:next.filter(r=>!r.hidden)});
  const spot=result.tiles.find(t=>t.id===drag.id);
  Object.assign(marker.style,{left:spot.x+'px',top:spot.y+'px',width:spot.width+'px',height:spot.height+'px'});
  marker.dataset.fits=String(result.fits);marker.hidden=false;
 }
 function endDrag(){drag=null;dropAt=null;marker.hidden=true;root.classList.remove('dw-moving')}
 function button(parent,name,fn){
  const b=document.createElement('button');b.type='button';b.textContent=name;b.className='dashboard-link';b.onclick=fn;parent.append(b);return b;
 }
 // What the title, an empty part of the tile and its own button do.
 async function open(r){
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
 }
 function controls(){
  options.replaceChildren();
  for(const r of rows){
   const line=document.createElement('div');line.className='dw-line';line.dataset.widgetConfig=r.id;options.append(line);
   const label=document.createElement('label'),check=document.createElement('input');check.type='checkbox';check.checked=!r.hidden;
   check.onchange=()=>{if(!change(r,{hidden:!check.checked}))check.checked=!r.hidden};
   label.append(check,document.createTextNode(r.m.title));line.append(label);
   const group=rows.filter(x=>x.side===r.side),i=group.indexOf(r);
   function shift(name,fn,disabled){
    const b=button(line,name,()=>{fn();options.querySelector('[data-focus="'+r.id+'"]')?.focus()});
    b.disabled=disabled;b.setAttribute('aria-label',name+' · '+r.m.title);return b;
   }
   shift(r.side==='left'?'Move right':'Move left',()=>move(r,r.side==='left'?'right':'left')).dataset.focus=r.id;
   shift('Up',()=>move(r,r.side,group[i-1]),!i);
   shift('Down',()=>move(r,r.side,group[i+2]),i===group.length-1);
   const config=document.createElement('details');config.innerHTML='<summary>Settings</summary>';line.append(config);
   function select(title,values,value,apply){
    const l=document.createElement('label'),s=document.createElement('select');
    s.setAttribute('aria-label',title);for(const [v,t] of values)s.add(new Option(t,v));s.value=String(value);s.onchange=()=>apply(s.value,s);
    l.append(document.createTextNode(title),s);config.append(l);
   }
   if(r.id==='briefing')briefingChoices(config);
   select('Size',dashboardSizes,r.size,(v,s)=>{if(!change(r,{size:v}))s.value=r.size});
   select('Refresh',dashboardIntervals,r.interval,v=>{r.interval=Number(v);save();refresh(r)});
   button(config,'Refresh now',()=>refresh(r));
  }
  button(options,'Restore defaults',()=>{
   rows.sort((a,b)=>modules.indexOf(a.m)-modules.indexOf(b.m));
   for(const r of rows){Object.assign(r,{hidden:false,side:r.m.defaultSide,size:r.m.defaultSize,interval:r.m.interval});stage.append(r.card);stop(r);r.life.setOpen(false);sync(r)}
   place();save();controls();toggle.focus();
  });
 }
 for(const r of rows){
  const card=r.card=document.createElement('article');card.className='daily-widget';card.dataset.widget=r.id;card.setAttribute('aria-label',r.m.title);
  const icon=document.createElement('span');icon.className='dw-icon';icon.title='Drag to move or use Customize';icon.setAttribute('aria-hidden','true');
  icon.innerHTML='<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">'+(dashboardIcons[r.id]||'')+'</svg>';
  const head=document.createElement('h3'),title=button(head,r.m.title,()=>open(r));
  title.className='dw-title';title.setAttribute('aria-label','Open '+r.m.title);title.title='Open '+r.m.title;
  r.body=document.createElement('p');r.body.textContent='Loading…';
  const actions=document.createElement('div');actions.className='dw-actions';
  card.append(icon,head,tileMenu(r),r.body,actions);
  card.onclick=e=>{if(!e.target.closest('button,a,input,select,textarea,label')&&!String(window.getSelection()))open(r)};
  card.draggable=true;
  card.ondragstart=e=>{drag=r;e.dataTransfer.setData('text/plain',r.id);root.classList.add('dw-moving')};
  card.ondragend=endDrag;
  r.retry=button(actions,'Retry',()=>refresh(r));r.retry.hidden=true;r.retry.dataset.retry='';
  const action=button(actions,r.m.label,()=>open(r));
  if(r.id==='loulou'){
   r.quick=button(actions,'Start walk',async()=>{
    r.quick.disabled=true;
    try{await louWrite({op:r.quick.dataset.running==='true'?'end':'start',moment:louNow()});await refresh(r)}catch(e){toast(e.message)}finally{r.quick.disabled=false}
   });r.quick.hidden=true;
  }
  if(r.id==='briefing'){
   const read=button(actions,'Read briefing',async()=>{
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
  stage.append(card);
  r.life=window.viCore.register('dashboard.'+r.id,{open:()=>refresh(r),close:()=>stop(r),suspend:()=>stop(r),resume:()=>refresh(r),dispose:()=>stop(r)});
  sync(r);
 }
 // Escape ends the drag without a drop.
 stage.ondragover=e=>{if(!drag)return;e.preventDefault();mark(target(e))};
 stage.ondragleave=e=>{if(!stage.contains(e.relatedTarget)){marker.hidden=true;dropAt=null}};
 stage.ondrop=e=>{
  if(!drag)return;e.preventDefault();
  const r=drag,at=dropAt||target(e);endDrag();
  move(r,at.side,at.before);
 };
 controls();
 watch();
 placeDashboard=watch;
 observer.observe(main);observer.observe(form);
 function close(){options.hidden=true;toggle.setAttribute('aria-expanded','false')}
 function outside(e){if(!options.contains(e.target)&&!toggle.contains(e.target))close()}
 function escape(e){if(e.key==='Escape'&&!options.hidden){close();toggle.focus()}}
 document.addEventListener('pointerdown',outside);document.addEventListener('keydown',escape);
 return ()=>{dead=true;placeDashboard=null;clearTimeout(noticeTimer);notice.remove();marker.remove();for(const r of rows)r.menu.remove();observer.disconnect();cancelAnimationFrame(frame);document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',escape);for(const r of rows)r.life.dispose()};
}
// The server picks one message per run; a redraw of the Dashboard carries its entrance on.
// It welcomes the opening only: once another tab has been shown, greetingDone stays set.
let greetingSince=0,greetingDone=false;
function showGreeting(){
 const title=$('.daily-greeting h1');
 if(!title)return;
 title.parentElement.hidden=greetingDone;
 if(!state.greeting)return;
 greetingSince||=performance.now();
 // Once it has left, the words stay unseen so that Vi keeps the same room.
 title.textContent=state.greeting;title.style.animationDelay=(greetingSince-performance.now())+'ms';
 placeDashboard?.();
}
function sizeGreeting(percent){document.documentElement.style.setProperty('--greeting-scale',percent/100)}
function dashboard(){
 const portrait=viFx.portrait.slice(viFx.portrait.indexOf("<svg"),viFx.portrait.indexOf("</svg>")+6).replaceAll("vxGradient","dashboardGradient");
 return `<div class="daily-dashboard"><header class="daily-head"><button class="button secondary" id="dashboard-customize" aria-expanded="false" aria-controls="dashboard-options">Customize</button><div id="dashboard-options" class="dashboard-options" hidden></div></header>
 <div class="daily-stage"><section class="daily-center" aria-label="Vi"><div class="vi-hologram vi-hologram-large daily-hologram" data-orb data-state="idle" role="img" aria-label="Vi hologram">${portrait}</div><div class="daily-greeting"><h1></h1></div></section></div>
 <div class="daily-bar"><form id="dashboard-compose" class="dashboard-compose">${composerParts.start}<label class="sr-only" for="dashboard-message">Message Vi</label><textarea id="dashboard-message" rows="1" maxlength="100000" placeholder="Write a message…"></textarea>${composerParts.actions}</form>${composerParts.panels}</div></div>`
}
// Reads the widgets again without touching the message bar, where a draft or a recording may be under way.
function refreshDashboardWidgets(){
 disposeDashboard?.();
 for(const card of $$('.daily-widget'))card.remove();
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
  const id=host.dataset.configWidget;
  // Each change starts from what is saved, so that one widget's settings never undo another's.
  // False when the Dashboard has no room for the change.
  const update=patch=>{
   const rows=loadDashboardRows(),row=rows.find(r=>r.id===id);
   if(refused(rows,row,patch))return false;
   Object.assign(row,patch);saveDashboardRows(rows);return true;
  };
  const row=loadDashboardRows().find(r=>r.id===id);
  const field=(label,values,value,key,read=String)=>{
   const l=document.createElement('label'),select=document.createElement('select');
   l.append(document.createTextNode(label+' '),select);
   for(const [v,t] of values)select.add(new Option(t,v));select.value=String(value);
   let kept=select.value;
   select.onchange=()=>{if(update({[key]:read(select.value)}))kept=select.value;else select.value=kept};host.append(l);
  };
  const l=document.createElement('label'),check=document.createElement('input');check.type='checkbox';check.checked=!row.hidden;
  check.onchange=()=>{if(!update({hidden:!check.checked}))check.checked=false};l.append(check,document.createTextNode(' Show on Dashboard'));host.append(l);
  if(id==='briefing')briefingChoices(host);
  field('Size',dashboardSizes,row.size,'size');
  field('Position',[['left','Left'],['right','Right'],['below','Under Vi']],row.side,'side');
  field('Refresh',dashboardIntervals,row.interval,'interval',Number);
 }
}
