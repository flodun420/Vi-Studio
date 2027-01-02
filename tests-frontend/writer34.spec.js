import {test,expect} from '@playwright/test';
import {drag} from './drag.js';
import {go,press} from './bars.js';

const writer=(page,data)=>page.evaluate(async data=>{
 const r=await fetch('/api/writer',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
 const json=await r.json();if(!r.ok)throw Error(json.error?.message||r.status);return json;
},data);
const tag=()=>Math.random().toString(36).slice(2,8);
const catalog=page=>writer(page,{op:'catalog'});
const docByTitle=async(page,title)=>(await catalog(page)).docs.find(d=>d.title===title);
const note=async(page,title)=>(await writer(page,{op:'new',title})).note.id;
const openWriter=async page=>{await page.reload();await go(page,'writer');await expect(page.locator('#notes .writer-hub-head')).toBeVisible()};
const tree=page=>page.locator('#writer-navigation');
const treeItem=(page,name)=>tree(page).locator('.tree-row [data-wact]',{hasText:name});
const expand=async(page,id)=>{const b=tree(page).locator('[data-tree-toggle="'+id+'"]');if(await b.getAttribute('aria-expanded')!=='true')await b.click()};
const panel=page=>page.locator('#pocket-panel');
const openWidget=async page=>{await press(page.locator('#vi-pocket').getByRole('button',{name:'Quick Note',exact:true}));await expect(panel(page)).toBeVisible()};
const pick=async(host,title,choice)=>{
 if(!await host.getByLabel('Find a note').isVisible())await host.getByRole('button',{name:'My notes'}).click();
 await host.locator('.pocket-library button',{hasText:title}).click();
 if(choice)await host.page().getByRole('group',{name:'Open note'}).getByRole('button',{name:choice}).click();
};

test.beforeEach(async({page})=>{await page.goto('/');await expect(page.locator('#vi-pocket')).toBeVisible()});

test('A project is dragged into a folder and back out in the sidebar',async({page})=>{
 const id=tag(),folder=(await writer(page,{op:'universe',name:'Shelf '+id})).node;
 const project=(await writer(page,{op:'project',name:'Drift '+id,kind:'Novel'})).node;
 const meta=async()=>(await catalog(page)).nodes.find(n=>n.id===project).meta.universe;
 await openWriter(page);
 await expand(page,'projects');
 await drag(page,treeItem(page,'Drift '+id),treeItem(page,'Shelf '+id));
 await expect.poll(meta).toBe(folder);
 await expand(page,folder);
 await drag(page,treeItem(page,'Drift '+id),tree(page).locator('.writer-nav-link[data-wact=projects]'));
 await expect.poll(meta).toBe('');
});

test('Texts and folders are dragged between folders in the sidebar',async({page})=>{
 const id=tag(),project=(await writer(page,{op:'project',name:'Move '+id,kind:'Blank'})).node;
 const from=(await writer(page,{op:'folder',node:project,name:'From'})).node;
 const to=(await writer(page,{op:'folder',node:project,name:'To'})).node;
 const sub=(await writer(page,{op:'folder',node:project,name:'Sub '+id})).node;
 await writer(page,{op:'new',node:from,title:'Text '+id});
 await openWriter(page);
 for(const node of ['projects',project,from])await expand(page,node);
 await drag(page,treeItem(page,'Text '+id),tree(page).locator('.tree-row [data-wid="'+to+'"]'));
 await expect.poll(async()=>(await docByTitle(page,'Text '+id)).node).toBe(to);
 // Saved first, drawn after: a row taken before that is replaced under the pointer.
 await expect(treeItem(page,'Text '+id)).toBeHidden();
 await drag(page,treeItem(page,'Sub '+id),tree(page).locator('.tree-row [data-wid="'+to+'"]'));
 await expect.poll(async()=>(await catalog(page)).nodes.find(n=>n.id===sub).parent).toBe(to);
});

test('Quick Notes are sorted into folders',async({page})=>{
 const id=tag(),name='Box '+id,title='Loose '+id;
 await note(page,title);
 await openWriter(page);
 await tree(page).locator('[data-wact=notes]').click();
 await page.locator('#notes').getByRole('button',{name:'New folder'}).click();
 await page.locator('#wname').fill(name);
 await page.locator('#notes dialog button[type=submit]').click();
 await expect(page.locator('#notes h1')).toHaveText(name);
 await tree(page).locator('[data-wact=notes]').click();
 await drag(page,page.locator('#wrows .witem',{hasText:title}),page.locator('#wrows .witem',{hasText:name}));
 await expect(page.locator('#wrows')).not.toContainText(title);
 await page.locator('#wrows button.line',{hasText:name}).click();
 await expect(page.locator('#wrows')).toContainText(title);
 const folder=(await catalog(page)).nodes.find(n=>n.name===name).id;
 expect((await docByTitle(page,title)).node).toBe(folder);
 await expand(page,'notes');await expand(page,folder);
 await drag(page,treeItem(page,title),tree(page).locator('.writer-nav-link[data-wact=notes]'));
 await expect.poll(async()=>(await docByTitle(page,title)).node).toBe('');
 await tree(page).locator('[data-wact=notes]').click();
 await page.getByRole('button',{name:'Delete folder '+name}).click();
 await page.locator('#notes dialog button[type=submit]').click();
 await expect(page.locator('#wrows')).not.toContainText(name);
});

test('A new widget window has the same features as the first one',async({page})=>{
 const id=tag(),folder=(await writer(page,{op:'noteFolder',name:'Win '+id})).node;
 await openWidget(page);
 await panel(page).getByRole('button',{name:'New note'}).click();
 const win=page.locator('.pocket-note');
 for(const name of ['My notes','New note','Continue to Quick Note','Close note','Clear','Copy','Open folder','Save','Delete note'])
  await expect(win.getByRole('button',{name,exact:true})).toBeVisible();
 await win.getByLabel('Edit note').fill('Born in a window '+id);
 await expect(win.getByRole('status')).toHaveText('Saved');
 await win.getByLabel('Save to').selectOption(folder);
 await expect.poll(async()=>(await docByTitle(page,'Born in a window '+id)).node).toBe(folder);
 await win.getByRole('button',{name:'Continue to Quick Note'}).click();
 await expect(page.locator('#notes [aria-label=Title]')).toHaveValue('Born in a window '+id);
});

test('The New note button uses the note icon, not a plain plus',async({page})=>{
 await openWidget(page);
 const icon=await panel(page).getByRole('button',{name:'New note'}).innerHTML();
 expect(icon).toContain('M14 3v5h5');
});

test('Choosing a note asks to open here or in a new window',async({page})=>{
 const id=tag(),one='Here '+id,two='Apart '+id;
 await note(page,one);await note(page,two);
 await openWidget(page);
 const win=page.locator('.pocket-note');
 await pick(panel(page),one,'Open here');
 await expect(panel(page).locator('.pocket-library [aria-label="Note title"]')).toHaveValue(one);
 await expect(win).toHaveCount(0);
 await pick(panel(page),two,'New window');
 await expect(win).toHaveCount(1);
 await expect(win.getByLabel('Note title')).toHaveValue(two);
 await expect(panel(page).locator('.pocket-library [aria-label="Note title"]')).toHaveValue(one);
});

test('The open choice is a vertical drawer at the mouse pointer',async({page})=>{
 const title='Drawer '+tag();
 await note(page,title);
 await openWidget(page);
 await panel(page).getByRole('button',{name:'My notes'}).click();
 const row=panel(page).locator('.pocket-library button',{hasText:title});
 const box=await row.boundingBox(),click={x:box.x+90,y:box.y+12};
 await page.mouse.click(click.x,click.y);
 const drawer=page.getByRole('group',{name:'Open note'});
 await expect(drawer).toBeVisible();
 await expect(page.locator('dialog[open]')).toHaveCount(0);
 await drawer.evaluate(el=>Promise.all(el.getAnimations().map(a=>a.finished)));
 const at=await drawer.boundingBox();
 expect(Math.abs(at.x-click.x)).toBeLessThan(16);
 expect(Math.abs(at.y-click.y)).toBeLessThan(16);
 const [here,apart]=[await drawer.getByRole('button',{name:'Open here'}).boundingBox(),await drawer.getByRole('button',{name:'New window'}).boundingBox()];
 expect(apart.y).toBeGreaterThanOrEqual(here.y+here.height);
 await page.keyboard.press('Escape');
 await expect(drawer).toHaveCount(0);
 await row.click();
 await page.mouse.click(20,200);
 await expect(drawer).toHaveCount(0);
 await expect(panel(page).getByLabel('Find a note')).toBeVisible();
});

test('Folders come first under Projects in the sidebar',async({page})=>{
 const id=tag();
 await writer(page,{op:'universe',name:'Top '+id});
 await writer(page,{op:'project',name:'Below '+id,kind:'Novel'});
 await openWriter(page);
 await expand(page,'projects');
 await expect(tree(page).locator('.writer-tree-category').first()).toHaveText('Folders');
});
