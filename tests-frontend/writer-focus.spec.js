import {test,expect} from '@playwright/test';

const writer=(page,data)=>page.evaluate(async data=>{
 const r=await fetch('/api/writer',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
 const json=await r.json();if(!r.ok)throw Error(json.error?.message||r.status);return json;
},data);
const full=page=>page.evaluate(()=>document.fullscreenElement?.tagName||'');

test('Focus shows only the title, the text and the counter, and Escape leaves it',async({page})=>{
 const title='Focus '+Math.random().toString(36).slice(2,8);
 await page.goto('/');await expect(page.locator('#vi-pocket')).toBeVisible();
 await writer(page,{op:'new',title});
 await page.reload();await expect(page.locator('#vi-pocket')).toBeVisible();
 await page.locator('.nav-item[data-route=writer]').click();
 await page.locator('#writer-navigation [data-wact=notes]').click();
 await page.locator('#wrows [data-wact=edit]',{hasText:title}).click();
 await page.locator('#wb').fill('One quiet line.');
 await page.getByRole('button',{name:'Focus'}).click();
 await expect.poll(()=>full(page)).toBe('ARTICLE');
 await expect(page.locator('#wt')).toBeVisible();
 await expect(page.locator('#wc')).toContainText('3 words');
 for(const hidden of ['[data-wact=writerBack]','#wtools','.writer-actions','label:has(#wspaces)'])
  await expect(page.locator(hidden)).toBeHidden();
 await page.locator('#wb').press('End');
 await page.keyboard.type(' More.');
 await expect(page.locator('#wc')).toContainText('4 words');
 await page.keyboard.press('Escape');
 await expect.poll(()=>full(page)).toBe('');
 await expect(page.locator('.writer-actions')).toBeVisible();
});
