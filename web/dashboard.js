// The Dashboard: its widgets, the greeting, the page itself and Settings → Widget library.
let disposeDashboard;
// The widgets whose full view is a page of its own, shown in a frame of the same origin that fills the window.
// Such a page says `<id>:changed`, `<id>:close` and `<id>:settings`; a new widget takes its place only if Vi keeps its size.
// A page that `asks` may hold unsaved typing: it is sent `<id>:leave` before its window closes.
const framedPages={
 games:{page:'/games.html',start:'',settings:()=>openGamesSettings()},
 culture:{page:'/culture.html',start:'#collection',settings:()=>openCultureSettings(),asks:true}
};
// The records of dashboard-widgets.js, in the display order of the default layout.
const dashboardModules=window.viDashboard.list;
const dashboardSizes=[['small','Small'],['medium','Medium'],['large','Large']];
const dashboardIntervals=[['0','On open'],['60','Every minute'],['300','Every 5 minutes']];
const intervalsOf=m=>dashboardIntervals.some(([v])=>v===String(m.interval))?dashboardIntervals:[...dashboardIntervals,[String(m.interval),m.interval%60?'Every '+m.interval+' seconds':'Every '+m.interval/60+' minutes']];
// The month, day and filter browsed in each tile; they outlast a redraw, not a return to the Dashboard.
let tileViews={};
// What is being typed in a tile's field. It outlasts a return to the Dashboard and is cleared only once saved.
const tileDrafts={};
// Read by showGreeting once the message arrives.
let placeDashboard;
// The room the Dashboard last had, so that Settings can refuse what would not fit there.
let dashboardRoom;
const noRoom='Not enough room. Make another widget smaller or hide it.';
// The anchor each side of a tile's menu and of Settings stands for.
const sideAnchors={left:'left',right:'right',below:'center'};
const sideOf=row=>Object.keys(sideAnchors).find(side=>sideAnchors[side]===row.anchor);
const placeOf=({anchor,x,y})=>({anchor,x,y});
const samePlace=(a,b)=>!!a&&!!b&&a.anchor===b.anchor&&a.x===b.x&&a.y===b.y;
// Under this width the tiles are stacked: their places only give their order.
const isWide=area=>area?.width>=700;
// The free place for a widget near a place or on a side; null when there is none.
function freePlace(rows,row,near,area=dashboardRoom){
 return window.viGrid.free({...area,tiles:rows.filter(r=>r!==row&&!r.hidden),size:row.size,near});
}
// A change to a widget, with the place it needs; `near` is a place or a side. Null, and a message, when there is no room.
// Making smaller or hiding is always allowed, and so is everything where the tiles are stacked.
function withPlace(rows,row,{near,...patch}){
 const rank=size=>dashboardSizes.findIndex(([v])=>v===size),next={...row,...patch};
 const needed=near!==undefined||(!next.hidden&&(row.hidden||rank(next.size)>rank(row.size)));
 if(!needed)return patch;
 const anchor=sideAnchors[near],place=window.viGrid.free({...dashboardRoom,tiles:rows.filter(r=>r!==row&&!r.hidden),size:next.size,near:near??placeOf(row)});
 if(place&&(!anchor||place.anchor===anchor))return {...patch,...place};
 if(next.hidden||!isWide(dashboardRoom))return {...patch,...(anchor?{anchor,x:0,y:0}:near)};
 toast(noRoom);return null;
}
// The ids in the layout in use: the free one, or the former one it is built from.
function savedLayout(){
 const key=['vi.dashboard.layout.v3','vi.dashboard.layout.v2'].find(k=>localStorage.getItem(k)!==null);
 let ids=[];
 try{ids=JSON.parse(localStorage.getItem(key)).map(row=>row?.id)}catch{}
 return {free:key==='vi.dashboard.layout.v3',ids};
}
// The widgets newer than that layout. Older ones missing from the former layout have their default place.
function newWidgets(){
 const {free,ids}=savedLayout();
 return dashboardModules.filter(m=>!ids.includes(m.id)&&(free||Object.hasOwn(framedPages,m.id)));
}
// A new widget takes the first free place of its side. Quest Log and Culture Corn take one at the edge of a side
// where Vi keeps its size, else they wait in Customize.
function addNewWidgets(rows,list,area){
 const all=[...rows];
 for(const m of list){
  const row={id:m.id,size:m.defaultSize,anchor:sideAnchors[m.defaultSide],x:0,y:0,hidden:false,interval:m.interval};
  if(Object.hasOwn(framedPages,m.id)){
   const shown=all.filter(r=>!r.hidden),vi=tiles=>window.viGrid.pack({...area,tiles}).vi.width;
   const place=isWide(area)&&['right','left'].map(side=>freePlace(all,row,side,area))
    .find((at,i)=>at?.anchor===['right','left'][i]&&at.x===0&&vi([...shown,{...row,...at}])===vi(shown));
   Object.assign(row,place||{hidden:true});
  }else Object.assign(row,freePlace(all,row,m.defaultSide,area));
  all.push(row);
 }
 return all;
}
function loadDashboardRows(area=dashboardRoom){
 const fresh=newWidgets();
 return addNewWidgets(window.viGrid.load(dashboardModules.filter(m=>!fresh.includes(m)),area),fresh,area);
}
function defaultDashboardRows(area){
 const framed=dashboardModules.filter(m=>Object.hasOwn(framedPages,m.id));
 return addNewWidgets(window.viGrid.defaults(dashboardModules.filter(m=>!framed.includes(m)),area),framed,area);
}
function saveDashboardRows(rows){
 try{window.viGrid.save(rows)}catch{toast('Could not save dashboard settings.')}
}
const briefingSources=[['planner','Agenda'],['tasks','Tasks'],['writer','Writer'],['game','Game Master'],['loulou','LouLou Tracker'],['weather','Weather'],['games','Quest Log'],['culture','Culture Corn']];
const briefingKey='vi.briefing.sources.v1';
function getBriefingSources(){
 try{const saved=JSON.parse(localStorage.getItem(briefingKey));if(Array.isArray(saved))return saved.filter(id=>briefingSources.some(([k])=>k===id))}catch{}
 return ['planner','tasks','writer','game'];
}
function briefingChoices(host,changed){
 const group=document.createElement('fieldset'),legend=document.createElement('legend');
 group.className='briefing-choices';legend.textContent='Briefing sources';group.append(legend);
 for(const [id,title] of briefingSources){
  const label=document.createElement('label'),box=document.createElement('input');
  box.type='checkbox';box.checked=getBriefingSources().includes(id);box.value=id;
  box.onchange=()=>{
   const selected=[...group.querySelectorAll('input:checked')].map(b=>b.value);
   try{localStorage.setItem(briefingKey,JSON.stringify(selected));window.viContext.share(api,'briefing_sources').catch(e=>toast(e.message));changed?.()}catch{box.checked=!box.checked;toast('Could not save briefing settings.')}
  };
  label.append(box,document.createTextNode(' '+title));group.append(label);
 }
 host.append(group);
}
// The place is kept in this browser and shared with the server, as the briefing's sources are.
function placeForm(host,onSaved){
 const form=document.createElement('form');form.className='wd-place';form.noValidate=true;
 let saved=null;try{saved=JSON.parse(localStorage.getItem('vi.weather.location'))}catch{}
 const inputs={};
 for(const [key,name] of [['name','Location name'],['lat','Latitude'],['lon','Longitude']]){
  const label=document.createElement('label'),input=inputs[key]=document.createElement('input');
  input.type='text';input.name=key;input.value=saved?.[key]??'';input.autocomplete='off';
  if(key==='name')input.maxLength=80;else input.inputMode='decimal';
  label.append(document.createTextNode(name),input);form.append(label);
 }
 const submit=document.createElement('button');submit.className='button primary';submit.textContent='Save location';
 const note=document.createElement('p');note.textContent='Your coordinates are sent to Open-Meteo.';
 const error=document.createElement('p');error.className='wd-error';error.setAttribute('role','alert');
 form.append(submit,note,error);
 form.onsubmit=e=>{
  e.preventDefault();
  const name=inputs.name.value.trim(),lat=inputs.lat.value.trim(),lon=inputs.lon.value.trim();
  if(!name){error.textContent='Enter a location name.';inputs.name.focus();return}
  if(!lat||!lon||!(Math.abs(Number(lat))<=90)||!(Math.abs(Number(lon))<=180)){error.textContent='Invalid coordinates.';return}
  error.textContent='';
  localStorage.setItem('vi.weather.location',JSON.stringify({name,lat:Number(lat),lon:Number(lon)}));
  window.viContext.share(api,'weather_location').catch(x=>toast(x.message));
  onSaved?.();
 };
 host.append(form);
}
// A widget made only of data carries its blocks; the others build them from what was read.
const written=m=>Array.isArray(m.content[m.defaultSize]);
const blocksOf=(m,view,data)=>typeof m.content[view]==='function'?m.content[view](data):m.content[view];
const offeredSizes=m=>dashboardSizes.filter(([v])=>m.sizes.includes(v));
const widgetIcon=m=>'<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">'+window.viDashboard.icons[m.icon]+'</svg>';
// When a campaign was last played, as the Game Master page orders them.
function playedAt(c){
 return Math.max(0,...[c.lastPlayedAt,c.created,c.scene?.at(-1)?.t,c.hostTurns?.at(-1)?.t,c.journal?.[0]?.t].filter(t=>Number.isFinite(t)&&t>0&&t<8640000000000000));
}
// The only fields of a campaign that leave this page's storage: a hidden card or seed must never show.
function publicCampaign(c){
 const words=(value,most)=>typeof value==='string'?value.slice(0,most):'';
 // A table you run keeps its turns apart.
 const turns=(c.setup?.profile?.role==='gm'?c.hostTurns:c.scene)||[];
 return {
  id:c.id,name:words(c.name,120)||'Campaign',character:words(c.sheet?.name,80)||'—',
  hp:Number.isFinite(c.sheet?.hp)?c.sheet.hp:'—',hpMax:Number.isFinite(c.sheet?.hpMax)?c.sheet.hpMax:'—',
  location:words(c.worldState?.location,120),turns:turns.length,
  scene:readableScene(turns.at(-1)?.narration).replace(/\s+/g,' ').slice(0,600)
 };
}
// The last forecast, so that Daily Briefing does not ask Open-Meteo every minute.
let lastForecast={place:'',at:0,data:null};
async function readForecast(signal,maxAge=0){
 const place=JSON.parse(localStorage.getItem('vi.weather.location')||'null');
 if(!place)return {place:null};
 const key=place.lat+','+place.lon;
 if(lastForecast.place!==key||Date.now()-lastForecast.at>=maxAge){
  const data=await api('/api/weather?lat='+encodeURIComponent(place.lat)+'&lon='+encodeURIComponent(place.lon),{signal});
  if(!data.current||!data.daily)throw Error('Weather unavailable');
  lastForecast={place:key,at:Date.now(),data};
 }
 return {...lastForecast.data,place,now:louNow()};
}
// What the Briefing button shows; it outlasts a redraw of the Dashboard, as the voice does.
let briefingReading='idle',briefingRedraw;
function setBriefingReading(value){briefingReading=value;briefingRedraw?.()}
function mountDashboardWidgets(root,options,toggle,modules=dashboardModules){
 const stage=root.querySelector('.daily-stage'),center=root.querySelector('.daily-center'),greeting=root.querySelector('.daily-greeting'),title=greeting.querySelector('h1');
 const bar=root.querySelector('.daily-bar'),form=bar.querySelector('form'),main=root.closest('main');
 const today=()=>louNow().slice(0,10);
 const planRead=(query,signal)=>api('/api/planner?'+new URLSearchParams(query),{signal});
 // Monday of the week the month starts in: the first day of its grid.
 const gridStart=month=>{const first=month+'-01';return louShift(first,-((new Date(first+'T12:00').getDay()+6)%7))};
 // What each tile reads; Planner and Tasks read what their size shows.
 const loaders={
  weather:signal=>readForecast(signal),
  // Daily Briefing: the next event for the narrow tile, else one line per chosen source.
  clock:async(signal,r)=>{
   const chosen=getBriefingSources(),data={chosen:chosen.length};
   if(r.size==='small'){
    const now=louNow(),day=now.slice(0,10);
    const {events}=await planRead({mode:'calendar',day,start:day,end:louShift(day,42)},signal);
    data.agenda={events,now,today:day};
   }
   if(r.size!=='small'||r.window){
    const shown=r.window||r.size==='large'?chosen:chosen.slice(0,3);
    data.lines=await briefingLines(shown,window.AbortSignal.any([signal,window.AbortSignal.timeout(10000)]),1800000);
    if(data.lines.length&&data.lines.every(l=>l.text===null))throw Error();
   }
   return data;
  },
  documents:async signal=>{
   const docs=(await readCatalog(signal)).map(d=>({id:d.id,title:(d.title||'Untitled').slice(0,200),words:d.words||0,goal:d.goal||0}));
   return {docs};
  },
  campaigns:()=>{
   const runs=JSON.parse(localStorage.getItem('vi-studio-gm-v1')||'{}').campaigns||[];
   return {campaigns:runs.filter(c=>!c.archivedAt).sort((a,b)=>playedAt(b)-playedAt(a)).map(publicCampaign)};
  },
  loulou:async signal=>{
   const now=louNow(),today=now.slice(0,10);
   return {...await louRead(today,signal),now,today};
  },
  planner:async(signal,r)=>{
   const now=louNow(),day=now.slice(0,10),month=r.view.month||day.slice(0,7);
   const grid=r.size==='large',start=grid?gridStart(month):day,end=louShift(start,42);
   const data=await planRead({mode:'calendar',day,start,end},signal);
   return {events:data.events,now,today:day,start,end,month,day:r.view.day||day,grid};
  },
  tasks:async(signal,r)=>{
   const day=today(),filter=r.view.filter||'all';
   if(r.size==='small')return {summary:await planRead({mode:'tasks_summary',day},signal)};
   const status=r.size==='large'&&(filter==='all'||filter==='done')?filter:'open';
   const data=await planRead({mode:'tasks',day,status,page:'0'},signal);
   return {items:data.items,more:data.more,summary:data.summary,today:day,filter,status};
  },
  // A quick note is one Writer keeps in no folder, as in the global search.
  capture:async(signal,r)=>{
   if(r.size!=='large'&&!r.window)return {};
   const docs=await readCatalog(signal);
   return {notes:docs.filter(d=>!d.node&&d.status==='Active').map(d=>({id:d.id,title:(d.title||'Untitled').slice(0,200)}))};
  },
  // The drawn game is kept with the tile, so that a new read shows the same one.
  games:async(signal,r)=>{
   const data=await api('/api/games',{signal});
   if(!data.configured)return data;
   r.view.drawn=r.m.content.draw(data.games,r.view.drawn);
   return {...data,drawn:r.view.drawn,random:!!r.view.random,year:+louNow().slice(0,4)};
  },
  // So is the drawn work, and the work in progress that Other turned to.
  culture:async(signal,r)=>{
   const {works,queue}=await api('/api/culture',{signal});
   r.view.drawn=r.m.content.draw(works,r.view.drawn);
   return {works,queue,drawn:r.view.drawn,random:!!r.view.random,shown:r.view.shown};
  }
 };
 // Writer's documents, the latest first, without the binned ones and the imported files.
 async function readCatalog(signal){
  const {docs}=await api('/api/writer',{method:'POST',body:JSON.stringify({op:'catalog'}),signal});
  return docs.filter(d=>!d.deleted&&!d.attachment).sort((a,b)=>b.updated-a.updated);
 }
 const saved=(n,one)=>n?n+' saved '+one+(n===1?'':'s'):'No '+one+'s yet';
 const sentenceOf=(id,data)=>dashboardModules.find(m=>m.id===id).content.sentence(data);
 // The sentence Daily Briefing reads for each of its sources.
 const planSummary=async(kind,mode,signal)=>window.viPlanner.summary(kind,await planRead({mode,day:today()},signal));
 const briefingText={
  planner:signal=>planSummary('planner','summary',signal),
  tasks:signal=>planSummary('tasks','tasks_summary',signal),
  writer:async signal=>saved((await readCatalog(signal)).length,'document'),
  game:()=>saved(loaders.campaigns().campaigns.length,'campaign'),
  loulou:async signal=>louSummary(await loaders.loulou(signal)),
  weather:async(signal,maxAge)=>sentenceOf('weather',await readForecast(signal,maxAge)),
  games:async signal=>sentenceOf('games',await api('/api/games',{signal})),
  culture:async signal=>sentenceOf('culture',await api('/api/culture',{signal}))
 };
 // A source that cannot be read has no text; the others are still shown and read.
 const briefingLines=(ids,signal,maxAge)=>Promise.all(ids.map(async id=>{
  const title=briefingSources.find(([k])=>k===id)?.[1];
  try{return {title,text:await briefingText[id](signal,maxAge)}}catch{return {title,text:null}}
 }));
 async function readBriefing(){
  if(briefingReading!=='idle')return;
  const date=new Intl.DateTimeFormat('en',{weekday:'long',month:'long',day:'numeric'}).format(new Date());
  const time=new Date().toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'});
  setBriefingReading('preparing');
  const lines=await briefingLines(getBriefingSources(),window.AbortSignal.timeout(10000),0);
  if(dead||document.hidden||window.viAudio.capturing()){setBriefingReading('idle');return}
  const summary=lines.map(l=>l.text===null?l.title+' is unavailable.':l.title+'. '+l.text);
  const task=playAssistantAudio(['Hello Flo. Today is '+date+'. It is '+time+'.',...summary].join(' '),state.model,null,null,null,'briefing');
  if(window.viAudio.capturing())setBriefingReading('idle');
  else{briefingReset=()=>setBriefingReading('idle');setBriefingReading('reading')}
  await task;
 }
 // Spoken commands and the session start read it whatever the size of the tile.
 window.viReadBriefing=readBriefing;
 let openView=null,rows=[],drag=null,grip=null,noticeTimer=0,dead=false,barRoom=0,frame=0,placedFor='';
 // The room left for the tiles and Vi: it never depends on what is placed there.
 function area(){
  const box=getComputedStyle(main),gap=parseFloat(getComputedStyle(root).rowGap)||0;
  // A longer draft makes the page scroll instead of moving the tiles; so does the recorder, which lies over them.
  if(form.offsetHeight)barRoom=form.offsetHeight+parseFloat(getComputedStyle(form).marginBottom)-Math.max(0,$('#dashboard-message').offsetHeight-40);
  bar.style.minHeight=barRoom+'px';
  const height=main.clientHeight-parseFloat(box.paddingTop)-parseFloat(box.paddingBottom)-root.querySelector('.daily-head').offsetHeight-barRoom-2*gap;
  return {width:stage.clientWidth,height:Math.max(0,Math.floor(height))};
 }
 const greetingScale=()=>parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--greeting-scale'))||1;
 const shownRows=()=>rows.filter(r=>!r.hidden).map(({id,size,anchor,x,y})=>({id,size,anchor,x,y}));
 function place(){
  if(dead||!root.isConnected)return;
  const space=area(),tiles=shownRows();
  const scale=greetingScale();
  const apply=room=>{
   const result=window.viGrid.pack({...space,tiles,greeting:room});
   for(const t of result.tiles)Object.assign(rows.find(r=>r.id===t.id).card.style,{left:t.x+'px',top:t.y+'px',width:t.width+'px',height:t.height+'px'});
   Object.assign(center.style,{left:result.vi.x+'px',top:result.vi.y+'px',width:result.vi.width+'px'});
   center.style.setProperty('--vi-fit',result.vi.width/810);
   greeting.style.width=result.vi.width+'px';
   return result;
  };
  // The greeting keeps its room even once it has left, and takes more when it wraps.
  const room=Math.round(20+32*scale);
  center.style.removeProperty('--greeting-fit');
  let taken=Math.max(room,greeting.offsetHeight),result=apply(taken);
  if(greeting.offsetHeight>room)result=apply(taken=greeting.offsetHeight);
  // Under a small Vi, words too long or too large for what is left above the next tile are written smaller.
  const covers=()=>{
   const {x,y,width,height}=result.vi,foot=y+height+title.offsetHeight;
   return result.tiles.some(t=>t.x<x+width&&x<t.x+t.width&&t.y<foot&&y<t.y+t.height);
  };
  for(let fit=.9;fit>.2&&covers();fit-=.1)center.style.setProperty('--greeting-fit',fit);
  dashboardRoom={...space,greeting:taken};
  // The third of the Dashboard a box is in: a smaller window may show a tile elsewhere than where it is saved.
  const wide=isWide(space),third=(b,size)=>window.viGrid.snap({width:space.width,left:b.x,top:b.y,size}).anchor;
  const shown=result.tiles.map((t,i)=>({...t,anchor:third(t,tiles[i].size)}));
  for(const t of shown)Object.assign(rows.find(r=>r.id===t.id),{box:t});
  for(const r of rows)r.card.draggable=wide;
  inOrder(shown,wide);
  const edge=(anchor,list)=>Math.max(0,...list.filter(t=>t.anchor===anchor).map(t=>anchor==='left'?t.x+t.width+12:space.width-t.x+12));
  const spot=options.hidden?null:addSpot(space,tiles,taken,shown,edge);
  if(spot)Object.assign(addTile.style,{left:spot.x+'px',top:spot.y+'px',width:spot.width+'px',height:spot.height+'px'});
  stage.style.height=Math.max(wide?space.height:0,result.contentHeight,spot?spot.y+spot.height:0)+'px';
  // Between the tiles of both sides, the recorder covers none of them.
  const aside=spot?.anchor?[...shown,spot]:shown,left=edge('left',aside),right=edge('right',aside);
  const narrow=!wide||space.width-left-right<360;
  bar.style.setProperty('--zone-left',(narrow?0:left)+'px');bar.style.setProperty('--zone-right',(narrow?0:right)+'px');
  // The gallery goes between the sides as long as a reduced Large preview fits there, else between the tiles of both edges.
  const outer=aside.filter(t=>t.x<116||t.x+t.width>space.width-116);
  const [from,to]=[[left,right],[edge('left',outer),edge('right',outer)],[0,0]].find(([a,b],i)=>i===2||(wide&&space.width-a-b>=352));
  Object.assign(options.style,{left:from+'px',right:to+'px',height:space.height+'px'});
  // Only later changes of size are animated, not the first placing.
  center.getBoundingClientRect();center.classList.add('vi-placed');
 }
 // The cards follow each other as they are seen: one side after the other, or from top to bottom when stacked.
 // Moving a card takes the focus from what it holds, so it is given back.
 function inOrder(shown,wide){
  const rank=t=>wide?[['left','center','right'].indexOf(t.anchor),t.x,t.y]:[t.y,t.x];
  const compare=(a,b)=>{const [x,y]=[rank(a),rank(b)],i=x.findIndex((n,i)=>n!==y[i]);return i<0?0:x[i]-y[i]};
  const ids=[...shown].sort(compare).map(t=>t.id),cards=[...stage.querySelectorAll('.daily-widget:not([hidden])')];
  if(cards.every((card,i)=>card.dataset.widget===ids[i]))return;
  const active=stage.contains(document.activeElement)?document.activeElement:null;
  for(const id of ids)stage.append(rows.find(r=>r.id===id).card);
  active?.focus({preventScroll:true});
 }
 // Places again only when the window, the message bar or the greeting's words changed.
 function watch(){
  const space=area(),key=[space.width,space.height,greeting.textContent,greetingScale()].join('|');
  if(key===placedFor)return;
  placedFor=key;place();
 }
 const observer=new ResizeObserver(()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(watch)});
 // Written at once the first time, or the places would depend on the window of the next opening.
 const first=!savedLayout().free||newWidgets().length>0;
 rows=loadDashboardRows(area()).map(row=>({...row,m:modules.find(m=>m.id===row.id)}));
 const save=()=>saveDashboardRows(rows);
 if(first)save();
 function stop(r){clearTimeout(r.timer);r.request?.abort();r.request=null}
 // Only a change is drawn again, and the focus comes back to what it was on.
 function paint(host,blocks,r,home){
  const shown=JSON.stringify(blocks);
  if(shown===host.shown)return;
  const active=host.contains(document.activeElement)?document.activeElement:null,key=active?.dataset.key,caret=active?.selectionStart;
  host.replaceChildren(window.viBlocks.render(blocks,{actions:r.m.actions,run:(...asked)=>act(r,...asked)}));
  host.shown=shown;
  keepDrafts(r,host);
  if(key===null||key===undefined)return;
  const keys=[...host.querySelectorAll('[data-key]')],next=keys.find(n=>n.dataset.key===key)||keys[0]||home;
  next.focus();
  if(caret!==undefined&&caret!==null&&next.setSelectionRange)next.setSelectionRange(caret,caret);
 }
 const fields=r=>[r.body,...(r.window?[r.window.content]:[])].flatMap(host=>[...host.querySelectorAll('input[name],textarea[name]')]);
 // A field shows what was typed in it, and the same field of the full view follows.
 function keepDrafts(r,host){
  for(const field of host.querySelectorAll('.dw-field :is(input,textarea)')){
   const key=r.id+':'+field.name;
   field.value=tileDrafts[key]||'';
   field.oninput=()=>{tileDrafts[key]=field.value;for(const other of fields(r))if(other!==field&&other.name===field.name)other.value=field.value};
  }
 }
 let saving=false;
 // The note goes to Main Quick Notes, where the note window puts it unless another folder is chosen.
 async function saveNote(r){
  const text=tileDrafts['note:note']||'';
  if(saving)return;
  if(!text.trim()){toast('Write a note first.');return}
  saving=true;
  for(const field of fields(r))field.readOnly=true;
  try{
   await api('/api/writer',{method:'POST',body:JSON.stringify({op:'capture',body:text,title:'',node:'',path:[]})});
   delete tileDrafts['note:note'];
   for(const field of fields(r))field.value='';
   toast('Saved in Main Quick Notes');
   rows.filter(x=>['capture','documents'].includes(x.m.source)).forEach(refresh);
  }catch(e){toast(e.message)}finally{saving=false;for(const field of fields(r))field.readOnly=false}
 }
 const failed=(size,error)=>{
  const locked=error?.code==='vault_locked',limited=error?.code==='weather_limit';
  const short=locked?'Unlock your vault':limited?'Limit reached':'Unavailable';
  const long=locked?'Unlock your Vi Studio vault first.':limited?error.message:'Data unavailable.';
  return [{type:'text',text:size==='small'?short:long}];
 };
 function draw(r){
  if(!r.data){
   // A voice that is running can always be stopped, even from a tile with nothing to show.
   if(r.id==='briefing'&&briefingReading!=='idle')paint(r.body,blocksOf(r.m,'small',{reading:briefingReading}),r,r.title);
   else if(r.card.dataset.state==='error')paint(r.body,failed(r.size,r.error),r,r.title);
   return;
  }
  const data=r.id==='briefing'?{...r.data,reading:briefingReading}:r.data;
  paint(r.body,blocksOf(r.m,r.size,data),r,r.title);
  // A record of data without a full view shows its largest size.
  // The window of a framed page holds that page, not blocks.
  if(r.window&&!r.window.frame)paint(r.window.content,blocksOf(r.m,'full',data)||blocksOf(r.m,offeredSizes(r.m).at(-1)[0],data),r,r.window.shut);
  r.card.dataset.sky=r.m.content.tone?.(data)||'';
 }
 briefingRedraw=()=>{const r=rows.find(x=>x.id==='briefing');if(!dead&&r)draw(r)};
 async function refresh(r){
  stop(r);
  if(dead||document.hidden||r.hidden||!root.isConnected)return;
  const job=r.request=new AbortController();
  r.card.dataset.state='loading';
  try{
   if(!r.m.permissions.includes(r.m.source)||!Object.hasOwn(loaders,r.m.source))throw Error();
   // Blocks already written need nothing read.
   const data=written(r.m)?{}:await loaders[r.m.source](job.signal,r);
   if(job.signal.aborted)return;
   r.data=data;draw(r);
   if(r.window)r.window.retry.hidden=true;
   r.card.dataset.state='ready';r.retry.hidden=true;
  }catch(e){
   if(job.signal.aborted)return;
   // Quest Log and Culture Corn say why: their page cannot be unlocked from the tile. Weather says a reached limit.
   r.error=Object.hasOwn(framedPages,r.id)||e?.code==='weather_limit'?e:null;
   r.data=null;r.card.dataset.sky='';r.card.dataset.state='error';r.retry.hidden=false;draw(r);
   if(r.window&&!r.window.frame){paint(r.window.content,failed(undefined,r.error),r,r.window.shut);r.window.retry.hidden=false}
  }
  if(job.signal.aborted)return;
  drawChoice(r);
  if(r.interval)r.timer=setTimeout(()=>refresh(r),r.interval*1000);
 }
 // A change in Planner or in Tasks shows in both.
 const refreshPlanner=()=>Promise.all(rows.filter(x=>['planner','tasks','clock'].includes(x.m.source)).map(refresh));
 const openPlanner=(tab,draft,options)=>window.viPlanner.open(api,tab,refreshPlanner,undefined,draft,options);
// The Tasks widget has its own small window.
const tasksOnly={only:'tasks'};
 // The version read with the tile goes back with it: the server refuses a spreadsheet changed since.
 async function playNext(r,key){
  const game=r.data?.games.find(g=>r.m.content.key(g)===key);
  if(!game||r.busy)return;
  r.busy=true;
  try{await api('/api/games',{method:'POST',body:JSON.stringify({op:'next',version:r.data.version,row:game.row})})}
  catch(e){toast(e.message)}
  finally{r.busy=false}
  return refresh(r);
 }
 async function quickEntry(r,kind,value){
  if(r.busy)return;
  r.busy=true;
  try{await louWrite({op:'save',kind,moment:louNow(),value});toast(kind==='walk'?'Walk added':'Meal added')}
  catch(e){toast(e.message)}
  try{await refresh(r)}finally{r.busy=false}
 }
 // A change made from the tile. It stays busy until the tile shows it, so that a second press changes nothing.
 async function changeWork(r,body){
  if(r.busy)return;
  r.busy=true;
  try{await api('/api/culture',{method:'POST',body:JSON.stringify(body)})}
  catch(e){toast(e.message)}
  try{await refresh(r)}finally{r.busy=false}
 }
 // A task typed in the tile, saved with no due date.
 async function addTask(r,value){
  const title=value.trim();
  if(!title||r.busy)return;
  r.busy=true;
  for(const field of fields(r))field.readOnly=true;
  try{
   await api('/api/planner',{method:'POST',body:JSON.stringify({op:'save',kind:'task',title})});
   delete tileDrafts[r.id+':task'];
   for(const field of fields(r))field.value='';
   toast('Task added');
   await refreshPlanner();
  }catch(e){toast(e.message)}
  finally{r.busy=false;for(const field of fields(r))field.readOnly=false}
 }
 // What a button, a box or a filter inside a tile asks for.
 async function act(r,action,value,checked){
  if(!r.m.actions.includes(action))return;
  if(action==='previous-month'||action==='next-month'){
   const [year,index]=value.split('-').map(Number),step=action==='next-month'?1:-1;
   const month=new Date(Date.UTC(year,index-1+step,1)).toISOString().slice(0,7);
   Object.assign(r.view,{month,day:month===today().slice(0,7)?today():month+'-01'});return refresh(r);
  }
  if(action==='pick-day'){Object.assign(r.view,{month:value.slice(0,7),day:value});return refresh(r)}
  if(action==='filter-tasks'){r.view.filter=value;return refresh(r)}
  if(action==='add-task')return addTask(r,value);
  if(action==='complete-task'){
   try{await api('/api/planner',{method:'POST',body:JSON.stringify({op:'complete',id:value,done:checked})})}
   // Drawn again from what is saved, so that the box does not lie.
   catch(e){toast(e.message);r.body.shown=null}
   return refreshPlanner();
  }
  if(action==='toggle-walk'){
   if(r.busy)return;
   r.busy=true;
   try{await louWrite({op:value,moment:louNow()})}catch(e){toast(e.message)}
   finally{r.busy=false}
   return refresh(r);
  }
  if(action==='quick-walk')return quickEntry(r,'walk',Number(value)*60);
  if(action==='quick-meal')return quickEntry(r,'meal',Number(value));
  if(action==='add-meal'||action==='add-mood'){louOpen(()=>refresh(r),action.slice(4));return}
  if(action==='save-note')return saveNote(r);
  if(action==='set-location'){openView?.window?.dialog.close();return openWeatherSettings()}
  if(action==='games-settings')return openGamesSettings();
  if(action==='open-game')return openWindow(r,'#game/'+encodeURIComponent(value));
  if(action==='add-game')return openWindow(r,'#add');
  if(action==='open-work')return openWindow(r,'#work/'+encodeURIComponent(value));
  if(action==='add-work')return openWindow(r,'#add');
  if(action==='step-work')return changeWork(r,{op:'step',id:value});
  if(action==='finish-work')return changeWork(r,{op:'status',id:value,status:'done'});
  if(action==='queue-work')return changeWork(r,{op:'next',id:value});
  if(action==='draw-work'){
   // From the work in progress it shows the drawn one; on it, it draws another.
   r.view.drawn=r.m.content.draw(r.data.works,r.data.drawn,r.m.content.showsDrawn(r.data));r.view.random=true;
   r.data={...r.data,drawn:r.view.drawn,random:true};return draw(r);
  }
  if(action==='other-work'){
   // From the drawn work it comes back; else it turns to the next one in progress.
   if(r.m.content.showsDrawn(r.data))r.view.random=false;
   else r.view.shown=r.m.content.after(r.data.works,r.data.shown);
   r.data={...r.data,random:!!r.view.random,shown:r.view.shown};return draw(r);
  }
  if(action==='draw-game'){
   // Drawing from the chosen next game gives another one than it.
   const next=!r.view.random&&r.data.games.find(g=>g.row===r.data.next);
   r.view.drawn=r.m.content.draw(r.data.games,next?r.m.content.key(next):r.view.drawn,true);r.view.random=true;
   r.data={...r.data,drawn:r.view.drawn,random:true};return draw(r);
  }
  if(action==='show-next'){r.view.random=false;r.data={...r.data,random:false};return draw(r)}
  if(action==='play-next')return playNext(r,value);
  // A note or a document opens in its own window, which must not lie under this one.
  if(action==='open-note'){openView?.window?.dialog.close();return window.openPocketDoc(value)}
  if(action==='open-document')return window.viOpenResult({kind:'Document',id:value});
  if(action==='resume-campaign')return window.viOpenResult({kind:'Campaign',id:value});
  if(action==='new-document'){
   try{
    const created=await api('/api/writer',{method:'POST',body:JSON.stringify({op:'new'})});
    await window.viOpenResult({kind:'Document',id:created.note.id});
   }catch(e){toast(e.message)}
   return;
  }
  if(action==='new-event')return openPlanner('calendar',{kind:'event',day:value});
  if(action==='new-task')return openPlanner('tasks',{kind:'task'},tasksOnly);
  if(action==='read-briefing'){
   if(briefingReading==='reading')stopAssistantAudio();else await readBriefing();
   return;
  }
  return open(r,action);
 }
 function sync(r){
  r.card.hidden=r.hidden;r.card.dataset.size=r.size;r.card.dataset.side=sideOf(r);
  r.life.setOpen(!r.hidden);
  drawChoice(r);
 }
 // The one way a tile is resized, moved, shown or hidden. False when there is no room for it.
 function change(r,patch){
  const next=withPlace(rows,r,patch);
  if(!next)return false;
  Object.assign(r,next);sync(r);place();save();
  // What a tile reads and shows depends on its size.
  if(patch.size)refresh(r);
  return true;
 }
 // The place one step further, or null when it is taken or outside.
 function step(r,across,down){
  const at=(x,y)=>window.viGrid.snap({width:dashboardRoom.width,left:r.box.x+x*116,top:r.box.y+y*72,size:r.size});
  const wish=at(across,down);
  return !samePlace(wish,at(0,0))&&samePlace(freePlace(rows,r,wish),wish)?wish:null;
 }
 // Stacked tiles follow the order of their places: two neighbours exchange theirs.
 const stack=()=>[...stage.querySelectorAll('.daily-widget:not([hidden])')].map(card=>rows.find(r=>r.card===card));
 function exchange(a,b){
  const [i,j]=[rows.indexOf(a),rows.indexOf(b)],kept=placeOf(a);
  Object.assign(a,placeOf(b));Object.assign(b,kept);[rows[i],rows[j]]=[b,a];
  sync(a);sync(b);place();save();
 }
 // The message after Hide. It stays while the pointer or the focus is on it.
 const notice=document.createElement('div');notice.className='dw-notice';notice.hidden=true;root.append(notice);
 function expire(){
  clearTimeout(noticeTimer);
  noticeTimer=setTimeout(()=>{if(notice.matches(':hover,:focus-within'))expire();else notice.hidden=true},8000);
 }
 function hide(r){
  change(r,{hidden:true});
  const text=document.createElement('span');text.setAttribute('role','status');notice.replaceChildren(text);
  const undo=button(notice,'Undo',()=>{
   // It goes back where it was, even if the window has shrunk since.
   notice.hidden=true;r.hidden=false;sync(r);place();save();r.more.focus();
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
   for(const [v,t] of offeredSizes(r.m))item(size,t,()=>change(r,{size:v}),r.size===v);
   const to=group('Move');
   for(const [side,t] of [['left','Left side'],['right','Right side'],['below','Under Vi']])item(to,t,()=>{change(r,{near:side});more.focus()},sideOf(r)===side);
   if(isWide(dashboardRoom))for(const [t,x,y] of [['Move up',0,-1],['Move down',0,1],['Move left',-1,0],['Move right',1,0]]){
    const at=step(r,x,y);
    item(to,t,()=>{change(r,{near:at});more.focus()}).disabled=!at;
   }else{
    const line=stack(),i=line.indexOf(r);
    for(const [t,other] of [['Earlier',line[i-1]],['Later',line[i+1]]])item(to,t,()=>{exchange(r,other);more.focus()}).disabled=!other;
   }
   const often=group('Refresh');
   item(often,'Refresh now',()=>refresh(r));
   for(const [v,t] of intervalsOf(r.m))item(often,t,()=>{r.interval=Number(v);save();refresh(r)},String(r.interval)===v);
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
 // Where the top left corner of the dragged tile is asked for: the pointer, less where the tile is held.
 function target(e){
  const at=stage.getBoundingClientRect();
  return window.viGrid.snap({width:dashboardRoom.width,left:e.clientX-at.left-grip.x,top:e.clientY-at.top-grip.y,size:drag.size});
 }
 const marker=document.createElement('div');marker.className='dw-drop';marker.hidden=true;marker.setAttribute('aria-hidden','true');stage.append(marker);
 // Shows the free place nearest to the one asked for.
 function mark(wish){
  const at=freePlace(rows,drag,wish);
  marker.hidden=!at;
  if(!at)return;
  const tiles=shownRows().map(t=>t.id===drag.id?{...t,...at}:t),spot=window.viGrid.pack({...dashboardRoom,tiles}).tiles.find(t=>t.id===drag.id);
  Object.assign(marker.style,{left:spot.x+'px',top:spot.y+'px',width:spot.width+'px',height:spot.height+'px'});
 }
 function endDrag(){drag=null;marker.hidden=true;root.classList.remove('dw-moving')}
 function button(parent,name,fn){
  const b=document.createElement('button');b.type='button';b.textContent=name;b.className='dashboard-link';b.onclick=fn;parent.append(b);return b;
 }
 // A page that asks answers `<id>:close`, or `<id>:asking` once its question is on screen.
 // The window is never stuck: a page not loaded, or that has not taken the request, is closed.
 function leaveWindow(r){
  const view=r.window;
  if(!framedPages[r.id]?.asks||!view.loaded){view.dialog.close();return}
  clearTimeout(view.unheard);
  view.unheard=setTimeout(()=>view.dialog.close(),700);
  view.frame.contentWindow.postMessage({type:r.id+':leave'},location.origin);
 }
 // A large window like the Planner's. Escape or Close gives the focus back to what opened it.
 function openWindow(r,at=''){
  if(openView)return;
  const from=document.activeElement;
  const dialog=document.createElement('dialog');dialog.className='widget-dialog';
  const head=document.createElement('header'),title=document.createElement('h2');
  title.id='widget-dialog-title';title.textContent=r.m.title;dialog.setAttribute('aria-labelledby',title.id);
  head.append(title);
  const shut=button(head,'Close',()=>leaveWindow(r));shut.className='';
  const content=document.createElement('div');content.textContent='Loading…';
  dialog.append(head,content);
  const retry=button(dialog,'Retry',()=>refresh(r));retry.className='';retry.hidden=true;
  const extra=document.createElement('div');dialog.append(extra);
  r.window={dialog,content,retry,shut};openView=r;
  dialog.onclose=()=>{
   clearTimeout(r.window?.unheard);r.window=null;openView=null;dialog.remove();
   if(!dead)(from?.isConnected&&from!==document.body?from:r.title).focus();
  };
  document.body.append(dialog);dialog.showModal();
  if(r.id==='briefing')briefingChoices(extra,()=>refresh(r));
  if(Object.hasOwn(framedPages,r.id))framePage(r,at);
  draw(r);
  if(r.id==='note')content.querySelector('textarea')?.focus();
  // Daily Briefing and Quick Note read more for their full view than their tile shows.
  if(!r.data||r.id==='briefing'||r.id==='note')refresh(r);
 }
 function framePage(r,at){
  const {dialog,content}=r.window,frame=r.window.frame=document.createElement('iframe'),{page,start}=framedPages[r.id];
  dialog.classList.add('page-dialog',r.id+'-dialog');frame.title=r.m.title;frame.src=page+(at||start);
  // The focus goes into the page, so that Escape is heard there.
  const view=r.window;
  // The page in the frame follows the appearance preferences of this one.
  const appearance=()=>{const from=document.documentElement.dataset,to=frame.contentDocument?.documentElement.dataset;
   if(to)for(const key of ['motion','panels'])if(from[key])to[key]=from[key];else delete to[key]};
  document.addEventListener('vi:appearance',appearance);
  dialog.addEventListener('close',()=>document.removeEventListener('vi:appearance',appearance),{once:true});
  frame.onload=()=>{view.loaded=true;appearance();frame.focus()};
  // Escape on the header asks like Close. It is stopped at the key: a `cancel` cannot always be refused.
  if(framedPages[r.id].asks){
   dialog.onkeydown=e=>{if(e.key==='Escape'){e.preventDefault();leaveWindow(r)}};
   dialog.oncancel=e=>{e.preventDefault();leaveWindow(r)};
  }
  content.replaceChildren(frame);
 }
 // What a framed page says; whatever else posts a message is not it.
 function fromPage(e){
  const r=openView;
  if(!r?.window?.frame||e.origin!==location.origin||e.source!==r.window.frame.contentWindow)return;
  // The question shows in the page: the window stays, and the keyboard goes to it.
  if(e.data?.type===r.id+':asking'){clearTimeout(r.window.unheard);r.window.frame.focus()}
  else if(e.data?.type===r.id+':changed'){r.view.random=false;refresh(r)}
  else if(e.data?.type===r.id+':close')r.window.dialog.close();
  else if(e.data?.type===r.id+':settings'){r.window.dialog.close();framedPages[r.id].settings()}
 }
 window.addEventListener('message',fromPage);
 // What the title, an empty part of the tile and its own button do: the full view.
 async function open(r,action=r.m.full){
  try{
   if(['open-weather','open-briefing','open-notes','open-games','open-culture'].includes(action))return openWindow(r);
   if(action==='open-loulou'){louOpen(()=>refresh(r));return}
   if(action==='open-tasks'){openPlanner('tasks',undefined,tasksOnly);return}
   if(action==='open-planner'){openPlanner('calendar');return}
   if(!r.m.permissions.includes(action==='/note'?'note':'navigate')||!['/go writer','/go assistant','/go game-master','/note'].includes(action))throw Error();
   openView?.window?.dialog.close();
   await window.viCore.run(action,'widget');
  }catch{toast('Widget action unavailable.')}
 }
 // The gallery: every widget with its three previews, to add or remove it.
 const choices=new Map();
 const addTile=document.createElement('button');addTile.type='button';addTile.className='dw-add';addTile.textContent='+ Add';
 addTile.onclick=()=>{
  const absent=rows.find(r=>r.hidden),first=absent?choices.get(absent.id):choices.values().next().value;
  first?.toggle.focus();
 };
 const make=(parent,tag,name,content)=>{
  const node=document.createElement(tag);
  if(name)node.className=name;
  if(content!==undefined)node.textContent=content;
  parent.append(node);return node;
 };
 // What a preview shows: what the widget already read, else a made-up example. Nothing is asked again.
 function previewData(r,size){
  if(written(r.m))return {data:{}};
  const {ready,example}=r.m.content;
  if(r.data&&(!ready||ready(r.data,size)))return {data:r.data};
  return {data:example?example(louNow()):null,example:true};
 }
 function drawChoice(r){
  const choice=choices.get(r.id);
  if(!choice)return;
  const name=r.hidden?'Add':'Remove';
  choice.toggle.textContent=name;choice.toggle.setAttribute('aria-label',name+' '+r.m.title);
  for(const view of choice.previews){
   const {data,example}=previewData(r,view.size);
   const blocks=data?blocksOf(r.m,view.size,{...data,reading:'idle'}):[];
   const shown=JSON.stringify([blocks,!!example]);
   if(shown===view.shown)continue;
   view.shown=shown;
   view.body.replaceChildren(window.viBlocks.render(blocks,{actions:r.m.actions}));
   view.tile.dataset.sky=data&&r.m.content.tone?.(data)||'';
   view.caption.querySelector('.dw-example')?.remove();
   if(example)make(view.caption,'span','dw-example','Example');
  }
 }
 // An added widget takes the place that leaves Vi the most room, its own one first.
 function addWidget(r){
  let near,widest=-1;
  for(const wish of [placeOf(r),'left','right','below']){
   const at=freePlace(rows,r,wish);
   if(!at)continue;
   const vi=window.viGrid.pack({...dashboardRoom,tiles:[...shownRows(),{...placeOf(r),id:r.id,size:r.size,...at}]}).vi.width;
   if(vi>widest){near=at;widest=vi}
  }
  change(r,{hidden:false,near});
 }
 async function restoreDefaults(){
  if(!await confirmAction('Restore defaults?','Every widget returns to its default place, size and refresh. Your notes and data are not changed.')||dead)return;
  const fresh=defaultDashboardRows(area());
  for(const r of rows)Object.assign(r,fresh.find(x=>x.id===r.id));
  rows.sort((a,b)=>modules.indexOf(a.m)-modules.indexOf(b.m));
  for(const r of rows){stop(r);r.life.setOpen(false);sync(r)}
  place();save();
 }
 function fillGallery(){
  options.replaceChildren();choices.clear();
  const head=make(options,'header');
  make(head,'h2','','Widgets');
  button(head,'Restore defaults',restoreDefaults).className='';
  button(head,'Close',closeGallery).className='';
  // In the order of the records, which moving a tile does not change.
  for(const m of modules){
   const r=rows.find(x=>x.m===m),card=make(options,'div','dw-choice'),about=make(card,'div','dw-about');
   card.dataset.gallery=r.id;
   make(about,'h3','',m.title);make(about,'p','',m.description);
   const toggleButton=button(about,'',()=>{if(r.hidden)addWidget(r);else change(r,{hidden:true})});toggleButton.className='';
   const host=make(card,'div','dw-previews');
   const previews=offeredSizes(m).map(([size,label])=>{
    const figure=make(host,'figure'),caption=make(figure,'figcaption');
    figure.dataset.preview=size;make(caption,'span','',label);
    const tile=make(figure,'div','dw-tile dw-preview');
    // A picture of the tile: nothing in it can be used.
    tile.inert=true;Object.assign(tile.dataset,{size,color:m.color,kind:m.id});
    make(tile,'span','dw-icon').innerHTML=widgetIcon(m);
    make(tile,'div','dw-head').textContent=m.title;
    return {size,tile,caption,body:make(tile,'div','dw-body')};
   });
   choices.set(r.id,{toggle:toggleButton,previews});
   drawChoice(r);
  }
 }
 function openGallery(){
  options.hidden=false;toggle.setAttribute('aria-expanded','true');
  fillGallery();stage.append(addTile);place();
 }
 function closeGallery(){
  options.hidden=true;toggle.setAttribute('aria-expanded','false');
  options.replaceChildren();choices.clear();addTile.remove();place();toggle.focus();
 }
 // Where `+ Add` goes: a free place at the edge of a side, or in a column already there, else under the left column.
 function addSpot(space,tiles,greeting,shown,edge){
  // On a narrow screen the tiles are stacked on two columns: it takes the next place.
  if(!isWide(space))return window.viGrid.pack({...space,greeting,tiles:[...tiles,{id:'+add',size:'small',anchor:'right',x:0,y:999}]}).tiles.at(-1);
  for(const side of ['left','right']){
   const at=window.viGrid.free({...space,tiles,size:'small',near:side});
   if(at?.anchor!==side)continue;
   const box=window.viGrid.pack({...space,greeting,tiles:[...tiles,{id:'+add',size:'small',...at}]}).tiles.at(-1),spot={...box,anchor:side};
   // The gallery lies between the sides: a new column would make it narrower.
   if(at.x===0||edge(side,[spot])<=edge(side,shown))return spot;
  }
  // As high as what is left there, so that the page does not move.
  const under=Math.max(0,...shown.filter(t=>t.x<232).map(t=>t.y+t.height+12));
  return {x:0,y:under,width:Math.min(220,space.width),height:Math.max(28,Math.min(60,space.height-under))};
 }
 for(const r of rows){
  const card=r.card=document.createElement('article');card.className='daily-widget dw-tile';card.dataset.widget=card.dataset.kind=r.id;card.dataset.color=r.m.color;card.setAttribute('aria-label',r.m.title);
  const icon=document.createElement('span');icon.className='dw-icon';icon.title='Drag to move or use More actions';icon.setAttribute('aria-hidden','true');
  icon.innerHTML=widgetIcon(r.m);
  const head=document.createElement('h3'),title=button(head,r.m.title,()=>open(r));
  title.className='dw-title';title.setAttribute('aria-label','Open '+r.m.title);title.title='Open '+r.m.title;r.title=title;
  r.body=document.createElement('div');r.body.className='dw-body';r.body.textContent='Loading…';r.view=tileViews[r.id]||={};
  const actions=document.createElement('div');actions.className='dw-actions';
  card.append(icon,head,tileMenu(r),r.body,actions);
  card.onclick=e=>{if(!e.target.closest('button,a,input,select,textarea,label')&&!String(window.getSelection()))open(r)};
  card.ondragstart=e=>{const box=card.getBoundingClientRect();drag=r;grip={x:e.clientX-box.left,y:e.clientY-box.top};e.dataTransfer.setData('text/plain',r.id);root.classList.add('dw-moving')};
  card.ondragend=endDrag;
  r.retry=button(actions,'Retry',()=>refresh(r));r.retry.hidden=true;r.retry.dataset.retry='';
  // A drag would take the selection away from a field.
  card.onpointerdown=e=>{card.draggable=isWide(dashboardRoom)&&!e.target.closest('input,textarea')};
  stage.append(card);
  r.life=window.viCore.register('dashboard.'+r.id,{open:()=>refresh(r),close:()=>stop(r),suspend:()=>stop(r),resume:()=>refresh(r),dispose:()=>stop(r)});
  sync(r);
 }
 // Escape ends the drag without a drop.
 stage.ondragover=e=>{if(!drag)return;e.preventDefault();mark(target(e))};
 stage.ondragleave=e=>{if(!stage.contains(e.relatedTarget))marker.hidden=true};
 stage.ondrop=e=>{
  if(!drag)return;e.preventDefault();
  const r=drag,near=target(e);endDrag();
  change(r,{near});
 };
 toggle.onclick=()=>options.hidden?openGallery():closeGallery();
 watch();
 // A gallery left open stays open when the widgets are read again.
 if(!options.hidden)openGallery();
 placeDashboard=watch;
 observer.observe(main);observer.observe(form);
 // Escape closes what is on top first: a window or a menu, then the gallery.
 function escape(e){if(e.key==='Escape'&&!options.hidden&&!document.querySelector('dialog[open],:popover-open:not(#vi-timer)'))closeGallery()}
 document.addEventListener('keydown',escape);
 return ()=>{dead=true;placeDashboard=null;briefingRedraw=null;window.viReadBriefing=null;openView?.window?.dialog.remove();window.removeEventListener('message',fromPage);clearTimeout(noticeTimer);notice.remove();marker.remove();addTile.remove();options.replaceChildren();choices.clear();for(const r of rows)r.menu.remove();observer.disconnect();cancelAnimationFrame(frame);document.removeEventListener('keydown',escape);for(const r of rows)r.life.dispose()};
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
 return `<div class="daily-dashboard"><header class="daily-head"><button type="button" class="dw-customize" id="dashboard-customize" aria-label="Customize" title="Customize" aria-expanded="false" aria-controls="dashboard-options"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><path d="M17.5 14v7M14 17.5h7"/></svg></button></header>
 <div class="daily-stage"><section class="daily-center" aria-label="Vi"><div class="vi-hologram vi-hologram-large daily-hologram" data-orb data-state="idle" role="img" aria-label="Vi hologram">${portrait}</div><div class="daily-greeting"><h1></h1></div></section><section id="dashboard-options" class="dashboard-gallery" aria-label="Widget gallery" hidden></section></div>
 <div class="daily-bar"><form id="dashboard-compose" class="dashboard-compose">${composerParts.start}<label class="sr-only" for="dashboard-message">Message Vi</label><textarea id="dashboard-message" rows="1" maxlength="100000" placeholder="Write a message…"></textarea>${composerParts.model()}${composerParts.actions}</form>${composerParts.panels}</div></div>`
}
// Reads the widgets again without touching the message bar, where a draft or a recording may be under way.
function refreshDashboardWidgets(){
 disposeDashboard?.();
 for(const card of $$('.daily-widget'))card.remove();
 disposeDashboard=mountDashboardWidgets($('.daily-dashboard'),$('#dashboard-options'),$('#dashboard-customize'));
}
function bindDashboard(){
 const form=$('#dashboard-compose'),input=$('#dashboard-message');
 tileViews={};
 refreshDashboardWidgets();
 showGreeting();
 updateModelSelects();
 $('.composer-model',form).onchange=e=>{endTalk();persistModel(e.target).catch(err=>toast(err.message))};
 bindVoiceRecorder();bindComposerKeys();bindAttachments();$('#vi-talk').onclick=beginTalk;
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
  const id=host.dataset.configWidget,m=dashboardModules.find(x=>x.id===id);
  // Each change starts from what is saved, so that one widget's settings never undo another's.
  // False when the Dashboard has no room for the change.
  const update=patch=>{
   const rows=loadDashboardRows(),row=rows.find(r=>r.id===id),next=withPlace(rows,row,patch);
   if(!next)return false;
   Object.assign(row,next);saveDashboardRows(rows);
   // A widget that grows may have to change sides.
   if(position)position.value=sideOf(row);
   return true;
  };
  let position;
  const row=loadDashboardRows().find(r=>r.id===id);
  const field=(label,values,value,key,read=String)=>{
   const l=document.createElement('label'),select=document.createElement('select');
   l.append(document.createTextNode(label+' '),select);
   for(const [v,t] of values)select.add(new Option(t,v));select.value=String(value);
   let kept=select.value;
   select.onchange=()=>{if(update({[key]:read(select.value)}))kept=select.value;else select.value=kept};host.append(l);return select;
  };
  const l=document.createElement('label'),check=document.createElement('input');check.type='checkbox';check.checked=!row.hidden;
  check.onchange=()=>{if(!update({hidden:!check.checked}))check.checked=false};l.append(check,document.createTextNode(' Show on Dashboard'));host.append(l);
  if(id==='briefing')briefingChoices(host);
  if(id==='weather')placeForm(host,()=>toast('Location saved'));
  field('Size',offeredSizes(m),row.size,'size');
  position=field('Position',[['left','Left'],['right','Right'],['below','Under Vi']],sideOf(row),'near');
  field('Refresh',intervalsOf(m),row.interval,'interval',Number);
 }
}
