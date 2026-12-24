import {test,expect} from '@playwright/test';
import {unfold} from './unfold.js';

const save=async(page,entry_greetings)=>expect((await page.request.post('/api/settings',{headers:{Origin:new URL(page.url()).origin},data:{entry_greetings}})).ok()).toBeTruthy();

// The test vault is never locked: the page is told it is, and what the service manager would say.
async function lockedScreen(page){
 const names=['Ollama','Open WebUI','Kokoro','Whisper','Vosk','Vi Bridge'];
 await page.route('**/api/ops',route=>route.fulfill({json:{services:Object.fromEntries(names.map(n=>[n,'Starting'])),busy:true,mode:'keep',diagnostics:'Not run'}}));
 await page.route('**/api/presence',route=>route.fulfill({json:{}}));
 await page.route('**/api/chat/access',async route=>route.fulfill({json:{...await(await route.fetch()).json(),locked:true}}));
 await page.goto('/#ui-test');await page.reload();
}

test.afterEach(async({page})=>{await page.unrouteAll({behavior:'ignoreErrors'})});

test('The service list on the unlock screen is folded until asked for',async({page})=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await lockedScreen(page);
 const screen=page.locator('#vi-entry'),list=page.locator('#startup-services'),summary=screen.locator('summary',{hasText:'Local services'});
 await expect(summary).toBeVisible();
 await expect(list).toBeHidden();
 await expect(screen.getByLabel('Vault password')).toBeFocused();
 await summary.click();
 await expect(list).toBeVisible();
 await expect(list).toContainText('Ollama · Starting');
 await expect(list).toContainText('Vi Bridge · Starting');
 await summary.click();
 await expect(list).toBeHidden();
 expect(errors).toEqual([]);
});

test('The unlock screen greets with the text set in Settings → Vi Core',async({page})=>{
 test.skip(!!process.env.VI_STUDIO_URL,'Requires isolated test database.');
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');
 await page.locator('#vi-settings').click();
 await page.getByRole('tab',{name:'Vi Core',exact:true}).click();
 const card=page.locator('details.entry-greeting-settings'),list=card.getByLabel('Messages');
 await expect(list).toBeHidden();
 await card.locator('summary').click();
 await expect(list).toHaveValue('Welcome back, Flo');
 await list.fill('Vi is waiting for you');
 await card.getByRole('button',{name:'Save messages'}).click();
 await expect(list).toHaveValue('Vi is waiting for you');
 await lockedScreen(page);
 await expect(page.locator('#vi-entry h1')).toHaveText('Vi is waiting for you');
 await page.unrouteAll({behavior:'ignoreErrors'});
 await page.goto('/');
 await save(page,[]);
 await lockedScreen(page);
 await expect(page.locator('#vi-entry h1')).toHaveText('Welcome back, Flo');
 expect(errors).toEqual([]);
});
