import {test,expect} from '@playwright/test';
import {AWKWARD,LOCKED,choices,idOf,library,openCulture as open,sent,works} from './culture-data.js';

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
