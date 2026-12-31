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
  if(command==='/note'){window.viShowQuickNote();return 'Quick Note is open.'}
  if(command==='/ask'){
   const button=$('#vi-pocket button[aria-label="Vi"]');
   if(!button)throw Error('Widget unavailable.');
   if(button.getAttribute('aria-expanded')!=='true')button.click();
   return 'Vi is open.';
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
  power.append(quitButton);
 }
 document.addEventListener('keydown',e=>{
  if(noteGuard?.root.isConnected&&(e.ctrlKey||e.metaKey)&&!e.altKey&&e.key.toLowerCase()==='x'&&(!(e.target instanceof Element)||!e.target.closest('input,textarea,[contenteditable=true],[contenteditable=plaintext-only]')||!(e.target.selectionStart!==e.target.selectionEnd))){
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
 const box=document.createElement('section');box.id='pocket-panel';box.dataset.space='writer';box.hidden=true;box.setAttribute('aria-label','Quick Note');app.append(box);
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
 askBox.id='ask-vi-panel';askBox.dataset.space='assistant';askBox.hidden=true;askBox.setAttribute('aria-label','Vi');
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
 const noteSizers=new Set();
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
   add('copy','Copy message',e=>copyMessage(session.turns[i],e.currentTarget));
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
   item.append(label,body);if(readNote)item.append(readNote);
   const notice=reply&&noticeNode(session.records?.[i]||session.metadata?.[i]);if(notice)item.append(notice);
   item.append(bar);thread.append(item)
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
   // A linked conversation keeps its own model, even one hidden since.
   const shown=shownModels(),kept=session.chatId&&state.models.find(m=>m.id===session.savedModel);
   model.replaceChildren(...(kept&&!shown.includes(kept)?[...shown,kept]:shown).map(m=>new Option(m.name,m.id)));
   if(session.chatId)model.value=session.savedModel||old;else if(shown.some(m=>m.id===old))model.value=old;
   else if(shown.some(m=>m.id===state.model))model.value=state.model;
   if(!model.value)session.status='Select a model in Assistant.';
   else if(!session.waiting&&!session.turns.length)session.status='Ready';
   display();updateEditModel()
  }catch(e){if(ticket===modelRequest){session.status=e.message;display()}}
 }
 window.viWidgetModel=async()=>{if(!model.value)await models();return model.value};
 document.addEventListener('vi:models-shown',()=>{if(state.models.length)models()});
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
    if(node.matches('textarea,.rich-text'))node.style.setProperty('font-size',size+'px','important');
    node.querySelectorAll('textarea,.rich-text').forEach(field=>field.style.setProperty('font-size',size+'px','important'));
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
 // A vertical drawer unfolding at the pointer; resolves to 'here', 'window', 'delete' or ''.
 function closeDrawer(host,value=''){
  const open=host.drawer;if(!open)return;
  host.drawer=null;document.removeEventListener('pointerdown',open.outside,true);open.element.remove();open.resolve(value);
 }
 function chooseTarget(host,name,at){
  closeDrawer(host);
  const drawer=document.createElement('div'),text=document.createElement('p'),actions=document.createElement('div');
  drawer.className='note-drawer';drawer.setAttribute('role','group');drawer.setAttribute('aria-label','Open note');
  text.textContent=name;actions.className='note-drawer-actions';
  for(const [label,value,cls] of [['Open here','here',''],['New window','window','accent'],['Delete','delete','danger'],['Cancel','','']]){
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
 const confirmTrash=name=>confirmAction('Move to Trash?',name+' can be restored from Writer Trash.');
 async function trashNote(id){
  const open=writer()?.context()===id;
  if(open&&!await writer().save())throw Error('Save Writer first.');
  const latest=await call('get',{id});
  await call('trash',{id,rev:latest.note.rev});
  toast('Moved to Trash.');
  if(open)await writer()?.openSection('notes');else await writer()?.sync();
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
   if(!await confirmTrash(label()))return;
   clearTimeout(timer);if(job)await job;
   const host=entry.host;
   try{
    if(entry.id)await trashNote(entry.id);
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
     btn.type='button';btn.textContent=name;paintColor(btn,d.color);hint.textContent=where;btn.append(hint);list.append(btn);
     btn.onclick=event=>{
      // A keyboard activation has no pointer, so anchor to the note instead.
      const row=btn.getBoundingClientRect();
      pickNote(d.id,name,host,event.detail?{x:event.clientX,y:event.clientY}:{x:row.left+24,y:row.bottom},()=>{d.deleted=true;search.oninput();search.focus()});
     };
    }
    if(!list.children.length)list.textContent='No notes found.';
   };
   search.oninput();slot.replaceChildren(search,list);search.focus();
  }catch(e){if(ticket===host.ticket)slot.textContent=e.message}
 }
 async function pickNote(id,name,host,at,removed){
  const open=noteWindows.get(id);
  if(open)return open.host.reveal();
  const choice=await chooseTarget(host,name,at);
  if(!choice||noteWindows.has(id))return;
  if(choice==='delete'){
   try{if(await confirmTrash(name)){await trashNote(id);removed()}}catch(e){toast(e.message)}
   return;
  }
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
  const panel=document.createElement('section');panel.className='pocket-note';panel.dataset.space='writer';panel.setAttribute('aria-label','Quick Note window');
  const head=document.createElement('header'),heading=document.createElement('strong');
  const notes=noteButton('','My notes','notes'),add=noteButton('','New note','fileAdd'),forward=noteButton('','Continue to Quick Note','x'),close=noteButton('','Close note','x');
  heading.className='pocket-note-title';notes.className='pocket-browse action-icon';close.dataset.noteClose='';add.dataset.noteNew='';forward.innerHTML=forwardIcon;
  head.append(heading,notes,add,forward,close);
  const slot=document.createElement('section');slot.className='pocket-library';
  panel.append(head,slot);app.append(panel);

  const host={panel,heading,slot,entry:null,primary:false,listing:false};
  const listMode=on=>{host.listing=on;forward.disabled=on;iconButtonLabel(notes,on?'edit':'notes',on?'Back to note':'My notes')};
  host.showEditor=()=>{closeDrawer(host);host.ticket=++readTicket;listMode(false);slot.replaceChildren(...host.entry.parts)};
  host.close=()=>{closeDrawer(host);workspacePanelStack.release(panel);panel.remove();stowed.delete(panel);dockState()};
  host.discard=host.close;
  host.reveal=()=>{panel.hidden=false;stowed.delete(panel);dockState();host.controls.clamp();host.controls.raise();host.showEditor();host.entry.field.focus()};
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
  host.panel.style.top=Math.max(4,innerHeight-height-dockSpace()-step)+'px';
  host.panel.style.right=host.panel.style.bottom='auto';
  host.panel.addEventListener('pointerdown',()=>controls.raise());
  host.controls=controls;controls.raise();dockState();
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
 primary.reveal=()=>{if(box.hidden)showMain();noteWindow.raise();primary.showEditor();primary.entry.field.focus()};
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
 // The dock icon hides every open note window, then brings the same ones back where they were.
 const stowed=new Set(),noteWindowsShown=()=>[box,...document.querySelectorAll('.pocket-note')].filter(panel=>!panel.hidden);
 function dockState(){quick.setAttribute('aria-expanded',String(noteWindowsShown().length>0))}
 function showMain(){stowed.delete(box);if(box.hidden)toggleWindow(box,quick,noteWindow,body,places)}
 function restoreNotes(){
  const back=[...stowed].filter(panel=>panel.isConnected);stowed.clear();
  for(const panel of back)panel.hidden=false;
  // A window resized while they were hidden may have left some outside.
  for(const panel of back)(panel===box?noteWindow:[...noteWindows.values()].find(entry=>entry.host?.panel===panel)?.host.controls)?.clamp();
  dockState();return back.length;
 }
 quick.onclick=()=>{
  const shown=noteWindowsShown();
  if(!shown.length){if(!restoreNotes())showMain();return}
  closeDrawer(primary);for(const entry of noteWindows.values())if(entry.host)closeDrawer(entry.host);
  for(const panel of shown){panel.hidden=true;stowed.add(panel)}
  dockState();
 };
 window.viShowQuickNote=()=>{restoreNotes();showMain()};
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
  panel.hidden=true;trigger.setAttribute('aria-expanded','false');if(panel===box)dockState();trigger.focus();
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
 // A conversation of a project asks before Vi listens. False: do not start.
 let asking=false;
 async function projectAllows(){
  if(asking)return false;
  const s=session,linked=s.chatId;if(!linked)return true;
  asking=true;
  try{if(!await projectAllowsTalk(s.projectId,model.value))return false}finally{asking=false}
  return session===s&&s.chatId===linked&&!(voiceConversation||voiceBusy||s.waiting||talkMode||state.voiceMode!=='idle');
 }
 const voiceChat=makeButton('Voice chat',async()=>{
  if(voiceConversation){stopConversation();return}
  if(voiceBusy||session.waiting||!model.value||msg.value.trim()){
   toast('Choose a model and finish the current draft first.');return
  }
  if(talkMode||state.voiceMode!=='idle')return toast('End Assistant recording first.');
  if(!await projectAllows())return;
  stopAssistantAudio();voiceConversation=true;window.viAudio?.hold("widget-talk",true);voiceEpoch++;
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
  if(!await projectAllows())return;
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
  session.savedModel=c.model_id;session.chatId=c.id;session.projectId=c.project_id||'personal';session.title=c.title;session.records=c.messages;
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
  let answeredBy='',cut=false;
const mark=()=>s.metadata.push({model:modelId,effect:window.viContext.effects(actions)},{model:answeredBy||actions.find(a=>a.model)?.model||modelId,actions,cut});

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
   const response=await sendTurn(s.chatId?'/api/chat/stream':'/api/widget/stream',{method:'POST',headers:{'Content-Type':'application/json'},signal:pendingController.signal,
    body:JSON.stringify({chat_id:s.chatId,turns:s.chatId?undefined:previous,model_id:modelId,message:text,personal:window.viContext.personal(s.metadata),history:s.metadata?.map(m=>({model:m.model,read:window.viContext.wasRead(m.actions)})),direct_bridge:!text.startsWith('Analyze this performance snapshot.'),surface:'widget',voice:voiceConversation})},s.projectId,modelId);
   if(!response.ok){const err=await response.json().catch(()=>({}));throw Error(err.error?.message||'Request failed ('+response.status+').')}
   const reader=response.body.getReader(),decoder=new TextDecoder();let buffer='';
   function consume(packet){
    const line=packet.split('\n').find(x=>x.startsWith('data: '));if(!line)return;
    const item=JSON.parse(line.slice(6));
    if(item.type==='delta'){answer+=item.text;s.status='Responding…';}
    if(item.type==='done'){answeredBy=item.model||'';cut=item.cut===true}
    if(item.type==='action'){actions.push(item);if(item.action!=='vi_core.read'||item.status){s.status=item.action==='vi_core.read'?'Reading…':'Executing';viFx.log('Vi tool · '+(item.action||'tool')+' · '+(item.status||'result')+(item.application?' · '+item.application:''),item.status==='failed');}}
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
   else if(e.code==='cancelled')s.status='Ready';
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
 if(mode!=='vi'){grip.title='Resize (drag or use arrow keys) · Hold Shift to resize every Quick Note window';grip.setAttribute('aria-label','Resize panel')}
 head.prepend(grip);grip.ondblclick=()=>{localStorage.removeItem(sizeKey());restoreSize();clamp()};
 const sizeKey=()=> 'vi.pocket.size.'+mode;
 let drag,resize;
 function setSize(width,height){
  box.style.width=Math.max(Math.min(280,innerWidth-12),Math.min(width,innerWidth-12))+'px';
  box.style.height=Math.max(Math.min(190,innerHeight-dockSpace()-8),Math.min(height,innerHeight-dockSpace()-8))+'px';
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
  resize={x:e.clientX,y:e.clientY,all:together(e)};for(const one of resize.all)one.start();
  grip.setPointerCapture(e.pointerId);e.preventDefault();
 };
 grip.onpointermove=e=>{
  if(resize)for(const one of resize.all)one.by(resize.x-e.clientX,resize.y-e.clientY);
 };
 grip.onlostpointercapture=()=>{if(resize&&mode)rememberSize();resize=null};
 // With Shift, every visible note window is resized or moved by the same amount.
 let from;
 const sizer={box,start(){from=box.getBoundingClientRect()},by(dx,dy){resizeFromCorner(from.width+dx,from.height+dy,from.right,from.bottom)},
  at(){return from},to(dx,dy){clamp(from.left+dx,from.top+dy)}};
 if(mode==='note')noteSizers.add(sizer);
 function together(e){
  if(!e.shiftKey||mode!=='note')return [sizer];
  for(const one of noteSizers)if(!one.box.isConnected)noteSizers.delete(one);
  return [...noteSizers].filter(one=>!one.box.hidden);
 }
 grip.onkeydown=e=>{
  if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;
  e.preventDefault();
  for(const one of together(e)){one.start();one.by(e.key==='ArrowLeft'?16:e.key==='ArrowRight'?-16:0,e.key==='ArrowUp'?16:e.key==='ArrowDown'?-16:0)}
  rememberSize();
 };
 function clamp(x,y){
  if(box.hidden)return;const r=box.getBoundingClientRect();
  if(x===undefined&&!box.style.left)return;
  box.style.left=Math.max(4,Math.min(x??r.left,innerWidth-r.width-4))+'px';
  box.style.top=Math.max(4,Math.min(y??r.top,innerHeight-r.height-dockSpace()))+'px';
  box.style.bottom=box.style.right='auto'
 }
 head.onpointerdown=e=>{if(e.target.closest('button,.mini-vi'))return;drag={x:e.clientX,y:e.clientY,all:together(e)};for(const one of drag.all)one.start();head.setPointerCapture(e.pointerId)};
 head.onpointermove=e=>{
  if(!drag)return;
  // The group stops together at the edges, so the windows keep their arrangement.
  const rects=drag.all.map(one=>one.at()),within=(value,low,high)=>Math.max(Math.min(0,low),Math.min(value,Math.max(0,high)));
  const dx=within(e.clientX-drag.x,Math.max(...rects.map(r=>4-r.left)),Math.min(...rects.map(r=>innerWidth-r.width-4-r.left)));
  const dy=within(e.clientY-drag.y,Math.max(...rects.map(r=>4-r.top)),Math.min(...rects.map(r=>innerHeight-r.height-dockSpace()-r.top)));
  for(const one of drag.all)one.to(dx,dy);
 };
 if(mode==='note')head.title='Drag to move · Hold Shift to move every Quick Note window';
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
