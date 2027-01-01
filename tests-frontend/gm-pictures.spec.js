import {Buffer} from 'node:buffer';
import {test,expect} from '@playwright/test';
/* global gmPictures, GM_SLOTS, viAppearance */

// Game Master pictures, all drawn here by a canvas. Nothing leaves the computer.
const API='/api/gm-pictures';
const KEY='vi-studio-gm-v1',CAMPAIGNS='/api/game-master/campaigns';
// Campaigns and covers are shared through the server: every test starts without any.
async function clear(page){
 await page.evaluate(async path=>{
  for(const x of (await (await fetch(path)).json()).items)if(!x.deleted)
   await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({op:'delete',id:x.id,rev:x.rev})});
 },CAMPAIGNS);
}
const NAMES=`starwars starwars-old-republic starwars-mandalorian-wars starwars-revans-empire starwars-galactic-cold-war
starwars-galactic-republic starwars-high-republic starwars-galactic-crisis starwars-clone-wars starwars-galactic-empire
starwars-imperial-consolidation starwars-age-of-rebellion starwars-galactic-civil-war starwars-new-republic
starwars-imperial-remnant starwars-outer-rim-frontier starwars-first-order dnd dnd-adnd-2e dnd-3-5 dnd-5e middle-earth
middle-earth-fall-of-arthedain middle-earth-long-twilight middle-earth-war-of-the-ring cyberpunk cyberpunk-blade-runner
cyberpunk-night-city`.split(/\s+/);

let problems,outside;
async function draw(page,color='#c00',width=64,height=36,type='image/png'){
 const url=await page.evaluate(([color,width,height,type])=>{
  const canvas=Object.assign(document.createElement('canvas'),{width,height}),ctx=canvas.getContext('2d');
  // The left quarter stays transparent.
  ctx.fillStyle=color;ctx.fillRect(width/4,0,width,height);
  return canvas.toDataURL(type);
 },[color,width,height,type]);
 return Buffer.from(url.split(',')[1],'base64');
}
const file=(name,buffer,mimeType='image/png')=>({name,mimeType,buffer});
const post=async(page,data)=>page.request.post(API,{data,headers:{Origin:new URL(page.url()).origin}});
async function give(page,slot,color){
 const b=(await draw(page,color)).toString('base64');
 const thumb=(await draw(page,color,64,36,'image/jpeg')).toString('base64');
 const r=await post(page,{op:'set',slot,data:b,thumb});expect(r.ok()).toBe(true);
}
const stored=async page=>(await (await page.request.get(API)).json()).pictures;
async function empty(page){for(const slot of Object.keys(await stored(page)))await post(page,{op:'remove',slot})}
async function game(page){
 await page.reload();await expect(page.locator('#vi-pocket')).toBeVisible();
 await page.evaluate(()=>window.viCore.run('/go game-master'));await expect(page.locator('#gm-root')).toBeVisible();
}
const settings=page=>page.locator('#gm-root [data-game-settings]');
async function openSettings(page){if(!await settings(page).evaluate(x=>x.open))await settings(page).locator('summary').click()}
async function pictures(page){
 await openSettings(page);await settings(page).getByRole('button',{name:'Pictures',exact:true}).click();
 await expect(page.locator('.gm-pictures-page')).toBeVisible();
}
const place=(page,slot)=>page.locator('.gm-pictures-page [data-slot="'+slot+'"]');
const choose=(page,files)=>page.locator('[data-pic-import]').setInputFiles(files);
const report=page=>page.locator('.gm-import');

test.beforeEach(async({page})=>{
 problems=[];outside=[];page.on('pageerror',e=>problems.push(e.message));
 await page.route('**/api/game-master',r=>r.fulfill({json:{models:[]}}));
 await page.setViewportSize({width:1600,height:1000});await page.goto('/');
 await expect(page.locator('#vi-pocket')).toBeVisible();await empty(page);await clear(page);
 await page.evaluate(key=>localStorage.removeItem(key),KEY);
 const origin=new URL(page.url()).origin;
 page.on('request',r=>{const url=new URL(r.url());if(/^https?:$/.test(url.protocol)&&url.origin!==origin)outside.push(url.href)});
 await game(page);
});
// The tests share one database: leave no picture behind.
test.afterEach(async({page})=>{
 await page.unrouteAll({behavior:'ignoreErrors'});await empty(page);
 await page.evaluate(key=>{localStorage.removeItem('vi.appearance');localStorage.removeItem(key)},KEY);await clear(page);
 expect(problems).toEqual([]);expect(outside).toEqual([]);
});

test('the 28 places are shown by game, with what each one uses',async({page})=>{
 await give(page,'starwars','#c00');await give(page,'starwars-old-republic','#0c0');await game(page);await pictures(page);
 expect(await page.locator('.gm-pictures-page [data-slot]').evaluateAll(all=>all.map(x=>x.dataset.slot))).toEqual(NAMES);
 expect(await page.evaluate(()=>GM_SLOTS.map(x=>x.slot))).toEqual(NAMES);
 await expect(page.locator('.gm-pictures-page h3')).toHaveText(['Star Wars','Dungeons & Dragons','Middle-Earth','Cyberpunk']);
 await expect(page.locator('.gm-pictures-page .gm-pic-count')).toHaveText(['2 of 17','0 of 4','0 of 4','0 of 3']);
 for(const slot of ['starwars-mandalorian-wars','dnd-3-5'])await expect(place(page,slot).locator('.gm-pic-file')).toHaveText(slot);
 await expect(place(page,'starwars').locator('img')).toHaveAttribute('src',/thumb=1/);
 await expect(place(page,'starwars-mandalorian-wars')).toContainText('Uses Old Republic');
 await expect(place(page,'starwars-galactic-republic')).toContainText('Uses Star Wars');
 await expect(place(page,'dnd')).toContainText('No picture');
 await page.locator('.gm-pictures-page').getByRole('button',{name:'← Campaigns'}).click();
 await expect(settings(page)).toBeVisible();
});

test('Change picture takes three kinds, and Remove picture asks first',async({page})=>{
 await pictures(page);
 await expect(place(page,'dnd').getByRole('button',{name:'Remove picture'})).toHaveCount(0);
 const input=place(page,'dnd').locator('[data-pic-file]');
 await expect(input).toHaveAttribute('accept','.jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp');
 for(const [type,name] of [['image/jpeg','a.jpg'],['image/png','b.png'],['image/webp','c.webp']]){
  const before=(await stored(page)).dnd;
  const chooser=page.waitForEvent('filechooser');await place(page,'dnd').getByRole('button',{name:'Change picture'}).click();
  await (await chooser).setFiles(file(name,await draw(page,'#'+name[0]+'00',64,36,type),type));
  await expect.poll(async()=>(await stored(page)).dnd).not.toBe(before);
  await expect(place(page,'dnd').locator('img')).toHaveAttribute('src',new RegExp((await stored(page)).dnd));
 }
 await place(page,'dnd').getByRole('button',{name:'Remove picture'}).click();
 await page.locator('#confirm-cancel').click();expect((await stored(page)).dnd).toBeTruthy();
 await place(page,'dnd').getByRole('button',{name:'Remove picture'}).click();
 await page.locator('#confirm-accept').click();
 await expect(place(page,'dnd')).toContainText('No picture');expect(await stored(page)).toEqual({});
});

test('an import saves what is clear and asks about the rest',async({page})=>{
 await give(page,'cyberpunk','#00c');await game(page);await pictures(page);
 const before=(await stored(page)).cyberpunk;
 await choose(page,[file('DND.png',await draw(page)),file('starwars.JPEG',await draw(page,'#0c0',64,36,'image/jpeg'),'image/jpeg'),
  file('cyberpunk.png',await draw(page,'#cc0')),file('holiday.png',await draw(page)),file('middle-earth.jpg',Buffer.from('some text'),'image/jpeg')]);
 await expect(report(page)).toContainText('2 pictures saved');
 expect(Object.keys(await stored(page)).sort()).toEqual(['cyberpunk','dnd','starwars']);
 expect((await stored(page)).cyberpunk).toBe(before);
 const filled=report(page).getByRole('group',{name:'Already has a picture'});
 await expect(filled).toContainText('cyberpunk.png');await expect(filled.getByRole('checkbox',{name:'Replace'})).not.toBeChecked();
 await expect(report(page).getByRole('group',{name:'Unknown name'})).toContainText('holiday.png');
 await expect(report(page).getByRole('group',{name:'This file is not a JPEG, PNG or WebP image.'})).toContainText('middle-earth.jpg');
 await filled.getByRole('checkbox',{name:'Replace'}).check();await report(page).getByRole('button',{name:'Save choices'}).click();
 await expect.poll(async()=>(await stored(page)).cyberpunk).not.toBe(before);
 await expect(report(page).getByRole('group',{name:'Already has a picture'})).toHaveCount(0);
});

test('two files for one place wait until one is picked',async({page})=>{
 await pictures(page);
 await choose(page,[file('starwars.jpg',await draw(page,'#c00',64,36,'image/jpeg'),'image/jpeg'),file('starwars.png',await draw(page,'#0c0'))]);
 const two=report(page).getByRole('group',{name:'Two files for starwars'});
 await expect(two.getByRole('radio')).toHaveCount(2);expect(await stored(page)).toEqual({});
 await two.getByRole('radio',{name:'starwars.png'}).check();await report(page).getByRole('button',{name:'Save choices'}).click();
 await expect.poll(async()=>Object.keys(await stored(page))).toEqual(['starwars']);
 expect((await page.request.get(API+'/starwars?rev='+(await stored(page)).starwars)).headers()['content-type']).toBe('image/png');
 await expect(two).toHaveCount(0);
});

test('one failure does not stop the others, and leaving while importing asks first',async({page})=>{
 let open;const gate=new Promise(r=>open=r);
 await page.route('**/api/gm-pictures',async r=>{
  const data=r.request().postDataJSON();
  if(data?.slot==='dnd')return r.fulfill({status:500,json:{error:{message:'The picture could not be saved.'}}});
  if(data?.slot==='cyberpunk')await gate;
  return r.continue();
 });
 await pictures(page);
 await choose(page,[file('dnd.png',await draw(page)),file('starwars.png',await draw(page)),file('cyberpunk.png',await draw(page))]);
 await expect.poll(async()=>Object.keys(await stored(page))).toEqual(['starwars']);
 expect(await page.evaluate(()=>window.dispatchEvent(new Event('beforeunload',{cancelable:true})))).toBe(false);
 await page.locator('.gm-pictures-page').getByRole('button',{name:'← Campaigns'}).click();
 await page.locator('#confirm-cancel').click();await expect(page.locator('.gm-pictures-page')).toBeVisible();
 open();
 await expect(report(page).getByRole('group',{name:'The picture could not be saved.'})).toContainText('dnd.png');
 expect(Object.keys(await stored(page)).sort()).toEqual(['cyberpunk','starwars']);
 expect(await page.evaluate(()=>window.dispatchEvent(new Event('beforeunload',{cancelable:true})))).toBe(true);
});

test('the page left and opened again during an import can import again',async({page})=>{
 let open;const gate=new Promise(r=>open=r);
 await page.route('**/api/gm-pictures',async r=>{if(r.request().postDataJSON()?.slot==='dnd')await gate;return r.continue()});
 await pictures(page);await choose(page,[file('dnd.png',await draw(page))]);
 await page.locator('.gm-pictures-page').getByRole('button',{name:'← Campaigns'}).click();
 await page.locator('#confirm-accept').click();await expect(page.locator('.gm-pictures-page')).toHaveCount(0);
 await pictures(page);open();
 await expect.poll(async()=>Object.keys(await stored(page))).toEqual(['dnd']);
 await expect(report(page)).toContainText('1 picture saved');
 await choose(page,[file('starwars.png',await draw(page,'#0c0'))]);
 await expect.poll(async()=>Object.keys(await stored(page)).sort()).toEqual(['dnd','starwars']);
});

test('a large picture gets a small copy of 640 pixels',async({page})=>{
 await pictures(page);
 await choose(page,[file('dnd.png',await draw(page,'#c00',1280,400)),file('cyberpunk.png',await draw(page,'#c00',320,200))]);
 await expect.poll(async()=>Object.keys(await stored(page)).length).toBe(2);
 const look=slot=>page.evaluate(async address=>{
  const bitmap=await createImageBitmap(await (await fetch(address)).blob());
  const canvas=Object.assign(document.createElement('canvas'),{width:bitmap.width,height:bitmap.height}),ctx=canvas.getContext('2d');
  ctx.drawImage(bitmap,0,0);
  return {size:[bitmap.width,bitmap.height],corner:[...ctx.getImageData(1,1,1,1).data].slice(0,3)};
 },API+'/'+slot+'?thumb=1&rev='+rev[slot]);
 const rev=await stored(page);
 const large=await look('dnd');expect(large.size).toEqual([640,200]);
 expect((await look('cyberpunk')).size).toEqual([320,200]);
 // Transparent parts sit on the night color, #090A14.
 large.corner.forEach((value,i)=>expect(Math.abs(value-[9,10,20][i])).toBeLessThan(6));
});

// The picture follows the choice.
const source=async(page,locator)=>await locator.locator('.gm-picture img').first().getAttribute('src');
const from=(slot,rev,thumb=true)=>new RegExp('/api/gm-pictures/'+slot+'\\?rev='+rev[slot]+(thumb?'&thumb=1':'')+'$');
async function three(page){
 for(const [slot,color] of [['starwars','#c00'],['starwars-old-republic','#0c0'],['starwars-clone-wars','#00c']])await give(page,slot,color);
 await game(page);return stored(page);
}
const launch=page=>settings(page).locator('.gm-banner img');
const card=(page,id)=>page.locator('#gm-root .gm-setting-card-actions [data-id="'+id+'"]').first().locator('xpath=ancestor::article');
const era=(page,name)=>page.locator('#gm-root article',{has:page.getByRole('heading',{name,exact:true})});
async function brief(page,name){
 await page.locator('#gm-root [data-act="preset"][data-id="starwars"]').click();
 await era(page,name).locator('[data-act="era"]').click();
 await page.locator('#gm-root [data-act="role-player"]').click();
}
const banner=page=>page.locator('#gm-root .sw-brief .gm-banner img');

test('Game settings and the game cards show the chosen game',async({page})=>{
 await expect(card(page,'dnd').locator('.gm-picture svg')).toHaveCount(1);
 const rev=await three(page);await openSettings(page);
 await expect(launch(page)).toHaveAttribute('src',from('starwars',rev));
 await expect(card(page,'starwars').locator('img')).toHaveAttribute('src',from('starwars',rev));
 await expect(card(page,'starwars').locator('img')).toHaveAttribute('loading','lazy');
 await expect(card(page,'starwars').locator('img')).toHaveAttribute('alt','');
 await settings(page).getByRole('combobox',{name:'Setting'}).selectOption('dnd');
 await expect(launch(page)).toHaveCount(0);
 await expect(settings(page).locator('.gm-banner svg')).toHaveCount(1);
 for(const id of ['dnd','middle','cyberpunk'])await expect(card(page,id).locator('.gm-picture.gm-world-'+id+' svg')).toHaveCount(1);
});

test('the era choice and the story period change the picture',async({page})=>{
 const rev=await three(page);
 await page.locator('#gm-root [data-act="preset"][data-id="starwars"]').click();
 for(const [name,slot] of [['Old Republic','starwars-old-republic'],['Galactic Republic','starwars'],['New Republic','starwars']])
  expect(await source(page,era(page,name))).toMatch(from(slot,rev));
 await era(page,'Galactic Republic').locator('[data-act="era"]').click();
 await page.locator('#gm-root [data-act="role-player"]').click();
 const period=page.locator('[data-brief="period"]');
 await period.selectOption('The Clone Wars');await expect(banner(page)).toHaveAttribute('src',from('starwars-clone-wars',rev));
 await period.selectOption('The High Republic');await expect(banner(page)).toHaveAttribute('src',from('starwars',rev));
 await page.locator('#gm-root [data-act="eras"]').click();
 await era(page,'Old Republic').locator('[data-act="era"]').click();
 await page.locator('#gm-root [data-act="role-player"]').click();
 // A period without a picture shows its era's.
 await expect(banner(page)).toHaveAttribute('src',from('starwars-old-republic',rev));
});

test('the editions, periods and settings of the other games have their own place',async({page})=>{
 await give(page,'dnd-3-5','#c00');await give(page,'middle-earth','#0c0');await game(page);const rev=await stored(page);
 await page.locator('#gm-root [data-act="preset"][data-id="dnd"]').click();
 expect(await source(page,era(page,'D&D 3.5'))).toMatch(from('dnd-3-5',rev));
 await expect(era(page,'D&D 5e').locator('.gm-picture.gm-world-dnd svg')).toHaveCount(1);
 await page.locator('#gm-root [data-act="home"]').click();
 await page.locator('#gm-root [data-act="preset"][data-id="middle"]').click();
 expect(await source(page,era(page,'The Long Twilight'))).toMatch(from('middle-earth',rev));
 await era(page,'The Long Twilight').locator('[data-act="era"]').click();
 await page.locator('#gm-root [data-act="role-player"]').click();
 await expect(banner(page)).toHaveAttribute('src',from('middle-earth',rev));
});

test('an old cover is used until a new picture replaces it',async({page})=>{
 const cover='data:image/jpeg;base64,'+(await draw(page,'#cc0',32,18,'image/jpeg')).toString('base64');
 await page.evaluate(([key,cover])=>localStorage.setItem(key,JSON.stringify({v:1,campaigns:[],settings:[],current:null,catalog:{starwars:{cover}}})),[KEY,cover]);
 await game(page);await openSettings(page);
 await expect(launch(page)).toHaveAttribute('src',cover);await expect(card(page,'starwars').locator('img')).toHaveAttribute('src',cover);
 await give(page,'starwars','#c00');await game(page);const rev=await stored(page);
 await expect(card(page,'starwars').locator('img')).toHaveAttribute('src',from('starwars',rev));
 await post(page,{op:'remove',slot:'starwars'});await game(page);
 await expect(card(page,'starwars').locator('img')).toHaveAttribute('src',cover);
});

test('an old campaign, or names that no longer exist, get a picture or the gradient',async({page})=>{
 await three(page);
 const found=await page.evaluate(async()=>{
  await gmPictures.load();
  return [{},{world:'starwars'},{world:'starwars',period:'The Clone Wars'},{world:'starwars',era:'Galactic Empire',period:'Gone'},
   {world:'starwars',era:'Old Republic',period:'Gone'},{world:'starwars',era:'Gone',period:'Gone'},{world:'gone'},{world:'custom'}].map(c=>gmPictures.slotFor(c));
 });
 expect(found).toEqual(['starwars','starwars','starwars','starwars','starwars-old-republic','starwars',null,null]);
 expect(await page.evaluate(()=>gmPictures.html({world:'starwars'},{large:true}))).not.toContain('thumb=1');
});

test('the picture of an era is changed on its own card',async({page})=>{
 await game(page);await page.locator('#gm-root [data-act="preset"][data-id="starwars"]').click();
 const names=['Old Republic','Galactic Republic','Galactic Empire','New Republic'];
 for(const name of names)await expect(era(page,name).getByRole('button',{name:'Change picture'})).toBeVisible();
 // A quiet icon: its name is for screen readers and the tooltip.
 const icon=era(page,'Old Republic').getByRole('button',{name:'Change picture'});
 expect((await icon.textContent()).trim()).toBe('');await expect(icon).toHaveAttribute('title','Change picture');
 expect((await icon.boundingBox()).width).toBeLessThanOrEqual(32);
 const one=era(page,'Galactic Empire'),picker=page.waitForEvent('filechooser');
 await one.getByRole('button',{name:'Change picture'}).click();
 await (await picker).setFiles({name:'any name.png',mimeType:'image/png',buffer:await draw(page,'#0c0')});
 await expect(one.locator('.gm-picture img')).toHaveAttribute('src',/starwars-galactic-empire\?/);
 expect(Object.keys(await stored(page))).toEqual(['starwars-galactic-empire']);
 // The card is still there to be chosen, and the others kept their own look.
 await expect(era(page,'New Republic').locator('.gm-picture svg')).toBeVisible();
 await one.locator('input[type=file]').setInputFiles({name:'x.png',mimeType:'image/png',buffer:Buffer.from('not a picture')});
 await expect(page.getByText('This file is not a JPEG, PNG or WebP image.').first()).toBeVisible();
 expect(Object.keys(await stored(page))).toEqual(['starwars-galactic-empire']);
});

test('with the pictures switched off none is shown or asked for',async({page})=>{
 await three(page);const asked=[];
 await page.evaluate(()=>viAppearance.set({pictures:false}));
 // The page drawn before the change may still ask for its picture: it is left before listening.
 await game(page);
 page.on('request',r=>{if(r.url().includes('/api/gm-pictures'))asked.push(r.url())});
 await game(page);await openSettings(page);
 await expect(card(page,'starwars').locator('svg').first()).toBeVisible();
 await settings(page).locator('summary').click();
 await page.locator('#gm-root [data-act="preset"][data-id="starwars"]').click();
 await era(page,'Old Republic').locator('[data-act="era"]').click();
 await page.locator('#gm-root [data-act="role-player"]').click();
 await expect(page.locator('#gm-root .sw-brief')).toBeVisible();
 await expect(page.locator('#gm-root img[src*="gm-pictures"]')).toHaveCount(0);expect(asked).toEqual([]);
});

test('no secret of a campaign reaches a picture',async({page})=>{
 await three(page);
 const secrets=['SECRET-OBJECTIVE','SECRET-CARD','SECRET-GOAL'];
 const html=await page.evaluate(async([a,b,c])=>{
  await gmPictures.load();
  const campaign={setup:{world:'starwars',era:['Old Republic'],profile:{period:'Mandalorian Wars'},objective:a},
   gm_only:{cards:[b],npcs:[{goal:c}]}};
  return gmPictures.html({world:campaign.setup.world,era:campaign.setup.era[0],period:campaign.setup.profile.period,...campaign},{large:true});
 },secrets);
 for(const secret of secrets)expect(html).not.toContain(secret);
 await brief(page,'Old Republic');
 const attributes=await page.locator('#gm-root .gm-picture').evaluateAll(all=>all.map(x=>x.outerHTML).join(''));
 expect(attributes).toContain('starwars-old-republic');expect(attributes).not.toMatch(/SECRET|title=/);
});

test('the picture stays small enough to leave the choices in view',async({page})=>{
 await three(page);await page.setViewportSize({width:1366,height:768});await openSettings(page);
 expect((await launch(page).boundingBox()).height).toBeLessThanOrEqual(130);
 await settings(page).locator('summary').click();await brief(page,'Old Republic');
 expect((await banner(page).boundingBox()).width).toBeLessThanOrEqual(421);
});
