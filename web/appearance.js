// The look chosen by the user, put on <html> before the first paint: loaded in the head, without defer.
// motion: true means fewer animations. The system preference counts as well, without being saved.
(() => {
 const KEY='vi.appearance',DEFAULTS={motion:false,solid:false,pictures:true};
 const calm=matchMedia('(prefers-reduced-motion: reduce)'),html=document.documentElement;
 let saved={};
 try{saved=JSON.parse(localStorage.getItem(KEY))||{}}catch{}
 const only=(source,base)=>Object.fromEntries(Object.keys(DEFAULTS).map(k=>[k,typeof source[k]==='boolean'?source[k]:base[k]]));
 let current=only(saved,DEFAULTS);
 const get=()=>({...current});
 const reduced=()=>current.motion||calm.matches;
 const mark=(name,value)=>{if(value)html.dataset[name]=value;else delete html.dataset[name]};
 function apply(){
  mark('motion',reduced()&&'reduced');mark('panels',current.solid&&'solid');mark('gmPictures',!current.pictures&&'off');
 }
 function changed(){apply();document.dispatchEvent(new CustomEvent('vi:appearance',{detail:get()}))}
 function set(patch){
  current=only(patch,current);
  try{localStorage.setItem(KEY,JSON.stringify(current))}catch{}
  changed();
 }
 calm.addEventListener('change',changed);
 apply();
 window.viAppearance={get,set,reduced};
})();
