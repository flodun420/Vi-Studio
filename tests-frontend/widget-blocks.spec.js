import {test,expect} from '@playwright/test';

let errors;
test.beforeEach(async({page})=>{
 errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');
 // A place of its own, outside the Dashboard, and a record of what the buttons ask for.
 await page.evaluate(()=>{
  globalThis.ran=[];
  globalThis.draw=(blocks,actions=['act'])=>{
   document.querySelector('#bench')?.remove();
   const host=document.createElement('div');host.id='bench';
   host.append(window.viBlocks.render(blocks,{actions,run:(...args)=>globalThis.ran.push(args)}));
   document.body.prepend(host);
  };
  globalThis.refusal=(blocks,actions=['act'])=>{try{window.viBlocks.render(blocks,{actions});return ''}catch(e){return e.message}};
 });
});
test.afterEach(async()=>{expect(errors).toEqual([])});

const draw=(page,blocks,actions)=>page.evaluate(([b,a])=>globalThis.draw(b,a||undefined),[blocks,actions||null]);
const ran=page=>page.evaluate(()=>globalThis.ran);

test('Each block is drawn with a name a screen reader can use',async({page})=>{
 await draw(page,[
  {type:'value',value:'12°',label:'Now'},
  {type:'text',text:'A plain sentence.'},
  {type:'ring',value:30,max:100,label:'Words'},
  {type:'progress',value:2,max:5,label:'Goal'},
  {type:'stats',items:[{value:'3',label:'Walks'}]},
  {type:'bars',label:'Walk minutes',items:[{label:'Mon',value:12},{label:'Tue',value:0}]},
  {type:'forecast',label:'Next hours',items:[{label:'14:00',value:'8°',detail:'Rain 20%'}]},
  {type:'list',label:'Next events',items:[{title:'Dentist',detail:'Today 14:00'}]}
 ]);
 const bench=page.locator('#bench');
 await expect(bench).toContainText('12°');
 await expect(bench).toContainText('A plain sentence.');
 await expect(bench.getByRole('progressbar',{name:'Words'})).toHaveAttribute('aria-valuenow','30');
 await expect(bench.getByRole('progressbar',{name:'Goal'})).toHaveAttribute('value','2');
 await expect(bench.locator('dl')).toContainText('Walks');
 await expect(bench.getByRole('list',{name:'Walk minutes'}).getByRole('listitem')).toHaveText(['Mon: 12','Tue: 0']);
 await expect(bench.getByRole('list',{name:'Next hours'}).getByRole('listitem')).toContainText('Rain 20%');
 await expect(bench.getByRole('list',{name:'Next events'}).getByRole('listitem')).toContainText('Dentist');
});

test('Filters, a field, checkboxes and buttons ask for actions by name',async({page})=>{
 await draw(page,[
  {type:'tabs',label:'Show',selected:'a',action:'act',items:[{value:'a',label:'Today'},{value:'b',label:'Done'}]},
  {type:'field',name:'idea',label:'Your idea',placeholder:'Write here',maxlength:20,multiline:true},
  {type:'list',label:'Tasks',items:[{title:'Water plants',check:'act',value:'t1',done:false}]},
  {type:'buttons',items:[{label:'+ Task',action:'act',value:'new',primary:true}]}
 ]);
 const bench=page.locator('#bench');
 await expect(bench.getByRole('group',{name:'Show'}).getByRole('button',{name:'Today'})).toHaveAttribute('aria-pressed','true');
 await bench.getByRole('button',{name:'Done'}).click();
 await expect(bench.getByRole('textbox',{name:'Your idea'})).toHaveAttribute('maxlength','20');
 await bench.getByRole('checkbox',{name:'Complete Water plants'}).check();
 await bench.getByRole('button',{name:'+ Task'}).click();
 expect(await ran(page)).toEqual([['act','b'],['act','t1',true],['act','new']]);
});

test('A month starts on Monday, marks its events and can be browsed',async({page})=>{
 const month={type:'month',month:'2026-12',selected:'2026-12-25',today:'2026-12-24',marks:['2026-12-31'],previous:'act',next:'act',pick:'act'};
 await draw(page,[month]);
 const grid=page.locator('#bench').getByRole('group',{name:'December 2026'});
 await expect(grid.locator('.dw-weekday')).toHaveText(['Mo','Tu','We','Th','Fr','Sa','Su']);
 // Monday 30 November to Sunday 3 January.
 await expect(grid.locator('.dw-day')).toHaveCount(35);
 await expect(grid.locator('.dw-day').first()).toHaveText('30');
 await expect(grid.getByRole('button',{name:/^Friday,? 25 December 2026$/})).toHaveAttribute('aria-pressed','true');
 await expect(grid.getByRole('button',{name:/^Thursday,? 24 December 2026$/})).toHaveAttribute('aria-current','date');
 await grid.getByRole('button',{name:/^Thursday,? 31 December 2026, has events$/}).click();
 await grid.getByRole('button',{name:'Previous month'}).click();
 await grid.getByRole('button',{name:'Next month'}).click();
 expect(await ran(page)).toEqual([['act','2026-12-31'],['act','2026-12'],['act','2026-12']]);
});

test('Text that looks like HTML is shown as it is written',async({page})=>{
 const evil='<img src=x onerror="globalThis.hit=1"><b>bold</b>';
 await draw(page,[
  {type:'text',text:evil},{type:'value',value:evil,label:evil},
  {type:'list',label:evil,items:[{title:evil,detail:evil}]},
  {type:'buttons',items:[{label:evil,action:'act'}]}
 ]);
 const bench=page.locator('#bench');
 await expect(bench.locator('.dw-text')).toHaveText(evil);
 await expect(bench.getByRole('button')).toHaveText(evil);
 await expect(bench.locator('img,b')).toHaveCount(0);
 expect(await page.evaluate(()=>globalThis.hit)).toBeUndefined();
});

test('An unknown block, an invalid field or a forbidden action is refused',async({page})=>{
 const refused=[
  [{type:'html',text:'x'}],
  [{type:'text'}],
  [{type:'text',text:5}],
  [{type:'text',text:'x',html:'<b>'}],
  [{type:'text',text:'x'.repeat(2001)}],
  [{type:'ring',value:1,max:0,label:'x'}],
  [{type:'progress',value:'1',max:2,label:'x'}],
  [{type:'list',items:'nothing'}],
  [{type:'list',items:[{title:'x',check:'other',value:'1'}]}],
  [{type:'buttons',items:[{label:'x',action:'other'}]}],
  [{type:'buttons',items:[{label:'x',action:'act',onclick:'alert(1)'}]}],
  [{type:'month',month:'December',selected:'2026-12-25',today:'2026-12-25',marks:[],previous:'act',next:'act',pick:'act'}],
  [null],
  {type:'text',text:'not a list'}
 ];
 for(const blocks of refused)expect(await page.evaluate(b=>globalThis.refusal(b),blocks),JSON.stringify(blocks)).not.toBe('');
 expect(await page.evaluate(()=>globalThis.refusal([{type:'text',text:'x'}]))).toBe('');
});

test('A widget record is checked before it joins the others',async({page})=>{
 const result=await page.evaluate(()=>{
  const good={id:'sample',title:'Sample',description:'A sample widget.',icon:'note',color:'pink',sizes:['small','medium'],defaultSize:'small',defaultSide:'left',
   source:'clock',interval:0,content:{small:()=>[],medium:()=>[]},full:'/go assistant',actions:['/go assistant'],permissions:['clock','navigate']};
  const before=window.viDashboard.list.map(d=>d.id);
  const bad={
   'taken id':{...good,id:'weather'},'bad id':{...good,id:'Sample <b>'},'no title':{...good,title:''},
   'unknown action':{...good,actions:['open-terminal'],full:'open-terminal'},'undeclared full view':{...good,full:'/go writer'},
   'action without permission':{...good,permissions:['clock']},'unknown permission':{...good,permissions:['clock','navigate','shell']},
   'source without permission':{...good,source:'weather'},'unknown source':{...good,source:'disk',permissions:['disk','navigate']},
   'unknown size':{...good,sizes:['huge']},'default size not offered':{...good,defaultSize:'large'},'unknown side':{...good,defaultSide:'top'},
   'unknown icon':{...good,icon:'<svg>'},'unknown color':{...good,color:'url(x)'},'negative interval':{...good,interval:-1},
   'missing content':{...good,content:{small:()=>[]}},'content that is not a function':{...good,content:{small:'x',medium:'y'}},
   'unknown field':{...good,script:'x'},'not a record':null
  };
  const refusals=Object.entries(bad).map(([name,record])=>[name,window.viDashboard.register(record)]);
  const untouched=window.viDashboard.list.map(d=>d.id);
  const accepted=window.viDashboard.register(good),again=window.viDashboard.register(good);
  return {before,untouched,refusals,accepted,again,after:window.viDashboard.list.map(d=>d.id)};
 });
 for(const [name,answer] of result.refusals){
  expect(answer.ok,name).toBe(false);
  expect(answer.error,name).toEqual(expect.any(String));
 }
 expect(result.before).toEqual(['weather','writer','loulou','briefing','planner','tasks','game','note','games','culture']);
 expect(result.untouched).toEqual(result.before);
 expect(result.accepted).toEqual({ok:true});
 expect(result.again.ok).toBe(false);
 expect(result.after).toEqual([...result.before,'sample']);
});

test('A list row can open something, and a long text can be held to a few lines',async({page})=>{
 await draw(page,[
  {type:'list',label:'Recent',items:[{title:'Chapter',open:'act',value:'c1'},{title:'Plain'}]},
  {type:'text',text:'word '.repeat(200),clamp:2}
 ]);
 const bench=page.locator('#bench');
 await bench.getByRole('button',{name:'Chapter'}).click();
 expect(await ran(page)).toEqual([['act','c1']]);
 await expect(bench.getByRole('button',{name:'Plain'})).toHaveCount(0);
 expect(await bench.locator('p.dw-text').evaluate(n=>getComputedStyle(n).webkitLineClamp)).toBe('2');
 expect(await page.evaluate(()=>globalThis.refusal([{type:'list',items:[{title:'x',open:'other'}]}]))).toContain('list');
 expect(await page.evaluate(()=>globalThis.refusal([{type:'text',text:'x',clamp:0}]))).toContain('text');
});

test('A cover is a button named by its title, with its picture or else the title',async({page})=>{
 await page.route('**/api/games/cover/*',route=>route.fulfill({status:204}));
 await draw(page,[{type:'covers',label:'Last games',items:[
  {file:'0123456789abcdef0123.jpg',title:'Celeste',action:'act',value:'Celeste|2018'},
  {title:'Hades',action:'act'}
 ]}]);
 const list=page.locator('#bench').getByRole('list',{name:'Last games'});
 await expect(list.getByRole('button',{name:'Celeste',exact:true}).locator('img')).toHaveAttribute('src','/api/games/cover/0123456789abcdef0123.jpg');
 await expect(list.getByRole('button',{name:'Hades',exact:true})).toHaveText('Hades');
 await expect(list.locator('img')).toHaveCount(1);
 await list.getByRole('button',{name:'Celeste',exact:true}).click();
 await list.getByRole('button',{name:'Hades',exact:true}).click();
 expect(await ran(page)).toEqual([['act','Celeste|2018'],['act']]);
});

test('A cover takes a file name of the server only, never an address',async({page})=>{
 const covers=item=>[{type:'covers',items:[{title:'x',action:'act',...item}]}];
 const bad=['../secret.jpg','0123456789abcdef0123.svg','0123456789ABCDEF0123.jpg','0123456789abcdef012.jpg','https://x.test/0123456789abcdef0123.jpg','0123456789abcdef0123.jpg?x=1','',5];
 for(const item of [...bad.map(file=>({file})),{src:'/x.png'},{action:'other'},{title:5}])
  expect(await page.evaluate(b=>globalThis.refusal(b),covers(item)),JSON.stringify(item)).not.toBe('');
 for(const ext of ['jpg','png','webp'])expect(await page.evaluate(b=>globalThis.refusal(b),covers({file:'0123456789abcdef0123.'+ext}))).toBe('');
});

test('A cover can come from Culture Corn, and from nowhere else',async({page})=>{
 await page.route('**/api/*/cover/*',route=>route.fulfill({status:204}));
 const item={file:'0123456789abcdef0123.jpg',title:'Dune',action:'act'};
 const source=()=>page.locator('#bench img').getAttribute('src');
 await draw(page,[{type:'covers',from:'culture',items:[item]}]);
 expect(await source()).toBe('/api/culture/cover/0123456789abcdef0123.jpg');
 for(const block of [{type:'covers',items:[item]},{type:'covers',from:'games',items:[item]}]){
  await draw(page,[block]);
  expect(await source()).toBe('/api/games/cover/0123456789abcdef0123.jpg');
 }
 for(const from of ['x','','api/games',null,5,['culture']])
  expect(await page.evaluate(b=>globalThis.refusal(b),[{type:'covers',from,items:[item]}]),JSON.stringify(from)).not.toBe('');
});
