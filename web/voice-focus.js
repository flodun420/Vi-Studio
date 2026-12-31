/* Focus mode of the Assistant's voice chat: only Vi, over the same running conversation.
   It never calls render() and never starts or stops a recording or a playback by opening or closing. */
(() => {
 'use strict';
 let root=null,shut=null,covered=[];
 const portrait=()=>viFx.portrait.slice(viFx.portrait.indexOf('<svg'),viFx.portrait.indexOf('</svg>')+6).replaceAll('vx','focusVX').replace('0 0 480 260','104 -6 272 272');
 const asking=()=>!!$('dialog[open]');

 // The page's own shortcuts wait behind Focus. A question on top of it keeps its keys.
 function key(e){
  e.stopPropagation();
  if(asking())return;
  if(e.key==='Escape'){e.preventDefault();if(!e.repeat)close()}
 }
 function open(){
  if(root||!talkMode||state.route!=='assistant')return;
  root=document.createElement('section');
  root.id='voice-focus';root.tabIndex=-1;root.dataset.space='assistant';
  root.setAttribute('role','dialog');root.setAttribute('aria-modal','true');root.setAttribute('aria-label','Voice chat focus');
  root.innerHTML=`<div id="focus-vi" class="mini-vi">${portrait()}</div><div id="focus-controls"><button type="button" class="button secondary" data-focus="leave">Leave focus</button><button type="button" class="button secondary" data-focus="end">End voice chat</button></div>`;
  // A question and the page's messages can still show over Focus.
  covered=[...document.body.children].filter(n=>!n.inert&&!n.matches('dialog,#toast,script'));
  for(const n of covered)n.inert=true;
  document.body.append(root);
  shut=new AbortController();const signal=shut.signal;
  // The pointer presses a button without taking the keyboard to it.
  root.addEventListener('mousedown',e=>{if(e.target.closest('button'))e.preventDefault()},{signal});
  root.querySelector('[data-focus=leave]').addEventListener('click',close,{signal});
  root.querySelector('[data-focus=end]').addEventListener('click',()=>endTalk(),{signal});
  window.addEventListener('keydown',key,{signal,capture:true});
  root.focus();
 }
 function close(){
  if(!root)return;
  shut.abort();shut=null;
  for(const n of covered)n.inert=false;
  covered=[];root.remove();root=null;
  $(talkMode?'#talk-focus':'#vi-talk')?.focus();
 }
 window.viFocus={open,close,get active(){return !!root}};
})();
