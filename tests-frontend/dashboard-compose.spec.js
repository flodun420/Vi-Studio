import {test,expect} from '@playwright/test';
import {openHome} from './dashboard-settings.js';
/* global Buffer, state */

// The Dashboard message bar finishes each action where it started. Only Send and Voice chat open the Assistant.
const form=page=>page.locator('#dashboard-compose'),field=page=>page.locator('#dashboard-message');
const tool=(page,name)=>form(page).getByRole('button',{name,exact:true});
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
test.afterEach(async({page})=>{await page.unrouteAll({behavior:'ignoreErrors'})});

test('Emoji are picked on the Dashboard, then sent',async({page})=>{
 await field(page).fill('Hello ');
 await tool(page,'Emoji').click();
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
 await field(page).fill('Early draft');await tool(page,'Emoji').click();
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
