import {test,expect} from '@playwright/test';
import {openHome} from './dashboard-settings.js';

// The default layout of the design, in its display order.
const DEFS=[
 ['weather','medium','left',1800],['writer','medium','left',0],['loulou','medium','left',60],['briefing','small','left',60],
 ['planner','medium','right',60],['tasks','medium','right',60],['game','medium','right',0],['note','small','right',0]
].map(([id,defaultSize,defaultSide,interval])=>({id,defaultSize,defaultSide,interval}));
const EIGHT=[
 ['weather','medium','left',0,0],['writer','medium','left',0,3],['loulou','medium','left',0,6],['briefing','small','left',0,9],
 ['planner','medium','right',0,0],['tasks','medium','right',0,3],['game','medium','right',0,6],['note','small','right',0,9]
].map(([id,size,anchor,x,y])=>({id,size,anchor,x,y}));
const DEFAULT_ROWS=EIGHT.map((t,i)=>({...t,hidden:false,interval:DEFS[i].interval}));
const SIZE={small:[220,60],medium:[220,204],large:[452,420]},SIZES=Object.keys(SIZE);
const GREETING=52,AREA={width:1380,height:780};
const V1='vi.dashboard.layout.v1',V2='vi.dashboard.layout.v2',V3='vi.dashboard.layout.v3';

const tile=(id,size,anchor,x,y)=>({id,size,anchor,x,y});
const pixelX=(width,{size,anchor,x})=>{
 const wide=SIZE[size][0];
 return anchor==='left'?x*116:anchor==='right'?width-wide-x*116:Math.round((width-wide)/2)+x*116;
};
const overlap=(a,b)=>a.x<b.x+b.width&&b.x<a.x+a.width&&a.y<b.y+b.height&&b.y<a.y+a.height;
const reserved=width=>({x:Math.round((width-220)/2),y:0,width:220,height:204});
const at=(result,id)=>{const t=result.tiles.find(t=>t.id===id);return [t.x,t.y]};

test.beforeEach(async({page})=>{
 await openHome(page);
 await page.evaluate(()=>localStorage.clear());
});
const grid=(page,name,input)=>page.evaluate(({name,input})=>window.viGrid[name](input),{name,input});
const packAll=(page,list)=>page.evaluate(list=>list.map(input=>window.viGrid.pack(input)),list);
const pack=(page,tiles,area=AREA)=>grid(page,'pack',{...area,tiles,greeting:GREETING});

// Everything that must hold whatever the window and the places are.
function problems(result,tiles,width){
 const found=[],vi={...result.vi,height:result.vi.height+GREETING};
 if(result.tiles.map(t=>t.id).join()!==tiles.map(t=>t.id).join())found.push('a widget is missing, doubled or out of order');
 result.tiles.forEach((t,i)=>{
  if([t.width,t.height].join()!==SIZE[tiles[i].size].join())found.push(t.id+' has the wrong dimensions');
  if(t.x<0||t.y<0||t.x+t.width>width)found.push(t.id+' leaves the Dashboard');
  if(overlap(t,reserved(width)))found.push(t.id+' covers the room kept for Vi');
  if(overlap(t,vi))found.push(t.id+' covers Vi');
  if(t.y+t.height>result.contentHeight)found.push(t.id+' is below the content height');
  for(const other of result.tiles.slice(i+1))if(overlap(t,other))found.push(t.id+' overlaps '+other.id);
 });
 if(result.vi.width<220||result.vi.x<0||result.vi.x+result.vi.width>width)found.push('Vi is too small or leaves the Dashboard');
 return found;
}

test('each anchor counts its steps from its own edge or from the centre',async({page})=>{
 for(const width of [1380,1381,1901]){
  const tiles=[tile('a','medium','left',1,1),tile('b','small','right',2,0),tile('c','large','center',0,4),tile('d','small','center',-2,3)];
  const result=await pack(page,tiles,{width,height:780});
  expect(result.tiles).toEqual(tiles.map(t=>({id:t.id,x:pixelX(width,t),y:t.y*72,width:SIZE[t.size][0],height:SIZE[t.size][1]})));
  expect(result.fits).toBe(true);
 }
});

test('a dropped tile takes the anchor of its third and the nearest step',async({page})=>{
 const width=1380;
 for(const size of SIZES)for(const [anchor,x] of [['left',0],['left',1],['right',0],['right',1],['center',-1],['center',0],['center',1]]){
  const left=pixelX(width,{size,anchor,x});
  expect(await grid(page,'snap',{width,left,top:216,size})).toEqual({anchor,x,y:3});
  expect(await grid(page,'snap',{width,left:left+50,top:245,size})).toEqual({anchor,x,y:3});
 }
 expect(await grid(page,'snap',{width,left:-90,top:-200,size:'medium'})).toEqual({anchor:'left',x:0,y:0});
 expect(await grid(page,'snap',{width,left:1300,top:0,size:'medium'})).toEqual({anchor:'right',x:0,y:0});
});

test('a place that is taken, kept for Vi or outside the window gives way to the nearest free one',async({page})=>{
 const over=[tile('a','medium','left',0,0),tile('b','small','left',0,2)];
 expect(at(await pack(page,over),'b')).toEqual([0,216]);
 expect(at(await pack(page,[tile('v','small','center',0,2)]),'v')).toEqual([580,216]);
 const narrow=await pack(page,[tile('far','small','left',9,0)],{width:900,height:780});
 expect(at(narrow,'far')).toEqual([680,0]);
 const low=await pack(page,[tile('deep','small','left',0,9)],{width:1380,height:500});
 expect(at(low,'deep')).toEqual([0,432]);
 expect(low.fits).toBe(true);
});

test('a tile without its place never takes the free place of a later one',async({page})=>{
 const tiles=[tile('a','medium','left',0,0),tile('b','medium','left',0,0),tile('c','medium','left',0,3)];
 const result=await pack(page,tiles);
 expect(at(result,'c')).toEqual([0,216]);
 expect(problems(result,tiles,1380)).toEqual([]);
});

test('the places passed in are left as they were',async({page})=>{
 const tiles=[tile('a','large','left',9,9),tile('b','medium','left',9,9)];
 const after=await page.evaluate(tiles=>{
  window.viGrid.pack({width:800,height:500,tiles});
  window.viGrid.free({width:800,height:500,tiles,size:'small',near:'left'});
  return tiles;
 },tiles);
 expect(after).toEqual(tiles);
 expect(at(await pack(page,[tile('a','small','left',4,0)],{width:1900,height:780}),'a')).toEqual([464,0]);
});

test('tiles of different anchors that meet in a narrower window keep the usual gap',async({page})=>{
 // At these places and this width only 4 px would be left between them.
 const tiles=[tile('a','small','left',3,4),tile('b','small','right',0,4)];
 const [a,b]=(await pack(page,tiles,{width:792,height:780})).tiles;
 expect([a.x,a.y]).toEqual([348,288]);
 expect(b.y>=a.y+a.height+12||a.y>=b.y+b.height+12||Math.abs(a.x-b.x)>=232).toBe(true);
});

test('the default tiles never overlap, whatever the width',async({page})=>{
 const cases=[];
 for(const height of [500,780,1100])for(let width=700;width<=2560;width+=31)cases.push({width,height,tiles:EIGHT,greeting:GREETING});
 const results=await packAll(page,cases);
 expect(results.flatMap((r,i)=>problems(r,EIGHT,cases[i].width).map(p=>cases[i].width+'x'+cases[i].height+': '+p)).slice(0,5)).toEqual([]);
});

test('mixes of sizes, places and windows never overlap',async({page})=>{
 let seed=7;
 const next=n=>{seed=(seed*48271)%2147483647;return seed%n};
 const cases=[];
 for(let i=0;i<300;i++){
  const tiles=Array.from({length:next(13)},(_,j)=>{
   const anchor=['left','center','right'][next(3)];
   return tile('w'+j,SIZES[next(3)],anchor,next(9)-(anchor==='center'?4:0),next(12));
  });
  cases.push({width:[700,760,964,1148,1380,1861,2560][next(7)],height:[100,420,780,960][next(4)],tiles,greeting:GREETING});
 }
 const results=await packAll(page,cases);
 expect(results.flatMap((r,i)=>problems(r,cases[i].tiles,cases[i].width).map(p=>'#'+i+': '+p)).slice(0,5)).toEqual([]);
 results.forEach((r,i)=>expect(r.fits).toBe(r.tiles.every(t=>t.y+t.height<=cases[i].height)));
});

test('too many widgets go on downwards, without a hole, and report no room',async({page})=>{
 const tiles=Array.from({length:30},(_,i)=>tile('m'+i,'medium','left',0,0));
 const result=await pack(page,tiles);
 expect(result.fits).toBe(false);
 expect(problems(result,tiles,1380)).toEqual([]);
 const rows=[...new Set(result.tiles.map(t=>t.y))].sort((a,b)=>a-b);
 rows.slice(1).forEach((y,i)=>expect(y-rows[i]).toBeLessThanOrEqual(216));
});

test('Vi is the largest that covers no tile',async({page})=>{
 expect(await pack(page,[])).toEqual({tiles:[],vi:{x:285,y:36,width:810,height:439},fits:true,contentHeight:527});
 expect((await pack(page,[],{width:760,height:780})).vi.width).toBe(760);
 const {vi,tiles:[large]}=await pack(page,[tile('l','large','center',0,4)]);
 expect(vi.width).toBeGreaterThan(220);
 expect(vi.width).toBeLessThan(810);
 const rect=width=>{
  const high=Math.round(width*260/480);
  return {x:Math.round((1380-width)/2),y:Math.max(0,Math.round((780-high-GREETING)/8)),width,height:high+GREETING};
 };
 expect({...vi,height:vi.height+GREETING}).toEqual(rect(vi.width));
 expect(overlap(rect(vi.width),large)).toBe(false);
 expect(overlap(rect(vi.width+1),large)).toBe(true);
});

test('surrounded, Vi keeps 220 px inside the room kept for it',async({page})=>{
 const tiles=[tile('a','medium','center',-2,0),tile('b','medium','center',2,0),tile('c','medium','center',0,3)];
 const result=await pack(page,tiles);
 expect(result.tiles.map(t=>[t.x,t.y])).toEqual([[348,0],[812,0],[580,216]]);
 expect(result.vi).toEqual({x:580,y:33,width:220,height:119});
 expect(problems(result,tiles,1380)).toEqual([]);
});

test('under 700 px the tiles are stacked from top to bottom, then from left to right',async({page})=>{
 const tiles=[tile('e','small','left',0,5),tile('d','small','right',0,1),tile('c','small','right',2,1),tile('b','small','center',0,1),tile('a','medium','left',1,1),tile('z','large','left',0,0)];
 const order=['z','a','b','c','d','e'].map(id=>tiles.find(t=>t.id===id));
 for(const width of [375,640,699]){
  const stacked=await page.evaluate(input=>window.viLayout.pack(input),{width,height:780,tiles:order,greeting:GREETING});
  expect(await pack(page,tiles,{width,height:780})).toEqual(stacked);
 }
});

const free=(page,tiles,size,near,area=AREA)=>grid(page,'free',{...area,tiles,size,near});

test('free gives the place asked for, or the nearest one',async({page})=>{
 expect(await free(page,[],'medium',{anchor:'left',x:1,y:2})).toEqual({anchor:'left',x:1,y:2});
 expect(await free(page,[],'small',{anchor:'center',x:0,y:2})).toEqual({anchor:'center',x:0,y:3});
 expect(await free(page,[tile('a','medium','right',0,0)],'small',{anchor:'right',x:0,y:2})).toEqual({anchor:'right',x:0,y:3});
});

test('free avoids a tile where it is shown, not where it was saved',async({page})=>{
 const moved=[tile('far','small','left',9,0)],area={width:900,height:780};
 expect(at(await pack(page,moved,area),'far')).toEqual([680,0]);
 expect(await free(page,moved,'small',{anchor:'right',x:0,y:0},area)).toEqual({anchor:'right',x:0,y:1});
});

test('free on a side fills its columns from the edge, and under Vi from the bottom',async({page})=>{
 expect(await free(page,EIGHT.slice(0,2),'medium','left')).toEqual({anchor:'left',x:0,y:6});
 expect(await free(page,EIGHT.slice(0,3),'medium','left')).toEqual({anchor:'left',x:2,y:0});
 expect(await free(page,EIGHT.slice(4,7),'medium','right')).toEqual({anchor:'right',x:2,y:0});
 const under=await free(page,EIGHT,'small','below');
 expect(under).toEqual({anchor:'center',x:0,y:10});
 expect((await pack(page,[...EIGHT,{id:'u',size:'small',...under}])).vi.width).toBe(810);
});

test('free gives nothing once the height is full, and never a place over Vi',async({page})=>{
 const area={width:1380,height:204};
 const full=[tile('a','medium','left',0,0),tile('b','medium','left',2,0),tile('c','medium','right',0,0),tile('d','medium','right',2,0)];
 for(const near of ['left','right','below',{anchor:'center',x:0,y:0}]){
  expect(await free(page,full,'medium',near,area)).toBeNull();
  expect(await free(page,full,'large',near,area)).toBeNull();
  expect(await free(page,full.slice(0,3),'medium',near,area)).toEqual({anchor:'right',x:near==='right'?2:3,y:0});
 }
});

test('in a window that stacks, free answers for a wide one',async({page})=>{
 const phone={width:375,height:500};
 expect(await free(page,[],'large','left',phone)).toEqual({anchor:'left',x:0,y:0});
 expect(await free(page,EIGHT.slice(0,1),'medium','left',phone)).toEqual({anchor:'left',x:0,y:3});
});

const load=(page,stored,area=AREA)=>page.evaluate(({stored,area,defs})=>{
 localStorage.clear();
 for(const [key,value] of Object.entries(stored))localStorage.setItem(key,value);
 const rows=window.viGrid.load(defs,area??undefined);
 return {rows,after:Object.fromEntries(Object.keys(localStorage).map(k=>[k,localStorage.getItem(k)]))};
},{stored,area,defs:DEFS});

test('without saved settings, load gives the default places',async({page})=>{
 expect((await load(page,{})).rows).toEqual(DEFAULT_ROWS);
 expect((await load(page,{},null)).rows).toEqual(DEFAULT_ROWS);
 expect((await load(page,{},{width:375,height:500})).rows).toEqual(DEFAULT_ROWS);
});

test('the places of the former Dashboard are taken over, within one step',async({page})=>{
 const row=(id,size,side,hidden=false)=>({id,size,side,hidden,interval:0});
 const layouts=[
  [row('note','small','below'),row('weather','medium','left'),row('writer','large','left'),row('loulou','medium','left'),row('briefing','small','below'),
   row('planner','medium','right'),row('tasks','medium','right'),row('game','medium','right')],
  [row('weather','medium','left'),row('writer','medium','left'),row('loulou','medium','left'),row('briefing','medium','left'),
   row('planner','small','below'),row('tasks','small','below'),row('game','small','below'),row('note','small','right')],
  [row('game','large','below'),row('weather','small','left'),row('writer','small','left'),row('loulou','small','left'),row('briefing','small','left'),
   row('planner','small','right'),row('tasks','small','right'),row('note','medium','right',true)]
 ];
 let compared=0;
 for(const layout of layouts)for(const area of [AREA,{width:1341,height:800},{width:1860,height:861},{width:1600,height:700}]){
  const v2=JSON.stringify(layout),v1='[{"id":"note","side":0}]';
  const {rows,after}=await load(page,{[V2]:v2,[V1]:v1},area);
  expect(after).toEqual({[V2]:v2,[V1]:v1});
  const tiles=layout.filter(r=>!r.hidden);
  expect(rows.map(r=>[r.id,r.size,r.hidden])).toEqual(layout.map(r=>[r.id,r.size,r.hidden]));
  const before=await page.evaluate(input=>window.viLayout.pack(input),{...area,tiles});
  if(!before.fits)continue;
  compared++;
  const now=await pack(page,rows.filter(r=>!r.hidden),area);
  for(const t of before.tiles){
   const [x,y]=at(now,t.id),where=[area.width,t.id,t.x,t.y,x,y].join(' ');
   expect(Math.abs(x-t.x),where).toBeLessThanOrEqual(116);
   expect(Math.abs(y-t.y),where).toBeLessThanOrEqual(72);
  }
 }
 expect(compared).toBeGreaterThan(8);
});

test('a hidden widget of the former Dashboard gets a free place on its side',async({page})=>{
 const v2=JSON.stringify(DEFS.map(d=>({id:d.id,size:d.defaultSize,side:d.defaultSide,hidden:d.id==='writer',interval:d.interval})));
 const {rows}=await load(page,{[V2]:v2});
 expect(rows.find(r=>r.id==='writer')).toEqual({...tile('writer','medium','left',0,7),hidden:true,interval:0});
});

test('unreadable places give the default ones, each widget for itself',async({page})=>{
 for(const broken of ['{oops','{"a":1}','null'])expect((await load(page,{[V3]:broken,[V2]:'[{"id":"note","side":"left"}]'})).rows).toEqual(DEFAULT_ROWS);
 const odd=[null,3,{id:'gone'},
  {id:'weather',size:'huge',anchor:'top',x:1,y:1,hidden:'yes',interval:7},{id:'writer',anchor:'left',x:1.5,y:1},{id:'loulou',anchor:'left',x:-1,y:1},
  {id:'briefing',anchor:'left',x:1,y:-1},{id:'planner',anchor:'left',x:1},{id:'tasks',anchor:'left',x:1e9,y:1},{id:'game',side:'left',x:'1',y:'1'}];
 expect((await load(page,{[V3]:JSON.stringify(odd)})).rows).toEqual(DEFAULT_ROWS);
});

test('save keeps the order and only the layout fields, and new widgets are added at the end',async({page})=>{
 const result=await page.evaluate(({defs,area,v2,v3})=>{
  localStorage.setItem(v2,'[]');
  const rows=[
   {id:'note',size:'large',anchor:'center',x:-2,y:4,hidden:false,interval:300,card:{},side:'left'},
   {id:'weather',size:'small',anchor:'right',x:3,y:1,hidden:true,interval:1800}
  ];
  window.viGrid.save(rows);
  return {saved:JSON.parse(localStorage.getItem(v3)),loaded:window.viGrid.load(defs,area),v2:localStorage.getItem(v2)};
 },{defs:DEFS,area:AREA,v2:V2,v3:V3});
 const expected=[
  {id:'note',size:'large',anchor:'center',x:-2,y:4,hidden:false,interval:300},
  {id:'weather',size:'small',anchor:'right',x:3,y:1,hidden:true,interval:1800}
 ];
 expect(result.saved).toEqual(expected);
 expect(result.loaded).toEqual([...expected,...DEFAULT_ROWS.filter(r=>!['note','weather'].includes(r.id))]);
 expect(result.v2).toBe('[]');
});
