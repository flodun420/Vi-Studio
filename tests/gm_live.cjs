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
 const ctx=vm.createContext({api,TextEncoder,TextDecoder,Uint8Array,btoa,atob,AbortController,setTimeout,clearTimeout,window:{},document:{},confirm:()=>approve,toast:()=>{},viFx:{log:(...row)=>events.push(row)},localStorage:{
  getItem:k=>storage.get(k),setItem:(k,v)=>{if(blocked)throw Error('quota');storage.set(k,v)}
 },crypto:{getRandomValues(a){assert(faces.length,'unexpected die');a[0]=faces.shift()-1;return a}}});
 const modern=fs.existsSync(path.join(dir,'gm-rules.js'));
 if(modern)vm.runInContext(read('gm-rules.js'),ctx);
 if(fs.existsSync(path.join(dir,'gm-store.js')))vm.runInContext(read('gm-store.js'),ctx);
 const legacy="(sh,id,dc,{npc,mode,pending}={})=>isDn(sh.system)?diceTest(sh,id,dc,npc,mode):sh.system?realmRoll(sh,id,dc,npc):check(sh,id,dc,pending?'':mode,npc?0:undefined)";
 vm.runInContext("(()=>{'use strict';"+src.slice(start,end)+
  "globalThis.game={applyHostEffects,encodeCampaign,decodeCampaign,rewindHost,rewindScene,importData,validateBackup,backupMapKeys,continuity,memoryContext,systemCheck,effectiveAC,restoreLoadout,realmSheet,diceSheet,isDn,validateStar,combatLoss,continueStory,campaignDraft,gear,profile,tickCover,validateProfile,sceneRequest,PACK,systems,S,ui,sceneView,resolveAction,planAction,journalEvents,recentSpeakers,cur,save,launchCampaign,preset,newSheet,guard,canRoll,doRoll,undoAction,medpacIntent,hostedRequest,hostRequestRoll,rollCheck:"+(modern?'rollCheck':legacy)+"}})()",ctx);
 return {...ctx.game,faces,events,offline:()=>rulesOffline=true,provider:fn=>provider=fn,window:ctx.window};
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
if(!['--vectors','--parity'].includes(process.argv[2]))test().catch(error=>{console.error(error);process.exitCode=1});

