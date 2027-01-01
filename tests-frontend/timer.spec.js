import {test,expect} from '@playwright/test';
import {go,pinBars} from './bars.js';

// The timer of the clock: a countdown that stays in front of every Vi Studio window.
const KEY='vi.timer.v1',START=new Date(2026,11,25,10,0),LATER=new Date(2026,11,25,10,5),MIN=60000;
const float=page=>page.locator('#vi-timer');
const panel=page=>page.getByRole('group',{name:'Timer',exact:true});
const left=page=>page.locator('#vi-timer [data-timer=open]');
const press=(page,name)=>panel(page).getByRole('button',{name,exact:true}).click();
const opener=page=>page.locator('#studio-clock').getByRole('button',{name:'Timer',exact:true});
const stored=page=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)),KEY);
const beeps=page=>page.evaluate(()=>window.beeps||0);
const parent=page=>float(page).evaluate(n=>n.parentElement.tagName+(n.parentElement.matches('dialog')?'.'+n.parentElement.className.split(' ')[0]:''));

let errors;
test.beforeEach(async({page})=>{
 errors=[];page.on('pageerror',e=>errors.push(e.message));
 await pinBars(page);
 await page.addInitScript(()=>{window.viTimerBeep=()=>{window.beeps=(window.beeps||0)+1}});
});
test.afterEach(()=>expect(errors).toEqual([]));

async function open(page){
 await page.goto('/');await expect(page.locator('#vi-pocket')).toBeVisible();
 await expect(page.locator('[data-widget=planner]')).toHaveAttribute('data-state','ready');
}
// The page's time stands still: it only moves when a test says so.
async function frozen(page){
 await page.clock.install({time:START});
 await open(page);
 await page.clock.pauseAt(LATER);
}
async function start(page,name='5 min'){
 await opener(page).click();await press(page,name);
}

test('The time opens a panel with four durations, a field and Start',async({page})=>{
 await open(page);
 await expect(float(page)).toHaveCount(0);
 await opener(page).click();
 await expect(opener(page)).toHaveAttribute('aria-expanded','true');
 for(const name of ['5 min','10 min','15 min','30 min','Start'])await expect(panel(page).getByRole('button',{name,exact:true})).toBeVisible();
 await expect(panel(page).getByLabel('Minutes')).toBeFocused();
 // The time closes it too.
 await opener(page).click();
 await expect(float(page)).toHaveCount(0);
 await expect(opener(page)).toHaveAttribute('aria-expanded','false');
});

test('Minutes are a whole number from 1 to 600',async({page})=>{
 await frozen(page);
 await opener(page).click();
 const field=panel(page).getByLabel('Minutes');
 for(const value of ['','0','601','1.5','-3','ten']){
  await field.fill(value);await press(page,'Start');
  await expect(panel(page).getByRole('alert')).toHaveText('Enter a number from 1 to 600.');
  await expect(left(page)).toHaveCount(0);
 }
 await field.fill('600');await field.press('Enter');
 await expect(left(page)).toHaveText('10:00:00');
 await expect(panel(page)).toHaveCount(0);
 await left(page).click();await press(page,'Reset');
 await opener(page).click();await panel(page).getByLabel('Minutes').fill('1');await press(page,'Start');
 await expect(left(page)).toHaveText('1:00');
});

test('The time left floats over every page',async({page})=>{
 await frozen(page);
 await start(page);
 await expect(left(page)).toHaveText('5:00');
 await page.clock.runFor(1000);
 await expect(left(page)).toHaveText('4:59');
 expect(await stored(page)).toEqual({endsAt:LATER.getTime()+5*MIN,left:5*MIN,ringing:false});
 for(const route of ['assistant','writer','game-master','library','settings','dashboard']){
  await go(page,route);
  await expect(left(page)).toBeVisible();
 }
 const box=await float(page).boundingBox(),size=page.viewportSize();
 expect(size.width-box.x-box.width).toBeLessThan(40);
 expect(box.y).toBeGreaterThan(size.height/2);
 await left(page).click();
 await expect(panel(page)).toBeVisible();
});

test('Pause keeps the time, Resume goes on, Reset takes it away',async({page})=>{
 await frozen(page);
 await start(page,'10 min');
 await page.clock.runFor(2000);
 await left(page).click();await press(page,'Pause');
 await page.clock.runFor(60000);
 await expect(left(page)).toHaveText('9:58');
 expect(await stored(page)).toEqual({endsAt:null,left:10*MIN-2000,ringing:false});
 await press(page,'Resume');
 await page.clock.runFor(1000);
 await expect(left(page)).toHaveText('9:57');
 await press(page,'Reset');
 await expect(float(page)).toHaveCount(0);
 expect(await stored(page)).toBeNull();
});

test('Escape closes the panel, not what is under it',async({page})=>{
 await open(page);
 await start(page);
 // The gallery still closes on Escape while a timer floats.
 await page.locator('#dashboard-customize').click();
 await expect(page.locator('#dashboard-customize')).toHaveAttribute('aria-expanded','true');
 await page.keyboard.press('Escape');
 await expect(page.locator('#dashboard-customize')).toHaveAttribute('aria-expanded','false');
 // Inside a window, Escape closes the panel first.
 await page.locator('#studio-clock').getByRole('button',{name:'Open calendar'}).click();
 const planner=page.getByRole('dialog',{name:'Planner & Tasks'});
 await left(page).click();
 await expect(panel(page)).toBeVisible();
 await page.keyboard.press('Escape');
 await expect(panel(page)).toHaveCount(0);
 await expect(planner).toBeVisible();
 await expect(left(page)).toBeVisible();
});

test('The timer stays in front of the Planner and can be used there',async({page})=>{
 await frozen(page);
 await start(page);
 await page.locator('#studio-clock').getByRole('button',{name:'Open calendar'}).click();
 const planner=page.getByRole('dialog',{name:'Planner & Tasks'});
 await expect(planner).toBeVisible();
 await expect.poll(()=>parent(page)).toBe('DIALOG.pl-dialog');
 await left(page).click();await press(page,'Pause');
 await expect(panel(page).getByRole('button',{name:'Resume'})).toBeVisible();
 // A window over another: the timer goes to the top one, then comes back.
 await planner.getByRole('button',{name:'+ Task',exact:true}).click();
 await page.evaluate(()=>{const d=document.createElement('dialog');d.className='over';d.textContent='Over';document.body.append(d);d.showModal()});
 await expect.poll(()=>parent(page)).toBe('DIALOG.over');
 await left(page).click();await press(page,'Resume');
 await page.evaluate(()=>{const d=document.querySelector('dialog.over');d.close();d.remove()});
 await expect.poll(()=>parent(page)).toBe('DIALOG.pl-dialog');
 await left(page).click({trial:true});
 await planner.getByRole('button',{name:'Close Planner'}).click();
 await expect.poll(()=>parent(page)).toBe('BODY');
 await expect(left(page)).toBeVisible();
 await left(page).click({trial:true});
 // A window taken off the page without being closed does not take the timer with it.
 await page.evaluate(()=>{const d=document.createElement('dialog');d.className='gone';document.body.append(d);d.showModal()});
 await expect.poll(()=>parent(page)).toBe('DIALOG.gone');
 await page.evaluate(()=>document.querySelector('dialog.gone').remove());
 await expect.poll(()=>parent(page)).toBe('BODY');
 await left(page).click({trial:true});
});

test('The timer stays in front of Quest Log',async({page})=>{
 const rows=[{id:'games',size:'small',side:'right',hidden:false},...['weather','writer','loulou','briefing','planner','tasks','game','note','culture'].map(id=>({id,hidden:true}))];
 await page.addInitScript(value=>localStorage.setItem('vi.dashboard.layout.v2',value),JSON.stringify(rows));
 await page.route('**/api/games',route=>route.fulfill({json:{configured:true,version:'v1',file:'/tmp/GAMES.xlsx',next:null,queue:[],finished:[],rated:[],categories:[],games:[]}}));
 await page.goto('/');await expect(page.locator('[data-widget=games]')).toHaveAttribute('data-state',/ready|empty/);
 await start(page);
 await page.locator('[data-widget=games]').getByRole('button',{name:'Open Quest Log'}).click();
 await expect(page.locator('.games-dialog iframe')).toBeVisible();
 await expect(left(page)).toBeVisible();
 await left(page).click();await press(page,'Reset');
 await expect(float(page)).toHaveCount(0);
 await page.unrouteAll({behavior:'ignoreErrors'});
});

test("At zero it says Time's up and beeps for a minute",async({page})=>{
 await frozen(page);
 await start(page);
 await page.clock.runFor(5*MIN);
 await expect(float(page)).toContainText("Time's up");
 expect(await stored(page)).toMatchObject({left:0,ringing:true});
 expect(await beeps(page)).toBe(1);
 await page.clock.runFor(3000);
 expect(await beeps(page)).toBe(2);
 await page.clock.runFor(2*MIN);
 expect(await beeps(page)).toBe(20);
 await expect(float(page)).toContainText("Time's up");
 await float(page).getByRole('button',{name:'Dismiss'}).click();
 await expect(float(page)).toHaveCount(0);
 expect(await stored(page)).toBeNull();
});

test('Dismiss stops the beep and closes the sound',async({page})=>{
 // The real beep, with a sound card that only counts.
 await page.addInitScript(()=>{
  delete window.viTimerBeep;window.sound={made:0,closed:0,tones:0};
  window.AudioContext=class{
   constructor(){window.sound.made++;this.currentTime=0;this.destination={}}
   createOscillator(){return {frequency:{},connect:n=>n,start:()=>window.sound.tones++,stop(){}}}
   createGain(){return {gain:{},connect:n=>n}}
   resume(){return Promise.resolve()}
   close(){window.sound.closed++;return Promise.resolve()}
  };
 });
 await frozen(page);
 await start(page);
 await page.clock.runFor(5*MIN);
 await expect(float(page)).toContainText("Time's up");
 expect(await page.evaluate(()=>window.sound)).toEqual({made:1,closed:0,tones:3});
 await float(page).getByRole('button',{name:'Dismiss'}).click();
 await page.clock.runFor(30000);
 expect(await page.evaluate(()=>window.sound)).toEqual({made:1,closed:1,tones:3});
 // A new timer rings with a new sound, closed after the minute.
 await start(page);
 await page.clock.runFor(7*MIN);
 expect(await page.evaluate(()=>window.sound)).toEqual({made:2,closed:2,tones:63});
});

test('A running timer keeps its end through a reload',async({page})=>{
 await frozen(page);
 await start(page);
 await page.clock.runFor(1000);
 const before=await stored(page);
 await page.clock.resume();
 await page.reload();
 await expect(left(page)).toHaveText(/^4:[45]\d$/);
 expect(await stored(page)).toEqual(before);
});

test("A timer that ended while the page was closed says Time's up once",async({page})=>{
 await frozen(page);
 await start(page);
 await page.clock.setSystemTime(new Date(LATER.getTime()+60*MIN));
 await page.reload();
 await page.clock.resume();
 await expect(page.getByText("Time's up")).toHaveCount(1);
 expect(await beeps(page)).toBe(1);
 await float(page).getByRole('button',{name:'Dismiss'}).click();
 await page.reload();await expect(page.locator('#vi-pocket')).toBeVisible();
 await expect(float(page)).toHaveCount(0);
});

for(const value of ['{oops','null','42','{"endsAt":"soon","left":5,"ringing":false}','{"endsAt":null,"left":-1,"ringing":false}','{"left":60000}'])
 test('An unreadable saved timer is no timer: '+value,async({page})=>{
  await page.addInitScript(([k,v])=>localStorage.setItem(k,v),[KEY,value]);
  await open(page);
  await expect(float(page)).toHaveCount(0);
  await start(page);
  await expect(left(page)).toBeVisible();
 });

test("Time's up flashes only when motion is welcome",async({page})=>{
 await page.addInitScript(k=>localStorage.setItem(k,'{"endsAt":1,"left":0,"ringing":true}'),KEY);
 await page.emulateMedia({reducedMotion:'no-preference'});
 await open(page);
 await expect(float(page).locator('.vt-done')).not.toHaveCSS('animation-name','none');
 await page.emulateMedia({reducedMotion:'reduce'});
 await expect(float(page).locator('.vt-done')).toHaveCSS('animation-name','none');
});

for(const [width,height] of [[1440,1000],[900,800],[700,800]])
 test('The timer never covers Send, at '+width+' pixels',async({page})=>{
  await page.setViewportSize({width,height});
  await page.addInitScript(k=>localStorage.setItem(k,'{"endsAt":1,"left":0,"ringing":true}'),KEY);
  await open(page);
  const covered=async place=>{
   const send=page.getByRole('button',{name:'Send',exact:true});
   await expect(send).toBeVisible();
   await send.click({trial:true,timeout:2000}).catch(()=>{throw Error('Send is covered: '+place)});
   const a=await send.boundingBox(),b=await float(page).boundingBox();
   expect(b.x<a.x+a.width&&a.x<b.x+b.width&&b.y<a.y+a.height&&a.y<b.y+b.height,'overlap on '+place).toBe(false);
  };
  await covered('the Dashboard');
  // With the bottom bar shown, the message bar moves up.
  await page.mouse.move(width/2,height-2);await page.waitForTimeout(300);
  await covered('the Dashboard with its bar');
  await go(page,'assistant');
  await covered('the Assistant');
 });

test('While the panel is open the time is written once',async({page})=>{
 await frozen(page);
 await start(page);
 await left(page).click();
 await expect(float(page).getByText('5:00')).toHaveCount(1);
});

// Drags the time left so that the pointer, held at its middle, ends on a point of the window.
async function drag(page,x,y){
 const box=await left(page).boundingBox();
 await page.mouse.move(box.x+box.width/2,box.y+box.height/2);await page.mouse.down();
 await page.mouse.move(x,y,{steps:8});await page.mouse.up();
}
const middle=async locator=>{const b=await locator.boundingBox();return [b.x+b.width/2,b.y+b.height/2]};
const inside=async page=>{
 const b=await float(page).boundingBox(),{width,height}=page.viewportSize();
 return b.x>=0&&b.y>=0&&b.x+b.width<=width&&b.y+b.height<=height;
};
const near=([x,y],[a,b],by=2)=>Math.abs(x-a)<=by&&Math.abs(y-b)<=by;

test('The timer is dragged anywhere, stays there, and a click still opens it',async({page})=>{
 await open(page);await start(page);
 await drag(page,500,300);
 expect(near(await middle(left(page)),[500,300])).toBe(true);
 await expect(panel(page)).toHaveCount(0);
 await go(page,'writer');
 expect(near(await middle(left(page)),[500,300])).toBe(true);
 await page.reload();
 await expect(left(page)).toBeVisible();
 expect(near(await middle(left(page)),[500,300])).toBe(true);
 await left(page).click();
 await expect(panel(page)).toBeVisible();
 // The panel opens around the time, which does not move.
 expect(near(await middle(left(page)),[500,300])).toBe(true);
 await press(page,'Reset');
 // The next timer comes back there.
 await start(page);
 expect(near(await middle(left(page)),[500,300])).toBe(true);
});

test('In a corner the timer and its panel stay whole, also in a smaller window',async({page})=>{
 await open(page);await start(page);
 for(const [x,y] of [[2,2],[1438,2],[2,998],[1438,998]]){
  await drag(page,x,y);
  expect(await inside(page),x+','+y).toBe(true);
  await left(page).click();
  await expect(panel(page)).toBeVisible();
  expect(await inside(page),'panel '+x+','+y).toBe(true);
  await page.keyboard.press('Escape');
 }
 await page.setViewportSize({width:600,height:500});
 await expect.poll(()=>inside(page)).toBe(true);
 await drag(page,300,250);await left(page).click();
 await expect(panel(page)).toBeVisible();
 expect(await inside(page)).toBe(true);
});

test('The arrow keys move the timer too',async({page})=>{
 await open(page);await start(page);
 await drag(page,500,300);
 await left(page).focus();
 for(const key of ['ArrowRight','ArrowRight','ArrowDown','ArrowLeft','ArrowUp','ArrowUp'])await page.keyboard.press(key);
 expect(near(await middle(left(page)),[520,280],3)).toBe(true);
 await expect(left(page)).toBeFocused();
 await page.reload();
 await expect(left(page)).toBeVisible();
 expect(near(await middle(left(page)),[520,280],3)).toBe(true);
});

test('The timer is moved inside a window that blocks the page',async({page})=>{
 await open(page);await start(page);
 await page.locator('#studio-clock').getByRole('button',{name:'Open calendar'}).click();
 await expect.poll(()=>parent(page)).toBe('DIALOG.pl-dialog');
 await drag(page,400,600);
 expect(near(await middle(left(page)),[400,600])).toBe(true);
 await expect(page.getByRole('dialog',{name:'Planner & Tasks'})).toBeVisible();
});

test('An unreadable saved place gives the usual one',async({page})=>{
 await page.addInitScript(()=>localStorage.setItem('vi.timer.place.v1','{"x":"a","y":9}'));
 await open(page);await start(page);
 const b=await float(page).boundingBox(),size=page.viewportSize();
 expect(size.width-b.x-b.width).toBe(16);
 expect(b.y).toBeGreaterThan(size.height/2);
});
