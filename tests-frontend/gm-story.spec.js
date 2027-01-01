import {test,expect} from '@playwright/test';
import {press} from './bars.js';

// Clock, falls, Claude, exam, starting situations and carry-over, on the real page and server. Only model calls are answered here.
const KEY='vi-studio-gm-v1',PATH='/api/game-master/campaigns';
const local=page=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)),KEY);
const act=(page,name,id)=>page.locator('#gm-root [data-act="'+name+'"]'+(id===undefined?'':'[data-id="'+id+'"]')).first();
const shot=(page,name)=>page.screenshot({path:test.info().outputPath(name+'.png'),fullPage:true});
async function clear(page){
 await page.evaluate(async path=>{
  for(const x of (await (await fetch(path)).json()).items)if(!x.deleted)
   await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({op:'delete',id:x.id,rev:x.rev})});
 },PATH);
}
async function open(page){
 await page.reload();await expect(page.locator('#vi-pocket')).toBeVisible();
 await page.evaluate(()=>window.viCore.run('/go game-master'));await expect(page.locator('#gm-root')).toBeVisible();
}
async function begin(page,period="Revan's Empire",provider='ollama'){
 await act(page,'preset','starwars').click();
 await page.locator('#gm-root article',{hasText:'Old Republic'}).locator('[data-act="era"]').click();
 await act(page,'role-player').click();
 await page.locator('[data-brief="provider"]').selectOption(provider);
 await page.locator('[data-brief="period"]').selectOption(period);
 await act(page,'hero').click();await act(page,'class','smuggler').click();
 await page.locator('[data-hero]').fill('Ona Vesh');
 await act(page,'begin').click();await act(page,'start-play').click();
}
// Change the saved campaign, as if it had been played that way.
async function played(page,change){
 await page.waitForTimeout(300);
 await page.evaluate(([key,code])=>{const s=JSON.parse(localStorage.getItem(key));(0,eval)('('+code+')')(s.campaigns[0]);localStorage.setItem(key,JSON.stringify(s))},[KEY,String(change)]);
 await open(page);
 const back=act(page,'resume');if(await back.count())await back.click();
}
let problems,sent,next;
test.beforeEach(async({page})=>{
 problems=[];sent=[];next={};
 page.on('pageerror',e=>problems.push(e.message));page.on('dialog',d=>d.accept());
 await page.route('**/api/game-master',async r=>{
  const b=r.request().postDataJSON();sent.push(b);
  if(['start','time','contexts'].includes(b.op))return r.continue();
  if(b.op==='models')return r.fulfill({json:{models:[b.provider==='claude'?'claude-opus-5-6':'local'],playersVersion:2}});
  if(b.op==='exam')return r.fulfill({json:{question:'Question '+b.n,answer:'An answer',expected:'The expected one',verdict:b.n%2?'right':'wrong',reason:'Because.',total:20,next:b.n<20?b.n+1:null}});
  if(b.op==='turn')return r.fulfill({json:{narration:'Rain on the landing pad.',choices:['Look around','Wait'],dialogue:[],world:{location:'Landing pad'},time:b.context.time||{minute:1080,shift:0,world:'Taris',done:b.context.dossier==='starwars-revans-empire'?[{id:'foerost',result:'happened'}]:[],deadlines:[],label:'Day 1 · 18:00 · Taris'},...next}});
  return r.fulfill({status:502,json:{error:{code:'gm_plot',message:'None.'}}});
 });
 await page.goto('/');await expect(page.locator('#vi-pocket')).toBeVisible();await clear(page);
 await page.evaluate(key=>localStorage.removeItem(key),KEY);await open(page);
});
test.afterEach(async({page})=>{
 await page.unrouteAll({behavior:'ignoreErrors'});await page.evaluate(key=>localStorage.removeItem(key),KEY);await clear(page);expect(problems).toEqual([]);
});

test('The clock shows in play and the time buttons move it',async({page})=>{
 await begin(page);
 await expect(page.locator('#gm-root')).toContainText('Rain on the landing pad.');
 const clock=page.locator('.gm-time').first();
 await expect(clock).toContainText('Day 1');await shot(page,'clock');
 await page.locator('#gm-root [data-id="cheats"]').first().click();
 await page.locator('[data-act="time-skip"][data-n="7"]').click();
 await expect(clock).toContainText('Day 8');await shot(page,'cheats');
});

test('The dice stay inside their frame, and the opponent has a name',async({page})=>{
 await begin(page);await expect(page.locator('#gm-root')).toContainText('Rain on the landing pad.');
 await page.locator('[data-gm-draft="action"]').fill('I punch the guard.');await act(page,'play').click();
 await expect(page.locator('.gm-check').first()).toContainText('Guard · 8 HP');
 await act(page,'resolve').click();
 const tray=page.locator('.gm-check .vd-tray.vd-on');await expect(tray).toBeVisible();await page.waitForTimeout(500);
 const [box,frame]=await tray.evaluate(t=>[t,t.closest('.gm-check')].map(x=>{const r=x.getBoundingClientRect();return [r.left,r.right,r.top,r.bottom]}));
 await shot(page,'dice');
 expect(box[0]).toBeGreaterThanOrEqual(frame[0]);expect(box[1]).toBeLessThanOrEqual(frame[1]);
 expect(box[2]).toBeGreaterThanOrEqual(frame[2]);expect(box[3]).toBeLessThanOrEqual(frame[3]);
 expect(Math.abs((box[0]+box[1])-(frame[0]+frame[1]))).toBeLessThan(4);
});

test('Time can pass between two scenes, and the journal can be copied',async({page,context})=>{
 await context.grantPermissions(['clipboard-read','clipboard-write']);
 await begin(page);await expect(page.locator('#gm-root')).toContainText('Rain on the landing pad.');
 await page.getByText('Let time pass',{exact:true}).click();await shot(page,'pass');
 await page.getByRole('button',{name:'A day',exact:true}).click();
 await expect.poll(()=>sent.filter(b=>b.op==='turn').at(-1).context.action).toBe('Let one day pass.');
 if(!await page.locator('.gm-ledger').isVisible())await act(page,'journal').click();
 await page.locator('[data-journal-filter]').selectOption('decision');
 const copy=act(page,'copy-journal'),filter=page.locator('[data-journal-filter]');
 expect((await copy.boundingBox()).x).toBeLessThan((await filter.boundingBox()).x);
 await copy.click();
 const text=await page.evaluate(()=>navigator.clipboard.readText());
 expect(text).toMatch(/^\d\d:\d\d Decision · Let one day pass\.$/);await shot(page,'copy');
});

test('A new local game starts on the light model',async({page})=>{
 await page.route('**/api/game-master',r=>r.request().postDataJSON().op==='models'?r.fulfill({json:{models:['big:35b','gemma3:4b'],playersVersion:2}}):r.fallback());
 await begin(page);await expect(page.locator('#gm-root')).toContainText('Rain on the landing pad.');
 expect(sent.filter(b=>b.op==='turn')[0].model).toBe('gemma3:4b');
});

test('A hero at 0 vitality falls into a new situation instead of ending',async({page})=>{
 await begin(page);await expect(page.locator('#gm-root')).toContainText('Rain on the landing pad.');
 await played(page,c=>{c.sheet.hp=0});
 await expect(act(page,'downfall')).toBeVisible();await shot(page,'fall');
 await act(page,'downfall').click();
 await expect.poll(async()=>(await local(page)).campaigns[0].sheet.hp).toBeGreaterThan(0);
});

test('Claude shows its draft while writing, then the checked scene and its price',async({page})=>{
 let release;const held=new Promise(r=>release=r);
 await page.exposeFunction('sceneReady',()=>held);
 await page.evaluate(()=>{
  const real=window.fetch;
  window.fetch=(path,opt)=>String(path)!=='/api/game-master/stream'?real(path,opt):Promise.resolve(new window.Response(new window.ReadableStream({async start(out){
   const put=x=>out.enqueue(new TextEncoder().encode('data: '+JSON.stringify(x)+'\n\n'));
   put({type:'draft',text:'A draft of rain'});await window.sceneReady();
   put({type:'result',result:{narration:'Rain, checked.',choices:['Wait'],dialogue:[],world:{},cost:.02}});out.close();
  }})));
 });
 await begin(page,"Revan's Empire",'claude');
 await expect(page.locator('[data-live-scene]')).toHaveText('A draft of rain');
 release();
 await expect(page.locator('#gm-root')).toContainText('Rain, checked.');
 await expect(page.locator('[data-live-scene]')).toHaveCount(0);
 await expect(page.locator('#gm-root')).toContainText('Last scene $0.020');await shot(page,'claude');
});

test('The exam runs from Game settings and keeps its result',async({page})=>{
 await page.locator('[data-game-settings] summary').click();await act(page,'exam-open').click();
 await expect(page.locator('[data-exam="model"]')).toHaveValue('local');
 await act(page,'exam-run').click();
 await expect(page.locator('.gm-exam-row')).toHaveCount(20);
 await expect(page.getByText('The expected one',{exact:true}).first()).toBeHidden();
 await expect(page.locator('.gm-exam-table tbody tr')).toHaveCount(1);
 await shot(page,'exam');
});

test('Starting situations can be rewritten, switched off and reused as a template',async({page})=>{
 await page.locator('[data-game-settings] summary').click();await act(page,'contexts-open').click();
 const group=page.locator('.gm-contexts').first();await group.locator('summary').click();
 await group.locator('[data-context-on]').first().uncheck();
 await group.locator('[data-context-text]').nth(1).fill('My own situation.');
 await act(page,'contexts-save').click();
 await expect(page.locator('#gm-root')).toContainText('Starting situations saved.');await shot(page,'situations');
 const saved=Object.values((await local(page)).contexts)[0];
 expect(saved.off).toHaveLength(1);expect(Object.values(saved.text)).toEqual(['My own situation.']);
 await act(page,'contexts-template').click();
 await expect(page.locator('[data-template="contexts"]')).toHaveValue(/My own situation\./);
 await act(page,'save-setting').click();
 await expect(page.locator('#gm-root')).toContainText('Mandalorian Wars variant');
});

test('A hero of the finished war starts again one year later',async({page})=>{
 await begin(page,'Mandalorian Wars');await expect(page.locator('#gm-root')).toContainText('Rain on the landing pad.');
 await expect(act(page,'carry-hero')).toHaveCount(0);
 await played(page,c=>{c.worldState.time.done=[...(c.worldState.time.done||[]),{id:'malachor',result:'happened'}];c.sheet.credits=777});
 await act(page,'carry-hero').click();await expect(page.locator('[data-start-line]').first()).toBeVisible();
 await act(page,'start-play').click();
 await expect.poll(async()=>(await local(page)).campaigns.length).toBe(2);
 const c=(await local(page)).campaigns[0];
 expect(c.setup.dossier).toBe('starwars-revans-empire');expect(c.sheet.credits).toBe(777);
});

test('The Claude key is saved from Settings and never kept in the page',async({page})=>{
 let body;await page.route('**/api/credentials/anthropic',r=>{body=r.request().postDataJSON();return r.fulfill({json:{saved:true}})});
 await press(page.locator('#vi-settings'));await page.getByRole('tab',{name:'Connections',exact:true}).click();
 await page.locator('summary',{hasText:'Claude API'}).click();
 await page.locator('#anthropic-key').fill('sk-ant-dummy-value');await shot(page,'key');
 await page.locator('#anthropic-save').click();
 await expect.poll(()=>body?.secret).toBe('sk-ant-dummy-value');
 await expect(page.locator('#anthropic-key')).toHaveValue('');
 expect(await page.evaluate(()=>JSON.stringify(localStorage))).not.toContain('sk-ant-dummy');
});
