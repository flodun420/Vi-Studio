import {test,expect} from '@playwright/test';
import {fromGallery,openHome} from './dashboard-settings.js';
import {contrasts} from './contrast.js';
import {COVER,PIXEL,library,work} from './culture-data.js';
/* global tell */

// The Culture Corn widget on the Dashboard, with /api/culture answered by the test.
const LONG='The Extraordinary Adventures of the Lighthouse Keeper and Their Very Patient Cat';
const OTHERS=['weather','writer','loulou','briefing','planner','tasks','game','note','games'];

const tile=page=>page.locator('[data-widget=culture]');
const body=page=>tile(page).locator('.dw-body');
const title=page=>tile(page).getByRole('button',{name:'Open Culture Corn'});
const dialog=page=>page.locator('.culture-dialog');
const frame=page=>page.frameLocator('.culture-dialog iframe');
const width=page=>page.locator('.daily-hologram').evaluate(n=>Math.round(n.getBoundingClientRect().width));
// Vi moves to its place in 0.35 s: its width is read once two readings agree.
async function settled(page){
 let last=0;
 await expect.poll(async()=>{const now=await width(page),same=now===last;last=now;return same},{intervals:[500]}).toBe(true);
 return last;
}
const stored=(page,id='culture')=>page.evaluate(id=>JSON.parse(localStorage.getItem('vi.dashboard.layout.v2')).find(r=>r.id===id),id);
const places=page=>page.evaluate(()=>Object.fromEntries([...document.querySelectorAll('.daily-widget:not([hidden]):not([data-widget=culture])')].map(n=>{
 const {x,y,width,height}=n.getBoundingClientRect();return [n.dataset.widget,[x,y,width,height].map(Math.round)];
})));

// Made-up works, the latest touched first where it matters.
const severance=(extra={})=>work(7,'series','Severance',{status:'doing',updated:200,started:'2026-12-01',step:'+1 episode',progress:'S2 E4',
 fields:{season:2,episode:4,airing:'Running'},parts:[{number:2,title:'',episodes:10,rating:null,owned:false}],...extra});
const heat=(extra={})=>work(3,'film','Heat',{status:'doing',updated:100,...extra});
const only=(list,extra={})=>({json:library({works:list,...extra})});

let errors;
test.beforeEach(async({page})=>{errors=[];page.on('pageerror',e=>errors.push(e.message))});
test.afterEach(async({page})=>{expect(errors).toEqual([]);await page.unrouteAll({behavior:'ignoreErrors'})});

// get() gives the answer to a load, post(body) the answer to a change. Every change is recorded.
async function serve(page,{get=()=>({json:library()}),post=()=>({json:library()})}={}){
 const posts=[];
 await page.route('**/api/culture/cover/**',route=>route.fulfill({contentType:'image/png',body:PIXEL}));
 await page.route('**/api/culture',async route=>{
  if(route.request().method()==='GET')return route.fulfill(await get());
  posts.push(route.request().postDataJSON());return route.fulfill(await post(posts.at(-1)));
 });
 return posts;
}
// A saved layout: the listed tiles as given, every other widget hidden.
async function seed(page,shown){
 const rows=[...shown,...[...OTHERS,'culture'].filter(id=>!shown.some(r=>r.id===id)).map(id=>({id,hidden:true}))];
 await page.addInitScript(value=>{if(!localStorage.getItem('vi.dashboard.layout.v2'))localStorage.setItem('vi.dashboard.layout.v2',value)},JSON.stringify(rows));
}
const medium=(id,side)=>({id,size:'medium',side,hidden:false});
async function sized(page,size,answers){
 const posts=await serve(page,answers);
 await seed(page,[{id:'culture',size,side:'right',hidden:false}]);
 await openHome(page);
 return posts;
}
const home=(page,answers)=>sized(page,'small',answers);
// CI draws in DejaVu Sans, wider than the usual desktop font: the tile must hold that too.
const wide=page=>page.addInitScript(()=>{const sheet=new window.CSSStyleSheet();sheet.replaceSync(':root{font-family:"DejaVu Sans",sans-serif!important}');document.adoptedStyleSheets=[sheet]});
const cut=locator=>locator.evaluate(n=>n.scrollWidth-n.clientWidth);

test('Small shows the work in progress touched last with its progress, or its title alone',async({page})=>{
 let answer=only([heat(),severance()]);
 await home(page,{get:()=>answer});
 await expect(body(page)).toHaveText(/^Severance\s*·\s*S2 E4$/);
 answer=only([heat({updated:300}),severance()]);
 await page.reload();
 await expect(body(page)).toHaveText('Heat');
 expect((await contrasts(page,'[data-widget=culture] *')).filter(x=>x.ratio<4.5)).toEqual([]);
});

test('Without a work in progress, Small shows the next one',async({page})=>{
 const dune=work(1,'film','Dune',{status:'todo'}),other=work(2,'book','Piranesi',{status:'todo'});
 await home(page,{get:()=>only([dune,other,work(5,'series','The Office',{status:'done',finished:'2012',rating:9})],{queue:[other.id,dune.id]})});
 await expect(body(page)).toHaveText(/^Next ·\s*Piranesi$/);
});

test('Then the last finished one with its rating, by date and then by the last change',async({page})=>{
 const office=work(5,'series','The Office',{status:'done',finished:'2012',rating:9,updated:900});
 const dune=work(1,'film','Dune',{status:'done',finished:'2021-10-01',rating:8});
 const akira=work(10,'comic','Akira',{status:'done',rating:10,updated:999});
 let answer=only([office,dune,akira,work(2,'book','Piranesi',{status:'todo'})]);
 await home(page,{get:()=>answer});
 await expect(body(page)).toHaveText(/^Dune\s*·\s*8\/10$/);
 // Without any date, the one changed last; without a rating, the title alone.
 answer=only([work(5,'series','The Office',{status:'done',updated:1}),work(10,'comic','Akira',{status:'done',updated:2})]);
 await page.reload();
 await expect(body(page)).toHaveText('Akira');
});

test('Then the count of works to discover',async({page})=>{
 await home(page,{get:()=>only([work(1,'film','Dune'),work(2,'book','Piranesi'),work(4,'film','The Batman',{status:'dropped'})])});
 await expect(body(page)).toHaveText('2 to discover');
});

test('An empty collection asks for a first work, and Add opens the search',async({page})=>{
 await wide(page);
 await home(page,{get:()=>only([])});
 await expect(body(page).locator('p')).toHaveText('Add your first work');
 const [line,heading,button,box]=await Promise.all([body(page).locator('p'),title(page),tile(page).getByRole('button',{name:'Add',exact:true}),tile(page)].map(n=>n.boundingBox()));
 expect(line.height).toBeLessThan(18);
 expect(await cut(body(page).locator('p'))).toBeLessThanOrEqual(0);
 expect(line.y+line.height).toBeLessThanOrEqual(box.y+box.height);
 expect(heading.x+heading.width).toBeLessThanOrEqual(button.x);
 expect(await cut(title(page)),'the name is cut').toBeLessThanOrEqual(0);
 expect(button.y+button.height).toBeLessThanOrEqual(line.y+.5);
 await tile(page).getByRole('button',{name:'Add',exact:true}).click();
 await expect(frame(page).locator('#find')).toBeVisible();
});

test('With only dropped works, Small says that nothing is left to discover',async({page})=>{
 await home(page,{get:()=>only([work(4,'film','The Batman',{status:'dropped'})])});
 await expect(body(page).locator('p')).toHaveText('Nothing to discover');
 await expect(tile(page).getByRole('button',{name:'Add',exact:true})).toBeVisible();
});

test('A long title is shortened but never its progress, and the name Culture Corn is whole',async({page})=>{
 await wide(page);
 await home(page,{get:()=>only([severance({title:LONG,progress:'S12 E24'})])});
 await expect(body(page).locator('.dw-detail')).toHaveText('· S12 E24');
 const [name,detail]=await body(page).evaluate(n=>['.dw-name','.dw-detail'].map(s=>{const node=n.querySelector(s);return {cut:node.scrollWidth>node.clientWidth,right:node.getBoundingClientRect().right,limit:n.getBoundingClientRect().right}}));
 expect(name.cut).toBe(true);
 expect(detail.right).toBeLessThanOrEqual(detail.limit+.5);
 expect(await cut(title(page)),'the name is cut').toBeLessThanOrEqual(0);
});

test('A title in the tile opens its card',async({page})=>{
 await home(page,{get:()=>only([severance()])});
 await body(page).getByRole('button',{name:'Severance',exact:true}).click();
 await expect(frame(page).locator('#dlg #i-title')).toHaveValue('Severance');
});

test('The title opens Culture Corn on the collection; Escape in it gives the focus back',async({page})=>{
 await home(page);
 await title(page).click();
 await expect(dialog(page)).toBeVisible();
 await expect(dialog(page)).toHaveAccessibleName('Culture Corn');
 await expect(dialog(page).locator('iframe')).toHaveAttribute('title','Culture Corn');
 await expect(dialog(page).locator('iframe')).toHaveAttribute('src','/culture.html#collection');
 await expect(frame(page).locator('#out .card')).toHaveCount(11);
 await expect.poll(()=>page.evaluate(()=>document.activeElement.tagName)).toBe('IFRAME');
 // The page fills the window below its header.
 const [box,inner]=await Promise.all([dialog(page).boundingBox(),dialog(page).locator('iframe').boundingBox()]);
 expect(box.width-inner.width).toBeLessThanOrEqual(2);
 expect(box.y+box.height-inner.y-inner.height).toBeLessThanOrEqual(2);
 expect(inner.height).toBeGreaterThan(700);
 await page.keyboard.press('Escape');
 await expect(dialog(page)).toHaveCount(0);
 await expect(title(page)).toBeFocused();
});

test('A change saved in the window shows in the tile at once',async({page})=>{
 let answer=only([severance()]);
 const posts=await home(page,{get:()=>answer,post:()=>(answer=only([severance({rev:2,progress:'S2 E5',fields:{season:2,episode:5,airing:'Running'}})]))});
 await expect(body(page)).toHaveText(/S2 E4$/);
 await body(page).getByRole('button',{name:'Severance',exact:true}).click();
 await frame(page).locator('#plus').click();
 await expect(body(page)).toHaveText(/S2 E5$/);
 expect(posts.map(p=>p.op)).toEqual(['step']);
});

test('The window listens to its own page only, and the page can open Settings',async({page})=>{
 await home(page);
 await title(page).click();
 await expect(frame(page).locator('#out .card')).toHaveCount(11);
 // The same words from the Dashboard itself are not the page speaking.
 await page.evaluate(()=>new Promise(done=>{window.addEventListener('message',()=>setTimeout(done),{once:true});window.postMessage({type:'culture:close'},window.location.origin)}));
 await expect(dialog(page)).toBeVisible();
 await frame(page).locator('body').evaluate(()=>tell('culture:settings'));
 await expect(dialog(page)).toHaveCount(0);
 await expect(page.getByLabel('OMDb key',{exact:true})).toBeFocused();
});

test('The gallery previews an example while the collection is empty',async({page})=>{
 await serve(page,{get:()=>only([])});
 await openHome(page);
 await page.locator('#dashboard-customize').click();
 const choice=page.locator('[data-gallery=culture]');
 await expect(choice.locator('h3')).toHaveText('Culture Corn');
 await expect(choice.locator('figure')).toHaveCount(3);
 for(const figure of await choice.locator('figure').all())await expect(figure).toContainText('Example');
 await expect(choice.locator('[data-preview=small] .dw-body')).toHaveText(/^Severance\s*·\s*S2 E4$/);
});

test('At 1440 × 1000 the newcomer leaves Vi its size: both columns are full, it waits in Customize',async({page})=>{
 await serve(page);
 await openHome(page);
 await expect(tile(page)).toBeHidden();
 await expect.poll(()=>width(page)).toBe(810);
 expect(await stored(page)).toMatchObject({hidden:true});
 await expect(page.locator('.daily-widget')).toHaveCount(10);
});

test('With room on a side, it arrives in Small and Vi keeps its size with or without it',async({page})=>{
 await page.setViewportSize({width:1440,height:732});
 // My Games is saved, so it is no newcomer: only Culture Corn is placed.
 const saved=[medium('writer','left'),medium('planner','right'),medium('tasks','right'),{id:'games',size:'small',side:'right',hidden:true}];
 const rows=[...saved,...OTHERS.filter(id=>!saved.some(r=>r.id===id)).map(id=>({id,hidden:true}))];
 await page.addInitScript(value=>{if(!localStorage.getItem('vi.dashboard.layout.v2'))localStorage.setItem('vi.dashboard.layout.v2',value)},JSON.stringify(rows));
 await serve(page);
 await openHome(page);
 await expect(tile(page)).toBeVisible();
 expect(await stored(page)).toMatchObject({side:'left',size:'small',hidden:false});
 const kept=await settled(page);
 await fromGallery(page,'Remove','Culture Corn');
 expect(await settled(page)).toBe(kept);
});

test('A saved layout with My Games keeps every tile where it was: only the newcomer is placed',async({page})=>{
 await page.setViewportSize({width:1440,height:1072});
 await serve(page);
 await seed(page,[medium('writer','left'),medium('planner','right'),{id:'games',size:'small',side:'right',hidden:false}]);
 await openHome(page);
 const vi=await settled(page),before=await places(page);
 await page.evaluate(()=>{
  const rows=JSON.parse(localStorage.getItem('vi.dashboard.layout.v2')).filter(r=>r.id!=='culture');
  localStorage.setItem('vi.dashboard.layout.v2',JSON.stringify(rows));
 });
 await page.reload();
 await expect(tile(page)).toBeVisible();
 expect(await settled(page)).toBe(vi);
 expect(await places(page)).toEqual(before);
 expect(await stored(page)).toMatchObject({size:'small',hidden:false});
});
