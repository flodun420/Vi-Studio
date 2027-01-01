import {test,expect} from '@playwright/test';
import {go,pinBars} from './bars.js';

test.beforeEach(({page})=>pinBars(page));
/* global api */
test('Global search opens and preserves text cutting',async({page})=>{
 await page.goto('/');
 await page.getByRole('button',{name:'Search',exact:true}).click();
 const d=page.getByRole('dialog',{name:'Global search'});
 await expect(d).toBeVisible();
 await d.getByRole('searchbox').fill('Orchard');
 await expect(d.getByRole('status')).toContainText('results');
 await page.keyboard.press('Escape');
 await page.locator('#dashboard-message').fill('Cut this');
 await page.locator('#dashboard-message').selectText();
 await page.keyboard.press('Control+x');
 await expect(page.locator('#dashboard-message')).toHaveValue('');
 await expect(d).not.toBeVisible();
 await page.locator('#dashboard-message').blur();
 await page.keyboard.press('Control+x');
 await expect(d).toBeVisible();
});

test('A task or event result opens that very item in the Planner',async({page})=>{
 test.skip(!!process.env.VI_STUDIO_URL,'Requires isolated test database.');
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await expect(page.locator('#vi-pocket')).toBeVisible();
 const stamp=Date.now();
 await page.evaluate(async stamp=>{
  await api('/api/planner',{method:'POST',body:JSON.stringify({op:'save',kind:'task',title:'Épée task '+stamp})});
  await api('/api/planner',{method:'POST',body:JSON.stringify({op:'save',kind:'event',title:'Épée event '+stamp,start:'2031-03-04T09:00',end:'2031-03-04T10:00'})});
 },stamp);
 const search=page.getByRole('dialog',{name:'Global search'}),planner=page.getByRole('dialog',{name:'Planner & Tasks'});
 for(const [kind,heading] of [['task','Edit task'],['event','Edit event']]){
  await page.getByRole('button',{name:'Search',exact:true}).click();
  await search.getByRole('searchbox').fill('epee '+kind+' '+stamp);
  await search.getByRole('button',{name:'Épée '+kind+' '+stamp}).click();
  await expect(planner.getByRole('heading',{name:heading})).toBeVisible();
  await expect(planner.getByLabel('Title',{exact:true})).toHaveValue('Épée '+kind+' '+stamp);
  await planner.getByRole('button',{name:'Close Planner'}).click();
  await expect(planner).toHaveCount(0);
 }
 expect(errors).toEqual([]);
});

for(const from of ['Dashboard','Writer','another document'])test('A Writer or Quick Note result opens that very file from the '+from,async({page})=>{
 test.skip(!!process.env.VI_STUDIO_URL,'Requires isolated test database.');
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await expect(page.locator('#vi-pocket')).toBeVisible();
 const stamp=Date.now();
 await page.evaluate(async stamp=>{
  const call=data=>api('/api/writer',{method:'POST',body:JSON.stringify(data)});
  const save=async(created,title)=>call({op:'save',id:created.note.id,rev:created.note.rev,title,body:'corps',meta:created.meta});
  const node=(await call({op:'project',name:'Saga '+stamp,format:'Novel'})).node;
  await save(await call({op:'new',node,meta:{type:'Text'}}),'Épée chapitre '+stamp);
  await save(await call({op:'new'}),'Épée note '+stamp);
  await save(await call({op:'new'}),'Autre '+stamp);
 },stamp);
 const search=page.getByRole('dialog',{name:'Global search'});
 const open=async name=>{
  await page.getByRole('button',{name:'Search',exact:true}).click();
  await search.getByRole('searchbox').fill(name);
  await search.getByRole('button',{name}).click();
  await expect(page.locator('#wt')).toHaveValue(name);
 };
 for(const name of ['Épée chapitre '+stamp,'Épée note '+stamp]){
  await page.goto('/');await expect(page.locator('#vi-pocket')).toBeVisible();
  if(from!=='Dashboard'){await go(page,'writer');await expect(page.locator('#book')).not.toHaveText('Opening Writer…')}
  if(from==='another document')await open('Autre '+stamp);
  await open(name);
 }
 expect(errors).toEqual([]);
});
