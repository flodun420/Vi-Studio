import {test,expect} from '@playwright/test';
import {openHome,seedLayout,storedLayout} from './dashboard-settings.js';
import {press} from './bars.js';

const REFUSED='Not enough room. Make another widget smaller or hide it.';
const tile=(page,id)=>page.locator('[data-widget='+id+']');
const more=(page,title)=>page.getByRole('button',{name:'More actions for '+title,exact:true});
const menu=page=>page.locator('.dw-menu:popover-open');
const stored=storedLayout;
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
 for(const name of ['Move up','Move down','Move left','Move right','Refresh now','Hide'])await expect(menu(page).getByRole('menuitem',{name,exact:true})).toHaveCount(1);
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

// Two tiles alone: every entry has somewhere to go.
const PAIR=[{id:'writer',size:'medium',side:'left',hidden:false},{id:'planner',size:'medium',side:'right',hidden:false}];
const place=async(page,id)=>{const {anchor,x,y}=await row(page,id);return [anchor,x,y].join()};

test('Every Move entry moves one step with the keyboard and keeps the focus on the tile',async({page})=>{
 await seedLayout(page,PAIR);
 await ready(page);
 for(const [entry,expected] of [['Move down','left,0,1'],['Move right','left,1,1'],['Move up','left,1,0'],['Move left','left,0,0'],['Right side','right,0,3'],
  ['Move left','right,1,3'],['Move right','right,0,3'],['Left side','left,0,0']]){
  await choose(page,'Writer',entry);
  expect(await place(page,'writer'),entry).toBe(expected);
  await expect(more(page,'Writer')).toBeFocused();
 }
 await choose(page,'Writer','Under Vi');
 await expect(tile(page,'writer')).toHaveAttribute('data-side','below');
 await expect(more(page,'Writer')).toBeFocused();
 expect((await place(page,'writer')).split(',')[0]).toBe('center');
 await page.reload();
 await expect(tile(page,'writer')).toHaveAttribute('data-side','below');
});

test('A side already chosen still sends a tile to the first free place there',async({page})=>{
 await seedLayout(page,PAIR);
 await ready(page);
 for(const entry of ['Move down','Move down','Move right'])await choose(page,'Writer',entry);
 expect(await place(page,'writer')).toBe('left,1,2');
 await choose(page,'Writer','Left side');
 expect(await place(page,'writer')).toBe('left,0,0');
});

test('A tile crosses the Dashboard step by step, and the steps that are taken or outside are off',async({page})=>{
 await seedLayout(page,PAIR);
 await ready(page);
 const off=async title=>{
  await more(page,title).focus();await page.keyboard.press('Enter');
  const names=await menu(page).getByRole('menuitem',{name:/^Move /}).evaluateAll(all=>all.filter(b=>b.disabled).map(b=>b.textContent.trim()));
  await page.keyboard.press('Escape');
  return names;
 };
 expect(await off('Writer')).toEqual(['Move up','Move left']);
 expect(await off('Planner')).toEqual(['Move up','Move right']);
 // Under the room kept for Vi, from one edge to the other.
 for(let i=0;i<3;i++)await choose(page,'Writer','Move down');
 let last=-1,steps=0;
 while(!(await off('Writer')).includes('Move right')){
  await choose(page,'Writer','Move right');
  const x=(await tile(page,'writer').boundingBox()).x;
  expect(x).toBeGreaterThan(last);last=x;
  expect(++steps).toBeLessThan(20);
 }
 expect(await place(page,'writer')).toBe('right,0,3');
 // Planner is just above it.
 expect(await off('Writer')).toEqual(['Move up','Move right']);
 expect(await off('Planner')).toContain('Move down');
});

test('On a narrow screen Earlier and Later change the order of the stack',async({page})=>{
 await page.setViewportSize({width:600,height:900});
 await ready(page);
 const order=()=>page.locator('.daily-widget:not([hidden])').evaluateAll(all=>all.map(n=>n.dataset.widget));
 const before=await order();
 await more(page,'Writer').focus();await page.keyboard.press('Enter');
 await expect(menu(page).getByRole('menuitem',{name:/^Move /})).toHaveCount(0);
 await page.keyboard.press('Escape');
 const i=before.indexOf('writer'),swapped=[...before];[swapped[i-1],swapped[i]]=[swapped[i],swapped[i-1]];
 await choose(page,'Writer','Earlier');
 expect(await order()).toEqual(swapped);
 await expect(more(page,'Writer')).toBeFocused();
 await choose(page,'Writer','Later');
 expect(await order()).toEqual(before);
 for(const [id,off] of [[before[0],'Earlier'],[before.at(-1),'Later']]){
  await tile(page,id).locator('.dw-more').focus();await page.keyboard.press('Enter');
  await expect(menu(page).getByRole('menuitem',{name:off})).toBeDisabled();
  await page.keyboard.press('Escape');
 }
 await page.reload();
 expect(await order()).toEqual(before);
});

test('Large grows in place when it can, else at the nearest place that holds it',async({page})=>{
 await seedLayout(page,PAIR);
 await ready(page);
 await choose(page,'Writer','Large');
 expect(await place(page,'writer')).toBe('left,0,0');
 await choose(page,'Writer','Small');
 expect(await place(page,'writer')).toBe('left,0,0');
 // Against the right edge it grows leftwards, and Planner stays where it is.
 await choose(page,'Writer','Right side');
 await choose(page,'Writer','Large');
 await expect(tile(page,'writer')).toHaveAttribute('data-size','large');
 expect(await place(page,'writer')).toBe('right,0,3');
 expect(await place(page,'planner')).toBe('right,0,0');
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

test('Large is refused only when no place can hold it, and changes nothing',async({page})=>{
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
