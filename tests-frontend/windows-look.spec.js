/* global noteGuard */
import fs from 'node:fs';
import {test,expect} from '@playwright/test';
import {contrasts} from './contrast.js';
import {openHome} from './dashboard-settings.js';
import {go,press,pinBars} from './bars.js';

test.beforeEach(({page})=>pinBars(page));

// The Aurora look of every floating window and dialog.
const dock=(page,name)=>page.locator('#vi-dock').getByRole('button',{name,exact:true});
const rgb=(page,color)=>page.evaluate(c=>{const x=document.createElement('canvas').getContext('2d');x.fillStyle=c;x.fillRect(0,0,1,1);return [...x.getImageData(0,0,1,1).data].join()},color);
const value=(node,name)=>node.evaluate((n,name)=>getComputedStyle(n).getPropertyValue(name).trim(),name);
const low=list=>list.filter(x=>x.ratio<4.5).map(x=>x.text+' '+x.ratio.toFixed(2));
const writer=(page,data)=>page.evaluate(async data=>(await fetch('/api/writer',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})).json(),data);

async function look(page,locator,name,selector){
 await expect(locator,name).toBeVisible();await page.waitForTimeout(350);
 await page.screenshot({path:'artifacts/aurora-step-5-'+name.toLowerCase().replace(/[^a-z]+/g,'-')+'.png'});
 const s=await locator.evaluate(n=>{const c=getComputedStyle(n),b=getComputedStyle(n,'::backdrop');return {bg:c.backgroundColor,border:c.borderTopColor,radius:c.borderTopLeftRadius,blur:c.backdropFilter,behind:b.backdropFilter}});
 expect(await rgb(page,s.bg),name+' background').toBe(await rgb(page,await value(page.locator('html'),'--vi-float')));
 expect(await rgb(page,s.border),name+' border').toBe(await rgb(page,await value(page.locator('html'),'--vi-border')));
 expect(s.radius,name+' radius').toBe('20px');
 expect([s.blur,s.behind].map(v=>v||'none'),name+' blur').toEqual(['none','none']);
 expect(low(await contrasts(page,selector+' *')),name+' contrast').toEqual([]);
 // Fields are written with the text color, on a control's background.
 const fields=await locator.locator('input:not([type=checkbox]):not([type=range]):not([type=color]):not([type=file]),textarea,select').evaluateAll(list=>list.filter(n=>n.getClientRects().length).map(n=>[getComputedStyle(n).color,getComputedStyle(n).backgroundColor]));
 for(const [color,bg] of fields){
  expect(await rgb(page,color),name+' field text').toBe(await rgb(page,await value(page.locator('html'),'--vi-text')));
  expect(await rgb(page,bg),name+' field background').toBe(await rgb(page,await value(page.locator('html'),'--vi-surface-raised')));
 }
}
// One close button everywhere: quiet until it is under the pointer, ringed with the accent from the keyboard.
async function closeLook(page,button,name){
 await page.mouse.move(0,0);
 // Every close cross is the same icon on the same click area; a button that says `Close` keeps its word.
 if((await button.innerText()).trim()!=='Close'){
  const size=await button.evaluate(n=>{const r=n.getBoundingClientRect(),i=n.querySelector('svg')?.getBoundingClientRect();return [r.width,r.height,i?.width,i?.height]});
  if(name!=='Logs')expect(size,name+' close size').toEqual([30,30,16,16]);
  else expect(size.slice(0,2),name+' close size').toEqual([30,30]);
 }
 const s=await button.evaluate(n=>{const c=getComputedStyle(n);return {radius:c.borderTopLeftRadius,bg:c.backgroundColor,border:c.borderTopColor,color:c.color}});
 expect(s.radius,name+' close radius').toBe('14px');
 expect([await rgb(page,s.bg),await rgb(page,s.border)].map(v=>v.split(',')[3]),name+' close quiet').toEqual(['0','0']);
 expect(await rgb(page,s.color),name+' close color').toBe(await rgb(page,await value(page.locator('html'),'--vi-muted')));
 await button.focus();await page.keyboard.press('Shift+Tab');await page.keyboard.press('Tab');
 const o=await button.evaluate(n=>{const c=getComputedStyle(n);return [c.outlineStyle,c.outlineWidth,c.outlineColor,c.getPropertyValue('--vi-accent').trim()]});
 expect(o.slice(0,2),name+' focus').toEqual(['solid','2px']);
 expect(await rgb(page,o[2]),name+' focus color').toBe(await rgb(page,o[3]));
}
const accent=async(page,locator,color,name)=>expect(await rgb(page,await value(locator,'--vi-accent')),name+' accent').toBe(await rgb(page,color));
const fail=(locator,text,cls)=>locator.evaluate((n,[text,cls])=>{n.textContent=text;if(cls)n.classList.add(cls)},[text,cls]);

let errors;
test.beforeEach(async({page})=>{errors=[];page.on('pageerror',e=>errors.push(e.message));await page.setViewportSize({width:1600,height:1000})});
test.afterEach(async({page})=>{expect(errors).toEqual([]);await page.unrouteAll({behavior:'ignoreErrors'})});
const start=async page=>{await page.goto('/');await expect(page.locator('#vi-pocket')).toBeVisible()};

test('Quick Note and its note windows: lavender, empty and filled',async({page})=>{
 await start(page);
 await press(dock(page,'Quick Note'));const main=page.locator('#pocket-panel');
 await look(page,main,'Quick Note empty','#pocket-panel');
 await accent(page,main,'#be9af7','Quick Note');
 await closeLook(page,main.getByRole('button',{name:'Minimize'}),'Quick Note');
 await main.getByLabel('Quick note text').fill('Some words');await fail(main.locator('.capture small'),'Could not save.');
 await look(page,main,'Quick Note filled','#pocket-panel');
 await main.getByRole('button',{name:'New note'}).click();
 const note=page.locator('.pocket-note');await note.getByLabel('Edit note').fill('More words');
 await look(page,note,'Note window','.pocket-note');
 await accent(page,note,'#be9af7','Note window');
 await closeLook(page,note.getByRole('button',{name:'Close note'}),'Note window');
 await main.getByRole('button',{name:'My notes'}).click();await expect(main.getByLabel('Find a note')).toBeVisible();
 await look(page,main,'My notes','#pocket-panel');
});

test('Vi: cyan, with its messages',async({page})=>{
 await start(page);
 await page.route('**/api/widget/stream',r=>r.fulfill({contentType:'text/event-stream',body:'data: '+JSON.stringify({type:'delta',text:'Sure.'})+'\n\ndata: '+JSON.stringify({type:'done',status:'complete',model:'m',cut:false})+'\n\n'}));
 await press(dock(page,'Vi'));const vi=page.locator('#ask-vi-panel');
 await look(page,vi,'Vi','#ask-vi-panel');
 await accent(page,vi,'#65ded4','Vi');
 await closeLook(page,vi.getByRole('button',{name:'Minimize'}),'Vi');
 await vi.getByLabel('Message Vi',{exact:true}).fill('Hello');await look(page,vi,'Vi filled','#ask-vi-panel');
});

test('Logs, the Watcher and the music library',async({page})=>{
 await start(page);
 await press(dock(page,'Logs'));const logs=page.locator('#vx-log');
 await look(page,logs,'Logs','#vx-log');
 await closeLook(page,logs.getByRole('button',{name:'Hide logs'}).or(logs.locator('#vx-hide')),'Logs');
 await logs.getByRole('button',{name:'Terminal',exact:true}).click();await look(page,logs,'Terminal','#vx-log');
 await press(dock(page,'Logs'));
 await press(page.locator('#watcher-open'));await look(page,page.locator('#wt-detail'),'Watcher','#wt-detail');
 await press(page.locator('#watcher-open'));
 await press(dock(page,'Open music library'));const music=page.locator('#music-panel');
 await look(page,music,'Music','#music-panel');
 await closeLook(page,music.getByRole('button',{name:'Close music'}),'Music');
});

test('Global search and the confirmation dialog',async({page})=>{
 await start(page);
 await press(dock(page,'Search'));const search=page.locator('.vi-global-search');
 await search.getByRole('searchbox').fill('zzzz-nothing');
 await look(page,search,'Global search','.vi-global-search');
 await closeLook(page,search.getByRole('button',{name:'Close search'}),'Global search');
 await page.keyboard.press('Escape');
 await page.evaluate(()=>document.querySelector('#confirm-dialog').showModal());
 const confirm=page.locator('#confirm-dialog');
 await look(page,confirm,'Confirmation','#confirm-dialog');
 await closeLook(page,confirm.locator('.dialog-heading .icon-button'),'Confirmation');
});

test('Planner and Tasks: sage, filled and in error, over every page',async({page})=>{
 await page.addInitScript(rows=>{localStorage.removeItem('vi.dashboard.layout.v3');localStorage.setItem('vi.dashboard.layout.v2',JSON.stringify(rows))},[{id:'planner',size:'medium',side:'left',hidden:false}]);
 await openHome(page);
 await page.locator('.daily-widget[data-widget=planner] h3').getByRole('button').click();
 const dialog=page.locator('.pl-dialog');
 await look(page,dialog,'Planner calendar','.pl-dialog');
 await accent(page,dialog,'#83cba7','Planner');
 await closeLook(page,dialog.locator('[data-pl=close]'),'Planner');
 await dialog.getByRole('button',{name:'Tasks',exact:true}).click();await dialog.getByRole('button',{name:'+ Task',exact:true}).click();
 await dialog.locator('input[name=title]:not([aria-label])').fill('Buy bread');await look(page,dialog,'Planner new task','.pl-dialog');
 await fail(dialog.locator('.pl-feedback'),'Could not save.','pl-error');
 expect(low(await contrasts(page,'.pl-dialog *')),'Planner error').toEqual([]);
});

test('LouLou: mint, on every tab',async({page})=>{
 await page.addInitScript(rows=>{localStorage.removeItem('vi.dashboard.layout.v3');localStorage.setItem('vi.dashboard.layout.v2',JSON.stringify(rows))},[{id:'loulou',size:'medium',side:'left',hidden:false}]);
 await openHome(page);
 await page.locator('.daily-widget[data-widget=loulou] h3').getByRole('button').click();
 const dialog=page.locator('.lou-dialog');
 await look(page,dialog,'LouLou today','.lou-dialog');
 await accent(page,dialog,'#77e6cd','LouLou');
 await closeLook(page,dialog.locator('[data-lou-close]'),'LouLou');
 for(const tab of ['Week','Health']){await dialog.getByRole('button',{name:tab,exact:true}).click();await look(page,dialog,'LouLou '+tab,'.lou-dialog')}
 await dialog.getByRole('button',{name:'Today',exact:true}).click();await dialog.getByRole('button',{name:'+ Meal',exact:true}).click();
 await dialog.locator('.lou-editor textarea').fill('Some food');await look(page,dialog,'LouLou entry','.lou-dialog');
 await fail(dialog.locator('.lou-error'),'Could not save.');
 expect(low(await contrasts(page,'.lou-dialog *')),'LouLou error').toEqual([]);
});

test('Windows from a tile: Weather, Briefing and Quick Note',async({page})=>{
 for(const [id,name] of [['weather','Weather'],['briefing','Daily Briefing'],['note','Quick Note']]){
  await page.addInitScript(rows=>{localStorage.removeItem('vi.dashboard.layout.v3');localStorage.setItem('vi.dashboard.layout.v2',JSON.stringify(rows))},[{id,size:'medium',side:'left',hidden:false}]);
  await openHome(page);
  await page.locator('.daily-widget[data-widget='+id+'] h3').getByRole('button').click();
  const dialog=page.getByRole('dialog',{name});
  await look(page,dialog,name,'.widget-dialog');
  await closeLook(page,dialog.getByRole('button',{name:'Close',exact:true}),name);
  await page.keyboard.press('Escape');
 }
});

test('Writer dialogs share the window look',async({page})=>{
 await start(page);
 const title='Look '+Math.random().toString(36).slice(2,8),{note}=await writer(page,{op:'new',title});
 await go(page,'writer');await expect(page.locator('#notes .writer-hub-head')).toBeVisible();
 await page.evaluate(id=>noteGuard.openNote(id),note.id);await expect(page.locator('#notes [aria-label=Title]')).toHaveValue(title);
 await page.evaluate(()=>{const d=document.createElement('dialog');d.id='zz-probe';d.innerHTML='<header><h2>Probe</h2></header><p>Text</p>';document.querySelector('#notes').append(d);d.showModal()});
 await look(page,page.locator('#zz-probe'),'Writer dialog','#zz-probe');
 await page.evaluate(()=>{const d=document.querySelector('#zz-probe');d.close();d.remove();document.querySelector('#wsearch').showModal()});
 await closeLook(page,page.locator('#wsearch').getByRole('button',{name:'Close search'}),'Writer search');
});

test('The dock windows stay opaque and keep their accent over every page',async({page})=>{
 await start(page);
 const float=await rgb(page,await value(page.locator('html'),'--vi-float'));
 for(const route of ['dashboard','assistant','writer','game-master','library','settings']){
  await go(page,route);
  for(const [name,selector,color] of [['Quick Note','#pocket-panel','#be9af7'],['Vi','#ask-vi-panel','#65ded4'],['Logs','#vx-log',null]]){
   await press(dock(page,name));const panel=page.locator(selector);await expect(panel,route+' '+name).toBeVisible();await page.waitForTimeout(250);
   expect(await rgb(page,await panel.evaluate(n=>getComputedStyle(n).backgroundColor)),route+' '+name+' background').toBe(float);
   expect(low(await contrasts(page,selector+' *')),route+' '+name+' contrast').toEqual([]);
   if(color)await accent(page,panel,color,route+' '+name);
   await press(dock(page,name));await expect(panel).toBeHidden();
  }
 }
});

test('No window writes its close cross as text',()=>{
 const written=['planner','app','global-search','writer','game-master'].flatMap(name=>(fs.readFileSync(new URL('../web/'+name+'.js',import.meta.url),'utf8').match(/<button[^>]*(data-close|data-lou-close|data-pl="close"|aria-label="Close[^"]*"|class="gm-btn")[^>]*>×/g)||[]).map(x=>name+': '+x));
 expect([...written,...(fs.readFileSync(new URL('../web/index.html',import.meta.url),'utf8').match(/<button[^>]*>×/g)||[])]).toEqual([]);
});

test('Vi: its controls keep the header\'s margin, down to the smallest width',async({page})=>{
 for(const width of [440,280]){
  await page.addInitScript(width=>width<440&&localStorage.setItem('vi.pocket.size.vi',JSON.stringify({width,height:500})),width);
  await start(page);await press(dock(page,'Vi'));const vi=page.locator('#ask-vi-panel');await expect(vi).toBeVisible();await page.waitForTimeout(350);
  const m=await vi.evaluate(p=>{const box=p.getBoundingClientRect(),pad=parseFloat(getComputedStyle(p.querySelector('header')).paddingLeft);
   const edges=[...p.querySelectorAll('.companion :is([aria-label="Command presets"],[aria-label="Message Vi"],footer)')].filter(n=>n.getClientRects().length).map(n=>{const r=n.getBoundingClientRect();return [Math.round(r.left-box.left-1),Math.round(box.right-r.right-1)]});
   const buttons=[...p.querySelectorAll('.companion footer button')].filter(n=>n.getClientRects().length).map(n=>{const r=n.getBoundingClientRect(),i=n.querySelector('svg').getBoundingClientRect();return [r.width,r.height,i.width,r.left>=box.left+pad,r.right<=box.right-pad]});
   return {width:Math.round(box.width),pad,edges,buttons,over:p.scrollWidth-p.clientWidth}});
  expect(m.width,'window width').toBe(width);expect(m.pad,'header margin').toBe(12);
  expect(m.edges,width+' margins').toEqual([[12,12],[12,12],[12,12]]);
  expect(m.buttons.length).toBeGreaterThan(2);
  for(const b of m.buttons)expect(b,width+' buttons').toEqual([30,30,16,true,true]);
  expect(m.over,width+' overflow').toBeLessThanOrEqual(0);
  await page.screenshot({path:'artifacts/aurora-step-6-vi-'+width+'.png'});
 }
});
