import {test,expect} from '@playwright/test';
import {unfold} from './unfold.js';
import {contrasts} from './contrast.js';
import {press} from './bars.js';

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
 await press(page.locator('#vi-settings'));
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

const unlockRoute=(page,status=200)=>page.route('**/api/vault/unlock',route=>route.fulfill({status,json:status===200?{}:{error:{message:'Refused'}}}));

test('The unlock screen has its parts, an accent button and readable text, and fits a small window',async({page})=>{
 await page.setViewportSize({width:700,height:600});
 await lockedScreen(page);
 const screen=page.locator('#vi-entry'),go=screen.getByRole('button',{name:'Unlock'});
 await expect(screen.locator('#entry-face svg')).toBeVisible();
 await expect(screen.locator('h1')).not.toBeEmpty();
 for(const part of [screen.getByLabel('Vault password'),go,screen.getByRole('button',{name:'Show password'}),screen.locator('summary',{hasText:'Local services'})])await expect(part).toBeInViewport({ratio:1});
 expect(await go.evaluate(b=>[getComputedStyle(b).backgroundColor,getComputedStyle(b).color,getComputedStyle(b).backgroundImage])).toEqual(['rgb(147, 133, 248)','rgb(9, 10, 20)','none']);
 expect(await screen.evaluate(s=>[s.scrollWidth-s.clientWidth,s.scrollHeight-s.clientHeight])).toEqual([0,0]);
 await screen.locator('summary').click();
 const found=await contrasts(page,'#vi-entry *');
 expect(found.length).toBeGreaterThanOrEqual(5);
 expect(found.filter(f=>f.ratio<4.5)).toEqual([]);
});

test('The eye shows and hides the password, keeps the text, and the field is hidden again once sent',async({page})=>{
 await lockedScreen(page);
 let release;const gate=new Promise(done=>release=done);
 await page.route('**/api/vault/unlock',async route=>{await gate;await route.fulfill({status:403,json:{error:{message:'Refused'}}})});
 const field=page.locator('#entry-key'),eye=page.locator('#entry-eye');
 await field.fill('made-up-zeph-pass');
 await expect(eye).toHaveAccessibleName('Show password');await expect(eye).toHaveAttribute('aria-pressed','false');
 await eye.click();
 await expect(field).toHaveAttribute('type','text');await expect(field).toHaveValue('made-up-zeph-pass');await expect(field).toBeFocused();
 await expect(eye).toHaveAccessibleName('Hide password');await expect(eye).toHaveAttribute('aria-pressed','true');
 await eye.click();
 await expect(field).toHaveAttribute('type','password');await expect(field).toBeFocused();
 await eye.click();await field.press('Enter');
 await expect(field).toHaveAttribute('type','password');await expect(eye).toHaveAttribute('aria-pressed','false');
 release();
 await expect(page.locator('#entry-note')).toHaveText('Could not unlock. Check your vault password.');
});

test('Enter unlocks',async({page})=>{
 await lockedScreen(page);await unlockRoute(page);
 await page.locator('#entry-key').fill('made-up-zeph-pass');await page.locator('#entry-key').press('Enter');
 await expect(page.locator('#vi-entry')).toHaveCount(0);
});
