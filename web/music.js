/* Persistent local music player. The audio element never belongs to #view. */
(() => {
 'use strict';
 // Each hold says whether it pauses the music (true) or only lowers it (false).
 const key='vi.music.player.v1',holds=new Map();
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const idOk=v=>typeof v==='string'&&/^[0-9a-f]{32}$/.test(v);
 const icons={
  music:'<path d="M9 18V5l12-2v13M9 18c0 2-5 3-5 0s5-5 5-2m12 0c0 2-5 3-5 0s5-5 5-2"/>',
  play:'<path d="m8 5 12 7-12 7z" fill="currentColor" stroke="none"/>',
  pause:'<path d="M9 5v14m6-14v14" stroke-width="2.5"/>',
  prev:'<path d="M5 5v14m14-14-11 7 11 7z" fill="currentColor"/>',next:'<path d="M19 5v14M5 5l11 7-11 7z" fill="currentColor"/>',
  shuffle:'<path d="M3 6h3c5 0 7 12 12 12h3m-4-4 4 4-4 4M3 18h3c5 0 7-12 12-12h3m-4-4 4 4-4 4"/>',
  repeat:'<path d="m17 2 4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4m14-1v2a3 3 0 0 1-3 3H3"/>',
  heart:'<path d="M20.8 8.6c0 4-8.8 9.5-8.8 9.5S3.2 12.6 3.2 8.6A4.4 4.4 0 0 1 12 7.7a4.4 4.4 0 0 1 8.8.9Z"/>',
  add:'<path d="M12 5v14M5 12h14"/>',list:'<path d="M3 6h12M3 12h12M3 18h8m7-5v8m-4-4h8"/>',
  close:'<path d="m6 6 12 12M18 6 6 18"/>',up:'<path d="m6 14 6-6 6 6"/>',down:'<path d="m6 10 6 6 6-6"/>',
  volume:'<path d="M3 9v6h4l5 4V5L7 9zm13-1a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/>',
  video:'<path d="M3 6h12v12H3zM15 10l6-4v12l-6-4"/>',
  full:'<path d="M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5"/>',
  folder:'<path d="M3 6h7l2 2h9v12H3z"/>',refresh:'<path d="M20 7v5h-5m5 0a8 8 0 1 0-2 6"/>'
 };
 const svg=n=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+icons[n]+'</svg>';
 const btn=(name,label,action,attrs='')=>'<button type="button" class="mp-icon" data-mp="'+esc(action)+'" aria-label="'+esc(label)+'" title="'+esc(label)+'" '+attrs+'>'+svg(name)+'</button>';
 const storage=(()=>{try{return JSON.parse(localStorage.getItem(key)||'{}')||{}}catch{return {}}})();
 const sanitize=t=>({id:t.id,title:String(t.title||'Untitled').slice(0,200),artist:String(t.artist||'Unknown artist').slice(0,200),album:String(t.album||'Unknown album').slice(0,200),available:t.available!==0});
 let queue=Array.isArray(storage.queue)?storage.queue.filter(t=>t&&idOk(t.id)).slice(0,2000).map(sanitize):[];
 let current=queue.find(t=>t.id===storage.current)||null;
 let resumeAt=Number.isFinite(storage.time)?Math.max(0,storage.time):0,volume=Number.isFinite(storage.volume)?Math.max(0,Math.min(1,storage.volume)):0.55;
 let shuffle=storage.shuffle===true,repeat=['off','all','one'].includes(storage.repeat)?storage.repeat:'off',pauseHidden=storage.pauseHidden===true;
 let videoPos=storage.videoPos&&Number.isFinite(storage.videoPos.x)&&Number.isFinite(storage.videoPos.y)?{x:storage.videoPos.x,y:storage.videoPos.y}:null,videoHidden=false,stage;
 let wanted=false,sourceId='',mediaId='',loadToken=0,lastSaved=0,history=[],visited=new Set(current?[current.id]:[]),failure='',audio,dock,panel,content,status;
 let meta={roots:[],playlists:[],count:0},view='tracks',filter={},query='',page=0,queuePage=0,result={items:[],total:0,page_size:60},queryJob=null,queryTimer=null,scanBusy=false,playlistTarget='',albumTarget='',playlistId='',rootsOpen=false;
 const fmt=n=>{n=Number.isFinite(n)?Math.max(0,Math.floor(n)):0;return Math.floor(n/60)+':'+String(n%60).padStart(2,'0')};
 function save(){try{localStorage.setItem(key,JSON.stringify({queue,current:current?.id||'',time:sourceId===current?.id&&audio?audio.currentTime:resumeAt,volume,shuffle,repeat,pauseHidden,videoPos}))}catch{}}
 function report(message){failure=message||'';if(status)status.textContent=failure;paint()}
 async function call(path,options={}){const r=await fetch(path,{cache:'no-store',...options,headers:options.body?{'Content-Type':'application/json'}:{}});let data={};try{data=await r.json()}catch{}if(!r.ok)throw Error(data.error?.message||'Music library unavailable.');return data}
 const write=data=>call('/api/music',{method:'POST',body:JSON.stringify(data)});
 function media(){
  if(!navigator.mediaSession)return;
  try{
   if(current&&mediaId!==current.id&&window.MediaMetadata){navigator.mediaSession.metadata=new window.MediaMetadata({title:current.title,artist:current.artist,album:current.album});mediaId=current.id}
   else if(!current&&mediaId){navigator.mediaSession.metadata=null;mediaId=''}
   navigator.mediaSession.playbackState=current?(audio.paused?'paused':'playing'):'none';
   if(Number.isFinite(audio.duration)&&audio.duration>0)navigator.mediaSession.setPositionState({duration:audio.duration,playbackRate:1,position:Math.min(audio.currentTime,audio.duration)});
   else navigator.mediaSession.setPositionState();
  }catch{}
 }
 function paint(){
  if(!dock||!audio)return;
  const title=dock.querySelector('.mp-track-title');title.textContent=current?.title||'Music';title.title=current?current.title+' · '+current.artist:'Open music library';
  const sub=dock.querySelector('.mp-track-sub');sub.textContent=pausing()&&wanted?(holds.has('hidden')?'Paused while hidden':'Paused for voice'):dock.dataset.ducked==='true'&&wanted?'Voice · 20%':current?.artist||'Local library';
  dock.dataset.playing=String(!audio.paused);
  stage.querySelector('.mp-video-grip').textContent=current?.title||'Video';
  for(const node of document.querySelectorAll('[data-mp="toggle"]')){
   const active=wanted&&!!current;
   node.innerHTML=svg(active?'pause':'play');node.title=active?'Pause music':'Play music';node.setAttribute('aria-label',node.title);
  }
  for(const node of document.querySelectorAll('[data-mp="shuffle"]'))node.setAttribute('aria-pressed',String(shuffle));
  for(const node of document.querySelectorAll('[data-mp="repeat"]')){node.setAttribute('aria-pressed',String(repeat!=='off'));node.title='Repeat: '+repeat;node.setAttribute('aria-label',node.title);node.innerHTML=svg('repeat')+(repeat==='one'?'<span class="mp-one">1</span>':'')}
  const duration=Number.isFinite(audio.duration)?audio.duration:0;
  for(const r of document.querySelectorAll('.mp-progress')){r.disabled=!duration;r.max=String(duration||1);if(document.activeElement!==r)r.value=String(duration?audio.currentTime:0)}
  for(const v of document.querySelectorAll('.mp-volume'))if(document.activeElement!==v)v.value=String(volume);
  const time=panel?.querySelector('.mp-time');if(time)time.textContent=fmt(audio.currentTime)+' / '+fmt(duration);
  if(panel){panel.querySelector('.mp-current-title').textContent=current?.title||'No track selected';panel.querySelector('.mp-current-sub').textContent=current?current.artist+' · '+current.album:'Select a track from your library';}
  media();
 }
 function seek(seconds){if(audio&&Number.isFinite(audio.duration)&&audio.duration>0)audio.currentTime=Math.max(0,Math.min(audio.duration,seconds));paint();save()}
 async function play(){
  if(!current){if(panel?.hidden)open();return}
  wanted=true;failure='';if(status)status.textContent='';
  if(pausing()){paint();return}
  const token=++loadToken;
  if(sourceId!==current.id){
   sourceId=current.id;audio.src='/api/music/stream/'+sourceId;
  }
  try{
   await audio.play();
   if(token!==loadToken||!wanted||pausing()) {if(!wanted||pausing())audio.pause();return}
  }catch(e){if(token===loadToken&&!pausing()){wanted=false;report('Could not play this track. Check the music folder, then retry.');}}
  paint();
 }
 function pause(){wanted=false;loadToken++;audio?.pause();paint();save()}
 // Audio focus is shared by all narrators, the recording preview and both mics.
 // Only the music transport changes "wanted". Temporary holds never change it.
 let foreground=null,request=null;
 const tracked=new WeakSet();
 const capturing=()=>holds.has('assistant-mic')||holds.has('widget-mic');
 const pausing=()=>[...holds.values()].includes(true);
 // The wake word ('ear') and voice chats, microphone turns included, never pause.
 const pauses=reason=>reason!=='ear'&&!reason.endsWith('-talk')
  &&!(reason.endsWith('-mic')&&(holds.has('assistant-talk')||holds.has('widget-talk')));
 function mix(){
  if(!audio)return;
  const ducked=(!!foreground&&!foreground.paused&&!foreground.ended)||[...holds.values()].includes(false);
  audio.volume=volume*(ducked?0.2:1);
  dock.dataset.ducked=String(ducked);
  paint();
 }
 function cancelSpeech(owner){
  if(request&&(!owner||request.owner===owner)){
   const pending=request;request=null;pending.controller.abort();
  }
 }
 function silence(){
  cancelSpeech();
  if(foreground){const old=foreground;foreground=null;old.pause()}
  mix();
 }
 function hold(reason,on){
  if(on){
   if(holds.has(reason))return;
   const stop=pauses(reason);holds.set(reason,stop);
   if(stop){loadToken++;audio?.pause()}
   if(capturing())silence();
  }else{
   if(!holds.delete(reason))return;
   if(!pausing()&&wanted&&current)play();
  }
  mix();paint();
 }
 function releaseVoice(voice){
  if(foreground!==voice)return;
  foreground=null;mix();
 }
 function claim(voice){
  if(capturing()){voice.pause();return false}
  if(foreground!==voice){
   const old=foreground;foreground=voice;old?.pause();
  }
  mix();return true;
 }
 function trackVoice(voice){
  if(tracked.has(voice))return;
  tracked.add(voice);
  const start=()=>{if(!voice.paused&&!voice.ended)claim(voice)};
  for(const name of ['play','playing'])voice.addEventListener(name,start);
  for(const name of ['pause','ended','error','emptied','abort'])voice.addEventListener(name,()=>{
   if(voice.paused||voice.ended||voice.error)releaseVoice(voice);
  });
  start();
 }
 async function startVoice(voice){
  if(!claim(voice))throw Error('Finish recording before playing voice audio.');
  try{const playing=voice.play();mix();await playing}
  catch(e){releaseVoice(voice);throw e}
 }
 async function synthesize(owner,text,voice){
  if(capturing())throw Error('Finish recording before playing voice audio.');
  silence();
  const ticket={owner,controller:new AbortController()};
  request=ticket;
  const timeout=setTimeout(()=>ticket.controller.abort(),90000);
  try{
   const response=await fetch('/api/voice/speech',{method:'POST',signal:ticket.controller.signal,
    headers:{'Content-Type':'application/json'},body:JSON.stringify({input:text.slice(0,20000),voice})});
   if(!response.ok){
    const data=await response.json().catch(()=>({}));
    throw Error(data.error?.message||'Kokoro is unavailable.');
   }
   const blob=await response.blob();
   return request===ticket&&!capturing()?blob:null;
  }catch(e){
   if(request!==ticket)return null;
   throw e.name==='AbortError'?Error('Voice synthesis timed out.'):e;
  }finally{clearTimeout(timeout);if(request===ticket)request=null}
 }
 window.viAudio=Object.freeze({hold,trackVoice,startVoice,releaseVoice,synthesize,cancelSpeech,capturing});
 function select(track,reset=true){
  if(!track||!idOk(track.id))return;
  loadToken++;audio.pause();sourceId='';audio.removeAttribute('src');audio.load();current=sanitize(track);resumeAt=0;visited.add(current.id);
  if(reset){history=[];visited=new Set([current.id])}
  save();paint();play();if(view==='queue'&&panel&&!panel.hidden)drawQueue();
 }
 function startPage(track){
  const rows=result.items.filter(t=>idOk(t.id)&&t.available!==0).map(sanitize);
  if(!rows.length)return report('No available tracks on this page.');
  queue=rows;select(track||rows[0]);save();
 }
 async function startCollection(){
  const originView=view,params=new URLSearchParams({mode:view,q:query,...filter,collection:'1'});if(view==='playlist')params.set('id',playlistId);
  const control=panel.querySelector('[data-mp="playpage"]');control.disabled=true;
  try{const data=await call('/api/music/tracks?'+params.toString());if(panel.hidden||view!==originView)return;const tracks=data.items.filter(t=>idOk(t.id)&&t.available!==0).map(sanitize);if(!tracks.length)return report('No available tracks.');queue=tracks;select(shuffle?tracks[Math.floor(Math.random()*tracks.length)]:tracks[0]);if(data.total>tracks.length)report('Queued '+tracks.length+' of '+data.total+' matching tracks.')}catch(e){report(e.message)}finally{control.disabled=false}
 }
 function enqueue(track){if(!queue.some(t=>t.id===track.id)){if(queue.length>=2000)return report('Queue limit reached.');queue.push(sanitize(track));save()}report('Added to queue.');if(view==='queue')drawQueue()}
 function next(auto=false){
  if(!current){if(queue.length)select(queue[0]);return}
  if(auto&&repeat==='one'){seek(0);play();return}
  let choice;
  if(shuffle){
   let pool=queue.filter(t=>!visited.has(t.id));
   if(!pool.length&&(repeat==='all'||!auto)){visited=new Set([current.id]);pool=queue.filter(t=>t.id!==current.id);if(!pool.length&&repeat==='all')pool=queue}
   choice=pool[Math.floor(Math.random()*pool.length)];
  }else{
   const i=queue.findIndex(t=>t.id===current.id);choice=queue[i+1]||(repeat==='all'?queue[0]:null);
  }
  if(choice){history.push(current.id);select(choice,false)}else if(auto){pause();seek(0)}else report('End of queue.');
 }
 function previous(){
  if(audio.currentTime>3){seek(0);return}
  let choice;
  if(shuffle&&history.length){const prior=history.pop();choice=queue.find(t=>t.id===prior)}
  else{const i=queue.findIndex(t=>t.id===current?.id);choice=queue[i-1]||(repeat==='all'?queue.at(-1):null)}
  if(choice)select(choice,false);else seek(0);
 }
 function toggle(){if(wanted)pause();else if(!current&&queue.length)select(queue[0]);else play()}
 function newPanel(){
  panel=document.createElement('section');panel.id='music-panel';panel.hidden=true;panel.setAttribute('role','region');panel.setAttribute('aria-labelledby','music-heading');
  panel.innerHTML='<header class="mp-head"><div><h2 id="music-heading">Music</h2><small>Local library</small></div>'+btn('close','Close music','close')+'</header><div class="mp-now"><span class="mp-cover">'+svg('music')+'</span><div class="mp-now-text"><strong class="mp-current-title">No track selected</strong><small class="mp-current-sub"></small></div><div class="mp-transport">'+btn('shuffle','Shuffle','shuffle','aria-pressed="false"')+btn('prev','Previous track','prev')+btn('play','Play music','toggle')+btn('next','Next track','next')+btn('repeat','Repeat: off','repeat','aria-pressed="false"')+'</div><label class="mp-volume-wrap">'+svg('volume')+'<input class="mp-volume" type="range" min="0" max="1" step="0.01" aria-label="Music volume"></label><div class="mp-seek"><input class="mp-progress" type="range" min="0" max="1" step="0.1" aria-label="Music progress"><span class="mp-time">0:00 / 0:00</span></div></div><nav class="mp-tabs" aria-label="Music views">'+[['tracks','Tracks'],['artists','Artists'],['albums','Albums'],['favorites','Favorites'],['playlists','Playlists'],['queue','Queue'],['folders','Folders']].map(([v,n])=>'<button type="button" data-mp="view:'+v+'" aria-pressed="false">'+n+'</button>').join('')+'</nav><div class="mp-tools"><input id="mp-search" type="search" aria-label="Search music" placeholder="Search title, artist, album…"><button type="button" class="button secondary" data-mp="playpage" title="Queue up to 2,000 matching tracks">Play all</button></div><div class="mp-status" role="status"></div><div class="mp-content"></div>';
  document.body.append(panel);content=panel.querySelector('.mp-content');status=panel.querySelector('.mp-status');
  panel.querySelector('#mp-search').addEventListener('input',e=>{query=e.target.value;page=0;clearTimeout(queryTimer);queryTimer=setTimeout(load,180)});
  panel.addEventListener('keydown',e=>{if(e.key==='Escape'){e.stopPropagation();close()}});
 }
 async function refreshMeta(){meta=await call('/api/music/meta')}
 function open(){if(!panel)return;if(!panel.hidden){close();return}panel.hidden=false;dock.querySelector('[data-mp="open"]').setAttribute('aria-expanded','true');placeVideo();paint();renderView();panel.querySelector('[data-mp="close"]').focus();refreshMeta().then(()=>{if(!panel.hidden){if(['folders','playlists'].includes(view)){if(!document.activeElement?.matches('input,select,textarea,[contenteditable]'))renderView()}else if(!meta.roots.length&&view==='tracks'&&!queue.length){view='folders';renderView()}}}).catch(e=>{if(!panel.hidden)report(e.message)})}
 function close(){if(!panel||panel.hidden)return;clearTimeout(queryTimer);queryJob?.abort();panel.hidden=true;placeVideo();dock.querySelector('[data-mp="open"]').setAttribute('aria-expanded','false');dock.querySelector('[data-mp="open"]').focus({preventScroll:true})}
 function volumePop(on){
  const pop=dock.querySelector('.mp-volume-pop'),button=dock.querySelector('[data-mp="volume"]');
  pop.hidden=!on;button.setAttribute('aria-expanded',String(on));
  if(on){const slider=pop.querySelector('input');slider.value=String(volume);slider.focus()}
 }
 async function browse(button){
  button.disabled=true;
  try{const {path}=await write({op:'pick_folder'});if(path){rootsOpen=true;await mutate({op:'add_root',path})}}
  catch(e){report(e.message)}finally{if(button.isConnected)button.disabled=false}
 }
 // One media element: it plays sound for every format and shows the picture when there is one.
 function placeVideo(){
  if(!stage)return;
  const floating=panel.hidden,target=floating?document.body:panel,picture=audio.videoWidth>0;
  if(stage.parentNode!==target){
   if(floating)target.append(stage);else target.insertBefore(stage,panel.querySelector('.mp-now'));
  }
  stage.classList.toggle('mp-video-floating',floating);
  stage.hidden=!picture||videoHidden;
  dock.querySelector('[data-mp="showvideo"]').hidden=!picture||!videoHidden;
  if(stage.hidden&&document.fullscreenElement===stage)document.exitFullscreen().catch(()=>{});
  stage.style.left=stage.style.top=stage.style.right=stage.style.bottom='';
  if(floating&&videoPos&&!stage.hidden)setPosition(videoPos.x,videoPos.y);
 }
 function setPosition(x,y){
  const clamp=(v,max)=>Math.max(0,Math.min(v,max));
  x=clamp(x,window.innerWidth-stage.offsetWidth);y=clamp(y,window.innerHeight-stage.offsetHeight-stage.querySelector('.mp-video-bar').offsetHeight);
  Object.assign(stage.style,{left:x+'px',top:y+'px',right:'auto',bottom:'auto'});
  return {x,y};
 }
 function fullscreen(){
  const done=document.fullscreenElement===stage?document.exitFullscreen():stage.requestFullscreen();
  done.catch(()=>report('Full screen is unavailable.'));
 }
 function movable(){return !panel||panel.hidden&&document.fullscreenElement!==stage}
 function buildStage(){
  stage=document.createElement('div');stage.id='music-video';stage.hidden=true;stage.setAttribute('role','group');stage.setAttribute('aria-label','Video player');
  stage.innerHTML='<div class="mp-video-bar"><button type="button" class="mp-video-grip" aria-label="Move video window" title="Drag, or use the arrow keys">Video</button>'+btn('play','Play music','toggle')+btn('full','Full screen','fullscreen')+btn('close','Hide video','hidevideo')+'</div>';
  stage.prepend(audio);document.body.append(stage);
  // Full screen has no hover to leave, so the controls go when the mouse rests.
  let rest;
  stage.addEventListener('pointermove',()=>{
   if(document.fullscreenElement!==stage)return;
   stage.classList.add('mp-video-active');clearTimeout(rest);rest=setTimeout(()=>stage.classList.remove('mp-video-active'),2500);
  });
  stage.addEventListener('click',action);
  audio.addEventListener('dblclick',fullscreen);
  for(const event of ['loadedmetadata','resize','emptied'])audio.addEventListener(event,placeVideo);
  window.addEventListener('resize',placeVideo);
  document.addEventListener('fullscreenchange',()=>{
   const button=stage.querySelector('[data-mp="fullscreen"]'),label=document.fullscreenElement===stage?'Exit full screen':'Full screen';
   button.title=label;button.setAttribute('aria-label',label);stage.classList.remove('mp-video-active');placeVideo();
  });
  const grip=stage.querySelector('.mp-video-grip');
  let drag=null;
  grip.addEventListener('pointerdown',e=>{
   if(!movable()||e.button)return;
   const box=stage.getBoundingClientRect();drag={x:e.clientX-box.x,y:e.clientY-box.y};grip.setPointerCapture(e.pointerId);
  });
  grip.addEventListener('pointermove',e=>{if(drag)videoPos=setPosition(e.clientX-drag.x,e.clientY-drag.y)});
  for(const event of ['pointerup','pointercancel'])grip.addEventListener(event,()=>{if(drag){drag=null;save()}});
  grip.addEventListener('keydown',e=>{
   const step={ArrowLeft:[-20,0],ArrowRight:[20,0],ArrowUp:[0,-20],ArrowDown:[0,20]}[e.key];
   if(!step||!movable())return;
   e.preventDefault();const box=stage.getBoundingClientRect();videoPos=setPosition(box.x+step[0],box.y+step[1]);save();
  });
 }
 function renderView(){
  if(panel.hidden)return;
  for(const b of panel.querySelectorAll('.mp-tabs button'))b.setAttribute('aria-pressed',String(b.dataset.mp==='view:'+view||(view==='playlist'&&b.dataset.mp==='view:playlists')));
  const tools=panel.querySelector('.mp-tools');tools.hidden=['queue','folders','playlists'].includes(view);
  panel.querySelector('[data-mp="playpage"]').hidden=['artists','albums'].includes(view);
  panel.querySelector('#mp-search').value=query;
  if(view==='queue'){queryJob?.abort();content.removeAttribute('aria-busy');drawQueue();return}
  if(view==='folders'){queryJob?.abort();content.removeAttribute('aria-busy');drawFolders();return}
  if(view==='playlists'){queryJob?.abort();content.removeAttribute('aria-busy');drawPlaylists();return}
  load();
 }
 function empty(message){return '<p class="mp-empty">'+esc(message)+'</p>'}
 function trackRow(t){
  const unavailable=t.available===0;
  return '<li class="mp-row" data-track="'+t.id+'"><button type="button" class="mp-song" data-mp="track:'+t.id+'" '+(unavailable?'disabled':'')+'><span class="mp-song-icon">'+svg('play')+'</span><span><strong>'+esc(t.title)+'</strong><small>'+esc(t.artist)+' · '+esc(t.album)+(unavailable?' · Missing':'')+'</small></span></button><div class="mp-row-actions">'+btn('heart',t.favorite?'Remove favorite':'Add favorite','favorite:'+t.id,'aria-pressed="'+!!t.favorite+'"')+btn('add','Add to queue','enqueue:'+t.id,unavailable?'disabled':'')+btn('list','Add to playlist','playlistpick:'+t.id)+(view==='playlist'?btn('up','Move up in playlist','playlistup:'+t.id)+btn('down','Move down in playlist','playlistdown:'+t.id)+btn('close','Remove from playlist','playlistremove:'+t.id):'')+'</div></li>';
 }
 function paging(){return '<footer class="mp-paging"><span>'+result.total+' result'+(result.total===1?'':'s')+'</span><button type="button" data-mp="pageprev" '+(!page?'disabled':'')+'>Previous</button><button type="button" data-mp="pagenext" '+((page+1)*result.page_size>=result.total?'disabled':'')+'>Next</button></footer>'}
 function drawTracks(){
  const grouping=view==='artists'||view==='albums';
  const prefix=Object.keys(filter).length?'<div class="mp-filter">'+esc(Object.values(filter).join(' · '))+' <button type="button" data-mp="clearfilter">Clear filter</button></div>':view==='playlist'?'<div class="mp-filter">'+esc(meta.playlists.find(p=>p.id===playlistId)?.name||'Playlist')+' <button type="button" data-mp="view:playlists">Back</button></div>':'';
  const rows=grouping?result.items.map((g,i)=>'<li class="mp-group-row"><button type="button" class="mp-group" data-mp="group:'+i+'"><strong>'+esc(view==='artists'?g.artist:g.album)+'</strong><small>'+esc(view==='albums'?g.artist+' · ':'')+g.tracks+' tracks</small></button>'+(view==='albums'?btn('list','Add album to playlist','albumpick:'+i):'')+'</li>').join(''):result.items.map(trackRow).join('');
  content.innerHTML=prefix+(playlistTarget||albumTarget?playlistEditor():'')+(rows?'<ul class="mp-list">'+rows+'</ul>':empty('No tracks found. Add folders or change your search.'))+paging();
 }
 function playlistEditor(){
  const t=result.items.find(x=>x.id===playlistTarget);
  return '<form class="mp-add-playlist"><label>Add '+esc(albumTarget||t?.title||'track')+' to playlist<select name="playlist" required>'+meta.playlists.map(p=>'<option value="'+p.id+'">'+esc(p.name)+'</option>').join('')+'</select></label><button class="button secondary" type="submit" '+(!meta.playlists.length?'disabled':'')+'>Add</button><button class="button secondary" type="button" data-mp="cancelplaylist">Cancel</button>'+(!meta.playlists.length?'<button type="button" class="button secondary" data-mp="view:playlists">Create playlist</button>':'')+'</form>';
 }
 async function load(){
  if(!panel||panel.hidden||document.hidden||['queue','folders','playlists'].includes(view))return;
  queryJob?.abort();const job=queryJob=new AbortController();
  const params=new URLSearchParams({mode:view,q:query,page:String(page),...filter});if(view==='playlist')params.set('id',playlistId);
  content.setAttribute('aria-busy','true');
  try{const r=await call('/api/music/tracks?'+params.toString(),{signal:job.signal});if(job.signal.aborted||panel.hidden)return;result=r;drawTracks()}
  catch(e){if(!job.signal.aborted){content.innerHTML=empty(e.message)+'<button type="button" class="button secondary" data-mp="retry">Retry</button>'}}
  finally{if(queryJob===job)content.removeAttribute('aria-busy')}
 }
 function drawFolders(){
  if(panel.hidden)return;
  content.innerHTML='<p class="mp-hint">Add your music folders, including an external drive. MP3, FLAC and MP4 audio files are indexed. Scanning never changes your files.</p><form class="mp-folder-form"><label>Folder path<input name="path" required placeholder="/run/media/system/R2D2/…" maxlength="4096"></label><button type="button" class="button secondary" data-mp="browse" '+(scanBusy?'disabled':'')+'>'+svg('folder')+'Browse…</button><button type="submit" class="button secondary" '+(scanBusy?'disabled':'')+'>Add folder</button></form><div class="mp-folder-top"><strong>'+meta.count+' indexed tracks</strong><button type="button" class="button secondary" data-mp="scan" '+(scanBusy||!meta.roots.length?'disabled':'')+'>'+svg('refresh')+(scanBusy?'Scanning…':'Scan folders')+'</button></div>'+(meta.roots.length?'<details class="mp-roots"'+(rootsOpen?' open':'')+'><summary>Indexed folders ('+meta.roots.length+')</summary><ul class="mp-list">'+meta.roots.map(r=>'<li class="mp-row"><div class="mp-folder-name"><strong>'+esc(r.path)+'</strong><small>'+r.tracks+' tracks · '+(r.online?'Connected':'Folder unavailable')+'</small></div>'+btn('close','Remove folder','removeroot:'+r.id,scanBusy?'disabled':'')+'</li>').join('')+'</ul></details>':empty('No music folders yet.'))+'<label class="mp-pref"><input type="checkbox" id="mp-pause-hidden" '+(pauseHidden?'checked':'')+'> Pause music when Studio is hidden</label><p class="mp-hint">Music plays at 20% of your volume during narration and pauses for recording or voice chat.</p>';
 }
 function drawPlaylists(){content.innerHTML='<form class="mp-playlist-form"><label>Playlist name<input name="name" required maxlength="120" placeholder="New playlist"></label><button type="submit" class="button secondary">Create</button></form>'+(meta.playlists.length?'<ul class="mp-list">'+meta.playlists.map(p=>'<li class="mp-row"><button type="button" class="mp-song" data-mp="playlist:'+p.id+'"><span class="mp-song-icon">'+svg('list')+'</span><span><strong>'+esc(p.name)+'</strong><small>'+p.tracks+' tracks</small></span></button><button type="button" class="button secondary" data-mp="rename:'+p.id+'">Rename</button>'+btn('close','Delete playlist','deleteplaylist:'+p.id)+'</li>').join('')+'</ul>':empty('No playlists yet. Create one, then add tracks using the playlist icon.'))}
 function drawQueue(){
  if(panel.hidden)return;
  queuePage=Math.max(0,Math.min(queuePage,Math.ceil(queue.length/60)-1));const offset=queuePage*60;
  content.innerHTML='<div class="mp-folder-top"><strong>'+queue.length+' queued tracks</strong><button type="button" class="button secondary" data-mp="clearqueue" '+(!queue.length?'disabled':'')+'>Clear queue</button></div>'+(queue.length?'<ul class="mp-list">'+queue.slice(offset,offset+60).map((t,index)=>{const i=index+offset;return '<li class="mp-row '+(t.id===current?.id?'mp-selected':'')+'"><button type="button" class="mp-song" data-mp="queueplay:'+i+'"><span class="mp-song-icon">'+svg('play')+'</span><span><strong>'+esc(t.title)+'</strong><small>'+esc(t.artist)+'</small></span></button><div class="mp-row-actions">'+btn('up','Move queue track up','queueup:'+i,i===0?'disabled':'')+btn('down','Move queue track down','queuedown:'+i,i===queue.length-1?'disabled':'')+btn('close','Remove from queue','queueremove:'+i)+'</div></li>'}).join('')+'</ul><footer class="mp-paging"><span>Page '+(queuePage+1)+'</span><button type="button" data-mp="queuepageprev" '+(!queuePage?'disabled':'')+'>Previous</button><button type="button" data-mp="queuepagenext" '+((offset+60>=queue.length)?'disabled':'')+'>Next</button></footer>':empty('Your queue is empty. Play or add a track from the library.'));
 }
 async function mutate(payload){try{await write(payload);await refreshMeta();if(!panel.hidden)renderView();report('')}catch(e){report(e.message)}}
 async function addAlbum(playlist,album){
  try{
   const {added}=await write({op:'playlist_add_album',playlist,album});await refreshMeta();if(!panel.hidden)renderView();
   report(added+' track'+(added===1?'':'s')+' added to the playlist.');
  }catch(e){report(e.message)}
 }
 async function scan(){
  if(scanBusy)return;scanBusy=true;report('Scanning music folders…');if(view==='folders')drawFolders();
  try{
   const data=await write({op:'scan'});await refreshMeta();
   const totals=data.results.reduce((acc,r)=>({added:acc.added+r.added,updated:acc.updated+r.updated,unchanged:acc.unchanged+r.unchanged,errors:acc.errors+r.errors}),{added:0,updated:0,unchanged:0,errors:0});
   report(totals.added+' added · '+totals.updated+' updated · '+totals.unchanged+' unchanged'+(totals.errors?' · '+totals.errors+' scan issues; offline indexes kept':''));
  }catch(e){report(e.message)}finally{scanBusy=false;if(!panel.hidden)renderView()}
 }
 async function action(e){
  const button=e.target.closest('[data-mp]');if(!button||button.disabled)return;
  const [op,arg]=button.dataset.mp.split(':');
  if(content?.getAttribute('aria-busy')==='true'&&(content.contains(button)||op==='playpage'))return;
  if(op==='open')return open();if(op==='close')return close();
  if(op==='volume')return volumePop(dock.querySelector('.mp-volume-pop').hidden);
  if(op==='browse')return browse(button);
  if(op==='fullscreen')return fullscreen();
  if(op==='hidevideo'||op==='showvideo'){videoHidden=op==='hidevideo';return placeVideo()}
  if(op==='toggle')return toggle();if(op==='prev')return previous();if(op==='next')return next();
  if(op==='shuffle'){shuffle=!shuffle;history=[];visited=new Set(current?[current.id]:[]);save();paint();return}
  if(op==='repeat'){repeat=({off:'all',all:'one',one:'off'})[repeat];save();paint();return}
  if(op==='view'){view=arg;page=0;queuePage=0;query='';filter={};playlistTarget=albumTarget='';report('');renderView();return}
  if(op==='retry')return load();
  if(op==='scan')return scan();
  if(op==='clearfilter'){filter={};page=0;return load()}
  if(op==='pageprev'||op==='pagenext'){page=Math.max(0,page+(op==='pagenext'?1:-1));return load()}
  if(op==='group'){const g=result.items[Number(arg)];if(!g)return;filter={artist:g.artist,...(view==='albums'?{album:g.album}:{})};view='tracks';page=0;query='';return renderView()}
  if(op==='playlist'){playlistId=arg;view='playlist';filter={};query='';page=0;return renderView()}
  if(op==='playpage')return startCollection();
  const t=result.items.find(x=>x.id===arg);
  if(op==='track'&&t)return startPage(t);
  if(op==='enqueue'&&t)return enqueue(t);
  if(op==='favorite'&&t)return mutate({op:'favorite',id:arg,value:!t.favorite});
  if(op==='playlistpick'&&t){playlistTarget=arg;albumTarget='';await refreshMeta().catch(e=>report(e.message));if(!panel.hidden)drawTracks();return}
  if(op==='albumpick'){const g=result.items[Number(arg)];if(!g)return;albumTarget=g.album;playlistTarget='';await refreshMeta().catch(e=>report(e.message));if(!panel.hidden)drawTracks();return}
  if(op==='cancelplaylist'){playlistTarget=albumTarget='';return drawTracks()}
  if(op==='playlistremove')return mutate({op:'playlist_remove',playlist:playlistId,id:arg});
  if(op==='playlistup'||op==='playlistdown')return mutate({op:'playlist_move',playlist:playlistId,id:arg,direction:op==='playlistup'?'up':'down'});
  if(op==='removeroot'&&window.confirm('Remove this folder from the music index? Music files will not be deleted.'))return mutate({op:'remove_root',id:arg});
  if(op==='deleteplaylist'&&window.confirm('Delete this playlist? Music files will not be deleted.'))return mutate({op:'delete_playlist',playlist:arg});
  if(op==='rename'){const name=window.prompt('Rename playlist',meta.playlists.find(p=>p.id===arg)?.name||'');if(name?.trim())return mutate({op:'rename_playlist',playlist:arg,name})}
  if(op==='clearqueue'){queue=[];pause();current=null;sourceId='';resumeAt=0;audio.removeAttribute('src');audio.load();save();paint();drawQueue();return}
  if(op==='queuepageprev'||op==='queuepagenext'){queuePage+=op==='queuepagenext'?1:-1;return drawQueue()}
  if(op.startsWith('queue')){
   const i=Number(arg),track=queue[i];if(!track)return;
   if(op==='queueplay')return select(track);
   if(op==='queueremove'){queue.splice(i,1);if(current?.id===track.id){pause();current=null;sourceId='';resumeAt=0;audio.removeAttribute('src');audio.load()}}
   else{const j=i+(op==='queueup'?-1:1);if(j>=0&&j<queue.length)[queue[i],queue[j]]=[queue[j],queue[i]]}
   save();paint();drawQueue();
  }
 }
 function submit(e){
  const form=e.target;if(!form.matches('.mp-folder-form,.mp-playlist-form,.mp-add-playlist'))return;e.preventDefault();
  const data=new FormData(form),button=form.querySelector('[type=submit]');button.disabled=true;
  const finish=()=>{if(button.isConnected)button.disabled=false};
  if(form.matches('.mp-folder-form')){rootsOpen=true;mutate({op:'add_root',path:data.get('path')}).then(finish);return}
  if(form.matches('.mp-playlist-form')){mutate({op:'create_playlist',name:data.get('name')}).then(finish);return}
  if(albumTarget){const album=albumTarget;albumTarget='';addAlbum(data.get('playlist'),album).then(finish);return}
  const id=playlistTarget;playlistTarget='';mutate({op:'playlist_add',playlist:data.get('playlist'),id}).then(finish);
 }
 function boot(){
  if(dock)return;
  dock=document.querySelector('#music-slot');if(!dock)return;
  dock.innerHTML='<button type="button" class="mp-library" data-mp="open" aria-controls="music-panel" aria-expanded="false" aria-label="Open music library" title="Music library">'+svg('music')+'<span><strong class="mp-track-title">Music</strong><small class="mp-track-sub">Local library</small></span></button><div class="mp-mini-controls">'+btn('prev','Previous track','prev')+btn('play','Play music','toggle')+btn('next','Next track','next')+btn('video','Show video','showvideo','hidden')+btn('volume','Volume','volume','aria-expanded="false" aria-controls="mp-volume-pop"')+'</div><div id="mp-volume-pop" class="mp-volume-pop" hidden><input class="mp-volume" type="range" min="0" max="1" step="0.01" aria-label="Music volume" value="'+volume+'"></div><input class="mp-progress mp-mini-progress" type="range" min="0" max="1" step="0.1" aria-label="Music progress">';
  audio=document.createElement('video');audio.id='vi-music-audio';audio.preload='none';audio.playsInline=true;audio.volume=volume;
  newPanel();buildStage();dock.addEventListener('click',action);panel.addEventListener('click',action);panel.addEventListener('submit',submit);
  panel.addEventListener('toggle',e=>{if(e.target.matches('.mp-roots'))rootsOpen=e.target.open},true);
  const input=e=>{
   if(e.target.matches('.mp-progress'))seek(Number(e.target.value));
   if(e.target.matches('.mp-volume')){volume=Number(e.target.value);mix();save()}
   if(e.target.id==='mp-pause-hidden'){pauseHidden=e.target.checked;save();hold('hidden',pauseHidden&&document.hidden)}
  };
  dock.addEventListener('input',input);panel.addEventListener('input',input);
  audio.addEventListener('loadedmetadata',()=>{if(resumeAt&&Number.isFinite(audio.duration)){audio.currentTime=Math.min(resumeAt,Math.max(0,audio.duration-0.1));resumeAt=0}paint()});
  audio.addEventListener('timeupdate',()=>{if(Date.now()-lastSaved>5000){lastSaved=Date.now();save()}if(!document.hidden)paint()});
  for(const event of ['play','pause','durationchange'])audio.addEventListener(event,()=>{if(event==='play'&&pausing())audio.pause();paint();save()});
  audio.addEventListener('ended',()=>{if(wanted)next(true)});
  audio.addEventListener('error',()=>{if(sourceId){wanted=false;sourceId='';resumeAt=audio.currentTime||0;report('Track unavailable. Reconnect its folder or scan the library.')}}); 
  document.addEventListener('visibilitychange',()=>{hold('hidden',pauseHidden&&document.hidden);if(document.hidden){queryJob?.abort();clearTimeout(queryTimer)}else{paint();if(!panel.hidden)renderView()}});
  document.addEventListener('click',e=>{if(!e.target.closest('#mp-volume-pop,[data-mp="volume"]'))volumePop(false)},true);
  dock.addEventListener('keydown',e=>{if(e.key==='Escape'&&!dock.querySelector('.mp-volume-pop').hidden){e.stopPropagation();volumePop(false);dock.querySelector('[data-mp="volume"]').focus()}});
  document.addEventListener('click',e=>{if(!panel.hidden&&!panel.contains(e.target)&&!dock.contains(e.target)&&e.target.closest('[data-route]'))close()});
  window.addEventListener('pagehide',save);
  if(navigator.mediaSession){
   const handlers={play:()=>play(),pause,previoustrack:previous,nexttrack:()=>next(),seekto:d=>seek(d.seekTime),seekbackward:d=>seek(audio.currentTime-(d.seekOffset||10)),seekforward:d=>seek(audio.currentTime+(d.seekOffset||10)),stop:pause};
   for(const [name,fn] of Object.entries(handlers))try{navigator.mediaSession.setActionHandler(name,fn)}catch{}
  }
  mix();
 }
 function setVolume(value){
  volume=Math.round(Math.max(0,Math.min(1,value))*100)/100;
  for(const v of document.querySelectorAll('.mp-volume'))v.value=String(volume);
  mix();save();
 }
 let muted=0,playRequest=0;
 async function playNamed({kind,id,name,artist}){
  const filter=kind==='Playlist'?{mode:'playlist',id}:kind==='Album'?{mode:'tracks',album:name,...(artist?{artist}:{})}:kind==='Artist'?{mode:'tracks',artist:name}:{mode:'tracks',q:name};
  const request=++playRequest,data=await call('/api/music/tracks?'+new URLSearchParams({...filter,collection:'1'}));
  if(request!==playRequest)return;
  let tracks=data.items.filter(t=>idOk(t.id)&&t.available!==0);
  if(kind==='Track')tracks=tracks.filter(t=>t.id===id);
  if(!tracks.length)throw Error('No available track for '+name+'.');
  queue=tracks.map(sanitize);select(shuffle&&kind!=='Track'?queue[Math.floor(Math.random()*queue.length)]:queue[0]);save();
 }
 function command(name){
  if(typeof name==='object'){
   if('volume' in name)return setVolume(name.volume/100);
   return playNamed(name);
  }
  if(name==='volume up')return setVolume(volume+0.1);
  if(name==='volume down')return setVolume(volume-0.1);
  if(name==='mute'){if(volume){muted=volume;setVolume(0)}return}
  if(name==='unmute'){if(!volume)setVolume(muted||0.55);return}
  if(name==='pause'){pause();return}
  if(name==='play'){if(!current&&queue.length)select(queue[0]);else play();return}
  if(name==='next')next();else if(name==='previous')previous();
 }
 window.viMusic=Object.freeze({boot,hold,trackVoice,command});
})();
