import {test,expect} from '@playwright/test';
import {openHome} from './dashboard-settings.js';
/* global Buffer, state */

// The Dashboard message bar finishes each action where it started. Only Send and Voice chat open the Assistant.
const form=page=>page.locator('#dashboard-compose'),field=page=>page.locator('#dashboard-message');
const tool=(page,name)=>form(page).getByRole('button',{name,exact:true});
// Attach and Emoji are one step inside `Add`.
const addEntry=async(page,name)=>{await tool(page,'Add').click();await page.getByRole('menuitem',{name,exact:true}).click()};
const stayed=async page=>{await expect(page.locator('.daily-dashboard')).toBeVisible();await expect(page.locator('#assistant-layout')).toHaveCount(0)};
const micTracks=page=>page.evaluate(()=>globalThis.testMic.map(t=>t.readyState));

test.beforeEach(async({page})=>{
 await page.route('**/api/models',r=>r.fulfill({json:{models:[{id:'local-test',name:'Local test'}]}}));
 await page.route('**/api/settings',async r=>{
  const response=await r.fetch();await r.fulfill({response,json:{...await response.json(),selected_model:'local-test'}});
 });
 await page.route('**/api/chat/access',r=>r.fulfill({json:{ready:true}}));
 await page.route('**/api/voice/transcribe',r=>r.fulfill({json:{text:'Bonjour from the microphone'}}));
 await page.route('**/api/chat/stream',r=>r.fulfill({contentType:'text/event-stream',body:'data: '+JSON.stringify({type:'delta',text:'Sure.'})+'\n\n'}));
 // A generated tone stands in for the microphone.
 await page.addInitScript(()=>{globalThis.testMic=[];navigator.mediaDevices.getUserMedia=async()=>{
  const context=new AudioContext();await context.resume();
  const out=context.createMediaStreamDestination(),tone=context.createOscillator();
  tone.connect(out);tone.start();globalThis.testMic.push(...out.stream.getTracks());return out.stream;
 }});
 await openHome(page);await expect(form(page)).toBeVisible();
 await expect.poll(()=>page.evaluate(()=>state.models.length&&state.model)).toBe('local-test');
});
// The tests share one database: leave no made-up model behind.
const forget=async page=>{const r=await page.request.post('/api/settings',{data:{selected_model:''},headers:{Origin:new URL(page.url()).origin}});expect(r.ok()).toBe(true)};
test.afterEach(async({page})=>{await page.unrouteAll({behavior:'ignoreErrors'});await forget(page)});

test('Emoji are picked on the Dashboard, then sent',async({page})=>{
 await field(page).fill('Hello ');
 await addEntry(page,'Emoji');
 await stayed(page);
 const picker=page.locator('#emoji-picker');
 await expect(picker).toBeVisible();
 await page.screenshot({path:'artifacts/dashboard-emoji.png'});
 await picker.getByRole('button',{name:'😎',exact:true}).click();
 await expect(picker).toBeHidden();
 await expect(field(page)).toHaveValue('Hello 😎');
 await expect(field(page)).toBeFocused();
 await stayed(page);
 const sent=page.waitForRequest('**/api/chat/stream');
 await tool(page,'Send').click();
 expect((await sent).postDataJSON().message).toBe('Hello 😎');
 await expect(page.locator('#assistant-layout')).toBeVisible();
});

test('A voice message is recorded on the Dashboard, then sent',async({page})=>{
 const places=()=>page.evaluate(()=>[...document.querySelectorAll('.daily-widget,.daily-center')].map(n=>{const b=n.getBoundingClientRect();return [b.x,b.y,b.width,b.height].map(Math.round)}));
 await expect(page.locator('[data-widget=loulou]')).toHaveAttribute('data-state','ready');
 await page.waitForTimeout(500);
 const before=await places();
 await tool(page,'Record a voice message').click();
 await expect(page.locator('#voice-stop')).toBeVisible();
 await expect.poll(()=>page.evaluate(()=>state.voiceMode)).toBe('recording');
 await stayed(page);
 await page.waitForTimeout(500);
 await page.screenshot({path:'artifacts/dashboard-recording.png'});
 // The recorder takes the place of the message bar, whole and clear of the dock.
 await expect(form(page)).toBeHidden();
 await expect(page.locator('#voice-transcript')).toBeHidden();
 const [panel,dock]=await Promise.all(['#voice-panel','#vi-dock'].map(s=>page.locator(s).boundingBox()));
 expect(panel.y+panel.height).toBeLessThanOrEqual(dock.y);
 // Nothing moves, and the recorder covers no tile of either side.
 expect(await places()).toEqual(before);
 for(const tile of await page.locator('.daily-widget:visible').all()){
  const box=await tile.boundingBox();
  expect(box.x+box.width<=panel.x||box.x>=panel.x+panel.width||box.y+box.height<=panel.y).toBe(true);
 }
 await page.locator('#voice-stop').click();
 await expect(page.locator('#voice-preview')).toBeVisible();
 expect(await micTracks(page)).toEqual(['ended']);
 await stayed(page);
 const sent=page.waitForRequest('**/api/chat/stream');
 await page.getByRole('button',{name:'Transcribe & Send'}).click();
 expect((await sent).postDataJSON().message).toBe('Bonjour from the microphone');
 await expect(page.locator('#assistant-layout')).toBeVisible();
});

test('Cancelling or leaving the Dashboard releases the microphone',async({page})=>{
 const record=async()=>{await tool(page,'Record a voice message').click();await expect.poll(()=>page.evaluate(()=>state.voiceMode)).toBe('recording')};
 await record();await page.locator('#voice-cancel').click();
 await expect(page.locator('#voice-panel')).toBeHidden();
 expect(await micTracks(page)).toEqual(['ended']);
 await record();await page.locator('.nav-item[data-route=writer]').click();
 await expect(page.locator('#notes')).toBeVisible();
 expect(await micTracks(page)).toEqual(['ended','ended']);
 expect(await page.evaluate(()=>state.voiceMode)).toBe('idle');
});

test('Files, web search and its engine are set on the Dashboard',async({page})=>{
 await form(page).locator('input[type=file]').setInputFiles({name:'idea.txt',mimeType:'text/plain',buffer:Buffer.from('A small idea')});
 await expect(field(page)).toHaveValue(/\[File: idea\.txt\]\nA small idea/);
 await stayed(page);
 const web=tool(page,'Web search');
 await expect(web).toHaveAttribute('aria-pressed','false');
 await web.click();
 await expect(web).toHaveAttribute('aria-pressed','true');
 await tool(page,'Choose search engine').click();
 await page.getByRole('dialog').getByRole('button',{name:/OpenWebUI|Open WebUI/}).click();
 await expect(web).toHaveText(/Open ?WebUI/);
 await stayed(page);
 await web.click();
 await expect(web).toHaveAttribute('aria-pressed','false');
});

test('Voice chat opens the Assistant, but keeps an unfinished draft on the Dashboard',async({page})=>{
 await field(page).fill('Unfinished');
 await tool(page,'Voice chat').click();
 await stayed(page);
 await expect(field(page)).toHaveValue('Unfinished');
 await field(page).fill('');
 await tool(page,'Voice chat').click();
 await expect(page.locator('#talk-banner')).toBeVisible();
 await page.locator('#talk-exit').click();
 await expect.poll(async()=>(await micTracks(page)).every(s=>s==='ended')).toBe(true);
});

test('The end of the startup checks keeps a draft, a recording and the open emoji picker',async({page})=>{
 // Hold one startup check back while the bar is already in use.
 const start=async()=>{
  let release;const held=new Promise(done=>{release=done});
  await page.route('**/api/health',async r=>{await held;await r.continue()});
  await page.reload();await expect(form(page)).toBeVisible();
  return async()=>{
   const session=page.waitForResponse('**/api/health');release();await session;
   await page.waitForTimeout(700);await page.unroute('**/api/health');
  };
 };
 let finish=await start();
 await field(page).fill('Early draft');await addEntry(page,'Emoji');
 await finish();
 await expect(field(page)).toHaveValue('Early draft');
 await expect(page.locator('#emoji-picker')).toBeVisible();
 // The widgets are still refreshed, once each.
 await expect(page.locator('[data-widget=writer]')).toHaveCount(1);
 finish=await start();
 await tool(page,'Record a voice message').click();
 await expect.poll(()=>page.evaluate(()=>state.voiceMode)).toBe('recording');
 await finish();
 expect(await page.evaluate(()=>state.voiceMode)).toBe('recording');
 expect(await micTracks(page)).toEqual(['live']);
});

const offer=async(page,models,{selected='',hidden=[],saved=[]}={})=>{
 await page.route('**/api/models',r=>r.fulfill({json:{models}}));
 await page.route('**/api/settings',async r=>{
  if(r.request().method()==='POST'){saved.push(r.request().postDataJSON());return r.fulfill({json:{ok:true}})}
  const response=await r.fetch();await r.fulfill({response,json:{...await response.json(),selected_model:selected,hidden_models:hidden}});
 });
 await page.reload();await expect(form(page)).toBeVisible();
};
const model=page=>form(page).getByRole('combobox',{name:'Model',exact:true});
const choices=select=>select.evaluate(n=>({options:[...n.options].map(o=>[o.value,o.textContent]),value:n.value,disabled:n.disabled}));

test('Model lists what the Assistant lists, and a choice is saved and shown there',async({page})=>{
 const saved=[],list=['one','two','three'].map(id=>({id,name:'Model '+id}));
 await offer(page,list,{selected:'two',hidden:['three'],saved});
 await expect(model(page)).toHaveValue('two');
 expect((await choices(model(page))).options).toEqual([['one','Model one'],['two','Model two']]);
 await model(page).selectOption('one');
 await expect.poll(()=>saved.map(x=>x.selected_model)).toContain('one');
 const here=await choices(model(page));
 await page.locator('.nav-item[data-route=assistant]').click();
 const there=page.locator('#assistant-model');await expect(there).toHaveValue('one');
 expect(await choices(there)).toEqual(here);
 // Chosen in the Assistant, shown on the Dashboard.
 await there.selectOption('two');
 await page.locator('.nav-item[data-route=dashboard]').click();
 await expect(model(page)).toHaveValue('two');
});

test('Without a model, Model says so and cannot be used',async({page})=>{
 await offer(page,[]);
 await expect(model(page)).toBeDisabled();
 await expect(model(page).locator('option')).toHaveText(['No model available']);
});

test('A message leaves with the model chosen on the Dashboard',async({page})=>{
 const list=['one','two'].map(id=>({id,name:'Model '+id}));
 await offer(page,list,{selected:'one'});
 await model(page).selectOption('two');
 const sent=page.waitForRequest('**/api/chat/stream');
 await field(page).fill('Hi');await tool(page,'Send').click();
 expect((await sent).postDataJSON().model_id).toBe('two');
});

test('Add holds the files and the emoji, both reachable with the keyboard',async({page})=>{
 const add=tool(page,'Add'),menu=page.getByRole('menu',{name:'Add'});
 await expect(tool(page,'Emoji')).toHaveCount(0);await expect(tool(page,'Attach text files')).toHaveCount(0);
 await add.focus();await page.keyboard.press('Enter');
 await expect(menu).toBeVisible();await expect(add).toHaveAttribute('aria-expanded','true');
 await expect(menu.getByRole('menuitem',{name:'Attach text files'})).toBeFocused();
 await page.keyboard.press('ArrowDown');await expect(menu.getByRole('menuitem',{name:'Emoji'})).toBeFocused();
 await page.keyboard.press('Escape');
 await expect(menu).toBeHidden();await expect(add).toBeFocused();await expect(add).toHaveAttribute('aria-expanded','false');
 await page.keyboard.press('Enter');
 const chooser=page.waitForEvent('filechooser');await page.keyboard.press('Enter');
 await (await chooser).setFiles({name:'note.txt',mimeType:'text/plain',buffer:Buffer.from('From the keyboard')});
 await expect(field(page)).toHaveValue(/From the keyboard/);
 await expect(menu).toBeHidden();
 await add.focus();await page.keyboard.press('Enter');await expect(menu.getByRole('menuitem',{name:'Attach text files'})).toBeFocused();await page.keyboard.press('ArrowDown');await page.keyboard.press('Enter');
 await expect(page.locator('#emoji-picker')).toBeVisible();await expect(menu).toBeHidden();
 await page.keyboard.press('Escape');
 await expect(page.locator('#emoji-picker')).toBeHidden();await expect(add).toBeFocused();
});

for(const width of [2560,2048,1920,1536,1366,1093,700,560])test('The other controls of the bar are in sight at '+width+' px',async({page})=>{
 await page.setViewportSize({width,height:768});
 for(const control of [tool(page,'Add'),model(page),tool(page,'Web search'),tool(page,'Choose search engine'),tool(page,'Record a voice message'),tool(page,'Voice chat'),tool(page,'Send')]){
  await expect(control).toBeVisible();await control.scrollIntoViewIfNeeded();await expect(control).toBeInViewport({ratio:1});
 }
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('Voice chat refuses a draft with its message and keeps it letter for letter',async({page})=>{
 const draft='  Héllo — 😎\n  second line  ';
 await field(page).fill(draft);await tool(page,'Voice chat').click();
 await expect(page.locator('#toast')).toHaveText('Finish your draft before starting voice chat.');
 await stayed(page);await expect(field(page)).toHaveValue(draft);
});

test('The Add menu shows both entries whole in the Assistant too',async({page})=>{
 await page.locator('.nav-item[data-route=assistant]').click();
 await page.locator('#composer').getByRole('button',{name:'Add',exact:true}).click();
 const items=page.getByRole('menu',{name:'Add'}).getByRole('menuitem');
 await expect(items).toHaveCount(2);
 expect(await items.evaluateAll(all=>all.map(n=>n.scrollWidth<=n.clientWidth))).toEqual([true,true]);
 const [a,b]=await items.evaluateAll(all=>all.map(n=>n.getBoundingClientRect().width));
 expect(b).toBe(a);
 await page.screenshot({path:'artifacts/aurora-step-3-assistant-add.png'});
});
