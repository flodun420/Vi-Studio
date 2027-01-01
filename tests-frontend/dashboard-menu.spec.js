import {test,expect} from '@playwright/test';
import {openHome} from './dashboard-settings.js';
import {press} from './bars.js';

const REFUSED='Not enough room. Make another widget smaller or hide it.';
const tile=(page,id)=>page.locator('[data-widget='+id+']');
const more=(page,title)=>page.getByRole('button',{name:'More actions for '+title,exact:true});
const menu=page=>page.locator('.dw-menu:popover-open');
const stored=page=>page.evaluate(()=>JSON.parse(localStorage.getItem('vi.dashboard.layout.v2')));
const row=async(page,id)=>(await stored(page)).find(r=>r.id===id);
const order=(page,side)=>page.locator('.daily-widget[data-side='+side+']:not([hidden])').evaluateAll(nodes=>nodes.map(n=>n.dataset.widget));
const ready=async page=>{await openHome(page);await expect(tile(page,'writer')).toHaveAttribute('data-state','ready')};
// Opens a tile's menu and walks to an entry with the arrow keys only.
async function choose(page,title,entry){
 await more(page,title).focus();
 await page.keyboard.press('Enter');
 await expect(menu(page)).toBeVisible();
 // The menu takes the focus in its toggle event, which may come after it is visible.
 await expect(menu(page).locator(':focus')).toHaveCount(1);
 const current=()=>page.evaluate(()=>document.activeElement.textContent.replace('✓','').trim());
 for(let i=0;i<20&&await current()!==entry;i++)await page.keyboard.press('ArrowDown');
 expect(await current()).toBe(entry);
 await page.keyboard.press('Enter');
 await expect(menu(page)).toHaveCount(0);
}

let errors;
test.beforeEach(async({page})=>{errors=[];page.on('pageerror',e=>errors.push(e.message))});
test.afterEach(()=>expect(errors).toEqual([]));

test('The menu button shows on hover and focus, and lists the settings with the current ones checked',async({page})=>{
 await ready(page);
 const button=more(page,'Writer');
 await page.mouse.move(0,0);
 await expect(button).toHaveCSS('opacity','0');
 await tile(page,'writer').hover();
 await expect(button).toHaveCSS('opacity','1');
 await page.mouse.move(0,0);
 // Reached with Tab, after the title of its tile.
 await tile(page,'writer').locator('h3 button').focus();
 await page.keyboard.press('Tab');
 await expect(button).toBeFocused();
 await expect(button).toHaveCSS('opacity','1');
 await page.keyboard.press('Enter');
 await expect(menu(page)).toBeVisible();
 await expect(button).toHaveAttribute('aria-expanded','true');
 await expect(menu(page).getByRole('menuitemradio',{checked:true})).toHaveText([/Medium/,/Left side/,/On open/]);
 for(const name of ['Small','Medium','Large','Left side','Right side','Under Vi','On open','Every minute','Every 5 minutes'])
  await expect(menu(page).getByRole('menuitemradio',{name,exact:true})).toHaveCount(1);
 for(const name of ['Earlier','Later','Refresh now','Hide'])await expect(menu(page).getByRole('menuitem',{name,exact:true})).toHaveCount(1);
 await expect(menu(page).getByRole('menuitemradio',{name:'Small',exact:true})).toBeFocused();
 await page.keyboard.press('End');await expect(menu(page).getByRole('menuitem',{name:'Hide'})).toBeFocused();
 await page.keyboard.press('Home');await expect(menu(page).getByRole('menuitemradio',{name:'Small',exact:true})).toBeFocused();
 await page.keyboard.press('ArrowUp');await expect(menu(page).getByRole('menuitem',{name:'Hide'})).toBeFocused();
 await page.keyboard.press('Escape');
 await expect(menu(page)).toHaveCount(0);
 await expect(button).toBeFocused();
 await expect(button).toHaveAttribute('aria-expanded','false');
 await expect(page.locator('.daily-dashboard')).toBeVisible();
});

test('The three sizes are chosen with the keyboard and kept after a reload',async({page})=>{
 await ready(page);
 for(const size of ['Small','Large','Medium','Large']){
  await choose(page,'Weather',size);
  await expect(tile(page,'weather')).toHaveAttribute('data-size',size.toLowerCase());
  await expect(more(page,'Weather')).toBeFocused();
 }
 await page.reload();
 await expect(tile(page,'weather')).toHaveAttribute('data-size','large');
});

test('Every Move entry works with the keyboard and keeps the focus on the tile',async({page})=>{
 // The bars take no room: this height leaves the room of a 1000 px window with them.
 await page.setViewportSize({width:1440,height:896});
 await ready(page);
 expect(await order(page,'left')).toEqual(['weather','writer','loulou','briefing']);
 await choose(page,'Writer','Earlier');
 expect(await order(page,'left')).toEqual(['writer','weather','loulou','briefing']);
 await expect(more(page,'Writer')).toBeFocused();
 await choose(page,'Writer','Later');
 await choose(page,'Writer','Later');
 expect(await order(page,'left')).toEqual(['weather','loulou','writer','briefing']);
 await choose(page,'Writer','Right side');
 expect(await order(page,'right')).toEqual(['planner','tasks','game','note','writer']);
 await expect(more(page,'Writer')).toBeFocused();
 await choose(page,'Writer','Under Vi');
 await expect(tile(page,'writer')).toHaveAttribute('data-side','below');
 await expect(more(page,'Writer')).toBeFocused();
 await page.reload();
 await expect(tile(page,'writer')).toHaveAttribute('data-side','below');
 expect(await order(page,'left')).toEqual(['weather','loulou','briefing']);
 await choose(page,'Writer','Left side');
 expect(await order(page,'left')).toEqual(['weather','loulou','briefing','writer']);
});

test('Earlier and Later are off at the ends of a side',async({page})=>{
 await ready(page);
 for(const [title,off,on] of [['Weather','Earlier','Later'],['Daily Briefing','Later','Earlier']]){
  await more(page,title).focus();await page.keyboard.press('Enter');
  await expect(menu(page).getByRole('menuitem',{name:off})).toBeDisabled();
  await expect(menu(page).getByRole('menuitem',{name:on})).toBeEnabled();
  await page.keyboard.press('Escape');
 }
});

test('Refresh now reads again and the frequency is kept',async({page})=>{
 let reads=0;
 page.on('request',r=>{if(r.url().endsWith('/api/writer'))reads++});
 await ready(page);
 const before=reads;
 await choose(page,'Writer','Refresh now');
 await expect.poll(()=>reads).toBe(before+1);
 await expect(more(page,'Writer')).toBeFocused();
 for(const [name,seconds] of [['Every minute',60],['On open',0],['Every 5 minutes',300]]){
  await choose(page,'Writer',name);
  expect((await row(page,'writer')).interval).toBe(seconds);
 }
 // Not a reload: the tiles are put twice, and a menu opened on the first ones closes.
 await openHome(page);
 await more(page,'Writer').focus();await page.keyboard.press('Enter');
 await expect(menu(page).getByRole('menuitemradio',{name:'Every 5 minutes'})).toHaveAttribute('aria-checked','true');
});

test('Hide offers Undo, which puts the widget back where it was',async({page})=>{
 await ready(page);
 await choose(page,'Writer','Hide');
 await expect(tile(page,'writer')).toBeHidden();
 const notice=page.locator('.dw-notice');
 await expect(notice).toContainText('Writer hidden.');
 const undo=notice.getByRole('button',{name:'Undo'});
 await expect(undo).toBeFocused();
 await page.keyboard.press('Enter');
 await expect(tile(page,'writer')).toBeVisible();
 await expect(notice).toBeHidden();
 await expect(more(page,'Writer')).toBeFocused();
 expect(await order(page,'left')).toEqual(['weather','writer','loulou','briefing']);
 await choose(page,'Writer','Hide');
 await page.reload();
 await expect(tile(page,'writer')).toBeHidden();
});

test('A change that would leave Vi no room is refused and changes nothing',async({page})=>{
 await page.setViewportSize({width:1000,height:1000});
 await ready(page);
 await choose(page,'Weather','Large');
 await expect(tile(page,'weather')).toHaveAttribute('data-size','large');
 const before=await stored(page),toast=page.locator('#toast');
 await choose(page,'Planner','Large');
 await expect(toast).toHaveText(REFUSED);
 await expect(tile(page,'planner')).toHaveAttribute('data-size','medium');
 await expect(more(page,'Planner')).toBeFocused();
 expect(await stored(page)).toEqual(before);
 // So does Settings → Widget library.
 await press(page.locator('#vi-settings'));
 await page.locator('summary',{hasText:/^Widget library$/}).click();
 const host=page.locator('[data-config-widget=planner]');
 await page.locator('article').filter({has:host}).locator('summary').click();
 await host.getByLabel('Size').selectOption({label:'Large'});
 await expect(toast).toHaveText(REFUSED);
 await expect(host.getByLabel('Size')).toHaveValue('medium');
 expect(await stored(page)).toEqual(before);
});

test('A layout already too tight can still be made smaller',async({page})=>{
 await page.addInitScript(()=>{if(!localStorage.getItem('vi.dashboard.layout.v2'))localStorage.setItem('vi.dashboard.layout.v2',JSON.stringify([{id:'weather',size:'large',side:'left'},{id:'planner',size:'large',side:'right'}]))});
 await page.setViewportSize({width:1000,height:1000});
 await ready(page);
 await choose(page,'Weather','Medium');
 await expect(tile(page,'weather')).toHaveAttribute('data-size','medium');
 await choose(page,'Writer','Hide');
 await expect(tile(page,'writer')).toBeHidden();
});

// Holds a tile over a point of the page; the caller releases it or cancels.
async function hold(page,id,x,y){
 const box=await tile(page,id).boundingBox();
 await page.mouse.move(box.x+box.width/2,box.y+20);
 await page.mouse.down();
 await page.mouse.move(box.x+box.width/2+8,box.y+28,{steps:3});
 await page.mouse.move(x,y,{steps:6});
 await page.mouse.move(x+1,y+1);
}

test('A tile is dragged from a side to the other and under Vi, with a marker where it arrives',async({page})=>{
 // The bars take no room: this height leaves the room of a 1000 px window with them.
 await page.setViewportSize({width:1440,height:896});
 await ready(page);
 const marker=page.locator('.dw-drop');
 await expect(marker).toBeHidden();
 let target=await tile(page,'planner').boundingBox();
 await hold(page,'writer',target.x+100,target.y+10);
 await expect(marker).toBeVisible();
 const shown=await marker.boundingBox();
 await page.mouse.up();
 await expect(marker).toBeHidden();
 expect(await order(page,'right')).toEqual(['writer','planner','tasks','game','note']);
 const arrived=await tile(page,'writer').boundingBox();
 expect([Math.round(arrived.x),Math.round(arrived.y)]).toEqual([Math.round(shown.x),Math.round(shown.y)]);
 const vi=await page.locator('.daily-center').boundingBox();
 await hold(page,'writer',vi.x+vi.width/2,vi.y+vi.height+40);
 await expect(marker).toBeVisible();
 await page.mouse.up();
 await expect(tile(page,'writer')).toHaveAttribute('data-side','below');
 expect((await row(page,'writer')).side).toBe('below');
 target=await tile(page,'loulou').boundingBox();
 await hold(page,'writer',target.x+100,target.y+10);
 await page.mouse.up();
 expect(await order(page,'left')).toEqual(['weather','writer','loulou','briefing']);
});

test('Escape cancels a drag',async({page})=>{
 await ready(page);
 const before=await stored(page),target=await tile(page,'planner').boundingBox();
 await hold(page,'writer',target.x+100,target.y+10);
 await expect(page.locator('.dw-drop')).toBeVisible();
 await page.keyboard.press('Escape');
 await expect(page.locator('.dw-drop')).toBeHidden();
 await page.mouse.up();
 await expect(tile(page,'writer')).toHaveAttribute('data-side','left');
 expect(await stored(page)).toEqual(before);
});

test('The open menu, with a clean console',async({page})=>{
 // 428 is the test profile, which has no vault.
 page.on('console',m=>{if(m.type()==='error'&&!/status of 428/.test(m.text()))errors.push(m.text())});
 // The test server asks Open-Meteo nothing; a location another spec saved would fail here.
 await page.route('**/api/weather?*',route=>route.fulfill({json:{}}));
 await ready(page);
 await expect(tile(page,'loulou')).toHaveAttribute('data-state','ready');
 await more(page,'Writer').focus();await page.keyboard.press('Enter');
 await expect(menu(page)).toBeInViewport({ratio:1});
 await page.waitForTimeout(500);
 await page.screenshot({path:'artifacts/dashboard-etape-4.png'});
});
