import {test,expect} from '@playwright/test';

const SIZE={small:[220,60],medium:[220,204],large:[452,420]};
const DEFAULTS={weather:'medium',writer:'medium',loulou:'medium',briefing:'small',planner:'medium',tasks:'medium',game:'medium',note:'small'};
const LEFT=['weather','writer','loulou','briefing'];
const tile=(page,id)=>page.locator('[data-widget='+id+']');
const width=page=>page.locator('.daily-hologram').evaluate(n=>Math.round(n.getBoundingClientRect().width));
const dimensions=async(page,id)=>{const box=await tile(page,id).boundingBox();return [Math.round(box.width),Math.round(box.height)]};
const overlap=(a,b)=>a.x<b.x+b.width-.5&&b.x<a.x+a.width-.5&&a.y<b.y+b.height-.5&&b.y<a.y+a.height-.5;
const boxes=page=>page.evaluate(()=>Object.fromEntries([...document.querySelectorAll('.daily-widget:not([hidden]),.daily-center')].map(n=>{
 const {x,y,width,height}=n.getBoundingClientRect();return [n.dataset.widget||'vi',{x,y,width,height}];
})));
async function overlaps(page){
 const list=Object.entries(await boxes(page)),found=[];
 for(let i=0;i<list.length;i++)for(let j=i+1;j<list.length;j++)if(overlap(list[i][1],list[j][1]))found.push(list[i][0]+' / '+list[j][0]);
 return found;
}
async function chooseSize(page,title,size){
 await page.locator('#dashboard-customize').click();
 const line=page.locator('.dw-line').filter({has:page.getByRole('checkbox',{name:title,exact:true})});
 await line.locator('summary').click();
 await line.getByLabel('Size').selectOption({label:size});
 await page.keyboard.press('Escape');
}

let errors;
test.beforeEach(async({page})=>{
 errors=[];page.on('pageerror',e=>errors.push(e.message));
 // A ResizeObserver that feeds itself is only reported here.
 await page.addInitScript(()=>{globalThis.loops=[];window.addEventListener('error',e=>{if(/ResizeObserver/.test(e.message))globalThis.loops.push(e.message)})});
});
test.afterEach(async({page})=>{
 expect(errors).toEqual([]);
 expect(await page.evaluate(()=>globalThis.loops)).toEqual([]);
});

test('The eight widgets are tiles around Vi, at their default sizes',async({page})=>{
 await page.goto('/');
 await expect(page.locator('.daily-widget')).toHaveCount(8);
 await expect(tile(page,'writer')).toHaveAttribute('data-state','ready');
 await expect.poll(()=>width(page)).toBe(810);
 const placed=await boxes(page);
 for(const [id,size] of Object.entries(DEFAULTS)){
  await expect(tile(page,id)).toHaveAttribute('data-size',size);
  await expect(tile(page,id)).toHaveAttribute('data-side',LEFT.includes(id)?'left':'right');
  expect([Math.round(placed[id].width),Math.round(placed[id].height)],id).toEqual(SIZE[size]);
  if(LEFT.includes(id))expect(placed[id].x+placed[id].width).toBeLessThanOrEqual(placed.vi.x);
  else expect(placed[id].x).toBeGreaterThanOrEqual(placed.vi.x+placed.vi.width);
 }
 expect(await overlaps(page)).toEqual([]);
 // At 1440 × 1000 everything is on screen.
 expect(await page.locator('main').evaluate(n=>n.scrollHeight-n.clientHeight)).toBeLessThanOrEqual(1);
 const bar=await page.locator('#dashboard-compose').boundingBox();
 for(const [id,box] of Object.entries(placed))expect(box.y+box.height,id).toBeLessThanOrEqual(bar.y);
 await expect(page.locator('.daily-stage details')).toHaveCount(0);
 await expect(tile(page,'note')).toContainText('Capture an idea.');
});

test('Vi shrinks when a side needs two columns, then takes its size again',async({page})=>{
 await page.goto('/');
 await expect.poll(()=>width(page)).toBe(810);
 await chooseSize(page,'Weather','Large');
 await expect(tile(page,'weather')).toHaveAttribute('data-size','large');
 await expect.poll(()=>dimensions(page,'weather')).toEqual(SIZE.large);
 await expect.poll(()=>width(page)).toBeLessThan(700);
 await expect.poll(()=>overlaps(page)).toEqual([]);
 const small=await width(page);
 await page.reload();
 await expect(tile(page,'weather')).toHaveAttribute('data-size','large');
 await expect.poll(()=>width(page)).toBe(small);
 await chooseSize(page,'Weather','Small');
 await expect.poll(()=>dimensions(page,'weather')).toEqual(SIZE.small);
 await expect.poll(()=>width(page)).toBe(810);
});

test('The settings of the former Dashboard are taken over and left as they were',async({page})=>{
 const old=JSON.stringify([{id:'writer',side:1,hidden:false,fold:true,size:'compact',interval:60},{id:'note',side:0,hidden:true,fold:false,size:'compact',interval:0}]);
 await page.addInitScript(value=>{if(!localStorage.getItem('vi.dashboard.layout.v2'))localStorage.setItem('vi.dashboard.layout.v1',value)},old);
 await page.goto('/');
 await expect(tile(page,'writer')).toHaveAttribute('data-size','small');
 await expect(tile(page,'writer')).toHaveAttribute('data-side','right');
 await expect(tile(page,'note')).toBeHidden();
 const stored=await page.evaluate(()=>[localStorage.getItem('vi.dashboard.layout.v1'),JSON.parse(localStorage.getItem('vi.dashboard.layout.v2')).map(r=>r.id).slice(0,2)]);
 expect(stored).toEqual([old,['writer','note']]);
});

test('The title or an empty part of a tile opens it, its buttons do not',async({page})=>{
 let fail=true;
 await page.route('**/api/writer',r=>r.fulfill(fail?{status:503,json:{}}:{json:{docs:[],folders:[],notebooks:[],sections:[]}}));
 await page.goto('/');
 const writer=tile(page,'writer'),title=writer.getByRole('button',{name:'Open Writer'}).first();
 await expect(writer).toHaveAttribute('data-state','error');
 fail=false;
 await writer.getByRole('button',{name:'Retry'}).click();
 await expect(writer).toHaveAttribute('data-state','ready');
 await expect(page.locator('.daily-dashboard')).toBeVisible();
 await title.focus();await page.keyboard.press('Enter');
 await expect(page.locator('#notes')).toBeVisible();
 await page.locator('#primary-nav [data-route=dashboard]').click();
 await expect(writer).toHaveAttribute('data-state','ready');
 const box=await writer.boundingBox();
 await page.mouse.click(box.x+box.width-12,box.y+80);
 await expect(page.locator('#notes')).toBeVisible();
 // Every widget has its own title button.
 await page.locator('#primary-nav [data-route=dashboard]').click();
 for(const name of ['Weather','Daily Briefing','Game Master','LouLou Tracker','Planner','Tasks','Quick Note'])
  await expect(page.locator('.daily-widget h3').getByRole('button',{name:'Open '+name,exact:true})).toHaveCount(1);
});

test('Under 760 px Vi comes first and nothing overflows',async({page})=>{
 await page.setViewportSize({width:700,height:900});
 await page.goto('/');
 await expect(tile(page,'writer')).toHaveAttribute('data-state','ready');
 await expect.poll(()=>overlaps(page)).toEqual([]);
 const placed=await boxes(page);
 for(const id of Object.keys(DEFAULTS)){
  expect(placed[id].y,id).toBeGreaterThanOrEqual(placed.vi.y+placed.vi.height);
  expect(placed[id].x,id).toBeGreaterThanOrEqual(0);
  expect(placed[id].x+placed[id].width,id).toBeLessThanOrEqual(700);
 }
 expect(new Set(Object.keys(DEFAULTS).map(id=>Math.round(placed[id].x))).size).toBe(2);
 expect(await page.locator('main').evaluate(n=>n.scrollWidth-n.clientWidth)).toBeLessThanOrEqual(0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(700);
 await page.locator('#dashboard-compose').scrollIntoViewIfNeeded();
 await expect(page.locator('#dashboard-compose')).toBeInViewport();
 // On a phone the message bar wraps; its room goes back down with it.
 const spare=()=>page.locator('.daily-bar').evaluate(n=>n.offsetHeight-n.querySelector('form').offsetHeight);
 await page.setViewportSize({width:390,height:844});
 await expect.poll(()=>overlaps(page)).toEqual([]);
 await page.waitForTimeout(300);
 // Back to a wide window, everything goes around Vi again.
 await page.setViewportSize({width:1440,height:1000});
 await expect.poll(()=>width(page)).toBe(810);
 await expect.poll(()=>overlaps(page)).toEqual([]);
 await expect.poll(spare).toBe(12);
});

test('Vi changes size smoothly, or at once with reduced motion',async({page})=>{
 await page.goto('/');
 const durations=()=>page.locator('.daily-center').evaluate(n=>getComputedStyle(n).transitionDuration.split(',').map(parseFloat));
 await expect.poll(async()=>Math.max(...await durations())).toBe(.35);
 await page.emulateMedia({reducedMotion:'reduce'});
 expect(Math.max(...await durations())).toBeLessThan(.001);
 await expect(page.locator('.daily-hologram')).toHaveAttribute('data-state',/idle|offline/);
});

test('The greeting keeps its room, so Vi does not change size when it leaves',async({page})=>{
 await page.goto('/');
 await expect(page.locator('.daily-greeting')).toBeVisible();
 await chooseSize(page,'Weather','Large');
 await expect.poll(()=>width(page)).toBeLessThan(700);
 await page.waitForTimeout(500);
 const before=(await boxes(page)).vi;
 await page.locator('#primary-nav [data-route=writer]').click();
 await page.locator('#primary-nav [data-route=dashboard]').click();
 await expect(page.locator('.daily-greeting')).toBeHidden();
 await page.waitForTimeout(500);
 const after=(await boxes(page)).vi;
 expect(Math.abs(after.width-before.width)).toBeLessThan(1);
 expect(Math.abs(after.y-before.y)).toBeLessThan(1);
});

test('Text on the tiles has a contrast of at least 4.5 to 1',async({page})=>{
 await page.route('**/api/writer',r=>r.fulfill({status:503,json:{}}));
 await page.goto('/');
 await expect(tile(page,'writer')).toHaveAttribute('data-state','error');
 await expect(tile(page,'loulou')).toHaveAttribute('data-state','ready');
 const result=await page.evaluate(()=>{
  const read=text=>(text.match(/rgba?\([^)]*\)/g)||[]).map(c=>{const [r,g,b,a=1]=c.match(/[\d.]+/g).map(Number);return {r,g,b,a}});
  const over=(top,under)=>({r:top.r*top.a+under.r*(1-top.a),g:top.g*top.a+under.g*(1-top.a),b:top.b*top.a+under.b*(1-top.a),a:1});
  const light=c=>{const [r,g,b]=[c.r,c.g,c.b].map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4});return .2126*r+.7152*g+.0722*b};
  const ratio=(a,b)=>{const [hi,lo]=[light(a),light(b)].sort((x,y)=>y-x);return (hi+.05)/(lo+.05)};
  // Every color that can be behind the node: the page, then each layer and gradient stop above it.
  function backgrounds(node){
   const chain=[];for(let n=node;n;n=n.parentElement)chain.unshift(n);
   let found=read(getComputedStyle(document.body).backgroundColor);
   for(const n of chain){
    const style=getComputedStyle(n);
    for(const color of read(style.backgroundColor))if(color.a)found=found.map(under=>over(color,under));
    const stops=read(style.backgroundImage).filter(c=>c.a);
    if(stops.length)found=[...found,...found.flatMap(under=>stops.map(c=>over(c,under)))];
   }
   return found;
  }
  return [...document.querySelectorAll('.daily-widget *')].filter(n=>n.getClientRects().length&&[...n.childNodes].some(c=>c.nodeType===3&&c.textContent.trim()))
   .map(n=>({text:n.closest('[data-widget]').dataset.widget+': '+n.textContent.trim().slice(0,30),
    ratio:Math.min(...backgrounds(n).map(under=>ratio(over(read(getComputedStyle(n).color)[0],under),under)))}));
 });
 expect(result.length).toBeGreaterThan(16);
 expect(result.filter(r=>r.ratio<4.5)).toEqual([]);
});

test('Settings → Widget library writes the same settings as the Dashboard',async({page})=>{
 await page.goto('/');
 await page.locator('#vi-settings').click();
 await page.locator('summary',{hasText:/^Widget library$/}).click();
 const set=async(id,label,value)=>{
  const host=page.locator('[data-config-widget='+id+']'),card=page.locator('article').filter({has:host});
  if(!await host.isVisible())await card.locator('summary').click();
  await host.getByLabel(label).selectOption({label:value});
 };
 await set('writer','Size','Large');
 await set('note','Position','Under Vi');
 await set('note','Size','Medium');
 await page.locator('#primary-nav [data-route=dashboard]').click();
 await expect(tile(page,'writer')).toHaveAttribute('data-size','large');
 await expect(tile(page,'note')).toHaveAttribute('data-size','medium');
 await expect(tile(page,'note')).toHaveAttribute('data-side','below');
 await expect.poll(()=>overlaps(page)).toEqual([]);
});

test('The tiles and Vi',async({page})=>{
 await page.goto('/');
 await expect(tile(page,'loulou')).toHaveAttribute('data-state','ready');
 await expect.poll(()=>width(page)).toBe(810);
 await page.screenshot({path:'artifacts/dashboard-etape-3.png'});
 await page.setViewportSize({width:1920,height:1080});
 await expect.poll(()=>overlaps(page)).toEqual([]);
 await page.waitForTimeout(600);
 await page.screenshot({path:'artifacts/dashboard-etape-3-1920.png'});
 await page.setViewportSize({width:700,height:900});
 await expect.poll(()=>overlaps(page)).toEqual([]);
 await page.waitForTimeout(600);
 await page.screenshot({path:'artifacts/dashboard-etape-3-700.png'});
});
