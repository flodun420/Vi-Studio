import {test,expect} from '@playwright/test';
import fs from 'node:fs/promises';

const writer=(page,data)=>page.evaluate(async data=>{
 const r=await fetch('/api/writer',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
 const json=await r.json();if(!r.ok)throw Error(json.error?.message||r.status);return json;
},data);
const tag=()=>Math.random().toString(36).slice(2,8);
const project=async(page,kind,name)=>(await writer(page,{op:'project',guided:true,name,kind,group:'Chapters',starter:true,collection:'',universe:''})).node;
const catalog=page=>writer(page,{op:'catalog'});
const folder=async(page,parent,name)=>(await catalog(page)).nodes.find(n=>n.parent===parent&&n.name===name).id;
const scene=async(page,node,title,body,type='Scene')=>{
 const {note}=await writer(page,{op:'new',node,title,meta:{type}});
 await writer(page,{op:'save',id:note.id,rev:note.rev,title,body,meta:{type}});
 return note.id;
};
const openProject=async(page,name)=>{
 await page.reload();await expect(page.locator('#vi-pocket')).toBeVisible();
 await page.locator('.nav-item[data-route=writer]').click();
 await page.locator('#writer-navigation [data-wact=projects]').click();
 await page.locator('#wrows [data-wact=folder]',{hasText:name}).click();
 await expect(page.locator('#notes h1')).toHaveText(name);
};
const download=async(page,label,format)=>{
 const [file]=await Promise.all([page.waitForEvent('download'),page.getByRole('combobox',{name:label}).selectOption(format)]);
 return {name:file.suggestedFilename(),text:await fs.readFile(await file.path(),'utf8')};
};

test.beforeEach(async({page})=>{await page.goto('/');await expect(page.locator('#vi-pocket')).toBeVisible()});

test('A novel exports every scene in order, with chapter headings',async({page})=>{
 const name='Book '+tag();
 const book=await project(page,'Novel',name);
 const manuscript=await folder(page,book,'Manuscript');
 const one=await folder(page,manuscript,'Chapter 1');
 const two=(await writer(page,{op:'folder',node:manuscript,name:'Chapter 2'})).node;
 await writer(page,{op:'folder',node:manuscript,name:'Chapter 3'});
 await scene(page,two,'Later','Third passage.');
 await scene(page,one,'Scene 10','Second passage.');
 await scene(page,one,'Scene 2','First passage.');
 await scene(page,one,'Scene 3','   ');
 const archived=await scene(page,one,'Old','Archived passage.');
 await writer(page,{op:'save',id:archived,rev:(await writer(page,{op:'get',id:archived})).note.rev,title:'Old',body:'Archived passage.',meta:{type:'Scene',status:'Archived'}});
 await scene(page,await folder(page,book,'Characters'),'Mara','Secret sheet.','Character');
 await openProject(page,name);
 const md=await download(page,'Export manuscript','md');
 expect(md.name).toBe(name+'.md');
 expect(md.text).toBe('# '+name+'\n\n## Chapter 1\n\nFirst passage.\n\n* * *\n\nSecond passage.\n\n## Chapter 2\n\nThird passage.\n');
 const html=await download(page,'Export manuscript','html');
 expect(html.text).toContain('break-before:page');
 expect(html.text).not.toContain('Secret sheet.');
});

test('A play exports its script with scene titles',async({page})=>{
 const name='Play '+tag();
 const play=await project(page,'Play',name);
 const act=await folder(page,await folder(page,play,'Acts'),'Act 1');
 const first=(await catalog(page)).docs.find(d=>d.node===act&&d.title==='Scene1.txt');
 await writer(page,{op:'save',id:first.id,rev:first.rev,title:'Scene1.txt',body:'MARA\nWho is there?',meta:{type:'Scene'}});
 await openProject(page,name);
 const txt=await download(page,'Export script','txt');
 expect(txt.text).toBe(name+'\n\nAct 1\n\nScene1\n\nMARA\nWho is there?\n');
});

test('An empty manuscript says so and creates no file',async({page})=>{
 const name='Empty '+tag();
 await project(page,'Novel',name);
 await openProject(page,name);
 let downloads=0;page.on('download',()=>downloads++);
 await page.getByRole('combobox',{name:'Export manuscript'}).selectOption('md');
 await expect(page.locator('body')).toContainText('the manuscript has no text yet');
 expect(downloads).toBe(0);
});

test('A blank project has no manuscript export',async({page})=>{
 const name='Blank '+tag();
 await project(page,'Blank',name);
 await openProject(page,name);
 await expect(page.getByRole('combobox',{name:/^Export/})).toHaveCount(0);
});
