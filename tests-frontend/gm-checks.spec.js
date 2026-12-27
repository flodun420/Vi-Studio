import {test,expect} from '@playwright/test';

// The bonus next to "Roll d20" is the one the server rolls. Real page and rules; only the narrator is answered here.
const KEY='vi-studio-gm-v1',PATH='/api/game-master/campaigns';
const act=(page,name,id)=>page.locator('#gm-root [data-act="'+name+'"]'+(id===undefined?'':'[data-id="'+id+'"]')).first();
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
let problems;
test.beforeEach(async({page})=>{
 problems=[];
 page.on('pageerror',e=>problems.push(e.message));page.on('dialog',d=>d.accept());
 await page.route('**/api/game-master',async r=>{
  const b=r.request().postDataJSON();
  if(['start','time','contexts'].includes(b.op))return r.continue();
  if(b.op==='models')return r.fulfill({json:{models:['local'],playersVersion:2}});
  if(b.op==='turn')return r.fulfill({json:{narration:'Rain on the landing pad.',choices:['Look around','Wait'],dialogue:[],world:{location:'Landing pad'}}});
  return r.fulfill({status:502,json:{error:{code:'gm_plot',message:'None.'}}});
 });
 await page.goto('/');await expect(page.locator('#vi-pocket')).toBeVisible();await clear(page);
 await page.evaluate(key=>localStorage.removeItem(key),KEY);await open(page);
});
test.afterEach(async({page})=>{
 await page.unrouteAll({behavior:'ignoreErrors'});await page.evaluate(key=>localStorage.removeItem(key),KEY);await clear(page);expect(problems).toEqual([]);
});

test('A dodge rolls the bonus the player sees',async({page})=>{
 await act(page,'preset','starwars').click();
 await page.locator('#gm-root article',{hasText:'Old Republic'}).locator('[data-act="era"]').click();
 await act(page,'role-player').click();
 await page.locator('[data-brief="provider"]').selectOption('ollama');
 await page.locator('[data-brief="period"]').selectOption("Revan's Empire");
 await act(page,'hero').click();await act(page,'class','smuggler').click();
 await page.locator('[data-hero]').fill('Ona Vesh');
 await act(page,'begin').click();await act(page,'start-play').click();
 await expect(page.locator('#gm-root')).toContainText('Rain on the landing pad.');
 await page.locator('[data-gm-draft="action"]').fill('I dodge.');await act(page,'play').click();
 await expect(page.locator('.gm-check').first()).toContainText('Reflex · d20 +4');
 await act(page,'resolve').click();
 await expect.poll(()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)).campaigns[0].journal.find(e=>e.kind==='roll'&&e.text.startsWith('save_reflex'))?.text,KEY)).toMatch(/\] \+4 = \d+ vs 12/);
});
