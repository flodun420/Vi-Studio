import {Buffer} from 'node:buffer';
import {test,expect} from '@playwright/test';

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
