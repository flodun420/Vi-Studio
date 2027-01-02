import {test,expect} from '@playwright/test';
import {openHome} from './dashboard-settings.js';

let errors;
test.beforeEach(async({page})=>{errors=[];page.on('pageerror',e=>errors.push(e.message))});
test.afterEach(async({page})=>{expect(errors).toEqual([]);await page.unrouteAll({behavior:'ignoreErrors'})});

test('A framed page follows the appearance settings of Vi Studio',async({page})=>{
 await page.addInitScript(rows=>{localStorage.removeItem('vi.dashboard.layout.v3');localStorage.setItem('vi.dashboard.layout.v2',JSON.stringify(rows))},[{id:'games',size:'medium',side:'left',hidden:false}]);
 await openHome(page);
 await page.evaluate(()=>window.viAppearance.set({motion:true}));
 await page.locator('.daily-widget[data-widget=games] h3').getByRole('button').click();
 const root=page.frameLocator('.page-dialog iframe').locator('html');
 await expect(root).toHaveAttribute('data-motion','reduced');
 await expect(root).not.toHaveAttribute('data-panels','solid');
 await page.evaluate(()=>window.viAppearance.set({motion:false,solid:true}));
 await expect(root).toHaveAttribute('data-panels','solid');
 await expect(root).not.toHaveAttribute('data-motion','reduced');
});
