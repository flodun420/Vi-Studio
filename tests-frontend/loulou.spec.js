import {test,expect} from '@playwright/test';
import {fromMenu,fromGallery,openHome} from './dashboard-settings.js';
test('LouLou local walk, journal, health and export',async({page})=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await openHome(page);
 test.skip(!!process.env.VI_STUDIO_URL,'Requires isolated test database.');
 const snapshot=await page.evaluate(async()=>{const d=new Date();const day=new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,10);return fetch('/api/loulou?day='+day).then(r=>r.json())});
 const headers={Origin:new URL(page.url()).origin};
 const post=async data=>expect((await page.request.post('/api/loulou',{headers,data})).ok()).toBeTruthy();
 if(snapshot.active)await post({op:'end'});
 for(const entry of snapshot.entries)await post({op:'delete',id:entry.id});
 if(snapshot.active&&!snapshot.entries.some(e=>e.id===snapshot.active.id))await post({op:'delete',id:snapshot.active.id});
 await page.reload();
 const widget=page.locator('[data-widget=loulou]');
 await expect(widget).toHaveAttribute('data-state','ready');
 await widget.getByRole('button',{name:'Start walk'}).click();
 await expect(widget.getByRole('button',{name:'End walk'})).toBeVisible();
 await page.reload();
 await expect(widget.getByRole('button',{name:'End walk'})).toBeVisible();
 await widget.getByRole('button',{name:'End walk'}).click();
 await expect(widget.locator('.dw-value')).toContainText('0 min');
 await expect(widget).toContainText('No vet reminders.');
 await widget.getByRole('button',{name:'Open LouLou Tracker'}).click();
 const dialog=page.getByRole('dialog',{name:'LouLou Tracker'});
 await dialog.getByRole('button',{name:'+ Meal',exact:true}).click();
 await dialog.getByRole('button',{name:'100 g',exact:true}).click();
 await dialog.getByRole('button',{name:'Save entry'}).click();
 await expect(dialog.getByText('Meal · 100 g')).toBeVisible();
 const meal=dialog.locator('li').filter({hasText:'Meal · 100 g'});
 await meal.getByRole('button',{name:'Edit'}).click();
 await dialog.getByLabel('Quantity (g)').fill('125');
 await dialog.getByRole('button',{name:'Save entry'}).click();
 await expect(dialog.getByText('Meal · 125 g')).toBeVisible();
 await dialog.getByRole('button',{name:'+ Mood',exact:true}).click();
 await dialog.getByRole('combobox',{name:'Mood',exact:true}).selectOption('5');
 await dialog.getByLabel('Notes').fill('<b>Happy</b>');
 await dialog.getByRole('button',{name:'Save entry'}).click();
 await expect(dialog.getByText('<b>Happy</b>',{exact:true})).toBeVisible();
 await dialog.getByRole('button',{name:'+ Weight',exact:true}).click();
 await dialog.getByLabel('Weight (kg)').fill('12.5');
 await dialog.getByRole('button',{name:'Save entry'}).click();
 await expect(dialog.getByText('Weight · 12.5 kg')).toBeVisible();
 await dialog.getByRole('button',{name:'+ Vet reminder',exact:true}).click();
 await dialog.getByLabel('Appointment / reminder').fill('Checkup');
 await dialog.getByRole('button',{name:'Save entry'}).click();
 await expect(dialog.getByText('Checkup',{exact:true})).toBeVisible();
 await dialog.getByRole('button',{name:'Week',exact:true}).click();
 await expect(dialog.getByText('Walk minutes')).toBeVisible();
 await page.screenshot({path:'artifacts/loulou-week.png'});
 await dialog.getByRole('button',{name:'Health',exact:true}).click();
 await expect(dialog.getByRole('img',{name:'Weight history'})).toBeVisible();
 await dialog.getByRole('button',{name:'Done',exact:true}).first().click();
 await expect(dialog.getByText('No open reminders.')).toBeVisible();
 const csv=await page.request.get('/api/loulou/export.csv');
 expect(csv.ok()).toBeTruthy();expect(await csv.text()).toContain('Checkup');
 await dialog.getByRole('button',{name:'Close LouLou Tracker'}).click();
 await expect(widget).toHaveAttribute('data-state','ready');
 await fromMenu(page,'LouLou Tracker','Large');
 await expect(widget.locator('.dw-stats')).toContainText('125 g');
 await page.screenshot({path:'artifacts/loulou-dashboard.png'});
 await fromGallery(page,'Remove','LouLou Tracker');
 await expect(widget).toBeHidden();
 await expect.poll(()=>page.evaluate(()=>window.viCore.snapshot().widgets['dashboard.loulou'])).toBe('closed');
 expect(errors).toEqual([]);
});

// The LouLou tile at each size, against a mocked journal on Friday 25 December 2026.
const journal={
 entries:[
  {id:'w1',kind:'walk',moment:'2026-12-25T08:00',value:1500,started:null},
  {id:'w2',kind:'walk',moment:'2026-12-24T08:00',value:600,started:null},
  {id:'m1',kind:'meal',moment:'2026-12-25T07:00',value:100,started:null}
 ],
 totals:{walk:1500,meal:100},walks:1,weights:[],active:null,truncated:false,
 reminders:[{id:'v',kind:'vet',moment:'2027-01-05T10:00',note:'Vaccine <b>boost</b>',done:0}]
};
async function mocked(page,size,data=journal){
 const state={data:JSON.parse(JSON.stringify(data)),posts:[],fail:false};
 await page.clock.setFixedTime(new Date('2026-12-25T10:00:00'));
 await page.route(url=>url.pathname==='/api/loulou',route=>{
  if(route.request().method()==='POST'){
   const body=route.request().postDataJSON();state.posts.push(body);
   if(body.op==='start')state.data.active={id:'a',started:Date.now()/1000};
   if(body.op==='end')state.data.active=null;
   if(body.op==='save'){
    state.data.entries.push({id:'n'+state.posts.length,kind:body.kind,moment:body.moment,value:body.value,started:null});
    state.data.totals[body.kind]=(state.data.totals[body.kind]||0)+body.value;if(body.kind==='walk')state.data.walks++;
   }
   return route.fulfill({json:{ok:true}});
  }
  return state.fail?route.fulfill({status:503,json:{}}):route.fulfill({json:state.data});
 });
 await page.addInitScript(([row])=>{
  if(sessionStorage.getItem('seeded'))return;sessionStorage.setItem('seeded','1');
  localStorage.removeItem('vi.dashboard.layout.v3');localStorage.setItem('vi.dashboard.layout.v2',JSON.stringify([row,...['weather','writer','briefing','planner','tasks','game','note'].map(id=>({id,hidden:true}))]));
 },[{id:'loulou',size,side:'left'}]);
 await openHome(page);
 const widget=page.locator('[data-widget=loulou]');
 await expect(widget).toHaveAttribute('data-state','ready');
 return {state,widget};
}
const fits=async widget=>expect(await widget.locator('.dw-body').evaluate(n=>n.scrollHeight-n.clientHeight),'the tile overflows').toBeLessThanOrEqual(1);

test('LouLou Small gives the walks and minutes of the day',async({page})=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 const {widget}=await mocked(page,'small');
 await expect(widget).toContainText('1 walk · 25 min');
 expect(errors).toEqual([]);
});

test('LouLou Medium: minutes, reminder, no ring, and the walk button',async({page})=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 const {state,widget}=await mocked(page,'medium');
 await expect(widget.locator('.dw-value')).toContainText('25 min');
 await expect(widget).toContainText('Next vet 5 Jan · Vaccine <b>boost</b>');
 await expect(widget.getByRole('progressbar')).toHaveCount(0);
 await fits(widget);
 await widget.getByRole('button',{name:'Start walk'}).click();
 await expect(widget.getByRole('button',{name:'End walk'})).toBeFocused();
 await expect.poll(()=>state.posts.map(p=>p.op)).toEqual(['start']);
 await widget.getByRole('button',{name:'End walk'}).click();
 await expect(widget.getByRole('button',{name:'Start walk'})).toBeVisible();
 expect(errors).toEqual([]);
});

test('LouLou Large: today, week bars, reminder and adds that open the window',async({page})=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 const {widget}=await mocked(page,'large');
 await expect(widget.locator('.dw-stats')).toContainText('Walks');
 const bars=widget.getByRole('list',{name:'Walk minutes this week'}).getByRole('listitem');
 await expect(bars).toHaveCount(7);
 await expect(bars.last()).toContainText('25');
 await expect(bars.nth(5)).toContainText('10');
 await fits(widget);
 await widget.getByRole('button',{name:'Add meal'}).click();
 const dialog=page.getByRole('dialog',{name:'LouLou Tracker'});
 await expect(dialog.getByLabel('Quantity (g)')).toBeVisible();
 await dialog.getByRole('button',{name:'Close LouLou Tracker'}).click();
 await widget.getByRole('button',{name:'Add mood'}).click();
 await expect(dialog.getByRole('combobox',{name:'Mood'})).toBeVisible();
 expect(errors).toEqual([]);
});

test('LouLou window: walks of 15 and 30 minutes, and no blank walk button',async({page})=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 const {state,widget}=await mocked(page,'medium');
 await widget.getByRole('button',{name:'Open LouLou Tracker'}).click();
 const dialog=page.getByRole('dialog',{name:'LouLou Tracker'});
 await expect(dialog.getByRole('button',{name:'+ 30 min walk',exact:true})).toBeVisible();
 await expect(dialog.getByRole('button',{name:'+ Walk',exact:true})).toHaveCount(0);
 await dialog.getByRole('button',{name:'+ 15 min walk',exact:true}).click();
 await expect(dialog.getByText('Walk · 15m 00s')).toBeVisible();
 await dialog.getByRole('button',{name:'+ 30 min walk',exact:true}).click();
 await expect(dialog.getByText('Walk · 30m 00s')).toBeVisible();
 expect(state.posts.map(p=>[p.op,p.kind,p.value])).toEqual([['save','walk',900],['save','walk',1800]]);
 expect(errors).toEqual([]);
});

test('LouLou Medium: a walk or a meal in one press',async({page})=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 const {state,widget}=await mocked(page,'medium');
 const walk15=widget.getByRole('button',{name:'Add 15 minute walk',exact:true});
 await expect(walk15).toHaveText('+15 min');
 await expect(widget.getByRole('button',{name:'Add 30 minute walk',exact:true})).toHaveText('+30 min');
 await expect(widget.getByRole('button',{name:'Add 150 g meal',exact:true})).toHaveText('+150 g');
 await fits(widget);
 await walk15.dblclick();
 await expect(widget.locator('.dw-value')).toContainText('40 min');
 await expect(page.locator('#toast')).toHaveText('Walk added');
 expect(state.posts).toEqual([{op:'save',kind:'walk',moment:'2026-12-25T10:00',value:900}]);
 await widget.getByRole('button',{name:'Add 30 minute walk'}).click();
 await expect(widget.locator('.dw-value')).toContainText('70 min');
 await widget.getByRole('button',{name:'Add 150 g meal'}).click();
 await expect(page.locator('#toast')).toHaveText('Meal added');
 expect(state.posts.at(-1)).toEqual({op:'save',kind:'meal',moment:'2026-12-25T10:00',value:150});
 expect(state.posts).toHaveLength(3);
 await fits(widget);
 await widget.getByRole('button',{name:'Start walk'}).click();
 await expect(widget.getByRole('button',{name:'End walk'})).toBeVisible();
 await widget.getByRole('button',{name:'End walk'}).click();
 await expect(widget.getByRole('button',{name:'Start walk'})).toBeVisible();
 await page.screenshot({path:'artifacts/loulou-quick-medium.png'});
 expect(errors).toEqual([]);
});
