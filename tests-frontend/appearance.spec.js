/* global louOpen */
import {test,expect} from '@playwright/test';
import {contrasts} from './contrast.js';

const ACCENTS={dashboard:'#9385f8',assistant:'#65ded4',writer:'#be9af7','game-master':'#eba66b',library:'#709eff',settings:'#a7b5ca',planner:'#83cba7',loulou:'#77e6cd'};
const PAGES=['dashboard','assistant','writer','game-master','library','settings'];
const rgb=hex=>'rgb('+[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)).join(', ')+')';
const luminance=hex=>{const [r,g,b]=[1,3,5].map(i=>{const v=parseInt(hex.slice(i,i+2),16)/255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4});return .2126*r+.7152*g+.0722*b};
const contrast=(a,b)=>{const [hi,lo]=[luminance(a),luminance(b)].sort((x,y)=>y-x);return (hi+.05)/(lo+.05)};
const value=(page,name,selector='html')=>page.locator(selector).first().evaluate((n,name)=>getComputedStyle(n).getPropertyValue(name).trim().toLowerCase(),name);
const go=(page,route)=>page.locator('#primary-nav [data-route='+route+']').click();
const set=(page,patch)=>page.evaluate(patch=>window.viAppearance.set(patch),patch);
const moving=page=>page.evaluate(()=>document.getAnimations().length);
async function start(page){await page.goto('/');await expect(page.locator('#vi-pocket')).toBeVisible()}

let errors;
test.beforeEach(({page})=>{errors=[];page.on('pageerror',e=>errors.push(e.message))});
test.afterEach(()=>expect(errors).toEqual([]));

test('Each page has its own accent, and the attribute alone changes it',async({page})=>{
 await start(page);
 for(const route of PAGES){
  await go(page,route);
  await expect(page.locator('html')).toHaveAttribute('data-space',route);
  expect(await value(page,'--vi-accent'),route).toBe(ACCENTS[route]);
 }
 for(const [space,accent] of Object.entries(ACCENTS)){
  await page.evaluate(space=>{document.documentElement.dataset.space=space},space);
  expect(await value(page,'--vi-accent'),space).toBe(accent);
 }
 // A window keeps its own accent, whatever the page under it.
 await page.evaluate(()=>{const n=document.createElement('div');n.id='probe';n.dataset.space='planner';document.body.append(n);document.documentElement.dataset.space='writer'});
 expect(await value(page,'--vi-accent','#probe')).toBe(ACCENTS.planner);
});

test('Each small window keeps its own accent over any page',async({page})=>{
 await start(page);await go(page,'game-master');
 const dock=name=>page.locator('#vi-dock').getByRole('button',{name,exact:true});
 await dock('Vi').click();expect(await value(page,'--vi-accent','#ask-vi-panel')).toBe(ACCENTS.assistant);await dock('Vi').click();
 await dock('Quick Note').click();expect(await value(page,'--vi-accent','#pocket-panel')).toBe(ACCENTS.writer);
 await page.locator('#pocket-panel').getByRole('button',{name:'New note'}).click();
 expect(await value(page,'--vi-accent','.pocket-note')).toBe(ACCENTS.writer);
 await page.evaluate(()=>window.viPlanner.open(globalThis.api,'tasks'));
 expect(await value(page,'--vi-accent','.pl-dialog')).toBe(ACCENTS.planner);
 await page.getByRole('button',{name:'Close Planner'}).click();
 await page.evaluate(()=>louOpen(()=>{}));
 expect(await value(page,'--vi-accent','.lou-dialog')).toBe(ACCENTS.loulou);
});

test('The shared colors, and the page in the background color',async({page})=>{
 await start(page);
 for(const [name,color] of [['--vi-bg','#090a14'],['--vi-text','#e9ebf5'],['--vi-muted','#9da4b9'],['--vi-float','#151620'],['--vi-surface-raised','#1a1b24'],['--vi-on-accent','#090a14'],['--vi-error','#ff98a4'],['--vi-success','#7fe0a8']])
  expect(await value(page,name),name).toBe(color);
 expect(await page.evaluate(()=>{
  const n=document.createElement('div');n.style.background='var(--vi-surface)';document.body.append(n);
  const color=getComputedStyle(n).backgroundColor;n.remove();return color;
 })).toBe('rgba(255, 255, 255, 0.05)');
 expect(await page.evaluate(()=>getComputedStyle(document.body).backgroundColor)).toBe(rgb('#090a14'));
 expect(await page.evaluate(()=>getComputedStyle(document.body).color)).toBe(rgb('#e9ebf5'));
});

test('Every control of the six pages has the rounded corners of Aurora',async({page})=>{
 await start(page);
 for(const route of PAGES){
  await go(page,route);
  if(route==='assistant')await expect(page.locator('#vi-history-panel [data-history-tab=chats]')).toBeVisible();
  expect(await page.locator('button,select,textarea,input:not([type=checkbox],[type=range],[type=color],[type=file])').evaluateAll(all=>all.filter(n=>{
    // A control without a border or a background has no corner to see.
    const s=getComputedStyle(n);return n.checkVisibility({visibilityProperty:true})&&(s.borderTopWidth!=='0px'||s.backgroundColor!=='rgba(0, 0, 0, 0)');
   })
   .map(n=>[n.id||n.getAttribute('aria-label')||n.className,getComputedStyle(n).borderTopLeftRadius]).filter(([,radius])=>!radius.includes('%')&&parseFloat(radius)<12)),route).toEqual([]);
 }
});

test('Text on a filled accent is always dark, on the six pages',async({page})=>{
 await start(page);
 const on=await value(page,'--vi-on-accent');
 for(const [space,accent] of Object.entries(ACCENTS))expect(contrast(on,accent),space).toBeGreaterThanOrEqual(4.5);
 let filled=0;
 for(const route of PAGES){
  await go(page,route);await page.waitForTimeout(400);
  const found=await page.evaluate(()=>{
   const probe=document.createElement('i');probe.style.color='var(--vi-accent)';document.body.append(probe);
   const accent=getComputedStyle(probe).color;probe.remove();
   return [...document.querySelectorAll('body *')].filter(n=>n.getClientRects().length&&n.textContent.trim()&&[getComputedStyle(n).backgroundColor,getComputedStyle(n).backgroundImage].some(v=>v.includes(accent)))
    .map(n=>({text:n.textContent.trim().slice(0,40),color:getComputedStyle(n).color}));
  });
  filled+=found.length;
  expect(found.filter(n=>n.color!==rgb(on)),route).toEqual([]);
 }
 expect(filled).toBeGreaterThan(0);
});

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

test('The main button is filled with the accent of its page',async({page})=>{
 await start(page);await go(page,'assistant');
 const button=page.locator('#composer button[type=submit]');
 await expect(button).toBeVisible();
 expect(await button.evaluate(n=>[getComputedStyle(n).backgroundColor,getComputedStyle(n).backgroundImage,getComputedStyle(n).color])).toEqual([rgb(ACCENTS.assistant),'none',rgb('#090a14')]);
});

test('A dialog, a menu and a floating window hide what is behind them',async({page})=>{
 await start(page);
 const dock=name=>page.locator('#vi-dock').getByRole('button',{name,exact:true});
 const solid=async(selector,name)=>{
  const node=page.locator(selector).first();await expect(node,name).toBeVisible();
  const color=await node.evaluate(n=>getComputedStyle(n).backgroundColor);
  expect(color,name).toMatch(/^rgb\(/);
 };
 await dock('Vi').click();await solid('#ask-vi-panel','Vi window');await dock('Vi').click();
 await dock('Quick Note').click();await solid('#pocket-panel','Quick Note window');await dock('Quick Note').click();
 await dock('Logs').click();await solid('#vx-log','Logs window');await dock('Logs').click();
 await page.locator('#watcher-open').click();await solid('#wt-detail','Vi Watcher');await page.locator('#watcher-open').click();
 await dock('Search').click();await solid('dialog[open]','Global search');await page.keyboard.press('Escape');
 await page.evaluate(()=>{document.body.insertAdjacentHTML('beforeend','<div id="probe" style="position:fixed;top:0"><div class="vi-menu">Menu</div><div class="vi-dialog">Dialog</div><div class="dialog-card">Card</div></div>')});
 for(const name of ['vi-menu','vi-dialog','dialog-card']){
  await solid('#probe .'+name,name);
  expect(await page.locator('#probe .'+name).evaluate(n=>getComputedStyle(n).backgroundColor),name).toBe(rgb('#151620'));
 }
 await page.evaluate(()=>document.querySelector('#probe').remove());
 await go(page,'assistant');await page.locator('#new-project').click();await solid('dialog[open]','New project');
 await page.keyboard.press('Escape');
 // The menu of a game's card in Game Master.
 await go(page,'game-master');await page.locator('#gm-root [data-act=edit-stock]').first().waitFor({state:'attached'});
 await page.locator('#gm-root [data-game-settings] > summary').click();
 await solid('#gm-root [data-game-settings] > .gm-launch','Game settings');
 const menu='#gm-root .gm-card-options:has([data-act=edit-stock])';
 await page.locator(menu).first().evaluate(n=>{for(let p=n;p;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true});
 await solid(menu+' > div','Game menu');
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
