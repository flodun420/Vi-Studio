import {test,expect} from '@playwright/test';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {pinBars} from './bars.js';

test.beforeEach(({page})=>pinBars(page));

const saved={queue:[{id:'a'.repeat(32),title:'Saved title',artist:'Saved artist',album:'Saved album'}],current:'a'.repeat(32),volume:0.5};
const openDock=async page=>{
 await page.addInitScript(value=>localStorage.setItem('vi.music.player.v1',value),JSON.stringify(saved));
 await page.goto('/');
 return page.locator('#music-slot');
};

test('Dock shows title then artist on one line',async({page})=>{
 const dock=await openDock(page);
 const title=dock.locator('.mp-track-title'),artist=dock.locator('.mp-track-sub');
 await expect(title).toHaveText('Saved title');
 await expect(artist).toHaveText('Saved artist');
 for(const width of [1440,920]){
  await page.setViewportSize({width,height:900});
  const a=await title.boundingBox(),b=await artist.boundingBox();
  // The two sizes of text share a line: how close their middles are depends on the font.
  expect(Math.abs((a.y+a.height/2)-(b.y+b.height/2))).toBeLessThan(Math.min(a.height,b.height)/2);
  expect(b.x).toBeGreaterThanOrEqual(a.x+a.width);
 }
});

test('Dock volume button opens a slider that drives the player',async({page})=>{
 const dock=await openDock(page);
 const button=dock.getByRole('button',{name:'Volume',exact:true});
 const slider=dock.getByRole('slider',{name:'Music volume'});
 await expect(slider).toBeHidden();
 // In a narrow window, the volume is in the open library.
 await page.setViewportSize({width:1440,height:900});
 await button.click();
 await expect(button).toHaveAttribute('aria-expanded','true');
 await expect(slider).toBeVisible();
 await expect(slider).toHaveValue('0.5');
 await slider.fill('0.2');
 await expect.poll(()=>page.locator('#vi-music-audio').evaluate(a=>a.volume)).toBeCloseTo(0.2);
 for(const width of [1440,390]){
  await page.setViewportSize({width,height:900});
  const box=await slider.boundingBox();
  expect(box.x).toBeGreaterThanOrEqual(0);expect(box.x+box.width).toBeLessThanOrEqual(width);
  // The slider must be on top, not clipped or covered by the page.
  expect(await slider.evaluate(el=>{const r=el.getBoundingClientRect();return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===el})).toBe(true);
 }
 await page.keyboard.press('Escape');
 await expect(slider).toBeHidden();
 // In a narrow window, the volume is in the open library.
 await page.setViewportSize({width:1440,height:900});
 await button.click();
 await page.locator('#main-content').click({position:{x:5,y:5}});
 await expect(slider).toBeHidden();
});

test('Browse adds the folder chosen in the folder dialog',async({page})=>{
 test.skip(!!process.env.VI_STUDIO_URL,'Requires isolated test database.');
 const folder=await fs.mkdtemp(path.join(os.tmpdir(),'vi-music-pick-'));
 // The KDE dialog cannot run headless; only its answer is simulated.
 await page.route('**/api/music',async route=>route.request().postDataJSON()?.op==='pick_folder'?route.fulfill({json:{path:folder}}):route.continue());
 await page.goto('/');
 const panel=page.locator('#music-panel');
 let rootId='';
 try{
  await page.locator('#music-slot').getByRole('button',{name:'Open music library'}).click();
  await panel.getByRole('button',{name:'Folders',exact:true}).click();
  await panel.getByRole('button',{name:'Browse…',exact:true}).click();
  await expect(panel.getByText(folder,{exact:true})).toBeVisible();
  rootId=(await page.request.get('/api/music/meta').then(r=>r.json())).roots.find(r=>r.path===folder).id;
 }finally{
  if(rootId)await page.request.post('/api/music',{data:{op:'remove_root',id:rootId},headers:{Origin:new URL(page.url()).origin}});
  await fs.rm(folder,{recursive:true,force:true});
 }
});

test('Indexed folders stay folded until asked',async({page})=>{
 test.skip(!!process.env.VI_STUDIO_URL,'Requires isolated test database.');
 const folder=await fs.mkdtemp(path.join(os.tmpdir(),'vi-music-fold-'));
 await page.goto('/');
 const headers={Origin:new URL(page.url()).origin},post=data=>page.request.post('/api/music',{data,headers});
 await post({op:'add_root',path:folder});
 const panel=page.locator('#music-panel'),row=panel.getByText(folder,{exact:true}),summary=panel.locator('summary',{hasText:'Indexed folders'});
 try{
  await page.locator('#music-slot').getByRole('button',{name:'Open music library'}).click();
  await panel.getByRole('button',{name:'Folders',exact:true}).click();
  await expect(summary).toHaveText('Indexed folders (1)');
  await expect(row).toBeHidden();
  await summary.click();
  await expect(row).toBeVisible();
  await panel.getByRole('button',{name:'Tracks',exact:true}).click();
  await panel.getByRole('button',{name:'Folders',exact:true}).click();
  await expect(row).toBeVisible();
 }finally{
  const root=(await page.request.get('/api/music/meta').then(r=>r.json())).roots.find(r=>r.path===folder);
  if(root)await post({op:'remove_root',id:root.id});
  await fs.rm(folder,{recursive:true,force:true});
 }
});

test('A whole album can be added to a playlist',async({page})=>{
 test.skip(!!process.env.VI_STUDIO_URL,'Requires isolated test database.');
 const folder=await fs.mkdtemp(path.join(os.tmpdir(),'vi-music-album-'));
 await fs.copyFile('tests-frontend/fixtures/music-silence.mp3',path.join(folder,'one.mp3'));
 await fs.copyFile('tests-frontend/fixtures/music-silence-2.mp3',path.join(folder,'two.mp3'));
 await page.goto('/');
 const headers={Origin:new URL(page.url()).origin},post=data=>page.request.post('/api/music',{data,headers});
 await post({op:'add_root',path:folder});await post({op:'scan'});
 const {id}=await (await post({op:'create_playlist',name:'Album mix'})).json();
 const albums=(await (await page.request.get('/api/music/tracks?mode=albums')).json()).items;
 const panel=page.locator('#music-panel');
 try{
  await page.locator('#music-slot').getByRole('button',{name:'Open music library'}).click();
  await panel.getByRole('button',{name:'Albums',exact:true}).click();
  const row=panel.locator('.mp-group-row').filter({hasText:albums[0].album});
  await row.getByRole('button',{name:'Add album to playlist'}).click();
  await panel.locator('.mp-add-playlist select').selectOption(id);
  await panel.getByRole('button',{name:'Add',exact:true}).click();
  await expect(panel.getByRole('status')).toHaveText(new RegExp('^'+albums[0].tracks+' tracks? added to the playlist\\.$'));
  await expect(panel.locator('.mp-add-playlist')).toHaveCount(0);
  const saved=await (await page.request.get('/api/music/tracks?mode=playlist&id='+id)).json();
  expect(saved.total).toBe(albums[0].tracks);
 }finally{
  // Cleanup must not replace the real failure with its own timeout.
  await post({op:'delete_playlist',playlist:id}).catch(()=>{});
  const meta=await page.request.get('/api/music/meta').then(r=>r.json()).catch(()=>({roots:[]}));
  const root=meta.roots.find(r=>r.path===folder);
  if(root)await post({op:'remove_root',id:root.id}).catch(()=>{});
  await fs.rm(folder,{recursive:true,force:true});
 }
});
