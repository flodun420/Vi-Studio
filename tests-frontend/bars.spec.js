import {test,expect} from '@playwright/test';

// The bars of the Dashboard: out of sight until the pointer comes near their edge.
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

test('Elsewhere the bars stay as they are',async({page})=>{
 await page.mouse.move(720,10);
 await page.locator('.nav-item[data-route=assistant]').click();
 await center(page);await pause(page);
 await expect(writer(page)).toBeInViewport({ratio:1});
 await expect(monitor(page)).toBeInViewport({ratio:1});
 await page.locator('.nav-item[data-route=dashboard]').click();
 await center(page);
 await hidden(page);
 await page.setViewportSize({width:600,height:900});
 await expect(writer(page)).toBeInViewport({ratio:1});
 await expect(monitor(page)).toBeInViewport({ratio:1});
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
