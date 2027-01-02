/* global gmPictures */
import {test,expect} from '@playwright/test';

// The Game Master home: the last game first, then the games, then the campaigns. Pictures are drawn here.
const KEY='vi-studio-gm-v1',CAMPAIGNS='/api/game-master/campaigns',PICTURES='/api/gm-pictures';
const FACE='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWpE3QAAAABJRU5ErkJggg==';
const sheet=(name,extra={})=>({name,arch:'smuggler',hp:10,hpMax:12,strain:0,strainMax:8,credits:5,attrs:{might:0,agility:2,wits:1,presence:1,grit:0,force:0},skills:{},inv:[],...extra});
const campaign=(i,extra={})=>({id:'c'+i,name:'Zeph run '+i,created:1000+i,lastPlayedAt:2000+i,sheet:sheet('Ona '+i,{photo:FACE}),
 setup:{world:'starwars',era:['Old Republic'],profile:{role:'player',period:"Revan's Empire",provider:'ollama'},tone:'balanced',duration:'medium'},
 scene:[{t:1000+i,narration:'The landing lights die one by one.'}],journal:[],...extra});

async function clear(page){
 await page.evaluate(async([campaigns,pictures])=>{
  for(const x of (await (await fetch(campaigns)).json()).items)if(!x.deleted)
   await fetch(campaigns,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({op:'delete',id:x.id,rev:x.rev})});
  for(const slot of Object.keys((await (await fetch(pictures)).json()).pictures))
   await fetch(pictures,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({op:'remove',slot})});
 },[CAMPAIGNS,PICTURES]);
}
async function give(page,slot,color){
 const [data,thumb]=await page.evaluate(color=>['image/png','image/jpeg'].map(type=>{
  const c=Object.assign(document.createElement('canvas'),{width:640,height:360}),x=c.getContext('2d');
  x.fillStyle=color;x.fillRect(0,0,640,360);return c.toDataURL(type).split(',')[1];
 }),color);
 const r=await page.request.post(PICTURES,{data:{op:'set',slot,data,thumb},headers:{Origin:new URL(page.url()).origin}});
 expect(r.ok()).toBe(true);
}
async function open(page,campaigns=[],extra={}){
 await page.evaluate(([key,state])=>localStorage.setItem(key,JSON.stringify(state)),[KEY,{v:1,campaigns,current:null,...extra}]);
 await page.reload();await expect(page.locator('#vi-pocket')).toBeVisible();
 await page.evaluate(()=>window.viCore.run('/go game-master'));await expect(page.locator('#gm-root .gm-home-head')).toBeVisible();
}
const root=page=>page.locator('#gm-root');
const resume=page=>page.locator('#gm-root .gm-resume-card');
const games=page=>page.locator('#gm-root .gm-setting-list article');
const gameNames=page=>games(page).locator('h3').allTextContents();
const top=async locator=>(await locator.boundingBox()).y;

let problems;
test.beforeEach(async({page})=>{
 problems=[];page.on('pageerror',e=>problems.push(e.message));
 await page.route('**/api/game-master',r=>r.fulfill({json:{models:[]}}));
 await page.setViewportSize({width:1366,height:768});await page.goto('/');
 await expect(page.locator('#vi-pocket')).toBeVisible();await clear(page);
 await page.evaluate(key=>localStorage.removeItem(key),KEY);
});
test.afterEach(async({page})=>{
 await page.unrouteAll();await page.evaluate(key=>localStorage.removeItem(key),KEY);await clear(page);expect(problems).toEqual([]);
});

test('The home starts with the last game, then the games and the campaigns',async({page})=>{
 await give(page,'starwars-revans-empire','#c00');
 await open(page,[campaign(1),campaign(2)]);
 await expect(resume(page)).toContainText('Zeph run 2');
 await expect(resume(page)).toContainText('Ona 2 · Smuggler · 1 turn');
 await expect(resume(page)).toContainText('The landing lights die one by one.');
 await expect(resume(page).locator('small')).not.toBeEmpty();
 await expect(resume(page).getByRole('button',{name:'Continue',exact:true})).toBeVisible();
 await expect(resume(page).locator('.gm-picture img')).toHaveAttribute('src',/starwars-revans-empire(?!.*thumb=1)/);
 await expect(resume(page).locator('.sw-face')).toHaveAttribute('src',FACE);
 await expect(root(page).locator('.gm-campaigns').first().locator('.sw-face').first()).toBeVisible();
 const order=[];
 for(const part of [resume(page),root(page).locator('.gm-settings-fold'),root(page).locator('[data-campaigns]'),root(page).locator('[data-archives]')])order.push(await top(part));
 expect(order).toEqual([...order].sort((a,b)=>a-b));
 // The files, the settings and the new campaign stay at the top right.
 const head=await root(page).locator('.gm-home-head').boundingBox();
 for(const name of ['Export','Import','New campaign']){
  const box=await root(page).locator('.gm-home-head').getByRole('button',{name,exact:true}).boundingBox();
  expect(box.x,name).toBeGreaterThan(head.x+head.width/2);expect(box.y,name).toBeLessThan(await top(resume(page)));
 }
 // The last game and the first games are read without scrolling.
 for(const part of [resume(page),games(page).first().getByRole('button',{name:'New Game'})]){
  const box=await part.boundingBox();expect(box.y+box.height).toBeLessThan(768-50);
 }
});

test('The extract of the last game ends on a whole word',async({page})=>{
 const c=campaign(1),words='The freight lift stands shuttered and dark. '.repeat(20).trim();c.scene.at(-1).narration=words;
 await open(page,[c]);
 const said=await resume(page).locator('.gm-resume-said').textContent();
 expect(said.endsWith('…')).toBe(true);expect(words.startsWith(said.slice(0,-1))).toBe(true);
 expect(words[said.length-1]).toMatch(/[ .]/);
});

test('Each game has its own icon, and a game of your own has the book',async({page})=>{
 await open(page,[]);
 const drawn=await games(page).locator('.gm-picture svg').evaluateAll(all=>all.map(n=>n.innerHTML));
 expect(drawn.length).toBe(4);expect(new Set(drawn).size).toBe(4);
 expect(await page.evaluate(()=>gmPictures.html({world:'mine'}))).toContain('M4 5.5A2.5');
});

test('A click on the card of a game starts a new game, its own buttons keep their work',async({page})=>{
 await open(page,[]);const card=games(page).filter({hasText:'Star Wars'});
 await card.locator('.gm-card-options summary').click();await expect(card.getByRole('button',{name:'Edit',exact:true})).toBeVisible();
 await card.locator('.gm-grip').click();await expect(root(page)).toHaveAttribute('data-gm-view','home');
 await card.locator('.gm-setting-art').click();
 await expect(root(page).getByRole('heading',{name:'New Game · Star Wars'})).toBeVisible();
 // The same on the card of an era.
 await root(page).locator('article',{hasText:'Old Republic'}).locator('.gm-banner').click();
 await expect(root(page).locator('[data-act="role-player"]')).toBeVisible();
});

test('The text of a game and of an era comes over its picture, on a dark ground, on hover or focus',async({page})=>{
 await open(page,[]);
 const check=async card=>{
  const over=card.locator('.gm-over'),picture=card.locator('.gm-picture');
  await page.mouse.move(2,300);await expect(over).toHaveCSS('opacity','0');
  const before=await card.boundingBox();
  await card.getByRole('heading').hover();await expect(over).toHaveCSS('opacity','1');
  expect(await card.boundingBox()).toEqual(before);
  await expect(picture.locator('svg')).toHaveCSS('opacity','0');
  const [text,image]=[await over.locator('p').boundingBox(),await picture.boundingBox()];
  expect(text.y).toBeGreaterThanOrEqual(image.y);expect(text.y+text.height).toBeLessThanOrEqual(image.y+image.height);
  expect(text.x).toBeGreaterThanOrEqual(image.x);expect(text.x+text.width).toBeLessThanOrEqual(image.x+image.width);
  // Nothing of it is cut, and nothing of it is left under the title.
  expect(await over.locator('p').evaluate(x=>x.scrollHeight-x.clientHeight)).toBeLessThanOrEqual(1);
  expect(await card.locator('p').count()).toBe(1);
  await page.mouse.move(2,300);await expect(over).toHaveCSS('opacity','0');
  await card.getByRole('button').last().focus();await expect(over).toHaveCSS('opacity','1');
  await page.evaluate(()=>document.activeElement.blur());
 };
 for(const name of ['Star Wars','Dungeons & Dragons','Middle-Earth','Cyberpunk']){
  await check(games(page).filter({hasText:name}));
  await games(page).filter({hasText:name}).getByRole('button',{name:'New Game'}).click();
  const eras=root(page).locator('.gm-eras article');await expect(eras.first()).toBeVisible();
  for(const era of await eras.all())await check(era);
  await root(page).locator('[data-act="home"]').first().click();
 }
 // Without pictures there is nothing to lay it on: it is read under the title, at all times.
 await page.evaluate(()=>window.viAppearance.set({pictures:false}));
 await games(page).filter({hasText:'Star Wars'}).getByRole('button',{name:'New Game'}).click();
 await page.mouse.move(2,300);await expect(root(page).locator('.gm-eras .gm-over').first()).toHaveCSS('opacity','1');
});

test('An edited setting or campaign is left without saving, from the bottom of the page too',async({page})=>{
 await page.setViewportSize({width:1366,height:600});await open(page,[campaign(1)]);
 const cancel=root(page).getByRole('button',{name:'Cancel',exact:true}),edit=card=>card.locator('[data-act="edit-stock"],[data-act="edit-run"]').evaluate(b=>b.click());
 await edit(games(page).filter({hasText:'Star Wars'}));
 await expect(root(page).getByRole('heading',{name:'Edit setting'})).toBeInViewport();
 await expect(cancel).toBeInViewport({ratio:1});
 await root(page).locator('[data-draft-key="name"]').fill('Changed by mistake');
 await cancel.click();await expect(games(page).filter({hasText:'Star Wars'})).toHaveCount(1);
 await edit(root(page).locator('.gm-campaign-grid article').first());await expect(cancel).toBeInViewport({ratio:1});
 await cancel.click();await expect(resume(page)).toBeVisible();
 await root(page).locator('[data-act="add-setting"]').click();await expect(cancel).toBeInViewport({ratio:1});
 await cancel.click();await expect(resume(page)).toBeVisible();
});

test('Without a campaign, the games come first',async({page})=>{
 await open(page);
 await expect(root(page).locator('.gm-last')).toContainText('No campaign played yet.');
 await expect(resume(page)).toHaveCount(0);
 expect(await top(games(page).first())).toBeLessThan(await top(root(page).locator('[data-campaigns]')));
});

test('A game card keeps its picture, its actions, its order and its hiding',async({page})=>{
 await give(page,'starwars','#06c');await open(page);
 const card=games(page).filter({hasText:'Star Wars'});
 await expect(card.locator('.gm-picture img')).toHaveAttribute('src',/starwars\?.*thumb=1|starwars.*thumb=1/);
 await expect(card.locator('p')).toContainText('spaceports');
 await expect(card.getByRole('button',{name:'New Game'})).toBeVisible();
 await card.locator('summary[aria-label="Setting options"]').click();
 for(const name of ['Edit','Delete'])await expect(card.getByRole('button',{name,exact:true})).toBeVisible();
 const before=await gameNames(page);
 await games(page).first().press('Alt+ArrowRight');
 expect((await gameNames(page)).slice(0,2)).toEqual([before[1],before[0]]);
 await games(page).nth(1).dragTo(games(page).first());
 expect(await gameNames(page)).toEqual(before);
 page.on('dialog',d=>d.accept());
 await card.locator('summary[aria-label="Setting options"]').click();await card.getByRole('button',{name:'Delete',exact:true}).click();
 await expect(games(page)).toHaveCount(before.length-1);
 await root(page).getByText('Restore built-in settings').click();await root(page).locator('[data-act="restore-stock"]').click();
 await expect(games(page)).toHaveCount(before.length);
});

test('Forty campaigns and a very long name do not break the layout',async({page})=>{
 const name='Zeph '+'endless'.repeat(14);
 await open(page,[...Array.from({length:39},(_,i)=>campaign(i+1)),campaign(40,{name})]);
 await expect(resume(page)).toContainText(name);
 await expect(root(page).locator('.gm-campaign-grid article')).toHaveCount(40);
 for(const width of [1366,700]){
  await page.setViewportSize({width,height:768});
  const wide=await root(page).evaluate(n=>{
   const edge=n.getBoundingClientRect().right+1;
   return [...n.querySelectorAll('article,h3,button,.gm-settings-fold')].filter(x=>x.getClientRects().length&&x.getBoundingClientRect().right>edge).map(x=>x.tagName+'.'+x.className);
  });
  expect(wide,'at '+width).toEqual([]);
  expect((await resume(page).boundingBox()).height).toBeLessThan(560);
 }
});

test('Edit campaign shows whole genders, and repairs one saved as its first letter',async({page})=>{
 const saved=()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)).campaigns.map(c=>c.sheet.gender),KEY);
 const edit=async id=>{await page.locator('#gm-root [data-act="edit-run"][data-id="'+id+'"]').first().evaluate(b=>b.click());return page.locator('[data-draft-key="gender"]')};
 const done=()=>page.locator('[data-act="commit-draft"]').click();
 await open(page,[campaign(1,{sheet:sheet('Ona 1',{gender:'Female'})}),campaign(2,{sheet:sheet('Ona 2',{gender:'N'})}),campaign(3,{sheet:sheet('Ona 3')})]);
 let list=await edit('c1');
 await expect(list.locator('option')).toHaveText(['Female','Male','Non-binary','Agender','Unspecified']);
 await expect(list).toHaveValue('Female');await list.selectOption('Agender');await done();
 list=await edit('c2');await expect(list).toHaveValue('Non-binary');await done();
 list=await edit('c3');await expect(list).toHaveValue('Unspecified');await done();
 expect(await saved()).toEqual(['Agender','Non-binary','Unspecified']);
});
