import fs from 'node:fs/promises';
import {test,expect} from '@playwright/test';

const CUT='The model reached its length limit. This answer is not finished.';
const event=item=>'data: '+JSON.stringify(item)+'\n\n';
const answer=(id,content,more={})=>({id,role:'assistant',content,model_id:'cloud-test',status:'complete',cut:false,active_version:0,tool_actions:[],versions:[],...more});
const question=(id,content)=>({id,role:'user',content,model_id:'cloud-test',status:'complete',cut:false,tool_actions:[],versions:[]});

// One made-up conversation and its models. `chat` is what the server holds; `sent` is what reached it.
async function conversation(page,messages,{project='personal',stream}={}){
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 const chat={id:'made-up',title:'Tides',model_id:'cloud-test',project_id:project,color:'',created_at:'2026-12-27T10:00:00',updated_at:'2026-12-27T10:00:00',messages};
 const sent=[];
 await page.route('**/api/models',route=>route.fulfill({json:{models:[{id:'cloud-test',name:'Cloud test'},{id:'local-test',name:'Local test'}]}}));
 await page.route('**/api/chat/access',route=>route.fulfill({json:{ready:true,locked:false,vault_exists:true,vault_locked:false,openwebui_credential_saved:true}}));
 await page.route('**/api/chats?*',route=>route.fulfill({json:{chats:[{...chat,messages:undefined,message_count:chat.messages.length,last_message:''}]}}));
 await page.route('**/api/chats/made-up',route=>route.fulfill({json:{chat}}));
 await page.route('**/api/chat/stream',route=>{const body=route.request().postDataJSON();sent.push(body);return stream(route,body,chat)});
 const open=async()=>{
  await page.goto('/');await page.locator('.nav-item[data-route=assistant]').click();
  await page.locator('[data-chat-id="made-up"]').click();
  await page.getByRole('combobox',{name:'Select a model'}).selectOption('cloud-test');
 };
 await open();
 return {chat,sent,errors,open};
}
const reply=(route,text,done={})=>route.fulfill({contentType:'text/event-stream',body:event({type:'delta',text})+event({type:'done',status:'complete',model:'cloud-test',cut:false,...done})});
async function exported(page){
 await page.locator('.chat-row .chat-more').first().click();
 const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#row-options').getByRole('button',{name:'Export conversation'}).click()]);
 return fs.readFile(await download.path(),'utf8');
}

test('A version without a known author says so, on the page and in the export',async({page})=>{
 const {errors}=await conversation(page,[question(1,'What are tides?'),answer(2,'The sea rises.',{model_id:''}),question(3,'And now?'),answer(4,'It falls.')]);
 await expect(page.locator('.message.assistant .role')).toHaveText(['Unknown model','Cloud test']);
 const text=await exported(page);
 expect(text).toContain('Unknown model:\nThe sea rises.');
 expect(text).toContain('cloud-test:\nIt falls.');
 expect(errors).toEqual([]);
});

test('An answer that is not finished says so, during the conversation and after a reload',async({page})=>{
 const stream=(route,body,chat)=>{
  chat.messages.push(question(chat.messages.length+1,body.message),answer(chat.messages.length+2,'The sea ri',{cut:true}));
  return reply(route,'The sea ri',{cut:true});
 };
 const {sent,errors,open}=await conversation(page,[],{stream});
 const last=page.locator('.message.assistant').last(),notice=last.locator('.answer-notice');
 await page.locator('#message-input').fill('What are tides?');await page.locator('#send-button').click();
 await expect(notice).toContainText(CUT);
 await open();
 await expect(notice).toContainText(CUT);
 await page.screenshot({path:'artifacts/assistant-cut-answer.png'});
 // Another model is selected: the one that wrote the answer finishes it, and the choice stays.
 const picker=page.getByRole('combobox',{name:'Select a model'});await picker.selectOption('local-test');
 await page.locator('#message-input').fill('My draft');
 await last.getByRole('button',{name:'Continue',exact:true}).click();
 await expect.poll(()=>sent.length).toBe(2);
 expect(sent[1]).toMatchObject({message:'Continue exactly where you stopped.',model_id:'cloud-test',operation:'send',chat_id:'made-up'});
 await expect(page.locator('.message.assistant')).toHaveCount(2);
 // Only the last answer can be continued.
 await expect(page.locator('.answer-notice')).toHaveCount(2);
 await expect(page.getByRole('button',{name:'Continue',exact:true})).toHaveCount(1);
 await expect(last.getByRole('button',{name:'Continue',exact:true})).toBeEnabled();
 await expect(page.locator('#message-input')).toHaveValue('My draft');await expect(picker).toHaveValue('local-test');
 expect(errors).toEqual([]);
});

test('Interrupted answers and errors are named on the page and in the export',async({page})=>{
 const {errors}=await conversation(page,[question(1,'One'),answer(2,'Half of',{status:'interrupted'}),question(3,'Two'),answer(4,'No final text.',{status:'error'}),
  question(5,'Three'),answer(6,'Whole.'),question(7,'Four'),answer(8,'Nearly',{cut:true}),question(9,'Five')]);
 const rows=page.locator('.message.assistant');
 await expect(rows.nth(0)).toContainText('This answer was interrupted.');
 await expect(rows.nth(1)).toContainText('This answer ended with an error.');
 await expect(rows.nth(2).locator('.answer-notice')).toHaveCount(0);
 await expect(rows.nth(3)).toContainText(CUT);
 await expect(page.getByRole('button',{name:'Continue',exact:true})).toHaveCount(0);
 const text=await exported(page);
 expect(text).toContain('Half of\n[This answer was interrupted.]\n');
 expect(text).toContain('No final text.\n[This answer ended with an error.]\n');
 expect(text).toContain('Whole.\n\n');
 expect(text).toContain('Nearly\n['+CUT+']\n');
 expect(errors).toEqual([]);
});

test('A new answer that stops on the way is not announced as saved',async({page})=>{
 const {errors}=await conversation(page,[question(1,'One'),answer(2,'Whole.')],{stream:route=>route.fulfill({contentType:'text/event-stream',body:event({type:'delta',text:'Ha'})})});
 await page.getByRole('button',{name:'Regenerate response'}).click();
 await expect(page.getByText('The new answer was interrupted. The previous one is kept.')).toBeVisible();
 await expect(page.locator('.message.assistant .message-content')).toHaveText('Whole.');
 expect(errors).toEqual([]);
});

async function openWidget(page){
 await page.locator('#vi-pocket [aria-label="Vi"]').click();
 const widget=page.locator('#ask-vi-panel'),model=widget.locator('select').first();
 await expect(model.locator('option[value="cloud-test"]')).toHaveCount(1);await model.selectOption('cloud-test');
 return widget;
}
test('The Vi widget says that an answer was cut, and tells the Assistant',async({page})=>{
 const {errors}=await conversation(page,[]);let saved;
 await page.route('**/api/widget/stream',route=>reply(route,'The sea ri',{cut:true}));
 await page.route('**/api/widget/save',route=>{saved=route.request().postDataJSON();return route.fulfill({status:503,json:{error:{message:'Not in this test.'}}})});
 const widget=await openWidget(page),box=widget.locator('textarea[aria-label="Message Vi"]');
 await box.fill('Tell me about tides');await box.press('Enter');
 await expect(widget.locator('.vi-message.reply .answer-notice')).toHaveText(CUT);
 await expect(widget.getByRole('button',{name:'Continue',exact:true})).toHaveCount(0);
 await page.screenshot({path:'artifacts/widget-cut-answer.png'});
 await widget.getByRole('button',{name:'Continue in Assistant'}).click();
 await expect.poll(()=>saved?.metadata?.[1]?.cut).toBe(true);
 expect(errors).toEqual([]);
});
