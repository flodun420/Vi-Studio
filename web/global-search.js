(()=>{
 const style=document.createElement('style');style.textContent='\n.vi-global-search{background:var(--vi-float);color:var(--vi-text);border:1px solid var(--vi-border);border-radius:var(--vi-radius-panel);width:min(560px,92vw);max-height:80vh;padding:20px;box-shadow:0 12px 50px #0008}\n.vi-global-search::backdrop{background:color-mix(in srgb,var(--vi-bg) 75%,transparent)}\n.vi-global-search header{display:flex;justify-content:space-between;align-items:center;margin-bottom:12px}\n.vi-global-search input,.vi-global-search select{width:100%;margin-bottom:8px;padding:9px;background:var(--vi-surface-raised);color:var(--vi-text);border:1px solid var(--vi-border);border-radius:6px}\n.vi-global-search p{color:var(--vi-muted);font-size:12px}\n.gs-results{display:grid;gap:4px;max-height:50vh;overflow:auto}\n.gs-results button{display:grid;text-align:left;gap:4px;padding:9px;background:var(--vi-surface);color:var(--vi-text);border:1px solid var(--vi-border);border-radius:6px;cursor:pointer}\n.gs-results small{color:var(--vi-muted)}\n';document.head.append(style);
 const dialog=document.createElement('dialog');
 dialog.className='vi-global-search';dialog.setAttribute('aria-label','Global search');
 dialog.innerHTML='<header><strong>Global search</strong><button type="button" aria-label="Close search">'+iconSvg('x')+'</button></header><input type="search" aria-label="Search all Studio" placeholder="Search Studio…" autocomplete="off"><select aria-label="Filter results"><option>All</option></select><p role="status"></p><div class="gs-results"></div>';
 document.body.append(dialog);
 const input=dialog.querySelector('input'),filter=dialog.querySelector('select'),status=dialog.querySelector('p'),list=dialog.querySelector('.gs-results');
 for(const k of ['Conversation','Document','Project','Quick Note','Task','Event','Music','Campaign'])filter.add(new Option(k,k));
 let timer,request,rows=[];
 const fold=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 function draw(){
  list.replaceChildren();
  const found=rows.filter(r=>filter.value==='All'||r.kind===filter.value);
  status.textContent=found.length+' results';
  for(const r of found){
   const b=document.createElement('button');b.type='button';
   const label=document.createElement('small');label.textContent=r.kind;
   const title=document.createElement('strong');title.textContent=r.title;
   b.append(label,title);b.onclick=()=>openResult(r);list.append(b);
  }
 }
 async function search(){
  request?.abort();const q=input.value.trim();rows=[];list.replaceChildren();
  if(q.length<2){status.textContent='Enter at least 2 characters.';return}
  const job=request=new AbortController();status.textContent='Searching…';
  try{
   const data=await api('/api/global-search?q='+encodeURIComponent(q),{signal:job.signal});
   if(job.signal.aborted)return;
   rows=data.results;
   try{
    const campaigns=JSON.parse(localStorage.getItem('vi-studio-gm-v1')||'{}').campaigns||[];
    for(const c of campaigns)if(!c.archivedAt&&fold(c.name||c.title).includes(fold(q)))rows.push({kind:'Campaign',id:c.id,title:c.name||c.title});
   }catch{}
   draw();
  }catch(e){if(!job.signal.aborted)status.textContent=e.message}
 }
 async function openResult(r){
  dialog.close();
  try{
   if(r.kind==='Conversation'){state.route='assistant';render();await openChat(r.id);return}
   if(r.kind==='Document'||r.kind==='Quick Note'){
    if(!noteGuard?.root.isConnected)document.querySelector('.nav-item[data-route=writer]')?.click();
    for(let i=0;i<60;i++){if(noteGuard?.root.isConnected){await noteGuard.openNote(r.id);return}await new Promise(ok=>setTimeout(ok,50))}
    throw Error('Writer unavailable.');
   }
   if(r.kind==='Project'){state.route='assistant';render();await selectProject(r.id);return}
   if(r.kind==='Task'||r.kind==='Event'){window.viPlanner.open(api,r.kind==='Task'?'tasks':'calendar',undefined,r.id);return}
   if(r.kind==='Music'){
    document.querySelector('[aria-label="Open music library"]')?.click();
    const field=document.querySelector('#mp-search');if(field){field.value=r.title;field.dispatchEvent(new Event('input',{bubbles:true}))}return;
   }
   if(r.kind==='Campaign'){
    document.querySelector('.nav-item[data-route="game-master"]')?.click();
    // The page draws itself a moment after the click: wait for its campaign buttons.
    for(let i=0;i<60;i++){
     const button=[...document.querySelectorAll('[data-act="open"]')].find(b=>b.dataset.id===r.id);
     if(button){button.click();return}
     await new Promise(ok=>setTimeout(ok,50));
    }
    throw Error('Campaign not found.');
   }
  }catch(e){toast(e.message)}
 }
 window.viOpenResult=openResult;
 function show(){if(dialog.open)return;dialog.showModal();input.focus();search()}
 dialog.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();dialog.close()}});
 dialog.querySelector('header button').onclick=()=>dialog.close();
 input.oninput=()=>{clearTimeout(timer);request?.abort();timer=setTimeout(search,180)};
 filter.onchange=draw;
 dialog.addEventListener('close',()=>{clearTimeout(timer);request?.abort()});
 document.addEventListener('keydown',e=>{
  if(e.defaultPrevented||e.isComposing||e.altKey||!(e.ctrlKey||e.metaKey)||e.key.toLowerCase()!=='x')return;
  const target=e.target;
  if(target instanceof Element&&target.closest('input,textarea,[contenteditable]:not([contenteditable=false]),[role=terminal],.xterm'))return;
  if(window.getSelection()?.toString()||document.querySelector('dialog[open]'))return;
  e.preventDefault();e.stopImmediatePropagation();show();
 },true);
 const button=document.createElement('button');button.type='button';button.className='shell-icon';button.innerHTML=line27('search');button.setAttribute('aria-label','Search');button.title='Global search (Ctrl + X)';button.onclick=show;
 document.querySelector('.shell-dock-right')?.append(button);
})();
