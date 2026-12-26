import {test,expect} from '@playwright/test';
import {fromGallery,openHome} from './dashboard-settings.js';
import {unfold} from './unfold.js';
import {contrasts} from './contrast.js';
/* global dashboardRoom */

// The My Games widget on the Dashboard, with /api/games answered by the test.
const game=(row,fields)=>({row,cover:'',title:'',progression:'',year:'',note:'',completion:'',difficulty:'',genre:'',lore:'',studio:'',platform:'',story:'',gameplay:'',ambiance:'',...fields});
const LONG='The Legend of Heroes: Trails of Cold Steel IV, The End of Saga';
const library=(extra={})=>({configured:true,version:'v1',file:'/tmp/GAMES.xlsx',next:null,rated:[],categories:[
  {id:'aventure',name:'Action and adventure',color:'#3f8cf3',first:false,rest:false,genres:['Adventure']},
  {id:'arcade',name:'Arcade and other',color:'#18a0ad',first:false,rest:true,genres:['Arcade']}],games:[
  game(2,{title:LONG,year:'2020',note:'8',completion:'2021',genre:'Adventure'}),
  game(3,{title:'Celeste',year:'2018',genre:'Adventure'}),
  game(4,{title:'Hades',year:'2020',genre:'Adventure'}),
  game(5,{title:'Tetris',year:'1989',progression:'NO STORY',genre:'Arcade'})],...extra});
const EIGHT=['weather','writer','loulou','briefing','planner','tasks','game','note'];

const tile=page=>page.locator('[data-widget=games]');
const body=page=>tile(page).locator('.dw-body');
const title=page=>tile(page).getByRole('button',{name:'Open My Games'});
const dialog=page=>page.locator('.games-dialog');
const frame=page=>page.frameLocator('.games-dialog iframe');
const width=page=>page.locator('.daily-hologram').evaluate(n=>Math.round(n.getBoundingClientRect().width));
const stored=page=>page.evaluate(()=>JSON.parse(localStorage.getItem('vi.dashboard.layout.v2')).find(r=>r.id==='games'));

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
 await fromGallery(page,'Remove','My Games');
 await expect.poll(()=>width(page)).toBe(810);
});

test('Restore defaults does not let the new widget shrink Vi',async({page})=>{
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
 await page.setViewportSize({width:1440,height:732});
 await seed(page,[medium('writer','left'),medium('planner','right'),medium('tasks','right')]);
 await serve(page);
 await openHome(page);
 expect(await page.evaluate(()=>Math.floor((dashboardRoom.height+12)/72))).toBe(6);
 await expect(tile(page)).toHaveAttribute('data-side','left');
 expect(await stored(page)).toMatchObject({side:'left',hidden:false});
});

test('A first visit in a low window does not add a column that would shrink Vi once enlarged',async({page})=>{
 await page.setViewportSize({width:1440,height:660});
 await seed(page,[medium('writer','left'),medium('loulou','left'),medium('planner','right'),medium('tasks','right')]);
 await serve(page);
 await openHome(page);
 // Both sides already need two columns here, with room left in the second one.
 expect(await page.evaluate(()=>Math.floor((dashboardRoom.height+12)/72))).toBe(5);
 expect(await stored(page)).toMatchObject({hidden:true});
});

test('With both sides full the new widget waits in Customize, and a saved choice is kept',async({page})=>{
 await page.setViewportSize({width:1440,height:732});
 await seed(page,[medium('writer','left'),medium('loulou','left'),medium('planner','right'),medium('tasks','right')]);
 await serve(page);
 await openHome(page);
 await expect(tile(page)).toBeHidden();
 expect(await stored(page)).toMatchObject({hidden:true});
 // Added by hand, it stays on screen: the rule only places it the first time.
 await fromGallery(page,'Add','My Games');
 await page.reload();
 await expect(tile(page)).toBeVisible();
});

test('The title opens the games page in the widget window; Escape in it gives the focus back',async({page})=>{
 await serve(page);
 await home(page);
 await title(page).click();
 await expect(dialog(page)).toBeVisible();
 await expect(dialog(page)).toHaveAccessibleName('My Games');
 await expect(dialog(page).locator('iframe')).toHaveAttribute('title','My Games');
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
 await expect(choice.locator('figure')).toHaveCount(1);
 await expect(choice.locator('figure')).toContainText('Example');
 await expect(choice.locator('.dw-body')).toContainText('Next ·');
});

async function gamesCard(page){
 await page.goto('/');
 await page.locator('#vi-settings').click();
 await unfold(page);
 await page.getByRole('tab',{name:'Workplace and data'}).click();
 return page.locator('.games-card');
}

test('The Games card saves the paths, then the IGDB keys when both are given',async({page})=>{
 const posts=await serve(page,{post:()=>({json:library()})}),keys=[];
 await page.route('**/api/credentials/igdb',route=>{keys.push([route.request().method(),route.request().postDataJSON()]);return route.fulfill({json:{saved:true}})});
 const card=await gamesCard(page),save=card.getByRole('button',{name:'Save games settings'});
 await card.getByLabel('Excel file').fill('/tmp/GAMES.xlsx');
 await card.getByLabel('Games folder').fill('/tmp/games');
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
 await expect(card.getByLabel('Games folder')).toHaveValue('/media/x/games');
 await card.getByRole('button',{name:'Save games settings'}).click();
 await expect(card.getByRole('status')).toHaveText('Choose an existing .xlsx file, with its full path.');
 expect((await contrasts(page,'.games-card label,.games-card p')).filter(x=>x.ratio<4.5)).toEqual([]);
});
