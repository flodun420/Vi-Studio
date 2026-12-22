/* Vi Core 1.8 — trusted Studio modules only. Never dispatch model output here. */
(() => {
 'use strict';
 const catalog=Object.freeze((/* CORE_MANIFEST */[]).map(item=>Object.freeze(item)));
 const shortcuts=new Map(catalog.filter(c=>c.scope==='interface').map(c=>[c.shortcut,c]));
 const listeners=new Map(), modules=new Map(), handlers=new Map();
 let sequence=0, current=Object.freeze({route:'dashboard',mode:'idle',widgetMode:'idle',visible:!document.hidden});
 function emit(type,detail){
  const event=Object.freeze({type,...detail});
  for(const fn of [...(listeners.get(type)||[])]){
   try{fn(event)}catch{console.warn('Vi Core subscriber failed')}
  }
 }
 function on(type,fn){
  if(typeof fn!=='function')throw TypeError('Expected an event listener.');
  if(!listeners.has(type))listeners.set(type,new Set());
  const group=listeners.get(type);group.add(fn);
  return ()=>{group.delete(fn);if(!group.size)listeners.delete(type)};
 }
 function update(key,value){
  if(current[key]===value)return;
  current=Object.freeze({...current,[key]:value});
  emit('state',{state:current});
 }
 const modes=new Set(['idle','speaking','thinking','listening','sleeping','executing','error','offline']);
 function setMode(mode){if(modes.has(mode))update('mode',mode)}
 function setWidgetMode(mode){if(modes.has(mode))update('widgetMode',mode)}
 function route(name){if(shortcuts.has('/go '+name))update('route',name)}
 function call(module,hook){
  try{module.hooks[hook]?.(current)}catch{emit('module.error',{id:module.id,hook})}
 }
 function reconcile(module){
  const next=module.open?(current.visible?'active':'suspended'):'closed';
  if(module.phase===next)return;
  const previous=module.phase;module.phase=next;
  call(module,next==='closed'?'close':next==='suspended'?'suspend':previous==='suspended'?'resume':'open');
  emit('lifecycle',{id:module.id,phase:next});
 }
 function register(id,hooks={},open=false){
  if(!/^[a-z][a-z0-9.-]{0,47}$/.test(id)||modules.has(id))throw Error('Invalid or duplicate module.');
  const module={id,hooks,open:!!open,phase:'closed'};
  modules.set(id,module);call(module,'mount');reconcile(module);
  return Object.freeze({
   setOpen(value){if(modules.get(id)===module){module.open=!!value;reconcile(module)}},
   dispose(){
    if(modules.get(id)!==module)return;
    module.open=false;reconcile(module);modules.delete(id);call(module,'dispose');
    emit('lifecycle',{id,phase:'disposed'});
   }
  });
 }
 function track(id,node,attribute='hidden',hooks={}){
  const visible=()=>attribute==='hidden'?!node.hidden:node.getAttribute(attribute)==='true';
  const module=register(id,hooks,visible());
  const observer=new MutationObserver(()=>module.setOpen(visible()));
  observer.observe(node,{attributes:true,attributeFilter:[attribute]});
  return ()=>{observer.disconnect();module.dispose()};
 }
 function visibility(){
  update('visible',!document.hidden);
  for(const module of modules.values())reconcile(module);
 }
 document.addEventListener('visibilitychange',visibility);
 window.addEventListener('pagehide',e=>{
  if(!e.persisted)for(const m of [...modules.values()]){
   m.open=false;reconcile(m);call(m,'dispose');modules.delete(m.id);
  }
 });
 function bind(execute){
  if(handlers.size||typeof execute!=='function')throw Error('Invalid command registration.');
  for(const item of shortcuts.values())handlers.set(item.id,execute);
 }
 async function run(shortcut,source='assistant'){
  const item=shortcuts.get(shortcut);
  if(!item||!['assistant','widget'].includes(source))throw Error('Unknown command. Use help.');
  const command=Object.freeze({version:1,id:++sequence,capability:item.id,source});
  const context=Object.freeze({route:current.route,visible:current.visible});
  const execute=handlers.get(command.capability);
  if(!execute)throw Error('Command unavailable.');
  emit('command.started',{command});
  try{
   const result=await execute(command,context,item);
   emit('command.finished',{command,ok:true});return result;
  }catch(error){emit('command.finished',{command,ok:false});throw error}
 }
 // Match standalone page requests typed or spoken by the user. Anything else stays a message.
 const pageNames={
  dashboard:'dashboard|home|accueil|tableau de bord',assistant:'assistant',writer:'writer',
  'game-master':'game[ -]?master',library:'builder|library|bibliotheque',settings:'settings|parametres|reglages'
 };
 const pageRequest=new RegExp('^(?:go(?: back)?(?: to)?|open|show(?: me)?|(?:take|bring) me(?: back)? to|switch to|'+
  'ouvre|ouvrir|vas?|aller|retourne|reviens|affiche|montre(?:[- ]moi)?|(?:em|ra|a)mene[- ]moi|m\'(?:em|a)mener)'+
  '(?: (?:to|a|au|aux|dans|sur|vers))?(?: (?:the|le|la|les)(?= )| (?=l\'))?(?: page(?: d[eu])?)?(?: | l\')'+
  '('+Object.values(pageNames).join('|')+')(?: (?:page|tab))?$');
 function pageCommand(text){
  if(typeof text!=='string'||text.length>200)return null;
  const request=text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/’/g,"'")
   .replace(/\s+/g,' ').trim().replace(/^\//,'').replace(/[ .!?]+$/,'')
   .replace(/^(?:hey )?vi[, ]+/,'').replace(/^(?:(?:can|could|would) you |peux-tu |tu peux |pourrais-tu )/,'')
   .replace(/^please /,'').replace(/,? (?:please|stp|s'il te plait)$/,'');
  const name=request.match(pageRequest)?.[1];
  const page=name&&Object.keys(pageNames).find(key=>new RegExp('^(?:'+pageNames[key]+')$').test(name));
  return page&&shortcuts.has('/go '+page)?'/go '+page:null;
 }
 window.viCore=Object.freeze({catalog,pageCommand,on,register,track,route,setMode,setWidgetMode,bind,run,
  snapshot:()=>Object.freeze({...current,widgets:Object.freeze(Object.fromEntries([...modules].map(([key,m])=>[key,m.phase])))})});
})();
