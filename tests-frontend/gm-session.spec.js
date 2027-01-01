import {Buffer} from 'node:buffer';
import {test,expect} from '@playwright/test';
import {contrasts} from './contrast.js';

// The Game Master session: what it never shows, its picture banner and its three columns. Every hidden word here is made up.
const KEY='vi-studio-gm-v1',CAMPAIGNS='/api/game-master/campaigns',PICTURES='/api/gm-pictures';
const NOW=1700000000000;
const HIDDEN={card:'Zorblax-card',event:'Zorblax-event',goal:'Zorblax-goal',secret:'Zorblax-npcsecret',start:'Zorblax-start',seed:'Zorblax-seed',check:'Zorblax-check',
 truth:'Zorblax-truth',foe:'Zorblax-foe',wants:'Zorblax-wants',clue:'Zorblax-clue',lead:'Zorblax-lead'};
const PLOT=Buffer.from(JSON.stringify({truth:HIDDEN.truth,antagonist:{name:HIDDEN.foe,wants:HIDDEN.wants},clues:[HIDDEN.clue],falseLead:HIDDEN.lead})).toString('base64');
const sheet=(extra={})=>({name:'Ona Vesh',arch:'smuggler',species:'Human',gender:'Female',bio:'A pilot without a ship.',attrs:{might:2,reflex:3,grit:2,wits:2,presence:2,insight:2},
 skills:{},hp:10,hpMax:10,inv:[{id:'medpac',qty:2}],credits:50,meters:{light_dark:0,attention:0},...extra});
const npc={name:'Captain Vell',attitude:'wary',relationship:'Owes you a favor',lastInteraction:'Met at the hangar'};
const turn=(i,extra={})=>({t:NOW+i,action:'I wait by the door '+i+'.',narration:'The hangar is quiet, night '+i+'.',choices:['Look around','Wait'],dialogue:[],...extra});
const campaign=(id,extra={})=>({id,name:'Night run '+id,created:NOW,lastPlayedAt:NOW,provider:'ollama',model:'local',journal:[],
 setup:{world:'starwars',era:['Old Republic'],dossier:'starwars-mandalorian-wars',profile:{role:'player',period:'Mandalorian Wars',provider:'ollama'},tone:'epic',duration:'campaign'},
 worldState:{location:'Hangar nine',environment:'Cold and dark',objective:'Find the pilot',keys:['Red key'],factions:['Dock guild'],clock:2,npcs:[npc],time:{label:'Day 1 · 18:00 · Taris',minute:1080,done:[],deadlines:[]}},
 scene:[turn(1),turn(2)],sheet:sheet(),...extra});

const root=page=>page.locator('#gm-root');
const act=(page,name,id)=>page.locator('#gm-root [data-act="'+name+'"]'+(id===undefined?'':'[data-id="'+id+'"]')).first();
const local=page=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)),KEY);
const saved=async(page,id)=>(await local(page)).campaigns.find(c=>c.id===id);
const show=async(page,id)=>{const b=page.locator('.gm-tabs [data-act="panel"][data-id="'+id+'"]');if(await b.getAttribute('aria-pressed')!=='true')await b.click();await expect(b).toHaveAttribute('aria-pressed','true')};
async function clear(page){
 await page.evaluate(async([campaigns,pictures])=>{
  for(const x of (await (await fetch(campaigns)).json()).items)if(!x.deleted)
   await fetch(campaigns,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({op:'delete',id:x.id,rev:x.rev})});
  for(const slot of Object.keys((await (await fetch(pictures)).json()).pictures))
   await fetch(pictures,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({op:'remove',slot})});
 },[CAMPAIGNS,PICTURES]);
}
async function home(page){
 await page.reload();await expect(page.locator('#vi-pocket')).toBeVisible();
 await page.evaluate(()=>window.viCore.run('/go game-master'));await expect(root(page)).toBeVisible();
}
async function enter(page,id){
 await act(page,'resume').or(act(page,'open',id)).first().waitFor();
 await page.locator('#gm-root :is([data-act="open"],[data-act="resume"])[data-id="'+id+'"]').first().evaluate(b=>b.click());
 await expect(page.locator('.gm-session')).toBeVisible();
}
async function play(page,campaigns,id=campaigns[0].id,extra={}){
 await page.evaluate(([key,state])=>localStorage.setItem(key,JSON.stringify(state)),[KEY,{v:1,campaigns,current:null,...extra}]);
 await home(page);await enter(page,id);
}

let problems,models;
test.beforeEach(async({page})=>{
 problems=[];models=['local'];page.on('pageerror',e=>problems.push(e.message));page.on('dialog',d=>d.accept());
 await page.route('**/api/game-master',async r=>{
  const b=r.request().postDataJSON();
  if(['start','time','contexts'].includes(b.op))return r.continue();
  if(b.op==='models')return r.fulfill({json:{models,playersVersion:2}});
  if(b.op==='turn')return r.fulfill({json:{narration:'Rain on the landing pad.',choices:['Look around','Wait'],dialogue:[],world:{location:'Landing pad'},time:b.context.time}});
  return r.fulfill({status:502,json:{error:{code:'gm_plot',message:'None.'}}});
 });
 await page.setViewportSize({width:1366,height:768});await page.goto('/');
 await expect(page.locator('#vi-pocket')).toBeVisible();await clear(page);
 await page.evaluate(key=>{localStorage.removeItem(key);localStorage.removeItem('vi-studio-gm-panel-widths');localStorage.removeItem('vi.appearance')},KEY);
});
test.afterEach(async({page})=>{
 await page.unrouteAll({behavior:'ignoreErrors'});
 await page.evaluate(key=>{localStorage.removeItem(key);localStorage.removeItem('vi-studio-gm-panel-widths');localStorage.removeItem('vi.appearance')},KEY);
 await clear(page);expect(problems).toEqual([]);
});

test('A session never shows what is hidden, except in the two closed drawers of Cheats',async({page})=>{
 test.setTimeout(60_000);
 const base=campaign('hidden'),world=base.worldState;
 const secrets={...world,npcs:[{...npc,goal:HIDDEN.goal,secret:HIDDEN.secret}],seeds:[{text:HIDDEN.seed,turn:1}],gm_only:{cards:[HIDDEN.card]},
  time:{...world.time,upcoming:[{id:'later',name:HIDDEN.event}],next:{name:HIDDEN.event}}};
 await play(page,[{...base,worldState:secrets,plot:PLOT,secret:{about:HIDDEN.check,noticed:false},gm_only:{cards:[{truth:HIDDEN.card}]},
  setup:{...base.setup,gm_only:HIDDEN.card,start:{world:{name:'Taris',opening:'A dock at night.'},story:{id:HIDDEN.start,name:HIDDEN.start},memory:{id:'m',title:'A memory',text:'An old song.',gm_only:HIDDEN.start}}},
  scene:[turn(1,{previousState:secrets,gm_only:HIDDEN.card}),turn(2,{previousState:secrets})],
  memory:{notes:[],facts:[{kind:'npc',text:'Captain Vell · Goal: '+HIDDEN.goal,t:NOW}]}}]);
 // Text, attributes, tooltips, accessible names and field values of the whole page, the two drawers aside.
 const clean=async where=>{
  const html=await page.evaluate(()=>{
   const copy=document.body.cloneNode(true);copy.querySelectorAll('.gm-npc-goals').forEach(x=>x.remove());
   return copy.innerHTML+[...document.querySelectorAll('input,textarea,select')].map(x=>x.value).join('\n')+document.title;
  });
  expect(html,where).toContain('Captain Vell');expect(html,where).not.toContain('Zorblax');
  expect(await page.locator('body').innerText(),where).not.toContain('Zorblax');
 };
 await clean('first view');
 for(const id of ['character','inventory','npcs','cheats','map','history']){
  await show(page,id);await clean(id);
  const folds=page.locator('.gm-panel-fold');
  for(let i=0;i<await folds.count();i++)await folds.nth(i).click();
  await clean(id+', folds changed');
  for(let i=0;i<await folds.count();i++)await folds.nth(i).click();
  expect(await page.locator('.gm-npc-goals').evaluateAll(all=>all.every(d=>!d.open&&d.closest('[data-panel-key]').dataset.panelKey==='Cheats'))).toBe(true);
 }
 for(const name of ['state-toggle','journal']){await act(page,name).click();await act(page,name).click()}
 await clean('state and journal');
 await act(page,'rules').click();await clean('rules');
 await act(page,'npc-roster').click();await expect(page.locator('dialog[open]')).toBeVisible();await clean('relationships');
 await page.locator('dialog[open] button').first().click();
 await act(page,'memory').click();await expect(page.locator('dialog[open]')).toBeVisible();await clean('memory');
 await page.locator('dialog[open] [data-close]').click();
 await show(page,'cheats');
 const drawers=page.locator('.gm-npc-goals');await expect(drawers.locator('summary')).toHaveText(['NPC goals (spoilers)','Hidden story (spoilers)']);
 for(const drawer of await drawers.all())expect(await drawer.evaluate(d=>d.open)).toBe(false);
 // The drawers hold the goals and the hidden story, and nothing else that is hidden.
 await expect(drawers.first()).toContainText(HIDDEN.goal);
 for(const word of ['truth','foe','wants','clue','lead'])await expect(drawers.last()).toContainText(HIDDEN[word]);
 const inside=(await drawers.allTextContents()).join();
 for(const word of ['card','event','secret','start','seed','check'])expect(inside).not.toContain(HIDDEN[word]);
 // The home card and the campaign's own editor hold nothing either.
 await act(page,'home').click();await expect(page.locator('.gm-home-head')).toBeVisible();
 expect(await page.locator('body').innerHTML()).not.toContain('Zorblax');
 await act(page,'edit-run','hidden').evaluate(b=>b.click());await expect(page.locator('[data-draft-key="name"]')).toBeVisible();
 expect(await page.locator('body').innerHTML()).not.toContain('Zorblax');
});

/* The banner */
async function give(page,slot,color){
 const [data,thumb]=await page.evaluate(color=>['image/png','image/jpeg'].map(type=>{
  const c=Object.assign(document.createElement('canvas'),{width:640,height:360}),x=c.getContext('2d');
  x.fillStyle=color;x.fillRect(0,0,640,360);return c.toDataURL(type).split(',')[1];
 }),color);
 const r=await page.request.post(PICTURES,{data:{op:'set',slot,data,thumb},headers:{Origin:new URL(page.url()).origin}});
 expect(r.ok()).toBe(true);
}
const head=page=>page.locator('.gm-session-head');
const picture=page=>head(page).locator('.gm-picture');
const long='The rain hammers the hangar roof while the dock guild argues over the missing crate. '.repeat(20).slice(0,1600);

test('The banner shows the picture of the period, the campaign, its period and the role',async({page})=>{
 await give(page,'starwars','#00c');await give(page,'starwars-mandalorian-wars','#c00');
 await play(page,[campaign('one'),campaign('gm',{setup:{world:'starwars',era:['Old Republic'],profile:{role:'gm',period:"Revan's Empire",provider:'ollama'}},hostPlayers:[],hostTurns:[]})]);
 await expect(picture(page).locator('img')).toHaveAttribute('src',/starwars-mandalorian-wars(?!.*thumb=1)/);
 await expect(head(page).getByRole('heading',{name:'Night run one'})).toBeVisible();
 await expect(head(page)).toContainText('Mandalorian Wars · Player');
 expect((await head(page).boundingBox()).height).toBeGreaterThan(110);
 // The same picture stays in place when the session is drawn again.
 await picture(page).evaluate(x=>{x.dataset.kept='yes'});await act(page,'rules').click();
 await expect(picture(page)).toHaveAttribute('data-kept','yes');
 // No picture for this period nor its era: the game's.
 await act(page,'home').click();await enter(page,'gm');
 await expect(picture(page).locator('img')).toHaveAttribute('src',/pictures\/starwars\?/);
 await expect(head(page)).toContainText("Revan's Empire · Game Master");
});

test('The banner folds to its title line, for this campaign only, and stays folded',async({page})=>{
 await play(page,[campaign('one'),campaign('two')]);
 const fold=head(page).getByRole('button',{name:'Collapse banner',exact:true});
 await expect(fold).toHaveAttribute('aria-expanded','true');await fold.click();
 const unfold=head(page).getByRole('button',{name:'Expand banner',exact:true});
 await expect(unfold).toHaveAttribute('aria-expanded','false');await expect(unfold).toBeFocused();
 await expect(picture(page)).toHaveCount(0);
 await expect(head(page).getByRole('heading',{name:'Night run one'})).toBeVisible();
 expect((await head(page).boundingBox()).height).toBeLessThan(70);
 expect((await saved(page,'one')).panelFolds).toEqual({Banner:true});
 await home(page);await enter(page,'one');await expect(unfold).toBeVisible();await expect(picture(page)).toHaveCount(0);
 await act(page,'home').click();await enter(page,'two');await expect(fold).toBeVisible();await expect(picture(page)).toBeVisible();
 expect((await saved(page,'two')).panelFolds).toBeUndefined();
 await act(page,'home').click();await enter(page,'one');await unfold.click();await expect(picture(page)).toBeVisible();
});

test('The hero of the next period gets the next picture',async({page})=>{
 await give(page,'starwars-mandalorian-wars','#c00');await give(page,'starwars-revans-empire','#0c0');
 const c=campaign('war');c.worldState={...c.worldState,time:{...c.worldState.time,done:[{id:'malachor',result:'happened'}]}};
 await play(page,[c]);
 await expect(picture(page).locator('img')).toHaveAttribute('src',/mandalorian-wars/);
 await act(page,'carry-hero').click();await expect(page.locator('[data-start-line]').first()).toBeVisible();
 await act(page,'start-play').click();
 await expect(picture(page).locator('img')).toHaveAttribute('src',/revans-empire/);
});

test('An old campaign gets the picture of its game, or the gradient',async({page})=>{
 const old=[campaign('bare',{setup:undefined}),campaign('noera',{setup:{world:'starwars'}}),campaign('gone',{setup:{world:'gone',era:['Lost'],profile:{period:'Lost'}}})];
 await play(page,old);
 for(const c of old){
  await expect(picture(page).locator('svg')).toBeVisible();await expect(picture(page).locator('img')).toHaveCount(0);
  await expect(head(page).getByRole('heading',{name:c.name})).toBeVisible();
  await act(page,'home').click();await enter(page,old[(old.indexOf(c)+1)%3].id);
 }
 await give(page,'starwars','#00c');await home(page);
 for(const id of ['bare','noera']){
  await enter(page,id);await expect(picture(page).locator('img')).toHaveAttribute('src',/pictures\/starwars\?/);await act(page,'home').click();
 }
});

test('With the pictures switched off the session has its title line only',async({page})=>{
 await give(page,'starwars','#00c');const asked=[];
 await page.evaluate(()=>window.viAppearance.set({pictures:false}));
 page.on('request',r=>{if(r.url().includes('/api/gm-pictures'))asked.push(r.url())});
 await play(page,[campaign('one')]);
 await expect(head(page).getByRole('heading',{name:'Night run one'})).toBeVisible();
 await expect(head(page).locator('.gm-banner')).toHaveCount(0);await expect(head(page).locator('[data-act="banner"]')).toHaveCount(0);
 expect((await head(page).boundingBox()).height).toBeLessThan(70);expect(asked).toEqual([]);
});

test('With the banner open, the last narration and the action field are visible together',async({page})=>{
 await play(page,[campaign('one',{scene:[turn(1),turn(2,{narration:long})]})]);
 await expect(picture(page)).toBeVisible();
 const [story,field,dock,narration]=await Promise.all(['.gm-story','[data-gm-draft="action"]','#vi-dock','.gm-turn:last-child .gm-narration'].map(s=>page.locator(s).first().boundingBox()));
 const lines=Math.min(story.y+story.height,narration.y+narration.height)-Math.max(story.y,narration.y);
 // At least four lines of the story, then the field, above the floating buttons, without scrolling.
 await page.screenshot({path:'artifacts/aurora-step-10-player-1366.png'});
 expect(lines).toBeGreaterThan(100);
 expect(field.y).toBeGreaterThanOrEqual(story.y+story.height);
 expect(field.y+field.height).toBeLessThanOrEqual(dock.y);
 await expect(act(page,'play')).toBeInViewport({ratio:1});
});

test('A session resumed with a recap and four choices leaves most of the center to the story',async({page})=>{
 const four=['Read the old man his letter','Look through the office ledger','Watch the freight lift for early movement','Leave to seek serum elsewhere'];
 const recap='Previously\n· The captain answers without looking up.\n· The captain glances toward the corridor.\n· You give your word.\nDay 1 · 18:04 · Taris · Help the captain.';
 await play(page,[campaign('one',{provider:'gemini',model:'local',recap,scene:[turn(1),turn(2,{narration:long,choices:four})]})]);await settled(page);
 for(const [width,height,part] of [[1700,950,.45],[1366,768,.4]]){
  await page.setViewportSize({width,height});const at=width+'x'+height;
  const [story,center]=await Promise.all([rect(page.locator('.gm-story')),rect(page.locator('.gm-play'))]);
  await page.screenshot({path:'artifacts/aurora-step-13-session-'+width+'.png'});
  expect(story.height/center.height,at).toBeGreaterThan(part);
  // One thing scrolls in the center: the story.
  for(const s of ['.gm-play','#main-content'])expect(await page.locator(s).evaluate(x=>x.scrollHeight-x.clientHeight),s+' at '+at).toBeLessThanOrEqual(1);
  const tops=await page.locator('.gm-choices button').evaluateAll(all=>new Set(all.map(x=>Math.round(x.getBoundingClientRect().top))).size);
  expect(tops,at).toBe(1);
 }
 // The recap opens the story: it is read by going up, and takes no place from the last scene.
 await expect(page.locator('.gm-story .gm-recap')).toContainText('You give your word.');
});

/* The three columns */
const panels=(page,side)=>page.locator('.gm-arranged[data-side="'+side+'"]>[data-panel-key]').evaluateAll(all=>all.map(x=>x.dataset.panelKey));
const rect=locator=>locator.first().boundingBox();
const settled=async page=>{await expect(page.locator('[data-gm-model]')).toHaveValue('local');await page.waitForTimeout(100)};

test('A new campaign has the character left, the story in the center, the world right',async({page})=>{
 for(const [width,height] of [[1366,768],[1920,1080]]){
  await page.setViewportSize({width,height});await play(page,[campaign('one')]);await settled(page);
  expect(await panels(page,'left')).toEqual(['Character']);expect(await panels(page,'right')).toEqual(['Map','state','journal']);
  const [left,story,right]=await Promise.all(['.gm-arranged[data-side=left]','.gm-play','.gm-arranged[data-side=right]'].map(s=>rect(page.locator(s))));
  expect(left.x+left.width).toBeLessThanOrEqual(story.x);expect(story.x+story.width).toBeLessThanOrEqual(right.x);
  expect(story.width).toBeGreaterThan(Math.max(left.width,right.width)*1.4);
  // The three columns start together, and the story uses the whole height.
  expect(Math.abs(left.y-story.y)).toBeLessThan(2);expect(Math.abs(right.y-story.y)).toBeLessThan(2);
  const scene=await rect(page.locator('.gm-scene'));expect(Math.abs(scene.height-story.height)).toBeLessThan(3);
 }
});

test('A saved arrangement and its folds win over the default',async({page})=>{
 const panelLayout={journal:{side:'left',order:0},Map:{side:'left',order:1},state:{side:'right',order:0},Character:{side:'right',order:1}},panelFolds={journal:true,Character:true};
 await play(page,[campaign('kept',{panelLayout,panelFolds}),campaign('new')]);await settled(page);
 expect(await panels(page,'left')).toEqual(['journal','Map']);expect(await panels(page,'right')).toEqual(['state','Character']);
 for(const [id,open] of [['journal',false],['Map',true],['state',true],['Character',false]])
  await expect(page.locator('[data-panel-key="'+id+'"] .gm-panel-fold').first()).toHaveAttribute('aria-expanded',String(open));
 await act(page,'banner').click();
 const c=await saved(page,'kept');expect(c.panelLayout).toEqual(panelLayout);expect(c.panelFolds).toEqual({...panelFolds,Banner:true});
 expect(await panels(page,'left')).toEqual(['journal','Map']);
});

test('A panel moved, a panel folded and a column resized are found again',async({page})=>{
 await play(page,[campaign('one')]);await settled(page);
 await page.locator('[data-gm-handle="Map"]').dragTo(page.locator('.gm-arranged[data-side=left] [data-gm-handle="Character"]'));
 await expect.poll(()=>panels(page,'left')).toEqual(['Map','Character']);
 await page.getByRole('button',{name:'Collapse state',exact:true}).click();
 const grip=page.locator('[data-split="left"]'),g=await rect(grip),before=(await rect(page.locator('.gm-arranged[data-side=left]'))).width;
 await page.mouse.move(g.x+4,g.y+100);await page.mouse.down();await page.mouse.move(g.x+64,g.y+100,{steps:4});await page.mouse.up();
 const width=(await rect(page.locator('.gm-arranged[data-side=left]'))).width;expect(width-before).toBeCloseTo(60,-1);
 await page.waitForTimeout(300);await home(page);await enter(page,'one');await settled(page);
 expect(await panels(page,'left')).toEqual(['Map','Character']);expect(await panels(page,'right')).toEqual(['state','journal']);
 await expect(page.getByRole('button',{name:'Expand state',exact:true})).toBeVisible();
 expect(Math.abs((await rect(page.locator('.gm-arranged[data-side=left]'))).width-width)).toBeLessThan(2);
});

test('Every button of the session bars does its work',async({page})=>{
 const past={...campaign('x').worldState};
 await play(page,[campaign('one',{scene:[turn(1),turn(2,{previousState:past})]})]);await settled(page);
 const tabs=page.locator('.gm-tabs>button');
 await expect(tabs).toHaveText(['Campaign state','Journal','Character','Inventory','NPCs','Cheats & checks','Map','History','Memory']);
 for(const id of ['inventory','npcs','cheats','character','history','map']){await show(page,id);expect((await panels(page,['map','history'].includes(id)?'right':'left')).join().toLowerCase()).toContain(id)}
 for(const [name,key] of [['state-toggle','state'],['journal','journal']]){
  await expect(act(page,name)).toHaveAttribute('aria-pressed','true');await act(page,name).click();
  await expect(act(page,name)).toHaveAttribute('aria-pressed','false');expect(await panels(page,'right')).not.toContain(key);await act(page,name).click();
 }
 const tool=name=>page.locator('.gm-session-actions').getByRole('button',{name,exact:true});
 await tool('Rules').click();await expect(page.locator('#gm-rules')).toBeVisible();await tool('Rules').click();await expect(page.locator('#gm-rules')).toHaveCount(0);
 await expect(tool('Read latest scene aloud')).toBeEnabled();await expect(tool('Stop narration audio')).toBeEnabled();
 const file=page.waitForEvent('download');await tool('Export Markdown').click();expect((await file).suggestedFilename()).toMatch(/\.md$/);
 await tool('Continue').click();await expect(page.locator('.gm-turn')).toHaveCount(3);
 await expect(page.locator('.gm-story')).toContainText('Rain on the landing pad.');
 await tool('Undo action').click();await expect(page.locator('.gm-turn')).toHaveCount(2);
 await tool('Rewind').click();await expect(page.locator('.gm-turn')).toHaveCount(1);
 await page.locator('.gm-pass summary').click();await expect(page.getByRole('button',{name:'A day',exact:true})).toBeVisible();
 await page.locator('[data-gm-draft="action"]').fill('I look at the sky.');await act(page,'play').click();await expect(page.locator('.gm-turn')).toHaveCount(2);
 await tool('Pause').click();
 await expect.poll(async()=>await page.locator('.gm-home-head').count()+await page.locator('.gm-recap').count()).toBeGreaterThan(0);
});

// Nothing is cut, laid over something else, or wider than the page. Returns what is wrong.
const faults=page=>page.evaluate(()=>{
 const out=[],main=document.querySelector('#main-content'),box=x=>x.getBoundingClientRect(),name=x=>x.className||x.tagName;
 if(main.scrollWidth>main.clientWidth+1)out.push('page too wide');
 for(const x of document.querySelectorAll('.gm-session-head,.gm-tabs,.gm-scene,.gm-arranged>.gm-card'))if(x.scrollWidth>x.clientWidth+1)out.push('too wide: '+name(x));
 const scene=document.querySelector('.gm-scene'),bar=scene.querySelector('.gm-action-bar');
 const rows=[...scene.children].filter(x=>x!==bar&&x.getClientRects().length);
 rows.forEach((x,i)=>{const next=rows[i+1];if(next&&box(x).bottom>box(next).top+1)out.push(name(x)+' over '+name(next))});
 const top=[document.querySelector('.gm-session-head'),document.querySelector('.gm-tabs'),document.querySelector('.gm-session')];
 top.forEach((x,i)=>{if(top[i+1]&&box(x).bottom>box(top[i+1]).top+1)out.push(name(x)+' over '+name(top[i+1]))});
 const blocks=[document.querySelector('.gm-play'),...document.querySelectorAll('.gm-arranged')].filter(x=>x.getClientRects().length).map(box);
 blocks.forEach((a,i)=>blocks.slice(i+1).forEach(b=>{if(Math.min(a.right,b.right)-Math.max(a.left,b.left)>1&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1)out.push('columns overlap')}));
 return out;
});
const SIZES=[[2560,1440],[1920,1080],[1366,768],[1093,614],[700,900],[560,800]];
const enemies=[{name:'Dock guard',hp:8,max:8,defense:12},{name:'Second dock guard',hp:6,max:8,defense:12}];
const choices=[1,2,3,4].map(i=>'Option '+i+': walk slowly along the wet wall, count the guards twice, and wait for the lamp to turn away before crossing the yard');
const STATES={
 long:{provider:'gemini',scene:[turn(1),turn(2,{narration:long,choices})]},
 check:{pendingCheck:{skill:'stealth',dc:'moderate',stakes:'If this fails, the guards hear the crate fall and close the hangar doors.'}},
 fight:{enemies,intent:{action:'I strike the dock guard with my wrench.',skill:'melee',attack:true,target:0,enemies}},
 down:{sheet:sheet({hp:0})}
};
for(const [state,extra] of Object.entries(STATES))test('The session holds at every size: '+state,async({page})=>{
 await play(page,[campaign('one',{...extra,recap:state==='long'?'Previously, the crew lost its ship.':undefined})]);await settled(page);
 if(state!=='long')await expect(page.locator('.gm-check .primary')).toBeInViewport({ratio:1});
 const ask={check:'[data-act="story-roll"]',fight:'[data-act="resolve"]',down:'[data-act="downfall"]',long:'.gm-choices button:last-child'}[state];
 for(const [width,height] of SIZES){
  await page.setViewportSize({width,height});await page.waitForTimeout(80);
  expect(await faults(page),state+' at '+width).toEqual([]);
  const wide=width>1120,field=page.locator('[data-gm-draft="action"]'),dock=await rect(page.locator('#vi-dock'));
  if(!wide){
   // The story first, then the panels.
   const [story,side]=await Promise.all([rect(page.locator('.gm-play')),rect(page.locator('.gm-arranged'))]);expect(story.y+story.height).toBeLessThanOrEqual(side.y);
   await field.scrollIntoViewIfNeeded();
  }
  const f=await rect(field);expect(f.y+f.height,'field at '+width).toBeLessThanOrEqual(dock.y+1);
  // What is asked of the player can be reached, not covered by the action field.
  if([1366,700].includes(width)&&state!=='long')await page.locator('.gm-check').scrollIntoViewIfNeeded();
  await page.locator(ask).scrollIntoViewIfNeeded();await page.locator(ask).click({trial:true});
  if([1366,700].includes(width))await page.screenshot({path:'artifacts/aurora-step-10-'+state+'-'+width+'.png'});
 }
});

test('A check that comes up is in sight, a waiting narrator and an error fit',async({page})=>{
 await play(page,[campaign('one')]);await settled(page);
 await page.locator('[data-gm-draft="action"]').fill('I punch the guard.');await act(page,'play').click();
 await expect(act(page,'resolve')).toBeInViewport({ratio:1});await act(page,'resolve').click({trial:true});
 expect(await faults(page)).toEqual([]);
 await act(page,'cancel-plan').click();
 let release;const held=new Promise(r=>release=r);
 await page.route('**/api/game-master',async r=>{
  if(r.request().postDataJSON().op!=='turn')return r.fallback();
  await held;return r.fulfill({status:502,json:{error:{code:'x',message:'The narrator did not answer.'}}});
 });
 await page.locator('[data-gm-draft="action"]').fill('I look at the sky.');await act(page,'play').click();
 await expect(act(page,'play')).toHaveText('GM is writing…');await expect(page.locator('.gm-generation')).toBeInViewport();expect(await faults(page)).toEqual([]);
 release();await expect(root(page).locator('.gm-err')).toContainText('The narrator did not answer.');expect(await faults(page)).toEqual([]);
 await expect(page.locator('[data-gm-draft="action"]')).toBeInViewport({ratio:1});
});

test('Reading a column again after a redraw starts where it was',async({page})=>{
 await play(page,[campaign('gm',{setup:{world:'starwars',era:['Old Republic'],profile:{role:'gm',period:'Mandalorian Wars',provider:'ollama'}},hostPlayers:[],hostTurns:[]})]);
 const story=page.locator('.gm-play');
 // The page may still redraw once, when the list of models arrives.
 await expect(()=>page.locator('[data-host-field="choice3"]').scrollIntoViewIfNeeded({timeout:1000})).toPass();
 const at=await story.evaluate(x=>x.scrollTop);expect(at).toBeGreaterThan(100);
 await act(page,'journal').click();expect(Math.abs(await story.evaluate(x=>x.scrollTop)-at)).toBeLessThan(3);
});

test('A long model name leaves the narrator bar on one line',async({page})=>{
 models=['gemma3:4b','someone-with-a-long-name/another-long-model:latest'];
 await play(page,[campaign('one',{model:models[1]})]);await expect(page.locator('[data-gm-model]')).toHaveValue(models[1]);
 expect((await rect(page.locator('.gm-scene-head'))).height).toBeLessThan(50);await page.screenshot({path:'artifacts/aurora-step-10-models-1366.png'});
});

test('A Game Master keeps the scene form, the AI players and the NPCs',async({page})=>{
 const c=campaign('gm',{setup:{world:'starwars',era:['Old Republic'],profile:{role:'gm',period:'Mandalorian Wars',provider:'ollama'}},hostTurns:[],hostEnemies:[enemies[0]],
  hostPlayers:[{name:'Ona Vesh',sheet:sheet()},{name:'Brann Tolo',sheet:sheet({name:'Brann Tolo'})}]});
 await play(page,[c]);
 for(const [width,height] of SIZES){await page.setViewportSize({width,height});await page.waitForTimeout(80);expect(await faults(page).catch(e=>[e.message]),'at '+width).toEqual([]);
  if([1366,700].includes(width))await page.screenshot({path:'artifacts/aurora-step-10-gm-'+width+'.png'})}
 await page.setViewportSize({width:1366,height:768});
 for(const id of ['narration','action','choice0','choice1','choice2','choice3'])await expect(page.locator('[data-host-field="'+id+'"]')).toHaveCount(1);
 for(const name of ['host-decide','apply-effects','host-roll','host-add-enemy','host-request-roll','host-rewind'])await expect(act(page,name)).toHaveCount(1);
 await expect(page.locator('[data-act="host-character"]')).toHaveText(['Ona Vesh','Brann Tolo']);
 await page.locator('[data-act="host-character"]').last().click();await expect(page.locator('[data-panel-key=Character] h3').first()).toHaveText('Brann Tolo');
 await show(page,'npcs');await expect(page.locator('[data-act="host-npc"]')).toHaveText(['Dock guard','Captain Vell']);
 await page.locator('[data-act="host-npc"]').last().click();await expect(page.locator('[data-panel-key=NPCs] h4').first()).toHaveText('Captain Vell');
});

test('The fields of the campaign memory have the shared look',async({page})=>{
 await play(page,[campaign('one',{scene:[turn(1)]})]);await page.locator('.gm-tabs [data-act=memory]').click();
 for(const field of [page.getByPlaceholder('Future consequence'),page.getByLabel('Turns until due')]){
  await expect(field).toHaveCSS('background-color','rgb(26, 27, 36)');await expect(field).toHaveCSS('border-top-left-radius','14px');
 }
});

test('The session is readable and amber, with one filled button',async({page})=>{
 test.setTimeout(60_000);
 await give(page,'starwars','#fff');
 const c=campaign('one',{...STATES.fight,scene:[turn(1),turn(2,{dialogue:[{npc:'Captain Vell',line:'Close the door.'}]})],
  journal:['roll','damage','event','note','direction','scene'].map((kind,i)=>({kind,t:NOW+i,text:'Entry '+kind,degree:i%2?'fail':'success'}))});
 await play(page,[c,campaign('two')]);await settled(page);
 const dim=async where=>expect((await contrasts(page,'#gm-root *')).filter(x=>x.ratio<4.5),where).toEqual([]);
 for(const id of ['character','inventory','npcs','cheats','history']){await show(page,id);
  await page.locator('#gm-root details').evaluateAll(all=>all.forEach(d=>{d.open=true}));
  // A disabled control is dim on purpose.
  await page.addStyleTag({content:'#gm-root :disabled{opacity:1!important}'});await dim(id);
 }
 await expect(page.locator('#gm-root .gm-btn.primary:visible')).toHaveText(['Roll d20']);
 await act(page,'home').click();await enter(page,'two');await expect(page.locator('#gm-root .gm-btn.primary:visible')).toHaveText(['Play action']);
 const text=await page.locator('.gm-narration').last().evaluate(x=>{const s=getComputedStyle(x);return [parseFloat(s.fontSize),parseFloat(s.lineHeight)/parseFloat(s.fontSize)]});
 // Flo found 16 px too large beside the 12 and 13 px of the panels.
 expect(text[0]).toBe(14);expect(text[1]).toBeGreaterThanOrEqual(1.5);
 await act(page,'banner').click();await page.screenshot({path:'artifacts/aurora-step-10-folded-1366.png'});
});
