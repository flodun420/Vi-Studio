import {test,expect} from '@playwright/test';
import {openHome,seedLayout,storedLayout} from './dashboard-settings.js';

// A tile goes anywhere on the Dashboard: dragged, sent from its menu, or added.
const V2='vi.dashboard.layout.v2';
const tile=(page,id)=>page.locator('[data-widget='+id+']');
const marker=page=>page.locator('.dw-drop');
const medium=(id,side)=>({id,size:'medium',side,hidden:false});
const place=async(page,id)=>{const {anchor,x,y}=(await storedLayout(page)).find(r=>r.id===id);return [anchor,x,y]};
// Where a tile is in the stage, in pixels.
const spot=(page,selector)=>page.evaluate(selector=>{
 const stage=document.querySelector('.daily-stage').getBoundingClientRect(),box=document.querySelector(selector).getBoundingClientRect();
 return {x:Math.round(box.x-stage.x),y:Math.round(box.y-stage.y),width:Math.round(box.width),height:Math.round(box.height)};
},selector);
const at=async(page,id)=>{const {x,y}=await spot(page,'[data-widget='+id+']');return [x,y]};
const everywhere=page=>page.locator('.daily-widget:not([hidden])').evaluateAll(all=>Object.fromEntries(all.map(n=>[n.dataset.widget,[n.style.left,n.style.top,n.style.width].join()])));
const overlap=(a,b)=>a.x<b.x+b.width&&b.x<a.x+a.width&&a.y<b.y+b.height&&b.y<a.y+a.height;
// Vi takes 0.35 s to change size.
const viSettled=async page=>{
 let last='';
 await expect.poll(async()=>{const now=JSON.stringify(await spot(page,'.daily-center')),same=now===last;last=now;return same},{intervals:[300]}).toBe(true);
 return JSON.parse(last);
};
// Holds a tile so that its top left corner comes over a point of the stage; the caller releases it.
async function hold(page,id,left,top){
 const box=await tile(page,id).boundingBox(),stage=await page.locator('.daily-stage').boundingBox(),grip={x:130,y:22};
 await page.mouse.move(box.x+grip.x,box.y+grip.y);
 await page.mouse.down();
 await page.mouse.move(box.x+grip.x+8,box.y+grip.y+8,{steps:3});
 await page.mouse.move(stage.x+left+grip.x,stage.y+top+grip.y,{steps:6});
 await page.mouse.move(stage.x+left+grip.x+1,stage.y+top+grip.y+1);
}
const ready=async(page,rows)=>{await seedLayout(page,rows);await openHome(page);await expect(tile(page,rows[0].id)).toHaveAttribute('data-state','ready')};

let errors;
test.beforeEach(async({page})=>{errors=[];page.on('pageerror',e=>errors.push(e.message));await page.setViewportSize({width:1440,height:896})});
test.afterEach(()=>expect(errors).toEqual([]));

test('A tile dropped on an empty spot stays there after a reload, with a gap above it',async({page})=>{
 await ready(page,[medium('writer','left'),medium('planner','right')]);
 await hold(page,'writer',250,345);
 await expect(marker(page)).toBeVisible();
 const shown=await spot(page,'.dw-drop');
 await page.mouse.up();
 await expect(marker(page)).toBeHidden();
 expect(shown).toMatchObject({x:232,y:360,width:220,height:204});
 expect(await at(page,'writer')).toEqual([232,360]);
 expect(await place(page,'writer')).toEqual(['left',2,5]);
 await page.reload();
 await expect(tile(page,'writer')).toHaveAttribute('data-state','ready');
 expect(await at(page,'writer')).toEqual([232,360]);
});

test('A tile dropped on another one or on Vi goes to the nearest free place, shown by the marker',async({page})=>{
 await ready(page,[medium('writer','left'),medium('planner','right')]);
 const stage=await page.locator('.daily-stage').evaluate(n=>n.clientWidth);
 // Onto Planner, a little lower than it: under it.
 await hold(page,'writer',stage-220,100);
 let shown=await spot(page,'.dw-drop');
 await page.mouse.up();
 expect(await at(page,'writer')).toEqual([shown.x,shown.y]);
 expect(overlap(await spot(page,'[data-widget=writer]'),await spot(page,'[data-widget=planner]'))).toBe(false);
 expect(await at(page,'planner')).toEqual([stage-220,0]);
 // Onto the middle of Vi: under the room kept for her, and she makes way without disappearing.
 await hold(page,'writer',(stage-220)/2,60);
 shown=await spot(page,'.dw-drop');
 await page.mouse.up();
 expect(shown.y).toBe(216);
 expect(await at(page,'writer')).toEqual([shown.x,shown.y]);
 const vi=await viSettled(page);
 expect(vi.width).toBeGreaterThanOrEqual(220);
 expect(overlap(vi,await spot(page,'[data-widget=writer]'))).toBe(false);
});

test('A smaller window moves the tiles that no longer fit, and the former size restores every place',async({page})=>{
 await ready(page,[medium('writer','left'),medium('planner','right'),medium('tasks','right')]);
 const stage=await page.locator('.daily-stage').evaluate(n=>n.clientWidth);
 await hold(page,'writer',232,504);await page.mouse.up();
 await hold(page,'tasks',stage-452,432);await page.mouse.up();
 expect([await place(page,'writer'),await place(page,'tasks')]).toEqual([['left',2,7],['right',2,6]]);
 const before=await everywhere(page),saved=await storedLayout(page);
 await page.setViewportSize({width:900,height:700});
 await expect.poll(()=>everywhere(page)).not.toEqual(before);
 expect(await storedLayout(page)).toEqual(saved);
 await page.setViewportSize({width:1440,height:896});
 await expect.poll(()=>everywhere(page)).toEqual(before);
 expect(await storedLayout(page)).toEqual(saved);
});

test('Under 700 px a tile cannot be dragged',async({page})=>{
 await ready(page,[medium('writer','left'),medium('planner','right')]);
 const saved=await storedLayout(page);
 await expect(tile(page,'writer')).toHaveJSProperty('draggable',true);
 await page.setViewportSize({width:600,height:900});
 await expect(tile(page,'writer')).toHaveJSProperty('draggable',false);
 const box=await tile(page,'writer').boundingBox();
 await page.mouse.move(box.x+130,box.y+22);await page.mouse.down();
 await page.mouse.move(box.x+130,box.y+300,{steps:6});
 await expect(marker(page)).toBeHidden();
 await page.mouse.up();
 expect(await storedLayout(page)).toEqual(saved);
});

test('The former layout is taken over once, its newest widgets included, and never written again',async({page})=>{
 const rows=[medium('writer','left'),{id:'games',size:'small',side:'left',hidden:false},{id:'culture',size:'small',side:'right',hidden:true}];
 await ready(page,rows);
 // Quest Log keeps its side and Culture Corn stays hidden: neither is a newcomer.
 expect(await place(page,'games')).toEqual(['left',0,3]);
 await expect(tile(page,'culture')).toBeHidden();
 const before=await page.evaluate(key=>localStorage.getItem(key),V2);
 await hold(page,'games',232,432);await page.mouse.up();
 expect(await place(page,'games')).toEqual(['left',2,6]);
 expect(await page.evaluate(key=>localStorage.getItem(key),V2)).toBe(before);
});

test('Tab goes through the tiles in the order they are seen',async({page})=>{
 await ready(page,[medium('writer','left'),medium('loulou','left'),medium('planner','right')]);
 const order=()=>page.locator('.daily-widget:not([hidden])').evaluateAll(all=>all.map(n=>n.dataset.widget));
 expect(await order()).toEqual(['writer','loulou','planner']);
 await hold(page,'writer',0,576);await page.mouse.up();
 expect(await order()).toEqual(['loulou','writer','planner']);
});

// Places as the free layout keeps them: [id, size, anchor, x, y].
const seedFree=(page,tiles)=>page.addInitScript(value=>localStorage.setItem('vi.dashboard.layout.v3',value),JSON.stringify(
 ['weather','writer','loulou','briefing','planner','tasks','game','note','games','culture'].map(id=>{
  const [,size='small',anchor='left',x=0,y=0]=tiles.find(t=>t[0]===id)||[];
  return {id,size,anchor,x,y,hidden:!tiles.some(t=>t[0]===id),interval:0};
 })));

test('The longest greeting, at its largest, runs over no tile when Vi is small',async({page})=>{
 await seedFree(page,[['writer','medium','left',2,0],['loulou','small','center',0,3],['planner','medium','right',2,0]]);
 await openHome(page);
 /* global state, sizeGreeting, showGreeting */
 for(const size of [100,250]){
  await page.evaluate(size=>{state.greeting='Good evening Flo, everything planned for tomorrow is waiting here quietly for u.';sizeGreeting(size);showGreeting()},size);
  await expect(page.locator('.daily-greeting h1')).toContainText('quietly');
  const vi=await viSettled(page),words=await spot(page,'.daily-greeting h1');
  expect(vi.width).toBeGreaterThanOrEqual(220);
  for(const id of ['writer','loulou','planner'])expect(overlap(words,await spot(page,'[data-widget='+id+']')),size+' '+id).toBe(false);
  expect(await page.locator('.daily-greeting h1').evaluate(n=>n.scrollWidth-n.clientWidth)).toBeLessThanOrEqual(0);
 }
});

test('With tiles all over the Dashboard, the gallery leaves both edges and + Add in sight',async({page})=>{
 await seedFree(page,[['weather','medium','left',0,0],['writer','large','left',1,5],['game','medium','center',2,7],['planner','medium','right',0,0],['tasks','medium','right',1,4]]);
 await openHome(page);
 await page.getByRole('button',{name:'Customize',exact:true}).click();
 const panel=await spot(page,'.dashboard-gallery');
 expect(panel.width).toBeGreaterThan(600);
 for(const selector of ['.dw-add','[data-widget=weather]','[data-widget=planner]'])expect(overlap(panel,await spot(page,selector)),selector).toBe(false);
});
