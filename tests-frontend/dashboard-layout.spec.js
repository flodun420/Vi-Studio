import {test,expect} from '@playwright/test';
import {openHome} from './dashboard-settings.js';

// The default layout of the design, in its display order.
const DEFS=[
 ['weather','medium','left',1800],['writer','medium','left',0],['loulou','medium','left',60],['briefing','small','left',60],
 ['planner','medium','right',60],['tasks','medium','right',60],['game','medium','right',0],['note','small','right',0]
].map(([id,defaultSize,defaultSide,interval])=>({id,defaultSize,defaultSide,interval}));
const DEFAULT_TILES=DEFS.map(d=>({id:d.id,size:d.defaultSize,side:d.defaultSide}));
const DEFAULT_ROWS=DEFS.map(d=>({id:d.id,size:d.defaultSize,side:d.defaultSide,hidden:false,interval:d.interval}));
const SIZE={small:[220,60],medium:[220,204],large:[452,420]};
const GREETING=52,V1='vi.dashboard.layout.v1',V2='vi.dashboard.layout.v2';

const many=(prefix,count,size,side)=>Array.from({length:count},(_,i)=>({id:prefix+i,size,side}));
const tile=(id,size,side)=>({id,size,side});

test.beforeEach(async({page})=>{
 await openHome(page);
 await page.evaluate(()=>localStorage.clear());
});

const pack=(page,tiles,width=1380,height=780)=>page.evaluate(input=>window.viLayout.pack(input),{width,height,tiles});
const at=(result,id)=>{const found=result.tiles.find(t=>t.id===id);return found&&[found.x,found.y]};
const overlap=(a,b)=>a.x<b.x+b.width&&b.x<a.x+a.width&&a.y<b.y+b.height&&b.y<a.y+a.height;

// Everything that must hold whatever the window and the widgets are.
function problems(result,tiles,width){
 const found=[],placed=result.tiles,vi={...result.vi,height:result.vi.height+GREETING};
 if(placed.map(t=>t.id).sort().join()!==tiles.map(t=>t.id).sort().join())found.push('a widget is missing or doubled');
 for(const t of placed){
  const [w,h]=SIZE[tiles.find(s=>s.id===t.id).size];
  if(t.width!==Math.min(w,width)||t.height!==h)found.push(t.id+' has the wrong dimensions');
  if(t.x<0||t.y<0||t.x+t.width>width)found.push(t.id+' leaves the Dashboard');
  if(overlap(t,vi))found.push(t.id+' covers Vi');
  if(t.y+t.height>result.contentHeight)found.push(t.id+' is below the content height');
 }
 for(let i=0;i<placed.length;i++)for(let j=i+1;j<placed.length;j++)
  if(overlap(placed[i],placed[j]))found.push(placed[i].id+' overlaps '+placed[j].id);
 if(result.vi.x<0||result.vi.x+result.vi.width>width)found.push('Vi leaves the Dashboard');
 return found;
}

test('the default layout keeps one column on each side and Vi at its full size',async({page})=>{
 const result=await pack(page,DEFAULT_TILES);
 expect(at(result,'weather')).toEqual([0,0]);
 expect(at(result,'writer')).toEqual([0,216]);
 expect(at(result,'loulou')).toEqual([0,432]);
 expect(at(result,'briefing')).toEqual([0,648]);
 expect(at(result,'planner')).toEqual([1160,0]);
 expect(at(result,'tasks')).toEqual([1160,216]);
 expect(at(result,'game')).toEqual([1160,432]);
 expect(at(result,'note')).toEqual([1160,648]);
 expect(result.vi).toEqual({x:285,y:36,width:810,height:439});
 expect(result.fits).toBe(true);
 expect(result.contentHeight).toBe(708);
 expect(problems(result,DEFAULT_TILES,1380)).toEqual([]);
});

test('a side takes another column only when its widgets no longer fit in height',async({page})=>{
 const result=await pack(page,many('m',4,'medium','left'));
 expect(result.tiles.map(t=>[t.x,t.y])).toEqual([[0,0],[0,216],[0,432],[232,0]]);
 expect(result.vi.x).toBe(517);
 expect(result.vi.width).toBe(810);
 expect(result.fits).toBe(true);
});

test('a Large widget takes two columns and the others fill the first free places',async({page})=>{
 const tiles=[tile('big','large','left'),tile('a','medium','left'),tile('b','medium','left'),tile('r','large','right')];
 const result=await pack(page,tiles);
 expect(at(result,'big')).toEqual([0,0]);
 expect(at(result,'a')).toEqual([0,432]);
 expect(at(result,'b')).toEqual([232,432]);
 expect(at(result,'r')).toEqual([928,0]);
});

test('Vi shrinks between two wide sides and keeps the height of the greeting',async({page})=>{
 const result=await pack(page,[tile('l','large','left'),tile('r','large','right')]);
 expect(result.vi).toEqual({x:464,y:60,width:452,height:245});
 expect(result.fits).toBe(true);
});

test('an empty side gives its room to Vi',async({page})=>{
 const result=await pack(page,DEFAULT_TILES.filter(t=>t.side==='left'));
 expect(result.vi).toEqual({x:401,y:36,width:810,height:439});
});

test('without any widget, Vi is centred, in the upper part',async({page})=>{
 const result=await pack(page,[]);
 expect(result).toEqual({tiles:[],vi:{x:285,y:36,width:810,height:439},fits:true,contentHeight:527});
});

test('widgets under Vi sit at the bottom of the free middle columns',async({page})=>{
 const tiles=[...DEFAULT_TILES,...many('u',3,'small','below')];
 const result=await pack(page,tiles);
 expect([at(result,'u0'),at(result,'u1'),at(result,'u2')]).toEqual([[348,720],[580,720],[812,720]]);
 expect(result.vi).toEqual({x:285,y:27,width:810,height:439});
 expect(result.fits).toBe(true);
 expect(problems(result,tiles,1380)).toEqual([]);
});

test('a Large widget under Vi makes Vi smaller',async({page})=>{
 const result=await pack(page,[...DEFAULT_TILES,tile('u','large','below')]);
 expect(at(result,'u')).toEqual([464,360]);
 expect(result.vi).toEqual({x:417,y:0,width:546,height:296});
 expect(result.fits).toBe(true);
});

test('fits turns false once the room for Vi drops under 220 by 204',async({page})=>{
 const tiles=[tile('u','large','below')];
 expect((await pack(page,tiles,1380,636)).fits).toBe(true);
 const tight=await pack(page,tiles,1380,635);
 expect(tight.fits).toBe(false);
 // The widget goes on downwards instead of covering Vi.
 expect(at(tight,'u')).toEqual([464,216]);
 expect(tight.contentHeight).toBe(636);
 expect(problems(tight,tiles,1380)).toEqual([]);
});

test('a widget under Vi that is wider than the middle goes under everything',async({page})=>{
 const tiles=[...many('m',7,'medium','left'),tile('r','large','right'),tile('u','large','below')];
 const result=await pack(page,tiles);
 expect(result.fits).toBe(false);
 expect(at(result,'u')).toEqual([464,792]);
 expect(problems(result,tiles,1380)).toEqual([]);
});

test('in a very low window, a widget sent under everything still starts below Vi',async({page})=>{
 const tiles=[tile('l','small','left'),tile('r','small','right'),tile('u','large','below')];
 expect(problems(await pack(page,tiles,700,100),tiles,700)).toEqual([]);
});

test('too many widgets are still all placed, further down, without overlap',async({page})=>{
 const tiles=[...many('l',14,'medium','left'),...many('r',14,'medium','right')];
 const result=await pack(page,tiles);
 expect(result.fits).toBe(false);
 expect(result.contentHeight).toBeGreaterThan(780);
 expect(problems(result,tiles,1380)).toEqual([]);
});

test('a window too narrow for both sides stacks everything and reports no room',async({page})=>{
 const tiles=[tile('l','large','left'),tile('r','large','right')];
 const result=await pack(page,tiles,900,780);
 expect(result.fits).toBe(false);
 expect(result.vi.y).toBe(0);
 expect(problems(result,tiles,900)).toEqual([]);
});

test('under 700 px, Vi comes first and the widgets follow on two columns',async({page})=>{
 const result=await pack(page,DEFAULT_TILES,640,780);
 expect(result.vi).toEqual({x:0,y:0,width:640,height:347});
 expect([at(result,'weather'),at(result,'writer'),at(result,'loulou'),at(result,'briefing')])
  .toEqual([[94,411],[326,411],[94,627],[326,627]]);
 expect(result.fits).toBe(true);
 expect(problems(result,DEFAULT_TILES,640)).toEqual([]);
});

test('mixes of sizes, sides and windows never overlap',async({page})=>{
 let seed=7;
 const next=n=>{seed=(seed*48271)%2147483647;return seed%n};
 const cases=[];
 for(let i=0;i<600;i++){
  const tiles=Array.from({length:next(13)},(_,j)=>tile('w'+j,['small','medium','large'][next(3)],['left','right','below'][next(3)]));
  cases.push({width:[320,375,640,700,760,964,1148,1380,1860][next(9)],height:[200,420,560,780,960][next(5)],tiles});
 }
 const results=await page.evaluate(list=>list.map(input=>window.viLayout.pack(input)),cases);
 const failures=results.flatMap((result,i)=>problems(result,cases[i].tiles,cases[i].width).map(p=>cases[i].width+'x'+cases[i].height+' #'+i+': '+p));
 expect(failures.slice(0,5)).toEqual([]);
});

const load=(page,stored,area)=>page.evaluate(({stored,area,defs})=>{
 localStorage.clear();
 for(const [key,value] of Object.entries(stored))localStorage.setItem(key,value);
 const rows=window.viLayout.load(defs,area);
 return {rows,after:Object.fromEntries(Object.keys(localStorage).map(k=>[k,localStorage.getItem(k)]))};
},{stored,area,defs:DEFS});

const OLD=JSON.stringify([
 {id:'tasks',side:0,hidden:false,fold:false,size:'compact',interval:300},
 {id:'weather',side:1,hidden:true,fold:false,size:'compact',interval:1800},
 {id:'writer',side:1,hidden:false,fold:true,size:'roomy',interval:60},
 {id:'game',side:0,hidden:false,fold:false,size:'roomy',interval:60}
]);

test('without saved settings, load gives the default layout',async({page})=>{
 expect((await load(page,{})).rows).toEqual(DEFAULT_ROWS);
});

test('the old settings are taken over and left as they were',async({page})=>{
 const {rows,after}=await load(page,{[V1]:OLD},{width:1380,height:780});
 expect(rows.map(r=>r.id)).toEqual(['tasks','weather','writer','game','loulou','briefing','planner','note']);
 expect(rows.slice(0,4)).toEqual([
  {id:'tasks',size:'medium',side:'left',hidden:false,interval:300},
  {id:'weather',size:'medium',side:'right',hidden:true,interval:1800},
  {id:'writer',size:'small',side:'right',hidden:false,interval:60},
  {id:'game',size:'large',side:'left',hidden:false,interval:60}
 ]);
 expect(after).toEqual({[V1]:OLD});
});

test('a Roomy card becomes Medium when a Large one has no room',async({page})=>{
 for(const area of [{width:900,height:780},undefined]){
  const {rows}=await load(page,{[V1]:OLD},area);
  expect(rows.find(r=>r.id==='game').size).toBe('medium');
 }
});

test('the list of hidden widgets from the first Dashboard is kept',async({page})=>{
 const {rows}=await load(page,{'vi.dashboard.hidden':JSON.stringify(['writer','note'])});
 expect(rows.filter(r=>r.hidden).map(r=>r.id)).toEqual(['writer','note']);
});

test('unreadable settings give the default layout',async({page})=>{
 expect((await load(page,{[V1]:'{oops'})).rows).toEqual(DEFAULT_ROWS);
 for(const broken of ['{oops','{"a":1}'])
  expect((await load(page,{[V2]:broken,[V1]:OLD})).rows).toEqual(DEFAULT_ROWS);
 const odd=JSON.stringify([null,3,{id:'gone'},{id:'weather',size:'huge',side:'up',hidden:'yes',interval:7}]);
 expect((await load(page,{[V2]:odd})).rows).toEqual(DEFAULT_ROWS);
});

test('save keeps the order and only the layout fields, and new widgets are added at the end',async({page})=>{
 const result=await page.evaluate(({defs,v1,v2,old})=>{
  localStorage.setItem(v1,old);
  const rows=[
   {id:'note',size:'large',side:'below',hidden:false,interval:300,card:{}},
   {id:'weather',size:'small',side:'right',hidden:true,interval:1800}
  ];
  window.viLayout.save(rows);
  return {saved:JSON.parse(localStorage.getItem(v2)),loaded:window.viLayout.load(defs),old:localStorage.getItem(v1)};
 },{defs:DEFS,v1:V1,v2:V2,old:OLD});
 const expected=[
  {id:'note',size:'large',side:'below',hidden:false,interval:300},
  {id:'weather',size:'small',side:'right',hidden:true,interval:1800}
 ];
 expect(result.saved).toEqual(expected);
 expect(result.loaded).toEqual([...expected,...DEFAULT_ROWS.filter(r=>!['note','weather'].includes(r.id))]);
 expect(result.old).toBe(OLD);
});
