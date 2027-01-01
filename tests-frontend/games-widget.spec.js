import {test,expect} from '@playwright/test';
import {fromGallery,openHome} from './dashboard-settings.js';
import {unfold} from './unfold.js';
import {contrasts} from './contrast.js';
import {Buffer} from 'node:buffer';
import {press as pressBar} from './bars.js';
/* global dashboardRoom */

// The Quest Log widget on the Dashboard, with /api/games answered by the test.
const game=(row,fields)=>({row,cover:'',title:'',progression:'',year:'',note:'',completion:'',difficulty:'',genre:'',lore:'',studio:'',platform:'',story:'',gameplay:'',ambiance:'',...fields});
const LONG='The Legend of Heroes: Trails of Cold Steel IV, The End of Saga';
const library=(extra={})=>({configured:true,version:'v1',file:'/tmp/GAMES.xlsx',next:null,queue:[],finished:[],rated:[],categories:[
  {id:'aventure',name:'Action and adventure',color:'#3f8cf3',first:false,rest:false,genres:['Adventure']},
  {id:'arcade',name:'Arcade and other',color:'#18a0ad',first:false,rest:true,genres:['Arcade']}],games:[
  game(2,{title:LONG,year:'2020',note:'8',completion:'2021',genre:'Adventure'}),
  game(3,{title:'Celeste',year:'2018',genre:'Adventure'}),
  game(4,{title:'Hades',year:'2020',genre:'Adventure'}),
  game(5,{title:'Tetris',year:'1989',progression:'NO STORY',genre:'Arcade'})],...extra});
const EIGHT=['weather','writer','loulou','briefing','planner','tasks','game','note'];

const tile=page=>page.locator('[data-widget=games]');
const body=page=>tile(page).locator('.dw-body');
const title=page=>tile(page).getByRole('button',{name:'Open Quest Log'});
const dialog=page=>page.locator('.games-dialog');
const frame=page=>page.frameLocator('.games-dialog iframe');
const width=page=>page.locator('.daily-hologram').evaluate(n=>Math.round(n.getBoundingClientRect().width));
const stored=page=>page.evaluate(()=>JSON.parse(localStorage.getItem('vi.dashboard.layout.v3')).find(r=>r.id==='games'));

let errors;
test.beforeEach(async({page})=>{errors=[];page.on('pageerror',e=>errors.push(e.message))});
test.afterEach(async({page})=>{expect(errors).toEqual([]);await page.unrouteAll({behavior:'ignoreErrors'})});

// get() gives the answer to a load, post(body) the answer to a change. Every change is recorded.
async function serve(page,{get=()=>({json:library()}),post=()=>({json:library({version:'v2'})})}={}){
 const posts=[];
 await page.route('**/api/games',route=>{
  if(route.request().method()==='GET')return route.fulfill(get());
  posts.push(route.request().postDataJSON());return route.fulfill(post(posts.at(-1)));
 });
 return posts;
}
// A saved layout: the listed tiles as given, every other widget of the eight hidden.
async function seed(page,shown){
 const rows=[...shown,...EIGHT.filter(id=>!shown.some(r=>r.id===id)).map(id=>({id,hidden:true}))];
 await page.addInitScript(value=>{if(!localStorage.getItem('vi.dashboard.layout.v2'))localStorage.setItem('vi.dashboard.layout.v2',value)},JSON.stringify(rows));
}
const medium=(id,side)=>({id,size:'medium',side,hidden:false});
// The default columns are full at 1440 × 1000: a layout with the widget alone puts it on screen.
async function home(page){
 await seed(page,[{id:'games',size:'small',side:'right',hidden:false}]);
 await openHome(page);
}

test('Without a games file the tile asks to choose it, and Settings opens the Games card',async({page})=>{
 // CI draws in DejaVu Sans, wider than the usual desktop font: the tile must hold that too.
 await page.addInitScript(()=>{const wide=new window.CSSStyleSheet();wide.replaceSync(':root{font-family:"DejaVu Sans",sans-serif!important}');document.adoptedStyleSheets=[wide]});
 await serve(page,{get:()=>({json:{configured:false}})});
 await home(page);
 await expect(body(page)).toContainText('Choose your games file');
 // In the Small tile the words stay on one line, whole, and the button sits beside the title.
 const [line,heading,button,box]=await Promise.all([body(page).locator('p'),title(page),tile(page).getByRole('button',{name:'Settings',exact:true}),tile(page)].map(n=>n.boundingBox()));
 expect(line.height).toBeLessThan(18);
 expect(await body(page).locator('p').evaluate(n=>n.scrollWidth-n.clientWidth)).toBeLessThanOrEqual(0);
 expect(line.y+line.height).toBeLessThanOrEqual(box.y+box.height);
 expect(heading.x+heading.width).toBeLessThanOrEqual(button.x);
 expect(await title(page).evaluate(n=>n.scrollWidth-n.clientWidth),'the name is cut').toBeLessThanOrEqual(0);
 expect(button.y+button.height).toBeLessThanOrEqual(line.y+.5);
 await tile(page).getByRole('button',{name:'Settings',exact:true}).click();
 await expect(page.getByRole('tab',{name:'Workplace and data'})).toHaveAttribute('aria-selected','true');
 await expect(page.getByLabel('Excel file')).toBeFocused();
});

test('The Small tile shows the next game',async({page})=>{
 await serve(page,{get:()=>({json:library({next:3,rated:[2]})})});
 await home(page);
 await expect(body(page)).toHaveText(/^Next ·\s*Celeste$/);
});

test('Without a next game it shows the last rated one, the title shortened and never the rating',async({page})=>{
 await serve(page,{get:()=>({json:library({rated:[2]})})});
 await home(page);
 await expect(body(page).locator('.dw-detail')).toHaveText('· 8/10');
 const [name,detail]=await body(page).evaluate(n=>['.dw-name','.dw-detail'].map(s=>{const node=n.querySelector(s);return {cut:node.scrollWidth>node.clientWidth,right:node.getBoundingClientRect().right,limit:n.getBoundingClientRect().right}}));
 expect(name.cut).toBe(true);
 expect(detail.right).toBeLessThanOrEqual(detail.limit+.5);
});

test('With neither, it counts the games to play',async({page})=>{
 await serve(page);
 await home(page);
 await expect(body(page)).toHaveText('2 to play');
 expect((await contrasts(page,'[data-widget=games] *')).filter(x=>x.ratio<4.5)).toEqual([]);
});

test('A file that cannot be read shows Unavailable and Retry reads it again',async({page})=>{
 let fail=true;
 await serve(page,{get:()=>fail?{status:409,json:{error:{code:'games',message:'The games file was not found. Check that its disk is connected.'}}}:{json:library()}});
 await home(page);
 await expect(body(page)).toHaveText('Unavailable');
 fail=false;
 await tile(page).getByRole('button',{name:'Retry'}).click();
 await expect(body(page)).toHaveText('2 to play');
});

test('A locked vault says to unlock it',async({page})=>{
 await serve(page,{get:()=>({status:428,json:{error:{code:'vault_locked',message:'Unlock your Vi Studio vault first.'}}})});
 await home(page);
 await expect(body(page)).toHaveText('Unlock your vault');
});

test('At 1440 × 1000 the new widget leaves Vi its size: both columns are full, it waits in Customize',async({page})=>{
 // The bars take no room: this height leaves the room of a 1000 px window with them.
 await page.setViewportSize({width:1440,height:896});
 await serve(page);
 await openHome(page);
 await expect(tile(page)).toBeHidden();
 await expect.poll(()=>width(page)).toBe(810);
 expect(await stored(page)).toMatchObject({hidden:true});
});

test('With one row more, it lands on the right and Vi still keeps its size',async({page})=>{
 await page.setViewportSize({width:1440,height:1072});
 await serve(page);
 await openHome(page);
 await expect(tile(page)).toHaveAttribute('data-side','right');
 await expect(tile(page)).toBeVisible();
 await expect.poll(()=>width(page)).toBe(810);
 await fromGallery(page,'Remove','Quest Log');
 await expect.poll(()=>width(page)).toBe(810);
});

test('Restore defaults does not let the new widget shrink Vi',async({page})=>{
 // The bars take no room on the Dashboard: this height leaves the room of a 1000 px window with them.
 await page.setViewportSize({width:1440,height:896});
 await seed(page,[{id:'games',size:'small',side:'right',hidden:false}]);
 await serve(page);
 await openHome(page);
 await page.locator('#dashboard-customize').click();
 await page.getByRole('button',{name:'Restore defaults'}).click();
 await page.locator('#confirm-accept').click();
 await page.keyboard.press('Escape');
 await expect(page.locator('[data-widget=weather]')).toBeVisible();
 await expect(tile(page)).toBeHidden();
 await expect.poll(()=>width(page)).toBe(810);
});

test('A full right side sends the new widget to the left',async({page})=>{
 await page.setViewportSize({width:1440,height:628});
 await seed(page,[medium('writer','left'),medium('planner','right'),medium('tasks','right')]);
 await serve(page);
 await openHome(page);
 expect(await page.evaluate(()=>Math.floor((dashboardRoom.height+12)/72))).toBe(6);
 await expect(tile(page)).toHaveAttribute('data-side','left');
 expect(await stored(page)).toMatchObject({anchor:'left',x:0,y:3,hidden:false});
});

test('A first visit in a low window gives it a place that does not shrink Vi once enlarged',async({page})=>{
 await page.setViewportSize({width:1440,height:556});
 await seed(page,[medium('writer','left'),medium('loulou','left'),medium('planner','right'),medium('tasks','right')]);
 await serve(page);
 await openHome(page);
 // Both sides already need two columns here, with room left in the second one.
 expect(await page.evaluate(()=>Math.floor((dashboardRoom.height+12)/72))).toBe(5);
 expect(await stored(page)).toMatchObject({anchor:'right',x:0,y:3,hidden:false});
 await page.setViewportSize({width:1440,height:896});
 const settled=async()=>{let last=0;await expect.poll(async()=>{const now=await width(page),same=now===last;last=now;return same},{intervals:[500]}).toBe(true);return last};
 const kept=await settled();
 await fromGallery(page,'Remove','Quest Log');
 expect(await settled()).toBe(kept);
});

test('With both sides full the new widget waits in Customize, and a saved choice is kept',async({page})=>{
 await page.setViewportSize({width:1440,height:628});
 await seed(page,[medium('writer','left'),medium('loulou','left'),medium('planner','right'),medium('tasks','right')]);
 await serve(page);
 await openHome(page);
 await expect(tile(page)).toBeHidden();
 expect(await stored(page)).toMatchObject({hidden:true});
 // Added by hand, it stays on screen: the rule only places it the first time.
 await fromGallery(page,'Add','Quest Log');
 await page.reload();
 await expect(tile(page)).toBeVisible();
});

test('The title opens the games page in the widget window; Escape in it gives the focus back',async({page})=>{
 await serve(page);
 await home(page);
 await title(page).click();
 await expect(dialog(page)).toBeVisible();
 await expect(dialog(page)).toHaveAccessibleName('Quest Log');
 await expect(dialog(page).locator('iframe')).toHaveAttribute('title','Quest Log');
 await expect(frame(page).locator('#out .card')).toHaveCount(4);
 await expect.poll(()=>page.evaluate(()=>document.activeElement.tagName)).toBe('IFRAME');
 // The page fills the window below its header.
 const [box,inner]=await Promise.all([dialog(page).boundingBox(),dialog(page).locator('iframe').boundingBox()]);
 expect(box.width-inner.width).toBeLessThanOrEqual(2);
 expect(box.y+box.height-inner.y-inner.height).toBeLessThanOrEqual(2);
 expect(inner.height).toBeGreaterThan(700);
 // The open sheet closes first.
 await frame(page).locator('#out').getByRole('button',{name:'Celeste',exact:true}).click();
 await expect(frame(page).locator('#dlg')).toBeVisible();
 await page.keyboard.press('Escape');
 await expect(frame(page).locator('#dlg')).toBeHidden();
 await expect(dialog(page)).toBeVisible();
 await page.keyboard.press('Escape');
 await expect(dialog(page)).toHaveCount(0);
 await expect(title(page)).toBeFocused();
});

test('A change saved in the window shows in the tile at once',async({page})=>{
 let next=null;
 await serve(page,{get:()=>({json:library({next})}),post:sent=>{next=sent.row;return {json:library({next})}}});
 await home(page);
 await expect(body(page)).toHaveText('2 to play');
 await title(page).click();
 await frame(page).locator('#out').getByRole('button',{name:'Celeste',exact:true}).click();
 await frame(page).getByRole('button',{name:'Play next'}).click();
 await expect(body(page)).toHaveText(/^Next ·\s*Celeste$/);
});

test('The window listens to its own page only, and the page can open Settings',async({page})=>{
 await serve(page);
 await home(page);
 await title(page).click();
 await expect(frame(page).locator('#out .card')).toHaveCount(4);
 // The same words from the Dashboard itself are not the games page speaking.
 await page.evaluate(()=>new Promise(done=>{window.addEventListener('message',()=>setTimeout(done),{once:true});window.postMessage({type:'games:close'},window.location.origin)}));
 await expect(dialog(page)).toBeVisible();
 await dialog(page).locator('iframe').evaluate(n=>n.contentWindow.eval("tell('games:settings')"));
 await expect(dialog(page)).toHaveCount(0);
 await expect(page.getByLabel('Excel file')).toBeFocused();
});

test('The gallery previews an example until a games file is chosen',async({page})=>{
 await serve(page,{get:()=>({json:{configured:false}})});
 await openHome(page);
 await page.locator('#dashboard-customize').click();
 const choice=page.locator('[data-gallery=games]');
 await expect(choice.locator('figure')).toHaveCount(3);
 for(const figure of await choice.locator('figure').all())await expect(figure).toContainText('Example');
 await expect(choice.locator('[data-preview=small] .dw-body')).toContainText('Next ·');
 await expect(choice.locator('[data-preview=medium] .dw-open')).toBeVisible();
 await expect(choice.locator('[data-preview=large] .dw-bars li')).toHaveCount(10);
 await expect(choice.locator('[data-preview=large] .dw-covers li')).toHaveCount(4);
});

async function gamesCard(page){
 await page.goto('/');
 await pressBar(page.locator('#vi-settings'));
 await unfold(page);
 await page.getByRole('tab',{name:'Workplace and data'}).click();
 return page.locator('.games-card');
}

test('The Games card saves the paths, then the IGDB keys when both are given',async({page})=>{
 const posts=await serve(page,{post:()=>({json:library()})}),keys=[];
 await page.route('**/api/credentials/igdb',route=>{keys.push([route.request().method(),route.request().postDataJSON()]);return route.fulfill({json:{saved:true}})});
 const card=await gamesCard(page),save=card.getByRole('button',{name:'Save games settings'});
 await card.getByLabel('Excel file').fill('/tmp/GAMES.xlsx');
 await card.getByLabel('Covers folder').fill('/tmp/games');
 await save.click();
 await expect(card.getByRole('status')).toHaveText('Saved. 4 games found.');
 expect(posts).toEqual([{op:'paths',file:'/tmp/GAMES.xlsx',folder:'/tmp/games'}]);
 expect(keys).toEqual([]);
 await card.getByLabel('IGDB client ID').fill('example-client-id');
 await save.click();
 await expect(card.getByRole('status')).toHaveText('Enter both the IGDB client ID and the client secret.');
 expect(posts).toHaveLength(1);
 await card.getByLabel('IGDB client secret').fill('example-client-secret');
 await save.click();
 await expect(card.getByRole('status')).toHaveText('Saved. 4 games found.');
 expect(keys).toEqual([['POST',{secret:'example-client-id:example-client-secret'}]]);
 await expect(card.getByLabel('IGDB client secret')).toHaveValue('');
});

test('The Games card shows the saved paths and why a path is refused',async({page})=>{
 await page.route('**/api/settings',async route=>{
  const answer=await route.fetch();
  await route.fulfill({json:{...await answer.json(),games_file:'/media/x/GAMES.xlsx',games_folder:'/media/x/games'}});
 });
 await serve(page,{post:()=>({status:409,json:{error:{code:'games',message:'Choose an existing .xlsx file, with its full path.'}}})});
 const card=await gamesCard(page);
 await expect(card.getByLabel('Excel file')).toHaveValue('/media/x/GAMES.xlsx');
 await expect(card.getByLabel('Covers folder')).toHaveValue('/media/x/games');
 await card.getByRole('button',{name:'Save games settings'}).click();
 await expect(card.getByRole('status')).toHaveText('Choose an existing .xlsx file, with its full path.');
 expect((await contrasts(page,'.games-card label,.games-card p')).filter(x=>x.ratio<4.5)).toEqual([]);
});

// Medium and Large.
const YEAR=new Date().getFullYear();
const COVER='0123456789abcdef0123.png';
const PIXEL=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkWF5fDwAChwGA60e6kgAAAABJRU5ErkJggg==','base64');
const shelf=(extra={})=>library({rated:[2],finished:[9,6,2,7],games:[
  game(2,{title:LONG,year:'2020',note:'8',completion:String(YEAR-5),genre:'Adventure',platform:'PC',cover:COVER}),
  game(3,{title:'Celeste',year:'2018',genre:'Adventure',platform:'Switch',cover:COVER}),
  game(4,{title:'Hades',year:'2020',genre:'Adventure',platform:'PC'}),
  game(5,{title:'Tetris',year:'1989',progression:'NO STORY',genre:'Arcade'}),
  game(6,{title:'Portal',year:'2007',completion:String(YEAR),genre:'Adventure'}),
  game(7,{title:'Braid',year:'2008',completion:String(YEAR-9),genre:'Adventure'}),
  game(8,{title:'Limbo',year:'2010',completion:String(YEAR-1),genre:'Adventure',cover:COVER}),
  game(9,{title:'Journey',year:'2012',completion:String(YEAR-1),genre:'Adventure'}),
  game(10,{title:'Myst',year:'1993',completion:String(YEAR-10),genre:'Adventure'})],...extra});
async function sized(page,size,answers={get:()=>({json:shelf()})}){
 await page.route('**/api/games/cover/*',route=>route.fulfill({contentType:'image/png',body:PIXEL}));
 const posts=await serve(page,answers);
 await seed(page,[{id:'games',size,side:'right',hidden:false}]);
 await openHome(page);
 return posts;
}
const drawn=page=>body(page).locator('.dw-open');
const names=page=>body(page).locator('.dw-covers button').evaluateAll(all=>all.map(b=>b.getAttribute('aria-label')));
// Nothing is cut: the body does not scroll, and every button is inside it.
async function whole(page){
 await expect(tile(page)).toHaveAttribute('data-state','ready');
 expect(await body(page).evaluate(n=>[n.scrollHeight-n.clientHeight,n.scrollWidth-n.clientWidth])).toEqual([0,0]);
 expect(await body(page).evaluate(n=>{const box=n.getBoundingClientRect();return [...n.querySelectorAll('button,p,li,dl')].filter(x=>{const r=x.getBoundingClientRect();return r.bottom>box.bottom+.5||r.right>box.right+.5}).map(x=>x.textContent||x.className)})).toEqual([]);
}

test('The Medium tile draws a game to play, with its cover, platform and two buttons',async({page})=>{
 await sized(page,'medium',{get:()=>({json:shelf({games:shelf().games.filter(g=>g.title!=='Hades')})})});
 await expect(drawn(page)).toHaveText('Celeste');
 await expect(body(page).locator('.dw-covers img')).toHaveAttribute('src','/api/games/cover/'+COVER);
 expect(await names(page)).toEqual(['Celeste']);
 await expect(body(page).locator('.dw-text')).toHaveText('Switch');
 await expect(body(page).getByRole('button',{name:'Draw again'})).toBeVisible();
 await expect(body(page).getByRole('button',{name:'Play next'})).toBeVisible();
 await whole(page);
 expect((await contrasts(page,'[data-widget=games] *')).filter(x=>x.ratio<4.5)).toEqual([]);
});

test('A long title and a long platform are cut inside Medium',async({page})=>{
 const only=game(2,{title:LONG,year:'2020',platform:'PlayStation 4, Nintendo Switch, PC, Stadia'});
 await sized(page,'medium',{get:()=>({json:library({next:2,games:[only]})})});
 await expect(drawn(page)).toHaveText(LONG);
 expect((await body(page).locator('.dw-text').boundingBox()).height).toBeLessThan(20);
 // Without a picture the title is the cover: it ends with an ellipsis, never cut through a line.
 expect(await body(page).locator('.dw-covers button').evaluate(n=>{const inner=n.firstElementChild,box=n.getBoundingClientRect(),r=inner?.getBoundingClientRect();return !!r&&r.top>=box.top&&r.bottom<=box.bottom})).toBe(true);
 await whole(page);
});

test('Draw again never gives the same game twice in a row',async({page})=>{
 await sized(page,'medium');
 await expect(drawn(page)).toHaveText(/^(Celeste|Hades)$/);
 let last=await drawn(page).textContent();
 for(let i=0;i<6;i++){
  await body(page).getByRole('button',{name:'Draw again'}).click();
  await expect(drawn(page)).toHaveText(last==='Celeste'?'Hades':'Celeste');
  last=await drawn(page).textContent();
 }
});

test('Play next sends the drawn game, and the tile says it is next',async({page})=>{
 let next=null;
 const posts=await sized(page,'medium',{get:()=>({json:shelf({next})}),post:sent=>{next=sent.row;return {json:shelf({next})}}});
 await expect(drawn(page)).toHaveText(/^(Celeste|Hades)$/);
 const name=await drawn(page).textContent();
 await body(page).getByRole('button',{name:'Play next'}).click();
 await expect(body(page).locator('.dw-lead')).toHaveText(/^Next ·/);
 await expect(body(page).getByRole('button',{name:'Play next'})).toHaveCount(0);
 await expect(drawn(page)).toHaveText(name);
 expect(posts).toEqual([{op:'next',version:'v1',row:name==='Celeste'?3:4}]);
 await whole(page);
});

test('A refused Play next says why and keeps the tile',async({page})=>{
 await sized(page,'medium',{get:()=>({json:shelf()}),post:()=>({status:409,json:{error:{code:'games',message:'Only a game you still have to play can be next.'}}})});
 await body(page).getByRole('button',{name:'Play next'}).click();
 await expect(page.locator('#toast')).toContainText('Only a game you still have to play can be next.');
 await expect(body(page).getByRole('button',{name:'Play next'})).toBeVisible();
});

test('With nothing left to play, Medium says so',async({page})=>{
 await sized(page,'medium',{get:()=>({json:shelf({games:shelf().games.filter(g=>g.completion)})})});
 await expect(body(page)).toHaveText('Nothing left to play.');
});

test('The drawn title and its cover open the game sheet',async({page})=>{
 await sized(page,'medium',{get:()=>({json:shelf({games:shelf().games.filter(g=>g.title!=='Hades')})})});
 for(const open of [drawn(page),body(page).locator('.dw-covers button')]){
  await open.click();
  await expect(frame(page).locator('#dlg')).toBeVisible();
  await expect(frame(page).locator('#dlg [data-f=title]')).toHaveValue('Celeste');
  await dialog(page).getByRole('button',{name:'Close'}).click();
  await expect(dialog(page)).toHaveCount(0);
 }
});

test('The Large tile counts the games, charts ten years and shows the four finished last, in that order',async({page})=>{
 await sized(page,'large');
 await expect(body(page).locator('dl div')).toHaveText([/Finished.*6/,/To play.*2/,/No story.*1/]);
 const bars=body(page).locator('.dw-bars li');
 await expect(bars).toHaveCount(10);
 await expect(bars).toHaveText(Array.from({length:10},(_,i)=>new RegExp('^'+(YEAR-9+i)+': '+({0:1,4:1,8:2,9:1}[i]??0)+'$')));
 expect(await names(page)).toEqual(['Journey','Portal',LONG,'Braid']);
 await whole(page);
 expect((await contrasts(page,'[data-widget=games] *')).filter(x=>x.ratio<4.5)).toEqual([]);
});

test('A cover of Large opens its sheet, and Add game opens the form',async({page})=>{
 await sized(page,'large');
 await body(page).getByRole('button',{name:'Portal',exact:true}).click();
 await expect(frame(page).locator('#dlg [data-f=title]')).toHaveValue('Portal');
 await dialog(page).getByRole('button',{name:'Close'}).click();
 await body(page).getByRole('button',{name:'Add game'}).click();
 await expect(frame(page).locator('#dlg')).toBeVisible();
 await expect(frame(page).locator('#dlg [data-f=title]')).toHaveValue('');
});

test('An empty collection fills Large with zeros and Add game',async({page})=>{
 await sized(page,'large',{get:()=>({json:library({games:[]})})});
 await expect(body(page).locator('dl dd')).toHaveText(['0','0','0']);
 await expect(body(page).locator('.dw-covers')).toHaveCount(0);
 await expect(body(page).getByRole('button',{name:'Add game'})).toBeVisible();
 await whole(page);
});

for(const size of ['medium','large']){
 test('Without a games file, '+size+' asks to choose it like Small',async({page})=>{
  await sized(page,size,{get:()=>({json:{configured:false}})});
  await expect(body(page).locator('p')).toHaveText('Choose your games file');
  await whole(page);
  await body(page).getByRole('button',{name:'Settings',exact:true}).click();
  await expect(page.getByLabel('Excel file')).toBeFocused();
 });

 test(size+' shows loading, then why it failed, with Retry',async({page})=>{
  let answer={status:409,json:{error:{code:'games',message:'The games file was not found.'}}},release;
  const held=new Promise(done=>{release=done});
  await page.route('**/api/games',async route=>{await held;await route.fulfill(answer)});
  await seed(page,[{id:'games',size,side:'right',hidden:false}]);
  await openHome(page);
  await expect(body(page)).toHaveText('Loading…');
  release();
  await expect(body(page)).toHaveText('Data unavailable.');
  answer={status:428,json:{error:{code:'vault_locked',message:'Unlock your Vi Studio vault first.'}}};
  await tile(page).getByRole('button',{name:'Retry'}).click();
  await expect(body(page)).toHaveText('Unlock your Vi Studio vault first.');
  answer={json:shelf()};
  await tile(page).getByRole('button',{name:'Retry'}).click();
  await expect(body(page).locator('.dw-blocks')).toBeVisible();
  await expect(tile(page).getByRole('button',{name:'Retry'})).toBeHidden();
 });
}

// The game chosen with Play next is the one the tiles show.
const press=(page,name)=>body(page).getByRole('button',{name,exact:true}).click();

test('Medium shows the chosen game, draws another on request and comes back to it',async({page})=>{
 await sized(page,'medium',{get:()=>({json:shelf({next:4,queue:[4]})})});
 await expect(drawn(page)).toHaveText('Hades');
 await expect(body(page).locator('.dw-lead')).toHaveText(/^Next ·/);
 expect(await names(page)).toEqual(['Hades']);
 await expect(body(page).getByRole('button',{name:'Play next'})).toHaveCount(0);
 await whole(page);
 await press(page,'Draw a game');
 await expect(drawn(page)).toHaveText('Celeste');
 await expect(body(page).locator('.dw-lead')).toHaveCount(0);
 await expect(body(page).getByRole('button',{name:'Play next'})).toBeVisible();
 await whole(page);
 // Three buttons take two lines: they stay under the cover.
 const [cover,buttons]=await Promise.all(['.dw-covers button','.dw-buttons'].map(part=>body(page).locator(part).boundingBox()));
 expect(cover.y+cover.height).toBeLessThanOrEqual(buttons.y);
 await press(page,'My next game');
 await expect(drawn(page)).toHaveText('Hades');
 await expect(body(page).locator('.dw-lead')).toHaveText(/^Next ·/);
});

test('A game chosen in the window replaces the drawn one in Medium',async({page})=>{
 let queue=[];
 const answer=()=>({json:shelf({next:queue[0]??null,queue})});
 await sized(page,'medium',{get:answer,post:sent=>{queue=[sent.row];return answer()}});
 await press(page,'Draw again');
 const other=await drawn(page).textContent()==='Celeste'?'Hades':'Celeste';
 await title(page).click();
 await frame(page).locator('#out').getByRole('button',{name:other,exact:true}).click();
 await frame(page).getByRole('button',{name:'Play next'}).click();
 await expect(drawn(page)).toHaveText(other);
 await expect(body(page).locator('.dw-lead')).toHaveText(/^Next ·/);
});

test('Large shows the games chosen to play next, in order',async({page})=>{
 await sized(page,'large',{get:()=>({json:shelf({next:4,queue:[4,3],finished:[]})})});
 await expect(body(page)).toContainText('Next up');
 expect(await names(page)).toEqual(['Hades','Celeste']);
 await whole(page);
});

test('Settings says which folder holds the covers',async({page})=>{
 await serve(page);
 const card=await gamesCard(page);
 await expect(card.getByLabel('Covers folder')).toBeVisible();
 await expect(card).toContainText('not the folder where games are installed');
});

test('Large shows the games finished last under the next ones, and says how they get there',async({page})=>{
 let answer=shelf({next:4,queue:[4,3]});
 await sized(page,'large',{get:()=>({json:answer})});
 await expect(body(page)).toContainText('Next up');
 await expect(body(page)).toContainText('Last finished');
 expect(await names(page)).toEqual(['Hades','Celeste','Journey','Portal']);
 await whole(page);
 answer=shelf({finished:[]});
 await page.reload();
 await expect(body(page)).toContainText('Games you finish from now on show here.');
 expect(await names(page)).toEqual([]);
 await whole(page);
});

test('A second game sent with Play next takes the second place in Medium',async({page})=>{
 let queue=[4];
 const answer=()=>({json:shelf({next:queue[0],queue})});
 const posts=await sized(page,'medium',{get:answer,post:sent=>{queue=[...queue,sent.row];return answer()}});
 await press(page,'Draw a game');
 await expect(drawn(page)).toHaveText('Celeste');
 await press(page,'Play next');
 await expect(body(page).locator('.dw-lead')).toHaveText(/^#2 ·/);
 await expect(drawn(page)).toHaveText('Celeste');
 await expect(body(page).getByRole('button',{name:'Play next'})).toHaveCount(0);
 await press(page,'My next game');
 await expect(drawn(page)).toHaveText('Hades');
 expect(posts).toEqual([{op:'next',version:'v1',row:3}]);
});

test('The tile, its window and the page say Quest Log, never My Games',async({page})=>{
 await serve(page);
 await home(page);
 await expect(tile(page)).toContainText('Quest Log');
 await title(page).click();
 await expect(dialog(page).getByRole('heading',{name:'Quest Log'})).toBeVisible();
 await expect(frame(page).locator('.brand')).toHaveText('Quest Log');
 expect(await frame(page).locator('html').evaluate(()=>document.title)).toBe('Quest Log');
 for(const text of [await page.locator('body').innerText(),await frame(page).locator('body').innerText()])expect(text).not.toContain('My Games');
});
