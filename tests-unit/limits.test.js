import fs from 'node:fs';
import {test} from 'node:test';
import {expect} from '@playwright/test';

// The code may only get lighter. limits.json holds what is already too large; a limit goes down, never up.
// `node tests-unit/limits.test.js --lower` writes the lower ones.
const FILE=new URL('limits.json',import.meta.url),LIMITS=JSON.parse(fs.readFileSync(FILE,'utf8'));
const MAX_KB=30,STEP=5;
const root=new URL('../',import.meta.url),read=path=>fs.readFileSync(new URL(path,root),'utf8');
// With the folders inside, but not what is built (web/dist/).
const files=folder=>fs.readdirSync(new URL(folder,root),{withFileTypes:true}).flatMap(e=>e.isDirectory()?(e.name==='dist'||e.name==='__pycache__'?[]:files(folder+e.name+'/')):[folder+e.name]);
// Kilobytes, not lines: joining lines does not make a file smaller. At least 2 KB stay free for a repair.
const kb=path=>fs.statSync(new URL(path,root)).size/1024,stepUp=size=>Math.ceil((size+2)/STEP)*STEP;
const count=(paths,pattern)=>paths.reduce((n,path)=>n+(read(path).match(pattern)||[]).length,0);

const code=[...files('web/').filter(f=>/\.(js|tsx?|css)$/.test(f)),...files('backend/').filter(f=>f.endsWith('.py'))];
// The journeys are not counted: journeys.test.js watches them.
const specs=files('tests-frontend/').filter(f=>f.endsWith('.spec.js')&&!f.includes('/journeys/')),page=files('web/').filter(f=>/\.(js|tsx?)$/.test(f));
const now={
 files:Object.fromEntries(code.filter(f=>kb(f)>MAX_KB).map(f=>[f,stepUp(kb(f))]).sort()),
 browserTests:count(specs,/^\s*(?:for\s*\(.*\)\s*)?test\(/gm),
 fixedWaits:count(specs,/waitForTimeout\(/g),
 htmlWrites:count(page,/\.innerHTML\s*=|insertAdjacentHTML\(|dangerouslySetInnerHTML/g)
};

if(process.argv.includes('--lower')){
 const lower=(a,b)=>Math.min(a??Infinity,b);
 const next={files:{}};
 for(const [f,size] of Object.entries(now.files))if(f in LIMITS.files)next.files[f]=lower(LIMITS.files[f],size);
 for(const key of ['browserTests','fixedWaits','htmlWrites'])next[key]=lower(LIMITS[key],now[key]);
 fs.writeFileSync(FILE,JSON.stringify(next,null,1)+'\n');
}else{
 test('No file grows past its limit',()=>{
  const over=code.filter(f=>kb(f)>(LIMITS.files[f]??MAX_KB)).map(f=>f+' is '+kb(f).toFixed(1)+' KB, its limit is '+(LIMITS.files[f]??MAX_KB)+
   ': move one subject to its own file. Do not raise the limit.');
  expect(over).toEqual([]);
 });
 const ceilings={
  browserTests:'check it in tests-unit/ or tests/, or extend a browser test on the same path ("Tests" in AGENTS.md)',
  fixedWaits:'wait for what the page shows, not for a time',
  htmlWrites:'build the text in one function that escapes it, and reuse an existing place that draws it'
 };
 for(const [key,advice] of Object.entries(ceilings))test('No more '+key+' than today',()=>{
  expect(now[key]<=LIMITS[key]?'':key+': '+now[key]+', the limit is '+LIMITS[key]+'. Instead: '+advice+'.').toBe('');
 });
 test('A file that became smaller keeps its new size as its limit',()=>{
  const loose=Object.entries(LIMITS.files).filter(([f,limit])=>!fs.existsSync(new URL(f,root))||limit-stepUp(kb(f))>=2*STEP).map(([f])=>f);
  expect(loose.length?'Run: node tests-unit/limits.test.js --lower ('+loose.join(', ')+')':'').toBe('');
 });
}
