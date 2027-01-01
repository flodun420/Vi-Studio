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
  return '<div class="vt-chip"><button type="button" data-timer="open" data-timer-left title="Open the timer"></button></div>';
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
  update();
 }
 function focusInside(){
  (root.querySelector('input')||root.querySelector('button:not([data-timer=open])')||root.querySelector('button'))?.focus();
 }

 // A modal window makes everything outside it unclickable: the timer goes inside the top one.
 function place(){
  if(!state&&!panelOpen){root.remove();return}
  const host=dialogs.findLast(d=>d.isConnected&&d.matches(':modal'))||document.body;
  if(root.parentElement===host&&root.matches(':popover-open'))return;
  const focused=root.contains(document.activeElement)?document.activeElement:null;
  host.append(root);root.showPopover();focused?.focus();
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
