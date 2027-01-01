import {test,expect} from '@playwright/test';
import {openHome} from './dashboard-settings.js';
import {contrasts} from './contrast.js';
import {go} from './bars.js';

// The Game Master tile, from campaigns kept in this browser.
const KEY='vi-studio-gm-v1';
const SECRET='SECRET_DO_NOT_SHOW';
const scene=(t,narration)=>({t,action:SECRET,narration,dialogue:[{npc:SECRET,line:SECRET}],previousState:{location:SECRET}});
// Every field the tile must not read carries the secret.
const campaign=(id,name,played,extra={})=>({
 id,name,created:1,lastPlayedAt:played,
 sheet:{name:'Ona Vesh',hp:8,hpMax:14,bio:SECRET,species:SECRET,inv:[{id:SECRET}]},
 worldState:{location:'Landing pad',objective:SECRET,environment:SECRET,npcs:[{name:SECRET}],seeds:[{text:SECRET}]},
 setup:{profile:{role:'player'},brief:SECRET},memory:{facts:[{text:SECRET}]},journal:[{t:1,kind:'note',text:SECRET}],
 recap:SECRET,plot:{gm_only:SECRET},seed:SECRET,cards:[SECRET],
 scene:[scene(2,'Old scene.'),scene(3,'Rain falls on the <b>landing pad</b>.\n\n1. Look around\n2. Wait '+SECRET)],
 ...extra
});
const CAMPAIGNS=[
 campaign('a','Night over Taris',100),
 campaign('b','Older tale',50,{sheet:{name:'Kael',hp:3,hpMax:9},worldState:{location:'Cantina'},scene:[scene(2,'A drink.')]}),
 campaign('h','Table game',60,{setup:{profile:{role:'gm'},brief:SECRET},scene:[scene(2,SECRET)],hostTurns:[{t:3,narration:'The party waits.',adjudication:SECRET,decisions:[]},{t:4,narration:'The door opens.',adjudication:SECRET,decisions:[]}],hostDraft:{narration:SECRET}}),
 campaign('z','Archived one',999,{archivedAt:5})
];
const tile=page=>page.locator('[data-widget=game]');

async function open(page,{size='medium',campaigns=CAMPAIGNS}={}){
 await page.addInitScript(([row,key,saved])=>{
  if(sessionStorage.getItem('seeded'))return;sessionStorage.setItem('seeded','1');
  localStorage.setItem(key,JSON.stringify({v:1,campaigns:saved}));
  localStorage.removeItem('vi.dashboard.layout.v3');localStorage.setItem('vi.dashboard.layout.v2',JSON.stringify([row,...['weather','writer','loulou','briefing','planner','tasks','note'].map(id=>({id,hidden:true}))]));
 },[{id:'game',size,side:'left'},KEY,campaigns]);
 await openHome(page);
 await expect(tile(page)).toHaveAttribute('data-state','ready');
 await page.evaluate(()=>{globalThis.opened=[];window.viOpenResult=r=>globalThis.opened.push(r)});
}
const opened=page=>page.evaluate(()=>globalThis.opened);
async function safe(page){
 await expect(tile(page)).not.toContainText(SECRET);
 expect(await tile(page).evaluate(n=>n.outerHTML)).not.toContain(SECRET);
}
async function fits(page){
 expect(await tile(page).locator('.dw-body').evaluate(n=>n.scrollHeight-n.clientHeight),'the tile overflows').toBeLessThanOrEqual(1);
}

let errors;
test.beforeEach(async({page})=>{errors=[];page.on('pageerror',e=>errors.push(e.message))});
test.afterEach(async({page})=>{expect(errors).toEqual([])});

test('Small names the campaign last played and its turn, not an archived one',async({page})=>{
 await open(page,{size:'small'});
 await expect(tile(page)).toContainText('Night over Taris · Turn 2');
 await safe(page);
});

test('Medium gives the place and the start of the last scene, then resumes',async({page})=>{
 await open(page);
 await expect(tile(page)).toContainText('Night over Taris');
 await expect(tile(page)).toContainText('Landing pad · Turn 2');
 await expect(tile(page)).toContainText('Rain falls on the <b>landing pad</b>.');
 await expect(tile(page)).not.toContainText('Look around');
 await safe(page);
 await tile(page).getByRole('button',{name:'Resume'}).click();
 expect(await opened(page)).toEqual([{kind:'Campaign',id:'a'}]);
 await fits(page);
});

test('Large adds the character and the other campaigns, most recent first',async({page})=>{
 await open(page,{size:'large'});
 await expect(tile(page)).toContainText('Ona Vesh · 8/14 HP');
 const others=tile(page).getByRole('list',{name:'Other campaigns'}).getByRole('listitem');
 await expect(others).toHaveText([/Table game/,/Older tale/]);
 await safe(page);
 await others.first().getByRole('button').click();
 expect(await opened(page)).toEqual([{kind:'Campaign',id:'h'}]);
 await fits(page);
 expect((await contrasts(page,'[data-widget=game] *')).filter(x=>x.ratio<4.5)).toEqual([]);
});

test('A hosted campaign counts its host turns and shows their last narration',async({page})=>{
 await open(page,{campaigns:[CAMPAIGNS[2]]});
 await expect(tile(page)).toContainText('Turn 2');
 await expect(tile(page)).toContainText('The door opens.');
 await safe(page);
});

test('No campaign invites to open Game Master',async({page})=>{
 await open(page,{campaigns:[CAMPAIGNS[3]]});
 await expect(tile(page)).toContainText('No campaigns yet.');
 await tile(page).getByRole('button',{name:'Open Game Master',exact:true}).first().click();
 await expect(page.locator('#gm-root')).toBeVisible();
});

test('Resume from the tile reaches the campaign on the real Game Master page',async({page})=>{
 page.on('dialog',d=>d.accept());
 // Only the narrator is answered here: the campaign is made with the real page and server.
 await page.route('**/api/game-master',async r=>{
  const b=r.request().postDataJSON();
  if(['start','time','contexts'].includes(b.op))return r.continue();
  if(b.op==='models')return r.fulfill({json:{models:['local'],playersVersion:2}});
  return r.fulfill({json:{narration:'Rain on the landing pad.',choices:['Wait'],dialogue:[],world:{location:'Landing pad'},time:b.context?.time||{minute:1080,shift:0,world:'Taris',done:[],deadlines:[],label:'Day 1 · 18:00 · Taris'}}});
 });
 await openHome(page);await expect(page.locator('#vi-pocket')).toBeVisible();
 await page.evaluate(()=>window.viCore.run('/go game-master'));
 const act=(name,id)=>page.locator('#gm-root [data-act="'+name+'"]'+(id===undefined?'':'[data-id="'+id+'"]')).first();
 await act('preset','starwars').click();
 await page.locator('#gm-root article',{hasText:'Old Republic'}).locator('[data-act="era"]').click();
 await act('role-player').click();
 await page.locator('[data-brief="provider"]').selectOption('ollama');
 await page.locator('[data-brief="period"]').selectOption("Revan's Empire");
 await act('hero').click();await act('class','smuggler').click();
 await page.locator('[data-hero]').fill('Ona Resume');
 await act('begin').click();await act('start-play').click();
 await expect(page.locator('#gm-root')).toContainText('Rain on the landing pad.');
 await go(page,'dashboard');
 await expect(tile(page)).toContainText('Rain on the landing pad.');
 await tile(page).getByRole('button',{name:'Resume'}).click();
 await expect(page.locator('#gm-root .gm-scene')).toBeVisible();
 await expect(page.locator('#gm-root')).toContainText('Rain on the landing pad.');
 await page.unrouteAll({behavior:'ignoreErrors'});
});
