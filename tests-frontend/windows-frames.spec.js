import {test,expect} from '@playwright/test';
import {openCulture} from './culture-data.js';
import {openHome} from './dashboard-settings.js';

// My Games and Culture Corn are pages in frames: they write the shared values again, in games.css.
const BG='rgb(9, 10, 20)',INK='rgb(233, 235, 245)',FLOAT='rgb(21, 22, 32)',CARD='rgba(255, 255, 255, 0.05)',LINE='rgba(255, 255, 255, 0.08)',ACCENT='rgb(147, 133, 248)';
const style=(page,selector,name)=>page.locator(selector).first().evaluate((n,p)=>window.getComputedStyle(n)[p],name);
const games={configured:true,version:'v1',file:'/tmp/GAMES.xlsx',next:null,queue:[],finished:[],rated:[],categories:[{id:'a',name:'Adventure',color:'#3f8cf3',first:true,rest:true,genres:[]}],
 games:[{row:2,cover:'',title:'Celeste',progression:'',year:'2018',note:'8',completion:'2020',difficulty:'',genre:'',lore:'',studio:'',platform:'PC',story:'',gameplay:'',ambiance:''}]};
let errors;
test.beforeEach(async({page})=>{errors=[];page.on('pageerror',e=>errors.push(e.message))});
test.afterEach(async({page})=>{expect(errors).toEqual([]);await page.unrouteAll({behavior:'ignoreErrors'})});

for(const name of ['games','culture'])test(name+': night colors, shared radii and no animation when asked',async({page})=>{
 if(name==='games'){await page.route('**/api/games',r=>r.fulfill({json:games}));await page.route('**/api/games/cover/**',r=>r.fulfill({status:404}));await page.goto('/games.html')}
 else await openCulture(page);
 await expect(page.locator('#out .card').first()).toBeVisible();
 const shot=async view=>{await page.waitForTimeout(500);await page.screenshot({path:'artifacts/aurora-step-5-'+name+'-'+view+'.png'})};
 await shot('collection');
 expect(await style(page,'body','backgroundColor')).toBe(BG);
 expect(await style(page,'body','color')).toBe(INK);
 expect(await style(page,'.bar','backgroundColor')).toBe(FLOAT);
 expect(await style(page,'#add','backgroundColor')).toBe(ACCENT);
 expect(await style(page,'#add','color')).toBe(BG);
 expect(await style(page,'#add','borderTopLeftRadius')).toBe('14px');
 expect(await style(page,'.field','borderTopLeftRadius')).toBe('14px');
 await page.locator('#out .card').first().click();
 await shot('card');
 expect(await style(page,'dialog','backgroundColor')).toBe(FLOAT);
 expect(await style(page,'dialog','borderTopLeftRadius')).toBe('20px');
 expect(await style(page,'dialog','backdropFilter')).toBe('none');
 await page.keyboard.press('Escape');
 await page.locator('nav a').filter({hasText:'Stats'}).click();
 const section=name==='games'?'#v-stats section':'.report section';
 await expect(page.locator(section).first()).toBeVisible();await shot('stats');
 expect(await style(page,section,'backgroundColor')).toBe(CARD);
 expect(await style(page,section,'borderTopColor')).toBe(LINE);
 expect(await style(page,section,'borderTopLeftRadius')).toBe('20px');
 expect(await style(page,'.btn','transitionDuration')).toBe('0s');
 await page.evaluate(()=>document.documentElement.dataset.panels='solid');
 expect(await style(page,section,'backgroundColor')).toBe(FLOAT);
 await page.evaluate(()=>{document.documentElement.dataset.motion='reduced';const s=document.createElement('i');s.className='hot';document.body.append(s)});
 expect(await style(page,'.hot','animationName')).toBe('none');
 expect(await style(page,'.card, .box, .btn','transitionDuration')).toBe('0s');
 if(name==='culture'){
  const types=await page.evaluate(()=>['film','series','book','comic'].map(k=>getComputedStyle(document.documentElement).getPropertyValue('--k-'+k).trim()));
  expect(types).toEqual(['#e263a6','#3f8cf3','#d98a12','#35a45c']);
 }
});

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
