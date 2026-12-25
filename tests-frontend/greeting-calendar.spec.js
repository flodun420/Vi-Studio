import {test,expect} from '@playwright/test';

const box=locator=>locator.boundingBox();
const save=async(page,greetings)=>expect((await page.request.post('/api/settings',{headers:{Origin:new URL(page.url()).origin},data:{greetings}})).ok()).toBeTruthy();
const openDashboard=page=>page.locator('#primary-nav [data-route=dashboard]').click();

test('Dashboard greeting sits centred under the Vi logo and animates in',async({page})=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');
 await save(page,['Welcome back, Flo']);await page.reload();
 const greeting=page.locator('.daily-greeting'),title=greeting.getByRole('heading',{name:'Welcome back, Flo'});
 const logo=page.locator('.daily-hologram');
 await expect(title).toBeVisible();
 await expect(greeting).toHaveText('Welcome back, Flo');
 await expect.poll(()=>title.evaluate(n=>n.getAnimations().length)).toBe(0);
 expect(await title.evaluate(n=>getComputedStyle(n).animationName)).toBe('greeting-in');
 // The message follows the size of Vi, which shrinks in a smaller window.
 for(const [width,height,size] of [[1440,1000,25.1],[1366,700,16],[390,844,16]]){
  await page.setViewportSize({width,height});
  await expect.poll(()=>title.evaluate(n=>parseFloat(getComputedStyle(n).fontSize))).toBeCloseTo(size,0);
  // Vi moves there in a short transition.
  await expect.poll(async()=>{
   const [h,l]=[await box(title),await box(logo)];
   return h.y>=l.y+l.height-1&&Math.abs(h.x+h.width/2-(l.x+l.width/2))<3;
  }).toBe(true);
  await expect.poll(async()=>{
   const [h,composer]=[await box(title),await box(page.locator('#dashboard-compose'))];
   return composer.y-h.y-h.height;
  }).toBeGreaterThanOrEqual(0);
 }
 // A fading mirror image is drawn under the message.
 await page.setViewportSize({width:1440,height:1000});
 await page.waitForTimeout(500);
 const line=await box(title),under={x:line.x,y:line.y+line.height,width:line.width,height:12};
 const mirrored=await page.screenshot({clip:under});
 await title.evaluate(n=>{n.style.webkitBoxReflect='unset'});
 expect(mirrored.equals(await page.screenshot({clip:under}))).toBe(false);
 await page.emulateMedia({reducedMotion:'reduce'});
 expect(await title.evaluate(n=>getComputedStyle(n).animationName)).toBe('none');
 expect(errors).toEqual([]);
 await save(page,[]);
});

test('Planner calendar offers events and tasks, and shows dated tasks',async({page})=>{
 test.skip(!!process.env.VI_STUDIO_URL,'Requires isolated test database.');
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');
 await page.locator('[data-widget=planner]').getByRole('button',{name:'Open planner',exact:true}).click();
 const d=page.getByRole('dialog',{name:'Planner & Tasks'});
 await expect(d.getByRole('button',{name:'+ Event',exact:true})).toBeVisible();
 await expect(d.getByRole('button',{name:'+ Task',exact:true})).toBeVisible();
 const title='Calendar task '+Date.now();
 await d.getByRole('button',{name:'+ Task',exact:true}).click();
 await expect(d.getByLabel('Due date')).not.toHaveValue('');
 await d.getByLabel('Title',{exact:true}).fill(title);
 await d.getByRole('button',{name:'Save task'}).click();
 const card=d.locator('.pl-daycell.pl-today').getByRole('button',{name:new RegExp(title)});
 await expect(card).toContainText('Task');
 for(const view of ['Month','Day','Week']){
  await d.getByRole('button',{name:view,exact:true}).click();
  if(view!=='Month')await expect(card).toBeVisible();
 }
 await page.screenshot({path:'artifacts/planner-calendar-tasks.png'});
 await card.click();
 await expect(d.getByRole('heading',{name:'Edit task'})).toBeVisible();
 page.once('dialog',x=>x.accept());
 await d.getByRole('button',{name:'Delete task'}).click();
 await expect(card).toHaveCount(0);
 expect(errors).toEqual([]);
});

test('One greeting from Settings lasts the whole session',async({page})=>{
 test.skip(!!process.env.VI_STUDIO_URL,'Requires isolated test database.');
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');
 await save(page,[]);
 await page.locator('#vi-settings').click();
 await page.getByRole('tab',{name:'Assistant',exact:true}).click();
 const card=page.locator('details.greeting-settings'),list=card.getByLabel('Messages');
 await expect(list).toBeHidden();
 await card.locator('summary').click();
 await expect(list).toHaveValue(/^Welcome back, Flo\nSo, you came back to me\n/);
 await list.fill('First hello\nSecond hello\n');
 await card.getByRole('button',{name:'Save messages'}).click();
 await expect(list).toHaveValue('First hello\nSecond hello');
 const title=page.locator('.daily-greeting h1');
 await page.goto('/');
 await expect(title).toHaveText(/^(First|Second) hello$/);
 const first=await title.textContent();
 for(let opening=0;opening<3;opening++){
  await page.reload();
  await expect(title).toHaveText(first);
 }
 await page.locator('#vi-settings').click();
 await page.getByRole('tab',{name:'Assistant',exact:true}).click();
 await card.locator('summary').click();
 await card.getByRole('button',{name:'Restore defaults'}).click();
 await page.getByRole('button',{name:'Confirm',exact:true}).click();
 await expect(list).toHaveValue(/^Welcome back, Flo\n/);
 expect(errors).toEqual([]);
});

test('The greeting size is set in Settings and kept',async({page})=>{
 test.skip(!!process.env.VI_STUDIO_URL,'Requires isolated test database.');
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');
 const title=page.locator('.daily-greeting h1'),size=()=>title.evaluate(n=>parseFloat(getComputedStyle(n).fontSize));
 await expect(title).toBeVisible();
 const normal=await size();
 await page.locator('#vi-settings').click();
 await page.getByRole('tab',{name:'Assistant',exact:true}).click();
 const card=page.locator('details.greeting-settings');
 await card.locator('summary').click();
 const slider=card.getByLabel('Text size');
 await expect(slider).toHaveValue('100');
 const saved=page.waitForResponse(r=>r.url().endsWith('/api/settings')&&r.request().method()==='POST');
 await slider.fill('150');
 await expect(card.locator('output')).toHaveText('150%');
 expect(await card.locator('.greeting-preview').evaluate(n=>parseFloat(getComputedStyle(n).fontSize))).toBeCloseTo(normal*1.5,0);
 expect((await saved).ok()).toBeTruthy();
 await page.goto('/');
 await expect(title).toBeVisible();
 expect(await size()).toBeCloseTo(normal*1.5,0);
 expect((await page.request.post('/api/settings',{headers:{Origin:new URL(page.url()).origin},data:{greeting_size:100}})).ok()).toBeTruthy();
 expect(errors).toEqual([]);
});

test('The greeting welcomes the opening only: another tab ends it until the next opening',async({page})=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');
 const greeting=page.locator('.daily-greeting');
 await expect(greeting).toBeVisible();
 await openDashboard(page);
 await expect(greeting).toBeVisible();
 for(const tab of ['assistant','writer']){
  await page.locator('#primary-nav [data-route='+tab+']').click();
  await openDashboard(page);
  await expect(page.locator('.daily-hologram')).toBeVisible();
  await expect(greeting).toBeHidden();
 }
 await page.goto('/');await page.reload();
 await expect(greeting).toBeVisible();
 await page.locator('#vi-settings').click();
 await openDashboard(page);
 await expect(page.locator('.daily-hologram')).toBeVisible();
 await expect(greeting).toBeHidden();
 expect(errors).toEqual([]);
});
