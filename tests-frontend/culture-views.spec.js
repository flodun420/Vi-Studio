import {test,expect} from '@playwright/test';
import {contrasts} from './contrast.js';
import {COVER,STALE,idOf,library,openCulture as open,refuse,sent,work,works} from './culture-data.js';

// The five views of the Culture Corn window, with /api/culture answered by the test (see culture-data.js).
let errors;
test.beforeEach(({page})=>{errors=[];page.on('pageerror',e=>errors.push(e.message))});
test.afterEach(async({page})=>{expect(errors).toEqual([]);await page.unrouteAll({behavior:'ignoreErrors'})});

const dialog=page=>page.locator('#dlg');
const kind=(page,name)=>page.getByRole('group',{name:'Type'}).getByRole('button',{name});
const view=(page,name)=>page.locator('#v-'+name);
const ids=(page,name)=>view(page,name).locator('[data-id]').evaluateAll(all=>all.map(n=>Number(n.dataset.id)));
const tabs=(page,name)=>page.getByRole('navigation').getByRole('link',{name,exact:true});
const change=(list,n,more)=>list.map(w=>w.id===idOf(n)?{...w,...more}:w);
const fields=(list,n,more)=>list.map(w=>w.id===idOf(n)?{...w,fields:{...w.fields,...more}}:w);

// Answers as the server does, for the changes these views make.
function server({all=works(),queue=[]}={}){
 const state={all,queue:[...queue],loads:0};
 const reply=id=>({json:{...library({works:state.all,queue:state.queue}),id}});
 return {state,get:()=>{state.loads++;return reply()},post:body=>{
  const w=state.all.find(x=>x.id===body.id),next={...w,rev:w.rev+1,updated:1799000000};
  if(body.op==='step'&&w.kind==='series'){next.fields={...w.fields,episode:w.fields.episode+1};next.progress=`S${w.fields.season||1} E${next.fields.episode}`}
  if(body.op==='step'&&w.kind==='comic'){next.fields={...w.fields,reached:w.fields.reached+1};next.progress=`Issue ${next.fields.reached}`}
  if(body.op==='page'){next.fields={...w.fields,page:body.page};next.progress=`p. ${body.page} of ${w.fields.pages}`}
  if(body.op==='status'){next.status=body.status;next.step=''}
  if(body.op==='next'){
   const at=state.queue.indexOf(body.id),rest=state.queue.filter(x=>x!==body.id);
   if(!body.remove){if(body.at!==undefined)rest.splice(body.at,0,body.id);else if(at<0)rest.push(body.id);else rest.splice(at,0,body.id)}
   state.queue=rest;
  }else state.all=state.all.map(x=>x.id===w.id?next:x);
  return reply(body.id);
 }};
}

test.describe('In progress',()=>{
 const line=(page,n)=>view(page,'progress').locator(`[data-line="${idOf(n)}"]`);
 const touched=()=>[[9,9000],[3,8000],[11,7000],[7,6000]].reduce((list,[n,updated])=>change(list,n,{updated}),works());
 const at=(page,n)=>line(page,n).locator('progress').evaluate(n=>[n.value,n.max]);

 test('Works in progress, the one touched last first, with picture, place and bar',async({page})=>{
  await open(page,{hash:'#progress',...server({all:touched()})});
  await expect(tabs(page,'In progress')).toHaveAttribute('aria-current','page');
  await expect(view(page,'collection')).toBeHidden();
  expect(await ids(page,'progress')).toEqual([9,3,11,7]);
  await expect(line(page,7)).toContainText('Severance');
  await expect(line(page,7)).toContainText('S2 E4');
  // Nine episodes of season 1 and four of season 2, out of the nineteen known.
  expect(await at(page,7)).toEqual([13,19]);
  await expect(line(page,7)).toContainText('13 of 19 episodes');
  expect(await at(page,9)).toEqual([120,272]);
  await expect(line(page,9)).toContainText('p. 120 of 272');
  expect(await at(page,11)).toEqual([12,72]);
  await expect(line(page,11)).toContainText('12 of 72 issues');
  // A film has no end to count up to.
  await expect(line(page,3).locator('progress')).toHaveCount(0);
  await expect(line(page,3).locator('img')).toHaveAttribute('src',/^\/api\/culture\/cover\//);
 });

 test('A bar is only drawn when the end is known',async({page})=>{
  let all=fields(works(),7,{season:3,episode:2});       // a season without an episode count
  all=fields(fields(all,9,{pages:null}),11,{total:null});
  await open(page,{hash:'#progress',...server({all})});
  await expect(line(page,7)).toBeVisible();
  await expect(view(page,'progress').locator('progress')).toHaveCount(0);
 });

 test('The type filter applies, and a line opens its card',async({page})=>{
  await open(page,{hash:'#progress',...server({all:touched()})});
  await kind(page,'Comics').click();
  expect(await ids(page,'progress')).toEqual([11]);
  await kind(page,'All').click();
  await line(page,3).getByRole('button',{name:/^Heat/}).click();
  await expect(dialog(page).getByLabel('Title',{exact:true})).toHaveValue('Heat');
  await dialog(page).getByRole('button',{name:'Next work'}).click();
  await expect(dialog(page).getByLabel('Title',{exact:true})).toHaveValue('Saga');
  await page.keyboard.press('Escape');
  await expect(line(page,11).getByRole('button',{name:/^Saga/})).toBeFocused();
 });

 test('+1 sends a step, the line updates and the focus stays',async({page})=>{
  const mock=server({all:touched()}),posts=await open(page,{hash:'#progress',...mock});
  const plus=line(page,7).getByRole('button',{name:'+1 episode'});
  await plus.focus();await page.keyboard.press('Enter');
  await expect(line(page,7)).toContainText('S2 E5');
  await expect(line(page,7)).toContainText('14 of 19 episodes');
  await expect(plus).toBeFocused();
  expect(posts).toEqual([{op:'step',id:idOf(7)}]);
  expect(await sent(page)).toEqual(['culture:changed']);
  // Touched last, so first now.
  expect(await ids(page,'progress')).toEqual([7,9,3,11]);
  expect(mock.state.loads).toBe(1);
 });

 test('Without a next one: Up to date while it airs, otherwise Mark finished',async({page})=>{
  const all=change(fields(touched(),7,{episode:10}),7,{step:''});
  const posts=await open(page,{hash:'#progress',...server({all})});
  await expect(line(page,7)).toContainText('Up to date');
  await expect(line(page,7).getByRole('button',{name:'Mark finished'})).toHaveCount(0);
  await expect(line(page,11).getByText('Up to date')).toHaveCount(0);
  await line(page,3).getByRole('button',{name:'Mark finished'}).focus();
  await page.keyboard.press('Enter');
  await expect(line(page,3)).toHaveCount(0);
  expect(posts).toEqual([{op:'status',id:idOf(3),status:'done'}]);
  // The line is gone: the one that took its place takes the focus.
  await expect(line(page,11).getByRole('button',{name:/^Saga/})).toBeFocused();
 });

 test('A book has a page field, which refuses more than its pages',async({page})=>{
  const posts=await open(page,{hash:'#progress',...server()});
  const field=line(page,9).getByLabel('Page of Piranesi'),save=line(page,9).getByRole('button',{name:'Save page'});
  await expect(field).toHaveValue('120');
  await field.fill('273');await save.click();
  await expect(line(page,9).getByRole('alert')).toHaveText('The page reached is past the last page.');
  await field.fill('12.5');await field.press('Enter');
  await expect(line(page,9).getByRole('alert')).toContainText('Page must be a whole number');
  expect(posts).toEqual([]);
  await field.fill('150');await field.press('Enter');
  await expect(line(page,9)).toContainText('p. 150 of 272');
  await expect(field).toHaveValue('150');
  await expect(field).toBeFocused();
  await expect(line(page,9).getByRole('alert')).toHaveCount(0);
  expect(posts).toEqual([{op:'page',id:idOf(9),page:150}]);
 });

 test('A page typed but not saved survives a change elsewhere, and Escape takes it back first',async({page})=>{
  await open(page,{hash:'#progress',...server()});
  const field=line(page,9).getByLabel('Page of Piranesi');
  await field.fill('200');
  await line(page,7).getByRole('button',{name:'+1 episode'}).click();
  await expect(line(page,7)).toContainText('S2 E5');
  await expect(field).toHaveValue('200');
  await field.press('Escape');
  await expect(field).toHaveValue('120');
  expect(await sent(page)).toEqual(['culture:changed']);
  await field.press('Escape');
  await expect.poll(()=>sent(page)).toEqual(['culture:changed','culture:close']);
 });

 test('A refused change says why and reloads only when asked',async({page})=>{
  const mock=server();
  await open(page,{hash:'#progress',get:mock.get,post:body=>body.op==='step'?refuse(409,'The last known episode is already reached.'):STALE});
  const plus=line(page,7).getByRole('button',{name:'+1 episode'});
  await plus.click();
  await expect(line(page,7).getByRole('alert')).toContainText('The last known episode is already reached.');
  await expect(plus).toBeFocused();
  await expect(line(page,7)).toContainText('S2 E4');
  expect(mock.state.loads).toBe(1);
  mock.state.all=fields(mock.state.all,7,{episode:10});
  await line(page,7).getByRole('button',{name:'Reload'}).click();
  await expect(line(page,7)).toContainText('19 of 19 episodes');
  await expect(line(page,7).getByRole('alert')).toHaveCount(0);
  expect(mock.state.loads).toBe(2);
 });

 test('Nothing in progress says so',async({page})=>{
  await open(page,{hash:'#progress',get:()=>({json:library({works:works().filter(w=>w.status!=='doing')})})});
  await expect(view(page,'progress')).toContainText('Nothing in progress.');
  await expect(view(page,'progress').locator('[data-id]')).toHaveCount(0);
 });
});

test.describe('Up next',()=>{
 const item=(page,n)=>view(page,'next').locator(`.turn:has([data-id="${idOf(n)}"])`);
 const numbers=page=>view(page,'next').locator('.turn').evaluateAll(all=>all.map(n=>Number(n.dataset.turn)));
 const queue=(...n)=>n.map(idOf);
 // A second film to discover, to move within the films alone.
 const four=()=>[...works(),work(12,'film','Alien',{year:1979})];

 test('The queue in its order, moved by Earlier and Later',async({page})=>{
  const posts=await open(page,{hash:'#next',...server({queue:queue(8,2,6)})});
  await expect(tabs(page,'Up next')).toHaveAttribute('aria-current','page');
  expect(await ids(page,'next')).toEqual([8,2,6]);
  expect(await numbers(page)).toEqual([1,2,3]);
  await expect(item(page,8).getByRole('button',{name:'Move Dune (1965) earlier'})).toBeDisabled();
  await expect(item(page,6).getByRole('button',{name:'Move The Office (2001) later'})).toBeDisabled();
  const earlier=item(page,6).getByRole('button',{name:'Move The Office (2001) earlier'});
  await earlier.focus();await page.keyboard.press('Enter');
  await expect.poll(()=>ids(page,'next')).toEqual([8,6,2]);
  await expect(earlier).toBeFocused();
  await page.keyboard.press('Enter');
  await expect.poll(()=>ids(page,'next')).toEqual([6,8,2]);
  // At the front now: the other arrow takes the focus.
  await expect(item(page,6).getByRole('button',{name:'Move The Office (2001) later'})).toBeFocused();
  await page.keyboard.press('Enter');
  await expect.poll(()=>ids(page,'next')).toEqual([8,6,2]);
  expect(posts).toEqual([{op:'next',id:idOf(6),at:1},{op:'next',id:idOf(6),at:0},{op:'next',id:idOf(6),at:1}]);
 });

 test('The place in the queue does not hide the title of a drawn cover',async({page})=>{
  await open(page,{hash:'#next',...server({queue:queue(8,2)})});
  const title=await item(page,8).locator('.bt b').boundingBox(),badge=await item(page,8).evaluate(n=>{
   const s=window.getComputedStyle(n,'::after'),r=n.getBoundingClientRect();return {bottom:r.top+parseFloat(s.top)+parseFloat(s.height)};
  });
  expect(title.y).toBeGreaterThanOrEqual(badge.bottom);
 });

 test('On a narrow window the covers stay large enough to read, without the ribbon they all share',async({page})=>{
  await page.setViewportSize({width:700,height:900});
  await open(page,{hash:'#next',...server({queue:queue(8,2,6)})});
  expect((await item(page,8).boundingBox()).width).toBeGreaterThanOrEqual(130);
  await expect(item(page,8).locator('.st')).toBeHidden();
 });

 test('Dragging moves a work to the place it is dropped on',async({page})=>{
  const posts=await open(page,{hash:'#next',...server({queue:queue(8,2,6)})});
  await item(page,6).dragTo(item(page,8));
  await expect.poll(()=>ids(page,'next')).toEqual([6,8,2]);
  expect(posts).toEqual([{op:'next',id:idOf(6),at:0}]);
 });

 test('Remove takes a work out, and the focus goes to the next one',async({page})=>{
  const posts=await open(page,{hash:'#next',...server({queue:queue(8,2,6)})});
  await item(page,2).getByRole('button',{name:/^Remove/}).focus();
  await page.keyboard.press('Enter');
  await expect.poll(()=>ids(page,'next')).toEqual([8,6]);
  await expect(item(page,6).getByRole('button',{name:/^Remove/})).toBeFocused();
  expect(posts).toEqual([{op:'next',id:idOf(2),remove:true}]);
 });

 test('With a type filter on, the place sent is the one in the whole queue',async({page})=>{
  const posts=await open(page,{hash:'#next',...server({all:four(),queue:queue(2,8,12,6)})});
  await kind(page,'Films').click();
  expect(await ids(page,'next')).toEqual([2,12]);
  expect(await numbers(page)).toEqual([1,3]);
  await item(page,12).getByRole('button',{name:'Move Alien earlier'}).click();
  await expect.poll(()=>ids(page,'next')).toEqual([12,2]);
  await item(page,12).getByRole('button',{name:'Move Alien later'}).click();
  await expect.poll(()=>ids(page,'next')).toEqual([2,12]);
  await item(page,12).dragTo(item(page,2));
  await expect.poll(()=>ids(page,'next')).toEqual([12,2]);
  expect(posts.map(p=>p.at)).toEqual([0,1,0]);
 });

 test('A refused move says why and reloads nothing',async({page})=>{
  const mock=server({queue:queue(8,2)});
  await open(page,{hash:'#next',get:mock.get,post:()=>refuse(404,'This work no longer exists.')});
  await item(page,2).getByRole('button',{name:'Move '+'Say "Yes" #1 <b>100%</b> earlier'}).click();
  await expect(view(page,'next').getByRole('alert')).toContainText('This work no longer exists.');
  expect(await ids(page,'next')).toEqual([8,2]);
  expect(mock.state.loads).toBe(1);
  mock.state.queue=queue(8);
  await view(page,'next').getByRole('button',{name:'Reload'}).click();
  await expect.poll(()=>ids(page,'next')).toEqual([8]);
 });

 test('An empty queue says so',async({page})=>{
  await open(page,{hash:'#next',...server()});
  await expect(view(page,'next')).toContainText('Nothing up next. Add works from their card.');
 });

 test('The card of a work to discover adds it to the queue and takes it out',async({page})=>{
  const posts=await open(page,server({queue:queue(8)}));
  const add=dialog(page).getByRole('button',{name:'Add to up next'}),out=dialog(page).getByRole('button',{name:'Remove from up next'});
  await page.locator(`#out [data-id="${idOf(2)}"]`).click();
  await dialog(page).getByLabel('Review',{exact:true}).fill('Half a thought');
  await add.click();
  await expect(out).toBeFocused();
  await expect(dialog(page).getByLabel('Review',{exact:true})).toHaveValue('Half a thought');
  await out.click();
  await expect(add).toBeFocused();
  expect(posts).toEqual([{op:'next',id:idOf(2)},{op:'next',id:idOf(2),remove:true}]);
  // No longer to discover, even before saving: nothing to queue.
  await dialog(page).getByRole('button',{name:'In progress',exact:true}).click();
  await expect(add).toHaveCount(0);
  await dialog(page).getByRole('button',{name:'To discover',exact:true}).click();
  await expect(add).toBeVisible();
 });

 test('Only a saved work to discover can be queued',async({page})=>{
  await open(page,server());
  await page.locator(`#out [data-id="${idOf(3)}"]`).click();
  await expect(dialog(page).getByRole('button',{name:'Save'})).toHaveCount(0);
  await dialog(page).getByRole('button',{name:'To discover',exact:true}).click();
  await expect(dialog(page).getByRole('button',{name:/up next/})).toHaveCount(0);
 });
});

test.describe('Timeline',()=>{
 const column=(page,year)=>view(page,'timeline').locator(`[data-year="${year}"]`);
 const blocks=(page,year)=>column(page,year).locator('[data-id]').evaluateAll(all=>all.map(n=>Number(n.dataset.id)).sort((a,b)=>a-b));
 const years=page=>view(page,'timeline').locator('[data-year]').evaluateAll(all=>all.map(n=>n.dataset.year));
 // A full date in the year another work gives as a year, and a title alone, as a pasted list leaves them.
 const dated=()=>[...works(),work(12,'film','Alien',{year:1979,status:'done',finished:'2012-05-03',times:1}),work(13,'book','A bare title',{status:'done',times:1})];

 test('By year finished: a year and a date of it are together, and no date is never this year',async({page})=>{
  await open(page,{hash:'#timeline',...server({all:dated()})});
  await expect(tabs(page,'Timeline')).toHaveAttribute('aria-current','page');
  expect(await years(page)).toEqual(['2012','2021','none']);
  expect(await blocks(page,'2012')).toEqual([5,12]);
  expect(await blocks(page,'2021')).toEqual([1]);
  expect(await blocks(page,'none')).toEqual([10,13]);
  await expect(column(page,'none')).toContainText('No date');
  await expect(view(page,'timeline').getByRole('heading',{level:1})).toHaveText('2012, your biggest year: 2 works finished');
  expect((await ids(page,'timeline')).length).toBe(5);
 });

 test('By release year, with the works to discover, and No date for those without one',async({page})=>{
  await open(page,{hash:'#timeline',...server({all:dated()})});
  await view(page,'timeline').getByRole('button',{name:'Release year'}).click();
  await expect(view(page,'timeline').getByRole('button',{name:'Release year'})).toHaveAttribute('aria-pressed','true');
  expect(await years(page)).toEqual(['1965','1979','1982','1995','1999','2001','2005','2012','2020','2021','2022','none']);
  expect(await blocks(page,'2022')).toEqual([4,7]);
  expect(await blocks(page,'none')).toEqual([13]);
  await expect(column(page,'1965').locator('[data-id]')).toHaveClass(/todo/);
  await expect(view(page,'timeline').getByRole('heading',{level:1})).toHaveText('2022, the most common release year: 2 works');
 });

 test('A block opens its card, and a saved date moves it without a reload',async({page})=>{
  let all=dated(),loads=0;
  await open(page,{hash:'#timeline',get:()=>{loads++;return {json:library({works:all})}},post:body=>{
   all=all.map(w=>w.id===body.id?{...w,...body.work,rev:2}:w);return {json:{...library({works:all}),id:body.id}};
  }});
  await column(page,'none').getByRole('button',{name:'Akira, Comic, 1982'}).click();
  await expect(dialog(page).getByLabel('Title',{exact:true})).toHaveValue('Akira');
  await dialog(page).getByLabel('Finished',{exact:true}).fill('2019');
  await dialog(page).getByRole('button',{name:'Save'}).click();
  await expect(column(page,'2019').locator('[data-id]')).toHaveCount(1);
  expect(await blocks(page,'none')).toEqual([13]);
  await page.keyboard.press('Escape');
  await expect(column(page,'2019').getByRole('button')).toBeFocused();
  expect(loads).toBe(1);
 });

 test('The type filter applies, the arrows go through the blocks, and nothing finished says so',async({page})=>{
  await open(page,{hash:'#timeline',...server({all:dated()})});
  await kind(page,'Films').click();
  expect(await ids(page,'timeline')).toEqual([12,1]);
  await view(page,'timeline').locator('[data-id]').first().focus();
  await page.keyboard.press('ArrowRight');
  await expect(view(page,'timeline').locator('[data-id]').nth(1)).toBeFocused();
  await kind(page,'Comics').click();
  expect(await years(page)).toEqual(['none']);
  await kind(page,'All').click();
  expect(await years(page)).toEqual(['2012','2021','none']);
 });

 test('Sixty years and a year of forty fit the window, every work kept',async({page})=>{
  const all=[...Array.from({length:40},(_,i)=>work(i+1,'film',`Film ${i}`,{year:2000,status:'done',finished:'2000',times:1})),
   ...Array.from({length:160},(_,i)=>work(i+41,'book',`Book ${i}`,{year:1961+i%60,status:'done',finished:String(1961+i%60),times:1}))];
  await page.setViewportSize({width:1440,height:1000});
  await open(page,{hash:'#timeline',...server({all})});
  await expect(view(page,'timeline').locator('[data-id]')).toHaveCount(200);
  const box=view(page,'timeline').locator('.colsbox');
  const [scroll,client,height]=await box.evaluate(n=>[n.scrollWidth,n.clientWidth,n.offsetHeight]);
  expect(scroll).toBeLessThanOrEqual(client);
  expect(height).toBeLessThanOrEqual(460);
  // Past 24 columns only one year in five is written; the others are still read aloud.
  const shownYears=await box.locator('.lab [aria-hidden]').allTextContents();
  expect(shownYears.slice(0,3)).toEqual(['’65','’70','’75']);
  await expect(box.locator('[data-year="1961"] .lab .sr')).toHaveText('1961');
 });

 test('Nothing finished says so',async({page})=>{
  await open(page,{hash:'#timeline',get:()=>({json:library({works:works().filter(w=>w.status!=='done')})})});
  await expect(view(page,'timeline').getByRole('heading',{level:1})).toHaveText('Nothing finished yet');
  await expect(view(page,'timeline').locator('[data-year]')).toHaveCount(0);
 });
});

test.describe('Stats',()=>{
 const section=(page,name)=>view(page,'stats').locator('section').filter({has:page.getByRole('heading',{name})});
 const rows=(page,name)=>section(page,name).locator('.line').evaluateAll(all=>all.map(n=>[n.firstElementChild.textContent,n.lastElementChild.textContent]));
 const titles=page=>view(page,'stats').getByRole('heading',{level:2}).allTextContents();
 const counted=()=>[
  work(1,'film','Seen twice',{status:'done',finished:'2021-10-01',rating:8,times:2,owned:['Blu-ray'],fields:{runtime:150}}),
  work(2,'film','No runtime',{status:'done',finished:'2012',rating:9,times:1,owned:['Blu-ray','DVD']}),
  work(3,'film','Not seen',{fields:{runtime:100}}),
  work(4,'series','Seasons on the shelf',{status:'done',finished:'2012-05-03',times:1,parts:[{number:1,title:'',episodes:8,rating:null,owned:true}]}),
  work(5,'book','No date',{status:'done',rating:6,times:1,owned:['Paperback','EPUB'],fields:{pages:1300}}),
  work(6,'book','No pages',{status:'done',finished:'2021',times:1}),
  work(7,'book','Being read',{status:'doing',fields:{pages:500,page:200}}),
  work(8,'comic','A bare title',{status:'done',times:1})];

 test('Finished by type and by year, rating, hours, pages and formats',async({page})=>{
  await open(page,{hash:'#stats',...server({all:counted()})});
  await expect(tabs(page,'Stats')).toHaveAttribute('aria-current','page');
  expect(await titles(page)).toEqual(['Finished by type','Finished per year','Average rating','Hours of film watched','Pages read','Formats owned']);
  expect(await rows(page,'Finished by type')).toEqual([['Films','2'],['Series','1'],['Books','2'],['Comics','1']]);
  expect(await rows(page,'Finished per year')).toEqual([['2012','2'],['2021','2'],['No date','2']]);
  // Eight, nine and six: the unrated ones are left out.
  await expect(section(page,'Average rating')).toContainText('7.67 out of 10');
  await expect(section(page,'Average rating')).toContainText('From 3 rated works.');
  await expect(section(page,'Hours of film watched')).toContainText('5 hours');
  await expect(section(page,'Hours of film watched')).toContainText('Based on 1 of 2 films.');
  await expect(section(page,'Pages read')).toContainText('1,300 pages');
  await expect(section(page,'Pages read')).toContainText('Based on 1 of 2 books.');
  expect(await rows(page,'Formats owned')).toEqual([['Blu-ray','2'],['DVD','1'],['EPUB','1'],['Paperback','1']]);
  await expect(section(page,'Formats owned')).toContainText('Owned 4 of 8');
 });

 test('The type filter applies, and a section without data is left out',async({page})=>{
  await open(page,{hash:'#stats',...server({all:counted()})});
  await kind(page,'Books').click();
  expect(await titles(page)).toEqual(['Finished by type','Finished per year','Average rating','Pages read','Formats owned']);
  expect(await rows(page,'Finished by type')).toEqual([['Books','2']]);
  await expect(section(page,'Average rating')).toContainText('6 out of 10');
  await expect(section(page,'Average rating')).toContainText('From 1 rated work.');
  await expect(section(page,'Formats owned')).toContainText('Owned 1 of 3');
  await kind(page,'Comics').click();
  expect(await titles(page)).toEqual(['Finished by type','Finished per year']);
  expect(await rows(page,'Finished per year')).toEqual([['No date','1']]);
 });

 test('No figure at all says so',async({page})=>{
  await open(page,{hash:'#stats',get:()=>({json:library({works:[work(1,'film','To see')]})})});
  await expect(view(page,'stats')).toContainText('No figures yet.');
  await expect(view(page,'stats').locator('section')).toHaveCount(0);
 });
});

test.describe("What's next?",()=>{
 const AWK='Say "Yes" #1 <b>100%</b>';
 // To discover: two films (one of 117 minutes), a series and an owned book; no other work has that status.
 const more=()=>[...works(),work(12,'film','Alien',{year:1979,genres:['Science fiction'],fields:{runtime:117}})];
 const won=page=>view(page,'draw').locator('#won');
 const pull=page=>view(page,'draw').getByRole('button',{name:/^Draw/});
 const select=(page,name)=>view(page,'draw').getByRole('combobox',{name});
 // Draws many times and gives the titles that came out, in order.
 async function draws(page,times){
  const out=[];
  for(let i=0;i<times;i++){await pull(page).click();out.push(await won(page).getByRole('heading').textContent())}
  return out;
 }
 const seen=async(page,times=24)=>[...new Set(await draws(page,times))].sort();
 const still=async(page,options)=>{await page.emulateMedia({reducedMotion:'reduce'});return open(page,{hash:'#draw',...options})};

 test('The draw takes only works to discover',async({page})=>{
  await still(page,server({all:more()}));
  await expect(tabs(page,"What's next?")).toHaveAttribute('aria-current','page');
  await expect(view(page,'draw')).toContainText('4 works to discover');
  expect(await seen(page,30)).toEqual(['Alien','Dune',AWK,'The Office']);
 });

 test('Type, genre and ownership narrow the draw',async({page})=>{
  await still(page,server({all:more()}));
  await select(page,'Genre').selectOption('Comedy');
  expect(await seen(page)).toEqual([AWK,'The Office']);
  await select(page,'Genre').selectOption('');
  await select(page,'Owned').selectOption({label:'Owned'});
  expect(await seen(page,3)).toEqual(['Dune']);
  await select(page,'Owned').selectOption({label:'Not owned'});
  expect(await seen(page)).toEqual(['Alien',AWK,'The Office']);
  await kind(page,'Series').click();
  expect(await seen(page,3)).toEqual(['The Office']);
  await expect(won(page)).toContainText('The Office');
  // What was drawn for other choices does not stay.
  await kind(page,'Books').click();
  await expect(won(page)).toBeEmpty();
 });

 test('The longest runtime is for films only, and leaves out a film without one',async({page})=>{
  await still(page,server({all:more()}));
  await expect(select(page,'Longest runtime')).toHaveCount(0);
  await kind(page,'Films').click();
  expect(await select(page,'Longest runtime').locator('option').allTextContents()).toEqual(['Any','90 min','2 h','2 h 30']);
  await select(page,'Longest runtime').selectOption({label:'2 h'});
  await expect(view(page,'draw')).toContainText('1 work to discover');
  expect(await seen(page,3)).toEqual(['Alien']);
  await select(page,'Longest runtime').selectOption({label:'90 min'});
  await expect(view(page,'draw')).toContainText('Nothing to discover with these filters.');
  await expect(pull(page)).toBeDisabled();
  await expect(won(page)).toBeEmpty();
  await kind(page,'All').click();
  await expect(view(page,'draw')).toContainText('4 works to discover');
 });

 test('The same work is not drawn twice in a row',async({page})=>{
  await still(page,server({all:more()}));
  await select(page,'Genre').selectOption('Comedy');
  const out=await draws(page,8);
  out.slice(1).forEach((title,i)=>expect(title,out.join(', ')).not.toBe(out[i]));
 });

 test('Open, Start now and Add to up next',async({page})=>{
  const posts=await still(page,server({all:more(),queue:[]}));
  await kind(page,'Series').click();
  await pull(page).click();
  await won(page).getByRole('button',{name:'Open'}).click();
  await expect(dialog(page).getByLabel('Title',{exact:true})).toHaveValue('The Office');
  await page.keyboard.press('Escape');
  await expect(won(page).getByRole('button',{name:'Open'})).toBeFocused();
  await won(page).getByRole('button',{name:'Add to up next'}).focus();await page.keyboard.press('Enter');
  await expect(won(page)).toContainText('Already up next');
  await expect(won(page).getByRole('button',{name:'Open'})).toBeFocused();
  await won(page).getByRole('button',{name:'Start now'}).click();
  await expect(won(page)).toContainText('In progress');
  await expect(won(page).getByRole('button',{name:'Start now'})).toHaveCount(0);
  await expect(view(page,'draw')).toContainText('Nothing to discover with these filters.');
  expect(posts).toEqual([{op:'next',id:idOf(6)},{op:'status',id:idOf(6),status:'doing'}]);
 });

 test('Starting the only work of a genre keeps the genre and the result',async({page})=>{
  await still(page,server({all:[...works(),work(12,'film','Alien',{genres:['Horror']})]}));
  await select(page,'Genre').selectOption('Horror');
  await pull(page).click();
  await won(page).getByRole('button',{name:'Start now'}).click();
  await expect(won(page)).toContainText('In progress');
  await expect(select(page,'Genre')).toHaveValue('Horror');
  await expect(view(page,'draw')).toContainText('Nothing to discover with these filters.');
 });

 test('A refused start says why and keeps the result',async({page})=>{
  const mock=server({all:more()});
  await still(page,{get:mock.get,post:()=>refuse(404,'This work no longer exists.')});
  await pull(page).click();
  const title=await won(page).getByRole('heading').textContent();
  await won(page).getByRole('button',{name:'Start now'}).click();
  await expect(view(page,'draw').getByRole('alert')).toContainText('This work no longer exists.');
  await expect(won(page).getByRole('heading')).toHaveText(title);
  expect(mock.state.loads).toBe(1);
 });

 test('The reel turns, and with reduced motion the result shows at once',async({page})=>{
  await open(page,{hash:'#draw',...server({all:more()})});
  await pull(page).click();
  await expect(view(page,'draw').locator('.reel')).toHaveClass(/spinning/);
  await expect(pull(page)).toBeDisabled();
  await expect(won(page).getByRole('heading')).toHaveCount(0);
  await expect(won(page).getByRole('heading')).toBeVisible({timeout:9000});
  await expect(view(page,'draw').locator('.reel')).not.toHaveClass(/spinning/);
  await page.emulateMedia({reducedMotion:'reduce'});
  await pull(page).click();
  await expect(won(page).getByRole('heading')).toBeVisible({timeout:500});
  await expect(view(page,'draw').locator('.reel')).not.toHaveClass(/spinning/);
 });

 test('A filter changed while the reel turns stops it',async({page})=>{
  await open(page,{hash:'#draw',...server({all:more()})});
  await pull(page).click();
  await kind(page,'Books').click();
  await expect(view(page,'draw').locator('.reel')).not.toHaveClass(/spinning/);
  await expect(pull(page)).toBeEnabled();
  await page.waitForTimeout(6500);
  await expect(won(page)).toBeEmpty();
 });
});

test.describe('Look and access of the views',()=>{
 const NAMES=['In progress','Up next','Timeline','Stats',"What's next?"];
 const LONG='Supercalifragilisticexpialidocious'.repeat(3);
 // Something in every view: long titles, many years, a work without date, a queue of each type.
 const full=()=>{
  const all=[...works(),work(12,'film',LONG,{year:1979,status:'done',rating:7,times:1,fields:{runtime:117}}),
   work(13,'book',LONG,{status:'doing',fields:{pages:300}}),work(14,'comic','A bare title',{status:'done',times:1}),
   work(15,'series',LONG,{year:2019,status:'doing',step:'+1 episode'}),work(16,'film','Alien',{year:1979,cover:COVER,fields:{runtime:117}})];
  for(let y=1900;y<1990;y+=3)all.push(work(y,'book',`Old book ${y}`,{year:y,status:'done',finished:String(y),times:1,owned:['Hardcover']}));
  return server({all,queue:[2,16,8,6].map(idOf)});
 };
 // Goes through the five views, with their messages and a drawn work, and calls check(where) on each state.
 async function tour(page,check){
  for(const name of NAMES){
   await tabs(page,name).click();await expect(tabs(page,name)).toHaveAttribute('aria-current','page');
   await check(name);
  }
  await view(page,'draw').getByRole('button',{name:/^Draw/}).click();
  await expect(view(page,'draw').locator('#won h2')).toBeVisible();
  await check('drawn');
  await tabs(page,'Timeline').click();await view(page,'timeline').getByRole('button',{name:'Release year'}).click();
  await check('release years');
  await tabs(page,'In progress').click();
  await view(page,'progress').getByLabel('Page of Piranesi').fill('999');
  await view(page,'progress').getByRole('button',{name:'Save page, Piranesi'}).click();
  await check('refused page');
  await view(page,'progress').getByLabel('Page of Piranesi').fill('120');
 }
 const start=async(page,options={})=>{await page.emulateMedia({reducedMotion:'reduce'});return open(page,{hash:'#progress',...full(),...options})};

 test('Text keeps a contrast of 4.5',async({page})=>{
  await start(page);
  const low=[];
  await tour(page,async where=>{for(const x of await contrasts(page,'body *'))if(x.ratio<4.5)low.push(where+' | '+x.text+' | '+x.ratio.toFixed(2))});
  expect([...new Set(low)]).toEqual([]);
 });

 test('Nothing on screen or in the names is in French',async({page})=>{
  await start(page);
  const french=/[àâçèêëîïôûùœ«»]|\b(jeux?|mes|tous|tout|afficher|fermer|ajouter|chercher|enregistrer|annuler|supprimer|titre|livres?|aucune?|sans|avec|une?|des|les|sur|terminer?)\b/i;
  const found=[];
  await tour(page,async where=>{
   const texts=await page.evaluate(()=>[document.body.innerText,...[...document.querySelectorAll('[aria-label],[title],[placeholder],option,.sr')].flatMap(n=>[n.getAttribute('aria-label'),n.getAttribute('title'),n.getAttribute('placeholder'),n.textContent])].filter(Boolean));
   found.push(...texts.filter(t=>french.test(t)).map(t=>where+' | '+t.slice(0,60)));
  });
  expect(found).toEqual([]);
 });

 for(const width of [375,700,800,1000])test(`Nothing goes past the sides at ${width} px wide`,async({page})=>{
  await page.setViewportSize({width,height:800});
  await start(page);
  const wide=[];
  // The page itself, and whatever sticks out of it without being in a box that scrolls or clips.
  await tour(page,async where=>wide.push(...await page.evaluate(where=>{
   const root=document.documentElement,out=root.scrollWidth>root.clientWidth+1?[where+' | page '+root.scrollWidth+' > '+root.clientWidth]:[];
   const clipped=n=>{for(let p=n.parentElement;p&&p!==document.body;p=p.parentElement)if(window.getComputedStyle(p).overflowX!=='visible')return true;return false};
   return out.concat([...document.querySelectorAll('header *, main *')].filter(n=>n.getClientRects().length&&n.getBoundingClientRect().right>root.clientWidth+1&&!clipped(n)).map(n=>where+' | '+(n.getAttribute('class')||n.tagName)).slice(0,3));
  },where)));
  expect([...new Set(wide)]).toEqual([]);
 });

 test('No transition or animation is left with reduced motion',async({page})=>{
  await start(page);
  const moving=[];
  await tour(page,async where=>moving.push(...await page.evaluate(where=>[...document.querySelectorAll('*')].filter(n=>[null,'::before'].some(pseudo=>{
   const s=window.getComputedStyle(n,pseudo);return s.transitionDuration.split(', ').some(v=>parseFloat(v))||s.animationName!=='none';
  })).map(n=>where+' | '+(n.id||n.getAttribute('class')||n.tagName)),where)));
  expect(moving).toEqual([]);
 });

 test('The five views work with the keyboard only',async({page})=>{
  await page.emulateMedia({reducedMotion:'reduce'});
  const posts=await open(page,server({queue:[2,8].map(idOf)}));
  await expect(page.locator('#out .card')).toHaveCount(11);
  const press=async(...all)=>{for(const key of all)await page.keyboard.press(key)};
  const tabTo=async target=>{for(let i=0;i<80;i++){if(await target.evaluate(n=>n===document.activeElement))return;await press('Tab')}throw new Error('Not reached with Tab')};
  const go=async name=>{await tabs(page,name).focus();await press('Enter');await expect(tabs(page,name)).toHaveAttribute('aria-current','page')};
  await go('In progress');
  await tabTo(view(page,'progress').getByRole('button',{name:'+1 episode, Severance'}));await press('Enter');
  await expect.poll(()=>posts.length).toBe(1);
  await go('Up next');
  await tabTo(view(page,'next').getByRole('button',{name:/^Move .* later$/}).first());await press('Space');
  await expect.poll(()=>ids(page,'next')).toEqual([8,2]);
  await go('Timeline');
  await tabTo(view(page,'timeline').getByRole('button',{name:'Release year'}));await press('Enter');
  await expect(view(page,'timeline').getByRole('button',{name:'Release year'})).toHaveAttribute('aria-pressed','true');
  // One tab stop for the whole chart, then the arrows.
  await tabTo(view(page,'timeline').locator('[data-id]').first());await press('ArrowRight','Enter');
  await expect(dialog(page)).toBeVisible();await press('Escape');
  await expect(view(page,'timeline').locator('[data-id]').nth(1)).toBeFocused();
  await go('Stats');
  await expect(view(page,'stats').getByRole('heading',{level:1})).toBeVisible();
  await go("What's next?");
  await tabTo(view(page,'draw').getByRole('button',{name:/^Draw/}));await press('Enter');
  await tabTo(view(page,'draw').getByRole('button',{name:'Open'}));await press('Enter');
  await expect(dialog(page)).toBeVisible();
 });
});

test('Albums are counted in the timeline, the stats and What\u2019s next?',async({page})=>{
 const albums=[work(20,'music','Heard',{year:1959,status:'done',finished:'2021',rating:9,times:1,owned:['CD']}),work(21,'music','Waiting',{year:1973,owned:['Vinyl'],fields:{artist:'Made up band'}})];
 await open(page,{hash:'#timeline',...server({all:albums})});
 await expect(view(page,'timeline').locator('.key')).toHaveText('Music');
 await tabs(page,'Stats').click();
 await expect(view(page,'stats').locator('.line').first()).toContainText('Music1');
 await page.evaluate(()=>{window.location.hash='draw'});
 await kind(page,'Music').click();
 await expect(page.locator('#dcount')).toHaveText('1 work to discover');
 await page.getByRole('button',{name:'Draw a work'}).click();
 await expect(page.locator('#won')).toContainText('Album · 1973 · Made up band',{timeout:10000});
});
