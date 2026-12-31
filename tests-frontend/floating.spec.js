import {test,expect} from '@playwright/test';
import {drag} from './drag.js';
/* global state, renderMessages, noteGuard */

// The buttons that float at the bottom of the window, on every page.
const SHAPES=['#vi-quit','.shell-monitor','#music-slot','#studio-clock','#workspace-release','#vi-pocket [aria-label="Quick Note"]','#vi-pocket [aria-label="Vi"]','#vx-toggle','.shell-dock-right>[aria-label="Search"]'];
const NARROW=[1920,1366,1093,820,700,560,390];
const SONG={queue:[{id:'a'.repeat(32),title:'A rather long title for a song',artist:'Some artist',album:'Some album'}],current:'a'.repeat(32),volume:.5};
const box=locator=>locator.boundingBox();
const dock=(page,name)=>page.locator('#vi-dock').getByRole('button',{name,exact:true});
const go=(page,route)=>page.locator('.nav-item[data-route="'+route+'"]').click();

let errors;
test.beforeEach(async({page})=>{
 errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(value=>localStorage.setItem('vi.music.player.v1',value),JSON.stringify(SONG));
});
test.afterEach(()=>expect(errors).toEqual([]));

async function start(page,readings=true){
 await page.route('**/api/watcher',r=>r.fulfill({json:{status:'online',logical_cpus:[],metrics:readings?[
  {label:'CPU usage',value:'100%',source:'system'},{label:'GPU usage',value:'100%',source:'gpu'},{label:'RAM usage',value:'100%',source:'system'},{label:'VRAM usage',value:'100%',source:'gpu'}]:[]}}));
 await page.goto('/');await expect(dock(page,'Search')).toBeVisible();await expect(page.locator('#studio-clock')).toBeVisible();
 await expect(page.locator('#music-slot .mp-track-title')).toHaveText(SONG.queue[0].title);
}
// Every shape and every button of the bottom, where they are and whether a click there is theirs.
const measure=page=>page.evaluate(shapes=>{
 const rect=(n,name)=>{const r=n.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
  return {name,x:r.x,y:r.y,right:r.right,bottom:r.bottom,width:r.width,height:r.height,own:n.contains(hit)}};
 return {shapes:shapes.map(s=>rect(document.querySelector(s),s)),
  buttons:[...document.querySelectorAll('#shell-dock-row button')].filter(n=>n.checkVisibility()).map(n=>rect(n,n.getAttribute('aria-label')))};
},SHAPES);
const apart=all=>all.flatMap((a,i)=>all.slice(i+1).filter(b=>a.x<b.right-.5&&b.x<a.right-.5&&a.y<b.bottom-.5&&b.y<a.bottom-.5).map(b=>a.name+' / '+b.name));

test('The bottom has no bar: each control has its own shape, and clicks between them reach the page',async({page})=>{
 await start(page);
 for(const selector of ['#vi-dock','#shell-dock-row']){
  await expect(page.locator(selector)).toHaveCSS('background-color','rgba(0, 0, 0, 0)');
  await expect(page.locator(selector)).toHaveCSS('background-image','none');
  await expect(page.locator(selector)).toHaveCSS('border-top-width','0px');
 }
 for(const selector of SHAPES){
  const shape=page.locator(selector);
  await expect(shape,selector).toHaveCSS('background-color','rgb(21, 22, 32)');
  await expect(shape,selector).toHaveCSS('border-top-width','1px');
  await expect(shape,selector).toHaveCSS('border-top-left-radius','14px');
 }
 for(const width of [2560,2048,1920,1536,...NARROW]){
  await page.setViewportSize({width,height:900});
  const {shapes}=await measure(page);
  expect(apart(shapes),'overlap at '+width).toEqual([]);
  // Halfway between two neighbors of the same line.
  const gaps=shapes.slice(0,-1).map((a,i)=>[a,shapes[i+1]]).filter(([a,b])=>b.x-a.right>=4&&Math.abs(a.y-b.y)<3).map(([a,b])=>[(a.right+b.x)/2,a.y+a.height/2]);
  expect(gaps.length).toBeGreaterThan(5);
  expect(await page.evaluate(gaps=>gaps.filter(([x,y])=>document.elementFromPoint(x,y).closest('#vi-dock')).length,gaps),'clicks at '+width).toBe(0);
 }
});

test('The controls keep their order, and the one chosen by hand is found again',async({page})=>{
 await start(page);
 const xs=(await measure(page)).shapes.map(s=>s.x);
 expect(xs).toEqual([...xs].sort((a,b)=>a-b));
 const ids=()=>page.locator('#vi-pocket>*').evaluateAll(all=>all.map(n=>({'Quick Note':'quick',Vi:'vi'})[n.getAttribute('aria-label')]||n.id));
 await expect(page.locator('#watcher-mode')).toBeVisible();
 await page.evaluate(()=>localStorage.setItem('vi-status-order',JSON.stringify(['vi','quick','studio-clock','vx-toggle','workspace-release'])));
 await page.reload();await expect(dock(page,'Search')).toBeVisible();
 await expect.poll(ids).toEqual(['vi','quick','studio-clock','vx-toggle','workspace-release']);
 await dock(page,'Vi').focus();await page.keyboard.press('Alt+ArrowRight');
 await expect.poll(ids).toEqual(['quick','vi','studio-clock','vx-toggle','workspace-release']);
 await page.keyboard.press('Alt+ArrowLeft');
 await expect.poll(ids).toEqual(['vi','quick','studio-clock','vx-toggle','workspace-release']);
 await drag(page,page.locator('#workspace-release'),dock(page,'Vi'),{x:3,y:10});
 await expect.poll(ids).toEqual(['workspace-release','vi','quick','studio-clock','vx-toggle']);
 await page.reload();await expect(dock(page,'Search')).toBeVisible();
 await expect.poll(ids).toEqual(['workspace-release','vi','quick','studio-clock','vx-toggle']);
 // Search is last and stays there.
 const {shapes}=await measure(page);
 expect(Math.max(...shapes.map(s=>s.x))).toBe(shapes.at(-1).x);
 expect(await dock(page,'Search').evaluate(n=>n.draggable)).toBe(false);
});

test('The memory alert keeps its colors, and a missing reading shows a dash',async({page})=>{
 await start(page,false);
 const button=page.locator('#workspace-release');
 for(const [level,color] of [['medium','rgb(255, 177, 94)'],['critical','rgb(255, 152, 164)']]){
  await button.evaluate((n,level)=>{n.dataset.pressure=level},level);
  await expect(button).toHaveCSS('color',color);
  expect(await button.evaluate(n=>{
   const light=c=>{const [r,g,b]=c.match(/\d+/g).map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4});return .2126*r+.7152*g+.0722*b},s=getComputedStyle(n);
   return (light(s.color)+.05)/(light(s.backgroundColor)+.05);
  })).toBeGreaterThanOrEqual(3);
 }
 await page.locator('#watcher-open').click();
 for(const name of ['CPU','GPU','RAM','VRAM'])await expect(page.locator('#vi-strip [data-metric='+name+'] strong')).toHaveText('—');
});

test('Narrow windows keep every button, whole and apart',async({page})=>{
 await start(page);
 // The longest readings: they need the most room.
 await page.locator('#watcher-open').click();await expect(page.locator('#vi-strip [data-metric=VRAM] strong')).toHaveText('100%');await page.locator('#watcher-open').click();
 const state={};
 for(const width of NARROW){
  await page.setViewportSize({width,height:844});
  const {shapes,buttons}=await measure(page);
  expect(apart(shapes),'shapes at '+width).toEqual([]);expect(apart(buttons),'buttons at '+width).toEqual([]);
  for(const b of [...shapes,...buttons]){
   expect(b.x,b.name+' at '+width).toBeGreaterThanOrEqual(0);expect(b.right,b.name+' at '+width).toBeLessThanOrEqual(width);
   expect(b.bottom,b.name+' at '+width).toBeLessThanOrEqual(844);
  }
  for(const b of buttons){
   expect(b.width,b.name+' at '+width).toBeGreaterThanOrEqual(28);expect(b.height,b.name+' at '+width).toBeGreaterThanOrEqual(28);
   expect(b.own,b.name+' can be clicked at '+width).toBe(true);
  }
  for(const name of ['Quit Vi Studio','System monitor display mode','Open music library','Play music','Free local model memory','Quick Note','Vi','Logs','Search'])
   expect(buttons.map(b=>b.name),name+' at '+width).toContain(name);
  // Nothing is cut inside the monitor and the clock.
  for(const selector of ['#vi-strip','#studio-clock'])expect(await page.locator(selector).evaluate(n=>n.scrollWidth-n.clientWidth),selector+' at '+width).toBeLessThanOrEqual(1);
  state[width]=[await page.locator('.studio-date').isVisible(),await page.locator('#music-slot').getByRole('button',{name:'Next track'}).isVisible(),await page.locator('#vi-strip').isVisible()];
 }
 // The date goes first, then most of the music, then the readings.
 expect(state[1920]).toEqual([true,true,true]);expect(state[700]).toEqual([false,false,false]);expect(state[390]).toEqual([false,false,false]);
 for(const [date,music,readings] of Object.values(state)){if(date)expect(music).toBe(true);if(music)expect(readings).toBe(true)}
});

test('What leaves the music buttons is in the open library',async({page})=>{
 await start(page);await page.setViewportSize({width:700,height:800});
 const slot=page.locator('#music-slot'),panel=page.locator('#music-panel');
 for(const name of ['Previous track','Next track','Volume'])await expect(slot.getByRole('button',{name,exact:true})).toBeHidden();
 await expect(slot.locator('.mp-track-title')).toBeHidden();
 await slot.getByRole('button',{name:'Open music library'}).click();
 await expect(panel.locator('.mp-current-title')).toHaveText(SONG.queue[0].title);
 for(const name of ['Previous track','Next track'])await panel.getByRole('button',{name,exact:true}).click({trial:true});
 await panel.getByRole('slider',{name:'Music volume'}).fill('0.2');
 await expect.poll(()=>page.locator('#vi-music-audio').evaluate(a=>a.volume)).toBeCloseTo(.2);
});

test('The reduced monitor is one icon that opens Vi Watcher',async({page})=>{
 await start(page);
 await expect(page.locator('#watcher-open')).toHaveAttribute('aria-label',/^Expand system monitor · CPU/);
 await page.setViewportSize({width:700,height:800});
 const icon=dock(page,'Toggle system monitor');
 await expect(icon.locator('>svg')).toBeVisible();await expect(page.locator('#vi-strip')).toBeHidden();
 await icon.click();await expect(page.locator('#wt-detail')).toBeVisible();
 await expect(icon).toHaveAttribute('aria-expanded','true');
 // The readings stay in its tooltip.
 await expect(icon).toHaveAttribute('title',/CPU 100%/);
 await icon.click();await expect(page.locator('#wt-detail')).toBeHidden();
 await page.setViewportSize({width:1440,height:800});
 await expect(page.locator('#watcher-open')).toHaveAttribute('aria-label',/^Expand system monitor · CPU/);
});

for(const [width,height] of [[1366,768],[700,800],[390,844]])test('Nothing ends under the buttons at '+width+' pixels',async({page})=>{
 await start(page);await page.setViewportSize({width,height});
 const top=async()=>Math.min(...(await measure(page)).shapes.map(s=>s.y));
 // Scrolls to the end, then the target must be whole, above the buttons, and get its own clicks.
 async function clear(locator,name){
  await locator.evaluate(node=>{for(let n=node;n;n=n.parentElement)if(n.scrollHeight>n.clientHeight&&/auto|scroll/.test(getComputedStyle(n).overflowY))n.scrollTop=n.scrollHeight});
  await expect.poll(()=>locator.evaluate(n=>{const r=n.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return !!hit&&(n===hit||n.contains(hit))}),name).toBe(true);
  const b=await box(locator);expect(b.y+b.height,name).toBeLessThanOrEqual(await top());
 }
 await go(page,'settings');
 const last=page.locator('#view button:visible, #view input:visible, #view select:visible, #view summary:visible').last();
 await clear(last,'last control of Settings');

 await go(page,'assistant');await expect(page.locator('#composer')).toBeVisible();
 await page.evaluate(()=>{state.chat={id:'demo',title:'Demo',model_id:'local-test',messages:Array.from({length:30},(_,i)=>({id:String(i),role:i%2?'assistant':'user',content:'Line '+i+'. '+'Some words to read. '.repeat(12),model_id:'local-test',versions:[],created_at:'2026-12-24T10:00:00Z'}))};renderMessages()});
 await clear(page.locator('#chat-messages .message').last().locator('.message-content'),'last message of the conversation');
 await clear(page.locator('#message-input'),'message field');

 const id=await page.evaluate(async()=>{
  const post=async data=>{const r=await fetch('/api/writer',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});const j=await r.json();if(!r.ok)throw Error(j.error?.message||r.status);return j};
  const made=(await post({op:'new',title:'Long document'})).note;await post({op:'save',id:made.id,rev:made.rev,title:'Long document',body:'A line of the document.\n\n'.repeat(150)+'The last line.'});return made.id;
 });
 await go(page,'writer');await expect(page.locator('#notes')).toBeVisible();
 await page.waitForFunction(()=>noteGuard?.root.isConnected);await page.evaluate(id=>noteGuard.openNote(id),id);
 await expect(page.locator('#wb')).toBeVisible();
 await page.locator('#wb').evaluate(n=>{for(let p=n;p;p=p.parentElement)if(/auto|scroll/.test(getComputedStyle(p).overflowY))p.scrollTop=p.scrollHeight});
 const field=await box(page.locator('#wb'));expect(field.y+field.height,'Writer document').toBeLessThanOrEqual(await top());
 await clear(page.locator('#notes .desk footer button:visible, #notes .desk footer select:visible').last(),'last control of a document');

 const campaign={id:'clearrun',name:'Clear run',created:1700000000000,setup:{world:'starwars'},provider:'ollama',model:'',scene:[],journal:[],
  sheet:{name:'Scout',archetype:'smuggler',attrs:{might:2,reflex:3,grit:2,wits:2,presence:2,insight:2},skills:{},hp:10,hpMax:10,inv:[],credits:0,meters:{light_dark:0,pressure:0,reputation:0}}};
 await page.evaluate(c=>localStorage.setItem('vi-studio-gm-v1',JSON.stringify({v:1,campaigns:[c],current:null})),campaign);
 await page.reload();await expect(page.locator('#vi-pocket')).toBeVisible();
 await go(page,'game-master');await page.locator('[data-act=open][data-id=clearrun]').click();
 const tab=page.locator('.gm-tabs [data-act=panel][data-id=character]');
 if(await tab.getAttribute('aria-pressed')==='false')await tab.click();
 const sheet=page.locator('.gm-session [data-panel-key=Character] .gm-panel-body');
 await expect(sheet).toBeVisible();
 await clear(sheet.locator('*:visible').last(),'last line of the character sheet');
});

for(const [width,height] of [[1366,768],[700,800],[390,600]])test('Windows open above the buttons and stay whole at '+width+' pixels',async({page})=>{
 await start(page);await page.setViewportSize({width,height});
 for(const [opener,panel] of [[page.locator('#watcher-open'),'#wt-detail'],[dock(page,'Logs'),'#vx-log'],[dock(page,'Vi'),'#ask-vi-panel'],[dock(page,'Quick Note'),'#pocket-panel'],[dock(page,'Open music library'),'#music-panel']]){
  await opener.click();await expect(page.locator(panel)).toBeVisible();await page.waitForTimeout(300);
  const b=await box(page.locator(panel)),top=Math.min(...(await measure(page)).shapes.map(s=>s.y));
  expect(b.y,panel).toBeGreaterThanOrEqual(0);expect(b.y+b.height,panel).toBeLessThanOrEqual(top);
  expect(b.x,panel).toBeGreaterThanOrEqual(0);expect(b.x+b.width,panel).toBeLessThanOrEqual(width);
  await opener.click();await expect(page.locator(panel)).toBeHidden();
 }
});

for(const [width,height] of [[1366,768],[700,800]])test('Vi Watcher is resized with the pointer and the arrows, and keeps its size, at '+width+' pixels',async({page})=>{
 await start(page);await page.setViewportSize({width,height});
 const panel=page.locator('#wt-detail'),grip=page.getByRole('button',{name:'Resize Vi Watcher'});
 await page.locator('#watcher-open').click();await expect(panel).toBeVisible();
 const before=await box(panel),g=await box(grip);
 await page.mouse.move(g.x+g.width/2,g.y+g.height/2);await page.mouse.down();await page.mouse.move(g.x-40,g.y-50,{steps:4});await page.mouse.up();
 await expect.poll(async()=>(await box(panel)).height).toBeLessThan(before.height-30);
 await page.waitForTimeout(350);
 const pulled=await box(panel);
 await grip.focus();await page.keyboard.press('ArrowUp');
 await expect.poll(async()=>Math.round(pulled.height-(await box(panel)).height)).toBe(16);
 // However far it is pulled, it does not go under the buttons.
 const h=await box(grip);
 await page.mouse.move(h.x+h.width/2,h.y+h.height/2);await page.mouse.down();await page.mouse.move(h.x,height-2,{steps:4});await page.mouse.up();
 await page.waitForTimeout(350);
 const top=Math.min(...(await measure(page)).shapes.map(s=>s.y)),low=await box(panel);
 expect(low.y+low.height).toBeLessThanOrEqual(top);
 await page.reload();await expect(panel).toBeVisible();
 await expect.poll(async()=>Math.abs((await box(panel)).height-low.height)).toBeLessThan(2);
 await page.locator('#watcher-open').click();await expect(panel).toBeHidden();
});
