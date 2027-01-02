import {Buffer} from 'node:buffer';
import {test,expect} from '@playwright/test';
import {contrasts} from './contrast.js';
import {go} from './bars.js';
/* global asked:writable, timers, said, fake, state, talkMode, talkState, endTalk, render, stopVoiceRecording */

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
 await go(page,'assistant');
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
// The length of a sound is not known at once.
const finish=async page=>{await page.waitForFunction(()=>Number.isFinite(state.audio?.duration));await page.evaluate(()=>{state.audio.currentTime=state.audio.duration-.05})};
const enter=async page=>{await page.locator('#talk-focus').click();await expect(focus(page)).toBeVisible()};
const leave=async page=>{await page.keyboard.press('Escape');await expect(focus(page)).toHaveCount(0)};

test('Focus mode is offered during a voice chat only',async({page})=>{
 const button=page.getByRole('button',{name:'Focus mode',exact:true});
 await expect(button).toHaveCount(0);
 await begin(page);await expect(button).toBeVisible();
 await expect(page.locator('#talk-banner #talk-focus')).toHaveCount(1);
 await page.locator('#talk-exit').click();await expect(button).toHaveCount(0);
 await go(page,'dashboard');await expect(page.locator('#talk-focus')).toHaveCount(0);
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

// The painted part of the wave: its height, and its mean color.
const wave=page=>page.locator('#focus-wave').evaluate(c=>{
 const {data}=c.getContext('2d').getImageData(0,0,c.width,c.height);let top=c.height,bottom=0,n=0;const sum=[0,0,0];
 for(let y=0;y<c.height;y++)for(let x=0;x<c.width;x++){const i=(y*c.width+x)*4;if(data[i+3]>200){top=Math.min(top,y);bottom=Math.max(bottom,y);n++;for(let k=0;k<3;k++)sum[k]+=data[i+k]}}
 return {height:n?(bottom-top)/c.height:0,color:sum.map(v=>Math.round(v/n))};
});
const tall=page=>expect.poll(async()=>(await wave(page)).height).toBeGreaterThan(.3);
const flat=page=>expect.poll(async()=>(await wave(page)).height).toBeLessThan(.12);
const shot=(page,name)=>page.screenshot({path:'artifacts/aurora-step-7-'+name+'.png'});
const controls=page=>page.locator('#focus-controls');
const shown=page=>expect(controls(page)).toHaveCSS('opacity','1');
const gone=page=>expect(controls(page)).toBeHidden({timeout:5000});

test('The wave follows the microphone in cyan and the voice in violet, and rests otherwise',async({page})=>{
 hold={chat:gate()};
 await begin(page);await enter(page);await word(page,'Listening');await flat(page);
 await page.evaluate(()=>fake.volume(.6));await tall(page);
 let {color:[r,g,b]}=await wave(page);expect(g).toBeGreaterThan(r+60);expect(b).toBeGreaterThan(r+60);
 await shot(page,'listening');
 await say(page);await expect.poll(()=>sent.chat).toBe(1);await word(page,'Thinking');await flat(page);await shot(page,'thinking');
 hold.chat.open();await speaking(page);await word(page,'Speaking');
 await page.evaluate(()=>{state.audio.currentTime=25});await tall(page);
 ({color:[r,g,b]}=await wave(page));expect(b).toBeGreaterThan(g+30);expect(r).toBeGreaterThan(g);
 await shot(page,'speaking');
 await space(page);await page.locator('#focus-vi').click();await word(page,'Microphone off');await flat(page);await shot(page,'muted');
});

test('Each state is written once',async({page})=>{
 await begin(page);await enter(page);
 await page.evaluate(()=>{globalThis.said=[];new MutationObserver(()=>said.push(document.querySelector('#focus-state').textContent)).observe(document.querySelector('#focus-state'),{childList:true,characterData:true,subtree:true})});
 await say(page);await speaking(page);await finish(page);await listening(page);await word(page,'Listening');
 expect(await page.evaluate(()=>said)).toEqual(['Thinking','Speaking','Listening']);
});

test('The end of an answer is never announced as Thinking',async({page})=>{
 await begin(page);await enter(page);await say(page);await speaking(page);
 // The browser pauses a sound before it says that it ended: what is shown between the two.
 const between=page.evaluate(()=>new Promise(done=>state.audio.addEventListener('pause',()=>done(talkState()),{once:true})));
 await finish(page);
 expect(await between).toBe('speaking');
 await listening(page);
});

test('With fewer animations, one level bar replaces the wave',async({page})=>{
 await page.evaluate(()=>globalThis.viAppearance.set({motion:true}));
 await begin(page);await enter(page);
 const meter=focus(page).getByRole('meter',{name:'Voice level'});await expect(meter).toBeVisible();
 await expect(page.locator('#focus-wave')).toBeHidden();
 const level=()=>meter.getAttribute('aria-valuenow').then(Number);
 await expect.poll(level).toBeLessThan(10);await page.evaluate(()=>fake.volume(.6));await expect.poll(level).toBeGreaterThan(40);
 expect((await page.locator('#focus-level i').boundingBox()).width).toBeGreaterThan(20);
 await shot(page,'reduced');
 await page.evaluate(()=>globalThis.viAppearance.set({motion:false}));
 await expect(page.locator('#focus-wave')).toBeVisible();await expect(meter).toBeHidden();
});

test('The controls fade after three seconds, and come back with the pointer or a key',async({page})=>{
 await begin(page);await enter(page);
 for(const name of ['Mute','Leave focus','End voice chat'])await expect(focus(page).getByRole('button',{name,exact:true})).toBeVisible();
 await page.waitForTimeout(2000);await shown(page);await gone(page);
 await page.mouse.move(400,400);await shown(page);await gone(page);
 await page.keyboard.press('Shift');await shown(page);await gone(page);
 // The keyboard on a control keeps them.
 await page.keyboard.press('Tab');await page.keyboard.press('Tab');
 await expect(focus(page).getByRole('button',{name:'Mute',exact:true})).toBeFocused();
 await page.waitForTimeout(3500);await shown(page);
 await page.evaluate(()=>document.querySelector('#voice-focus').focus());await gone(page);
});

for(const [name,setup,message] of [
 ['microphone',()=>{},/^Microphone permission denied/],
 ['transcription',()=>{reply.transcribe={status:500,json:{error:{message:'Zeph'}}}},'Transcription failed. Voice chat stopped.'],
 ['chat',()=>{reply.chat={status:500,json:{error:{message:'Zeph model failed.'}}}},'Zeph model failed.'],
 ['voice',()=>{reply.speech={status:503,json:{error:{message:'No speech in this test.'}}}},/^Voice playback unavailable: /],
])test('An error stays written in Focus until the next action: '+name,async({page})=>{
 await setup();
 if(name==='microphone'){
  await page.evaluate(()=>{fake.refuse=true;fake.delay=new Promise(r=>fake.go=r)});
  await page.locator('#vi-talk').click();await expect.poll(()=>mode(page)).toBe('starting');await enter(page);await page.evaluate(()=>fake.go());
 }else{await begin(page);await enter(page);await say(page)}
 const alert=focus(page).getByRole('alert');await expect(alert).toHaveText(message);
 expect(await talking(page)).toBe(false);await expect.poll(()=>live(page)).toBe(0);
 await expect(page.locator('#toast')).toBeHidden();
 await page.mouse.move(500,300);await page.waitForTimeout(4000);
 await expect(alert).toBeVisible();await shown(page);
 await expect(focus(page).getByRole('button',{name:'Mute',exact:true})).toBeDisabled();
 if(name==='microphone')await shot(page,'error');
 if(name==='chat')await focus(page).getByRole('button',{name:'Leave focus'}).click();
 else if(name==='voice')await space(page);
 else await page.keyboard.press('Escape');
 await expect(focus(page)).toHaveCount(0);await expect(page.locator('#vi-talk')).toBeFocused();
});

test('Nothing of Focus is left running after it closes, even after twenty openings',async({page})=>{
 await page.evaluate(()=>{
  globalThis.asked=0;const ask=globalThis.requestAnimationFrame;globalThis.requestAnimationFrame=f=>{if(/sync|focus/i.test(String(f)))asked++;return ask(f)};
  globalThis.timers=new Set();const set=globalThis.setTimeout,clear=globalThis.clearTimeout;
  globalThis.setTimeout=(f,ms,...a)=>{const id=set((...b)=>{timers.delete(id);f(...b)},ms,...a);if(ms===3000)timers.add(id);return id};
  globalThis.clearTimeout=id=>{timers.delete(id);clear(id)};
 });
 const cdp=await page.context().newCDPSession(page);await cdp.send('Performance.enable');
 const listeners=async()=>{await cdp.send('HeapProfiler.collectGarbage');return (await cdp.send('Performance.getMetrics')).metrics.find(m=>m.name==='JSEventListeners').value};
 await begin(page);await enter(page);await space(page);
 expect(await page.evaluate(()=>[asked>0,timers.size])).toEqual([true,1]);await leave(page);
 const once=await listeners();
 await page.evaluate(async()=>{for(let i=0;i<20;i++){globalThis.viFocus.open();await new Promise(r=>globalThis.requestAnimationFrame(r));globalThis.viFocus.close()}});
 expect(await listeners()).toBeLessThanOrEqual(once);
 const after=await page.evaluate(async()=>{const before=asked;await new Promise(r=>setTimeout(r,300));return [asked-before,timers.size,document.querySelectorAll('#voice-focus').length]});
 expect(after).toEqual([0,0,0]);
});

test('Focus fits a narrow window and its words are readable',async({page})=>{
 await begin(page);
 for(const [width,height] of [[2560,1300],[1366,768],[1093,614],[700,900],[560,500]]){
  await page.setViewportSize({width,height});await enter(page);await space(page);await word(page,'Microphone off');
  const parts=await page.evaluate(()=>['vi','wave','state','controls'].map(n=>document.querySelector('#focus-'+n).getBoundingClientRect()).map(r=>[r.left,r.top,r.right,r.bottom]));
  for(const [l,t,r,b] of parts){expect(l,width+' left').toBeGreaterThanOrEqual(0);expect(t,width+' top').toBeGreaterThanOrEqual(0);expect(r,width+' right').toBeLessThanOrEqual(width);expect(b,width+' bottom').toBeLessThanOrEqual(height)}
  for(let i=1;i<parts.length;i++)expect(parts[i][1],width+' order').toBeGreaterThanOrEqual(parts[i-1][3]-1);
  expect((await contrasts(page,'#voice-focus')).filter(x=>x.ratio<4.5)).toEqual([]);
  if(width===700)await shot(page,'700');
  await space(page);await listening(page);await leave(page);
 }
});

test('The buttons of the banner sit together and look alike',async({page})=>{
 await begin(page);await enter(page);await space(page);await leave(page);
 const look=await page.locator('#talk-banner button').evaluateAll(list=>list.map(n=>{const r=n.getBoundingClientRect(),c=getComputedStyle(n);return {x:r.x,right:r.right,height:r.height,style:[c.backgroundColor,c.borderTopColor,c.borderTopLeftRadius,c.fontSize].join()}}));
 expect(look).toHaveLength(3);expect(new Set(look.map(b=>b.style)).size).toBe(1);expect(new Set(look.map(b=>b.height)).size).toBe(1);
 for(let i=1;i<3;i++)expect(look[i].x-look[i-1].right).toBeLessThanOrEqual(12);
 expect((await contrasts(page,'#talk-banner')).filter(x=>x.ratio<4.5)).toEqual([]);
 await page.locator('.chat-column').screenshot({path:'artifacts/aurora-step-7-banner.png'});
});

for(const place of ['assistant','dashboard'])test('After a microphone error the message bar works at once: '+place,async({page})=>{
 if(place==='dashboard')await go(page,'dashboard');
 const field=page.locator(place==='dashboard'?'#dashboard-message':'#message-input'),record=page.locator('#voice-record');
 await page.evaluate(()=>{fake.refuse=true});
 await record.focus();await page.keyboard.press('Enter');
 // The message stays, and one can type or try again without Cancel.
 await expect(page.locator('#voice-state')).toHaveText(/^Microphone permission denied/);
 expect(await live(page)).toBe(0);
 await field.click({timeout:3000});await field.pressSequentially('Hello');await expect(field).toHaveValue('Hello');
 await expect(field).toHaveCSS('opacity','1');await shot(page,'error-bar-'+place);await expect(page.locator('#voice-state')).toBeVisible();
 await page.evaluate(()=>{fake.refuse=false});
 await record.click({timeout:3000});await listening(page);
 await page.locator('#voice-cancel').click();await expect(page.locator('#voice-panel')).toBeHidden();await expect(field).toHaveValue('Hello');
});
