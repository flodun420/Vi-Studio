import {test,expect} from '@playwright/test';
test('Global search opens and preserves text cutting',async({page})=>{
 await page.goto('/');
 await page.getByRole('button',{name:'Search',exact:true}).click();
 const d=page.getByRole('dialog',{name:'Global search'});
 await expect(d).toBeVisible();
 await d.getByRole('searchbox').fill('Orchard');
 await expect(d.getByRole('status')).toContainText('results');
 await page.keyboard.press('Escape');
 await page.locator('#dashboard-message').fill('Cut this');
 await page.locator('#dashboard-message').selectText();
 await page.keyboard.press('Control+x');
 await expect(page.locator('#dashboard-message')).toHaveValue('');
 await expect(d).not.toBeVisible();
 await page.locator('#dashboard-message').blur();
 await page.keyboard.press('Control+x');
 await expect(d).toBeVisible();
});
