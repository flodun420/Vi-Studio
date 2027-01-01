import {test,expect} from '@playwright/test';
import {fromGallery,fromMenu,openHome} from './dashboard-settings.js';
import {contrasts} from './contrast.js';
import {COVER,LOCKED,PIXEL,library,refuse,work} from './culture-data.js';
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
const stored=(page,id='culture')=>page.evaluate(id=>JSON.parse(localStorage.getItem('vi.dashboard.layout.v3')).find(r=>r.id===id),id);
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
 // The bars take no room: this height leaves the room of a 1000 px window with them.
 await page.setViewportSize({width:1440,height:896});
 await serve(page);
 await openHome(page);
 await expect(tile(page)).toBeHidden();
 await expect.poll(()=>width(page)).toBe(810);
 expect(await stored(page)).toMatchObject({hidden:true});
 await expect(page.locator('.daily-widget')).toHaveCount(10);
});

test('With room on a side, it arrives in Small and Vi keeps its size with or without it',async({page})=>{
 await page.setViewportSize({width:1440,height:628});
 // Quest Log is saved, so it is no newcomer: only Culture Corn is placed.
 const saved=[medium('writer','left'),medium('planner','right'),medium('tasks','right'),{id:'games',size:'small',side:'right',hidden:true}];
 const rows=[...saved,...OTHERS.filter(id=>!saved.some(r=>r.id===id)).map(id=>({id,hidden:true}))];
 await page.addInitScript(value=>{if(!localStorage.getItem('vi.dashboard.layout.v2'))localStorage.setItem('vi.dashboard.layout.v2',value)},JSON.stringify(rows));
 await serve(page);
 await openHome(page);
 await expect(tile(page)).toBeVisible();
 expect(await stored(page)).toMatchObject({anchor:'left',x:0,y:3,size:'small',hidden:false});
 const kept=await settled(page);
 await fromGallery(page,'Remove','Culture Corn');
 expect(await settled(page)).toBe(kept);
});

test('A saved layout with Quest Log keeps every tile where it was: only the newcomer is placed',async({page})=>{
 await page.setViewportSize({width:1440,height:1072});
 await serve(page);
 await seed(page,[medium('writer','left'),medium('planner','right'),{id:'games',size:'small',side:'right',hidden:false}]);
 await openHome(page);
 const vi=await settled(page),before=await places(page);
 await page.evaluate(()=>{
  const rows=JSON.parse(localStorage.getItem('vi.dashboard.layout.v3')).filter(r=>r.id!=='culture');
  localStorage.setItem('vi.dashboard.layout.v3',JSON.stringify(rows));
 });
 await page.reload();
 await expect(tile(page)).toBeVisible();
 expect(await settled(page)).toBe(vi);
 expect(await places(page)).toEqual(before);
 expect(await stored(page)).toMatchObject({size:'small',hidden:false});
});

// Medium and Large.
const covers=page=>body(page).locator('.dw-covers button').evaluateAll(all=>all.map(b=>b.getAttribute('aria-label')));
const name=page=>body(page).locator('.dw-open');
const said=page=>body(page).locator('.dw-text');
const press=(page,label)=>body(page).getByRole('button',{name:label,exact:true}).click();
const buttons=page=>body(page).locator('.dw-buttons button').allTextContents();
// Nothing is cut: the body does not scroll, and every part is inside it.
async function whole(page){
 await expect(tile(page)).toHaveAttribute('data-state','ready');
 expect(await body(page).evaluate(n=>[n.scrollHeight-n.clientHeight,n.scrollWidth-n.clientWidth])).toEqual([0,0]);
 expect(await body(page).evaluate(n=>{const box=n.getBoundingClientRect();return [...n.querySelectorAll('button,p,li,dl')].filter(x=>{const r=x.getBoundingClientRect();return r.bottom>box.bottom+.5||r.right>box.right+.5}).map(x=>x.textContent||x.className)})).toEqual([]);
}
const readable=async page=>expect((await contrasts(page,'[data-widget=culture] *')).filter(x=>x.ratio<4.5)).toEqual([]);
// A server that keeps the works and the queue, and applies what the tile sends.
function keeper(list,queue=[]){
 const state={works:list,queue};
 const answer=()=>only(state.works,{queue:state.queue});
 return {get:answer,post:sent=>{
  const w=state.works.find(x=>x.id===sent.id);
  if(sent.op==='step')Object.assign(w,{updated:w.updated+1000,progress:'S2 E5'});
  if(sent.op==='status')Object.assign(w,{status:sent.status,step:'',updated:w.updated+1000});
  if(sent.op==='next')state.queue=[...state.queue,sent.id];
  return answer();
 }};
}
const piranesi=(extra={})=>work(9,'book','Piranesi',{status:'doing',updated:50,progress:'p. 120 of 272',fields:{page:120,pages:272},...extra});
const dune=(extra={})=>work(1,'film','Dune',{year:2021,status:'todo',...extra});
const akira=(extra={})=>work(10,'comic','Akira',{year:1982,status:'todo',...extra});

test('Medium shows the work in progress with its picture, its progress and the next step',async({page})=>{
 await sized(page,'medium',keeper([severance({cover:COVER}),dune()]));
 await expect(name(page)).toHaveText('Severance');
 await expect(said(page)).toHaveText('S2 E4');
 await expect(body(page).locator('.dw-covers img')).toHaveAttribute('src','/api/culture/cover/'+COVER);
 expect(await covers(page)).toEqual(['Severance']);
 expect(await buttons(page)).toEqual(['+1 episode','Draw']);
 await whole(page);
 await readable(page);
});

test('+1 episode sends the step of that work and draws the tile again; a busy tile ignores a second press',async({page})=>{
 const server=keeper([severance()]);
 let release;const held=new Promise(done=>{release=done});
 const posts=await sized(page,'medium',{get:server.get,post:async sent=>{await held;return server.post(sent)}});
 await press(page,'+1 episode');
 await press(page,'+1 episode');
 release();
 await expect(said(page)).toHaveText('S2 E5');
 expect(posts).toEqual([{op:'step',id:severance().id}]);
});

test('A refused step says why and keeps the tile',async({page})=>{
 await sized(page,'medium',{get:()=>only([severance()]),post:()=>({status:409,json:{error:{code:'culture',message:'The last known episode is already reached.'}}})});
 await press(page,'+1 episode');
 await expect(page.locator('#toast')).toContainText('The last known episode is already reached.');
 await expect(said(page)).toHaveText('S2 E4');
 await expect(body(page).getByRole('button',{name:'+1 episode'})).toBeVisible();
});

test('A film, and a series or comic at its end that no longer runs, are marked finished',async({page})=>{
 const posts=await sized(page,'medium',keeper([
  heat({updated:300}),
  severance({step:'',progress:'S2 E10',fields:{season:2,episode:10,airing:'Ended'}}),
  akira({status:'doing',updated:100,progress:'Vol. 6',fields:{airing:''}})]));
 await expect(name(page)).toHaveText('Heat');
 await expect(said(page)).toHaveCount(0);
 await press(page,'Mark finished');
 await expect(name(page)).toHaveText('Severance');
 expect(posts).toEqual([{op:'status',id:heat().id,status:'done'}]);
 await expect(body(page).getByRole('button',{name:'Mark finished'})).toBeVisible();
 await press(page,'Other');
 await expect(name(page)).toHaveText('Akira');
 await expect(body(page).getByRole('button',{name:'Mark finished'})).toBeVisible();
});

test('At the end of a running series or comic there is nothing to press: it is up to date',async({page})=>{
 await sized(page,'medium',{get:()=>only([severance({step:'',progress:'S2 E10',fields:{airing:'Running'}})])});
 await expect(said(page)).toHaveText('S2 E10 · Up to date');
 expect(await buttons(page)).toEqual([]);
 await whole(page);
});

test('A comic takes its own step, and a book has its page updated in the window',async({page})=>{
 await sized(page,'medium',{get:()=>only([akira({status:'doing',updated:200,step:'+1 volume',progress:'Vol. 2'}),piranesi()])});
 await expect(body(page).getByRole('button',{name:'+1 volume'})).toBeVisible();
 await press(page,'Other');
 await expect(said(page)).toHaveText('p. 120 of 272');
 await press(page,'Update page');
 await expect(frame(page).locator('#dlg #i-title')).toHaveValue('Piranesi');
});

test('Other goes round the works in progress',async({page})=>{
 await sized(page,'medium',{get:()=>only([severance(),heat(),piranesi()])});
 const seen=[];
 for(let i=0;i<4;i++){seen.push(await name(page).textContent());await press(page,'Other')}
 expect(seen).toEqual(['Severance','Heat','Piranesi','Severance']);
});

test('Draw shows a work to discover, which only Draw again changes, and In progress comes back',async({page})=>{
 await sized(page,'medium',{get:()=>only([severance(),dune(),akira()])});
 await press(page,'Draw');
 await expect(name(page)).toHaveText(/^(Dune|Akira)$/);
 const first=await name(page).textContent();
 await expect(said(page)).toHaveText(first==='Dune'?'Film · 2021':'Comic · 1982');
 expect(await buttons(page)).toEqual(['Draw again','Up next','In progress']);
 await whole(page);
 // Another reading keeps it.
 await fromMenu(page,'Culture Corn','Refresh now');
 await expect(name(page)).toHaveText(first);
 let last=first;
 for(let i=0;i<4;i++){
  await press(page,'Draw again');
  await expect(name(page)).toHaveText(last==='Dune'?'Akira':'Dune');
  last=await name(page).textContent();
 }
 await press(page,'In progress');
 await expect(name(page)).toHaveText('Severance');
 await press(page,'Draw');
 await expect(name(page)).toHaveText(last);
});

test('With nothing in progress, Medium draws a work, and Up next puts it in the queue',async({page})=>{
 const posts=await sized(page,'medium',keeper([dune()]));
 await expect(name(page)).toHaveText('Dune');
 expect(await buttons(page)).toEqual(['Draw again','Up next']);
 await expect(body(page).locator('.dw-lead')).toHaveCount(0);
 await press(page,'Up next');
 await expect(body(page).locator('.dw-lead')).toHaveText(/^Next ·/);
 await expect(body(page).getByRole('button',{name:'Up next'})).toHaveCount(0);
 expect(posts).toEqual([{op:'next',id:dune().id}]);
 await whole(page);
});

test('A queued work drawn in second place says so',async({page})=>{
 await sized(page,'medium',{get:()=>only([dune()],{queue:[akira().id,dune().id]})});
 await expect(body(page).locator('.dw-lead')).toHaveText(/^#2 ·/);
});

test('With nothing in progress and nothing to discover, Medium says so and offers Add',async({page})=>{
 await sized(page,'medium',{get:()=>only([work(1,'film','Dune',{status:'done'})])});
 await expect(said(page)).toHaveText('Nothing to discover yet.');
 expect(await buttons(page)).toEqual(['Add']);
 await whole(page);
 await press(page,'Add');
 await expect(frame(page).locator('#find')).toBeVisible();
});

test('A cover and a title of Medium open the card',async({page})=>{
 await sized(page,'medium',{get:()=>only([severance()])});
 for(const open of [body(page).locator('.dw-covers button'),name(page)]){
  await open.click();
  await expect(frame(page).locator('#dlg #i-title')).toHaveValue('Severance');
  await dialog(page).getByRole('button',{name:'Close'}).click();
  await expect(dialog(page)).toHaveCount(0);
 }
});

const finishedOnes=()=>[
 work(21,'film','Old film',{status:'done',finished:'2012'}),
 work(22,'film','Recent film',{status:'done',finished:'2026-12-01'}),
 work(23,'series','A series',{status:'done',updated:5}),
 work(24,'book','A book',{status:'done',finished:'2020-01-01',cover:COVER}),
 work(25,'comic','A comic',{status:'todo',finished:'2019'}),
 work(26,'film','Never',{status:'dropped'})];
const figures=page=>body(page).locator('.dw-stats div');

test('Large counts what is finished by type and shows two shelves of two pictures',async({page})=>{
 await sized(page,'large',{get:()=>only([severance({cover:COVER}),heat(),piranesi(),...finishedOnes()])});
 await expect(figures(page)).toHaveText(['Films2','Series1','Books1','Comics1','Music0']);
 await expect(body(page)).toContainText('In progress');
 await expect(body(page)).toContainText('Last finished');
 expect(await covers(page)).toEqual(['Severance','Heat','Recent film','A book']);
 await whole(page);
 await readable(page);
});

test('With nothing in progress the first shelf is Up next; a shelf on its own holds four',async({page})=>{
 let answer=only([dune(),akira(),...finishedOnes()],{queue:[akira().id,dune().id]});
 await sized(page,'large',{get:()=>answer});
 await expect(body(page)).toContainText('Up next');
 expect(await covers(page)).toEqual(['Akira','Dune','Recent film','A book']);
 // Without a finished one the queue has the room of four; without a queue the finished ones do.
 answer=only([severance(),heat(),piranesi(),akira({status:'doing',updated:1}),dune({status:'doing',updated:0})]);
 await page.reload();
 await expect(body(page).getByRole('button',{name:'Piranesi',exact:true})).toBeVisible();
 await expect(body(page)).not.toContainText('Last finished');
 expect(await covers(page)).toEqual(['Severance','Heat','Piranesi','Akira']);
 await whole(page);
 answer=only([dune(),...finishedOnes()]);
 await page.reload();
 await expect(body(page).getByRole('button',{name:'Old film',exact:true})).toBeVisible();
 await expect(body(page)).not.toContainText('Up next');
 expect(await covers(page)).toEqual(['Recent film','A book','A comic','Old film']);
 await whole(page);
});

test('A cover of Large opens its card, and Add opens the search; an empty collection counts zero',async({page})=>{
 let answer=only([severance()]);
 await sized(page,'large',{get:()=>answer});
 await body(page).getByRole('button',{name:'Severance',exact:true}).click();
 await expect(frame(page).locator('#dlg #i-title')).toHaveValue('Severance');
 await dialog(page).getByRole('button',{name:'Close'}).click();
 await press(page,'Add');
 await expect(frame(page).locator('#find')).toBeVisible();
 await dialog(page).getByRole('button',{name:'Close'}).click();
 answer=only([]);
 await page.reload();
 await expect(figures(page)).toHaveText(['Films0','Series0','Books0','Comics0','Music0']);
 await expect(body(page).locator('.dw-covers')).toHaveCount(0);
 await expect(body(page)).toContainText('What you watch and read shows here.');
 await whole(page);
});

// The longest words the server accepts, without a year, a cover or a date.
const ENDLESS=(LONG+' ').repeat(4).slice(0,300);
const longest=()=>[
 severance({title:ENDLESS,progress:'S99 E999',step:'+1 episode'}),
 heat({title:ENDLESS}),
 dune({title:ENDLESS,year:null}),
 work(23,'series',ENDLESS,{status:'done'}),
 work(24,'book',ENDLESS,{status:'done'})];
for(const size of ['small','medium','large']){
 test('The '+size+' tile holds the longest titles, with a title alone and no date',async({page})=>{
  await wide(page);
  await sized(page,size,{get:()=>only(longest(),{queue:[dune().id]})});
  await expect(body(page).locator('.dw-blocks')).toBeVisible();
  if(size!=='small')await whole(page);
  else expect(await body(page).evaluate(n=>n.scrollHeight-n.clientHeight)).toBe(0);
  if(size==='medium'){await press(page,'Draw');await whole(page)}
 });
}

for(const size of ['small','medium','large']){
 test(size+' shows loading, then why it failed, with Retry, and a locked vault says to unlock it',async({page})=>{
  let answer=refuse(500,'Something broke.'),release;
  const held=new Promise(done=>{release=done});
  await page.route('**/api/culture',async route=>{await held;await route.fulfill(answer)});
  await seed(page,[{id:'culture',size,side:'right',hidden:false}]);
  await openHome(page);
  await expect(body(page)).toHaveText('Loading…');
  release();
  await expect(body(page)).toHaveText(size==='small'?'Unavailable':'Data unavailable.');
  answer=LOCKED;
  await tile(page).getByRole('button',{name:'Retry'}).click();
  await expect(body(page)).toHaveText(size==='small'?'Unlock your vault':'Unlock your Vi Studio vault first.');
  answer=only([severance()]);
  await tile(page).getByRole('button',{name:'Retry'}).click();
  await expect(body(page).locator('.dw-blocks')).toBeVisible();
  await expect(tile(page).getByRole('button',{name:'Retry'})).toBeHidden();
 });
}

// Nothing typed in the window is lost without a question.
const close=page=>dialog(page).getByRole('button',{name:'Close',exact:true});
const card=page=>frame(page).locator('#dlg');
// Longer than the time the window gives its page to answer.
const pause=page=>page.waitForTimeout(1500);
const searching={post:body=>body.op==='search'?{json:{items:[]}}:{json:library()}};
async function openWindow(page,answers={}){
 await home(page,{get:()=>only([severance(),piranesi()]),...answers});
 await title(page).click();
 await expect(frame(page).locator('#out .card')).toHaveCount(2);
}
// Each way to have something unsaved: how to type it, where the question shows, and what must stay.
const UNSAVED={
 'a changed card':{
  async type(page){await frame(page).locator('#out .card').filter({hasText:'Severance'}).click();await card(page).getByLabel('Review',{exact:true}).fill('Typed')},
  question:card,kept:page=>expect(card(page).getByLabel('Review',{exact:true})).toHaveValue('Typed')},
 'a pasted list with rows':{
  async type(page){
   await frame(page).locator('#add').click();
   await frame(page).locator('#find').getByRole('button',{name:'Paste a list'}).click();
   await frame(page).getByLabel('Titles, one per line').fill('Sicario');
   await frame(page).getByRole('button',{name:'Find matches'}).click();
   await expect(frame(page).locator('#brows>li')).toHaveCount(1);
  },
  question:page=>frame(page).locator('#bulk'),kept:page=>expect(frame(page).locator('#brows>li')).toContainText('Sicario')},
 'a typed page':{
  async type(page){await frame(page).locator('nav a[href="#progress"]').click();await frame(page).getByLabel('Page of Piranesi').fill('150')},
  question:page=>frame(page).locator('#unsaved'),kept:page=>expect(frame(page).getByLabel('Page of Piranesi')).toHaveValue('150')}
};
for(const [what,{type,question,kept}] of Object.entries(UNSAVED)){
 test('With '+what+', Close and Escape on the header ask first; Keep editing keeps it, Discard closes',async({page})=>{
  await openWindow(page,searching);
  await type(page);
  const keep=()=>question(page).getByRole('button',{name:/^Keep/}).click();
  await close(page).click();
  await expect(question(page).getByRole('button',{name:'Discard'})).toBeVisible();
  // The keyboard goes to the question, in the page.
  await expect.poll(()=>page.evaluate(()=>document.activeElement.tagName)).toBe('IFRAME');
  // A question on screen counts as taken: the window waits, and Close again does not force it.
  await close(page).click();
  await pause(page);
  await expect(dialog(page)).toBeVisible();
  await keep();
  await kept(page);
  await close(page).focus();
  await page.keyboard.press('Escape');
  await expect(question(page).getByRole('button',{name:'Discard'})).toBeVisible();
  await expect(dialog(page)).toBeVisible();
  await keep();
  await kept(page);
  await close(page).click();
  await question(page).getByRole('button',{name:'Discard'}).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(title(page)).toBeFocused();
 });
}

test('With nothing unsaved, Close and Escape on the header close at once',async({page})=>{
 await openWindow(page);
 for(const shut of [()=>close(page).click(),async()=>{await close(page).focus();await page.keyboard.press('Escape')}]){
  const start=Date.now();
  await shut();
  await expect(dialog(page)).toHaveCount(0);
  expect(Date.now()-start).toBeLessThan(600);
  await title(page).click();
  await expect(frame(page).locator('#out .card')).toHaveCount(2);
 }
});

test('A page that does not answer, or has not loaded, does not block Close',async({page})=>{
 await serve(page);
 await seed(page,[{id:'culture',size:'small',side:'right',hidden:false}]);
 await openHome(page);
 await page.route('**/culture.html',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><title>Silent</title>'}));
 await title(page).click();
 await expect(frame(page).locator('body')).toBeAttached();
 await close(page).click();
 await expect(dialog(page)).toHaveCount(0);
 await page.unroute('**/culture.html');
 let release;const held=new Promise(done=>{release=done});
 await page.route('**/culture.html',async route=>{await held;await route.abort()});
 await title(page).click();
 await close(page).click();
 await expect(dialog(page)).toHaveCount(0,{timeout:500});
 release();
});

test('Open Settings in the page asks about what was typed, then leaves for Settings',async({page})=>{
 await openWindow(page,{post:()=>refuse(409,'Add your free OMDb key in Settings to look up films. You can still fill in the card yourself.')});
 await UNSAVED['a changed card'].type(page);
 await card(page).getByRole('button',{name:'Change picture'}).click();
 await card(page).getByRole('button',{name:'Open Settings'}).click();
 await expect(card(page)).toContainText('Your changes are not saved.');
 await pause(page);
 await expect(dialog(page)).toBeVisible();
 await card(page).getByRole('button',{name:'Discard'}).click();
 await expect(dialog(page)).toHaveCount(0);
 await expect(page.getByLabel('OMDb key',{exact:true})).toBeFocused();
});

test('Quest Log closes as before: its window does not ask its page',async({page})=>{
 await page.route('**/api/games',route=>route.fulfill({json:{configured:false}}));
 // A page that would answer nothing: a window that asked it would wait before closing.
 await page.route('**/games.html*',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><title>Silent</title>'}));
 await serve(page);
 await seed(page,[{id:'games',size:'small',side:'right',hidden:false}]);
 await openHome(page);
 const games=page.locator('.games-dialog');
 for(const shut of [()=>games.getByRole('button',{name:'Close'}).click(),async()=>{await games.getByRole('button',{name:'Close'}).focus();await page.keyboard.press('Escape')}]){
  await page.getByRole('button',{name:'Open Quest Log'}).click();
  await expect(games.locator('iframe')).toBeAttached();
  await shut();
  await expect(games).toHaveCount(0,{timeout:500});
 }
});

test('Large fits its five figures, in a wide font too, and counts albums',async({page})=>{
 await wide(page);
 const heard=work(20,'music','Heard',{status:'done',finished:'2021'});
 await sized(page,'large',{get:()=>only([heard,...finishedOnes()])});
 await expect(figures(page)).toHaveText(['Films2','Series1','Books1','Comics1','Music1']);
 expect(await cut(body(page).locator('.dw-stats'))).toBeLessThanOrEqual(0);
 await whole(page);
});

test('The sleeve of an album is shown whole on the tile',async({page})=>{
 await sized(page,'large',{get:()=>only([work(20,'music','Playing',{status:'doing',cover:COVER})])});
 expect(await body(page).locator('.dw-covers img').evaluate(n=>window.getComputedStyle(n).objectFit)).toBe('contain');
});
