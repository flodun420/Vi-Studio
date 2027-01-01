import {test,expect} from '@playwright/test';
import {unfold} from './unfold.js';

// The bars of every page: out of sight until the pointer comes near their edge.
const writer=page=>page.locator('.nav-item[data-route=writer]');
const monitor=page=>page.locator('#watcher-open');
const center=page=>page.mouse.move(720,500);
const hidden=async page=>{
 await expect(writer(page)).not.toBeInViewport();
 await expect(monitor(page)).not.toBeInViewport();
};
// Long enough for the bars to have left, had they meant to.
const pause=page=>page.waitForTimeout(900);

test.beforeEach(async({page})=>{
 await page.goto('/');
 await expect(page.locator('#vi-pocket [aria-label="Vi"]')).toBeAttached();
 await center(page);
});

test('On the Dashboard the bars are out of sight and the page takes the whole window',async({page})=>{
 await hidden(page);
 expect((await page.locator('#main-content').boundingBox()).height).toBe(1000);
});

test('Each bar shows near its own edge only',async({page})=>{
 await hidden(page);
 await page.mouse.move(720,60);await pause(page);
 await hidden(page);
 await page.mouse.move(720,30);
 await expect(writer(page)).toBeInViewport({ratio:1});
 await expect(monitor(page)).not.toBeInViewport();
 await center(page);await hidden(page);
 await page.mouse.move(720,970);
 await expect(monitor(page)).toBeInViewport({ratio:1});
 await expect(writer(page)).not.toBeInViewport();
});

test('A bar leaves 400 ms after the pointer, not at once',async({page})=>{
 await page.mouse.move(720,10);
 await expect(writer(page)).toBeInViewport({ratio:1});
 await center(page);
 await page.waitForTimeout(200);
 await expect(writer(page)).toBeInViewport({ratio:1});
 await expect(writer(page)).not.toBeInViewport();
});

test('Keyboard focus shows a bar, and it leaves with the focus',async({page})=>{
 await hidden(page);
 await page.locator('.nav-item[data-route=assistant]').focus();
 await page.keyboard.press('Tab');
 await expect(writer(page)).toBeFocused();
 await expect(writer(page)).toBeInViewport({ratio:1});
 await pause(page);
 await expect(writer(page)).toBeInViewport({ratio:1});
 await page.locator('#dashboard-message').focus();
 await expect(writer(page)).not.toBeInViewport();
});

test('The bottom bar stays while the Watcher is open',async({page})=>{
 await page.mouse.move(720,995);
 await monitor(page).click();
 await expect(monitor(page)).toHaveAttribute('aria-expanded','true');
 await center(page);await pause(page);
 await expect(monitor(page)).toBeInViewport({ratio:1});
 await monitor(page).click();
 await expect(monitor(page)).toHaveAttribute('aria-expanded','false');
 await center(page);
 await expect(monitor(page)).not.toBeInViewport();
});

test('The bottom bar stays while one of its menus is open',async({page})=>{
 await page.mouse.move(720,995);
 const mode=page.locator('#watcher-mode');
 await mode.click();
 await expect(mode).toHaveAttribute('aria-expanded','true');
 await center(page);await pause(page);
 await expect(monitor(page)).toBeInViewport({ratio:1});
 await page.mouse.click(720,500);
 await expect(mode).toHaveAttribute('aria-expanded','false');
 await expect(monitor(page)).not.toBeInViewport();
});

test('A window opened from the bottom bar does not hold it',async({page})=>{
 await page.mouse.move(720,995);
 const note=page.locator('#vi-pocket [aria-label="Quick Note"]');
 await note.click();
 await expect(note).toHaveAttribute('aria-expanded','true');
 await center(page);
 await expect(monitor(page)).not.toBeInViewport();
});

test('The message field moves up while the bottom bar shows',async({page})=>{
 const field=page.locator('#dashboard-message');
 const before=await field.boundingBox();
 await page.mouse.move(720,995);
 await expect(monitor(page)).toBeInViewport({ratio:1});
 const barTop=(await monitor(page).boundingBox()).y;
 await expect.poll(async()=>(await field.boundingBox()).y).toBeLessThan(before.y);
 await expect.poll(async()=>{const b=await field.boundingBox();return b.y+b.height}).toBeLessThanOrEqual(barTop);
 await expect(field).toBeInViewport({ratio:1});
 await field.click({trial:true});
 await center(page);
 await expect.poll(async()=>(await field.boundingBox()).y).toBe(before.y);
});

const PAGES=['dashboard','assistant','writer','game-master','library','settings'];
// Opens a page from the top bar, then leaves the pointer in the middle.
const open=async(page,route)=>{
 await page.mouse.move(720,10);
 await page.locator('.nav-item[data-route='+route+']').click();
 await center(page);
 await expect(page.locator('html')).toHaveAttribute('data-space',route);
};

test('On every page the bars are out of sight, and a narrow window keeps them',async({page})=>{
 for(const route of PAGES){
  await open(page,route);
  await expect(writer(page),route).not.toBeInViewport();
  await expect(monitor(page),route).not.toBeInViewport();
  await page.mouse.move(720,995);
  await expect(monitor(page),route).toBeInViewport({ratio:1});
  await center(page);
 }
 await page.setViewportSize({width:600,height:900});
 await expect(writer(page)).toBeInViewport({ratio:1});
 await expect(monitor(page)).toBeInViewport({ratio:1});
});

test('Away from the Dashboard the page stays clear of the edges that call a bar',async({page})=>{
 for(const route of PAGES.slice(1)){
  await open(page,route);
  const {top,bottom}=await page.locator('#view').evaluate(n=>{const m=n.closest('main'),c=getComputedStyle(m),r=m.getBoundingClientRect();return {top:r.top+parseFloat(c.paddingTop),bottom:innerHeight-r.bottom+parseFloat(c.paddingBottom)}});
  expect(top,route).toBeGreaterThanOrEqual(38);
  expect(bottom,route).toBeGreaterThanOrEqual(38);
 }
});

test('No page draws a scrollbar, and a long page still scrolls',async({page})=>{
 await page.setViewportSize({width:1200,height:620});
 for(const route of PAGES){
  await open(page,route);
  const widths=await page.evaluate(()=>[...document.querySelectorAll('*')].filter(n=>n.clientWidth&&/auto|scroll/.test(getComputedStyle(n).overflowY)).map(n=>getComputedStyle(n).scrollbarWidth));
  expect(widths.filter(w=>w!=='none'),route).toEqual([]);
  expect(await page.evaluate(()=>document.documentElement.scrollHeight-innerHeight),route).toBe(0);
 }
 await open(page,'settings');
 await unfold(page);
 await center(page);
 await page.mouse.wheel(0,400);
 await expect.poll(()=>page.locator('#main-content').evaluate(n=>n.scrollTop)).toBeGreaterThan(0);
});

test('Writer leaves room between its sidebar and the projects',async({page})=>{
 await open(page,'writer');
 const side=page.locator('#notes .wtree'),hub=page.locator('#book .hub');
 await expect(hub).toBeVisible();
 const a=await side.boundingBox(),b=await hub.boundingBox();
 expect(b.x-(a.x+a.width)).toBeGreaterThanOrEqual(32);
});

test('While Vi Ear listens or stands by, its dot stays at the bottom edge',async({page})=>{
 const dot=page.locator('.bars-ear'),vi=page.locator('#vi-pocket [aria-label="Vi"]');
 await expect(dot).toBeHidden();
 for(const [state,color] of [['standby','rgb(197, 98, 251)'],['listening','rgb(98, 251, 186)'],['busy','rgb(98, 251, 186)']]){
  await vi.evaluate((n,s)=>{n.dataset.ear=s},state);
  await expect(dot).toBeVisible();
  await expect(dot).toHaveCSS('background-color',color);
  await expect(dot).toBeInViewport({ratio:1});
 }
 await page.mouse.move(720,995);
 await expect(dot).toBeHidden();
 await center(page);
 await expect(dot).toBeVisible();
 await vi.evaluate(n=>{n.dataset.ear='off'});
 await expect(dot).toBeHidden();
});
