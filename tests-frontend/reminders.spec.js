import {test,expect} from '@playwright/test';
import {unfold} from './unfold.js';
import {press} from './bars.js';
const post=(page,body)=>page.evaluate(async body=>{const r=await fetch('/api/settings',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});if(!r.ok)throw Error('Settings save failed: '+r.status)},body);
const saved=page=>page.evaluate(async()=>(await (await fetch('/api/settings')).json()).desktop_reminders);
const defaults={desktop_reminders:{enabled:true,speak:false}};

test.beforeEach(async({page})=>{await page.goto('/');await expect(page.locator('#vi-pocket')).toBeVisible();await post(page,defaults)});
test.afterEach(async({page})=>{await post(page,defaults)});

test('Reminder switches are saved from Settings',async({page})=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await press(page.locator('#vi-settings'));await page.getByRole('tab',{name:'Workplace and data'}).click();await unfold(page);
 const card=page.locator('.reminders-card');
 await expect(card.getByLabel('Desktop reminders')).toBeChecked();
 await expect(card.getByLabel('Speak reminders')).not.toBeChecked();
 await expect(card).toContainText('Keep services running');
 await card.getByLabel('Speak reminders').check();
 await expect.poll(()=>saved(page)).toEqual({enabled:true,speak:true});
 await card.getByLabel('Desktop reminders').uncheck();
 await expect.poll(()=>saved(page)).toEqual({enabled:false,speak:true});
 await page.screenshot({path:'artifacts/settings-reminders.png'});
 expect(errors).toEqual([]);
});

test('The Planner leaves notifications to the server',async({page})=>{
 await page.getByRole('button',{name:'Open planner',exact:true}).click();
 await expect(page.getByRole('button',{name:'Calendar',exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:'Enable notifications'})).toHaveCount(0);
});

test('Settings tell when the last backup was made',async({page})=>{
 await press(page.locator('#vi-settings'));await page.getByRole('tab',{name:'Workplace and data'}).click();
 await expect(page.locator('.backup-card')).toContainText('No daily backup yet');
});
