import {test,expect} from '@playwright/test';
/* global state */

const writer=(page,data)=>page.evaluate(async data=>{
 const r=await fetch('/api/writer',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
 const json=await r.json();if(!r.ok)throw Error(json.error?.message||r.status);return json;
},data);
const tag=()=>Math.random().toString(36).slice(2,8);
const setUp=async(page,name)=>{
 const book=(await writer(page,{op:'project',guided:true,name,kind:'Novel',group:'Chapters',starter:true,collection:'',universe:''})).node;
 const {nodes}=await writer(page,{op:'catalog'});
 const chapter=nodes.find(n=>n.parent===nodes.find(n=>n.parent===book&&n.name==='Manuscript').id).id;
 const {note}=await writer(page,{op:'new',node:chapter,title:'Harbour',meta:{type:'Scene'}});
 await writer(page,{op:'save',id:note.id,rev:note.rev,title:'Harbour',body:'Mara has grey eyes.',meta:{type:'Scene'}});
 await page.reload();await expect(page.locator('#vi-pocket')).toBeVisible();
 return {book,scene:note.id};
};
// The model cannot run in the test profile: only the check itself is answered here.
const answerCheck=async(page,asked,reply)=>page.route('**/api/writer',async route=>{
 const data=route.request().postDataJSON();
 if(data.op!=='check')return route.continue();
 asked.push(data);await route.fulfill({status:reply.status||200,json:reply.json});
});
const report=id=>({json:{label:'Harbour',documents:[],issues:[{subject:'Eye colour differs',places:[{id,title:'Harbour',quote:'grey eyes',found:true},{id,title:'Harbour',quote:'green eyes',found:false}]}]}});
const openProject=async(page,name)=>{
 await page.locator('.nav-item[data-route=writer]').click();
 await page.locator('#writer-navigation [data-wact=projects]').click();
 await page.locator('#wrows [data-wact=folder]',{hasText:name}).click();
 await expect(page.locator('#notes h1')).toHaveText(name);
};

test.beforeEach(async({page})=>{
 await page.route('**/api/models*',route=>route.fulfill({json:{models:[{id:'test-model',name:'Test model'}]}}));
 await page.goto('/');await expect(page.locator('#vi-pocket')).toBeVisible();
});

test('Check project lists the alerts and each one opens its document',async({page})=>{
 const name='Check '+tag(),asked=[];
 const {book,scene}=await setUp(page,name);
 await answerCheck(page,asked,report(scene));
 await openProject(page,name);
 await expect(page.getByRole('button',{name:'Check project'}).locator('svg path')).not.toHaveCount(0);
 await page.getByRole('button',{name:'Check project'}).click();
 const panel=page.locator('#wcheck');
 await expect(panel).toContainText('Eye colour differs');
 await expect(panel).toContainText('green eyes');
 await expect(panel).toContainText('not found word for word');
 expect(asked[0]).toMatchObject({scope:'project',id:book,model:'test-model'});
 await panel.getByRole('button',{name:'Harbour'}).first().click();
 await expect(page.locator('#wb')).toHaveText('Mara has grey eyes.');
});

test('Check consistency in a scene shows the alerts beside the text and changes nothing',async({page})=>{
 const name='Check '+tag(),asked=[];
 const {scene}=await setUp(page,name);
 await answerCheck(page,asked,report(scene));
 await openProject(page,name);
 await page.locator('#wrows [data-wact=edit]',{hasText:'Harbour'}).click();
 await page.getByRole('button',{name:'Check consistency'}).click();
 await expect(page.locator('#wside')).toContainText('Eye colour differs');
 expect(asked[0]).toMatchObject({scope:'scene',id:scene});
 await expect(page.locator('#wb')).toHaveText('Mara has grey eyes.');
});

test('A refused check explains why',async({page})=>{
 const name='Check '+tag(),asked=[];
 await setUp(page,name);
 await answerCheck(page,asked,{status:403,json:{error:{code:'story_private',message:'Nothing was sent.'}}});
 await openProject(page,name);
 await page.getByRole('button',{name:'Check project'}).click();
 await expect(page.locator('body')).toContainText('Nothing was sent.');
});

test('The Assistant button asks which project or document to check',async({page})=>{
 const name='Check '+tag(),sent=[];
 await setUp(page,name);
 await page.route('**/api/chat/stream',async route=>{
  sent.push(route.request().postDataJSON());
  await route.fulfill({status:200,contentType:'text/event-stream',body:'data: {"type":"delta","text":"done"}\n\ndata: {"type":"done","status":"complete"}\n\n'});
 });
 await page.locator('.nav-item[data-route=assistant]').click();
 // The test profile has no Open WebUI key: stand in for a chosen model and open access.
 await page.evaluate(()=>{state.model='test-model';document.querySelector('#vi-access').hidden=true});
 await page.getByRole('button',{name:'Check project'}).click();
 await page.getByLabel('Project to check').selectOption(name);
 await page.getByLabel('What to check').selectOption(name+' / Manuscript / Chapter 1 / Harbour');
 await page.getByRole('button',{name:'Start check'}).click();
 await expect.poll(()=>sent.length).toBe(1);
 expect(sent[0].message).toBe('Check document: '+name+' / Manuscript / Chapter 1 / Harbour');
});
