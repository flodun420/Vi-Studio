import {test,expect} from '@playwright/test';
/* global CSSStyleSheet */
import {contrasts} from './contrast.js';
import {inLibrary,openHome} from './dashboard-settings.js';
import {pinBars} from './bars.js';

test.beforeEach(({page})=>pinBars(page));

// The tiles with the longest content they can meet: freezing days, long titles, a failed reading.
const LONG='An unusually long title that nobody would ever type but which happens, chapter twenty-two';
const DAYS=['25','26','27','28','29','30','31'].map(d=>'2026-12-'+d);
const HOURS=DAYS.flatMap(day=>Array.from({length:24},(_,h)=>day+'T'+String(h).padStart(2,'0')+':00'));
const FREEZING={
 current:{time:'2026-12-25T10:00',temperature_2m:-12.4,weather_code:95},
 hourly:{time:HOURS,temperature_2m:HOURS.map(()=>-14),weather_code:HOURS.map(()=>95),precipitation_probability:HOURS.map(()=>100)},
 daily:{time:DAYS,temperature_2m_min:DAYS.map(()=>-15),temperature_2m_max:DAYS.map(()=>-11),precipitation_probability_max:DAYS.map(()=>100),weather_code:DAYS.map(()=>95)}
};
const DOCS=[0,1,2,3].map(i=>({id:'d'+i,title:LONG,updated:9-i,words:123456,goal:0,deleted:null,attachment:'',node:'',status:'Active'}));
const campaign=(id,played)=>({id,name:LONG,created:1,lastPlayedAt:played,sheet:{name:LONG,hp:8,hpMax:14},worldState:{location:LONG},setup:{profile:{role:'player'}},
 scene:Array.from({length:37},(_,i)=>({t:i+2,narration:(LONG+'. ').repeat(8)}))});
const tile=(page,id)=>page.locator('[data-widget='+id+']');

async function open(page,id,size,{weather=200,events=[]}={}){
 await page.route('**/api/settings',async route=>{
  if(route.request().method()==='POST')return route.request().postDataJSON().dashboard_preferences?route.fulfill({json:{ok:true,dashboard_preferences:{}}}):route.fallback();
  const response=await route.fetch();
  return route.fulfill({response,json:{...await response.json(),dashboard_preferences:{weather_location:{name:'Test town',lat:43.88,lon:4.85}}}});
 });
 await page.route('**/api/weather?*',route=>route.fulfill({status:weather,json:weather===200?FREEZING:{}}));
 await page.route('**/api/planner?*',route=>route.fulfill({json:{events,tasks:[],items:[],more:false,summary:{open:0,due:0}}}));
 await page.route('**/api/writer',route=>route.request().postDataJSON().op==='catalog'?route.fulfill({json:{docs:DOCS,nodes:[]}}):route.fallback());
 await page.addInitScript(([row,campaigns])=>{
  localStorage.setItem('vi.weather.location',JSON.stringify({name:'Test town',lat:43.88,lon:4.85}));
  localStorage.setItem('vi-studio-gm-v1',JSON.stringify({v:1,campaigns}));
  localStorage.removeItem('vi.dashboard.layout.v3');localStorage.setItem('vi.dashboard.layout.v2',JSON.stringify([row,...['weather','writer','loulou','briefing','planner','tasks','game','note'].filter(x=>x!==row.id).map(x=>({id:x,hidden:true}))]));
 },[{id,size,side:'left'},[campaign('a',9),campaign('b',8),campaign('c',7),campaign('d',6)]]);
 await openHome(page);
 await expect(tile(page,id)).toHaveAttribute('data-state',weather===200?'ready':'error');
}
const overflow=(page,id)=>tile(page,id).locator('.dw-body').evaluate(n=>[n.scrollHeight-n.clientHeight,n.scrollWidth-n.clientWidth].every(v=>v<=1));
// Whether the words of a node are all shown, without an ellipsis.
const whole=node=>node.evaluate(n=>n.scrollWidth<=n.clientWidth);

let errors;
test.beforeEach(async({page})=>{
 errors=[];page.on('pageerror',e=>errors.push(e.message));
 // The widest font the system can choose, so that a tile which fits here fits everywhere.
 await page.addInitScript(()=>{const wide=new CSSStyleSheet();wide.replaceSync(':root{font-family:"DejaVu Sans",sans-serif!important}');document.adoptedStyleSheets=[wide]});
});
test.afterEach(async({page})=>{await page.unrouteAll({behavior:'ignoreErrors'});expect(errors).toEqual([])});

test('A freezing day keeps each figure of Weather on one line',async({page})=>{
 await open(page,'weather','medium');
 for(const figure of await tile(page,'weather').locator('.dw-stats dd').all())
  expect(await figure.evaluate(n=>{const r=document.createRange();r.selectNodeContents(n);return new Set([...r.getClientRects()].map(b=>Math.round(b.top))).size})).toBe(1);
 expect(await overflow(page,'weather')).toBe(true);
});

test('A long sky name is hyphenated, not cut anywhere',async({page})=>{
 await open(page,'weather','large');
 await expect(tile(page,'weather').getByRole('list',{name:'Next 6 hours'}).locator('small').first()).toHaveText(/^\s*Thunder\u00adstorm$/);
 expect(await overflow(page,'weather')).toBe(true);
});

test('A failed forecast is readable on the colored tile',async({page})=>{
 for(const size of ['small','medium']){
  await open(page,'weather',size,{weather:503});
  expect((await contrasts(page)).filter(x=>x.ratio<4.5),size).toEqual([]);
 }
});

test('A tile that cannot be read says so in full, in the same color everywhere',async({page})=>{
 await page.route(/\/api\/(weather|planner|loulou|writer)\b/,route=>route.fulfill({status:503,json:{}}));
 for(const size of ['small','medium']){
  await page.addInitScript(rows=>{localStorage.removeItem('vi.dashboard.layout.v3');localStorage.setItem('vi.dashboard.layout.v2',JSON.stringify(rows))},
   ['loulou','briefing','writer','planner','tasks','weather','game','note'].map(id=>({id,size,side:'left',hidden:['weather','game','note'].includes(id)})));
  await openHome(page);
  for(const id of ['loulou','briefing','writer','planner','tasks']){
   await expect(tile(page,id)).toHaveAttribute('data-state','error');
   for(const part of ['.dw-title','.dw-text'])expect(await whole(tile(page,id).locator(part)),size+' '+id+' '+part).toBe(true);
   await expect(tile(page,id).locator('.dw-text')).toHaveCSS('color','rgb(255, 152, 164)');
   await expect(tile(page,id).getByRole('button',{name:'Retry'})).toBeVisible();
  }
 }
});

test('The refresh of Weather is named in its menu and in Settings, and can be chosen again',async({page})=>{
 await open(page,'weather','medium');
 await page.getByRole('button',{name:'More actions for Weather',exact:true}).click();
 await expect(page.getByRole('menuitemradio',{name:'Every 30 minutes'})).toBeChecked();
 await page.keyboard.press('Escape');
 const refresh=(await inLibrary(page,'weather')).getByLabel('Refresh'),shown=()=>refresh.evaluate(n=>n.selectedOptions[0]?.textContent);
 expect(await shown()).toBe('Every 30 minutes');
 await refresh.selectOption({label:'On open'});
 await refresh.selectOption({label:'Every 30 minutes'});
 expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('vi.dashboard.layout.v3')).find(r=>r.id==='weather').interval)).toBe(1800);
 await expect((await page.locator('[data-config-widget=writer]')).getByRole('option',{name:'Every 30 minutes'})).toHaveCount(0);
});

for(const [id,fact] of [['writer','123,456 words'],['game','Turn 37']])test('Small '+id+' keeps its figure beside a long title',async({page})=>{
 await open(page,id,'small');
 const detail=tile(page,id).locator('.dw-detail');
 await expect(detail).toContainText(fact);
 expect(await whole(detail)).toBe(true);
 const [inside,outside]=[await detail.boundingBox(),await tile(page,id).boundingBox()];
 expect(inside.x+inside.width).toBeLessThanOrEqual(outside.x+outside.width-40);
 expect(await tile(page,id).locator('.dw-name').evaluate(n=>[n.clientWidth>30,getComputedStyle(n).fontWeight])).toEqual([true,'400']);
});

test('An empty Planner says so in full in the Small tile',async({page})=>{
 await open(page,'planner','small');
 await expect(tile(page,'planner').locator('.dw-text')).toHaveText('No upcoming events');
 expect(await whole(tile(page,'planner').locator('.dw-text'))).toBe(true);
});

test('Large Game Master holds a long scene, the character and three other campaigns',async({page})=>{
 await open(page,'game','large');
 await expect(tile(page,'game').getByRole('listitem')).toHaveCount(3);
 expect(await overflow(page,'game')).toBe(true);
});

test('Save note follows its field in the Large tile',async({page})=>{
 await open(page,'note','large');
 const field=await tile(page,'note').locator('textarea').boundingBox(),save=await tile(page,'note').getByRole('button',{name:'Save note'}).boundingBox();
 expect(save.y-field.y-field.height).toBeLessThanOrEqual(16);
});

test('The chosen sources are ticked in violet',async({page})=>{
 await open(page,'briefing','medium');
 await tile(page,'briefing').getByRole('button',{name:'Open Daily Briefing'}).click();
 await expect(page.getByRole('checkbox',{name:'Agenda'})).toHaveCSS('accent-color','rgb(147, 133, 248)');
});
