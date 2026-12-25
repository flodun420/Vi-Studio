import {test,expect} from '@playwright/test';

// Old Republic periods in the real page: species, class names, dossier, and NPC goals kept in Cheats.
const KEY='vi-studio-gm-v1',PATH='/api/game-master/campaigns',GOAL='Sell the convoy route';
const periods={'Mandalorian Wars':['Information Broker','Taung','starwars-mandalorian-wars'],
 "Revan's Empire":['Double Agent','Taung','starwars-revans-empire'],
 'Galactic Cold War':['Imperial Agent','Chiss','starwars-galactic-cold-war']};
const local=page=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)),KEY);
const act=(page,name,id)=>page.locator('#gm-root [data-act="'+name+'"]'+(id===undefined?'':'[data-id="'+id+'"]')).first();
async function clear(page){
 await page.evaluate(async path=>{
  for(const x of (await (await fetch(path)).json()).items)if(!x.deleted)
   await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({op:'delete',id:x.id,rev:x.rev})});
 },PATH);
}
async function open(page){
 await page.reload();await expect(page.locator('#vi-pocket')).toBeVisible();
 await page.evaluate(()=>window.viCore.run('/go game-master'));await expect(page.locator('#gm-root')).toBeVisible();
}
const show=async(page,id)=>{const b=act(page,'panel',id);if(await b.getAttribute('aria-pressed')!=='true')await b.click()};
async function brief(page,era,period){
 await act(page,'preset','starwars').click();
 await page.locator('#gm-root article',{hasText:era}).locator('[data-act="era"]').click();
 await act(page,'role-player').click();
 await page.locator('[data-brief="provider"]').selectOption('ollama');
 if(period)await page.locator('[data-brief="period"]').selectOption(period);
}

let problems;
test.beforeEach(async({page})=>{
 problems=[];page.on('pageerror',e=>problems.push(e.message));
 // No narrator in this test: a new game must not depend on a running model.
 await page.route('**/api/game-master',r=>r.fulfill({json:{models:[]}}));
 await page.goto('/');await expect(page.locator('#vi-pocket')).toBeVisible();await clear(page);
 await page.evaluate(key=>localStorage.removeItem(key),KEY);await open(page);
});
test.afterEach(async({page})=>{
 await page.unrouteAll();await page.evaluate(key=>localStorage.removeItem(key),KEY);await clear(page);expect(problems).toEqual([]);
});

for(const [name,[title,own,dossier]] of Object.entries(periods))test(name+' has its own species, class name and dossier',async({page})=>{
 await brief(page,'Old Republic',name);
 await expect(page.locator('.gm-period')).not.toContainText(/Star Forge|Vitiate/);
 await act(page,'hero').click();
 const species=await page.locator('[data-identity="species"] option').allTextContents();
 expect(species).toHaveLength(12);expect(species).toContain(own);expect(species).not.toContain('Ewok');
 const labels=await page.locator('.gm-classes button').allTextContents();
 expect(labels.filter(x=>/Agent|Broker/.test(x))).toEqual([title]);
 await page.locator('[data-identity="species"]').selectOption(own);
 await act(page,'class','agent').click();
 await page.locator('[data-hero]').fill('Ona Vesh');
 await page.screenshot({path:test.info().outputPath('hero.png'),fullPage:true});
 await act(page,'begin').click();await act(page,'start-play').click();
 await expect(page.locator('.gm-session')).toBeVisible();
 await show(page,'character');await expect(page.locator('.gm-session')).toContainText(title);
 const c=(await local(page)).campaigns[0];
 expect([c.setup.dossier,c.sheet.species]).toEqual([dossier,own]);
 await open(page);
 await expect(page.locator('.gm-campaigns').first()).toContainText('Ona Vesh · '+title);
});

test('A species the new period does not know goes back to Human',async({page})=>{
 await brief(page,'Old Republic','Galactic Cold War');await act(page,'hero').click();
 await page.locator('[data-identity="species"]').selectOption('Chiss');await act(page,'brief').click();
 await page.locator('[data-brief="period"]').selectOption('Mandalorian Wars');await act(page,'hero').click();
 await expect(page.locator('[data-identity="species"]')).toHaveValue('Human');
});

test('Other eras keep the general species list',async({page})=>{
 await brief(page,'Galactic Empire');await act(page,'hero').click();
 const species=await page.locator('[data-identity="species"] option').allTextContents();
 expect(species).toContain('Ewok');expect(species).not.toContain('Taung');
});

test('NPC goals only show in a closed drawer in Cheats, and secrets never show',async({page})=>{
 const now=1700000000000;
 await page.evaluate(([key,c])=>localStorage.setItem(key,JSON.stringify({v:1,campaigns:[c],current:c.id})),[KEY,{id:'goalgame',name:'Goal game',created:now,setup:{world:'starwars',profile:{role:'player'}},provider:'ollama',model:'',
  scene:[{t:now,action:'',narration:'The hangar is quiet.',choices:[]}],journal:[],
  memory:{notes:[],facts:[{kind:'npc',text:'Captain Vell · Goal: '+GOAL,t:now}]},
  worldState:{location:'Hangar',objective:'',keys:[],factions:[],clock:0,npcs:[{name:'Captain Vell',attitude:'wary',goal:GOAL,secret:'Works for both sides',relationship:'Owes you a favor'}]},
  sheet:{name:'Scout',arch:'smuggler',attrs:{might:2,reflex:3,grit:2,wits:2,presence:2,insight:2},skills:{},hp:10,hpMax:10,inv:[],credits:0,meters:{light_dark:0,attention:0}}}]);
 await open(page);await act(page,'open','goalgame').or(act(page,'resume')).first().click();
 await expect(page.locator('.gm-session')).toBeVisible();
 const hidden=async()=>{const text=await page.locator('body').innerText();expect(text).toContain('Captain Vell');expect(text).not.toContain(GOAL);expect(text).not.toContain('Works for both sides')};
 await show(page,'npcs');await expect(page.locator('.gm-session')).toContainText('Owes you a favor');await hidden();
 await act(page,'npc-roster').click();await expect(page.locator('dialog[open]')).toContainText('Owes you a favor');await hidden();
 await page.locator('dialog[open] button').first().click();
 await act(page,'memory').click();await expect(page.locator('dialog[open]')).toContainText('Captain Vell · Encountered');await hidden();
 await page.locator('dialog[open] [data-close]').click();
 await show(page,'cheats');
 const drawer=page.locator('.gm-npc-goals');await expect(drawer).toBeVisible();await hidden();
 await drawer.locator('summary').click();await expect(drawer).toContainText(GOAL);
 await expect(page.locator('body')).not.toContainText('Works for both sides');
 await drawer.scrollIntoViewIfNeeded();await page.screenshot({path:test.info().outputPath('cheats.png')});
});

test('The server refuses to serve a dossier',async({page})=>{
 for(const path of ['/dossiers/starwars-revans-empire.json','/backend/dossiers/starwars-revans-empire.json','/starwars-revans-empire.json'])
  expect((await page.request.get(path)).status()).not.toBe(200);
});
