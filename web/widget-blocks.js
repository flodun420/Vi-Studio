// Draws the blocks of a widget. A block is plain data of a closed list of types: anything else is refused,
// its texts are only ever set as text, and its buttons name an action instead of carrying code.
(()=>{
 'use strict';
 const TEXT=2000,MANY=100;
 const refuse=why=>{throw new Error('Invalid widget block: '+why+'.')};
 const text=v=>typeof v==='string'&&v.length<=TEXT;
 const number=v=>Number.isFinite(v)&&v>=0;
 const positive=v=>Number.isFinite(v)&&v>0;
 const flag=v=>typeof v==='boolean';
 const day=v=>typeof v==='string'&&/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(v);
 const month=v=>typeof v==='string'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(v);
 const optional=check=>v=>v===undefined||check(v);
 // A file name the server gives to a cover: a block never carries an address of its own.
 const coverFile=v=>typeof v==='string'&&/^[0-9a-f]{20}\.(jpg|png|webp)$/.test(v);
 const many=check=>v=>Array.isArray(v)&&v.length<=MANY&&v.every(check);
 // Exactly these fields: an unknown one is as wrong as a bad value.
 const record=fields=>v=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).every(k=>Object.hasOwn(fields,k))&&Object.entries(fields).every(([k,check])=>check(v[k]));
 function shapes(action){
  return {
   value:{value:text,label:optional(text)},
   text:{text,clamp:optional(positive)},
   ring:{value:number,max:positive,label:text},
   progress:{value:number,max:positive,label:text},
   list:{label:optional(text),items:many(record({title:text,lead:optional(text),detail:optional(text),done:optional(flag),check:optional(action),open:optional(action),value:optional(text)}))},
   stats:{items:many(record({value:text,label:text}))},
   covers:{label:optional(text),from:optional(v=>v==='games'||v==='culture'),items:many(record({file:optional(coverFile),title:text,action,value:optional(text),square:optional(flag)}))},
   bars:{label:text,items:many(record({label:text,value:number}))},
   month:{month,selected:day,today:day,marks:many(day),previous:action,next:action,pick:action},
   forecast:{label:text,items:many(record({label:text,value:text,detail:optional(text)}))},
   tabs:{label:text,selected:text,action,items:many(record({value:text,label:text}))},
   field:{name:text,label:text,value:optional(text),placeholder:optional(text),multiline:optional(flag),maxlength:optional(positive),submit:optional(action)},
   buttons:{items:many(record({label:text,action,value:optional(text),name:optional(text),primary:optional(flag)}))}
  };
 }
 function element(tag,name,content){
  const node=document.createElement(tag);
  if(name)node.className=name;
  if(content!==undefined)node.textContent=content;
  return node;
 }
 // A button that asks for an action; `key` lets the focus come back to it after a new drawing.
 function button(parent,label,key,run,name){
  const b=element('button',name,label);b.type='button';b.dataset.key=key;b.onclick=run;parent.append(b);return b;
 }
 function listOf(label,items,draw){
  const list=element('ul','dw-rows');
  if(label)list.setAttribute('aria-label',label);
  for(const item of items){const line=element('li');draw(line,item);list.append(line)}
  return list;
 }
 const date=(value,options)=>new Intl.DateTimeFormat('en-GB',options).format(new Date(value+'T12:00'));
 const iso=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
 const draw={
  value(b){
   const node=element('p','dw-value');node.append(element('strong','',b.value));
   if(b.label!==undefined){const label=element('span','',b.label);label.title=b.label;node.append(label)}
   return node;
  },
  text(b){
   const node=element('p','dw-text',b.text);
   if(b.clamp!==undefined){node.classList.add('dw-clamp');node.style.webkitLineClamp=String(b.clamp)}
   return node;
  },
  ring(b){
   const node=element('div','dw-ring'),share=Math.min(1,b.value/b.max),svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
   node.setAttribute('role','progressbar');node.setAttribute('aria-label',b.label);
   node.setAttribute('aria-valuemin','0');node.setAttribute('aria-valuemax',String(b.max));node.setAttribute('aria-valuenow',String(b.value));
   svg.setAttribute('viewBox','0 0 36 36');svg.setAttribute('aria-hidden','true');
   for(const length of [100,share*100]){
    const circle=document.createElementNS('http://www.w3.org/2000/svg','circle');
    for(const [k,v] of Object.entries({cx:18,cy:18,r:15.9155,'stroke-dasharray':length+' 100'}))circle.setAttribute(k,v);
    svg.append(circle);
   }
   node.append(svg,element('span','',Math.round(share*100)+'%'));return node;
  },
  progress(b){
   const node=element('progress','dw-progress');node.max=b.max;node.value=Math.min(b.value,b.max);node.setAttribute('aria-label',b.label);return node;
  },
  list(b,context){
   return listOf(b.label,b.items,(line,item)=>{
    let host=line;
    if(item.check){
     host=element('label');line.append(host);
     const box=element('input');box.type='checkbox';box.checked=!!item.done;box.dataset.key=item.check+':'+item.value;
     box.setAttribute('aria-label','Complete '+item.title);box.onchange=()=>context.run(item.check,item.value,box.checked);
     host.append(box);
    }
    if(item.done)line.className='dw-done';
    if(item.lead!==undefined)host.append(element('span','dw-lead',item.lead+' '));
    // A row that opens something carries its title on a button.
    const title=item.open?button(host,item.title,item.open+':'+item.value,()=>context.run(item.open,item.value),'dw-name dw-open'):element('span','dw-name',item.title);
    title.title=item.title;if(!item.open)host.append(title);
    if(item.detail!==undefined)host.append(element('span','dw-detail',' '+item.detail));
   });
  },
  stats(b){
   const node=element('dl','dw-stats');
   for(const item of b.items){const pair=element('div');pair.append(element('dt','',item.label),element('dd','',item.value));node.append(pair)}
   return node;
  },
  covers(b,context){
   const node=listOf(b.label,b.items,(line,item)=>{
    const values=item.value===undefined?[item.action]:[item.action,item.value];
    // Without a picture, the cover is the title.
    const cover=button(line,'',values.join(':'),()=>context.run(...values));
    cover.setAttribute('aria-label',item.title);cover.title=item.title;
    if(!item.file){cover.append(element('span','',item.title));return}
    const picture=element('img',item.square?'square':'');picture.src='/api/'+(b.from||'games')+'/cover/'+item.file;picture.alt='';cover.append(picture);
   });
   node.className='dw-covers';return node;
  },
  bars(b){
   const top=Math.max(1,...b.items.map(i=>i.value));
   const node=listOf(b.label,b.items,(line,item)=>{
    const bar=element('i');bar.setAttribute('aria-hidden','true');bar.style.height=Math.round(item.value/top*100)+'%';
    const label=element('span','',item.label);label.append(element('span','sr-only',': '));
    line.append(bar,label,element('b','',String(item.value)));
   });
   node.className='dw-bars';return node;
  },
  forecast(b){
   const node=listOf(b.label,b.items,(line,item)=>{
    line.append(element('span','',item.label+' '),element('strong','',item.value));
    if(item.detail!==undefined)line.append(element('small','',' '+item.detail));
   });
   node.className='dw-forecast';return node;
  },
  month(b,context){
   const node=element('div','dw-month'),name=date(b.month+'-01',{month:'long',year:'numeric'});
   node.setAttribute('role','group');node.setAttribute('aria-label',name);
   const head=element('div','dw-monthhead'),grid=element('div','dw-days');
   const arrow=(sign,label,action)=>button(head,sign,action,()=>context.run(action,b.month)).setAttribute('aria-label',label);
   arrow('‹','Previous month',b.previous);head.append(element('strong','',name));arrow('›','Next month',b.next);
   for(const short of ['Mo','Tu','We','Th','Fr','Sa','Su']){const cell=element('span','dw-weekday',short);cell.setAttribute('aria-hidden','true');grid.append(cell)}
   // Weeks start on Monday and are shown whole.
   const [year,index]=b.month.split('-').map(Number),lead=(new Date(year,index-1,1,12).getDay()+6)%7;
   const cells=Math.ceil((lead+new Date(year,index,0,12).getDate())/7)*7,marks=new Set(b.marks);
   for(let i=0;i<cells;i++){
    const at=new Date(year,index-1,1-lead+i,12),value=iso(at),marked=marks.has(value);
    const cell=button(grid,String(at.getDate()),b.pick+':'+value,()=>context.run(b.pick,value),'dw-day');
    cell.setAttribute('aria-label',date(value,{weekday:'long',day:'numeric',month:'long',year:'numeric'})+(marked?', has events':''));
    cell.setAttribute('aria-pressed',String(value===b.selected));
    if(value===b.today)cell.setAttribute('aria-current','date');
    if(marked)cell.dataset.marked='';
    if(value.slice(0,7)!==b.month)cell.dataset.other='';
   }
   node.append(head,grid);return node;
  },
  tabs(b,context){
   const node=element('div','dw-tabs');node.setAttribute('role','group');node.setAttribute('aria-label',b.label);
   for(const item of b.items)button(node,item.label,b.action+':'+item.value,()=>context.run(b.action,item.value)).setAttribute('aria-pressed',String(item.value===b.selected));
   return node;
  },
  field(b,context){
   const node=element('label','dw-field',b.label),input=element(b.multiline?'textarea':'input');
   input.name=b.name;input.dataset.key='field:'+b.name;
   if(b.value!==undefined)input.value=b.value;
   if(b.placeholder!==undefined)input.placeholder=b.placeholder;
   if(b.maxlength!==undefined)input.maxLength=b.maxlength;
   // Enter sends what was typed; with Shift, or while a word is being composed, it stays typing.
   if(b.submit!==undefined&&!b.multiline)input.addEventListener('keydown',e=>{
    if(e.key!=='Enter'||e.shiftKey||e.isComposing)return;
    e.preventDefault();context.run(b.submit,input.value);
   });
   node.append(input);return node;
  },
  buttons(b,context){
   const node=element('div','dw-buttons');
   for(const item of b.items){
    const values=item.value===undefined?[item.action]:[item.action,item.value];
    const asked=button(node,item.label,values.join(':'),()=>context.run(...values),item.primary?'dw-primary':'');
    if(item.name!==undefined)asked.setAttribute('aria-label',item.name);
   }
   return node;
  }
 };
 // Throws unless every block is well formed and asks only for one of `actions`.
 function check(blocks,actions=[]){
  const known=shapes(v=>actions.includes(v));
  if(!Array.isArray(blocks)||blocks.length>20)refuse('expected a list of blocks');
  for(const block of blocks){
   if(!block||!Object.hasOwn(known,block.type))refuse('unknown type');
   const {type,...fields}=block;
   if(!record(known[type])(fields))refuse(type);
  }
 }
 // `actions` is what the widget declared; `run` receives the action's name, then its value.
 function render(blocks,{actions=[],run=()=>{}}={}){
  check(blocks,actions);
  const host=element('div','dw-blocks');
  for(const block of blocks)host.append(draw[block.type](block,{run}));
  return host;
 }
 window.viBlocks=Object.freeze({render,check});
})();
