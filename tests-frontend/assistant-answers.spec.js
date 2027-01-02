import fs from 'node:fs/promises';
import {test,expect} from '@playwright/test';
import {go,press} from './bars.js';

const CUT='The model reached its length limit. This answer is not finished.';
const event=item=>'data: '+JSON.stringify(item)+'\n\n';
const answer=(id,content,more={})=>({id,role:'assistant',content,model_id:'cloud-test',status:'complete',cut:false,active_version:0,tool_actions:[],versions:[],...more});
const question=(id,content)=>({id,role:'user',content,model_id:'cloud-test',status:'complete',cut:false,tool_actions:[],versions:[]});

// The model chosen here is saved in the database that every spec of the run shares.
test.afterEach(async({page})=>{
 const saved=await page.request.post('/api/settings',{data:{selected_model:''},headers:{Origin:new URL(page.url()).origin}});
 expect(saved.ok()).toBe(true);
});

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
  await page.goto('/');await go(page,'assistant');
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
 await press(page.locator('#vi-pocket [aria-label="Vi"]'));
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

const ASK='Share this project with cloud models?';
const EXPLAIN="Cloud test runs outside this computer. It would receive this project's instructions, memory and matching parts of its files. Earlier messages of this conversation are sent in both cases.";
// The made-up server refuses the turn until the choice is kept, as the real one does.
async function project(page,messages=[]){
 const held={cloud:''},kept=[],refused=[];
 const it=await conversation(page,messages,{project:'novel',stream:(route,body,chat)=>{
  if(!held.cloud){refused.push(body);return route.fulfill({status:409,json:{error:{code:'project_share_needed',message:'Choose whether this project may be shared with cloud models.'}}})}
  if(body.operation!=='regenerate')chat.messages.push(question(chat.messages.length+1,body.message),answer(chat.messages.length+2,'Done.'));
  return reply(route,'Done.');
 }});
 await page.route('**/api/projects/novel/cloud*',route=>{
  if(route.request().method()==='GET')return route.fulfill({json:{ask:!held.cloud}});
  held.cloud=route.request().postDataJSON().cloud;kept.push(held.cloud);return route.fulfill({json:{id:'novel',cloud:held.cloud}});
 });
 const dialog=page.getByRole('dialog',{name:ASK});
 return {...it,held,kept,refused,dialog,
  write:async text=>{await page.locator('#message-input').fill(text);await page.locator('#send-button').click()}};
}

for(const [button,cloud] of [['Share this project','yes'],['Send without it','no']])test('A project asks once before a cloud model answers: '+button,async({page})=>{
 const {sent,kept,refused,errors,dialog,write}=await project(page);
 await write('Describe the harbour');
 await expect(dialog).toContainText(EXPLAIN);
 await expect(dialog.getByRole('button')).toHaveText(['Cancel','Send without it','Share this project']);
 await page.screenshot({path:'artifacts/project-share-question.png'});
 await dialog.getByRole('button',{name:button,exact:true}).click();
 await expect(page.locator('.message.assistant:not(.pending-message)')).toHaveCount(1);
 await expect(page.locator('.message.user')).toHaveCount(1);
 expect(kept).toEqual([cloud]);expect([refused.length,sent.length]).toEqual([1,2]);
 expect(sent[1]).toEqual(sent[0]);
 await write('And the boats');
 await expect(page.locator('.message.assistant:not(.pending-message)')).toHaveCount(2);
 await expect(dialog).toHaveCount(0);expect(refused).toHaveLength(1);
 expect(errors).toEqual([]);
});

test('Cancelling the question about a project keeps the draft',async({page})=>{
 const {kept,sent,errors,dialog,write}=await project(page);
 await write('Describe the harbour');await dialog.getByRole('button',{name:'Cancel'}).click();
 await expect(page.locator('#message-input')).toHaveValue('Describe the harbour');
 await expect(page.locator('#message-input')).toBeFocused();
 await expect(page.locator('.message')).toHaveCount(0);await expect(page.locator('#send-button')).toBeEnabled();
 await page.locator('#send-button').click();await expect(dialog).toBeVisible();await page.keyboard.press('Escape');
 await expect(page.locator('#message-input')).toHaveValue('Describe the harbour');
 expect(kept).toEqual([]);expect(sent).toHaveLength(2);expect(errors).toEqual([]);
});

test('Regenerating asks the same question',async({page})=>{
 const {sent,kept,errors,dialog}=await project(page,[question(1,'One'),answer(2,'Whole.',{versions:[{version_index:0,content:'Whole.'}]})]);
 await page.getByRole('button',{name:'Regenerate response'}).click();
 await dialog.getByRole('button',{name:'Cancel'}).click();
 await expect(page.locator('.message.assistant:not(.pending-message) .message-content')).toHaveText('Whole.');expect(sent).toHaveLength(1);
 await page.getByRole('button',{name:'Regenerate response'}).click();
 await dialog.getByRole('button',{name:'Send without it'}).click();
 await expect.poll(()=>sent.length).toBe(3);expect(kept).toEqual(['no']);expect(sent[2].operation).toBe('regenerate');
 expect(errors).toEqual([]);
});

const countMicrophone=page=>page.evaluate(()=>{globalThis.opened=0;navigator.mediaDevices.getUserMedia=async()=>{globalThis.opened++;throw Error('No microphone in this test.')}});
test('A voice chat asks about the project before the microphone opens',async({page})=>{
 const {kept,sent,errors,dialog}=await project(page);await countMicrophone(page);
 const opened=()=>page.evaluate(()=>globalThis.opened);
 await page.locator('#vi-talk').click();
 await expect(dialog).toContainText(EXPLAIN);expect(await opened()).toBe(0);
 await expect(page.locator('#vi-talk')).toHaveAttribute('aria-pressed','false');
 await dialog.getByRole('button',{name:'Cancel'}).click();
 await expect(dialog).toHaveCount(0);expect(await opened()).toBe(0);
 await page.locator('#vi-talk').click();
 await dialog.getByRole('button',{name:'Send without it'}).click();
 await expect.poll(opened).toBe(1);expect(kept).toEqual(['no']);expect(sent).toEqual([]);
 await page.locator('#voice-cancel').click();
 await page.locator('#vi-talk').click();
 await expect.poll(opened).toBe(2);await expect(dialog).toHaveCount(0);
 expect(errors).toEqual([]);
});

test('A project conversation resumed in the Vi widget asks too, before its microphone opens',async({page})=>{
 const {kept,sent,errors,dialog}=await project(page,[question(1,'One'),answer(2,'Whole.')]);await countMicrophone(page);
 const opened=()=>page.evaluate(()=>globalThis.opened);
 await page.getByRole('button',{name:'Resume in Vi Widget'}).click();
 const widget=page.locator('#ask-vi-panel'),box=widget.locator('textarea[aria-label="Message Vi"]');
 await expect(widget.locator('.vi-message')).toHaveCount(2);
 await widget.getByRole('button',{name:'Voice chat',exact:true}).click();
 await expect(dialog).toBeVisible();expect(await opened()).toBe(0);
 await dialog.getByRole('button',{name:'Cancel'}).click();expect(await opened()).toBe(0);
 await box.fill('Describe the harbour');await box.press('Enter');
 await expect(dialog).toContainText(EXPLAIN);await dialog.getByRole('button',{name:'Cancel'}).click();
 await expect(box).toHaveValue('Describe the harbour');await expect(widget.locator('.vi-message')).toHaveCount(2);
 await box.press('Enter');await dialog.getByRole('button',{name:'Share this project'}).click();
 await expect(widget.locator('.vi-message')).toHaveCount(4);
 expect(kept).toEqual(['yes']);expect(sent).toHaveLength(3);expect(errors).toEqual([]);
});

test('Project settings and Settings say what cloud models receive',async({page})=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');
 const post=(path,data)=>page.request.post(path,{headers:{Origin:new URL(page.url()).origin},data}).then(r=>r.json());
 const {project:made}=await post('/api/projects',{name:'Harbour'}),path='/api/projects/'+made.id;
 const cloud=async()=>(await (await page.request.get(path+'/settings')).json()).cloud;
 await go(page,'assistant');
 const open=async()=>{await page.evaluate(id=>globalThis.editProject(id),made.id);return page.getByRole('dialog',{name:'Project settings'})};
 const save=async d=>{await d.getByRole('button',{name:'Save changes'}).click();await expect(d).toHaveCount(0)};
 let d=await open();const box=d.getByLabel('Share with cloud models');
 await expect(box).not.toBeChecked();
 await expect(d.locator('.project-notice')).toHaveText('Stored locally. Models that run on this computer always receive the instructions, memory and matching parts of the files. Cloud models receive them only when the box is ticked. Until you choose, Vi asks before the first message. Keep secrets out of this project.');
 await d.getByLabel('Instructions').fill('Say hello.');const [tick,words]=[await box.boundingBox(),await d.getByText('Share with cloud models',{exact:true}).boundingBox()];
 expect(tick.width).toBeLessThan(24);expect(tick.x-words.x).toBeLessThan(8);
 await d.screenshot({path:'artifacts/project-settings-cloud.png'});await save(d);
 expect(await cloud()).toBe('');
 d=await open();await box.check();await save(d);expect(await cloud()).toBe('yes');
 d=await open();await expect(box).toBeChecked();await box.uncheck();await save(d);expect(await cloud()).toBe('no');
 await press(page.locator('#vi-settings'));await page.getByRole('tab',{name:'Assistant',exact:true}).click();
 const card=page.locator('details.personal-settings');await card.locator('summary').click();
 await expect(card.locator('[role=status]')).toHaveText('Cloud models receive nothing about you or your work, except projects you chose to share.');
 expect(errors).toEqual([]);
});

test('An edited message sent twice in a hurry is sent once',async({page})=>{
 const {chat,sent,errors}=await conversation(page,[question(1,'Why do tides turn?'),answer(2,'The Moon.')],{stream:route=>reply(route,'The Sun too.')});
 let branches=0,release;const held=new Promise(done=>release=done);
 await page.route('**/api/chats/made-up/messages/1/branch',async route=>{branches++;await held;return route.fulfill({json:{chat:{...chat,messages:[]}}})});
 await page.locator('.message.user').hover();await page.locator('.message.user').getByRole('button',{name:'Edit message'}).click();
 const field=page.locator('.message.user textarea');
 await field.fill('Why do tides turn twice?');
 await field.press('Control+Enter');await field.press('Control+Enter');
 await expect.poll(()=>branches).toBeGreaterThan(0);
 release();
 await expect.poll(()=>sent.length).toBeGreaterThan(0);
 await page.waitForTimeout(300);
 expect([branches,sent.length]).toEqual([1,1]);
 expect(errors).toEqual([]);
});
