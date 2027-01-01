import {test,expect} from '@playwright/test';
import {unfold} from './unfold.js';
import {contrasts} from './contrast.js';
import {press} from './bars.js';

// The Culture Corn card in Settings, with /api/culture and the two key routes answered by the test.
// The keys are made up; the page must never receive a key back.
const culture=keys=>({works:[],queue:[],today:'2026-12-26',choices:{},keys});

async function serve(page,keys={omdb:false,comicvine:false},{post=()=>({status:200,json:{saved:true}}),remove=()=>({status:200,json:{cleared:true}})}={}){
 const calls=[];
 await page.route('**/api/culture',route=>route.fulfill({json:culture(keys)}));
 await page.route('**/api/credentials/omdb',route=>{
  const call={service:'omdb',method:route.request().method(),body:route.request().postDataJSON()};calls.push(call);
  return route.fulfill(call.method==='DELETE'?remove(call):post(call));
 });
 await page.route('**/api/credentials/comicvine',route=>{
  const call={service:'comicvine',method:route.request().method(),body:route.request().postDataJSON()};calls.push(call);
  return route.fulfill(call.method==='DELETE'?remove(call):post(call));
 });
 return calls;
}

async function cultureCard(page){
 await page.goto('/');
 await press(page.locator('#vi-settings'));
 await unfold(page);
 await page.getByRole('tab',{name:'Workplace and data'}).click();
 return page.locator('.culture-card');
}

test('The Culture Corn card follows Games in Workplace and data, and starts closed',async({page})=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await serve(page);
 await page.goto('/');
 await press(page.locator('#vi-settings'));
 await page.getByRole('tab',{name:'Workplace and data'}).click();
 const names=(await page.getByRole('tabpanel').locator('details.settings-fold > summary').allTextContents()).map(s=>s.trim());
 expect(names.indexOf('Culture Corn'),names.join(' | ')).toBe(names.indexOf('Games')+1);
 const fold=page.getByRole('tabpanel').locator('details.settings-fold',{has:page.locator('.culture-card')});
 expect(await fold.evaluate(d=>d.open)).toBe(false);
 expect(errors).toEqual([]);
});

test('The card says which keys are saved, without showing them',async({page})=>{
 await serve(page,{omdb:true,comicvine:false});
 const card=await cultureCard(page);
 await expect(card.getByRole('status')).toHaveText('OMDb key saved. No Comic Vine key.');
 await expect(card.getByLabel('OMDb key',{exact:true})).toHaveValue('');
 await expect(card.getByLabel('Comic Vine key')).toHaveValue('');
 await expect(card.getByLabel('OMDb key',{exact:true})).toHaveAttribute('type','password');
 await expect(card.getByLabel('OMDb key',{exact:true})).toHaveAttribute('autocomplete','off');
 await expect(card.getByLabel('OMDb key',{exact:true})).toHaveAttribute('placeholder','Optional');
 expect((await contrasts(page,'.culture-card label,.culture-card p')).filter(x=>x.ratio<4.5)).toEqual([]);
});

test('Save keys sends only the key typed, empties its field and says Saved.',async({page})=>{
 const calls=await serve(page);
 const card=await cultureCard(page);
 await card.getByLabel('OMDb key',{exact:true}).fill('dummy0Key1');
 await card.getByRole('button',{name:'Save keys'}).click();
 await expect(card.getByRole('status')).toHaveText('Saved.');
 expect(calls).toEqual([{service:'omdb',method:'POST',body:{secret:'dummy0Key1'}}]);
 await expect(card.getByLabel('OMDb key',{exact:true})).toHaveValue('');
});

test('Save keys with both fields empty sends nothing',async({page})=>{
 const calls=await serve(page);
 const card=await cultureCard(page);
 await card.getByRole('button',{name:'Save keys'}).click();
 await expect(card.getByRole('status')).toHaveText('Enter a key first.');
 expect(calls).toEqual([]);
});

test('Remove keys asks first, then sends one DELETE per key',async({page})=>{
 const calls=await serve(page,{omdb:true,comicvine:true});
 const card=await cultureCard(page);
 await card.getByRole('button',{name:'Remove keys'}).click();
 const dialog=page.locator('#confirm-dialog');
 await expect(dialog).toBeVisible();
 await expect(page.locator('#confirm-title')).toHaveText('Remove keys?');
 await page.locator('#confirm-cancel').click();
 expect(calls).toEqual([]);
 await card.getByRole('button',{name:'Remove keys'}).click();
 await page.locator('#confirm-accept').click();
 await expect(card.getByRole('status')).toHaveText('Keys removed.');
 expect(calls.map(c=>[c.service,c.method]).sort()).toEqual([['comicvine','DELETE'],['omdb','DELETE']]);
});

test('A refused key shows the server message and keeps what was typed',async({page})=>{
 await serve(page,{omdb:false,comicvine:false},{post:()=>({status:400,json:{error:{code:'key_format',message:'Check the OMDb key.'}}})});
 const card=await cultureCard(page);
 await card.getByLabel('OMDb key',{exact:true}).fill('abc12');
 await card.getByRole('button',{name:'Save keys'}).click();
 await expect(card.getByRole('status')).toHaveText('Check the OMDb key.');
 await expect(card.getByLabel('OMDb key',{exact:true})).toHaveValue('abc12');
});

test('Export to CSV links to the export of the collection',async({page})=>{
 await serve(page);
 const card=await cultureCard(page);
 await expect(card.getByRole('link',{name:'Export to CSV'})).toHaveAttribute('href','/api/culture/export.csv');
});
