import {test,expect} from '@playwright/test';
test('Daily Briefing source choices persist and can all be disabled',async({page})=>{
 await page.goto('/');
 await page.getByRole('button',{name:'Customize'}).click();
 const line=page.locator('[data-widget-config=briefing]');
 await line.getByText('Settings',{exact:true}).click();
 const choices=line.getByRole('group',{name:'Briefing sources'});
 await expect(choices.getByLabel('Agenda')).toBeChecked();
 for(const box of await choices.getByRole('checkbox').all())await box.uncheck();
 await choices.getByLabel('Weather').check();
 await page.reload();
 await page.getByRole('button',{name:'Customize'}).click();
 await page.locator('[data-widget-config=briefing]').getByText('Settings',{exact:true}).click();
 await expect(page.locator('[data-widget-config=briefing]').getByLabel('Weather')).toBeChecked();
 await expect(page.locator('[data-widget-config=briefing]').getByLabel('Agenda')).not.toBeChecked();
});
