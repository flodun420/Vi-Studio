import {test,expect} from '@playwright/test';
import {unfold} from './unfold.js';
const post=(page,url,body)=>page.evaluate(async([url,body])=>{
 const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});return {status:r.status,...await r.json()};
},[url,body]);
const off={vi_core:{enabled:false,sources:[],cloud:['planner']},vi_local_model:''};
async function settings(page){
 await page.locator('#vi-settings').click();
 await page.getByRole('tab',{name:'Vi Core'}).click();await unfold(page);
 const main=page.getByLabel('Let Vi read Studio data');
 await expect(main).toBeEnabled();return main;
}
test.beforeEach(async({page})=>{await page.goto('/');await expect(page.locator('#vi-pocket')).toBeVisible();await post(page,'/api/settings',off)});
test.afterEach(async({page})=>{await page.unrouteAll();await post(page,'/api/settings',off)});

test('Vi Core reading is off by default, then source by source',async({page})=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 let main=await settings(page);
 await expect(main).not.toBeChecked();
 await expect(page.locator('.core-sources').getByLabel('LouLou Tracker',{exact:true})).toBeDisabled();
 await main.check();
 await expect(page.locator('.core-sources').getByLabel('LouLou Tracker',{exact:true})).toBeChecked();
 await page.getByRole('button',{name:'Preview LouLou Tracker'}).click();
 await expect(page.locator('.core-preview')).toContainText('LouLou: Today:');
 await page.screenshot({path:'artifacts/vi-core-reading.png'});
 await page.locator('.core-sources').getByLabel('Game Master',{exact:true}).uncheck();
 await expect(page.getByRole('button',{name:'Preview Game Master'})).toBeDisabled();
 await expect(page.locator('.core-preview')).toBeHidden();
 await page.reload();main=await settings(page);
 await expect(main).toBeChecked();
 await expect(page.locator('.core-sources').getByLabel('Game Master',{exact:true})).not.toBeChecked();
 await expect(page.locator('.core-sources').getByLabel('Writer',{exact:true})).toBeChecked();
 await page.setViewportSize({width:390,height:844});
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 expect(errors).toEqual([]);
});

test('Widget shows what Vi read and marks the conversation as personal',async({page})=>{
 const sent=[];
 await page.route('**/api/models',route=>route.fulfill({json:{models:[{id:'local-test',name:'Local test'}]}}));
 await page.route('**/api/widget/stream',route=>{
  sent.push(route.request().postDataJSON());
  const rows=[...(sent.length===1?[{type:'action',action:'vi_core.read',status:'LouLou'}]:[]),{type:'delta',text:'Reply '+sent.length},{type:'done',status:'complete',model:'auto-test'}];
  return route.fulfill({contentType:'text/event-stream',body:rows.map(x=>'data: '+JSON.stringify(x)+'\n\n').join('')});
 });
 await page.reload();await expect(page.locator('#vi-pocket')).toBeVisible();
 await page.evaluate(()=>window.viCore.run('/ask'));
 const panel=page.locator('#ask-vi-panel'),box=panel.locator('textarea[aria-label="Message Vi"]');
 const model=panel.locator('select').first();
 if(!await model.locator('option[value="local-test"]').count())await model.evaluate(s=>s.add(new window.Option('Local test','local-test')));
 await model.selectOption('local-test');
 await box.fill('Did LouLou go out?');await box.press('Enter');
 await expect(panel.locator('.vi-read-note')).toHaveText('Vi read LouLou');
 await box.fill('Thanks');await box.press('Enter');
 await expect(panel).toContainText('Reply 2');
 expect(sent.map(x=>x.personal)).toEqual([false,true]);
 expect(sent[1].history.map(x=>x.read)).toEqual(['','LouLou']);
 expect(sent[1].history[1].model).toBe('auto-test');
 await expect(panel.locator('.vi-read-note')).toHaveCount(1);
});

test('Auto and Local models are two separate choices',async({page})=>{
 const saved=[];
 await page.route('**/api/models',route=>route.fulfill({json:{models:[{id:'cloud-test',name:'Cloud test'},{id:'local-test',name:'Local test'}]}}));
 await page.route('**/api/core/models',route=>route.fulfill({json:{local:['local-test']}}));
 // The real server proves locality against Ollama, so only the request is checked here.
 await page.route('**/api/settings',async route=>{
  if(route.request().method()==='GET')return route.continue();
  const body=route.request().postDataJSON();saved.push(body);
  return route.fulfill({json:{vi_local_model:body.vi_local_model??'',selected_model:body.selected_model??''}});
 });
 await page.reload();await expect(page.locator('#vi-pocket')).toBeVisible();
 await page.evaluate(()=>window.viCore.run('/go assistant'));
 await expect(page.locator('#assistant-model option[value="local-test"]')).toBeAttached();
 await settings(page);
 const auto=page.locator('[data-core-auto]'),local=page.locator('[data-core-local]');
 await expect(page.getByRole('combobox',{name:/^Local model/})).toHaveCount(1);
 await expect(local).toBeEnabled();
 await expect(local.locator('option')).toHaveText(['Not set','Local test']);
 await expect(auto.locator('option')).toHaveText(['Cloud test','Local test']);
 saved.length=0;
 await local.selectOption('local-test');
 await expect(page.locator('.core-models .core-model')).toContainText('Application control: off');
 await auto.selectOption('cloud-test');
 await expect.poll(()=>saved).toEqual([{vi_local_model:'local-test'},{selected_model:'cloud-test',vi_auto_model:'cloud-test'}]);
 await page.screenshot({path:'artifacts/vi-core-models.png'});
 await page.setViewportSize({width:390,height:844});
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});

test('Each source has its own cloud permission, tasks only at first',async({page})=>{
 const main=await settings(page);await main.check();
 const cloud=name=>page.getByRole('checkbox',{name:'Cloud models may read '+name});
 await expect(cloud('Planner and tasks')).toBeChecked();
 await expect(cloud('LouLou Tracker')).not.toBeChecked();
 await cloud('Weather').check();
 await expect.poll(()=>page.evaluate(async()=>(await (await fetch('/api/settings')).json()).vi_core.cloud)).toEqual(['planner','weather']);
 await page.screenshot({path:'artifacts/vi-core-cloud.png'});
 await cloud('Weather').uncheck();
 await page.setViewportSize({width:390,height:844});
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});
