import {test,expect} from '@playwright/test';
import {inLibrary,openHome} from './dashboard-settings.js';
import {contrasts} from './contrast.js';
import {pinBars} from './bars.js';

test.beforeEach(({page})=>pinBars(page));

// The Daily Briefing tile and its full view, on a fixed day: Friday 25 December 2026, 10:00.
const event=(id,title,start,end)=>({id,title,occurrence_start:start,occurrence_end:end,start,end,all_day:0,repeat:'none',category:''});
const EVENTS=[event('past','Breakfast','2026-12-25T08:00','2026-12-25T09:00'),event('a','Lunch with <b>Sam</b>','2026-12-25T12:30','2026-12-25T14:00')];
const tile=page=>page.locator('[data-widget=briefing]');
const view=page=>page.getByRole('dialog',{name:'Daily Briefing'});
const lines=host=>host.getByRole('list',{name:'Briefing'}).getByRole('listitem');

// Settings, Planner, Writer and the voice are answered here, so that nothing reaches the shared database or a service.
const game=(row,title,completion='')=>({row,title,year:'',cover:'',platform:'PC',note:'',completion,progression:''});
const GAMES={configured:true,next:3,queue:[],finished:[],rated:[],games:[game(2,'Hollow Knight'),game(3,'Hades'),game(4,'Celeste'),game(5,'Portal','2020')]};
const work=(id,kind,title,status,progress='',updated=0)=>({id,kind,title,status,progress,updated,year:null,cover:'',rating:null,finished:'',step:'',fields:{}});
const CULTURE={queue:['c'],works:[work('a','book','Piranesi','doing','p. 1',1),work('b','series','Severance','doing','S2 E4',2),work('c','comic','Akira','todo')]};

async function open(page,{size='medium',sources=['planner','tasks','writer','game'],events=EVENTS,games=GAMES,culture=CULTURE}={}){
 const state={events,plannerFails:false,asked:[],saved:[],speech:[],chats:0};
 await page.route('**/api/games',route=>route.fulfill({json:games}));
 await page.route('**/api/culture',route=>route.fulfill({json:culture}));
 await page.route('**/api/settings',async route=>{
  if(route.request().method()==='POST'){
   const choices=route.request().postDataJSON().dashboard_preferences;
   if(!choices)return route.fallback();
   state.saved.push(choices);return route.fulfill({json:{ok:true,dashboard_preferences:choices}});
  }
  const response=await route.fetch(),body=await response.json();
  return route.fulfill({response,json:{...body,dashboard_preferences:{}}});
 });
 await page.route(url=>url.pathname==='/api/planner',route=>{
  const mode=new URL(route.request().url()).searchParams.get('mode');
  state.asked.push('planner:'+mode);
  if(state.plannerFails)return route.fulfill({status:503,json:{}});
  if(mode==='calendar')return route.fulfill({json:{events:state.events,tasks:[],projects:[],summary:{}}});
  if(mode==='tasks_summary')return route.fulfill({json:{open:4,due:2}});
  return route.fulfill({json:{events:1,next:state.events[1]||null,reminders:[],open:4,due:2}});
 });
 await page.route('**/api/writer',route=>route.request().postDataJSON().op==='catalog'?route.fulfill({json:{docs:[{id:'1',deleted:0,attachment:0},{id:'2',deleted:0,attachment:0}]}}):route.fallback());
 await page.route('**/api/voice/voices',route=>route.fulfill({json:{voices:['af_heart']}}));
 await page.route('**/api/voice/speech',route=>{state.speech.push(route.request().postDataJSON());return route.fulfill({status:200,contentType:'audio/mpeg',path:'tests-frontend/fixtures/music-silence.mp3'})});
 await page.route(/\/api\/(chat|widget)\/stream/,route=>{state.chats++;return route.abort()});
 await page.addInitScript(([chosen,row])=>{
  if(sessionStorage.getItem('seeded'))return;sessionStorage.setItem('seeded','1');
  localStorage.setItem('vi.briefing.sources.v1',JSON.stringify(chosen));
  localStorage.removeItem('vi.dashboard.layout.v3');localStorage.setItem('vi.dashboard.layout.v2',JSON.stringify([row,...['weather','writer','loulou','planner','tasks','game','note'].map(id=>({id,hidden:true}))]));
 },[sources,{id:'briefing',size,side:'left'}]);
 await openHome(page);
 await expect(tile(page)).toHaveAttribute('data-state','ready');
 return state;
}
async function fits(page){
 expect(await tile(page).locator('.dw-body').evaluate(n=>n.scrollHeight-n.clientHeight),'the tile overflows').toBeLessThanOrEqual(1);
}

let errors;
test.beforeEach(async({page})=>{
 errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.clock.setFixedTime(new Date(2026,11,25,10,0));
});
test.afterEach(async({page})=>{
 // A settings answer may still be on its way when a short test ends.
 await page.unrouteAll({behavior:'ignoreErrors'});
 expect(errors).toEqual([]);
});

test('Small: the next event, with its title as plain text',async({page})=>{
 const state=await open(page,{size:'small'});
 await expect(tile(page).locator('.dw-body')).toHaveText('12:30 · Lunch with <b>Sam</b>');
 await expect(tile(page).getByRole('button',{name:'Read briefing'})).toHaveCount(0);
 // Only the next event is read: no summary of any source.
 expect([...new Set(state.asked)]).toEqual(['planner:calendar']);
 await fits(page);
});

test('Small without an event says so',async({page})=>{
 await open(page,{size:'small',events:[]});
 await expect(tile(page).locator('.dw-body')).toHaveText('No upcoming events');
});

test('Medium: the first three chosen sources and Read briefing',async({page})=>{
 await open(page);
 await expect(lines(tile(page))).toHaveText([/^Agenda .*1 today · 12:30 Lunch/,/^Tasks .*4 open · 2 due/,/^Writer .*2 saved documents/]);
 await expect(tile(page).getByRole('button',{name:'Read briefing'})).toBeVisible();
 await expect(tile(page).getByRole('button',{name:'Open Assistant'})).toHaveCount(0);
 await fits(page);
});

test('Large: every chosen source, Read briefing and Open Assistant',async({page})=>{
 const state=await open(page,{size:'large'});
 await expect(lines(tile(page))).toHaveCount(4);
 await expect(lines(tile(page)).last()).toContainText('Game Master');
 await expect(tile(page).getByRole('button',{name:'Read briefing'})).toBeVisible();
 await fits(page);
 await tile(page).getByRole('button',{name:'Open Assistant'}).click();
 await expect(page.locator('#composer')).toBeVisible();
 expect(state.chats).toBe(0);
});

test('A source that cannot be read shows —, the others stay',async({page})=>{
 const state=await open(page,{sources:['writer','planner']});
 await expect(lines(tile(page))).toHaveCount(2);
 state.plannerFails=true;
 await tile(page).hover();
 await tile(page).getByRole('button',{name:'More actions for Daily Briefing'}).click();
 await page.getByRole('menuitem',{name:'Refresh now'}).click();
 await expect(lines(tile(page))).toHaveText([/^Writer .*2 saved documents/,/^Agenda —$/]);
});

test('The full view chooses the sources, and the tile follows',async({page})=>{
 const state=await open(page);
 const title=tile(page).getByRole('button',{name:'Open Daily Briefing'});
 await title.press('Enter');
 await expect(view(page)).toBeVisible();
 await expect(lines(view(page))).toHaveCount(4);
 await expect(view(page).getByRole('button',{name:'Read briefing'})).toBeVisible();
 await expect(view(page).getByRole('button',{name:'Open Assistant'})).toBeVisible();
 const choices=view(page).getByRole('group',{name:'Briefing sources'});
 await expect(choices.getByLabel('Agenda')).toBeChecked();
 await choices.getByLabel('Agenda').uncheck();
 await expect(lines(view(page))).toHaveCount(3);
 await expect(lines(tile(page)).first()).toContainText('Tasks');
 await expect.poll(()=>state.saved.at(-1)).toEqual({briefing_sources:['tasks','writer','game']});
 expect((await contrasts(page,'.widget-dialog *')).filter(x=>x.ratio<4.5)).toEqual([]);
 await page.keyboard.press('Escape');
 await expect(view(page)).toHaveCount(0);
 await expect(title).toBeFocused();
 // Settings shows the same choices, so that a later tick there does not undo this one.
 const host=await inLibrary(page,'briefing');
 await expect(host.getByLabel('Agenda')).not.toBeChecked();
});

test('Quest Log and Culture Corn can be ticked, and are not by default',async({page})=>{
 await openHome(page);
 await page.evaluate(()=>localStorage.removeItem('vi.briefing.sources.v1'));
 const choices=(await inLibrary(page,'briefing')).getByRole('group',{name:'Briefing sources'});
 for(const name of ['Quest Log','Culture Corn'])await expect(choices.getByLabel(name)).not.toBeChecked();
});

test('Quest Log and Culture Corn give their line each',async({page})=>{
 await open(page,{size:'large',sources:['games','culture']});
 await expect(lines(tile(page))).toHaveText([/^Quest Log Next: Hades · 3 to play$/,/^Culture Corn In progress: Severance \(S2 E4\) · Up next: Akira$/]);
});

test('Without a games file or a work, the two lines say so',async({page})=>{
 await open(page,{sources:['games','culture'],games:{configured:false},culture:{works:[],queue:[]}});
 await expect(lines(tile(page))).toHaveText([/^Quest Log No games file chosen\.$/,/^Culture Corn Nothing in progress$/]);
});

test('A list saved before these sources stays as it is',async({page})=>{
 await open(page,{size:'large',sources:['writer','game']});
 await expect(lines(tile(page))).toHaveText([/^Writer /,/^Game Master /]);
 expect(await page.evaluate(()=>localStorage.getItem('vi.briefing.sources.v1'))).toBe('["writer","game"]');
});

test('With the eight sources, the full view and the Large tile list them all',async({page})=>{
 await open(page,{size:'large',sources:['planner','tasks','writer','game','loulou','weather','games','culture']});
 await expect(lines(tile(page))).toHaveCount(8);
 await fits(page);
 await tile(page).getByRole('button',{name:'Open Daily Briefing'}).click();
 await expect(lines(view(page))).toHaveCount(8);
});

test('With no source chosen, the tile offers to choose one',async({page})=>{
 await open(page,{sources:[]});
 await expect(tile(page)).toContainText('No sources chosen.');
 await tile(page).getByRole('button',{name:'Choose sources'}).click();
 await view(page).getByRole('group',{name:'Briefing sources'}).getByLabel('Writer').check();
 await expect(lines(view(page))).toHaveText([/^Writer .*2 saved documents/]);
 await view(page).getByRole('button',{name:'Close'}).click();
 await expect(lines(tile(page))).toHaveCount(1);
});

test('Read briefing reads the chosen sources aloud and can be stopped, from the tile and the full view',async({page})=>{
 const state=await open(page);
 await tile(page).getByRole('button',{name:'Read briefing'}).click();
 await expect(tile(page).getByRole('button',{name:'Stop briefing'})).toBeVisible();
 await expect.poll(()=>state.speech.length).toBe(1);
 expect(JSON.stringify(state.speech[0])).toContain('Agenda. 1 today · 12:30 Lunch');
 expect(JSON.stringify(state.speech[0])).toContain('Writer. 2 saved documents');
 await tile(page).getByRole('button',{name:'Stop briefing'}).click();
 await expect(tile(page).getByRole('button',{name:'Read briefing'})).toBeVisible();
 await tile(page).getByRole('button',{name:'Open Daily Briefing'}).click();
 await view(page).getByRole('button',{name:'Read briefing'}).click();
 await expect(view(page).getByRole('button',{name:'Stop briefing'})).toBeVisible();
 await expect.poll(()=>state.speech.length).toBe(2);
 await view(page).getByRole('button',{name:'Stop briefing'}).click();
 await expect(view(page).getByRole('button',{name:'Read briefing'})).toBeVisible();
 expect(state.chats).toBe(0);
});

test('A Small tile still reads on command, and can be stopped',async({page})=>{
 const state=await open(page,{size:'small'});
 // Sound needs one gesture on the page first.
 await page.locator('.daily-hologram').click();
 await page.evaluate(()=>window.viPerform('briefing'));
 await expect.poll(()=>state.speech.length).toBe(1);
 await tile(page).getByRole('button',{name:'Stop briefing'}).click();
 await expect(tile(page).locator('.dw-body')).toHaveText('12:30 · Lunch with <b>Sam</b>');
});

test('A tile with nothing to show can still stop the voice',async({page})=>{
 const state=await open(page,{size:'small'});
 state.plannerFails=true;
 await tile(page).hover();
 await tile(page).getByRole('button',{name:'More actions for Daily Briefing'}).click();
 await page.getByRole('menuitem',{name:'Refresh now'}).click();
 await expect(tile(page)).toContainText('Unavailable');
 await page.evaluate(()=>window.viPerform('briefing'));
 await expect.poll(()=>state.speech.length).toBe(1);
 await tile(page).getByRole('button',{name:'Stop briefing'}).click();
 await expect(tile(page).locator('.dw-body')).toHaveText('Unavailable');
});

test('Daily Briefing source choices persist and can all be disabled',async({page})=>{
 await openHome(page);
 // Choices are stored by the server, so a previous run must not leak into this one.
 const reset=()=>page.evaluate(()=>{localStorage.removeItem('vi.preferences.unsaved');return fetch('/api/settings',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({dashboard_preferences:{briefing_sources:['planner','tasks','writer','game']}})})});
 await reset();await page.reload();
 const choices=(await inLibrary(page,'briefing')).getByRole('group',{name:'Briefing sources'});
 await expect(choices.getByLabel('Agenda')).toBeChecked();
 for(const box of await choices.getByRole('checkbox').all())await box.uncheck();
 await choices.getByLabel('Weather').check();
 await page.reload();
 const kept=await inLibrary(page,'briefing');
 await expect(kept.getByLabel('Weather')).toBeChecked();
 await expect(kept.getByLabel('Agenda')).not.toBeChecked();
 // Another browser starts with the same choices.
 await expect.poll(()=>page.evaluate(async()=>(await (await fetch('/api/settings')).json()).dashboard_preferences.briefing_sources)).toEqual(['weather']);
 await page.evaluate(()=>localStorage.clear());await page.reload();
 await expect.poll(()=>page.evaluate(()=>localStorage.getItem('vi.briefing.sources.v1'))).toBe('["weather"]');
 await reset();
});
