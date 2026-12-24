import {test,expect} from '@playwright/test';

const PINK='rgb(255, 154, 165)',BLUE='rgb(141, 187, 255)';
const tag=()=>Math.random().toString(36).slice(2,8);
const post=(page,path,data)=>page.evaluate(async([path,data])=>{
 const r=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
 const json=await r.json();if(!r.ok)throw Error(json.error?.message||r.status);return json;
},[path,data]);
const writer=(page,data)=>post(page,'/api/writer',data);
const go=(page,route)=>page.locator('.nav-item[data-route="'+route+'"]').click();
const errors=[];

test.beforeEach(async({page})=>{
 errors.length=0;page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await expect(page.locator('#vi-pocket')).toBeVisible();
});
test.afterEach(()=>expect(errors).toEqual([]));

test('A conversation takes a color from its options drawer and keeps it',async({page})=>{
 await post(page,'/api/chats',{model_id:'',project_id:'personal'});
 await go(page,'assistant');
 const row=page.locator('.chat-row').first(),title=row.locator('.chat-open span');
 await row.locator('.chat-more').click();
 const drawer=page.locator('#row-options'),colors=drawer.getByRole('group',{name:'Conversation color'});
 await expect(colors.getByRole('button',{name:'No color'})).toHaveAttribute('aria-pressed','true');
 await page.screenshot({path:'artifacts/colors-conversation-drawer.png'});
 await colors.getByRole('button',{name:'Pink'}).click();
 await expect(drawer).toBeHidden();
 await expect(title).toHaveCSS('color',PINK);
 await page.reload();await expect(page.locator('#vi-pocket')).toBeVisible();await go(page,'assistant');
 await expect(title).toHaveCSS('color',PINK);
 await page.screenshot({path:'artifacts/colors-conversations.png'});
 await row.locator('.chat-more').click();
 await expect(colors.getByRole('button',{name:'Pink'})).toHaveAttribute('aria-pressed','true');
 await colors.getByRole('button',{name:'No color'}).click();
 await expect(title).not.toHaveCSS('color',PINK);
});

test('The conversation drawer stays inside a short window',async({page})=>{
 await page.setViewportSize({width:1100,height:480});
 for(let i=0;i<6;i++)await post(page,'/api/chats',{model_id:'',project_id:'personal'});
 await go(page,'assistant');
 await page.locator('.chat-more').nth(5).click();
 const box=await page.locator('#row-options').boundingBox();
 expect(box.y).toBeGreaterThanOrEqual(0);
 expect(box.y+box.height).toBeLessThanOrEqual(480);
});

test('A project takes a color from its settings',async({page})=>{
 const name='Garden '+tag();
 await post(page,'/api/projects',{name});
 await go(page,'assistant');
 await page.locator('[data-history-tab=projects]').click();
 const row=page.locator('.project-row',{hasText:name});
 await page.getByRole('button',{name:'Settings for '+name}).click();
 const colors=page.locator('.project-dialog').getByRole('group',{name:'Project color'});
 await colors.getByRole('button',{name:'Blue'}).click();
 await expect(colors.getByRole('button',{name:'Blue'})).toHaveAttribute('aria-pressed','true');
 await page.screenshot({path:'artifacts/colors-project-settings.png'});
 await page.getByRole('button',{name:'Save changes'}).click();
 await expect(row.locator('span')).toHaveCSS('color',BLUE);
 await page.screenshot({path:'artifacts/colors-projects.png'});
 await row.click();
 await expect(page.locator('#history-project-name span')).toHaveCSS('color',BLUE);
});

test('Quick Notes and their folders take a color, in the list, the sidebar and the widget',async({page})=>{
 const id=tag(),note='Idea '+id,folder='Box '+id;
 await writer(page,{op:'new',title:note});await writer(page,{op:'noteFolder',name:folder});
 await go(page,'writer');
 await page.locator('#writer-navigation .writer-nav-link[data-wact=notes]').click();
 for(const name of [note,folder]){
  const row=page.locator('#wrows .witem',{hasText:name});
  await row.getByRole('button',{name:'Color of '+name}).click();
  const drawer=page.getByRole('group',{name:'Color',exact:true});
  await expect(drawer).toBeVisible();
  if(name===note)await page.screenshot({path:'artifacts/colors-note-drawer.png'});
  await drawer.getByRole('button',{name:'Pink'}).click();
  await expect(drawer).toBeHidden();
  await expect(row.locator('b')).toHaveCSS('color',PINK);
  // The keyboard stays where it was.
  await expect(row.getByRole('button',{name:'Color of '+name})).toBeFocused();
 }
 await page.locator('[data-tree-toggle=notes]').click();
 for(const name of [note,folder])await expect(page.locator('#writer-navigation .tree-row',{hasText:name}).locator('.writer-tree-name')).toHaveCSS('color',PINK);
 await page.screenshot({path:'artifacts/colors-quick-notes.png'});
 await page.locator('#vi-pocket').getByRole('button',{name:'Quick Note',exact:true}).click();
 await page.locator('#pocket-panel').getByRole('button',{name:'My notes'}).click();
 await expect(page.locator('#pocket-panel .pocket-library button',{hasText:note})).toHaveCSS('color',PINK);
});

test('Every Writer folder takes a color: shelf, project and folders inside it',async({page})=>{
 const id=tag(),shelf='Shelf '+id,project='Drift '+id,inside='Inside '+id;
 await writer(page,{op:'universe',name:shelf});
 const node=(await writer(page,{op:'project',name:project,kind:'Blank'})).node;
 await writer(page,{op:'folder',node,name:inside});
 await go(page,'writer');
 await page.locator('#writer-navigation .writer-nav-link[data-wact=projects]').click();
 const pick=async color=>page.getByRole('group',{name:'Color',exact:true}).getByRole('button',{name:color}).click();
 for(const name of [shelf,project]){
  await page.getByRole('button',{name:'Color of '+name}).click();await pick('Blue');
  await expect(page.locator('#wrows .witem',{hasText:name}).locator('b')).toHaveCSS('color',BLUE);
 }
 await page.locator('#wrows button.line',{hasText:project}).click();
 await expect(page.locator('#notes h1')).toHaveCSS('color',BLUE);
 // The outline shares its project's id, not its color.
 await expect(page.locator('#wrows .witem',{hasText:'Outline'}).locator('b')).not.toHaveCSS('color',BLUE);
 const summary=page.locator('.writer-project-folder>summary',{hasText:inside}),folder=summary.locator('..');
 await summary.getByRole('button',{name:'Color of '+inside}).click();
 // Choosing a color does not fold the section.
 await expect(folder).toHaveAttribute('open','');
 await pick('Pink');
 await expect(summary).toHaveCSS('color',PINK);
 await expect(folder).toHaveAttribute('open','');
 await page.screenshot({path:'artifacts/colors-project-folders.png'});
 // An open folder is colored from its own page too.
 await page.locator('.writer-list-head').getByRole('button',{name:'Color of '+project}).click();await pick('Pink');
 await expect(page.locator('#notes h1')).toHaveCSS('color',PINK);
});

test('Export and History are icons, and still work',async({page})=>{
 const title='Essay '+tag();
 const {note}=await writer(page,{op:'new',title});
 await writer(page,{op:'save',id:note.id,rev:note.rev,title,body:'Bonjour'});
 await go(page,'writer');
 await page.locator('#notes [data-wact=resume],#notes [data-wact=edit]',{hasText:title}).first().click();
 const bar=page.locator('.writer-actions'),history=bar.getByRole('button',{name:/^History/}),format=bar.getByLabel('Export');
 await expect(history).toHaveText('');
 await expect(history.locator('svg')).toBeVisible();
 await expect(history).toHaveAttribute('title',/^History · \d+ version/);
 await expect(page.locator('.writer-export')).toHaveAttribute('title','Export');
 await expect(page.locator('.writer-export svg')).toBeVisible();
 await expect(format).toHaveCSS('opacity','0');
 await page.screenshot({path:'artifacts/writer-actions.png'});
 for(const control of [history,page.locator('.writer-export')]){
  const box=await control.boundingBox();expect([box.width,box.height]).toEqual([32,32]);
 }
 const file=page.waitForEvent('download');
 await format.selectOption('txt');
 expect((await file).suggestedFilename()).toBe(title+'.txt');
 await history.click();
 await expect(page.locator('#wside')).toContainText('Version history');
});
