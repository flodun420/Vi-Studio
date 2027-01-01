import {test,expect} from '@playwright/test';
import {pinBars} from './bars.js';

test.beforeEach(({page})=>pinBars(page));

// The test vault is never locked: the page is told it is, until the made-up password is accepted.
async function locked(page,{status=200,down=false}={}){
 let shut=true;
 await page.route('**/api/presence',route=>route.fulfill({json:{}}));
 await page.route('**/api/chat/access',async route=>down?route.abort():route.fulfill({json:{...await(await route.fetch()).json(),locked:shut}}));
 await page.route('**/api/vault/unlock',route=>{if(status===200)shut=false;return route.fulfill({status,json:status===200?{}:{error:{message:'Refused'}}})});
 await page.goto('/#ui-test');await page.reload();
}
// Notes every flying copy, and where it was last seen next to where Vi sits.
const watch=page=>page.evaluate(()=>{
 window.flights=0;window.last=null;let copy=null,started=0;
 const box=n=>{const r=n.getBoundingClientRect();return [r.x,r.y,r.width,r.height]};
 const look=()=>{
  const found=document.querySelector('.vi-flight svg');
  if(found&&found!==copy){window.flights++;started=performance.now()}
  if(found){const holo=document.querySelector('.daily-hologram svg');window.last={copy:box(found),holo:holo&&box(holo)}}
  else if(copy){window.took=performance.now()-started}
  copy=found;requestAnimationFrame(look);
 };look();
});
const unlock=async page=>{await page.locator('#entry-key').fill('made-up-zeph-pass');await page.locator('#entry-go').click()};
const flight=page=>page.locator('.vi-flight');
const appOpacity=page=>page.locator('#app').evaluate(a=>getComputedStyle(a).opacity);

test.afterEach(async({page})=>{await page.unrouteAll({behavior:'ignoreErrors'})});

test('A refused password keeps the screen and starts no animation',async({page})=>{
 await locked(page,{status:403});await watch(page);await unlock(page);
 await expect(page.locator('#entry-note')).toHaveText('Could not unlock. Check your vault password.');
 await expect(page.locator('#entry-key')).toHaveValue('');await expect(page.locator('#entry-key')).toBeFocused();
 await expect(page.locator('#vi-entry')).toBeVisible();
 expect(await page.evaluate(()=>window.flights)).toBe(0);
});

test('A backend that does not answer keeps its message and Try again',async({page})=>{
 await locked(page,{down:true});
 await expect(page.locator('#entry-note')).toHaveText('Vi Studio is not responding. Check the local server.');
 await expect(page.getByRole('button',{name:'Try again'})).toBeEnabled();
 await expect(page.locator('#entry-key')).toBeHidden();await expect(page.locator('#entry-eye')).toBeHidden();
});

test('After unlocking, Vi flies to its place and the Dashboard is usable meanwhile',async({page})=>{
 await locked(page);await watch(page);await unlock(page);
 await expect(flight(page)).toHaveCount(1);
 await expect(page.getByRole('textbox',{name:'Message Vi'})).toBeVisible();
 expect(await appOpacity(page)).toBe('0');
 // The session start does not wait for the animation.
 await expect.poll(()=>page.evaluate(()=>sessionStorage.getItem('vi.session.started'))).toBe('1');
 expect(await flight(page).count()).toBe(1);
 await expect(flight(page)).toHaveCount(0,{timeout:2000});
 await expect.poll(()=>page.evaluate(()=>window.took)).toBeGreaterThan(900);
 expect(await page.evaluate(()=>window.took)).toBeLessThan(1500);
 const {copy,holo}=await page.evaluate(()=>window.last);
 copy.forEach((value,i)=>expect(Math.abs(value-holo[i])).toBeLessThanOrEqual(2));
 await expect.poll(()=>appOpacity(page)).toBe('1');
 expect(await page.evaluate(()=>window.flights)).toBe(1);
});

test('A click during the flight ends it and does nothing else',async({page})=>{
 await locked(page);await unlock(page);
 await expect(flight(page)).toHaveCount(1);
 const tab=await page.locator('.nav-item[data-route="settings"]').boundingBox();
 await page.mouse.click(tab.x+tab.width/2,tab.y+tab.height/2);
 await expect(flight(page)).toHaveCount(0,{timeout:300});
 await expect(page.locator('html')).toHaveAttribute('data-space','dashboard');
});

test('A key during the flight ends it and does nothing else',async({page})=>{
 await locked(page);await unlock(page);
 await expect(flight(page)).toHaveCount(1);
 await page.locator('.nav-item[data-route="settings"]').focus();
 await page.keyboard.press('Enter');
 await expect(flight(page)).toHaveCount(0,{timeout:300});
 await expect(page.locator('html')).toHaveAttribute('data-space','dashboard');
});

test('A resized window ends the flight',async({page})=>{
 await locked(page);await unlock(page);
 await expect(flight(page)).toHaveCount(1);
 await page.setViewportSize({width:1200,height:900});
 await expect(flight(page)).toHaveCount(0,{timeout:300});
 await expect.poll(()=>appOpacity(page)).toBe('1');
});

for(const [name,ask] of [['the system',page=>page.emulateMedia({reducedMotion:'reduce'})],['the preference',page=>page.addInitScript(()=>localStorage.setItem('vi.appearance','{"motion":true}'))]])
 test(`Animations reduced by ${name}: the Dashboard is there directly`,async({page})=>{
  await ask(page);await locked(page);await watch(page);await unlock(page);
  await expect(page.getByRole('textbox',{name:'Message Vi'})).toBeVisible();
  expect(await appOpacity(page)).toBe('1');
  expect(await page.evaluate(()=>window.flights)).toBe(0);
 });

test('With the vault already open there is no sign-in screen and no transition',async({page})=>{
 await page.goto('/#ui-test');await watch(page);
 await expect(page.getByRole('textbox',{name:'Message Vi'})).toBeVisible();
 await expect(page.locator('#vi-entry')).toHaveCount(0);await expect(flight(page)).toHaveCount(0);
 expect(await appOpacity(page)).toBe('1');
});

test('Try again that finds the vault open starts no flight',async({page})=>{
 let down=true;
 await page.route('**/api/chat/access',async route=>down?route.abort():route.continue());
 await page.goto('/#ui-test');await watch(page);
 await expect(page.getByRole('button',{name:'Try again'})).toBeEnabled();
 down=false;await page.getByRole('button',{name:'Try again'}).click();
 await expect(page.locator('#vi-entry')).toHaveCount(0);
 expect(await page.evaluate(()=>window.flights)).toBe(0);
});
