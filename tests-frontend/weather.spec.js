import {test,expect} from '@playwright/test';
test('Weather location and forecast',async({page})=>{
 await page.route('**/api/weather?*',r=>r.fulfill({json:{current:{temperature_2m:18},daily:{temperature_2m_min:[10],temperature_2m_max:[22],precipitation_probability_max:[20]}}}));
 await page.goto('/');
 const widget=page.locator('[data-widget=weather]');
 await expect(widget).toContainText('Set your location');
 const answers=['Test town','43.88','4.85'];
 page.on('dialog',d=>d.accept(answers.shift()));
 await widget.getByRole('button',{name:'Set location'}).click();
 await expect(widget).toContainText('18 °C');
 await page.reload();
 await expect(widget).toContainText('Rain 20%');
});
