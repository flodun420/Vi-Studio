import {test,expect} from '@playwright/test';
import {openHome} from './dashboard-settings.js';
import {press} from './bars.js';

// What the windows do, pinned before Aurora restyles them: place, size, groups and unsaved typing.
const dock=(page,name)=>page.locator('#vi-dock').getByRole('button',{name,exact:true});
const box=async locator=>{const b=await locator.boundingBox();return ['x','y','width','height'].map(k=>Math.round(b[k]))};
// Once the window has stopped moving.
const settled=async(page,locator)=>{let last='';for(;;){const now=JSON.stringify(await box(locator));if(now===last)return JSON.parse(now);last=now;await page.waitForTimeout(250)}};
const drag=async(page,locator,dx,dy)=>{
 const b=await locator.boundingBox(),x=b.x+b.width/2,y=b.y+b.height/2;
 await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+dx,y+dy,{steps:5});await page.mouse.up();
};
let errors;
test.beforeEach(async({page})=>{
 errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.setViewportSize({width:1600,height:1000});await page.goto('/');await expect(page.locator('#vi-pocket')).toBeVisible();
});
test.afterEach(()=>expect(errors).toEqual([]));

for(const [name,selector,head,grip] of [
 ['Quick Note','#pocket-panel','header','[aria-label="Resize panel"]'],
 ['Vi','#ask-vi-panel','header strong','header .mini-vi']
])test(name+' keeps its place and size after a reload',async({page})=>{
 const panel=page.locator(selector);
 await press(dock(page,name));await expect(panel).toBeVisible();await page.waitForTimeout(300);
 await drag(page,panel.locator(head).first(),-260,-90);
 await drag(page,panel.locator(grip).first(),-50,-60);await page.waitForTimeout(300);
 const left=await box(panel);
 await page.reload();await expect(page.locator('#vi-pocket')).toBeVisible();
 await press(dock(page,name));await expect(panel).toBeVisible();
 await expect.poll(()=>box(panel)).toEqual(left);
});

test('Logs keeps its place and size after a reload',async({page})=>{
 const panel=page.locator('#vx-log');
 await press(dock(page,'Logs'));await expect(panel).toBeVisible();await page.waitForTimeout(300);
 // Its title, the pointer's way to move it, is hidden by the style sheet: the corners place it.
 await drag(page,panel.locator('.log-nw'),-200,-100);
 await drag(page,panel.locator('.log-se'),-30,-40);
 const left=await box(panel);
 await page.reload();await expect(page.locator('#vi-pocket')).toBeVisible();
 if(!await panel.isVisible())await press(dock(page,'Logs'));
 await expect.poll(()=>box(panel)).toEqual(left);
});

// Its height is kept too: floating.spec.js covers it.
test('Vi Watcher keeps its width after a reload',async({page})=>{
 const panel=page.locator('#wt-detail');
 await press(page.locator('#watcher-open'));await expect(panel).toBeVisible();await settled(page,panel);
 await drag(page,page.getByRole('button',{name:'Resize Vi Watcher'}),60,0);
 const left=await settled(page,panel);
 await page.reload();await expect(panel).toBeVisible();
 await expect.poll(async()=>(await box(panel))[2]).toEqual(left[2]);
 await press(page.locator('#watcher-open'));
});

test('A note window keeps its size after a reload, and opens at its usual place',async({page})=>{
 const title='Window '+Math.random().toString(36).slice(2,8);
 const id=await page.evaluate(async title=>(await (await fetch('/api/writer',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({op:'new',title})})).json()).note.id,title);
 const panel=page.locator('.pocket-note');
 await page.evaluate(id=>window.openPocketDoc(id),id);await expect(panel).toBeVisible();
 await drag(page,panel.getByRole('button',{name:'Resize panel'}),-40,-50);
 const sized=await settled(page,panel);
 await drag(page,panel.locator('header strong'),-240,-80);
 expect((await box(panel)).slice(0,2)).not.toEqual(sized.slice(0,2));
 await page.reload();await expect(page.locator('#vi-pocket')).toBeVisible();
 await page.evaluate(id=>window.openPocketDoc(id),id);await expect(panel).toBeVisible();
 // Present behaviour: the size is remembered, the place is not. The right and bottom edges are the usual ones.
 await expect.poll(async()=>(await box(panel)).slice(2)).toEqual(sized.slice(2));
 const again=await box(panel);
 expect([again[0]+again[2],again[1]+again[3]]).toEqual([1600-14,expect.any(Number)]);
});

// Unsaved typing: what closing does today.
test('Quick Note keeps what was typed when it is closed',async({page})=>{
 const panel=page.locator('#pocket-panel'),text=panel.getByLabel('Quick note text');
 await press(dock(page,'Quick Note'));await text.fill('Half a thought');
 await panel.getByRole('button',{name:'Minimize'}).click();await expect(panel).toBeHidden();
 await press(dock(page,'Quick Note'));await expect(text).toHaveValue('Half a thought');
});

for(const [id,title,start,field,dialogSelector] of [
 ['planner','Planner & Tasks',['Tasks','+ Task'],'input[name=title]:not([aria-label])','.pl-dialog'],
 ['loulou','LouLou Tracker',['Today','+ Meal'],'.lou-editor textarea','.lou-dialog']
])test(title+' closes without a question and drops what was typed',async({page})=>{
 await page.addInitScript(rows=>{localStorage.removeItem('vi.dashboard.layout.v3');localStorage.setItem('vi.dashboard.layout.v2',JSON.stringify(rows))},[{id,size:'medium',side:'left',hidden:false}]);
 await openHome(page);
 const dialog=page.locator(dialogSelector);
 const open=async()=>{
  await page.locator('.daily-widget[data-widget='+id+'] h3').getByRole('button').click();await expect(dialog).toBeVisible();
  for(const name of start)await dialog.getByRole('button',{name,exact:true}).click();
 };
 let asked=false;page.on('dialog',d=>{asked=true;d.dismiss()});
 await open();await dialog.locator(field).fill('Unsaved words');
 await page.keyboard.press('Escape');await expect(dialog).toHaveCount(0);
 expect(asked).toBe(false);
 await open();await expect(dialog.locator(field)).toHaveValue('');
});
