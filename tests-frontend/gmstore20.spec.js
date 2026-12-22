import {test,expect} from '@playwright/test';

const KEY='vi-studio-gm-v1',PATH='/api/game-master/campaigns';
const game=(id,name,extra={})=>({id,name,created:1700000000000,setup:{world:'starwars'},provider:'ollama',model:'',scene:[],
 journal:[{t:1700000000000,kind:'note',text:'Sample note'}],
 sheet:{name:'Scout',archetype:'smuggler',attrs:{might:2,reflex:3,grit:2,wits:2,presence:2,insight:2},skills:{},hp:10,hpMax:10,inv:[],credits:0,meters:{light_dark:0,pressure:0,reputation:0}},...extra});
const local=page=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)),KEY);
const names=async page=>(await local(page)).campaigns.map(c=>c.name).sort();
const remote=page=>page.evaluate(async path=>{
 const {items}=await (await fetch(path)).json();
 return Object.fromEntries(items.filter(x=>!x.deleted&&x.id!=='@library').map(x=>[x.id,JSON.parse(x.data)]));
},PATH);
const send=(page,body)=>page.evaluate(async([path,body])=>{
 const r=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 return {status:r.status,...await r.json()};
},[PATH,body]);
const rev=(page,id)=>page.evaluate(async([path,id])=>(await (await fetch(path)).json()).items.find(x=>x.id===id)?.rev||0,[PATH,id]);
const put=async(page,c)=>send(page,{op:'save',id:c.id,rev:await rev(page,c.id),data:JSON.stringify(c)});
async function clear(page){
 await page.evaluate(async path=>{
  for(const x of (await (await fetch(path)).json()).items)if(!x.deleted)
   await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({op:'delete',id:x.id,rev:x.rev})});
 },PATH);
}
const seed=(page,campaigns,extra={})=>page.evaluate(([key,value])=>localStorage.setItem(key,JSON.stringify(value)),[KEY,{v:1,campaigns,current:null,...extra}]);
async function open(page){
 await page.reload();
 await expect(page.locator('#vi-pocket')).toBeVisible();
 await page.evaluate(()=>window.viCore.run('/go game-master'));
 await expect(page.locator('#gm-root')).toBeVisible();
}
// Every campaign has been sent and its revision recorded.
const settled=(page,count)=>expect.poll(async()=>{
 const marks=Object.values((await local(page)).sync||{});return [Object.keys(await remote(page)).length,marks.filter(x=>x.hash).length,marks.length];
}).toEqual([count,count,count]);
// Edit through storage, as another run of the application would leave it.
const edit=(page,id,name)=>page.evaluate(([key,id,name])=>{
 const s=JSON.parse(localStorage.getItem(key));s.campaigns.find(c=>c.id===id).name=name;localStorage.setItem(key,JSON.stringify(s));
},[KEY,id,name]);

test.beforeEach(async({page})=>{await page.goto('/');await expect(page.locator('#vi-pocket')).toBeVisible();await clear(page)});
test.afterEach(async({page})=>{await page.unrouteAll();await page.evaluate(key=>localStorage.removeItem(key),KEY);await clear(page)});

test('Existing campaigns are backed up, then moved without any change',async({page})=>{
 const calls=[];
 page.on('request',r=>{if(r.url().endsWith(PATH)&&r.method()==='POST')calls.push(r.postDataJSON())});
 const games=[game('sampleone','Sample one',{portrait:'é🗡'}),game('sampletwo','Sample two',{archivedAt:1700000000000})];
 await seed(page,games,{cardOrder:['dnd']});
 calls.length=0;
 await open(page);
 await expect.poll(()=>remote(page)).toEqual({sampleone:games[0],sampletwo:games[1]});
 expect(calls[0].op).toBe('backup');
 expect(JSON.parse(calls[0].data).campaigns).toEqual(games);
 expect(calls.filter(c=>c.op==='backup')).toHaveLength(1);
 expect((await local(page)).campaigns).toEqual(games);
 calls.length=0;await open(page);await page.waitForTimeout(1500);
 expect(calls).toEqual([]);
});

test('A failed backup sends nothing and keeps the browser copy',async({page})=>{
 const ops=[];
 await page.route('**'+PATH,route=>{
  if(route.request().method()==='GET')return route.continue();
  ops.push(route.request().postDataJSON().op);
  return route.fulfill({status:500,json:{error:{code:'x',message:'x'}}});
 });
 await seed(page,[game('sampleone','Sample one')]);await open(page);
 await expect.poll(()=>ops.length).toBeGreaterThan(0);await page.waitForTimeout(1500);
 expect(new Set(ops)).toEqual(new Set(['backup']));
 expect(await names(page)).toEqual(['Sample one']);
 expect(await remote(page)).toEqual({});
});

test('A browser with no data recovers campaigns from the database',async({page})=>{
 await put(page,game('sampleone','Sample one'));
 await page.evaluate(key=>localStorage.removeItem(key),KEY);
 await open(page);
 await expect.poll(async()=>(await local(page))?.campaigns.length).toBe(1);
 await expect(page.locator('#gm-root')).toContainText('Sample one');
 await page.screenshot({path:'artifacts/gm-recovered.png'});
});

test('Full browser storage never deletes campaigns from the database',async({page})=>{
 await put(page,game('sampleone','Sample one'));
 await page.evaluate(key=>localStorage.removeItem(key),KEY);
 await page.addInitScript(key=>{
  const proto=window.Storage.prototype,original=proto.setItem;
  proto.setItem=function(k,v){if(k===key)throw new window.DOMException('full','QuotaExceededError');return original.call(this,k,v)};
 },KEY);
 await open(page);await page.waitForTimeout(1800);
 expect(Object.keys(await remote(page))).toEqual(['sampleone']);
});

for(const damage of ['wrong version','not JSON'])test('Unreadable browser data ('+damage+') is set aside and never deletes campaigns',async({page})=>{
 await seed(page,[game('sampleone','One')]);await open(page);await settled(page,1);
 const raw=await page.evaluate(([key,damage])=>{
  const s=JSON.parse(localStorage.getItem(key)),value=damage==='not JSON'?'{broken':JSON.stringify({...s,v:9});
  localStorage.setItem(key,value);return value;
 },[KEY,damage]);
 await open(page);
 await expect.poll(()=>names(page).catch(()=>[])).toEqual(['One']);
 await page.waitForTimeout(1300);
 expect(Object.keys(await remote(page))).toEqual(['sampleone']);
 expect(await page.evaluate(key=>localStorage.getItem(key+'.unreadable'),KEY)).toBe(raw);
 await page.evaluate(key=>localStorage.removeItem(key+'.unreadable'),KEY);
});

test('Changes on one side are kept, changes on both sides keep both',async({page})=>{
 await seed(page,[game('sampleone','One'),game('sampletwo','Two'),game('samplethree','Three')]);
 await open(page);await settled(page,3);
 await page.goto('/');
 await put(page,game('sampleone','One remote'));
 await edit(page,'sampletwo','Two local');
 await put(page,game('samplethree','Three remote'));await edit(page,'samplethree','Three local');
 await open(page);
 const expected=['One remote','Three local','Three remote (other copy)','Two local'];
 await expect.poll(()=>names(page)).toEqual(expected);
 await expect.poll(async()=>Object.values(await remote(page)).map(c=>c.name).sort()).toEqual(expected);
});

test('Deleting a campaign removes it, unless another window changed it',async({page})=>{
 await seed(page,[game('sampleone','One'),game('sampletwo','Two')]);
 await open(page);await settled(page,2);
 await put(page,game('sampletwo','Two remote'));
 await page.evaluate(key=>{const s=JSON.parse(localStorage.getItem(key));s.campaigns=[];localStorage.setItem(key,JSON.stringify(s))},KEY);
 await open(page);
 await expect.poll(()=>names(page)).toEqual(['Two remote']);
 await expect.poll(async()=>Object.keys(await remote(page))).toEqual(['sampletwo']);
});

test('Playing reaches the database and a second window cannot overwrite it',async({page,context})=>{
 await seed(page,[game('sampleone','One')]);
 await open(page);await settled(page,1);
 await page.locator('#gm-root [data-act=open][data-id=sampleone]').first().click();
 await expect.poll(async()=>(await remote(page)).sampleone.lastPlayedAt||0).toBeGreaterThan(1700000000000);
 const other=await context.newPage();await other.goto('/');
 await put(other,{...(await remote(other)).sampleone,name:'Changed elsewhere'});await other.close();
 await page.locator('#gm-root [data-act=home]').first().click();
 await page.locator('#gm-root [data-act=open][data-id=sampleone]').first().click();
 await expect(page.locator('#toast')).toContainText('changed in another window');
 expect((await remote(page)).sampleone.name).toBe('Changed elsewhere');
 await open(page);
 await expect.poll(()=>names(page)).toEqual(['Changed elsewhere (other copy)','One']);
});

test('The game keeps working while the server is unavailable, then catches up',async({page})=>{
 await page.route('**'+PATH,route=>route.abort());
 await seed(page,[game('sampleone','One')]);await open(page);
 await page.locator('#gm-root [data-act=open][data-id=sampleone]').first().click();
 await expect.poll(async()=>(await local(page)).campaigns[0].lastPlayedAt||0).toBeGreaterThan(1700000000000);
 await page.unrouteAll();await open(page);
 await expect.poll(async()=>(await remote(page)).sampleone?.lastPlayedAt||0).toBeGreaterThan(1700000000000);
});
