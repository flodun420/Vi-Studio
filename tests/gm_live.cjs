// Run the live browser rules and campaign handlers with deterministic dice.
// The test adapter stops at the DOM mount boundary. No production test hooks.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const path=require('node:path');
const {spawnSync}=require('node:child_process');
const root=path.join(__dirname,'..','web');
const storage=new Map();
let approve=true,blocked=false;
function boot(dir=root){
 const read=name=>fs.readFileSync(path.join(dir,name),'utf8');
 const src=read(fs.existsSync(path.join(dir,'game-master.js'))?'game-master.js':'app.js'),start=src.indexOf('if(window.__viGm)'),end=src.indexOf('/* mount:',start);
 assert(start>=0&&end>start);
 const faces=[],events=[];
 let rulesOffline=false;
 let provider=async()=>{throw Error('No provider')};
 const api=async(path,opt)=>{
  if(path!=='/api/game-master/roll')return provider(path,opt);
  if(rulesOffline)throw Error('offline');
  const input={body:JSON.parse(opt.body),faces:[...faces]};
  const proc=spawnSync('python3',['-c',`import json,sys
from backend import gm_checks as g
x=json.load(sys.stdin); b=x['body']; f=iter(x['faces'])
if b.get('kind')=='pool': r=g.roll_pool(b['formula'],lambda n:next(f))
elif b.get('kind')=='exchange': r=g.exchange_result(b,lambda n:next(f))
else: r=g.execute(g.prepare_check(b['check']) if 'check' in b else b,lambda n:next(f))
print(json.dumps(r))`],{cwd:require('node:path').join(__dirname,'..'),input:JSON.stringify(input),encoding:'utf8'});
  if(proc.status!==0)throw Error(proc.stderr);
  const result=JSON.parse(proc.stdout);
  faces.splice(0,(result.dice?.length||0)+(result.confirmation?1:0)+(Array.isArray(result.damage)?result.damage.length:0));
  return result;
 };
 let live=async()=>{throw Error('No stream')};
 const ctx=vm.createContext({gmAutoOrder:()=>'cloud',state:{hiddenModels:[]},api,fetch:(...args)=>live(...args),Response,TextEncoder,TextDecoder,Uint8Array,btoa,atob,AbortController,setTimeout,clearTimeout,window:{viAppearance:{get:()=>({pictures:true})}},gmPictures:{html:()=>""},document:{},confirm:()=>approve,toast:()=>{},viFx:{log:(...row)=>events.push(row)},localStorage:{
  getItem:k=>storage.get(k),setItem:(k,v)=>{if(blocked)throw Error('quota');storage.set(k,v)}
 },crypto:{getRandomValues(a){assert(faces.length,'unexpected die');a[0]=faces.shift()-1;return a}}});
 // The scene cleaner is shared with the Dashboard, so it lives in core.js.
 if(!src.includes('function readableScene(')){
  const core=read('core.js'),from=core.indexOf('function readableScene(');
  vm.runInContext(core.slice(from,core.indexOf('\n}\n',from)+3),ctx);
 }
 const modern=fs.existsSync(path.join(dir,'gm-rules.js'));
 if(modern)vm.runInContext(read('gm-rules.js'),ctx);
 if(fs.existsSync(path.join(dir,'gm-store.js')))vm.runInContext(read('gm-store.js'),ctx);
 const legacy="(sh,id,dc,{npc,mode,pending}={})=>isDn(sh.system)?diceTest(sh,id,dc,npc,mode):sh.system?realmRoll(sh,id,dc,npc):check(sh,id,dc,pending?'':mode,npc?0:undefined)";
 vm.runInContext("(()=>{'use strict';"+src.slice(start,end)+
  "globalThis.game={mod,applyHostEffects,encodeCampaign,decodeCampaign,rewindHost,rewindScene,importData,validateBackup,backupMapKeys,continuity,memoryContext,systemCheck,effectiveAC,restoreLoadout,realmSheet,diceSheet,isDn,validateStar,combatLoss,continueStory,campaignDraft,gear,profile,tickCover,validateProfile,sceneRequest,PACK,systems,S,ui,sceneView,resolveAction,planAction,journalEvents,recentSpeakers,cur,save,launchCampaign,preset,newSheet,guard,canRoll,doRoll,undoAction,medpacIntent,hostedRequest,hostRequestRoll,"+(src.includes("function visibleFacts(")?"eras,periods,origins,classesFor,classOf,heroSheet,vPlay,visibleFacts,startHostedGame,":"")+(src.includes("function downfall(")?"onClick,previously,startAction,runExam,carryHero,contextRows,trimChapters,startSetting,dossierOf,playTurn,loadGMModels,downfall,worldPanel,":"")+"rollCheck:"+(modern?'rollCheck':legacy)+"}})()",ctx);
 return {...ctx.game,hide:ids=>ctx.state.hiddenModels=ids,faces,events,offline:()=>rulesOffline=true,provider:fn=>provider=fn,live:fn=>live=fn,window:ctx.window};
}
function example(g,key){
 if(!key)return g.newSheet('Scout','smuggler',g.preset('smuggler'));
 const r=g.systems[key],map=(rows,n)=>Object.fromEntries(rows.map(k=>[k,n]));
 return {system:key,attrs:map(r.names,2),scores:map(r.names,14),skills:map(r.skills.map(s=>s.id),1),bab:2,meters:{pressure:3},inv:[]};
}
function compare(oldDir){
 const old=boot(oldDir),now=boot();let n=0;
 for(const key of ['',...Object.keys(now.systems)]){
  const sheet=example(now,key);
  const skills=(now.systems[key]||now.PACK).skills.map(s=>s.id);
  if(!key)skills.push('save_reflex','fortitude','will');
  for(const id of skills)for(const dc of Object.keys(now.PACK.dc))
   for(const mode of ['','adv','dis'])for(const npc of [null,'Observer'])for(const face of [1,4,20]){
    const results=[old,now].map(g=>{
     const sides=g.systems[key]?.die||20;
     g.faces.splice(0,10,Math.min(face,sides),3);
     return JSON.stringify(g.rollCheck(sheet,id,dc,{npc,mode}));
    });
    assert.equal(...results);n++;
   }
 }
 console.log(n,'comparisons matched');
}
// Old Republic periods: species and class names follow the dossiers. NPC goals stay in Cheats.
// Clock, deadlines, seeds, hidden rolls and falls, through real turns with a scripted narrator.
async function clockTest(){
 const g=boot(),sheet=g.newSheet('Ona','smuggler',g.preset('smuggler'));
 const c=g.launchCampaign({world:'starwars',era:[g.eras[0][0]],profile:{period:"Revan's Empire",provider:'ollama',role:'player'},start:{world:{name:'Taris'}}},sheet);
 const time=(minute,extra={})=>({minute,shift:0,world:'Taris',done:[],deadlines:[],label:'Day 1 · '+minute,...extra});
 const sent=[];let next={};
 g.ui.models=['local'];g.ui.view='play';
 g.provider(async(path,opt)=>{const b=JSON.parse(opt.body);if(b.op!=='turn')throw Error('No '+b.op);sent.push(b);return {narration:'Scene '+sent.length+'.',choices:[],dialogue:[],world:{},...next}});
 const turn=async(action,reply)=>{next=reply;await g.playTurn(c,action);return sent.at(-1).context};
 let x=await turn('',{time:time(1080),seed:'A cracked datapad'});
 assert.equal(x.dossier,'starwars-revans-empire');assert.equal(x.start.world.name,'Taris');
 assert.equal(c.worldState.time.minute,1080);assert(!('time' in c.scene[0])||c.scene[0].time===undefined);
 assert.equal(c.worldState.seeds.length,1);assert.equal(c.scene[0].seed,undefined);
 assert(g.sceneView(c).includes('Day 1 · 1080'));

 c.worldState.clock=6;
 x=await turn('I ask around.',{time:time(1090,{deadlines:[{text:'The shuttle leaves',at:1500}]}),threatSpent:true,event:{name:'A fleet defects',result:'happened'}});
 assert.equal(x.time.minute,1080);assert.equal(x.threatFull,true);assert(!x.worldState.time&&!x.worldState.seeds);
 assert.equal(c.worldState.clock,0);
 assert(c.journal.some(e=>e.kind==='event'&&e.text.includes('A fleet defects')));
 const panel=g.worldPanel(c);assert(panel.includes('The shuttle leaves')&&panel.includes('Day 2 · 01:00'));
 assert.equal(boot().S.campaigns.find(v=>v.id===c.id).worldState.time.minute,1090);
 assert.equal(g.decodeCampaign(g.encodeCampaign(c)).campaigns[0].worldState.time.minute,1090);
 g.rewindScene(c);
 assert.equal(c.worldState.time.minute,1080);assert.equal(c.worldState.clock,6);
 assert(!c.journal.some(e=>e.text.includes('A fleet defects')));
 await turn('I ask around.',{time:time(1090),threatSpent:true});g.undoAction(c);
 assert.equal(c.worldState.time.minute,1080);assert.equal(c.worldState.clock,6);

 // A hidden roll: the journal and the page never say how it went.
 g.faces.push(1);x=await turn('Is he lying to me?',{time:time(1100)});
 assert.deepEqual({...x.secret},{about:'lie',noticed:false});
 const row=c.journal.find(e=>e.text.includes('Secret check'));assert(row&&!row.degree&&!/\d/.test(row.text));
 assert(!c.secret);
 g.faces.push(20);x=await turn('Je cherche des pièges autour de la porte.',{time:time(1110)});
 assert.deepEqual({...x.secret},{about:'trap',noticed:true});

 // Asking for a check of that kind never opens a visible roll. Setting an ambush does.
 const act=async text=>{g.campaignDraft(c).action=text;await g.onClick({target:{closest:()=>({dataset:{act:'play'}})}})};
 next={time:time(1115)};g.faces.push(20);await act('I search the corridor for traps.');assert(!c.intent);assert.equal(sent.at(-1).context.secret.about,'trap');
 await act('I attack from an ambush.');assert(c.intent);delete c.intent;
 for(let i=0;i<8;i++)x=await turn('I walk on '+i,{time:time(1200+i)});
 const calls=sent.map(b=>b.context.callback).filter(Boolean);
 assert.deepEqual(calls,['A cracked datapad']);assert.equal(c.worldState.seeds.length,0);

 // Down to 0: a new situation instead of a dead end, and undo gives everything back.
 c.sheet.hp=0;const credits=c.sheet.credits;assert(g.sceneView(c).includes('What happens next'));
 g.faces.push(3);next={time:time(1700)};await g.downfall(c);
 assert(c.sheet.hp>0);assert(sent.at(-1).context.downfall.length>10);assert(c.sheet.credits<credits);assert(!c.downfall);
 g.undoAction(c);assert.equal(c.sheet.hp,0);assert.equal(c.sheet.credits,credits);

 // Previously, only after a real break.
 assert.equal(g.previously(c),'');
 c.scene.at(-1).t-=4*3600e3;assert(g.previously(c).startsWith('Previously'));
 // The time cheat.
 g.provider(async(path,opt)=>{const b=JSON.parse(opt.body);assert.equal(b.op,'time');return {time:time(1207+1440*b.days)}});
 const html=(g.ui.panel='cheats',g.vPlay());assert(html.includes('data-act="time-skip"'));
 await g.onClick({target:{closest:()=>({dataset:{act:'time-skip',n:'7'}})}});
 assert.equal(c.worldState.time.minute,1207+1440*7);g.undoAction(c);assert.equal(c.worldState.time.minute,1207);

 // Letting time pass is a normal turn, offered between two scenes and never in a fight.
 assert(g.sceneView(c).includes('Let time pass'));
 c.enemies=[{name:'Guard',hp:8,defense:13}];assert(!g.sceneView(c).includes('Let time pass'));delete c.enemies;
 g.provider(async(path,opt)=>{sent.push(JSON.parse(opt.body));return {narration:'Morning.',choices:[],dialogue:[],world:{},time:time(1300)}});
 await g.onClick({target:{closest:()=>({dataset:{act:'pass-time',n:'1'}})}});
 assert.equal(sent.at(-1).context.action,'Let time pass until morning.');
 // The count of quiet turns goes with the save, apart from the world the narrator reads.
 g.provider(async(path,opt)=>{sent.push(JSON.parse(opt.body));return {narration:'Quiet '+sent.length+'.',choices:[],dialogue:[],world:{},time:time(1310),calm:2}});
 await g.playTurn(c,'I sit.');await g.playTurn(c,'I listen.');
 assert.equal(sent.at(-1).context.calm,2);assert.equal(sent.at(-1).context.worldState.calm,undefined);

 // Any other game sends none of this.
 const other=g.launchCampaign({world:'starwars',profile:{role:'player'}},g.newSheet('Bo','smuggler',g.preset('smuggler')));
 g.provider(async(path,opt)=>{sent.push(JSON.parse(opt.body));return {narration:'Rain.',choices:[],dialogue:[],world:{}}});
 await g.playTurn(other,'Is he lying to me?');
 for(const key of ['dossier','time','start','secret','callback'])assert.equal(sent.at(-1).context[key],undefined,key);
}
// Who is attacked, when a fight is over, and what a blow at a door is not.
async function foeTest(){
 const g=boot(),c=g.launchCampaign({world:'starwars',profile:{role:'player'}},g.newSheet('Minsc','smuggler',g.preset('smuggler')));
 g.ui.models=['local'];g.ui.view='play';
 let next={};const sent=[];
 g.provider(async(path,opt)=>{sent.push(JSON.parse(opt.body).context);return {narration:'Rain.',choices:[],dialogue:[],world:{},...next}});
 const plan=text=>{delete c.intent;const made=g.planAction(c,text),p=c.intent;delete c.intent;return made?p:null};
 for(const text of ['Punch the thruster sequence to blast straight through the closing hangar doors.','Punch it!','I shoot the lock.','Je frappe la porte.','I fire the engines.'])assert.equal(plan(text),null,text);
 assert.equal(plan('I shoot at the enemy.').enemies[0].name,'Opponent 1');
 assert.equal(plan('I punch the guard near the door.').enemies[0].name,'Guard');
 assert.deepEqual([...plan('I leap across the gap.').enemies],[]);
 c.worldState={...(c.worldState||{}),npcs:[{name:'Quill',attitude:'wary'},{name:'Brask Edda',attitude:'hostile'}]};
 next={narration:'Brask levels his slugthrower.'};await g.playTurn(c,'I look at him.');
 let p=plan('Fire a second, lower shot to force the enforcer back out through the splintered door frame.');
 assert.equal(p.skill,'blasters');assert(p.attack);assert.equal(p.enemies[0].name,'Brask Edda');
 assert.equal(plan('I shoot Quill.').enemies[0].name,'Quill');
 assert.equal(plan('I leap aside to dodge.').enemies[0].name,'Brask Edda');
 p=plan('Draw your blaster pistol and fire a warning shot past the enforcer\'s head.');
 assert.equal(p.skill,'blasters');assert.equal(p.attack,false);assert.equal(p.enemies.length,0);
 // He stays while the story shows him, and goes when it leaves him behind.
 const foe=()=>[{name:'Brask Edda',hp:8,defense:13}];
 c.enemies=foe();next={narration:'Brask follows you.',world:{location:'Alley'}};await g.playTurn(c,'I run.');assert.equal(c.enemies.length,1);
 next={narration:'The lift drops into the dark.',world:{location:'Lower levels'}};await g.playTurn(c,'I ride the lift.');assert.equal(c.enemies,undefined);
 g.rewindScene(c);assert.equal(c.enemies[0].name,'Brask Edda');
 next={narration:'Your blow misses.'};for(let i=0;i<3;i++)await g.playTurn(c,'I punch him.');assert.equal(c.enemies.length,1);
 next={narration:'Silence.'};await g.playTurn(c,'I listen.');assert.equal(c.enemies.length,1);
 await g.playTurn(c,'I listen again.');assert.equal(c.enemies,undefined);
 assert(sent.every(x=>(x.enemies||[]).every(e=>!('away' in e))));
 c.worldState.time={minute:1080,world:'Taris'};c.enemies=foe();next={narration:'Brask is far away.',time:{minute:1700,world:'Coruscant'}};
 await g.playTurn(c,'I fly to Coruscant.');assert.equal(c.enemies,undefined);next={narration:'Silence.'};
 c.enemies=[{name:'Guard',hp:0,defense:13}];await g.playTurn(c,'I breathe.');assert.equal(c.enemies,undefined);
}
// Hidden story, chapters, Claude with its price and its local rescue, the exam, and a hero who changes period.
async function storyTest(){
 const g=boot(),play=(period,provider)=>{
  const c=g.launchCampaign({world:'starwars',era:[g.eras[0][0]],profile:{period,provider,role:'player'},start:{world:{name:'Taris'}}},g.newSheet('Ona','smuggler',g.preset('smuggler')));
  g.ui.view='play';return c;
 };
 const plot=btoa(JSON.stringify({truth:'The quartermaster sells routes.',antagonist:{name:'Sel',wants:'Out'},clues:['A ledger'],falseLead:'The guard'}));
 const clock={minute:1080,shift:0,world:'Taris',done:[],deadlines:[],label:'Day 1 · 18:00 · Taris'};
 const sent=[];let event;
 const scene=()=>({narration:'Scene '+sent.length+'. It rains.',choices:[],dialogue:[],world:{},time:clock,...(event?{event}:{})});
 g.provider(async(path,opt)=>{
  const b=JSON.parse(opt.body);sent.push(b);
  if(b.op==='models')return {models:[b.provider==='ollama'?'local':'cloud'],playersVersion:2};
  if(b.op==='plot')return {plot};
  if(b.op==='chapter')return {summary:'They crossed the lower city.'};
  return scene();
 });
 // The hidden story is written once, before the first scene, and only shows in a closed Cheats drawer.
 let c=play("Revan's Empire",'ollama');g.ui.models=['local'];
 await g.playTurn(c,'');
 assert.deepEqual(sent.map(b=>b.op),['plot','turn']);assert.equal(sent[0].hero.class,'Smuggler');assert.equal(sent[1].context.plot,plot);
 assert.equal(c.plot,plot);
 g.ui.panel='character';assert(!g.vPlay().includes('quartermaster'));
 g.ui.panel='cheats';assert(/<details[^>]*><summary>Hidden story \(spoilers\)<\/summary>.*quartermaster/s.test(g.vPlay()));
 // A chapter closes after 20 scenes or a major event. Local play keeps code-made summaries.
 for(let i=0;i<19;i++)await g.playTurn(c,'Step '+i);
 assert.equal(c.chapters.length,1);assert.equal(c.chapters[0].to,20);assert(c.chapters[0].text.length>10);
 assert(!sent.some(b=>b.op==='chapter'));
 await g.playTurn(c,'On');assert.equal(sent.at(-1).context.chapters.length,1);assert(!sent.at(-1).context.story);
 g.rewindScene(c);assert.equal(c.chapters.length,1);g.rewindScene(c);assert.equal(c.chapters.length,0);

 // Through a cloud model the current chapter is sent whole, within its limit.
 c=play("Revan's Empire",'gemini');c.model='cloud';g.ui.models=['cloud'];g.ui.modelProvider='gemini';
 for(let i=0;i<6;i++)await g.playTurn(c,i?'Step '+i:'');
 assert.equal(sent.at(-1).context.story.length,5);
 event={name:'A fleet defects',result:'happened'};await g.playTurn(c,'Look');event=null;
 assert.equal(sent.at(-1).op,'chapter');assert.equal(c.chapters[0].text,'They crossed the lower city.');
 await g.playTurn(c,'Then');assert.deepEqual([...sent.at(-1).context.chapters],['They crossed the lower city.']);assert.equal(sent.at(-1).context.story,undefined);
 for(const t of c.scene)t.narration='x'.repeat(5000);
 await g.playTurn(c,'More');assert(JSON.stringify(sent.at(-1).context).length<24000);

 // Claude: live draft, price per scene and in total, and the local narrator when it fails.
 c=play("Revan's Empire",'claude');c.model='claude-opus-5-6';g.ui.models=['claude-opus-5-6'];g.ui.modelProvider='claude';c.plotTried=true;
 const reply=(...rows)=>new Response(rows.map(x=>'data: '+JSON.stringify(x)+'\n\n').join(''),{status:200});
 g.live(async(path,opt)=>{assert.equal(path,'/api/game-master/stream');sent.push(JSON.parse(opt.body));return reply({type:'draft',text:'Rain'},{type:'result',result:{...scene(),cost:.012}})});
 await g.playTurn(c,'');await g.playTurn(c,'Look');
 assert.equal(c.scene.length,2);assert.equal(c.scene[1].cost,undefined);
 const page=g.sceneView(c);assert(page.includes('Last scene $0.012')&&page.includes('Campaign $0.024'),page.slice(0,900));
 g.live(async()=>reply({type:'error',status:502,error:{code:'gm_cloud',message:'Claude returned HTTP 529.'}}));
 await g.playTurn(c,'Again');assert.equal(c.scene.length,3);assert.equal(sent.at(-1).provider,'ollama');assert(g.ui.msg.t.includes('local narrator'));
 g.live(async()=>reply({type:'error',status:400,error:{code:'gm_context',message:'Too large.'}}));
 await g.playTurn(c,'Again');assert.equal(c.scene.length,3);assert(g.ui.msg.bad);

 // Haiku is the Claude default, and the only Claude model that Auto may pick.
 const listing=hidden=>{g.hide(hidden);g.provider(async(path,opt)=>({playersVersion:2,models:{claude:['claude-opus-5-6','claude-sonnet-5-6','claude-haiku-5-5'],gemini:['cloud'],ollama:['local']}[JSON.parse(opt.body).provider]}))};
 c=play("Revan's Empire",'claude');delete c.model;listing([]);await g.loadGMModels();
 assert.deepEqual([...g.ui.models],['claude-haiku-5-5','claude-opus-5-6','claude-sonnet-5-6']);assert.equal(c.model,'claude-haiku-5-5');
 c.model='claude-opus-5-6';await g.loadGMModels();assert.equal(c.model,'claude-opus-5-6');
 c=play("Revan's Empire",'auto');await g.loadGMModels();assert.equal(g.ui.modelError,'');assert.deepEqual([...g.ui.models],['claude::claude-haiku-5-5','gemini::cloud','ollama::local']);
 listing(['claude-haiku-5-5']);await g.loadGMModels();assert.deepEqual([...g.ui.models],['gemini::cloud','ollama::local']);
 // In Auto, a Claude failure moves on to the next narrator of the list.
 listing([]);await g.loadGMModels();c.plotTried=true;sent.length=0;
 g.live(async()=>reply({type:'error',status:502,error:{code:'gm_cloud',message:'Claude returned HTTP 529.'}}));
 g.provider(async(path,opt)=>{sent.push(JSON.parse(opt.body));return scene()});
 await g.playTurn(c,'');assert.equal(sent.at(-1).provider,'gemini');assert.equal(c.lastNarrator,'gemini::cloud');

 // The exam: one question at a time, results kept, stopped on demand.
 let asked=0;
 g.provider(async(path,opt)=>{const b=JSON.parse(opt.body);assert.equal(b.op,'exam');asked++;return {question:'Q'+b.n,answer:'A',expected:'E',verdict:['right','partial','wrong'][b.n%3],reason:'',total:20,next:b.n<20?b.n+1:null}});
 g.ui.exam={dossier:'starwars-revans-empire',provider:'ollama',model:'local',withPeriod:true,rows:[]};await g.runExam();
 assert.equal(asked,20);const mark=g.S.exams.at(-1);
 assert.equal(mark.right+mark.partial+mark.wrong,20);assert.equal(mark.rows,undefined);
 g.provider(async()=>{throw Error('offline')});g.ui.exam.rows=[];await g.runExam();assert.equal(g.S.exams.length,1);assert(g.ui.msg.bad);

 // The finished hero moves on one year later, with the same sheet and a new start.
 c=play('Mandalorian Wars','ollama');assert(!g.vPlay().includes('data-act="carry-hero"'));
 c.worldState.time={...clock,done:[{id:'malachor',result:'happened'}]};c.sheet.credits=777;c.sheet.hp=1;c.chapters=[{from:0,to:0,text:'Ona held the line at Dxun.'}];
 g.ui.panel=null;assert(g.vPlay().includes('data-act="carry-hero"'));
 g.provider(async(path,opt)=>{sent.push(JSON.parse(opt.body));return {start:{world:{name:'Telos',opening:'A dock',from:'home'},class:{id:'a',text:'t'},species:null,memory:null,story:{id:'s',name:'n',seed:'x'},names:[]}}});
 await g.carryHero(c);
 assert.equal(sent.at(-1).dossier,'starwars-revans-empire');assert(sent.at(-1).hero.bio.includes('Ona held the line at Dxun.'));
 assert.equal(g.ui.view,'start');g.startAction('start-play');
 const next=g.cur();assert.notEqual(next.id,c.id);assert.equal(next.setup.dossier,'starwars-revans-empire');
 assert.equal(next.sheet.credits,777);assert.equal(next.sheet.hp,next.sheet.hpMax);assert.equal(c.sheet.hp,1);

 // Starting situations of a custom setting: one is drawn for each new game.
 const mine={...g.S.settings?.[0],name:'Mine',period:'',description:'A place',stakes:'',opening:'Rain.',rules:'',origins:'Human',money:'Funds',lines:'',veils:'',system:'free20',level:'moderate',cost:'1',tone:'epic',duration:'campaign',roles:[{name:'Scout',description:'',focus:'Mind',skill:'investigation',gear:''}],contexts:'A letter arrives.\nA door is open.'};
 g.startSetting(mine);assert(/^Rain\. (A letter arrives|A door is open)\.$/.test(g.ui.hero.setting.opening),g.ui.hero.setting.opening);
}
function periodTest(){
 const g=boot(),folder=path.join(__dirname,'..','backend','dossiers');
 const names={'Mandalorian Wars':'Information Broker',"Revan's Empire":'Double Agent','Galactic Cold War':'Imperial Agent'};
 const hero=(name,extra={})=>({world:'starwars',name:'Ona',arch:'agent',species:'Human',gender:'Female',era:g.eras[g.periods.find(p=>p.name===name).era||0],answers:{period:name,provider:'ollama'},...extra});
 for(const [name,title] of Object.entries(names)){
  const p=g.periods.find(p=>p.name===name),d=JSON.parse(fs.readFileSync(path.join(folder,p.dossier+'.json'),'utf8'));
  assert.equal(d.period,name);
  const f=hero(name),classes=[...g.classesFor(f)].map(a=>a.name),species=[...g.origins(f)];
  const told=[...new Set(d.contexts.texts.filter(t=>t.category==='species').map(t=>t.for))];
  assert.deepEqual([...species].sort(),told.sort());
  assert.deepEqual(classes.filter(x=>Object.values(names).includes(x)),[title]);
  const sheet=g.heroSheet(f);
  assert.equal(g.classOf(sheet).name,title);
  assert.equal(g.classOf(g.heroSheet(hero(name,{arch:'jedi'}))).name,'Jedi');
  const c=g.launchCampaign({world:'starwars',era:[f.era[0]],profile:{...f.answers}},sheet);
  assert.equal(c.setup.dossier,p.dossier);
  assert.equal(g.classOf(boot().S.campaigns.find(x=>x.id===c.id).sheet).name,title);
  g.startHostedGame(hero(name));
  const host=g.cur();assert.equal(host.setup.dossier,p.dossier);
  assert.deepEqual([...g.origins(host.hostBuilder)],species);
  assert(g.classesFor(host.hostBuilder).some(a=>a.name===title));
 }
 // In a dossier period the start is drawn: the player is not asked where or how it opens.
 const asked={setting:'Ancient ruins',pace:'Slow burn',company:'Alone'};
 const profileOf=(period,role)=>g.launchCampaign({world:'starwars',era:[hero(period).era[0]],profile:{period,role,...asked}},g.heroSheet(hero(period))).setup.profile;
 for(const name of Object.keys(names)){
  const own=profileOf(name,'player');
  assert.deepEqual([own.setting,own.pace,own.company],[undefined,undefined,'Alone']);
  assert.equal(profileOf(name,'gm').setting,'Ancient ruins');
 }
 assert.deepEqual([profileOf('The Clone Wars','player').setting,profileOf('The Clone Wars','player').pace],['Ancient ruins','Slow burn']);
 const clones=hero('The Clone Wars');
 assert(g.origins(clones).includes('Kaminoan')&&!g.origins(clones).includes('Taung'));
 assert.equal(g.launchCampaign({world:'starwars',era:[clones.era[0]],profile:{period:'The Clone Wars'}},g.heroSheet(clones)).setup.dossier,undefined);
 assert.equal(g.launchCampaign({world:'custom',era:['Mine'],profile:{period:'Mandalorian Wars'}},g.heroSheet(clones)).setup.dossier,undefined);

 const npc={name:'Captain Vell',attitude:'wary',goal:'Sell the convoy route',secret:'Works for both sides',relationship:'Owes you a favor'};
 const c=g.launchCampaign({world:'starwars',profile:{role:'player'}},example(g,''));
 c.worldState.npcs=[npc];c.panels={state:true,log:true};
 for(const panel of ['npcs','character','inventory']){
  g.ui.panel=panel;const html=g.vPlay();
  assert(html.includes('Captain Vell'));assert(!html.includes(npc.goal));assert(!html.includes(npc.secret));
 }
 g.ui.panel='npcs';assert(g.vPlay().includes('Owes you a favor'));
 g.ui.panel='cheats';let html=g.vPlay();
 assert.match(html,/<details[^>]*><summary>NPC goals \(spoilers\)<\/summary>[^]*Sell the convoy route/);
 assert(!/<details[^>]*open[^>]*><summary>NPC goals/.test(html));assert(!html.includes(npc.secret));
 const facts=[{kind:'npc',text:'Captain Vell · Goal: Sell the convoy route'},{kind:'npc',text:'Captain Vell · Goal: Flee'},{kind:'decision',text:'Wait · Goal: hold'}];
 assert.deepEqual([...g.visibleFacts(c,facts)].map(f=>f.text),['Captain Vell · Encountered','Wait · Goal: hold']);
 assert(JSON.stringify(g.memoryContext(c,'')).includes(npc.goal),'the narrator still knows the goal');
 c.setup.profile.role='gm';g.ui.panel='npcs';html=g.vPlay();
 assert(html.includes(npc.goal)&&html.includes(npc.secret),'a human Game Master sees everything');
 assert.equal(g.visibleFacts(c,facts).length,3);
}
async function test(){
 let g=boot();
 const sh=example(g,''),c=g.launchCampaign({world:'starwars'},sh);
 assert(!g.sceneView(c).includes('data-act="choice"'));
 assert(g.sceneView(c).includes('data-gm-draft="action"'));
 c.provider='gemini';assert(g.sceneView(c).includes('data-act="choice"'));
 c.provider='ollama';
 const roll=(face,options={})=>{g.faces.push(face);return g.rollCheck(sh,'stealth','moderate',options)};
 assert.equal(roll(1).degree,'complication');assert.equal(roll(20).degree,'critical');
 assert.equal(roll(12,{npc:'Observer'}).modifier,0);
 g.faces.push(6);assert.equal(roll(15,{mode:'adv'}).dice[0].dropped,true);
 g.faces.push(6);assert.equal(roll(15,{mode:'dis'}).dice[1].dropped,true);
 assert.throws(()=>rollInvalid());
 function rollInvalid(){return g.rollCheck(sh,'invalid','moderate')}
 const guard=g.guard(sh);sh.inv.push({id:'obsolete',qty:1});assert.equal(g.guard(sh),guard);
 for(const key of Object.keys(g.systems)){
  const r=g.systems[key],sheet=example(g,key);
  g.faces.splice(0,10,2,3);
  const p=g.rollCheck(sheet,r.skills[0].id,'moderate');
  assert(Number.isFinite(p.total)&&Number.isFinite(p.dc));
  if(key==='ad2'){g.faces.push(1);assert.equal(g.rollCheck(sheet,'stealth','moderate').low,true)}
  if(key==='nc')assert(!g.canRoll(sheet,'quickhacking'));
  if(key==='br'||key==='me'||key==='free6')assert.equal(p.dice.length,2);
 }
 g.faces.splice(0,10,9);
 await g.doRoll(c,null);
 assert.equal(c.journal.length,1,JSON.stringify([g.ui.msg,g.events]));assert.equal(c.journal[0].kind,'roll');
 blocked=true;
 const state=JSON.stringify(c);
 g.undoAction(c);assert.equal(JSON.stringify(c),state);
 g.faces.push(4);await g.doRoll(c,null);
 assert.equal(JSON.stringify(c),state);assert.equal(g.ui.busy,false);
 assert.equal(g.ui.msg.bad,1);blocked=false;
 const entry=c.journal[0].text;g=boot();assert.equal(g.cur().journal[0].text,entry);
 g.undoAction(g.cur());g=boot();assert.equal(g.cur().journal.length,0);
 const player=g.cur();player.sheet.hp=player.sheet.hpMax-3;player.sheet.inv=[{id:'medpac',qty:1}];
 blocked=true;const original=JSON.stringify(player);
 assert(g.medpacIntent(player,'inject medpac'));assert.equal(JSON.stringify(player),original);
 blocked=false;
 assert(g.medpacIntent(player,'inject medpac'));g=boot();
 assert.equal(g.cur().sheet.hp,g.cur().sheet.hpMax);assert.equal(g.cur().sheet.inv.length,0);
 g.undoAction(g.cur());g=boot();assert.equal(g.cur().sheet.inv[0].qty,1);
 assert.equal(g.cur().sheet.hp,g.cur().sheet.hpMax-3);
 const old=g.cur();old.sheet.inv=[{id:'custom:Medpac',qty:1}];
 assert(g.medpacIntent(old,'inject a medpac'));assert.equal(old.sheet.inv.length,0);
 g.undoAction(old);assert.equal(old.sheet.inv[0].id,'custom:Medpac');
 let act=g.launchCampaign({world:'starwars'},example(g,''));
 act.sheet.hp=act.sheet.hpMax-6;
 act.sheet.inv=[{id:'medpac',qty:2},{id:'combat_armor',qty:1}];
 act.sheet.worn={};act.sheet.credits=150;
 act.worldState={...(act.worldState||{}),npcs:[{name:'Jaxx',role:'merchant',hp:3,hpMax:10}]};
 const hp=act.sheet.hp,def=g.guard(act.sheet);
 const run=text=>assert(g.medpacIntent(act,text),text);
 run('I inject a medpac and take cover behind the barricade.');
 assert.equal(act.sheet.hp,hp+5);assert.equal(g.guard(act.sheet),def+2);
 g=boot();act=g.cur();assert.equal(act.sheet.inv[0].qty,1);
 assert(!g.medpacIntent(act,'inject medpac'));g.undoAction(act);
 assert.equal(act.sheet.hp,hp);assert.equal(act.sheet.inv[0].qty,2);assert.equal(g.guard(act.sheet),def);
 run('Je soigne Jaxx avec un medpac');assert.equal(act.worldState.npcs[0].hp,8);
 g.undoAction(act);assert.equal(act.worldState.npcs[0].hp,3);
 run('I use a medpac and equip a missing item');assert.equal(act.sheet.hp,hp);assert(!act.resolved);
 run('Je donne 500 crédits à Jaxx');assert.equal(act.sheet.credits,150);
 approve=false;run('I buy a medpac from Jaxx');assert.equal(act.sheet.credits,150);
 approve=true;run('I buy a medpac from Jaxx');assert.equal(act.sheet.credits,100);
 assert.equal(act.sheet.inv[0].qty,3);g.undoAction(act);
 run('Je vends un medpac à Jaxx');assert.equal(act.sheet.credits,175);g.undoAction(act);
 run('Je donne 20 crédits à Jaxx');assert.equal(act.worldState.npcs[0].credits,20);g.undoAction(act);
 run('Je m’équipe de mon armure de combat');assert.equal(g.guard(act.sheet),def+2);g.undoAction(act);
 act.enemies=[{name:'Scout A',hp:8,defense:13}];
 g.faces.push(4,16,5);await g.medpacIntent(act,'I inject a medpac and shoot at Scout A');
 assert.equal(act.resolved.success,false);assert.equal(act.sheet.inv[0].qty,1);g.undoAction(act);
 assert.equal(act.sheet.hp,hp);assert.equal(act.sheet.inv[0].qty,2);
 act.hostPlayers=[{sheet:act.sheet},{sheet:{name:'Rin',hp:2,hpMax:10,inv:[],credits:0}}];
 act.hostDraft={action:'heal Rin'};
 assert(g.medpacIntent(act,'heal Rin',true));assert.equal(act.hostPlayers[1].sheet.hp,7);
 g.undoAction(act);assert.equal(act.hostPlayers[1].sheet.hp,2);
 assert.equal(act.hostDraft.action,'heal Rin');
 const battle=g.launchCampaign({world:'starwars'},example(g,''));
 for(const text of ['I refuse to shoot.','I ask him to attack.','Je ne tire pas.','I don’t shoot.']){
   assert.equal(g.planAction(battle,text),false);assert(!battle.intent);
 }
 battle.sheet.hp=14;
 g.ui.view='home';
 assert(g.planAction(battle,'I shoot at the enemy.'));
 g.faces.push(4,16,5);
 await g.resolveAction(battle);
 assert.equal(battle.sheet.hp,9);
 assert.equal(battle.resolved.outcomes[0].hit,false);
 assert.equal(battle.resolved.outcomes[0].damage,0);
 assert.equal(battle.resolved.outcomes[1].damage,5);
 assert.equal(g.journalEvents(battle).map(x=>x.kind).join(','),'decision,roll,roll,damage');
 g=boot();
 assert.equal(g.journalEvents(g.cur()).map(x=>x.kind).join(','),'decision,roll,roll,damage');
 g.undoAction(g.cur());assert.equal(g.cur().sheet.hp,14);
 assert.equal(g.journalEvents(g.cur()).length,0);
 const cast=g.recentSpeakers([{narration:'Jaxx, a gruff merchant, waits.',dialogue:[{npc:'Jaxx',line:'Silas sent this.'}]},{narration:'Jaxx nods.',dialogue:[{npc:'Jaxx',line:'Fifty thousand.'}]}]);
 assert.equal(cast.length,1);assert.match(cast[0].intro,/merchant/);
 const host=g.launchCampaign({world:'starwars',profile:{role:'gm'}},example(g,''));
 host.hostPlayers=[{name:'Scout'},{name:'Alix',sheet:{...example(g,''),name:'Alix'}}];
 g.ui.hostRollPlayer=1;
 host.hostDraft={action:'you must roll dice check for combat'};
 await g.hostedRequest(host,'player_decision');
 assert.equal(host.hostDraft.reason,'combat');assert.equal(host.journal.length,0);
 host.hostDraft.reason='Cross the bridge';
 g.faces.push(7);await g.hostRequestRoll(host);
 assert.equal(host.journal[0].actor,'Alix');assert.match(host.journal[0].text,/vs 12 · Cross the bridge/);
 host.hostDraft={reason:'Noise',checkType:'custom',formula:'2d6+3'};
 g.faces.push(2,5);await g.hostRequestRoll(host);
 assert.equal(host.hostCheck.result,'2 + 5+3 = 10');
 blocked=true;const snapshot=JSON.stringify(host);
 g.faces.push(3,3);await g.hostRequestRoll(host);assert.equal(JSON.stringify(host),snapshot);
 blocked=false;
 host.hostDraft.formula='0d6';await g.hostRequestRoll(host);assert.equal(host.journal.length,2);
 g=boot();assert.equal(g.cur().journal.length,2);assert.equal(g.cur().hostCheck.reason,'Noise');
 const request={op:'player_decision',provider:'gemini',model:'models/demo',context:{count:1,narration:'SECRET'}};
 g.provider(async(path,opt)=>{
   assert.equal(path,'/api/game-master');assert(JSON.parse(opt.body).technical);
   return {decisions:[{action:'SECRET'}],gmTrace:[{stage:'generation',status:'ok',ms:14,output:123}]};
 });
 const reply=await g.sceneRequest(request,true);
 assert(!reply.gmTrace);assert.equal(reply.decisions.length,1);
 g.provider(async()=>{throw Object.assign(Error('SECRET'),{status:502,code:'gm_cloud'})});
 await assert.rejects(g.sceneRequest(request));
 const logs=g.events.map(e=>e[0]).join(' ');
 for(const label of ['Player decision','Open WebUI','Fallback','Generation','out 123','HTTP 502'])assert(logs.includes(label));
 assert(!logs.includes('SECRET'));assert(g.events.every(e=>e[2]===true));
 for(const key of ['',...Object.keys(g.systems)]){
  const actor=example(g,key),p=g.profile(actor);
  if(!key)assert.throws(()=>g.validateStar({...g.PACK,archetypes:[{id:'empty'}]}));
  for(const arch of g.systems[key]?.classes||[]){
   const hero=(g.isDn(key)?g.diceSheet:g.realmSheet)({arch,system:key,name:'Sam',species:'Human'});
   assert(Number.isFinite(hero.hp)&&hero.hp>0,arch);
   assert(hero.inv.every(i=>g.gear(hero,i.id).kind!=='story'),arch);
   if(g.isDn(key)){
    assert(Number.isFinite(hero.ac),arch);
    delete hero.baseProtection;delete hero.worn;g.restoreLoadout(hero);
    assert.equal(g.effectiveAC(hero),hero.ac);
    if(hero.worn.armor){delete hero.worn.armor;assert(key==='ad2'?g.effectiveAC(hero)>hero.ac:g.effectiveAC(hero)<hero.ac)}
   }
  }
  assert.throws(()=>g.validateProfile({...p,die:0}));
  assert.throws(()=>g.validateProfile({...p,hpAttr:'Missing'}));
  assert.throws(()=>g.validateProfile({...p,catalog:[]}));
  assert.equal(g.gear(actor,'obsolete').kind,'story');
  assert(g.gear(actor,p.supply).cost>0);
  for(const skill of p.skills){
   g.faces.splice(0,20,2,2);
   const v=g.rollCheck(actor,skill.id,'moderate');
   assert(Number.isFinite(v.total)&&Number.isFinite(v.dc),key+skill.id);
   assert.equal(v.dice[0].sides,p.die);
  }
  g.faces.length=0;
  if(key==='dd35'||key==='dd5'){
   g.faces.push(20,1);const v=g.rollCheck(actor,'melee','moderate');
   assert.equal(v.critical,key==='dd5');g.faces.length=0;
   g.faces.push(20);assert(!g.rollCheck(actor,'stealth','hard').critical);
  }
  Object.assign(actor,{hp:2,hpMax:12,name:'Test',inv:[{id:p.supply,qty:1}],credits:100});
  const play=g.launchCampaign({world:'starwars'},actor);
  assert(g.medpacIntent(play,'heal myself and take cover'));
  assert.equal(play.sheet.hp,2+p.heal,key);assert.equal(play.sheet.inv.length,0);
  assert.equal(play.sheet.coverLeft,p.duration);
  for(let i=0;i<p.duration;i++)g.tickCover(play.sheet);
  assert(!play.sheet.cover);g.undoAction(play);assert.equal(play.sheet.hp,2);
 }
 const ext=g.launchCampaign({world:'starwars'},example(g,''));
 g.ui.models=['local'];ext.model='local';let calls=0;
 g.campaignDraft(ext).action='my unsent text';
 assert(g.sceneView(ext).includes('data-act="continue-story"'));
 const originalSheet=JSON.stringify(ext.sheet);
 g.provider(async(path,opt)=>{
  calls++;const ctx=JSON.parse(opt.body).context;
  assert(ctx.continuing);assert(!JSON.stringify(ctx).includes('my unsent text'));
  return {narration:'A stranger steps from the mist.',choices:[],world:{location:'Port'}};
 });
 await Promise.all([g.continueStory(ext),g.continueStory(ext)]);
 assert.equal(calls,1,g.ui.msg?.t);assert.equal(ext.scene.length,2,g.ui.msg?.t);
 assert.equal(ext.scene[1].action,'');assert.equal(g.campaignDraft(ext).action,'my unsent text');
 assert.equal(JSON.stringify(ext.sheet),originalSheet);
 ext.pendingCheck={};await g.continueStory(ext);assert.equal(calls,1);delete ext.pendingCheck;
 g=boot();assert.equal(g.cur().worldState.location,'Port');g.undoAction(g.cur());
 assert.equal(g.cur().scene.length,1);assert.equal(g.cur().worldState.location,'');
 g.ui.models=['local'];g.provider(async()=>({narration:'A new storm.',choices:[]}));
 blocked=true;await g.continueStory(g.cur());blocked=false;assert.equal(g.cur().scene.length,1);
 const offline=boot();offline.offline();
 await assert.rejects(()=>offline.systemCheck(sh,'stealth','moderate'),/Rules service unavailable/);
 g.faces.push(10);
 const check=await g.systemCheck(sh,'stealth','moderate');
 assert(Number.isInteger(check.total));assert(g.events.some(e=>e[0].includes('Python')));
 const mem=g.launchCampaign({world:'starwars'},example(g,''));
 mem.scene=[{t:1,action:'I promise Jaxx a ride.',narration:'Jaxx nods.',record:{objective:'Find a ship',npcs:[{name:'Jaxx',attitude:'friendly',role:'merchant'}]}}];
 mem.reminders=[{id:'a',text:'Ship returns',due:3,anchor:1}];
 assert(!JSON.stringify(g.memoryContext(mem,'Jaxx')).includes('Ship returns'));
 mem.scene.push({t:2,action:'Je dois rembourser Jaxx.',narration:'Jaxx waits.'});
 assert.equal(g.continuity(mem).tracked.length,3);
 assert.equal(g.continuity(mem).npcs[0].visits.length,2);
 assert(JSON.stringify(g.memoryContext(mem,'Jaxx')).includes('Ship returns'));
 g.save();g=boot();assert.equal(g.continuity(g.cur()).npcs[0].attitude,'friendly');
 g.cur().scene.pop();assert(!JSON.stringify(g.memoryContext(g.cur())).includes('Ship returns'));
 assert.equal(g.continuity(g.cur()).tracked.length,2);
 assert.equal(g.continuity({scene:[]}).tracked.length,0);
 const debt=g.launchCampaign({world:'starwars'},example(g,''));
 debt.sheet.credits=150;debt.worldState.npcs=[{name:'Jaxx',role:'merchant'}];
 debt.scene=[{t:101,action:'I promise Jaxx 100 credits tomorrow.',narration:'Jaxx nods.'}];
 assert.equal(g.continuity(debt).tracked[0].payment.amount,100);
 assert(g.medpacIntent(debt,'I pay Jaxx 40 credits'));assert.equal(debt.sheet.credits,110);
 assert.equal(Object.values(debt.paidCommitments)[0],40);delete debt.resolved;
 assert(g.medpacIntent(debt,'I pay 60 credits to Jaxx'));assert.equal(debt.sheet.credits,50);
 assert.equal(Object.values(debt.paidCommitments)[0],100);delete debt.resolved;
 assert(g.medpacIntent(debt,'I pay Jaxx 100 credits'));assert.equal(debt.sheet.credits,50);
 assert(g.events.some(e=>e[0].includes('Memory · Jaxx · Paid')&&e[2]===true));
 g.save();g=boot();g.undoAction(g.cur());assert.equal(g.cur().sheet.credits,110);assert.equal(Object.values(g.cur().paidCommitments)[0],40);
 // GM 15.1: failed imports must not report success or leave phantom campaigns.
 {
 const original=JSON.stringify(g.S), imported=JSON.parse(original);imported.campaigns[0].id='import-test';
 blocked=true;await g.importData({text:async()=>JSON.stringify(imported)});blocked=false;
 assert.equal(JSON.stringify(g.S),original);assert.equal(g.ui.msg.bad,1);
 await g.importData({text:async()=>JSON.stringify(imported)});assert(g.S.campaigns.some(c=>c.id==='import-test'));
 assert.throws(()=>g.validateBackup({v:1,campaigns:[{id:'bad',sheet:{attrs:{}},journal:[]}]}));
 const h=g.cur();h.hostPlayers=[{name:'Jaxx'}];h.hostTurns=[{t:123,decisionId:'d1',narration:'Test',choices:[],decisions:[{action:'Wait'}]}];h.journal=[{t:123,decisionId:'d1',kind:'decision',text:'Jaxx: Wait'},{t:122,kind:'note',text:'Keep'}];g.save();
 blocked=true;g.rewindHost(h);blocked=false;assert.equal(h.hostTurns.length,1);assert.equal(h.journal.length,2);
 g.rewindHost(h);assert.equal(h.hostTurns.length,0);assert.equal(h.journal.length,1);assert.equal(h.journal[0].text,'Keep');
 }
 {
 const party=g.launchCampaign({world:'starwars',profile:{role:'gm'}},example(g,''));
 const second={...example(g,''),name:'Alix'};
 party.sheet.hp=party.sheet.hpMax-4;second.hp=second.hpMax-4;
 party.sheet.inv=[{id:'medpac',qty:1}];second.inv=[{id:'medpac',qty:1}];
 party.hostPlayers=[{name:party.sheet.name,sheet:party.sheet},{name:'Alix',sheet:second}];
 party.hostDraft={action:'inject medpac'};
 const hp=party.sheet.hp,hp2=second.hp;
 g.ui.hostEffectTarget=-1;assert(await g.applyHostEffects(party));
 assert.equal(party.sheet.hp,hp+4);assert.equal(party.hostPlayers[1].sheet.hp,hp2+4);
 g.undoAction(party);assert.equal(party.sheet.hp,hp);assert.equal(party.hostPlayers[1].sheet.hp,hp2);
 party.hostDraft={action:'inject medpac'};g.ui.hostEffectTarget=1;
 assert(await g.applyHostEffects(party));assert.equal(party.sheet.hp,hp);assert.equal(party.hostPlayers[1].sheet.hp,hp2+4);
 g.undoAction(party);
 const data=g.decodeCampaign(g.encodeCampaign(party));assert.equal(data.campaigns[0].id,party.id);
 await g.importData({name:'test.md',text:async()=> '# Test\n<!-- vi-studio-gm-state-v1:'+g.encodeCampaign(party)+' -->'});
 assert(g.S.campaigns.some(c=>c.id!==party.id&&c.name.endsWith('(imported)')));
 }
 {
 const c=g.launchCampaign({world:'starwars',profile:{role:'gm'}},example(g,''));
 const second={...example(g,''),name:'Alix',inv:[{id:'custom:apple',qty:2}]};
 c.sheet.inv=[{id:'custom:apple',qty:1}];
 c.hostPlayers=[{name:c.sheet.name,sheet:c.sheet},{name:'Alix',sheet:second}];
 c.hostDraft={action:'eat an apple'};g.ui.hostEffectTarget=1;
 assert(await g.applyHostEffects(c));assert.equal(c.hostPlayers[1].sheet.inv[0].qty,1);assert.equal(c.sheet.inv[0].qty,1);
 g.undoAction(c);assert.equal(c.hostPlayers[1].sheet.inv[0].qty,2);
 c.hostDraft={action:'mange une pomme'};g.ui.hostEffectTarget=-1;
 c.sheet.inv=[{id:'custom:pomme',qty:1}];c.hostPlayers[1].sheet.inv=[];
 const before=JSON.stringify(c.sheet.inv);await g.applyHostEffects(c);assert.equal(JSON.stringify(c.sheet.inv),before);assert.equal(g.ui.msg.bad,1);
 }
 for(const key of Object.keys(g.systems)){
  const sh=example(g,key);Object.assign(sh,{name:'Tester',hp:5,hpMax:10,credits:20,inv:[]});
  const c=g.launchCampaign({world:'starwars'},sh);
  assert(g.medpacIntent(c,'take cover and sneak past'),key);
  assert(c.pendingCheck,key);assert(c.sheet.cover,key);
  g.undoAction(c);assert(!c.sheet.cover,key);
 }
 periodTest();
 await clockTest();
 await foeTest();
 await storyTest();
 console.log('Live GM rules, player, host, save, reload and undo passed');
}
if(process.argv[2]==='--parity'){
 const g=boot();
 for(const key of ['',...Object.keys(g.systems)]){
  const sheet=example(g,key),ids=g.profile(sheet).skills.map(s=>s.id);
  if(!key)ids.push('fortitude','save_reflex','will');
  for(const skill of ids)for(const difficulty of Object.keys(g.PACK.dc))
   for(const mode of ['','adv','dis'])for(const npc of [false,true])for(const face of [1,5,12,20]){
    const sides=g.profile(sheet).die;
    const faces=[Math.min(face,sides),Math.min(5,sides),Math.min(17,sides),2];
    g.faces.splice(0,20,...faces);
    const r=g.rollCheck(sheet,skill,difficulty,{mode,npc});
    console.log(JSON.stringify({check:{system:key||'starwars',sheet,skill,difficulty,mode,npc},faces,
     expected:{total:r.total,degree:r.degree,dc:r.dc,modifier:r.modifier??r.mod??0}}));
   }
 }
}else if(process.argv[2]==='--actions'){
 // What the page shows next to "Roll d20", and the check it then sends.
 const g=boot(),sheet=example(g,''),ids=new Set([...g.profile(sheet).skills.map(s=>s.id),'fortitude','save_reflex','will']);
 for(const skill of ids)
  console.log(JSON.stringify({check:{system:'starwars',action:true,skill,counter:false,target:12,hasTarget:false,sheet:{attrs:sheet.attrs,skills:sheet.skills}},shown:g.mod(sheet,skill)}));
}else if(process.argv[2]==='--vectors'){
 const g=boot();
 for(const key of ['',...Object.keys(g.systems)]){
  const sh=example(g,key);
  for(const skill of g.profile(sh).skills.map(s=>s.id))
   for(const mode of ['','adv','dis'])for(const npc of [false,true])for(const face of [1,5,12,20]){
    g.faces.splice(0,20,Math.min(face,g.profile(sh).die),5,17);
    const r=g.rollCheck(sh,skill,'moderate',{mode,npc});
    console.log(JSON.stringify([{system:key||'starwars',skill,npc,mode:r.dice.some(d=>d.dropped)?mode:'',faces:r.dice.map(d=>d.value),modifier:r.modifier,dc:r.dc,confirmation:r.confirmation},{total:r.total,degree:r.degree}]));
   }
 }
}else if(process.argv[2])compare(process.argv[2]);
if(!['--vectors','--parity','--actions'].includes(process.argv[2]))test().catch(error=>{console.error(error);process.exitCode=1});

