/* Focus mode of the Assistant's voice chat: only Vi, over the same running conversation.
   It never calls render() and never starts or stops a recording or a playback by opening or closing. */
(() => {
 'use strict';
 const WORDS={listening:'Listening',thinking:'Thinking',speaking:'Speaking',starting:'Starting the microphone',off:'Microphone off'};
 let root=null,shut=null,covered=[],frame=0,shown='',word='';
 const part=name=>root.querySelector('#focus-'+name);
 const portrait=()=>viFx.portrait.slice(viFx.portrait.indexOf('<svg'),viFx.portrait.indexOf('</svg>')+6).replaceAll('vx','focusVX').replace('0 0 480 260','104 -6 272 272');
 const asking=()=>!!$('dialog[open]');
 const silent=()=>state.talkMuted||talkState()==='off';
 const toggleMute=()=>{if(silent())unmuteTalk();else muteTalk();sync()};

 function sync(){
  const now=talkState();
  // The microphone opens in a moment: the last word stays, unless there is none.
  if(now!=='starting'||!word){
   shown=now;word=WORDS[now]+(state.talkMuted&&now!=='off'?' · '+WORDS.off:'');
  }
  const quiet=silent();
  root.dataset.state=shown;root.toggleAttribute('data-muted',quiet);
  part('vi').dataset.mode=['listening','thinking','speaking'].includes(shown)?shown:'idle';
  part('vi').setAttribute('aria-disabled',String(now!=='speaking'));
  // Written once per change: a screen reader says it each time it is written.
  if(part('state').textContent!==word)part('state').textContent=word;
  const label=quiet?'Unmute':'Mute';if(part('mute').textContent!==label)part('mute').textContent=label;
 }
 function draw(){frame=requestAnimationFrame(draw);sync()}

 // The page's own shortcuts wait behind Focus. A question on top of it keeps its keys.
 function key(e){
  e.stopPropagation();
  if(asking())return;
  if(e.key==='Escape'){e.preventDefault();if(!e.repeat)close();return}
  const button=e.target.closest?.('button');
  if(e.repeat&&(e.key===' '||button&&e.key==='Enter')){e.preventDefault();return}
  if(e.key===' '&&!button&&!e.ctrlKey&&!e.altKey&&!e.metaKey){e.preventDefault();toggleMute()}
 }
 function open(){
  if(root||!talkMode||state.route!=='assistant')return;
  root=document.createElement('section');
  root.id='voice-focus';root.tabIndex=-1;root.dataset.space='assistant';
  root.setAttribute('role','dialog');root.setAttribute('aria-modal','true');root.setAttribute('aria-label','Voice chat focus');
  root.innerHTML=`<button type="button" id="focus-vi" class="mini-vi" aria-label="Interrupt Vi" title="Click while Vi speaks to interrupt">${portrait()}</button><p id="focus-state" role="status"></p><div id="focus-controls"><button type="button" class="button secondary" id="focus-mute" title="Space">Mute</button><button type="button" class="button secondary" id="focus-leave" title="Escape">Leave focus</button><button type="button" class="button secondary" id="focus-end">End voice chat</button></div>`;
  // A question and the page's messages can still show over Focus.
  covered=[...document.body.children].filter(n=>!n.inert&&!n.matches('dialog,#toast,script'));
  for(const n of covered)n.inert=true;
  document.body.append(root);
  shut=new AbortController();const signal=shut.signal;
  // The pointer presses a button without taking the keyboard to it.
  root.addEventListener('mousedown',e=>{if(e.target.closest('button'))e.preventDefault()},{signal});
  for(const [name,act] of [['vi',interruptTalk],['mute',toggleMute],['leave',close],['end',()=>endTalk()]])part(name).addEventListener('click',act,{signal});
  window.addEventListener('keydown',key,{signal,capture:true});
  root.focus();draw();
 }
 function close(){
  if(!root)return;
  cancelAnimationFrame(frame);shut.abort();shut=null;
  for(const n of covered)n.inert=false;
  covered=[];root.remove();root=null;shown=word='';
  $(talkMode?'#talk-focus':'#vi-talk')?.focus();
 }
 window.viFocus={open,close,get active(){return !!root}};
})();
