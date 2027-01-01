/* global state, renderMessages, updateModelSelects, talkMode:writable */
import {test,expect} from '@playwright/test';
import {contrasts} from './contrast.js';

// The Aurora look of the Assistant: a reading column, the history at the right, the Dashboard's message bar.
const box=locator=>locator.boundingBox();
const say=(id,role,content,extra={})=>({id:String(id),role,content,model_id:'local-test',versions:[],created_at:'2026-12-24T10:00:00Z',...extra});
const show=(page,messages)=>page.evaluate(messages=>{state.chat={id:'demo',title:'Demo',model_id:'local-test',messages};renderMessages()},messages);
const hello=[say(1,'user','Hello Vi'),say(2,'assistant','Hello! '.repeat(60))];

let errors;
test.beforeEach(async({page})=>{
 errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.setViewportSize({width:1600,height:1000});await page.goto('/');
 await page.locator('.nav-item[data-route=assistant]').click();await expect(page.locator('#vx-face')).toBeVisible();
});
// The tests share one database: leave no made-up model behind.
const forget=async page=>{const r=await page.request.post('/api/settings',{data:{selected_model:''},headers:{Origin:new URL(page.url()).origin}});expect(r.ok()).toBe(true)};
test.afterEach(async({page})=>{await forget(page);expect(errors).toEqual([])});

test('Messages and message bar share one column, up to the history',async({page})=>{
 await show(page,hello);
 for(const [width,height] of [[2560,1300],[1920,1080],[1366,768],[700,900]])for(const open of [true,false]){
  await page.setViewportSize({width,height});
  await page.evaluate(open=>document.querySelector('#assistant-layout').classList.toggle('history-open',open),open);
  await page.waitForTimeout(150);
  const [column,list,bar,panel]=await Promise.all(['.chat-column','#chat-messages','#composer','.chat-panel'].map(s=>box(page.locator(s))));
  const at=width+(open?' open':' folded');
  // No empty band: the column fills its panel, and a small gap leads to the history.
  expect(panel.width-column.width,at+' width').toBeLessThanOrEqual(32);
  if(open&&width>900){const gap=(await box(page.locator('#vi-history-panel'))).x-column.x-column.width;expect(gap,at+' gap').toBeGreaterThanOrEqual(12);expect(gap,at+' gap').toBeLessThanOrEqual(40)}
  for(const [name,b] of [['messages',list],['bar',bar]]){
   expect(Math.abs(b.x-column.x),at+' '+name+' left').toBeLessThanOrEqual(1);
   expect(Math.abs(b.x+b.width-column.x-column.width),at+' '+name+' right').toBeLessThanOrEqual(1);
  }
  // Centred in the panel, and the whole panel when it is narrow.
  expect(Math.abs((column.x-panel.x)-(panel.x+panel.width-column.x-column.width)),at+' centred').toBeLessThanOrEqual(2);
  if(width===700)expect(column.width,at+' takes the width').toBeGreaterThan(width-60);
 }
});

test('Vi is in the middle of an empty conversation, then at the top left of the column',async({page})=>{
 const face=page.locator('#vx-face'),column=page.locator('.chat-column');
 let [f,c]=await Promise.all([box(face),box(column)]);
 expect(Math.abs(f.x+f.width/2-c.x-c.width/2),'centred').toBeLessThanOrEqual(3);
 expect(f.y+f.height/2,'mid height').toBeGreaterThan(c.y+c.height*.25);
 await page.screenshot({path:'artifacts/aurora-step-6-empty.png'});
 await show(page,hello);await page.waitForTimeout(200);
 [f,c]=await Promise.all([box(face),box(column)]);
 expect(f.x-c.x,'left of the column').toBeLessThan(16);
 expect(f.y-c.y,'top of the column').toBeLessThan(90);
 // Below the title of the conversation, not in the window's own corner.
 const head=await box(page.locator('.chat-head'));expect(f.y,'under the title').toBeGreaterThanOrEqual(head.y+head.height);
 await page.screenshot({path:'artifacts/aurora-step-6-short.png'});
});

// A table is shown as its lines of text, which wrap; only a code block scrolls sideways.
test('A wide code block scrolls inside itself and a wide table never widens the page',async({page})=>{
 const wide='x'.repeat(600);
 await show(page,[say(1,'user','Show me'),say(2,'assistant','```\n'+wide+'\n```\n\n|'+' col |'.repeat(30)+'\n|'+'---|'.repeat(30)+'\n|'+' abcdefghij |'.repeat(30))]);
 for(const width of [1600,700]){
  await page.setViewportSize({width,height:900});await page.waitForTimeout(150);
  const m=await page.evaluate(()=>({page:document.documentElement.scrollWidth-innerWidth,list:(n=>n.scrollWidth-n.clientWidth)(document.querySelector('#chat-messages')),
   pre:(n=>[n.scrollWidth>n.clientWidth,n.getBoundingClientRect().right<=n.closest('.message').getBoundingClientRect().right+1])(document.querySelector('#chat-messages pre'))}));
  expect(m.page,width+' page').toBeLessThanOrEqual(0);
  expect(m.list,width+' list').toBeLessThanOrEqual(1);
  expect(m.pre,width+' code').toEqual([true,true]);
 }
 await page.setViewportSize({width:1600,height:1000});
 await page.screenshot({path:'artifacts/aurora-step-6-code.png'});
});

test('Two hundred messages open on the last one and stay where one scrolls',async({page})=>{
 await show(page,Array.from({length:200},(_,i)=>say(i+1,i%2?'assistant':'user','Message number '+(i+1)+' '.concat('word '.repeat(i%2?40:6)))));
 const list=page.locator('#chat-messages'),gap=()=>list.evaluate(n=>n.scrollHeight-n.clientHeight-n.scrollTop);
 await page.waitForTimeout(400);expect(await gap(),'last message shown').toBeLessThanOrEqual(2);
 await page.screenshot({path:'artifacts/aurora-step-6-long.png'});
 await list.hover();
 for(let i=0;i<5;i++)await page.mouse.wheel(0,-700);
 await page.waitForTimeout(300);const at=await list.evaluate(n=>n.scrollTop);await page.waitForTimeout(600);
 expect(await list.evaluate(n=>n.scrollTop),'no jump').toBe(at);
});

test('The conversation ends above the floating buttons',async({page})=>{
 await show(page,hello);
 for(const [width,height] of [[1600,1000],[1093,614],[700,900],[450,800]]){
  await page.setViewportSize({width,height});await page.waitForTimeout(150);
  const bar=await box(page.locator('#composer')),dock=await box(page.locator('#vi-dock'));
  expect(bar.y+bar.height,width+' bar above the buttons').toBeLessThanOrEqual(dock.y+1);
 }
});

const controls=bar=>bar.evaluate(form=>[...form.querySelectorAll('button,textarea,select,input')].filter(n=>n.getClientRects().length&&n.id!=='model-refresh'&&n.getAttribute('aria-label')!=='Check project'&&!n.closest('[popover]'))
 .map(n=>{const r=n.getBoundingClientRect(),c=getComputedStyle(n);return {name:n.id==='assistant-model'||n.classList.contains('composer-model')?'model':n.tagName==='TEXTAREA'?'message':n.getAttribute('aria-label'),height:r.height,radius:c.borderTopLeftRadius,x:r.x}}).sort((a,b)=>a.x-b.x).map(({x,...rest})=>rest));
const frame=bar=>bar.evaluate(n=>{const c=getComputedStyle(n);return [c.backgroundColor,c.borderTopColor,c.borderTopLeftRadius,c.paddingTop,c.paddingLeft,c.columnGap]});

test('The message bar is the one of the Dashboard',async({page})=>{
 const bar=await controls(page.locator('#composer')),look=await frame(page.locator('#composer'));
 await page.locator('.nav-item[data-route=dashboard]').click();const home=page.locator('#dashboard-compose');await expect(home).toBeVisible();
 // Same controls in the same order; only the message field has its own line in the reading column.
 const others=list=>list.filter(c=>c.name!=='message'),field=list=>list.find(c=>c.name==='message');
 const dashboard=await controls(home);
 expect(others(bar)).toEqual(others(dashboard));
 expect(field(bar)).toEqual(field(dashboard));
 // What only the Assistant adds to the bar has the same size.
 await page.locator('.nav-item[data-route=assistant]').click();
 expect(await page.locator('#composer button:visible').evaluateAll(list=>[...new Set(list.filter(n=>!n.closest('[popover]')).map(n=>n.getBoundingClientRect().height))])).toEqual([40]);
 await page.locator('.nav-item[data-route=dashboard]').click();
 expect(look).toEqual(await frame(home));
});

test('One model choice, in the bar with its refresh button; changing it ends a voice chat',async({page})=>{
 await expect(page.getByRole('combobox',{name:/model/i})).toHaveCount(1);
 await expect(page.locator('#composer #assistant-model')).toHaveCount(1);
 await page.evaluate(()=>{state.models=[{id:'a',name:'A'},{id:'b',name:'B'}];state.hiddenModels=[];state.model='a';updateModelSelects()});
 for(const width of [1600,700]){
  await page.setViewportSize({width,height:900});await page.waitForTimeout(150);
  const [model,refresh]=await Promise.all([box(page.locator('#assistant-model')),box(page.getByRole('button',{name:'Refresh model list'}))]);
  expect(refresh.x-model.x-model.width,width+' beside').toBeGreaterThanOrEqual(0);
  expect(refresh.x-model.x-model.width,width+' beside').toBeLessThanOrEqual(12);
  expect(Math.abs(refresh.y+refresh.height/2-model.y-model.height/2),width+' line').toBeLessThanOrEqual(2);
  const bar=await box(page.locator('#composer'));expect(refresh.x+refresh.width).toBeLessThanOrEqual(bar.x+bar.width+1);
 }
 await page.evaluate(()=>{talkMode=true;document.querySelector('#talk-banner').hidden=false});
 await page.locator('#assistant-model').selectOption('b');
 await expect(page.locator('#talk-banner')).toBeHidden();
 expect(await page.evaluate(()=>[talkMode,state.model])).toEqual([false,'b']);
 await page.screenshot({path:'artifacts/aurora-step-6-700.png'});
});

const low=async(page,selector)=>(await contrasts(page,selector)).filter(x=>x.ratio<4.5).map(x=>x.text+' '+x.ratio.toFixed(2));
const rows=['#ff9aa5','#ffb27a','#f4d06f','#8fe3a5','#71dcd7','#8dbbff','#b9a7ff','#f2a3e4'].map((color,i)=>({id:'c'+i,title:'Zeph '+i,color,model_id:'local-test',message_count:2,updated_at:new Date().toISOString()}));
const listRows=page=>page.route('**/api/chats?*',r=>r.fulfill({json:{chats:rows}}));
const actions=page=>page.locator('#chat-messages .message-toolbar');
const opacity=locator=>locator.evaluate(n=>getComputedStyle(n).opacity);

test('The history stays at the right, folds, and keeps its controls after a reload',async({page})=>{
 await listRows(page);await page.reload();await page.locator('.nav-item[data-route=assistant]').click();
 const history=page.locator('#vi-history-panel');await expect(history).toBeVisible();
 const [h,c]=await Promise.all([box(history),box(page.locator('.chat-column'))]);expect(h.x).toBeGreaterThanOrEqual(c.x+c.width);
 for(const name of ['Chats','Projects','Project settings'])await expect(history.getByRole('button',{name,exact:true})).toBeVisible();
 await expect(history.getByRole('searchbox')).toBeVisible();
 await history.getByRole('button',{name:'Options for Zeph 0'}).click();
 for(const name of ['Pin conversation','Rename…','Move to project…','Export conversation','Delete conversation'])await expect(page.locator('#row-options').getByRole('button',{name})).toBeVisible();
 await expect(page.locator('#row-options [role=group] button')).toHaveCount(9);
 await page.keyboard.press('Escape');
 await history.locator('#vi-fold').click();await expect(history).toBeHidden();
 await page.reload();await page.locator('.nav-item[data-route=assistant]').click();
 await expect(page.locator('#vx-face')).toBeVisible();await expect(history).toBeHidden();
 await page.screenshot({path:'artifacts/aurora-step-6-folded.png'});
 await page.locator('#vi-history').click();await expect(history).toBeVisible();
});

test('Message actions are quiet icons, shown on hover and from the keyboard',async({page})=>{
 await show(page,hello);await page.mouse.move(0,0);
 const bar=actions(page).first(),button=bar.getByRole('button',{name:'Copy message'});
 await expect.poll(()=>opacity(bar)).toBe('0');
 for(const b of await actions(page).locator('button').all()){
  if(!await b.isVisible())continue;
  expect([await b.getAttribute('title'),await b.getAttribute('aria-label')].every(Boolean)).toBe(true);
  expect(await b.evaluate(n=>{const c=getComputedStyle(n);return [c.backgroundColor,n.textContent.trim()]})).toEqual(['rgba(0, 0, 0, 0)','']);
 }
 await page.locator('#chat-messages .message').first().hover();await expect.poll(()=>opacity(bar)).toBe('1');
 await page.mouse.move(0,0);await expect.poll(()=>opacity(bar)).toBe('0');
 await button.focus();await page.keyboard.press('Shift+Tab');await page.keyboard.press('Tab');await expect.poll(()=>opacity(bar)).toBe('1');
 expect(await button.evaluate(n=>getComputedStyle(n).outlineStyle)).toBe('solid');
});

test('A touch screen always shows the message actions',async({browser,baseURL})=>{
 const context=await browser.newContext({baseURL,viewport:{width:700,height:900},hasTouch:true,isMobile:true}),page=await context.newPage();
 await page.goto('/');await page.locator('.nav-item[data-route=assistant]').click();await expect(page.locator('#vx-face')).toBeVisible();
 await show(page,hello);
 await expect.poll(()=>opacity(actions(page).first())).toBe('1');
 await context.close();
});

test('Every state of a conversation is readable',async({page})=>{
 await listRows(page);
 await page.reload();await page.locator('.nav-item[data-route=assistant]').click();
 await expect(page.locator('.chat-row')).toHaveCount(8);
 const states={
  empty:[],
  waiting:[say(1,'user','Hello'),say(2,'assistant','',{status:'streaming'})],
  cut:[say(1,'user','Hello'),say(2,'assistant','Half an ans',{cut:true,status:'complete'})],
  interrupted:[say(1,'user','Hello'),say(2,'assistant','Half',{status:'interrupted'})],
  error:[say(1,'user','Hello'),say(2,'assistant','No reply.',{status:'error'})],
  older:[say(1,'user','Hello'),say(2,'assistant','Old',{model_id:'',versions:[1,2],version:0})]
 };
 for(const [name,messages] of Object.entries(states)){
  await show(page,messages);
  if(name==='cut')await expect(page.getByRole('button',{name:'Continue',exact:true})).toBeVisible();
  if(name==='older')await expect(page.locator('#chat-messages .role').last()).toHaveText('Unknown model',{ignoreCase:true});
  if(messages.length)await page.locator('#chat-messages .message').last().hover();
  await page.waitForTimeout(250);
  expect(await low(page,'#assistant-layout *'),name).toEqual([]);
  await page.screenshot({path:'artifacts/aurora-step-6-state-'+name+'.png'});
 }
 // Open WebUI offline, then the vault locked.
 for(const [name,text,button] of [['offline','Open WebUI is offline.','Retry'],['locked','Your vault is locked.','Unlock vault']]){
  await page.evaluate(([text,button])=>{const n=document.querySelector('#vi-access');n.hidden=false;n.querySelector('span').textContent=text;n.querySelector('button').textContent=button},[text,button]);
  await page.waitForTimeout(150);
  expect(await low(page,'#assistant-layout *'),name).toEqual([]);
  await page.screenshot({path:'artifacts/aurora-step-6-'+name+'.png'});
 }
 // The panel and its notices use the shared surfaces, not the old blues.
 const value=name=>page.evaluate(name=>{const x=document.createElement('canvas').getContext('2d');x.fillStyle=getComputedStyle(document.documentElement).getPropertyValue(name);x.fillRect(0,0,1,1);return [...x.getImageData(0,0,1,1).data].join()},name);
 const paint=selector=>page.locator(selector).first().evaluate(n=>{const x=document.createElement('canvas').getContext('2d');x.fillStyle=getComputedStyle(n).backgroundColor;x.fillRect(0,0,1,1);return [...x.getImageData(0,0,1,1).data].join()});
 expect(await paint('#vi-access'),'notice').toBe(await value('--vi-surface'));
 expect(await paint('#vi-history-panel'),'history').toBe(await value('--vi-surface'));
 await show(page,hello);
 // The bubble holds the words only: the hidden actions under it leave no empty block.
 expect(await paint('#chat-messages .message.user .message-content'),'own message').toBe(await value('--vi-surface-raised'));
 expect(await paint('#chat-messages .message.user'),'around it').toBe('0,0,0,0');
 await show(page,[say(1,'assistant','```\nx\n```')]);
 expect(await paint('.code-block header'),'code header').toBe(await value('--vi-surface-raised'));
 expect(await paint('.code-block'),'code').toBe(await value('--vi-surface'));
 await show(page,hello);
 expect(await paint('#chat-messages .message.assistant'),'answer').toBe('0,0,0,0');
});

test('The message field has its own line, above the other controls of the bar',async({page})=>{
 for(const [width,height] of [[1600,1000],[700,900]]){
  await page.setViewportSize({width,height});await page.waitForTimeout(150);
  const [bar,field,add,send]=await Promise.all(['#composer','#message-input','#vi-add','#send-button'].map(s=>box(page.locator(s))));
  expect(bar.width-field.width,width+' full line').toBeLessThanOrEqual(20);
  for(const b of [add,send])expect(b.y,width+' below').toBeGreaterThanOrEqual(field.y+field.height);
 }
 // The keyboard goes through the bar as it is read.
 await page.locator('#message-input').focus();await page.keyboard.press('Tab');
 await expect(page.locator('#vi-add')).toBeFocused();
 await page.screenshot({path:'artifacts/aurora-step-6-field.png'});
});

test('Send is at the right edge of the bar',async({page})=>{
 for(const width of [1920,1600,1093,700,450]){
  await page.setViewportSize({width,height:900});await page.waitForTimeout(150);
  const [bar,send,talk]=await Promise.all(['#composer','#send-button','#vi-talk'].map(s=>box(page.locator(s))));
  const gap=bar.x+bar.width-send.x-send.width;
  expect(gap,width+' inside').toBeGreaterThanOrEqual(4);expect(gap,width+' at the edge').toBeLessThanOrEqual(12);
  if(width>1000)expect(Math.abs(send.y-talk.y),width+' same line').toBeLessThanOrEqual(1);
 }
});

test('The first words of an empty conversation are centred under Vi',async({page})=>{
 const text=()=>page.locator('#chat-messages .empty-state').evaluate(n=>{const r=document.createRange();r.selectNodeContents(n);const b=r.getBoundingClientRect();return {x:b.x,width:b.width,y:b.y}});
 for(const [width,height] of [[1920,1080],[1600,1000],[1366,768],[700,900]]){
  await page.setViewportSize({width,height});await page.waitForTimeout(150);
  const [t,f,c]=[await text(),await box(page.locator('#vx-face')),await box(page.locator('.chat-column'))];
  expect(Math.abs(t.x+t.width/2-c.x-c.width/2),width+' column').toBeLessThanOrEqual(3);
  expect(Math.abs(t.x+t.width/2-f.x-f.width/2),width+' Vi').toBeLessThanOrEqual(3);
 }
});
