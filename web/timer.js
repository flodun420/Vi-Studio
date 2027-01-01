// The timer of the clock: a countdown that stays in front of every Vi Studio window.
(()=>{
 'use strict';
 const KEY='vi.timer.v1',PRESETS=[5,10,15,30],BEEP_EVERY=3000,RING_FOR=60000;
 // {endsAt,left,ringing} in milliseconds. Running: endsAt. Paused: left. Null: no timer.
 let state=read(),panelOpen=false,anchor=null,tick=0,beeping=0,sound=null,drawn='';
 const root=document.createElement('div');
 root.id='vi-timer';root.popover='manual';
 const dialogs=[...document.querySelectorAll('dialog[open]')];

 function read(){
  try{
   const s=JSON.parse(localStorage.getItem(KEY));
   const end=s.endsAt===null||Number.isFinite(s.endsAt);
   if(!end||!Number.isFinite(s.left)||s.left<0||typeof s.ringing!=='boolean')return null;
   return s.ringing||s.endsAt!==null||s.left>0?s:null;
  }catch{return null}
 }
 function save(next){
  state=next;
  try{if(state)localStorage.setItem(KEY,JSON.stringify(state));else localStorage.removeItem(KEY)}catch{/* Kept for this page only. */}
 }
 const mode=()=>!state?'idle':state.ringing?'ringing':state.endsAt===null?'paused':'running';
 const remaining=()=>state.endsAt===null?state.left:Math.max(0,state.endsAt-Date.now());
 function format(ms){
  const s=Math.ceil(ms/1000),two=n=>String(n).padStart(2,'0'),h=Math.floor(s/3600),m=Math.floor(s/60)%60;
  return (h?h+':'+two(m):m)+':'+two(s%60);
 }

 // The beep: three short tones, no audio file. A test can put its own in window.viTimerBeep.
 function tones(){
  try{
   sound??=new AudioContext();
   sound.resume().catch(()=>{});
   for(let i=0;i<3;i++){
    const note=sound.createOscillator(),volume=sound.createGain(),at=sound.currentTime+i*.2;
    note.frequency.value=880;volume.gain.value=.15;
    note.connect(volume).connect(sound.destination);note.start(at);note.stop(at+.12);
   }
  }catch{/* No sound card: "Time's up" stays on screen. */}
 }
 function silence(){
  clearInterval(beeping);beeping=0;
  sound?.close().catch(()=>{});sound=null;
 }
 function ring(){
  const from=Date.now(),beep=()=>(window.viTimerBeep||tones)();
  beep();
  beeping=setInterval(()=>{if(Date.now()-from>=RING_FOR)silence();else beep()},BEEP_EVERY);
 }

 // Runs the countdown: the time left always comes from the end time, never from a count of ticks.
 function update(){
  if(mode()==='running'&&remaining()===0){save({endsAt:state.endsAt,left:0,ringing:true});ring();draw();return}
  const text=state&&!state.ringing?format(remaining()):'';
  for(const node of root.querySelectorAll('[data-timer-left]'))if(node.textContent!==text)node.textContent=text;
 }
 function follow(){
  clearInterval(tick);tick=0;
  if(mode()==='running')tick=setInterval(update,250);
 }
 function change(next){
  silence();save(next);follow();draw();
 }
 const run=ms=>change({endsAt:Date.now()+ms,left:ms,ringing:false});

 const button=(action,label,kind='secondary')=>'<button type="button" class="button '+kind+'" data-timer="'+action+'">'+label+'</button>';
 function panel(){
  const now=mode();
  // The time left is the chip's, under the panel.
  if(now==='running'||now==='paused')return '<div class="vt-row">'+
   (now==='running'?button('pause','Pause','primary'):button('resume','Resume','primary'))+button('reset','Reset')+'</div>';
  return '<div class="vt-row">'+PRESETS.map(n=>button('preset:'+n,n+' min')).join('')+'</div>'+
   '<form class="vt-row" novalidate><label>Minutes <input name="minutes" inputmode="numeric" autocomplete="off"></label><button type="submit" class="button primary">Start</button></form>'+
   '<p class="vt-error" role="alert" hidden></p>';
 }
 function chip(){
  if(!state)return '';
  if(state.ringing)return '<div class="vt-chip vt-done"><span role="alert">Time\'s up</span>'+button('dismiss','Dismiss','primary')+'</div>';
  return '<div class="vt-chip"><button type="button" data-timer="open" data-timer-left title="Open the timer · Drag it or use the arrow keys to move it"></button></div>';
 }
 // Rebuilt only when what it offers changes, so that typing and focus are left alone.
 function draw(){
  const next=(panelOpen?'panel:':'')+mode();
  if(next!==drawn){
   const held=root.contains(document.activeElement);
   drawn=next;
   root.innerHTML=(panelOpen?'<div class="vt-panel" role="group" aria-label="Timer">'+panel()+'</div>':'')+chip();
   place();
   if(held)focusInside();
  }else place();
  arrange();
  update();
 }
 function focusInside(){
  (root.querySelector('input')||root.querySelector('button:not([data-timer=open])')||root.querySelector('button'))?.focus();
 }

 // Where the user put it: the share of the free width and height before the time left, so that an edge stays an edge
 // in a window of another size. Null: its usual place, in timer.css.
 const PLACE_KEY='vi.timer.place.v1',EDGE=8,STEP=20;
 let spot=readSpot(),held=null,moved=false;
 function readSpot(){
  try{
   const {x,y}=JSON.parse(localStorage.getItem(PLACE_KEY));
   return [x,y].every(n=>Number.isFinite(n)&&n>=0&&n<=1)?{x,y}:null;
  }catch{return null}
 }
 function saveSpot(){
  try{localStorage.setItem(PLACE_KEY,JSON.stringify(spot))}catch{/* Kept for this page only. */}
 }
 // The time left, or the size it will have while only the panel shows.
 const chipBox=()=>root.querySelector('.vt-chip')?.getBoundingClientRect()||{width:86,height:46};
 const room=({width,height})=>({x:Math.max(1,innerWidth-width-2*EDGE),y:Math.max(1,innerHeight-height-2*EDGE)});
 function moveTo(left,top){
  const free=room(chipBox()),share=(at,most)=>Math.min(1,Math.max(0,(at-EDGE)/most));
  spot={x:share(left,free.x),y:share(top,free.y)};
  arrange();
 }
 // Held by its nearest edges: the panel opens towards the middle and the time left does not move.
 function arrange(){
  if(!spot||!root.isConnected)return;
  const free=room(chipBox()),x=EDGE+spot.x*free.x,y=EDGE+spot.y*free.y,right=spot.x>.5,low=spot.y>.5;
  Object.assign(root.style,{
   left:right?'auto':x+'px',right:right?2*EDGE+free.x-x+'px':'auto',
   top:low?'auto':y+'px',bottom:low?2*EDGE+free.y-y+'px':'auto',
   flexDirection:low?'column':'column-reverse',alignItems:right?'flex-end':'flex-start',translate:'none'
  });
  // A panel wider or higher than what is left on its side is brought back inside.
  const box=root.getBoundingClientRect(),back=(from,to,most)=>Math.max(EDGE-from,Math.min(0,most-EDGE-to));
  root.style.translate=back(box.left,box.right,innerWidth)+'px '+back(box.top,box.bottom,innerHeight)+'px';
 }
 root.addEventListener('pointerdown',e=>{
  moved=false;
  if(e.button!==0||!e.target.closest('.vt-chip'))return;
  const box=chipBox();
  held={id:e.pointerId,x:e.clientX,y:e.clientY,left:box.left,top:box.top};
 });
 // Once the timer has left, the browser would drag the widget that was under it and end the move.
 root.addEventListener('mousedown',e=>{
  if(e.button!==0||!e.target.closest('.vt-chip'))return;
  e.preventDefault();e.target.closest('button')?.focus();
 });
 document.addEventListener('pointermove',e=>{
  if(held?.id!==e.pointerId)return;
  const across=e.clientX-held.x,down=e.clientY-held.y;
  // A few pixels are still a click.
  if(!moved&&Math.hypot(across,down)<5)return;
  if(!moved){moved=true;root.setPointerCapture(e.pointerId);root.classList.add('vt-moving')}
  moveTo(held.left+across,held.top+down);
 },true);
 for(const type of ['pointerup','pointercancel'])document.addEventListener(type,e=>{
  if(held?.id!==e.pointerId)return;
  held=null;root.classList.remove('vt-moving');
  if(moved)saveSpot();
 },true);
 window.addEventListener('resize',arrange);

 // A modal window makes everything outside it unclickable: the timer goes inside the top one.
 function place(){
  if(!state&&!panelOpen){root.remove();return}
  const host=dialogs.findLast(d=>d.isConnected&&d.matches(':modal'))||document.body;
  if(root.parentElement===host&&root.matches(':popover-open'))return;
  const focused=root.contains(document.activeElement)?document.activeElement:null;
  host.append(root);root.showPopover();arrange();focused?.focus();
 }
 new MutationObserver(changes=>{
  for(const {type,target} of changes){
   if(type!=='attributes'||target.tagName!=='DIALOG')continue;
   const at=dialogs.indexOf(target);
   if(at>=0)dialogs.splice(at,1);
   if(target.open)dialogs.push(target);
  }
  place();
 }).observe(document.documentElement,{subtree:true,childList:true,attributes:true,attributeFilter:['open']});

 function show(from){
  panelOpen=true;anchor=from||null;anchor?.setAttribute('aria-expanded','true');
  draw();focusInside();
 }
 function hide(){
  if(!panelOpen)return;
  const held=root.contains(document.activeElement);
  panelOpen=false;anchor?.setAttribute('aria-expanded','false');
  draw();
  if(held)(anchor||root.querySelector('button'))?.focus();
  anchor=null;
 }
 function open(from){if(panelOpen)hide();else show(from)}

 function start(minutes){run(minutes*60000);hide()}
 root.addEventListener('click',e=>{
  // The end of a move is not a click.
  if(moved){moved=false;return}
  const [action,value]=(e.target.closest('[data-timer]')?.dataset.timer||'').split(':');
  if(action==='open')open();
  else if(action==='preset')start(Number(value));
  else if(action==='pause')change({endsAt:null,left:remaining(),ringing:false});
  else if(action==='resume')run(state.left);
  else if(action==='reset'){change(null);hide()}
  else if(action==='dismiss')change(null);
 });
 root.addEventListener('submit',e=>{
  e.preventDefault();
  const text=e.target.elements.minutes.value.trim(),minutes=Number(text),error=root.querySelector('.vt-error');
  if(/^\d+$/.test(text)&&minutes>=1&&minutes<=600){start(minutes);return}
  error.textContent='Enter a number from 1 to 600.';error.hidden=false;
 });
 root.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&panelOpen){e.preventDefault();hide()}
  const way={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
  if(!way||!e.target.closest('.vt-chip'))return;
  e.preventDefault();
  const box=chipBox();moveTo(box.left+way[0]*STEP,box.top+way[1]*STEP);saveSpot();
 });
 // The windows around the timer must not take its clicks and keys for theirs.
 for(const type of ['click','submit','keydown','input','change','pointerdown'])root.addEventListener(type,e=>e.stopPropagation());
 document.addEventListener('pointerdown',e=>{
  if(panelOpen&&!root.contains(e.target)&&!anchor?.contains(e.target))hide();
 },true);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&state)update()});

 window.viTimer=Object.freeze({open});
 if(state?.ringing)ring();
 follow();draw();
})();
