// The record of each of the eight widgets, and register(), which checks any record before it is added.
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
  note:'<path d="M5 3h14v12l-6 6H5zM19 15h-6v6M8 8h8M8 12h5"/>'
 };
 const colors=['sky','violet','green','orange','blue','plum','pink'];
 const sizes=['small','medium','large'],sides=['left','right','below'];
 const sources=['weather','documents','loulou','clock','planner','tasks','campaigns','capture'];
 // The closed list of actions, each with the permission it needs.
 const actions={
  'configure-weather':'weather','open-loulou':'loulou',
  'open-planner':'planner','new-event':'planner','previous-month':'planner','next-month':'planner','pick-day':'planner',
  'open-tasks':'tasks','new-task':'tasks','complete-task':'tasks','filter-tasks':'tasks',
  '/go writer':'navigate','/go assistant':'navigate','/go game-master':'navigate','/note':'note'
 };
 const permissions=new Set([...sources,...Object.values(actions)]);
 const fields=['id','title','description','icon','color','sizes','defaultSize','defaultSide','source','interval','content','full','actions','permissions','label'];
 const list=[];
 const words=(value,most)=>typeof value==='string'&&value.trim()!==''&&value.length<=most;
 const some=(value,from)=>Array.isArray(value)&&new Set(value).size===value.length&&value.every(v=>from(v));
 // Why a record is refused, or ''.
 function fault(d){
  if(!d||typeof d!=='object'||Array.isArray(d))return 'Not a widget record.';
  if(Object.keys(d).some(k=>!fields.includes(k)))return 'Unknown field.';
  if(typeof d.id!=='string'||!/^[a-z][a-z0-9-]{0,39}$/.test(d.id))return 'Invalid id.';
  if(list.some(other=>other.id===d.id))return 'This id is already taken.';
  if(!words(d.title,60)||!words(d.description,200)||(d.label!==undefined&&!words(d.label,40)))return 'Invalid title or description.';
  if(!Object.hasOwn(icons,d.icon)||!colors.includes(d.color))return 'Unknown icon or color.';
  if(!some(d.sizes,v=>sizes.includes(v))||!d.sizes.includes(d.defaultSize)||!sides.includes(d.defaultSide))return 'Invalid size or side.';
  if(!some(d.permissions,v=>permissions.has(v)))return 'Unknown permission.';
  if(!sources.includes(d.source)||!d.permissions.includes(d.source))return 'Unknown or forbidden source.';
  if(!Number.isInteger(d.interval)||d.interval<0||d.interval>86400)return 'Invalid refresh interval.';
  if(!some(d.actions,v=>Object.hasOwn(actions,v)&&d.permissions.includes(actions[v])))return 'Unknown or forbidden action.';
  if(!d.actions.includes(d.full))return 'The full view must be one of the actions.';
  if(!d.content||d.sizes.some(size=>typeof d.content[size]!=='function'))return 'Content is missing for a size.';
  return '';
 }
 // A refused record changes nothing for the others.
 function register(definition){
  const error=fault(definition);
  if(error)return {ok:false,error};
  list.push(Object.freeze({...definition}));return {ok:true};
 }

 const at=day=>new Date(day+'T12:00');
 const iso=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
 const shift=(day,days)=>{const d=at(day);d.setDate(d.getDate()+days);return iso(d)};
 const short=day=>new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short'}).format(at(day));
 const text=value=>[{type:'text',text:value}];
 const buttons=(...items)=>({type:'buttons',items});
 const same=content=>({small:content,medium:content,large:content});
 // The other widgets keep one sentence at every size.
 const sentence=same(data=>text(data));

 const onDay=(e,day)=>e.occurrence_start.slice(0,10)<=day&&e.occurrence_end>day+'T00:00';
 const upcoming=data=>data.events.filter(e=>e.occurrence_end>data.now);
 function when(e,today){
  const day=e.occurrence_start.slice(0,10);
  const name=day<=today?'Today':day===shift(today,1)?'Tomorrow':short(day);
  return day<today||e.all_day?name:name+' '+e.occurrence_start.slice(11);
 }
 const newEvent=day=>({label:'+ Event',action:'new-event',value:day,primary:true});
 const planner={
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
 const openTasks={label:'Open tasks',action:'open-tasks'};
 const tasks={
  small:data=>text(data.summary.open?data.summary.open+' open · '+data.summary.due+' due':'No open tasks'),
  medium(data){
   const next=data.items.slice(0,3);
   if(!next.length)return [...text('No open tasks.'),buttons(newTask,openTasks)];
   return [{type:'list',label:'Open tasks',items:next.map(taskRow(data.today))},buttons(openTasks)];
  },
  large(data){
   const rows=filtered(data).slice(0,5),partial=data.more&&(data.filter==='today'||data.filter==='upcoming');
   return [
    {type:'tabs',label:'Show',selected:data.filter,action:'filter-tasks',items:filters.map(([value,label])=>({value,label}))},
    ...(rows.length?[{type:'list',label:'Tasks',items:rows.map(taskRow(data.today))}]:text(nothing[data.filter])),
    ...(partial?text('Only the first 100 tasks are sorted here.'):[]),
    buttons(newTask,...(partial?[openTasks]:[]))
   ];
  }
 };

 // In the display order of the default layout.
 for(const definition of [
  {id:'weather',title:'Weather',description:'The sky and the forecast for your place.',icon:'weather',color:'sky',defaultSize:'medium',defaultSide:'left',source:'weather',interval:1800,content:sentence,full:'configure-weather',actions:['configure-weather'],permissions:['weather'],label:'Set location'},
  {id:'writer',title:'Writer',description:'Your documents and where you left them.',icon:'writer',color:'violet',defaultSize:'medium',defaultSide:'left',source:'documents',interval:0,content:sentence,full:'/go writer',actions:['/go writer'],permissions:['documents','navigate'],label:'Open Writer'},
  {id:'loulou',title:'LouLou Tracker',description:'Walks, meals and vet reminders.',icon:'loulou',color:'green',defaultSize:'medium',defaultSide:'left',source:'loulou',interval:60,content:same(data=>text(window.louSummary(data))),full:'open-loulou',actions:['open-loulou'],permissions:['loulou'],label:'Open tracker'},
  {id:'briefing',title:'Daily Briefing',description:'Your day, read aloud on demand.',icon:'briefing',color:'orange',defaultSize:'small',defaultSide:'left',source:'clock',interval:60,content:sentence,full:'/go assistant',actions:['/go assistant'],permissions:['clock','navigate'],label:'Open Assistant'},
  {id:'planner',title:'Planner',description:'Your next events and the month.',icon:'planner',color:'blue',defaultSize:'medium',defaultSide:'right',source:'planner',interval:60,content:planner,full:'open-planner',actions:['open-planner','new-event','previous-month','next-month','pick-day'],permissions:['planner']},
  {id:'tasks',title:'Tasks',description:'Your to-do list.',icon:'tasks',color:'violet',defaultSize:'medium',defaultSide:'right',source:'tasks',interval:60,content:tasks,full:'open-tasks',actions:['open-tasks','new-task','complete-task','filter-tasks'],permissions:['tasks']},
  {id:'game',title:'Game Master',description:'Your campaigns.',icon:'game',color:'plum',defaultSize:'medium',defaultSide:'right',source:'campaigns',interval:0,content:sentence,full:'/go game-master',actions:['/go game-master'],permissions:['campaigns','navigate'],label:'Open Game Master'},
  {id:'note',title:'Quick Note',description:'Capture an idea before it goes.',icon:'note',color:'pink',defaultSize:'small',defaultSide:'right',source:'capture',interval:0,content:sentence,full:'/note',actions:['/note'],permissions:['capture','note'],label:'Open Quick Note'}
 ])register({sizes:[...sizes],...definition});

 window.viDashboard=Object.freeze({register,list,icons:Object.freeze(icons)});
})();
