/* global MutationObserver */
// What tests do through a tile's menu, the gallery and Settings → Widget library.
export async function fromMenu(page,title,entry){
 await page.getByRole('button',{name:'More actions for '+title,exact:true}).focus();
 await page.keyboard.press('Enter');
 const menu=page.locator('.dw-menu:popover-open');
 await menu.getByRole(/^(Small|Medium|Large|Left side|Right side|Under Vi|On open|Every minute|Every 5 minutes)$/.test(entry)?'menuitemradio':'menuitem',{name:entry,exact:true}).click();
}
// Adds or removes a widget in the gallery, then closes it.
export async function fromGallery(page,action,title){
 await page.locator('#dashboard-customize').click();
 await page.getByRole('button',{name:action+' '+title,exact:true}).click();
 await page.keyboard.press('Escape');
}
// Opens a widget's settings in Settings → Widget library and returns their place.
export async function inLibrary(page,id){
 await page.locator('#vi-settings').click();
 const host=page.locator('[data-config-widget='+id+']');
 await host.waitFor({state:'attached'});
 await host.evaluate(node=>{for(let n=node;n;n=n.parentElement)if(n.tagName==='DETAILS')n.open=true});
 return host;
}
// The tiles are put on the page twice at start: at once, then when the settings are known.
// Opens the Dashboard and waits for the second ones, so that a test never holds a tile about to be replaced.
export async function openHome(page){
 await page.addInitScript(()=>new MutationObserver((changes,watch)=>{
  if(!changes.some(c=>[...c.removedNodes].some(n=>n.matches?.('.daily-widget'))))return;
  window.tilesReplaced=true;watch.disconnect();
 }).observe(document,{childList:true,subtree:true}));
 await page.goto('/');
 await page.waitForFunction(()=>window.tilesReplaced);
}
