import {test,expect} from '@playwright/test';
import {inLibrary,openHome} from './dashboard-settings.js';
import {contrasts} from './contrast.js';
import {go,pinBars} from './bars.js';

test.beforeEach(({page})=>pinBars(page));

// The Weather tile and its full view, against a mocked forecast on a fixed day: Friday 25 December 2026, 10:00.
const PLACE={name:'Test town',lat:43.88,lon:4.85};
const DAYS=['25','26','27','28','29','30','31'].map(d=>'2026-12-'+d);
const HOURS=DAYS.flatMap(day=>Array.from({length:24},(_,h)=>day+'T'+String(h).padStart(2,'0')+':00'));
const forecast=(code=0)=>({
 current:{time:'2026-12-25T10:00',temperature_2m:18.4,weather_code:code},
 hourly:{time:HOURS,temperature_2m:HOURS.map((_,i)=>i%24),weather_code:HOURS.map(()=>3),precipitation_probability:HOURS.map(()=>15)},
 daily:{time:DAYS,temperature_2m_min:DAYS.map((_,i)=>10+i),temperature_2m_max:DAYS.map((_,i)=>22+i),precipitation_probability_max:DAYS.map(()=>20),weather_code:[0,61,73,45,95,3,80]}
});
const tile=page=>page.locator('[data-widget=weather]');
const view=page=>page.getByRole('dialog',{name:'Weather'});

// The answer /api/weather gives when Open-Meteo refuses for the day.
const LIMIT={status:429,error:{code:'weather_limit',message:'The weather service\'s daily limit is reached. Try again tomorrow.'}};
for(const size of ['small','medium','large'])test(`A reached daily limit is said on the ${size} tile`,async({page})=>{
 await open(page,{size,...LIMIT});
 await expect(tile(page).locator('.dw-body')).toHaveText(size==='small'?'Limit reached':LIMIT.error.message);
 await fits(page);
});

test('The weather window says a daily limit reached too',async({page})=>{
 await open(page,LIMIT);
 await tile(page).getByRole('button',{name:'Open Weather'}).click();
 await expect(view(page)).toContainText(LIMIT.error.message);
});

// Settings are answered here, so that no location leaks into the shared test database.
async function open(page,{size='medium',data=forecast(),place=PLACE,status=200,error={}}={}){
 const state={data,status,asked:0,saved:[]};
 await page.route('**/api/settings',async route=>{
  if(route.request().method()==='POST'){
   const choices=route.request().postDataJSON().dashboard_preferences;
   if(!choices)return route.fallback();
   state.saved.push(choices);return route.fulfill({json:{ok:true,dashboard_preferences:choices}});
  }
  const response=await route.fetch(),body=await response.json();
  return route.fulfill({response,json:{...body,dashboard_preferences:place?{weather_location:place}:{}}});
 });
 await page.route('**/api/weather?*',route=>{state.asked++;return route.fulfill({status:state.status,json:state.status===200?state.data:{error}})});
 await page.addInitScript(([weather,row])=>{
  if(sessionStorage.getItem('seeded'))return;sessionStorage.setItem('seeded','1');
  if(weather)localStorage.setItem('vi.weather.location',JSON.stringify(weather));
  localStorage.removeItem('vi.dashboard.layout.v3');localStorage.setItem('vi.dashboard.layout.v2',JSON.stringify([row]));
 },[place,{id:'weather',size,side:'left'}]);
 await openHome(page);
 await expect(tile(page)).toHaveAttribute('data-state',status===200?'ready':'error');
 return state;
}
async function fits(page){
 expect(await tile(page).locator('.dw-body').evaluate(n=>n.scrollHeight-n.clientHeight),'the tile overflows').toBeLessThanOrEqual(1);
}

let errors;
test.beforeEach(async({page})=>{
 errors=[];page.on('pageerror',e=>errors.push(e.message));
 page.on('dialog',d=>{errors.push('A browser prompt was opened: '+d.message());d.dismiss()});
 await page.clock.setFixedTime(new Date(2026,11,25,10,0));
});
test.afterEach(async({page})=>{
 // A settings answer may still be on its way when a short test ends.
 await page.unrouteAll({behavior:'ignoreErrors'});
 expect(errors).toEqual([]);
});

test('Small: the temperature and the sky',async({page})=>{
 await open(page,{size:'small'});
 await expect(tile(page).locator('.dw-body')).toHaveText('18 °C · Clear');
 await fits(page);
});

test('Medium: the temperature, the sky, the range and the rain',async({page})=>{
 await open(page);
 for(const part of ['18 °C','Clear','Test town','High','22 °C','Low','10 °C','Rain','20%'])await expect(tile(page)).toContainText(part);
 await fits(page);
});

test('Large: now, the next six hours and five days',async({page})=>{
 await open(page,{size:'large'});
 const hours=tile(page).getByRole('list',{name:'Next 6 hours'}).getByRole('listitem');
 await expect(hours).toHaveCount(6);
 await expect(hours.first()).toContainText('11:00');
 await expect(hours.first()).toContainText('11°');
 await expect(hours.first()).toContainText('Partly cloudy or overcast');
 await expect(hours.last()).toContainText('16:00');
 const days=tile(page).getByRole('list',{name:'Next 5 days'}).getByRole('listitem');
 await expect(days).toHaveCount(5);
 await expect(days.first()).toContainText('Today');
 await expect(days.first()).toContainText('22° / 10°');
 await expect(days.nth(1)).toContainText('Sat');
 await expect(days.nth(1)).toContainText('Rain');
 await expect(tile(page)).toContainText('18 °C');
 await fits(page);
});

test('The full view shows 24 hours and 7 days, and Escape gives the focus back',async({page})=>{
 await open(page);
 const title=tile(page).getByRole('button',{name:'Open Weather'});
 await title.press('Enter');
 await expect(view(page)).toBeVisible();
 const hours=view(page).getByRole('list',{name:'Next 24 hours'}).getByRole('listitem');
 await expect(hours).toHaveCount(24);
 await expect(hours.first()).toContainText('11:00');
 await expect(hours.last()).toContainText('10:00');
 await expect(view(page).getByRole('list',{name:'Next 7 days'}).getByRole('listitem')).toHaveCount(7);
 await expect(view(page)).toContainText('18 °C');
 expect((await contrasts(page,'.widget-dialog *')).filter(x=>x.ratio<4.5)).toEqual([]);
 await page.keyboard.press('Escape');
 await expect(view(page)).toHaveCount(0);
 await expect(title).toBeFocused();
 await title.click();
 await view(page).getByRole('button',{name:'Close'}).click();
 await expect(view(page)).toHaveCount(0);
});

test('Without a location nothing is asked, and Settings saves one',async({page})=>{
 const state=await open(page,{place:null});
 await expect(tile(page)).toContainText('Set your location to see the forecast.');
 expect(state.asked).toBe(0);
 await tile(page).getByRole('button',{name:'Set location'}).click();
 const card=page.locator('[data-config-widget=weather]');
 await expect(card.getByLabel('Location name')).toBeFocused();
 await expect(card).toContainText('sent to Open-Meteo');
 await card.getByLabel('Location name').fill('Test town');
 await card.getByLabel('Latitude').fill('143');
 await card.getByLabel('Longitude').fill('4.85');
 await card.getByRole('button',{name:'Save location'}).click();
 await expect(card.getByRole('alert')).toHaveText('Invalid coordinates.');
 expect(await page.evaluate(()=>localStorage.getItem('vi.weather.location'))).toBeNull();
 await card.getByLabel('Latitude').fill('43.88');
 await card.getByLabel('Latitude').press('Enter');
 await expect(card.getByRole('alert')).toHaveText('');
 await expect(page.getByText('Location saved')).toBeVisible();
 await expect.poll(()=>state.saved.at(-1)).toEqual({weather_location:PLACE});
 expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('vi.weather.location')))).toEqual(PLACE);
 await go(page,'dashboard');
 await expect(tile(page)).toContainText('18 °C');
});

test('The weather window has no location fields',async({page})=>{
 await open(page);
 await tile(page).getByRole('button',{name:'Open Weather'}).click();
 await expect(view(page)).toContainText('18 °C');
 await expect(view(page).getByLabel('Location name')).toHaveCount(0);
 await expect(view(page).getByRole('button',{name:'Save location'})).toHaveCount(0);
});

test('Without a location the window leads to Settings too',async({page})=>{
 await open(page,{place:null});
 await tile(page).getByRole('button',{name:'Open Weather'}).click();
 await view(page).getByRole('button',{name:'Set location'}).click();
 await expect(view(page)).toHaveCount(0);
 await expect(page.locator('[data-config-widget=weather]').getByLabel('Location name')).toBeFocused();
});

test('Settings shows the saved location',async({page})=>{
 await open(page);
 const card=await inLibrary(page,'weather');
 await expect(card.getByLabel('Location name')).toHaveValue('Test town');
 await expect(card.getByLabel('Latitude')).toHaveValue('43.88');
 await expect(card.getByLabel('Longitude')).toHaveValue('4.85');
});

test('An answer without hours or sky codes shows —',async({page})=>{
 const state=await open(page,{size:'large',data:{current:{temperature_2m:18},daily:{temperature_2m_min:[10],temperature_2m_max:[22],precipitation_probability_max:[20]}}});
 await expect(tile(page)).toContainText('18 °C');
 await expect(tile(page)).toContainText('Next 6 hours: —');
 await expect(tile(page).getByRole('list',{name:'Next 5 days'}).getByRole('listitem')).toHaveText(/Today.*22° \/ 10°.*—/);
 // The full view draws what the tile already read.
 const asked=state.asked;
 await tile(page).getByRole('button',{name:'Open Weather'}).click();
 await expect(view(page)).toContainText('Next 24 hours: —');
 await expect(view(page)).not.toContainText('undefined');
 await expect(view(page)).not.toContainText('NaN');
 expect(state.asked).toBe(asked);
});

test('The colour of the tile follows the sky, and its text stays readable',async({page})=>{
 const state=await open(page,{size:'large'});
 for(const [code,sky] of [[0,'clear'],[3,'cloudy'],[45,'cloudy'],[61,'rain'],[95,'rain'],[73,'snow'],[86,'snow']]){
  state.data=forecast(code);
  await tile(page).hover();
  await tile(page).getByRole('button',{name:'More actions for Weather'}).click();
  await page.getByRole('menuitem',{name:'Refresh now'}).click();
  await expect(tile(page),'code '+code).toHaveAttribute('data-sky',sky);
  expect((await contrasts(page)).filter(x=>x.ratio<4.5),sky).toEqual([]);
 }
});

test('A failed forecast says so and can be tried again',async({page})=>{
 const state=await open(page,{status:503});
 await expect(tile(page)).toContainText('Data unavailable.');
 await expect(tile(page)).not.toContainText('°C');
 errors=[];
 state.status=200;
 await tile(page).getByRole('button',{name:'Retry'}).click();
 await expect(tile(page)).toContainText('18 °C');
});

// The longest sky name and a long place take the most lines.
for(const size of ['small','medium','large'])test('A long sky and place cut nothing of the '+size+' tile',async({page})=>{
 const data=forecast(3);data.daily.weather_code=DAYS.map(()=>3);
 await open(page,{size,data,place:{...PLACE,name:'Saint-Remy-en-Bouzemont-Saint-Genest-et-Isson'}});
 await expect(tile(page)).toContainText('Partly cloudy or overcast');
 await fits(page);
});
