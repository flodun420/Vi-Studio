// A writing area that shows *italic* and **bold** without their stars. Its value
// is exactly the stored text, and it answers like a textarea, so the rest of
// Writer reads and changes it as before.
const viEmphasis=(()=>{
 const BOLD=1,ITALIC=2;
 const space=c=>/\s/.test(c),alnum=c=>!!c&&/[\p{L}\p{N}]/u.test(c),digit=c=>!!c&&/\d/.test(c);
 // Which characters are hidden stars, and which style each character has.
 function line(text,offset,mark,style){
  const links=[...text.matchAll(/\[\[[^\[\]]*\]\]/g)].map(m=>[m.index,m.index+m[0].length]);
  const stack=[],pairs=[];
  for(const run of text.matchAll(/\*+/g)){
   const at=run.index,n=run[0].length,prev=text[at-1],next=text[at+n];
   if(links.some(([a,z])=>at>=a&&at<z)||(digit(prev)&&digit(next)))continue;
   let pos=at,left=n;
   if(prev&&!space(prev)&&stack.length){
    const top=stack[stack.length-1];
    if(top.len===3&&left<3){
     // "***" opened both styles: a shorter run ends one of them, the other stays.
     pairs.push({open:{len:left,at:top.at+3-left,before:top.before},close:pos,after:next});
     top.len-=left;pos+=left;left=0;
    }else{
     // A run closes the innermost styles whose stars add up to it. A longer
     // one ends them all and starts another right away.
     let sum=0,count=0;
     while(count<stack.length&&sum<left)sum+=stack[stack.length-1-count++].len;
     if(sum!==left)count=left>=3&&left>stack.reduce((x,y)=>x+y.len,0)?stack.length:0;
     while(count--){
      const open=stack.pop();
      pairs.push({open,close:pos,after:next});pos+=open.len;left-=open.len;
     }
    }
   }
   if(left&&left<4&&next&&!space(next))stack.push({len:left,at:pos,before:prev});
  }
  for(const {open,close,after} of pairs){
   const from=open.at+open.len;
   // "f**k off, s**t" is censoring, not bold.
   if((alnum(open.before)||alnum(after))&&/\s/.test(text.slice(from,close)))continue;
   mark.fill(1,offset+open.at,offset+from);mark.fill(1,offset+close,offset+close+open.len);
   for(let i=from;i<close;i++)style[offset+i]|=open.len===1?ITALIC:open.len===2?BOLD:BOLD|ITALIC;
  }
 }
 function parse(text){
  const mark=new Uint8Array(text.length),style=new Uint8Array(text.length);
  let offset=0;
  for(const part of text.split('\n')){line(part,offset,mark,style);offset+=part.length+1}
  return {mark,style};
 }
 // The characters a reader sees, each with its style and its place in the text.
 function visible(text){
  const {mark,style}=parse(text),out=[];
  for(let i=0;i<text.length;i++)if(!mark[i])out.push({c:text[i],s:style[i],at:i});
  return out;
 }
 const plain=text=>text.includes('*')?visible(text).map(x=>x.c).join(''):text;
 // Back to text with stars. Stars hug words: spaces at the edges stay outside.
 // pos[i] is where character i ended up.
 function serialize(chars){
  let text='',waiting=[];
  const stack=[],pos=[];
  const stars=bit=>bit===BOLD?'**':'*';
  const flush=()=>{for(const i of waiting){pos[i]=text.length;text+=chars[i].c}waiting=[]};
  const closeAll=()=>{while(stack.length)text+=stars(stack.pop())};
  const reach=(i,bit)=>{let n=0;for(let j=i;j<chars.length&&chars[j].c!=='\n';j++){if(space(chars[j].c))continue;if(!(chars[j].s&bit))break;n++}return n};
  for(let i=0;i<chars.length;i++){
   const {c,s}=chars[i];
   if(c==='\n'){closeAll();flush();pos[i]=text.length;text+=c;continue}
   if(space(c)){waiting.push(i);continue}
   const lower=stack.findIndex(bit=>!(s&bit));
   if(lower>=0)while(stack.length>lower)text+=stars(stack.pop());
   flush();
   for(const bit of [BOLD,ITALIC].filter(bit=>s&bit&&!stack.includes(bit)).sort((x,y)=>reach(i,y)-reach(i,x))){
    stack.push(bit);text+=stars(bit);
   }
   pos[i]=text.length;text+=c;
  }
  closeAll();flush();
  return {text,pos};
 }
 return {BOLD,ITALIC,parse,visible,plain,serialize};
})();

function viRichText(){
 const {BOLD,ITALIC,parse,visible,serialize}=viEmphasis;
 const el=document.createElement('div');
 el.className='rich-text';el.contentEditable='plaintext-only';el.spellcheck=true;
 el.setAttribute('role','textbox');el.setAttribute('aria-multiline','true');
 let md='',a=0,z=0,typing=null,composing=null,loaded=false,sending=false,max=500000,resolve=null;
 let past=[],future=[],lastKind='',lastTime=0,drawn=null;

 // ---- Where the caret is, counted in the stored text ----
 const offsetOf=(node,at)=>{const range=document.createRange();range.setStart(el,0);range.setEnd(node,at);return range.toString().length};
 function read(){
  if(composing)return;
  const selection=getSelection();
  if(!selection.rangeCount||!el.contains(selection.anchorNode)||!el.contains(selection.focusNode))return;
  const x=offsetOf(selection.anchorNode,selection.anchorOffset),y=offsetOf(selection.focusNode,selection.focusOffset);
  a=Math.min(x,y);z=Math.max(x,y);
 }
 function point(offset){
  const walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);
  let start=0,node,hidden=null;
  while((node=walker.nextNode())){
   const end=start+node.length;
   if(offset<=end){
    if(!node.parentElement.classList.contains('md-mark'))return [node,Math.max(0,offset-start)];
    hidden=true;
   }else if(hidden&&!node.parentElement.classList.contains('md-mark'))return [node,0];
   start=end;
  }
  const last=el.querySelector('br[data-end]');
  return [el,last?el.childNodes.length-1:el.childNodes.length];
 }
 function place(){
  if(document.activeElement!==el)return;
  const [from,i]=point(a),[to,j]=point(z);
  getSelection().setBaseAndExtent(from,i,to,j);
 }
 function follow(){
  if(document.activeElement!==el||!getSelection().rangeCount)return;
  const range=getSelection().getRangeAt(0).cloneRange();range.collapse(false);
  const at=range.getClientRects()[0],box=el.getBoundingClientRect();
  if(at&&at.top>=Math.max(0,box.top)&&at.bottom<=Math.min(innerHeight,box.bottom))return;
  const probe=document.createElement('span');probe.textContent='\u200b';
  range.insertNode(probe);probe.scrollIntoView({block:'nearest',inline:'nearest'});
  const parent=probe.parentNode;probe.remove();parent.normalize();place();
 }

 // ---- What is shown ----
 function segments(){
  const {mark,style}=parse(md),out=[];
  const links=resolve?[...md.matchAll(/\[\[([^\[\]\r\n]{1,256})\]\]/g)].map(m=>({a:m.index,z:m.index+m[0].length,to:resolve(m[1])||''})):[];
  let previous='';
  for(let i=0,link=0;i<md.length;i++){
   while(link<links.length&&i>=links[link].z)link++;
   const inside=link<links.length&&i>=links[link].a?links[link]:null;
   const classes=mark[i]?'md-mark':[style[i]&BOLD&&'md-b',style[i]&ITALIC&&'md-i',inside&&'md-link'].filter(Boolean).join(' ');
   const key=classes+(inside?'|'+link+'|'+inside.to:'');
   if(out.length&&key===previous)out[out.length-1].text+=md[i];
   else out.push({classes,to:inside?.to||'',text:md[i]});
   previous=key;
  }
  return out;
 }
 function render(){
  if(composing||drawn===md&&el.textContent===md)return;
  drawn=md;
  const scroll=el.scrollTop,wanted=segments();
  const end=!md||md.endsWith('\n');
  // Nodes that did not change are kept, so spelling marks do not flicker.
  wanted.forEach((part,i)=>{
   const node=el.childNodes[i];
   const same=node&&(part.classes?node.nodeName==='SPAN'&&node.className===part.classes&&(node.dataset.link||'')===part.to:node.nodeType===3);
   if(same){if(node.textContent!==part.text||node.childNodes.length>1)node.textContent=part.text;return}
   let next;
   if(part.classes){next=document.createElement('span');next.className=part.classes;next.textContent=part.text;if(part.to)next.dataset.link=part.to}
   else next=document.createTextNode(part.text);
   if(node)node.replaceWith(next);else el.append(next);
  });
  while(el.childNodes.length>wanted.length)el.lastChild.remove();
  // Without it, the empty line after a final line break cannot hold the caret.
  if(end){const br=document.createElement('br');br.dataset.end='';el.append(br)}
  el.classList.toggle('is-empty',!md);
  el.scrollTop=scroll;
 }
 function send(inputType){
  sending=true;
  try{el.dispatchEvent(new InputEvent('input',{bubbles:true,inputType}))}finally{sending=false}
 }

 // ---- Undo and redo. The browser's own do not survive a redraw. ----
 function remember(kind='change'){
  const now=Date.now();
  if(!(kind==='type'&&lastKind==='type'&&now-lastTime<1000&&past.length)){past.push({md,a,z});if(past.length>200)past.shift()}
  lastKind=kind;lastTime=now;future=[];
 }
 function travel(from,to){
  const step=from.pop();if(!step)return;
  to.push({md,a,z});({md,a,z}=step);typing=null;lastKind='';
  render();place();follow();send('historyUndo');
 }

 // ---- Changes made by the person ----
 function styleAt(chars,i){return i>0&&chars[i-1].c!=='\n'?chars[i-1].s:0}
 function lines(from,to){
  const start=from>0?md.lastIndexOf('\n',from-1)+1:0,found=md.indexOf('\n',to),end=found<0?md.length:found;
  const chars=visible(md.slice(start,end));
  return {start,end,chars,from:chars.filter(c=>c.at<from-start).length,to:chars.filter(c=>c.at<to-start).length};
 }
 function edit(from,to,data,kind){
  data=data.replace(/\r\n?/g,'\n');
  data=data.slice(0,Math.max(0,max-md.length+to-from));
  if(!data&&from===to)return;
  remember(kind);
  const block=lines(from,to),pending=typing?.at===from?typing.style:null;
  const styled=pending>0||block.chars.length<block.end-block.start;
  let caret,next=null;
  if(!styled){md=md.slice(0,from)+data+md.slice(to);caret=from+data.length}
  else{
   const chars=block.chars,literal=data.includes('*');
   const style=pending??(block.to>block.from?chars[block.from].s:styleAt(chars,block.from));
   const added=literal?[]:data.split('').map(c=>({c,s:c==='\n'?0:style}));
   chars.splice(block.from,block.to-block.from,...added);
   const made=serialize(chars),count=block.from+added.length;
   caret=block.start+(count?made.pos[count-1]+1:0);
   md=md.slice(0,block.start)+made.text+md.slice(block.end);
   if(literal){md=md.slice(0,caret)+data+md.slice(caret);caret+=data.length}
   // Typing goes on in the style it began with.
   else if(data)next=style;
  }
  // Stars typed or pasted to close a style end it.
  if(data.includes('*')&&parse(md).mark[caret-1]&&!/\s/.test(md[caret-2]||' '))next=0;
  a=z=caret;typing=next===null?null:{at:caret,style:next};
  render();place();follow();send(data?'insertText':'deleteContent');
 }
 // Deletes what a reader sees: hidden stars are never deleted one by one.
 function remove(direction,unit){
  if(a!==z)return edit(a,z,'');
  const chars=visible(md),split=chars.filter(c=>c.at<a).length;
  const side=(direction<0?chars.slice(0,split):chars.slice(split)).map(c=>c.c).join('');
  if(!side)return;
  let size;
  if(unit==='line'){const i=direction<0?side.length-1-side.lastIndexOf('\n'):side.indexOf('\n');size=i<0?side.length:i||1}
  else if(unit==='word')size=(direction<0?/(?:[^\s]+[^\S\n]*|[^\S\n]+|\n)$/:/^(?:[^\S\n]*[^\s]+|[^\S\n]+|\n)/).exec(side)?.[0].length||1;
  else{const all=[...new Intl.Segmenter().segment(side)];size=(direction<0?all.at(-1):all[0]).segment.length}
  const target=direction<0?chars.slice(split-size,split):chars.slice(split,split+size);
  edit(target[0].at,target.at(-1).at+1,'');
 }
 function toggle(bit){
  read();
  if(a===z){
   const block=lines(a,a),current=typing?.at===a?typing.style:styleAt(block.chars,block.from);
   typing={at:a,style:current^bit};return;
  }
  const block=lines(a,z),chars=block.chars;
  let {from,to}=block;
  const word=i=>i>=0&&i<chars.length&&!/\s/.test(chars[i].c);
  if(chars.slice(from,to).some(c=>/\s/.test(c.c))){
   while(word(from)&&word(from-1))from--;
   while(word(to-1)&&word(to))to++;
  }
  while(from<to&&!word(from))from++;
  while(to>from&&!word(to-1))to--;
  const picked=chars.slice(from,to).filter(c=>!/\s/.test(c.c));
  if(!picked.length)return;
  const off=picked.every(c=>c.s&bit);
  for(let i=from;i<to;i++)chars[i]={...chars[i],s:off?chars[i].s&~bit:chars[i].s|bit};
  remember();
  const made=serialize(chars);
  md=md.slice(0,block.start)+made.text+md.slice(block.end);
  a=block.start+made.pos[from];z=block.start+made.pos[to-1]+1;typing=null;
  render();place();send('formatText');
 }
 // What copy puts on the clipboard: the selection with the stars it needs.
 function copied(){
  const block=lines(a,z);
  return serialize(block.chars.slice(block.from,block.to)).text;
 }

 // ---- Events ----
 const spans=ranges=>{const r=ranges?.[0];if(r){const x=offsetOf(r.startContainer,r.startOffset),y=offsetOf(r.endContainer,r.endOffset);a=Math.min(x,y);z=Math.max(x,y)}};
 el.addEventListener('beforeinput',e=>{
  const type=e.inputType;
  if(type==='insertCompositionText'||type==='deleteCompositionText'||composing)return;
  e.preventDefault();read();
  if(type==='historyUndo')return travel(past,future);
  if(type==='historyRedo')return travel(future,past);
  if(type==='formatBold')return toggle(BOLD);
  if(type==='formatItalic')return toggle(ITALIC);
  if(type==='insertReplacementText'||type==='insertFromDrop')spans(e.getTargetRanges());
  if(type==='insertLineBreak'||type==='insertParagraph')return edit(a,z,'\n');
  if(type.startsWith('insert')){
   const data=e.data??e.dataTransfer?.getData('text/plain')??'';
   return edit(a,z,data,type==='insertText'&&data.length===1&&data!==' '?'type':'change');
  }
  if(type.startsWith('delete')){
   if(type==='deleteByCut'||type==='deleteByDrag')return edit(a,z,'');
   return remove(type.endsWith('Forward')?1:-1,/Word/.test(type)?'word':/Line/.test(type)?'line':'letter');
  }
 });
 el.addEventListener('keydown',e=>{
  if(!(e.ctrlKey||e.metaKey)||e.altKey||e.isComposing)return;
  const key=e.key.toLowerCase();
  if(key==='b'||key==='i'){e.preventDefault();toggle(key==='b'?BOLD:ITALIC)}
  else if(key==='z'||key==='y'){e.preventDefault();read();if(key==='y'||e.shiftKey)travel(future,past);else travel(past,future)}
 });
 el.addEventListener('compositionstart',()=>{read();composing={a,z}});
 el.addEventListener('compositionend',e=>{
  const at=composing;composing=null;
  if(!at)return;
  a=at.a;z=at.z;
  // The browser wrote into the page itself; the text is rebuilt from what was composed.
  if(e.data)edit(a,z,e.data);
  render();place();
 });
 el.addEventListener('copy',e=>{read();if(a===z)return;e.preventDefault();e.clipboardData.setData('text/plain',copied())});
 el.addEventListener('cut',e=>{read();if(a===z)return;e.preventDefault();e.clipboardData.setData('text/plain',copied());edit(a,z,'')});

 Object.defineProperties(el,{
  value:{get:()=>md,set(text){
   text=String(text).replace(/\r\n?/g,'\n');
   if(text!==md){
    if(loaded&&!sending)remember();
    md=text;a=z=md.length;typing=null;render();place();
   }
   loaded=true;
  }},
  selectionStart:{get:()=>{read();return a}},
  selectionEnd:{get:()=>{read();return z}},
  maxLength:{get:()=>max,set:n=>{max=n}},
  placeholder:{get:()=>el.dataset.placeholder||'',set:text=>{el.dataset.placeholder=text}}
 });
 el.setSelectionRange=(from,to)=>{a=Math.max(0,Math.min(from,md.length));z=Math.max(a,Math.min(to,md.length));place()};
 el.select=()=>{el.focus();el.setSelectionRange(0,md.length)};
 el.setRangeText=(text,from=a,to=z,mode='preserve')=>{
  read();
  // A replacement never leaves one star of a pair behind.
  const {mark}=parse(md);
  let opening='',closing='';
  for(let i=from;i<to;i++){
   if(!mark[i])continue;
   let j=i;while(j<to&&mark[j])j++;
   const run=md.slice(i,j);
   if(md.slice(from,to).split(run).length<3){if(i>0&&!/\s/.test(md[i-1]))closing+=run;else opening+=run}
   i=j;
  }
  if(!sending)remember();
  let head=md.slice(0,from),tail=md.slice(to);
  if(closing){const gap=/\s*$/.exec(head)[0];head=head.slice(0,head.length-gap.length)+closing+gap}
  if(opening){const gap=/^\s*/.exec(tail)[0];tail=gap+opening+tail.slice(gap.length)}
  md=head+text+tail;
  const start=head.length,end=start+text.length;
  if(mode==='select'){a=start;z=end}
  else if(mode==='end')a=z=end;
  else if(mode==='start')a=z=start;
  typing=null;loaded=true;render();place();
 };
 el.toggleStyle=toggle;
 el.render=render;
 el.linksWith=find=>{resolve=find;drawn=null;render()};
 const focus=el.focus.bind(el);
 el.focus=options=>{
  if(document.activeElement===el)return;
  const at=[a,z];focus(options);[a,z]=at;place();
 };
 render();
 return el;
}
// A textarea keeps its selection when focus leaves; the writing areas do too.
document.addEventListener('selectionchange',()=>{
 const area=getSelection().anchorNode?.parentElement?.closest('.rich-text')||getSelection().anchorNode?.closest?.('.rich-text');
 if(!area)return;
 const before=area.selectionStart+':'+area.selectionEnd;
 if(area.dataset.selection!==before){area.dataset.selection=before;area.dispatchEvent(new Event('select'))}
});
