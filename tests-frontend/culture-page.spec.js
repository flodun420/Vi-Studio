import {test,expect} from '@playwright/test';
import {contrasts} from './contrast.js';
import {AWKWARD,COVER,LOCKED,PIXEL,STALE,card,choices,idOf,library,openCulture as open,refuse,sent,sentWork,work,works} from './culture-data.js';
/* global Buffer */

// The Culture Corn page on its own, with /api/culture answered by the test (see culture-data.js).
let errors;
test.beforeEach(({page})=>{errors=[];page.on('pageerror',e=>errors.push(e.message))});
test.afterEach(async({page})=>{expect(errors).toEqual([]);await page.unrouteAll({behavior:'ignoreErrors'})});

const dialog=page=>page.locator('#dlg');
const shown=page=>page.locator('#out [data-id]').evaluateAll(all=>all.map(n=>Number(n.dataset.id)).sort((a,b)=>a-b));
const kind=(page,name)=>page.getByRole('group',{name:'Type'}).getByRole('button',{name});
const heads=page=>page.locator('#out h2').allTextContents();

test.describe('Collection',()=>{
 test('Only this page and Quest Log may be framed, and only by Vi Studio',async({request})=>{
  const page=await request.get('/culture.html');
  expect(page.headers()['x-frame-options']).toBe('SAMEORIGIN');
  expect(page.headers()['content-type']).toContain('text/html');
  expect((await request.get('/')).headers()['x-frame-options']).toBe('DENY');
  expect((await request.get('/culture.css')).headers()['content-type']).toContain('text/css');
  for(const file of ['culture.js','culture-card.js'])expect((await request.get('/'+file)).headers()['content-type'],file).toContain('text/javascript');
 });

 test('The made-up choices are those of the server',async({page})=>{
  await page.goto('/');
  const reply=await page.request.get('/api/culture');
  expect((await reply.json()).choices).toEqual(choices);
 });

 test('A heart on the card is saved, shows on cover, spine and block, and filters the collection',async({page})=>{
  let all=works();
  const posts=await open(page,{get:()=>({json:library({works:all})}),post:body=>{
   all=all.map(w=>w.id===body.id?{...w,...body.work,rev:w.rev+1}:w);return {json:{...library({works:all}),id:body.id}};
  }});
  const heart=dialog(page).getByRole('button',{name:'Favorite',exact:true});
  await page.locator('#out').getByRole('button',{name:'Heat, Film, 1995'}).click();
  await expect(heart).toHaveAttribute('aria-pressed','false');
  await heart.click();
  await expect(heart).toHaveAttribute('aria-pressed','true');
  await dialog(page).getByRole('button',{name:'Save',exact:true}).click();
  await expect(page.locator('#toast')).toHaveText('“Heat” saved');
  expect(posts[0].work.favorite).toBe(true);
  await dialog(page).getByRole('button',{name:'Close'}).click();

  const liked=page.locator('#out').getByRole('button',{name:'Heat, Film, 1995, favorite'});
  await expect(liked.locator('.heart')).toBeVisible();
  await liked.click();
  await expect(heart).toHaveAttribute('aria-pressed','true');
  await dialog(page).getByRole('button',{name:'Close'}).click();

  const only=page.getByRole('button',{name:'Favorites'});
  await expect(only).toHaveAttribute('aria-pressed','false');
  await only.click();
  await expect(only).toHaveAttribute('aria-pressed','true');
  expect(await shown(page)).toEqual([3]);
  await expect(page.locator('#count')).toHaveText('1 of 11 works');
  await page.getByRole('button',{name:'Shelf'}).click();
  await expect(liked.locator('.heart')).toBeVisible();
  await page.getByRole('button',{name:'Show all'}).click();
  await expect(only).toHaveAttribute('aria-pressed','false');
  expect((await shown(page)).length).toBe(11);
 });

 test('The type filter changes the list and stays after a reload',async({page})=>{
  await open(page);
  await expect(page.locator('#count')).toHaveText('11 works');
  await expect(kind(page,'All')).toHaveAttribute('aria-pressed','true');
  for(const [name,ids] of [['Films',[1,2,3,4]],['Series',[5,6,7]],['Books',[8,9]],['Comics',[10,11]]]){
   await kind(page,name).click();
   expect(await shown(page),name).toEqual(ids);
  }
  await page.reload();
  await expect(kind(page,'Comics')).toHaveAttribute('aria-pressed','true');
  expect(await shown(page)).toEqual([10,11]);
  expect(await page.evaluate(()=>JSON.parse(window.localStorage.getItem('vi.culture.pref')).kind)).toBe('comic');
 });

 test('Search finds a title, a person and a genre, ignoring accents',async({page})=>{
  await open(page);
  const search=page.getByRole('searchbox');
  for(const [text,ids] of [['dune',[1,8]],['ZOE krav',[4]],['otomo',[10]],['fantasy',[9,11]],['office gervais',[6]],['1965',[8]]]){
   await search.fill(text);
   expect(await shown(page),text).toEqual(ids);
  }
  await expect(page.locator('#count')).toHaveText('1 of 11 works');
  await page.getByRole('button',{name:'Show all'}).click();
  await expect(search).toHaveValue('');
  await expect(page.locator('#count')).toHaveText('11 works');
 });

 test('Status, genre and ownership filter the list',async({page})=>{
  await open(page);
  const pick=async(name,label,ids)=>{await page.getByRole('combobox',{name}).selectOption({label});expect(await shown(page),label).toEqual(ids)};
  await pick('Status','To discover',[2,6,8]);
  await pick('Status','In progress',[3,7,9,11]);
  await pick('Status','Finished',[1,5,10]);
  await pick('Status','Dropped',[4]);
  await pick('Status','Any status',[1,2,3,4,5,6,7,8,9,10,11]);
  await pick('Genre','Crime',[3,4]);
  await pick('Genre','All genres',[1,2,3,4,5,6,7,8,9,10,11]);
  // Severance has no format, but its first season is ticked.
  await pick('Owned','Owned',[1,4,7,8,11]);
  await pick('Owned','Not owned',[2,3,5,6,9,10]);
  await pick('Owned','DVD',[4]);
  await pick('Owned','Any',[1,2,3,4,5,6,7,8,9,10,11]);
  await kind(page,'Books').click();
  expect(await page.getByRole('combobox',{name:'Owned'}).locator('option').allTextContents()).toEqual(['Any','Owned','Not owned',...choices.formats.book]);
  expect(await page.getByRole('combobox',{name:'Genre'}).locator('option').allTextContents()).toEqual(['All genres','Fantasy','Science fiction']);
 });

 test('A filter that does not exist for the new type is let go',async({page})=>{
  await open(page);
  await page.getByRole('combobox',{name:'Genre'}).selectOption('Crime');
  await page.getByRole('combobox',{name:'Owned'}).selectOption({label:'DVD'});
  await kind(page,'Books').click();
  expect(await shown(page)).toEqual([8,9]);
  await expect(page.getByRole('combobox',{name:'Genre'})).toHaveValue('');
  await expect(page.getByRole('combobox',{name:'Owned'})).toHaveValue('');
 });

 test('Works are grouped in six ways',async({page})=>{
  await open(page);
  const group=async(label,names)=>{await page.getByRole('combobox',{name:'Grouping'}).selectOption({label});await expect.poll(()=>heads(page),label).toEqual(names)};
  await group('Group by type',['Films','Series','Books','Comics']);
  await group('Group by genre',['Comedy','Crime','Drama','Fantasy','Science fiction']);
  await group('Group by rating',['10','9','8','4.5','No rating']);
  await group('Group by release year',['2022','2021','2020','2012','2005','2001','1999','1995','1982','1965']);
  // Akira is finished without a date: never put in this year, nor among the unfinished.
  await group('Group by year finished',['2021','2012','Finished, no date','Not finished']);
  await group('Group A to Z',['A','D','H','P','S','T']);
  await page.reload();
  await expect.poll(()=>heads(page)).toEqual(['A','D','H','P','S','T']);
 });

 test('Covers, shelf and list show the same works, and the choice is kept',async({page})=>{
  await open(page);
  await expect(page.locator('#out .card')).toHaveCount(11);
  await page.getByRole('button',{name:'Shelf'}).click();
  await expect(page.locator('#out .spine')).toHaveCount(11);
  await page.getByRole('button',{name:'List'}).click();
  await expect(page.locator('#out tbody tr')).toHaveCount(11);
  await expect(page.locator(`#out tr[data-id="${idOf(7)}"]`)).toContainText('S2 E4');
  await page.reload();
  await expect(page.locator('#out tbody tr')).toHaveCount(11);
  await page.getByRole('button',{name:'Rating',exact:true}).click();
  await expect(page.locator('#out tbody tr').first()).toContainText('Akira');
  await expect(page.getByRole('columnheader',{name:'Rating'})).toHaveAttribute('aria-sort','descending');
 });

 test('Works with the same title are told apart in every display',async({page})=>{
  await open(page);
  await page.getByRole('searchbox').fill('the office');
  for(const mode of ['Covers','Shelf','List']){
   await page.getByRole('button',{name:mode}).click();
   for(const year of ['2001','2005'])await expect(page.locator('#out').getByText(year).first(),mode).toBeVisible();
  }
  await page.getByRole('button',{name:'Covers'}).click();
  await expect(page.locator('#out').getByRole('button',{name:'The Office, Series, 2001'})).toBeVisible();
  await page.getByRole('searchbox').fill('dune');
  await expect(page.locator('#out').getByRole('button',{name:'Dune, Film, 2021'})).toBeVisible();
  await expect(page.locator('#out').getByRole('button',{name:'Dune, Book, 1965'})).toBeVisible();
 });

 test('Markup in what was typed is shown as text',async({page})=>{
  const evil='<img src=x onerror="globalThis.hacked=1">"\'><script>globalThis.hacked=1</script>';
  const bad=works().map(w=>w.id===idOf(8)?{...w,title:evil,genres:[evil],recommended_by:evil,progress:evil,fields:{...w.fields,author:evil}}:w);
  await open(page,{get:()=>({json:library({works:bad})})});
  for(const mode of ['Covers','Shelf','List']){
   await page.getByRole('button',{name:mode}).click();
   await expect(page.locator('#out').getByText(AWKWARD).first(),mode).toBeVisible();
   await expect(page.locator('#out').getByText(evil).first(),mode).toBeVisible();
   await expect(page.locator('#out b b, #out [src=x], #out script'),mode).toHaveCount(0);
  }
  await page.getByRole('button',{name:'Covers'}).click();
  await page.getByRole('combobox',{name:'Grouping'}).selectOption({label:'Group by genre'});
  await expect(page.locator('#out h2',{hasText:'onerror'})).toBeVisible();
  await page.locator(`#out [data-id="${idOf(8)}"]`).hover();
  expect(await page.evaluate(()=>globalThis.hacked)).toBe(undefined);
 });

 test('A picture that is missing leaves the drawn cover',async({page})=>{
  await open(page);
  await expect(page.locator(`#out [data-id="${idOf(1)}"] img`)).toHaveAttribute('src',/^\/api\/culture\/cover\//);
  await expect(page.locator(`#out [data-id="${idOf(2)}"] img`)).toHaveCount(0);
  await page.route('**/api/culture/cover/**',route=>route.fulfill({status:404,json:{}}));
  await page.reload();
  await expect(page.locator('#out .card')).toHaveCount(11);
  await expect(page.locator('#out .box img')).toHaveCount(0);
  await expect(page.locator(`#out [data-id="${idOf(1)}"] .bt`)).toContainText('Dune');
 });

 test('A locked vault says so, and Retry loads the page',async({page})=>{
  let locked=true;
  await open(page,{get:()=>locked?LOCKED:{json:library()}});
  await expect(page.getByText('Unlock your Vi Studio vault first.')).toBeVisible();
  await expect(page.getByRole('button',{name:'Add',exact:true})).toBeHidden();
  locked=false;await page.getByRole('button',{name:'Retry'}).click();
  await expect(page.locator('#out .card')).toHaveCount(11);
 });

 test('An empty collection invites to add a first work',async({page})=>{
  await open(page,{get:()=>({json:library({works:[]})})});
  await expect(page.getByText('Your collection is empty.')).toBeVisible();
  await expect(page.getByRole('button',{name:'Add your first work'})).toBeVisible();
  await expect(page.getByRole('searchbox')).toBeHidden();
 });

 test('No result says so, and Show all brings everything back',async({page})=>{
  await open(page,{get:()=>({json:library({works:works().filter(w=>w.kind!=='comic')})})});
  await page.getByRole('searchbox').fill('nothing like this');
  await expect(page.getByText('No work matches.')).toBeVisible();
  await page.locator('#out').getByRole('button',{name:'Show all'}).click();
  await expect(page.locator('#out .card')).toHaveCount(9);
  await kind(page,'Comics').click();
  await expect(page.getByText('No work matches.')).toBeVisible();
  await page.locator('#out').getByRole('button',{name:'Show all'}).click();
  await expect(page.locator('#out .card')).toHaveCount(9);
 });

 test('Arrows go through the works, and Escape asks the window to close',async({page})=>{
  await open(page);
  await page.locator('#out .card').first().focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#out .card').nth(1)).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('#out .card').first()).toBeFocused();
  await page.keyboard.press('/');
  await expect(page.getByRole('searchbox')).toBeFocused();
  await page.keyboard.type('dune');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('searchbox')).toHaveValue('');
  expect(await sent(page)).toEqual([]);
  await page.keyboard.press('Escape');
  await expect.poll(()=>sent(page)).toEqual(['culture:close']);
 });
});

const inCollection=(page,n)=>page.locator(`#out [data-id="${idOf(n)}"]`);
const openCard=async(page,n)=>{await inCollection(page,n).click();await expect(dialog(page)).toBeVisible()};
const button=(page,name)=>dialog(page).getByRole('button',{name,exact:true});
const field=(page,name)=>dialog(page).getByLabel(name,{exact:true});
// Answers a save as the server does: the work sent, one rev later.
const saving=(change=w=>w)=>{
 let all=works();
 return {get:()=>({json:library({works:all})}),post:body=>{
  if(body.op==='delete')all=all.filter(w=>w.id!==body.id);
  if(body.op==='save')all=all.map(w=>w.id===body.id?change({...w,...body.work,rev:w.rev+1}):w);
  return {json:{...library({works:all}),id:body.id}};
 }};
};

test.describe('Card',()=>{
 const COMMON=['Title','Rating out of 10','Year','Genres','Summary','Started','Finished','Times','Recommended by','Review'];
 const OWN={
  1:['Director','Cast','Runtime (minutes)','Saga','Seen'],
  7:['Creator','Network','Episode length (minutes)','Airing','Season reached','Episode reached'],
  9:['Author','Publisher','Pages','Page reached','Cycle','Number in the cycle'],
  10:['Type','Writer','Artist','Publisher','Counted in','Total','Number reached','Airing']};
 for(const [n,mine] of Object.entries(OWN))test(`A ${works()[n-1].kind} has its own fields, each with a visible label`,async({page})=>{
  await open(page);await openCard(page,n);
  for(const name of [...COMMON,...mine])await expect(field(page,name),name).toBeVisible();
  for(const name of [...COMMON,...mine])await expect(dialog(page).locator('label').getByText(name,{exact:true}).first(),name).toBeVisible();
  const others=Object.values(OWN).flat().filter(name=>!mine.includes(name));
  for(const name of others)await expect(field(page,name),name).toHaveCount(0);
  await expect(dialog(page).getByRole('group',{name:'Owned'}).getByRole('button')).toHaveText(choices.formats[works()[n-1].kind]);
  await expect(dialog(page).getByRole('link',{name:/^From /})).toHaveAttribute('href',works()[n-1].link);
 });

 test('Save sends the card with its id, its rev and exactly the fields of a work',async({page})=>{
  const posts=await open(page,saving());
  await openCard(page,7);
  await expect(button(page,'Save')).toHaveCount(0);
  await field(page,'Review').fill('Better the second time.');
  await field(page,'Season reached').fill('2');await field(page,'Episode reached').fill('5');
  await field(page,'Episode length (minutes)').fill('');
  await field(page,'Rating out of 10').fill('9.5');
  await field(page,'Genres').fill('Thriller');await page.keyboard.press('Enter');
  await dialog(page).getByRole('button',{name:'Remove Mystery'}).click();
  await button(page,'Save').click();
  await expect(page.locator('#toast')).toHaveText('“Severance” saved');
  const before=sentWork(works()[6]);
  expect(posts).toEqual([{op:'save',id:idOf(7),rev:1,work:{...before,review:'Better the second time.',rating:9.5,genres:['Drama','Thriller'],fields:{...before.fields,runtime:null,episode:5}}}]);
  expect(await sent(page)).toEqual(['culture:changed']);
  await expect(dialog(page)).toBeVisible();
  await expect(button(page,'Save')).toHaveCount(0);
 });

 test('Several owned formats can be chosen and taken back; none means not owned',async({page})=>{
  const posts=await open(page,saving());
  await openCard(page,3);
  await expect(dialog(page).getByText('Not owned')).toBeVisible();
  await button(page,'VHS').click();await button(page,'DVD').click();
  await expect(button(page,'DVD')).toHaveAttribute('aria-pressed','true');
  await expect(button(page,'DVD')).toBeFocused();
  await expect(dialog(page).getByText('Not owned')).toHaveCount(0);
  await button(page,'Save').click();
  await expect.poll(()=>posts.length).toBe(1);
  expect(posts[0].work.owned).toEqual(['DVD','VHS']);
  await button(page,'DVD').click();await button(page,'VHS').click();
  await expect(dialog(page).getByText('Not owned')).toBeVisible();
  await button(page,'Save').click();
  await expect.poll(()=>posts.length).toBe(2);
  expect(posts[1]).toMatchObject({rev:2,work:{owned:[]}});
 });

 test('Finished proposes today, and the date is sent as shown',async({page})=>{
  const posts=await open(page,saving());
  await openCard(page,3);
  await button(page,'Finished').click();
  await expect(field(page,'Finished')).toHaveValue('2026-12-26');
  // Changing one's mind takes the proposal back.
  await button(page,'In progress').click();
  await expect(field(page,'Finished')).toHaveValue('');
  await button(page,'Finished').click();
  await field(page,'Finished').fill('2012');
  await button(page,'Save').click();
  await expect.poll(()=>posts.length).toBe(1);
  expect(posts[0].work).toMatchObject({status:'done',finished:'2012',started:'2026-12-25'});
  await field(page,'Finished').fill('');
  await button(page,'Save').click();
  await expect.poll(()=>posts.length).toBe(2);
  expect(posts[1].work).toMatchObject({status:'done',finished:''});
  await dialog(page).getByRole('button',{name:'Close'}).click();
  await openCard(page,8);
  await button(page,'In progress').click();
  await expect(field(page,'Started')).toHaveValue('2026-12-26');
 });

 test('A selection survives the redraw after a save',async({page})=>{
  let release;
  const held=()=>new Promise(resolve=>{release=resolve});
  const server=saving();
  await open(page,{get:server.get,post:async body=>{await held();return server.post(body)}});
  await openCard(page,3);
  await button(page,'Finished').click();
  // A different year each time: an unchanged card has no Save button.
  for(const [year,select,left] of [['2012',el=>el.select(),''],['2013',el=>el.setSelectionRange(2,4),'20']]){
   await field(page,'Finished').fill(year);
   await button(page,'Save').click();
   await field(page,'Finished').focus();
   await field(page,'Finished').evaluate(select);
   release();
   await expect(dialog(page)).toContainText('Everything is saved');
   await page.keyboard.press('Delete');
   await expect(field(page,'Finished')).toHaveValue(left);
   release=null;
  }
 });

 test('+1 sends a step, and what was being typed stays',async({page})=>{
  const posts=await open(page,{post:body=>({json:{...library({works:works().map(w=>w.id===body.id?{...w,rev:2,fields:{...w.fields,episode:5},progress:'S2 E5'}:w)}),id:body.id}})});
  await openCard(page,7);
  await field(page,'Review').fill('Half a thought');
  await button(page,'+1 episode').click();
  await expect(field(page,'Episode reached')).toHaveValue('5');
  await expect(field(page,'Review')).toHaveValue('Half a thought');
  await expect(button(page,'+1 episode')).toBeFocused();
  expect(posts).toEqual([{op:'step',id:idOf(7)}]);
  await button(page,'Save').click();
  await expect.poll(()=>posts.length).toBe(2);
  expect(posts[1]).toMatchObject({op:'save',rev:2,work:{review:'Half a thought',fields:{episode:5}}});
 });

 test('A +1 that comes on top of a change made elsewhere never mixes the two cards',async({page})=>{
  const elsewhere=works().map(w=>w.id===idOf(7)?{...w,rev:5,rating:2,fields:{...w.fields,episode:9}}:w);
  await open(page,{post:()=>({json:{...library({works:elsewhere}),id:idOf(7)}})});
  await openCard(page,7);
  await field(page,'Rating out of 10').fill('10');
  await button(page,'+1 episode').click();
  await expect(dialog(page).getByRole('alert')).toContainText('This card changed since it was opened.');
  await expect(field(page,'Rating out of 10')).toHaveValue('10');
  await button(page,'Reload').click();
  await expect(field(page,'Rating out of 10')).toHaveValue('9');
 });

 test('Update from its site adds a season and keeps what was typed; a hand-written card has none',async({page})=>{
  const posts=await open(page,{post:body=>({json:{...library({works:works().map(w=>w.id===body.id?{...w,rev:2,parts:[{...w.parts[0]},{...w.parts[1],episodes:12},{number:3,title:'',episodes:8,rating:null,owned:false}]}:w)}),id:body.id}})});
  await openCard(page,7);
  await field(page,'Rating of season 2').selectOption('7.5');
  await button(page,'Update from TVmaze').click();
  await expect(field(page,'Episodes of season 3')).toHaveValue('8');
  await expect(field(page,'Episodes of season 2')).toHaveValue('12');
  await expect(field(page,'Rating of season 2')).toHaveValue('7.5');
  expect(posts).toEqual([{op:'refresh',id:idOf(7)}]);
  await button(page,'Undo').click();
  await expect(field(page,'Rating of season 2')).toHaveValue('');
  await expect(field(page,'Episodes of season 3')).toHaveValue('8');
  await dialog(page).getByRole('button',{name:'Close'}).click();
  for(const n of [6,1]){      // written by hand, and a film
   await openCard(page,n);
   await expect(dialog(page).getByRole('button',{name:/^Update from/})).toHaveCount(0);
   await dialog(page).getByRole('button',{name:'Close'}).click();
  }
 });

 test('Seasons and volumes can be added, rated, ticked and removed',async({page})=>{
  const posts=await open(page,saving());
  await openCard(page,7);
  await button(page,'Add a season').click();
  await expect(field(page,'Title of season 3')).toBeFocused();
  await field(page,'Title of season 3').fill('The last one');
  await field(page,'Episodes of season 3').fill('6');
  await field(page,'Rating of season 3').selectOption('8.5');
  await field(page,'Season 3 owned').check();
  await field(page,'Season 1 owned').uncheck();
  await button(page,'Remove season 2').click();
  await button(page,'Save').click();
  await expect.poll(()=>posts.length).toBe(1);
  expect(posts[0].work.parts).toEqual([{number:1,title:'',episodes:9,rating:9,owned:false},{number:3,title:'The last one',episodes:6,rating:8.5,owned:true}]);
  await dialog(page).getByRole('button',{name:'Close'}).click();
  await openCard(page,10);
  await button(page,'Add a volume').click();
  await field(page,'Volume 1 owned').check();
  await expect(dialog(page).getByLabel(/^Episodes of/)).toHaveCount(0);
  await button(page,'Save').click();
  await expect.poll(()=>posts.length).toBe(2);
  expect(posts[1].work.parts).toEqual([{number:1,title:'',episodes:null,rating:null,owned:true}]);
 });

 test('Delete asks first',async({page})=>{
  const posts=await open(page,saving());
  await openCard(page,4);
  await button(page,'Delete…').click();
  await expect(dialog(page)).toContainText('Delete “The Batman” from your collection?');
  await button(page,'Keep').click();
  expect(posts).toEqual([]);
  await button(page,'Delete…').click();
  await button(page,'Delete').click();
  await expect(dialog(page)).toBeHidden();
  expect(posts).toEqual([{op:'delete',id:idOf(4),rev:1}]);
  await expect(inCollection(page,4)).toHaveCount(0);
  await expect(page.locator('#toast')).toHaveText('“The Batman” deleted');
 });

 test('Leaving with changes asks first, however often Escape is pressed',async({page})=>{
  const posts=await open(page,saving());
  await openCard(page,3);
  await field(page,'Review').fill('Not saved yet');
  for(let i=0;i<4;i++)await page.keyboard.press('Escape');
  await expect(dialog(page)).toBeVisible();
  await expect(dialog(page)).toContainText('Your changes are not saved.');
  await expect(field(page,'Review')).toHaveValue('Not saved yet');
  expect(await sent(page)).toEqual([]);
  await button(page,'Keep editing').click();
  await expect(field(page,'Review')).toHaveValue('Not saved yet');
  // Another card, or another address, asks too.
  await dialog(page).getByRole('button',{name:'Next work'}).click();
  await expect(dialog(page)).toContainText('Your changes are not saved.');
  await button(page,'Keep editing').click();
  await page.evaluate(id=>{window.location.hash='work/'+id},idOf(1));
  await expect(dialog(page)).toContainText('Your changes are not saved.');
  await expect(field(page,'Title')).toHaveValue('Heat');
  await button(page,'Discard').click();
  await expect(field(page,'Title')).toHaveValue('Dune');
  await field(page,'Review').fill('Sand');
  await dialog(page).getByRole('button',{name:'Close'}).click();
  await button(page,'Save').click();
  await expect(dialog(page)).toBeHidden();
  expect(posts.map(p=>[p.op,p.id,p.work.review])).toEqual([['save',idOf(1),'Sand']]);
 });

 test('Escape closes the card, then asks the window to close; the focus comes back to the work',async({page})=>{
  await open(page);
  await openCard(page,3);
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toBeHidden();
  await expect(inCollection(page,3)).toBeFocused();
  expect(await sent(page)).toEqual([]);
  await page.keyboard.press('Escape');
  await expect.poll(()=>sent(page)).toEqual(['culture:close']);
 });

 test('A card changed elsewhere stays open with everything typed, until Reload',async({page})=>{
  let elsewhere=false;
  const posts=await open(page,{get:()=>({json:library({works:works().map(w=>elsewhere&&w.id===idOf(7)?{...w,rev:2,fields:{...w.fields,episode:5}}:w)})}),post:()=>STALE});
  await openCard(page,7);
  elsewhere=true;
  await button(page,'Favorite').click();
  await field(page,'Review').fill('Long and precious');
  await button(page,'Save').click();
  await expect(dialog(page).getByRole('alert')).toContainText('This card changed since it was opened. Reload it and try again.');
  await expect(field(page,'Review')).toHaveValue('Long and precious');
  await expect(button(page,'Favorite')).toHaveAttribute('aria-pressed','true');
  await expect(dialog(page).getByRole('button',{name:'Open Settings'})).toHaveCount(0);
  await field(page,'Review').press('End');await page.keyboard.type('!');
  await button(page,'Reload').click();
  await expect(field(page,'Review')).toHaveValue('Slow, then not.');
  await expect(field(page,'Episode reached')).toHaveValue('5');
  expect(posts.length).toBe(1);
  expect(await sent(page)).toEqual([]);
 });

 test('A work deleted elsewhere closes its card on Reload only',async({page})=>{
  let gone=false;
  await open(page,{get:()=>({json:library({works:works().filter(w=>!gone||w.id!==idOf(3))})}),post:()=>refuse(404,'This work no longer exists.')});
  await openCard(page,3);gone=true;
  await field(page,'Review').fill('Kept a moment');
  await button(page,'Save').click();
  await expect(dialog(page).getByRole('alert')).toContainText('This work no longer exists.');
  await expect(field(page,'Review')).toHaveValue('Kept a moment');
  await button(page,'Reload').click();
  await expect(dialog(page)).toBeHidden();
  await expect(page.locator('#toast')).toHaveText('This work is no longer in your collection.');
  await expect(inCollection(page,3)).toHaveCount(0);
 });

 test('A refused or failed save says why and keeps the card',async({page})=>{
  let answer=LOCKED;
  const posts=await open(page,{post:()=>answer});
  await openCard(page,3);
  await field(page,'Year').fill('19x5');
  await button(page,'Save').click();
  await expect(dialog(page).getByRole('alert')).toHaveText('Unlock your Vi Studio vault first.');
  answer=refuse(400,'Year must be a whole number from 1,000 to 2,100.');
  await button(page,'Save').click();
  await expect(dialog(page).getByRole('alert')).toHaveText('Year must be a whole number from 1,000 to 2,100.');
  await expect(field(page,'Year')).toHaveValue('19x5');
  expect(posts[1].work.year).toBe('19x5');
  await page.route('**/api/culture',route=>route.abort());
  await button(page,'Save').click();
  await expect(dialog(page).getByRole('alert')).toContainText('Vi Studio is not responding.');
  await field(page,'Title').fill(' ');
  await button(page,'Save').click();
  await expect(dialog(page).getByRole('alert')).toHaveText('Give this work a title.');
 });

 test('What is typed while a save is on its way is not lost',async({page})=>{
  let release;const wait=new Promise(done=>{release=done});
  const mock=saving();
  const posts=await open(page,{get:mock.get,post:async body=>{if(posts.length===1)await wait;return mock.post(body)}});
  await openCard(page,3);
  await field(page,'Review').fill('One');
  await button(page,'Save').click();
  await field(page,'Review').fill('One two');
  release();
  await expect(page.locator('#toast')).toHaveText('“Heat” saved');
  await expect(field(page,'Review')).toHaveValue('One two');
  await button(page,'Save').click();
  await expect.poll(()=>posts.length).toBe(2);
  expect(posts[1]).toMatchObject({rev:2,work:{review:'One two'}});
 });

 test('Reloading the page asks only when something typed would be lost',async({page})=>{
  await open(page);
  let asked=0;page.on('dialog',d=>{asked++;return d.type()==='beforeunload'?d.accept():d.dismiss()});
  await openCard(page,3);
  await page.reload();
  expect(asked).toBe(0);
  await openCard(page,3);
  await field(page,'Review').pressSequentially('x');
  await page.reload();
  expect(asked).toBe(1);
 });

 test('Previous and Next follow the list on screen',async({page})=>{
  await open(page);
  await kind(page,'Series').click();
  await page.getByRole('combobox',{name:'Grouping'}).selectOption({label:'Group by release year'});
  await expect.poll(()=>heads(page)).toEqual(['2022','2005','2001']);
  await openCard(page,5);
  await dialog(page).getByRole('button',{name:'Next work'}).click();
  await expect(field(page,'Year')).toHaveValue('2001');
  await dialog(page).getByRole('button',{name:'Next work'}).click();
  await expect(field(page,'Year')).toHaveValue('2022');
  await dialog(page).getByRole('button',{name:'Previous work'}).click();
  await expect(field(page,'Year')).toHaveValue('2001');
  await page.keyboard.press('Escape');
  await expect(inCollection(page,6)).toBeFocused();
 });

 test('An address opens its card, then becomes the collection',async({page})=>{
  await open(page,{hash:'#work/'+idOf(2)});
  await expect(field(page,'Title')).toHaveValue(AWKWARD);
  expect(await page.evaluate(()=>window.location.hash)).toBe('#collection');
  await dialog(page).getByRole('button',{name:'Close'}).click();
  await page.evaluate(()=>{window.location.hash='work/nothing'});
  await expect(page.locator('#toast')).toHaveText('This work is no longer in your collection.');
  await expect(dialog(page)).toBeHidden();
 });

 test('Markup typed or looked up is text in the card, and a link is only ever https',async({page})=>{
  const evil='"><img src=x onerror="globalThis.hacked=1">',js='javascript:globalThis.hacked=1';
  const bad=works().map(w=>w.id===idOf(7)?{...w,title:evil,genres:[evil],summary:'</textarea>'+evil,review:'</textarea>'+evil,recommended_by:evil,source:evil,link:js,step:evil,fields:{...w.fields,creator:evil,network:evil},parts:[{...w.parts[0],title:evil}]}:w);
  await open(page,{get:()=>({json:library({works:bad})})});
  await openCard(page,7);
  await expect(field(page,'Title')).toHaveValue(evil);
  await expect(field(page,'Summary')).toHaveValue('</textarea>'+evil);
  await expect(field(page,'Creator')).toHaveValue(evil);
  await expect(field(page,'Title of season 1')).toHaveValue(evil);
  await expect(dialog(page).locator('[src=x], a[href^="javascript"]')).toHaveCount(0);
  await button(page,'Delete…').click();
  await expect(dialog(page).locator('[src=x]')).toHaveCount(0);
  expect(await page.evaluate(()=>globalThis.hacked)).toBe(undefined);
 });
});

const finder=page=>page.locator('#find');
const result=(page,n)=>finder(page).locator('[data-found]').nth(n);
const item=(source,source_id,title,year,by='',more={})=>({source,source_id,title,year,by,detail:'',picture:`https://static.tvmaze.com/${source_id}.jpg`,image:`https://static.tvmaze.com/${source_id}-large.jpg`,score:.9,...more});
const OFFICES=[item('TVmaze','526','The Office',2005,'',{detail:'NBC'}),item('TVmaze','2182','The Office',2001,'',{detail:'BBC Two'})];
const startAdding=async(page,type,text)=>{
 await page.getByRole('button',{name:'Add',exact:true}).click();
 await finder(page).getByRole('button',{name:type,exact:true}).click();
 if(text){await finder(page).getByLabel('Title').fill(text);await finder(page).getByRole('button',{name:'Search'}).click()}
};
// Answers a search with items, a choice with a filled card, and an add as the server does.
const adding=(items,details={})=>{
 let all=works();
 return {get:()=>({json:library({works:all})}),post:body=>{
  if(body.op==='search')return {json:{items}};
  if(body.op==='details'){const found=items.find(i=>i.source_id===body.source_id);return {json:{work:card(body.kind,found.title,{year:found.year,cover:COVER,source:found.source,source_id:found.source_id,link:'https://www.tvmaze.com/shows/'+found.source_id,...details.work}),warning:details.warning||''}}}
  if(body.op==='picture')return {json:{cover:'aaaaaaaaaaaaaaaaaaaa.jpg'}};
  if(body.op==='add')all=[...all,{...work(99,body.work.kind,body.work.title),...body.work}];
  return {json:{...library({works:all}),id:idOf(99)}};
 }};
};

test.describe('Adding',()=>{
 test('Add asks for the type first, then offers the current or the last one',async({page})=>{
  const posts=await open(page,adding(OFFICES));
  await page.getByRole('button',{name:'Add',exact:true}).click();
  await expect(finder(page).getByRole('button',{name:'Film',exact:true})).toBeFocused();
  await expect(finder(page).getByLabel('Title')).toHaveCount(0);
  await finder(page).getByRole('button',{name:'Book',exact:true}).click();
  await expect(finder(page).getByLabel('Title')).toBeFocused();
  await finder(page).getByRole('button',{name:'Write it myself'}).click();
  await field(page,'Title').fill('My own story');
  await button(page,'Save').click();
  await expect(page.locator('#toast')).toHaveText('“My own story” added');
  await expect(dialog(page)).toBeHidden();await expect(finder(page)).toBeHidden();
  await expect(inCollection(page,99)).toBeFocused();
  expect(posts).toEqual([{op:'add',work:card('book','My own story')}]);
  expect(await sent(page)).toEqual(['culture:changed']);
  await page.reload();
  await page.getByRole('button',{name:'Add',exact:true}).click();
  await expect(finder(page).getByRole('button',{name:'Book',exact:true})).toHaveAttribute('aria-pressed','true');
  await finder(page).getByRole('button',{name:'Close'}).click();
  await kind(page,'Comics').click();
  await page.getByRole('button',{name:'Add',exact:true}).click();
  await expect(finder(page).getByRole('button',{name:'Comic',exact:true})).toHaveAttribute('aria-pressed','true');
 });

 test('The first work can be added from an empty collection and from an address',async({page})=>{
  await open(page,{get:()=>({json:library({works:[]})})});
  await page.getByRole('button',{name:'Add your first work'}).click();
  await expect(finder(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(finder(page)).toBeHidden();
  expect(await sent(page)).toEqual([]);
  await page.evaluate(()=>{window.location.hash='add'});
  await expect(finder(page)).toBeVisible();
  expect(await page.evaluate(()=>window.location.hash)).toBe('#collection');
 });

 test('A search sends the type, the title and the year read from what was typed',async({page})=>{
  const posts=await open(page,adding([]));
  await startAdding(page,'Film');
  for(const [text,query,year] of [['Dune 2021','Dune',2021],['Dune (2021)','Dune',2021],['1984','1984',null],['2001: A Space Odyssey','2001: A Space Odyssey',null],
   ['Blade Runner 2049','Blade Runner 2049',null],['Room 1408','Room 1408',null],['  Heat  ','Heat',null]]){
   posts.length=0;
   await finder(page).getByLabel('Title').fill(text);await page.keyboard.press('Enter');
   await expect.poll(()=>posts,text).toEqual([{op:'search',kind:'film',query,year}]);
   await expect(finder(page)).toContainText('Nothing found.');
  }
  posts.length=0;
  await finder(page).getByLabel('Title').fill('   ');await page.keyboard.press('Enter');
  await expect(finder(page).getByRole('alert')).toHaveText('Enter a title to search.');
  expect(posts).toEqual([]);
 });

 test('Choosing a result opens a filled card, and only Save keeps it',async({page})=>{
  const posts=await open(page,adding(OFFICES,{work:{summary:'Paper.'},warning:'The picture could not be downloaded.'}));
  await startAdding(page,'Series','The Office');
  await expect(result(page,0)).toContainText('2005');await expect(result(page,0)).toContainText('NBC');await expect(result(page,0)).toContainText('TVmaze');
  await expect(result(page,1)).toContainText('2001');
  await result(page,1).click();
  await expect(field(page,'Title')).toHaveValue('The Office');
  await expect(field(page,'Year')).toHaveValue('2001');
  await expect(field(page,'Summary')).toHaveValue('Paper.');
  await expect(dialog(page).getByText('The picture could not be downloaded.')).toBeVisible();
  await expect(page.locator('#cover img')).toHaveAttribute('src','/api/culture/cover/'+COVER);
  expect(posts.map(p=>p.op)).toEqual(['search','details']);
  expect(posts[1]).toEqual({op:'details',kind:'series',source:'TVmaze',source_id:'2182'});
  // The wrong one: leaving asks, then the results are still there.
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toContainText('Your changes are not saved.');
  await button(page,'Discard').click();
  await expect(dialog(page)).toBeHidden();
  await result(page,0).click();
  await expect(field(page,'Year')).toHaveValue('2005');
  await button(page,'In progress').click();
  await button(page,'Save').click();
  await expect(page.locator('#toast')).toHaveText('“The Office” added');
  await expect(finder(page)).toBeHidden();
  expect(posts.map(p=>p.op)).toEqual(['search','details','details','add']);
  expect(posts[3]).toEqual({op:'add',work:card('series','The Office',{year:2005,summary:'Paper.',cover:COVER,status:'doing',started:'2026-12-26',source:'TVmaze',source_id:'526',link:'https://www.tvmaze.com/shows/526'})});
 });

 test('A title already in the collection for that type is marked',async({page})=>{
  await open(page,adding([item('Open Library','OL1W','DUNE',1965,'Frank Herbert'),item('Open Library','OL2W','Dune Messiah',1969,'Frank Herbert'),item('Open Library','OL20893680W','Another title of Piranesi',null,'Susanna Clarke'),item('Open Library','OL3W','Dune',1990,'Someone Else')]));
  await startAdding(page,'Book','dune');
  await expect(result(page,0)).toContainText('Already in your collection');
  await expect(result(page,1)).not.toContainText('Already in your collection');
  await expect(result(page,2)).toContainText('Already in your collection');      // the same card of the same site
  await expect(result(page,3)).not.toContainText('Already in your collection');  // another work of that name
  await finder(page).getByRole('button',{name:'Comic',exact:true}).click();
  await finder(page).getByRole('button',{name:'Search'}).click();
  await expect(result(page,0)).toContainText('Frank Herbert');
  await expect(result(page,0)).toContainText('Open Library');
  await expect(finder(page).getByText('Already in your collection')).toHaveCount(0);
 });

 test('A missing key shows its message, with Settings and the card by hand',async({page})=>{
  const message='Add your free OMDb key in Settings to look up films. You can still fill in the card yourself.';
  await open(page,{post:()=>refuse(409,message)});
  await startAdding(page,'Film','Dune (2021)');
  await expect(finder(page).getByRole('alert')).toHaveText(message);
  await expect(finder(page).getByRole('button',{name:'Reload'})).toHaveCount(0);
  await finder(page).getByRole('button',{name:'Open Settings'}).click();
  await expect.poll(()=>sent(page)).toEqual(['culture:settings']);
  await finder(page).getByRole('button',{name:'Write it myself'}).click();
  await expect(field(page,'Title')).toHaveValue('Dune');
  await expect(field(page,'Year')).toHaveValue('2021');
  await expect(field(page,'Director')).toBeVisible();
 });

 test('A failing site keeps what was typed and the results already there',async({page})=>{
  const down=refuse(502,'TVmaze did not answer. Try again in a moment.');let fail=true;
  const mock=adding(OFFICES);
  await open(page,{get:mock.get,post:body=>fail?down:mock.post(body)});
  await startAdding(page,'Series','The Office');
  await expect(finder(page).getByRole('alert')).toHaveText('TVmaze did not answer. Try again in a moment.');
  await expect(finder(page).getByLabel('Title')).toHaveValue('The Office');
  await expect(finder(page).getByRole('button',{name:'Open Settings'})).toHaveCount(0);
  fail=false;await finder(page).getByRole('button',{name:'Search'}).click();
  await expect(result(page,1)).toBeVisible();
  await expect(finder(page).getByRole('alert')).toHaveCount(0);
  fail=true;await result(page,0).click();
  await expect(finder(page).getByRole('alert')).toHaveText('TVmaze did not answer. Try again in a moment.');
  await expect(result(page,1)).toBeVisible();
  await expect(dialog(page)).toBeHidden();
  fail=false;await result(page,0).click();
  await expect(field(page,'Year')).toHaveValue('2005');
 });

 test('A late answer to an earlier search or choice is ignored',async({page})=>{
  const holds={};const hold=name=>new Promise(done=>{holds[name]=done});
  const mock=adding(OFFICES);
  await open(page,{get:mock.get,post:async body=>{
   if(body.op==='search'&&body.query==='slow'){await hold('search');return {json:{items:[item('TVmaze','1','Late one',1990)]}}}
   if(body.op==='details'&&body.source_id==='526')await hold('details');
   return mock.post(body);
  }});
  await startAdding(page,'Series','slow');
  await expect.poll(()=>Boolean(holds.search)).toBe(true);
  await finder(page).getByLabel('Title').fill('The Office');await page.keyboard.press('Enter');
  await expect(result(page,0)).toContainText('The Office');
  holds.search();await page.waitForTimeout(200);
  await expect(finder(page).getByText('Late one')).toHaveCount(0);
  // A choice given up for a card written by hand.
  await result(page,0).click();
  await expect.poll(()=>Boolean(holds.details)).toBe(true);
  await finder(page).getByRole('button',{name:'Write it myself'}).click();
  await field(page,'Title').fill('Mine');
  holds.details();await page.waitForTimeout(200);
  await expect(field(page,'Title')).toHaveValue('Mine');
 });

 test('Change picture offers the pictures found, and one from the computer up to 8 MB',async({page})=>{
  const posts=await open(page,adding([...OFFICES,item('TVmaze','3','No picture',2000,'',{picture:'',image:''})]));
  await openCard(page,6);
  await button(page,'Change picture').click();
  await expect(dialog(page).getByLabel('Title to search')).toHaveValue('The Office');
  await expect(dialog(page).locator('[data-pic]')).toHaveCount(2);
  expect(posts[0]).toEqual({op:'search',kind:'series',query:'The Office',year:2001});
  await dialog(page).locator('[data-pic]').first().click();
  await expect(page.locator('#cover img')).toHaveAttribute('src','/api/culture/cover/aaaaaaaaaaaaaaaaaaaa.jpg');
  expect(posts[1]).toEqual({op:'picture',url:'https://static.tvmaze.com/526-large.jpg'});
  await expect(dialog(page)).toContainText('Unsaved changes');
  await button(page,'Change picture').click();
  await dialog(page).locator('input[type=file]').setInputFiles({name:'big.png',mimeType:'image/png',buffer:Buffer.alloc(8*1024*1024+1)});
  await expect(dialog(page).getByRole('alert')).toHaveText('This picture is over 8 MB. Choose a smaller one.');
  expect(posts.filter(p=>p.op==='picture')).toHaveLength(1);
  await dialog(page).locator('input[type=file]').setInputFiles({name:'mine.png',mimeType:'image/png',buffer:PIXEL});
  await expect.poll(()=>posts.filter(p=>p.op==='picture')).toHaveLength(2);
  expect(posts.at(-1)).toEqual({op:'picture',data:PIXEL.toString('base64')});
 });

 test('A picture that cannot be found or stored says why, and the card stays',async({page})=>{
  const message='Add your free OMDb key in Settings to look up films. You can still fill in the card yourself.';
  await open(page,{post:body=>body.op==='search'?refuse(409,message):refuse(400,'Choose a JPEG, PNG or WebP image.')});
  await openCard(page,3);
  await field(page,'Review').fill('Typed before');
  await button(page,'Change picture').click();
  await expect(dialog(page).getByRole('alert')).toHaveText(message);
  await dialog(page).getByRole('button',{name:'Open Settings'}).click();
  await button(page,'Keep editing').click();
  await dialog(page).locator('input[type=file]').setInputFiles({name:'x.png',mimeType:'image/png',buffer:PIXEL});
  await expect(dialog(page).getByRole('alert')).toHaveText('Choose a JPEG, PNG or WebP image.');
  await expect(field(page,'Review')).toHaveValue('Typed before');
  await expect(dialog(page).getByRole('button',{name:'Reload'})).toHaveCount(0);
 });

 test('Pictures of other sites are asked without saying where from, and what a site sends is only text',async({page})=>{
  const evil='<img src=x onerror="globalThis.hacked=1">"\'';
  const posts=await open(page,adding([item('TVmaze','9',evil,2000,evil,{detail:evil,source:evil,picture:'https://static.tvmaze.com/"onerror="globalThis.hacked=1'}),...OFFICES]));
  await startAdding(page,'Series','x');
  await expect(result(page,1).locator('img')).toHaveAttribute('referrerpolicy','no-referrer');
  await expect(result(page,0)).toContainText(evil);
  await expect(finder(page).locator('[src=x],[onerror]')).toHaveCount(0);
  await expect.poll(()=>posts.remote.length).toBeGreaterThan(1);
  expect((await Promise.all(posts.remote.map(r=>r.allHeaders()))).filter(h=>h.referer)).toEqual([]);
  await finder(page).getByRole('button',{name:'Close'}).click();
  await openCard(page,6);
  await button(page,'Change picture').click();
  await expect(dialog(page).locator('[data-pic] img').first()).toHaveAttribute('referrerpolicy','no-referrer');
  expect(await page.evaluate(()=>globalThis.hacked)).toBe(undefined);
 });

 test('No script written into the page can run',async({page})=>{
  await open(page);
  await page.evaluate(()=>{document.querySelector('#out').innerHTML='<img src="data:," onerror="globalThis.hacked=1">'});
  await page.waitForTimeout(200);
  expect(await page.evaluate(()=>globalThis.hacked)).toBe(undefined);
 });

 test('With the real server: written by hand, moved forward, finished, then deleted',async({page})=>{
  await page.goto('/');await page.goto('/culture.html');
  await startAdding(page,'Series');
  await finder(page).getByLabel('Title').fill('Made up series (2020)');
  await finder(page).getByRole('button',{name:'Write it myself'}).click();
  await button(page,'Add a season').click();
  await field(page,'Episodes of season 1').fill('2');
  await button(page,'Save').click();
  await page.locator('#out').getByRole('button',{name:'Made up series, Series, 2020'}).click();
  await button(page,'+1 episode').click();
  await expect(field(page,'Episode reached')).toHaveValue('1');
  await expect(button(page,'In progress')).toHaveAttribute('aria-pressed','true');
  await button(page,'+1 episode').click();
  await expect(field(page,'Episode reached')).toHaveValue('2');
  await expect(button(page,'+1 episode')).toHaveCount(0);
  await button(page,'Finished').click();
  const today=await field(page,'Finished').inputValue();
  expect(today).toMatch(/^\d{4}-\d\d-\d\d$/);
  await field(page,'Finished').fill('2012-13-01');
  await button(page,'Save').click();
  await expect(dialog(page).getByRole('alert')).toHaveText('Finished: enter a year, a full date or nothing.');
  await field(page,'Finished').fill('2012');
  await button(page,'Save').click();
  await expect(field(page,'Times')).toHaveValue('1');
  await expect(dialog(page)).toContainText('Everything is saved');
  // Changed in another window meanwhile: the real refusal, then the latest card.
  const all=await (await page.request.get('/api/culture')).json(),mine=all.works.find(w=>w.title==='Made up series');
  await page.request.post('/api/culture',{data:{op:'status',id:mine.id,status:'dropped'},headers:{origin:new URL(page.url()).origin}});
  await field(page,'Review').fill('Too late');
  await button(page,'Save').click();
  await expect(dialog(page).getByRole('alert')).toContainText('This card changed since it was opened.');
  await button(page,'Reload').click();
  await expect(button(page,'Dropped')).toHaveAttribute('aria-pressed','true');
  await button(page,'Delete…').click();await button(page,'Delete').click();
  await expect(page.getByText('Your collection is empty.')).toBeVisible();
 });
});

test.describe('Look and access',()=>{
 test('Looking for a picture leaves the results of the search as they were',async({page})=>{
  const mock=adding(OFFICES),posts=await open(page,{get:mock.get,post:body=>body.op==='search'&&body.query==='Other'?{json:{items:[item('TVmaze','77','Other',1970)]}}:mock.post(body)});
  await startAdding(page,'Series','The Office');
  await result(page,1).click();
  await button(page,'Change picture').click();
  await dialog(page).getByLabel('Title to search').fill('Other');await page.keyboard.press('Enter');
  await expect(dialog(page).locator('[data-pic]')).toHaveCount(1);
  await dialog(page).getByRole('button',{name:'Close'}).click();
  await button(page,'Discard').click();
  await result(page,0).click();
  await expect(field(page,'Year')).toHaveValue('2005');
  expect(posts.at(-1)).toMatchObject({op:'details',source_id:'526'});
 });

 test('A card always opens at its top, and progress is whole on a cover without a rating',async({page})=>{
  await open(page);
  expect(await inCollection(page,9).locator('.st').evaluate(n=>[n.textContent,n.scrollWidth<=n.clientWidth])).toEqual(['p. 120 of 272',true]);
  await openCard(page,7);
  await page.locator('#db').evaluate(n=>{n.scrollTop=400});
  await dialog(page).getByRole('button',{name:'Close'}).click();
  await openCard(page,9);
  await expect.poll(()=>page.locator('#db').evaluate(n=>n.scrollTop)).toBe(0);
 });

 // Goes through every screen of the page, and stops on each for a check.
 async function tour(page,check){
  await expect(page.locator('#out .card')).toHaveCount(11);
  await check('covers');
  for(const name of ['Shelf','List']){await page.getByRole('button',{name}).click();await check(name)}
  for(const name of ['Films','Series','Books','Comics']){await kind(page,name).click();await check(name)}
  await kind(page,'All').click();
  for(const n of [1,7,9,10]){
   await page.locator(`#out [data-id="${idOf(n)}"] .open`).click();await expect(dialog(page)).toBeVisible();await check('card '+n);
   if(n===7){
    await button(page,'Delete…').click();await check('delete');await button(page,'Keep').click();
    await button(page,'Change picture').click();await expect(dialog(page).locator('[data-pic]')).toHaveCount(2);await check('pictures');
    await field(page,'Review').fill('x');await dialog(page).getByRole('button',{name:'Close'}).click();await check('leaving');
    await button(page,'Save').click();await expect(dialog(page).getByRole('alert')).toBeVisible();await check('changed elsewhere');
    await dialog(page).getByRole('button',{name:'Close'}).click();await button(page,'Discard').click();
   }else await dialog(page).getByRole('button',{name:'Close'}).click();
   await expect(dialog(page)).toBeHidden();
  }
  await page.getByRole('button',{name:'Add',exact:true}).click();await check('type');
  await finder(page).getByRole('button',{name:'Series',exact:true}).click();
  await finder(page).getByLabel('Title').fill('The Office');await page.keyboard.press('Enter');
  await expect(result(page,0)).toContainText('Already in your collection');await check('results');
  await result(page,1).click();await expect(dialog(page)).toContainText('The picture could not be downloaded.');await check('found');
  await dialog(page).getByRole('button',{name:'Close'}).click();await button(page,'Discard').click();
  await finder(page).getByRole('button',{name:'Close'}).click();
  await page.getByRole('searchbox').fill('nothing like this');await check('no result');
 }
 const touring=()=>{const mock=adding(OFFICES,{warning:'The picture could not be downloaded.'});return {get:mock.get,post:body=>body.op==='save'?STALE:mock.post(body)}};

 test('Text, buttons and type colors keep a contrast of 4.5',async({page})=>{
  await page.emulateMedia({reducedMotion:'reduce'});
  await open(page,touring());
  const low=[];
  await tour(page,async where=>{for(const x of await contrasts(page,'body *'))if(x.ratio<4.5)low.push(where+' | '+x.text+' | '+x.ratio.toFixed(2))});
  expect([...new Set(low)]).toEqual([]);
 });

 test('Nothing on screen is in French',async({page})=>{
  await page.emulateMedia({reducedMotion:'reduce'});
  await open(page,touring());
  const french=/[àâçèêëîïôûùœ«»]|\b(jeux?|mes|tous|tout|afficher|fermer|ajouter|chercher|enregistrer|annuler|supprimer|titre|livres?|films? à|aucune?|sans|avec|une?|des|les|ton|tes|sur|terminer?)\b|Note :/i;
  const found=[];
  await tour(page,async where=>{
   const texts=await page.evaluate(()=>[document.title,document.body.innerText,...[...document.querySelectorAll('[aria-label],[title],[placeholder],option,output')].flatMap(n=>[n.getAttribute('aria-label'),n.getAttribute('title'),n.getAttribute('placeholder'),n.textContent])].filter(Boolean));
   found.push(...texts.filter(t=>french.test(t)).map(t=>where+' | '+t.slice(0,60)));
  });
  expect(found).toEqual([]);
 });

 test('Nothing goes past the sides at 700 px wide, nor in the window of the Dashboard',async({page})=>{
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.setViewportSize({width:700,height:900});
  await open(page,touring());
  const wide=[];
  const check=async where=>{wide.push(...await page.evaluate(where=>[document.documentElement,...document.querySelectorAll('dialog[open] .db, dialog[open] .df, dialog[open] .dh')].filter(n=>n.scrollWidth>n.clientWidth+1).map(n=>where+' | '+(n.className||n.tagName)+' '+n.scrollWidth+' > '+n.clientWidth),where))};
  await tour(page,check);
  await page.setViewportSize({width:1000,height:700});
  await page.getByRole('searchbox').fill('');
  await check('list at 1000');
  for(const mode of ['Shelf','Covers']){await page.getByRole('button',{name:mode}).click();await check(mode+' at 1000')}
  expect(wide).toEqual([]);
 });

 test('Reduced motion stops every transition and animation',async({page})=>{
  await open(page);
  await expect(page.locator('#out .card')).toHaveCount(11);
  const moving=()=>page.evaluate(()=>[...document.querySelectorAll('*')].filter(n=>[null,'::before','::backdrop'].some(pseudo=>{
   const s=window.getComputedStyle(n,pseudo);
   return s.transitionDuration.split(', ').some(v=>parseFloat(v))||s.animationName!=='none';
  })).map(n=>n.id||n.getAttribute('class')||n.tagName));
  expect((await moving()).length).toBeGreaterThan(0);
  await page.emulateMedia({reducedMotion:'reduce'});
  expect(await moving()).toEqual([]);
  await openCard(page,7);
  await field(page,'Review').fill('x');await dialog(page).getByRole('button',{name:'Close'}).click();
  expect(await moving()).toEqual([]);
 });

 test('A work can be added, changed and closed with the keyboard only',async({page})=>{
  const mock=adding(OFFICES);let all=null;
  const posts=await open(page,{get:mock.get,post:body=>{
   if(body.op==='save'){all=[...works(),{...work(99,'series','The Office'),...body.work,rev:2}];return {json:{...library({works:all}),id:body.id}}}
   return mock.post(body);
  }});
  const press=async(...all)=>{for(const key of all)await page.keyboard.press(key)};
  const tabTo=async target=>{for(let i=0;i<70;i++){if(await target.evaluate(n=>n===document.activeElement))return;await press('Tab')}throw new Error('Not reached with Tab')};
  await tabTo(page.getByRole('button',{name:'Add',exact:true}));await press('Enter');
  await tabTo(finder(page).getByRole('button',{name:'Series',exact:true}));await press('Enter');
  await page.keyboard.type('The Office');await press('Enter');
  await expect(result(page,1)).toBeVisible();
  await tabTo(result(page,1));await press('Enter');
  await expect(field(page,'Year')).toHaveValue('2001');
  await tabTo(button(page,'Finished'));await press('Space');
  await tabTo(button(page,'Blu-ray'));await press('Space');
  await tabTo(button(page,'Save'));await press('Enter');
  await expect(inCollection(page,99)).toBeFocused();
  await press('Enter');
  await expect(dialog(page)).toBeVisible();
  await tabTo(field(page,'Review'));await page.keyboard.type('Good');
  await tabTo(button(page,'Save'));await press('Enter');
  await expect.poll(()=>posts.at(-1).op).toBe('save');
  expect(posts.at(-1).work).toMatchObject({review:'Good',status:'done',owned:['Blu-ray']});
  await expect(dialog(page).getByRole('button',{name:'Close'})).toBeFocused();
  await press('Enter');
  await expect(dialog(page)).toBeHidden();
  await expect(inCollection(page,99)).toBeFocused();
 });
});

// The window around the page asks before it closes: nothing typed is lost without a question.
test.describe('Leaving the window',()=>{
 const leave=page=>page.evaluate(()=>window.postMessage({type:'culture:leave'},window.location.origin));
 // What the page told its window; on its own it also hears what the test posts for it.
 const told=async page=>(await sent(page)).filter(type=>type!=='culture:leave');
 const question=page=>page.locator('#unsaved');
 const typePage=async(page,text)=>{await page.locator('nav a[href="#progress"]').click();await page.getByLabel('Page of Piranesi').fill(text)};

 test('With nothing unsaved it answers at once',async({page})=>{
  await open(page);
  await expect(page.locator('#out .card').first()).toBeVisible();
  await leave(page);
  await expect.poll(()=>told(page)).toEqual(['culture:close']);
 });

 test('A changed card is asked about first: Keep editing keeps it, Discard closes',async({page})=>{
  await open(page);
  await openCard(page,3);
  await field(page,'Review').fill('Typed');
  await leave(page);
  await expect(dialog(page)).toContainText('Your changes are not saved.');
  expect(await told(page)).toEqual(['culture:asking']);
  await button(page,'Keep editing').click();
  await expect(field(page,'Review')).toHaveValue('Typed');
  await leave(page);
  await button(page,'Discard').click();
  await expect.poll(()=>told(page)).toEqual(['culture:asking','culture:asking','culture:close']);
  await expect(dialog(page)).toBeHidden();
 });

 test('A typed page is asked about: Keep editing or Escape keeps it, Discard closes',async({page})=>{
  await open(page);
  await typePage(page,'150');
  for(const keep of [()=>question(page).getByRole('button',{name:'Keep editing'}).click(),()=>page.keyboard.press('Escape')]){
   await leave(page);
   await expect(question(page)).toBeVisible();
   await expect(question(page)).toHaveAccessibleName('Your changes are not saved.');
   await expect(question(page)).toContainText('Page typed in In progress: Piranesi');
   // A short question, in a box of its own size.
   expect((await question(page).boundingBox()).height).toBeLessThan(320);
   await keep();
   await expect(question(page)).toBeHidden();
   await expect(page.getByLabel('Page of Piranesi')).toHaveValue('150');
  }
  expect(await told(page)).toEqual(['culture:asking','culture:asking']);
  await leave(page);
  await question(page).getByRole('button',{name:'Discard'}).click();
  await expect.poll(()=>told(page)).toEqual(['culture:asking','culture:asking','culture:asking','culture:close']);
  await expect(page.getByLabel('Page of Piranesi')).toHaveValue('120');
 });

 test('A typed page and a changed card are asked about one after the other',async({page})=>{
  await open(page);
  await typePage(page,'150');
  await page.locator('nav a[href="#collection"]').click();
  await openCard(page,3);
  await field(page,'Review').fill('Typed');
  await leave(page);
  await button(page,'Discard').click();
  await expect(dialog(page)).toBeHidden();
  await expect(question(page)).toBeVisible();
  expect(await told(page)).not.toContain('culture:close');
  await question(page).getByRole('button',{name:'Discard'}).click();
  await expect.poll(()=>told(page)).toContain('culture:close');
 });

 test('Only its window and its own origin can ask it to leave',async({page})=>{
  await open(page);
  await expect(page.locator('#out .card').first()).toBeVisible();
  await page.evaluate(()=>{
   const data={type:'culture:leave'},origin=window.location.origin;
   window.dispatchEvent(new window.MessageEvent('message',{data,origin:'https://other.test',source:window}));
   window.dispatchEvent(new window.MessageEvent('message',{data,origin,source:null}));
  });
  await page.evaluate(()=>new Promise(done=>setTimeout(done,200)));
  expect(await told(page)).toEqual([]);
 });

 test('Open Settings asks the same way before it says so',async({page})=>{
  const message='Add your free OMDb key in Settings to look up films. You can still fill in the card yourself.';
  await open(page,{post:()=>refuse(409,message)});
  await openCard(page,3);
  await field(page,'Review').fill('Typed before');
  await button(page,'Change picture').click();
  await dialog(page).getByRole('button',{name:'Open Settings'}).click();
  await expect(dialog(page)).toContainText('Your changes are not saved.');
  expect(await sent(page)).not.toContain('culture:settings');
  await button(page,'Keep editing').click();
  await expect(field(page,'Review')).toHaveValue('Typed before');
  await dialog(page).getByRole('button',{name:'Open Settings'}).click();
  await button(page,'Discard').click();
  await expect.poll(()=>sent(page)).toContain('culture:settings');
  expect(await sent(page)).not.toContain('culture:close');
 });
});

// The fifth type: Flo's CD collection.
test.describe('Music',()=>{
 const album=(n=20,extra={})=>work(n,'music','Kind of Blue',{year:1959,genres:['Jazz'],owned:['CD'],fields:{artist:'Miles Davis',label:'Columbia',tracks:5},...extra});
 const OFFERED={source:'MusicBrainz',source_id:'11111111-2222-3333-4444-555555555555',title:'Kind of Blue',year:1959,by:'Miles Davis',detail:'Album',picture:'https://coverartarchive.org/release-group/11111111-2222-3333-4444-555555555555/front-250',image:'',score:1};

 test('Music has its own tab, and its cards say Album',async({page})=>{
  await open(page,{get:()=>({json:library({works:[...works(),album()]})})});
  await kind(page,'Music').click();
  expect(await shown(page)).toEqual([20]);
  await expect(page.locator('#out h2')).toHaveText(['Music']);
  await page.getByRole('button',{name:'Shelf'}).click();
  await expect(page.locator('#out').getByRole('button',{name:'Kind of Blue, Album, 1959'})).toBeVisible();
  await page.locator('#out [data-id]').click();
  await expect(dialog(page).locator('.sort')).toHaveText('Album');
  for(const [name,value] of [['Artist','Miles Davis'],['Label','Columbia'],['Tracks','5']])await expect(dialog(page).getByLabel(name,{exact:true})).toHaveValue(value);
  await expect(dialog(page).getByRole('group',{name:'Owned'}).getByRole('button')).toHaveText(['CD','Vinyl','Cassette','Digital file']);
  await expect(dialog(page).locator('#parts,.place')).toHaveCount(0);
 });

 test('An album is looked up, then its filled card is kept',async({page})=>{
  const posts=await open(page,{post:body=>{
   if(body.op==='search')return {json:{items:[OFFERED]}};
   if(body.op==='details')return {json:{work:card('music','Kind of Blue',{year:1959,source:OFFERED.source,source_id:OFFERED.source_id,fields:{artist:'Miles Davis',label:'Columbia',tracks:5}}),warning:''}};
   return {json:{...library({works:[...works(),album(99)]}),id:idOf(99)}};
  }});
  await page.getByRole('button',{name:'Add',exact:true}).click();
  const finder=page.locator('#find');
  await finder.getByRole('button',{name:'Album',exact:true}).click();
  await finder.getByLabel('Title or artist').fill('Kind of Blue (1959)');await page.keyboard.press('Enter');
  await finder.locator('[data-found="0"]').click();
  await expect(dialog(page).getByLabel('Artist',{exact:true})).toHaveValue('Miles Davis');
  await dialog(page).getByRole('button',{name:'Save',exact:true}).click();
  await expect(page.locator('#toast')).toHaveText('“Kind of Blue” added');
  expect(posts.map(p=>[p.op,p.kind??p.work.kind])).toEqual([['search','music'],['details','music'],['add','music']]);
  expect(posts[2].work.fields).toEqual({artist:'Miles Davis',label:'Columbia',tracks:5});
 });

 test('A sleeve is square and shown whole: drawn behind, and on the found ones',async({page})=>{
  await open(page,{get:()=>({json:library({works:[album(20,{cover:COVER})]})}),post:()=>({json:{items:[OFFERED]}})});
  const box=page.locator('#out .box');
  await expect(box.locator('svg rect')).not.toHaveCount(0);
  await expect(box.locator('svg circle')).not.toHaveCount(0);
  expect(await box.locator('img').evaluate(n=>window.getComputedStyle(n).objectFit)).toBe('contain');
  await page.getByRole('button',{name:'Add',exact:true}).click();
  await page.locator('#find').getByRole('button',{name:'Album',exact:true}).click();
  await page.locator('#find').getByLabel('Title or artist').fill('Kind of Blue');await page.keyboard.press('Enter');
  expect(await page.locator('#hits .thumb img').evaluate(n=>window.getComputedStyle(n).objectFit)).toBe('contain');
 });

 test('The search for an album says that an artist works too',async({page})=>{
  await open(page);
  await page.getByRole('button',{name:'Add',exact:true}).click();
  const finder=page.locator('#find');
  await finder.getByRole('button',{name:'Album',exact:true}).click();
  await expect(finder.getByLabel('Title or artist')).toHaveAttribute('placeholder','Kind of Blue, Miles Davis, or both');
 });

 test('A card that cannot be opened says why where it can be seen',async({page})=>{
  await page.setViewportSize({width:900,height:500});
  const many=Array.from({length:10},(_,i)=>({...OFFERED,source_id:OFFERED.source_id.slice(0,-1)+i,picture:''}));
  await open(page,{post:body=>body.op==='search'?{json:{items:many}}:refuse(502,'MusicBrainz is busy. Try again in a moment.')});
  await page.getByRole('button',{name:'Add',exact:true}).click();
  const finder=page.locator('#find');
  await finder.getByRole('button',{name:'Album',exact:true}).click();
  await finder.getByLabel('Title or artist').fill('Kind of Blue');await page.keyboard.press('Enter');
  await finder.locator('[data-found="9"]').click();
  await expect(finder.getByRole('alert')).toBeInViewport();
 });

 test('The five tabs fit a narrow window',async({page})=>{
  await page.setViewportSize({width:390,height:800});
  await open(page,{get:()=>({json:library({works:[...works(),album()]})})});
  await expect(kind(page,'Music')).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);
 });
});
