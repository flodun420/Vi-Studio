import {test,expect} from '@playwright/test';
import {press,pinBars} from './bars.js';

test.beforeEach(({page})=>pinBars(page));

const writer=(page,data)=>page.evaluate(async data=>{
 const r=await fetch('/api/writer',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
 const json=await r.json();if(!r.ok)throw Error(json.error?.message||r.status);return json;
},data);
const tag=()=>Math.random().toString(36).slice(2,8);
const icon=page=>page.locator('#vi-pocket').getByRole('button',{name:'Quick Note',exact:true});
const main=page=>page.locator('#pocket-panel'),extra=page=>page.locator('.pocket-note');
const size=async locator=>{const b=await locator.boundingBox();return [Math.round(b.width),Math.round(b.height)]};
const errors=[];

test.beforeEach(async({page})=>{
 errors.length=0;page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await expect(page.locator('#vi-pocket')).toBeVisible();
});
test.afterEach(()=>expect(errors).toEqual([]));

async function threeWindows(page){
 await icon(page).click();
 for(const text of ['First text','Second text']){
  await main(page).getByRole('button',{name:'New note'}).click();
  await extra(page).last().getByLabel('Edit note').fill(text);
 }
 await main(page).getByLabel('Quick note text').fill('Draft text');
 await expect(extra(page)).toHaveCount(2);
}

test('The Quick Note icon hides every note window, then brings them all back',async({page})=>{
 await threeWindows(page);
 const before=[await main(page).boundingBox(),await extra(page).nth(0).boundingBox(),await extra(page).nth(1).boundingBox()];
 await page.screenshot({path:'artifacts/note-windows.png'});
 await expect(icon(page)).toHaveAttribute('aria-expanded','true');
 await icon(page).click();
 await expect(main(page)).toBeHidden();
 for(const i of [0,1])await expect(extra(page).nth(i)).toBeHidden();
 await expect(icon(page)).toHaveAttribute('aria-expanded','false');
 await icon(page).click();
 // Same windows, same place, same text.
 expect([await main(page).boundingBox(),await extra(page).nth(0).boundingBox(),await extra(page).nth(1).boundingBox()]).toEqual(before);
 await expect(main(page).getByLabel('Quick note text')).toHaveValue('Draft text');
 await expect(extra(page).nth(0).getByLabel('Edit note')).toHaveValue('First text');
 await expect(extra(page).nth(1).getByLabel('Edit note')).toHaveValue('Second text');
 // A window closed by hand stays closed, and the icon still works on the others.
 await main(page).getByRole('button',{name:'Minimize'}).click();
 await expect(icon(page)).toHaveAttribute('aria-expanded','true');
 await icon(page).click();
 for(const i of [0,1])await expect(extra(page).nth(i)).toBeHidden();
 await icon(page).click();
 for(const i of [0,1])await expect(extra(page).nth(i)).toBeVisible();
 await expect(main(page)).toBeHidden();
 // The Dashboard link asks for the capture window itself.
 await page.locator('[data-widget=note]').getByRole('button',{name:'Open Quick Note'}).click();
 await page.getByRole('dialog',{name:'Quick Note'}).getByRole('button',{name:'Quick Note window'}).click();
 await expect(main(page)).toBeVisible();
});

test('A hidden note comes back alone when it is opened again',async({page})=>{
 const title='Kept '+tag(),{note}=await writer(page,{op:'new',title});
 const open=()=>page.evaluate(id=>window.openPocketDoc(id),note.id);
 await open();await icon(page).click();
 await expect(extra(page)).toBeHidden();
 await open();
 await expect(extra(page)).toHaveCount(1);await expect(extra(page)).toBeVisible();
 await expect(icon(page)).toHaveAttribute('aria-expanded','true');
 await extra(page).getByRole('button',{name:'Close note'}).click();
 await expect(icon(page)).toHaveAttribute('aria-expanded','false');
 await icon(page).click();await expect(main(page)).toBeVisible();
});

test('Shift on a resize grip resizes every note window together',async({page})=>{
 await threeWindows(page);
 await press(page.locator('#vi-pocket [aria-label="Vi"]'));
 const windows=[main(page),extra(page).nth(0),extra(page).nth(1)],vi=page.locator('#ask-vi-panel');
 const grip=extra(page).nth(1).getByRole('button',{name:'Resize panel'});
 const drag=async(dx,dy,shift)=>{
  await extra(page).nth(1).locator('header strong').click();
  const b=await grip.boundingBox(),x=b.x+b.width/2,y=b.y+b.height/2;
  if(shift)await page.keyboard.down('Shift');
  await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+dx,y+dy,{steps:4});await page.mouse.up();
  if(shift)await page.keyboard.up('Shift');
 };
 const sizes=()=>Promise.all(windows.map(size));
 const before=await sizes(),viBefore=await size(vi);
 await drag(40,30,true);
 const after=await sizes();
 expect(after).toEqual(before.map(([w,h])=>[w-40,h-30]));
 expect(await size(vi)).toEqual(viBefore);
 // Without Shift only one window moves.
 await drag(-20,-10,false);
 expect(await sizes()).toEqual([after[0],after[1],[after[2][0]+20,after[2][1]+10]]);
 // The keyboard does the same.
 const start=await sizes();
 await grip.press('Shift+ArrowLeft');
 expect(await sizes()).toEqual(start.map(([w,h])=>[w+16,h]));
 await expect(grip).toHaveAttribute('title',/Shift/);
});

test('Shift on a title bar moves every note window together',async({page})=>{
 await threeWindows(page);
 await press(page.locator('#vi-pocket [aria-label="Vi"]'));
 const windows=[main(page),extra(page).nth(0),extra(page).nth(1)],vi=page.locator('#ask-vi-panel');
 const places=()=>Promise.all(windows.map(async w=>{const b=await w.boundingBox();return [Math.round(b.x),Math.round(b.y),Math.round(b.width),Math.round(b.height)]}));
 const drag=async(dx,dy,shift)=>{
  const b=await extra(page).nth(1).locator('header strong').boundingBox(),x=b.x+b.width/2,y=b.y+b.height/2;
  if(shift)await page.keyboard.down('Shift');
  await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+dx,y+dy,{steps:5});await page.mouse.up();
  if(shift)await page.keyboard.up('Shift');
 };
 const before=await places(),viBefore=await vi.boundingBox();
 await drag(-120,-90,true);
 const after=await places();
 expect(after).toEqual(before.map(([x,y,w,h])=>[x-120,y-90,w,h]));
 expect(await vi.boundingBox()).toEqual(viBefore);
 // The group stops at the edge of the screen as one block.
 await drag(-3000,0,true);
 const edge=await places(),step=after[0][0]-edge[0][0];
 expect(Math.min(...edge.map(p=>p[0]))).toBe(4);
 expect(edge).toEqual(after.map(([x,y,w,h])=>[x-step,y,w,h]));
 // Without Shift only one window moves.
 await drag(60,20,false);
 expect(await places()).toEqual([edge[0],edge[1],[edge[2][0]+60,edge[2][1]+20,edge[2][2],edge[2][3]]]);
 await expect(extra(page).nth(1).locator('header')).toHaveAttribute('title',/Shift/);
});

test('A note is deleted from the drawer of the note list',async({page})=>{
 const id=tag(),gone='Gone '+id,kept='Kept '+id;
 for(const title of [gone,kept])await writer(page,{op:'new',title});
 await icon(page).click();
 await main(page).getByRole('button',{name:'My notes'}).click();
 const list=main(page).locator('.pocket-library'),search=main(page).getByLabel('Find a note'),drawer=page.getByRole('group',{name:'Open note'});
 await search.fill(id);
 const ask=async()=>{await list.getByRole('button',{name:gone}).click();await page.screenshot({path:'artifacts/note-drawer-delete.png'});await drawer.getByRole('button',{name:'Delete'}).click()};
 const dialog=page.locator('dialog[open]'),state=async()=>(await writer(page,{op:'catalog'})).docs.find(d=>d.title===gone);
 await ask();
 await expect(drawer).toHaveCount(0);
 await dialog.getByRole('button',{name:'Cancel'}).click();
 expect((await state()).deleted).toBeFalsy();
 await ask();
 await dialog.getByRole('button').last().click();
 await expect(list.getByRole('button',{name:gone})).toHaveCount(0);
 // The list stays as it was filtered, and the note can be restored from the Trash.
 await expect(search).toHaveValue(id);
 await expect(list.getByRole('button',{name:kept})).toBeVisible();
 expect((await state()).deleted).toBeTruthy();
});
