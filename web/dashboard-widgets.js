// The record of each widget, and register(), which checks any record before it is added.
(()=>{
 'use strict';
 const icons={
  weather:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  writer:'<path d="m4 16-.8 4.8L8 20l11-11-4-4zM13 7l4 4"/>',
  loulou:'<path d="M12 12c-3 0-6 3-6 5.5S8 21 12 20s6 2 6-2.5-3-5.5-6-5.5z"/><circle cx="6" cy="10" r="1.6"/><circle cx="9.5" cy="6" r="1.6"/><circle cx="14.5" cy="6" r="1.6"/><circle cx="18" cy="10" r="1.6"/>',
  briefing:'<path d="M4 6h16M4 12h16M4 18h10"/>',
  planner:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4m8-4v4"/>',
  tasks:'<path d="m3 6 2 2 3-3M3 17l2 2 3-3M12 7h9M12 18h9"/>',
  game:'<path d="m12 3 8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9"/>',
  note:'<path d="M5 3h14v12l-6 6H5zM19 15h-6v6M8 8h8M8 12h5"/>',
  games:'<path d="M7 6h10a5 5 0 0 1 5 5l.3 4.6a2.7 2.7 0 0 1-4.8 1.9L15.5 15h-7l-2 2.500a2.7 2.7 0 0 1-4.8-1.9L2 11a5 5 0 0 1 5-5zM8 9v4m-2-2h4m5.500-1h.01M18 12.500h.01"/>',
  culture:'<path d="M5 11h14l-2 10H7zM10 11l.6 10m3.4-10-.6 10M6 11a3 3 0 0 1 2-5 3 3 0 0 1 5-2 3 3 0 0 1 5 3 2.500 2.500 0 0 1 0 4"/>'
 };
 const colors=['sky','violet','green','orange','blue','plum','pink'];
 const sizes=['small','medium','large'],sides=['left','right','below'];
 const sources=['weather','documents','loulou','clock','planner','tasks','campaigns','capture','games','culture'];
 // The closed list of actions, each with the permission it needs.
 const actions={
  'open-weather':'weather','set-location':'weather','open-briefing':'clock','read-briefing':'clock',
  'open-loulou':'loulou','toggle-walk':'loulou','add-meal':'loulou','add-mood':'loulou','quick-walk':'loulou','quick-meal':'loulou',
  'open-document':'documents','new-document':'documents','resume-campaign':'campaigns',
  'save-note':'capture','open-note':'capture','open-notes':'capture',
  'open-games':'games','open-game':'games','add-game':'games','draw-game':'games','show-next':'games','play-next':'games','games-settings':'games',
  'open-culture':'culture','open-work':'culture','add-work':'culture','step-work':'culture','finish-work':'culture','other-work':'culture','draw-work':'culture','queue-work':'culture',
  'open-planner':'planner','new-event':'planner','previous-month':'planner','next-month':'planner','pick-day':'planner',
  'open-tasks':'tasks','new-task':'tasks','add-task':'tasks','complete-task':'tasks','filter-tasks':'tasks',
  '/go writer':'navigate','/go assistant':'navigate','/go game-master':'navigate','/note':'note'
 };
 const permissions=new Set([...sources,...Object.values(actions)]);
 const fields=['id','title','description','icon','color','sizes','defaultSize','defaultSide','source','interval','content','full','actions','permissions'];
 const list=[];
 const words=(value,most)=>typeof value==='string'&&value.trim()!==''&&value.length<=most;
 const some=(value,from)=>Array.isArray(value)&&new Set(value).size===value.length&&value.every(v=>from(v));
 // Content is made of functions of what was read, or of the blocks themselves: a record of data only.
 const written=content=>Object.values(content).some(Array.isArray);
 function contentFault(d){
  const missing='Content is missing for a size.';
  if(!d.content||typeof d.content!=='object')return missing;
  if(!written(d.content))return d.sizes.some(size=>typeof d.content[size]!=='function')?missing:'';
  if(d.sizes.some(size=>!Array.isArray(d.content[size])))return missing;
  for(const [view,blocks] of Object.entries(d.content)){
   if(view!=='full'&&!sizes.includes(view))return 'Unknown content.';
   try{window.viBlocks.check(blocks,d.actions)}catch(e){return e.message}
  }
  return '';
 }
 // Why a record is refused, or ''.
 function fault(d){
  if(!d||typeof d!=='object'||Array.isArray(d))return 'Not a widget record.';
  if(Object.keys(d).some(k=>!fields.includes(k)))return 'Unknown field.';
  if(typeof d.id!=='string'||!/^[a-z][a-z0-9-]{0,39}$/.test(d.id))return 'Invalid id.';
  if(list.some(other=>other.id===d.id))return 'This id is already taken.';
  if(!words(d.title,60)||!words(d.description,200))return 'Invalid title or description.';
  if(!Object.hasOwn(icons,d.icon)||!colors.includes(d.color))return 'Unknown icon or color.';
  if(!some(d.sizes,v=>sizes.includes(v))||!d.sizes.includes(d.defaultSize)||!sides.includes(d.defaultSide))return 'Invalid size or side.';
  if(!some(d.permissions,v=>permissions.has(v)))return 'Unknown permission.';
  if(!sources.includes(d.source)||!d.permissions.includes(d.source))return 'Unknown or forbidden source.';
  if(!Number.isInteger(d.interval)||d.interval<0||d.interval>86400)return 'Invalid refresh interval.';
  if(!some(d.actions,v=>Object.hasOwn(actions,v)&&d.permissions.includes(actions[v])))return 'Unknown or forbidden action.';
  if(!d.actions.includes(d.full))return 'The full view must be one of the actions.';
  return contentFault(d);
 }
 // A refused record changes nothing for the others.
 function register(definition){
  const error=fault(definition);
  if(error)return {ok:false,error};
  // Blocks are copied, so that they cannot be changed once checked.
  const content=written(definition.content)?JSON.parse(JSON.stringify(definition.content)):definition.content;
  list.push(Object.freeze({...definition,content}));return {ok:true};
 }

 const at=day=>new Date(day+'T12:00');
 const iso=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
 const shift=(day,days)=>{const d=at(day);d.setDate(d.getDate()+days);return iso(d)};
 const short=day=>new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short'}).format(at(day));
 const text=value=>[{type:'text',text:value}];
 const buttons=(...items)=>({type:'buttons',items});
 // The one line of a narrow tile: a long title is shortened, never the figure after it.
 const line=(label,title,figure)=>[{type:'list',label,items:[{title,detail:'· '+figure}]}];

 const onDay=(e,day)=>e.occurrence_start.slice(0,10)<=day&&e.occurrence_end>day+'T00:00';
 const upcoming=data=>data.events.filter(e=>e.occurrence_end>data.now);
 function when(e,today){
  const day=e.occurrence_start.slice(0,10);
  const name=day<=today?'Today':day===shift(today,1)?'Tomorrow':short(day);
  return day<today||e.all_day?name:name+' '+e.occurrence_start.slice(11);
 }
 const newEvent=day=>({label:'+ Event',action:'new-event',value:day,primary:true});
 // The Monday the month's grid starts on.
 const gridStart=month=>shift(month+'-01',-((at(month+'-01').getDay()+6)%7));
 const event=(title,day,from,to)=>({title,occurrence_start:day+'T'+from,occurrence_end:to?day+'T'+to:shift(day,1)+'T00:00',all_day:!to});
 const planner={
  // A browsed month has no next events, and only the Large tile reads the days before today.
  ready:(data,size)=>size==='large'?data.grid:data.month===data.today.slice(0,7),
  example(now){
   const today=now.slice(0,10),month=today.slice(0,7),start=gridStart(month);
   const events=[event('Team day',today,'00:00'),event('Dentist',shift(today,1),'14:00','15:00'),event('Lunch with Sam',shift(today,3),'12:30','13:30')];
   return {events,now,today,start,end:shift(start,42),month,day:today,grid:true};
  },
  small(data){
   const next=upcoming(data)[0];
   // The tile is narrow: for an event of today, its time says enough.
   return text(next?when(next,data.today).replace(/^Today (?=\d)/,'')+' · '+next.title:'No upcoming events');
  },
  medium(data){
   const next=upcoming(data).slice(0,3),open={label:'Open planner',action:'open-planner'};
   if(!next.length)return [...text('No upcoming events.'),buttons(newEvent(data.today),open)];
   return [{type:'list',label:'Next events',items:next.map(e=>({lead:when(e,data.today),title:e.title}))},buttons(open)];
  },
  large(data){
   const marks=[];
   for(let day=data.start;day<data.end;day=shift(day,1))if(data.events.some(e=>onDay(e,day)))marks.push(day);
   const chosen=data.events.filter(e=>onDay(e,data.day));
   const items=chosen.slice(0,3).map(e=>({lead:e.all_day?'All day':e.occurrence_start.slice(0,10)<data.day?'Continues':e.occurrence_start.slice(11),title:e.title}));
   return [
    {type:'month',month:data.month,selected:data.day,today:data.today,marks,previous:'previous-month',next:'next-month',pick:'pick-day'},
    ...(chosen.length?[{type:'list',label:'Events on '+short(data.day),items}]:text('Nothing scheduled.')),
    ...(chosen.length>3?text('+'+(chosen.length-3)+' more'):[]),
    buttons(newEvent(data.day))
   ];
  }
 };

 const dueText=(t,today)=>!t.due?'':!t.done&&t.due<today?'Overdue':!t.done&&t.due===today?'Due today':'Due '+short(t.due);
 const taskRow=today=>t=>({title:t.title,detail:dueText(t,today),done:!!t.done,check:'complete-task',value:t.id});
 const byDue=(a,b)=>a.due<b.due?-1:a.due>b.due?1:0;
 const filters=[['today','Today'],['upcoming','Upcoming'],['all','All'],['done','Done']];
 const nothing={today:'Nothing due today.',upcoming:'No upcoming tasks.',all:'No tasks yet.',done:'No completed tasks.'};
 function filtered(data){
  const {items,filter,today}=data;
  if(filter==='today')return items.filter(t=>!t.done&&t.due&&t.due<=today).sort(byDue);
  if(filter==='upcoming')return items.filter(t=>!t.done&&t.due>today).sort(byDue);
  // Open tasks first, so that the ticked ones do not take their place.
  return filter==='all'?[...items].sort((a,b)=>a.done-b.done):items;
 }
 const newTask={label:'+ Task',action:'new-task',primary:true};
 const addTask={type:'field',name:'task',label:'New task',placeholder:'Add a task',maxlength:200,submit:'add-task'};
 const tasks={
  ready(data,size){
   if(size==='small')return !!data.summary;
   if(!data.items)return false;
   if(size==='medium')return !data.items.slice(0,3).some(t=>t.done);
   // `All` also lists the completed tasks, unless the open ones already fill the tile.
   return data.filter!=='all'||data.status==='all'||data.items.length>=5;
  },
  example(now){
   const today=now.slice(0,10);
   const items=['Water the plants','Reply to Sam','Book the train','Renew the library card'].map((title,i)=>({id:'example'+i,title,due:shift(today,i*2),done:false}));
   return {summary:{open:4,due:1},items,more:false,today,filter:'all',status:'all'};
  },
  small:data=>text(data.summary.open?data.summary.open+' open · '+data.summary.due+' due':'No open tasks'),
  medium(data){
   const next=data.items.slice(0,3);
   return [...(next.length?[{type:'list',label:'Open tasks',items:next.map(taskRow(data.today))}]:text('No open tasks.')),addTask];
  },
  large(data){
   const rows=filtered(data).slice(0,5),partial=data.more&&(data.filter==='today'||data.filter==='upcoming');
   return [
    {type:'tabs',label:'Show',selected:data.filter,action:'filter-tasks',items:filters.map(([value,label])=>({value,label}))},
    ...(rows.length?[{type:'list',label:'Tasks',items:rows.map(taskRow(data.today))}]:text(nothing[data.filter])),
    ...(partial?text('Only the first 100 tasks are sorted here.'):[]),
    buttons(newTask)
   ];
  }
 };

 // The names and limits of CONDITIONS in backend/vi_context.py, with the colour each gives the tile.
 const skies=[[0,'Clear','clear'],[3,'Partly cloudy or overcast','cloudy'],[48,'Fog','cloudy'],[57,'Drizzle','rain'],[67,'Rain','rain'],[77,'Snow','snow'],[82,'Rain showers','rain'],[86,'Snow showers','snow'],[99,'Thunderstorm','rain']];
 const sky=code=>(Number.isFinite(code)&&skies.find(([limit])=>code<=limit))||[0,'—',''];
 // A value the forecast did not give shows as —, never as a made-up one.
 const degrees=(v,unit=' °C')=>Number.isFinite(v)?Math.round(v)+unit:'—';
 const chance=v=>Number.isFinite(v)?v+'%':'—';
 const weekday=day=>new Intl.DateTimeFormat('en-GB',{weekday:'short'}).format(at(day));
 const todays=({daily})=>({high:degrees(daily.temperature_2m_max?.[0]),low:degrees(daily.temperature_2m_min?.[0]),rain:chance(daily.precipitation_probability_max?.[0])});
 const nowValue=d=>({type:'value',value:degrees(d.current.temperature_2m),label:sky(d.current.weather_code)[1]+' · '+d.place.name});
 const todayStats=d=>{const t=todays(d);return {type:'stats',items:[{value:t.high,label:'High'},{value:t.low,label:'Low'},{value:t.rain,label:'Rain'}]}};
 // The columns of a tile are narrower than this word: it may be hyphenated there.
 const skyName=code=>sky(code)[1].replace('Thunderstorm','Thunder\u00adstorm');
 const forecast=(label,items)=>items.length?{type:'forecast',label,items}:{type:'text',text:label+': —'};
 // The hours after the forecast's own time, which is that of the place.
 function hours(d,count){
  const h=d.hourly,from=d.current.time||d.now;
  const next=(h?.time||[]).map((time,i)=>({time,i})).filter(x=>x.time>from).slice(0,count);
  return forecast('Next '+count+' hours',next.map(({time,i})=>({label:time.slice(11),value:degrees(h.temperature_2m?.[i],'°'),detail:skyName(h.weather_code?.[i])})));
 }
 function days(d,count,rain){
  const day=d.daily,length=Math.min(count,day.temperature_2m_max?.length||0);
  return forecast('Next '+count+' days',Array.from({length},(_,i)=>({
   label:i===0?'Today':day.time?.[i]?weekday(day.time[i]):'—',
   value:degrees(day.temperature_2m_max[i],'°')+' / '+degrees(day.temperature_2m_min?.[i],'°'),
   detail:skyName(day.weather_code?.[i])+(rain?' · Rain '+chance(day.precipitation_probability_max?.[i]):'')
  })));
 }
 const noPlace='Set your location to see the forecast.';
 const setPlace=buttons({label:'Set location',action:'set-location',primary:true});
 const later=(now,count)=>{const d=new Date(now);d.setHours(d.getHours()+count,0);return iso(d)+'T'+String(d.getHours()).padStart(2,'0')+':00'};
 const weather={
  example(now){
   const next=Array.from({length:7},(_,i)=>shift(now.slice(0,10),i)),ahead=Array.from({length:24},(_,i)=>later(now,i+1));
   return {place:{name:'Example town'},now,current:{time:now,temperature_2m:12,weather_code:1},
    daily:{time:next,temperature_2m_max:[14,13,11,12,15,16,14],temperature_2m_min:[7,6,5,5,8,9,7],precipitation_probability_max:[10,40,70,20,0,0,30],weather_code:[1,3,61,3,0,0,51]},
    hourly:{time:ahead,temperature_2m:ahead.map((_,i)=>12-i%6),weather_code:ahead.map(()=>1),precipitation_probability:ahead.map(()=>10)}};
  },
  small:d=>text(d.place?degrees(d.current.temperature_2m)+' · '+sky(d.current.weather_code)[1]:'Set your location'),
  medium:d=>d.place?[nowValue(d),todayStats(d)]:[...text(noPlace),setPlace],
  large(d){
   if(!d.place)return [...text(noPlace),setPlace];
   const t=todays(d);
   return [nowValue(d),...text('High '+t.high+' · Low '+t.low+' · Rain '+t.rain),hours(d,6),days(d,5)];
  },
  full:d=>d.place?[nowValue(d),todayStats(d),hours(d,24),days(d,7,true)]:[...text(noPlace),setPlace],
  // What Daily Briefing shows and reads for the weather.
  sentence(d){
   if(!d.place)return noPlace;
   const t=todays(d);
   return d.place.name+' · '+degrees(d.current.temperature_2m)+' · Today '+t.low.replace(' °C','')+'–'+t.high+' · Rain '+t.rain;
  },
  tone:d=>d.place?sky(d.current.weather_code)[2]:''
 };

 const reading={idle:'Read briefing',preparing:'Preparing briefing…',reading:'Stop briefing'};
 const readButton=d=>({label:reading[d.reading],action:'read-briefing',primary:true});
 const openAssistant={label:'Open Assistant',action:'/go assistant'};
 const briefingRows=lines=>({type:'list',label:'Briefing',items:lines.map(l=>({lead:l.title,title:l.text??'—'}))});
 function sourced(d,count,extra){
  if(!d.chosen)return [...text('No sources chosen.'),buttons({label:'Choose sources',action:'open-briefing',primary:true})];
  return [briefingRows((d.lines||[]).slice(0,count)),buttons(readButton(d),...extra)];
 }
 const briefing={
  // The narrow tile reads the next event, the others one line per source.
  ready:(data,size)=>size==='small'?!!data.agenda:!data.chosen||(!!data.lines&&data.lines.length>=Math.min(data.chosen,size==='large'?8:3)),
  example(now){
   const lines=[['Agenda','1 today · 14:00 Dentist'],['Tasks','4 open · 1 due'],['Writer','3 saved documents'],['Game Master','1 saved campaign']].map(([title,text])=>({title,text}));
   return {chosen:lines.length,lines,agenda:planner.example(now),reading:'idle'};
  },
  // While it reads, the narrow tile gives its one line to the button that stops it.
  small:d=>d.reading!=='idle'?[buttons(readButton(d))]:d.agenda?planner.small(d.agenda):text('—'),
  medium:d=>sourced(d,3,[]),
  large:d=>sourced(d,8,[openAssistant]),
  full:d=>!d.chosen?text('No sources chosen.'):!d.lines?text('Loading…'):[briefingRows(d.lines),buttons(readButton(d),openAssistant)]
 };

 const counted=(n,one)=>n.toLocaleString('en-GB')+' '+one+(n===1?'':'s');

 const newDocument={label:'New document',action:'new-document'};
 const noDocuments=()=>[...text('No documents yet.'),buttons({...newDocument,primary:true})];
 const resume=(action,value)=>({label:'Resume',action,value,primary:true});
 function goal(doc){
  if(!(doc.goal>0))return text(counted(doc.words,'word'));
  return [...text(doc.words.toLocaleString('en-GB')+' of '+counted(doc.goal,'word')),{type:'progress',value:doc.words,max:doc.goal,label:'Word goal'}];
 }
 const writer={
  example:()=>({docs:[{id:'example0',title:'The lighthouse, chapter 2',words:1240,goal:2000},{id:'example1',title:'Letter to Sam',words:310,goal:0},{id:'example2',title:'Recipe notes',words:95,goal:0}]}),
  small:d=>d.docs.length?line('Last document',d.docs[0].title,counted(d.docs[0].words,'word')):text('No documents yet'),
  medium(d){
   const last=d.docs[0];
   if(!last)return noDocuments();
   return [{type:'text',text:last.title,clamp:2},...goal(last),buttons(resume('open-document',last.id))];
  },
  large(d){
   if(!d.docs.length)return noDocuments();
   return [{type:'list',label:'Recent documents',items:d.docs.slice(0,4).map(x=>({title:x.title,detail:counted(x.words,'word'),open:'open-document',value:x.id}))},
    ...(d.docs[0].goal>0?goal(d.docs[0]):[]),buttons(newDocument)];
  }
 };

 const noCampaigns=()=>[...text('No campaigns yet.'),buttons({label:'Open Game Master',action:'/go game-master',primary:true})];
 const turn=c=>'Turn '+c.turns;
 const scene=(c,lines)=>c.scene?[{type:'text',text:c.scene,clamp:lines}]:[];
 const game={
  example:()=>({campaigns:[{id:'example0',name:'The Sunken Keep',character:'Wren',hp:14,hpMax:20,location:'Flooded hall',turns:12,scene:'The water is still. Somewhere below, a bell rings once.'},
   {id:'example1',name:'Desert Road',character:'Ilo',hp:9,hpMax:9,location:'Caravan camp',turns:3,scene:''}]}),
  small:d=>d.campaigns.length?line('Last campaign',d.campaigns[0].name,turn(d.campaigns[0])):text('No campaigns yet'),
  medium(d){
   const c=d.campaigns[0];
   if(!c)return noCampaigns();
   return [{type:'text',text:c.name,clamp:1},{type:'text',text:(c.location||'—')+' · '+turn(c),clamp:1},...scene(c,2),buttons(resume('resume-campaign',c.id))];
  },
  large(d){
   const [c,...others]=d.campaigns;
   if(!c)return noCampaigns();
   return [{type:'text',text:c.name,clamp:1},...scene(c,5),
    {type:'text',text:c.character+' · '+c.hp+'/'+c.hpMax+' HP',clamp:1},{type:'text',text:(c.location||'—')+' · '+turn(c),clamp:1},
    ...(others.length?[{type:'list',label:'Other campaigns',items:others.slice(0,3).map(x=>({title:x.name,detail:turn(x),open:'resume-campaign',value:x.id}))}]:[]),
    buttons(resume('resume-campaign',c.id))];
  }
 };

 const minutes=seconds=>Math.round((seconds||0)/60)+' min';
 const walks=d=>counted(d.walks,'walk')+' · '+minutes(d.totals.walk);
 function vet(d){
  const next=d.reminders[0];
  if(!next)return 'No vet reminders.';
  const when=next.moment<=d.now?'Vet due':'Next vet '+short(next.moment.slice(0,10));
  return when+' · '+(next.note||'Reminder');
 }
 const walkButton=d=>({label:d.active?'End walk':'Start walk',action:'toggle-walk',value:d.active?'end':'start',primary:true});
 // One press saves it, without opening the window: minutes for a walk, grams for a meal.
 const quick=[{label:'+15 min',name:'Add 15 minute walk',action:'quick-walk',value:'15'},{label:'+30 min',name:'Add 30 minute walk',action:'quick-walk',value:'30'},{label:'+150 g',name:'Add 150 g meal',action:'quick-meal',value:'150'}];
 // The walked minutes of the seven days ending today.
 function week(d){
  const days=Array.from({length:7},(_,i)=>shift(d.today,i-6));
  return {type:'bars',label:'Walk minutes this week',items:days.map(day=>({label:weekday(day),value:Math.round(d.entries.filter(e=>e.kind==='walk'&&!e.started&&e.moment.startsWith(day)).reduce((sum,e)=>sum+e.value,0)/60)}))};
 }
 const loulou={
  example(now){
   const today=now.slice(0,10);
   const entries=[20,35,25,40,30,45,25].map((walked,i)=>({kind:'walk',moment:shift(today,i-6)+'T08:00',value:walked*60,started:null}));
   return {walks:2,totals:{walk:2700,meal:180},entries,reminders:[{moment:shift(today,12)+'T10:00',note:'Vaccine booster'}],active:null,now,today};
  },
  small:d=>text((d.active?'Walking · ':'')+walks(d)),
  medium:d=>[{type:'value',value:minutes(d.totals.walk),label:d.active?'Walk in progress':'Walked today'},{type:'text',text:vet(d),clamp:1},buttons(walkButton(d),...quick)],
  large:d=>[
   {type:'stats',items:[{value:String(d.walks),label:'Walks'},{value:minutes(d.totals.walk),label:'Walked'},{value:(d.totals.meal||0)+' g',label:'Food'}]},
   week(d),{type:'text',text:vet(d),clamp:2},
   buttons(walkButton(d),{label:'Add meal',action:'add-meal'},{label:'Add mood',action:'add-mood'})
  ]
 };

 const draft={type:'field',name:'note',label:'Note',placeholder:'Capture an idea',multiline:true,maxlength:100000};
 const save={label:'Save note',action:'save-note',primary:true};
 function notes(data,count){
  if(!data.notes)return text('Loading…');
  if(!data.notes.length)return text('No notes yet.');
  return [{type:'list',label:'Latest notes',items:data.notes.slice(0,count).map(n=>({title:n.title,open:'open-note',value:n.id}))}];
 }
 const note={
  ready:(data,size)=>size!=='large'||!!data.notes,
  example:()=>({notes:['Gift ideas','A name for the boat','Call the garage'].map((title,i)=>({id:'example'+i,title}))}),
  small:()=>text('Capture an idea'),
  medium:()=>[draft,buttons(save)],
  large:d=>[draft,buttons(save),...notes(d,3)],
  full:d=>[draft,buttons(save,{label:'Quick Note window',action:'/note'}),...notes(d,20)]
 };

 // The same three states as the games page and the server: finished, without a story, else to play.
 const finished=g=>/^\d{4}$/.test(g.completion);
 const toPlay=g=>!finished(g)&&g.completion!=='NO STORY'&&g.progression!=='NO STORY';
 // As the games page and the server name a game: its row moves when another is added.
 const gameKey=g=>g.title.trim()+'|'+g.year.trim();
 const gameAt=(data,row)=>data.games.find(g=>g.row===row);
 const gameCover=g=>({file:g.cover||undefined,title:g.title,action:'open-game',value:gameKey(g)});
 const chooseGames=()=>[...text('Choose your games file'),buttons({label:'Settings',action:'games-settings',primary:true})];
 const tally=n=>n.toLocaleString('en-GB');
 const myGames={
  // Until a games file is chosen, the gallery shows an example.
  ready:data=>data.configured,
  example(now){
   const year=+now.slice(0,4),one=(row,title,completion='')=>({row,title,year:'',cover:'',platform:'PC',note:'',completion,progression:''});
   return {configured:true,next:2,queue:[],finished:[4,5,6,7],rated:[],year,drawn:'Hades|',
    games:[one(2,'Hollow Knight'),one(3,'Hades'),one(4,'Celeste',String(year)),one(5,'Portal',String(year-1)),one(6,'Limbo',String(year-2)),one(7,'Journey',String(year-4))]};
  },
  key:gameKey,
  // The drawn game stays while it is to play; drawing again takes another one, if there is one.
  draw(games,drawn,again){
   const pool=games.filter(toPlay);
   if(!again&&pool.some(g=>gameKey(g)===drawn))return drawn;
   const others=pool.filter(g=>gameKey(g)!==drawn),from=others.length?others:pool;
   return from.length?gameKey(from[Math.floor(Math.random()*from.length)]):'';
  },
  // What Daily Briefing shows and reads.
  sentence(data){
   if(!data.configured)return 'No games file chosen.';
   const next=gameAt(data,data.next),left=tally(data.games.filter(toPlay).length)+' to play';
   return next?'Next: '+next.title+' · '+left:left;
  },
  small(data){
   if(!data.configured)return chooseGames();
   const next=gameAt(data,data.next),last=gameAt(data,data.rated[0]);
   if(next)return [{type:'list',label:'Next game',items:[{lead:'Next ·',title:next.title}]}];
   if(last)return line('Last rated game',last.title,last.note+'/10');
   return text(tally(data.games.filter(toPlay).length)+' to play');
  },
  medium(data){
   if(!data.configured)return chooseGames();
   // The chosen next game, until another one is drawn on request.
   const next=gameAt(data,data.next);
   const game=(!data.random&&next)||data.games.find(g=>toPlay(g)&&gameKey(g)===data.drawn);
   if(!game)return text('Nothing left to play.');
   // Its place in the queue, if it has one.
   const key=gameKey(game),place=data.queue.map(row=>gameAt(data,row)).findIndex(g=>!!g&&gameKey(g)===key);
   const chosen=place>=0||(!!next&&gameKey(next)===key);
   return [
    {type:'covers',items:[gameCover(game)]},
    {type:'list',label:'Drawn game',items:[{lead:!chosen?undefined:place>0?`#${place+1} ·`:'Next ·',title:game.title,open:'open-game',value:key}]},
    ...(game.platform?[{type:'text',text:game.platform,clamp:1}]:[]),
    buttons({label:next&&!data.random?'Draw a game':'Draw again',action:'draw-game',primary:true},
     ...(chosen?[]:[{label:'Play next',action:'play-next',value:key}]),
     ...(next&&data.random&&gameKey(next)!==key?[{label:'My next game',action:'show-next'}]:[]))
   ];
  },
  large(data){
   if(!data.configured)return chooseGames();
   const done=data.games.filter(finished),open=data.games.filter(toPlay).length;
   const years=Array.from({length:10},(_,i)=>String(data.year-9+i));
   // The next games and the last finished ones, in the order Vi Studio saw them finished:
   // the spreadsheet only has years. Two of each when there are both.
   const both=data.queue.length&&data.finished.length?2:4;
   const shelf=(label,rows)=>rows.length?[{type:'text',text:label},{type:'covers',label,items:rows.map(row=>gameAt(data,row)).filter(Boolean).slice(0,both).map(gameCover)}]:[];
   const shelves=[...shelf('Next up',data.queue),...shelf('Last finished',data.finished)];
   return [
    {type:'stats',items:[{value:tally(done.length),label:'Finished'},{value:tally(open),label:'To play'},{value:tally(data.games.length-done.length-open),label:'No story'}]},
    {type:'bars',label:'Games finished per year',items:years.map(year=>({label:year,value:done.filter(g=>g.completion===year).length}))},
    ...(shelves.length?shelves:text('Games you finish from now on show here.')),
    buttons({label:'Add game',action:'add-game',primary:true})
   ];
  }
 };

 // Culture Corn. A work has finished once its status says so or it has a date.
 const toDiscover=w=>w.status==='todo';
 const isFinished=w=>w.status==='done'||!!w.finished;
 const inProgress=works=>works.filter(w=>w.status==='doing').sort((a,b)=>b.updated-a.updated);
 // By the date finished, then by the last change; those without a date come after.
 const lastFinished=works=>works.filter(w=>isFinished(w)&&w.status!=='doing').sort((a,b)=>b.finished.localeCompare(a.finished)||b.updated-a.updated);
 const workById=(works,id)=>works.find(w=>w.id===id);
 // A row whose title opens the card of the work.
 const titled=(label,w,extra)=>({type:'list',label,items:[{title:w.title,open:'open-work',value:w.id,...extra}]});
 const addWork={label:'Add',action:'add-work',primary:true};
 const workCover=w=>({file:w.cover||undefined,title:w.title,action:'open-work',value:w.id,...(w.kind==='music'&&{square:true})});
 const shelf=(label,works)=>({type:'covers',label,from:'culture',items:works.map(workCover)});
 const workKinds={film:['Film','Films'],series:['Series','Series'],book:['Book','Books'],comic:['Comic','Comics'],music:['Album','Music']};
 // The one thing to do with a work in progress; none at the end of a series or comic that still runs.
 function nextStep(w){
  if(w.step)return {label:w.step,action:'step-work',value:w.id};
  if(w.kind==='book')return {label:'Update page',action:'open-work',value:w.id};
  if(w.kind!=='film'&&w.fields.airing==='Running')return null;
  return {label:'Mark finished',action:'finish-work',value:w.id};
 }
 const culture={
  // While the collection is empty, the gallery shows an example.
  ready:data=>data.works.length>0,
  example(now){
   const one=(id,kind,title,status,extra={})=>({id,kind,title,status,year:null,cover:'',rating:null,finished:'',progress:'',step:'',updated:0,fields:{},...extra});
   return {queue:['d'],drawn:'d',works:[
    one('a','series','Severance','doing',{year:2022,progress:'S2 E4',step:'+1 episode',updated:2}),
    one('b','book','Piranesi','doing',{year:2020,progress:'p. 120 of 272',updated:1}),
    one('c','film','Dune','done',{year:2021,rating:9,finished:now.slice(0,4)}),
    one('d','comic','Akira','todo',{year:1982})]};
  },
  // The drawn work stays while it is to discover; drawing again takes another one, if there is one.
  draw(works,drawn,again){
   const pool=works.filter(toDiscover);
   if(!again&&pool.some(w=>w.id===drawn))return drawn;
   const others=pool.filter(w=>w.id!==drawn),from=others.length?others:pool;
   return from.length?from[Math.floor(Math.random()*from.length)].id:'';
  },
  // Medium shows the drawn work on request, and when nothing is in progress.
  showsDrawn:data=>!data.works.some(w=>w.status==='doing')||(data.random&&data.works.some(toDiscover)),
  // The work in progress after this one, going round.
  after(works,id){
   const list=inProgress(works);
   return list[(Math.max(0,list.findIndex(w=>w.id===id))+1)%list.length]?.id;
  },
  medium(data){
   const doing=inProgress(data.works),left=data.works.some(toDiscover);
   if(!culture.showsDrawn(data)){
    const now=doing.find(w=>w.id===data.shown)||doing[0],step=nextStep(now);
    const said=[now.progress,step?'':'Up to date'].filter(Boolean).join(' · ');
    return [shelf('In progress',[now]),titled('In progress',now),...(said?text(said):[]),
     buttons(...[step&&{...step,primary:true},doing.length>1&&{label:'Other',action:'other-work'},left&&{label:'Draw',action:'draw-work'}].filter(Boolean))];
   }
   const drawn=workById(data.works,data.drawn);
   if(!drawn)return [...text('Nothing to discover yet.'),buttons(addWork)];
   // Its place in the queue, if it has one.
   const place=data.queue.indexOf(drawn.id);
   return [shelf('Drawn work',[drawn]),titled('Drawn work',drawn,{lead:place<0?undefined:place?`#${place+1} ·`:'Next ·'}),
    ...text([workKinds[drawn.kind][0],drawn.year].filter(Boolean).join(' · ')),
    buttons({label:'Draw again',action:'draw-work',primary:true},
     ...(place<0?[{label:'Up next',action:'queue-work',value:drawn.id}]:[]),
     ...(doing.length?[{label:'In progress',action:'other-work'}]:[]))];
  },
  large(data){
   const done=data.works.filter(isFinished),doing=inProgress(data.works);
   const first=doing.length?['In progress',doing]:['Up next',data.queue.map(id=>workById(data.works,id)).filter(Boolean)];
   const shelves=[first,['Last finished',lastFinished(data.works)]].filter(([,list])=>list.length);
   // Two shelves of two pictures; alone, a shelf holds four.
   const most=shelves.length>1?2:4;
   return [
    {type:'stats',items:Object.entries(workKinds).map(([kind,[,label]])=>({value:tally(done.filter(w=>w.kind===kind).length),label}))},
    ...(shelves.length?shelves.flatMap(([label,list])=>[...text(label),shelf(label,list.slice(0,most))]):text('What you watch and read shows here.')),
    buttons(addWork)
   ];
  },
  // What Daily Briefing shows and reads: the work last touched, and the next of the queue.
  sentence(data){
   const [now]=inProgress(data.works),next=workById(data.works,data.queue[0]);
   return [now&&'In progress: '+now.title+(now.progress?' ('+now.progress+')':''),next&&'Up next: '+next.title].filter(Boolean).join(' · ')||'Nothing in progress';
  },
  small(data){
   const [now]=inProgress(data.works);
   if(now)return [titled('In progress',now,now.progress?{detail:'· '+now.progress}:{})];
   const next=workById(data.works,data.queue[0]);
   if(next)return [titled('Up next',next,{lead:'Next ·'})];
   const [last]=lastFinished(data.works);
   if(last)return [titled('Last finished',last,last.rating===null?{}:{detail:'· '+last.rating+'/10'})];
   const left=data.works.filter(toDiscover).length;
   if(left)return text(tally(left)+' to discover');
   return [...text(data.works.length?'Nothing to discover':'Add your first work'),buttons(addWork)];
  }
 };

 // In the display order of the default layout.
 for(const definition of [
  {id:'weather',title:'Weather',description:'The sky and the forecast for your place.',icon:'weather',color:'sky',defaultSize:'medium',defaultSide:'left',source:'weather',interval:1800,content:weather,full:'open-weather',actions:['open-weather','set-location'],permissions:['weather']},
  {id:'writer',title:'Writer',description:'Your documents and where you left them.',icon:'writer',color:'violet',defaultSize:'medium',defaultSide:'left',source:'documents',interval:0,content:writer,full:'/go writer',actions:['open-document','new-document','/go writer'],permissions:['documents','navigate']},
  {id:'loulou',title:'LouLou Tracker',description:'Walks, meals and vet reminders.',icon:'loulou',color:'green',defaultSize:'medium',defaultSide:'left',source:'loulou',interval:60,content:loulou,full:'open-loulou',actions:['open-loulou','toggle-walk','quick-walk','quick-meal','add-meal','add-mood'],permissions:['loulou']},
  {id:'briefing',title:'Daily Briefing',description:'Your day, read aloud on demand.',icon:'briefing',color:'orange',defaultSize:'small',defaultSide:'left',source:'clock',interval:60,content:briefing,full:'open-briefing',actions:['open-briefing','read-briefing','/go assistant'],permissions:['clock','navigate']},
  {id:'planner',title:'Planner',description:'Your next events and the month.',icon:'planner',color:'blue',defaultSize:'medium',defaultSide:'right',source:'planner',interval:60,content:planner,full:'open-planner',actions:['open-planner','new-event','previous-month','next-month','pick-day'],permissions:['planner']},
  {id:'tasks',title:'Tasks',description:'Your to-do list.',icon:'tasks',color:'violet',defaultSize:'medium',defaultSide:'right',source:'tasks',interval:60,content:tasks,full:'open-tasks',actions:['open-tasks','new-task','add-task','complete-task','filter-tasks'],permissions:['tasks']},
  {id:'game',title:'Game Master',description:'Your campaigns.',icon:'game',color:'plum',defaultSize:'medium',defaultSide:'right',source:'campaigns',interval:0,content:game,full:'/go game-master',actions:['resume-campaign','/go game-master'],permissions:['campaigns','navigate']},
  {id:'note',title:'Quick Note',description:'Capture an idea before it goes.',icon:'note',color:'pink',defaultSize:'small',defaultSide:'right',source:'capture',interval:0,content:note,full:'open-notes',actions:['save-note','open-note','open-notes','/note'],permissions:['capture','note']},
  {id:'games',title:'Quest Log',description:'Your collection and what to play next.',icon:'games',color:'violet',defaultSize:'small',defaultSide:'right',source:'games',interval:0,content:myGames,full:'open-games',actions:['open-games','open-game','add-game','draw-game','show-next','play-next','games-settings'],permissions:['games']},
  {id:'culture',title:'Culture Corn',description:'Films, series, books, comics and music: what you are on and what comes next.',icon:'culture',color:'orange',defaultSize:'small',defaultSide:'right',source:'culture',interval:0,content:culture,full:'open-culture',actions:['open-culture','open-work','add-work','step-work','finish-work','other-work','draw-work','queue-work'],permissions:['culture']}
 ])register({sizes:[...sizes],...definition});

 window.viDashboard=Object.freeze({register,list,icons:Object.freeze(icons)});
})();
