import {test,expect} from '@playwright/test';
import {AWKWARD,LOCKED,STALE,choices,idOf,library,openCulture as open,refuse,sent,sentWork,works} from './culture-data.js';

// The Culture Corn page on its own, with /api/culture answered by the test (see culture-data.js).
let errors;
test.beforeEach(({page})=>{errors=[];page.on('pageerror',e=>errors.push(e.message))});
test.afterEach(async({page})=>{expect(errors).toEqual([]);await page.unrouteAll({behavior:'ignoreErrors'})});

const dialog=page=>page.locator('#dlg');
const shown=page=>page.locator('#out [data-id]').evaluateAll(all=>all.map(n=>Number(n.dataset.id)).sort((a,b)=>a-b));
const kind=(page,name)=>page.getByRole('group',{name:'Type'}).getByRole('button',{name});
const heads=page=>page.locator('#out h2').allTextContents();

test.describe('Collection',()=>{
 test('Only this page and My Games may be framed, and only by Vi Studio',async({request})=>{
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
  await field(page,'Review').fill('Long and precious');
  await button(page,'Save').click();
  await expect(dialog(page).getByRole('alert')).toContainText('This card changed since it was opened. Reload it and try again.');
  await expect(field(page,'Review')).toHaveValue('Long and precious');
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
