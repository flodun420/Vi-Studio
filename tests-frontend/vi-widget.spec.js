import {test,expect} from '@playwright/test';
import {unfold} from './unfold.js';

test('The Vi Watcher panel opens at the far left',async({page})=>{
 await page.goto('/');
 await page.locator('#watcher-open').click();
 const panel=page.locator('#wt-detail');
 await expect(panel).toBeVisible();
 const box=await panel.boundingBox(),width=page.viewportSize().width;
 expect(box.x).toBeLessThanOrEqual(24);
 expect(box.x+box.width).toBeLessThan(width/2);
});

const LISTENING='rgb(98, 251, 186)',STANDBY='rgb(197, 98, 251)',OFF='rgb(107, 116, 137)';
const icon=page=>page.locator('#vi-pocket [aria-label="Vi"]');

// Vi Ear is scripted: the state it reports and the actions the page asks of it.
async function scriptedEar(page,state='off'){
 const ear={state,version:1,actions:[],set(next){this.state=next;this.version++}};
 await page.route(/\/api\/ear(\?.*)?$/,route=>{
  if(route.request().method()==='POST'){
   const {action}=route.request().postDataJSON();ear.actions.push(action);
   if(action==='start')ear.set('standby');
   if(action==='stop')ear.set('off');
  }
  return route.fulfill({json:{state:ear.state,message:'',unknown_words:[],actions:[],sequence:0,version:ear.version}});
 });
 await page.goto('/');await expect(page.locator('#vi-pocket')).toBeVisible();
 return ear;
}
// Where the dot sits, seen from the middle of the logo.
async function corner(page){
 const mark=await icon(page).locator('.vi-badge').boundingBox(),dot=await icon(page).locator('.vi-badge-dot').boundingBox();
 return {x:Math.sign(dot.x+dot.width/2-mark.x-mark.width/2),y:Math.sign(dot.y+dot.height/2-mark.y-mark.height/2),width:dot.width,height:dot.height};
}

test('The Vi icon is the Dashboard logo, not the one top left',async({page})=>{
 await scriptedEar(page);
 const center=page.locator('.daily-hologram path.vi-mark'),mine=icon(page).locator('svg path');
 await expect(mine).toHaveAttribute('d',await center.getAttribute('d'));
 expect(await mine.getAttribute('d')).not.toBe(await page.locator('.brand svg path').getAttribute('d'));
 const colors=stops=>stops.evaluateAll(all=>all.map(s=>s.getAttribute('stop-color')));
 expect(await colors(icon(page).locator('stop'))).toEqual(await colors(page.locator('.daily-hologram stop')));
 const box=await icon(page).locator('svg').boundingBox();
 expect([box.width,box.height]).toEqual([24,24]);
 // It keeps its drawing away from the Dashboard.
 await page.locator('#vi-settings').click();
 await expect(mine).toBeVisible();
});

test('The dot on the Vi icon follows what Vi Ear does',async({page})=>{
 const ear=await scriptedEar(page),dot=icon(page).locator('.vi-badge-dot');
 await expect(icon(page)).toHaveAccessibleDescription('Not listening');
 await expect(dot).toBeHidden();
 ear.set('standby');
 await expect(dot).toHaveCSS('background-color',STANDBY);
 expect(await corner(page)).toEqual({x:-1,y:1,width:6,height:6});
 await expect(icon(page)).toHaveAccessibleDescription('Waiting for the wake word');
 await page.screenshot({path:'artifacts/vi-icon-standby.png'});
 for(const state of ['listening','busy']){
  ear.set(state);
  await expect(icon(page)).toHaveAttribute('data-ear',state);
  await expect(dot).toHaveCSS('background-color',LISTENING);
  expect(await corner(page)).toEqual({x:1,y:-1,width:6,height:6});
 }
 await expect(icon(page)).toHaveAccessibleDescription('Listening for commands');
 await page.screenshot({path:'artifacts/vi-icon-listening.png'});
 ear.set('off');
 await expect(dot).toBeHidden();
});

const brand=page=>page.locator('.shell-header .brand');
async function brandCorner(page){
 const mark=await brand(page).locator('svg').boundingBox(),dot=await brand(page).locator('.vi-badge-dot').boundingBox();
 return {x:Math.sign(dot.x+dot.width/2-mark.x-mark.width/2),y:Math.sign(dot.y+dot.height/2-mark.y-mark.height/2),width:dot.width,height:dot.height};
}

test('The logo top left carries the same listening dot, and keeps its look',async({page})=>{
 const ear=await scriptedEar(page),dot=brand(page).locator('.vi-badge-dot');
 await expect(dot).toBeHidden();
 await expect(brand(page)).toHaveAccessibleName('Vi is not listening. Click to start listening.');
 await expect(brand(page)).toHaveCSS('background-color','rgba(0, 0, 0, 0)');
 await expect(brand(page)).toHaveCSS('border-top-width','0px');
 const box=await brand(page).locator('svg').boundingBox();
 expect([box.width,box.height]).toEqual([27,27]);
 ear.set('standby');
 await expect(dot).toHaveCSS('background-color',STANDBY);
 expect(await brandCorner(page)).toEqual({x:-1,y:1,width:6,height:6});
 ear.set('listening');
 await expect(dot).toHaveCSS('background-color',LISTENING);
 expect(await brandCorner(page)).toEqual({x:1,y:-1,width:6,height:6});
 await page.screenshot({path:'artifacts/vi-logo-listening.png'});
});

test('Clicking the logo starts and stops listening',async({page})=>{
 const ear=await scriptedEar(page);
 await page.locator('#primary-nav [data-route=writer]').click();
 await brand(page).click();
 await expect(brand(page)).toHaveAttribute('data-ear','standby');
 await expect(brand(page)).toHaveAccessibleName('Vi is waiting for the wake word. Click to stop listening.');
 await expect(icon(page)).toHaveAttribute('data-ear','standby');
 // By keyboard too.
 await brand(page).press('Enter');
 await expect(brand(page)).toHaveAttribute('data-ear','off');
 expect(ear.actions).toEqual(['start','stop']);
 await expect(page.locator('#primary-nav [data-route=writer]')).toHaveAttribute('aria-current','page');
});

test('No grey button is left, in the dock or in the Vi widget',async({page})=>{
 await scriptedEar(page);
 await icon(page).click();
 await expect(page.locator('#ask-vi-panel')).toBeVisible();
 await expect(page.locator('.vi-ear-light')).toHaveCount(0);
});

test('Settings → Vi Core switches listening and explains the dot',async({page})=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 const ear=await scriptedEar(page);
 await page.locator('#vi-settings').click();await page.getByRole('tab',{name:'Vi Core'}).click();await unfold(page);
 const card=page.locator('.listening-settings'),listening=card.getByRole('switch',{name:'Listening'});
 await expect(listening).toBeEnabled();
 await expect(listening).not.toBeChecked();
 await listening.click();
 await expect(listening).toBeChecked();
 await expect(icon(page)).toHaveAttribute('data-ear','standby');
 ear.set('off');
 await expect(listening).not.toBeChecked();
 await listening.click();await expect(listening).toBeChecked();
 await listening.click();await expect(listening).not.toBeChecked();
 expect(ear.actions).toEqual(['start','start','stop']);
 const rows=card.getByRole('list',{name:'Dot on the Vi icon'}).getByRole('listitem');
 await expect(rows).toHaveText(['Listening for commands: dot at the top right','Waiting for the wake word: dot at the bottom left','Off: no dot']);
 await expect(rows.nth(0).locator('.vi-badge-dot')).toHaveCSS('background-color',LISTENING);
 await expect(rows.nth(1).locator('.vi-badge-dot')).toHaveCSS('background-color',STANDBY);
 await expect(rows.nth(2).locator('.vi-badge-dot')).toBeHidden();
 // Each sentence sits next to its icon.
 const mark=await rows.nth(0).locator('.vi-badge').boundingBox(),text=await rows.nth(0).locator('span').boundingBox();
 expect(text.x-mark.x-mark.width).toBeLessThanOrEqual(24);
 await expect(page.getByLabel('Turn Vi Ear on')).toHaveCount(0);
 await expect(page.locator('.session-start')).toContainText('Read the Daily Briefing aloud');
 await expect(card).toContainText('Click the Vi logo at the top left of the window or of the Vi widget to start or stop listening.');
 // Listening sits right under "When Vi Studio opens".
 await expect(page.locator('.settings-fold:has(>.session-start) + .settings-fold:has(>.listening-settings)')).toHaveCount(1);
 await expect(page.locator('.listening-settings')).toContainText('Wake words');
 await expect(page.locator('.ear-settings')).toHaveCount(1);
 await expect(page.locator('.ear-settings').getByLabel('Wake words')).toHaveCount(0);
 await card.screenshot({path:'artifacts/settings-vi-dot.png'});
 expect(errors).toEqual([]);
});

test('The logo and its dot stay on a narrow window',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await scriptedEar(page,'standby');
 await expect(icon(page).locator('svg')).toBeVisible();
 await expect(icon(page).locator('.vi-badge-dot')).toBeVisible();
 expect(await corner(page)).toEqual({x:-1,y:1,width:6,height:6});
});

// The animated logo at the top left of the Vi widget window.
const face=page=>page.locator('#ask-vi-panel header .mini-vi');
const panelSize=page=>page.locator('#ask-vi-panel').boundingBox();
async function openWidget(page){
 await icon(page).click();
 await expect(face(page)).toBeVisible();
}
async function faceCorner(page){
 const mark=await face(page).boundingBox(),dot=await face(page).locator('.vi-badge-dot').boundingBox();
 return {x:Math.sign(dot.x+dot.width/2-mark.x-mark.width/2),y:Math.sign(dot.y+dot.height/2-mark.y-mark.height/2),width:dot.width,height:dot.height};
}

test('The widget logo keeps its drawing and animation, and gains the dots',async({page})=>{
 const ear=await scriptedEar(page);await openWidget(page);
 const dot=face(page).locator('.vi-badge-dot');
 await expect(face(page).locator('svg ellipse.vi-orbit-point, svg .vi-rings, svg path.vi-mark')).not.toHaveCount(0);
 await expect(face(page).locator('.vi-rings')).toHaveCSS('animation-name','vi-orbit');
 const box=await face(page).boundingBox();
 expect([box.width,box.height]).toEqual([66,66]);
 await expect(dot).toBeHidden();
 ear.set('standby');
 await expect(dot).toHaveCSS('background-color',STANDBY);
 expect(await faceCorner(page)).toEqual({x:-1,y:1,width:7,height:7});
 // Close to the V: 9px in from the edges of the logo, not in its far corners.
 let mark=await face(page).boundingBox(),spot=await dot.boundingBox();
 expect([spot.x-mark.x,mark.y+mark.height-spot.y-spot.height]).toEqual([9,9]);
 await face(page).screenshot({path:'artifacts/widget-logo-standby.png'});
 ear.set('listening');
 await expect(dot).toHaveCSS('background-color',LISTENING);
 expect(await faceCorner(page)).toEqual({x:1,y:-1,width:7,height:7});
 mark=await face(page).boundingBox();spot=await dot.boundingBox();
 expect([mark.x+mark.width-spot.x-spot.width,spot.y-mark.y]).toEqual([9,9]);
 await face(page).screenshot({path:'artifacts/widget-logo-listening.png'});
});

test('Clicking the widget logo shows the violet dot, clicking again turns Vosk off',async({page})=>{
 const ear=await scriptedEar(page);await openWidget(page);
 const dot=face(page).locator('.vi-badge-dot'),size=await panelSize(page);
 await expect(face(page)).toHaveAccessibleName('Vi is not listening. Click to start listening.');
 await face(page).click();
 await expect(dot).toHaveCSS('background-color',STANDBY);
 await expect(face(page)).toHaveAccessibleName('Vi is waiting for the wake word. Click to stop listening.');
 await face(page).click();
 await expect(dot).toBeHidden();
 expect(ear.actions).toEqual(['start','stop']);
 // By keyboard too.
 await face(page).press('Enter');
 await expect(dot).toBeVisible();
 await face(page).press(' ');
 await expect(dot).toBeHidden();
 expect(ear.actions).toEqual(['start','stop','start','stop']);
 expect(await panelSize(page)).toEqual(size);
});

test('Two quick clicks on the widget logo end with Vosk off',async({page})=>{
 const ear=await scriptedEar(page);await openWidget(page);
 await face(page).dblclick();
 await expect.poll(()=>ear.actions).toEqual(['start','stop']);
 await expect(face(page).locator('.vi-badge-dot')).toBeHidden();
});

test('Dragging the widget logo still resizes the window without switching',async({page})=>{
 const ear=await scriptedEar(page);await openWidget(page);
 const before=await panelSize(page),box=await face(page).boundingBox(),x=box.x+box.width/2,y=box.y+box.height/2;
 await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x-60,y-40,{steps:5});await page.mouse.up();
 expect((await panelSize(page)).width).toBeGreaterThan(before.width);
 await page.waitForTimeout(500);
 expect(ear.actions).toEqual([]);
});
