import {Buffer} from 'node:buffer';
import {test,expect} from '@playwright/test';
/* global gmPictures, GM_SLOTS, viAppearance */

// Game Master pictures, all drawn here by a canvas. Nothing leaves the computer.
const API='/api/gm-pictures';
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
 await expect(page.locator('#vi-pocket')).toBeVisible();await empty(page);
 const origin=new URL(page.url()).origin;
 page.on('request',r=>{const url=new URL(r.url());if(/^https?:$/.test(url.protocol)&&url.origin!==origin)outside.push(url.href)});
 await game(page);
});
// The tests share one database: leave no picture behind.
test.afterEach(async({page})=>{
 await page.unrouteAll({behavior:'ignoreErrors'});await empty(page);
 await page.evaluate(()=>localStorage.removeItem('vi.appearance'));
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
