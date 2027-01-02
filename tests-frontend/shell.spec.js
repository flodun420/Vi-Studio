import {test,expect} from '@playwright/test';
import {go,pinBars} from './bars.js';

test.beforeEach(({page})=>pinBars(page));

const box=locator=>locator.boundingBox();

test.beforeEach(async({page})=>{await page.goto('/');await expect(page.locator('#vi-pocket')).toBeVisible()});

test('The header holds the six pages, in order, and nothing else',async({page})=>{
 await expect(page.locator('.shell-header .brand')).toHaveCount(0);
 for(const route of ['dashboard','game-master','settings']){
  await go(page,route);
  await expect(page.locator('#page-title')).toHaveCount(0);
 }
 expect(await page.locator('#primary-nav button').evaluateAll(all=>all.map(b=>b.getAttribute('aria-label'))))
  .toEqual(['Dashboard','Assistant','Writer','Game Master','Builder','Settings']);
 await expect(page.locator('#vi-dock [data-route=settings]')).toHaveCount(0);
});

test('Each button of the header opens its page and is marked as the current one',async({page})=>{
 for(const route of ['dashboard','assistant','writer','game-master','library','settings']){
  const button=page.locator('.nav-item[data-route="'+route+'"]');
  await button.click();await expect(button).toHaveAttribute('aria-current','page');
  await expect(page.locator('#primary-nav [aria-current=page]')).toHaveCount(1);
 }
});

test('Search stays at the end of the bottom bar whatever loads first',async({page})=>{
 await page.route('**/global-search.js',async route=>{await new Promise(done=>setTimeout(done,1500));await route.continue()});
 await page.reload();
 const search=page.locator('#vi-dock').getByRole('button',{name:'Search',exact:true});
 await expect(search).toBeVisible();await expect(page.locator('#studio-clock')).toBeVisible();
 expect((await box(search)).x).toBeGreaterThan((await box(page.locator('#vi-pocket'))).x);
 await page.unrouteAll({behavior:'ignoreErrors'});
});

test('A session button shows its panel in the place of the last one, and is marked',async({page})=>{
 const campaign={id:'pressedrun',name:'Pressed run',created:1700000000000,setup:{world:'starwars'},provider:'ollama',model:'',scene:[],journal:[],
  sheet:{name:'Scout',archetype:'smuggler',attrs:{might:2,reflex:3,grit:2,wits:2,presence:2,insight:2},skills:{},hp:10,hpMax:10,inv:[],credits:0,meters:{light_dark:0,pressure:0,reputation:0}}};
 await page.evaluate(c=>localStorage.setItem('vi-studio-gm-v1',JSON.stringify({v:1,campaigns:[c],current:null})),campaign);
 await page.reload();await expect(page.locator('#vi-pocket')).toBeVisible();
 await go(page,'game-master');
 await page.locator('[data-act=open][data-id=pressedrun]').click();
 const tab=name=>page.locator('.gm-tabs').getByRole('button',{name,exact:true});
 const panel=name=>page.locator('.gm-arranged [data-panel-key="'+name+'"]');
 for(const [on,off] of [['Inventory','Character'],['Character','Inventory']]){
  await tab(on).click();
  await expect(panel(on)).toBeVisible();await expect(tab(on)).toHaveAttribute('aria-pressed','true');
  await expect(panel(off)).toHaveCount(0);await expect(tab(off)).toHaveAttribute('aria-pressed','false');
 }
 await tab('Journal').focus();const journal=await tab('Journal').getAttribute('aria-pressed');
 await tab('Journal').click();
 await expect(tab('Journal')).toHaveAttribute('aria-pressed',journal==='true'?'false':'true');
});

test('The narrow header keeps the six pages on one line, without a new adventure button',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await go(page,'game-master');
 await expect(page.locator('#gm-root [data-act=new]')).toBeVisible();
 await expect(page.locator('.shell-header').getByRole('button',{name:'Start new adventure'})).toHaveCount(0);
 const nav=await box(page.locator('#primary-nav')),header=await box(page.locator('.shell-header'));
 expect(nav.x+nav.width).toBeLessThanOrEqual(390);
 expect(header.height).toBeLessThan(60);
});

test('The date of the clock opens the Planner on the month',async({page})=>{
 const clock=page.locator('#studio-clock');
 await clock.getByRole('button',{name:'Open calendar',exact:true}).click();
 const planner=page.getByRole('dialog',{name:'Planner & Tasks'});
 await expect(planner.getByRole('button',{name:'Month',exact:true})).toHaveAttribute('aria-pressed','true');
 await expect(planner.locator('.pl-daycell')).toHaveCount(42);
 // Closing it brings the tiles up to date.
 const refreshed=page.waitForRequest(request=>request.url().includes('/api/planner?'));
 await planner.getByRole('button',{name:'Close Planner'}).click();
 await refreshed;
});

test('The clock still reorders with Alt and the arrows, from its date too',async({page})=>{
 const button=page.locator('#studio-clock').getByRole('button',{name:'Open calendar',exact:true});
 const place=()=>page.locator('#studio-clock').evaluate(n=>[...n.parentElement.children].indexOf(n));
 const before=await place();
 await button.focus();
 await page.keyboard.press(before===0?'Alt+ArrowRight':'Alt+ArrowLeft');
 expect(await place()).toBe(before===0?1:before-1);
 await expect(button).toBeFocused();
});
