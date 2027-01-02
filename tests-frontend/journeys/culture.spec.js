import {expect,test} from '@playwright/test';

// What Flo does with Culture Corn, in the real application: real server, real database, opened from the Dashboard.
// These tests must pass unchanged on the old and the new page. See "the same application" in docs/roadmap.md.

const api=(page,body)=>page.request.post('/api/culture',{data:body,headers:{Origin:new URL(page.url()).origin}});
const stored=async page=>(await (await page.request.get('/api/culture')).json()).works;
async function empty(page){for(const {id,rev} of await stored(page))expect((await api(page,{op:'delete',id,rev})).ok()).toBe(true)}

let errors;
test.beforeEach(async({page})=>{errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto('/');await empty(page)});
test.afterEach(async({page})=>{await empty(page);expect(errors).toEqual([])});

async function open(page){
 await page.goto('/');
 await page.getByRole('button',{name:'Open Culture Corn'}).click();
 const culture=page.getByTitle('Culture Corn',{exact:true}).contentFrame();
 await expect(culture.getByRole('heading',{name:'Collection',level:1})).toBeVisible();
 return culture;
}
const view=(culture,name)=>culture.getByRole('link',{name,exact:true}).click();
// Opens an empty card of a type, as someone who does not look the work up.
async function blank(culture,type){
 await culture.getByRole('button',{name:'Add',exact:true}).click();
 const find=culture.getByRole('dialog',{name:'Add a work'});
 await find.getByRole('button',{name:type,exact:true}).click();
 await find.getByRole('button',{name:'Write it myself'}).click();
 return culture.getByRole('dialog',{name:'New '+type.toLowerCase()});
}
async function add(culture,type,title,fields={}){
 const card=await blank(culture,type);
 await card.getByLabel('Title',{exact:true}).fill(title);
 for(const [name,value] of Object.entries(fields)){
  if(name==='Status')await card.getByRole('group',{name}).getByRole('button',{name:value}).click();
  else await card.getByLabel(name,{exact:true}).fill(value);
 }
 await card.getByRole('button',{name:'Save',exact:true}).click();
 await expect(culture.getByText('“'+title+'” added')).toBeVisible();
}

test('A work written by hand is still there, complete, after the application is opened again',async({page})=>{
 let culture=await open(page);
 await expect(culture.getByText('Your collection is empty.')).toBeVisible();
 await add(culture,'Film','Dune',{Year:'2021',Director:'Denis Villeneuve',Review:'Sand, <b>everywhere</b>.'});
 culture=await open(page);
 await culture.getByRole('button',{name:'Dune, Film, 2021'}).click();
 const card=culture.getByRole('dialog',{name:'Dune'});
 await expect(card.getByLabel('Director')).toHaveValue('Denis Villeneuve');
 await expect(card.getByLabel('Review')).toHaveValue('Sand, <b>everywhere</b>.');
 await expect(card.getByText('Everything is saved')).toBeVisible();
});

test('A card without a title is not saved, says why, and keeps what was typed',async({page})=>{
 const culture=await open(page),card=await blank(culture,'Book');
 await card.getByLabel('Year',{exact:true}).fill('1965');
 await card.getByRole('button',{name:'Save',exact:true}).click();
 await expect(card.getByText('Give this work a title.')).toBeVisible();
 await expect(card.getByLabel('Title',{exact:true})).toBeFocused();
 await expect(card.getByLabel('Year',{exact:true})).toHaveValue('1965');
 expect(await stored(page)).toEqual([]);
});

test('Typing that is not saved is never lost without a question, from the card or from the window',async({page})=>{
 const culture=await open(page);
 await add(culture,'Film','Heat',{Year:'1995'});
 await culture.getByRole('button',{name:'Heat, Film, 1995'}).click();
 const card=culture.getByRole('dialog',{name:'Heat'}),review=card.getByLabel('Review');
 await review.fill('Two men, one table.');
 await card.getByRole('button',{name:'Close'}).click();
 await card.getByRole('button',{name:'Keep editing'}).click();
 await expect(review).toHaveValue('Two men, one table.');

 const shut=page.getByRole('dialog',{name:'Culture Corn'}).getByRole('button',{name:'Close',exact:true});
 await shut.click();
 await card.getByRole('button',{name:'Keep editing'}).click();
 await expect(review).toHaveValue('Two men, one table.');

 await review.press('Escape');
 await card.getByRole('button',{name:'Discard'}).click();
 await expect(card).toBeHidden();
 expect((await stored(page))[0].review).toBe('');

 await culture.getByRole('button',{name:'Heat, Film, 1995'}).click();
 await review.fill('Kept this time.');
 await card.getByRole('button',{name:'Save',exact:true}).click();
 await expect(culture.getByText('“Heat” saved')).toBeVisible();
 expect((await stored(page))[0].review).toBe('Kept this time.');
});

test('Type, search, status and favorites narrow the collection, and Show all brings it back',async({page})=>{
 const culture=await open(page);
 await add(culture,'Film','Alien',{Year:'1979',Status:'Finished'});
 await add(culture,'Film','Akira',{Year:'1988'});
 await add(culture,'Book','Dune',{Year:'1965'});
 const alien=culture.getByRole('button',{name:/^Alien, Film/}),akira=culture.getByRole('button',{name:/^Akira, Film/}),dune=culture.getByRole('button',{name:/^Dune, Book/});
 const only=async(...seen)=>{for(const work of [alien,akira,dune])await expect(work).toBeVisible({visible:seen.includes(work)})};
 const types=culture.getByRole('group',{name:'Type'}),all=culture.getByRole('button',{name:'Show all'});
 await only(alien,akira,dune);

 await types.getByRole('button',{name:'Films'}).click();await only(alien,akira);
 await types.getByRole('button',{name:'All'}).click();
 await culture.getByRole('searchbox',{name:'Search the collection'}).fill('dun');await only(dune);
 await all.click();await only(alien,akira,dune);
 await culture.getByRole('combobox',{name:'Status'}).selectOption('Finished');await only(alien);
 await all.click();

 await akira.click();
 const card=culture.getByRole('dialog',{name:'Akira'});
 await card.getByRole('button',{name:'Favorite'}).click();
 await card.getByRole('button',{name:'Save',exact:true}).click();
 await expect(culture.getByText('“Akira” saved')).toBeVisible();
 await card.getByRole('button',{name:'Close'}).click();
 await culture.getByRole('button',{name:'Favorites'}).click();await only(akira);
});

test('One more episode is counted from In progress, and a finished film moves to the timeline',async({page})=>{
 const culture=await open(page);
 await add(culture,'Series','Dark',{Status:'In progress','Season reached':'1','Episode reached':'3'});
 await add(culture,'Film','Heat',{Status:'In progress'});
 await view(culture,'In progress');
 await culture.getByRole('button',{name:/^\+1 episode, Dark/}).click();
 await expect.poll(async()=>(await stored(page)).find(w=>w.title==='Dark').fields.episode).toBe(4);
 const finish=culture.getByRole('button',{name:/^Mark finished, Heat/});
 await finish.click();
 await expect(finish).toBeHidden();
 await view(culture,'Timeline');
 await expect(culture.getByRole('button',{name:/^Heat, Film/})).toBeVisible();
 await expect(culture.getByRole('button',{name:/^Dark, Series/})).toBeHidden();
});

test('The queue keeps the order Flo gives it, and a removed work leaves it',async({page})=>{
 let culture=await open(page);
 for(const title of ['Alien','Brazil','Clue']){
  await add(culture,'Film',title);
  await culture.getByRole('button',{name:title+', Film'}).click();
  const card=culture.getByRole('dialog',{name:title});
  await card.getByRole('button',{name:'Add to up next'}).click();
  await expect(card.getByRole('button',{name:'Remove from up next'})).toBeVisible();
  await card.getByRole('button',{name:'Close'}).click();
 }
 const order=()=>culture.getByRole('button',{name:/^(Alien|Brazil|Clue), Film/});
 await view(culture,'Up next');
 await expect(order()).toHaveText([/Alien/,/Brazil/,/Clue/]);
 await culture.getByRole('button',{name:/^Move Clue.* earlier$/}).click();
 await expect(order()).toHaveText([/Alien/,/Clue/,/Brazil/]);
 await culture.getByRole('button',{name:/^Remove Alien.* from up next$/}).click();
 await expect(order()).toHaveText([/Clue/,/Brazil/]);
 culture=await open(page);
 await view(culture,'Up next');
 await expect(order()).toHaveText([/Clue/,/Brazil/]);
});

test('A work is deleted only after a confirmation',async({page})=>{
 const culture=await open(page);
 await add(culture,'Comic','Saga');
 const saga=culture.getByRole('button',{name:'Saga, Comic'}),card=culture.getByRole('dialog',{name:'Saga'});
 await saga.click();
 await card.getByRole('button',{name:'Delete…'}).click();
 await card.getByRole('button',{name:'Keep',exact:true}).click();
 expect(await stored(page)).toHaveLength(1);
 await card.getByRole('button',{name:'Delete…'}).click();
 await card.getByRole('button',{name:'Delete',exact:true}).click();
 await expect(culture.getByText('Your collection is empty.')).toBeVisible();
 expect(await stored(page)).toEqual([]);
});

test('A card changed elsewhere is not overwritten, and the typing stays on screen',async({page})=>{
 const culture=await open(page);
 await add(culture,'Film','Heat');
 await culture.getByRole('button',{name:'Heat, Film'}).click();
 const card=culture.getByRole('dialog',{name:'Heat'});
 await card.getByLabel('Review').fill('Typed here.');
 const [{id,rev,updated,progress,step,...work}]=await stored(page);
 expect((await api(page,{op:'save',id,rev,work:{...work,review:'Written elsewhere.'}})).ok()).toBe(true);
 await card.getByRole('button',{name:'Save',exact:true}).click();
 await expect(card.getByText(/changed since it was opened/)).toBeVisible();
 await expect(card.getByLabel('Review')).toHaveValue('Typed here.');
 expect((await stored(page))[0].review).toBe('Written elsewhere.');
});

test('The keyboard alone opens a card, and Escape gives the place back',async({page})=>{
 const culture=await open(page);
 await add(culture,'Album','Discovery');
 const album=culture.getByRole('button',{name:'Discovery, Album'});
 await album.focus();await album.press('Enter');
 const card=culture.getByRole('dialog',{name:'Discovery'});
 await expect(card).toBeVisible();
 await card.getByRole('button',{name:'Close'}).press('Escape');
 await expect(card).toBeHidden();
 await expect(album).toBeFocused();
});
