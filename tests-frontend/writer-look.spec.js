import {test,expect} from '@playwright/test';
/* global noteGuard */
import {contrasts} from './contrast.js';
import fs from 'node:fs';

// The Aurora look of Writer: a home that brings back to the text, compact lists, a centered editor.
const writer=(page,data)=>page.evaluate(async data=>{
 const r=await fetch('/api/writer',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
 const json=await r.json();if(!r.ok)throw Error(json.error?.message||r.status);return json;
},data);
const tag=()=>Math.random().toString(36).slice(2,8);
const catalog=page=>writer(page,{op:'catalog'});
const openWriter=async page=>{await page.reload();await page.locator('.nav-item[data-route=writer]').click();await expect(page.locator('#notes .writer-hub-head')).toBeVisible()};
const nav=(page,view)=>page.locator('#writer-navigation .writer-nav-link[data-wact='+view+']');
const note=async(page,title,body='',more={})=>{
 const {note}=await writer(page,{op:'new',title,...more});
 if(body)await writer(page,{op:'save',id:note.id,rev:note.rev,title,body,...(more.meta?{meta:more.meta}:{})});
 return note.id;
};
const save=async(page,id,patch)=>{const {note}=await writer(page,{op:'get',id});await writer(page,{op:'save',id,rev:note.rev,title:note.title,body:note.body,...patch})};
// What the home counted in its Library before Aurora.
const counted=async page=>{
 const {nodes,docs,binFolders=[]}=await catalog(page);
 const by=id=>nodes.find(n=>n.id===id),isQuick=d=>!d.node||by(d.node)?.kind==='NoteFolder';
 const root=id=>{let n=by(id);while(n?.parent)n=by(n.parent);return n};
 const visible=d=>!d.deleted&&d.status==='Active'&&!root(d.node)?.meta.paused,imported=d=>!!(d.imported||d.attachment);
 const projects=nodes.filter(n=>!n.parent&&!['Universe','NoteFolder'].includes(n.kind));
 const many=(n,one)=>n.toLocaleString('en-US')+' '+(n===1?one:one+'s');
 return {notes:many(docs.filter(d=>visible(d)&&isQuick(d)&&!imported(d)).length,'note'),
  projects:many(projects.filter(n=>!n.meta.paused).length,'project'),
  resources:many(docs.filter(d=>visible(d)&&imported(d)).length,'file'),
  archive:many(docs.filter(d=>!d.deleted&&d.status!=='Active').length+projects.filter(n=>n.meta.paused).length,'item'),
  trash:many(docs.filter(d=>d.deleted).length+binFolders.length,'item')};
};
const NAMES={notes:'Quick Notes',projects:'Projects',resources:'World & Files',archive:'Archive',trash:'Trash'};
const checkCounts=async page=>{
 const want=await counted(page);
 for(const [view,label] of Object.entries(NAMES)){
  await expect(nav(page,view)).toHaveAccessibleName(label+', '+want[view]);
  await expect(nav(page,view).locator('.writer-count')).toHaveText(want[view].split(' ')[0]);
 }
};
const empty=page=>page.route('**/api/writer',r=>r.request().postDataJSON().op==='catalog'?r.fulfill({json:{nodes:[],docs:[]}}):r.continue());
const shots='artifacts/aurora-step-11-';

test.beforeEach(async({page})=>{await page.goto('/');await expect(page.locator('#vi-pocket')).toBeVisible()});

test('The sidebar counts what the Library of the home counted, zeros included',async({page})=>{
 await empty(page);await openWriter(page);
 for(const [view,label] of Object.entries(NAMES))await expect(nav(page,view)).toHaveAccessibleName(new RegExp('^'+label+', 0 '));
 await expect(page.locator('#notes .writer-collections')).toHaveCount(0);
});

test('The counts follow a creation, an archiving and a deletion, and survive a folded sidebar',async({page})=>{
 await openWriter(page);await checkCounts(page);
 await page.locator('.writer-hub-head [data-wact=new]').click();await expect(page.locator('#wb')).toBeVisible();await checkCounts(page);
 await page.locator('#wtools').click();await page.locator('#wmenu [data-wact=status]').click();await expect(page.locator('#notes h1')).toHaveText('Archive');await checkCounts(page);
 await nav(page,'hub').click();await page.locator('.writer-hub-head [data-wact=new]').click();await expect(page.locator('#wb')).toBeVisible();
 await page.locator('#wtools').click();await page.locator('#wmenu [data-wact=delete]').click();await page.locator('#paper [type=submit]').click();
 await expect(page.locator('#paper')).toBeHidden();await checkCounts(page);
 await page.locator('#notes [data-tree-panel]').click();
 await page.locator('#notes [data-tree-panel]').click();
 await checkCounts(page);
});

test('Continue writing shows the last text: title, place, words and its last 300 characters, as plain text',async({page})=>{
 const title='Last '+tag(),body='Opening words. '+'long '.repeat(100)+'\n| a | b |\n|---|---|\n<b>bold</b> and *soft* ending.';
 await note(page,title,body);
 await openWriter(page);
 const card=page.locator('.writer-resume'),extract=card.locator('.writer-extract');
 await expect(card).toContainText(title);await expect(card).toContainText('Quick Notes');await expect(card).toContainText(/\d+ words/);
 await expect(extract).toContainText('<b>bold</b> and soft ending.');
 await expect(extract).not.toContainText('Opening words');
 expect((await extract.textContent()).length).toBeLessThanOrEqual(300);
 expect(await extract.locator('b').count()).toBe(0);
 await expect(card).toHaveAccessibleDescription(/soft ending\./);
});

test('A text of only spaces shows no extract and does not break the card',async({page})=>{
 const title='Blank '+tag();await note(page,title,'   \n\n   ');
 await openWriter(page);
 await expect(page.locator('.writer-resume')).toContainText(title);
 await expect(page.locator('.writer-resume .writer-extract')).toBeHidden();
});

test('The card does not wait for the text to be read',async({page})=>{
 const title='Slow '+tag();await note(page,title,'Read late.');
 let open;const gate=new Promise(r=>open=r);
 await page.route('**/api/writer',async r=>{if(r.request().postDataJSON().op==='get')await gate;await r.continue()});
 await openWriter(page);
 await expect(page.locator('.writer-resume')).toContainText(title);
 open();
 await expect(page.locator('.writer-extract')).toHaveText('Read late.');
});

test('Recent projects: four at most, latest changed first, paused ones left out, with their color',async({page})=>{
 const id=tag(),made=[];
 for(let i=0;i<6;i++){
  const node=(await writer(page,{op:'project',name:'Recent '+id+' '+i,kind:'Blank'})).node;made.push(node);
  await note(page,'Page '+i,'x',{node});
 }
 await writer(page,{op:'color',id:made[4],color:'#77E6CD'}).catch(()=>{});
 await writer(page,{op:'projectMeta',node:made[5],paused:true});
 await openWriter(page);
 const list=page.locator('.writer-recent-projects button');
 await expect(list).toHaveCount(4);
 await expect(list.locator('strong')).toHaveText([4,3,2,1].map(i=>'Recent '+id+' '+i));
 await expect(list.first()).toHaveAttribute('data-wid',made[4]);
 await list.first().click();await expect(page.locator('#notes h1')).toHaveText('Recent '+id+' 4');
});

test('An empty Writer invites to create a note',async({page})=>{
 await empty(page);await openWriter(page);
 await expect(page.locator('.writer-blank')).toBeVisible();
 await expect(page.locator('.writer-blank [data-wact=new]')).toBeVisible();
 await expect(page.locator('.writer-recent-projects')).toHaveCount(0);
 await page.screenshot({path:shots+'home-empty.png'});
});

test('Projects: a compact list, folders apart above, one line at 1366 and two at 700',async({page})=>{
 const id=tag(),folder=(await writer(page,{op:'universe',name:'Shelf '+id})).node;
 const node=(await writer(page,{op:'project',name:'Line '+id,kind:'Novel'})).node;
 const manuscript=(await catalog(page)).nodes.find(n=>n.parent===node&&n.name==='Manuscript').id;
 await note(page,'Chapter '+id,'one two three',{node:manuscript,meta:{type:'Scene'}});
 await page.setViewportSize({width:1366,height:768});await openWriter(page);
 await nav(page,'projects').click();
 const row=page.locator('#wrows .witem',{hasText:'Line '+id});
 await expect(row.locator('.writer-row-words')).toHaveText('3 words');
 await expect(row.locator('.writer-row-date')).toHaveText(/^[A-Z][a-z]{2} \d{1,2}/);
 await expect(row.locator('.line')).toContainText('Novel');
 const headings=await page.locator('#wrows h2').allTextContents();
 expect(headings[0]).toBe('Folders');
 expect((await page.locator('#wrows .witem [data-wid="'+folder+'"]').first().boundingBox()).y).toBeLessThan((await row.boundingBox()).y);
 const tops=()=>row.locator('.writer-row-icon, b, small, .writer-row-words, .writer-row-date, .wcolor').evaluateAll(all=>new Set(all.map(e=>{const r=e.getBoundingClientRect();return Math.round((r.top+r.bottom)/2/14)})).size);
 expect((await row.boundingBox()).height).toBeLessThanOrEqual(46);
 expect(await tops()).toBe(1);
 await page.screenshot({path:shots+'projects.png'});
 await page.setViewportSize({width:700,height:900});
 expect((await row.boundingBox()).height).toBeLessThanOrEqual(70);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(700);
 await page.screenshot({path:shots+'700-projects.png'});
});

test('A list of 200 rows scrolls, searches and opens, and keeps its place on the way back',async({page})=>{
 test.setTimeout(120_000);
 const id=tag(),node=(await writer(page,{op:'noteFolder',name:'Many '+id})).node;
 await page.evaluate(async({node,id})=>{for(let i=0;i<200;i++)await fetch('/api/writer',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({op:'new',node,title:'Row '+id+' '+String(i).padStart(3,'0')})})},{node,id});
 await openWriter(page);
 await page.locator('#writer-navigation [data-wact=notes]').click();
 await page.locator('#wrows [data-wact=folder][data-wid="'+node+'"]').click();
 await expect(page.locator('#wrows .witem')).toHaveCount(200);
 const target=page.locator('#wrows [data-wact=edit]',{hasText:'Row '+id+' 180'});
 await target.scrollIntoViewIfNeeded();
 const before=(await target.boundingBox()).y;
 await target.click();await expect(page.locator('#wb')).toBeVisible();
 await page.locator('#notes [data-wact=writerBack]').click();
 await expect(target).toBeVisible();
 await expect.poll(async()=>Math.abs((await target.boundingBox()).y-before)).toBeLessThan(20);
 await page.locator('#wfind').fill(id+' 199');
 await expect(page.locator('#wrows .witem')).toHaveCount(1);
});

const scene=async page=>{
 const id=tag(),node=(await writer(page,{op:'project',name:'Desk '+id,kind:'Novel'})).node;
 const manuscript=(await catalog(page)).nodes.find(n=>n.parent===node&&n.name==='Manuscript').id;
 const doc=await note(page,'Scene '+id,Array.from({length:120},(_,i)=>'Line '+i+' of the scene.').join('\n'),{node:manuscript,meta:{type:'Scene'}});
 await openWriter(page);
 await page.evaluate(n=>noteGuard.openFolder(n),manuscript);
 await page.locator('#wrows [data-wact=edit]',{hasText:'Scene '+id}).click();
 await expect(page.locator('#wb')).toBeVisible();
 return {node,manuscript,doc,id};
};
const textBox=page=>page.locator('#wb').evaluate(b=>{const s=getComputedStyle(b),r=b.getBoundingClientRect(),l=parseFloat(s.paddingLeft),right=parseFloat(s.paddingRight);
 return {width:b.clientWidth-l-right,left:l,right,edge:r.right}});

test('The sidebar starts with Overview, and folds from the end of that line',async({page})=>{
 await openWriter(page);const side=page.locator('#notes .wtree'),fold=page.locator('#notes [data-tree-panel]');
 await expect(side.getByText('Workspace',{exact:true})).toHaveCount(0);
 const [s,o,b]=await Promise.all([side,nav(page,'hub'),fold].map(x=>x.boundingBox()));
 expect(o.y-s.y).toBeLessThanOrEqual(14);
 expect(Math.abs(b.y+b.height/2-o.y-o.height/2)).toBeLessThanOrEqual(2);expect(b.x).toBeGreaterThanOrEqual(o.x+o.width);
 await fold.click();await expect(fold).toHaveAttribute('aria-expanded','false');await expect(fold).toBeFocused();await expect(nav(page,'hub')).toHaveCount(0);
 await fold.click();await expect(nav(page,'hub')).toBeVisible();await expect(fold).toBeFocused();
});

test('The home fills the page beside the workspace, without an empty band',async({page})=>{
 await openWriter(page);
 for(const width of [1700,1420,1100]){
  await page.setViewportSize({width,height:900});
  const [side,hub,view]=await Promise.all(['#notes .wtree','#notes .hub','#notes'].map(s=>page.locator(s).first().boundingBox()));
  const gap=hub.x-side.x-side.width;
  expect(gap,'at '+width).toBeGreaterThanOrEqual(10);expect(gap,'at '+width).toBeLessThanOrEqual(48);
  expect(view.x+view.width-hub.x-hub.width,'right at '+width).toBeLessThanOrEqual(32);
 }
});

test('The text is centered and 760 px wide at most, the details at the right',async({page})=>{
 await page.setViewportSize({width:2560,height:1440});await scene(page);
 for(const folded of [false,true]){
  if(folded)await page.locator('#wside [data-wact=close]').click();
  const box=await textBox(page);
  expect(box.width).toBeLessThanOrEqual(760);expect(box.width).toBeGreaterThan(700);
  expect(Math.abs(box.left-box.right)).toBeLessThan(2);
 }
});

test('The scene details fold, and stay folded after a reload until asked for',async({page})=>{
 const {id}=await scene(page);
 const side=page.locator('#wside'),write=page.locator('#notes [data-wact=details]').first();
 await expect(side).toBeVisible();
 expect((await side.boundingBox()).x).toBeGreaterThan((await page.locator('#notes article').boundingBox()).x);
 await page.screenshot({path:shots+'editor-details.png'});
 await side.locator('[data-wact=close]').click();await expect(side).toBeHidden();
 await page.reload();await page.locator('.nav-item[data-route=writer]').click();
 await page.locator('.writer-resume').click();
 await expect(page.locator('#notes [aria-label=Title]')).toHaveValue('Scene '+id);
 await expect(side).toBeHidden();
 await page.screenshot({path:shots+'editor-folded.png'});
 await write.click();await expect(side).toBeVisible();
 await page.locator('#notes [data-wact=writerBack]').click();
 await page.locator('.writer-resume').click();
 await expect(side).toBeVisible();
});

test('The editor keeps all its tools, and its last line is reachable above the floating buttons',async({page})=>{
 await page.setViewportSize({width:1366,height:768});await scene(page);
 for(const selector of ['[data-wact=writerBack]','#wt','[data-wact=refs]','[data-wact=linkedFiles]','[data-wact=focusMode]','#whistoryButton','#wformat','[data-wact=checkScene]','.wformatting'])
  await expect(page.locator('#notes article '+selector).first(),selector).toBeVisible();
 const gap=await page.locator('#wb').evaluate(b=>{b.scrollTop=b.scrollHeight;b.focus();b.setSelectionRange(b.value.length,b.value.length);
  const dock=Math.min(...[...document.querySelectorAll('#vi-pocket, #music-dock, .dock')].map(e=>e.getBoundingClientRect().top).filter(t=>t>0),innerHeight);
  return dock-b.getBoundingClientRect().bottom});
 expect(gap).toBeGreaterThanOrEqual(0);
 await page.locator('#notes [data-wact=focusMode]').click();
 await page.screenshot({path:shots+'focus.png'});
});

// A button that is not the current choice has no fill of its own.
const filled=page=>page.locator('#notes button:visible').evaluateAll(all=>all.filter(b=>{
 if(b.matches('[aria-current],[aria-pressed=true],.picked'))return false;
 const c=getComputedStyle(b).backgroundColor,m=c.match(/[\d.]+/g).map(Number),alpha=c.startsWith('rgba')||c.includes('/')?m.at(-1):1;
 return alpha>.1;
}).map(b=>(b.getAttribute('aria-label')||b.textContent).trim().slice(0,30)+' '+getComputedStyle(b).backgroundColor));
const readable=async(page,where)=>expect((await contrasts(page,'#notes *')).filter(t=>t.ratio<4.5),where).toEqual([]);

test('Home, lists, editor and dialogs: readable, and no filled button anywhere',async({page})=>{
 test.setTimeout(90_000);
 const {node,manuscript,id}=await scene(page);
 const color=fs.readFileSync('web/colors.js','utf8').match(/#[0-9a-fA-F]{6}/)[0];
 await writer(page,{op:'color',id:node,color});await writer(page,{op:'color',id:manuscript,color});
 const check=async where=>{await page.mouse.move(0,0);await page.waitForTimeout(250);await readable(page,where);expect(await filled(page),where).toEqual([])};
 await check('editor');
 await page.locator('#notes [data-wact=delete]').first().click();await check('dialog');await page.keyboard.press('Escape');
 await openWriter(page);await check('home');
 await page.screenshot({path:shots+'home-full.png'});
 await page.setViewportSize({width:700,height:900});await check('home at 700');
 await page.screenshot({path:shots+'700-home.png'});
 await page.setViewportSize({width:1366,height:768});
 for(const view of ['projects','notes','resources','archive','trash']){await nav(page,view).click();await expect(page.locator('#wrows')).toBeVisible();await check(view)}
 await nav(page,'projects').click();await page.locator('#wrows .witem',{hasText:'Desk '+id}).locator('.line').click();await check('a project');
 await page.screenshot({path:shots+'project.png'});
});
