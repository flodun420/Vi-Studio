import {test,expect} from '@playwright/test';
import {openHome} from './dashboard-settings.js';
import {contrasts} from './contrast.js';

// The Writer tile, against a mocked Writer catalog.
const doc=(id,title,updated,words,extra={})=>({id,title,updated,words,goal:0,deleted:null,attachment:'',node:'n',status:'Active',...extra});
const DOCS=[
 doc('old','Old notes',1,5),
 doc('new','Chapter <b>one</b>',9,1200,{goal:2000}),
 doc('mid','Letter',8,40),
 doc('b','Poem',7,12),
 doc('c','Recipe',6,90),
 doc('gone','Thrown away',10,1,{deleted:5}),
 doc('file','Scan.pdf',11,0,{attachment:'Scan.pdf'})
];
const tile=page=>page.locator('[data-widget=writer]');

async function open(page,{size='medium',docs=DOCS,fail=false}={}){
 const state={docs,fail,posts:[]};
 await page.route('**/api/writer',route=>{
  const data=route.request().postDataJSON();state.posts.push(data);
  if(state.fail)return route.fulfill({status:503,json:{}});
  if(data.op==='catalog')return route.fulfill({json:{docs:state.docs,nodes:[]}});
  if(data.op==='new')return route.fulfill({json:{note:{id:'made'}}});
  return route.fallback();
 });
 await page.addInitScript(([row])=>{
  if(sessionStorage.getItem('seeded'))return;sessionStorage.setItem('seeded','1');
  localStorage.removeItem('vi.dashboard.layout.v3');localStorage.setItem('vi.dashboard.layout.v2',JSON.stringify([row,...['weather','loulou','briefing','planner','tasks','game','note'].map(id=>({id,hidden:true}))]));
 },[{id:'writer',size,side:'left'}]);
 await openHome(page);
 await expect(tile(page)).toHaveAttribute('data-state',fail?'error':'ready');
 // What the page is asked to open, instead of leaving the Dashboard.
 await page.evaluate(()=>{globalThis.opened=[];window.viOpenResult=r=>globalThis.opened.push(r)});
 return state;
}
const opened=page=>page.evaluate(()=>globalThis.opened);
async function fits(page){
 expect(await tile(page).locator('.dw-body').evaluate(n=>n.scrollHeight-n.clientHeight),'the tile overflows').toBeLessThanOrEqual(1);
}

let errors;
test.beforeEach(async({page})=>{errors=[];page.on('pageerror',e=>errors.push(e.message))});
test.afterEach(async({page})=>{await page.unrouteAll({behavior:'ignoreErrors'});expect(errors).toEqual([])});

test('Small shows the last written document and its words, never a deleted one or a file',async({page})=>{
 await open(page,{size:'small'});
 await expect(tile(page)).toContainText('Chapter <b>one</b> · 1,200 words');
 await expect(tile(page).locator('b')).toHaveCount(0);
});

test('Medium shows the goal only when there is one, and resumes the document',async({page})=>{
 await open(page);
 await expect(tile(page)).toContainText('Chapter <b>one</b>');
 await expect(tile(page)).toContainText('1,200 of 2,000 words');
 await expect(tile(page).getByRole('progressbar',{name:'Word goal'})).toHaveAttribute('value','1200');
 await tile(page).getByRole('button',{name:'Resume'}).click();
 expect(await opened(page)).toEqual([{kind:'Document',id:'new'}]);
 await fits(page);
});

test('Medium without a goal shows no bar',async({page})=>{
 await open(page,{docs:[doc('x','Plain',1,7)]});
 await expect(tile(page)).toContainText('7 words');
 await expect(tile(page).getByRole('progressbar')).toHaveCount(0);
});

test('Large lists the four most recent documents and creates a new one',async({page})=>{
 const state=await open(page,{size:'large'});
 const rows=tile(page).getByRole('list',{name:'Recent documents'}).getByRole('listitem');
 await expect(rows).toHaveText([/Chapter <b>one<\/b>/,/Letter/,/Poem/,/Recipe/]);
 await rows.nth(1).getByRole('button').click();
 await tile(page).getByRole('button',{name:'New document'}).click();
 await expect.poll(()=>opened(page)).toEqual([{kind:'Document',id:'mid'},{kind:'Document',id:'made'}]);
 expect(state.posts.filter(p=>p.op==='new')).toHaveLength(1);
 await fits(page);
 expect((await contrasts(page,'[data-widget=writer] *')).filter(x=>x.ratio<4.5)).toEqual([]);
});

test('Empty and unreadable Writer',async({page})=>{
 const state=await open(page,{docs:[],fail:true});
 await expect(tile(page)).toContainText('Data unavailable.');
 state.fail=false;
 await tile(page).getByRole('button',{name:'Retry'}).click();
 await expect(tile(page)).toContainText('No documents yet.');
 await expect(tile(page).getByRole('button',{name:'New document'})).toBeVisible();
});
