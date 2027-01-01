import {test,expect} from '@playwright/test';
import fs from 'node:fs';
import {Buffer} from 'node:buffer';
import {drag} from './drag.js';

const writer=(page,data)=>page.evaluate(async data=>{
 const r=await fetch('/api/writer',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
 const json=await r.json();if(!r.ok)throw Error(json.error?.message||r.status);return json;
},data);
const tag=()=>Math.random().toString(36).slice(2,8);
const note=async(page,title)=>(await writer(page,{op:'new',title})).note.id;
const openWriter=async page=>{await page.locator('.nav-item[data-route=writer]').click();await expect(page.locator('#notes .writer-hub-head')).toBeVisible()};
const openQuickNotes=async page=>{await openWriter(page);await page.locator('#writer-navigation [data-wact=notes]').click();await expect(page.locator('#notes h1')).toHaveText('Quick Notes')};
const deleteForever=async page=>{
 await page.locator('#notes dialog [data-wact=deleteChoice]').click();
 await page.locator('#notes dialog button[type=submit]').click();
 await expect(page.locator('#notes dialog[open]')).toHaveCount(0);
};

test.beforeEach(async({page})=>{await page.goto('/');await expect(page.locator('#vi-pocket')).toBeVisible()});

test('Writer header has no page title and no save button',async({page})=>{
 await openWriter(page);
 await expect(page.locator('#page-title')).toHaveCount(0);
 await expect(page.getByRole('button',{name:'Save current document'})).toHaveCount(0);
});

test('A folder groups projects and keeps them when deleted',async({page})=>{
 const id=tag(),folder='Universe '+id,novel='Novel '+id;
 await openWriter(page);
 await page.locator('#writer-navigation [data-wact=projects]').click();
 await page.getByRole('button',{name:'New folder'}).click();
 await page.locator('#wname').fill(folder);
 await page.locator('#notes dialog button[type=submit]').click();
 await expect(page.locator('#notes h1')).toHaveText(folder);
 await page.getByRole('button',{name:'New project'}).click();
 await page.locator('#wname').fill(novel);
 await page.locator('#notes dialog button[type=submit]').click();
 await expect(page.locator('#notes h1')).toHaveText(novel);
 await page.locator('.writer-path').getByRole('button',{name:folder}).click();
 // Writer takes no click while it opens a page: the title says that the folder is there.
 await expect(page.locator('#notes h1')).toHaveText(folder);
 await expect(page.locator('#wrows')).toContainText(novel);
 await page.locator('#writer-navigation [data-wact=projects]').click();
 await expect(page.locator('#wrows')).toContainText(folder);
 await expect(page.locator('#wrows')).not.toContainText(novel);
 await page.getByRole('button',{name:'Delete folder '+folder}).click();
 await page.locator('#notes dialog button[type=submit]').click();
 await expect(page.locator('#wrows')).toContainText(novel);
 await expect(page.locator('#wrows')).not.toContainText(folder);
});

test('Archive moves a note to the Archive folder, without a drafts option',async({page})=>{
 const title='Archive me '+tag();
 await note(page,title);
 await openQuickNotes(page);
 await page.locator('#wrows button.line',{hasText:title}).click();
 const options=page.getByRole('button',{name:'Document options',exact:true}),drawer=page.locator('#wmenu');
 await options.click();
 // A small drawer under its button: the document keeps its width, and every action is an icon.
 await expect(drawer).toBeVisible();
 await expect(page.locator('#wside')).toBeHidden();
 await expect(page.getByRole('button',{name:'Send to drafts'})).toHaveCount(0);
 await expect(drawer).toHaveText('');
 expect(await drawer.getByRole('button').evaluateAll(all=>all.map(b=>b.getAttribute('aria-label')))).toEqual(['Details & word goal','Daily word goal','Move, copy or convert','Archive','Move to Trash']);
 const [from,menu]=[await options.boundingBox(),await drawer.boundingBox()];
 await page.screenshot({path:'artifacts/writer-options.png'});
 expect(menu.width).toBeLessThan(200);
 expect(menu.y).toBeGreaterThanOrEqual(from.y+from.height);
 expect(menu.y-from.y-from.height).toBeLessThan(10);
 // The same button, Escape or a click elsewhere closes it.
 await options.click();await expect(drawer).toBeHidden();
 await options.click();await page.keyboard.press('Escape');await expect(drawer).toBeHidden();
 await options.click();await page.locator('#wb').click();await expect(drawer).toBeHidden();
 // Details still open in the side panel, and the drawer gets out of the way.
 await options.click();await drawer.getByRole('button',{name:'Details & word goal'}).click();
 await expect(drawer).toBeHidden();await expect(page.locator('#wside')).toContainText('Word goal');
 await options.click();
 await drawer.getByRole('button',{name:'Archive',exact:true}).click();
 await expect(page.locator('#notes h1')).toHaveText('Archive');
 await expect(page.locator('#wrows')).toContainText(title);
 // An archived document offers the way back instead.
 await page.locator('#wrows .trashline',{hasText:title}).getByRole('button',{name:'Open'}).click();
 await options.click();
 await expect(drawer.getByRole('button',{name:'Return to workspace'})).toBeVisible();
 await expect(drawer.getByRole('button',{name:'Archive',exact:true})).toHaveCount(0);
 await page.keyboard.press('Escape');
 await page.locator('#writer-navigation [data-wact=trash]').click();
 await expect(page.locator('#notes h1')).toHaveText('Trash');
 await expect(page.locator('#wrows')).not.toContainText(title);
});

test('Deleting a Quick Note forever stays in Quick Notes',async({page})=>{
 const one='Gone from list '+tag(),two='Gone from editor '+tag();
 await note(page,one);await note(page,two);
 await openQuickNotes(page);
 await page.locator('#wrows .witem',{hasText:one}).locator('.wdelete').click();
 await deleteForever(page);
 await expect(page.locator('#notes h1')).toHaveText('Quick Notes');
 await expect(page.locator('#wrows')).not.toContainText(one);
 await page.locator('#wrows button.line',{hasText:two}).click();
 await page.getByRole('button',{name:'Document options',exact:true}).click();
 await page.locator('#wmenu [data-wact=delete]').click();
 await deleteForever(page);
 await expect(page.locator('#notes h1')).toHaveText('Quick Notes');
});

test('Quick Notes are reordered by drag and drop and keep their order',async({page})=>{
 const id=tag();
 await note(page,'aa '+id);await note(page,'zz '+id);
 await openQuickNotes(page);
 const titles=async()=>(await page.locator('#wrows .witem b').allTextContents()).filter(t=>t.endsWith(id));
 expect(await titles()).toEqual(['aa '+id,'zz '+id]);
 await drag(page,page.locator('#wrows .witem',{hasText:'zz '+id}),page.locator('#wrows .witem',{hasText:'aa '+id}),{x:40,y:4});
 await expect.poll(titles).toEqual(['zz '+id,'aa '+id]);
 await page.reload();await openQuickNotes(page);
 expect(await titles()).toEqual(['zz '+id,'aa '+id]);
});

test('The widget opens several notes at once, creates and deletes them',async({page})=>{
 const id=tag(),one='Widget one '+id,two='Widget two '+id;
 await note(page,one);await note(page,two);
 await page.locator('#vi-pocket').getByRole('button',{name:'Quick Note',exact:true}).click();
 const panel=page.locator('#pocket-panel'),windows=page.locator('.pocket-note');
 for(const title of [one,two]){
  if(!await panel.getByLabel('Find a note').isVisible())await panel.getByRole('button',{name:'My notes'}).click();
  await panel.locator('.pocket-library button',{hasText:title}).click();
  await page.getByRole('group',{name:'Open note'}).getByRole('button',{name:'New window'}).click();
 }
 await expect(windows).toHaveCount(2);
 await expect(windows.nth(0).getByLabel('Note title')).toHaveValue(one);
 await expect(windows.nth(1).getByLabel('Note title')).toHaveValue(two);
 const boxes=[await windows.nth(0).boundingBox(),await windows.nth(1).boundingBox()];
 expect(Math.abs(boxes[0].x-boxes[1].x)+Math.abs(boxes[0].y-boxes[1].y)).toBeGreaterThan(20);
 await windows.nth(1).getByRole('button',{name:'New note'}).click();
 await expect(windows).toHaveCount(3);
 const fresh=windows.nth(2),text='Fresh idea '+id;
 await expect(windows.nth(1).getByLabel('Note title')).toHaveValue(two);
 await fresh.getByLabel('Edit note').fill(text);
 await expect(fresh.getByRole('status')).toHaveText('Saved');
 const saved=(await writer(page,{op:'catalog'})).docs.filter(d=>d.title===text);
 expect(saved).toHaveLength(1);
 await fresh.getByRole('button',{name:'Delete note'}).click();
 await page.locator('#confirm-accept').click();
 await expect(windows).toHaveCount(2);
 const after=(await writer(page,{op:'catalog'})).docs.find(d=>d.id===saved[0].id);
 expect(after.deleted).toBeTruthy();
 await windows.nth(0).getByRole('button',{name:'Close note'}).click();
 await expect(windows).toHaveCount(1);
});

test('Continue writing opens its document from the whole card, without a label',async({page})=>{
 const title='Resume '+tag();
 await note(page,title);
 await page.reload();await page.locator('.nav-item[data-route=writer]').click();
 const card=page.locator('.writer-resume');
 await expect(card).toContainText(title);
 await expect(card).not.toContainText('Open document');
 await page.screenshot({path:'artifacts/writer-continue.png'});
 await card.click();
 await expect(page.locator('#notes [aria-label=Title]')).toHaveValue(title);
});

test('A scene moved while it is open keeps its place',async({page,context})=>{
 const book='Order '+tag();
 const project=(await writer(page,{op:'project',name:book,kind:'Novel'})).node;
 const manuscript=(await writer(page,{op:'catalog'})).nodes.find(n=>n.parent===project&&n.name==='Manuscript').id;
 const ids={};
 for(const name of ['A','B','C']){
  const created=(await writer(page,{op:'new',node:manuscript,title:'Scene '+name,meta:{type:'Scene'}})).note;
  ids[name]=created.id;
  await writer(page,{op:'save',id:created.id,rev:created.rev,title:'Scene '+name,body:'Text of '+name+'.',meta:{type:'Scene'},checkpoint:false});
 }
 const openScenes=async()=>{
  await openWriter(page);
  await page.locator('#writer-navigation [data-wact=projects]').click();
  await page.locator('#wrows').getByText(book,{exact:true}).click();
  await expect(page.locator('#notes h1')).toHaveText(book);
 };
 await page.reload();await openScenes();
 await page.locator('#wrows').getByText('Scene C',{exact:true}).click();
 await expect(page.locator('#wb')).toHaveJSProperty('value','Text of C.');
 const other=await context.newPage();await other.goto('/');
 await writer(other,{op:'reorder',node:manuscript,group:'documents',ids:[ids.C,ids.A,ids.B]});
 await other.close();
 await page.locator('#wb').press('Control+End');
 await page.locator('#wb').pressSequentially(' More');
 await expect(page.locator('#ws')).toHaveAttribute('data-state','saved');
 await page.reload();await openScenes();
 await expect(page.locator('#wrows b').filter({hasText:/^Scene [ABC]$/})).toHaveText(['Scene C','Scene A','Scene B']);
 const download=page.waitForEvent('download');
 await page.getByRole('combobox',{name:'Export manuscript'}).selectOption('md');
 const text=await (await (await download).createReadStream()).toArray();
 expect(Buffer.concat(text).toString().match(/Text of [ABC]/g)).toEqual(['Text of C','Text of A','Text of B']);
});

test('The page counts words as the shared list says',async({page})=>{
 /* global countWords */
 const cases=JSON.parse(fs.readFileSync(new URL('../tests/word_counts.json',import.meta.url),'utf8'));
 const counted=await page.evaluate(texts=>texts.map(t=>countWords(t)),cases.map(c=>c[0]));
 expect(counted).toEqual(cases.map(c=>c[1]));
});

test('The editor and the document list count the same words',async({page})=>{
 const title='Count '+tag();
 await note(page,title);
 await openQuickNotes(page);
 await page.locator('#wrows button.line',{hasText:title}).click();
 await page.locator('#wb').click();
 await page.locator('#wb').pressSequentially('Prix — 3,14 euros');
 await expect(page.locator('#wc')).toContainText('3 words');
 await expect(page.locator('#ws')).toHaveAttribute('data-state','saved');
 await page.reload();await openQuickNotes(page);
 await expect(page.locator('#wrows .witem',{hasText:title})).toContainText('3 words');
});
