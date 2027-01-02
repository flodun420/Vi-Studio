import crypto from 'node:crypto';
import fs from 'node:fs';
import {test} from 'node:test';
import {expect} from '@playwright/test';

// tests-frontend/journeys/ proves that a rewritten screen does what the old one did. So these tests know only what
// Flo sees, and do not change with the code. After a change Flo agreed to: node tests-unit/journeys.test.js --accept
const FOLDER=new URL('../tests-frontend/journeys/',import.meta.url),LOCK=new URL('journeys.json',import.meta.url);
const specs=fs.readdirSync(FOLDER).sort(),read=name=>fs.readFileSync(new URL(name,FOLDER),'utf8');
const prints=Object.fromEntries(specs.map(name=>[name,crypto.createHash('sha256').update(read(name)).digest('hex').slice(0,16)]));
const INSIDE=/\.locator\(|\.frameLocator\(|\$\$?\(|getByTestId|[eE]valuate|addInitScript|waitForFunction|waitForTimeout|waitForSelector|toHaveCSS|toHaveClass|toHaveId|boundingBox|Screenshot|from '\.\.?\//g;

if(process.argv.includes('--accept'))fs.writeFileSync(LOCK,JSON.stringify(prints,null,1)+'\n');
else{
 test('The journeys know nothing of how a page is made',()=>{
  const found=specs.flatMap(name=>[...new Set(read(name).match(INSIDE))].map(word=>name+' uses '+word+': find it by its role, label or text'));
  expect(found).toEqual([]);
 });
 test('The journeys have not changed',()=>{
  const lock=JSON.parse(fs.readFileSync(LOCK,'utf8')),changed=[...new Set([...Object.keys(lock),...specs])].filter(name=>lock[name]!==prints[name]);
  expect(changed.length?changed.join(', ')+' changed. When a journey fails, repair the application, not the journey. '+
   'If Flo asked for another behavior or a new journey: node tests-unit/journeys.test.js --accept':'').toBe('');
 });
}
