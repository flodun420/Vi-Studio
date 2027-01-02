import {test,expect} from '@playwright/test';
import {go} from './bars.js';
/* global viEmphasis, InputEvent */

const writer=(page,data)=>page.evaluate(async data=>{
 const r=await fetch('/api/writer',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
 const json=await r.json();if(!r.ok)throw Error(json.error?.message||r.status);return json;
},data);
const tag=()=>Math.random().toString(36).slice(2,8);
const wb=page=>page.locator('#wb');
const value=page=>wb(page).evaluate(b=>b.value);
const shown=page=>wb(page).evaluate(b=>b.innerText.replace(/\n$/,''));
const styled=(page,kind)=>wb(page).locator(kind).allTextContents();
// Selects the first occurrence of a word, as the text is stored.
const select=(page,word)=>wb(page).evaluate((b,word)=>{b.focus();const at=b.value.indexOf(word);b.setSelectionRange(at,at+word.length)},word);
const caretEnd=page=>wb(page).evaluate(b=>{b.focus();b.setSelectionRange(b.value.length,b.value.length)});
const open=async(page,body='')=>{
 const title='Style '+tag(),{note}=await writer(page,{op:'new',title});
 if(body)await writer(page,{op:'save',id:note.id,rev:note.rev,title,body});
 await page.reload();await expect(page.locator('#vi-pocket')).toBeVisible();
 await go(page,'writer');
 await page.locator('#writer-navigation [data-wact=notes]').click();
 await page.locator('#wrows [data-wact=edit]',{hasText:title}).click();
 await expect(wb(page)).toBeFocused();
 return note.id;
};
test.beforeEach(async({page})=>{await page.goto('/');await expect(page.locator('#vi-pocket')).toBeVisible()});

test('Stored stars show as italic and bold, and lone stars stay stars',async({page})=>{
 const body='*waited* and **loud** and ***both***\n2 * 3 * 4 and 2*3*4\n* * *\nf**k off, s**t';
 await open(page,body);
 expect(await shown(page)).toBe('waited and loud and both\n2 * 3 * 4 and 2*3*4\n* * *\nf**k off, s**t');
 expect(await value(page)).toBe(body);
 expect(await styled(page,'.md-i:not(.md-b)')).toEqual(['waited']);
 expect(await styled(page,'.md-b:not(.md-i)')).toEqual(['loud']);
 expect(await styled(page,'.md-b.md-i')).toEqual(['both']);
 expect(await wb(page).locator('.md-i').first().evaluate(e=>getComputedStyle(e).fontStyle)).toBe('italic');
 await expect(page.locator('#wc')).toContainText('words');
});

test('Ctrl+I and Ctrl+B add and remove a style, and it is saved',async({page})=>{
 const id=await open(page,'She waited here.');
 await select(page,'waited');await page.keyboard.press('Control+i');
 expect(await value(page)).toBe('She *waited* here.');
 expect(await shown(page)).toBe('She waited here.');
 await page.keyboard.press('Control+b');
 expect(await value(page)).toBe('She ***waited*** here.');
 await page.keyboard.press('Control+i');
 expect(await value(page)).toBe('She **waited** here.');
 await page.keyboard.press('Control+b');
 expect(await value(page)).toBe('She waited here.');
 // A selection that starts and ends inside words takes the whole words.
 await select(page,'e wait');await page.keyboard.press('Control+i');
 expect(await value(page)).toBe('*She waited* here.');
 await expect.poll(async()=>(await writer(page,{op:'get',id})).note.body).toBe('*She waited* here.');
});

test('Typing and deleting never show a star',async({page})=>{
 await open(page,'A *red* door.');
 await wb(page).evaluate(b=>{b.focus();b.setSelectionRange(6,6)});
 await page.keyboard.type('dish');
 expect(await value(page)).toBe('A *reddish* door.');
 await page.keyboard.type(' brown');
 expect(await value(page)).toBe('A *reddish brown* door.');
 for(let i=0;i<6;i++)await page.keyboard.press('Backspace');
 expect(await value(page)).toBe('A *reddish* door.');
 await page.keyboard.press('Control+Backspace');
 expect(await value(page)).toBe('A  door.');
});

test('Style can be chosen before typing, and typed stars still work',async({page})=>{
 await open(page);
 await page.keyboard.type('One ');await page.keyboard.press('Control+b');await page.keyboard.type('two');
 await page.keyboard.press('Control+b');await page.keyboard.type(' three *four* five');
 expect(await value(page)).toBe('One **two** three *four* five');
 expect(await shown(page)).toBe('One two three four five');
});

test('Undo and redo walk back through typing and styles',async({page})=>{
 await open(page,'Start.');
 await caretEnd(page);
 await page.keyboard.type(' More');
 await select(page,'More');await page.keyboard.press('Control+i');
 await page.keyboard.press('Control+z');
 expect(await value(page)).toBe('Start. More');
 await page.keyboard.press('Control+z');await page.keyboard.press('Control+z');
 expect(await value(page)).toBe('Start.');
 await page.keyboard.press('Control+z');
 expect(await value(page)).toBe('Start.');
 await page.keyboard.press('Control+y');await page.keyboard.press('Control+y');await page.keyboard.press('Control+y');
 expect(await value(page)).toBe('Start. *More*');
});

test('Accents typed with a dead key arrive once',async({page})=>{
 await open(page,'*for* ');
 await caretEnd(page);
 const cdp=await page.context().newCDPSession(page);
 await cdp.send('Input.imeSetComposition',{text:'^',selectionStart:1,selectionEnd:1});
 await cdp.send('Input.insertText',{text:'ê'});
 await page.keyboard.type('t');
 expect(await value(page)).toBe('*for* êt');
});

test('Cut and paste keep the style, and Ctrl+X does not open the search',async({page})=>{
 await open(page,'*one* two');
 await select(page,'one');await page.keyboard.press('Control+x');
 expect(await value(page)).toBe(' two');
 await caretEnd(page);await page.keyboard.type(' ');await page.keyboard.press('Control+v');
 expect(await value(page)).toBe(' two *one*');
 await page.keyboard.press('Control+a');await page.keyboard.type('new\nlines');
 expect(await value(page)).toBe('new\nlines');
 await page.keyboard.press('Enter');
 await page.keyboard.type('end');
 expect(await value(page)).toBe('new\nlines\nend');
});

test('A long text scrolls inside the writing area and follows the caret',async({page})=>{
 await open(page,Array.from({length:120},(_,i)=>'Line '+i).join('\n'));
 await caretEnd(page);await page.keyboard.press('Enter');await page.keyboard.type('Last words');
 const box=await wb(page).evaluate(b=>({scrolls:b.scrollHeight>b.clientHeight,top:b.scrollTop,page:document.scrollingElement.scrollHeight<=innerHeight+1}));
 expect(box.scrolls).toBe(true);expect(box.top).toBeGreaterThan(0);expect(box.page).toBe(true);
});

test('Any mix of styled words survives being stored and read back',async({page})=>{
 const broken=await page.evaluate(()=>{
  let seed=7;const random=n=>(seed=(seed*16807)%2147483647)%n;
  const words=['a','be','sea,','“No.”','x\u2019s','(yes)','9','*','…'],bad=[];
  for(let round=0;round<3000;round++){
   const chars=[];
   for(let w=0,n=1+random(7);w<n;w++){
    const word=words[random(words.length)].replace('*','and'),style=random(4);
    if(w)chars.push({c:random(8)?' ':'\n',s:random(4)});
    for(const c of word)chars.push({c,s:style});
   }
   const {text}=viEmphasis.serialize(chars);
   const back=viEmphasis.visible(text);
   const key=list=>list.map(x=>x.c+(/\s/.test(x.c)?'':x.s)).join('');
   // Digits between digits stay literal by design.
   if(/\d\*+\d/.test(text))continue;
   if(key(back)!==key(chars))bad.push(text);
  }
  return bad.slice(0,5);
 });
 expect(broken).toEqual([]);
});

test('Exports carry the style, and plain text has no stars',async({page})=>{
 await open(page,'She *waited* **long**.');
 const file=async format=>{
  const download=page.waitForEvent('download');
  await page.locator('#wformat').selectOption(format);
  const path=await (await download).path();
  return (await import('node:fs')).readFileSync(path,'utf8');
 };
 expect(await file('txt')).toContain('She waited long.');
 expect(await file('md')).toContain('She *waited* **long**.');
 expect(await file('html')).toContain('She <em>waited</em> <strong>long</strong>.');
});

test('A project scene keeps its indent, its blocks take styles, and undo does not stick',async({page})=>{
 const name='Indent '+tag();
 const book=(await writer(page,{op:'project',guided:true,name,kind:'Novel',group:'Chapters',starter:true,collection:'',universe:''})).node;
 await writer(page,{op:'new',node:book,title:'Quay',meta:{type:'Scene'}});
 await page.reload();await expect(page.locator('#vi-pocket')).toBeVisible();
 await go(page,'writer');
 await page.locator('#writer-navigation [data-wact=projects]').click();
 await page.locator('#wrows [data-wact=folder]',{hasText:name}).click();
 await page.locator('#wrows [data-wact=edit]',{hasText:'Quay'}).click();
 await expect(wb(page)).toBeFocused();
 await page.keyboard.type('One');await page.keyboard.press('Enter');await page.keyboard.type('Two');
 expect(await value(page)).toBe('One\n\u2003Two');
 await select(page,'Two');await page.getByRole('button',{name:'Italic'}).click();
 expect(await value(page)).toBe('One\n\u2003*Two*');
 for(let i=0;i<12;i++)await page.keyboard.press('Control+z');
 expect(await value(page)).toBe('');
 await page.keyboard.type('*soft* rain\n\nloud wind');
 await page.getByRole('button',{name:'Edit blocks'}).click();
 const block=page.getByRole('textbox',{name:'Paragraph 1'});
 const inBlock=await block.evaluate(b=>b.innerText);
 expect(inBlock).toContain('soft rain');expect(inBlock).not.toContain('*');
 await block.evaluate(b=>{b.focus();const at=b.value.indexOf('rain');b.setSelectionRange(at,at+4)});
 await page.getByRole('button',{name:'Bold'}).click();
 expect(await value(page)).toContain('*soft* **rain**');
});

test('Replacing a passage never leaves a star alone',async({page})=>{
 await open(page,'A *very dark* room.');
 const after=await wb(page).evaluate(b=>{
  const results=[];
  for(const [from,to] of [['A ','very'],['dark',' room'],['very','dark']]){
   b.value='A *very dark* room.';
   const x=b.value.indexOf(from),y=b.value.indexOf(to)+to.length;
   b.setRangeText('X',x,y,'end');results.push(viEmphasis.plain(b.value));
  }
  return results;
 });
 for(const text of after)expect(text).not.toContain('*');
});

test('Typing stays quick in a very long chapter',async({page})=>{
 await open(page,Array.from({length:800},(_,i)=>'Paragraph '+i+' has *some* words and **more** of them, again and again.').join('\n'));
 await caretEnd(page);
 // About ten thousand words: one keystroke, with its layout. The quickest of five, as the computer may be busy elsewhere.
 const cost=await wb(page).evaluate(b=>Math.min(...Array.from({length:5},()=>{
  const start=performance.now();
  b.dispatchEvent(new InputEvent('beforeinput',{inputType:'insertText',data:'x',cancelable:true}));void b.scrollHeight;
  return performance.now()-start;
 })));
 expect(cost).toBeLessThan(150);
});
