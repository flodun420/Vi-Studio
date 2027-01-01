import {test,expect} from '@playwright/test';

test('A task is deleted for good only after a named confirmation',async({page})=>{
 test.skip(!!process.env.VI_STUDIO_URL,'Requires isolated test database.');
 const errors=[],asked=[];page.on('pageerror',e=>errors.push(e.message));
 let accept=false;page.on('dialog',d=>{asked.push(d.message());return accept?d.accept():d.dismiss()});
 await page.goto('/');await expect(page.locator('#vi-pocket')).toBeVisible();
 const title='Delete check '+Date.now();
 await page.locator('[data-widget=tasks]').getByRole('button',{name:'Open Tasks',exact:true}).click();
 const d=page.getByRole('dialog',{name:'Tasks',exact:true});
 await d.getByRole('button',{name:'+ Task',exact:true}).click();
 await d.getByLabel('Title',{exact:true}).fill(title);
 await d.getByRole('button',{name:'Save task'}).click();
 const card=d.locator('.pl-task',{hasText:title});
 await card.getByRole('button',{name:'Delete',exact:true}).click();
 await expect(card).toBeVisible();
 expect(asked[0]).toContain(title);
 accept=true;
 await card.getByRole('button',{name:'Delete',exact:true}).click();
 await expect(card).toHaveCount(0);
 await d.locator('[data-pl="status:archived"]').click();
 await expect(card).toHaveCount(0);
 expect(errors).toEqual([]);
});
