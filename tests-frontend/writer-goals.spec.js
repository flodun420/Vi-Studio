import {test,expect} from '@playwright/test';

const writer=(page,data)=>page.evaluate(async data=>{
 const r=await fetch('/api/writer',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
 const json=await r.json();if(!r.ok)throw Error(json.error?.message||r.status);return json;
},data);
const tag=()=>Math.random().toString(36).slice(2,8);
const reload=async page=>{await page.reload();await expect(page.locator('#vi-pocket')).toBeVisible();await page.locator('.nav-item[data-route=writer]').click()};
const openScene=async(page,kind,title)=>{
 const book=(await writer(page,{op:'project',guided:true,name:kind+' '+tag(),kind,group:'Chapters',starter:true,collection:'',universe:''})).node;
 const {note}=await writer(page,{op:'new',node:book,title,meta:{type:'Scene'}});
 await reload(page);
 await page.locator('#writer-navigation [data-wact=projects]').click();
 const {nodes}=await writer(page,{op:'catalog'});
 await page.locator('#wrows [data-wact=folder]',{hasText:nodes.find(n=>n.id===book).name}).click();
 await page.locator('#wrows [data-wact=edit]',{hasText:title}).click();
 await expect(page.locator('#wb')).toBeVisible();
 return note.id;
};
const labels=page=>page.locator('#wside label').allTextContents().then(all=>all.map(t=>t.trim()));

test.beforeEach(async({page})=>{await page.goto('/');await expect(page.locator('#vi-pocket')).toBeVisible()});

test('A novel scene asks for point of view, date and goal, and keeps them',async({page})=>{
 const id=await openScene(page,'Novel','Quay');
 expect(await labels(page)).toEqual(['Characters present','Point of view','Date and time','Scene goal','Word goal']);
 await page.getByRole('textbox',{name:'Point of view'}).fill('Mara');
 await expect.poll(async()=>(await writer(page,{op:'get',id})).meta['Point of view']).toBe('Mara');
});

test('A play scene keeps its stage directions',async({page})=>{
 await openScene(page,'Play','Balcony');
 expect(await labels(page)).toEqual(['Characters present','Stage directions','Visual & directing notes','Word goal']);
});

test('The daily goal is off until chosen, then counts words added today',async({page})=>{
 const title='Daily '+tag();
 await writer(page,{op:'new',title});
 await reload(page);
 await page.locator('#writer-navigation [data-wact=notes]').click();
 await page.locator('#wrows [data-wact=edit]',{hasText:title}).click();
 await page.locator('#wb').fill('one two');
 await expect(page.locator('#wc')).toContainText('2 words');
 await expect(page.locator('#wc')).not.toContainText('today');
 await page.locator('#wtools').click();await page.getByRole('button',{name:'Daily word goal'}).click();
 await page.getByLabel('Words per day').fill('500');
 await page.locator('#notes dialog button[type=submit]').click();
 await expect(page.locator('#wc')).toContainText('0 / 500 today');
 await page.locator('#wb').fill('one two three four five');
 await expect(page.locator('#wc')).toContainText('3 / 500 today');
 await page.locator('#wb').fill('one');
 await expect(page.locator('#wc')).toContainText('0 / 500 today');
 await page.locator('#wtools').click();await page.getByRole('button',{name:'Daily word goal'}).click();
 await page.getByLabel('Words per day').fill('');
 await page.locator('#notes dialog button[type=submit]').click();
 await expect(page.locator('#wc')).not.toContainText('today');
});
