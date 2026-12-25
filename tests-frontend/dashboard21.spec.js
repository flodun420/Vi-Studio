import {test,expect} from '@playwright/test';
test('Dashboard settings and new Assistant conversation',async({page})=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/api/models',r=>r.fulfill({json:{models:[{id:'vi',name:'Vi'}]}}));
 await page.goto('/');
 await expect(page.locator('.daily-greeting h1')).toBeVisible();
 await expect(page.locator('.daily-hologram')).toBeVisible();
 await page.locator('#dashboard-customize').click();
 await page.getByRole('checkbox',{name:'Writer',exact:true}).uncheck();
 await expect(page.locator('[data-widget=writer]')).toBeHidden();
 await page.reload();
 await page.locator('#dashboard-customize').click();
 await expect(page.getByRole('checkbox',{name:'Writer',exact:true})).not.toBeChecked();
 await page.getByRole('checkbox',{name:'Writer',exact:true}).check();
 await expect(page.locator('[data-widget=writer]')).toBeVisible();
 // Quick Note is Small by default: its title opens the full view, which leads to the note window.
 await page.getByRole('button',{name:'Open Quick Note'}).click();
 await page.getByRole('dialog',{name:'Quick Note'}).getByRole('button',{name:'Quick Note window'}).click();
 await expect(page.locator('#pocket-panel')).toBeVisible();
 await page.locator('#pocket-panel header button[aria-label=Minimize]').click();
 await page.locator('#dashboard-message').fill('Hello from dashboard');
 const created=page.waitForResponse(r=>r.url().endsWith('/api/chats')&&r.request().method()==='POST');
 await page.locator('#dashboard-message').press('Enter');
 expect((await created).ok()).toBeTruthy();
 await expect(page.locator('#composer')).toBeVisible();
 await expect.poll(async()=>await page.locator('#message-input').inputValue() || await page.locator('#chat-messages').innerText()).toContain('Hello from dashboard');
 expect(errors).toEqual([]);
});
