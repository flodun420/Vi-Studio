import {expect} from '@playwright/test';

// On the Dashboard the bars are hidden until the pointer nears their edge: go there as a user does.
export async function showBar(page,edge){
 if(!await page.evaluate(()=>document.querySelector('#app')?.dataset.bars==='auto'))return;
 const size=page.viewportSize();
 await page.mouse.move(size.width/2,edge==='top'?2:size.height-2);
 await expect(page.locator('#app')).toHaveAttribute('data-'+edge+'-bar','shown');
}

// Clicks a control that may sit in a hidden bar.
export async function press(target){
 const edge=await target.evaluate(n=>n.closest('#vi-dock')?'bottom':n.closest('.shell-header')?'top':'');
 if(edge)await showBar(target.page(),edge);
 await target.click();
}

// Opens a page from the top bar. Back on the Dashboard, the pointer leaves so the bar hides again.
export async function go(page,route){
 await press(page.locator('#primary-nav [data-route="'+route+'"]'));
 if(route!=='dashboard'||await page.locator('.shell-header>i[aria-expanded]').count())return;
 const size=page.viewportSize();
 await page.mouse.move(size.width/2,size.height/2);
 await expect(page.locator('#app[data-top-bar]')).toHaveCount(0);
}

// For specs about the controls of the bars, not about their hiding (bars.spec.js): an open
// control holds each bar, so both stay shown on the Dashboard.
export async function pinBars(page){
 await page.addInitScript(()=>document.addEventListener('DOMContentLoaded',()=>{
  for(const bar of document.querySelectorAll('.shell-header,#vi-dock')){
   const pin=document.createElement('i');pin.style.position='absolute';pin.style.right='0';bar.append(pin);pin.setAttribute('aria-expanded','true');
  }
 }));
}

// Lets the bars of a pinned page hide again: a bar that stays raises the message bar over the tiles.
export async function unpinBars(page){
 await page.evaluate(()=>document.querySelectorAll('.shell-header>i[aria-expanded],#vi-dock>i[aria-expanded]').forEach(n=>n.remove()));
 const size=page.viewportSize();
 await page.mouse.move(size.width/2,size.height/2);
 await expect(page.locator('#app[data-bottom-bar]')).toHaveCount(0);
}
