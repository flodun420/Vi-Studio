import {test,expect} from '@playwright/test';
import {unfold} from './unfold.js';
/* global HTMLMediaElement, addEventListener, DOMException */
const post=(page,body)=>page.evaluate(async body=>{const r=await fetch('/api/settings',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});if(!r.ok)throw Error('Settings save failed: '+r.status)},body);
const defaults={hidden_models:[],session_start:{briefing:false},selected_model:''};
const models=[{id:'alpha',name:'Alpha'},{id:'beta',name:'Beta'},{id:'gamma',name:'Gamma'}];

// Open WebUI, Kokoro and Vi Ear are not real here: record what the page asks of them.
async function fake(page){
 const asked={ear:[],speech:0};
 await page.route('**/api/settings',async route=>{
  if(route.request().method()!=='GET')return route.fallback();
  const response=await route.fetch(),body=await response.json();
  return route.fulfill({response,json:{...body,openwebui_credential_saved:true,encrypted_vault:{unlocked:true,exists:true}}});
 });
 await page.route('**/api/chat/access',route=>route.fulfill({json:{locked:false,vault_exists:true,vault_locked:false,openwebui_credential_saved:true}}));
 await page.route('**/api/models',route=>route.fulfill({json:{models}}));
 await page.route('**/api/game-master',route=>{
  const data=route.request().postDataJSON();
  return route.fulfill({json:data.op==='models'?{models:models.map(m=>m.id),playersVersion:2}:{}});
 });
 await page.route(/\/api\/ear(\?.*)?$/,route=>{
  if(route.request().method()==='POST')asked.ear.push(route.request().postDataJSON().action);
  return route.fulfill({json:{state:'off',message:'',unknown_words:[],actions:[],sequence:0,version:1}});
 });
 await page.route('**/api/voice/voices',route=>route.fulfill({json:{voices:['af_heart']}}));
 await page.route('**/api/voice/speech',route=>{asked.speech++;return route.fulfill({status:200,contentType:'audio/mpeg',path:'tests-frontend/fixtures/music-silence.mp3'})});
 return asked;
}
const open=async(page,tab)=>{await page.locator('#vi-settings').click();await page.getByRole('tab',{name:tab}).click();await unfold(page)};
const values=select=>select.locator('option').evaluateAll(all=>all.map(o=>o.value).filter(Boolean));

test.beforeEach(async({page})=>{await page.goto('/');await expect(page.locator('#vi-pocket')).toBeVisible();await post(page,defaults)});
test.afterEach(async({page})=>{await page.unrouteAll({behavior:'ignoreErrors'});await post(page,defaults)});

test('Unchecked models are left out of the Assistant',async({page})=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await fake(page);await post(page,{selected_model:'beta'});await page.reload();
 await open(page,'Assistant');
 const list=page.getByRole('group',{name:'Models shown'});
 await expect(list.getByLabel('Beta')).toBeChecked();
 await list.getByLabel('Beta').uncheck();
 await expect.poll(()=>page.evaluate(async()=>(await (await fetch('/api/settings')).json()).hidden_models)).toEqual(['beta']);
 await page.screenshot({path:'artifacts/settings-models-shown.png'});
 await page.locator('[data-route=assistant]').click();
 await expect.poll(()=>values(page.locator('#assistant-model'))).toEqual(['alpha','gamma']);
 await expect(page.locator('#assistant-model')).toHaveValue('alpha');
 await page.reload();await page.locator('[data-route=assistant]').click();
 await expect.poll(()=>values(page.locator('#assistant-model'))).toEqual(['alpha','gamma']);
 await open(page,'Assistant');
 await expect(list.getByLabel('Beta')).not.toBeChecked();
 await list.getByLabel('Beta').check();
 await page.locator('[data-route=assistant]').click();
 await expect.poll(()=>values(page.locator('#assistant-model'))).toEqual(['alpha','beta','gamma']);
 expect(errors).toEqual([]);
});

test('A hidden selection gives way to a shown model when the list loads late',async({page})=>{
 await fake(page);await post(page,{selected_model:'beta',hidden_models:['beta']});
 // Open WebUI answers after the settings are read.
 await page.route('**/api/models',async route=>{await new Promise(done=>setTimeout(done,1500));return route.fulfill({json:{models}})});
 await page.reload();await page.locator('[data-route=assistant]').click();
 await expect.poll(()=>values(page.locator('#assistant-model'))).toEqual(['alpha','gamma']);
 await expect(page.locator('#assistant-model')).toHaveValue('alpha');
});

test('Unchecked models are left out of the Game Master',async({page})=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 page.on('dialog',d=>d.accept());
 await fake(page);await post(page,{hidden_models:['beta']});await page.reload();
 await expect(page.locator('#vi-pocket')).toBeVisible();
 await page.evaluate(()=>window.viPerform('game',{op:'new-game',id:'starwars',stock:true}));
 const gm=page.locator('#gm-root');
 await gm.getByRole('button',{name:'Choose era'}).first().click();
 await gm.getByRole('button',{name:'Play as player'}).click();
 await gm.getByRole('button',{name:/Create character/}).click();
 await gm.getByRole('textbox',{name:/name/i}).first().fill('Tester');
 await gm.locator('[data-act=begin]').click();await gm.locator('[data-act=start-play]').click();
 const select=gm.locator('select[data-gm-model]').first();
 // Auto offers one model per provider; the Local provider lists them all.
 await gm.locator('select[data-provider]').selectOption('ollama');
 await expect.poll(()=>values(select)).toContain('gamma');
 expect(await values(select)).toEqual(['alpha','gamma']);
 // Checking it again is seen without reloading the page.
 await open(page,'Assistant');
 await page.getByRole('group',{name:'Models shown'}).getByLabel('Beta').check();
 await page.locator('[data-route=game-master]').click();
 await expect.poll(()=>values(select)).toEqual(['alpha','beta','gamma']);
 expect(errors).toEqual([]);
});

test('The briefing choice is off by default and is kept',async({page})=>{
 await fake(page);await page.reload();
 await open(page,'Vi Core');
 const briefing=page.getByLabel('Read the Daily Briefing aloud');
 await expect(page.getByLabel('Turn Vi Ear on')).toHaveCount(0);
 await expect(briefing).not.toBeChecked();
 await briefing.check();
 await expect(briefing).toBeEnabled();
 await page.screenshot({path:'artifacts/settings-session-start.png'});
 await page.reload();await open(page,'Vi Core');
 await expect(briefing).toBeChecked();
});

test('A new session reads the briefing once and leaves Vi Ear alone',async({page})=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 const asked=await fake(page);await post(page,{session_start:{briefing:true}});
 await page.evaluate(()=>sessionStorage.clear());await page.reload();
 await expect.poll(()=>asked.speech).toBe(1);
 await page.reload();await expect(page.locator('#vi-pocket')).toBeVisible();
 await page.waitForTimeout(2000);
 expect(asked.ear).toEqual([]);
 expect(asked.speech).toBe(1);
 expect(errors).toEqual([]);
});

test('A session with the briefing off stays silent',async({page})=>{
 const asked=await fake(page);
 await page.evaluate(()=>sessionStorage.clear());await page.reload();
 await expect(page.locator('#vi-pocket')).toBeVisible();
 await page.waitForTimeout(2000);
 expect(asked.ear).toEqual([]);
 expect(asked.speech).toBe(0);
});

test('A reload tries the briefing again when the settings could not be read',async({page})=>{
 const asked=await fake(page);await post(page,{session_start:{briefing:true}});
 let down=true;
 await page.route('**/api/settings',route=>down&&route.request().method()==='GET'?route.fulfill({status:503,json:{error:'Unavailable'}}):route.fallback());
 await page.evaluate(()=>sessionStorage.clear());await page.reload();
 await expect(page.locator('#vi-pocket')).toBeVisible();
 await page.waitForTimeout(1500);
 expect(asked.speech).toBe(0);
 down=false;await page.reload();
 await expect.poll(()=>asked.speech).toBe(1);
});

test('A browser that blocks sound reads the briefing at the first click',async({page})=>{
 const asked=await fake(page);await post(page,{session_start:{briefing:true}});
 // Like Brave before any click: playing is refused until the user interacts with the page.
 await page.addInitScript(()=>{
  let touched=false;const play=HTMLMediaElement.prototype.play;
  addEventListener('pointerdown',()=>touched=true,true);
  HTMLMediaElement.prototype.play=function(){return touched?play.call(this):Promise.reject(new DOMException('blocked','NotAllowedError'))};
 });
 await page.evaluate(()=>sessionStorage.clear());await page.reload();
 await expect(page.locator('#toast')).toContainText('Click anywhere to hear the Daily Briefing.');
 expect(asked.speech).toBe(1);
 await page.mouse.click(5,5);
 await expect.poll(()=>asked.speech).toBe(2);
});

test('The Vi widget lists the models ticked in Settings, Claude included',async({page})=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await fake(page);
 const haiku={id:'claude-haiku-5-5',name:'Claude Haiku 5.5 · Claude API'};
 await page.route('**/api/models',route=>route.fulfill({json:{models:[...models,haiku]}}));
 await post(page,{selected_model:'alpha',hidden_models:['beta']});await page.reload();
 await page.locator('#vi-pocket [aria-label="Vi"]').click();
 const widget=page.getByRole('combobox',{name:'Assistant model'});
 await expect.poll(()=>values(widget)).toEqual(['alpha','gamma',haiku.id]);
 await open(page,'Assistant');
 const list=page.getByRole('group',{name:'Models shown'});
 await expect(list.getByLabel(haiku.name)).toBeChecked();
 await page.screenshot({path:'artifacts/claude-models-shown.png'});
 // The open widget follows at once.
 await list.getByLabel('Gamma').uncheck();
 await expect.poll(()=>values(widget)).toEqual(['alpha',haiku.id]);
 await page.locator('[data-route=assistant]').click();
 await expect.poll(()=>values(page.locator('#assistant-model'))).toEqual(['alpha',haiku.id]);
 await page.screenshot({path:'artifacts/claude-assistant.png'});
 expect(errors).toEqual([]);
});

// The settings answer after the list of models: once released, 1.5 s later.
async function lateSettings(page){
 let release;const held=new Promise(done=>{release=()=>setTimeout(done,1500)});
 await page.route('**/api/settings',async route=>{if(route.request().method()==='GET')await held;return route.fallback()});
 return release;
}

test('The Vi widget drops the hidden models when the settings arrive late',async({page})=>{
 await fake(page);await post(page,{selected_model:'alpha',hidden_models:['beta']});
 const release=await lateSettings(page);await page.reload();
 await page.locator('#vi-pocket [aria-label="Vi"]').click();
 const widget=page.getByRole('combobox',{name:'Assistant model'});
 await expect.poll(()=>values(widget)).toContain('gamma');
 release();
 await expect.poll(()=>values(widget)).toEqual(['alpha','gamma']);
});

test('The Game Master list drops the hidden models when the settings arrive late',async({page})=>{
 page.on('dialog',d=>d.accept());
 await fake(page);await post(page,{hidden_models:['beta']});
 const release=await lateSettings(page);await page.reload();
 await expect(page.locator('#vi-pocket')).toBeVisible();
 await page.evaluate(()=>window.viPerform('game',{op:'new-game',id:'starwars',stock:true}));
 const gm=page.locator('#gm-root');
 await gm.getByRole('button',{name:'Choose era'}).first().click();
 await gm.getByRole('button',{name:'Play as player'}).click();
 await gm.getByRole('button',{name:/Create character/}).click();
 await gm.getByRole('textbox',{name:/name/i}).first().fill('Tester');
 await gm.locator('[data-act=begin]').click();await gm.locator('[data-act=start-play]').click();
 const select=gm.locator('select[data-gm-model]').first();
 await gm.locator('select[data-provider]').selectOption('ollama');
 await expect.poll(()=>values(select)).toContain('gamma');
 release();
 await expect.poll(()=>values(select)).toEqual(['alpha','gamma']);
});
