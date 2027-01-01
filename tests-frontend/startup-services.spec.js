import {test,expect} from '@playwright/test';
import {go,press} from './bars.js';

const ORDER=['Ollama','Open WebUI','Kokoro','Whisper','Vosk','Vi Bridge'];
const models=[{id:'alpha',name:'Alpha'}];

// No local service is real here: the page is shown what the service manager would say.
async function fake(page){
 const world={webui:'Starting',busy:true};
 const ops=()=>({services:Object.fromEntries(ORDER.map(n=>[n,n==='Open WebUI'?world.webui:'Online'])),busy:world.busy,mode:'keep',diagnostics:'Not run'});
 await page.route('**/api/ops',route=>route.fulfill({json:ops()}));
 await page.route('**/api/presence',route=>route.fulfill({json:{}}));
 await page.route('**/api/chat/access',route=>route.fulfill({json:{locked:false,vault_exists:true,vault_locked:false,openwebui_credential_saved:true}}));
 await page.route('**/api/settings',async route=>{
  if(route.request().method()!=='GET')return route.fallback();
  const response=await route.fetch(),body=await response.json();
  return route.fulfill({response,json:{...body,openwebui_credential_saved:true,encrypted_vault:{unlocked:true,exists:true}}});
 });
 await page.route('**/api/models',route=>world.webui==='Online'
  ?route.fulfill({json:{models}})
  :route.fulfill({status:502,json:{error:{code:'openwebui_unavailable',message:'Open WebUI is unreachable at 127.0.0.1:3000.'}}}));
 return world;
}

test.afterEach(async({page})=>{await page.unrouteAll({behavior:'ignoreErrors'})});

test('Services are listed in their start-up order, Whisper included',async({page})=>{
 await fake(page);
 await page.goto('/#ui-test');
 await press(page.locator('#watcher-open'));
 await page.locator('#wt-services').click();
 await expect(page.locator('#op-pills button')).toHaveText(ORDER.map(n=>new RegExp('^'+n+' · ')));
 await page.screenshot({path:'artifacts/startup-services.png'});
});

test('Models load as soon as Open WebUI answers, while other services are still starting',async({page})=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 const world=await fake(page);
 const refused=page.waitForResponse(r=>r.url().endsWith('/api/models')&&r.status()===502);
 await page.goto('/#ui-test');
 await refused;
 await go(page,'assistant');
 await expect(page.locator('#assistant-model option[value=alpha]')).toHaveCount(0);
 world.webui='Online';          // the other services are not done yet: busy stays true
 await expect(page.locator('#assistant-model option[value=alpha]')).toHaveCount(1,{timeout:10_000});
 expect(errors).toEqual([]);
});
