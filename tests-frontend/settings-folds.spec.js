import {test,expect} from '@playwright/test';
import {press} from './bars.js';

const openSettings=page=>press(page.locator('#vi-settings'));

test('Every Settings card is a closed, half-width collapsible',async({page})=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');
 await openSettings(page);
 for(const name of ['Appearance','Assistant','Connections','Workplace and data','Vi Core']){
  await page.getByRole('tab',{name,exact:true}).click();
  const panel=page.getByRole('tabpanel');
  await expect(panel.locator('details.settings-fold').first()).toBeVisible();
  if(name==='Assistant')await expect(panel.locator('summary',{hasText:'Close without confirmation'})).toBeVisible();
  const state=await panel.evaluate(node=>({
   loose:[...node.querySelectorAll('.card')].filter(c=>!c.closest('details.settings-fold')).length,
   open:node.querySelectorAll('details.settings-fold[open]').length,
   widest:Math.max(...[...node.querySelectorAll('details.settings-fold')].map(d=>d.getBoundingClientRect().width))/node.getBoundingClientRect().width,
  }));
  expect(state.loose,name).toBe(0);
  expect(state.open,name).toBe(0);
  expect(state.widest,name).toBeLessThan(.55);
 }
 await page.getByRole('tab',{name:'Assistant',exact:true}).click();
 const speed=page.getByLabel('Playback speed');
 await expect(speed).toBeHidden();
 await page.locator('summary',{hasText:'Kokoro playback'}).click();
 await expect(speed).toBeVisible();
 expect(errors).toEqual([]);
});

test('The locked vault notice opens the card that holds the password',async({page})=>{
 await page.goto('/');
 await expect(page.locator('.daily-greeting h1')).toBeVisible();
 await page.route('**/api/settings',async route=>{
  if(route.request().method()!=='GET')return route.continue();
  const json=await(await route.fetch()).json();
  json.credential_storage_mode='encrypted_vault';
  json.encrypted_vault={...json.encrypted_vault,exists:true,unlocked:false};
  await route.fulfill({json});
 });
 await openSettings(page);
 await page.getByRole('tab',{name:'Appearance',exact:true}).click();
 await page.locator('#vault-notice button').click();
 await expect(page.locator('#vault-password')).toBeFocused();
 await page.unrouteAll({behavior:'ignoreErrors'});
});
