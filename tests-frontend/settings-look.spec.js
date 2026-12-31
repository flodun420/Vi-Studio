/* global viAppearance */
import {test,expect} from '@playwright/test';
import {contrasts} from './contrast.js';
import {unfold} from './unfold.js';

// The Aurora look of Settings: categories at the left with a search, folded cards that
// show their value, three appearance switches. The Builder page takes the shared look.
const NAMES=['Appearance','Assistant','Connections','Workplace and data','Vi Core'];
const models=[{id:'alpha',name:'Alpha'},{id:'beta',name:'Beta'},{id:'gamma',name:'Gamma'}];

// Made-up secrets and personal texts, all holding "zeph", which no real text of the page does.
const SECRET='ZEPHSECRET-4711';
const PERSONAL={
 games_file:'/home/zephyrine/zeph-private/GAMES.xlsx',games_folder:'/home/zephyrine/zeph-private',
 personal_info:{text:'Zephyrine lives at 12 Zeph Lane',cloud:false},
 vi_behaviour:{personality:'Zeph personality text',assistant:'Zeph assistant text',widget:'Zeph widget text'},
 greetings:['Good morning Zephyrine','Zeph again'],greeting:'Good morning Zephyrine',entry_greetings:['Welcome Zephyrine'],
 vi_files:{personal:[{name:'zeph-medical.txt',chars:12}]},
};
async function fake(page,extra={}){
 await page.route('**/api/settings',async route=>{
  if(route.request().method()!=='GET')return route.fallback();
  const response=await route.fetch(),body=await response.json();
  return route.fulfill({response,json:{...body,...PERSONAL,vi_files:{...body.vi_files,...PERSONAL.vi_files},
   vi_voice:{...body.vi_voice,wake:['zephwake'],shortcuts:{'zeph phrase':'briefing'}},
   openwebui_credential_saved:true,bridge_credential_saved:false,last_backup:'2026-12-26',
   credential_storage_mode:'encrypted_vault',encrypted_vault:{...body.encrypted_vault,unlocked:true,exists:true},...extra}});
 });
 await page.route('**/api/models',route=>route.fulfill({json:{models}}));
 await page.route('**/api/voice/voices',route=>route.fulfill({json:{voices:['af_heart']}}));
 await page.route(/\/api\/ear(\?.*)?$/,route=>route.fulfill({json:{state:'off',message:'zeph spoken words',unknown_words:[],actions:[],sequence:0,version:1}}));
 await page.route('**/api/culture',route=>route.request().method()==='GET'?route.fulfill({json:{keys:{omdb:true,comicvine:false}}}):route.fallback());
}

let errors;
test.beforeEach(async({page})=>{
 errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.setViewportSize({width:1920,height:1080});await page.goto('/');
 await expect(page.locator('#vi-pocket')).toBeVisible();
});
// The tests share one database: put back what a test changed.
test.afterEach(async({page})=>{
 await page.unrouteAll({behavior:'ignoreErrors'});
 await page.evaluate(()=>{viAppearance.set({motion:false,solid:false,pictures:true});localStorage.removeItem('vi.engine')});
 const r=await page.request.post('/api/settings',{data:{selected_model:'',hidden_models:[],watcher_enabled:false,session_start:{briefing:false}},headers:{Origin:new URL(page.url()).origin}});
 expect(r.ok()).toBe(true);
 expect(errors).toEqual([]);
});

const open=async(page,name)=>{await page.locator('#vi-settings').click();if(name)await page.getByRole('tab',{name,exact:true}).click()};
const fold=(page,title)=>page.locator('.settings-fold').filter({has:page.locator(':scope>summary',{hasText:new RegExp('^\\s*'+title)})}).first();
const value=(page,title)=>fold(page,title).locator(':scope>summary');
const search=page=>page.getByRole('searchbox',{name:'Search settings'});
const shown=page=>page.locator('.settings-fold:visible>summary').evaluateAll(all=>all.map(s=>s.textContent.trim()));

// Privacy first.
test('A folded card never shows a key, a password, an address or personal text',async({page})=>{
 await fake(page);await page.reload();await open(page,'Assistant');
 await expect(value(page,'Models shown')).toHaveAttribute('data-value','3 models shown');
 // Type secrets in every kind of field, then let the values be read again.
 await unfold(page);
 await page.evaluate(secret=>{
  for(const field of document.querySelectorAll('.settings-tabs :is(input,textarea)')){
   if(['checkbox','radio','range','number','file','search'].includes(field.type))continue;
   field.value=field.type==='password'?secret:'https://zeph.test/?apikey='+secret;
   field.dispatchEvent(new Event('input',{bubbles:true}));field.dispatchEvent(new Event('change',{bubbles:true}));
  }
 },SECRET);
 await expect(value(page,'Personal information')).toHaveAttribute('data-value','Not shared with cloud');
 await expect(value(page,'Greeting messages')).toHaveAttribute('data-value','2 messages');
 await expect(value(page,'Games')).toHaveAttribute('data-value','Spreadsheet chosen');
 await expect(value(page,'Model connection')).toHaveAttribute('data-value','Key saved');
 await expect(value(page,'Culture Corn')).toHaveAttribute('data-value','1 key saved');
 const texts=await page.locator('.settings-fold>summary').evaluateAll(all=>all.map(s=>[s.textContent,s.dataset.value||'',getComputedStyle(s,'::after').content].join(' ')));
 expect(texts.length).toBeGreaterThan(20);
 for(const text of texts)expect(text).not.toMatch(/zeph|apikey|4711|https?:|\/home|\.xlsx/i);
});

test('The search never reads what a field holds, nor a personal text on the page',async({page})=>{
 await fake(page);await page.reload();await open(page,'Assistant');
 await expect(value(page,'Models shown')).toHaveAttribute('data-value','3 models shown');
 await unfold(page);
 await page.locator('#owui-key').evaluate((f,s)=>f.value=s,SECRET);
 await page.locator('.games-card [name=file]').evaluate((f,s)=>f.value='https://zeph.test/?apikey='+s,SECRET);
 await page.locator('.personal-settings textarea').evaluate(f=>{if(!f.value.includes('Zeph'))throw Error('personal text not loaded')});
 await expect(page.locator('.personal-settings .vi-files')).toContainText('zeph-medical.txt');
 for(const query of ['zeph',SECRET,'4711','apikey','medical','Lane','spoken words']){
  await search(page).fill(query);
  await expect(page.getByText('No setting matches.'),query).toBeVisible();
  expect(await shown(page),query).toEqual([]);
 }
});

test('The categories are a vertical tab list at the left, above the cards at 700 px',async({page})=>{
 await open(page,'Appearance');
 const list=page.getByRole('tablist',{name:'Settings'});
 await expect(list).toHaveAttribute('aria-orientation','vertical');
 const tabs=list.getByRole('tab'),selected=()=>list.locator('[aria-selected=true]').textContent();
 expect(await tabs.allTextContents()).toEqual(NAMES);
 for(const [key,name] of [['ArrowDown','Assistant'],['ArrowDown','Connections'],['ArrowUp','Assistant'],['End','Vi Core'],['ArrowDown','Appearance'],['ArrowUp','Vi Core'],['Home','Appearance']]){
  await page.keyboard.press(key);expect(await selected(),key).toBe(name);
 }
 await page.getByRole('tab',{name:'Appearance',exact:true}).focus();
 for(const width of [1920,1366]){
  await page.setViewportSize({width,height:900});
  const boxes=await tabs.evaluateAll(all=>all.map(t=>t.getBoundingClientRect().toJSON())),panel=await page.getByRole('tabpanel').boundingBox();
  boxes.slice(1).forEach((b,i)=>expect(b.y,width+' stacked').toBeGreaterThanOrEqual(boxes[i].bottom-1));
  expect(panel.x,width+' cards at the right').toBeGreaterThan(Math.max(...boxes.map(b=>b.right)));
 }
 await page.setViewportSize({width:700,height:900});
 const last=await tabs.last().boundingBox(),panel=await page.getByRole('tabpanel').boundingBox();
 expect(panel.y).toBeGreaterThanOrEqual(last.y+last.height);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(700);
});

test('Folded cards stand on two columns, one at 700 px, and do not push the other column',async({page})=>{
 await open(page,'Assistant');
 const panel=page.getByRole('tabpanel');
 const lefts=()=>panel.locator('.settings-fold').evaluateAll(all=>[...new Set(all.map(f=>Math.round(f.getBoundingClientRect().x)))]);
 for(const [width,columns] of [[1920,2],[1366,2],[700,1]]){
  await page.setViewportSize({width,height:900});
  expect((await lefts()).length,String(width)).toBe(columns);
 }
 await page.setViewportSize({width:1920,height:1080});
 await expect(panel.locator('.settings-fold[open]')).toHaveCount(0);
 const other=panel.locator('.settings-column').nth(1).locator('.settings-fold');
 const before=await other.evaluateAll(all=>all.map(f=>f.getBoundingClientRect().y));
 await panel.locator('.settings-column').nth(0).locator('.settings-fold>summary').first().click();
 expect(await other.evaluateAll(all=>all.map(f=>f.getBoundingClientRect().y))).toEqual(before);
});

test('Each list of the Game Master card stands under its own name',async({page})=>{
 await open(page,'Workplace and data');await unfold(page);
 const first=await page.getByLabel('Generation profile').boundingBox(),second=await page.getByLabel('Auto routing').boundingBox();
 expect(second.y).toBeGreaterThan(first.y+first.height);
 expect(second.x).toBe(first.x);
});

test('A card shows its value in a few words, and follows a change',async({page})=>{
 await fake(page);await page.evaluate(()=>localStorage.setItem('vi.engine','duckduckgo'));await page.reload();
 await open(page,'Assistant');
 await expect(value(page,'Web search')).toHaveAttribute('data-value','DuckDuckGo');
 await expect(value(page,'Models shown')).toHaveAttribute('data-value','3 models shown');
 await fold(page,'Models shown').locator(':scope>summary').click();
 await page.getByRole('group',{name:'Models shown'}).getByLabel('Beta').uncheck();
 await expect(value(page,'Models shown')).toHaveAttribute('data-value','2 models shown');
 await fold(page,'Web search').locator(':scope>summary').click();
 await page.getByLabel('Search engine').selectOption('openwebui');
 await expect(value(page,'Web search')).toHaveAttribute('data-value','Open WebUI');
 // The name of a card stays its title; the value only describes it.
 await expect(fold(page,'Web search').locator(':scope>summary')).toHaveText('Web search');
 await expect(page.getByRole('tabpanel').getByText('Web search',{exact:true}).first()).toBeVisible();
 expect(await fold(page,'Web search').locator(':scope>summary').evaluate(n=>getComputedStyle(n,'::after').content)).toContain('Open WebUI');
 await expect(fold(page,'Web search').locator(':scope>summary')).toHaveAccessibleDescription('Open WebUI');
 await page.getByRole('tab',{name:'Workplace and data',exact:true}).click();
 await expect(value(page,'Daily backup')).toHaveAttribute('data-value','Last backup: 2026-12-26');
 await expect(value(page,'Game Master')).toHaveAttribute('data-value','Balanced');
 await fold(page,'Game Master').locator(':scope>summary').click();
 await page.getByLabel('Generation profile').selectOption('Fast');
 await expect(value(page,'Game Master')).toHaveAttribute('data-value','Fast');
 await expect(value(page,'Watcher panel')).toHaveAttribute('data-value',/^(Minimal|Standard|Expanded)$/);
 await expect(value(page,'Reminders')).toHaveAttribute('data-value',/^(On|Off)$/);
 await page.evaluate(()=>localStorage.removeItem('vi.gm.profile'));
 await page.getByRole('tab',{name:'Connections',exact:true}).click();
 await expect(value(page,'Vi Watcher')).toHaveAttribute('data-value','Paused');
 await fold(page,'Vi Watcher').locator(':scope>summary').click();
 await page.getByLabel('Enable Watcher polling').check();
 await expect(value(page,'Vi Watcher')).toHaveAttribute('data-value','Enabled');
 await page.getByRole('tab',{name:'Vi Core',exact:true}).click();
 await expect(value(page,'When Vi Studio opens')).toHaveAttribute('data-value','Briefing off');
 await fold(page,'When Vi Studio opens').locator(':scope>summary').click();
 await page.getByLabel('Read the Daily Briefing aloud').check();
 await expect(value(page,'When Vi Studio opens')).toHaveAttribute('data-value','Reads the briefing');
 await expect(value(page,'Unlock screen messages')).toHaveAttribute('data-value','1 message');
 await expect(value(page,'Listening')).toHaveAttribute('data-value',/^(On|Off)$/);
});

test('The search finds cards of every category by their titles, labels and help texts',async({page})=>{
 await open(page,'Workplace and data');
 await fold(page,'Reminders').locator(':scope>summary').click();
 const before=await shown(page);
 await search(page).fill('SPÉAK');
 expect(await shown(page)).toEqual(expect.arrayContaining(['Reminders']));
 await expect(fold(page,'Reminders')).toHaveAttribute('open','');
 // A word of a help text, from another category.
 await search(page).fill('kokoro voice');
 expect(await shown(page)).toEqual(['Kokoro playback']);
 await expect(page.locator('.settings-result-head:visible')).toHaveText(['Assistant']);
 await expect(fold(page,'Kokoro playback')).toHaveAttribute('open','');
 await expect(page.locator('.settings-match')).toHaveCount(1);
 await expect(page.locator('.settings-match')).toContainText('Kokoro voice');
 await search(page).fill('key');
 expect((await page.locator('.settings-result-head:visible').allTextContents()).length).toBeGreaterThan(2);
 await search(page).fill('qqqqxxx');
 await expect(page.getByText('No setting matches.')).toBeVisible();
 await page.getByRole('button',{name:'Clear search'}).click();
 await expect(search(page)).toHaveValue('');await expect(search(page)).toBeFocused();
 await expect(page.getByRole('tab',{name:'Workplace and data',exact:true})).toHaveAttribute('aria-selected','true');
 expect(await shown(page)).toEqual(before);
});

test('Escape gives back the category and the folds, and keeps what was typed',async({page})=>{
 await open(page,'Connections');
 await fold(page,'Vi Watcher').locator(':scope>summary').click();
 await page.getByLabel('Vi Bridge API key').fill('dummy-typed-key');
 const openNow=()=>page.locator('.settings-fold[open]>summary').evaluateAll(all=>all.map(s=>s.textContent.trim()));
 const before=await openNow();
 await search(page).fill('voice');await search(page).press('Escape');
 await expect(search(page)).toHaveValue('');
 await expect(page.locator('.settings-result-head:visible')).toHaveCount(0);
 await expect(page.locator('.settings-match')).toHaveCount(0);
 await expect(page.getByRole('tabpanel')).toHaveCount(1);
 expect(await openNow()).toEqual(before);
 await expect(page.getByLabel('Vi Bridge API key')).toHaveValue('dummy-typed-key');
 // A click on a category ends the search too.
 await search(page).fill('voice');await page.getByRole('tab',{name:'Appearance',exact:true}).click();
 await expect(search(page)).toHaveValue('');await expect(page.getByRole('tabpanel')).toHaveCount(1);
});

const SWITCHES=[['Reduce animations','Stops movement, Vi\'s orbits included.'],['Solid panels','Panels without transparency.'],['Show Game Master pictures','Shows your pictures in Game Master.']];
const openAppearance=async page=>{await open(page,'Appearance');await fold(page,'Appearance').locator(':scope>summary').click()};
const toggle=(page,name)=>page.getByRole('switch',{name,exact:true});

test('Each appearance switch works at once and is found again after a reload',async({page})=>{
 await openAppearance(page);
 await expect(page.getByText('customizable here in a future update')).toHaveCount(0);
 await expect(page.locator('.builder-config').filter({hasText:'Widget library'}).first()).toBeVisible();
 for(const [name,help] of SWITCHES)await expect(toggle(page,name)).toHaveAccessibleDescription(help);
 await expect(value(page,'Appearance')).toHaveAttribute('data-value','Default look');
 const html=page.locator('html');
 await toggle(page,'Reduce animations').check();await expect(html).toHaveAttribute('data-motion','reduced');
 await toggle(page,'Solid panels').check();await expect(html).toHaveAttribute('data-panels','solid');
 await toggle(page,'Show Game Master pictures').uncheck();await expect(html).toHaveAttribute('data-gm-pictures','off');
 await expect(value(page,'Appearance')).toHaveAttribute('data-value','3 changes');
 await page.reload();await openAppearance(page);
 await expect(toggle(page,'Reduce animations')).toBeChecked();
 await expect(toggle(page,'Solid panels')).toBeChecked();
 await expect(toggle(page,'Show Game Master pictures')).not.toBeChecked();
 await toggle(page,'Reduce animations').uncheck();await expect(html).not.toHaveAttribute('data-motion');
});

test('A system that asks for less motion is not overridden, and the card says so',async({page})=>{
 await openAppearance(page);
 const note=page.getByText('Your system already reduces animations.');
 await expect(note).toBeHidden();
 await page.emulateMedia({reducedMotion:'reduce'});
 await expect(note).toBeVisible();
 await expect(toggle(page,'Reduce animations')).not.toBeChecked();
 await expect(page.locator('html')).toHaveAttribute('data-motion','reduced');
 await page.emulateMedia({reducedMotion:'no-preference'});
 await expect(note).toBeHidden();
});

test('With the pictures switched off, Game Master asks the server for none',async({page})=>{
 await openAppearance(page);await toggle(page,'Show Game Master pictures').uncheck();
 const asked=[];page.on('request',r=>{if(r.url().includes('/api/gm-pictures'))asked.push(r.url())});
 await page.reload();await page.locator('.nav-item[data-route=game-master]').click();
 await expect(page.locator('#gm-root')).toBeVisible();await page.waitForTimeout(800);
 expect(asked).toEqual([]);
});

test('The Builder page has its blue accent, the shared panels and its text',async({page})=>{
 await page.locator('.nav-item[data-route=library]').click();
 const builder=page.locator('.builder-page');
 await expect(page.locator('html')).toHaveAttribute('data-space','library');
 await expect(builder.getByRole('heading',{name:'Builder'})).toBeVisible();
 await expect(builder).toContainText('Create tools for Vi Studio.');
 await expect(builder).toContainText('Coming soon');
 await expect(builder).toContainText('Custom tool creation will be available in a future update.');
 const card=await builder.locator('.card').evaluate(n=>{const s=getComputedStyle(n);return [s.borderRadius,s.backgroundColor]});
 expect(card).toEqual(['20px','rgba(255, 255, 255, 0.05)']);
 expect(await builder.evaluate(n=>getComputedStyle(n).getPropertyValue('--vi-accent').trim().toLowerCase())).toBe('#709eff');
 for(const {text,ratio} of await contrasts(page,'.builder-page *'))expect(ratio,text).toBeGreaterThanOrEqual(4.5);
 await page.screenshot({path:'artifacts/aurora-step-12-builder.png'});
});

test('Every text of the five categories is readable, cards open',async({page})=>{
 await fake(page);await page.reload();await open(page);
 for(const name of NAMES){
  await page.getByRole('tab',{name,exact:true}).click();await unfold(page);await page.waitForTimeout(300);
  await expect(page.getByRole('tabpanel').locator('.settings-fold').first()).toHaveCSS('border-radius','20px');
  for(const {text,ratio} of await contrasts(page,'.settings-tabs *:not(option,:disabled,:disabled *)'))expect(ratio,name+' '+text).toBeGreaterThanOrEqual(4.5);
  await page.screenshot({path:'artifacts/aurora-step-12-'+name.split(' ')[0].toLowerCase()+(name==='Vi Core'?'-core':'')+'.png',fullPage:true});
 }
 await page.getByRole('tab',{name:'Assistant',exact:true}).click();
 await search(page).fill('voice');
 for(const {text,ratio} of await contrasts(page,'.settings-tabs *:not(option,:disabled,:disabled *)'))expect(ratio,text).toBeGreaterThanOrEqual(4.5);
 await expect(page.locator('#toast')).not.toContainText('Cannot read');
 await page.screenshot({path:'artifacts/aurora-step-12-search.png'});
 await search(page).press('Escape');
 await page.setViewportSize({width:700,height:900});
 await page.screenshot({path:'artifacts/aurora-step-12-700.png'});
});
