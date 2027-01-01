import {test,expect} from '@playwright/test';
import {openHome,storedLayout} from './dashboard-settings.js';
import {contrasts} from './contrast.js';
import {press} from './bars.js';

// The widget gallery behind the Customize icon, and the place kept for the Builder's widgets.
const REFUSED='Not enough room. Make another widget smaller or hide it.';
const TITLES=['Weather','Writer','LouLou Tracker','Daily Briefing','Planner','Tasks','Game Master','Quick Note','Quest Log','Culture Corn'];
const tile=(page,id)=>page.locator('[data-widget='+id+']');
const customize=page=>page.getByRole('button',{name:'Customize',exact:true});
const gallery=page=>page.getByRole('region',{name:'Widget gallery'});
const choice=(page,id)=>gallery(page).locator('[data-gallery='+id+']');
const preview=(page,id,size)=>choice(page,id).locator('figure[data-preview='+size+']');
const addTile=page=>page.locator('.dw-add');
const stored=storedLayout;
const row=async(page,id)=>(await stored(page)).find(r=>r.id===id);
const rect=async locator=>locator.boundingBox();
const overlap=(a,b)=>a.x<b.x+b.width-.5&&b.x<a.x+a.width-.5&&a.y<b.y+b.height-.5&&b.y<a.y+a.height-.5;

async function seed(page,rows){
 await page.addInitScript(saved=>{
  if(sessionStorage.getItem('seeded'))return;sessionStorage.setItem('seeded','1');
  localStorage.setItem('vi.dashboard.layout.v2',JSON.stringify(saved));
 },rows);
}
const ready=async(page,ids=['writer'])=>{await openHome(page);for(const id of ids)await expect(tile(page,id)).toHaveAttribute('data-state','ready')};
// Every tile has read what it shows; the page itself never falls silent.
const settled=async page=>{await expect(page.locator('.daily-widget:not([hidden]):not([data-state=ready])')).toHaveCount(0);await page.waitForTimeout(500)};
const writerDocs=(page,docs)=>page.route('**/api/writer',route=>route.request().postDataJSON().op==='catalog'?route.fulfill({json:{docs,nodes:[]}}):route.fallback());
const doc=(id,title)=>({id,title,updated:1,words:321,goal:0,deleted:null,attachment:'',node:'folder',status:'Active'});

// A widget as the Builder could hand it over: data only, no function anywhere.
const BUILT={
 id:'builder-sample',title:'Sample <b>widget</b>',description:'Made of data only.',icon:'note',color:'green',
 sizes:['small','medium'],defaultSize:'small',defaultSide:'right',source:'clock',interval:0,
 content:{
  small:[{type:'text',text:'Small <img src=x onerror=alert(1)>'}],
  medium:[{type:'value',value:'42',label:'Medium value'},{type:'buttons',items:[{label:'Go',action:'/go assistant',primary:true}]}]
 },
 full:'/go assistant',actions:['/go assistant'],permissions:['clock','navigate']
};
const register=(page,record)=>page.evaluate(record=>{
 const answer=window.viDashboard.register(JSON.parse(record));
 if(answer.ok)globalThis.refreshDashboardWidgets();
 return answer;
},JSON.stringify(record));

let errors;
test.beforeEach(async({page})=>{errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>{errors.push('dialog: '+d.message());d.dismiss()})});
test.afterEach(async({page})=>{await page.unrouteAll({behavior:'ignoreErrors'});expect(errors).toEqual([])});

test('Customize is an icon that opens the gallery, and the + Add tile lasts as long as it',async({page})=>{
 // The bars take no room: this height leaves the room of a 1000 px window with them.
 await page.setViewportSize({width:1440,height:896});
 await ready(page);
 await expect(customize(page)).toHaveAttribute('title','Customize');
 await expect(customize(page)).toHaveText('');
 // Customize no longer moves a tile: the hint of a tile's icon names its menu.
 await expect(tile(page,'writer').locator('.dw-icon')).toHaveAttribute('title','Drag to move or use More actions');
 await expect(customize(page).locator('svg')).toHaveCount(1);
 await expect(gallery(page)).toBeHidden();
 await expect(addTile(page)).toHaveCount(0);
 await customize(page).click();
 await expect(gallery(page)).toBeVisible();
 await expect(customize(page)).toHaveAttribute('aria-expanded','true');
 await expect(addTile(page)).toBeVisible();
 await expect(addTile(page)).toHaveText('+ Add');
 await expect(gallery(page).locator('[data-gallery] h3')).toHaveText(TITLES);
 await expect(choice(page,'writer')).toContainText('Your documents and where you left them.');
 // Quest Log and Culture Corn find no room at this size: they are the ones to add.
 for(const title of TITLES.slice(0,-2))await expect(gallery(page).getByRole('button',{name:'Remove '+title,exact:true})).toHaveText('Remove');
 for(const title of TITLES.slice(-2))await expect(gallery(page).getByRole('button',{name:'Add '+title,exact:true})).toHaveText('Add');
 for(const [size,width,height] of [['small',220,60],['medium',220,204],['large',452,420]]){
  const shown=preview(page,'writer',size);
  await expect(shown.locator('figcaption')).toContainText(size[0].toUpperCase()+size.slice(1));
  // Drawn as the real tile, reduced, and never usable.
  const box=await rect(shown.locator('.dw-preview'));
  expect(box.width/box.height).toBeCloseTo(width/height,1);
  await expect(shown.locator('.dw-preview')).toHaveAttribute('inert','');
 }
 await page.keyboard.press('Escape');
 await expect(gallery(page)).toBeHidden();
 await expect(addTile(page)).toHaveCount(0);
 await expect(customize(page)).toBeFocused();
 await expect(customize(page)).toHaveAttribute('aria-expanded','false');
 await customize(page).click();
 await gallery(page).getByRole('button',{name:'Close'}).click();
 await expect(gallery(page)).toBeHidden();
 await expect(customize(page)).toBeFocused();
});

test('The gallery lies over Vi: the tiles and + Add stay in sight and usable',async({page})=>{
 // The bars take no room: this height leaves the room of a 1000 px window with them.
 await page.setViewportSize({width:1440,height:896});
 await ready(page);
 await customize(page).click();
 const panel=await rect(gallery(page)),add=await rect(addTile(page));
 // As wide as a tile, and as high as the room left under the column allows.
 expect(Math.round(add.width)).toBe(220);
 expect(add.height).toBeGreaterThanOrEqual(28);expect(add.height).toBeLessThanOrEqual(60);
 expect(overlap(panel,add)).toBe(false);
 for(const card of await page.locator('.daily-widget:visible').all()){
  const box=await rect(card);
  expect(overlap(panel,box)).toBe(false);
  expect(overlap(add,box)).toBe(false);
 }
 // A tile can still be set from its menu while the gallery is open.
 await tile(page,'writer').hover();
 await tile(page,'writer').getByRole('button',{name:'More actions for Writer'}).click();
 await page.getByRole('menuitemradio',{name:'Small',exact:true}).click();
 await expect(tile(page,'writer')).toHaveAttribute('data-size','small');
 await expect(gallery(page)).toBeVisible();
 await addTile(page).click();
 await expect(gallery(page)).toBeVisible();
 // It leads to the first widget that is not on the Dashboard.
 await expect(gallery(page).getByRole('button',{name:'Add Quest Log',exact:true})).toBeFocused();
 expect((await contrasts(page,'.dashboard-gallery > *,.dashboard-gallery .dw-choice>:not(figure) *,.dashboard-gallery figcaption *,.dashboard-gallery figcaption,.dw-add')).filter(x=>x.ratio<4.5)).toEqual([]);
});

test('In a smaller window the gallery still stays between the tiles',async({page})=>{
 await page.setViewportSize({width:895,height:994});
 await ready(page);
 await customize(page).click();
 const panel=await rect(gallery(page));
 expect(overlap(panel,await rect(addTile(page)))).toBe(false);
 for(const card of await page.locator('.daily-widget:visible').all())expect(overlap(panel,await rect(card))).toBe(false);
 expect(await gallery(page).evaluate(n=>n.scrollWidth-n.clientWidth)).toBeLessThanOrEqual(1);
});

test('With every widget removed, + Add stays in sight beside the gallery',async({page})=>{
 await page.setViewportSize({width:895,height:994});
 await seed(page,['weather','writer','loulou','briefing','planner','tasks','game','note'].map(id=>({id,hidden:true})));
 await openHome(page);
 await customize(page).click();
 const add=await rect(addTile(page));
 expect(overlap(await rect(gallery(page)),add)).toBe(false);
 expect(await page.locator('#main-content').evaluate(n=>n.scrollHeight-n.clientHeight)).toBe(0);
});

test('Opening the gallery moves neither the page nor the message bar',async({page})=>{
 // At the reference size the default columns leave about half a tile free: + Add takes what is left.
 await ready(page);
 await settled(page);
 const bar=page.locator('#dashboard-compose'),before=await rect(bar);
 await customize(page).click();
 expect(await page.locator('#main-content').evaluate(n=>n.scrollHeight-n.clientHeight)).toBe(0);
 expect(await rect(bar)).toEqual(before);
 const add=await rect(addTile(page));
 expect(add.height).toBeGreaterThanOrEqual(28);
 for(const card of await page.locator('.daily-widget:visible').all())expect(overlap(add,await rect(card))).toBe(false);
});

test('A widget is removed and added back, and the choice is kept',async({page})=>{
 await ready(page);
 await customize(page).click();
 await gallery(page).getByRole('button',{name:'Remove Writer'}).click();
 await expect(tile(page,'writer')).toBeHidden();
 const add=gallery(page).getByRole('button',{name:'Add Writer'});
 await expect(add).toHaveText('Add');
 await expect(add).toBeFocused();
 await expect.poll(()=>page.evaluate(()=>window.viCore.snapshot().widgets['dashboard.writer'])).toBe('closed');
 expect((await row(page,'writer')).hidden).toBe(true);
 await page.reload();
 await expect(tile(page,'writer')).toBeHidden();
 await customize(page).click();
 await add.click();
 await expect(tile(page,'writer')).toBeVisible();
 await expect(tile(page,'writer')).toHaveAttribute('data-side','left');
 await expect(tile(page,'writer')).toHaveAttribute('data-state','ready');
 await expect(gallery(page).getByRole('button',{name:'Remove Writer'})).toBeFocused();
 await page.reload();
 await expect(tile(page,'writer')).toBeVisible();
});

test('A widget added goes to the side that has room',async({page})=>{
 await seed(page,[{id:'game',side:'left',hidden:true},{id:'tasks',side:'right',hidden:true},{id:'note',side:'right',hidden:true}]);
 await ready(page);
 await customize(page).click();
 await gallery(page).getByRole('button',{name:'Add Game Master'}).click();
 await expect(tile(page,'game')).toHaveAttribute('data-side','right');
 // Under Planner, Quest Log and Culture Corn: a second column would take room from Vi.
 expect(await row(page,'game')).toMatchObject({anchor:'right',x:0,y:5});
});

test('With no room anywhere, Add is refused and nothing changes',async({page})=>{
 // The bars take no room: this height leaves the room of a 1000 px window with them.
 await page.setViewportSize({width:1440,height:896});
 const large=(id,side,extra)=>({id,size:'large',side,...extra});
 const hidden=id=>({id,hidden:true});
 await seed(page,[large('weather','left'),large('planner','right'),large('tasks','below'),large('game','left',{hidden:true}),...['writer','loulou','briefing','note'].map(hidden)]);
 await ready(page,['planner']);
 await customize(page).click();
 const before=await stored(page);
 await gallery(page).getByRole('button',{name:'Add Game Master'}).click();
 await expect(page.locator('#toast')).toHaveText(REFUSED);
 await expect(tile(page,'game')).toBeHidden();
 await expect(gallery(page).getByRole('button',{name:'Add Game Master'})).toBeVisible();
 expect(await stored(page)).toEqual(before);
});

test('Restore defaults asks before it changes anything',async({page})=>{
 await seed(page,[{id:'writer',side:'right',size:'small'},{id:'tasks',hidden:true}]);
 await ready(page);
 await customize(page).click();
 const before=await stored(page),restore=gallery(page).getByRole('button',{name:'Restore defaults'});
 const confirm=page.getByRole('dialog',{name:'Restore defaults?'});
 await restore.click();
 await expect(confirm).toBeVisible();
 await page.keyboard.press('Escape');
 await expect(confirm).toBeHidden();
 await expect(gallery(page)).toBeVisible();
 await restore.click();
 await confirm.getByRole('button',{name:'Cancel'}).click();
 expect(await stored(page)).toEqual(before);
 await expect(tile(page,'tasks')).toBeHidden();
 await restore.click();
 await confirm.getByRole('button',{name:'Confirm',exact:true}).click();
 await expect(tile(page,'tasks')).toBeVisible();
 await expect(tile(page,'writer')).toHaveAttribute('data-side','left');
 await expect(tile(page,'writer')).toHaveAttribute('data-size','medium');
 const places=Object.fromEntries((await stored(page)).map(r=>[r.id,[r.anchor,r.x,r.y].join()]));
 expect(places).toMatchObject({weather:'left,0,0',writer:'left,0,3',loulou:'left,0,6',briefing:'left,0,9',planner:'right,0,0',tasks:'right,0,3',game:'right,0,6',note:'right,0,9'});
 await expect(gallery(page)).toBeVisible();
 await expect(gallery(page).getByRole('button',{name:'Remove Tasks'})).toBeVisible();
});

test('Previews show what is already loaded, and say Example otherwise, without asking again',async({page})=>{
 await writerDocs(page,[doc('a','Chapter of my own')]);
 const asked=[];
 page.on('request',r=>{if(/\/api\/(writer|planner|weather|loulou)/.test(r.url()))asked.push(r.url())});
 await seed(page,[{id:'loulou',hidden:true}]);
 await ready(page);
 await settled(page);
 const count=asked.length;
 await customize(page).click();
 const example=(id,size)=>preview(page,id,size).locator('.dw-example');
 for(const size of ['small','medium','large']){
  await expect(preview(page,'writer',size)).toContainText('Chapter of my own');
  await expect(example('writer',size)).toHaveCount(0);
  // No place set yet: that is the real state of the widget, not an example.
  await expect(example('weather',size)).toHaveCount(0);
  await expect(example('loulou',size)).toHaveText('Example');
 }
 // What the loaded size did not read is shown as an example.
 await expect(example('planner','medium')).toHaveCount(0);
 await expect(example('planner','large')).toHaveText('Example');
 await expect(example('note','medium')).toHaveCount(0);
 await expect(example('note','large')).toHaveText('Example');
 await expect(example('briefing','small')).toHaveCount(0);
 await expect(example('briefing','large')).toHaveText('Example');
 await expect(preview(page,'loulou','large').locator('.dw-bars')).toHaveCount(1);
 await page.waitForTimeout(300);
 expect(asked.length).toBe(count);
 // Once the widget is added and read, its previews are its own.
 await gallery(page).getByRole('button',{name:'Add LouLou Tracker'}).click();
 await expect(tile(page,'loulou')).toHaveAttribute('data-state','ready');
 await expect(example('loulou','large')).toHaveCount(0);
});

test('A widget made only of data joins the Dashboard and the gallery',async({page})=>{
 const asked=[];
 await ready(page);
 expect(await register(page,BUILT)).toEqual({ok:true});
 const built=tile(page,'builder-sample');
 await expect(built).toHaveAttribute('data-state','ready');
 // Registering read the Dashboard again; from here on, only this widget is touched.
 await settled(page);
 page.on('request',r=>{if(/\/api\/(writer|planner|weather|loulou)/.test(r.url()))asked.push(r.url())});
 await expect(built).toHaveAttribute('data-side','right');
 // Its texts are texts, whatever they look like.
 await expect(built.locator('.dw-body')).toHaveText('Small <img src=x onerror=alert(1)>');
 await expect(built.locator('img')).toHaveCount(0);
 await expect(built.getByRole('button',{name:'Open Sample <b>widget</b>'})).toHaveText('Sample <b>widget</b>');
 await customize(page).click();
 await expect(choice(page,'builder-sample').locator('h3')).toHaveText('Sample <b>widget</b>');
 await expect(choice(page,'builder-sample').locator('figure')).toHaveCount(2);
 await expect(preview(page,'builder-sample','medium')).toContainText('Medium value');
 await expect(choice(page,'builder-sample').locator('.dw-example')).toHaveCount(0);
 await gallery(page).getByRole('button',{name:'Remove Sample <b>widget</b>'}).click();
 await expect(built).toBeHidden();
 await gallery(page).getByRole('button',{name:'Add Sample <b>widget</b>'}).click();
 await expect(built).toBeVisible();
 await page.keyboard.press('Escape');
 // Only the sizes it offers can be chosen.
 await built.hover();
 await built.getByRole('button',{name:'More actions for Sample <b>widget</b>'}).click();
 await expect(page.getByRole('menuitemradio',{name:'Large',exact:true})).toHaveCount(0);
 await page.getByRole('menuitemradio',{name:'Medium',exact:true}).click();
 await expect(built).toContainText('Medium value');
 await built.hover();
 await built.getByRole('button',{name:'More actions for Sample <b>widget</b>'}).click();
 await page.getByRole('menuitem',{name:'Refresh now'}).click();
 await expect(built).toHaveAttribute('data-state','ready');
 await page.waitForTimeout(300);
 await built.getByRole('button',{name:'Go'}).click();
 await expect(page.locator('#composer')).toBeVisible();
 expect(asked).toEqual([]);
});

test('A size the widget does not offer is not taken from the saved settings',async({page})=>{
 await seed(page,[{id:'builder-sample',size:'large',side:'right'}]);
 await ready(page);
 await register(page,BUILT);
 await expect(tile(page,'builder-sample')).toHaveAttribute('data-size','small');
 await press(page.locator('#vi-settings'));
 await page.locator('summary',{hasText:/^Widget library$/}).click();
 const host=page.locator('[data-config-widget=builder-sample]');
 await page.locator('article').filter({has:host}).locator('summary').click();
 await expect(host.getByLabel('Size').locator('option')).toHaveText(['Small','Medium']);
});

test('A data record that carries code, markup or a forbidden action is refused',async({page})=>{
 await ready(page);
 const small=block=>({...BUILT,content:{...BUILT.content,small:[block]}});
 const button=action=>({type:'buttons',items:[{label:'Run',action}]});
 const bad={
  'a forbidden action':{...BUILT,actions:['open-terminal'],full:'open-terminal'},
  'an action without its permission':{...BUILT,actions:['/go assistant','complete-task']},
  'a button that asks for an undeclared action':small(button('/go writer')),
  'a button that carries code':small({type:'buttons',items:[{label:'Run',action:'/go assistant',onclick:'alert(1)'}]}),
  'a block of markup':small({type:'html',html:'<img src=x onerror=alert(1)>'}),
  'a field of markup':small({type:'text',text:'a',html:'<b>b</b>'}),
  'a missing size':{...BUILT,content:{small:BUILT.content.small}},
  'an unknown content key':{...BUILT,content:{...BUILT.content,script:[]}},
  'a bad full view':{...BUILT,content:{...BUILT.content,full:[{type:'unknown'}]}}
 };
 for(const [name,record] of Object.entries(bad))expect((await register(page,record)).ok,name).toBe(false);
 await expect(page.locator('.daily-widget')).toHaveCount(10);
 await expect(tile(page,'writer')).toHaveAttribute('data-state','ready');
});

test('On a narrow screen the gallery fits and nothing overflows sideways',async({page})=>{
 await page.setViewportSize({width:700,height:900});
 await ready(page);
 await customize(page).click();
 const panel=await rect(gallery(page));
 expect(panel.x).toBeGreaterThanOrEqual(0);expect(panel.x+panel.width).toBeLessThanOrEqual(701);
 expect(await gallery(page).evaluate(n=>n.scrollWidth-n.clientWidth)).toBeLessThanOrEqual(1);
 expect(await page.locator('#main-content').evaluate(n=>n.scrollWidth-n.clientWidth)).toBeLessThanOrEqual(1);
 // + Add takes the next place of the two columns, like any other tile.
 const add=await rect(addTile(page)),columns=[];
 for(const card of await page.locator('.daily-widget:visible').all()){
  const box=await rect(card);columns.push(Math.round(box.x));
  expect(overlap(add,box)).toBe(false);
 }
 expect(columns).toContain(Math.round(add.x));
 await gallery(page).getByRole('button',{name:'Remove Writer'}).click();
 await expect(tile(page,'writer')).toBeHidden();
});
