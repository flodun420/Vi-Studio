import {test,expect} from '@playwright/test';
import {unfold} from './unfold.js';
/* global talkMode, sendMessage, bindSettings */
const save=(page,body)=>page.evaluate(async body=>{const response=await fetch('/api/settings',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});if(!response.ok)throw Error('Settings save failed: '+response.status)},body);
const defaults={vi_voice:{},quiet_close:[],session_start:{briefing:false}};
test.beforeEach(async({page})=>{await page.goto('/');await expect(page.locator('#vi-pocket')).toBeVisible();await save(page,defaults)});
test.afterEach(async({page})=>{await page.unrouteAll();await save(page,defaults)});

test('Voice commands are customised in Settings → Vi Core',async({page})=>{
 const open=async()=>{await page.locator('#vi-settings').click();await page.getByRole('tab',{name:'Vi Core'}).click();await unfold(page)};
 await open();
 const card=page.locator('.ear-settings'),wake=page.getByLabel('Wake words');
 await expect(wake).toHaveValue('vi, hey vi, vee');
 await expect(card.locator('.core-commands dt')).toHaveCount(16);
 await card.getByText('Pages',{exact:true}).click();
 await expect(card).toContainText('go to writer');
 await expect(card).toContainText('va dans writer');
 await wake.fill('computer, hey computer');
 await page.getByLabel('Seconds to answer "Anything else?"').fill('3');
 await page.getByRole('button',{name:'Save voice settings'}).click();
 await expect(page.locator('.listening-note')).toHaveText('Voice settings saved.');
 await page.getByLabel('When I say').fill('mes idées');
 await page.getByLabel('Vi does').selectOption({label:'Open Quick Note'});
 await page.getByRole('button',{name:'Add command'}).click();
 await expect(card.locator('.ear-custom li')).toContainText('mes idées');
 await page.getByLabel('Try a phrase').fill('Mes idées !');
 await page.getByRole('button',{name:'Test phrase'}).click();
 await expect(page.locator('.ear-try')).toContainText('Open Quick Note');
 await page.reload();await open();
 await expect(wake).toHaveValue('computer, hey computer');
 await expect(card.locator('.ear-custom li')).toContainText('mes idées');
 await card.screenshot({path:'artifacts/vi-ear-settings.png'});
 await page.setViewportSize({width:390,height:844});
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 await page.setViewportSize({width:1440,height:1000});
 await page.locator('#primary-nav [data-route=assistant]').click();
 await page.locator('#message-input').fill('mes idées');
 await page.locator('#message-input').press('Enter');
 await expect(page.locator('#pocket-panel')).toBeVisible();
 await open();
 await card.getByRole('button',{name:'Remove mes idées'}).click();
 await expect(card.locator('.ear-custom li')).toHaveCount(0);
 await wake.fill('');
 await page.getByRole('button',{name:'Save voice settings'}).click();
 await expect(page.locator('.listening-note')).toContainText('wake words');
});

// A scripted Vi Ear: each pushed action is delivered once to the page.
async function fakeEar(page){
 const ear={actions:[],sequence:0,chat:[],push(ui,arg){this.actions.push({seq:++this.sequence,ui,arg})}};
 await page.route(/\/api\/ear(\?.*)?$/,route=>{
  const body=route.request().method()==='POST'?route.request().postDataJSON():null;
  if(body?.action==='chat')ear.chat.push(body.active);
  return route.fulfill({json:{state:'standby',message:'',unknown_words:[],actions:ear.actions,sequence:ear.sequence,version:ear.sequence+1}});
 });
 await page.reload();await expect(page.locator('#vi-pocket')).toBeVisible();
 await expect(page.locator('#vi-pocket [aria-label="Vi"]')).toHaveAttribute('data-ear','standby');
 return ear;
}

test('Spoken commands drive the page',async({page})=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 const made=await page.evaluate(async()=>(await fetch('/api/writer',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({op:'project',name:'Ear test folder '+Date.now()})})).status);
 expect(made).toBe(200);
 const ear=await fakeEar(page);
 ear.push('page','writer');
 await expect(page.locator('#primary-nav [data-route=writer]')).toHaveAttribute('aria-current','page');
 ear.push('quicknote','open');await expect(page.locator('#pocket-panel')).toBeVisible();
 ear.push('quicknote','close');await expect(page.locator('#pocket-panel')).toBeHidden();
 ear.push('music','open');await expect(page.locator('#music-panel')).toBeVisible();
 ear.push('music','close');await expect(page.locator('#music-panel')).toBeHidden();
 ear.push('planner','tasks');await expect(page.getByRole('dialog').filter({hasText:'Tasks'}).first()).toBeVisible();
 await page.keyboard.press('Escape');
 ear.push('settings',4);await expect(page.getByRole('tab',{name:'Vi Core'})).toHaveAttribute('aria-selected','true');
 const folder=await page.evaluate(async()=>{const r=await(await fetch('/api/writer',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({op:'catalog'})})).json();return r.nodes.filter(n=>n.name.startsWith('Ear test folder')).at(-1)});
 ear.push('folder',folder.id);await expect(page.locator('#view')).toContainText(folder.name);
 expect(errors).toEqual([]);
});

async function fakeConversation(page){
 const sent=[];
 await page.route('**/api/models',route=>route.fulfill({json:{models:[{id:'local-test',name:'Local test'}]}}));
 await page.route('**/api/widget/stream',route=>{
  sent.push(route.request().postDataJSON());
  const rows=[{type:'delta',text:'A businessman.'},{type:'done',status:'complete',model:'local-test'}];
  return route.fulfill({contentType:'text/event-stream',body:rows.map(x=>'data: '+JSON.stringify(x)+'\n\n').join('')});
 });
 await page.route('**/api/voice/speech',route=>route.fulfill({status:503,json:{error:{message:'No speech in tests.'}}}));
 return sent;
}

test('A spoken question opens the Vi widget conversation',async({page})=>{
 const sent=await fakeConversation(page),ear=await fakeEar(page);
 ear.push('chat','Who is Elon Musk?');
 await expect(page.locator('#ask-vi-panel')).toBeVisible();
 await expect(page.locator('#ask-vi-panel')).toContainText('Who is Elon Musk?');
 await expect(page.locator('#ask-vi-panel')).toContainText('A businessman.');
 expect(sent.length).toBe(1);
 await expect.poll(()=>ear.chat.at(-1)).toBe(false);
});

test('stop and arrête end a voice chat',async({page})=>{
 await page.goto('/');await expect(page.locator('#vi-pocket')).toBeVisible();
 for(const [said,expected] of [['Stop.',true],['Arrête !',true],['arrete',true],['stop the music',false],['who is Elon Musk',false]])
  expect(await page.evaluate(t=>window.viIsStop(t),said),said).toBe(expected);
});

const perform=(page,ui,arg)=>page.evaluate(([ui,arg])=>window.viPerform(ui,arg),[ui,arg]);

test('Voice commands open the Writer sections and Game Master screens',async({page})=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 for(const section of ['notes','projects','resources','trash']){
  await perform(page,'writer',section);
  await expect(page.locator('[data-screen="'+section+'"]').first()).toBeVisible();
 }
 await perform(page,'game',{op:'settings'});
 await expect(page.locator('#gm-root [data-game-settings]')).toHaveAttribute('open','');
 await perform(page,'game',{op:'campaigns'});
 await expect(page.locator('#gm-root [data-campaigns]')).toHaveAttribute('open','');
 await perform(page,'game',{op:'show-game',id:'cyberpunk'});
 await expect(page.locator('#gm-root [data-act="preset"][data-id="cyberpunk"]')).toBeFocused();
 await perform(page,'game',{op:'new-game',id:'starwars',stock:true});
 await expect(page.locator('#gm-root .gm-home-head')).toHaveCount(0);
 await perform(page,'game',{op:'campaigns'});
 await expect(page.locator('#gm-root .gm-home-head')).toBeVisible();
 expect(errors).toEqual([]);
});

test('Voice commands set the music volume and play an album',async({page})=>{
 const errors=[],queries=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route(/\/api\/music\/tracks/,route=>{queries.push(new URL(route.request().url()).searchParams);return route.fulfill({json:{items:[{id:'a'.repeat(32),title:'Time',artist:'Hans Zimmer',album:'Inception',available:1}],total:1,page_size:60}})});
 await page.route(/\/api\/music\/stream/,route=>route.fulfill({status:404,body:''}));
 const volume=()=>page.evaluate(()=>Number(document.querySelector('.mp-volume').value));
 await perform(page,'music',{volume:40});expect(await volume()).toBeCloseTo(0.4);
 await perform(page,'music','volume up');expect(await volume()).toBeCloseTo(0.5);
 await perform(page,'music','volume down');expect(await volume()).toBeCloseTo(0.4);
 await perform(page,'music','mute');expect(await volume()).toBe(0);
 await perform(page,'music','unmute');expect(await volume()).toBeCloseTo(0.4);
 await perform(page,'music',{kind:'Album',id:'',name:'Inception',artist:'Hans Zimmer'});
 await expect(page.locator('.mp-track-title')).toHaveText('Time');
 expect(queries.at(-1).get('album')).toBe('Inception');
 expect(queries.at(-1).get('artist')).toBe('Hans Zimmer');
 expect(errors).toEqual([]);
});

test('Settings → Assistant chooses which applications close without a question',async({page})=>{
 await page.route(/\/api\/tools$/,route=>route.fulfill({json:{applications:[{id:'spotify.desktop',name:'Spotify',permission:'full_control'},{id:'steam.desktop',name:'Steam',permission:'open_only'}],openwebui_tools:[],status:{bridge:'online',openwebui_tools:'online'}}}));
 const open=async()=>{await page.locator('#vi-settings').click();await page.getByRole('tab',{name:'Assistant'}).click();await page.locator('.quiet-close').waitFor({state:'attached'});await unfold(page)};
 await page.reload();await open();
 const card=page.locator('.quiet-close');
 await expect(card.getByRole('checkbox')).toHaveCount(1);
 await card.getByRole('checkbox',{name:'Spotify'}).check();
 await expect(card.getByRole('status')).toHaveText('Spotify closes without confirmation.');
 await page.reload();await open();
 await expect(card.getByRole('checkbox',{name:'Spotify'})).toBeChecked();
 await card.screenshot({path:'artifacts/vi-quiet-close.png'});
 await card.getByRole('checkbox',{name:'Spotify'}).uncheck();
 await expect(card.getByRole('status')).toHaveText('Vi asks before closing Spotify.');
});

test('Every catalog phrase typed, in English and French, is taken as a command',async({page})=>{
 test.setTimeout(120000);
 const missed=await page.evaluate(async()=>{
  const catalog=await(await fetch('/api/voice/commands')).json();
  const real=window.viPerform,missed=[];window.viPerform=async()=>{};
  const phrases=catalog.commands.flatMap(c=>[...c.en,...c.fr]).filter(p=>!p.includes('<'));
  phrases.push('mets le son à 60','set volume to 25','new game in Star Wars','open Cyberpunk setting','stop asking before closing Spotify','demande confirmation pour fermer Spotify');
  for(const phrase of phrases)if(await window.viTypedCommand(phrase)!==true)missed.push(phrase);
  window.viPerform=real;
  return {count:phrases.length,missed};
 });
 expect(missed.count).toBeGreaterThan(200);
 expect(missed.missed).toEqual([]);
});

test('Every catalog action runs in the page',async({page})=>{
 test.setTimeout(180000);
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route(/\/api\/voice\/speech/,route=>route.fulfill({status:503,json:{error:{message:'No speech in tests.'}}}));
 const catalog=await page.evaluate(async()=>(await(await fetch('/api/voice/commands')).json()));
 const actions=new Map();
 for(const row of catalog.commands.filter(c=>!c.en[0].includes('<'))){
  const found=await page.evaluate(async text=>(await(await fetch('/api/voice/commands',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text})})).json()),row.en[0]);
  actions.set(row.label,[found.ui,found.arg]);
 }
 const failed=[];
 for(const [label,[ui,arg]] of actions){
  // These need a model, a saved Writer document or a configured briefing.
  if(ui==='chat'||arg==='/unload'||arg==='/save'||ui==='briefing')continue;
  await page.goto('/');await expect(page.locator('#vi-pocket')).toBeVisible();
  const message=await page.evaluate(async([ui,arg])=>{try{await window.viPerform(ui,arg);return ''}catch(e){return e.message}},[ui,arg]);
  if(message)failed.push(label+': '+message);
 }
 expect(failed).toEqual([]);
 expect(errors).toEqual([]);
});

test('Typed commands run from the Dashboard, the Assistant and the Vi widget',async({page})=>{
 const sent=[];page.on('request',r=>{if(/\/api\/(chat|widget)\/(web-)?stream/.test(r.url()))sent.push(r.url())});
 const volume=()=>page.evaluate(()=>Number(document.querySelector('.mp-volume').value));
 const chats=()=>page.evaluate(async()=>(await(await fetch('/api/chats')).json()));
 const before=JSON.stringify(await chats());
 await page.locator('#vi-pocket [aria-label="Vi"]').click();
 const box=page.locator('#ask-vi-panel textarea').last();
 await box.fill('mets le son à 60');await box.press('Enter');
 await expect.poll(volume).toBeCloseTo(0.6);
 await expect(box).toHaveValue('');
 await page.locator('#vi-pocket [aria-label="Vi"]').click();
 const home=page.locator('#view form textarea, #view form input[type=text]').first();
 await home.fill('set volume to 30');await home.press('Enter');
 await expect.poll(volume).toBeCloseTo(0.3);
 expect(JSON.stringify(await chats())).toBe(before);
 await page.locator('.nav-item[data-route="assistant"]').click();
 await page.locator('#message-input').fill('monte le son');await page.locator('#message-input').press('Enter');
 await expect.poll(volume).toBeCloseTo(0.4);
 await expect(page.locator('#message-input')).toHaveValue('');
 expect(sent).toEqual([]);
});

test('A command spoken during an Assistant voice chat is run and acknowledged aloud',async({page})=>{
 const spoken=[];
 await page.route(/\/api\/voice\/speech/,route=>{spoken.push(route.request().postDataJSON().input);return route.fulfill({status:503,json:{error:{message:'No speech in tests.'}}})});
 await page.locator('.nav-item[data-route="assistant"]').click();
 await page.evaluate(async()=>{talkMode=true;await sendMessage(null,'mets le son à 20')});
 await expect.poll(()=>page.evaluate(()=>Number(document.querySelector('.mp-volume').value))).toBeCloseTo(0.2);
 await expect.poll(()=>spoken).toEqual(['Done.']);
});

test('Refreshing Settings keeps a single quiet close card',async({page})=>{
 await page.locator('#vi-settings').click();await page.getByRole('tab',{name:'Assistant'}).click();
 await expect(page.locator('.quiet-close')).toHaveCount(1);
 const cards=await page.locator('#view .card').count();
 await page.evaluate(async()=>{await bindSettings();await bindSettings()});
 await expect(page.locator('.quiet-close')).toHaveCount(1);
 await expect(page.locator('#view .card')).toHaveCount(cards);
});

test('A command queued during a reload runs once',async({page})=>{
 const ear=await fakeEar(page);
 await page.goto('about:blank');
 ear.push('quicknote','open');
 await page.goto('/');
 await expect(page.locator('#pocket-panel')).toBeVisible();
 await page.reload();
 await expect(page.locator('#vi-pocket [aria-label="Vi"]')).toHaveAttribute('data-ear','standby');
 await expect(page.locator('#pocket-panel')).toBeHidden();
});

test('The last of two quick play requests wins',async({page})=>{
 let answerJazz;const jazz=new Promise(done=>{answerJazz=done});
 const track=(id,title)=>({items:[{id:id.repeat(32),title,artist:title,album:title,available:1}],total:1,page_size:60});
 await page.route(/\/api\/music\/tracks/,async route=>{
  if(new URL(route.request().url()).searchParams.get('artist')!=='Jazz')return route.fulfill({json:track('b','Rock song')});
  await jazz;return route.fulfill({json:track('a','Jazz song')});
 });
 await page.route(/\/api\/music\/stream/,route=>route.fulfill({status:404,body:''}));
 const slow=page.evaluate(()=>window.viPerform('music',{kind:'Artist',id:'',name:'Jazz'}));
 await perform(page,'music',{kind:'Artist',id:'',name:'Rock'});
 await expect(page.locator('.mp-track-title')).toHaveText('Rock song');
 answerJazz();await slow;
 await expect(page.locator('.mp-track-title')).toHaveText('Rock song');
});

test('A keyboard shortcut switches listening, Ctrl+Q by default and changeable',async({page})=>{
 let state='off';const actions=[];
 await page.route(/\/api\/ear(\?.*)?$/,route=>{
  const body=route.request().method()==='POST'?route.request().postDataJSON():null;
  if(['start','stop','listen'].includes(body?.action)){actions.push(body.action);state={start:'standby',stop:'off',listen:'listening'}[body.action]}
  return route.fulfill({json:{state,message:'',unknown_words:[],actions:[],sequence:0,version:Date.now()}});
 });
 await page.reload();await expect(page.locator('#vi-pocket')).toBeVisible();
 await page.keyboard.press('Control+q');
 await expect.poll(()=>actions).toEqual(['listen']);
 await expect(page.locator('#vi-pocket [aria-label="Vi"]')).toHaveAttribute('data-ear','listening');
 await page.keyboard.press('Control+q');
 await expect.poll(()=>actions).toEqual(['listen','stop']);
 state='standby';actions.length=0;
 await expect(page.locator('#vi-pocket [aria-label="Vi"]')).toHaveAttribute('data-ear','standby');
 await page.keyboard.press('Control+q');
 await expect.poll(()=>actions).toEqual(['listen']);
 await expect(page.locator('#vi-pocket [aria-label="Vi"]')).toHaveAttribute('data-ear','listening');
 state='off';actions.splice(0,1,'listen','stop');
 await expect(page.locator('#vi-pocket [aria-label="Vi"]')).toHaveAttribute('data-ear','off');
 await page.locator('#vi-settings').click();await page.getByRole('tab',{name:'Vi Core'}).click();await unfold(page);
 const field=page.getByLabel('Listening shortcut');
 await expect(field).toHaveValue('Ctrl+Q');
 await field.press('Alt+v');
 await expect(field).toHaveValue('Alt+V');
 await page.getByRole('button',{name:'Save voice settings'}).click();
 await expect(page.locator('.listening-note')).toHaveText('Voice settings saved.');
 await page.locator('.listening-settings').screenshot({path:'artifacts/vi-ear-hotkey.png'});
 await page.keyboard.press('Control+q');
 await page.keyboard.press('Alt+v');
 await expect.poll(()=>actions).toEqual(['listen','stop','listen']);
 await field.press('Backspace');
 await expect(field).toHaveValue('');
 await page.getByRole('button',{name:'Save voice settings'}).click();
 await expect(page.locator('.listening-note')).toHaveText('Voice settings saved.');
 await page.reload();await expect(page.locator('#vi-pocket')).toBeVisible();
 await page.keyboard.press('Alt+v');
 await page.locator('#vi-settings').click();await page.getByRole('tab',{name:'Vi Core'}).click();await unfold(page);
 await expect(field).toHaveValue('');
 expect(actions).toEqual(['listen','stop','listen']);
});

test('Game settings stay open when the page is drawn again at the same moment',async({page})=>{
 await page.goto('/');await expect(page.locator('#vi-pocket')).toBeVisible();
 await perform(page,'game',{op:'campaigns'});
 const settings=page.locator('#gm-root [data-game-settings]');
 await settings.evaluate(box=>{box.open=true;box.querySelector('[data-quick="world"]').dispatchEvent(new Event('change',{bubbles:true}))});
 await expect(settings).toHaveAttribute('open','');
 await settings.evaluate(box=>{box.open=false;box.querySelector('[data-quick="world"]').dispatchEvent(new Event('change',{bubbles:true}))});
 await expect(settings).not.toHaveAttribute('open','');
});
