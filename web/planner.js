/* Local planner. All mutations use authenticated Studio routes. */
(()=>{
 'use strict';
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const local=d=>new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);
 const today=()=>local(new Date()).slice(0,10);
 const shift=(d,n)=>{const x=new Date(d+'T12:00');x.setDate(x.getDate()+n);return local(x).slice(0,10)};
 const weekStart=d=>shift(d,-((new Date(d+'T12:00').getDay()+6)%7));
 const format=(d,options)=>new Intl.DateTimeFormat('en-GB',options).format(new Date(d+'T12:00'));
 const labelDay=d=>format(d,{weekday:'long',day:'numeric',month:'long',year:'numeric'});
 const shortDay=d=>format(d,{weekday:'short',day:'numeric'});
 const btn=(label,action,extra='',primary=false)=>'<button type="button" class="button '+(primary?'primary':'secondary')+'" data-pl="'+esc(action)+'" '+extra+'>'+esc(label)+'</button>';
 const opt=(value,label,current)=>'<option value="'+esc(value)+'"'+(String(value)===String(current)?' selected':'')+'>'+esc(label)+'</option>';
 function summary(kind,r){
  if(kind==='tasks')return r.open+' open · '+r.due+' due or overdue';
  const next=r.next?' · '+(r.next.all_day?'All day':r.next.occurrence_start.slice(11))+' '+r.next.title:'';
  return r.events+' today'+next+(r.reminders.length?' · '+r.reminders.length+' reminder'+(r.reminders.length===1?'':'s'):'');
 }
 // `draft` opens straight into the editor of a new event ({kind:'event',day}) or task.
 // `options.only==='tasks'` is the small window of the Tasks widget: no calendar, history or ICS.
// `options.view==='month'` opens the calendar on the month.
 function open(api,initial,onClose,itemId,draft,options={}){
  if(document.querySelector('.pl-dialog'))return;
  const only=options.only==='tasks',name=only?'Tasks':'Planner';
  const ics=only?'':'<a class="button secondary" href="/api/planner/export.ics" download>Export ICS</a><button type="button" class="button secondary" data-pl="import">Import ICS</button><input type="file" accept=".ics,text/calendar" class="pl-file" aria-label="Import calendar file" hidden>';
  const dialog=document.createElement('dialog');dialog.className='pl-dialog'+(only?' pl-tasks-only':'');dialog.dataset.space='planner';dialog.setAttribute('aria-labelledby','pl-title');
  dialog.innerHTML='<header class="pl-header"><div><h2 id="pl-title">'+(only?'Tasks':'Planner &amp; Tasks')+'</h2><p>'+(only?'Your to-do list':'Your local calendar and to-do list')+'</p></div><div class="pl-actions">'+ics+'<button type="button" class="button secondary" data-pl="close" aria-label="Close '+name+'">'+iconSvg('x')+'</button></div></header><nav class="pl-nav" aria-label="Planner views"'+(only?' hidden':'')+'></nav><div class="pl-feedback" role="status" aria-live="polite"></div><div class="pl-body"></div>';
  document.body.append(dialog);dialog.showModal();
  const host=dialog.querySelector('.pl-body'),nav=dialog.querySelector('.pl-nav'),feedback=dialog.querySelector('.pl-feedback'),file=dialog.querySelector('.pl-file');
  let tab=only||initial==='tasks'?'tasks':'calendar',view=options.view==='month'?'month':'week',selected=today(),status='open',category='',page=0,data=null,edit=null,request=null,busy=false;
  const route=()=>'/api/planner?'+new URLSearchParams({day:today(),mode:tab,...(tab==='calendar'?range():{page:String(page),status,category})});
  function range(){
   if(view==='day')return {start:selected,end:shift(selected,1)};
   if(view==='week'){const start=weekStart(selected);return {start,end:shift(start,7)}}
   const start=weekStart(selected.slice(0,7)+'-01');return {start,end:shift(start,42)};
  }
  function msg(text='',error=false){feedback.textContent=text;feedback.classList.toggle('pl-error',error)}
  function paintNav(){nav.innerHTML=['calendar','tasks','missed','history'].map(t=>btn(t[0].toUpperCase()+t.slice(1),'tab:'+t,'aria-pressed="'+(tab===t)+'"')).join('')+'<span class="pl-local">Local storage</span>'}
  function eventCard(e,day,compact){
   const time=e.all_day?'All day':e.occurrence_start.slice(0,10)<day?'Continues':e.occurrence_start.slice(11);
   const name=esc(e.title),full=esc(time+' '+e.title+(e.category?' · '+e.category:''));
   return '<button class="pl-event '+(compact?'pl-compact':'')+'" type="button" data-pl="event:'+esc(e.id)+'" data-occurrence="'+esc(e.occurrence_start)+'" title="'+full+'" aria-label="'+full+'"><span>'+esc(time)+'</span><strong>'+name+'</strong>'+(compact?'':'<small>'+esc(e.category||'Event')+(e.repeat!=='none'?' · Repeats '+esc(e.repeat):'')+'</small>')+'</button>';
  }
  function dueCard(t,compact){
   const label=t.done?'Task · Done':'Task',full=esc(label+' '+t.title+(t.category?' · '+t.category:''));
   return '<button class="pl-event pl-duetask '+(compact?'pl-compact':'')+'" type="button" data-pl="task:'+esc(t.id)+'" title="'+full+'" aria-label="'+full+'"><span>'+label+'</span><strong class="'+(t.done?'pl-done':'')+'">'+esc(t.title)+'</strong>'+(compact?'':'<small>'+esc(t.category||t.priority+' priority')+'</small>')+'</button>';
  }
  function reminderText(rows){return '<strong>Reminders</strong> '+rows.map(e=>esc(e.start.slice(11)+' '+e.title)).join(' · ')}
  let reminderTimer=null,reminderRequest=null;
  async function checkReminders(){
   if(document.hidden||!dialog.open||tab!=='calendar'||busy||!host.querySelector('.pl-reminders'))return;
   reminderRequest?.abort();const job=reminderRequest=new AbortController();
   try{const r=await api('/api/planner?mode=summary&day='+today(),{signal:job.signal});
    if(job.signal.aborted||tab!=='calendar'||!dialog.open)return;
    const node=host.querySelector('.pl-reminders');if(!node)return;
    node.innerHTML=reminderText(r.reminders);node.hidden=!r.reminders.length;
    if(data?.summary)data.summary.reminders=r.reminders;
   }catch{/* Existing calendar remains usable; its own load reports errors. */}
  }
  function visibility(){clearInterval(reminderTimer);reminderRequest?.abort();if(!document.hidden){checkReminders();reminderTimer=setInterval(checkReminders,60000)}}
  document.addEventListener('visibilitychange',visibility);visibility();
  function calendarView(){
   const bounds=range(),days=[];for(let d=bounds.start;d<bounds.end;d=shift(d,1))days.push(d);
   const title=view==='month'?format(selected,{month:'long',year:'numeric'}):view==='day'?labelDay(selected):format(bounds.start,{day:'numeric',month:'short'})+' – '+format(shift(bounds.end,-1),{day:'numeric',month:'short',year:'numeric'});
   const reminders=data.summary.reminders;
   return '<div class="pl-toolbar"><div class="pl-actions">'+['day','week','month'].map(v=>btn(v[0].toUpperCase()+v.slice(1),'view:'+v,'aria-pressed="'+(view===v)+'"')).join('')+'</div><div class="pl-actions">'+btn('‹','prev','aria-label="Previous period"')+btn('Today','today')+btn('›','next','aria-label="Next period"')+'<input type="date" min="1901-01-01" max="9997-12-31" data-pl-date aria-label="Calendar date" value="'+selected+'"></div>'+'<div class="pl-actions">'+btn('+ Event','new:event','',true)+btn('+ Task','new:task','',true)+'</div></div><h3 class="pl-period">'+esc(title)+'</h3>'+
    '<div class="pl-reminders" role="status" '+(reminders.length?'':'hidden')+'>'+reminderText(reminders)+'</div>'+
    (view==='month'?'<div class="pl-weekdays">'+['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(d=>'<span>'+d+'</span>').join('')+'</div>':'')+
    '<div class="pl-calendar pl-'+view+'">'+days.map(d=>{
     const entries=[...data.events.filter(e=>e.occurrence_start.slice(0,10)<=d&&e.occurrence_end>d+'T00:00').map(e=>eventCard(e,d,view!=='day')),...data.tasks.filter(t=>t.due===d).map(t=>dueCard(t,view!=='day'))];
     const limit=view==='month'?3:entries.length;
     return '<section class="pl-daycell '+(d===today()?'pl-today ':'')+(view==='month'&&d.slice(0,7)!==selected.slice(0,7)?'pl-other':'')+'"><button class="pl-daylabel" type="button" data-pl="day:'+d+'" aria-label="'+esc(labelDay(d))+'">'+esc(view==='month'?Number(d.slice(8)):shortDay(d))+'</button>'+entries.slice(0,limit).join('')+(entries.length>limit?btn('+'+(entries.length-limit)+' more','day:'+d):'')+(!entries.length&&view==='day'?'<p class="pl-empty">Nothing scheduled.</p>':'')+'</section>';
    }).join('')+'</div>';
  }
  function taskCard(t){
   const archived=!!t.deleted,project=data.projects.find(p=>p.id===t.project);
   const steps=t.steps||[],completed=steps.filter(s=>s.done).length;
   return '<article class="pl-task" data-pl-item="'+esc(t.id)+'"><div class="pl-taskhead">'+(archived||t.kind==='event'?'':'<input type="checkbox" data-pl-check="complete:'+esc(t.id)+'" aria-label="Complete '+esc(t.title)+'" '+(t.done?'checked':'')+'>')+'<div class="pl-tasktext"><strong class="'+(t.done?'pl-done':'')+'">'+esc(t.title)+'</strong><small><span class="pl-priority pl-'+esc(t.priority)+'">'+esc(t.priority)+'</span>'+(t.due?' · <span class="'+(!t.done&&t.due<today()?'pl-overdue':'')+'">Due '+esc(t.due)+'</span>':'')+(t.category?' · '+esc(t.category):'')+(t.project?' · '+esc(project?project.source+' / '+project.name:'Unavailable project'):'')+(steps.length?' · '+completed+'/'+steps.length+' subtasks':'')+(t.kind==='event'?' · Calendar event':'')+'</small>'+(t.notes?'<p>'+esc(t.notes)+'</p>':'')+'</div><div class="pl-actions">'+(archived?btn('Restore','restore:'+t.id):btn('Edit','task:'+t.id)+btn('Archive','archive:'+t.id))+btn('Delete','delete:'+t.id)+'</div></div>'+
    (!archived&&t.kind==='task'?'<details class="pl-subtasks"><summary>Subtasks'+(steps.length?' · '+completed+'/'+steps.length:'')+'</summary>'+steps.map(s=>'<div class="pl-step"><input type="checkbox" data-pl-check="step:'+esc(t.id)+':'+esc(s.id)+'" aria-label="Complete subtask '+esc(s.title)+'" '+(s.done?'checked':'')+'><span class="'+(s.done?'pl-done':'')+'">'+esc(s.title)+'</span>'+btn('Edit','stepedit:'+t.id+':'+s.id)+btn('Remove','stepdelete:'+t.id+':'+s.id)+'</div>').join('')+'<form class="pl-stepform" data-parent="'+esc(t.id)+'"><input name="title" placeholder="Add a subtask" aria-label="New subtask" maxlength="200" required><button class="button secondary" type="submit">Add</button></form></details>':'')+'</article>';
  }
  function pages(){return '<div class="pl-pages">'+btn('Previous','pageprev',page===0?'disabled':'')+'<span>Page '+(page+1)+'</span>'+btn('Next','pagenext',data.more?'':'disabled')+'</div>'}
  function tasksView(){
   return '<div class="pl-toolbar"><div class="pl-actions">'+['open','done','all','archived'].map(v=>btn(({open:'Open',done:'Completed',all:'All tasks',archived:'Archive'})[v],'status:'+v,'aria-pressed="'+(status===v)+'"')).join('')+'</div><label class="pl-filter">Category <select data-pl-category>'+opt('','All categories',category)+data.categories.map(c=>opt(c,c,category)).join('')+'</select></label>'+btn('+ Task','new:task','',true)+'</div><div class="pl-tasks">'+(data.items.length?data.items.map(taskCard).join(''):'<p class="pl-empty">'+(status==='archived'?'Nothing archived.':'No tasks in this view.')+'</p>')+'</div>'+pages();
  }
  function missedView(){
   return '<div class="pl-history">'+(data.events.length?data.events.map(e=>'<div><time>'+esc(e.occurrence_start.replace('T',' '))+'</time><strong>'+esc(e.title)+'</strong><span>Past event</span></div>').join(''):'<p class="pl-empty">No past events in the last seven days.</p>')+'</div>';
  }
  function historyView(){return '<div class="pl-history">'+(data.history.length?data.history.map(r=>'<div><time>'+esc(r.at.replace('T',' ').slice(0,16))+'</time><strong>'+esc(r.title)+'</strong><span>'+esc(r.action)+'</span></div>').join(''):'<p class="pl-empty">No activity yet.</p>')+'</div>'+pages()}
  function editor(){
   const e=edit,event=e.kind==='event',all=!!e.all_day,projects=data?.projects||[];
   const dateValue=e.start?.slice(0,10)||selected, endDate=e.end?shift(e.end.slice(0,10),all?-1:0):selected;
   const start=e.start||selected+'T09:00',end=e.end||selected+'T10:00';
   const field=(name,title,content)=>'<label><span>'+title+'</span>'+content+'</label>';
   const proj=projects.map(p=>opt(p.id,p.source+' / '+p.name,e.project)).join('');
   const lost=e.project&&!projects.some(p=>p.id===e.project)?opt(e.project,'Unavailable project',e.project):'';
   return '<form class="pl-editor"><div class="pl-editorhead"><h3>'+(e.id?'Edit ':'New ')+(event?'event':'task')+'</h3>'+btn('Cancel','cancel')+'</div>'+
    field('title','Title','<input name="title" required maxlength="200" value="'+esc(e.title)+'">')+
    (event?'<label class="pl-check"><input name="all_day" type="checkbox" '+(all?'checked':'')+'> All day</label><div class="pl-fields">'+field('start','Start','<input name="start" type="datetime-local" value="'+esc(start)+'" '+(all?'disabled':'required')+' '+(all?'hidden':'')+'><input name="start_day" type="date" value="'+esc(dateValue)+'" '+(all?'required':'hidden disabled')+'>')+field('end','End','<input name="end" type="datetime-local" value="'+esc(end)+'" '+(all?'disabled hidden':'required')+'><input name="end_day" type="date" value="'+esc(endDate)+'" '+(all?'required':'hidden disabled')+'>')+'</div><div class="pl-fields">'+field('repeat','Repeat','<select name="repeat" aria-label="Repeat">'+['none','daily','weekly','monthly'].map(v=>opt(v,v[0].toUpperCase()+v.slice(1),e.repeat||'none')).join('')+'</select>')+field('repeat_interval','Repeat every','<input name="repeat_interval" type="number" min="1" max="365" value="'+esc(e.repeat_interval||1)+'">')+field('until_day','Repeat until (optional)','<input name="until_day" type="date" value="'+esc(e.until_day)+'">')+'</div>'+field('reminder','Reminder','<select name="reminder" aria-label="Reminder">'+[[-1,'None'],[0,'At start'],[5,'5 minutes before'],[15,'15 minutes before'],[30,'30 minutes before'],[60,'1 hour before'],[1440,'1 day before']].map(([v,n])=>opt(v,n,e.reminder??15)).join('')+'</select>'):
    '<div class="pl-fields">'+field('due','Due date','<input name="due" type="date" value="'+esc(e.due)+'">')+field('priority','Priority','<select name="priority" aria-label="Priority">'+['low','normal','high'].map(v=>opt(v,v[0].toUpperCase()+v.slice(1),e.priority||'normal')).join('')+'</select>')+'</div>')+
    '<div class="pl-fields">'+field('category','Category','<input name="category" maxlength="80" placeholder="Personal, work…" value="'+esc(e.category)+'">')+field('project','Project','<select name="project" aria-label="Project">'+opt('','No project',e.project||'')+proj+lost+'</select>')+'</div>'+field('notes','Notes','<textarea name="notes" rows="3" maxlength="4000">'+esc(e.notes)+'</textarea>')+
    '<div class="pl-actions">'+(e.id&&event&&e.repeat!=='none'&&e.occurrence_start?btn('Skip this occurrence','skip:'+e.id):'')+(e.id&&event?btn('Archive event','archive:'+e.id):'')+(e.id?btn('Delete '+(event?'event':'task'),'delete:'+e.id):'')+'<button type="submit" class="button primary">Save '+(event?'event':'task')+'</button></div><p class="pl-hint">'+(event&&e.repeat&&e.repeat!=='none'?'Changes apply to the entire series.':'')+'</p></form>';
  }
  function draw(){
   paintNav();
   const oldOpen=[...host.querySelectorAll('.pl-subtasks[open]')].map(n=>n.closest('[data-pl-item]').dataset.plItem);
   host.innerHTML='<div class="pl-main">'+(tab==='calendar'?calendarView():tab==='tasks'?tasksView():tab==='missed'?missedView():historyView())+'</div>'+(edit?editor():'');
   for(const node of host.querySelectorAll('.pl-subtasks'))if(oldOpen.includes(node.closest('[data-pl-item]').dataset.plItem))node.open=true;
  }
  async function load(){
   request?.abort();const job=request=new AbortController();paintNav();
   try{const response=await api(route(),{signal:job.signal});if(job.signal.aborted||!dialog.open)return;data=response;draw()}
   catch(e){if(!job.signal.aborted&&dialog.open){host.innerHTML='<p class="pl-empty" role="alert">'+esc(e.message)+'</p>'+btn('Retry','retry')}}
  }
  async function write(payload,success='Saved.',closeEdit=true){
   if(busy)return;busy=true;msg();dialog.setAttribute('aria-busy','true');
   // Prevent repeated actions while the transaction is in flight.
   const controls=[...dialog.querySelectorAll('button,input,select,textarea')].filter(n=>!n.disabled&&n.dataset.pl!=='close');controls.forEach(n=>n.disabled=true);
   try{const result=await api('/api/planner',{method:'POST',body:JSON.stringify(payload)});if(!dialog.open)return;if(closeEdit)edit=null;msg(typeof success==='function'?success(result):success);await load()}
   catch(e){if(dialog.open){msg(e.message,true);await load()}}
   finally{busy=false;dialog.removeAttribute('aria-busy');controls.forEach(n=>{if(n.isConnected)n.disabled=false})}
  }
  function openEdit(value){edit=value;draw();host.querySelector('.pl-editor input[name=title]')?.focus();host.querySelector('.pl-editor')?.scrollIntoView({block:'nearest'})}
  dialog.addEventListener('close',()=>{request?.abort();reminderRequest?.abort();clearInterval(reminderTimer);document.removeEventListener('visibilitychange',visibility);dialog.remove();onClose?.()},{once:true});
  dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault()});
  dialog.addEventListener('click',async e=>{
   const b=e.target.closest('[data-pl]');if(!b||busy)return;
   const [action,arg,step]=b.dataset.pl.split(':');
   if(action==='close'){dialog.close();return}
   if(action==='import'){file.click();return}
   if(action==='tab'){tab=arg;page=0;edit=null;category='';msg();return load()}
   if(action==='retry')return load();
   if(!data)return;
   if(action==='view'){view=arg;edit=null;return load()}
   if(action==='today'){selected=today();edit=null;return load()}
   if(action==='day'){selected=arg;view='day';edit=null;return load()}
   if(action==='prev'||action==='next'){
    const n=action==='prev'?-1:1;
    selected=view==='month'?local(new Date(Number(selected.slice(0,4)),Number(selected.slice(5,7))-1+n,1,12)).slice(0,10):shift(selected,n*(view==='week'?7:1));edit=null;return load();
   }
   if(action==='status'){status=arg;category='';page=0;edit=null;return load()}
   if(action==='pageprev'||action==='pagenext'){page=Math.max(0,page+(action==='pageprev'?-1:1));edit=null;return load()}
   if(action==='new'){if(arg==='task'&&tab==='calendar')return openEdit({kind:arg,due:selected});if(arg==='task'&&status!=='open'){status='open';category='';page=0;edit={kind:arg};await load();host.querySelector('.pl-editor input[name=title]')?.focus();return}return openEdit({kind:arg})}
   if(action==='cancel'){edit=null;draw();return}
   if(action==='event'||action==='task'){const item=(action==='event'?data.events:tab==='calendar'?data.tasks:data.items).find(r=>r.id===arg&&(action!=='event'||r.occurrence_start===b.dataset.occurrence));if(item)return openEdit({...item})}
   if(action==='archive'){if(window.confirm('Move this item to the archive? Recurring events are archived as a series.'))return write({op:'archive',id:arg},'Moved to archive.')}
   if(action==='skip'&&edit?.occurrence_start){if(window.confirm('Skip only this occurrence?'))return write({op:'skip_occurrence',id:arg,occurrence:edit.occurrence_start},'Occurrence skipped.')};
   if(action==='restore')return write({op:'restore',id:arg},'Restored.');
   if(action==='delete'){
    const title=b.closest('.pl-task')?.querySelector('strong')?.textContent||edit?.title||'this item';
    if(window.confirm('Delete “'+title+'” permanently? This cannot be undone.'+(edit?.repeat&&edit.repeat!=='none'?' The whole series is deleted.':'')))return write({op:'delete',id:arg},'Deleted.');
    return;
   }
   if(action==='stepdelete'){if(window.confirm('Remove this subtask?'))return write({op:'step_delete',id:arg,step},'Subtask removed.',false)}
   if(action==='stepedit'){const item=data.items.find(r=>r.id===arg)?.steps.find(r=>r.id===step);if(item){const title=window.prompt('Edit subtask',item.title);if(title?.trim())return write({op:'step_edit',id:arg,step,title},'Subtask updated.',false)}}
  });
  dialog.addEventListener('change',e=>{
   const t=e.target;if(busy)return;
   if(t.matches('[data-pl-date]')&&t.value){selected=t.value;edit=null;return load()}
   if(t.matches('[data-pl-category]')){category=t.value;page=0;edit=null;return load()}
   if(t.matches('[data-pl-check]')){const [action,id,step]=t.dataset.plCheck.split(':');return write({op:action==='step'?'step_done':'complete',id,step,done:t.checked},'Updated.',false)}
   if(t.name==='all_day'&&edit){
    const f=t.form;
    if(t.checked){
     f.elements.start_day.value=f.elements.start.value.slice(0,10)||selected;
     f.elements.end_day.value=f.elements.end.value.slice(0,10)||selected;
     if(f.elements.end.value.endsWith('T00:00')&&f.elements.end_day.value>f.elements.start_day.value)f.elements.end_day.value=shift(f.elements.end_day.value,-1);
    }else{
     f.elements.start.value=(f.elements.start_day.value||selected)+'T09:00';
     f.elements.end.value=(f.elements.end_day.value||selected)+'T10:00';
    }
    for(const k of ['start','end']){f.elements[k].disabled=t.checked;f.elements[k].hidden=t.checked;f.elements[k].required=!t.checked;f.elements[k+'_day'].disabled=!t.checked;f.elements[k+'_day'].hidden=!t.checked;f.elements[k+'_day'].required=t.checked}
   }
  });
  dialog.addEventListener('submit',e=>{
   e.preventDefault();if(busy)return;const f=e.target,d=Object.fromEntries(new FormData(f));
   if(f.matches('.pl-stepform')){write({op:'step_add',id:f.dataset.parent,title:d.title},'Subtask added.',false);return}
   if(!edit||!f.matches('.pl-editor'))return;
   const all=d.all_day==='on';
   const payload={...d,op:'save',id:edit.id,kind:edit.kind,all_day:all,reminder:Number(d.reminder??-1)};
   if(all){payload.start=d.start_day+'T00:00';payload.end=shift(d.end_day,1)+'T00:00'}
   // Keep the draft if validation or a network request fails.
   edit={...edit,...payload,all_day:all};
   write(payload);
  });
  file?.addEventListener('change',async()=>{const f=file.files[0];file.value='';if(!f||busy)return;if(f.size>1000000)return msg('Choose an ICS file under 1 MB.',true);try{const ics=await f.text();await write({op:'import',ics},r=>r.added+' events imported · '+r.skipped+' duplicates skipped.')}catch(e){msg(e.message,true)}});
  async function reveal(){
   try{
    const {item}=await api('/api/planner?'+new URLSearchParams({mode:'item',id:itemId,day:today()}));
    if(!dialog.open)return;
    tab=item.kind==='task'?'tasks':'calendar';
    if(item.kind==='task')status=item.done?'done':'open';
    else{view='day';selected=(item.occurrence_start||item.start).slice(0,10)}
    await load();if(dialog.open&&data)openEdit(item);
   }catch(e){if(dialog.open){await load();msg(e.message,true)}}
  }
  async function begin(){
   if(draft.day)selected=draft.day;
   await load();if(dialog.open&&data)openEdit({kind:draft.kind==='task'?'task':'event'});
  }
  host.innerHTML='<p class="pl-empty" role="status">Loading…</p>';if(itemId)reveal();else if(draft)begin();else load();
 }
 window.viPlanner=Object.freeze({open,summary});
})();
