import {test,expect} from '@playwright/test';
import {go,press,pinBars} from './bars.js';

test.beforeEach(({page})=>pinBars(page));
/* global Buffer */

// The wake word and voice chats lower the music to 20%. They never pause it.
const saved={queue:[{id:'a'.repeat(32),title:'Saved title',artist:'Saved artist',album:'Saved album'}],current:'a'.repeat(32),volume:0.5,repeat:'one'};
const music=page=>page.locator('#vi-music-audio');
const mix=(page,volume)=>expect.poll(()=>music(page).evaluate(a=>[a.paused,Number(a.volume.toFixed(3))])).toEqual([false,volume]);
const pauses=page=>music(page).evaluate(a=>a.pauseCalls);

// A scripted Vi Ear, a playing track, and a count of every pause the page asks for.
async function playMusic(page){
 const ear={state:'standby',version:1,set(next){this.state=next;this.version++}};
 await page.route(/\/api\/ear(\?.*)?$/,route=>route.fulfill({json:{state:ear.state,message:'',unknown_words:[],actions:[],sequence:0,version:ear.version}}));
 await page.route('**/api/music/stream/*',route=>route.fulfill({path:'tests-frontend/fixtures/music-silence.mp3',contentType:'audio/mpeg'}));
 await page.addInitScript(value=>localStorage.setItem('vi.music.player.v1',value),JSON.stringify(saved));
 await page.goto('/');
 await expect(page.locator('#vi-pocket [aria-label="Vi"]')).toHaveAttribute('data-ear','standby');
 await page.locator('#music-slot').getByRole('button',{name:'Play music'}).click();
 await mix(page,0.5);
 await music(page).evaluate(a=>{a.pauseCalls=0;const pause=a.pause.bind(a);a.pause=()=>{a.pauseCalls++;pause()}});
 return ear;
}

// Half a second of silent speech, so that a spoken reply ends quickly.
function silentWav(seconds=0.5,rate=8000){
 const data=Math.round(seconds*rate)*2,wav=Buffer.alloc(44+data);
 wav.write('RIFF',0);wav.writeUInt32LE(36+data,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);
 wav.writeUInt16LE(1,22);wav.writeUInt32LE(rate,24);wav.writeUInt32LE(rate*2,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);
 wav.write('data',36);wav.writeUInt32LE(data,40);return wav;
}

// A generated microphone and local answers: no audio leaves the page.
// The first recording hears a short sound then silence, so Vi ends the turn itself; later ones stay silent.
async function fakeVoice(page){
 await page.route('**/api/models',route=>route.fulfill({json:{models:[{id:'local-test',name:'Local test'}]}}));
 await page.route('**/api/voice/transcribe',route=>route.fulfill({json:{text:'Tell me more'}}));
 await page.route('**/api/voice/speech',route=>route.fulfill({body:silentWav(),contentType:'audio/wav'}));
 await page.route('**/api/widget/stream',route=>route.fulfill({contentType:'text/event-stream',
  body:[{type:'delta',text:'Sure.'},{type:'done',status:'complete',model:'local-test'}].map(x=>'data: '+JSON.stringify(x)+'\n\n').join('')}));
 await page.addInitScript(()=>{let turn=0;navigator.mediaDevices.getUserMedia=async()=>{
  const context=new AudioContext();await context.resume();
  const out=context.createMediaStreamDestination(),tone=context.createOscillator(),gain=context.createGain();
  gain.gain.setValueAtTime(turn++?0:0.5,context.currentTime);gain.gain.setValueAtTime(0,context.currentTime+0.8);
  tone.connect(gain).connect(out);tone.start();return out.stream;
 }});
}

// The tests share one database: leave no made-up model behind.
const forget=async page=>{const r=await page.request.post('/api/settings',{data:{selected_model:''},headers:{Origin:new URL(page.url()).origin}});expect(r.ok()).toBe(true)};
test.afterEach(async({page})=>{await page.unrouteAll({behavior:'ignoreErrors'});await forget(page)});

test('The wake word lowers the music without pausing it',async({page})=>{
 const ear=await playMusic(page);
 ear.set('listening');await mix(page,0.1);
 await expect(page.locator('#music-slot .mp-track-sub')).toHaveText('Voice · 20%');
 ear.set('busy');await mix(page,0.1);
 ear.set('standby');await mix(page,0.5);
 ear.set('listening');await mix(page,0.1);
 ear.set('off');await mix(page,0.5);
 expect(await pauses(page)).toBe(0);
});

test('A Vi widget voice chat lowers the music while Vi listens and speaks',async({page})=>{
 await fakeVoice(page);await playMusic(page);
 await press(page.locator('#vi-pocket [aria-label="Vi"]'));
 const widget=page.locator('#ask-vi-panel');
 await widget.getByRole('button',{name:'Voice chat',exact:true}).click();
 const spoken=page.waitForResponse('**/api/voice/speech');
 await expect(widget.getByRole('button',{name:'Stop recording'})).toBeVisible();
 await mix(page,0.1);
 // Record the levels while the turn is transcribed, answered, read aloud and listened to again.
 await music(page).evaluate(a=>{a.levels=[];a.addEventListener('volumechange',()=>a.levels.push(Number(a.volume.toFixed(3))))});
 await spoken;
 await expect(widget.getByRole('status').first()).toHaveText('Listening',{timeout:15000});
 await mix(page,0.1);
 expect((await music(page).evaluate(a=>a.levels)).filter(level=>level!==0.1)).toEqual([]);
 await widget.getByRole('button',{name:'End voice chat'}).click();
 await mix(page,0.5);
 expect(await pauses(page)).toBe(0);
});

test('An Assistant voice chat lowers the music without pausing it',async({page})=>{
 await fakeVoice(page);await playMusic(page);
 await go(page,'assistant');
 await page.getByRole('combobox',{name:'Select a model'}).selectOption('local-test');
 await page.locator('#vi-talk').click();
 await expect(page.locator('#talk-banner')).toBeVisible();
 await expect(page.locator('#voice-stop')).toBeEnabled();
 await mix(page,0.1);
 await page.locator('#talk-exit').click();
 await expect(page.locator('#talk-banner')).toBeHidden();
 await mix(page,0.5);
 expect(await pauses(page)).toBe(0);
});

// A recording already running is a dictation, not a voice chat turn: it keeps the music paused.
test('A dictation keeps the music paused when a voice chat cannot start over it',async({page})=>{
 await fakeVoice(page);await playMusic(page);
 await go(page,'assistant');
 await page.getByRole('combobox',{name:'Select a model'}).selectOption('local-test');
 await press(page.locator('#vi-pocket [aria-label="Vi"]'));
 const widget=page.locator('#ask-vi-panel');
 await widget.getByRole('button',{name:'Microphone'}).click();
 const stop=widget.getByRole('button',{name:'Stop recording'});
 await expect(stop).toBeVisible();
 await expect.poll(()=>music(page).evaluate(a=>a.paused)).toBe(true);
 await page.locator('#vi-talk').dispatchEvent('click');
 await expect(page.locator('#talk-banner')).toBeHidden();
 await expect(stop).toBeVisible();
 expect(await music(page).evaluate(a=>a.paused)).toBe(true);
 await stop.click();
 await mix(page,0.5);
});
