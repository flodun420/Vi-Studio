import {test,expect} from '@playwright/test';
import {go} from './bars.js';

const writer=(page,data)=>page.evaluate(async data=>{
 const r=await fetch('/api/writer',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
 const json=await r.json();if(!r.ok)throw Error(json.error?.message||r.status);return json;
},data);
const tag=()=>Math.random().toString(36).slice(2,8);
const full=page=>page.evaluate(()=>document.fullscreenElement?.tagName||'');
const openNote=async(page,title)=>{
 await writer(page,{op:'new',title});
 await page.reload();await expect(page.locator('#vi-pocket')).toBeVisible();
 await go(page,'writer');
 await page.locator('#writer-navigation [data-wact=notes]').click();
 await page.locator('#wrows [data-wact=edit]',{hasText:title}).click();
 await expect(page.locator('#wb')).toBeFocused();
};
test.beforeEach(async({page})=>{await page.goto('/');await expect(page.locator('#vi-pocket')).toBeVisible()});

test('F2 enters and leaves Focus, and the key can be changed in Settings',async({page})=>{
 await openNote(page,'Key '+tag());
 await page.keyboard.press('F2');
 await expect.poll(()=>full(page)).toBe('ARTICLE');
 await page.keyboard.press('F2');
 await expect.poll(()=>full(page)).toBe('');
 await go(page,'settings');
 await page.getByRole('tab',{name:'Vi Core'}).click();
 const field=page.getByLabel('Focus shortcut');
 await page.locator('details.settings-fold:has(.writer-keys)>summary').click();
 await expect(field).toHaveValue('F2');
 await field.press('F4');
 await expect(field).toHaveValue('F4');
 await openNote(page,'Key '+tag());
 await page.keyboard.press('F2');
 expect(await full(page)).toBe('');
 await page.keyboard.press('F4');
 await expect.poll(()=>full(page)).toBe('ARTICLE');
 await page.keyboard.press('F4');
});

