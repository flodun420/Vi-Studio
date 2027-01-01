// Where the Dashboard widgets and Vi go, and the layout kept in the browser. Nothing here reads the page.
(function(){
'use strict';
const GAP=12,STEP={x:220+GAP,y:60+GAP};
const SIZES={small:{cols:1,rows:1},medium:{cols:1,rows:3},large:{cols:2,rows:6}};
const VI={ratio:480/260,max:810,zone:{width:220,height:204},greeting:52};
// The Dashboard width left by a 760 px window.
const NARROW=700;
const span=(count,step)=>count?count*step-GAP:0;
const minColumns=tiles=>!tiles.length?0:tiles.some(t=>t.size==='large')?2:1;

// Gives each tile, in order, the first free place: down a column then the next one, or along a row
// then the next one. Returns null when they do not all fit.
function place(tiles,cols,rows,byRow=false){
 const taken=new Set(),spots=[];
 const cells=(x,y,w,h)=>Array.from({length:w*h},(_,i)=>(x+i%w)+','+(y+Math.floor(i/w)));
 for(const tile of tiles){
  const w=Math.min(SIZES[tile.size].cols,cols),h=SIZES[tile.size].rows;
  let spot=null;
  for(let a=0;!spot&&a<(byRow?rows:cols);a++)for(let b=0;!spot&&b<(byRow?cols:rows);b++){
   const x=byRow?b:a,y=byRow?a:b;
   if(x+w<=cols&&y+h<=rows&&!cells(x,y,w,h).some(c=>taken.has(c)))spot={tile,x,y,w,h};
  }
  if(!spot)return null;
  for(const c of cells(spot.x,spot.y,spot.w,spot.h))taken.add(c);
  spots.push(spot);
 }
 return spots;
}
// The same, in as few rows as possible, but no fewer than asked.
function shortest(tiles,cols,rows=0){
 let count=Math.max(rows,...tiles.map(t=>SIZES[t.size].rows)),spots;
 while(!(spots=place(tiles,cols,count)))count++;
 return spots;
}
const usedColumns=spots=>Math.max(0,...spots.map(s=>s.x+s.w));
const usedRows=spots=>Math.max(0,...spots.map(s=>s.y+s.h));
// Pixels. A window narrower than a tile squeezes it and keeps it inside.
function boxes(spots,left,top,width){
 return spots.map(({tile,x,y})=>{
  const {cols,rows}=SIZES[tile.size],wide=Math.min(span(cols,STEP.x),width);
  return {id:tile.id,x:Math.min(left+x*STEP.x,width-wide),y:top+y*STEP.y,width:wide,height:span(rows,STEP.y)};
 });
}
// The largest Vi that leaves room for its greeting, in the middle of the zone and near its top.
function viIn(x,y,width,height,greeting){
 const wide=Math.floor(Math.min(VI.max,width,(height-greeting)*VI.ratio)),high=Math.round(wide/VI.ratio);
 return {x:Math.round(x+(width-wide)/2),y:Math.max(0,Math.round(y+(height-high-greeting)/8)),width:wide,height:high};
}
function result(tiles,placed,vi,fits,greeting){
 const byId=new Map(placed.map(box=>[box.id,box]));
 const ordered=tiles.map(t=>byId.get(t.id));
 return {tiles:ordered,vi,fits,contentHeight:Math.max(vi.y+vi.height+greeting,...ordered.map(b=>b.y+b.height))};
}
// Vi on top, then every widget on two columns (one on a phone).
function stacked(width,tiles,greeting,fits){
 const wide=Math.min(VI.max,Math.floor(width)),high=Math.round(wide/VI.ratio);
 const vi={x:Math.round((width-wide)/2),y:0,width:wide,height:high};
 const cols=width>=span(2,STEP.x)?2:1,left=Math.max(0,Math.round((width-span(cols,STEP.x))/2));
 return result(tiles,boxes(place(tiles,cols,Infinity,true),left,high+greeting+GAP,width),vi,fits,greeting);
}
function pack({width,height,tiles,greeting=VI.greeting}){
 if(width<NARROW)return stacked(width,tiles,greeting,true);
 const [left,right,below]=['left','right','below'].map(side=>tiles.filter(t=>t.side===side));
 const rows=Math.max(Math.floor((height+GAP)/STEP.y),...[...left,...right].map(t=>SIZES[t.size].rows));
 const sides=[left,right].map(list=>{
  let cols=minColumns(list);
  while(!place(list,cols,rows))cols++;
  return {list,cols};
 });
 const aside=side=>side.cols?span(side.cols,STEP.x)+GAP:0;
 const middle=()=>width-aside(sides[0])-aside(sides[1]);
 let fits=true;
 // Too many columns for Vi: the widest side gives one back and goes on downwards.
 while(middle()<VI.zone.width){
  const widest=sides.filter(s=>s.cols>minColumns(s.list)).sort((a,b)=>b.cols-a.cols)[0];
  if(!widest)return stacked(width,tiles,greeting,false);
  widest.cols--;fits=false;
 }
 const zone={x:aside(sides[0]),width:middle()};
 const placed=sides.flatMap((side,i)=>boxes(shortest(side.list,side.cols,rows),i?width-span(side.cols,STEP.x):0,0,width));
 let free=height;
 if(below.length){
  const cols=Math.floor((zone.width+GAP)/STEP.x),inMiddle=cols>=minColumns(below);
  const spots=shortest(below,inMiddle?cols:Math.floor((width+GAP)/STEP.x));
  const blockWidth=span(usedColumns(spots),STEP.x),blockHeight=span(usedRows(spots),STEP.y);
  let x=(width-blockWidth)/2,y=Math.max(height,VI.zone.height,...placed.map(b=>b.y+b.height))+GAP;
  if(inMiddle){
   free=height-blockHeight-GAP;
   x=zone.x+(zone.width-blockWidth)/2;y=Math.max(VI.zone.height,free)+GAP;
  }else fits=false;
  placed.push(...boxes(spots,Math.round(x),y,width));
 }
 if(free<VI.zone.height)fits=false;
 return result(tiles,placed,viIn(zone.x,0,zone.width,Math.max(VI.zone.height,free),greeting),fits,greeting);
}

const KEY='vi.dashboard.layout.v2',OLD_KEY='vi.dashboard.layout.v1',OLDEST_KEY='vi.dashboard.hidden';
const SIDES=['left','right','below'],INTERVALS=[0,60,300];
function savedList(key){
 try{const value=JSON.parse(localStorage.getItem(key));return Array.isArray(value)?value:[]}catch{return []}
}
// One row per definition: the saved ones in their order, then the others.
function merge(definitions,saved,row){
 const rank=id=>{const i=saved.findIndex(r=>r?.id===id);return i<0?saved.length:i};
 return [...definitions].sort((a,b)=>rank(a.id)-rank(b.id)).map(d=>row(d,saved.find(r=>r?.id===d.id)||{}));
}
const offered=(d,size)=>Object.hasOwn(SIZES,size)&&(!d.sizes||d.sizes.includes(size));
const interval=(definition,value)=>INTERVALS.includes(value)?value:definition.interval;
// The first Dashboard's settings. A folded card becomes Small; a Roomy one Large if `area` has room.
function fromOld(definitions,area){
 const saved=savedList(OLD_KEY),hidden=saved.length?[]:savedList(OLDEST_KEY),roomy=new Set();
 const rows=merge(definitions,saved,(d,old)=>{
  const row={id:d.id,size:old.fold===true?'small':d.defaultSize,side:old.side===0?'left':old.side===1?'right':d.defaultSide,
   hidden:old.hidden===true||hidden.includes(d.id),interval:interval(d,old.interval)};
  if(old.size==='roomy'&&old.fold!==true){row.size='medium';roomy.add(row)}
  return row;
 });
 if(area)for(const row of roomy){
  row.size='large';
  if(!pack({...area,tiles:rows.filter(r=>!r.hidden||r===row)}).fits)row.size='medium';
 }
 return rows;
}
function load(definitions,area){
 if(localStorage.getItem(KEY)===null)return fromOld(definitions,area);
 return merge(definitions,savedList(KEY),(d,v)=>({
  id:d.id,size:offered(d,v.size)?v.size:d.defaultSize,side:SIDES.includes(v.side)?v.side:d.defaultSide,
  hidden:v.hidden===true,interval:interval(d,v.interval)
 }));
}
function save(rows){
 localStorage.setItem(KEY,JSON.stringify(rows.map(({id,size,side,hidden,interval})=>({id,size,side,hidden,interval}))));
}
window.viLayout=Object.freeze({pack,load,save});

// The free grid. A tile is saved as steps from the left edge, the right edge or the centre, and shown
// there or, when that place is not free in this window, at the nearest one that is.
const GRID={x:116,y:72},GRID_KEY='vi.dashboard.layout.v3';
const ANCHORS=['left','center','right'],SIDE_ANCHORS={left:'left',right:'right',below:'center'};
// The window assumed where none is given, or where it is too narrow for anything but the stack.
const USUAL={width:1380,height:780};
const roomy=({width,height}={})=>width>=NARROW?{width,height}:{width:USUAL.width,height:Math.max(USUAL.height,height||0)};
const pixels=size=>({width:span(SIZES[size].cols,STEP.x),height:span(SIZES[size].rows,STEP.y)});
function gridBox(width,{size,anchor,x,y}){
 const box=pixels(size),free=width-box.width;
 return {x:anchor==='left'?x*GRID.x:anchor==='right'?free-x*GRID.x:Math.round(free/2)+x*GRID.x,y:y*GRID.y,...box};
}
const thirdOf=(width,left,wide)=>{const middle=left+wide/2;return middle<width/3?'left':middle>width*2/3?'right':'center'};
// The steps of an anchor nearest to a pixel.
function stepsTo(width,left,wide,anchor){
 const free=width-wide;
 if(anchor==='center')return Math.round((left-Math.round(free/2))/GRID.x);
 return Math.max(0,Math.round((anchor==='left'?left:free-left)/GRID.x));
}
function snap({width,left,top,size}){
 const wide=pixels(size).width,anchor=thirdOf(width,left,wide);
 return {anchor,x:stepsTo(width,left,wide,anchor),y:Math.max(0,Math.round(top/GRID.y))};
}
const overlaps=(a,b,gap=0)=>a.x<b.x+b.width+gap&&b.x<a.x+a.width+gap&&a.y<b.y+b.height+gap&&b.y<a.y+a.height+gap;
const reserved=width=>({x:Math.round((width-VI.zone.width)/2),y:0,...VI.zone});
const isFree=(width,box,taken)=>box.x>=0&&box.y>=0&&box.x+box.width<=width&&!overlaps(box,reserved(width))&&!taken.some(t=>overlaps(box,t,GAP));
// The free place whose score, a list of numbers read from the first one on, is the lowest.
function best(width,height,size,taken,score){
 let found=null;
 const lower=(a,b)=>{const i=a.findIndex((n,i)=>n!==b[i]);return i>=0&&a[i]<b[i]};
 const wide=pixels(size),most=Math.ceil(width/GRID.x);
 for(const anchor of ANCHORS)for(let x=anchor==='center'?-most:0;x<=most;x++){
  const left=gridBox(width,{size,anchor,x,y:0}).x;
  if(left<0||left+wide.width>width||thirdOf(width,left,wide.width)!==anchor)continue;
  for(let y=0;y*GRID.y+wide.height<=height;y++){
   const place={anchor,x,y},box=gridBox(width,{size,...place}),value=score(box,place);
   if((!found||lower(value,found.value))&&isFree(width,box,taken))found={place,value};
  }
 }
 return found?.place||null;
}
const nearest=(width,size,near)=>{
 const wanted=gridBox(width,{size,...near});
 return (box,{anchor})=>[(box.x-wanted.x)**2+(box.y-wanted.y)**2,anchor===near.anchor?0:1];
};
// The places shown: each tile keeps its own if it is free, then the others find theirs.
function settle(width,height,tiles){
 const places=new Map(),taken=[];
 const put=(tile,{anchor,x,y})=>{places.set(tile,{anchor,x,y});taken.push(gridBox(width,{size:tile.size,anchor,x,y}))};
 for(const tile of tiles){
  const box=gridBox(width,tile);
  if(box.y+box.height<=height&&isFree(width,box,taken))put(tile,tile);
 }
 for(const tile of tiles)if(!places.has(tile)){
  const near=nearest(width,tile.size,tile);
  let place=best(width,height,tile.size,taken,near);
  if(!place){
   // No room left in the height: as high as possible under what is there.
   const bottom=Math.max(VI.zone.height,...taken.map(t=>t.y+t.height));
   place=best(width,bottom+GAP+GRID.y+pixels(tile.size).height,tile.size,taken,(box,at)=>[box.y,...near(box,at)]);
  }
  put(tile,place);
 }
 return tiles.map(tile=>places.get(tile));
}
// The largest Vi that covers no tile. At her smallest she goes up into the room kept for her.
function viAmong(width,height,boxes,greeting){
 const at=wide=>{
  const high=Math.round(wide/VI.ratio);
  return {x:Math.round((width-wide)/2),y:Math.max(0,Math.round((height-high-greeting)/8)),width:wide,height:high};
 };
 const clear=vi=>!boxes.some(b=>overlaps(b,{...vi,height:vi.height+greeting}));
 for(let wide=Math.floor(Math.min(VI.max,width));wide>=VI.zone.width;wide--){const vi=at(wide);if(clear(vi))return vi}
 const vi=at(VI.zone.width);
 return {...vi,y:Math.max(0,Math.min(vi.y,VI.zone.height-vi.height-greeting))};
}
function gridPack({width,height,tiles,greeting=VI.greeting}){
 if(width<NARROW){
  const across=t=>t.anchor==='right'?-t.x:t.x;
  const order=(a,b)=>a.y-b.y||ANCHORS.indexOf(a.anchor)-ANCHORS.indexOf(b.anchor)||across(a)-across(b);
  return stacked(width,[...tiles].sort(order),greeting,true);
 }
 const places=settle(width,height,tiles);
 const placed=tiles.map(({id,size},i)=>({id,...gridBox(width,{size,...places[i]})}));
 return result(tiles,placed,viAmong(width,height,placed,greeting),placed.every(b=>b.y+b.height<=height),greeting);
}
// `near` is a place, or the side a tile is sent to: from its edge inwards, or from the bottom up under Vi.
function free({tiles,size,near,...area}){
 const {width,height}=roomy(area);
 const places=settle(width,height,tiles),taken=tiles.map((t,i)=>gridBox(width,{size:t.size,...places[i]}));
 const scores={
  left:box=>[box.x,box.y],
  right:box=>[width-box.x-box.width,box.y],
  below:(box,{anchor})=>[anchor==='center'?0:1,-box.y,Math.abs(box.x+box.width/2-width/2)]
 };
 if(typeof near==='string')return best(width,height,size,taken,scores[near]);
 const box=gridBox(width,{size,...near});
 if(box.y+box.height<=height&&isFree(width,box,taken))return {anchor:near.anchor,x:near.x,y:near.y};
 return best(width,height,size,taken,nearest(width,size,near));
}
// The rows of the former layout, with a place instead of a side.
function toGrid(rows,area){
 const {width,height}=roomy(area),shown=rows.filter(r=>!r.hidden);
 const boxes=pack({width,height,tiles:shown}).tiles;
 // Rounded down under Vi, where the last row may end at the very bottom.
 const wanted=shown.map(({size,side},i)=>{
  const box=boxes[i],anchor=SIDE_ANCHORS[side];
  return {size,anchor,x:stepsTo(width,box.x,box.width,anchor),y:Math.floor(box.y/GRID.y)};
 });
 const places=settle(width,height,wanted),tiles=wanted.map(({size},i)=>({size,...places[i]}));
 return rows.map(row=>{
  const {id,size,side,hidden,interval}=row;
  const place=hidden?free({width,height,tiles,size,near:side})||{anchor:SIDE_ANCHORS[side],x:0,y:0}:places[shown.indexOf(row)];
  return {id,size,...place,hidden,interval};
 });
}
// Every widget at its own size, on its own side.
function defaults(definitions,area){
 return toGrid(definitions.map(d=>({id:d.id,size:d.defaultSize,side:d.defaultSide,hidden:false,interval:d.interval})),area);
}
const isStep=n=>Number.isInteger(n)&&Math.abs(n)<1000;
const isPlace=v=>ANCHORS.includes(v.anchor)&&isStep(v.x)&&isStep(v.y)&&v.y>=0&&(v.anchor==='center'||v.x>=0);
function gridLoad(definitions,area){
 if(localStorage.getItem(GRID_KEY)===null)return toGrid(load(definitions,area),area);
 const usual=defaults(definitions,area);
 return merge(definitions,savedList(GRID_KEY),(d,v)=>{
  const {anchor,x,y}=isPlace(v)?v:usual.find(r=>r.id===d.id);
  return {id:d.id,size:offered(d,v.size)?v.size:d.defaultSize,anchor,x,y,hidden:v.hidden===true,interval:interval(d,v.interval)};
 });
}
function gridSave(rows){
 localStorage.setItem(GRID_KEY,JSON.stringify(rows.map(({id,size,anchor,x,y,hidden,interval})=>({id,size,anchor,x,y,hidden,interval}))));
}
window.viGrid=Object.freeze({pack:gridPack,snap,free,defaults,load:gridLoad,save:gridSave});
})();
