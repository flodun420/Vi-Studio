import {test,expect} from '@playwright/test';
import {contrasts} from './contrast.js';
import {openHome} from './dashboard-settings.js';

// The Aurora look of the tiles: neutral at rest, tinted under the pointer, one color per widget.
const IDS=['weather','writer','loulou','briefing','planner','tasks','game','note','games','culture'];
const ACCENT={writer:'#be9af7',planner:'#83cba7',tasks:'#83cba7',loulou:'#77e6cd',game:'#eba66b'};
const PLACE={name:'Test town',lat:43.88,lon:4.85};
const DAYS=['25','26','27','28','29','30','31'].map(d=>'2026-12-'+d);
const HOURS=DAYS.flatMap(day=>Array.from({length:24},(_,h)=>day+'T'+String(h).padStart(2,'0')+':00'));
const FORECAST={
 current:{time:'2026-12-25T10:00',temperature_2m:18.4,weather_code:0},
 hourly:{time:HOURS,temperature_2m:HOURS.map(()=>12),weather_code:HOURS.map(()=>3),precipitation_probability:HOURS.map(()=>15)},
 daily:{time:DAYS,temperature_2m_min:DAYS.map(()=>10),temperature_2m_max:DAYS.map(()=>22),precipitation_probability_max:DAYS.map(()=>20),weather_code:DAYS.map(()=>0)}
};
const tile=(page,id)=>page.locator('.daily-widget[data-widget='+id+']');

async function open(page,size,{weather=200}={}){
 await page.setViewportSize({width:2560,height:1440});
 await page.route('**/api/weather?*',route=>route.fulfill({status:weather,json:weather===200?FORECAST:{}}));
 await page.addInitScript(([rows,place])=>{
  localStorage.setItem('vi.weather.location',JSON.stringify(place));
  if(!localStorage.getItem('look.seeded'))localStorage.setItem('vi.dashboard.layout.v2',JSON.stringify(rows));
  localStorage.setItem('look.seeded','1');
 },[IDS.map((id,i)=>({id,size,side:['left','right','below'][i%3],hidden:false})),PLACE]);
 await openHome(page);
 await expect(tile(page,'weather')).toHaveAttribute('data-state',weather===200?'ready':'error');
 for(const id of IDS)await expect(tile(page,id)).not.toHaveAttribute('data-state','loading');
}
const style=(node,...names)=>node.evaluate((n,names)=>Object.fromEntries(names.map(k=>[k,getComputedStyle(n)[k]])),names);
// What a computed color looks like, whatever its notation.
const rgb=(page,color)=>page.evaluate(c=>{const x=document.createElement('canvas').getContext('2d');x.fillStyle=c;x.fillRect(0,0,1,1);return [...x.getImageData(0,0,1,1).data].join()},color);
const token=(page,name)=>page.evaluate(name=>getComputedStyle(document.documentElement).getPropertyValue(name).trim(),name);
const low=list=>list.filter(x=>x.ratio<4.5).map(x=>x.text+' '+x.ratio.toFixed(2));

let errors;
test.beforeEach(async({page})=>{errors=[];page.on('pageerror',e=>errors.push(e.message))});
test.afterEach(async({page})=>{expect(errors).toEqual([]);await page.unrouteAll({behavior:'ignoreErrors'})});

test('At rest the tiles are neutral panels, each with its own color on the icon',async({page})=>{
 await open(page,'medium');
 const float=await rgb(page,await token(page,'--vi-float')),border=await rgb(page,await token(page,'--vi-border'));
 for(const id of IDS){
  const s=await style(tile(page,id),'backgroundColor','borderTopColor','borderTopLeftRadius','backgroundImage');
  expect(s.borderTopLeftRadius,id).toBe('24px');
  expect(await rgb(page,s.borderTopColor),id).toBe(border);
  if(!['weather','game'].includes(id)){
   expect(await rgb(page,s.backgroundColor),id).toBe(float);
   expect(s.backgroundImage,id).toBe('none');
  }
  // One color per tile, on the icon.
  const color=await tile(page,id).evaluate(n=>getComputedStyle(n).getPropertyValue('--widget-color').trim());
  expect(color,id).not.toBe('');
  const icon=(await style(tile(page,id).locator('.dw-icon'),'color')).color;
  expect(await rgb(page,icon),id).toBe(await rgb(page,color));
  if(ACCENT[id])expect(await rgb(page,icon),id).toBe(await rgb(page,ACCENT[id]));
 }
});

test('A Small tile has the small radius',async({page})=>{
 await open(page,'small');
 expect((await style(tile(page,'writer'),'borderTopLeftRadius')).borderTopLeftRadius).toBe('20px');
});

test('Hover and keyboard focus tint the border and the background',async({page})=>{
 await open(page,'medium');
 for(const id of ['writer','loulou','weather','game']){
  const look=()=>style(tile(page,id),'borderTopColor','backgroundImage','backgroundColor');
  await page.mouse.move(0,0);await page.evaluate(()=>document.activeElement.blur());
  const rest=await look();
  await tile(page,id).hover({position:{x:5,y:40}});
  await expect.poll(async()=>(await look()).borderTopColor,id).not.toBe(rest.borderTopColor);
  const hover=await look();
  expect([hover.backgroundColor,hover.backgroundImage].join(),id).not.toBe([rest.backgroundColor,rest.backgroundImage].join());
  await page.mouse.move(0,0);
  await tile(page,id).locator('.dw-title').focus();
  await expect.poll(async()=>(await look()).borderTopColor,id).not.toBe(rest.borderTopColor);
  expect((await look()).backgroundImage,id).not.toBe(rest.backgroundImage);
 }
});

test('The main action of a tile is colored text, and no button is filled',async({page})=>{
 await open(page,'medium');
 const raised=await rgb(page,await token(page,'--vi-surface-raised'));
 const found=await page.locator('.daily-widget').evaluateAll(tiles=>tiles.map(t=>({id:t.dataset.widget,color:getComputedStyle(t).getPropertyValue('--widget-color').trim(),
  buttons:[...t.querySelectorAll('.dw-actions button,.dw-buttons button')].filter(b=>!b.hidden&&b.getClientRects().length).map(b=>({text:b.textContent,color:getComputedStyle(b).color,back:getComputedStyle(b).backgroundColor}))})));
 const withButtons=found.filter(t=>t.buttons.length);
 expect(withButtons.length).toBeGreaterThan(3);
 for(const t of withButtons){
  expect(await rgb(page,t.buttons[0].color),t.id+' '+t.buttons[0].text).toBe(await rgb(page,t.color));
  for(const b of t.buttons)expect(await rgb(page,b.back),t.id+' '+b.text).toBe(raised);
 }
});

test('Weather keeps a light tint for each sky, Game Master a light amber one',async({page})=>{
 await open(page,'medium');
 const float=await rgb(page,await token(page,'--vi-float')),seen=new Set();
 for(const sky of ['','cloudy','rain','snow']){
  await tile(page,'weather').evaluate((n,sky)=>{n.dataset.sky=sky},sky);
  seen.add(await rgb(page,(await style(tile(page,'weather'),'backgroundColor')).backgroundColor));
 }
 expect(seen.has(float)).toBe(false);expect(seen.size).toBe(4);
 const amber=(await rgb(page,(await style(tile(page,'game'),'backgroundColor')).backgroundColor)).split(',').map(Number);
 expect(amber.join()).not.toBe(float);expect(amber[0]).toBeGreaterThan(amber[2]);
});

for(const size of ['small','medium','large'])test('Every text of the ten tiles can be read, '+size,async({page})=>{
 await open(page,size);
 for(const sky of ['','cloudy','rain','snow']){
  await tile(page,'weather').evaluate((n,sky)=>{n.dataset.sky=sky},sky);
  expect(low(await contrasts(page,'.daily-widget *'))).toEqual([]);
 }
 for(const id of IDS){
  await tile(page,id).hover({position:{x:5,y:30}});
  await page.waitForTimeout(250);
  expect(low(await contrasts(page,'[data-widget='+id+'] *')),id+' hovered').toEqual([]);
 }
});

test('The error state can be read',async({page})=>{
 await open(page,'medium',{weather:500});
 expect(low(await contrasts(page,'[data-widget=weather] *'))).toEqual([]);
});

test('A long weather label is cut and given in full by its tooltip',async({page})=>{
 await open(page,'medium');
 const label=tile(page,'weather').locator('.dw-value span');
 const long='Thunderstorm with heavy hail and a very long description that cannot fit on a single line at all';
 await label.evaluate((n,long)=>{n.textContent=long;n.title=n.title&&long},long);
 expect(await label.evaluate(n=>[n.scrollWidth>n.clientWidth,getComputedStyle(n).textOverflow])).toEqual([true,'ellipsis']);
 expect(await label.getAttribute('title')).toBe(long);
});

test('The saved layout of ten tiles is kept as it is',async({page})=>{
 await open(page,'small');
 const read=()=>page.evaluate(()=>localStorage.getItem('vi.dashboard.layout.v3'));
 const before=await read();
 expect(JSON.parse(before)).toHaveLength(10);
 await page.reload();await expect(tile(page,'weather')).toHaveAttribute('data-state','ready');
 expect(await read()).toBe(before);
});

// Gallery, menu and full views cover other content: opaque, in the shared floating color.
async function opaque(page,node,selector){
 await expect(node).toBeVisible();
 await page.waitForTimeout(300);
 expect(await rgb(page,(await style(node,'backgroundColor')).backgroundColor)).toBe(await rgb(page,await token(page,'--vi-float')));
 expect(low(await contrasts(page,selector+' *'))).toEqual([]);
}
test('A tile menu is an opaque float',async({page})=>{
 await open(page,'medium');
 await page.getByRole('button',{name:'More actions for Writer'}).focus();await page.keyboard.press('Enter');
 const menu=page.locator('.dw-menu:popover-open');
 await opaque(page,menu,'.dw-menu:popover-open');
 await menu.getByRole('menuitem').first().hover().catch(()=>{});
 expect(low(await contrasts(page,'.dw-menu:popover-open *'))).toEqual([]);
});
test('The widget gallery is an opaque float',async({page})=>{
 await open(page,'medium');
 await page.getByRole('button',{name:'Customize',exact:true}).click();
 await opaque(page,page.locator('.dashboard-gallery'),'.dashboard-gallery');
});
for(const [name,id] of [['Weather','weather'],['Daily Briefing','briefing']])test('The '+name+' window is an opaque float',async({page})=>{
 await open(page,'medium');
 await tile(page,id).locator('.dw-title').click();
 await opaque(page,page.locator('.widget-dialog[open]'),'.widget-dialog[open]');
});

const shot=(page,name,options)=>page.screenshot({path:'artifacts/aurora-step-3-'+name+'.png',...options});
for(const size of ['small','medium','large'])test('Picture of the ten tiles, '+size,async({page})=>{
 await open(page,size);
 await page.setViewportSize({width:1920,height:1080});await page.waitForTimeout(600);
 await shot(page,size);
 if(size==='medium'){
  await tile(page,'writer').hover({position:{x:5,y:40}});await page.waitForTimeout(300);await shot(page,'hover');
  await page.getByRole('button',{name:'Customize',exact:true}).click();await page.waitForTimeout(600);await shot(page,'gallery');
 }
});
for(const width of [1366,700])test('Picture of the message bar, '+width,async({page})=>{
 await open(page,'medium');
 await page.setViewportSize({width,height:768});await page.waitForTimeout(600);
 const bar=page.locator('.daily-bar');await bar.scrollIntoViewIfNeeded();
 await page.locator('#vi-add').click();await page.waitForTimeout(300);
 await shot(page,'bar-'+width);
});
