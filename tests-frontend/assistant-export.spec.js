import fs from 'node:fs/promises';
import {test,expect} from '@playwright/test';

test('A conversation is exported as a text file from its drawer',async({page})=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await expect(page.locator('#vi-pocket')).toBeVisible();
 const id=await page.evaluate(async()=>(await (await fetch('/api/chats',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({model_id:'',project_id:'personal'})})).json()).chat.id);
 await page.route('**/api/chats/'+id,route=>route.fulfill({json:{chat:{id,title:'Tides / basics',model_id:'m',created_at:'2026-12-25T10:00:00',
  messages:[{id:1,role:'user',content:'What are tides?',model_id:'m'},{id:2,role:'assistant',content:'The sea rises and falls.\nTwice a day.',model_id:'local-test'}]}}}));
 await page.locator('.nav-item[data-route=assistant]').click();
 const row=page.locator('.chat-row',{has:page.locator('[data-chat-id="'+id+'"]')}),drawer=page.locator('#row-options');
 await row.locator('.chat-more').click();
 const button=drawer.getByRole('button',{name:'Export conversation'});
 await expect(button.locator('svg')).toBeVisible();await expect(button).toHaveText('');
 await expect(button).toHaveAttribute('title','Export conversation');
 // Directly above Delete.
 const [above,below]=[await button.boundingBox(),await drawer.getByRole('button',{name:'Delete conversation'}).boundingBox()];
 expect(above.y+above.height).toBeLessThanOrEqual(below.y+1);
 expect(await button.evaluate(b=>b.nextElementSibling.hasAttribute('data-remove'))).toBe(true);
 await drawer.screenshot({path:'artifacts/assistant-drawer-export.png'});
 const [download]=await Promise.all([page.waitForEvent('download'),button.click()]);
 expect(download.suggestedFilename()).toBe('Tides _ basics.txt');
 const text=await fs.readFile(await download.path(),'utf8');
 expect(text).toContain('Tides / basics\n');
 expect(text).toContain('You:\nWhat are tides?\n');
 expect(text).toContain('local-test:\nThe sea rises and falls.\nTwice a day.\n');
 await expect(drawer).toBeHidden();
 expect(errors).toEqual([]);
});
