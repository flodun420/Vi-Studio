const fs=require('fs'),assert=require('assert'),vm=require('vm');
const [url,chat]=process.argv.slice(2);
const noop=()=>{},els={},buttons=[];
class El{
 constructor(){this.style={};this.dataset={};this.classList={add:noop,remove:noop};this.value="";this.listeners={}}
 append(...args){buttons.push(...args)}
 querySelector(){return new El()}
 setAttribute(){} add(){} after(){} scrollIntoView(){} focus(){} replaceChildren(){}
 addEventListener(name,fn){this.listeners[name]=fn}
 showModal(){this.open=true;setTimeout(()=>this.close(global.answer),0)}
 close(x){this.open=false;this.returnValue=x;this.listeners.close()}
}
global.document={createElement:()=>new El(),createTextNode:text=>({textContent:text}),getElementById:id=>els["#"+id]??=new El(),querySelector:q=>els[q]??=new El(),querySelectorAll:()=>[]}
global.Option=El
const http=fetch;
const cookie=http(url+'/').then(r=>r.headers.get('set-cookie').split(';')[0]);
global.fetch=async(path,opt)=>http(url+path,{...opt,headers:{...opt?.headers,Cookie:await cookie,Origin:url}});
global.chatId=chat;
global.window??=global;global.localStorage??={getItem:()=>null,setItem(){},removeItem(){}};
vm.runInThisContext(fs.readFileSync('web/vi-context.js','utf8'));
// core.js to app.js share one scope; app.js stops before it starts the page.
const page=[...fs.readFileSync('web/index.html','utf8').matchAll(/<script defer src="\/([\w-]+\.js)"/g)].map(m=>m[1]);
for(const name of page.slice(page.indexOf('core.js'),page.indexOf('app.js')+1))
 vm.runInThisContext(fs.readFileSync('web/'+name,'utf8').split('async function init()')[0]);
(async()=>{
 state.route="assistant";state.models=[{id:"vi"}];state.model="vi";
 await openChat(chatId);
 const click=async(action,answer)=>{
  global.answer=answer;
  let btn=buttons.findLast(b=>b.dataset?.action===action);
  assert(btn,action);
  await btn.onclick();
  if(els['#toast'].textContent)console.log(els['#toast'].textContent);
 };
 await click('regenerate','');assert.equal(state.chat.messages.length,2);
 await click('regenerate','yes');assert.equal(state.chat.messages[1].versions.length,2);
 await click('resend','yes');assert.notEqual(state.chat.id,chatId);
 assert.equal(state.chat.messages[1].content,'Response 3');
 clearTimeout(state.toastTimer)
})().then(()=>process.exit(0)).catch(err=>{console.error(err);process.exit(1)});
