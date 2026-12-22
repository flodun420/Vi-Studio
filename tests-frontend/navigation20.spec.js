import {test,expect} from '@playwright/test';

const pages={
 '/go writer':['Vi, go to writer','Vi, go to Writer.','go writer','/go writer','Vi, amène-moi à writer','peux-tu m\'amener à writer','tu peux m’emmener au writer','open writer','go to the writer page','take me to writer','show me writer','please go to writer','Vi, can you go to writer?','Vi, va sur writer','va sur le writer','ouvre la page writer','emmène-moi sur writer','peux-tu aller sur writer','Hey Vi, ouvre Writer s\'il te plaît'],
 '/go dashboard':['go to the dashboard','go home','show me the dashboard','retourne au dashboard','ouvre l\'accueil','ouvre l’accueil','va au tableau de bord'],
 '/go game-master':['switch to game master','go to game-master','va dans le game master','amène-moi à game master','m\'amener au game master','va sur game master'],
 '/go assistant':['open assistant','va sur l\'assistant','va sur l’assistant'],
 '/go library':['go to builder','open the builder','ouvre le builder','ouvre la bibliothèque'],
 '/go settings':['open settings','ouvre les paramètres','va dans les réglages']
};
const messages=['go to writer and write a poem','write about the dashboard','What is a game master?','tell me about the writer','open the app settings','open spotify','Vi, ouvre spotify','ouvre le fichier notes.md','ouvre ma bibliothèque','writer','go','',' '];

test('Page requests are understood in English and French',async({page})=>{
 await page.goto('/');
 await expect(page.locator('#vi-pocket')).toBeVisible();
 const read=list=>page.evaluate(rows=>rows.map(text=>window.viCore.pageCommand(text)),list);
 for(const [command,phrases] of Object.entries(pages))
  expect(await read(phrases),command).toEqual(phrases.map(()=>command));
 expect(await read(messages)).toEqual(messages.map(()=>null));
 expect(await page.evaluate(()=>[null,undefined,42,{}].map(v=>window.viCore.pageCommand(v)))).toEqual([null,null,null,null]);
});

test('Assistant and Vi widget change page without calling a model',async({page})=>{
 const streams=[];
 page.on('request',r=>{if(/\/api\/(chat|widget)\/(web-)?stream$/.test(r.url()))streams.push(r.url())});
 await page.goto('/');
 await page.evaluate(()=>window.viCore.run('/go assistant'));
 await page.locator('#message-input').fill('Vi, va sur writer');
 await page.locator('#message-input').press('Enter');
 await expect(page.locator('.nav-item[data-route=writer]')).toHaveAttribute('aria-current','page');
 await page.evaluate(()=>window.viCore.run('/ask'));
 const box=page.locator('#ask-vi-panel textarea[aria-label="Message Vi"]');
 await box.fill('take me to the dashboard');await box.press('Enter');
 await expect(page.locator('.nav-item[data-route=dashboard]')).toHaveAttribute('aria-current','page');
 expect(streams).toEqual([]);
});

test('File requests explain the limit without contacting a model or the Bridge',async({page})=>{
 const calls=[];
 page.on('request',r=>{if(/\/api\/(chat|widget)\/(web-)?stream$|\/api\/tools\/application$/.test(r.url()))calls.push(r.url())});
 await page.goto('/');
 await expect(page.locator('#vi-pocket')).toBeVisible();
 const plan=await page.evaluate(async()=>(await fetch('/api/commands/preview',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text:'ouvre le fichier notes.md'})})).json());
 expect(plan).toEqual({kind:'file_unavailable'});
 expect(await page.evaluate(()=>window.reviewStudioCommand('ouvre le fichier notes.md'))).toBe(false);
 await expect(page.getByText('Vi cannot open files yet.').first()).toBeVisible();
 expect(calls).toEqual([]);
});
