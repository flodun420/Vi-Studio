import fs from 'node:fs';
import vm from 'node:vm';

// Runs page scripts that read no page, without a browser: they get a window and an empty localStorage.
// Returns the window, with what the scripts put on it. Node 22 has no localStorage of its own.
export function pageScripts(...files){
 const kept=new Map();
 const localStorage={
  getItem:key=>kept.has(key)?kept.get(key):null,setItem:(key,value)=>{kept.set(key,String(value))},
  removeItem:key=>{kept.delete(key)},clear:()=>kept.clear(),key:i=>[...kept.keys()][i]??null,get length(){return kept.size}
 };
 const window={localStorage};window.window=window;
 vm.createContext(window);
 for(const file of files)vm.runInContext(fs.readFileSync(new URL('../web/'+file,import.meta.url),'utf8'),window,{filename:file});
 return window;
}
// What localStorage holds, as a plain object.
export const stored=({localStorage})=>Object.fromEntries(Array.from({length:localStorage.length},(_,i)=>localStorage.key(i)).map(k=>[k,localStorage.getItem(k)]));
