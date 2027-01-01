import {test,expect} from '@playwright/test';
import {go,pinBars} from './bars.js';

test.beforeEach(({page})=>pinBars(page));
/* global state, renderMessages */

const box=locator=>locator.boundingBox();

test.beforeEach(async({page})=>{await page.goto('/');await expect(page.locator('#vi-pocket')).toBeVisible()});

test('The header holds the six pages only, Settings right after Builder',async({page})=>{
 await expect(page.locator('.shell-header .brand')).toHaveCount(0);
 for(const route of ['dashboard','game-master','settings']){
  await go(page,route);
  await expect(page.locator('#page-title')).toHaveCount(0);
 }
 expect(await page.locator('#primary-nav button').evaluateAll(all=>all.map(b=>b.getAttribute('aria-label'))))
  .toEqual(['Dashboard','Assistant','Writer','Game Master','Builder','Settings']);
 await expect(page.locator('#vi-dock [data-route=settings]')).toHaveCount(0);
 const [builder,settings]=[await box(page.locator('[data-route=library]')),await box(page.locator('#vi-settings'))];
 expect([settings.y,settings.width,settings.height]).toEqual([builder.y,builder.width,builder.height]);
 expect(settings.x).toBeGreaterThan(builder.x);
 // The group stays centered without the logo.
 const nav=await box(page.locator('#primary-nav'));
 expect(Math.abs(nav.x+nav.width/2-720)).toBeLessThan(2);
});

// The four widths of Aurora, and the same ones at 125% zoom.
const WIDTHS=[2560,2048,1920,1536,1366,1093,700,560];

test('The pages float in a centered pill, without a bar across the window',async({page})=>{
 const header=page.locator('.shell-header'),nav=page.locator('#primary-nav');
 await expect(header).toHaveCSS('background-color','rgba(0, 0, 0, 0)');
 await expect(header).toHaveCSS('background-image','none');
 await expect(header).toHaveCSS('border-bottom-width','0px');
 await expect(nav).toHaveCSS('background-color','rgb(21, 22, 32)');
 await expect(nav).toHaveCSS('border-top-width','1px');
 expect(await nav.evaluate(n=>parseFloat(getComputedStyle(n).borderTopLeftRadius))).toBeGreaterThanOrEqual(18);
 for(const width of WIDTHS){
  await page.setViewportSize({width,height:900});
  await expect.poll(async()=>(await box(nav)).y,'shown at '+width).toBeGreaterThan(0);
  const pill=await box(nav),top=await box(header);
  expect(Math.abs(pill.x+pill.width/2-width/2),'centered at '+width).toBeLessThan(2);
  expect(pill.y).toBeGreaterThan(0);expect(pill.y+pill.height).toBeLessThanOrEqual(top.y+top.height);
  // The left corner stays empty: 200 pixels, or up to the pill when the window has less.
  const others=await header.evaluate(h=>[...h.querySelectorAll('*')].filter(n=>!n.closest('#primary-nav')&&n.getClientRects().length&&!n.classList.contains('topbar-actions')&&n.getBoundingClientRect().left<200).length);
  expect(others,'left corner at '+width).toBe(0);
  if(width>=700)expect(pill.x).toBeGreaterThanOrEqual(200);
  // A click beside the pill is for the page, on both sides.
  for(const x of [pill.x-20,pill.x+pill.width+20])
   expect(await page.evaluate(([x,y])=>!!document.elementFromPoint(x,y).closest('.shell-header'),[x,pill.y+pill.height/2]),'click at '+width).toBe(false);
 }
});

test('The current page is shown by its accent',async({page})=>{
 for(const route of ['dashboard','assistant','writer','game-master','library','settings']){
  const button=page.locator('.nav-item[data-route="'+route+'"]');
  await button.click();await expect(button).toHaveAttribute('aria-current','page');
  await expect(page.locator('#primary-nav [aria-current=page]')).toHaveCount(1);
  const accent=await page.evaluate(()=>{const n=document.createElement('i');n.style.color='var(--vi-accent)';document.body.append(n);const c=getComputedStyle(n).color;n.remove();return c});
  await expect(button).toHaveCSS('color',accent);
  // The page has no background of its own, which would draw the bars again.
  expect(await page.locator('#main-content').evaluate(n=>[getComputedStyle(n).backgroundColor,getComputedStyle(n).backgroundImage]),route).toEqual(['rgba(0, 0, 0, 0)','none']);
 }
 // The buttons of the page itself stay at the top right.
 await go(page,'assistant');
 const chat=await box(page.getByRole('button',{name:'New chat',exact:true}).locator('visible=true').first()),width=page.viewportSize().width;
 expect(chat.x).toBeGreaterThan(width/2);expect(chat.y).toBeLessThan(160);
});

test('Quit is alone left of the system monitor and gets its color under the pointer',async({page})=>{
 const button=page.locator('#vi-quit'),[quit,monitor]=[await box(button),await box(page.locator('#watcher-open'))];
 expect(quit.x+quit.width).toBeLessThan(monitor.x);
 await expect(page.locator('#studio-power button')).toHaveCount(1);
 await expect(page.getByRole('button',{name:/restart|reload/i})).toHaveCount(0);
 // At rest, it has the shape of the other floating buttons.
 await expect(button).toHaveCSS('background-color','rgb(21, 22, 32)');
 await expect(button).toHaveCSS('border-top-color','rgba(255, 255, 255, 0.08)');
 await page.screenshot({path:'artifacts/shell-dashboard.png'});
 await button.hover();
 await expect(button).toHaveCSS('background-color','color(srgb 0.302588 0.208627 0.249725)');
 await page.locator('#vi-dock').screenshot({path:'artifacts/shell-quit-hover.png'});
 await page.mouse.move(700,300);
 await expect(button).toHaveCSS('background-color','rgb(21, 22, 32)');
 // Reached with the keyboard, it shows the same way.
 await button.focus();await page.keyboard.press('Shift+Tab');await page.keyboard.press('Tab');
 await expect(button).toBeFocused();
 await expect(button).toHaveCSS('background-color','color(srgb 0.302588 0.208627 0.249725)');
});

test('Search is a small magnifier button',async({page})=>{
 const search=page.locator('#vi-dock').getByRole('button',{name:'Search',exact:true});
 await expect(search).toHaveText('');
 await expect(search.locator('svg')).toBeVisible();
 const size=await box(search);
 expect(size.width).toBeLessThanOrEqual(34);expect(size.height).toBeLessThanOrEqual(34);
 await search.click();
 await expect(page.getByRole('dialog',{name:'Global search'})).toBeVisible();
});

test('Search stays at the end of the bottom bar whatever loads first',async({page})=>{
 await page.route('**/global-search.js',async route=>{await new Promise(done=>setTimeout(done,1500));await route.continue()});
 await page.reload();
 const search=page.locator('#vi-dock').getByRole('button',{name:'Search',exact:true});
 await expect(search).toBeVisible();await expect(page.locator('#studio-clock')).toBeVisible();
 expect((await box(search)).x).toBeGreaterThan((await box(page.locator('#vi-pocket'))).x);
 await page.unrouteAll({behavior:'ignoreErrors'});
});

test('The session shows a large portrait and no Vi companion button',async({page})=>{
 const photo=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=c.height=64;const g=c.getContext('2d');g.fillStyle='#8a6fd0';g.fillRect(0,0,64,64);return c.toDataURL('image/jpeg')});
 const campaign={id:'portraitrun',name:'Portrait run',created:1700000000000,setup:{world:'starwars'},provider:'ollama',model:'',scene:[],journal:[],
  sheet:{name:'Scout',archetype:'smuggler',photo,attrs:{might:2,reflex:3,grit:2,wits:2,presence:2,insight:2},skills:{},hp:10,hpMax:10,inv:[],credits:0,meters:{light_dark:0,pressure:0,reputation:0}}};
 await page.evaluate(c=>localStorage.setItem('vi-studio-gm-v1',JSON.stringify({v:1,campaigns:[c],current:null})),campaign);
 await page.reload();await expect(page.locator('#vi-pocket')).toBeVisible();
 await go(page,'game-master');
 await page.locator('[data-act=open][data-id=portraitrun]').click();
 await expect(page.locator('.gm-session-head')).toBeVisible();
 await expect(page.locator('.gm-companion')).toHaveCount(0);
 // The panel buttons are centered, not packed on the left.
 const buttons=await page.locator('.gm-tabs>button').evaluateAll(all=>all.map(b=>b.getBoundingClientRect()).map(r=>[r.left,r.right])),row=await box(page.locator('.gm-session'));
 expect(Math.abs((buttons[0][0]+buttons.at(-1)[1])/2-(row.x+row.width/2))).toBeLessThan(2);
 const face=page.locator('.gm-session .sw-face');
 if(!await face.isVisible())await page.locator('.gm-tabs [data-act=panel][data-id=character]').click();
 const image=await box(face),panel=await box(page.locator('.gm-session .gm-panel-body',{has:page.locator('.sw-face')}));
 await page.screenshot({path:'artifacts/gm-portrait.png'});
 // It fills its panel instead of stopping at 150 pixels.
 expect(image.width).toBeGreaterThan(240);
 expect(image.width).toBeGreaterThan(panel.width-2);
 expect(image.height).toBeCloseTo(image.width,0);
});

test('A session button looks selected while its panel is shown',async({page})=>{
 const campaign={id:'pressedrun',name:'Pressed run',created:1700000000000,setup:{world:'starwars'},provider:'ollama',model:'',scene:[],journal:[],
  sheet:{name:'Scout',archetype:'smuggler',attrs:{might:2,reflex:3,grit:2,wits:2,presence:2,insight:2},skills:{},hp:10,hpMax:10,inv:[],credits:0,meters:{light_dark:0,pressure:0,reputation:0}}};
 await page.evaluate(c=>localStorage.setItem('vi-studio-gm-v1',JSON.stringify({v:1,campaigns:[c],current:null})),campaign);
 await page.reload();await expect(page.locator('#vi-pocket')).toBeVisible();
 await go(page,'game-master');
 await page.locator('[data-act=open][data-id=pressedrun]').click();
 const tab=name=>page.locator('.gm-tabs').getByRole('button',{name,exact:true});
 const look=async name=>{await page.mouse.move(5,300);return tab(name).evaluate(b=>{const s=getComputedStyle(b);return [s.backgroundColor,s.borderTopColor,s.color].join('|')})};
 const plain=await look('Memory');
 await tab('Inventory').click();
 for(const [on,off] of [['Inventory','Character'],['Character','Inventory']]){
  await tab(on).click();
  if(await tab(on).getAttribute('aria-pressed')==='false')await tab(on).click();
  await expect(tab(on)).toHaveAttribute('aria-pressed','true');
  const [a,b]=[(await look(on)).split('|'),plain.split('|')];
  // Fill, border and text all change.
  for(const i of [0,1,2])expect(a[i]).not.toBe(b[i]);
  await expect(tab(off)).toHaveAttribute('aria-pressed','false');
  expect(await look(off)).toBe(plain);
 }
 await page.screenshot({path:'artifacts/gm-selected.png'});
 await tab('Journal').focus();const journal=await tab('Journal').getAttribute('aria-pressed');
 await tab('Journal').click();
 await expect(tab('Journal')).toHaveAttribute('aria-pressed',journal==='true'?'false':'true');
});

test('The narrow header keeps the six pages on one line, without a new adventure button',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await go(page,'game-master');
 await expect(page.locator('#gm-root [data-act=new]')).toBeVisible();
 await expect(page.locator('.shell-header').getByRole('button',{name:'Start new adventure'})).toHaveCount(0);
 const nav=await box(page.locator('#primary-nav')),header=await box(page.locator('.shell-header'));
 await page.screenshot({path:'artifacts/shell-narrow.png'});
 expect(nav.x+nav.width).toBeLessThanOrEqual(390);
 expect(header.height).toBeLessThan(60);
});

test('The Vi logo sits in the left corner of the conversation, beside the messages',async({page})=>{
 const say=(id,role,content)=>({id,role,content,model_id:'local-test',versions:[],created_at:'2026-12-24T10:00:00Z'});
 await go(page,'assistant');
 const face=page.locator('#vx-face'),list=page.locator('#chat-messages');
 await expect(face).toBeVisible();
 await page.screenshot({path:'artifacts/assistant-logo-empty.png'});
 for(const [width,height] of [[1440,1000],[2000,1100],[1100,760]]){
  await page.setViewportSize({width,height});
  await page.evaluate(messages=>{state.chat={id:'demo',title:'Demo',model_id:'local-test',messages};renderMessages()},
   [say('1','user','Hello Vi'),say('2','assistant','Hello! '.repeat(60)),say('3','user','And now? '.repeat(40)),say('4','assistant','Done.')]);
  const [logo,panel,head,first,answer]=await Promise.all([box(face),box(page.locator('.chat-column')),box(page.locator('.chat-head')),box(list.locator('.message').first()),box(list.locator('.message.assistant').first())]);
  await page.screenshot({path:'artifacts/assistant-logo-'+width+'.png'});
  expect(logo.x-panel.x).toBeLessThan(30);
  expect(logo.x+logo.width/2).toBeLessThan(panel.x+panel.width/4);
  // Top corner, and messages start at the same height instead of below it.
  expect(logo.y-(head.y+head.height)).toBeLessThan(24);
  expect(first.y).toBeLessThan(logo.y+logo.height/2);
  // Nothing passes under the logo.
  expect(answer.x).toBeGreaterThanOrEqual(logo.x+logo.width);
 }
 // The logo still folds away, and gives its place back.
 await page.locator('#vx-size').click();
 await expect(face.locator('>svg')).toBeHidden();
 await page.locator('#vx-size').click();
 await expect(face.locator('>svg')).toBeVisible();
 await page.setViewportSize({width:390,height:844});
 await page.screenshot({path:'artifacts/assistant-logo-390.png'});
 // On a phone it stays above the messages.
 const [logo,messages]=await Promise.all([box(face),box(list)]);
 expect(messages.y).toBeGreaterThanOrEqual(logo.y+logo.height-1);
});

test('The date of the clock opens the Planner on the month',async({page})=>{
 const clock=page.locator('#studio-clock');
 await clock.getByRole('button',{name:'Open calendar',exact:true}).click();
 const planner=page.getByRole('dialog',{name:'Planner & Tasks'});
 await expect(planner.getByRole('button',{name:'Month',exact:true})).toHaveAttribute('aria-pressed','true');
 await expect(planner.locator('.pl-daycell')).toHaveCount(42);
 // Closing it brings the tiles up to date.
 const refreshed=page.waitForRequest(request=>request.url().includes('/api/planner?'));
 await planner.getByRole('button',{name:'Close Planner'}).click();
 await refreshed;
});

test('The clock still reorders with Alt and the arrows, from its date too',async({page})=>{
 const button=page.locator('#studio-clock').getByRole('button',{name:'Open calendar',exact:true});
 const place=()=>page.locator('#studio-clock').evaluate(n=>[...n.parentElement.children].indexOf(n));
 const before=await place();
 await button.focus();
 await page.keyboard.press(before===0?'Alt+ArrowRight':'Alt+ArrowLeft');
 expect(await place()).toBe(before===0?1:before-1);
 await expect(button).toBeFocused();
});
