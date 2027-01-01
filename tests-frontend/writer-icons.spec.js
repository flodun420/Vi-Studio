import {test,expect} from '@playwright/test';
/* global noteGuard, Buffer */

const writer=(page,data)=>page.evaluate(async data=>{
 const r=await fetch('/api/writer',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
 const json=await r.json();if(!r.ok)throw Error(json.error?.message||r.status);return json;
},data);
const tag=()=>Math.random().toString(36).slice(2,8);
const CLEAR='rgba(0, 0, 0, 0)';
const fill=button=>button.evaluate(b=>getComputedStyle(b).backgroundColor);
const settle=button=>button.evaluate(b=>Promise.all(b.getAnimations().map(a=>a.finished)));
const errors=[];

test.beforeEach(async({page})=>{
 errors.length=0;page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await expect(page.locator('#vi-pocket')).toBeVisible();
});
test.afterEach(()=>expect(errors).toEqual([]));
const open=async page=>{await page.reload();await page.locator('.nav-item[data-route=writer]').click();await expect(page.locator('#notes .writer-hub-head')).toBeVisible()};
const nav=(page,name)=>page.locator('#writer-navigation').getByRole('button',{name:new RegExp('^'+name+', ')}).click();

// Buttons that are the name of a place, a document or a version keep their text. All the others are icons.
const worded=page=>page.evaluate(()=>[...document.querySelectorAll('#notes button')].filter(b=>b.checkVisibility()&&/\p{L}/u.test(b.innerText)
 &&!b.closest('#writer-navigation,.writer-recent,.writer-recent-projects,nav,.witem .line,#wversions')&&!b.matches('.writer-resume,.line')).map(b=>b.innerText.trim()));
const unnamed=page=>page.evaluate(()=>[...document.querySelectorAll('#notes button.action-icon')].filter(b=>b.checkVisibility()&&(!b.title||!b.getAttribute('aria-label')||!b.querySelector('svg *'))).map(b=>b.outerHTML.slice(0,120)));
async function onlyIcons(page,where){
 await expect.poll(()=>worded(page),where).toEqual([]);
 expect(await unnamed(page),where).toEqual([]);
}

test('Writer action buttons are icons with a name on every screen',async({page})=>{
 const id=tag(),project=(await writer(page,{op:'project',name:'Icons '+id,kind:'Screenplay',starter:true})).node;
 const folder=(await writer(page,{op:'universe',name:'Shelf '+id})).node;
 const noteFolder=(await writer(page,{op:'noteFolder',name:'Drawer '+id})).node;
 const doc=(await writer(page,{op:'new',title:'Page '+id,node:project})).note;
 for(const [title,status] of [['Old '+id,'Archived'],['Bin '+id,'']]){
  const r=await writer(page,{op:'new',title});
  if(status)await writer(page,{op:'save',id:r.note.id,rev:r.note.rev,title,body:'',meta:{...r.meta,status},checkpoint:false});
  else await writer(page,{op:'trash',id:r.note.id,rev:r.note.rev});
 }
 await open(page);
 await onlyIcons(page,'overview');
 for(const [name,file] of [['Quick Notes','notes'],['Projects','projects'],['World & Files','files'],['Archive','archive'],['Trash','trash']]){
  await nav(page,name);await expect(page.locator('#wrows')).toBeVisible();
  await onlyIcons(page,name);
  await page.screenshot({path:'artifacts/writer-icons-'+file+'.png'});
 }
 for(const [kind,node] of [['openFolder',project],['openFolder',folder],['openFolder',noteFolder],['openNote',doc.id]]){
  await page.evaluate(([kind,node])=>window.noteGuard?.[kind]?.(node)??noteGuard[kind](node),[kind,node]);
  if(kind==='openNote')await expect(page.locator('#notes [aria-label=Title]')).toHaveValue('Page '+id);
  else await expect(page.locator('#notes h1')).toContainText(id);
  await onlyIcons(page,kind);
 }
 await page.screenshot({path:'artifacts/writer-icons-editor.png'});
 const blocks=page.getByRole('button',{name:'Edit blocks'});
 await blocks.click();
 await expect(page.getByRole('button',{name:'Edit plain text'})).toBeVisible();
 await onlyIcons(page,'blocks');
});

test('Creating a project and creating a folder have different icons',async({page})=>{
 await open(page);await nav(page,'Projects');
 const icon=name=>page.locator('#book').getByRole('button',{name,exact:true}).locator('svg').innerHTML();
 expect(await icon('New project')).not.toBe(await icon('New folder'));
});

test('Save and delete stay quiet until the pointer is on them',async({page})=>{
 const {note}=await writer(page,{op:'new',title:'Quiet '+tag()});
 await open(page);await page.evaluate(id=>noteGuard.openNote(id),note.id);
 const bar=page.locator('#notes .writer-actions'),copy=bar.getByRole('button',{name:'Copy'}),save=bar.getByRole('button',{name:'Save',exact:true}),remove=bar.getByRole('button',{name:'Move to Trash'});
 const look=b=>b.evaluate(el=>{const s=getComputedStyle(el);return [s.backgroundColor,s.borderTopColor,s.color,s.width,s.height].join('|')});
 await expect(save).toBeVisible();
 expect(await look(save)).toBe(await look(copy));
 expect(await look(remove)).toBe(await look(copy));
 await page.locator('#notes .writer-actions').screenshot({path:'artifacts/writer-actions.png'});
 const rest=await look(copy);
 await save.hover();await settle(save);const saving=await look(save);
 await remove.hover();await settle(remove);const removing=await look(remove);
 expect(saving).not.toBe(rest);expect(removing).not.toBe(rest);expect(removing).not.toBe(saving);
});

test('The trash dialog shows what each button does',async({page})=>{
 const title='Leaving '+tag(),{note}=await writer(page,{op:'new',title});
 await open(page);await page.evaluate(id=>noteGuard.openNote(id),note.id);
 await page.locator('#notes .writer-actions').getByRole('button',{name:'Move to Trash'}).click();
 const dialog=page.locator('#paper'),foot=dialog.locator('footer');
 const shape=name=>foot.getByRole('button',{name,exact:true}).locator('svg').innerHTML();
 const [cancel,forever,trash]=[await shape('Cancel'),await shape('Delete forever'),await shape('Move to Trash')];
 expect(new Set([cancel,forever,trash]).size).toBe(3);
 expect(cancel).toContain('m6 6 12 12');expect(trash).toContain('M4 7h16');
 // The one that cannot be undone does not look like a second trash can.
 expect(forever).not.toContain('M4 7h16');
 await expect(dialog.getByRole('button',{name:'Cancel'})).toHaveCount(1);
 await page.mouse.move(5,300);
 for(const name of ['Cancel','Delete forever','Move to Trash']){const b=foot.getByRole('button',{name,exact:true});await settle(b);expect(await fill(b),name).toBe(CLEAR)}
 await page.screenshot({path:'artifacts/writer-trash-dialog.png'});
 await foot.getByRole('button',{name:'Move to Trash'}).click();
 const row=page.locator('#wrows .trashline',{hasText:title});
 await expect(row).toBeVisible();
 // Leaving the Trash for good has its own icon there too.
 expect(await row.getByRole('button',{name:'Delete forever'}).locator('svg').innerHTML()).toBe(forever);
 await row.getByRole('button',{name:'Delete forever'}).click();
 await dialog.locator('footer').getByRole('button',{name:'Delete forever'}).click();
 await expect(row).toHaveCount(0);
});

test('The file viewer and the version history use icons too',async({page})=>{
 const id=tag();let {note,meta}=await writer(page,{op:'new',title:'Versions '+id});
 for(let i=1;i<8;i++)({note,meta}=await writer(page,{op:'save',id:note.id,rev:note.rev,title:note.title,body:'Text '+i,meta,checkpoint:true}));
 await open(page);await page.evaluate(id=>noteGuard.openNote(id),note.id);
 await page.locator('#whistoryButton').click();
 const side=page.locator('#wside');
 await side.getByRole('checkbox',{name:'Select all versions'}).check();
 await expect(side.getByRole('button',{name:/^Delete selected · \d/})).toBeEnabled();
 await expect(side.getByRole('button',{name:/^Show \d+ older versions?/})).toBeVisible();
 await side.getByRole('button',{name:/^Version \d/}).first().click();
 await expect(side.getByRole('button',{name:'Restore this version'})).toBeVisible();
 const wordy=scope=>scope.locator('button').evaluateAll(all=>all.filter(b=>b.checkVisibility()&&/\p{L}/u.test(b.innerText)&&!b.querySelector('strong')).map(b=>b.innerText));
 expect(await wordy(side)).toEqual([]);
 await page.screenshot({path:'artifacts/writer-icons-versions.png'});
 await nav(page,'World & Files');
 const png=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=320;c.height=200;const g=c.getContext('2d');g.fillStyle='#8a6fd0';g.fillRect(0,0,320,200);return c.toDataURL('image/png').split(',')[1]});
 await page.locator('#book').getByRole('button',{name:'Import files'}).click();
 await page.locator('#wimport').setInputFiles({name:'Map '+id+'.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
 await page.locator('#paper footer').getByRole('button').last().click();
 await page.locator('#wrows .line',{hasText:'Map '+id}).click();
 const zoom=page.locator('#wfileActions output');
 await expect(zoom).toHaveText('100%');
 for(const name of ['Favorite','Tags','Zoom out','Rotate left','Rotate right','Fit image','Full screen','Bookmark image view'])await expect(page.getByRole('button',{name,exact:true}),name).toBeVisible();
 await expect(page.getByRole('link',{name:'Download original'})).toHaveText('');
 expect(await wordy(page.locator('#wfileActions'))).toEqual([]);
 const look=b=>b.evaluate(el=>{const s=getComputedStyle(el);return [s.backgroundColor,s.borderTopColor,s.borderTopWidth,s.color].join('|')});
 expect(await look(page.getByRole('link',{name:'Download original'}))).toBe(await look(page.getByRole('button',{name:'Tags'})));
 await page.getByRole('button',{name:'Zoom in'}).click();await expect(zoom).toHaveText('120%');
 const favorite=page.getByRole('button',{name:'Favorite'});
 await expect(favorite).toHaveAttribute('aria-pressed','false');
 await favorite.click();await expect(favorite).toHaveAttribute('aria-pressed','true');
 await expect(zoom).toHaveText('100%');
 await page.screenshot({path:'artifacts/writer-icons-viewer.png'});
});
