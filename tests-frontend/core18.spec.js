import {test,expect} from '@playwright/test';
import {press} from './bars.js';
test('Shared commands, state, widget lifetime and session',async({page})=>{
 const errors=[],bad=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.on('response',r=>{if([401,403,404].includes(r.status()))bad.push(new URL(r.url()).pathname)});
 await page.goto('/');
 await expect(page.locator('#vi-pocket')).toBeVisible();
 await press(page.locator('#vi-settings'));
 await page.getByRole('tab',{name:'Vi Core'}).click();
 await expect(page.locator('.core-commands dt')).toHaveCount(16);
 await expect(page.locator('.core-widgets dt')).toHaveCount(5);
 const forbidden=await page.evaluate(async()=>{
  const results=[];
  for(const key of ['/terminal','application.open','/go unknown']){
   try{await window.viCore.run(key);results.push(false)}catch{results.push(true)}
  }
  return results;
 });
 expect(forbidden).toEqual([true,true,true]);
 await page.evaluate(()=>window.viCore.run('/note'));
 await expect(page.locator('#pocket-panel')).toBeVisible();
 await expect.poll(()=>page.evaluate(()=>window.viCore.snapshot().widgets['quick-note'])).toBe('active');
 await page.locator('#pocket-panel textarea').first().fill('Temporary draft');
 await page.locator('#pocket-panel header button[aria-label=Minimize]').click();
 await expect.poll(()=>page.evaluate(()=>window.viCore.snapshot().widgets['quick-note'])).toBe('closed');
 await page.evaluate(()=>window.viCore.run('/go assistant'));
 await expect(page.locator('#composer')).toBeVisible();
 await page.locator('#message-input').fill('/note');
 await page.locator('#message-input').press('Enter');
 await expect(page.locator('#pocket-panel')).toBeVisible();
 await expect(page.locator('#pocket-panel textarea').first()).toHaveValue('Temporary draft');
 await page.locator('#pocket-panel header button[aria-label=Minimize]').click();
 await page.evaluate(()=>window.viCore.run('/ask'));
 await expect(page.locator('#ask-vi-panel')).toBeVisible();
 await page.locator('#ask-vi-panel header button[aria-label=Minimize]').click();
 await page.evaluate(()=>window.viCore.run('/log errors'));
 await expect(page.locator('#vx-log')).toBeVisible();
 await page.locator('#vx-hide').click();
 const lifecycle=await page.evaluate(()=>{
  const calls=[],core=window.viCore;
  const mod=core.register('test.widget',Object.fromEntries(['mount','open','suspend','resume','close','dispose'].map(k=>[k,()=>calls.push(k)])),true);
  for(const hidden of [true,true,false]){
   Object.defineProperty(document,'hidden',{value:hidden,configurable:true});
   document.dispatchEvent(new Event('visibilitychange'));
  }
  delete document.hidden;mod.setOpen(false);mod.dispose();mod.dispose();
  return calls;
 });
 expect(lifecycle).toEqual(['mount','open','suspend','resume','close','dispose']);
 expect(errors).toEqual([]);expect(bad).toEqual([]);
});
