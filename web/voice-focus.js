/* Focus mode of the Assistant's voice chat: only Vi, over the same running conversation.
   The wave follows --vi-audio-level, measured from the microphone or from Vi's voice.
   It never calls render() and never starts or stops a recording or a playback by opening or closing. */
(() => {
 'use strict';
 const WORDS={listening:'Listening',thinking:'Thinking',speaking:'Speaking',starting:'Starting the microphone',off:'Microphone off'};
 const REST=3000;
 let root=null,shut=null,covered=[],frame=0,rest=0,shown='',word='',problem='',level=0,pointer='';
 const part=name=>root.querySelector('#focus-'+name);
 const portrait=()=>viFx.portrait.slice(viFx.portrait.indexOf('<svg'),viFx.portrait.indexOf('</svg>')+6).replaceAll('vx','focusVX').replace('0 0 480 260','104 -6 272 272');
 const asking=()=>!!$('dialog[open]');
 const calm=()=>window.viAppearance.reduced();
 const silent=()=>state.talkMuted||talkState()==='off';
 const toggleMute=()=>{if(problem)return close();if(silent())unmuteTalk();else muteTalk();sync()};

 // The controls show at each action, then fade; never under the keyboard, never under an error.
 function wake(){
  clearTimeout(rest);root.classList.remove('is-quiet');
  rest=setTimeout(()=>{if(root&&!problem&&!part('controls').contains(document.activeElement))root.classList.add('is-quiet')},REST);
 }
 function sync(){
  if(problem)return;
  const now=talkState();
  // The microphone opens in a moment: the last word stays, unless there is none.
  if(now!=='starting'||!word){
   shown=now;word=WORDS[now]+(state.talkMuted&&now!=='off'?' · '+WORDS.off:'');
  }
  const quiet=silent();
  root.dataset.state=shown;
  // Cyan for the microphone; Vi's voice takes the lavender of the V, which is the Writer's accent.
  part('wave').dataset.space=shown==='speaking'?'writer':'assistant';root.toggleAttribute('data-muted',quiet);
  part('vi').dataset.mode=['listening','thinking','speaking'].includes(shown)?shown:'idle';
  part('vi').setAttribute('aria-disabled',String(now!=='speaking'));
  // Written once per change: a screen reader says it each time it is written.
  if(part('state').textContent!==word)part('state').textContent=word;
  const label=quiet?'Unmute':'Mute';if(part('mute').textContent!==label)part('mute').textContent=label;
 }
 function paint(time){
  const canvas=part('wave'),ctx=canvas.getContext('2d'),ratio=window.devicePixelRatio||1;
  const w=Math.round(canvas.clientWidth*ratio),h=Math.round(canvas.clientHeight*ratio);
  if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
  ctx.clearRect(0,0,w,h);
  ctx.fillStyle=ctx.strokeStyle=getComputedStyle(canvas).color;ctx.lineWidth=2*ratio;ctx.lineCap='round';
  if(shown==='speaking'){
   for(let line=0;line<3;line++){
    ctx.globalAlpha=1-line*.3;ctx.beginPath();
    for(let i=0;i<=80;i++){
     const x=i/80,height=Math.sin(Math.PI*x)**2*(.02+level*.42)*(1-line*.25);
     ctx.lineTo(x*w,h/2+Math.sin(x*(11+line*3)+time/(190+line*60))*height*h);
    }
    ctx.stroke();
   }
   ctx.globalAlpha=1;return;
  }
  const count=Math.max(24,Math.min(64,Math.floor(w/ratio/10))),step=w/count;
  for(let i=0;i<count;i++){
   const middle=Math.sin(Math.PI*(i+.5)/count),beat=.55+.45*Math.sin(i*1.9+time/110)*Math.cos(i*.7-time/170);
   const height=Math.max(3*ratio,level*middle*beat*h*.95);
   ctx.fillRect(i*step+step*.3,(h-height)/2,step*.4,height);
  }
 }
 function draw(time=0){
  frame=requestAnimationFrame(draw);sync();
  const heard=['listening','speaking'].includes(shown)?Number(document.documentElement.style.getPropertyValue('--vi-audio-level'))||0:0;
  level+=(heard-level)*.3;
  const plain=calm();
  part('wave').hidden=plain;part('level').hidden=!plain;
  if(!plain)return paint(time);
  const percent=Math.round(heard*100);
  if(part('level').getAttribute('aria-valuenow')!==String(percent)){part('level').setAttribute('aria-valuenow',percent);part('level').firstElementChild.style.width=percent+'%'}
 }

 // The page's own shortcuts wait behind Focus. A question on top of it keeps its keys.
 function key(e){
  e.stopPropagation();wake();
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
  root.innerHTML=`<button type="button" id="focus-vi" class="mini-vi" aria-label="Interrupt Vi" title="Click while Vi speaks to interrupt">${portrait()}</button><canvas id="focus-wave" aria-hidden="true"></canvas><div id="focus-level" role="meter" aria-label="Voice level" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" hidden><i></i></div><p id="focus-state" role="status"></p><p id="focus-error" role="alert"></p><div id="focus-controls"><button type="button" class="button secondary" id="focus-mute" title="Space">Mute</button><button type="button" class="button secondary" id="focus-leave" title="Escape">Leave focus</button><button type="button" class="button secondary" id="focus-end">End voice chat</button></div>`;
  // A question and the page's messages can still show over Focus.
  covered=[...document.body.children].filter(n=>!n.inert&&!n.matches('dialog,#toast,script'));
  for(const n of covered)n.inert=true;
  document.body.append(root);
  shut=new AbortController();const signal=shut.signal;
  // The pointer presses a button without taking the keyboard to it.
  root.addEventListener('mousedown',e=>{if(e.target.closest('button'))e.preventDefault()},{signal});
  for(const [name,act] of [['vi',interruptTalk],['mute',toggleMute],['leave',close],['end',()=>{endTalk();close()}]])part(name).addEventListener('click',act,{signal});
  window.addEventListener('keydown',key,{signal,capture:true});
  // A page drawn again under a still pointer also sends a move: only a new place counts.
  root.addEventListener('pointermove',e=>{const at=e.clientX+' '+e.clientY;if(at!==pointer){pointer=at;wake()}},{signal});
  root.addEventListener('pointerdown',wake,{signal});root.addEventListener('focusout',wake,{signal});
  root.focus();wake();draw();
 }
 // An error has ended the voice chat: its message stays until the next action.
 function fail(message){
  if(!root)return;
  problem=shown=message;root.dataset.state='error';root.removeAttribute('data-muted');
  part('vi').dataset.mode='error';part('vi').setAttribute('aria-disabled','true');
  part('state').textContent='';part('error').textContent=message;part('mute').textContent='Mute';part('mute').disabled=true;
  if(!root.contains(document.activeElement)||part('mute').matches(':focus'))root.focus();
  wake();
 }
 function close(){
  if(!root)return;
  cancelAnimationFrame(frame);clearTimeout(rest);shut.abort();shut=null;
  for(const n of covered)n.inert=false;
  covered=[];root.remove();root=null;shown=word=problem=pointer='';level=0;
  $(talkMode?'#talk-focus':'#vi-talk')?.focus();
 }
 window.viFocus={open,close,fail,get active(){return !!root}};
})();
