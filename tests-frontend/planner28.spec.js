import {test,expect} from '@playwright/test';

test('Custom recurrence can skip a single occurrence',async({page})=>{
 await page.goto('/');
 await page.locator('[data-widget=planner]').getByRole('button',{name:'Open planner',exact:true}).click();
 const d=page.getByRole('dialog',{name:'Planner & Tasks'});
 await d.getByRole('button',{name:'Day',exact:true}).click();
 await d.getByRole('button',{name:'+ Event'}).click();
 const title='Two week event '+Date.now();
 await d.getByLabel('Title',{exact:true}).fill(title);
 await d.getByRole('combobox',{name:'Repeat',exact:true}).selectOption('weekly');
 await d.getByLabel('Repeat every').fill('2');
 await d.getByRole('button',{name:'Save event'}).click();
 const event=d.getByRole('button',{name:new RegExp(title)});
 await expect(event).toBeVisible();
 await event.click();
 await expect(d.getByLabel('Repeat every')).toHaveValue('2');
 page.once('dialog',x=>x.accept());
 await d.getByRole('button',{name:'Skip this occurrence'}).click();
 await expect(event).toHaveCount(0);
 await d.getByRole('button',{name:'Missed',exact:true}).click();
 await expect(d.locator('.pl-main')).toBeVisible();
});
