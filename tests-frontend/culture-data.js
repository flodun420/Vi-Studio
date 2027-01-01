/* global Buffer */
// A made-up Culture Corn library, in the shape /api/culture gives it. Shared by the culture-*.spec.js files.
const SCREEN=['DVD','Blu-ray','Blu-ray 4K','VHS','Digital file','Digital purchase'];
const SCREEN_GENRES=['Action','Adventure','Animation','Comedy','Crime','Documentary','Drama','Family','Fantasy','History','Horror','Musical','Mystery','Romance','Science fiction','Thriller','War','Western'];
export const choices={
 statuses:{todo:'To discover',doing:'In progress',done:'Finished',dropped:'Dropped'},
 formats:{film:SCREEN,series:SCREEN,book:['Hardcover','Paperback','Pocket book','EPUB','PDF','Audiobook'],comic:['Single issues','Paperback','Hardcover','Omnibus','Digital file'],music:['CD','Vinyl','Cassette','Digital file']},
 genres:{film:SCREEN_GENRES,series:SCREEN_GENRES,
  book:['Adventure','Biography','Classics','Crime','Essay','Fantasy','Historical fiction','History','Horror','Humor','Mystery','Philosophy','Poetry','Romance','Science fiction','Thriller','Young adult'],
  comic:['Action','Adventure','Comedy','Crime','Drama','Fantasy','Historical','Horror','Humor','Mystery','Romance','Science fiction','Slice of life','Superhero','Thriller'],
  music:['Classical','Electronic','Folk','Hip-hop','Jazz','Metal','Pop','Rock','Soul','Soundtrack','World']},
 types:['Comic','Franco-Belgian','Manga'],units:['Volume','Issue'],airing:['Running','Ended'],seen:['Cinema','Home']};

const FIELDS={
 film:{director:'',cast:'',runtime:null,saga:'',seen:''},
 series:{creator:'',network:'',runtime:null,airing:'',season:0,episode:0},
 book:{author:'',publisher:'',pages:null,page:0,cycle:'',cycle_number:null},
 comic:{type:'',writer:'',artist:'',publisher:'',unit:'Volume',total:null,reached:0,airing:''},
 music:{artist:'',label:'',tracks:null}};
export const TODAY='2026-12-26';
// What a card holds and sends back: everything but id, rev, updated, progress and step.
export const card=(kind,title,{fields={},...rest}={})=>({kind,title,year:null,genres:[],summary:'',cover:'',status:'todo',rating:null,review:'',
 recommended_by:'',added:'',started:'',finished:'',times:0,owned:[],source:'',source_id:'',link:'',favorite:false,fields:{...FIELDS[kind],...fields},parts:[],...rest});
// id: any small number, made into the 32 characters of a real one.
export const idOf=n=>String(n).padStart(32,'0');
export const work=(n,kind,title,{rev=1,updated=1798300000+n,progress='',step='',...rest}={})=>({id:idOf(n),rev,...card(kind,title,{added:'2026-12-20',...rest}),updated,progress,step});
export const sentWork=w=>{const {id,rev,updated,progress,step,...rest}=w;return rest};

export const AWKWARD='Say "Yes" #1 <b>100%</b>';
export const COVER='0123456789abcdef0123.png';
export const works=()=>[
 work(1,'film','Dune',{year:2021,genres:['Science fiction','Adventure'],cover:COVER,status:'done',rating:8,started:'',finished:'2021-10-01',times:1,owned:['Blu-ray 4K'],source:'OMDb',source_id:'tt1160419',link:'https://www.imdb.com/title/tt1160419/',fields:{director:'Denis Villeneuve',cast:'Zendaya, Oscar Isaac',runtime:155}}),
 work(2,'film',AWKWARD,{year:1999,genres:['Comedy']}),
 work(3,'film','Heat',{year:1995,genres:['Crime'],cover:COVER,status:'doing',started:'2026-12-25',fields:{director:'Michael Mann',runtime:170}}),
 work(4,'film','The Batman',{year:2022,genres:['Crime'],status:'dropped',rating:4.5,owned:['DVD','Digital file'],fields:{director:'Matt Reeves',cast:'Zoë Kravitz'}}),
 work(5,'series','The Office',{year:2005,genres:['Comedy'],cover:COVER,status:'done',rating:9,finished:'2012',times:2,fields:{creator:'Greg Daniels',network:'NBC',airing:'Ended'}}),
 work(6,'series','The Office',{year:2001,genres:['Comedy'],step:'+1 episode',fields:{creator:'Ricky Gervais',network:'BBC Two',airing:'Ended'}}),
 work(7,'series','Severance',{year:2022,genres:['Drama','Mystery'],summary:'Work and life, cut in two.',cover:COVER,status:'doing',rating:9,review:'Slow, then not.',recommended_by:'A friend',started:'2026-12-01',source:'TVmaze',source_id:'44933',link:'https://www.tvmaze.com/shows/44933/severance',
  fields:{creator:'Dan Erickson',network:'Apple TV',runtime:49,airing:'Running',season:2,episode:4},
  parts:[{number:1,title:'',episodes:9,rating:9,owned:true},{number:2,title:'',episodes:10,rating:null,owned:false}],progress:'S2 E4',step:'+1 episode'}),
 work(8,'book','Dune',{year:1965,genres:['Science fiction'],owned:['Paperback'],fields:{author:'Frank Herbert',publisher:'Ace',pages:612,cycle:'Dune',cycle_number:1}}),
 work(9,'book','Piranesi',{year:2020,genres:['Fantasy'],cover:COVER,status:'doing',started:'2026-12-10',source:'Open Library',source_id:'OL20893680W',link:'https://openlibrary.org/works/OL20893680W',fields:{author:'Susanna Clarke',publisher:'Bloomsbury',pages:272,page:120},progress:'p. 120 of 272'}),
 work(10,'comic','Akira',{year:1982,genres:['Science fiction'],cover:COVER,status:'done',rating:10,times:1,source:'AniList',source_id:'30664',link:'https://anilist.co/manga/30664',fields:{type:'Manga',writer:'Katsuhiro Otomo',artist:'Katsuhiro Otomo',total:6,reached:6,airing:'Ended'},progress:'Vol. 6'}),
 work(11,'comic','Saga',{year:2012,genres:['Fantasy'],status:'doing',owned:['Omnibus'],fields:{type:'Comic',writer:'Brian K. Vaughan',artist:'Fiona Staples',publisher:'Image',unit:'Issue',total:72,reached:12,airing:'Running'},progress:'Issue 12',step:'+1 issue'})];
export const library=(extra={})=>({works:works(),queue:[],today:TODAY,choices,keys:{omdb:true,comicvine:false},...extra});

export const LOCKED={status:428,json:{error:{code:'vault_locked',message:'Unlock your Vi Studio vault first.'}}};
export const refuse=(status,message)=>({status,json:{error:{code:'culture',message}}});
export const STALE=refuse(409,'This card changed since it was opened. Reload it and try again.');
export const PIXEL=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==','base64');

// Opens the page with /api/culture answered by the test. get() answers a load, post(body) a change or a lookup.
// Returns the bodies posted. Nothing leaves the computer: other hosts are answered here, their requests kept in posts.remote.
export async function openCulture(page,{hash='',get=()=>({json:library()}),post=()=>({json:library()})}={}){
 const posts=[];Object.defineProperty(posts,'remote',{value:[]});
 await page.addInitScript(()=>{globalThis.sent=[];window.addEventListener('message',e=>{if(e.origin===window.location.origin)globalThis.sent.push(e.data.type)})});
 await page.route(url=>url.hostname!=='127.0.0.1',route=>{posts.remote.push(route.request());return route.fulfill({contentType:'image/png',body:PIXEL})});
 await page.route('**/api/culture/cover/**',route=>route.fulfill({contentType:'image/png',body:PIXEL}));
 await page.route('**/api/culture',async route=>{
  if(route.request().method()==='GET')return route.fulfill(await get());
  const body=route.request().postDataJSON();posts.push(body);
  return route.fulfill(await post(body));
 });
 await page.goto('/culture.html'+hash);
 return posts;
}
// What the page told the window around it. On its own, that window is itself.
export const sent=page=>page.evaluate(()=>globalThis.sent);
