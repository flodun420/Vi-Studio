import {test,expect} from '@playwright/test';

test('The model shown in the Vi widget is told to the listener',async({page})=>{
 const told=[];
 await page.route('**/api/ear',route=>{
  if(route.request().method()!=='POST')return route.fallback();
  const body=route.request().postDataJSON();if(body.action==='model')told.push(body.model);
  return route.fulfill({json:{}});
 });
 await page.goto('/');await expect(page.locator('#vi-pocket')).toBeVisible();
 await page.evaluate(()=>{
  const panel=document.querySelector('#ask-vi-panel'),select=panel.querySelector('.presence select');
  select.add(new Option('Gemini','gemini'));select.value='gemini';panel.hidden=false;
 });
 await expect.poll(()=>told.at(-1)).toBe('gemini');
});

test('A typed capture is saved without a question and never sent to a model',async({page})=>{
 const errors=[],sent=[];page.on('pageerror',e=>errors.push(e.message));
 page.on('request',r=>{if(r.url().includes('/api/chat/stream'))sent.push(r.url())});
 await page.goto('/');await expect(page.locator('#vi-pocket')).toBeVisible();
 const title='Capture check '+Date.now();
 const box=page.locator('#dashboard-message');
 await box.fill('add task '+title);await box.press('Enter');
 await expect(page.locator('#toast')).toHaveText(/^(OK\.|Alright, done\.|Added\.|Done\.)$/);
 await expect(box).toHaveValue('');
 await expect.poll(()=>page.evaluate(async title=>{
  const day=new Date().toISOString().slice(0,10);
  return (await (await fetch('/api/planner?mode=tasks&day='+day)).json()).items.filter(i=>i.title===title).length;
 },title)).toBe(1);
 expect(await page.evaluate(()=>sessionStorage.getItem('vi.events.13'))).toContain('Capture · fixed phrase, no model');
 expect(sent).toEqual([]);expect(errors).toEqual([]);
});
