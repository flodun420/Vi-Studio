import {test,expect} from '@playwright/test';
/* global state, renderMessages */

const errors=[];
test.use({permissions:['clipboard-read','clipboard-write']});
test.beforeEach(async({page})=>{
 errors.length=0;page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await expect(page.locator('#vi-pocket')).toBeVisible();
});
test.afterEach(()=>expect(errors).toEqual([]));

test('A conversation is renamed from its options drawer',async({page})=>{
 const id=await page.evaluate(async()=>(await (await fetch('/api/chats',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({model_id:'',project_id:'personal'})})).json()).chat.id);
 await page.locator('.nav-item[data-route=assistant]').click();
 const row=page.locator('.chat-row',{has:page.locator('[data-chat-id="'+id+'"]')}),drawer=page.locator('#row-options'),dialog=page.getByRole('dialog',{name:'Rename conversation'});
 await row.locator('.chat-open').click();
 await expect(page.locator('#chat-title')).toHaveText('New chat');
 const rename=async name=>{await row.locator('.chat-more').click();await drawer.getByRole('button',{name:'Rename…'}).click();await dialog.getByLabel('Name').fill(name);await dialog.getByLabel('Name').press('Enter')};
 await row.locator('.chat-more').click();
 await page.screenshot({path:'artifacts/assistant-rename-drawer.png'});
 await drawer.getByRole('button',{name:'Rename…'}).click();
 // The current name is there, ready to be replaced.
 await expect(drawer).toBeHidden();
 await expect(dialog.getByLabel('Name')).toBeFocused();
 await expect(dialog.getByLabel('Name')).toHaveValue('New chat');
 await dialog.getByRole('button',{name:'Cancel'}).click();
 await rename('Learning <b>Python</b>');
 await expect(dialog).toHaveCount(0);
 await expect(row.locator('.chat-open span')).toHaveText('Learning <b>Python</b>');
 await expect(page.locator('#chat-title')).toHaveText('Learning <b>Python</b>');
 await rename('   ');
 await expect(dialog.getByRole('alert')).toContainText('name');
 await dialog.getByRole('button',{name:'Cancel'}).click();
 await page.reload();await page.locator('.nav-item[data-route=assistant]').click();
 await expect(row.locator('.chat-open span')).toHaveText('Learning <b>Python</b>');
});

const show=(page,content)=>page.evaluate(content=>{
 state.chat={id:'demo',title:'Demo',model_id:'m',messages:[{id:'1',role:'assistant',content,model_id:'m',versions:[]}]};renderMessages();
},content);

test('Delete is a trash icon in the conversation drawer',async({page})=>{
 const id=await page.evaluate(async()=>(await (await fetch('/api/chats',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({model_id:'',project_id:'personal'})})).json()).chat.id);
 await page.locator('.nav-item[data-route=assistant]').click();
 const row=page.locator('.chat-row',{has:page.locator('[data-chat-id="'+id+'"]')}),remove=page.locator('#row-options').getByRole('button',{name:'Delete conversation'});
 await row.locator('.chat-more').click();
 await expect(remove).toHaveText('');await expect(remove.locator('svg')).toBeVisible();
 await expect(remove).toHaveAttribute('title','Delete conversation');
 await page.locator('#row-options').screenshot({path:'artifacts/assistant-drawer-delete.png'});
 await remove.click();
 await page.locator('#confirm-accept').click();
 await expect(row).toHaveCount(0);
});

test('Code in a reply gets its own block with a copy button',async({page})=>{
 await page.locator('.nav-item[data-route=assistant]').click();
 const first='print("Hello, World!")',second='for x in range(3):\n    print(x, "<b>**not bold**</b>")\n\n# '+'long '.repeat(60)+'end';
 await show(page,'We use the `print()` function:\n\n```python\n'+first+'\n```\n\n### What is happening here?\n\n1. A loop:\n\n   ```\n'+second.split('\n').map(l=>l&&'   '+l).join('\n')+'\n   ```\n\nThat is **all**.');
 const message=page.locator('#chat-messages .message.assistant'),blocks=message.locator('.code-block');
 await expect(blocks).toHaveCount(2);
 await expect(blocks.nth(0).locator('header')).toContainText('python');
 await expect(blocks.nth(1).locator('header')).toContainText('code');
 expect(await blocks.locator('pre').allTextContents()).toEqual([first,second]);
 // The text around keeps its own formatting, and no fence is left.
 await expect(message.locator('.message-content')).not.toContainText('```');
 await expect(message.locator('.vi-subhead')).toHaveText('What is happening here?');
 await expect(message.locator('strong',{hasText:'all'})).toBeVisible();
 await page.screenshot({path:'artifacts/assistant-code.png'});
 // A long line scrolls inside its block instead of widening the message.
 const [block,bubble]=await Promise.all([blocks.nth(1).boundingBox(),message.boundingBox()]);
 expect(block.x+block.width).toBeLessThanOrEqual(bubble.x+bubble.width);
 expect(await blocks.nth(1).locator('pre').evaluate(p=>p.scrollWidth>p.clientWidth)).toBe(true);
 for(const [i,code] of [first,second].entries()){
  const copy=blocks.nth(i).getByRole('button',{name:'Copy code'});
  await copy.click();
  await expect(blocks.nth(i).getByRole('button',{name:'Copied'})).toBeVisible();
  expect(await page.evaluate(()=>navigator.clipboard.readText())).toBe(code);
  await expect(copy).toBeVisible();
 }
});

test('Code also gets its block when a reply is cut or cites web sources',async({page})=>{
 await page.locator('.nav-item[data-route=assistant]').click();
 const blocks=page.locator('#chat-messages .code-block');
 await show(page,'Start:\n```js\nlet a = 1;');
 await expect(blocks.locator('pre')).toHaveText('let a = 1;');
 await show(page,'Try this [1]:\n\n```bash\nls -l\n```\n\nWeb sources:\n[1] https://example.com/ls Search snippet · Example · ls manual');
 await expect(blocks.locator('pre')).toHaveText('ls -l');
 await expect(page.locator('#chat-messages .vr-list summary')).toHaveText('1 source');
});

test('Copying a message in the Vi widget confirms it without an error',async({page})=>{
 await page.route('**/api/models',r=>r.fulfill({json:{models:[{id:'local-test',name:'Local test'}]}}));
 await page.route('**/api/widget/stream',r=>r.fulfill({contentType:'text/event-stream',
  body:[{type:'delta',text:'A short answer.'},{type:'done',status:'complete',model:'local-test'}].map(x=>'data: '+JSON.stringify(x)+'\n\n').join('')}));
 await page.reload();await expect(page.locator('#vi-pocket')).toBeVisible();
 await page.locator('#vi-pocket [aria-label="Vi"]').click();
 const widget=page.locator('#ask-vi-panel');
 await expect(widget.getByLabel('Assistant model')).toHaveValue('local-test');
 await widget.getByLabel('Message Vi').fill('Tell me something');
 await widget.getByRole('button',{name:'Send',exact:true}).click();
 const reply=widget.locator('.vi-message.reply');
 await expect(reply).toContainText('A short answer.');
 await reply.getByRole('button',{name:'Copy message'}).click();
 await expect(reply.getByRole('button',{name:'Copied'})).toBeVisible();
 expect(await page.evaluate(()=>navigator.clipboard.readText())).toBe('A short answer.');
 await page.unrouteAll({behavior:'ignoreErrors'});
});
