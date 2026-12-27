import {Buffer} from 'node:buffer';
import {unfold} from './unfold.js';
import {test,expect} from '@playwright/test';

const openCard=async page=>{
 await page.locator('#vi-settings').click();
 await page.getByRole('tab',{name:'Assistant',exact:true}).click();
 const card=page.locator('details.behaviour-settings');
 await card.locator('summary').click();
 return card;
};

test.afterEach(async({page})=>{
 await page.unrouteAll({behavior:'ignoreErrors'});
 await page.request.post('/api/settings',{headers:{Origin:new URL(page.url()).origin},data:{vi_behaviour:{personality:'',assistant:'',widget:''},personal_info:{text:'',cloud:false},vi_core:{enabled:false,sources:[]}}});
});

test('The Vi behaviour card edits, keeps and resets the three texts',async({page})=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');
 let card=await openCard(page);
 const fields=['Personality','In Assistant','In Vi Widget'].map(name=>card.getByLabel(name,{exact:true}));
 for(const field of fields)await expect(field).toHaveValue(/\S{3,}/);
 // Each field sits under its title and takes the width of the card.
 for(const field of fields)expect(await field.evaluate(n=>n.getBoundingClientRect().width/n.closest('details').getBoundingClientRect().width)).toBeGreaterThan(.85);
 const builtIn=await fields[2].inputValue();
 await fields[2].fill('Answer like a pirate.');
 await card.getByRole('button',{name:'Save',exact:true}).click();
 await expect(page.getByText('Vi behaviour saved.')).toBeVisible();
 await page.reload();card=await openCard(page);
 await expect(card.getByLabel('In Vi Widget',{exact:true})).toHaveValue('Answer like a pirate.');
 await card.getByRole('button',{name:'Reset to defaults'}).click();
 await page.locator('#confirm-accept').click();
 await expect(card.getByLabel('In Vi Widget',{exact:true})).toHaveValue(builtIn);
 await expect(card).toContainText('Safety rules are always applied');
 await page.screenshot({path:'artifacts/vi-behaviour.png',fullPage:true});
 expect(errors).toEqual([]);
});

// A generated microphone: a short sound then silence, so Vi ends the first turn itself.
async function fakeChats(page){
 const sent={assistant:[],widget:[]};
 const reply=['delta','done'].map(type=>'data: '+JSON.stringify(type==='delta'?{type,text:'Sure.'}:{type,status:'complete',model:'local-test'})+'\n\n').join('');
 const answer=list=>route=>{list.push(route.request().postDataJSON());return route.fulfill({contentType:'text/event-stream',body:reply})};
 await page.route('**/api/models',route=>route.fulfill({json:{models:[{id:'local-test',name:'Local test'}]}}));
 await page.route('**/api/chat/access',route=>route.fulfill({json:{ready:true,locked:false,vault_exists:true,vault_locked:false,openwebui_credential_saved:true}}));
 await page.route('**/api/chat/stream',answer(sent.assistant));
 await page.route('**/api/widget/stream',answer(sent.widget));
 await page.route('**/api/voice/transcribe',route=>route.fulfill({json:{text:'Tell me more'}}));
 await page.route('**/api/voice/speech',route=>route.fulfill({status:503,json:{error:{message:'No speech in this test.'}}}));
 await page.addInitScript(()=>{let turn=0;navigator.mediaDevices.getUserMedia=async()=>{
  const context=new AudioContext();await context.resume();
  const out=context.createMediaStreamDestination(),tone=context.createOscillator(),gain=context.createGain();
  gain.gain.setValueAtTime(turn++?0:0.5,context.currentTime);gain.gain.setValueAtTime(0,context.currentTime+0.8);
  tone.connect(gain).connect(out);tone.start();return out.stream;
 }});
 return sent;
}

test('The Assistant says when a turn belongs to a voice chat',async({page})=>{
 const sent=await fakeChats(page);
 await page.goto('/');
 await page.locator('.nav-item[data-route="assistant"]').click();
 await page.getByRole('combobox',{name:'Select a model'}).selectOption('local-test');
 await page.locator('#message-input').fill('Typed question about tides');
 await page.locator('#send-button').click();
 await expect.poll(()=>sent.assistant.length).toBe(1);
 expect(sent.assistant[0].voice).toBe(false);
 expect(sent.assistant[0].surface).toBeUndefined();
 await page.locator('#vi-talk').click();
 await expect.poll(()=>sent.assistant.length,{timeout:20000}).toBe(2);
 expect(sent.assistant[1].voice).toBe(true);
});

test('The Vi widget says where it is and when it is a voice chat',async({page})=>{
 const sent=await fakeChats(page);
 await page.goto('/');
 await page.locator('#vi-pocket [aria-label="Vi"]').click();
 const widget=page.locator('#ask-vi-panel');
 const model=widget.locator('select').first();
 if(!await model.locator('option[value="local-test"]').count())await model.evaluate(s=>s.add(new window.Option('Local test','local-test')));
 await model.selectOption('local-test');
 const box=widget.locator('textarea[aria-label="Message Vi"]');
 await box.fill('Typed question about tides');await box.press('Enter');
 await expect.poll(()=>sent.widget.length).toBe(1);
 expect(sent.widget[0]).toMatchObject({surface:'widget',voice:false});
 await widget.getByRole('button',{name:'Voice chat',exact:true}).click();
 await expect.poll(()=>sent.widget.length,{timeout:20000}).toBe(2);
 expect(sent.widget[1]).toMatchObject({surface:'widget',voice:true});
});

test('Personal information is kept, and shared with cloud models only when ticked',async({page})=>{
 await page.goto('/');
 const open=async()=>{
  await page.locator('#vi-settings').click();
  await page.getByRole('tab',{name:'Assistant',exact:true}).click();
  const card=page.locator('details.personal-settings');
  await card.locator('summary').click();
  return card;
 };
 let card=await open();
 const about=card.getByLabel('About you'),cloud=card.getByLabel('Share with cloud models such as Claude: my personal information and everything Vi reads');
 await expect(about).toHaveValue('');await expect(cloud).not.toBeChecked();
 await about.fill('I live in Avignon.');await cloud.check();
 await card.getByRole('button',{name:'Save',exact:true}).click();
 await expect(page.getByText('Personal information saved.')).toBeVisible();
 await page.screenshot({path:'artifacts/personal-information.png',fullPage:true});
 await page.reload();card=await open();
 await expect(card.getByLabel('About you')).toHaveValue('I live in Avignon.');
 await expect(card.getByLabel('Share with cloud models such as Claude: my personal information and everything Vi reads')).toBeChecked();
 await page.request.post('/api/settings',{headers:{Origin:new URL(page.url()).origin},data:{personal_info:{text:'',cloud:false}}});
});

test('One box decides what cloud models may know',async({page})=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');
 await page.locator('#vi-settings').click();
 const tab=async name=>{await page.getByRole('tab',{name,exact:true}).click();await unfold(page)};
 const mine=async()=>(await(await page.request.get('/api/settings')).json()).personal_info.cloud;
 await tab('Assistant');
 const card=page.locator('details.personal-settings');
 const box=card.getByLabel('Share with cloud models such as Claude: my personal information and everything Vi reads'),status=card.getByRole('status');
 await expect(box).not.toBeChecked();
 await expect(status).toHaveText('Cloud models receive nothing about you or your work, except projects you chose to share.');
 await box.check();
 await expect(status).toHaveText('Cloud models receive your personal information and everything Vi reads.');
 expect(await mine()).toBe(true);
 await box.uncheck();
 await expect(status).toHaveText('Cloud models receive nothing about you or your work, except projects you chose to share.');
 expect(await mine()).toBe(false);
 // Vi Core keeps what Vi reads; who may receive it is decided by the box alone.
 await tab('Vi Core');
 await expect(page.getByLabel('Let Vi read Studio data')).toBeVisible();
 await expect(page.locator('.core-cloud')).toHaveCount(0);
 await expect(page.locator('.core-sources').getByLabel('Conversations',{exact:true})).toBeVisible();
 await expect(page.locator('.core-sources').getByLabel('Music',{exact:true})).toBeVisible();
 expect(errors).toEqual([]);
});

test('Text files can be added to both cards, kept and removed',async({page})=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');
 const open=async selector=>{
  await page.locator('#vi-settings').click();
  await page.getByRole('tab',{name:'Assistant',exact:true}).click();
  const card=page.locator(selector);
  await card.locator('summary').click();
  return card;
 };
 for(const [selector,name] of [['details.behaviour-settings','character.txt'],['details.personal-settings','about-me.md']]){
  let card=await open(selector);
  await card.locator('input[type=file]').setInputFiles({name,mimeType:'text/plain',buffer:Buffer.from('Loves tea.')});
  await expect(card.locator('.vi-files li')).toHaveText([name]);
  await page.screenshot({path:'artifacts/vi-files-'+name+'.png',fullPage:true});
  await page.reload();card=await open(selector);
  await expect(card.locator('.vi-files li')).toHaveText([name]);
  await card.getByRole('button',{name:'Remove '+name}).click();
  await expect(card.locator('.vi-files li')).toHaveCount(0);
  await page.reload();
 }
 expect(errors).toEqual([]);
});

test('The widget remembers that an answer had Studio data, even with no note to show',async({page})=>{
 const sent=await fakeChats(page);
 await page.route('**/api/widget/stream',r=>{
  sent.widget.push(r.request().postDataJSON());
  const events=[{type:'action',action:'vi_core.read',status:''},{type:'delta',text:'Hi'},{type:'done',status:'complete'}];
  return r.fulfill({contentType:'text/event-stream',body:events.map(e=>'data: '+JSON.stringify(e)+'\n\n').join('')});
 });
 await page.goto('/');
 await page.locator('#vi-pocket [aria-label="Vi"]').click();
 const widget=page.locator('#ask-vi-panel'),model=widget.locator('select').first();
 if(!await model.locator('option[value="local-test"]').count())await model.evaluate(s=>s.add(new window.Option('Local test','local-test')));
 await model.selectOption('local-test');
 const box=widget.locator('textarea[aria-label="Message Vi"]');
 for(const [count,text] of [[1,'Hello'],[2,'Again']]){
  await box.fill(text);await box.press('Enter');
  await expect.poll(()=>sent.widget.length).toBe(count);
  await expect(widget.getByText('Hi',{exact:true})).toHaveCount(count);
 }
 expect(sent.widget[1].history[1].read).toBeTruthy();
 await expect(page.locator('.vi-read-note')).toHaveCount(0);
});
