import {test,expect} from '@playwright/test';
import {AWKWARD,LOCKED,card,idOf,library,openCulture as open,refuse,sent} from './culture-data.js';

// "Paste a list" of the Culture Corn page, with /api/culture answered by the test. Made-up works only.
let errors;
test.beforeEach(({page})=>{errors=[];page.on('pageerror',e=>errors.push(e.message))});
test.afterEach(async({page})=>{expect(errors).toEqual([]);await page.unrouteAll({behavior:'ignoreErrors'})});

const bulk=page=>page.locator('#bulk');
const rows=page=>page.locator('#brows>li');
const row=(page,n)=>rows(page).nth(n);
const tick=(page,n)=>row(page,n).getByRole('checkbox');
const find=page=>bulk(page).getByRole('button',{name:'Find matches'});
const adding=page=>bulk(page).getByRole('button',{name:/^Add \d+ works?$/});
const wait=ms=>new Promise(done=>setTimeout(done,ms));
const hold=()=>{let release;const held=new Promise(done=>{release=done});return {held,release}};

const hit=(source_id,title,{year=null,score=1,by='',detail='',source='OMDb'}={})=>({source,source_id,title,year,by,detail,picture:'',image:'',score});
// What the made-up site answers, by searched title.
const FOUND={
 Arrival:[hit('tt2543164','Arrival',{year:2016,score:.7,by:'Denis Villeneuve'}),hit('tt0115571','The Arrival',{year:1996,score:.6})],
 Sicario:[hit('tt3397884','Sicario',{year:2015,by:'Denis Villeneuve'})],
 Heat:[hit('tt0113277','Heat',{year:1995,by:'Michael Mann'}),hit('tt0093164','Heat',{year:1986})],
 Ran:[hit('tt0089881','Ran',{year:1985})],
 Alien:[hit('tt0078748','Alien',{year:1979})]};

// Answers like Vi Studio. replies gives another answer: "search Heat", "details tt3397884", "add Sicario".
function server(replies={}){
 let added=0;
 return body=>{
  const name=body.query??body.source_id??body.work?.title,other=replies[`${body.op} ${name}`];
  if(other)return other(body);
  if(body.op==='search')return {json:{items:FOUND[body.query]??[]}};
  if(body.op==='details'){
   const found=Object.values(FOUND).flat().find(h=>h.source_id===body.source_id);
   return {json:{work:card(body.kind,found.title,{year:found.year,source:found.source,source_id:found.source_id,fields:{director:found.by}}),warning:''}};
  }
  return {json:{...library(),id:idOf(100+added++)}};
 };
}
const ops=(posts,op)=>posts.filter(p=>p.op===op);

async function openList(page,replies={},{type='Films',...options}={}){
 const posts=await open(page,{post:server(replies),...options});
 await page.locator('#add').click();
 await page.locator('#find').getByRole('button',{name:'Paste a list'}).click();
 await bulk(page).getByLabel('Type').selectOption({label:type});
 return posts;
}
async function searched(page,text,replies){
 const posts=await openList(page,replies);
 await bulk(page).getByLabel('Titles, one per line').fill(text);
 await find(page).click();
 return posts;
}

test.describe('Reading the lines',()=>{
 test('The page loads the list reader as a script',async({request})=>{
  expect((await request.get('/culture-bulk.js')).headers()['content-type']).toContain('text/javascript');
 });

 test('A title, with its year in brackets and its rating out of 10',async({page})=>{
  await open(page);
  const read=line=>page.evaluate(text=>globalThis.parseList(text).map(({title,year,rating})=>[title,year,rating]),line);
  for(const [line,title,year,rating] of [
   ['Dune (2021) 8/10','Dune',2021,8],['Heat - 8.5/10','Heat',null,8.5],['Heat 8,5/10','Heat',null,8.5],['1984','1984',null,null],
   ['2001: A Space Odyssey (1968)','2001: A Space Odyssey',1968,null],['- Arrival','Arrival',null,null],['3. Arrival','Arrival',null,null],
   ['Fahrenheit 11/9','Fahrenheit 11/9',null,null],['Dune (2021) - 10/10','Dune',2021,10],['Ran 0/10','Ran',null,0],
   // Not a rating: over 10, or not a half. Not a year: without brackets.
   ['Room 11/10','Room 11/10',null,null],['Ran 8.3/10','Ran 8.3/10',null,null],['Blade Runner 2049','Blade Runner 2049',null,null],['8/10','8/10',null,null]
  ])expect(await read(line),line).toEqual([[title,year,rating]]);
 });

 test('Empty lines are skipped and a repeated line is kept once',async({page})=>{
  await open(page);
  const titles=await page.evaluate(()=>globalThis.parseList('\nArrival\n\n  \n- arrival\r\nHeat (1995)\nHeat (1986)\n').map(x=>[x.title,x.year,x.line]));
  expect(titles).toEqual([['Arrival',null,'Arrival'],['Heat',1995,'Heat (1995)'],['Heat',1986,'Heat (1986)']]);
 });

 test('More than 100 titles are refused and nothing is searched',async({page})=>{
  const posts=await searched(page,Array.from({length:101},(_,i)=>`Work ${i}`).join('\n'));
  await expect(bulk(page)).toContainText('100 titles at most. Paste the rest afterwards.');
  await expect(rows(page)).toHaveCount(0);
  expect(posts).toEqual([]);
 });

 test('An empty list asks for a title',async({page})=>{
  const posts=await searched(page,'\n  \n');
  await expect(bulk(page)).toContainText('Paste at least one title.');
  expect(posts).toEqual([]);
 });
});

test.describe('Matches',()=>{
 test('Paste a list opens from Add with the type chosen there',async({page})=>{
  await open(page);
  await page.locator('#add').click();
  await page.locator('#find').getByRole('button',{name:'Book'}).click();
  await page.locator('#find').getByRole('button',{name:'Paste a list'}).click();
  await expect(bulk(page)).toBeVisible();
  await expect(page.locator('#find')).toBeHidden();
  await expect(bulk(page).getByLabel('Type')).toHaveValue('book');
  await expect(bulk(page).getByLabel('Status')).toHaveValue('done');
  await expect(bulk(page).getByRole('group',{name:'Owned'}).getByRole('button')).toHaveText(['Hardcover','Paperback','Pocket book','EPUB','PDF','Audiobook']);
  await expect(bulk(page).getByLabel('Titles, one per line')).toBeFocused();
 });

 test('One search at a time, in the order of the list, and the first result is proposed',async({page})=>{
  let live=0,most=0;
  const slow=items=>async()=>{most=Math.max(most,++live);await wait(60);live--;return {json:{items}}};
  const posts=await searched(page,'Sicario (2015) 8/10\nArrival\nMy home movie',
   {'search Sicario':slow(FOUND.Sicario),'search Arrival':slow(FOUND.Arrival),'search My home movie':slow([])});
  await expect(bulk(page)).toContainText('3 of 3 searched');
  expect(most).toBe(1);
  expect(posts).toEqual([{op:'search',kind:'film',query:'Sicario',year:2015},{op:'search',kind:'film',query:'Arrival',year:null},{op:'search',kind:'film',query:'My home movie',year:null}]);
  await expect(row(page,0)).toContainText('Sicario (2015)');
  await expect(row(page,0)).toContainText('8/10');
  await expect(row(page,0)).toContainText('Sicario, 2015, Denis Villeneuve');
  await expect(row(page,0)).not.toContainText('Check this one');
  await expect(row(page,1)).toContainText('Arrival, 2016, Denis Villeneuve');
  await expect(row(page,1)).toContainText('Check this one');
  await expect(row(page,2)).toContainText('No match: only the title is kept');
  for(let n=0;n<3;n++)await expect(tick(page,n)).toBeChecked();
  await expect(adding(page)).toHaveText('Add 3 works');
  await expect(bulk(page).getByRole('button',{name:'Stop'})).toBeHidden();
  // With or without "Other matches", the columns line up.
  const left=async n=>(await row(page,n).locator('.match').boundingBox()).x;
  expect(await left(2)).toBe(await left(0));
 });

 test('Other matches lists the others and Only the title',async({page})=>{
  await searched(page,'Arrival');
  const others=row(page,0).getByRole('button',{name:'Other matches'});
  await others.click();
  await expect(others).toHaveAttribute('aria-expanded','true');
  await expect(row(page,0).locator('.alts button')).toHaveCount(2);
  await row(page,0).locator('.alts button').filter({hasText:'The Arrival'}).click();
  await expect(row(page,0).locator('.match')).toContainText('The Arrival, 1996');
  await expect(row(page,0)).not.toContainText('Check this one');
  await expect(row(page,0).locator('.alts')).toHaveCount(0);
  await expect(others).toBeFocused();
  await others.click();
  await row(page,0).getByRole('button',{name:'Only the title'}).click();
  await expect(row(page,0).locator('.match')).toContainText('Only the title is kept');
  await others.click();
  await expect(row(page,0).locator('.alts button')).toHaveCount(2);
  await expect(row(page,0).getByRole('button',{name:'Only the title'})).toHaveCount(0);
 });

 test('A title already in the collection for that type is unticked',async({page})=>{
  // Dune is a film and a book of the library, Akira a comic: as a film it is new.
  await searched(page,'Heat (1995)\nDune\nAkira\nSicario');
  await expect(row(page,0)).toContainText('Already in your collection');
  await expect(tick(page,0)).not.toBeChecked();
  await expect(row(page,1)).toContainText('Already in your collection');
  await expect(tick(page,1)).not.toBeChecked();
  await expect(tick(page,2)).toBeChecked();
  await expect(tick(page,3)).toBeChecked();
  await expect(adding(page)).toHaveText('Add 2 works');
  // The other Heat is another film: chosen, it is ticked.
  await row(page,0).getByRole('button',{name:'Other matches'}).click();
  await row(page,0).locator('.alts button').filter({hasText:'1986'}).click();
  await expect(tick(page,0)).toBeChecked();
  await expect(row(page,0)).not.toContainText('Already in your collection');
 });

 test('Two lines that lead to the same work tick it once',async({page})=>{
  await searched(page,'Sicario\nSicario (2015)');
  await expect(tick(page,0)).toBeChecked();
  await expect(tick(page,1)).not.toBeChecked();
  await expect(row(page,1)).toContainText('Same work as a line above');
 });

 test('Stop keeps the rows already found, and the rest can be searched later',async({page})=>{
  const {held,release}=hold();
  const posts=await searched(page,'Sicario\nRan\nAlien',{'search Ran':async()=>{await held;return {json:{items:FOUND.Ran}}}});
  await expect(bulk(page)).toContainText('1 of 3 searched');
  await expect(adding(page)).toBeDisabled();
  await bulk(page).getByRole('button',{name:'Stop'}).click();
  release();
  await expect(bulk(page)).toContainText('2 of 3 searched');
  await expect(row(page,2)).toContainText('Not searched');
  await expect(tick(page,2)).not.toBeChecked();
  await expect(adding(page)).toHaveText('Add 2 works');
  expect(ops(posts,'search').map(p=>p.query)).toEqual(['Sicario','Ran']);
  // Ticked all the same, a row never searched says what will be kept.
  await tick(page,2).check();
  await expect(row(page,2)).toContainText('Not searched: only the title is kept');
  await expect(adding(page)).toHaveText('Add 3 works');
  await bulk(page).getByRole('button',{name:'Search the rest'}).click();
  await expect(bulk(page)).toContainText('3 of 3 searched');
  await expect(tick(page,2)).toBeChecked();
  expect(ops(posts,'search').map(p=>p.query)).toEqual(['Sicario','Ran','Alien']);
 });

 test('A site error stays on its row with Retry, and the next rows go on',async({page})=>{
  let down=true;
  const posts=await searched(page,'Sicario\nRan\nAlien',
   {'search Ran':()=>down?refuse(502,'OMDb did not answer. Try again in a moment.'):{json:{items:FOUND.Ran}}});
  await expect(bulk(page)).toContainText('3 of 3 searched');
  await expect(row(page,1)).toContainText('OMDb did not answer. Try again in a moment.');
  await expect(tick(page,1)).not.toBeChecked();
  await expect(row(page,2)).toContainText('Alien, 1979');
  down=false;
  await row(page,1).getByRole('button',{name:'Retry'}).click();
  await expect(row(page,1)).toContainText('Ran, 1985');
  await expect(tick(page,1)).toBeChecked();
  await expect(row(page,1).getByRole('button',{name:'Retry'})).toHaveCount(0);
  expect(ops(posts,'search')).toHaveLength(4);
  expect(ops(posts,'add')).toEqual([]);
 });

 test('The daily limit stops the search with its message and keeps the rows found',async({page})=>{
  const posts=await searched(page,'Sicario\nRan\nAlien',{'search Ran':()=>refuse(502,"OMDb's daily limit is reached. Try again tomorrow.")});
  await expect(bulk(page).getByRole('alert')).toHaveText("OMDb's daily limit is reached. Try again tomorrow.");
  await expect(row(page,0)).toContainText('Sicario, 2015');
  await expect(row(page,1)).toContainText('Not searched');
  await expect(row(page,2)).toContainText('Not searched');
  await expect(adding(page)).toHaveText('Add 1 work');
  expect(ops(posts,'search')).toHaveLength(2);
 });

 test('A missing key stops the search and opens Settings',async({page})=>{
  const posts=await searched(page,'Sicario\nRan',{'search Sicario':()=>refuse(409,'Add your free OMDb key in Settings to look up films. You can still fill in the card yourself.')});
  await expect(bulk(page).getByRole('alert')).toContainText('Add your free OMDb key');
  await bulk(page).getByRole('button',{name:'Open Settings'}).click();
  // The pasted lines are not added: leaving for Settings asks first.
  await bulk(page).getByRole('button',{name:'Discard'}).click();
  await expect.poll(()=>sent(page)).toContain('culture:settings');
  expect(ops(posts,'search')).toHaveLength(1);
 });

 test('A locked vault stops the search too',async({page})=>{
  const posts=await searched(page,'Sicario\nRan',{'search Sicario':()=>LOCKED});
  await expect(bulk(page).getByRole('alert')).toContainText('Unlock your Vi Studio vault first.');
  expect(ops(posts,'search')).toHaveLength(1);
 });

 test('Markup in a line or in a result is shown as text',async({page})=>{
  await searched(page,AWKWARD,{[`search ${AWKWARD}`]:()=>({json:{items:[hit('tt1',AWKWARD,{by:AWKWARD,score:.5}),hit('tt2',AWKWARD)]}})});
  await row(page,0).getByRole('button',{name:'Other matches'}).click();
  await expect(row(page,0).locator('.match')).toContainText(AWKWARD);
  await expect(row(page,0).locator('.alts')).toContainText(AWKWARD);
  await expect(bulk(page).locator('b:text-is("100%")')).toHaveCount(0);
  await expect(tick(page,0)).toHaveAccessibleName(`Add ${AWKWARD}`);
 });
});

test.describe('Leaving',()=>{
 const ask=page=>bulk(page).getByText('This list is not added yet.');

 test('Without rows, Close and Escape close at once',async({page})=>{
  await openList(page);
  await page.keyboard.press('Escape');
  await expect(bulk(page)).toBeHidden();
  await expect(page.locator('#add')).toBeFocused();
  expect(await sent(page)).not.toContain('culture:close');
 });

 test('With rows found, Close, Escape and another address ask first',async({page})=>{
  await searched(page,'Sicario');
  await expect(row(page,0)).toContainText('Sicario, 2015');
  for(const leave of [()=>bulk(page).getByRole('button',{name:'Close'}).click(),
   async()=>{await page.keyboard.press('Escape');await page.keyboard.press('Escape')},
   ()=>page.evaluate(()=>{globalThis.location.hash='add'})]){
   await leave();
   await expect(ask(page)).toBeVisible();
   await expect(bulk(page)).toBeVisible();
   await bulk(page).getByRole('button',{name:'Keep editing'}).click();
   await expect(ask(page)).toHaveCount(0);
   await expect(rows(page)).toHaveCount(1);
  }
  await bulk(page).getByRole('button',{name:'Close'}).click();
  await bulk(page).getByRole('button',{name:'Discard'}).click();
  await expect(bulk(page)).toBeHidden();
 });

 test('Edit the list asks first, then gives the typed text back',async({page})=>{
  await searched(page,'Sicario\nRan');
  const text=bulk(page).getByLabel('Titles, one per line');
  await expect(bulk(page)).toContainText('2 of 2 searched');
  await expect(text).toHaveAttribute('readonly','');
  await expect(bulk(page).getByLabel('Type')).toBeDisabled();
  await bulk(page).getByRole('button',{name:'Edit the list'}).click();
  await bulk(page).getByRole('button',{name:'Discard'}).click();
  await expect(rows(page)).toHaveCount(0);
  await expect(text).toHaveValue('Sicario\nRan');
  await expect(text).toBeEditable();
  await expect(bulk(page).getByLabel('Type')).toBeEnabled();
  await expect(find(page)).toBeVisible();
 });
});

test.describe('Adding',()=>{
 test('A list with a wrong match, a duplicate and a failing site is added correctly',async({page})=>{
  let down=true;
  const posts=await searched(page,'Arrival 9/10\nHeat (1995)\nRan',{'search Ran':()=>down?refuse(502,'OMDb did not answer. Try again in a moment.'):{json:{items:FOUND.Ran}}});
  await expect(bulk(page)).toContainText('3 of 3 searched');
  await row(page,0).getByRole('button',{name:'Other matches'}).click();
  await row(page,0).locator('.alts button').filter({hasText:'The Arrival'}).click();
  down=false;
  await row(page,2).getByRole('button',{name:'Retry'}).click();
  await expect(row(page,2)).toContainText('Ran, 1985');
  expect(ops(posts,'add')).toEqual([]);
  await adding(page).click();
  await expect(bulk(page)).toContainText('2 works added.');
  expect(ops(posts,'add').map(p=>[p.work.title,p.work.year,p.work.rating])).toEqual([['The Arrival',1996,9],['Ran',1985,null]]);
 });

 test('Each ticked row is added with the status, the formats and its rating, and no finish date',async({page})=>{
  const posts=await openList(page);
  await bulk(page).getByRole('group',{name:'Owned'}).getByRole('button',{name:'DVD'}).click();
  await bulk(page).getByLabel('Titles, one per line').fill('Sicario (2015) 8.5/10\nMy home movie (2004)\nHeat (1995)');
  await find(page).click();
  await expect(adding(page)).toHaveText('Add 2 works');
  await expect(bulk(page).getByText('Finish dates are left empty. You can fill them in on each card.')).toBeVisible();
  expect(posts.filter(p=>p.op!=='search')).toEqual([]);
  await adding(page).click();
  await expect(bulk(page)).toContainText('2 works added.');
  expect(posts.filter(p=>p.op!=='search').map(p=>p.op)).toEqual(['details','add','add']);
  expect(ops(posts,'details')).toEqual([{op:'details',kind:'film',source:'OMDb',source_id:'tt3397884'}]);
  const [sicario,home]=ops(posts,'add').map(p=>p.work);
  expect(sicario).toEqual(card('film','Sicario',{year:2015,status:'done',rating:8.5,owned:['DVD'],source:'OMDb',source_id:'tt3397884',fields:{director:'Denis Villeneuve'}}));
  expect(home).toEqual(card('film','My home movie',{year:2004,status:'done',owned:['DVD']}));
  await expect.poll(async()=>(await sent(page)).filter(x=>x==='culture:changed').length).toBe(1);
  await expect(row(page,0)).toContainText('Added');
  await expect(tick(page,0)).toBeDisabled();
  await expect(adding(page)).toBeDisabled();
  // The keyboard stays in the window.
  await expect(bulk(page).getByRole('button',{name:'Close'})).toBeFocused();
  // Only a skipped row is left: nothing to lose.
  await bulk(page).getByRole('button',{name:'Close'}).click();
  await expect(bulk(page)).toBeHidden();
 });

 test('The status chosen is used, and no note about dates shows without Finished',async({page})=>{
  const posts=await searched(page,'My home movie');
  await bulk(page).getByLabel('Status').selectOption({label:'To discover'});
  await expect(bulk(page).getByText('Finish dates are left empty.')).toBeHidden();
  await adding(page).click();
  await expect(bulk(page)).toContainText('1 work added.');
  expect(ops(posts,'add')[0].work).toMatchObject({status:'todo',started:'',finished:''});
 });

 test('A failing row stays with its message and Retry while the others are added',async({page})=>{
  let down=true;
  const posts=await searched(page,'Sicario\nRan\nAlien',
   {'details tt0089881':()=>down?refuse(502,'OMDb did not answer. Try again in a moment.'):{json:{work:card('film','Ran',{year:1985}),warning:''}}});
  await expect(adding(page)).toHaveText('Add 3 works');
  await adding(page).click();
  await expect(bulk(page)).toContainText('2 works added.');
  await expect(row(page,1)).toContainText('OMDb did not answer. Try again in a moment.');
  await expect(row(page,0)).toContainText('Added');
  await expect(row(page,2)).toContainText('Added');
  expect(ops(posts,'add').map(p=>p.work.title)).toEqual(['Sicario','Alien']);
  // Its row is not lost by leaving without a word.
  await bulk(page).getByRole('button',{name:'Close'}).click();
  await expect(bulk(page)).toContainText('This list is not added yet.');
  await bulk(page).getByRole('button',{name:'Keep editing'}).click();
  down=false;
  await row(page,1).getByRole('button',{name:'Retry'}).click();
  await expect(bulk(page)).toContainText('1 work added.');
  await expect(row(page,1)).toContainText('Added');
  expect(ops(posts,'add').map(p=>p.work.title)).toEqual(['Sicario','Alien','Ran']);
  await expect.poll(async()=>(await sent(page)).filter(x=>x==='culture:changed').length).toBe(2);
 });

 test('A refused add stays on its row too',async({page})=>{
  await searched(page,'My home movie\nSicario',{'add My home movie':()=>refuse(400,'The title could not be saved.')});
  await adding(page).click();
  await expect(bulk(page)).toContainText('1 work added.');
  await expect(row(page,0)).toContainText('The title could not be saved.');
  await expect(row(page,0).getByRole('button',{name:'Retry'})).toBeVisible();
  await expect(adding(page)).toHaveText('Add 1 work');
 });

 test('A second press does not add a work twice',async({page})=>{
  const posts=await searched(page,'Sicario\nRan',{'details tt3397884':async()=>{await wait(150);return {json:{work:card('film','Sicario'),warning:''}}}});
  await expect(adding(page)).toHaveText('Add 2 works');
  await adding(page).dblclick();
  await expect(bulk(page)).toContainText('2 works added.');
  await adding(page).click({force:true});
  await wait(100);
  expect(ops(posts,'add')).toHaveLength(2);
 });

 test('Leaving while works are being added asks, and Discard stops after the one on its way',async({page})=>{
  const {held,release}=hold();
  const posts=await searched(page,'Sicario\nRan',{'details tt3397884':async()=>{await held;return {json:{work:card('film','Sicario'),warning:''}}}});
  await expect(adding(page)).toHaveText('Add 2 works');
  await adding(page).click();
  await bulk(page).getByRole('button',{name:'Close'}).click();
  await bulk(page).getByRole('button',{name:'Discard'}).click();
  await expect(bulk(page)).toBeHidden();
  release();
  await wait(200);
  expect(ops(posts,'details')).toHaveLength(1);
  expect(ops(posts,'add')).toEqual([]);
 });
});

test('A pasted list adds albums, with their formats',async({page})=>{
 const posts=await openList(page,{},{type:'Music'});
 await expect(bulk(page).getByRole('group',{name:'Owned'}).getByRole('button')).toHaveText(['CD','Vinyl','Cassette','Digital file']);
 await bulk(page).getByRole('group',{name:'Owned'}).getByRole('button',{name:'CD'}).click();
 await bulk(page).getByLabel('Titles, one per line').fill('Made up album (1994)');
 await find(page).click();
 await adding(page).click();
 await expect(bulk(page)).toContainText('1 work added.');
 expect(ops(posts,'search')[0].kind).toBe('music');
 expect(ops(posts,'add')[0].work).toEqual(card('music','Made up album',{year:1994,status:'done',owned:['CD']}));
});
