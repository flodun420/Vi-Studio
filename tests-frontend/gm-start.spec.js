import {Buffer} from 'node:buffer';
import {test,expect} from '@playwright/test';


// "Your start" against the real server. The draw needs no narrator, so only model calls are answered here.
const KEY='vi-studio-gm-v1',PATH='/api/game-master/campaigns';
const local=page=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)),KEY);
const act=(page,name,id)=>page.locator('#gm-root [data-act="'+name+'"]'+(id===undefined?'':'[data-id="'+id+'"]')).first();
const line=(page,id)=>page.locator('[data-start-line="'+id+'"]');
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
async function hero(page,period="Revan's Empire",bio=''){
 await act(page,'preset','starwars').click();
 await page.locator('#gm-root article',{hasText:'Old Republic'}).locator('[data-act="era"]').click();
 await act(page,'role-player').click();
 await page.locator('[data-brief="provider"]').selectOption('ollama');
 await page.locator('[data-brief="period"]').selectOption(period);
 await act(page,'hero').click();
 await act(page,'class','smuggler').click();
 await page.locator('[data-hero]').fill('Ona Vesh');
 if(bio)await page.locator('[data-bio]').fill(bio);
}

let problems,failing;
test.beforeEach(async({page})=>{
 problems=[];failing=false;page.on('pageerror',e=>problems.push(e.message));
 await page.route('**/api/game-master',async r=>{
  if(r.request().postDataJSON()?.op!=='start')return r.fulfill({json:{models:[]}});
  return failing?r.fulfill({status:500,json:{error:{code:'x',message:'No draw.'}}}):r.continue();
 });
 await page.goto('/');await expect(page.locator('#vi-pocket')).toBeVisible();await clear(page);
 await page.evaluate(key=>localStorage.removeItem(key),KEY);await open(page);
});
test.afterEach(async({page})=>{
 await page.unrouteAll();await page.evaluate(key=>localStorage.removeItem(key),KEY);await clear(page);expect(problems).toEqual([]);
});

test('Each line of the start can be kept, changed or removed',async({page})=>{
 await hero(page);await act(page,'begin').click();
 await expect(page.locator('[data-start-line]')).toHaveCount(6);
 await expect(line(page,'story')).toContainText('Hidden');
 await page.screenshot({path:test.info().outputPath('start.png'),fullPage:true});
 const before=await line(page,'class').locator('p').first().textContent(),world=await line(page,'world').locator('p').first().textContent();
 await line(page,'class').getByRole('button',{name:'Change'}).click();
 await expect(line(page,'class').locator('p').first()).not.toHaveText(before);
 await expect(line(page,'world').locator('p').first()).toHaveText(world);
 await line(page,'world').getByRole('button',{name:'Keep'}).click();
 const memory=await line(page,'memory').locator('p').first().textContent();
 await act(page,'start-reroll').click();
 await expect(line(page,'memory').locator('p').first()).not.toHaveText(memory);
 await expect(line(page,'world').locator('p').first()).toHaveText(world);
 await line(page,'species').getByRole('button',{name:'Remove'}).click();
 await expect(line(page,'species')).toContainText('Removed');
 await line(page,'species').getByRole('button',{name:'Put back'}).click();
 await line(page,'species').getByRole('button',{name:'Remove'}).click();
 await act(page,'start-play').click();
 await expect(page.locator('.gm-session')).toBeVisible();
 const s=await local(page),start=s.campaigns[0].setup.start;
 expect(start.species).toBeUndefined();expect(world).toContain(start.world.name);
 expect(s.startLog).toHaveLength(1);expect(s.startLog[0].world).toBe(start.world.name);
});

test('Every choice of a line can be read and picked',async({page})=>{
 await hero(page);await act(page,'begin').click();
 const row=line(page,'class');await row.getByRole('button',{name:'See all choices'}).click();
 const choices=row.locator('[data-act="start-pick"]');await expect(choices).toHaveCount(4);
 await page.screenshot({path:test.info().outputPath('choices.png'),fullPage:true});
 const current=await row.locator('p').first().textContent();
 let n=0;while((await choices.nth(n).textContent())===current)n++;
 const wanted=await choices.nth(n).textContent();await choices.nth(n).click();
 await expect(row.locator('p').first()).toHaveText(wanted);await expect(choices).toHaveCount(0);
 await expect(row.getByRole('button',{name:'Keep'})).toHaveAttribute('aria-pressed','true');
 await line(page,'world').getByRole('button',{name:'See all choices'}).click();
 await expect(line(page,'world').locator('[data-act="start-pick"]').first()).toBeVisible();
 await line(page,'world').getByRole('button',{name:'Hide choices'}).click();
 await expect(line(page,'world').locator('[data-act="start-pick"]')).toHaveCount(0);
 await act(page,'start-reroll').click();await expect(row.locator('p').first()).toHaveText(wanted);
});

test('Start without looking opens the game at once, and the biography picks the world',async({page})=>{
 await hero(page,'Mandalorian Wars','I repair speeders on Arkania.');
 await act(page,'begin-blind').click();
 await expect(page.locator('.gm-session')).toBeVisible();
 expect((await local(page)).campaigns[0].setup.start.world.name).toBe('Arkania');
});

test('A failed draw never blocks the game',async({page})=>{
 failing=true;await hero(page);await act(page,'begin').click();
 await expect(page.locator('#gm-root [role="alert"]')).toContainText('No draw.');
 await act(page,'start-play').click();await expect(page.locator('.gm-session')).toBeVisible();
 expect((await local(page)).campaigns[0].setup.start).toBeUndefined();
});

test('Other eras start as before',async({page})=>{
 await act(page,'preset','starwars').click();
 await page.locator('#gm-root article',{hasText:'New Republic'}).locator('[data-act="era"]').click();
 await act(page,'role-player').click();await page.locator('[data-brief="provider"]').selectOption('ollama');await act(page,'hero').click();
 await page.locator('[data-hero]').fill('Ona');await expect(act(page,'begin-blind')).toHaveCount(0);
 await act(page,'begin').click();await expect(page.locator('.gm-session')).toBeVisible();
});

const block=(page,title)=>page.locator('.sw-brief .sw-block',{has:page.getByRole('heading',{name:title,exact:true})});
const brief=(page,id)=>page.locator('#gm-root [data-brief="'+id+'"]');
async function adventure(page,era='Old Republic',period="Revan's Empire",role='role-player'){
 await act(page,'preset','starwars').click();
 await page.locator('#gm-root article',{hasText:era}).locator('[data-act="era"]').click();
 await act(page,role).click();await brief(page,'provider').selectOption('ollama');
 if(period)await brief(page,'period').selectOption(period);
}

test('Your adventure has three aligned blocks and no question the draw answers',async({page})=>{
 await page.setViewportSize({width:1440,height:1000});await adventure(page);
 await expect(page.locator('.sw-brief .sw-block h4')).toHaveText(['The story','Your place in it','Game Master']);
 for(const id of ['period','tone','duration','focus'])await expect(block(page,'The story').locator('[data-brief="'+id+'"]')).toBeVisible();
 for(const id of ['ties','company','background'])await expect(block(page,'Your place in it').locator('[data-brief="'+id+'"]')).toBeVisible();
 for(const id of ['provider','language'])await expect(block(page,'Game Master').locator('[data-brief="'+id+'"]')).toBeVisible();
 for(const id of ['setting','pace','motivation'])await expect(brief(page,id)).toHaveCount(0);
 await expect(page.locator('.sw-brief')).toContainText('Anything the GM should know?');
 await page.screenshot({path:test.info().outputPath('adventure.png'),fullPage:true});
 const boxes=await Promise.all(['period','tone','duration','focus','ties','company','provider','language'].map(id=>brief(page,id).boundingBox()));
 for(const box of boxes)expect(Math.abs(box.width-boxes[0].width)).toBeLessThan(2);
 for(const [a,b] of [[1,2],[1,3],[4,5],[6,7]])expect(Math.abs(boxes[a].y-boxes[b].y)).toBeLessThan(2);
 const card=await page.locator('.sw-brief').boundingBox(),button=await act(page,'hero').boundingBox(),text=await brief(page,'background').boundingBox();
 expect(card.x+card.width-button.x-button.width).toBeLessThan(24);expect(button.y).toBeGreaterThan(boxes[7].y+boxes[7].height);
 expect(text.width).toBeGreaterThan(card.width-48);
 await page.setViewportSize({width:600,height:900});
 const [a,b]=await Promise.all(['tone','duration'].map(id=>brief(page,id).boundingBox()));expect(b.y).toBeGreaterThan(a.y+a.height);
 await brief(page,'period').selectOption('Galactic Cold War');await expect(brief(page,'pace')).toHaveCount(0);
});

test('Other eras and the Game Master keep where and how to begin',async({page})=>{
 await adventure(page,'New Republic','');
 for(const id of ['setting','pace'])await expect(block(page,'The story').locator('[data-brief="'+id+'"]')).toBeVisible();
 await act(page,'role-back').click();await act(page,'role-gm').click();await act(page,'eras').click();
 await page.locator('#gm-root article',{hasText:'Old Republic'}).locator('[data-act="era"]').click();
 await act(page,'role-gm').click();
 for(const id of ['setting','pace','motivation','partySize','partyDescription'])await expect(brief(page,id)).toBeVisible();
 await expect(page.locator('.sw-brief')).toContainText('Adventure premise');
});

test('The wish is written with the character and the start gets the answers',async({page})=>{
 await adventure(page);
 await brief(page,'focus').selectOption('Espionage');await brief(page,'ties').selectOption('Independent');await brief(page,'company').selectOption('Alone');
 await act(page,'hero').click();
 await expect(page.locator('[data-bio] >> xpath=../following-sibling::label[1]')).toContainText('What do you want, and why?');
 await expect(brief(page,'motivation')).toHaveAttribute('maxlength','400');
 await brief(page,'motivation').fill('Find my old captain.');
 await act(page,'class','smuggler').click();await expect(brief(page,'motivation')).toHaveValue('Find my old captain.');
 await act(page,'brief').click();await act(page,'hero').click();await expect(brief(page,'motivation')).toHaveValue('Find my old captain.');
 await page.locator('[data-hero]').fill('Ona Vesh');
 const sent=page.waitForRequest(r=>r.url().endsWith('/api/game-master')&&r.postDataJSON()?.op==='start');
 await act(page,'begin').click();
 const {hero}=(await sent).postDataJSON();
 expect([hero.focus,hero.ties,hero.company]).toEqual(['Espionage','Independent','Alone']);
 expect(hero.instructions).toContain('Find my old captain.');
 await act(page,'start-play').click();await expect(page.locator('.gm-session')).toBeVisible();
 const {profile}=(await local(page)).campaigns[0].setup;
 expect([profile.motivation,profile.setting,profile.pace]).toEqual(['Find my old captain.',undefined,undefined]);
});

// The bar of steps through the creation.
const bar=page=>page.locator('#gm-root .gm-steps button');
const step=(page,name)=>page.locator('#gm-root .gm-steps').getByRole('button',{name,exact:true});
const CUSTOM={id:'set_zeph',name:'Zeph world',period:'Year nine',description:'A quiet harbour.',stakes:'',opening:'',rules:'',origins:'Human, Android',money:'Funds',lines:'',veils:'',system:'free20',level:'moderate',cost:'1',tone:'epic',duration:'campaign',
 roles:[{name:'Investigator',description:'',focus:'Mind',skill:'investigation',gear:''},{name:'Pilot',description:'',focus:'Agility',skill:'investigation',gear:''}]};
const WORLDS={starwars:'Era',middle:'Period',dnd:'Edition',cyberpunk:'Setting',set_zeph:'Setting'};
async function game(page,world){
 if(world==='set_zeph'){
  await page.evaluate(([key,setting])=>localStorage.setItem(key,JSON.stringify({v:1,campaigns:[],settings:[setting],current:null})),[KEY,CUSTOM]);
  await open(page);await act(page,'use-setting',world).click();
 }else await act(page,'preset',world).click();
}
// The bar says where the creation stands, and stays where it was.
async function stands(page,labels,current,at){
 await expect(bar(page)).toHaveText(labels);
 await expect(page.locator('#gm-root .gm-steps [aria-current="step"]')).toHaveText(current);
 const n=labels.indexOf(current);
 for(let i=0;i<labels.length;i++)await expect(bar(page).nth(i))[i<n?'toBeEnabled':'toBeDisabled']();
 const y=(await page.locator('#gm-root .gm-steps').boundingBox()).y;
 if(at.y===undefined)at.y=y;
 expect(Math.abs(y-at.y),current).toBeLessThanOrEqual(1);
}

for(const [world,first] of Object.entries(WORLDS))for(const role of ['player','gm'])test('Steps of '+world+' as '+role,async({page})=>{
 const player=[first,'Role','Story','Character'],labels=role==='gm'?player.slice(0,3):player,at={};
 await game(page,world);
 if(world!=='set_zeph'){
  await stands(page,player,first,at);
  await page.screenshot({path:'artifacts/aurora-step-9-'+world+'-'+role+'-1.png'});
  await page.locator('#gm-root [data-act="era"]').first().click();
 }
 await stands(page,player,'Role',at);
 await page.screenshot({path:'artifacts/aurora-step-9-'+world+'-'+role+'-2.png'});
 await act(page,'role-'+role).click();
 await stands(page,labels,'Story',at);
 await page.screenshot({path:'artifacts/aurora-step-9-'+world+'-'+role+'-3.png'});
 if(role==='player'){
  await act(page,'hero').click();await stands(page,labels,'Character',at);
  await page.screenshot({path:'artifacts/aurora-step-9-'+world+'-'+role+'-4.png'});
  await step(page,'Story').click();await stands(page,labels,'Story',at);
 }
 await step(page,'Role').click();
 await expect(page.locator('#gm-root .gm-steps [aria-current="step"]')).toHaveText('Role');
 await expect(act(page,'role-'+role)).toHaveAttribute('aria-pressed','true');
 if(world!=='set_zeph'){await step(page,first).click();await stands(page,player,first,at)}
});

const hidden=page=>page.evaluate(()=>[...document.querySelectorAll('#gm-root [data-brief],#gm-root [data-hero],#gm-root [data-bio],#gm-root [data-identity]')].map(n=>n.value));
test('Going back and forward again keeps every answer of the creation',async({page})=>{
 await adventure(page);
 await brief(page,'focus').selectOption('Espionage');await brief(page,'company').selectOption('Alone');await brief(page,'background').fill('Keep my notes.');
 const story=await hidden(page);
 await act(page,'hero').click();
 await page.locator('[data-hero]').fill('Ona Vesh');await page.locator('[data-bio]').fill('From the docks.');
 await page.locator('[data-identity="species"]').selectOption('Taung');await act(page,'class','bounty_hunter').click();
 await page.locator('#gm-root [data-act="decrease"]:enabled').first().click();
 await page.locator('[data-photo]').setInputFiles({name:'face.png',mimeType:'image/png',buffer:Buffer.from(await page.evaluate(()=>Object.assign(document.createElement('canvas'),{width:8,height:8}).toDataURL('image/png').split(',')[1]),'base64')});
 await expect(page.locator('#gm-root .sw-builder img.sw-face')).toBeVisible();
 const character=await hidden(page),scores=await page.locator('.sw-stats').textContent(),photo=await page.locator('#gm-root img.sw-face').getAttribute('src');
 await step(page,'Era').click();
 await page.locator('#gm-root article',{hasText:'Old Republic'}).locator('[data-act="era"]').click();
 await expect(page.locator('#gm-root .gm-reset')).toHaveCount(0);
 await act(page,'role-player').click();
 expect(await hidden(page)).toEqual(story);
 await act(page,'hero').click();
 expect(await hidden(page)).toEqual(character);
 await expect(page.locator('.sw-stats')).toHaveText(scores);
 await expect(page.locator('#gm-root img.sw-face')).toHaveAttribute('src',photo);
 await expect(act(page,'class','bounty_hunter')).toHaveAttribute('aria-pressed','true');
 // Another era keeps what exists there and says what it replaced.
 await step(page,'Era').click();
 await page.locator('#gm-root article',{hasText:'New Republic'}).locator('[data-act="era"]').click();
 await expect(page.locator('#gm-root .gm-reset')).toHaveText('Reset for this choice: species.');
 await act(page,'role-player').click();await act(page,'hero').click();
 await expect(page.locator('[data-hero]')).toHaveValue('Ona Vesh');await expect(page.locator('[data-bio]')).toHaveValue('From the docks.');
 await expect(act(page,'class','bounty_hunter')).toHaveAttribute('aria-pressed','true');
 await expect(page.locator('#gm-root img.sw-face')).toHaveAttribute('src',photo);
});

test('Changing the role there and back loses nothing typed',async({page})=>{
 await adventure(page);
 await brief(page,'focus').selectOption('Espionage');await brief(page,'background').fill('Keep my notes.');
 await act(page,'hero').click();await page.locator('[data-hero]').fill('Ona Vesh');await brief(page,'motivation').fill('Find my old captain.');
 await step(page,'Story').click();await act(page,'role-back').click();await act(page,'role-gm').click();
 await brief(page,'partyDescription').fill('Two smugglers.');
 await act(page,'role-back').click();await act(page,'role-player').click();
 await expect(brief(page,'focus')).toHaveValue('Espionage');await expect(brief(page,'background')).toHaveValue('Keep my notes.');
 await act(page,'hero').click();
 await expect(page.locator('[data-hero]')).toHaveValue('Ona Vesh');await expect(brief(page,'motivation')).toHaveValue('Find my old captain.');
});

test('A setting of your own keeps the character when you go back to it',async({page})=>{
 await game(page,'set_zeph');await act(page,'role-player').click();await act(page,'hero').click();
 await page.locator('[data-hero]').fill('Ona Vesh');await act(page,'class','job1').click();
 await step(page,'Setting').click();await act(page,'try-setting').click();
 await act(page,'role-player').click();await act(page,'hero').click();
 await expect(page.locator('[data-hero]')).toHaveValue('Ona Vesh');
 await expect(act(page,'class','job1')).toHaveAttribute('aria-pressed','true');
});
