import {test,expect} from '@playwright/test';
test('Daily Briefing source choices persist and can all be disabled',async({page})=>{
 await page.goto('/');
 // Choices are stored by the server, so a previous run must not leak into this one.
 const reset=()=>page.evaluate(()=>{localStorage.removeItem('vi.preferences.unsaved');return fetch('/api/settings',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({dashboard_preferences:{briefing_sources:['planner','tasks','writer','game']}})})});
 await reset();await page.reload();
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
 // Another browser starts with the same choices.
 await expect.poll(()=>page.evaluate(async()=>(await (await fetch('/api/settings')).json()).dashboard_preferences.briefing_sources)).toEqual(['weather']);
 await page.evaluate(()=>localStorage.clear());await page.reload();
 await expect.poll(()=>page.evaluate(()=>localStorage.getItem('vi.briefing.sources.v1'))).toBe('["weather"]');
 await reset();
});
