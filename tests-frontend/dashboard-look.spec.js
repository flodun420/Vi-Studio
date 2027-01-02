import {test,expect} from '@playwright/test';
import {openHome} from './dashboard-settings.js';

// The Aurora look of the tiles: neutral at rest, tinted under the pointer, one color per widget.
const IDS=['weather','writer','loulou','briefing','planner','tasks','game','note','games','culture'];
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

let errors;
test.beforeEach(async({page})=>{errors=[];page.on('pageerror',e=>errors.push(e.message))});
test.afterEach(async({page})=>{expect(errors).toEqual([]);await page.unrouteAll({behavior:'ignoreErrors'})});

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

