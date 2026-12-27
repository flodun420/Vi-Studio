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
