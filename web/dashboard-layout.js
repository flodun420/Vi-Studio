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
 const offered=(d,size)=>Object.hasOwn(SIZES,size)&&(!d.sizes||d.sizes.includes(size));
 return merge(definitions,savedList(KEY),(d,v)=>({
  id:d.id,size:offered(d,v.size)?v.size:d.defaultSize,side:SIDES.includes(v.side)?v.side:d.defaultSide,
  hidden:v.hidden===true,interval:interval(d,v.interval)
 }));
}
function save(rows){
 localStorage.setItem(KEY,JSON.stringify(rows.map(({id,size,side,hidden,interval})=>({id,size,side,hidden,interval}))));
}
window.viLayout=Object.freeze({pack,load,save});
})();
