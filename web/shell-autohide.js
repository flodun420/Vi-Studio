// The Dashboard's bars: out of sight until the pointer nears their edge or they are in use. shell.css hides them.
(()=>{
 const NEAR=38,LEAVE=400;
 // Buttons that open a window, not a menu: the window stays, the bar may leave.
 const WINDOWS='#vi-pocket>button,#vx-toggle,[data-mp=open]';
 const app=document.getElementById('app'),dock=document.getElementById('vi-dock'),html=document.documentElement;
 const media=window.matchMedia('(hover:hover) and (pointer:fine) and (min-width:701px)');
 const dot=document.createElement('i');
 dot.className='vi-badge-dot bars-ear';dot.setAttribute('aria-hidden','true');app.append(dot);
 const bars=[
  {node:app.querySelector('.shell-header'),name:'data-top-bar',edge:y=>y},
  {node:dock,name:'data-bottom-bar',edge:y=>window.innerHeight-y}
 ];
 // The pointer's height, unknown while it is outside the window.
 let pointer=null;
 const inUse=node=>!!node.querySelector(':focus-visible,:popover-open')||
  [...node.querySelectorAll('[aria-expanded=true]')].some(n=>n.checkVisibility()&&!n.matches(WINDOWS));
 function wanted(bar){
  if(inUse(bar.node))return true;
  if(pointer===null)return false;
  return bar.edge(pointer)<=(app.hasAttribute(bar.name)?Math.max(NEAR,bar.node.offsetHeight):NEAR);
 }
 function show(bar){
  clearTimeout(bar.timer);bar.timer=0;
  app.setAttribute(bar.name,'shown');
  if(bar.node===dock)app.style.setProperty('--bar-lift',dock.offsetHeight+'px');
 }
 function hide(bar){clearTimeout(bar.timer);bar.timer=0;app.removeAttribute(bar.name)}
 function update(){
  const auto=media.matches&&html.dataset.space==='dashboard';
  if(auto)app.dataset.bars='auto';else delete app.dataset.bars;
  for(const bar of bars){
   if(!auto)hide(bar);
   else if(wanted(bar))show(bar);
   else if(app.hasAttribute(bar.name)&&!bar.timer)bar.timer=setTimeout(hide,LEAVE,bar);
  }
  dot.dataset.ear=dock.querySelector('#vi-pocket [aria-label="Vi"]')?.dataset.ear||'off';
 }
 // Focus and popovers are read once the browser has finished moving them.
 const later=()=>setTimeout(update);
 document.addEventListener('pointermove',e=>{pointer=e.clientY;update()},{passive:true});
 html.addEventListener('pointerleave',()=>{pointer=null;update()});
 for(const type of ['focusin','focusout','toggle','keydown'])document.addEventListener(type,later,true);
 const observer=new window.MutationObserver(update);
 observer.observe(html,{attributes:true,attributeFilter:['data-space']});
 for(const bar of bars)observer.observe(bar.node,{subtree:true,attributes:true,attributeFilter:['aria-expanded','data-ear']});
 media.addEventListener('change',update);
 update();
})();
