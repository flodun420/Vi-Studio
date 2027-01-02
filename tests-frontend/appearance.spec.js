import {test,expect} from '@playwright/test';
import {contrasts} from './contrast.js';
import {go} from './bars.js';

const ACCENTS={dashboard:'#9385f8',assistant:'#65ded4',writer:'#be9af7','game-master':'#eba66b',library:'#709eff',settings:'#a7b5ca',planner:'#83cba7',loulou:'#77e6cd'};
const PAGES=['dashboard','assistant','writer','game-master','library','settings'];
const rgb=hex=>'rgb('+[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)).join(', ')+')';
const value=(page,name,selector='html')=>page.locator(selector).first().evaluate((n,name)=>getComputedStyle(n).getPropertyValue(name).trim().toLowerCase(),name);
const set=(page,patch)=>page.evaluate(patch=>window.viAppearance.set(patch),patch);
const moving=page=>page.evaluate(()=>document.getAnimations().length);
async function start(page){await page.goto('/');await expect(page.locator('#vi-pocket')).toBeVisible()}

let errors;
test.beforeEach(({page})=>{errors=[];page.on('pageerror',e=>errors.push(e.message))});
test.afterEach(()=>expect(errors).toEqual([]));

test('Text on the shared panels, buttons and fields is readable',async({page})=>{
 test.setTimeout(60_000);
 await start(page);
 const parts=':is(.card,.card *,.button,.button *,.text-input,select)';
 for(const route of PAGES){
  await go(page,route);await page.waitForTimeout(400);
  for(const tab of route==='settings'?['Appearance','Assistant','Connections','Workplace and data','Vi Core']:['']){
   if(tab)await page.getByRole('tab',{name:tab,exact:true}).click();
   await page.evaluate(()=>document.querySelectorAll('#view details').forEach(n=>{n.open=true}));
   await page.waitForTimeout(300);
   expect((await contrasts(page,'#main-content '+parts)).filter(n=>n.ratio<4.5),route+' '+tab).toEqual([]);
  }
 }
});

test('Reduced motion stops everything, Vi’s orbits included, and is remembered',async({page})=>{
 await start(page);
 await expect.poll(()=>moving(page)).toBeGreaterThan(0);
 expect(await page.evaluate(()=>window.viAppearance.reduced())).toBe(false);
 await page.evaluate(()=>{window.heard=[];document.addEventListener('vi:appearance',e=>window.heard.push(e.detail.motion))});
 await set(page,{motion:true});
 expect(await page.evaluate(()=>window.heard)).toEqual([true]);
 await expect(page.locator('html')).toHaveAttribute('data-motion','reduced');
 for(const route of ['dashboard','assistant','game-master']){await go(page,route);await expect.poll(()=>moving(page),route).toBe(0)}
 await page.reload();await expect(page.locator('#vi-pocket')).toBeVisible();
 expect(await page.evaluate(()=>window.viAppearance.reduced())).toBe(true);
 await expect.poll(()=>moving(page)).toBe(0);
 await set(page,{motion:false});
 await expect(page.locator('html')).not.toHaveAttribute('data-motion',/./);
 await expect.poll(()=>moving(page)).toBeGreaterThan(0);
});

test('Reduced motion also stops the decorations drawn before and after an element',async({page})=>{
 await start(page);
 await page.addStyleTag({content:'@keyframes probe{to{opacity:0}} #probe::before,#probe::after{content:"x";animation:probe 1s infinite}'});
 await page.evaluate(()=>{const n=document.createElement('div');n.id='probe';document.body.append(n)});
 const decorations=()=>page.evaluate(()=>document.getAnimations().filter(a=>a.effect.target.id==='probe').length);
 await expect.poll(decorations).toBe(2);
 await set(page,{motion:true});
 await expect.poll(decorations).toBe(0);
});

test('The system preference for less motion does the same, even changed while open',async({page})=>{
 await start(page);
 await expect.poll(()=>moving(page)).toBeGreaterThan(0);
 await page.emulateMedia({reducedMotion:'reduce'});
 await expect.poll(()=>moving(page)).toBe(0);
 expect(await page.evaluate(()=>[window.viAppearance.reduced(),window.viAppearance.get().motion])).toEqual([true,false]);
 await page.emulateMedia({reducedMotion:'no-preference'});
 await expect.poll(()=>moving(page)).toBeGreaterThan(0);
});

test('Solid panels, and pictures off, change only their own attribute',async({page})=>{
 await start(page);
 const html=page.locator('html');
 for(const name of ['data-motion','data-panels','data-gm-pictures'])await expect(html).not.toHaveAttribute(name,/./);
 await set(page,{solid:true});
 expect(await value(page,'--vi-surface')).toBe('#151620');
 await set(page,{pictures:false});await expect(html).toHaveAttribute('data-gm-pictures','off');
 expect(await page.evaluate(()=>window.viAppearance.get())).toEqual({motion:false,solid:true,pictures:false});
 await set(page,{solid:false,pictures:true});
 for(const name of ['data-panels','data-gm-pictures'])await expect(html).not.toHaveAttribute(name,/./);
});

for(const [name,saved] of [['broken text','{oops'],['a list','[1]'],['nothing','null'],['wrong types','{"motion":"yes","solid":1,"pictures":null,"other":true}']])
 test('A saved appearance made of '+name+' gives the defaults',async({page})=>{
  await page.addInitScript(saved=>localStorage.setItem('vi.appearance',saved),saved);
  await start(page);
  expect(await page.evaluate(()=>window.viAppearance.get())).toEqual({motion:false,solid:false,pictures:true});
 });

test('The keyboard focus is outlined with the accent: a button, a field and a link',async({page})=>{
 await start(page);await go(page,'settings');
 await page.getByRole('tab',{name:'Workplace and data',exact:true}).click();
 await expect(page.locator('#view .settings-fold').first()).toBeAttached();
 await page.evaluate(()=>document.querySelectorAll('#view details').forEach(n=>{n.open=true}));
 await page.keyboard.press('Shift');
 for(const [name,node] of [['button',page.locator('#view button.button:visible').first()],['field',page.locator('#view input[type=text]:visible,#view input:not([type]):visible').first()],['link',page.locator('#view a[href]:visible').first()],['page button',page.locator('#primary-nav [data-route=writer]')]]){
  await node.focus();
  await expect.poll(()=>node.evaluate(n=>{const s=getComputedStyle(n);return [s.outlineStyle,s.outlineWidth,s.outlineColor]}),name).toEqual(['solid','2px',rgb(ACCENTS.settings)]);
 }
});
