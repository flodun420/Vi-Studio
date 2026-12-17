const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true,chromiumSandbox:true,timeout:14000});
 try{
  const page=await browser.newPage({viewport:{width:1440,height:960}});
  page.setDefaultTimeout(5500);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.name));
  await page.goto(process.argv[2],{waitUntil:'networkidle'});
  await page.locator('.nav-item[data-route="assistant"]').click();
  const field=page.locator('#message-input');
  await field.fill('Hello');await field.press('Enter');
  const regen=page.locator('[data-action="regenerate"]');
  await regen.click();
  await page.locator('#confirm-dialog').waitFor();
  await page.keyboard.press('Escape');
  await page.locator('#confirm-dialog').waitFor({state:'hidden'});
  await regen.click();
  await page.locator('#confirm-accept').click();
  await page.getByText('Response 2',{exact:true}).waitFor();
  await page.locator('[data-action="previous-version"]').click();
  await page.getByText('Response 1',{exact:true}).waitFor();
  await page.locator('[data-action="resend"]').click();
  await page.locator('#confirm-accept').click();
  await page.getByText('Response 3',{exact:true}).waitFor();
  await page.locator(".chat-row").nth(1).waitFor();
  await field.fill('Check my GPU usage');await field.press('Enter');
  await page.locator('.message-content').filter({hasText:'37'}).waitFor();
  await field.fill('Open Music Player');await field.press('Enter');
  await page.getByText('Vi Bridge accepted the open request for Music Player.',{exact:true}).waitFor();
  assert.equal(errors.length,0);
  console.log('Chromium OK · Resend, Regenerate, versions, GPU, Open App (services simulés)');
 }finally{await browser.close()}
})().catch(e=>{console.error(e.message.slice(0,600));process.exitCode=1});
