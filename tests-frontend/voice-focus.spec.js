import {Buffer} from 'node:buffer';
import {test,expect} from '@playwright/test';
/* global fake, state, talkMode, endTalk, render, stopVoiceRecording */

// Focus mode of the voice chat, with a made-up microphone, answers and voice: nothing leaves the page.
function silentWav(seconds=60,rate=8000){
 const data=Math.round(seconds*rate)*2,wav=Buffer.alloc(44+data);
 wav.write('RIFF',0);wav.writeUInt32LE(36+data,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);
 wav.writeUInt16LE(1,22);wav.writeUInt32LE(rate,24);wav.writeUInt32LE(rate*2,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);
 wav.write('data',36);wav.writeUInt32LE(data,40);
 // The second half is loud, to see the wave move.
 for(let i=0;i<data/2;i++)wav.writeInt16LE(i/rate>20?Math.round(9000*Math.sin(i/6)):0,44+i*2);
 return wav;
}
const WAV=silentWav();

let errors,sent,hold,reply;
// Each service answers at once, or when the test opens its gate.
const gate=()=>{let open;const wait=new Promise(r=>open=r);return {wait,open}};
test.beforeEach(async({page})=>{
 errors=[];page.on('pageerror',e=>errors.push(e.message));
 sent={transcribe:0,chat:0,speech:0};hold={};reply={transcribe:{json:{text:'Tell me more'}},speech:{body:WAV,contentType:'audio/wav'}};
 const stream=[{type:'delta',text:'Sure.'},{type:'done',status:'complete',model:'local-test'}].map(x=>'data: '+JSON.stringify(x)+'\n\n').join('');
 reply.chat={contentType:'text/event-stream',body:stream};
 const service=(url,name)=>page.route(url,async route=>{sent[name]++;await hold[name]?.wait;return route.fulfill(reply[name]).catch(()=>{})});
 await page.route('**/api/models',r=>r.fulfill({json:{models:[{id:'local-test',name:'Local test'},{id:'other-test',name:'Other test'}]}}));
 await page.route('**/api/chat/access',r=>r.fulfill({json:{ready:true,locked:false,vault_exists:true,vault_locked:false,openwebui_credential_saved:true}}));
 await service('**/api/voice/transcribe','transcribe');await service('**/api/chat/stream','chat');await service('**/api/voice/speech','speech');
 await page.addInitScript(()=>{
  const t=globalThis.fake={opened:0,takes:0,plays:0,tracks:[],gain:0,delay:null,refuse:false};
  navigator.mediaDevices.getUserMedia=async()=>{
   t.opened++;if(t.delay)await t.delay;
   if(t.refuse)throw new globalThis.DOMException('No','NotAllowedError');
   const context=new AudioContext();await context.resume();
   const out=context.createMediaStreamDestination(),tone=context.createOscillator(),gain=context.createGain();
   gain.gain.value=t.gain;t.volume=v=>gain.gain.value=v;tone.connect(gain).connect(out);tone.start();
   t.tracks.push(...out.stream.getTracks());return out.stream;
  };
  const start=MediaRecorder.prototype.start;MediaRecorder.prototype.start=function(...a){t.takes++;return start.apply(this,a)};
  const play=globalThis.HTMLMediaElement.prototype.play;globalThis.HTMLMediaElement.prototype.play=function(){if(this.src.startsWith('blob:'))t.plays++;return play.call(this)};
 });
 await page.setViewportSize({width:1600,height:1000});await page.goto('/');
 await page.locator('.nav-item[data-route=assistant]').click();
 await page.getByRole('combobox',{name:'Select a model'}).selectOption('local-test');
});
// The tests share one database: leave no made-up model behind.
test.afterEach(async({page})=>{
 for(const g of Object.values(hold))g.open();
 await page.evaluate(()=>endTalk());await page.unrouteAll({behavior:'ignoreErrors'});
 const r=await page.request.post('/api/settings',{data:{selected_model:''},headers:{Origin:new URL(page.url()).origin}});expect(r.ok()).toBe(true);
 expect(errors).toEqual([]);
});

const focus=page=>page.locator('#voice-focus');
const mode=page=>page.evaluate(()=>state.voiceMode);
const counts=async page=>({...await page.evaluate(()=>({opened:fake.opened,takes:fake.takes,plays:fake.plays})),...sent});
const live=page=>page.evaluate(()=>fake.tracks.filter(t=>t.readyState==='live').length);
const talking=page=>page.evaluate(()=>talkMode);
const listening=page=>expect.poll(()=>mode(page)).toBe('recording');
const begin=async page=>{await page.locator('#vi-talk').click();await listening(page)};
const speaking=page=>expect.poll(()=>page.evaluate(()=>!!state.audio&&!state.audio.paused)).toBe(true);
// A take needs a little sound data before it is stopped.
const say=async page=>{await page.waitForTimeout(300);await page.evaluate(()=>stopVoiceRecording())};
const finish=page=>page.evaluate(()=>{state.audio.currentTime=state.audio.duration-.05});
const enter=async page=>{await page.locator('#talk-focus').click();await expect(focus(page)).toBeVisible()};
const leave=async page=>{await page.keyboard.press('Escape');await expect(focus(page)).toHaveCount(0)};

test('Focus mode is offered during a voice chat only',async({page})=>{
 const button=page.getByRole('button',{name:'Focus mode',exact:true});
 await expect(button).toHaveCount(0);
 await begin(page);await expect(button).toBeVisible();
 await expect(page.locator('#talk-banner #talk-focus')).toHaveCount(1);
 await page.locator('#talk-exit').click();await expect(button).toHaveCount(0);
 await page.locator('.nav-item[data-route=dashboard]').click();await expect(page.locator('#talk-focus')).toHaveCount(0);
});

test('Going in and out of Focus never restarts anything, whatever Vi does',async({page})=>{
 hold={transcribe:gate(),chat:gate()};
 const visit=async()=>{
  const before=await counts(page);
  await enter(page);await page.waitForTimeout(200);await leave(page);await enter(page);await leave(page);
  expect(await counts(page)).toEqual(before);
 };
 await begin(page);await visit();expect(await mode(page)).toBe('recording');
 await say(page);await expect.poll(()=>sent.transcribe).toBe(1);await visit();
 hold.transcribe.open();await expect.poll(()=>sent.chat).toBe(1);await visit();
 hold.chat.open();await speaking(page);await visit();await speaking(page);
 await enter(page);await finish(page);await listening(page);
 expect(await counts(page)).toEqual({opened:2,takes:2,plays:1,transcribe:1,chat:1,speech:1});
 await expect(focus(page)).toBeVisible();
});

test('Focus covers the page, which cannot be reached behind it',async({page})=>{
 await begin(page);await enter(page);
 await expect(focus(page)).toHaveAttribute('role','dialog');await expect(focus(page)).toHaveAttribute('aria-modal','true');
 await expect(page.getByRole('dialog',{name:'Voice chat focus'})).toBeFocused();
 const b=await focus(page).boundingBox();expect([b.x,b.y,b.width,b.height]).toEqual([0,0,1600,1000]);
 for(let i=0;i<8;i++){
  await page.keyboard.press('Tab');
  expect(await page.evaluate(()=>document.activeElement===document.body||!!document.activeElement.closest('#voice-focus'))).toBe(true);
 }
 await leave(page);
 expect(await page.evaluate(()=>[...document.body.children].filter(n=>n.inert).length)).toBe(0);
});

test('Escape leaves Focus first, then ends the voice chat',async({page})=>{
 await begin(page);await enter(page);await leave(page);
 expect(await talking(page)).toBe(true);expect(await mode(page)).toBe('recording');
 await expect(page.locator('#talk-focus')).toBeFocused();
 await page.keyboard.press('Escape');
 expect(await talking(page)).toBe(false);await expect.poll(()=>live(page)).toBe(0);
});

test('A question asked during Focus can be answered, and Escape refuses it only',async({page})=>{
 await begin(page);await enter(page);
 await page.evaluate(()=>{globalThis.answer=globalThis.confirmAction?.('Zeph question','Go on?')??null});
 const ask=page.locator('#confirm-dialog');await expect(ask).toBeVisible();
 await expect(ask.locator('#confirm-cancel')).toBeEnabled();
 await page.keyboard.press('Escape');await expect(ask).toBeHidden();
 await expect(focus(page)).toBeVisible();expect(await talking(page)).toBe(true);
});

test('The end of the voice chat closes Focus',async({page})=>{
 for(const end of ['button','render','model']){
  await begin(page);await enter(page);
  if(end==='button')await focus(page).getByRole('button',{name:'End voice chat'}).click();
  if(end==='render')await page.evaluate(()=>render());
  if(end==='model')await page.evaluate(()=>{const s=document.querySelector('#assistant-model');s.dispatchEvent(new Event('change'))});
  await expect(focus(page),end).toHaveCount(0);expect(await talking(page),end).toBe(false);
  await expect.poll(()=>live(page),end).toBe(0);
  expect(await page.evaluate(()=>document.querySelector('#app').inert),end).toBe(false);
 }
 // The word that stops a voice chat.
 reply.transcribe={json:{text:'stop'}};
 await begin(page);await enter(page);await say(page);
 await expect(focus(page)).toHaveCount(0);expect(await talking(page)).toBe(false);expect(sent.chat).toBe(0);
});

test('A hidden window ends the voice chat and frees the microphone',async({page})=>{
 await begin(page);await enter(page);
 await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,get:()=>true});document.dispatchEvent(new Event('visibilitychange'))});
 await expect(focus(page)).toHaveCount(0);expect(await talking(page)).toBe(false);expect(await live(page)).toBe(0);
 await page.evaluate(()=>{delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))});
});

test('Focus opened while the microphone starts: one take',async({page})=>{
 await page.evaluate(()=>{fake.delay=new Promise(r=>fake.go=r)});
 await page.locator('#vi-talk').click();await expect.poll(()=>mode(page)).toBe('starting');
 await enter(page);await page.evaluate(()=>fake.go());await listening(page);
 expect(await counts(page)).toMatchObject({opened:1,takes:1});expect(await live(page)).toBe(1);
});

const word=(page,text)=>expect(focus(page).getByRole('status')).toHaveText(text);
const space=page=>page.keyboard.press('Space');

test('Space throws the take away, then listens again',async({page})=>{
 await begin(page);await enter(page);await page.waitForTimeout(300);
 await space(page);await word(page,'Microphone off');
 expect(await talking(page)).toBe(true);await expect.poll(()=>live(page)).toBe(0);
 await page.waitForTimeout(500);expect(await counts(page)).toMatchObject({opened:1,takes:1,transcribe:0,chat:0});
 await space(page);await listening(page);await word(page,'Listening');
 expect(await counts(page)).toMatchObject({opened:2,takes:2,transcribe:0,chat:0});expect(await live(page)).toBe(1);
});

test('Space while the microphone starts: muted, and no track left open',async({page})=>{
 await page.evaluate(()=>{fake.delay=new Promise(r=>fake.go=r)});
 await page.locator('#vi-talk').click();await expect.poll(()=>mode(page)).toBe('starting');
 await enter(page);await space(page);await word(page,'Microphone off');
 // Pressed again before the first request is answered: only the second one records.
 await space(page);await space(page);
 await page.evaluate(()=>fake.go());await page.waitForTimeout(400);
 expect(await talking(page)).toBe(true);await expect(focus(page)).toBeVisible();expect(await live(page)).toBe(0);
 await space(page);await listening(page);expect(await live(page)).toBe(1);expect((await counts(page)).takes).toBe(1);
});

test('Muted and listening again before the first request is answered: one take',async({page})=>{
 await page.evaluate(()=>{fake.delay=new Promise(r=>fake.go=r)});
 await page.locator('#vi-talk').click();await expect.poll(()=>mode(page)).toBe('starting');
 await enter(page);await space(page);await word(page,'Microphone off');await space(page);
 await page.evaluate(()=>fake.go());await listening(page);await page.waitForTimeout(300);
 expect((await counts(page)).takes).toBe(1);await expect.poll(()=>live(page)).toBe(1);expect(await talking(page)).toBe(true);
});

test('Space while Vi thinks or speaks: the answer goes on, then Vi waits',async({page})=>{
 hold={chat:gate()};
 await begin(page);await enter(page);await say(page);await expect.poll(()=>sent.chat).toBe(1);
 await word(page,'Thinking');await space(page);await expect(focus(page).getByRole('status')).toContainText('Microphone off');
 hold.chat.open();await speaking(page);await expect(focus(page).getByRole('status')).toContainText('Speaking');
 await space(page);await space(page);
 await finish(page);await word(page,'Microphone off');await page.waitForTimeout(400);
 expect(await counts(page)).toMatchObject({takes:1,plays:1});expect(await talking(page)).toBe(true);
 await space(page);await listening(page);expect((await counts(page)).takes).toBe(2);
});

test('Muted and back on during an answer: Vi listens when it ends, once',async({page})=>{
 hold={speech:gate()};
 await begin(page);await enter(page);await say(page);await expect.poll(()=>sent.speech).toBe(1);
 await space(page);await word(page,'Thinking · Microphone off');await space(page);await word(page,'Thinking');await page.waitForTimeout(300);
 expect((await counts(page)).takes).toBe(1);
 hold.speech.open();await speaking(page);await space(page);await space(page);
 expect((await counts(page)).takes).toBe(1);
 await finish(page);await listening(page);expect((await counts(page)).takes).toBe(2);
});

test('Space on a focused button presses that button, and a held key counts once',async({page})=>{
 await begin(page);await enter(page);
 await focus(page).getByRole('button',{name:'Leave focus'}).focus();await space(page);
 await expect(focus(page)).toHaveCount(0);expect(await mode(page)).toBe('recording');
 await enter(page);
 await page.keyboard.down('Space');await page.keyboard.down('Space');await page.keyboard.down('Space');await page.keyboard.up('Space');
 await word(page,'Microphone off');
 // The same with the button itself.
 const button=focus(page).getByRole('button',{name:'Unmute'});await button.focus();
 await page.keyboard.down('Enter');await page.keyboard.down('Enter');await page.keyboard.down('Enter');await page.keyboard.up('Enter');
 await listening(page);await expect(focus(page).getByRole('button',{name:'Mute',exact:true})).toBeFocused();
 // A click leaves the keyboard where it was: Space still mutes.
 await page.evaluate(()=>document.querySelector('#voice-focus').focus());
 await focus(page).getByRole('button',{name:'Mute',exact:true}).click();await word(page,'Microphone off');
 await space(page);await listening(page);
});

test('A click on Vi stops the voice and listens once, even on a double click',async({page})=>{
 await begin(page);await enter(page);
 const vi=focus(page).getByRole('button',{name:'Interrupt Vi'});
 await vi.click({force:true});expect(await mode(page)).toBe('recording');expect((await counts(page)).takes).toBe(1);
 await say(page);await speaking(page);
 await vi.dblclick();await listening(page);await page.waitForTimeout(300);
 expect(await counts(page)).toMatchObject({opened:2,takes:2,plays:1});expect(await live(page)).toBe(1);
 expect(await page.evaluate(()=>state.audio)).toBe(null);
 // Muted: the voice stops, the microphone stays off.
 await say(page);await speaking(page);await space(page);await vi.click();
 await word(page,'Microphone off');await page.waitForTimeout(300);
 expect((await counts(page)).takes).toBe(2);expect(await live(page)).toBe(0);
});

test('Sound in the room never interrupts Vi: the microphone is closed',async({page})=>{
 await begin(page);await enter(page);await say(page);await speaking(page);
 expect(await live(page)).toBe(0);await page.evaluate(()=>fake.volume(.5));await page.waitForTimeout(600);
 await speaking(page);expect((await counts(page)).takes).toBe(1);
});

test('Leaving Focus while muted keeps the chat muted, and the banner brings it back',async({page})=>{
 await begin(page);await expect(page.locator('#talk-unmute')).toBeHidden();
 await enter(page);await space(page);await leave(page);
 const banner=page.locator('#talk-banner');
 await expect(banner).toContainText('Microphone off');expect(await talking(page)).toBe(true);
 await banner.getByRole('button',{name:'Unmute'}).click();await listening(page);
 await expect(banner).not.toContainText('Microphone off');await expect(page.locator('#talk-unmute')).toBeHidden();
 // A new voice chat never starts muted.
 await enter(page);await space(page);await leave(page);await page.locator('#talk-exit').click();
 await begin(page);await expect(banner).not.toContainText('Microphone off');
});

test('Recording by hand while muted is listening again',async({page})=>{
 await begin(page);await enter(page);await space(page);await leave(page);
 await page.locator('#voice-record').focus();await page.keyboard.press('Enter');await listening(page);
 await expect(page.locator('#talk-banner')).not.toContainText('Microphone off');
});
