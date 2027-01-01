 function imageViewer(preview,actions,file,url,view={},fullSize=true,attachPin=null){
  const article=preview.closest('article')||preview.closest('#wside');
  if(fullSize)article.closest('.desk').classList.add('image-desk');
  const readOnly=fullSize&&article.querySelector(':scope > small');if(readOnly)actions.prepend(readOnly);
  const title=fullSize&&article.querySelector('h1');
  if(title)title.title=file.name;
  const viewport=document.createElement('div'),image=document.createElement('img');
  const controls=document.createElement('div'),status=document.createElement('output');
  viewport.style.cssText='position:relative;display:grid;place-items:center;overflow:hidden;min-height:240px;flex:1;background:#090f17;border-radius:8px;cursor:grab;touch-action:none';
  preview.style.cssText='flex:1;min-height:240px;display:flex;flex-direction:column';
  image.alt=file.name;image.draggable=false;
  image.style.cssText='display:block;position:absolute;max-width:none;max-height:none;user-select:none;pointer-events:none';
  controls.style.cssText='display:flex;flex-wrap:wrap;align-items:center;gap:6px';
  status.setAttribute('aria-live','polite');
  let {zoom=1,angle=0,x=0,y=0}=view,drag=null;
  function draw(){
   if(!image.naturalWidth)return;
   const turned=angle%180!==0;
   const width=turned?image.naturalHeight:image.naturalWidth;
   const height=turned?image.naturalWidth:image.naturalHeight;
   const fit=Math.min(viewport.clientWidth/width,viewport.clientHeight/height);
   image.style.width=(image.naturalWidth*fit)+'px';
   image.style.height=(image.naturalHeight*fit)+'px';
   image.style.transform='translate('+x+'px,'+y+'px) rotate('+angle+'deg) scale('+zoom+')';
   status.textContent=Math.round(zoom*100)+'%';
   updatePin?.();
  }
  function changeZoom(factor){
   zoom=Math.min(8,Math.max(0.25,zoom*factor));draw();
  }
  function button(label,icon,fn){
   const el=document.createElement('button');el.type='button';iconButtonLabel(el,icon,label);el.onclick=fn;controls.append(el);return el;
  }
  button('Zoom out','zoomOut',()=>changeZoom(1/1.2));
  button('Zoom in','zoomIn',()=>changeZoom(1.2));
  button('Rotate left','rotateLeft',()=>{angle=(angle+270)%360;x=y=0;draw()});
  button('Rotate right','rotateRight',()=>{angle=(angle+90)%360;x=y=0;draw()});
  button('Fit image','fit',()=>{zoom=1;x=y=0;draw()});
  controls.append(status);
  button('Full screen','fullscreen',async()=>{
   try{
    if(document.fullscreenElement===article)await document.exitFullscreen();
    else await article.requestFullscreen();
   }catch{toast('Full screen is unavailable.')}
  });
  const fullscreen=controls.lastElementChild;
  article.onfullscreenchange=()=>{const full=document.fullscreenElement===article;iconButtonLabel(fullscreen,full?'exitFullscreen':'fullscreen',full?'Exit full screen':'Full screen')};

  actions.append(controls);viewport.append(image);preview.append(viewport);
  const updatePin=attachPin?.(viewport,image,button,draw,()=>angle);
  viewport.addEventListener('wheel',e=>{
   if(e.deltaY){e.preventDefault();changeZoom(e.deltaY<0?1.2:1/1.2)}
  },{passive:false});
  viewport.onpointerdown=e=>{
   if(!e.isPrimary||e.button!==0)return;
   viewport.setPointerCapture(e.pointerId);
   drag={id:e.pointerId,x:e.clientX-x,y:e.clientY-y};viewport.style.cursor='grabbing';
  };
  viewport.onpointermove=e=>{
   if(drag?.id!==e.pointerId)return;
   x=e.clientX-drag.x;y=e.clientY-drag.y;draw();
  };
  viewport.onlostpointercapture=()=>{drag=null;viewport.style.cursor='grab'};
  image.onload=draw;
  image.onerror=()=>{viewport.textContent='Image preview unavailable.'};
  const resize=new ResizeObserver(draw);resize.observe(viewport);
  image.src=url;
  return {dispose:()=>resize.disconnect(),view:()=>({zoom,angle,x,y})};
 }

function writer(){return '<section id="notes"><div id="book">Opening Writer…</div><dialog id="paper"></dialog></section>'}
let noteGuard=null,quickFolder=null;
// The key that enters and leaves Focus. It is set in Settings and stays in this browser.
const focusKey=()=>localStorage.getItem('vi.writer.focusKey')??'F2';
const keyPress=e=>/^F([1-9]|1[0-2])$/.test(e.key)&&!(e.ctrlKey||e.altKey||e.metaKey||e.shiftKey)?e.key:viCombo(e);
document.addEventListener('keydown',e=>{
 if(e.defaultPrevented||e.isComposing||!focusKey()||keyPress(e)!==focusKey()||e.target.name==='focusKey')return;
 const article=document.querySelector('#notes .desk>article'),button=article?.querySelector('[data-wact=focusMode]');
 if(!button||document.querySelector('dialog[open]'))return;
 e.preventDefault();
 if(e.repeat)return;
 if(document.fullscreenElement===article)document.exitFullscreen();else button.click();
},true);
async function copyWriterText(value){
 try{await navigator.clipboard.writeText(value);toast('Copied')}
 catch{toast('Clipboard unavailable. Check clipboard permissions.')}
}
// The same rule as count_words in backend/writer.py: both follow tests/word_counts.json.
const WRITER_WORD=/[\p{L}\p{N}\p{M}]+(?:(?:['’_]|(?<=\p{Nd})[.,](?=\p{Nd}))[\p{L}\p{N}\p{M}]+)*/gu;
function countWords(text){return (String(text).normalize('NFC').match(WRITER_WORD)||[]).length}
function setupNotes(){
 const root=$('#notes'),book=$('#book'),dialog=$('#paper'),q=id=>root.querySelector('#w'+id);
 const call=(op,data={})=>api('/api/writer',{method:'POST',body:JSON.stringify({op,...data})});
 const esc=t=>String(t??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const writerIcons={color:'palette',removeUniverse:'clear',removeNoteFolder:'clear',writerBack:'back',save:'save',copyDocument:'copy',copyField:'copy',delete:'clear',deleteChoice:'deleteForever',deleteRevision:'deleteForever',eraseFolder:'deleteForever',emptyTrash:'deleteForever',purge:'deleteForever',removeFolder:'clear',removeDoc:'clear',refs:'folder',linkedFiles:'link',details:'file',new:'add',add:'projectAdd',manage:'edit',order:'reorder',import:'import',transfer:'move',restore:'refresh',restoreFolder:'refresh',recover:'refresh',activate:'refresh',archive:'back',cancel:'x',close:'x',outline:'file',edit:'edit',fileBatch:'move'};
 const btn=(action,text,id='',cls='',named='')=>{
  const icon=named||(action==='project'?'bookAdd':['universe','noteFolder'].includes(action)?'projectAdd':action==='new'?'fileAdd':action==='status'?(id==='Active'?'refresh':'archive'):writerIcons[action]);
  return `<button type="button" class="${cls} ${icon?'action-icon':''} ${['project','new'].includes(action)?'writer-create-icon':''}" data-wact="${action}" data-wid="${esc(id)}" ${icon?'title="'+esc(action==='close'?'Close panel':text)+'" aria-label="'+esc(action==='close'?'Close panel':text)+'"':''}>${icon?iconSvg(icon):esc(text)}</button>`;
 };
 const options=(xs,value)=>xs.map(x=>{const [id,label]=Array.isArray(x)?x:[x,x];return '<option value="'+esc(id)+'"'+(id===value?' selected':'')+'>'+esc(label)+'</option>'}).join('');
 const projectCategories={Novel:'Novels','Short story':'Short Stories',Play:'Plays',Screenplay:'Screenplays',Blank:'Blank Projects'};
 const formats=['Novel','Short story','Play','Screenplay','Blank'];
 const fields={Character:['Identity','Goals','Narrative arc','Relationships','Appearances'],Location:['Atmosphere','Geography','Sensory details','Related scenes'],Lore:['Rules','History','Systems','Institutions','Timeline'],Reference:['Source','Related documents'],Scene:['Characters present','Stage directions','Visual & directing notes'],Text:[]};
 const characterGroups={
 'Overview':['Story role','Age','Gender','One sentence description','Long descriptions'],
 'Story':['Short term goal','Long term goal','Initial beliefs','What leads to change','First appearance','Plot involvement','Conflict','Most defining moment'],
 'Personal info':['Real name','Date of birth','Place of birth','Ethnicity','Family'],
 'Physique':['Height','Weight','Body','Skin tone','Hair style','Hair color','Eye shape','Eye color','Facial shape','Distinguishing features','Other facial features','Posture','Other physical appearance'],
 'Life':['Skills','How skills developed','Incompetence','Strengths and talents','Weaknesses','Hobbies','Habits','Health','Speech','Pets','Dress','Items always carried, weapons and tools','Accessories','Area of residence and environment','Home description','Neighborhood','Organizations','Income','Job or occupation','Rank or position','Job satisfaction'],
 'Attitude':['Personality','Morals','Motivation','Discouragement','Philosophy','Greatest fear','Intelligence level','Confidence level'],
 'Biography':['Childhood','Important past event','Best accomplishment','Worst moment','Failures','Secrets','Best memories','Worst memories'],
 'Connections & continuity':['Relationships','Appearances','Identity','Goals','Narrative arc']
 };
 fields.Character=Object.values(characterGroups).flat();
 function photo(m){
  return m.avatar?.startsWith('data:image/jpeg;base64,')?'<img alt="Character portrait" src="'+esc(m.avatar)+'">':'<span aria-hidden="true">◇</span>'
 }
 async function portraitFile(file){
  if(!file)return;
  if(!['image/jpeg','image/webp','image/png'].includes(file.type)||file.size>12582912)throw Error('Choose a JPEG, PNG or WebP up to 12 MB.');
  const bitmap=await createImageBitmap(file,{imageOrientation:'from-image'});
  try{
   if(bitmap.width*bitmap.height>50000000)throw Error('Choose a smaller image.');
   const c=document.createElement('canvas'),scale=Math.min(1,600/bitmap.width,750/bitmap.height);
   c.width=Math.max(1,Math.round(bitmap.width*scale));c.height=Math.max(1,Math.round(bitmap.height*scale));
   const ctx=c.getContext('2d');ctx.fillStyle='#122331';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(bitmap,0,0,c.width,c.height);
   return c.toDataURL('image/jpeg',.88)
  }finally{bitmap.close()}
 }
 function sheet(){
  const m=active.meta;
  let idx=0;
  const compact=new Set(['Story role','Age','Gender','Real name','Date of birth','Place of birth','Ethnicity','Height','Weight','Body','Skin tone','Hair style','Hair color','Eye shape','Eye color','Facial shape','Posture','Pets','Income','Rank or position','Job or occupation']);
  const sections=Object.entries(characterGroups).map(([group,names])=>{
   const cells=names.map(f=>{
    const id='wfield'+idx++,short=compact.has(f);
    return '<label class="'+(short?'brief':'long')+'">'+f+(short?'<input id="'+id+'" maxlength="8000">':btn('copyField','Copy',id,'w-copy-field')+'<textarea id="'+id+'" rows="'+(f==='Long descriptions'?5:2)+'" maxlength="8000"></textarea>')+'</label>'
   }).join('');
   return '<details '+(group==='Overview'?'open':'')+'><summary>'+group+'<small></small></summary><div class="cells">'+cells+'</div></details>'
  }).join('');
  const scroll=document.createElement('div');scroll.className='character';
  scroll.innerHTML='<div class="profileTop"><div id="wphoto">'+photo(m)+'</div><div><small>CHARACTER SHEET</small><label>Full name<input id="wfull" maxlength="160" placeholder="Character name"></label><div class="portraitActions"><button type="button" id="wupload" class="action-icon" title="Choose avatar" aria-label="Choose avatar">'+iconSvg('folder')+'</button><button type="button" id="wremovePhoto" class="action-icon" title="Remove avatar" aria-label="Remove avatar">'+iconSvg('clear')+'</button><input hidden type="file" id="wimage" accept="image/jpeg,image/png,image/webp"></div><small>JPEG, PNG or WebP · 12 MB max</small></div></div><div class="sheetTools"><input id="wlookup" placeholder="Find a field…" aria-label="Find a field"><button type="button" id="wexpand" class="action-icon" title="Expand all" aria-label="Expand all">'+iconSvg('down')+'</button></div>'+sections+'<label class="extra">Additional notes</label>';
  const b=q('b');b.before(scroll);scroll.append(b);b.placeholder='Free notes, dialogue, references…';b.setAttribute('aria-label','Additional notes');
  q('t').hidden=true;q('full').value=q('t').value;
  q('full').oninput=()=>{q('t').value=q('full').value;dirty()};
  const blocks=[...scroll.querySelectorAll('details')];
  function progress(el){const n=[...el.querySelectorAll('textarea,input')];el.querySelector('summary small').textContent=n.filter(v=>v.value.trim()).length+' / '+n.length}
  fields.Character.forEach((f,i)=>{const a=q('field'+i);a.value=m[f]||'';a.oninput=()=>{m[f]=a.value;progress(a.closest('details'));dirty()}});
  blocks.forEach(progress);
  q('lookup').oninput=e=>{const term=e.target.value.trim().toLowerCase();blocks.forEach((el,i)=>{
   let found=false;for(const label of el.querySelectorAll('label')){
    label.hidden=!!term&&!label.textContent.toLowerCase().includes(term)&&!el.querySelector('summary').firstChild.textContent.toLowerCase().includes(term);if(!label.hidden)found=true
   }el.hidden=!found;el.open=term?found:i===0
  });q('expand').textContent=term?'Collapse all':'Expand all'};
  q('expand').onclick=e=>{const open=e.target.textContent==='Expand all';blocks.forEach(el=>el.open=open);e.target.textContent=open?'Collapse all':'Expand all'};
  function preview(){q('photo').innerHTML=photo(m);q('removePhoto').hidden=!m.avatar}
  preview();q('upload').onclick=()=>q('image').click();
  q('image').onchange=e=>{const file=e.target.files[0];e.target.value='';if(!file)return;
   run(async()=>{m.avatar=await portraitFile(file);preview();dirty();await save()})};
  q('removePhoto').onclick=()=>{delete m.avatar;preview();dirty()};
 }
 function exportText(){
  const m=active.meta;
  if(m.type!=='Character')return q('b').value;
  const sections=Object.entries(characterGroups).map(([group,names])=>group.toUpperCase()+'\n'+names.filter(k=>m[k]).map(k=>k+': '+m[k]).join('\n')).join('\n\n');
  return 'CHARACTER SHEET\nFull Name: '+q('t').value+'\n\n'+sections+'\n\nAdditional notes\n'+q('b').value
 }
 const resources=['Character','Location','Lore','Reference'],types=Object.keys(fields);
 let nodes=[],docs=[],here='',screen='hub',active=null,busy=false,pending=false,timer,saveJob,editId=0,drawerId=0,scope='',filter='',term='';
 const tree=document.createElement('aside');tree.className='wtree';tree.setAttribute('aria-label','Writer projects');
 root.classList.add('writer-layout');root.prepend(tree);
 let treeOpen=localStorage.getItem('vi.writer.tree')!=='closed',expanded=new Set();
 const treeGrip=document.createElement('div');
 treeGrip.className='writer-tree-grip';
 treeGrip.tabIndex=0;
 treeGrip.setAttribute('role','separator');
 treeGrip.setAttribute('aria-orientation','vertical');
 treeGrip.setAttribute('aria-label','Resize Writer sidebar');
 treeGrip.title='Resize sidebar';
 let treeWidth=236,treeDrag=null;
 try{
  const saved=Number(localStorage.getItem('vi.writer.treeWidth'));
  if(saved>=170&&saved<=560)treeWidth=saved;
 }catch{}
 function resizeTree(width,remember=false){
  const max=Math.min(560,Math.max(170,Math.floor(root.clientWidth*.46)));
  treeWidth=Math.round(Math.max(170,Math.min(width,max)));
  root.style.setProperty('--writer-tree-width',treeWidth+'px');
  treeGrip.setAttribute('aria-valuemin','170');
  treeGrip.setAttribute('aria-valuemax',String(max));
  treeGrip.setAttribute('aria-valuenow',String(treeWidth));
  if(remember)try{localStorage.setItem('vi.writer.treeWidth',String(treeWidth))}catch{}
 }
 root.style.setProperty('--writer-tree-width',treeWidth+'px');
 treeGrip.onfocus=()=>resizeTree(tree.getBoundingClientRect().width);
 treeGrip.onpointerdown=e=>{
  if(e.button!==0)return;
  treeDrag={x:e.clientX,width:tree.getBoundingClientRect().width};
  treeGrip.setPointerCapture(e.pointerId);e.preventDefault();
 };
 treeGrip.onpointermove=e=>{if(treeDrag)resizeTree(treeDrag.width+e.clientX-treeDrag.x)};
 treeGrip.onlostpointercapture=()=>{if(treeDrag)resizeTree(treeWidth,true);treeDrag=null};
 treeGrip.ondblclick=()=>resizeTree(236,true);
 treeGrip.onkeydown=e=>{
  if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
  e.preventDefault();
  const width=e.key==='Home'?170:e.key==='End'?560:treeWidth+(e.key==='ArrowRight'?16:-16);
  resizeTree(width,true);
 };

 const rank=x=>x?.meta?.sortOrder??x?.sortOrder??'';
 const priority=n=>{const t=n.name.toLowerCase();return ['outline','manuscript','manuscripts','script','acts','characters','locations','world & lore','visual notes','notes & documents'].indexOf(t)};
 function ordered(xs,folders=false){return [...xs].sort((a,b)=>{
  const x=rank(a),y=rank(b);if(x!==''||y!=='')return (x===''?1:y===''?-1:Number(x)-Number(y));
  if(folders){const i=priority(a),j=priority(b);if(i!==j)return (i<0?99:i)-(j<0?99:j)}
  return (a.name||a.title||'').localeCompare(b.name||b.title||'',undefined,{numeric:true})
 })}
 function treeRender(){
  root.classList.toggle('tree-closed',!treeOpen);
  const inNotes=isNoteFolder(node(here));
  const primary=inNotes?'notes':screen==='folder'||screen==='edit'&&here?'projects':screen==='edit'?(active?.meta.imported||active?.meta.attachment?'resources':'notes'):screen;
  const counts=libraryCounts();
  const nav=(action,label,icon)=>{
   const [n,noun]=counts[action]||[],many=noun&&n.toLocaleString('en-US')+' '+(n===1?noun:noun+'s');
   return '<button type="button" class="writer-nav-link" data-wact="'+action+'" '+(primary===action?'aria-current="page" ':'')+(noun?'aria-label="'+esc(label+', '+many)+'"':'')+'>'+icon+'<span>'+label+'</span>'+(noun?'<small class="writer-count" aria-hidden="true">'+n.toLocaleString('en-US')+'</small>':'')+'</button>';
  };
  const branch=(parent,depth,seen=new Set(),kind,pick)=>{
   if(depth>32)return '';
   let html='';
   for(const n of ordered(nodes.filter(n=>(n.parent||'')===parent&&!seen.has(n.id)&&!n.meta.paused&&(!kind||n.kind===kind)&&(!pick||pick(n))),true)){
    const next=new Set(seen);next.add(n.id);
    if(n.parent===project(n.id)?.id&&/^outline$/i.test(n.name))continue;
    const open=expanded.has(n.id),activeNode=here===n.id;
    html+='<div class="tree-row" style="--depth:'+depth+'"><button data-tree-toggle="'+esc(n.id)+'" aria-label="Expand or collapse" aria-expanded="'+open+'">'+(open?'▾':'▸')+'</button><button data-wact="folder" data-wid="'+esc(n.id)+'" '+(activeNode?'aria-current="true"':'')+colorAttributes(n.color)+'>'+iconSvg('folder')+'<span class="writer-tree-name">'+esc(n.name)+(n.parent?'':'<small>'+esc(n.kind)+'</small>')+'</span></button></div>';
    if(open){
     if(!n.parent){
      const outline=docs.find(d=>d.node===n.id&&d.outline&&visible(d));
      html+='<div class="tree-row" style="--depth:'+(depth+1)+'">'+
       (outline?btn('edit','Outline',outline.id):btn('outline','Outline',n.id))+'</div>';
     }
     html+=branch(n.id,depth+1,next)
    }
   }
   for(const d of ordered(docs.filter(d=>d.node===parent&&!d.outline&&visible(d)))){
    if(!parent)continue;
    html+=treeDoc(d,depth);
   }
   return html
  };
  const panelLabel=treeOpen?'Collapse Writer sidebar':'Expand Writer sidebar';
  const toggleButton='<button type="button" class="writer-tree-toggle" data-tree-panel aria-label="'+panelLabel+'" aria-expanded="'+treeOpen+'" aria-controls="writer-navigation" title="'+panelLabel+'">'+iconSvg(treeOpen?'left':'right')+'</button>';
  tree.innerHTML=(treeOpen?'':'<header class="writer-tree-head">'+toggleButton+'</header>')+'<div id="writer-navigation" class="tree-list" '+(treeOpen?'':'hidden')+'>'+
   (treeOpen?'<div class="tree-row writer-projects-root">'+nav('hub','Overview',line27('dashboard'))+toggleButton+'</div>'+
   '<div class="tree-row writer-projects-root"><button type="button" aria-label="Expand or collapse Quick Notes" data-tree-toggle="notes" aria-expanded="'+expanded.has('notes')+'">'+iconSvg(expanded.has('notes')?'down':'right')+'</button>'+nav('notes','Quick Notes',iconSvg('notes'))+'</div>'+
   (expanded.has('notes')?noteTree():'')+
   '<div class="tree-row writer-projects-root"><button type="button" aria-label="Expand or collapse projects" data-tree-toggle="projects" aria-expanded="'+expanded.has('projects')+'">'+iconSvg(expanded.has('projects')?'down':'right')+'</button>'+nav('projects','Projects',iconSvg('folder'))+'</div>'+
   (expanded.has('projects')?(universes().length?'<div class="tree-row" style="--depth:0"><strong class="writer-tree-category">Folders</strong></div>':'')+universes().map(u=>{const open=expanded.has(u.id);
     return '<div class="tree-row" style="--depth:0"><button data-tree-toggle="'+esc(u.id)+'" aria-label="Expand or collapse" aria-expanded="'+open+'">'+(open?'▾':'▸')+'</button><button data-wact="folder" data-wid="'+esc(u.id)+'" '+(here===u.id?'aria-current="true"':'')+colorAttributes(u.color)+'>'+iconSvg('folder')+'<span class="writer-tree-name">'+esc(u.name)+'<small>Folder</small></span></button></div>'+
      (open?branch('',1,new Set(),undefined,n=>universeOf(n)===u):'')}).join('')+formats.map(kind=>{const content=branch('',1,new Set(),kind,n=>!universeOf(n));return content?'<div class="tree-row" style="--depth:0"><strong class="writer-tree-category">'+esc(projectCategories[kind]||kind)+'</strong></div>'+content:''}).join(''):'')+
   nav('resources','World & Files',iconSvg('file'))+nav('archive','Archive',iconSvg('folder'))+nav('trash','Trash',iconSvg('clear'))+
   '<button type="button" class="writer-search-shortcut" data-wact="search" title="Search Writer (Ctrl+X)">'+line27('search')+'<span>Search</span><kbd>Ctrl X</kbd></button>':'')+'</div>';
  if(treeOpen)tree.append(treeGrip);
  markReorderRows(tree,'.tree-row');
 }
 function treeDoc(d,depth){
  return '<div class="tree-row tree-doc" style="--depth:'+depth+'"><button data-wact="edit" data-wid="'+esc(d.id)+'" '+(active?.note.id===d.id?'aria-current="true"':'')+colorAttributes(d.color)+'>'+iconSvg('file')+'<span class="writer-tree-name">'+esc(label(d))+'</span></button></div>';
 }
 function noteTree(){
  const inside=id=>ordered(docs.filter(d=>(d.node||'')===id&&visible(d)&&!isImported(d)));
  return noteFolders().map(f=>{const open=expanded.has(f.id);
   return '<div class="tree-row" style="--depth:0"><button data-tree-toggle="'+esc(f.id)+'" aria-label="Expand or collapse" aria-expanded="'+open+'">'+(open?'▾':'▸')+'</button><button data-wact="folder" data-wid="'+esc(f.id)+'" '+(here===f.id?'aria-current="true"':'')+colorAttributes(f.color)+'>'+iconSvg('folder')+'<span class="writer-tree-name">'+esc(f.name)+'</span></button></div>'+
    (open?inside(f.id).map(d=>treeDoc(d,1)).join(''):'')}).join('')+inside('').map(d=>treeDoc(d,0)).join('');
 }
 function toggleTree(){
  treeOpen=!treeOpen;
  localStorage.setItem('vi.writer.tree',treeOpen?'open':'closed');
  treeRender();
  tree.querySelector('[data-tree-panel]').focus();
 }
 tree.tabIndex=0;
 tree.title='Click the panel background to collapse or expand';
 tree.addEventListener('click',e=>{
  if(e.target.closest('[data-tree-panel]')){toggleTree();return}
  const toggle=e.target.closest('[data-tree-toggle]');
  if(toggle){
   const id=toggle.dataset.treeToggle;expanded.has(id)?expanded.delete(id):expanded.add(id);treeRender();
   [...tree.querySelectorAll('[data-tree-toggle]')].find(button=>button.dataset.treeToggle===id)?.focus();
  }else if(!e.target.closest('button, input, select, a, .writer-tree-grip, strong, em')){
   toggleTree();
  }
 });
 tree.addEventListener('keydown',e=>{
  if(e.target!==tree||!['Enter',' '].includes(e.key))return;
  e.preventDefault();toggleTree();
 });
 const node=id=>nodes.find(n=>n.id===id);
 function path(id){const result=[];for(let n=node(id);n&&result.length<=nodes.length;n=node(n.parent))result.unshift(n);return result}
 const project=id=>path(id)[0],where=id=>{const chain=path(id);return (chain[0]?.kind==='NoteFolder'?'Quick Notes / ':'')+chain.map(n=>n.name).join(' / ')||'Quick Notes'};
 // A folder is a top-level node that only groups projects.
 const isUniverse=n=>n?.kind==='Universe';
 const universes=()=>ordered(nodes.filter(isUniverse),true);
 const universeOf=n=>{const u=node(n?.meta?.universe);return isUniverse(u)?u:null};
 // A note folder is a top-level node that only sorts Quick Notes.
 const isNoteFolder=n=>n?.kind==='NoteFolder';
 const noteFolders=()=>ordered(nodes.filter(isNoteFolder),true);
 const inQuickNotes=d=>!d.node||isNoteFolder(node(d.node));
 const projectNodes=()=>nodes.filter(n=>!n.parent&&!isUniverse(n)&&!isNoteFolder(n));
 const universeField=selected=>universes().length?'<label>Folder<select id="wuniverse">'+options([['','None'],...universes().map(u=>[u.id,u.name])],selected)+'</select></label>':'';
 let binFolders=[],library={},marks=[],fileLinks=[],fileProjects=[];
 const selectedFiles=new Set();
 const isImported=d=>!!(d.imported||d.attachment);
 const visible=d=>!d.deleted&&d.status==='Active'&&!project(d.node)?.meta.paused;
 const category=id=>node(id)?.meta.category||({Characters:'Character',Locations:'Location','World & Lore':'Lore',Notes:'Reference',Sources:'Reference'})[node(id)?.name];
 const label=d=>d.title||'Untitled';
 let hits=new Set(),searchId=0;
 const match=t=>String(t).toLowerCase().includes(term.toLowerCase());
 const crumb=()=>{
  if(!here&&screen!=='edit')return '';
  const trail=here?path(here):[];
  if(universeOf(trail[0]))trail.unshift(universeOf(trail[0]));
  const quickTrail=isNoteFolder(trail[0])?btn('notes','Quick Notes')+'<span aria-hidden="true">/</span>':'';
  return '<nav class="writer-path" aria-label="Document location">'+btn('hub','Writer')+'<span aria-hidden="true">/</span>'+quickTrail+
   (trail.length?trail.map((n,i)=>screen==='folder'&&i===trail.length-1?'<span aria-current="page">'+esc(n.name)+'</span>':btn('folder',n.name,n.id)).join('<span aria-hidden="true">/</span>'):btn(isImported(active?.meta||{})?'resources':'notes',isImported(active?.meta||{})?'World & Files':'Quick Notes'))+'</nav>';
 };
 const itemOf=id=>node(id)||docs.find(d=>d.id===id);
 const colorButton=item=>btn('color','Color of '+(item.name??label(item)),item.id,'wcolor');
 function chooseColor(button,id){
  openColorDrawer(button,itemOf(id).color,async color=>{
   await run(async()=>{
    await call('color',{id,color});await refresh();
    if(q('rows'))rows();
    if(id===here&&screen==='folder')paintColor(root.querySelector('.writer-list-head h1'),color);
   });
   // The list was drawn again: give the keyboard back to the same button.
   root.querySelector('#book [data-wact=color][data-wid="'+id+'"]')?.focus();
  });
 }
 // `facts` sit in their own columns and describe the row, outside its name.
 function row(a,b,c,id,facts=[]){
 const holder=isUniverse(node(id))?'removeUniverse':isNoteFolder(node(id))?'removeNoteFolder':'',title=holder?'Delete folder '+b:'Move '+b+' to Trash';
 // An outline that does not exist yet carries its project's id: it is no folder.
 const item=a==='outline'?null:itemOf(id),colorable=a==='folder'||a==='edit'&&!isImported(item)&&(inQuickNotes(item)||item.color);
 return '<div class="witem"'+colorAttributes(item?.color)+'><button class="line" data-wact="'+a+'" data-wid="'+esc(id)+'"'+(facts.length?' aria-describedby="'+facts.map(([kind])=>'wrow-'+kind+'-'+id).join(' ')+'"':'')+'><span class="writer-row-icon">'+iconSvg(a==='folder'||a==='unpause'?'folder':'file')+'</span><b>'+esc(b)+'</b><small>'+esc(c)+'</small>'+facts.map(([kind,text])=>'<span class="writer-row-'+kind+'" id="wrow-'+kind+'-'+esc(id)+'" aria-hidden="true">'+esc(text)+'</span>').join('')+'<span class="writer-row-arrow" aria-hidden="true">'+iconSvg('right')+'</span></button>'+(colorable?colorButton(item):'')+(a==='outline'?'':'<button class="wdelete" data-wact="'+(holder||(a==='edit'?'removeDoc':'removeFolder'))+'" data-wid="'+esc(id)+'" aria-label="'+esc(title)+'" title="'+esc(title)+'">×</button>')+'</div>'
 }
 const docRow=d=>row('edit',label(d),[d.type,where(d.node),d.words.toLocaleString()+' words',d.status==='Active'?'':d.status,d.goal?Math.min(100,Math.round(d.words/d.goal*100))+'%':''].filter(Boolean).join(' · '),d.id);
 const empty='<p class="dim writer-empty">Nothing here yet.</p>';
 function message(e){if(dialog.open)q('error').textContent=e.message;else toast(e.message)}
 async function refresh(){const r=await call('catalog');if(!r.nodes||!r.docs)throw Error('Restart the Vi Studio server to load Writer 3.2.');nodes=r.nodes;docs=r.docs;links=graph();binFolders=r.binFolders||[];library=r.library||{};marks=r.marks||[];fileLinks=r.fileLinks||[];fileProjects=r.fileProjects||[];treeRender()}
 // What each entry of the sidebar holds.
 function libraryCounts(){
  return {notes:[docs.filter(d=>visible(d)&&inQuickNotes(d)&&!isImported(d)).length,'note'],
   projects:[projectNodes().filter(n=>!n.meta.paused).length,'project'],
   resources:[docs.filter(d=>visible(d)&&isImported(d)).length,'file'],
   archive:[docs.filter(d=>!d.deleted&&d.status!=='Active').length+projectNodes().filter(n=>n.meta.paused).length,'item'],
   trash:[docs.filter(d=>d.deleted).length+binFolders.length,'item']};
 }
 const wordCount=n=>n.toLocaleString('en-US')+' '+(n===1?'word':'words');
 // When a project's documents last changed; 0 while it has none.
 const changed=id=>Math.max(0,...docs.filter(d=>!d.deleted&&project(d.node)?.id===id).map(d=>d.updated||0));
 function hub(){
 const recent=docs.filter(d=>visible(d)&&!isImported(d)&&(d.words||d.title||d.rev>1)).slice(0,5),last=recent[0];
 const meta=d=>esc(where(d.node)+' · '+wordCount(d.words));
 const projects=projectNodes().filter(n=>!n.meta.paused).map(n=>[n,changed(n.id)]).sort((a,b)=>b[1]-a[1]).slice(0,4).map(([n])=>n);
 book.innerHTML='<section class="hub"><header class="writer-hub-head"><h1>Writer</h1>'+btn('new','New note')+btn('project','New project','','main')+'</header>'+
  '<section class="writer-continue"><div class="writer-section-title"><h2>Continue writing</h2></div>'+
  (last?'<button type="button" class="writer-resume" data-wact="resume" data-wid="'+esc(last.id)+'" aria-label="'+esc(label(last))+' '+meta(last)+'" aria-describedby="wextract"'+colorAttributes(last.color)+'><span class="writer-resume-icon">'+iconSvg('file')+'</span><span class="writer-resume-name"><strong>'+esc(label(last))+'</strong><small>'+meta(last)+'</small><span class="writer-extract" id="wextract" hidden></span></span></button>':'<div class="writer-blank"><p>No documents yet.</p>'+btn('new','Create a note')+'</div>')+'</section>'+
  (projects.length?'<section class="writer-recent-projects"><h2>Recent projects</h2><div>'+projects.map(p=>'<button type="button" data-wact="folder" data-wid="'+esc(p.id)+'"'+colorAttributes(p.color)+'>'+iconSvg('folder')+'<span><strong>'+esc(p.name)+'</strong><small>'+esc(p.kind)+'</small></span></button>').join('')+'</div></section>':'')+
  (recent.length>1?'<section class="writer-recent"><h2>Recently edited</h2><div>'+recent.slice(1).map(d=>'<button type="button" data-wact="edit" data-wid="'+esc(d.id)+'"'+colorAttributes(d.color)+'>'+iconSvg('file')+'<span><strong>'+esc(label(d))+'</strong><small>'+meta(d)+'</small></span>'+iconSvg('right')+'</button>').join('')+'</div></section>':'')+'</section>';
 if(last)showExtract(last.id,q('extract'));
 }
 // The end of the text, read after the card is up. A read that fails leaves the card as it is.
 async function showExtract(id,el){
  try{
   const {note}=await call('get',{id}),text=viEmphasis.plain(String(note.body).slice(-2000)).replace(/\s+/g,' ').trim();
   if(el.isConnected&&text){el.textContent=[...text].slice(-300).join('').trim();el.hidden=false}
  }catch{}
 }
 function browse(){
 const p=project(here),names={projects:'Projects',resources:'World & Files',archive:'Archive',trash:'Trash',notes:'Quick Notes',folder:node(here)?.name};
 const choices=screen==='projects'?formats:screen==='archive'?['Archived','Paused']:screen==='resources'?resources:types;
 const roots=projectNodes().filter(n=>!n.meta.paused);
 const collections=[...new Set(roots.map(n=>n.meta.collection).filter(Boolean))].sort();
 const scopes=screen==='projects'?collections:screen==='resources'?roots.map(n=>[n.id,n.name]):[];
 let actions=screen==='projects'?btn('project','New project','','main')+btn('universe','New folder'):screen==='notes'?btn('new','New note','','main')+btn('noteFolder','New folder'):screen==='folder'?btn('new','New document','','main')+btn('add','New folder'):screen==='resources'?btn('import','Import files','','main'):'';
 
 const inUniverse=screen==='folder'&&isUniverse(node(here)),inNoteFolder=screen==='folder'&&isNoteFolder(node(here));
 if(screen==='folder'&&p&&!inUniverse&&!inNoteFolder){
  actions=btn('new','Add to project','','main')+
   (inNotesAndDocuments(here)||['notes','sources'].includes(node(here)?.name.toLowerCase())?btn('import','Import files'):'')+btn('manage','Organize')+btn('order','Reorder');
 }
 if(screen==='resources')actions+=btn('fileBatch','Organize selected');
 if(screen==='trash'&&(binFolders.length||docs.some(d=>d.deleted)))actions+=btn('emptyTrash','Empty Trash','','danger');
 if(inUniverse)actions=btn('project','New project','','main')+btn('manage','Organize')+btn('removeUniverse','Delete folder',here,'danger');
 else if(inNoteFolder)actions=btn('new','New note','','main')+btn('manage','Organize')+btn('removeNoteFolder','Delete folder',here,'danger');
 else if(screen==='folder'&&node(here))actions+=btn('removeFolder','Move to Trash',here,'danger');
 if(screen==='folder'&&p&&here===p.id&&manuscriptRoots[p.kind]){
  const label=['Play','Screenplay'].includes(p.kind)?'Export script':'Export manuscript';
  actions+='<span class="writer-export" title="'+label+'">'+iconSvg('export')+'<select id="wbookexport" aria-label="'+label+'"><option value="" disabled selected>'+label+'</option>'+
   [['docx','Word (.docx)'],['pdf','PDF'],['odt','OpenDocument (.odt)'],['html','HTML'],['md','.md'],['txt','.txt']].map(([v,t])=>'<option value="'+v+'">'+t+'</option>').join('')+'</select></span>';
 }
 if(screen==='folder'&&p&&here===p.id&&!inUniverse&&!inNoteFolder)actions+=btn('checkProject','Check project',p.id,'writer-ai','storyCheck');
 let info='';
 if(p&&!inUniverse&&!inNoteFolder){
  const all=docs.filter(d=>project(d.node)?.id===p.id&&visible(d)),total=all.filter(d=>!resources.includes(d.type)).reduce((a,d)=>a+d.words,0);
  info='<p class="dim">'+esc(p.kind)+' · '+total.toLocaleString()+' words'+(p.kind==='Short story'?' · Target 3,000–7,000 words':'')+'</p>';
 }
 book.innerHTML=crumb()+'<section class="shelf"><header class="writer-list-head"><h1'+colorAttributes(screen==='folder'?node(here)?.color:'')+'>'+esc(names[screen])+'</h1>'+(screen==='folder'?colorButton(node(here)):'')+actions+'</header>'+info+'<header class="filters"><input id="wfind" aria-label="Search" placeholder="Find by title, folder or text…" maxlength="200"><select id="wfilter" aria-label="Filter">'+options([['','All '+(screen==='projects'?'formats':'types')],...choices])+'</select>'+(scopes.length?'<select id="wscope" aria-label="Scope">'+options([['',screen==='projects'?'All collections':'All projects'],...scopes])+'</select>':'')+'</header><div id="wrows"></div></section>';
 if(screen==='folder')q('filter')?.remove();
 if(q('bookexport'))q('bookexport').onchange=e=>{const format=e.target.value;e.target.value='';run(()=>exportManuscript(format))};
 if(screen==='resources'){
  q('filter').innerHTML=options([['','All file types'],['pdf','PDF'],['image','Images'],['document','Documents'],['text','Text']]);
  q('filter').closest('header').insertAdjacentHTML('beforeend','<select id="wlibraryMode" aria-label="File collection">'+options([['','All files'],['favorite','Favorites'],['recent','Recent']])+'</select>');
  q('libraryMode').onchange=rows;
 }
 q('find').oninput=e=>{
  term=e.target.value.trim();hits.clear();rows();
  const ticket=++searchId;
  if(term)setTimeout(async()=>{if(ticket!==searchId||!root.isConnected)return;
   try{const r=await call('find',{query:term});if(ticket===searchId&&q('rows')){hits=new Set(r.ids);rows()}}catch(e){if(ticket===searchId)message(e)}
  },260)
 };if(q('filter'))q('filter').onchange=e=>{filter=e.target.value;rows()};if(q('scope'))q('scope').onchange=e=>{scope=e.target.value;rows()};rows()
 }
 function projectContents(id){
  const folders=ordered(nodes.filter(n=>n.parent===id&&!(id===here&&/^outline$/i.test(n.name))),true);
  const documents=ordered(docs.filter(d=>d.node===id&&visible(d)));
  const outline=documents.find(d=>d.outline);
  let html=id===here?(outline?docRow(outline):row('outline','Outline','Project outline',id)):'';
  for(const folder of folders){
   html+='<details class="writer-project-folder" open><summary data-project-folder="'+esc(folder.id)+'"'+colorAttributes(folder.color)+'>'+esc(folder.name)+colorButton(folder)+'</summary>'+
    projectContents(folder.id)+'</details>';
  }
  return html+documents.filter(d=>d!==outline||id!==here).map(docRow).join('');
 }
 function projectRow(p){
  const all=docs.filter(d=>project(d.node)?.id===p.id&&visible(d)),at=changed(p.id);
  const date=at?new Date(at/1e6):null;
  return row('folder',p.name,[p.meta.collection,p.kind,all.length+' documents'].filter(Boolean).join(' · '),p.id,
   [['words',wordCount(all.filter(d=>!resources.includes(d.type)).reduce((a,d)=>a+d.words,0))],
    ['date',date?date.toLocaleDateString('en-US',{month:'short',day:'numeric',...(date.getFullYear()===new Date().getFullYear()?{}:{year:'numeric'})}):'']])
 }
 function rows(){
 const currentProject=project(here);
 if(screen==='folder'&&isUniverse(currentProject)){
  q('rows').innerHTML=ordered(projectNodes().filter(n=>universeOf(n)?.id===here&&!n.meta.paused&&match(n.name)),true).map(projectRow).join('')||empty;
  markReorderRows(q('rows'),'.witem');
  return;
 }
 const noteFolder=screen==='folder'&&isNoteFolder(currentProject);
 if(screen==='folder'&&!noteFolder&&here===currentProject?.id&&!term&&!filter){
  q('rows').innerHTML=projectContents(here);
  markReorderRows(q('rows'),'.witem, [data-project-folder]');
  return;
 }
 let html='';
 if(screen==='trash')for(const x of binFolders.filter(x=>match(x.name)&&!filter)){
 html+='<div class="trashline"><div><b>'+esc(x.name)+'</b><small>'+esc(x.kind)+' · '+x.folders+' folders · '+x.documents+' documents</small></div>'+btn('restoreFolder','Restore',x.id)+btn('eraseFolder','Delete forever',x.id,'danger')+'</div>'
 }
 if(screen==='archive'){
  for(const p of ordered(projectNodes().filter(n=>n.meta.paused&&match(n.name)),true))if(!filter||filter==='Paused')html+=row('unpause',p.name,'Paused · Restore project',p.id);
 }
 if(screen==='projects'){
  const folders=!filter&&!scope?universes().filter(u=>match(u.name)):[];
  if(folders.length)html+='<h2>Folders</h2>';
  for(const u of folders)html+=row('folder',u.name,'Folder · '+projectNodes().filter(n=>universeOf(n)===u&&!n.meta.paused).length+' projects',u.id);
  let lastKind;
  // A search also finds projects that live inside a folder.
  for(const p of ordered(projectNodes().filter(n=>match(n.name+' '+(n.meta.collection||''))&&(term||!universeOf(n))),true).sort((a,b)=>formats.indexOf(a.kind)-formats.indexOf(b.kind))){
   if(p.meta.paused||filter&&filter!==p.kind||scope&&p.meta.collection!==scope)continue;
   if(lastKind!==p.kind){html+='<h2>'+esc(projectCategories[p.kind]||p.kind)+'</h2>';lastKind=p.kind}
   html+=projectRow(p)
  }
 }
 if(screen==='notes'&&!filter)for(const f of noteFolders().filter(f=>match(f.name)))html+=row('folder',f.name,'Folder · '+docs.filter(d=>d.node===f.id&&visible(d)).length+(docs.filter(d=>d.node===f.id&&visible(d)).length===1?' note':' notes'),f.id);
 if(screen==='folder'&&!noteFolder&&!filter){
  if(here===currentProject?.id&&!docs.some(d=>d.node===here&&d.outline))html+=row('outline','Outline','Project outline',here);
  html+='<h2>Folders</h2>';
  for(const n of ordered(nodes.filter(n=>n.parent===here&&match(n.name)&&!(n.parent===project(n.id)?.id&&/^outline$/i.test(n.name))),true)){
   const inside=docs.filter(d=>visible(d)&&path(d.node).some(f=>f.id===n.id));
   const words=inside.reduce((a,d)=>a+d.words,0),goal=inside.reduce((a,d)=>a+d.goal,0);
   html+=row('folder','▸ '+n.name,inside.length+' documents · '+words+' words'+(goal?' · '+Math.round(100*words/goal)+'% of goal':''),n.id)
  }
 }
 const collection=screen==='resources'?q('libraryMode')?.value:'';
 const listing=ordered(docs);
 if(collection==='recent')listing.sort((a,b)=>(library[b.id]?.recent||0)-(library[a.id]?.recent||0));
 for(const d of listing){
  if(!match(label(d)+' '+where(d.node)+' '+(library[d.id]?.tags||[]).join(' '))&&!hits.has(d.id))continue;
  if(screen==='trash'){
   if(d.deleted&&(!filter||d.type===filter))html+='<div class="trashline"><div><b>'+esc(label(d))+'</b><small>'+esc(d.type+' · '+where(d.node))+'</small></div>'+btn('recover','Restore',d.id)+btn('purge','Delete forever',d.id,'danger')+'</div>';
   continue
  }
  if(d.deleted)continue;
  if(screen==='archive'){
   if(project(d.node)?.meta.paused||d.status==='Active'||filter&&d.status!==filter)continue;
   html+='<div class="trashline"><div><b>'+esc(label(d))+'</b><small>'+esc(d.type+' · '+where(d.node))+'</small></div>'+btn('edit','Open',d.id)+btn('activate','Restore',d.id)+'</div>';
   continue
  }
  else{
   if(!visible(d)||screen!=='resources'&&filter&&filter!==d.type)continue;
   if(screen==='projects'||screen==='notes'&&(d.node&&!(term&&inQuickNotes(d))||d.imported||d.attachment))continue;
   if(screen==='resources'){
    const ext=(d.attachment||d.title||'').split('.').pop().toLowerCase();
    const type=ext==='pdf'?'pdf':/^(png|jpe?g|gif|webp)$/.test(ext)?'image':/^(txt|md)$/.test(ext)?'text':'document';
    if(!isImported(d)||filter&&filter!==type||collection==='favorite'&&!library[d.id]?.favorite||
      collection==='recent'&&!library[d.id]?.recent)continue;
    if(scope&&project(d.node)?.id!==scope&&!fileProjects.some(link=>link.file===d.id&&link.project===scope)&&!fileLinks.some(link=>link.file===d.id&&docs.some(owner=>owner.id===link.owner&&visible(owner)&&project(owner.node)?.id===scope)))continue;
   }
   if(screen==='folder'&&d.node!==here)continue;
  }
  if(screen==='resources'){
   html+='<div style="display:flex;align-items:center;gap:8px"><input type="checkbox" data-file-pick="'+esc(d.id)+'" aria-label="Select '+esc(label(d))+'" '+(selectedFiles.has(d.id)?'checked':'')+'><div style="flex:1;min-width:0">'+docRow(d)+'</div></div>';
  }else html+=docRow(d)
 }
 q('rows').innerHTML=html||(term||filter||scope?'<p class="dim writer-empty">No matching items.</p>':empty); 
 if(screen==='resources')q('rows').onchange=e=>{
  const id=e.target.dataset.filePick;
  if(id){if(e.target.checked)selectedFiles.add(id);else selectedFiles.delete(id)}
 };
 markReorderRows(q('rows'),'.witem');
 }
 // What a row stands for when it is dragged; folders that only group things stay put.
 function dragKind(id){
  const n=node(id);
  if(!n)return docs.some(d=>d.id===id&&!d.outline)?'doc':'';
  return isUniverse(n)||isNoteFolder(n)?'':n.parent?'folder':'project';
 }
 function markReorderRows(container,selector){
  for(const row of container.querySelectorAll(selector)){
   const action=row.querySelector('[data-wact="folder"],[data-wact="edit"]');
   const headingId=row.dataset.projectFolder;
   if(!action&&!headingId)continue;
   const id=headingId||action.dataset.wid;
   if(!dragKind(id))continue;
   const folder=!!headingId||action.dataset.wact==='folder';
   const parent=folder?node(id)?.parent:docs.find(doc=>doc.id===id)?.node;
   row.draggable=true;
   row.dataset.dragId=id;
   row.style.cursor='grab';
   const quickNote=!folder&&(screen==='notes'&&!parent||isNoteFolder(node(parent)));
   if(!quickNote&&(!parent||!path(parent).some(n=>/^(manuscripts?|script|acts|characters)$/i.test(n.name))))continue;
   row.dataset.dragParent=parent||'';
   row.dataset.dragGroup=folder?'folders':'documents';
  }
 }
 // The call that drops an item into the folder or section under the pointer, if that is allowed.
 function moveCall(id,action,target){
  const kind=dragKind(id),to=node(target),n=node(id),doc=docs.find(d=>d.id===id);
  if(kind==='project'){
   if(action==='projects')return universeOf(n)?['projectMeta',{node:id,universe:''}]:null;
   return action==='folder'&&isUniverse(to)&&universeOf(n)!==to?['projectMeta',{node:id,universe:target}]:null;
  }
  if(kind==='folder')return action==='folder'&&to&&!isUniverse(to)&&!isNoteFolder(to)&&target!==n.parent&&!path(target).some(x=>x.id===id)?['relocate',{id,node:target}]:null;
  if(kind!=='doc')return null;
  if(action==='notes')return doc.node?['move',{id,rev:doc.rev,node:''}]:null;
  return action==='folder'&&to&&!isUniverse(to)&&target!==doc.node&&!project(target).meta.paused?['move',{id,rev:doc.rev,node:target}]:null;
 }
 function form(heading,inner,ok,fn,permanent,permanentInner=inner){
 const removal=/^Delete forever/.test(ok)?'deleteForever':/^(Move to Trash|Delete)/.test(ok)?'clear':'';
 dialog.innerHTML='<form><header><h2>'+esc(heading)+'</h2></header>'+inner+'<small id="werror" role="alert"></small><footer>'+btn('cancel','Cancel')+(permanent?btn('deleteChoice','Delete forever','','danger'):'')+'<button class="'+(removal?'danger':'main')+' action-icon" type="submit" title="'+esc(ok)+'" aria-label="'+esc(ok)+'">'+iconSvg(removal||'check')+'</button></footer></form>';
 dialog.querySelector('form').onsubmit=e=>{e.preventDefault();run(async()=>{if(!await save()){q('error').textContent='Save failed. Close this window and export your text.';return}const next=await fn();dialog.close();if(next)await go(...next)})};
 if(permanent)dialog.querySelector('[data-wact="deleteChoice"]').onclick=()=>{
  dialog.close();
  form('Delete forever?',permanentInner+'<p>This cannot be undone.</p>','Delete forever',permanent);
 };
 dialog.showModal();
 }
 const nameBox=(v='')=>'<label>Name<input id="wname" required maxlength="80" value="'+esc(v)+'" autofocus></label>';
 const coll=(v='')=>'<label>Collection / subfolder<input id="wcollection" maxlength="240" value="'+esc(v)+'" list="wpaths" placeholder="Winter cycle / Volume 1"></label><datalist id="wpaths">'+options([...new Set(nodes.map(n=>n.meta.collection).filter(Boolean))])+'</datalist>';
 function wizard(){
 form('New project',nameBox()+'<label>Format<select id="wkind">'+options(formats)+'</select></label>'+universeField(isUniverse(node(here))?here:'')+coll()+'<label>Starting structure<select id="wstarter"><option value="yes">Guided</option><option value="no">Resource folders only</option></select></label><label id="wgroupBox">Organize by<select id="wgroup">'+options(['Chapters','Parts','Acts'])+'</select></label><p id="wpreview"></p>','Create project',async()=>{
 const r=await call('project',{guided:true,name:q('name').value,collection:q('collection').value,kind:q('kind').value,group:q('group').value,starter:q('starter').value==='yes',universe:q('universe')?.value||''});return ['folder',r.node]});
 const preview=()=>{const k=q('kind').value,starter=q('starter').value==='yes';q('groupBox').hidden=k!=='Novel'||!starter;
 q('preview').textContent=(starter?({Novel:'Manuscript · '+q('group').value+' · Outline','Short story':'Draft · Version 1 · Revision · Intentions',Play:'Acts · Act 1 · Outline',Screenplay:'Script · Acts · Act 1 · Visual notes',Blank:''})[k]:'')+'\nCharacters · Locations · World & Lore · Notes & Documents'};
 for(const id of ['kind','group','starter'])q(id).onchange=preview;preview()
 }
 const destinations=(exclude='',quick=false)=>options([...(quick?[['','Quick Notes']]:[]),...nodes.filter(n=>!isUniverse(n)&&(quick||!isNoteFolder(n))&&!project(n.id)?.meta.paused&&(!exclude||!path(n.id).some(x=>x.id===exclude))).map(n=>[n.id,where(n.id)]).sort((a,b)=>a[1].localeCompare(b[1]))],here);
 function reorderDialog(){
  const groups=[['folders',ordered(nodes.filter(n=>(n.parent||'')===here),true)]];
  if(here)groups.push(['documents',ordered(docs.filter(d=>d.node===here&&!d.deleted))]);
  const lists=Object.fromEntries(groups.map(([k,x])=>[k,x.map(y=>y.id)]));
  const names=new Map([...nodes.map(n=>[n.id,n.name]),...docs.map(d=>[d.id,label(d)])]);
  form('Reorder folder contents','<div id="worderlist"></div>','Save order',async()=>{
   for(const [group,ids] of Object.entries(lists))await call('reorder',{node:here,group,ids});
   return here?['folder',here]:['projects']
  });
  const host=q('orderlist');
  function draw(){
   host.innerHTML=Object.entries(lists).map(([group,ids])=>'<h3>'+group+'</h3>'+ids.map((id,i)=>'<div class="order-row"><span>'+esc(names.get(id))+'</span><button type="button" data-ord="'+group+':'+i+':-1" '+(!i?'disabled':'')+' class="action-icon" title="Move up" aria-label="Move up">'+iconSvg('up')+'</button><button type="button" data-ord="'+group+':'+i+':1" '+(i===ids.length-1?'disabled':'')+' class="action-icon" title="Move down" aria-label="Move down">'+iconSvg('down')+'</button></div>').join('')).join('')
  }
  host.onclick=e=>{const b=e.target.closest('[data-ord]');if(!b)return;const [g,i,delta]=b.dataset.ord.split(':');const a=lists[g],j=+i+(+delta);if(j<0||j>=a.length)return;[a[+i],a[j]]=[a[j],a[+i]];draw()};draw()
 }
 function importDialog(){
  const external=screen==='resources';
  const targets=nodes.filter(n=>n.parent&&['notes & documents','notes','sources'].includes(n.name.toLowerCase()));
  form('Import files',(external?'<label>Destination<select id="wimportdest">'+options([['','World & Files'],...targets.map(n=>[n.id,where(n.id)])],scope?targets.find(n=>n.parent===scope&&n.name.toLowerCase()==='notes & documents')?.id:'')+'</select></label>':'')+'<label>Files<input id="wimport" type="file" multiple accept=".txt,.md,.png,.jpg,.jpeg,.webp,.gif,.pdf,.doc,.docx,.odt"></label><small>UTF-8 text, Markdown, images, PDF, Word (DOC or DOCX) or ODT. Up to 8 MB per file.</small>','Import',async()=>{
   const files=[...q('import').files];if(!files.length)throw Error('Choose a file.');
   if(files.some(f=>f.size>8*1024*1024||! /\.(txt|md|png|jpe?g|webp|gif|pdf|docx?|odt)$/i.test(f.name)))throw Error('Check file formats and sizes.');
   let done=0;
   try{for(const f of files){
    const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=reject;reader.readAsDataURL(f)});
    await call('importFile',{node:external?q('importdest').value:here,name:f.name,mime:f.type,data,checkDuplicate:true}).then(async result=>{
     if(result.duplicate&&await confirmAction('File already in World & Files','Import a separate copy of '+f.name+'?')){
      await call('importFile',{node:external?q('importdest').value:here,name:f.name,mime:f.type,data});
     }
    });done++;q('error').textContent=done+' / '+files.length+' imported';
   }}catch(e){await refresh();throw Error(done+' imported. '+e.message+' Remove completed files from your selection before retrying.')}
   return external?['resources']:['folder',here]
  })
 }
 async function assetBlob(id){
  const r=await call('asset',{id});const bytes=Uint8Array.from(atob(r.data),c=>c.charCodeAt(0));
  return {blob:new Blob([bytes],{type:r.mime}),name:r.name,mime:r.mime}
 }
 async function openAsset(id){
  try{
   const r=await assetBlob(id),url=URL.createObjectURL(r.blob);
   if(r.mime.startsWith('image/')){
    side('Attachment','<img class="asset-preview" alt="Imported image"><button type="button" id="wdownload" class="action-icon" title="Download original" aria-label="Download original">'+iconSvg('import')+'</button>');
    q('side').querySelector('img').src=url;
    q('download').onclick=()=>downloadAsset(url,r.name);
    const observer=new MutationObserver(()=>{if(!q('side')?.contains(observer.host)){URL.revokeObjectURL(url);observer.disconnect()}});
    observer.host=q('side').querySelector('img');observer.observe(q('side'),{childList:true});
   }else{downloadAsset(url,r.name);setTimeout(()=>URL.revokeObjectURL(url),5000)}
  }catch(e){message(e)}
 }
 function downloadAsset(url,name){const a=document.createElement('a');a.href=url;a.download=name;a.click()}
 function organize(){
 const n=node(here);
 if(isUniverse(n)||isNoteFolder(n))return form('Organize folder',nameBox(n.name),'Save',async()=>{
  if(n.name!==q('name').value)await call('rename',{node:here,name:q('name').value});
  return ['folder',here]});
 if(n.parent){
 form('Organize folder',nameBox(n.name)+'<label>Move to<select id="wdest">'+destinations(here)+'</select></label><small>Moves the entire folder, including its documents and files.</small>','Save',async()=>{
 const dest=q('dest').value;
 if(n.name!==q('name').value&&dest!==n.parent)throw Error('Rename and move in separate steps.');
 if(n.name!==q('name').value)await call('rename',{node:here,name:q('name').value});
 if(dest!==n.parent)await call('relocate',{id:here,node:dest});
 return ['folder',here]});q('dest').value=n.parent
 }else form('Organize project',nameBox(n.name)+universeField(universeOf(n)?.id||'')+coll(n.meta.collection)+'<label><input id="wpause" type="checkbox"> Pause and move to Archives</label>','Save',async()=>{
 if(n.name!==q('name').value)await call('rename',{node:here,name:q('name').value});
 const paused=q('pause').checked;await call('projectMeta',{node:here,paused,collection:q('collection').value,...(q('universe')?{universe:q('universe').value}:{})});return paused?['archive']:['folder',here]})
 }
 function transfer(){
 form('Move, copy or convert','<label>Action<select id="wmethod">'+options(['Move','Copy'])+'</select></label><label>Destination<select id="wdest">'+destinations('',true)+'</select></label><label>Save as<select id="wtype">'+options(types,active.meta.type||'Text')+'</select></label><small>Move keeps revisions. Copy starts a separate history. Structured fields are retained.</small>','Confirm',async()=>{
 const r=await call(q('method').value.toLowerCase(),{id:active.note.id,rev:active.note.rev,node:q('dest').value,meta:{...active.meta,type:q('type').value,status:'Active'}});return ['edit',r.id]});
 q('dest').onchange=()=>{const cat=category(q('dest').value);if(cat)q('type').value=cat}
 }
 async function projectFolder(parent,name){
  const existing=nodes.find(folder=>folder.parent===parent&&folder.name.toLowerCase()===name.toLowerCase());
  return existing?.id||(await call('folder',{node:parent,name})).node;
 }
 function addToProject(){
  const current=project(here),names=path(here).map(n=>n.name.toLowerCase());
  if(!current)return;
  const play=current.kind==='Play',screenplay=current.kind==='Screenplay';
  const destinations={Text:'Notes & Documents',Character:'Characters',Location:'Locations',Lore:'World & Lore'};
  const choices=[];
  const hasActs=play||screenplay;
  if(hasActs)choices.push(['Act','Act']);
  if(current.kind==='Novel')choices.push(['Chapter','Chapter']);
  choices.push(['Scene','Scene'],['Character','Character'],['Location','Location'],
   ['Lore','Lore'],['Text','Note'],['Folder','Folder']);
  const manuscript=nodes.find(n=>n.parent===current.id&&/^manuscripts?$/i.test(n.name));
  const script=screenplay?nodes.find(n=>n.parent===current.id&&n.name.toLowerCase()==='script'):null;
  const actsParent=screenplay?script?.id:current.id;
  const sections=hasActs?nodes.find(n=>n.parent===actsParent&&n.name.toLowerCase()==='acts'):manuscript;
  const ensureActs=async()=>projectFolder(screenplay?await projectFolder(current.id,'Script'):current.id,'Acts');
  const sceneFolders=sections?ordered(nodes.filter(n=>n.parent===sections.id),true):[];
  const currentSection=path(here).find(n=>sceneFolders.some(folder=>folder.id===n.id));
  const preferred=names.includes('characters')?'Character':names.includes('locations')?'Location':
   names.includes('world & lore')?'Lore':names.some(n=>/^(manuscripts?|script|acts)$/.test(n))?'Scene':'Text';
  form('Add to '+current.name,'<label>Type<select id="wtype">'+options(choices,preferred)+'</select></label>'+
   nameBox()+'<label id="wsceneChoice" hidden>'+ (hasActs?'Act':'Section')+
   '<select id="wsceneDest">'+options([['',hasActs?'Act 1':'Manuscript'],...sceneFolders.map(n=>[n.id,n.name])],currentSection?.id||'')+
   '</select></label><small id="waddDestination"></small>','Create',async()=>{
   const type=q('type').value,title=q('name').value.trim();
   if(['Act','Chapter','Folder'].includes(type)){
    if(!title)throw Error('Enter a name.');
    const parent=type==='Folder'?here:type==='Act'?await ensureActs():
     manuscript?.id||await projectFolder(current.id,'Manuscript');
    return ['folder',(await call('folder',{node:parent,name:title})).node];
   }
   let destination;
   if(type!=='Scene')destination=await projectFolder(current.id,destinations[type]);
   else if(q('sceneDest').value)destination=q('sceneDest').value;
   else if(hasActs)destination=await projectFolder(await ensureActs(),'Act 1');
   else destination=manuscript?.id||await projectFolder(current.id,'Manuscript');
   const created=await call('new',{node:destination,title,meta:{type}});
   return ['edit',created.note.id];
  });
  const updateDestination=()=>{
   const type=q('type').value;
   q('sceneChoice').hidden=type!=='Scene'||(!hasActs&&!sceneFolders.length);
   q('name').required=['Act','Chapter','Folder'].includes(type);
   q('addDestination').textContent=destinations[type]||({Act:screenplay?'Script / Acts':'Acts',Chapter:'Manuscript',Folder:where(here),
    Scene:(screenplay?'Script / Acts / ':'')+(q('sceneDest').selectedOptions[0]?.text||(hasActs?'Act 1':'Manuscript'))})[type];
  };
  q('type').onchange=q('sceneDest').onchange=updateDestination;
  updateDestination();
 }
 function newDoc(file=false){
 const names=path(here).map(n=>n.name.toLowerCase());
 const type=names.includes('characters')?'Character':names.includes('locations')?'Location':names.includes('world & lore')?'Lore':names.some(n=>/^(manuscripts?|script|acts)$/.test(n))?'Scene':'Text';
 const world=type==='Lore'&&!file;
 form(world?'Add to World & Lore':'New '+type,nameBox()+(world?'<label>Type<select id="wtype">'+options([['Lore','Lore'],['Reference','Note']])+'</select></label>':'')+
 '<label>Word goal (optional)<input type="number" id="wgoal" min="0" max="10000000"></label>','Create',async()=>{
 const selected=world?q('type').value:type;
 const destination=['Text','Reference'].includes(selected)&&project(here)?await projectFolder(project(here).id,'Notes & Documents'):here;
 const r=await call('new',{node:destination,title:q('name').value,meta:{type:selected,goal:Number(q('goal').value)}});return ['edit',r.note.id]});
 q('name').maxLength=160;
 }
 function graphemes(t){let n=0;for(const x of new Intl.Segmenter(undefined,{granularity:'grapheme'}).segment(t))n++;return n}
 function inNotesAndDocuments(id){
  return path(id).slice(1).some(folder=>folder.name.toLowerCase()==='notes & documents');
 }
 function counts(){
 if(inNotesAndDocuments(here)&&(active.meta.type||'Text')==='Text')return;
 const b=q('b'),t=b.value,sel=t.slice(b.selectionStart,b.selectionEnd);
 const words=countWords(t),goal=active.meta.goal;
 const chars=x=>{const read=viEmphasis.plain(x);return graphemes(q('spaces').checked?read:read.replace(/\s/gu,''))};
 q('c').textContent=(active.meta.type==='Character'?'Notes · ':'')+words.toLocaleString()+(goal?' / '+goal:'')+' words · '+chars(t).toLocaleString()+' characters · '+Math.ceil(words/220)+' min'+(dailyGoal()?' · '+writtenToday()+' / '+dailyGoal()+' today':'')+(sel?'    /    Selected · '+countWords(sel)+' words · '+chars(sel)+' characters':'')
 }
 function versions(){
  const history=q('historyButton');
  const count=active.versions.length;
  history.title='History'+(count?' · '+count+(count===1?' version':' versions'):'');
  history.setAttribute('aria-label',history.title);
 }
 async function versionHistory(){
  const documentId=active?.note.id;if(!documentId)return;
  side('Version history','<small>Loading history…</small>');
  const ticket=drawerId;
  try{
   const {revisions}=await call('history',{id:documentId});
   if(ticket!==drawerId||active?.note.id!==documentId)return;
   const panel=q('side');
   const list=document.createElement('div'),preview=document.createElement('section');
   list.style.cssText='display:grid;gap:6px;max-height:34vh;overflow:auto';
   preview.style.cssText='display:grid;gap:8px;min-height:0';
   panel.querySelector('small')?.remove();
   panel.append(list,preview);
   if(!revisions.length){list.textContent='No saved versions yet.';return}
   const selected=new Set();
   const toolbar=document.createElement('div'),selectAll=document.createElement('input');
   const allLabel=document.createElement('label'),remove=document.createElement('button');
   toolbar.style.cssText='display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap';
   selectAll.type='checkbox';selectAll.setAttribute('aria-label','Select all versions');
   allLabel.append(selectAll,document.createTextNode(' Select all versions'));
   remove.type='button';remove.className='danger';
   toolbar.append(allLabel,remove);panel.insertBefore(toolbar,list);
   function updateSelection(){
    selectAll.checked=selected.size===revisions.length;
    selectAll.indeterminate=selected.size>0&&!selectAll.checked;
    remove.disabled=!selected.size;iconButtonLabel(remove,'deleteForever','Delete selected'+(selected.size?' · '+selected.size:''));
   }
   selectAll.onchange=()=>{
    selected.clear();
    if(selectAll.checked)for(const version of revisions)selected.add(version.rev);
    draw();
   };
   remove.onclick=()=>{
    const targets=[...selected];if(!targets.length)return;
    form('Delete '+targets.length+' saved '+(targets.length===1?'version':'versions')+'?',
     '<p>This permanently deletes the selected versions. The current document stays available.</p>',
     'Delete forever',async()=>{
      const result=await call('deleteRevision',{id:documentId,targets,confirm:true});
      if(active?.note.id===documentId){
       active.versions=result.versions;versions();await versionHistory();
      }
     });
   };
   const date=new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'});
   let chosen=0,all=false,previewRequest=0;
   async function show(version){
    chosen=version.rev;draw();
    const request=++previewRequest;
    preview.textContent='Loading preview…';
    try{
     const snapshot=await call('revision',{id:documentId,target:version.rev});
     if(request!==previewRequest||ticket!==drawerId||!preview.isConnected)return;
     preview.innerHTML='<h2>Version '+version.rev+' · Preview</h2><strong>'+esc(snapshot.title||'Untitled')+
      '</strong><pre style="white-space:pre-wrap;overflow-wrap:anywhere;max-height:28vh;overflow:auto;margin:0">'+esc(snapshot.body||'')+
      '</pre>'+btn('restore','Restore this version',String(version.rev))+btn('deleteRevision','Delete version',String(version.rev),'danger');
    }catch(error){if(request===previewRequest&&preview.isConnected)preview.textContent=error.message}
   }
   function draw(){
    list.replaceChildren();updateSelection();
    for(const version of (all?revisions:revisions.slice(0,5))){
     const item=document.createElement('button');item.type='button';
     item.style.cssText='display:grid;text-align:left;gap:3px;white-space:normal;overflow-wrap:anywhere';
     item.setAttribute('aria-pressed',String(chosen===version.rev));
     const when=version.time?date.format(new Date(version.time)):'';
     item.innerHTML='<strong>Version '+version.rev+'</strong>'+
      (when?'<small>'+esc(when)+'</small>':'')+'<small>'+esc(version.excerpt.trim()||version.title||'Empty document')+'</small>';
     const row=document.createElement('div'),check=document.createElement('input');
     row.style.cssText='display:grid;grid-template-columns:auto minmax(0,1fr);align-items:center;gap:8px';
     check.type='checkbox';check.checked=selected.has(version.rev);
     check.setAttribute('aria-label','Select version '+version.rev);
     check.onchange=()=>{if(check.checked)selected.add(version.rev);else selected.delete(version.rev);updateSelection()};
     item.onclick=()=>show(version);row.append(check,item);list.append(row);
    }
    if(revisions.length>5){
     const more=document.createElement('button');more.type='button';
     iconButtonLabel(more,all?'up':'down',all?'Show recent versions':'Show '+(revisions.length-5)+' older versions');
     more.onclick=()=>{all=!all;draw()};list.append(more);
    }
   }
   draw();preview.textContent='Choose a version to preview it.';
  }catch(error){if(ticket===drawerId)q('side').querySelector('small').textContent=error.message}
 }
 // The daily goal is off until a number is chosen. It stays in this browser.
 const dailyGoal=()=>Math.max(0,Math.floor(Number(localStorage.getItem('vi.writer.dailyGoal'))||0));
 const today=()=>new Date().toLocaleDateString('en-CA');
 function writtenToday(){try{const s=JSON.parse(localStorage.getItem('vi.writer.today'));if(s.date===today())return s.words}catch{}return 0}
 let lastWords=0;
 function trackDaily(){
  const b=q('b');if(!b)return;
  const words=countWords(b.value),added=words-lastWords;lastWords=words;
  if(added&&dailyGoal())localStorage.setItem('vi.writer.today',JSON.stringify({date:today(),words:Math.max(0,writtenToday()+added)}));
 }
 function dailyGoalForm(){
  form('Daily word goal','<label>Words per day<input type="number" id="wdaily" min="0" max="100000" value="'+(dailyGoal()||'')+'"></label><small>Leave empty to turn it off. Counts words added minus words removed, in Writer.</small>','Save',async()=>{
   const goal=Math.min(100000,Math.max(0,Math.floor(Number(q('daily').value)||0)));
   if(goal)localStorage.setItem('vi.writer.dailyGoal',goal);else localStorage.removeItem('vi.writer.dailyGoal');
   counts();
  });
 }
 function dirty(){trackDaily();pending=true;editId++;q('s').dataset.state='pending';q('s').textContent='Unsaved';clearTimeout(timer);timer=setTimeout(save,750);if(q('y'))q('y').disabled=true}
 async function save(checkpoint=false){
 clearTimeout(timer);
 if(saveJob){
  if(!checkpoint)return saveJob;
  if(!await saveJob)return false;
  return save(true);
 }
 if(!pending&&!checkpoint)return true;
 saveJob=(async()=>{try{while(pending||checkpoint){
 const rev=editId;q('s').dataset.state='pending';q('s').textContent='Saving…';
 const r=await call('save',{id:active.note.id,rev:active.note.rev,title:q('t').value,body:q('b').value,meta:active.meta,checkpoint:checkpoint===true});
 checkpoint=false;
 active.note=r.note;active.versions=r.versions;versions();reindex(r);window.noteChanged?.(r);
 pending=rev!==editId;if(!pending){q('s').dataset.state='saved';q('s').textContent='Saved · v'+active.note.rev}
 }return true}catch(e){q('s').dataset.state='error';q('s').textContent=e.message;message(e);return false}finally{saveJob=null}})();return saveJob
 }
 // Resolve wikilinks against the current catalog. Duplicate titles can be pinned to an ID.
 const norm=s=>String(s||'').trim().normalize('NFC').toLowerCase();
 const fold=s=>norm(s).normalize('NFD').replace(/\p{M}/gu,'');
 const usable=d=>!d.deleted&&d.title?.trim()&&!/[\[\]\r\n]/.test(d.title);
 function graph(){
  const titles=new Map(),ids=new Map(),incoming=new Map();
  for(const d of docs.filter(usable)){
   const k=norm(d.title);
   if(!titles.has(k))titles.set(k,[]);
   titles.get(k).push(d);ids.set(d.id,d)
  }
  function resolve(name,from){
   const key=norm(name),pin=key.match(/#([a-f0-9]{32})$/);
   if(pin&&ids.has(pin[1]))return ids.get(pin[1]);
   const list=titles.get(key)||[];
   if(list.length===1)return list[0];
   const local=list.filter(d=>project(d.node)?.id===project(from?.node)?.id);
   if(local.length===1)return local[0]
  }
  for(const d of docs)if(!d.deleted)for(const name of d.links||[]){
   const target=resolve(name,d);if(!target||target.id===d.id)continue;
   if(!incoming.has(target.id))incoming.set(target.id,new Set());
   incoming.get(target.id).add(d)
  }
  return {resolve,incoming,ids,titles}
 }
 let links=graph(),dismiss=()=>{},redraw=()=>{};
 function backlinkBox(id){
  const list=Array.from(links.incoming.get(id)||[]);
  return '<section class="wmentions" data-for="'+esc(id)+'"><strong>Mentioned in (Backlinks)</strong>'+
    (list.length?list.map(d=>btn('edit',label(d)+' · '+where(d.node),d.id)).join(''):'<small>No mentions yet</small>')+'</section>'
 }
 function reindex(r){
  const d=docs.find(x=>x.id===r.note.id);
  if(d)Object.assign(d,{title:r.note.title,links:r.links||[],rev:r.note.rev});
  links=graph();
  root.querySelectorAll('.wmentions').forEach(el=>{el.outerHTML=backlinkBox(el.dataset.for)});
  redraw()
 }
 const searchDialog=document.createElement('dialog');
 searchDialog.id='wsearch';searchDialog.setAttribute('aria-label','Writer search');
 searchDialog.innerHTML='<header><input aria-label="Search Writer" type="search" placeholder="Search projects, files and notes…" autocomplete="off"><button type="button" aria-label="Close search">'+iconSvg('x')+'</button></header><div class="wresults"></div>';
 root.append(searchDialog);
 const query=searchDialog.querySelector('input'),results=searchDialog.querySelector('.wresults');
 searchDialog.querySelector('button').onclick=()=>searchDialog.close();
 searchDialog.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();searchDialog.close()}});
 dialog.addEventListener('close',()=>{if(queuedSearch&&!busy&&root.isConnected)search()});
 searchDialog.onclick=e=>{if(e.target===searchDialog)searchDialog.close()};
 function listPicker(el,items,choose){
  let selected=0;
  el.replaceChildren();
  if(!items.length)el.textContent='No matches';
  items.forEach((v,i)=>{
   const b=document.createElement('button');b.type='button';
   b.innerHTML='<span>'+esc(v.name)+'</span><small>'+esc(v.info)+'</small>';
   b.onmousedown=e=>e.preventDefault();b.onclick=()=>choose(v);
   b.classList.toggle('picked',!i);el.append(b)
  });
  el.scrollTop=0;
  return e=>{
   if(e.isComposing||!items.length)return;
   if(e.key==='Enter'){e.preventDefault();choose(items[selected]);return}
   if(!['ArrowDown','ArrowUp'].includes(e.key))return;
   e.preventDefault();el.children[selected].classList.remove('picked');
   selected=(selected+(e.key==='ArrowDown'?1:-1)+items.length)%items.length;
   el.children[selected].classList.add('picked');el.children[selected].scrollIntoView({block:'nearest'})
  }
 }
 const entry=d=>({id:d.id,name:label(d),info:d.type+' · '+where(d.node),action:'edit'});
 function matches(items,text){
  const k=fold(text);
  return items.filter(v=>fold(v.name+' '+v.info).includes(k)).sort((a,b)=>Number(fold(b.name).startsWith(k))-Number(fold(a.name).startsWith(k)))
 }
 let queuedSearch=false;
 function search(){
  if(!root.isConnected||searchDialog.open)return;
  if(busy||dialog.open){queuedSearch=true;return}
  queuedSearch=false;
  dismiss();query.value='';searchDialog.showModal();query.focus();
  const renderResults=()=>{
   const all=[...docs.filter(d=>!d.deleted).map(entry),...nodes.map(n=>({action:'folder',id:n.id,name:n.name,info:n.kind+' · '+where(n.parent||n.id)}))];
   query.onkeydown=listPicker(results,matches(all,query.value),v=>{
    if(busy)return;searchDialog.close();run(()=>go(v.action,v.id))
   })
  };
  query.oninput=renderResults;renderResults()
 }


 function wireEditor(){
  const b=q('b'),m=active.meta,editorDoc=docs.find(d=>d.id===active.note.id);
  const wrap=document.createElement('div'),menu=document.createElement('div');
  wrap.className='wsource';
  menu.className='wresults wcomplete';menu.hidden=true;
  b.before(wrap);wrap.append(b,menu);
  if(resources.includes(m.type))wrap.insertAdjacentHTML('afterend',backlinkBox(active.note.id));
  redraw=()=>b.render();
  b.linksWith(name=>links.resolve(name,editorDoc)?.id);
  dismiss=()=>{menu.hidden=true;menu.replaceChildren()};
  let control;
  function suggest(){
   dismiss();const end=b.selectionStart;
   if(end!==b.selectionEnd)return;
   const windowStart=Math.max(0,end-258),partial=b.value.slice(windowStart,end);
   const offset=partial.lastIndexOf('[[');if(offset<0)return;
   const start=windowStart+offset;
   if(start<0||end-start>258||end<start+2)return;
   const word=b.value.slice(start+2,end);
   if(/[\[\]\n\r]/.test(word))return;
   const candidates=docs.filter(d=>usable(d)&&d.id!==active.note.id);
   candidates.sort((a,c)=>Number(project(c.node)?.id===project(here)?.id)-Number(project(a.node)?.id===project(here)?.id));
   menu.hidden=false;
   control=listPicker(menu,matches(candidates.map(entry),word).slice(0,40),v=>{
    const ref=v.name.trim()+((links.titles.get(norm(v.name))?.length||0)>1?'#'+v.id:'');
    const stop=b.value.startsWith(']]',end)?end+2:end;
    if(b.value.length+ref.length+4-(stop-start)>b.maxLength){toast('Document too long.');return}
    b.setRangeText('[['+ref+']]',start,stop,'end');b.focus();b.dispatchEvent(new Event('input',{bubbles:true}))
   })
  }
  b.addEventListener('input',e=>{redraw();if(!e.isComposing)suggest()});
  b.addEventListener('blur',dismiss);
  b.addEventListener('keydown',e=>{
   if(!menu.hidden){
    if(e.key==='Escape'){dismiss();e.preventDefault();return}
    if(['ArrowLeft','ArrowRight','Home','End','Tab'].includes(e.key))dismiss();
    else control(e)
   }
  });
  b.addEventListener('click',e=>{
   dismiss();if(b.selectionStart!==b.selectionEnd)return;
   const link=e.target.closest('.md-link');if(!link)return;
   if(link.dataset.link)references(link.dataset.link);else toast('No unique match. Type [[ to select a file.');
  });
  const grip=document.createElement('div'),sidePanel=q('side'),desk=sidePanel.parentElement;
  grip.className='wgrip';grip.tabIndex=0;grip.setAttribute('role','separator');grip.setAttribute('aria-label','Resize panel');grip.setAttribute('aria-orientation','vertical');
  sidePanel.before(grip);
  function width(px){
   const w=Math.min(desk.clientWidth*.6,Math.max(230,px));
   sidePanel.style.setProperty('--split',w+'px');grip.setAttribute('aria-valuenow',Math.round(100*w/desk.clientWidth))
  }
  grip.onpointerdown=e=>{grip.setPointerCapture(e.pointerId);e.preventDefault()};
  grip.onpointermove=e=>{if(grip.hasPointerCapture(e.pointerId))width(desk.getBoundingClientRect().right-e.clientX)};
  grip.onkeydown=e=>{if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();width(sidePanel.offsetWidth+(e.key==='ArrowLeft'?20:-20))}};
  q('format').onchange=async e=>{
   const ext=e.target.value;if(!ext)return;
   if(['docx','pdf','odt','html'].includes(ext)){
    e.target.value='';
    try{await exportDocument(ext,b.value)}catch(error){toast(error.message)}
    return;
   }
   const a=document.createElement('a');
   const raw=ext==='md'?b.value:viEmphasis.plain(exportText());
   a.href=URL.createObjectURL(new Blob([raw],{type:(ext==='md'?'text/markdown':'text/plain')+';charset=utf-8'}));
   a.download=(q('t').value.trim()||'Note').replace(/[\\/:*?"<>|]/g,'_')+'.'+ext;
   a.click();e.target.value='';setTimeout(()=>URL.revokeObjectURL(a.href),3000)
  };
  redraw()
 }
 function importedFileEditor(){
  const {note,meta}=active;
  book.innerHTML=crumb()+'<section class="desk"><article><header>'+btn('writerBack','← Back')+
   '<h1>'+esc(label(note))+'</h1><small class="writer-readonly">Read only</small>'+btn('delete','Move to Trash','','danger')+'</header>'+
   '<div id="wfileActions"></div><div id="wfilePreview"></div></article></section>';
  showFileLibrary(note.id,q('fileActions'),q('filePreview'));
 }
 function showFileLibrary(id,actions,preview,owner='',selection=''){
  const file=docs.find(d=>d.id===id);
  if(!file)return;
  const favorite=library[id]?.favorite;
  const availableMarks=marks.filter(m=>m.file===id);
  const links=fileLinks.filter(l=>l.file===id);
  const controls=document.createElement('div'),media=document.createElement('div');
  actions.replaceChildren();
  preview.replaceChildren(media);
  preview.style.cssText='display:flex;flex-direction:column;flex:1;min-height:320px';
  media.style.cssText='flex:1;min-height:320px;display:flex;flex-direction:column';
  controls.style.cssText='display:flex;align-items:center;gap:8px;flex-wrap:wrap';
  actions.append(controls);
  const button=(label,icon,fn,on)=>{const b=document.createElement('button');b.type='button';iconButtonLabel(b,icon,label);if(on!==undefined)b.setAttribute('aria-pressed',String(on));b.onclick=fn;controls.append(b);return b};
  const mutate=(op,payload,next=selection)=>run(async()=>{
   await call(op,{file:id,...payload});await refresh();
   if(actions.isConnected){if(owner)q('linkedFiles')?.dispatchEvent(new Event('writer-links-updated'));showFileLibrary(id,actions,preview,owner,next);}
  });
  button('Favorite','star',()=>mutate('fileLibrary',{favorite:!favorite}),!!favorite);
  button('Tags','tag',()=>form('Edit tags','<label>Tags, separated by commas<input id="wfileTags" maxlength="800" value="'+esc((library[id]?.tags||[]).join(', '))+'"></label>','Save',async()=>{
   await call('fileLibrary',{file:id,tags:q('fileTags').value.split(',').map(t=>t.trim()).filter(Boolean)});await refresh();
   if(actions.isConnected)showFileLibrary(id,actions,preview,owner,selection);
  }));
  function selectBookmark(mark){
   showFileLibrary(id,actions,preview,owner,mark);
  }
  if(availableMarks.length){
   const select=document.createElement('select');select.setAttribute('aria-label','Bookmark');
   select.innerHTML=options([['','Original view'],...availableMarks.map(m=>[m.id,m.label])],selection);
   select.onchange=()=>selectBookmark(select.value);controls.append(select);
  }
  if(owner){
   const linked=links.some(l=>l.owner===owner&&l.mark===selection);
   button(linked?'Unlink reference':'Link reference',linked?'unlink':'link',()=>mutate('fileLink',{owner,mark:selection,remove:linked}));
  }else{
   const related=[...new Set(links.map(l=>l.owner))].map(id=>docs.find(d=>d.id===id)).filter(d=>d&&visible(d));
   if(related.length){
    const select=document.createElement('select');select.setAttribute('aria-label','Referenced by');
    select.innerHTML=options([['','Referenced by'],...related.map(d=>[d.id,label(d)+' · '+where(d.node)])]);
    select.onchange=()=>{if(select.value)run(()=>go('edit',select.value))};controls.append(select);
   }
  }
  // Recording a recent file is independent of the current editor state.
  call('fileLibrary',{file:id,recent:true}).catch(()=>{});
  const valid=()=>controls.isConnected;
  const selected=availableMarks.find(m=>m.id===selection)?.view||{};
  Promise.all([call('get',{id}),file.attachment?assetBlob(id):null]).then(([documentData,asset])=>{
   if(!valid())return;
   if(documentData.note.body){
    const text=document.createElement('pre');text.style.whiteSpace='pre-wrap';
    text.textContent=documentData.note.body;media.append(text);
   }
   if(!asset)return;
   const url=URL.createObjectURL(asset.blob);
   const download=document.createElement('a');download.href=url;download.download=asset.name;iconButtonLabel(download,'import','Download original');controls.append(download);
   let dispose=()=>{};
   function addBookmark(view,page){
    form('Add bookmark','<label>Name<input id="wmarkName" required maxlength="120"></label>'+
     (page?'<label>PDF page<input id="wmarkPage" type="number" min="1" max="100000" required value="'+(selected.page||1)+'"></label>':''),'Save',async()=>{
     const r=await call('fileMark',{file:id,label:q('markName').value,view:page?{page:Number(q('markPage').value)}:view});
     await refresh();
     if(valid())selectBookmark(r.id);
    });
   }
   if(asset.mime.startsWith('image/')){
    const viewer=imageViewer(media,actions,asset,url,selected,!owner);dispose=viewer.dispose;
    button('Bookmark image view','projectMemory',()=>addBookmark(viewer.view(),false));
   }else if(asset.mime==='application/pdf'){
    const reader=document.createElement('iframe');reader.title='PDF reader — '+asset.name;
    reader.style.cssText='flex:1;min-height:320px;width:100%;border:0';
    reader.src=url+'#page='+(selected.page||1)+'&view=FitH';media.append(reader);
    button('Bookmark page','projectMemory',()=>addBookmark({},true));
    button('Full screen','fullscreen',()=>{media.requestFullscreen().catch(()=>toast('Full screen is unavailable.'))});
    if(!owner)preview.closest('.desk').classList.add('pdf-desk');
   }
   const observer=new MutationObserver(()=>{
    if(!valid()){dispose();URL.revokeObjectURL(url);observer.disconnect()}
   });
   observer.observe(book,{childList:true,subtree:true});
  }).catch(error=>{if(valid())media.textContent=error.message});
 }
 function organizeFiles(){
  const files=[...selectedFiles].filter(id=>docs.some(d=>d.id===id&&isImported(d)&&visible(d)));
  if(!files.length)return toast('Select files to organize.');
  const projects=ordered(projectNodes().filter(n=>!n.meta.paused),true);
  form('Organize '+files.length+' files','<label>Add to project<select id="wbatchProject">'+options([['','Keep current projects'],...projects.map(p=>[p.id,p.name])])+'</select></label>'+
   '<label>Add tags, separated by commas<input id="wbatchTags" maxlength="800"></label>','Apply',async()=>{
   await call('fileBatch',{files,project:q('batchProject').value,tags:q('batchTags').value.split(',').map(t=>t.trim()).filter(Boolean)});
   selectedFiles.clear();await refresh();rows();
  });
 }
 function linkedFiles(){
  const owner=active?.note.id;if(!owner)return;
  const files=ordered(docs.filter(d=>isImported(d)&&visible(d)));
  let linked=fileLinks.filter(l=>l.owner===owner&&files.some(f=>f.id===l.file));
  side('References',
   '<label>Linked references<select id="wlinkedFiles">'+options([['','Choose a linked reference'],...linked.map((l,i)=>[String(i),label(files.find(f=>f.id===l.file))+(l.mark?' · '+(marks.find(m=>m.id===l.mark)?.label||'Bookmark'):'')])])+'</select></label>'+
   '<label>World &amp; Files<select id="wreferencePick">'+options([['','Choose a file'],...files.map(f=>[f.id,label(f)+' · '+where(f.node)])])+'</select></label>'+
   '<div id="wreferenceActions"></div><div id="wreferencePreview"></div>');
  const show=(id,mark)=>{if(id)showFileLibrary(id,q('referenceActions'),q('referencePreview'),owner,mark)};
  q('referencePick').onchange=e=>show(e.target.value,'');
  q('referencePreview').style.minHeight='320px';
  q('referencePreview').style.flex='1';
  q('linkedFiles').addEventListener('writer-links-updated',e=>{
   linked=fileLinks.filter(l=>l.owner===owner&&files.some(f=>f.id===l.file));
   e.target.innerHTML=options([['','Choose a linked reference'],...linked.map((l,i)=>[String(i),label(files.find(f=>f.id===l.file))+(l.mark?' · '+(marks.find(m=>m.id===l.mark)?.label||'Bookmark'):'')])]);
  });
  q('linkedFiles').onchange=e=>{if(e.target.value!==''){const link=linked[Number(e.target.value)];show(link.file,link.mark)}};
  if(linked.length){q('linkedFiles').value='0';show(linked[0].file,linked[0].mark)}
 }
 function editor(){
 const m=active.meta,k=m.type||'Text',n=active.note;
 if(m.imported||m.attachment)return importedFileEditor();
 book.innerHTML=crumb()+'<section class="desk"><article><header>'+btn('writerBack','← Back')+'<input aria-label="Title" id="wt" maxlength="160" placeholder="Untitled">'+btn('refs','Files')+btn('linkedFiles','References')+(['Location','Scene'].includes(k)?btn('details',k+' details'):'')+(k==='Character'?'':btn('focusMode','Focus','','','fullscreen'))+'<button type="button" id="wtools" class="action-icon" popovertarget="wmenu" title="Document options" aria-label="Document options">'+iconSvg('more')+'</button><div id="wmenu" class="color-drawer writer-options" popover role="group" aria-label="Document options"></div>'+(project(here)&&!resources.includes(k)&&!m.outline?btn('checkScene','Check consistency',n.id,'writer-ai','storyCheck'):'')+'<button type="button" class="writer-ai" data-wact="assist" title="Edit with Vi" aria-label="Edit with Vi"><svg viewBox="0 0 36 36" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M3 5h8l10 19-4 8z M26 14h7L22 33h-8z M29 5h6l-3 6h-6z"/></svg></button></header><div id="wb"></div><footer class="writer-counts"><small id="wc"></small><label><input id="wspaces" type="checkbox" checked> Spaces</label></footer><footer class="writer-actions"><small id="ws" role="status" data-state="saved">Saved · v'+n.rev+'</small>'+btn('copyDocument',k==='Character'?'Copy notes':'Copy')+btn('delete','Move to Trash','','danger')+btn('save','Save','','writer-save')+'<span class="writer-export" title="Export">'+iconSvg('export')+'<select id="wformat" aria-label="Export"><option value="" disabled selected>Export</option><option value="docx">Word (.docx)</option><option value="pdf">PDF</option><option value="odt">OpenDocument (.odt)</option><option value="html">HTML</option><option value="md">.md</option><option value="txt">.txt</option></select></span><button type="button" id="whistoryButton" data-wact="versionHistory">'+line27('clock')+'</button></footer></article><aside id="wside" hidden></aside></section>';
 const area=viRichText();area.id='wb';area.placeholder='Start writing…';area.setAttribute('aria-label','Document');q('b').replaceWith(area);
 const focus=book.querySelector('[data-wact=focusMode]');if(focus&&focusKey())focus.title='Focus ('+focusKey()+')';
 q('t').value=n.title;q('b').value=n.body;lastWords=countWords(q('b').value);versions();
 if(['Note','Text'].includes(k)){const button=document.createElement('button');button.title='Open in Quick Note';button.setAttribute('aria-label',button.title);button.innerHTML=iconSvg('quickOpen');button.onclick=()=>window.openPocketDoc(n.id);button.className='quick-note-link';q('t').after(button);requestAnimationFrame(()=>{if(button.isConnected)button.previousElementSibling.style.setProperty('font-size',getComputedStyle(button.closest('article').querySelector('#wb')).fontSize,'important')})}
 if(k==='Text'&&inNotesAndDocuments(here))q('c').closest('footer').style.display='none';
 let frame;q('b').oninput=()=>{dirty();cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>{if(q('b'))counts()})};q('t').oninput=dirty;q('b').onselect=q('b').onclick=q('spaces').onchange=counts;counts();
 if(k==='Character'){
  q('b').closest('article').classList.add('sheetArticle');
  sheet()
 }else{if(fields[k].length&&localStorage.getItem('vi.writer.detailsFolded')!=='1')details();requestAnimationFrame(()=>q('b')?.focus())}
 wireEditor();bindOptions();
 if(m.attachment){const a=document.createElement('button');a.type='button';a.textContent='View / download '+m.attachment;a.dataset.wact='asset';a.dataset.wid=n.id;q('b').before(a)}
 if(active.note.id&&m.attachment)q('side').hidden=true;
 if(project(here))projectFormat()
 }
 function exportSettings(paperback){
  const key='vi.writer.format.'+paperback?.id;
  let cfg={align:'left',font:'serif',size:12};
  if(paperback)try{Object.assign(cfg,JSON.parse(localStorage.getItem(key)||'{}'))}catch{}
  const fonts={serif:'Liberation Serif','system-ui':'Liberation Sans',monospace:'Liberation Mono'};
  return {align:cfg.align,font:fonts[cfg.font]||fonts.serif,screenplay:paperback?.kind==='Screenplay',
   points:Number.isFinite(Number(cfg.size))?Math.max(9,Math.min(24,Math.round(Number(cfg.size)*.75))):12};
 }
 function sceneParagraphs(body,layout,settings){
  const align=choice=>['left','right','center','justify'].includes(choice)?choice:'left';
  const paragraphs=[];
  for(const block of paragraphBlocks(body,layout)){
   const lines=block.value.split('\n');
   if(block.style==='dialogue')paragraphs.push({text:lines.shift()||'',align:'center',kind:'cue'});
   paragraphs.push({text:lines.join('\n'),align:align(block.align||(block.style==='text'?settings.align:'left')),
    kind:block.style==='dialogue'?(settings.screenplay?'screenplay':'play'):'text'});
  }
  return paragraphs;
 }
 async function exportDocument(format,body){
  const character=active.meta.type==='Character';
  const settings=exportSettings(project(here));
  await saveExport(format,q('t').value.trim()||'Untitled',
   sceneParagraphs(character?exportText():body,character?'':active.meta.blockLayout,settings),settings);
 }
 // The whole book is built from the scenes on request: they stay separate documents.
 const manuscriptRoots={Novel:['manuscript'],'Short story':['draft'],Play:['acts'],Screenplay:['script','sequences','scenes']};
 async function manuscriptParagraphs(book,settings){
  const roots=manuscriptRoots[book.kind]||[],named=book.kind==='Play'||book.kind==='Screenplay';
  const separator={text:'* * *',align:'center',kind:'text',role:'separator'};
  const collect=async(folder,quiet)=>{
   const out=[];
   for(const sub of ordered(nodes.filter(n=>n.parent===folder.id),true)){
    const name=sub.name.toLowerCase();
    out.push(...await collect(sub,name==='acts'&&folder.name.toLowerCase()==='script'));
   }
   for(const d of ordered(docs.filter(d=>d.node===folder.id&&visible(d)&&!isImported(d)&&!d.outline&&!resources.includes(d.type)))){
    const r=await call('get',{id:d.id});
    if(!r.note.body.trim())continue;
    if(out.length)out.push(separator);
    if(named)out.push({text:(r.note.title||'Untitled').replace(/\.txt$/i,''),align:'left',kind:'cue',role:'scene'});
    out.push(...sceneParagraphs(r.note.body,r.meta.blockLayout,settings));
   }
   if(out.length&&!quiet)out.unshift({text:folder.name,align:'center',kind:'heading',break:true});
   return out;
  };
  const found=[];
  for(const root of ordered(nodes.filter(n=>n.parent===book.id&&roots.includes(n.name.toLowerCase())),true)){
   const part=await collect(root,true);
   if(found.length&&part.length&&part[0].kind!=='heading')found.push(separator);
   found.push(...part);
  }
  return found;
 }
 async function exportManuscript(format){
  const book=project(here),settings=exportSettings(book);
  const paragraphs=await manuscriptParagraphs(book,settings);
  if(!paragraphs.length){toast('Nothing to export: the manuscript has no text yet.');return}
  await saveExport(format,book.name,paragraphs,settings);
 }
 // Headings and scene names are folder and file names: their stars are only stars.
 const written=p=>p.kind!=='heading'&&!p.role&&p.text.includes('*');
 function runs(text){
  const out=[];
  for(const {c,s} of viEmphasis.visible(text)){if(out.length&&out.at(-1)[1]===s)out.at(-1)[0]+=c;else out.push([c,s])}
  return out;
 }
 const marked=p=>!written(p)?esc(p.text):runs(p.text).map(([text,s])=>{
  const em=s&viEmphasis.ITALIC?'<em>'+esc(text)+'</em>':esc(text);
  return s&viEmphasis.BOLD?'<strong>'+em+'</strong>':em;
 }).join('');
 function plainBook(title,paragraphs,markdown){
  const mark=p=>!markdown?'':p.kind==='heading'?'## ':p.role==='scene'?'### ':'';
  let out=(markdown?'# ':'')+title,cue=false;
  for(const p of paragraphs){
   out+=(cue?'\n':'\n\n')+mark(p)+(!markdown&&written(p)?viEmphasis.plain(p.text):p.text);
   cue=p.kind==='cue'&&!p.role;
  }
  return out+'\n';
 }
 async function saveExport(format,title,paragraphs,{font,points}){
  const filename=title.replace(/[\\/:*?"<>|]/g,'_');
  const save=(data,type)=>{const url=URL.createObjectURL(new Blob([data],{type}));downloadAsset(url,filename+'.'+format);setTimeout(()=>URL.revokeObjectURL(url),5000)};
  if(format==='md'||format==='txt')return save(plainBook(title,paragraphs,format==='md'),(format==='md'?'text/markdown':'text/plain')+';charset=utf-8');
  if(format==='docx'||format==='odt'){
   const styled=paragraphs.map(p=>written(p)?{...p,text:viEmphasis.plain(p.text),runs:runs(p.text)}:p);
   const data=await call('exportDocument',{format,title,font,points,paragraphs:styled});
   return save(Uint8Array.from(atob(data.data),c=>c.charCodeAt(0)),data.mime);
  }
  const styles='@page{size:A4;margin:20mm}body{max-width:175mm;margin:auto;padding:16px;color:#111;background:#fff;font:'+points+'pt/1.5 "'+font+'",serif}h1{font-size:1.55em;overflow-wrap:anywhere}p{white-space:pre-wrap;overflow-wrap:anywhere;margin:0 0 .85em}.cue{font-weight:bold;break-after:avoid;margin-bottom:.15em}.screenplay{max-width:38ch;margin-inline:auto}.play{max-width:54ch;margin-inline:auto}h2{font-size:1.3em;text-align:center;break-after:avoid}@media print{body{padding:0}}';
  const html='<!doctype html><html lang="fr"><meta charset="utf-8"><title>'+esc(title)+'</title><style>'+styles+'</style><body><h1>'+esc(title)+'</h1>'+
   paragraphs.map(p=>p.kind==='heading'?'<h2'+(p.break?' style="break-before:page"':'')+'>'+esc(p.text)+'</h2>':'<p class="'+p.kind+'" style="text-align:'+p.align+'">'+marked(p)+'</p>').join('')+'</body></html>';
  if(format==='html')return save(html,'text/html;charset=utf-8');
  const frame=document.createElement('iframe');frame.title='PDF print preview';
  frame.style.cssText='position:fixed;left:-10000px;top:0;width:800px;height:1100px;border:0';
  frame.onload=()=>{
   const preview=frame.contentWindow;
   if(!preview){frame.remove();toast('Print preview unavailable.');return}
   preview.addEventListener('afterprint',()=>frame.remove(),{once:true});
   try{preview.print()}catch{frame.remove();toast('Print preview unavailable.')}
  };
  frame.srcdoc=html;document.body.append(frame);
 }
 function paragraphFingerprint(text){
  let hash=2166136261;
  for(let i=0;i<text.length;i++)hash=Math.imul(hash^text.charCodeAt(i),16777619);
  return (hash>>>0).toString(36);
 }
 function paragraphBlocks(text,layout){
  let saved=[];
  try{const parsed=JSON.parse(layout||'[]');if(Array.isArray(parsed))saved=parsed}catch{}
  const alignments=['','left','center','right','justify'];
  const styles=['text','dialogue','narration'];
  const unpack=(value,separator,entry)=>({value,separator,
   align:alignments[entry?.[3]]||'',style:styles[entry?.[4]]||'text'});
  let offset=0;
  const exact=[];
  for(const entry of saved){
   if(!Array.isArray(entry)||!Number.isInteger(entry[0])||entry[0]<0||!Number.isInteger(entry[1])||entry[1]<0)break;
   const value=text.slice(offset,offset+entry[0]);offset+=entry[0];
   const separator=text.slice(offset,offset+entry[1]);offset+=entry[1];
   if(value.length!==entry[0]||separator.length!==entry[1]||paragraphFingerprint(value)!==entry[2]||/[^\n \t]/.test(separator))break;
   exact.push(unpack(value,separator,entry));
  }
  if(exact.length&&exact.length===saved.length&&offset===text.length)return exact;
  const parts=text.split(/(\n[ \t]*\n(?:[ \t]*\n)*)/);
  const known=new Map();
  for(const entry of saved){
   if(!Array.isArray(entry))continue;
   known.set(entry[2],known.has(entry[2])?null:entry);
  }
  const blocks=[];
  for(let i=0;i<parts.length;i+=2){
   const value=parts[i],fingerprint=paragraphFingerprint(value);
   const entry=saved[i/2]?.[2]===fingerprint?saved[i/2]:known.get(fingerprint);
   blocks.push(unpack(value,parts[i+1]||'',entry));
  }
  return blocks;
 }
 function dialogueCue(value){
  const line=value.trim().normalize('NFC');
  if(line.length<2||line.length>32||!/^[\p{Lu}][\p{Lu}\p{M}]*(?:[-’'][\p{Lu}][\p{Lu}\p{M}]*)*$/u.test(line))return '';
  return /^(INT|EXT|FIN|END|ACTE|ACT|SCENE|SCÈNE|FADE|CUT|NOIR|BLACKOUT)$/.test(line)?'':line;
 }
 function blockControls(bar,wrap,b,align,appearance,scripted){
  const alignments=['','left','center','right','justify'];
  const styles=['text','dialogue','narration'];
  const blockPane=document.createElement('div');
  blockPane.hidden=true;
  blockPane.style.cssText='flex:1;min-height:180px;overflow:auto;background:#0d1926;border:1px solid var(--edge);border-radius:9px;padding:12px;box-sizing:border-box';
  wrap.after(blockPane);
  function button(label,icon,fn){
   const action=document.createElement('button');action.type='button';iconButtonLabel(action,icon,label);
   action.onclick=fn;bar.append(action);return action;
  }
  let blocks=[],current=0,editors=[];
  const toggle=button('Edit blocks','blocks',()=>{
   if(blockPane.hidden)openBlocks();
   else{blockPane.hidden=true;wrap.hidden=false;iconButtonLabel(toggle,'blocks','Edit blocks');redraw();b.focus()}
  });
  if(scripted){
   button('Add dialogue','chat',()=>insert('dialogue'));
   button('Add narration','lines',()=>insert('narration'));
  }
  function applyAppearance(){
   const cfg=appearance();
   blockPane.style.fontFamily=cfg.font;
   blockPane.style.fontSize=cfg.size+'px';
   blockPane.style.lineHeight=cfg.spacing;
   for(const area of blockPane.querySelectorAll('.rich-text')){
    area.style.textIndent=cfg.indent&&area.dataset.paragraph==='text'?'2em':'0';
    area.style.textAlign=area.dataset.alignment||cfg.align;
    fit(area);
   }
  }
  function fit(area){
   area.style.height='0px';area.style.height=Math.max(42,area.scrollHeight+2)+'px';
  }
  function serialize(){
   const text=blocks.map(block=>block.value+block.separator).join('');
   if(text.length>500000){toast('The document has reached its text limit.');return false}
   const state=blocks.map(block=>[block.value.length,block.separator.length,paragraphFingerprint(block.value),
    alignments.indexOf(block.align),styles.indexOf(block.style)]);
   const encoded=JSON.stringify(state);
   if(encoded.length>120000){toast('Too many formatted blocks.');return false}
   b.value=text;active.meta.blockLayout=encoded;dirty();counts();return true;
  }
  function showAlignment(){
   align.value=blocks[current]?.align||(blocks[current]?.style==='text'?appearance().align:'left');
  }
  function renderBlocks(){
   blockPane.replaceChildren();editors=[];
   blocks.forEach((block,index)=>{
    const row=document.createElement('div');
    row.style.cssText='margin:0 auto 8px;max-width:'+(block.style==='dialogue'?(appearance().screenplay?'38ch':'54ch'):'none');
    const area=viRichText();
    area.maxLength=500000;
    area.style.cssText='width:100%;display:block;overflow:hidden;background:transparent';
    area.dataset.paragraph=block.style;
    area.dataset.alignment=block.align||(block.style==='text'?'':'left');
    area.setAttribute('aria-label',(block.style==='narration'?'Narration':block.style==='dialogue'?'Dialogue':'Paragraph')+' '+(index+1));
    area.placeholder=block.style==='dialogue'?'Write dialogue…':block.style==='narration'?'Describe the action…':'Write a paragraph…';
    let cue=null,action=null;
    function populateDialogue(value){
     const newline=value.indexOf('\n');
     cue.value=newline<0?value:value.slice(0,newline);
     const rest=newline<0?'':value.slice(newline+1);
     const direction=action?/^(\([^\n]*\))\n/.exec(rest):null;
     if(action)action.value=direction?.[1]||'';
     area.value=direction?rest.slice(direction[0].length):rest;
    }
    if(block.style==='dialogue'){
     cue=document.createElement('input');cue.type='text';cue.maxLength=120;
     cue.placeholder='CHARACTER';cue.setAttribute('aria-label','Character name');
     cue.style.cssText='display:block;width:100%;background:transparent;text-align:center;text-transform:uppercase;font-weight:650';
     row.append(cue);
     if(scripted){
      action=document.createElement('input');action.type='text';action.maxLength=180;
      action.placeholder='(Action or delivery, optional)';action.setAttribute('aria-label','Optional dialogue action');
      action.style.cssText='display:block;width:90%;margin:3px auto;background:transparent;font-style:italic';
      action.onkeydown=e=>{
       if(!plainEnter(e))return;
       e.preventDefault();
       const value=action.value.trim().replace(/^\(/,'').replace(/\)$/,'').trim();
       action.value=value?'('+value+')':'';
       update();area.focus();
      };
      row.append(action);
     }
     populateDialogue(block.value);
     cue.onkeydown=e=>{if(plainEnter(e)){e.preventDefault();(action||area).focus()}};
    }else area.value=block.value;
    const select=()=>{current=index;showAlignment()};
    const update=()=>{
     const before=block.value;
     const direction=action?.value.trim().replace(/^\(/,'').replace(/\)$/,'').trim();
     block.value=cue?cue.value.toUpperCase()+'\n'+(direction?'('+direction+')\n':'')+area.value:area.value;
     if(!serialize()){
      block.value=before;
      if(cue)populateDialogue(before);
      else area.value=before;
     }
     fit(area);
    };
    area.onfocus=select;area.oninput=update;
    if(scripted&&!cue)area.onkeydown=e=>{
     if(!plainEnter(e)||area.selectionStart!==area.selectionEnd||area.selectionEnd!==area.value.length)return;
     const split=cueAtEnd(area.value);if(!split)return;
     e.preventDefault();convertCue(index,split);
    };
    if(cue){cue.onfocus=select;cue.oninput=update}
    if(action){action.onfocus=select;action.oninput=update}
    const copy=document.createElement('button');
    copy.type='button';copy.className='w-copy-block';iconButtonLabel(copy,'copy','Copy');
    copy.setAttribute('aria-label','Copy block '+(index+1));
    copy.onclick=()=>copyWriterText(block.value);
    row.className='w-copy-row';row.append(area,copy);blockPane.append(row);editors.push({area,cue,action});
   });
   applyAppearance();showAlignment();
  }
  function openBlocks(focus=true){
   const start=b.selectionStart,end=b.selectionEnd;
   blocks=paragraphBlocks(b.value,active.meta.blockLayout);
   let from=0;const covered=[];
   blocks.forEach((block,i)=>{
    const to=from+block.value.length+block.separator.length;
    if(end>start?start<to&&end>from:start>=from&&(start<to||i===blocks.length-1))covered.push(i);
    from=to;
   });
   current=covered[0]??0;
   wrap.hidden=true;blockPane.hidden=false;iconButtonLabel(toggle,'notes','Edit plain text');
   renderBlocks();
   if(focus)editors[current]?.area.focus();
   return covered;
  }
  const plainEnter=e=>e.key==='Enter'&&!e.defaultPrevented&&!e.isComposing&&!e.shiftKey&&!e.ctrlKey&&!e.altKey&&!e.metaKey;
  function cueAtEnd(value){
   const boundary=value.lastIndexOf('\n')+1;
   const name=dialogueCue(value.slice(boundary));
   return name?{name,prefix:value.slice(0,boundary).replace(/\n$/,'')}:null;
  }
  function convertCue(index,split){
   const before=blocks,original=blocks[index];
   const dialogue={value:split.name+'\n',separator:original.separator,align:'',style:'dialogue'};
   const replacements=split.prefix?[{...original,value:split.prefix,separator:'\n\n'},dialogue]:[dialogue];
   blocks=[...blocks.slice(0,index),...replacements,...blocks.slice(index+1)];
   if(!serialize()){blocks=before;return}
   current=index+replacements.length-1;
   renderBlocks();(editors[current].action||editors[current].area).focus();
  }
  if(scripted)b.addEventListener('keydown',e=>{
   if(!plainEnter(e)||b.selectionStart!==b.selectionEnd)return;
   const raw=b.value,position=b.selectionEnd;
   // Only convert a cue at the end of a block, without consuming existing prose.
   if(position<raw.length&&!/^\n[ \t]*\n/.test(raw.slice(position)))return;
   const split=cueAtEnd(raw.slice(0,position));if(!split)return;
   const parsed=paragraphBlocks(raw,active.meta.blockLayout);
   let offset=0;
   const index=parsed.findIndex(block=>{
    const ends=offset+block.value.length;
    offset=ends+block.separator.length;
    return ends===position;
   });
   if(index<0||parsed[index].style==='dialogue')return;
   const local=cueAtEnd(parsed[index].value);if(!local)return;
   e.preventDefault();openBlocks(false);convertCue(index,local);
  },true);
  function insert(style){
   if(blockPane.hidden)openBlocks(false);
   const position=blocks[current].value.trim()||blocks[current].style!=='text'?current+1:current;
   const block={value:style==='dialogue'?'\n':'',separator:'',align:'',style};
   const next=blocks.slice();
   if(position===current)next[current]={...block,separator:blocks[current].separator};
   else{
    const previous=next[position-1];
    if(!previous.separator)next[position-1]={...previous,separator:'\n\n'};
    block.separator=position<next.length?'\n\n':'';
    next.splice(position,0,block);
   }
   const before=blocks;blocks=next;
   if(!serialize()){blocks=before;return}
   current=position;renderBlocks();(editors[current].cue||editors[current].area).focus();
  }
  align.onchange=()=>{
   const value=align.value,targets=blockPane.hidden?openBlocks(false):[current];
   const touched=targets.length?targets:[current];
   const before=touched.map(i=>blocks[i].align);
   touched.forEach(i=>{blocks[i].align=value});
   if(!serialize())touched.forEach((i,j)=>{blocks[i].align=before[j]});
   touched.forEach(i=>{editors[i].area.dataset.alignment=blocks[i].align});
   applyAppearance();editors[current]?.area.focus();showAlignment();
  };
  if(active.meta.blockLayout)openBlocks(false);
  return applyAppearance;
 }
 function projectFormat(){
  const b=q('b'),wrap=b.closest('.wsource'),key='vi.writer.format.'+project(here).id;
  let cfg={align:'justify',indent:true,font:'serif',size:17,spacing:'1.85'};
  try{Object.assign(cfg,JSON.parse(localStorage.getItem(key)||'{}'))}catch{}
  const bar=document.createElement('div');bar.className='wformatting';
  bar.innerHTML='<label>Font <select aria-label="Font"><option value="serif">Serif</option><option value="system-ui">Sans serif</option><option value="monospace">Monospace</option></select></label><label>Size <select aria-label="Font size">'+[13,14,15,16,17,18,20,22,24,28,32].map(n=>'<option>'+n+'</option>').join('')+'</select></label><label>Spacing <select aria-label="Line spacing"><option>1.3</option><option>1.6</option><option>1.85</option><option>2</option><option>2.5</option></select></label><label>Alignment <select aria-label="Paragraph alignment"><option value="justify">Justified</option><option value="left">Left</option><option value="center">Center</option><option value="right">Right</option></select></label><label><input type="checkbox"> First-line indent</label>';
  for(const [bit,name,letter] of [[viEmphasis.BOLD,'Bold','B'],[viEmphasis.ITALIC,'Italic','I']]){
   const button=document.createElement('button');button.type='button';button.className='wstyle action-icon';iconButtonLabel(button,name.toLowerCase(),name);
   button.setAttribute('aria-label',name);button.title=name+' (Ctrl+'+letter+')';
   // Pressing it must not take the selection away from the text.
   button.onmousedown=e=>e.preventDefault();
   button.onclick=()=>{const area=document.activeElement?.classList.contains('rich-text')?document.activeElement:b;area.focus();area.toggleStyle(bit)};
   bar.append(button);
  }
  wrap.before(bar);
  const align=bar.querySelector('[aria-label="Paragraph alignment"]'),indent=bar.querySelector('input'),font=bar.querySelector('[aria-label="Font"]'),size=bar.querySelector('[aria-label="Font size"]'),spacing=bar.querySelector('[aria-label="Line spacing"]');
  font.value=['serif','system-ui','monospace'].includes(cfg.font)?cfg.font:'serif';size.value=String(cfg.size||17);spacing.value=cfg.spacing||'1.85';
  align.value=['justify','left','center','right'].includes(cfg.align)?cfg.align:'justify';indent.checked=cfg.indent!==false;
  const kind=project(here).kind,screenplay=kind==='Screenplay';
  let updateBlocks=()=>{};
  function apply(){
   cfg={...cfg,indent:indent.checked,font:font.value,size:Number(size.value),spacing:spacing.value};
   wrap.style.setProperty('--font',cfg.font);wrap.style.setProperty('--size',cfg.size+'px');wrap.style.setProperty('--leading',cfg.spacing);
   localStorage.setItem(key,JSON.stringify(cfg));
   wrap.classList.add('project-format');wrap.style.setProperty('--align',cfg.align);
   wrap.style.setProperty('--indent',cfg.indent?'2em':'0px');
   redraw();updateBlocks();
  }
  font.onchange=size.onchange=spacing.onchange=apply;indent.onchange=()=>{
   if(wrap.hidden){apply();return}
   if(indent.checked){
    const old=b.value, next=old.replace(/^(?![\s#>+\-\d]|\* |\*$|$)(?=.)/gm,(m,offset)=>offset===0?m:'\u2003');
    if(next!==old){b.value=next;dirty();redraw();counts()}
   }
   if(!indent.checked){const next=b.value.replace(/^ /gm,'');if(next!==b.value){b.value=next;dirty();redraw();counts()}}
   apply()
  };apply();
  updateBlocks=blockControls(bar,wrap,b,align,()=>({...cfg,screenplay}),
   ['Play','Screenplay'].includes(kind)&&active.meta.type==='Scene');
  // Normalize paragraph indentation on the next edit, preserving the selection.
  b.addEventListener('input',()=>{
   if(!indent.checked||!b.value.includes('\n'))return;
   const old=b.value, start=b.selectionStart,end=b.selectionEnd;
   const pattern=/^(?![\s#>+\-\d]|\* |\*$|$)(?=.)/gm;
   const adjust=pos=>pos+[...old.matchAll(pattern)].filter(m=>m.index>0&&m.index<pos).length;
   const next=old.replace(pattern,(m,offset)=>offset===0?m:'\u2003');
   if(next!==old){b.value=next;b.setSelectionRange(adjust(start),adjust(end));redraw()}
  },true);
  // Indent new paragraphs with a Unicode em space, valid Markdown text.
  b.addEventListener('keydown',e=>{
   if(e.key!=='Enter'||e.shiftKey||e.isComposing||!indent.checked||e.ctrlKey||e.metaKey||e.altKey)return;
   if(e.defaultPrevented)return;
   e.preventDefault();b.setRangeText('\n\u2003',b.selectionStart,b.selectionEnd,'end');
   b.dispatchEvent(new Event('input',{bubbles:true}))
  });
 }
 
 // Vi reports contradictions beside the text; nothing here writes to a document.
 function alerts(r){
  const found=r.raw?'<p class="writer-check-raw">'+esc(r.raw)+'</p>':!r.issues.length?'<p>No inconsistency found in what Vi read. This does not prove that the story is consistent.</p>':
   r.issues.map(i=>'<article><h3>'+esc(i.subject)+'</h3>'+i.places.map(p=>'<p><button type="button" data-wact="edit" data-wid="'+esc(p.id)+'">'+esc(p.title)+'</button> <q>'+esc(p.quote)+'</q>'+(p.found?'':' <small>(not found word for word)</small>')+'</p>').join('')+'</article>').join('');
  return found;
 }
 function checkPanel(scope,inner){
  const body='<div id="wcheck" class="writer-check" role="status">'+inner+'</div>';
  if(scope==='scene'){side('Consistency check',body);return}
  q('check')?.closest('.writer-check-card').remove();
  book.querySelector('.writer-list-head').insertAdjacentHTML('afterend','<section class="writer-check-card"><header><b>Project check</b>'+btn('closeCheck','×')+'</header>'+body+'</section>');
 }
 async function checkStory(scope,id){
  if(!await save())return;
  const model=await window.viWidgetModel();
  if(!model){toast('Choose a model in Ask Vi first.');return}
  checkPanel(scope,'<p>Vi is reading…</p>');
  // Stay usable while Vi reads; a screen changed in between gets no late result.
  const panel=q('check');
  try{const r=await call('check',{scope,id,model});if(panel.isConnected)panel.innerHTML=alerts(r)}
  catch(e){if(panel.isConnected)panel.innerHTML='<p>'+esc(e.message)+'</p>';toast(e.message)}
 }
 // Full screen with only the title, the text and the counter; the style sheet hides the rest.
 async function focusMode(article){
  try{await article.requestFullscreen()}catch{toast('Full screen is unavailable.');return}
  q('b')?.focus();
  article.onkeydown=e=>{if(e.key==='Escape'&&!e.defaultPrevented&&document.fullscreenElement===article)document.exitFullscreen()};
 }
 function side(title,inner){
 drawerId++;const el=q('side');el.hidden=false;delete el.dataset.kind;el.innerHTML='<header><b>'+esc(title)+'</b>'+btn('close','×')+'</header>'+inner;
 }
 // A novel or short story scene has no stage: it asks what prose needs.
 const proseScene=['Characters present','Point of view','Date and time','Scene goal'];
 function fieldsFor(type,kind){return type==='Scene'&&(kind==='Novel'||kind==='Short story')?proseScene:fields[type]}
 function details(){
 const type=active.meta.type||'Text',names=fieldsFor(type,project(here)?.kind);
 side(type+' details',names.map((f,i)=>'<label>'+f+btn('copyField','Copy','wfield'+i,'w-copy-field')+'<textarea id="wfield'+i+'" aria-label="'+esc(f)+'" maxlength="2500" rows="3"></textarea></label>').join('')+'<label>Word goal<input id="wtarget" type="number" min="0" max="10000000"></label>');
 names.forEach((f,i)=>{const a=q('field'+i);a.value=active.meta[f]||'';a.oninput=()=>{active.meta[f]=a.value;dirty()}});
 q('side').dataset.kind='details';q('target').value=active.meta.goal||'';q('target').oninput=()=>{active.meta.goal=Math.min(10000000,Math.max(0,Math.floor(+q('target').value)));dirty();counts()}
 }
 function references(target){
 const files=docs.filter(d=>d.id===target||here&&project(d.node)?.id===project(here)?.id&&resources.includes(d.type)&&visible(d)&&d.id!==active.note.id);
 side('Project files',files.length?'<select id="wref" aria-label="File">'+options(files.map(d=>[d.id,d.type+' · '+label(d)]))+'</select><div id="wcard"></div>':'<small>No other files in this project.</small>');
 if(!files.length)return;
 if(target)q('ref').value=target;
 const show=async()=>{const ticket=++drawerId;try{const r=await call('get',{id:q('ref').value});if(ticket!==drawerId)return;
 q('card').innerHTML=(r.meta.type==='Character'&&r.meta.avatar?'<div class="miniPhoto">'+photo(r.meta)+'</div>':'')+'<h2>'+esc(label(r.note))+'</h2>'+fieldsFor(r.meta.type,project(here)?.kind).filter(k=>r.meta[k]).map(k=>'<b>'+k+'</b><p>'+esc(r.meta[k])+'</p>').join('')+'<p>'+esc(r.note.body)+'</p>'+backlinkBox(r.note.id)
 }catch(e){if(ticket===drawerId)message(e)}};q('ref').onchange=show;show()
 }
 function ai(){
  const b=q('b');
  if(!b||b.closest('[hidden]')){toast('Open an editable document and switch to plain text first.');return null}
  const v=b.value,all=b.selectionStart===b.selectionEnd,a=all?0:b.selectionStart,z=all?v.length:b.selectionEnd,text=v.slice(a,z);
  if(!text.trim()||text.length>4000){toast('Select a passage of 1–4,000 characters.');return null}
  const base=editId;
  return {text,async apply(replacement){
   if(!b.isConnected||q('b')!==b||base!==editId)throw Error('Document changed. Select the passage again.');
   if(!await save())throw Error('Save failed. Try again.');
   if(!b.isConnected||q('b')!==b||base!==editId)throw Error('Document changed. Select the passage again.');
   b.setRangeText(replacement,a,z,'select');redraw();dirty();counts();await save();
  }};
 }

 const navigation=[];
 // Where each list was scrolled, so that Back returns to the same place.
 const places=new Map();
 function scroller(){
  for(let e=book;e;e=e.parentElement)if(e.scrollHeight>e.clientHeight&&/auto|scroll/.test(getComputedStyle(e).overflowY))return e;
  return document.scrollingElement;
 }
 async function go(to,id='',back=false){
 if(screen!=='edit')places.set(screen+'|'+here,scroller().scrollTop);
 if(!await save())return;
 await refresh();
 if(to==='folder'&&id&&!node(id))throw Error('Folder unavailable.');
 const d=to==='edit'?docs.find(x=>x.id===id):null;
 if(to==='edit'&&!d)throw Error('Document unavailable.');
 const r=d?await call('get',{id}):null;
 if(back)navigation.pop();
 else{
  const previousId=active?.note.id||(screen==='folder'?here:'');
  if(to!==screen||id!==previousId)navigation.push([screen,previousId]);
 }
 active=r;here=d?d.node:to==='folder'?id:'';if(here){expanded.add('projects');path(here).forEach(n=>expanded.add(n.id));const u=universeOf(path(here)[0]);if(u)expanded.add(u.id);}screen=to;root.dataset.screen=screen;treeRender();scope=filter=term='';hits.clear();searchId++;drawerId++;
 if(to==='hub')hub();else if(d)editor();else browse()
 if(!d)scroller().scrollTop=back&&places.get(to+'|'+here)||0;
 }
 async function spoken(fn){while(busy)await new Promise(ok=>setTimeout(ok,50));await run(fn)}
 async function run(fn){
 if(busy)return;busy=true;book.inert=true;
 try{await fn()}catch(e){message(e);if(book.textContent==='Opening Writer…')book.innerHTML='<p>'+esc(e.message)+'</p>'+btn('hub','Retry','','','refresh')}
 finally{busy=false;book.inert=false;if(queuedSearch&&!dialog.open&&root.isConnected)search()}
 }
 // Document options: a small drawer under its button, filled when it opens.
 function bindOptions(){
  const menu=q('menu'),button=q('tools');
  menu.onbeforetoggle=e=>{
   if(e.newState!=='open')return;
   const archived=active.meta.status&&active.meta.status!=='Active';
   menu.innerHTML=(active.meta.type==='Character'?'':btn('details','Details & word goal'))+btn('dailyGoal','Daily word goal','','','dailyGoal')+btn('transfer','Move, copy or convert')+
    (archived?btn('status','Return to workspace','Active'):btn('status','Archive','Archived'))+btn('delete','Move to Trash','','danger');
  };
  menu.addEventListener('toggle',e=>{if(e.newState==='open')placeDrawer(menu,button)});
  menu.addEventListener('click',e=>{if(e.target.closest('button'))menu.hidePopover()});
 }
 let dragged=null;
 const dragRow=event=>event.target.closest?.('[data-drag-id][draggable=true]');
 const canDrop=row=>dragged&&row&&dragged.dragGroup&&row.dataset.dragParent===dragged.dragParent&&row.dataset.dragGroup===dragged.dragGroup;
 const clearDrop=()=>root.querySelectorAll('.drop-target').forEach(x=>x.classList.remove('drop-target'));
 // A drop either moves the item into what is under the pointer, or reorders it beside a sibling.
 function dropPlan(event){
  const el=event.target.closest?.('.tree-row,.witem,summary[data-project-folder],.writer-nav-link');
  if(!dragged||!el)return null;
  const button=el.matches('[data-wact]')?el:el.querySelector('[data-wact="folder"],[data-wact="edit"],[data-wact="notes"],[data-wact="projects"]');
  const id=el.dataset.projectFolder||button?.dataset.wid||'',action=el.dataset.projectFolder?'folder':button?.dataset.wact;
  const move=moveCall(dragged.dragId,action,id),row=dragRow(event);
  const reorder=canDrop(row)&&row.dataset.dragId!==dragged.dragId?row:null;
  const {top,height}=el.getBoundingClientRect(),edge=event.clientY<top+height/4||event.clientY>top+height*3/4;
  if(move&&!(reorder&&edge))return {el,move};
  return reorder?{el,reorder}:null;
 }
 root.addEventListener('dragstart',e=>{
  const row=dragRow(e);if(!row)return;
  dragged={...row.dataset};
  e.dataTransfer.effectAllowed='move';
  e.dataTransfer.setData('text/plain',dragged.dragId);
 });
 root.addEventListener('dragover',e=>{
  const plan=dropPlan(e);clearDrop();
  if(!plan)return;
  e.preventDefault();e.dataTransfer.dropEffect='move';
  if(plan.move)plan.el.classList.add('drop-target');
 });
 root.addEventListener('dragend',()=>{dragged=null;clearDrop()});
 root.addEventListener('drop',e=>{
  const plan=dropPlan(e),source=dragged;clearDrop();
  if(!plan)return;
  e.preventDefault();
  dragged=null;
  if(plan.move)return run(async()=>{
   if(!await save())return;
   const [op,data]=plan.move;
   // Saving an open document changes its revision, so read it again just before moving.
   await refresh();
   if(op==='move')data.rev=docs.find(d=>d.id===data.id).rev;
   await call(op,data);
   await refresh();
   if(active?.note.id===source.dragId)await go('edit',source.dragId);
   else if(!active){if(screen==='hub')hub();else browse()}
  });
  const target=plan.reorder,parent=source.dragParent,group=source.dragGroup,folders=group==='folders';
  const siblings=folders?nodes.filter(n=>n.parent===parent):docs.filter(d=>d.node===parent&&visible(d));
  const ids=ordered(siblings,folders).map(item=>item.id);
  const from=ids.indexOf(source.dragId);
  if(from<0||!ids.includes(target.dataset.dragId))return;
  ids.splice(from,1);
  const {top,height}=target.getBoundingClientRect();
  const after=e.clientY>=top+height/2;
  ids.splice(ids.indexOf(target.dataset.dragId)+Number(after),0,source.dragId);
  run(async()=>{
   await call('reorder',{node:parent,group,ids});
   await refresh();
   if(q('rows'))rows();
  });
 });
 root.onclick=e=>{
 const b=e.target.closest('[data-wact]');if(!b||busy)return;
 const a=b.dataset.wact,id=b.dataset.wid;
 if(a==='search')return search();
 if(a==='checkProject')return checkStory('project',id);
 if(a==='checkScene')return checkStory('scene',id);
 if(a==='closeCheck')return b.closest('.writer-check-card').remove();
 if(a==='focusMode')return focusMode(b.closest('article'));
 if(a==='dailyGoal')return dailyGoalForm();
 // Inside a section heading, the click must not fold the section.
 if(a==='color'){e.preventDefault();return chooseColor(b,id)}
 if(a==='assist')return window.viEditWriter?.();
 if(a==='copyDocument')return copyWriterText(q('b').value);
 if(a==='copyField')return copyWriterText(root.querySelector('#'+id).value);
 if(a==='cancel'){dialog.close();return}
 // Handled by the dialog button itself; it must not be read as a screen name.
 if(a==='deleteChoice')return;
 if(a==='close'){drawerId++;if(q('side').dataset.kind==='details')localStorage.setItem('vi.writer.detailsFolded','1');q('side').hidden=true;q('b').focus();return}

 if(a==='emptyTrash')return form('Empty Trash?', '<p>All documents and folders in Trash will be permanently deleted. This cannot be undone.</p>','Empty Trash',async()=>{
  await call('emptyTrash',{confirm:true});
  return ['trash'];
 });
 if(a==='universe')return form('New folder',nameBox(),'Create',async()=>['folder',(await call('universe',{name:q('name').value})).node]);
 if(a==='noteFolder')return form('New folder',nameBox(),'Create',async()=>['folder',(await call('noteFolder',{name:q('name').value})).node]);
 if(a==='removeNoteFolder')return form('Delete folder?','<p>'+esc(node(id).name)+'</p><small>Notes inside are kept and return to Quick Notes.</small>','Delete folder',async()=>{
  await call('removeNoteFolder',{id});toast('Folder deleted.');
  if(here===id)return ['notes'];
  await refresh();rows();
 });
 if(a==='removeUniverse')return form('Delete folder?','<p>'+esc(node(id).name)+'</p><small>Projects inside are kept and return to Projects.</small>','Delete folder',async()=>{
  await call('removeUniverse',{id});toast('Folder deleted.');
  if(here===id)return ['projects'];
  await refresh();rows();
 });
 if(a==='removeDoc'||a==='removeFolder'){
 const folder=a==='removeFolder',x=folder?node(id):docs.find(d=>d.id===id);
 const counts=folder?[nodes.filter(n=>n.id!==id&&path(n.id).some(f=>f.id===id)).length,docs.filter(d=>path(d.node).some(f=>f.id===id)).length]:[];
 return form('Move to Trash?', '<p>'+esc(folder?x.name:label(x))+'</p><small>'+(folder?counts[0]+' subfolders · '+counts[1]+' documents. ':'')+'Restore from Trash.</small>','Move to Trash',async()=>{
 await call(folder?'binFolder':'trash',{id,rev:x.rev,name:x.name,counts});
 toast('Moved to Trash.');
 if(folder&&here===id)return x.parent?['folder',x.parent]:['projects'];
 await refresh();rows();
 },async()=>{
  await call(folder?'deleteFolder':'deleteDocument',{id,rev:x.rev,name:x.name,counts,confirm:true});
  if(folder&&here===id)return x.parent?['folder',x.parent]:['projects'];
  await refresh();rows();
 })
 }
 if(a==='eraseFolder'||a==='restoreFolder'){
 const x=binFolders.find(f=>f.id===id);
 const act=async()=>{await call(a,{id,stamp:x.stamp,confirm:a==='eraseFolder'});return ['trash']};
 if(a==='restoreFolder')return run(async()=>{await act();await go('trash')});
 return form('Delete forever?', '<p>'+esc(x.name)+'</p><small>Deletes '+x.folders+' subfolders and '+x.documents+' documents including revisions, portraits and previously trashed files inside. This cannot be undone.</small>','Delete forever',act)
 }
 if(a==='activate')return run(async()=>{
  const r=await call('get',{id});await call('save',{id,rev:r.note.rev,title:r.note.title,body:r.note.body,meta:{...r.meta,status:'Active'},checkpoint:false});await go('archive')
 });
 if(a==='delete'){
  const opened=active?.note;
  if(!opened)return toast('Open a document before deleting it.');
  const documentId=opened.id,folderId=here;
  const title='<p>'+esc(q('t')?.value||opened.title||'Untitled')+'</p>';
  const revision=()=>active?.note?.id===documentId?active.note.rev:opened.rev;
  return form('Move to Trash?',title+'<small>Restore this file from Trash.</small>','Move to Trash',async()=>{
   await call('trash',{id:documentId,rev:revision()});
   return ['trash'];
  },async()=>{
   await call('deleteDocument',{id:documentId,rev:revision(),confirm:true});
   return folderId?['folder',folderId]:['notes'];
  },title);
 }
 if(a==='deleteRevision'){
  const documentId=active?.note.id,target=Number(id);
  if(!documentId||!Number.isInteger(target)||target<1)return;
  return form('Delete version '+target+'?', '<p>This permanently deletes this saved version. The current document stays available.</p>',
   'Delete forever',async()=>{
    const result=await call('deleteRevision',{id:documentId,target,confirm:true});
    if(active?.note.id===documentId){
     active.versions=result.versions;versions();await versionHistory();
    }
   });
 }
 if(a==='purge')return form('Delete forever?', '<p>'+esc(label(docs.find(d=>d.id===id)))+'</p><small>This permanently deletes this document, its portrait and all its revisions from Writer.</small>','Delete forever',async()=>{
   await call('purge',{id,rev:docs.find(d=>d.id===id).rev,confirm:true});return ['trash']
 });
 if(a==='outline')return run(async()=>{const r=await call('outline',{id});await go('edit',r.id)});
 if(a==='chapter'){
  const p=project(here);if(!p)return;
  return form('Add a chapter',nameBox()+'<small>Placed in Manuscript.</small>','Create',async()=>{
   let m=nodes.find(n=>n.parent===p.id&&/^manuscripts?$/i.test(n.name));
   const dest=m?.id||(await call('folder',{node:p.id,name:'Manuscript'})).node;
   const r=await call('folder',{node:dest,name:q('name').value});
   expanded.add(p.id);expanded.add(dest);return ['folder',r.node]
  })
 }
 if(a==='order')return reorderDialog();
 if(a==='import')return importDialog();
 if(a==='asset')return openAsset(id);
 if(a==='new'&&here&&!isNoteFolder(node(here)))return addToProject();
 if(a==='resource')return newDoc(true);
 if(a==='add')return form('New folder',nameBox(),'Create',async()=>['folder',(await call('folder',{node:here,name:q('name').value})).node]);
 const actions={project:wizard,manage:organize,details:()=>{localStorage.removeItem('vi.writer.detailsFolded');details()},transfer,refs:references,linkedFiles,versionHistory,fileBatch:organizeFiles,ai};
 if(actions[a])return actions[a]();
 run(async()=>{
 if(a==='recover'){await call('recover',{id,rev:docs.find(d=>d.id===id).rev});toast('Restored to original location.');return go('trash')}
 if(a==='writerBack'){const [view,key]=navigation.at(-1)||(here?['folder',here]:['notes','']);return go(view,key,true)}
 if(a==='save')return save(true);
 if(a==='new'){
  const parent=project(here);
  const destination=parent&&!isNoteFolder(parent)?await projectFolder(parent.id,'Notes & Documents'):here;
  const created=await call('new',destination?{node:destination,meta:{type:'Text'}}:{});
  return go('edit',created.note.id);
 }
 if(a==='unpause'){await call('projectMeta',{node:id,paused:false});return go('folder',id)}
 if(a==='status'){active.meta.status=id;dirty();return go(id==='Active'?(here?'folder':'notes'):'archive',here)}
 if(a==='restore'){
 const target=Number(id);
 if(confirm('Restore this revision?')&&await save()){const r=await call('restore',{id:active.note.id,rev:active.note.rev,target,checkpoint:false});active=r;drawerId++;reindex(r);editor()}return}
 await go(a==='resume'?'edit':a,id)
 })
 };
 const openDestination=id=>run(()=>go(id?'folder':'notes',id));
 noteGuard={root,search,save,openNote:id=>spoken(()=>go('edit',id)),openFolder:id=>spoken(()=>go('folder',id)),openSection:id=>spoken(()=>go(id)),receive(r){if(active?.note.id===r.note.id&&!pending&&!saveJob&&q('b')){active.note=r.note;active.versions=r.versions;q('t').value=r.note.title;q('b').value=r.note.body;versions();counts();reindex(r);q('s').textContent='Saved · v'+r.note.rev}else if(!active)this.sync().catch(e=>toast(e.message))},openDestination,edit:ai,context:()=>active?.note.id||here||screen,destination:()=>here,
 noteDestination:async()=>{const p=project(here);if(isNoteFolder(p))return p.id;return p&&!isUniverse(p)?projectFolder(p.id,'Notes & Documents'):''},
 async sync(){if(!busy&&!active&&root.isConnected&&!dialog.open){await refresh();if(root.isConnected&&!active){if(screen==='hub')hub();else rows()}}},
 pending:()=>pending||saveJob||busy};
 const target=quickFolder;quickFolder=null;
 if(target!==null)openDestination(target);else run(()=>go('hub'))
}

// Assistant: choose what Vi checks. The request is an ordinary message, so it stays in the conversation.
function bindStoryCheck(){
 const actions=$('#composer .composer-actions');if(!actions)return;
 const button=document.createElement('button');button.type='button';button.className='button secondary';button.id='vi-check';
 button.title='Check project';button.setAttribute('aria-label','Check project');button.innerHTML=iconSvg('storyCheck');
 actions.prepend(button);
 button.onclick=async()=>{
  if(composerInput().value.trim()){toast('Send or clear your draft first.');return}
  if($('#vi-web')?.getAttribute('aria-pressed')==='true'){toast('Turn off Web search first.');return}
  let projects;
  try{projects=(await api('/api/writer',{method:'POST',body:JSON.stringify({op:'checkTargets'})})).projects}catch(e){toast(e.message);return}
  if(!projects.length){toast('Create a Writer project first.');return}
  const dialog=document.createElement('dialog');dialog.className='story-check-dialog';dialog.setAttribute('aria-label','Check project');
  dialog.innerHTML='<form method="dialog"><h2>Check project</h2><label>Project to check<select name="project"></select></label><label>What to check<select name="target"></select></label><p>Vi reports inconsistencies and changes nothing.</p><div><button type="button" class="button secondary" value="cancel">Cancel</button><button class="button primary" value="start">Start check</button></div></form>';
  const [project,target]=dialog.querySelectorAll('select');
  project.append(...projects.map(p=>new Option(p.name,p.name)));
  const fill=()=>{const p=projects.find(x=>x.name===project.value);
   target.replaceChildren(new Option('Whole project','Check project: '+p.name),...p.documents.map(d=>new Option(d.slice(p.name.length+3),'Check document: '+d)));
   for(const option of target.options)if(option.index)option.value=option.value.slice('Check document: '.length)};
  project.onchange=fill;fill();
  dialog.querySelector('[value=cancel]').onclick=()=>dialog.close();
  dialog.querySelector('form').onsubmit=()=>{
   composerInput().value=target.selectedIndex?'Check document: '+target.value:'Check project: '+project.value;
   setTimeout(()=>$('#composer')?.requestSubmit(),0);
  };
  dialog.onclose=()=>dialog.remove();
  document.body.append(dialog);dialog.showModal();
 };
}
function storyDocuments(message){
 const documents=(message.tool_actions||[]).flatMap(a=>a.documents||[]);
 if(!documents.length)return null;
 const row=document.createElement('div');row.className='story-documents';
 for(const d of documents){
  const open=document.createElement('button');open.type='button';open.className='button secondary';open.textContent='Open '+d.title;
  open.onclick=()=>window.viOpenResult({kind:'Document',id:d.id});row.append(open);
 }
 return row;
}
