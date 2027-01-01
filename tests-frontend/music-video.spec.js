import {test,expect} from '@playwright/test';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {pinBars} from './bars.js';

test.beforeEach(({page})=>pinBars(page));

// video-tiny.mp4 is an 8 second VP9 clip; music-silence.mp3 has sound only.
async function withLibrary(page,body){
 const folder=await fs.mkdtemp(path.join(os.tmpdir(),'vi-video-test-'));
 await fs.copyFile('tests-frontend/fixtures/video-tiny.mp4',path.join(folder,'Test clip.mp4'));
 await fs.copyFile('tests-frontend/fixtures/music-silence.mp3',path.join(folder,'song.mp3'));
 await page.goto('/');
 const headers={Origin:new URL(page.url()).origin},post=data=>page.request.post('/api/music',{data,headers});
 await post({op:'add_root',path:folder});await post({op:'scan'});
 const ui={panel:page.locator('#music-panel'),dock:page.locator('#music-slot'),box:page.locator('#music-video'),
  media:page.locator('#vi-music-audio')};
 ui.playTrack=async name=>{
  if(await ui.panel.isHidden())await ui.dock.getByRole('button',{name:'Open music library'}).click();
  await ui.panel.getByRole('button',{name:'Tracks',exact:true}).click();
  await ui.panel.locator('.mp-song').filter({hasText:name}).click();
  await expect.poll(()=>ui.media.evaluate(a=>!a.paused&&a.currentTime>0.2)).toBe(true);
 };
 try{await body(ui)}finally{
  // Cleanup must not replace the real failure with its own timeout.
  const meta=await page.request.get('/api/music/meta').then(r=>r.json()).catch(()=>({roots:[]}));
  const root=meta.roots.find(r=>r.path===folder);
  if(root)await post({op:'remove_root',id:root.id}).catch(()=>{});
  await fs.rm(folder,{recursive:true,force:true});
 }
}
const close=ui=>ui.panel.getByRole('button',{name:'Close music'}).click();

test.describe('Video player',()=>{
 test.skip(!!process.env.VI_STUDIO_URL,'Requires isolated test database.');

 test('shows inside the open panel, floats when the panel is closed, and keeps playing',async({page})=>{
  await withLibrary(page,async ui=>{
   await ui.playTrack('Test clip');
   await expect(ui.panel.locator('#music-video video')).toBeVisible();
   await close(ui);
   await expect(ui.box).toBeVisible();
   await expect(ui.panel.locator('#music-video')).toHaveCount(0);
   await expect.poll(()=>ui.media.evaluate(a=>!a.paused)).toBe(true);
   const box=await ui.box.boundingBox(),dock=await ui.dock.boundingBox();
   expect(box.width).toBeGreaterThanOrEqual(280);
   expect(box.y+box.height).toBeLessThanOrEqual(dock.y);
   // By default it must not sit on the message box.
   const send=await page.getByRole('button',{name:'Send',exact:true}).boundingBox();
   expect(box.y+box.height).toBeLessThanOrEqual(send.y);
   await page.screenshot({path:'artifacts/music-video-floating.png'});
   await ui.playTrack('Test track');
   await expect(ui.box).toBeHidden();
  });
 });

 test('hides the picture without stopping the sound',async({page})=>{
  await withLibrary(page,async ui=>{
   await ui.playTrack('Test clip');await close(ui);
   await ui.box.locator('video').hover();
   await ui.box.getByRole('button',{name:'Hide video'}).click();
   await expect(ui.box).toBeHidden();
   await expect.poll(()=>ui.media.evaluate(a=>!a.paused)).toBe(true);
   await ui.dock.getByRole('button',{name:'Show video'}).click();
   await expect(ui.box).toBeVisible();
   await expect(ui.dock.getByRole('button',{name:'Show video'})).toBeHidden();
  });
 });

 test('goes full screen and back',async({page})=>{
  await withLibrary(page,async ui=>{
   await ui.playTrack('Test clip');await close(ui);
   const full=()=>page.evaluate(()=>document.fullscreenElement?.id||'');
   await ui.box.locator('video').hover();
   await ui.box.getByRole('button',{name:'Full screen',exact:true}).click();
   await expect.poll(full).toBe('music-video');
   await ui.box.locator('video').hover();
   await ui.box.getByRole('button',{name:'Exit full screen'}).click();
   await expect.poll(full).toBe('');
   await ui.box.locator('video').dblclick();
   await expect.poll(full).toBe('music-video');
  });
 });

 test('window can be dragged or moved with arrows, stays on screen and remembers its place',async({page})=>{
  await withLibrary(page,async ui=>{
   await ui.playTrack('Test clip');await close(ui);
   const handle=ui.box.getByRole('button',{name:'Move video window'});
   await ui.box.locator('video').hover();
   const start=await ui.box.boundingBox(),grip=await handle.boundingBox();
   const drag=async(x,y)=>{await ui.box.locator('video').hover();const g=await handle.boundingBox();await page.mouse.move(g.x+20,g.y+g.height/2);await page.mouse.down();await page.mouse.move(x,y,{steps:4});await page.mouse.up()};
   await drag(grip.x+20-300,grip.y+grip.height/2-200);
   const moved=await ui.box.boundingBox();
   expect(Math.abs(moved.x-(start.x-300))).toBeLessThan(3);expect(Math.abs(moved.y-(start.y-200))).toBeLessThan(3);
   await handle.press('ArrowRight');
   expect((await ui.box.boundingBox()).x).toBeGreaterThan(moved.x);
   await drag(-500,-500);
   const clamped=await ui.box.boundingBox();
   expect(clamped.x).toBeGreaterThanOrEqual(0);expect(clamped.y).toBeGreaterThanOrEqual(0);
   await page.reload();
   await ui.dock.getByRole('button',{name:'Play music'}).click();
   await expect(ui.box).toBeVisible();
   const again=await ui.box.boundingBox();
   expect(Math.abs(again.x-clamped.x)).toBeLessThan(3);expect(Math.abs(again.y-clamped.y)).toBeLessThan(3);
   await page.setViewportSize({width:390,height:700});
   await expect.poll(async()=>{const b=await ui.box.boundingBox();return b.x>=0&&b.x+b.width<=390&&b.y+b.height<=700}).toBe(true);
  });
 });

 test('controls sit under the picture and fade in only when wanted',async({page})=>{
  await withLibrary(page,async ui=>{
   await ui.playTrack('Test clip');await close(ui);
   await page.mouse.move(5,5);
   const bar=ui.box.locator('.mp-video-bar'),opacity=()=>bar.evaluate(e=>getComputedStyle(e).opacity);
   await expect.poll(opacity).toBe('0');
   expect(await bar.evaluate(e=>getComputedStyle(e).transitionProperty)).toContain('opacity');
   const picture=await ui.box.locator('video').boundingBox(),below=await bar.boundingBox();
   expect(below.y).toBeGreaterThanOrEqual(picture.y+picture.height-1);
   await ui.box.locator('video').hover();
   await expect.poll(opacity).toBe('1');
   await bar.getByRole('button',{name:'Pause music'}).hover();
   await expect.poll(opacity).toBe('1');
   await page.screenshot({path:'artifacts/music-video-controls.png'});
   await page.mouse.move(5,5);
   await expect.poll(opacity).toBe('0');
   // Keyboard users see it too.
   await bar.getByRole('button',{name:'Move video window'}).focus();await page.keyboard.press('Tab');
   await expect.poll(opacity).toBe('1');
   await page.evaluate(()=>document.activeElement.blur());
   // Dragged to the bottom, the bar stays on screen.
   await ui.box.locator('video').hover();
   const grip=await bar.getByRole('button',{name:'Move video window'}).boundingBox();
   await page.mouse.move(grip.x+20,grip.y+grip.height/2);await page.mouse.down();await page.mouse.move(600,3000,{steps:4});await page.mouse.up();
   const low=await bar.boundingBox();
   expect(low.y+low.height).toBeLessThanOrEqual(page.viewportSize().height);
   // In full screen it goes away once the mouse rests.
   await ui.box.locator('video').dblclick();
   await expect.poll(()=>page.evaluate(()=>document.fullscreenElement?.id||'')).toBe('music-video');
   await page.mouse.move(400,300);await page.mouse.move(420,320);
   await expect.poll(opacity).toBe('1');
   await expect.poll(opacity,{timeout:6000}).toBe('0');
  });
 });
});
