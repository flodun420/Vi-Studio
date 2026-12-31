import {test,expect} from '@playwright/test';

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
test.afterEach(()=>expect(errors).toEqual([]));

test('Messages and message bar share one column of at most 900 px',async({page})=>{
 await show(page,hello);
 for(const [width,height] of [[2560,1300],[1920,1080],[1366,768],[700,900]])for(const open of [true,false]){
  await page.setViewportSize({width,height});
  await page.evaluate(open=>document.querySelector('#assistant-layout').classList.toggle('history-open',open),open);
  await page.waitForTimeout(150);
  const [column,list,bar,panel]=await Promise.all(['.chat-column','#chat-messages','#composer','.chat-panel'].map(s=>box(page.locator(s))));
  const at=width+(open?' open':' folded');
  expect(column.width,at+' width').toBeLessThanOrEqual(900);
  for(const [name,b] of [['messages',list],['bar',bar]]){
   expect(Math.abs(b.x-column.x),at+' '+name+' left').toBeLessThanOrEqual(1);
   expect(Math.abs(b.x+b.width-column.x-column.width),at+' '+name+' right').toBeLessThanOrEqual(1);
  }
  // Centred in the panel, and the whole panel when it is narrow.
  expect(Math.abs((column.x-panel.x)-(panel.x+panel.width-column.x-column.width)),at+' centred').toBeLessThanOrEqual(2);
  if(width===700)expect(column.width,at+' takes the width').toBeGreaterThan(width-60);
  if(width===2560)expect(column.width,at+' full column').toBe(900);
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
 // The window's own corner stays empty.
 expect(f.x,'not in the corner').toBeGreaterThan(100);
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
