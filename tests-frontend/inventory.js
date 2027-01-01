import fs from 'node:fs';
import {expect} from '@playwright/test';

// The controls of every page and window, as a screen reader finds them, recorded before Aurora.
// Without UPDATE_INVENTORY=1, a control of the inventory that cannot be found fails its test.
const FILE=new URL('./inventory.json',import.meta.url);
const ROLES=new Set(['button','link','textbox','searchbox','combobox','listbox','checkbox','radio','switch','slider','spinbutton','tab','menuitem','menuitemradio','menuitemcheckbox','summary','date','time','color','separator','treeitem']);
// The names Chromium gives to what has no role in ARIA.
const NATIVE={DisclosureTriangle:'summary',DisclosureTriangleGrouped:'summary',Date:'date',DateTime:'date',InputTime:'time',ColorWell:'color',PopUpButton:'combobox',ComboBoxSelect:'combobox',TextField:'textbox',splitter:'separator'};
const MONTH='Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?';
const DAY='(?:Mon|Tues?|Wed(?:nes)?|Thu(?:rs)?|Fri|Sat(?:ur)?|Sun)(?:day)?';
const KEYS=/\b(?:Ctrl|Control|Alt|Shift|Cmd|Meta)\s?\+\s?[\w←→↑↓]+(?:\s?\+\s?[\w←→↑↓]+)*|\bEsc(?:ape)?\b|\bF\d{1,2}\b/;

// Made-up data is always called "Zeph something": its text, dates, times and counters become *.
export const mask=text=>text.replace(/\u00ad/g,'').replace(/—/g,'*').replace(/\bZeph(?: \w+)?/g,'*')
 .replace(new RegExp('\\b(?:'+MONTH+'|'+DAY+')\\b','g'),'*').replace(/\d+(?:[.,:/-]\d+)*(?:\s?[AP]M\b)?/g,'*')
 .replace(/\s+/g,' ').replace(/\*(?:[\s,.:;·/()%–-]*\*)+/g,'*')
 // "1 item" and "2 items" are the same control.
 .replace(/(\* [a-z]{3,}?)s\b/g,'$1').trim();
const line=c=>JSON.stringify([c.role,c.name,c.shortcut]);
const words=c=>c.role+' "'+c.name+'"'+(c.shortcut?' ('+c.shortcut+')':'');

// Every control of the page, or of `root`, a locator. Hidden, inert and covered-by-a-dialog ones are not in the tree.
export async function controlsOf(page,root){
 const session=await page.context().newCDPSession(page);
 try{
  let frameId,top;
  if(root){
   await root.evaluate(node=>{node.ownerDocument.defaultView.top.inventoryRoot=node});
   const {result}=await session.send('Runtime.evaluate',{expression:'window.inventoryRoot'});
   const {node}=await session.send('DOM.describeNode',{objectId:result.objectId});
   top=node.backendNodeId;
   const inside=await root.evaluate(node=>{const w=node.ownerDocument.defaultView;return w===w.top?null:w.location.href});
   if(inside){
    const {frameTree}=await session.send('Page.getFrameTree');
    frameId=frameTree.childFrames.find(f=>inside.startsWith(f.frame.url)).frame.id;
   }
  }
  const {nodes}=await session.send('Accessibility.getFullAXTree',frameId?{frameId}:{});
  const byId=new Map(nodes.map(n=>[n.nodeId,n])),found=[];
  const start=top?nodes.find(n=>n.backendDOMNodeId===top):nodes[0];
  if(!start)return [];
  const walk=n=>{
   if(!n)return;
   const role=NATIVE[n.role?.value]||n.role?.value,has=name=>n.properties?.find(p=>p.name===name)?.value.value;
   if(!n.ignored&&ROLES.has(role)&&(!['separator','time'].includes(role)||has('focusable'))){
    const name=(n.name?.value||'').trim(),hint=(n.description?.value||'').trim();
    found.push({role,name:mask(name),shortcut:String(has('keyshortcuts')||(hint.match(KEYS)||name.match(KEYS)||[''])[0])});
   }
   // The parts of a date field are the browser's own.
   if(!['date','time','color'].includes(role)||role==='time'&&n.role.value!=='InputTime')for(const id of n.childIds||[])walk(byId.get(id));
  };
  walk(start);
  // Rows made from data are as many as the data: one is enough.
  const seen=new Set();
  return found.filter(c=>{const key=line(c),again=seen.has(key);seen.add(key);return !(again&&c.name.includes('*'))});
 }finally{await session.detach()}
}

export const readInventory=()=>fs.existsSync(FILE)?JSON.parse(fs.readFileSync(FILE,'utf8')):{};
// One control per line, so that a change can be read in Git.
const write=all=>fs.writeFileSync(FILE,'{\n'+Object.keys(all).sort().map(place=>JSON.stringify(place)+': [\n'+all[place].map(c=>'  '+JSON.stringify(c)).join(',\n')+'\n]').join(',\n')+'\n}\n');
// Takes the controls of `found` out of `wanted`, one for one, and returns what is left.
function missing(wanted,found){
 const left=found.map(line);
 return wanted.filter(c=>{const at=left.indexOf(line(c));if(at<0)return true;left.splice(at,1);return false});
}
// What `place` must hold: its own controls, and those moved there from anywhere.
// movedTo: {place, name?, role?}, with the new name or role when it changed.
export const expected=(all,place)=>[
 ...(all[place]||[]).filter(c=>!c.movedTo),
 ...Object.values(all).flat().filter(c=>c.movedTo?.place===place).map(c=>({...c,name:c.movedTo.name??c.name,role:c.movedTo.role??c.role,shortcut:c.movedTo.shortcut??c.shortcut}))
];
export const lost=(all,place,found)=>missing(expected(all,place),found).map(words);

// Compares controls already read, for a place seen in several times.
export function compareInventory(place,found){
 const all=readInventory();
 if(process.env.UPDATE_INVENTORY==='1'){
  // Only adds: a control leaves the inventory by hand, never by running a test.
  write({...all,[place]:[...(all[place]||[]),...missing(found,expected(all,place))]});
  return;
 }
 expect(expected(all,place).length,'"'+place+'" is not in inventory.json').toBeTruthy();
 expect(lost(all,place,found),'Controls missing from "'+place+'"').toEqual([]);
}
export async function checkInventory(page,place,root){
 compareInventory(place,await controlsOf(page,root));
 if(process.env.INVENTORY_SHOTS)await shoot(page,place,process.env.INVENTORY_SHOTS);
}
// INVENTORY_SHOTS=artifacts/some-folder also photographs each place at the four widths of Aurora.
async function shoot(page,place,folder){
 const before=page.viewportSize(),name=place.replace(/[^\w]+/g,'-').replace(/^-|-$/g,'').toLowerCase();
 // A page in full screen cannot be resized: Writer's focus mode is photographed as it is.
 if(await page.evaluate(()=>!!document.fullscreenElement)){await page.screenshot({path:folder+'/full-screen/'+name+'.png'});return}
 for(const [width,height] of [[2560,1440],[1920,1080],[1366,768],[700,900]]){
  await page.setViewportSize({width,height});await page.waitForTimeout(450);
  await page.screenshot({path:folder+'/'+width+'/'+name+'.png'});
 }
 await page.setViewportSize(before);await page.waitForTimeout(450);
}
