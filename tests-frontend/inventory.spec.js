import {test,expect} from '@playwright/test';
import {checkInventory,compareInventory,controlsOf,lost,mask,readInventory} from './inventory.js';
import {openHome} from './dashboard-settings.js';
import {PIXEL,library as cultureLibrary,work} from './culture-data.js';
import {go,press,pinBars} from './bars.js';

test.beforeEach(({page})=>pinBars(page));
/* global noteGuard */

// Every control of every page and window, before and after each step of Aurora.
// All made-up data is called "Zeph something": see mask() in inventory.js.
const TILES={weather:'Weather',writer:'Writer',loulou:'LouLou Tracker',briefing:'Daily Briefing',planner:'Planner',tasks:'Tasks',game:'Game Master',note:'Quick Note',games:'Quest Log',culture:'Culture Corn'};
const IDS=Object.keys(TILES);
const PLACE={name:'Zeph town',lat:43.88,lon:4.85};
const DAYS=['25','26','27','28','29','30','31'].map(d=>'2026-12-'+d);
const HOURS=DAYS.flatMap(day=>Array.from({length:24},(_,h)=>day+'T'+String(h).padStart(2,'0')+':00'));
const FORECAST={
 current:{time:'2026-12-25T10:00',temperature_2m:18.4,weather_code:0},
 hourly:{time:HOURS,temperature_2m:HOURS.map((_,i)=>i%24),weather_code:HOURS.map(()=>3),precipitation_probability:HOURS.map(()=>15)},
 daily:{time:DAYS,temperature_2m_min:DAYS.map((_,i)=>10+i),temperature_2m_max:DAYS.map((_,i)=>22+i),precipitation_probability_max:DAYS.map(()=>20),weather_code:[0,61,73,45,95,3,80]}
};
const event=(id,title,start,end)=>({id,title,occurrence_start:start,occurrence_end:end,start,end,all_day:0,repeat:'none',category:'',notes:'',project:'',reminder:-1,repeat_interval:1,until_day:''});
const EVENTS=[event('e1','Zeph lunch','2026-12-25T12:30','2026-12-25T14:00'),event('e2','Zeph party','2026-12-31T21:00','2026-12-31T23:00')];
const task=(id,title,due,done=0)=>({id,title,due,done,priority:'normal',category:'',notes:'',project:'',steps:[{id:id+'s',title:'Zeph part',done:0}],kind:'task'});
const TASKS=[task('t1','Zeph errand','2026-12-25'),task('t2','Zeph letter','2026-12-20'),task('t3','Zeph chore','2026-12-27',1)];
const game=(row,fields)=>({row,cover:'',title:'',progression:'',year:'',note:'',completion:'',difficulty:'',genre:'',lore:'',studio:'',platform:'',story:'',gameplay:'',ambiance:'',...fields});
const GAMES={configured:true,version:'v1',file:'/tmp/GAMES.xlsx',next:3,queue:[3],finished:[2],rated:[2],categories:[
  {id:'aventure',name:'Zeph adventure',color:'#3f8cf3',first:false,rest:false,genres:['Adventure']},
  {id:'arcade',name:'Zeph arcade',color:'#18a0ad',first:false,rest:true,genres:['Arcade']}],games:[
  game(2,{title:'Zeph quest',year:'2010',note:'8.5',completion:'2020',genre:'Adventure',studio:'Zeph studio',platform:'PC'}),
  game(3,{title:'Zeph climb',year:'2018',genre:'Adventure',platform:'PC'}),
  game(4,{title:'Zeph blocks',year:'1989',progression:'NO STORY',genre:'Arcade',platform:'PC'})]};
const WORKS=[
 work(1,'film','Zeph film',{year:2021,genres:['Drama'],status:'done',rating:8,finished:'2021-10-01',times:1,owned:['DVD']}),
 work(2,'series','Zeph series',{year:2022,genres:['Drama'],status:'doing',started:'2026-12-01',step:'+1 episode',progress:'S2 E4',link:'https://example.invalid/zeph',
  fields:{airing:'Running',season:2,episode:4},parts:[{number:1,title:'',episodes:9,rating:9,owned:true},{number:2,title:'',episodes:10,rating:null,owned:false}]}),
 work(3,'book','Zeph book',{year:2020,genres:['Fantasy'],fields:{author:'Zeph author',pages:272}}),
 work(4,'comic','Zeph comic',{year:1982,genres:['Fantasy'],fields:{unit:'Issue',total:72,reached:12}})];
const MODELS=[{id:'cloud-test',name:'Zeph cloud'},{id:'local-test',name:'Zeph local'}];
const attrs={might:2,reflex:3,grit:2,wits:2,presence:2,insight:2};
const campaign=(id,name,more={})=>({id,name,created:1700000000000,lastPlayedAt:1700000000000,setup:{world:'starwars',profile:{role:'player'}},provider:'gemini',model:'cloud-test',
 scene:[{t:1700000000001,action:'Zeph action',narration:'Rain on the landing pad.',choices:['Zeph choice','Zeph wait'],dialogue:[{npc:'Zeph pilot',line:'Hello.'}],previousState:{location:'Hangar'}}],
 journal:[{t:1700000000002,kind:'note',text:'Zeph note'}],memory:{notes:[{text:'Zeph memory',t:1700000000003}],facts:[{kind:'npc',text:'Zeph pilot',t:1700000000003}]},
 worldState:{location:'Hangar',objective:'Zeph goal',keys:[],factions:[],clock:0,npcs:[{name:'Zeph pilot',attitude:'wary',goal:'Zeph plan',relationship:'Owes a favor',hp:8,hpMax:8}]},
 sheet:{name:'Zeph hero',arch:'smuggler',attrs,skills:{},hp:10,hpMax:10,inv:[],credits:0,meters:{light_dark:0,attention:0}},...more});
const CAMPAIGNS=[campaign('zeph1','Zeph campaign'),campaign('zeph2','Zeph archive',{archivedAt:5})];

const tile=(page,id)=>page.locator('[data-widget='+id+']');
const dock=(page,name)=>page.locator('#vi-dock').getByRole('button',{name,exact:true});
// The shared test database holds what the other specs left: only this file's data is shown.
const mine=rows=>rows.filter(r=>/^Zeph/.test(r.title||r.name||''));
const writer=(page,data)=>page.evaluate(async data=>{
 const r=await fetch('/api/writer',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
 const json=await r.json();if(!r.ok)throw Error(json.error?.message||r.status);return json;
},data);
// A place must hold the same rows whichever tests ran before, so each test makes its own documents.
async function clearDocuments(page){
 const {docs}=await writer(page,{op:'catalog'});
 for(const d of docs){
  // Moving to the Trash counts as one more revision.
  if(!d.deleted)await writer(page,{op:'trash',id:d.id,rev:d.rev});
  await writer(page,{op:'purge',id:d.id,rev:d.deleted?d.rev:d.rev+1,confirm:true});
 }
}
async function makeDocument(page,title,extra={},change={}){
 const {note,meta}=await writer(page,{op:'new',title,...extra});
 return (await writer(page,{op:'save',id:note.id,rev:note.rev,title,body:'Zeph words',meta:{...meta,...change},checkpoint:true})).note;
}

let errors,settings;
test.beforeEach(async({page})=>{
 test.skip(!!process.env.VI_STUDIO_URL,'Requires isolated test database.');
 errors=[];settings={};
 page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
 await page.clock.setFixedTime(new Date(2026,11,25,10,0));
 await page.route('**/api/settings',async route=>{
  if(route.request().method()==='POST')return route.fulfill({json:{ok:true,dashboard_preferences:{}}});
  const response=await route.fetch();
  return route.fulfill({response,json:{...await response.json(),selected_model:'cloud-test',dashboard_preferences:{weather_location:PLACE},...settings}});
 });
 await page.route('**/api/models',r=>r.fulfill({json:{models:MODELS}}));
 await page.route('**/api/chat/access',r=>r.fulfill({json:{ready:true,locked:false,vault_exists:true,vault_locked:false,openwebui_credential_saved:true}}));
 await page.route(/\/api\/ear(\?.*)?$/,r=>r.fulfill({json:{state:'off',message:'',unknown_words:[],actions:[],sequence:0,version:1}}));
 await page.route('**/api/ops',r=>r.fulfill({json:{services:Object.fromEntries(['Ollama','Open WebUI','Kokoro','Whisper','Vosk','Vi Bridge'].map(n=>[n,'Offline'])),readonly:true,mode:'keep',busy:false}}));
 await page.route('**/api/voice/voices',r=>r.fulfill({json:{voices:['af_heart']}}));
 await page.route('**/api/weather?*',r=>r.fulfill({json:FORECAST}));
 await page.route('**/api/games',r=>r.fulfill({json:GAMES}));
 await page.route('**/api/culture',r=>r.fulfill({json:cultureLibrary({works:WORKS,queue:[WORKS[2].id]})}));
 await page.route(/\/api\/(games|culture)\/cover\//,r=>r.fulfill({contentType:'image/png',body:PIXEL}));
 await page.route(url=>url.pathname==='/api/planner',r=>{
  const mode=new URL(r.request().url()).searchParams.get('mode'),summary={events:1,next:EVENTS[0],reminders:[],open:2,due:1};
  if(r.request().method()==='POST')return r.fulfill({json:{ok:true}});
  const shared={projects:[{id:'assistant:personal',name:'Personal workspace',source:'Assistant'}],categories:[],more:false,summary};
  if(mode==='calendar')return r.fulfill({json:{...shared,events:EVENTS,tasks:[]}});
  if(mode==='tasks')return r.fulfill({json:{...shared,items:TASKS}});
  if(mode==='missed')return r.fulfill({json:{events:EVENTS}});
  if(mode==='history')return r.fulfill({json:{history:[{seq:1,item:'t1',title:'Zeph errand',action:'Created',at:'2026-12-24T12:00:00'}],more:false}});
  return r.fulfill({json:summary});
 });
 await page.route('**/api/projects',async r=>{
  if(r.request().method()!=='GET')return r.fallback();
  const response=await r.fetch(),{projects}=await response.json();
  return r.fulfill({response,json:{projects:[...projects.filter(p=>p.id==='personal'),...mine(projects)]}});
 });
 await page.route('**/api/writer',async r=>{
  if(r.request().postDataJSON().op!=='catalog')return r.fallback();
  const response=await r.fetch(),json=await response.json(),roots=mine(json.nodes),kept=new Set(roots.map(n=>n.id));
  for(let size=-1;size!==kept.size;){size=kept.size;for(const n of json.nodes)if(kept.has(n.parent))kept.add(n.id)}
  return r.fulfill({response,json:{...json,nodes:json.nodes.filter(n=>kept.has(n.id)),docs:mine(json.docs)}});
 });
 await page.route('**/api/game-master',r=>{
  const b=r.request().postDataJSON();
  if(['start','time','contexts'].includes(b.op))return r.continue();
  if(b.op==='models')return r.fulfill({json:{models:['cloud-test'],playersVersion:2}});
  if(b.op==='exam')return r.fulfill({json:{question:'Question '+b.n,answer:'An answer',expected:'The expected one',verdict:'right',reason:'Because.',total:2,next:b.n<2?b.n+1:null}});
  if(b.op==='turn')return r.fulfill({json:{narration:'Rain on the landing pad.',choices:['Zeph choice','Zeph wait'],dialogue:[],world:{location:'Landing pad'},
   ...(b.context?.dossier?{time:b.context.time||{minute:1080,shift:0,world:'Taris',done:[],deadlines:[],label:'Day 1 · 18:00 · Taris'}}:{})}});
  return r.fulfill({status:502,json:{error:{code:'gm_plot',message:'None.'}}});
 });
});
test.afterEach(async({page})=>{await page.unrouteAll({behavior:'ignoreErrors'});expect(errors).toEqual([])});

const start=async page=>{await page.goto('/');await expect(page.locator('#vi-pocket')).toBeVisible();await expect(page.getByRole('button',{name:'Search',exact:true})).toBeVisible()};
const seedLayout=(page,rows)=>page.addInitScript(rows=>{localStorage.removeItem('vi.dashboard.layout.v3');localStorage.setItem('vi.dashboard.layout.v2',JSON.stringify(rows))},
 [...rows,...IDS.filter(id=>!rows.some(r=>r.id===id)).map(id=>({id,hidden:true}))]);
const seedCampaigns=(page,list=CAMPAIGNS)=>page.addInitScript(list=>{
 if(sessionStorage.getItem('campaigns'))return;sessionStorage.setItem('campaigns','1');
 localStorage.setItem('vi-studio-gm-v1',JSON.stringify({v:1,campaigns:list,current:null}));
},list);
const unfoldAll=async(page,scope)=>{
 for(let i=0;i<3;i++){await page.evaluate(scope=>document.querySelectorAll(scope+' details').forEach(d=>{d.open=true}),scope);await page.waitForTimeout(150)}
};

test('The inventory names a control that is gone, hidden or renamed, and follows one that moved',async({page})=>{
 await page.setContent('<main><button title="Search (Ctrl+X)" aria-label="Search">S</button><a href="#a">Zeph novel · 3 days</a><details><summary>More 12</summary><input aria-label="Inside"></details><button hidden>Never</button><p>Text</p></main><dialog><button>Close</button></dialog>');
 const before=await controlsOf(page);
 expect(before).toEqual([{role:'button',name:'Search',shortcut:'Ctrl+X'},{role:'link',name:'* day',shortcut:''},{role:'summary',name:'More *',shortcut:''}]);
 expect(await controlsOf(page,page.locator('details'))).toEqual([before[2]]);
 const all={here:before};
 expect(lost(all,'here',before)).toEqual([]);
 await page.locator('button').first().evaluate(b=>{b.style.display='none'});
 expect(lost(all,'here',await controlsOf(page))).toEqual(['button "Search" (Ctrl+X)']);
 // Moved on purpose: no longer asked for here, but asked for there, under its new name.
 all.here=[{...before[0],movedTo:{place:'there',name:'Find'}},...before.slice(1)];all.there=[];
 expect(lost(all,'here',await controlsOf(page))).toEqual([]);
 expect(lost(all,'there',[])).toEqual(['button "Find" (Ctrl+X)']);
 expect(lost(all,'there',[{role:'button',name:'Find',shortcut:'Ctrl+X'}])).toEqual([]);
 // Two buttons of the same name are two controls.
 expect(lost({here:[before[0],before[0]]},'here',[before[0]])).toEqual(['button "Search" (Ctrl+X)']);
 expect(mask('Fri 25 Dec, 10:30 AM · Zeph lunch')).toBe('*');
 expect([mask('Trash 1 item'),mask('Trash 12 items')]).toEqual(['Trash * item','Trash * item']);
});

test('Sign-in screen',async({page})=>{
 await page.route('**/api/chat/access',r=>r.fulfill({json:{locked:true,vault_exists:true,vault_locked:true,ready:false}}));
 await page.route('**/api/presence',r=>r.fulfill({json:{}}));
 await page.goto('/#ui-test');await page.reload();
 await page.locator('#vi-entry summary').click();await expect(page.locator('#startup-services')).toBeVisible();
 await checkInventory(page,'Sign-in screen',page.locator('#vi-entry'));
});

test('Navigation and bottom buttons',async({page})=>{
 await page.addInitScript(()=>localStorage.setItem('vi.music.player.v1',JSON.stringify({queue:[{id:'a'.repeat(32),title:'Zeph song',artist:'Zeph band',album:'Zeph album'}],current:'a'.repeat(32),volume:.5})));
 await start(page);
 await expect(page.locator('#music-slot .mp-track-title')).toHaveText('Zeph song');
 await checkInventory(page,'Pages navigation',page.locator('.shell-header'));
 await checkInventory(page,'Bottom buttons',page.locator('#vi-dock'));
 await page.locator('#music-slot').getByRole('button',{name:'Volume',exact:true}).click();
 await checkInventory(page,'Bottom buttons, music volume',page.locator('#music-slot'));
 await page.keyboard.press('Escape');
 await page.locator('#watcher-mode').click();
 await checkInventory(page,'Bottom buttons, monitor display menu',page.getByRole('menu'));
});

for(const size of ['small','medium','large'])test('Dashboard tiles, '+size,async({page})=>{
 test.setTimeout(120_000);
 await seedCampaigns(page);
 await page.setViewportSize({width:1920,height:1080});
 await start(page);
 const {note,meta}=await writer(page,{op:'new',title:'Zeph page'});
 await writer(page,{op:'save',id:note.id,rev:note.rev,title:'Zeph page',body:'Zeph words',meta});
 const all=[];
 for(const id of IDS){
  await seedLayout(page,[{id,size,side:'left',hidden:false}]);
  await openHome(page);
  await expect(tile(page,id)).toHaveAttribute('data-size',size);
  await expect(tile(page,id)).toHaveAttribute('data-state','ready');
  await page.waitForTimeout(200);
  all.push(...await controlsOf(page,tile(page,id)));
 }
 await writer(page,{op:'trash',id:note.id,rev:(await writer(page,{op:'get',id:note.id})).note.rev});
 compareInventory('Dashboard, tiles, '+size,all);
});

test('Dashboard: tile menus, gallery and message bar',async({page})=>{
 test.setTimeout(90_000);
 await start(page);
 await checkInventory(page,'Dashboard, message bar',page.locator('.daily-bar'));
 const all=[];
 for(const id of IDS){
  await seedLayout(page,[{id,size:'medium',side:'left',hidden:false}]);
  await openHome(page);await expect(tile(page,id)).toHaveAttribute('data-state','ready');
  await page.getByRole('button',{name:'More actions for '+TILES[id],exact:true}).focus();await page.keyboard.press('Enter');
  const menu=page.locator('.dw-menu:popover-open');await expect(menu).toBeVisible();
  all.push(...(await controlsOf(page,menu)).map(c=>({...c,name:TILES[id]+': '+c.name})));
 }
 compareInventory('Dashboard, tile menus',all);
 await page.keyboard.press('Escape');
 await page.getByRole('button',{name:'Customize',exact:true}).click();
 await expect(page.getByRole('region',{name:'Widget gallery'})).toBeVisible();
 await checkInventory(page,'Dashboard, widget gallery',page.locator('#main-content'));
 await page.keyboard.press('Escape');
 const add=page.locator('#dashboard-compose').getByRole('button',{name:'Add',exact:true});
 await add.click();
 await checkInventory(page,'Dashboard, Add menu',page.getByRole('menu',{name:'Add'}));
 await page.getByRole('menuitem',{name:'Emoji',exact:true}).click();
 await checkInventory(page,'Emoji picker, first page',page.locator('#emoji-picker nav'));
});

const say=(id,role,content,more={})=>({id,role,content,model_id:'cloud-test',status:'complete',cut:false,active_version:0,tool_actions:[],versions:[],...more});
async function conversation(page,messages,project='personal'){
 const chat={id:'made-up',title:'Zeph tides',model_id:'cloud-test',project_id:project,color:'',created_at:'2026-12-25T09:00:00',updated_at:'2026-12-25T09:00:00',messages};
 await page.route('**/api/chats?*',r=>r.fulfill({json:{chats:messages?[{...chat,messages:undefined,message_count:messages.length,last_message:''}]:[]}}));
 await page.route('**/api/chats/made-up',r=>r.fulfill({json:{chat}}));
 await start(page);await go(page,'assistant');
 if(messages)await page.locator('[data-chat-id="made-up"]').click();
 await page.getByRole('combobox',{name:'Select a model'}).selectOption('cloud-test');
}
test('Assistant, empty',async({page})=>{
 await conversation(page,null);
 await checkInventory(page,'Assistant, empty',page.locator('#main-content'));
 await page.locator('#composer').getByRole('button',{name:'Add',exact:true}).click();
 await checkInventory(page,'Assistant, Add menu',page.getByRole('menu',{name:'Add'}));
});
test('Assistant with messages, its drawers and a cut answer',async({page})=>{
 const versions=[{version_index:0,content:'The sea rises.'},{version_index:1,content:'The sea rises twice.'}];
 await conversation(page,[say(1,'user','What are tides?'),say(2,'assistant','The sea rises.\n\n```js\nlet a=1;\n```',{versions}),say(3,'user','And now?'),say(4,'assistant','It fa',{cut:true})]);
 await expect(page.getByRole('button',{name:'Continue',exact:true})).toBeVisible();
 await checkInventory(page,'Assistant, messages and cut answer',page.locator('#main-content'));
 await page.locator('.chat-row .chat-more').first().click();await expect(page.locator('#row-options')).toBeVisible();
 await checkInventory(page,'Assistant, conversation drawer',page.locator('#row-options'));
 await page.keyboard.press('Escape');
 await page.locator('.message.user').first().hover();
 await page.locator('.message.user').first().getByRole('button',{name:/edit/i}).click();
 await checkInventory(page,'Assistant, editing a message',page.locator('#chat-messages'));
});
test('Assistant project, its settings and the question before sharing',async({page})=>{
 await start(page);
 const {project}=await page.evaluate(()=>fetch('/api/projects',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:'Zeph project'})}).then(r=>r.json()));
 await conversation(page,[say(1,'user','One'),say(2,'assistant','Whole.')],project.id);
 await page.locator('[data-history-tab=projects]').click();
 await expect(page.locator('[data-project-id="'+project.id+'"]')).toBeVisible();
 await checkInventory(page,'Assistant, list of projects',page.locator('#vi-history-panel'));
 await page.locator('[data-project-id="'+project.id+'"]').click();
 await expect(page.locator('[data-chat-id="made-up"]')).toBeVisible();
 await checkInventory(page,'Assistant, project',page.locator('#main-content'));
 await page.evaluate(id=>globalThis.editProject(id),project.id);
 const dialog=page.getByRole('dialog',{name:'Project settings'});await expect(dialog).toBeVisible();
 await checkInventory(page,'Assistant, project settings',dialog);
 await page.keyboard.press('Escape');await expect(dialog).toHaveCount(0);
 await page.locator('[data-chat-id="made-up"]').first().click();
 await page.route('**/api/projects/'+project.id+'/cloud*',r=>r.fulfill({json:{ask:true}}));
 await page.route('**/api/chat/stream',r=>r.fulfill({status:409,json:{error:{code:'project_share_needed',message:'Choose.'}}}));
 await page.locator('#message-input').fill('Describe the harbour');await page.locator('#send-button').click();
 const ask=page.getByRole('dialog',{name:'Share this project with cloud models?'});await expect(ask).toBeVisible();
 await checkInventory(page,'Assistant, question before a project is shared',ask);
 await ask.getByRole('button',{name:'Cancel'}).click();
});
test('Assistant voice chat',async({page})=>{
 await page.addInitScript(()=>{navigator.mediaDevices.getUserMedia=async()=>{
  const context=new AudioContext();await context.resume();const out=context.createMediaStreamDestination(),tone=context.createOscillator();tone.connect(out);tone.start();return out.stream}});
 await conversation(page,null);
 await page.locator('#vi-talk').click();
 await expect(page.locator('#voice-panel')).toBeVisible();await expect(page.locator('#talk-banner')).toBeVisible();
 await checkInventory(page,'Assistant, voice chat',page.locator('#main-content'));
 await page.locator('#talk-focus').click();
 await checkInventory(page,'Assistant, voice chat focus',page.locator('#voice-focus'));
 await page.keyboard.press('Space');
 await checkInventory(page,'Assistant, voice chat focus, microphone off',page.locator('#voice-focus'));
 await page.keyboard.press('Escape');await page.locator('#talk-unmute').click();
 await page.locator('#voice-cancel').click();
});

const openWriter=async page=>{await go(page,'writer');await expect(page.locator('#notes .writer-hub-head')).toBeVisible()};
const shelf=(page,name)=>page.locator('#writer-navigation').getByRole('button',{name:new RegExp('^'+name+', ')}).click();
test('Writer',async({page})=>{
 test.setTimeout(120_000);
 await start(page);
 await clearDocuments(page);
 const project=(await writer(page,{op:'project',name:'Zeph novel',kind:'Novel'})).node;
 const folder=(await writer(page,{op:'universe',name:'Zeph shelf'})).node,noteFolder=(await writer(page,{op:'noteFolder',name:'Zeph drawer'})).node;
 const make=(...rest)=>makeDocument(page,...rest);
 const chapter=await make('Zeph chapter',{node:project},{type:'Text'}),scene=await make('Zeph scene',{node:project},{type:'Scene'}),hero=await make('Zeph hero',{node:project},{type:'Character'});
 const plain=await make('Zeph note');await make('Zeph old',{},{status:'Archived'});
 const bin=await make('Zeph bin');await writer(page,{op:'trash',id:bin.id,rev:bin.rev});
 const main=page.locator('#main-content');
 await openWriter(page);
 await checkInventory(page,'Writer, home',main);
 for(const name of ['Quick Notes','Projects','World & Files','Archive','Trash']){
  await shelf(page,name);await expect(page.locator('#wrows')).toBeVisible();await page.waitForTimeout(150);
  await checkInventory(page,'Writer, '+name,main);
 }
 for(const [id,name] of [[project,'project'],[folder,'folder of projects'],[noteFolder,'folder of notes']]){
  await page.evaluate(id=>noteGuard.openFolder(id),id);await expect(page.locator('#notes h1')).toContainText('Zeph');await page.waitForTimeout(150);
  await checkInventory(page,'Writer, '+name,main);
 }
 await page.locator('#notes .wcolor').first().click();await expect(page.locator('.color-drawer:popover-open .color-swatch').first()).toBeVisible();
 await checkInventory(page,'Writer, choice of a color',page.locator('.color-drawer:popover-open'));await page.keyboard.press('Escape');
 const open=async doc=>{await page.evaluate(id=>noteGuard.openNote(id),doc.id);await expect(page.locator('#notes [aria-label=Title]')).toHaveValue(doc.title);await page.waitForTimeout(150)};
 await open(chapter);await checkInventory(page,'Writer, editor',main);
 const options=page.getByRole('button',{name:'Document options',exact:true}),drawer=page.locator('#wmenu');
 await options.click();await expect(drawer).toBeVisible();await checkInventory(page,'Writer, document options',drawer);
 await drawer.getByRole('button',{name:'Details & word goal'}).click();await expect(page.locator('#wside')).toContainText('Word goal');
 await checkInventory(page,'Writer, document details',page.locator('#wside'));
 await page.locator('#whistoryButton').click();await expect(page.locator('#wside').getByRole('checkbox',{name:'Select all versions'})).toBeVisible();
 await checkInventory(page,'Writer, versions',page.locator('#wside'));
 await page.getByRole('button',{name:'Edit blocks'}).click();await expect(page.getByRole('button',{name:'Edit plain text'})).toBeVisible();
 await checkInventory(page,'Writer, editor in blocks',main);
 await page.getByRole('button',{name:'Edit plain text'}).click();
 await page.locator('#notes [data-wact=focusMode]').first().click();await page.waitForTimeout(300);
 await checkInventory(page,'Writer, focus mode');
 await page.keyboard.press('Escape');
 await open(scene);await page.getByRole('button',{name:'Scene details'}).click();await checkInventory(page,'Writer, scene and its details',main);
 await open(hero);await unfoldAll(page,'#notes');await checkInventory(page,'Writer, character sheet',main);
 await open(plain);await checkInventory(page,'Writer, quick note',main);
 await page.locator('#notes .writer-actions').getByRole('button',{name:'Move to Trash'}).click();
 await expect(page.locator('#paper')).toBeVisible();await checkInventory(page,'Writer, dialog before the Trash',page.locator('#paper'));
 await page.locator('#paper').getByRole('button',{name:'Cancel'}).click();
 await page.locator('#notes [data-wact=assist]').first().click();await page.waitForTimeout(300);
 await checkInventory(page,'Writer, edit with Vi');
});

const act=(page,name,id)=>page.locator('#gm-root [data-act="'+name+'"]'+(id===undefined?'':'[data-id="'+id+'"]')).first();
const openGames=async page=>{await go(page,'game-master');await expect(page.locator('#gm-root [data-act=new]')).toBeVisible()};
async function clearCampaigns(page){
 await page.evaluate(async path=>{
  for(const x of (await (await fetch(path)).json()).items)if(!x.deleted)
   await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({op:'delete',id:x.id,rev:x.rev})});
 },'/api/game-master/campaigns');
}
test.describe('Game Master',()=>{
 test.beforeEach(async({page})=>{await page.goto('/');await expect(page.locator('#vi-pocket')).toBeVisible();await clearCampaigns(page);await page.evaluate(()=>localStorage.removeItem('vi-studio-gm-v1'))});
 test.afterEach(async({page})=>{await page.evaluate(()=>localStorage.removeItem('vi-studio-gm-v1'));await clearCampaigns(page)});
 const root=page=>page.locator('#gm-root');

 test('home, settings and edit views',async({page})=>{
  test.setTimeout(90_000);
  await seedCampaigns(page);await page.reload();await expect(page.locator('#vi-pocket')).toBeVisible();await openGames(page);
  await unfoldAll(page,'#gm-root');
  await checkInventory(page,'Game Master, home',root(page));
  const home=async()=>{await act(page,'home').click();await unfoldAll(page,'#gm-root')};
  // The options of a card are a small menu: opened all at once, they cover each other.
  const press=(name,id)=>act(page,name,id).evaluate(b=>b.click());
  await press('edit-run','zeph1');await checkInventory(page,'Game Master, edit a campaign',root(page));await home();
  await press('edit-stock','starwars');await checkInventory(page,'Game Master, edit a game',root(page));await home();
  await press('add-setting');await unfoldAll(page,'#gm-root');await checkInventory(page,'Game Master, add a game',root(page));await home();
  await press('contexts-open');await unfoldAll(page,'#gm-root');await checkInventory(page,'Game Master, starting situations',root(page));await home();
  await press('exam-open');await expect(page.locator('[data-exam=model]')).toHaveValue('cloud-test');
  await act(page,'exam-run').click();await expect(page.locator('.gm-exam-row')).toHaveCount(2);await unfoldAll(page,'#gm-root');
  await checkInventory(page,'Game Master, exam',root(page));
 });

 for(const [world,title] of [['starwars','Star Wars'],['dnd','Dungeons & Dragons'],['middle','Middle-Earth'],['cyberpunk','Cyberpunk']])test('creation, '+title,async({page})=>{
  test.setTimeout(60_000);
  const place='Game Master, '+title+', ';
  await openGames(page);await act(page,'preset',world).click();
  await checkInventory(page,place+'era',root(page));
  await act(page,'era').click();await checkInventory(page,place+'role',root(page));
  await act(page,'role-gm').click();await checkInventory(page,place+'story as Game Master',root(page));
  await act(page,'role-back').click();
  await act(page,'role-player').click();await checkInventory(page,place+'story as Player',root(page));
  await act(page,'hero').click();await expect(page.locator('[data-hero]')).toBeVisible();
  await page.locator('[data-hero]').fill('Zeph hero');
  await checkInventory(page,place+'character',root(page));
 });

 test('"Your start", a new session and a check',async({page})=>{
  test.setTimeout(60_000);
  await openGames(page);await act(page,'preset','starwars').click();
  await page.locator('#gm-root article',{hasText:'Old Republic'}).locator('[data-act=era]').click();
  await act(page,'role-player').click();await page.locator('[data-brief=provider]').selectOption('ollama');
  await page.locator('[data-brief=period]').selectOption("Revan's Empire");
  await act(page,'hero').click();await act(page,'class','smuggler').click();await page.locator('[data-hero]').fill('Zeph hero');
  await act(page,'begin').click();await expect(page.locator('[data-start-line]').first()).toBeVisible();
  await expect(act(page,'start-play')).toBeEnabled();
  await checkInventory(page,'Game Master, Your start',root(page));
  await act(page,'start-play').click();await expect(root(page)).toContainText('Rain on the landing pad.');
  await unfoldAll(page,'#gm-root');
  await checkInventory(page,'Game Master, session of a dated period',root(page));
  await page.locator('.gm-tabs [data-act=panel][data-id=cheats]').click();await expect(act(page,'time-skip')).toBeVisible();
  await checkInventory(page,'Game Master, session of a dated period, cheats',root(page));
  await page.locator('[data-gm-draft=action]').fill('I dodge.');await act(page,'play').click();
  await expect(act(page,'resolve')).toBeVisible();
  await checkInventory(page,'Game Master, session with a check',root(page));
 });

 test('session with each panel',async({page})=>{
  test.setTimeout(60_000);
  await seedCampaigns(page);await page.reload();await expect(page.locator('#vi-pocket')).toBeVisible();await openGames(page);
  await act(page,'resume').click();await expect(page.locator('.gm-session')).toBeVisible();
  for(const id of await page.locator('.gm-tabs [data-act=panel]').evaluateAll(all=>all.map(b=>b.dataset.id))){
   const tab=page.locator('.gm-tabs [data-act=panel][data-id="'+id+'"]');
   if(await tab.getAttribute('aria-pressed')!=='true')await tab.click();
   await expect(tab).toHaveAttribute('aria-pressed','true');await unfoldAll(page,'#gm-root');
   await checkInventory(page,'Game Master, session, '+id,root(page));
  }
  await page.locator('.gm-tabs [data-act=memory]').click();await expect(page.locator('dialog[open]')).toBeVisible();
  await checkInventory(page,'Game Master, memory');
 });

 test('session as Game Master',async({page})=>{
  await openGames(page);await act(page,'preset','starwars').click();await act(page,'era').click();await act(page,'role-gm').click();
  await act(page,'host-start').click();await expect(page.locator('.gm-session')).toBeVisible();
  await unfoldAll(page,'#gm-root');await checkInventory(page,'Game Master, hosted session',root(page));
  await act(page,'host-manual').click();await checkInventory(page,'Game Master, hosted session, manual players',root(page));
 });
});

test('Builder and the five Settings categories',async({page})=>{
 test.setTimeout(60_000);
 await start(page);await go(page,'library');await expect(page.locator('#view')).toBeVisible();
 await expect(page.locator('#primary-nav [data-route=library]')).toHaveAttribute('aria-current','page');
 await checkInventory(page,'Builder, with the navigation',page.locator('.workspace'));
 await go(page,'settings');
 for(const name of ['Appearance','Assistant','Connections','Workplace and data','Vi Core']){
  await page.getByRole('tab',{name,exact:true}).click();
  await expect(page.getByRole('tabpanel',{name,exact:true}).locator('.settings-fold').first()).toBeVisible();
  await page.waitForTimeout(400);await unfoldAll(page,'#view');
  await checkInventory(page,'Settings, '+name,page.locator('#main-content'));
 }
});

test('Windows opened from the bottom buttons',async({page})=>{
 test.setTimeout(90_000);
 await start(page);await clearDocuments(page);await makeDocument(page,'Zeph note');
 await press(page.locator('#watcher-open'));await expect(page.locator('#wt-detail')).toBeVisible();await page.waitForTimeout(500);
 await checkInventory(page,'Window, Vi Watcher',page.locator('#wt-detail'));
 await press(page.locator('#watcher-open'));
 await press(dock(page,'Logs'));await expect(page.locator('#vx-log')).toBeVisible();
 await checkInventory(page,'Window, Logs',page.locator('#vx-log'));
 await page.locator('#vx-log').getByRole('button',{name:'Terminal',exact:true}).click();
 await checkInventory(page,'Window, Logs, terminal',page.locator('#vx-log'));
 await press(dock(page,'Logs'));
 await press(dock(page,'Vi'));const vi=page.locator('#ask-vi-panel');await expect(vi).toBeVisible();
 await expect(vi.locator('select').first().locator('option[value="cloud-test"]')).toHaveCount(1);await vi.locator('select').first().selectOption('cloud-test');
 await checkInventory(page,'Window, Vi',vi);
 await page.route('**/api/widget/stream',r=>r.fulfill({contentType:'text/event-stream',body:'data: '+JSON.stringify({type:'delta',text:'Sure.'})+'\n\ndata: '+JSON.stringify({type:'done',status:'complete',model:'cloud-test',cut:false})+'\n\n'}));
 await vi.getByLabel('Message Vi',{exact:true}).fill('Hello');await page.keyboard.press('Enter');
 await expect(vi.locator('.vi-message.reply')).toContainText('Sure.');await expect(vi.getByRole('button',{name:'Continue in Assistant'})).toBeEnabled();
 await checkInventory(page,'Window, Vi, with an answer',vi);
 await press(dock(page,'Vi'));
 await press(dock(page,'Quick Note'));const note=page.locator('#pocket-panel');await expect(note).toBeVisible();
 await checkInventory(page,'Window, Quick Note',note);
 await note.getByRole('button',{name:'New note'}).click();await expect(page.locator('.pocket-note')).toHaveCount(1);
 await checkInventory(page,'Window, a note',page.locator('.pocket-note'));
 await note.getByRole('button',{name:'My notes'}).click();await expect(note.getByLabel('Find a note')).toBeVisible();
 await checkInventory(page,'Window, Quick Note, my notes',note);
 await press(dock(page,'Quick Note'));
 await press(dock(page,'Search'));const search=page.getByRole('dialog',{name:'Global search'});await expect(search).toBeVisible();
 await checkInventory(page,'Window, Global search',search);await page.keyboard.press('Escape');
 await press(dock(page,'Open music library'));await expect(page.locator('#music-panel')).toBeVisible();
 const music=page.locator('#music-panel');
 await checkInventory(page,'Window, music library',music);
 await music.getByRole('button',{name:'Folders',exact:true}).click();await expect(music.getByLabel('Folder path')).toBeVisible();
 await checkInventory(page,'Window, music library, folders',music);
 await music.getByRole('button',{name:'Tracks',exact:true}).click();await expect(music.locator('#mp-search')).toBeVisible();
 await checkInventory(page,'Window, music library, tracks',music);
});

test('Windows opened from the tiles',async({page})=>{
 test.setTimeout(120_000);
 await start(page);await clearDocuments(page);await makeDocument(page,'Zeph note');
 const open=async(id,name)=>{
  await seedLayout(page,[{id,size:'medium',side:'left',hidden:false}]);await openHome(page);
  await expect(tile(page,id)).toHaveAttribute('data-state','ready');
  await tile(page,id).locator('h3').getByRole('button').click();
  const dialog=page.getByRole('dialog',{name});await expect(dialog).toBeVisible();await page.waitForTimeout(400);return dialog;
 };
 for(const [id,name] of [['weather','Weather'],['briefing','Daily Briefing'],['note','Quick Note']])await checkInventory(page,'Window from a tile, '+name,await open(id,name));
 const planner=await open('planner','Planner & Tasks');
 for(const tab of ['Calendar','Tasks','Missed','History']){
  await planner.getByRole('button',{name:tab,exact:true}).click();await page.waitForTimeout(300);await unfoldAll(page,'.pl-dialog');
  await checkInventory(page,'Window, Planner, '+tab,planner);
 }
 await planner.getByRole('button',{name:'Tasks',exact:true}).click();await planner.getByRole('button',{name:'+ Task',exact:true}).click();
 await checkInventory(page,'Window, Planner, new task',planner.locator('.pl-editor'));
 await planner.getByRole('button',{name:'Cancel',exact:true}).click();
 await planner.getByRole('button',{name:'Calendar',exact:true}).click();await planner.getByRole('button',{name:'+ Event',exact:true}).click();
 await checkInventory(page,'Window, Planner, new event',planner.locator('.pl-editor'));
 const loulou=await open('loulou','LouLou Tracker');
 for(const tab of ['Today','Week','Health']){await loulou.getByRole('button',{name:tab,exact:true}).click();await checkInventory(page,'Window, LouLou, '+tab,loulou)}
 await loulou.getByRole('button',{name:'Today',exact:true}).click();await loulou.getByRole('button',{name:'+ Meal',exact:true}).click();
 await checkInventory(page,'Window, LouLou, new entry',loulou.locator('.lou-editor'));
});

for(const [id,name,file,item] of [['games','Quest Log','games','Zeph quest'],['culture','Culture Corn','culture','Zeph series']])test('Window: '+name,async({page})=>{
 test.setTimeout(90_000);
 await seedLayout(page,[{id,size:'medium',side:'left',hidden:false}]);await openHome(page);
 await expect(tile(page,id)).toHaveAttribute('data-state','ready');await tile(page,id).locator('h3').getByRole('button').click();
 const window=page.locator('.'+file+'-dialog'),frame=page.frameLocator('.'+file+'-dialog iframe'),body=frame.locator('body');
 await expect(frame.locator('#out')).toContainText('Zeph');
 await checkInventory(page,'Window, '+name+', frame',window);
 const tabs=frame.locator('nav').first().locator('button,a');
 for(let i=0;i<await tabs.count();i++){
  await tabs.nth(i).click();await page.waitForTimeout(400);
  await checkInventory(page,'Window, '+name+', '+(await tabs.nth(i).textContent()).trim(),body);
 }
 await tabs.first().click();
 await frame.locator('#out').getByRole('button',{name:new RegExp(item)}).first().click();
 await expect(frame.locator('#dlg')).toBeVisible();
 await checkInventory(page,'Window, '+name+', a card',frame.locator('#dlg'));
 await frame.locator('#dlg').getByRole('button',{name:'Close',exact:true}).click();await expect(frame.locator('#dlg')).toBeHidden();
 await frame.locator('#add').click();await expect(frame.locator('dialog[open]')).toBeVisible();
 await checkInventory(page,'Window, '+name+', add',frame.locator('dialog[open]'));
});
