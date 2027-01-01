import {test,expect} from '@playwright/test';
import {openHome} from './dashboard-settings.js';
import {contrasts} from './contrast.js';

// The Planner and Tasks tiles, against a mocked Planner on a fixed day: Friday 25 December 2026, 10:00.
const event=(id,title,start,end,extra={})=>({id,title,occurrence_start:start,occurrence_end:end,start,end,all_day:0,repeat:'none',category:'',...extra});
const EVENTS=[
 event('past','Breakfast','2026-12-25T08:00','2026-12-25T09:00'),
 event('a','Lunch with <b>Sam</b>','2026-12-25T12:30','2026-12-25T14:00'),
 event('b','Call the vet','2026-12-25T18:00','2026-12-25T18:30'),
 event('c','Holiday','2026-12-26T00:00','2026-12-27T00:00',{all_day:1}),
 event('d','New Year party','2026-12-31T21:00','2026-12-31T23:00'),
 event('e','Dentist','2027-01-12T09:00','2027-01-12T10:00')
];
const task=(id,title,due,done=0,priority='normal')=>({id,title,due,done,priority,category:'',steps:[],kind:'task'});
const TASKS=()=>[
 task('t1','Water the plants','2026-12-25',0,'high'),
 task('t2','Send <i>cards</i>','2026-12-20'),
 task('t3','Book the train','2027-01-04'),
 task('t4','Read a book',''),
 task('t5','Old chore','2026-12-01',1),
 task('t6','Wrap presents','2026-12-27'),
 task('t7','Sweep','2026-12-24',0,'low')
];

async function mock(page,{events=EVENTS,tasks=TASKS(),more=false}={}){
 const state={events,tasks,more,fail:false,refuse:'',gets:[],posts:[]};
 await page.route(url=>url.pathname==='/api/planner',async route=>{
  const request=route.request(),query=new URL(request.url()).searchParams,mode=query.get('mode');
  if(request.method()==='POST'){
   const data=request.postDataJSON();state.posts.push(data);
   if(state.refuse)return route.fulfill({status:400,json:{error:{code:'planner',message:state.refuse}}});
   if(data.op==='save'){state.tasks.unshift(task('n'+state.tasks.length,data.title,''));return route.fulfill({json:{ok:true}})}
   for(const t of state.tasks)if(t.id===data.id)t.done=Number(data.done);
   return route.fulfill({json:{ok:true,id:data.id}});
  }
  state.gets.push(Object.fromEntries(query));
  if(state.fail)return route.fulfill({status:503,json:{}});
  const counts={open:state.tasks.filter(t=>!t.done).length,due:state.tasks.filter(t=>!t.done&&t.due&&t.due<='2026-12-25').length};
  if(mode==='calendar'){
   const start=query.get('start'),end=query.get('end');
   return route.fulfill({json:{events:state.events.filter(e=>e.occurrence_start<end+'T00:00'&&e.occurrence_end>start+'T00:00'),tasks:[],projects:[],summary:{events:0,next:null,reminders:[],...counts}}});
  }
  if(mode==='tasks'){
   const status=query.get('status'),items=state.tasks.filter(t=>status==='all'||Boolean(t.done)===(status==='done'));
   return route.fulfill({json:{items,more:state.more,projects:[],categories:[],summary:counts}});
  }
  if(mode==='tasks_summary')return route.fulfill({json:counts});
  return route.fulfill({json:{events:0,next:null,reminders:[],...counts}});
 });
 return state;
}
const layout=(sizes,sides={})=>page=>page.addInitScript(([rows])=>{
 if(!localStorage.getItem('vi.dashboard.layout.v2'))localStorage.setItem('vi.dashboard.layout.v2',JSON.stringify(rows));
},[Object.entries(sizes).map(([id,size])=>({id,size,side:sides[id]||'right'}))]);
const tile=(page,id)=>page.locator('[data-widget='+id+']');
async function open(page,sizes,options){
 const state=await mock(page,options);
 if(sizes)await layout(sizes)(page);
 await openHome(page);
 await expect(tile(page,'planner')).toHaveAttribute('data-state',options?.fail?'error':'ready');
 await expect(tile(page,'tasks')).toHaveAttribute('data-state',options?.fail?'error':'ready');
 return state;
}
// Nothing of a tile may be cut off.
async function fits(page,id){
 expect(await tile(page,id).locator('.dw-body').evaluate(n=>n.scrollHeight-n.clientHeight),id+' overflows').toBeLessThanOrEqual(1);
}
const day=(page,name)=>tile(page,'planner').getByRole('button',{name:new RegExp('day,? '+name)});
const read=(state,mode)=>state.gets.filter(g=>g.mode===mode).at(-1);
const items=(page,id)=>tile(page,id).getByRole('listitem');

let errors;
test.beforeEach(async({page})=>{
 errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.clock.setFixedTime(new Date(2026,11,25,10,0));
});
test.afterEach(async()=>{expect(errors).toEqual([])});

test('Medium: the three next events and three tasks to tick',async({page})=>{
 const state=await open(page);
 await expect(items(page,'planner')).toHaveText([/Today 12:30.*Lunch with <b>Sam<\/b>/,/Today 18:00.*Call the vet/,/Tomorrow.*Holiday/]);
 await expect(tile(page,'planner').locator('b')).toHaveCount(0);
 await expect(tile(page,'planner').getByRole('button',{name:'Open planner',exact:true})).toBeVisible();
 await expect(items(page,'tasks')).toHaveCount(3);
 await expect(tile(page,'tasks').getByRole('checkbox')).toHaveCount(3);
 await expect(tile(page,'tasks').getByRole('checkbox',{name:'Complete Water the plants',exact:true})).not.toBeChecked();
 await expect(tile(page,'tasks').locator('i')).toHaveCount(0);
 const box=await tile(page,'tasks').boundingBox(),field=await tile(page,'tasks').getByRole('textbox',{name:'New task'}).boundingBox();
 expect(box.y+box.height-field.y-field.height).toBeLessThanOrEqual(18);
 await fits(page,'planner');await fits(page,'tasks');
 expect(state.gets).toContainEqual({mode:'calendar',day:'2026-12-25',start:'2026-12-25',end:'2027-02-05'});
 expect(state.gets).toContainEqual({mode:'tasks',day:'2026-12-25',status:'open',page:'0'});
});

test('Small: the next event, and what is open and due',async({page})=>{
 await open(page,{planner:'small',tasks:'small'});
 await expect(tile(page,'planner').locator('.dw-body')).toHaveText('12:30 · Lunch with <b>Sam</b>');
 await expect(tile(page,'tasks').locator('.dw-body')).toHaveText('6 open · 3 due');
 await expect(tile(page,'planner').getByRole('button',{name:'Open planner',exact:true})).toHaveCount(0);
 expect(await tile(page,'tasks').locator('.dw-text').evaluate(n=>n.scrollWidth-n.clientWidth)).toBeLessThanOrEqual(0);
 await fits(page,'planner');await fits(page,'tasks');
});

test('Large Planner: the month, the chosen day and adding an event',async({page})=>{
 const state=await open(page,{planner:'large'});
 const planner=tile(page,'planner');
 await expect(planner.getByRole('group',{name:'December 2026'})).toBeVisible();
 await expect(planner.locator('.dw-weekday').first()).toHaveText('Mo');
 await expect(day(page,'25 December 2026')).toHaveAttribute('aria-pressed','true');
 await expect(items(page,'planner')).toHaveText([/08:00.*Breakfast/,/12:30.*Lunch/,/18:00.*Call the vet/]);
 await fits(page,'planner');
 expect(state.gets).toContainEqual({mode:'calendar',day:'2026-12-25',start:'2026-11-30',end:'2027-01-11'});
 await day(page,'31 December 2026, has events').click();
 await expect(items(page,'planner')).toHaveText([/21:00.*New Year party/]);
 // The keyboard stays on the chosen day once the tile is drawn again.
 await expect(day(page,'31 December 2026')).toBeFocused();
 await day(page,'29 December 2026').click();
 await expect(planner).toContainText('Nothing scheduled.');
 await planner.getByRole('button',{name:'Next month'}).click();
 await expect(planner.getByRole('group',{name:'January 2027'})).toBeVisible();
 await expect(planner.getByRole('button',{name:'Next month'})).toBeFocused();
 await expect(day(page,'1 January 2027')).toHaveAttribute('aria-pressed','true');
 expect(read(state,'calendar')).toMatchObject({start:'2026-12-28',end:'2027-02-08'});
 await day(page,'12 January 2027, has events').click();
 await expect(items(page,'planner')).toHaveText([/09:00.*Dentist/]);
 await planner.getByRole('button',{name:'+ Event',exact:true}).click();
 const dialog=page.getByRole('dialog',{name:'Planner & Tasks'});
 await expect(dialog.getByRole('heading',{name:'New event'})).toBeVisible();
 await expect(dialog.locator('input[name=start]')).toHaveValue('2027-01-12T09:00');
 await dialog.getByRole('button',{name:'Close Planner'}).click();
 await expect(planner.getByRole('group',{name:'January 2027'})).toBeVisible();
 await planner.getByRole('button',{name:'Previous month'}).click();
 await expect(day(page,'25 December 2026')).toHaveAttribute('aria-pressed','true');
});

test('Large Tasks: the filters and adding a task',async({page})=>{
 const state=await open(page,{tasks:'large'});
 const tasks=tile(page,'tasks'),filter=name=>tasks.getByRole('group',{name:'Show'}).getByRole('button',{name,exact:true});
 await expect(filter('All')).toHaveAttribute('aria-pressed','true');
 // Open tasks first, so that the ticked ones do not take their place.
 await expect(items(page,'tasks')).toHaveText([/Water the plants/,/Send <i>cards<\/i>/,/Book the train/,/Read a book/,/Wrap presents/]);
 expect(read(state,'tasks')).toMatchObject({status:'all'});
 await fits(page,'tasks');
 await filter('Today').click();
 await expect(items(page,'tasks')).toHaveText([/Send.*Overdue/,/Sweep.*Overdue/,/Water the plants.*Due today/]);
 await expect(filter('Today')).toBeFocused();
 await filter('Upcoming').click();
 await expect(items(page,'tasks')).toHaveText([/Wrap presents.*27 Dec/,/Book the train.*4 Jan/]);
 expect(read(state,'tasks')).toMatchObject({status:'open'});
 await filter('Done').click();
 await expect(items(page,'tasks')).toHaveText([/Old chore/]);
 await expect(tasks.getByRole('checkbox',{name:'Complete Old chore'})).toBeChecked();
 expect(read(state,'tasks')).toMatchObject({status:'done'});
 await expect(tasks).not.toContainText('Only the first 100 tasks');
 await tasks.getByRole('button',{name:'+ Task',exact:true}).click();
 const dialog=page.getByRole('dialog',{name:'Tasks',exact:true});
 await expect(dialog.getByRole('heading',{name:'New task'})).toBeVisible();
});

test('Today and Upcoming say when the first page is not enough',async({page})=>{
 await open(page,{tasks:'large'},{more:true});
 const tasks=tile(page,'tasks');
 await expect(tasks).not.toContainText('Only the first 100 tasks');
 await tasks.getByRole('button',{name:'Upcoming',exact:true}).click();
 await expect(tasks).toContainText('Only the first 100 tasks are sorted here.');
 await fits(page,'tasks');
 await expect(tasks.getByRole('button',{name:'Open tasks',exact:true})).toHaveCount(0);
 await tasks.getByRole('button',{name:'Open Tasks',exact:true}).click();
 await expect(page.getByRole('dialog',{name:'Tasks',exact:true})).toBeVisible();
});

test('Ticking a task saves it and reads Planner again',async({page})=>{
 const state=await open(page);
 const tasks=tile(page,'tasks'),calendars=()=>state.gets.filter(g=>g.mode==='calendar').length;
 const before=calendars();
 await tasks.getByRole('checkbox',{name:'Complete Water the plants'}).focus();
 await page.keyboard.press('Space');
 await expect(tasks.getByRole('checkbox',{name:'Complete Water the plants'})).toHaveCount(0);
 expect(state.posts).toEqual([{op:'complete',id:'t1',done:true}]);
 await expect.poll(calendars).toBeGreaterThan(before);
 // The keyboard stays in the tile.
 await expect.poll(()=>page.evaluate(()=>document.activeElement.closest('[data-widget]')?.dataset.widget)).toBe('tasks');
 await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('A task that cannot be saved stays as it was, with the reason',async({page})=>{
 const state=await open(page);
 state.refuse='Select an active task.';
 const box=tile(page,'tasks').getByRole('checkbox',{name:'Complete Water the plants'});
 await box.click();
 await expect(page.locator('#toast')).toHaveText('Select an active task.');
 await expect(box).not.toBeChecked();
});

test('A new size from the tile menu brings its own content',async({page})=>{
 await open(page);
 const planner=tile(page,'planner');
 await planner.hover();
 await planner.getByRole('button',{name:'More actions for Planner'}).click();
 await page.getByRole('menuitemradio',{name:'Large'}).click();
 await expect(planner.getByRole('group',{name:'December 2026'})).toBeVisible();
 await expect(items(page,'planner')).toHaveCount(3);
 await planner.hover();
 await planner.getByRole('button',{name:'More actions for Planner'}).click();
 await page.getByRole('menuitemradio',{name:'Small'}).click();
 await expect(planner.locator('.dw-body')).toHaveText(/^12:30/);
});

test('With nothing in it, each tile invites to add something',async({page})=>{
 await open(page,null,{events:[],tasks:[]});
 await expect(tile(page,'planner')).toContainText('No upcoming events.');
 await expect(tile(page,'tasks')).toContainText('No open tasks.');
 await expect(tile(page,'tasks').getByRole('textbox',{name:'New task'})).toBeVisible();
 await tile(page,'planner').getByRole('button',{name:'+ Event',exact:true}).click();
 await expect(page.getByRole('heading',{name:'New event'})).toBeVisible();
 await fits(page,'planner');await fits(page,'tasks');
});

test('When the Planner cannot be read, Retry reads it again',async({page})=>{
 const state=await mock(page);state.fail=true;
 await openHome(page);
 for(const id of ['planner','tasks']){
  await expect(tile(page,id)).toHaveAttribute('data-state','error');
  await expect(tile(page,id).locator('.dw-body')).toHaveText('Data unavailable.');
 }
 state.fail=false;
 for(const id of ['planner','tasks']){
  await tile(page,id).getByRole('button',{name:'Retry'}).click();
  await expect(tile(page,id)).toHaveAttribute('data-state','ready');
  await expect(items(page,id)).toHaveCount(3);
 }
});

test('A task saved by the real Planner can be ticked from the tile',async({page})=>{
 test.skip(!!process.env.VI_STUDIO_URL,'Requires isolated test database.');
 await openHome(page);
 const headers={Origin:new URL(page.url()).origin},title='Tile tick '+Date.now();
 const post=data=>page.request.post('/api/planner',{headers,data});
 // High priority and long overdue: first of the list, whatever other tests left.
 const {id}=await (await post({op:'save',kind:'task',title,priority:'high',due:'1901-01-01'})).json();
 await page.reload();
 await tile(page,'tasks').getByRole('checkbox',{name:'Complete '+title,exact:true}).check();
 await expect(tile(page,'tasks').getByRole('checkbox',{name:'Complete '+title,exact:true})).toHaveCount(0);
 const saved=await (await page.request.get('/api/planner?mode=item&day=2026-12-25&id='+id)).json();
 expect(saved.item.done).toBe(1);
 expect((await post({op:'delete',id})).ok()).toBeTruthy();
});

test('Planner and Tasks at the three sizes',async({page})=>{
 const state=await mock(page);
 await layout({planner:'small',tasks:'small',weather:'small',writer:'small',loulou:'small',game:'small'},{tasks:'left',weather:'left',writer:'left',loulou:'left'})(page);
 await openHome(page);
 for(const [size,name] of [['small','Small'],['medium','Medium'],['large','Large']]){
  for(const id of ['planner','tasks']){
   const title=id==='planner'?'Planner':'Tasks';
   await tile(page,id).hover();
   await tile(page,id).getByRole('button',{name:'More actions for '+title}).click();
   await page.getByRole('menuitemradio',{name}).click();
   await expect(tile(page,id)).toHaveAttribute('data-size',size);
   await expect(tile(page,id)).toHaveAttribute('data-state','ready');
  }
  await fits(page,'planner');await fits(page,'tasks');
  const found=await contrasts(page);
  expect(found.filter(r=>/^(planner|tasks)/.test(r.text)&&r.ratio<4.5),size).toEqual([]);
  await page.evaluate(()=>document.activeElement.blur());
  await page.mouse.move(0,0);
  await page.waitForTimeout(500);
  await page.screenshot({path:'artifacts/dashboard-etape-5-'+size+'.png'});
 }
 expect(state.posts).toEqual([]);
});

test('A month of six weeks and a full day still fit in the Large tile',async({page})=>{
 // November 2026 starts on a Sunday.
 const events=[1,2,3,4,5].map(n=>event('n'+n,'A long appointment name number '+n,'2026-11-01T0'+n+':00','2026-11-01T1'+n+':00'));
 await open(page,{planner:'large'},{events});
 await tile(page,'planner').getByRole('button',{name:'Previous month'}).click();
 await expect(tile(page,'planner').locator('.dw-day')).toHaveCount(42);
 await expect(tile(page,'planner')).toContainText('+2 more');
 await expect(tile(page,'planner').getByRole('button',{name:'+ Event',exact:true})).toBeInViewport({ratio:1});
 await fits(page,'planner');
});

test('The month and the filter outlast the redraw of start-up, not a return to the Dashboard',async({page})=>{
 await open(page,{planner:'large',tasks:'large'},{events:EVENTS});
 const planner=tile(page,'planner'),done=tile(page,'tasks').getByRole('button',{name:'Done',exact:true});
 await planner.getByRole('button',{name:'Next month'}).click();
 await done.click();
 // What the page does once its services have answered.
 await page.evaluate(()=>window.refreshDashboardWidgets());
 await expect(planner.getByRole('group',{name:'January 2027'})).toBeVisible();
 await expect(done).toHaveAttribute('aria-pressed','true');
 await page.locator('#primary-nav [data-route=writer]').click();
 await page.locator('#primary-nav [data-route=dashboard]').click();
 await expect(planner.getByRole('group',{name:'December 2026'})).toBeVisible();
});

const newTaskField=page=>tile(page,'tasks').getByRole('textbox',{name:'New task'});

test('Medium: a task is added from the tile',async({page})=>{
 const state=await open(page);
 await newTaskField(page).fill('Buy milk');
 await newTaskField(page).press('Enter');
 await newTaskField(page).press('Enter');
 await expect(tile(page,'tasks').getByRole('list',{name:'Open tasks'}).getByRole('listitem').filter({hasText:'Buy milk'})).toHaveCount(1);
 await expect(newTaskField(page)).toHaveValue('');
 await expect(page.locator('#toast')).toHaveText('Task added');
 expect(state.posts).toEqual([{op:'save',kind:'task',title:'Buy milk'}]);
 await expect(page.getByRole('dialog')).toHaveCount(0);
 await expect(tile(page,'tasks').getByRole('button',{name:'Open tasks',exact:true})).toHaveCount(0);
 await expect(tile(page,'tasks').getByRole('button',{name:'+ Task',exact:true})).toHaveCount(0);
});

test('Medium: an empty title adds nothing, and a refused one stays typed',async({page})=>{
 const state=await open(page);
 await newTaskField(page).fill('   ');
 await newTaskField(page).press('Enter');
 state.refuse='Enter a title.';
 await newTaskField(page).fill('Buy milk');
 await newTaskField(page).press('Enter');
 await expect(page.locator('#toast')).toHaveText('Enter a title.');
 await expect(newTaskField(page)).toHaveValue('Buy milk');
 expect(state.posts).toHaveLength(1);
});

test('Medium: the tile does not overflow',async({page})=>{
 await open(page);
 await expect(newTaskField(page)).toBeVisible();
 await fits(page,'tasks');
});

const taskWindow=page=>page.getByRole('dialog',{name:'Tasks',exact:true});

test('The Tasks widget opens tasks alone',async({page})=>{
 await open(page);
 await tile(page,'tasks').getByRole('button',{name:'Open Tasks',exact:true}).click();
 const dialog=taskWindow(page);
 await expect(dialog).toBeVisible();
 await expect(dialog.getByRole('button',{name:'All tasks',exact:true})).toBeVisible();
 for(const name of ['Open','Completed','Archive'])await expect(dialog.locator('.pl-toolbar').getByRole('button',{name,exact:true})).toBeVisible();
 for(const name of ['Calendar','Missed','History','Import ICS'])await expect(dialog.getByRole('button',{name,exact:true})).toHaveCount(0);
 await expect(dialog.getByRole('link',{name:'Export ICS'})).toHaveCount(0);
 expect((await dialog.boundingBox()).width).toBeLessThanOrEqual(560);
 await dialog.getByRole('button',{name:'Close Tasks'}).click();
 await expect(dialog).toHaveCount(0);
 await tile(page,'planner').getByRole('button',{name:'Open planner',exact:true}).click();
 await expect(page.getByRole('dialog',{name:'Planner & Tasks'}).getByRole('button',{name:'Calendar',exact:true})).toBeVisible();
});

test('The Large tile adds a task in the same small window',async({page})=>{
 await open(page,{tasks:'large'});
 await tile(page,'tasks').getByRole('button',{name:'+ Task',exact:true}).click();
 await expect(taskWindow(page).getByRole('heading',{name:'New task'})).toBeVisible();
});

test('The small Tasks window, with a task being written',async({page})=>{
 await open(page);
 await tile(page,'tasks').getByRole('button',{name:'Open Tasks',exact:true}).click();
 await taskWindow(page).getByRole('button',{name:'+ Task',exact:true}).click();
 await expect(taskWindow(page).getByRole('heading',{name:'New task'})).toBeVisible();
 expect(await taskWindow(page).evaluate(n=>n.scrollWidth-n.clientWidth)).toBeLessThanOrEqual(0);
 await page.screenshot({path:'artifacts/tasks-window.png'});
});
