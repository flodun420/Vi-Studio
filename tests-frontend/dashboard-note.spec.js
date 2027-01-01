import {test,expect} from '@playwright/test';
import {openHome} from './dashboard-settings.js';
import {contrasts} from './contrast.js';

// The Quick Note tile and its full view. Writer is answered here unless a test asks for the real one.
const note=(id,title,updated,extra={})=>({id,title,updated,words:3,goal:0,deleted:null,attachment:'',node:'',status:'Active',...extra});
const NOTES=Array.from({length:25},(_,i)=>note('n'+i,'Idea '+i+(i===24?' <i>x</i>':''),i));
const DOCS=[...NOTES,note('doc','A filed document',99,{node:'folder'}),note('bin','Thrown away',98,{deleted:3})];
const tile=page=>page.locator('[data-widget=note]');
const view=page=>page.getByRole('dialog',{name:'Quick Note'});
const field=host=>host.getByRole('textbox',{name:'Note'});

async function open(page,{size='medium',docs=DOCS,mocked=true}={}){
 const state={docs,fail:false,refuse:'',captures:[]};
 if(mocked)await page.route('**/api/writer',route=>{
  const data=route.request().postDataJSON();
  if(data.op==='catalog')return state.fail?route.fulfill({status:503,json:{}}):route.fulfill({json:{docs:state.docs,nodes:[]}});
  if(data.op==='capture'){
   if(state.refuse)return route.fulfill({status:400,json:{error:{code:'writer',message:state.refuse}}});
   state.captures.push(data);state.docs=[note('saved',data.body.split('\n')[0],100),...state.docs];
   return route.fulfill({json:{id:'saved'}});
  }
  return route.fallback();
 });
 await page.addInitScript(([row])=>{
  if(sessionStorage.getItem('seeded'))return;sessionStorage.setItem('seeded','1');
  localStorage.removeItem('vi.dashboard.layout.v3');localStorage.setItem('vi.dashboard.layout.v2',JSON.stringify([row,...['weather','writer','loulou','briefing','planner','tasks','game'].map(id=>({id,hidden:true}))]));
 },[{id:'note',size,side:'left'}]);
 await openHome(page);
 await expect(tile(page)).toHaveAttribute('data-state','ready');
 await page.evaluate(()=>{globalThis.opened=[];globalThis.realOpen=window.openPocketDoc;window.openPocketDoc=id=>globalThis.opened.push(id)});
 return state;
}
const opened=page=>page.evaluate(()=>globalThis.opened);
async function setSize(page,name){
 await tile(page).hover();await tile(page).getByRole('button',{name:'More actions for Quick Note'}).click();
 await page.getByRole('menuitemradio',{name,exact:true}).click();
}
async function fits(page){
 expect(await tile(page).locator('.dw-body').evaluate(n=>n.scrollHeight-n.clientHeight),'the tile overflows').toBeLessThanOrEqual(1);
}

let errors;
test.beforeEach(async({page})=>{errors=[];page.on('pageerror',e=>errors.push(e.message))});
test.afterEach(async({page})=>{await page.unrouteAll({behavior:'ignoreErrors'});expect(errors).toEqual([])});

test('Small only invites to capture an idea',async({page})=>{
 await open(page,{size:'small'});
 await expect(tile(page)).toContainText('Capture an idea');
 await expect(tile(page).getByRole('textbox')).toHaveCount(0);
});

test('Medium saves the draft to Main Quick Notes and clears it',async({page})=>{
 const state=await open(page);
 await field(tile(page)).fill('Buy tea\nand honey');
 await tile(page).getByRole('button',{name:'Save note'}).click();
 await expect.poll(()=>state.captures).toHaveLength(1);
 expect(state.captures[0]).toEqual({op:'capture',body:'Buy tea\nand honey',title:'',node:'',path:[]});
 await expect(field(tile(page))).toHaveValue('');
 await expect(page.locator('#toast, .toast').filter({hasText:'Saved in Main Quick Notes'}).first()).toBeVisible();
 await fits(page);
});

test('The draft outlives a failed save, a new size and a refresh',async({page})=>{
 const state=await open(page);
 state.refuse='Destination changed.';
 await field(tile(page)).fill('Keep me');
 await tile(page).getByRole('button',{name:'Save note'}).click();
 await expect(page.getByText('Destination changed.').first()).toBeVisible();
 await expect(field(tile(page))).toHaveValue('Keep me');
 await setSize(page,'Large');
 await expect(field(tile(page))).toHaveValue('Keep me');
 state.docs=[note('fresh','Fresh',200)];
 await tile(page).hover();await tile(page).getByRole('button',{name:'More actions for Quick Note'}).click();
 await page.getByRole('menuitem',{name:'Refresh now'}).click();
 await expect(tile(page)).toContainText('Fresh');
 await expect(field(tile(page))).toHaveValue('Keep me');
 state.fail=true;
 await tile(page).hover();await tile(page).getByRole('button',{name:'More actions for Quick Note'}).click();
 await page.getByRole('menuitem',{name:'Refresh now'}).click();
 await expect(tile(page)).toHaveAttribute('data-state','error');
 state.fail=false;
 await tile(page).getByRole('button',{name:'Retry'}).click();
 await expect(field(tile(page))).toHaveValue('Keep me');
});

test('An empty draft is not sent',async({page})=>{
 const state=await open(page);
 await field(tile(page)).fill('  ');
 await tile(page).getByRole('button',{name:'Save note'}).click();
 await expect(page.getByText('Write a note first.').first()).toBeVisible();
 expect(state.captures).toHaveLength(0);
});

test('Large lists the three latest quick notes, filed documents and binned ones left out',async({page})=>{
 await open(page,{size:'large'});
 const rows=tile(page).getByRole('list',{name:'Latest notes'}).getByRole('listitem');
 await expect(rows).toHaveText(['Idea 24 <i>x</i>','Idea 23','Idea 22']);
 await expect(tile(page).locator('i')).toHaveCount(0);
 await rows.nth(1).getByRole('button').click();
 expect(await opened(page)).toEqual(['n23']);
 await fits(page);
 expect((await contrasts(page,'[data-widget=note] *')).filter(x=>x.ratio<4.5)).toEqual([]);
});

test('The full view has the draft and twenty notes, and gives the focus back',async({page})=>{
 await open(page);
 await field(tile(page)).fill('Half written');
 await tile(page).getByRole('button',{name:'Open Quick Note'}).click();
 await expect(view(page)).toBeVisible();
 await expect(field(view(page))).toHaveValue('Half written');
 await expect(view(page).getByRole('list',{name:'Latest notes'}).getByRole('listitem')).toHaveCount(20);
 await field(view(page)).fill('Written in the view');
 await expect(field(tile(page))).toHaveValue('Written in the view');
 await page.keyboard.press('Escape');
 await expect(view(page)).toBeHidden();
 await expect(tile(page).getByRole('button',{name:'Open Quick Note'})).toBeFocused();
});

test('A note opened from the full view shows above it, and the Quick Note window is one click away',async({page})=>{
 await open(page);
 await tile(page).getByRole('button',{name:'Open Quick Note'}).click();
 await view(page).getByRole('list',{name:'Latest notes'}).getByRole('listitem').first().getByRole('button').click();
 await expect(view(page)).toBeHidden();
 expect(await opened(page)).toEqual(['n24']);
 await tile(page).getByRole('button',{name:'Open Quick Note'}).click();
 await view(page).getByRole('button',{name:'Quick Note window'}).click();
 await expect(view(page)).toBeHidden();
 await expect(page.locator('#pocket-panel')).toBeVisible();
});

test('Typing and selecting in the field never drags the tile or opens the view',async({page})=>{
 await open(page);
 await field(tile(page)).click();
 await expect(tile(page)).toHaveAttribute('draggable','false');
 await expect(view(page)).toBeHidden();
});

test('A note saved from the tile is kept by Writer and opens in the note window',async({page})=>{
 await open(page,{size:'large',mocked:false});
 await page.evaluate(()=>{window.openPocketDoc=globalThis.realOpen});
 const text='Dashboard note '+Date.now();
 await field(tile(page)).fill(text);
 await tile(page).getByRole('button',{name:'Save note'}).click();
 const row=tile(page).getByRole('list',{name:'Latest notes'}).getByRole('button',{name:text});
 await expect(row).toBeVisible();
 await expect(field(tile(page))).toHaveValue('');
 await row.click();
 await expect(page.locator('.pocket-note textarea')).toHaveValue(text);
});
