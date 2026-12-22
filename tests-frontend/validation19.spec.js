import { test, expect } from '@playwright/test';

test('3.2 build and all six pages load without JavaScript errors', async ({page}) => {
  const errors = [], missing = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('response', r => { if ([401,403,404].includes(r.status())) missing.push(new URL(r.url()).pathname); });
  await page.goto('/');
  await expect(page.locator('#vi-pocket')).toBeVisible();
  await expect(page).toHaveTitle('Vi Studio · 3.2.15');
  expect(await page.request.get('/api/build').then(r=>r.json())).toMatchObject({studio:'3.2.15', phase:'2.10-weather', weather:true, vi_core:'1.8'});
  for (const route of ['dashboard','assistant','writer','game-master','library','settings']) {
    await page.locator('.nav-item[data-route="'+route+'"]').click();
    await expect(page.locator('.nav-item[data-route="'+route+'"]')).toHaveAttribute('aria-current','page');
    await expect(page.locator('#view')).toBeVisible();
    await expect(page.locator('#startup-error')).toBeHidden();
    await page.screenshot({path:'artifacts/validation-'+route+'.png'});
  }
  for(const name of ['Appearance','Assistant','Connections','Workplace and data','Vi Core']){
    await page.getByRole('tab',{name,exact:true}).click();
    await expect(page.getByRole('tabpanel',{name,exact:true})).toBeVisible();
  }
  expect(errors).toEqual([]);
  expect(missing).toEqual([]);
});

test('missing Vi Core has actionable startup diagnostics instead of track exception', async ({page}) => {
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/vi-core.js',r=>r.fulfill({status:404,body:'Not found'}));
  await page.goto('/');
  await expect(page.locator('#startup-error')).toBeVisible();
  await expect(page.locator('[data-startup-detail]')).toContainText('Quit the old Studio server');
  expect(errors).toEqual([]);
});
