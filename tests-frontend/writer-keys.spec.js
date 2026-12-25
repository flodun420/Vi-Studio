import {test,expect} from '@playwright/test';

const writer=(page,data)=>page.evaluate(async data=>{
 const r=await fetch('/api/writer',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
 const json=await r.json();if(!r.ok)throw Error(json.error?.message||r.status);return json;
},data);
const tag=()=>Math.random().toString(36).slice(2,8);
const full=page=>page.evaluate(()=>document.fullscreenElement?.tagName||'');
const openNote=async(page,title)=>{
 await writer(page,{op:'new',title});
 await page.reload();await expect(page.locator('#vi-pocket')).toBeVisible();
 await page.locator('.nav-item[data-route=writer]').click();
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
 await page.locator('.nav-item[data-route=settings]').click();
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

test('The check buttons sit beside Edit with Vi, in its color',async({page})=>{
 const name='Beside '+tag();
 const book=(await writer(page,{op:'project',guided:true,name,kind:'Novel',group:'Chapters',starter:true,collection:'',universe:''})).node;
 await writer(page,{op:'new',node:book,title:'Quay',meta:{type:'Scene'}});
 await page.reload();await expect(page.locator('#vi-pocket')).toBeVisible();
 await page.locator('.nav-item[data-route=writer]').click();
 await page.locator('#writer-navigation [data-wact=projects]').click();
 await page.locator('#wrows [data-wact=folder]',{hasText:name}).click();
 const look=el=>el.evaluate(b=>{const s=getComputedStyle(b);return [s.backgroundColor,s.borderTopColor,s.color]});
 const project=await look(page.getByRole('button',{name:'Check project',exact:true}));
 await page.locator('#wrows [data-wact=edit]',{hasText:'Quay'}).click();
 const check=page.getByRole('button',{name:'Check consistency'}),vi=page.getByRole('button',{name:'Edit with Vi'});
 expect(await check.evaluate(b=>b.nextElementSibling?.getAttribute('aria-label'))).toBe('Edit with Vi');
 await page.mouse.move(0,0);
 expect(await look(check)).toEqual(await look(vi));
 expect(project).toEqual(await look(vi));
});
