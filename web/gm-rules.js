// GM 14.0. Shared by the player and human GM. No DOM or persistence here.
(function (root) {
'use strict';
const rollDie=n=>{const m=Math.floor(4294967296/n)*n;let x;do{x=crypto.getRandomValues(new Uint32Array(1))[0]}while(x>=m);return x%n+1};

function create({PACK,systems,PRIO,arch,item,isDn,fmt},d=rollDie){
// Vi adaptations. Explicit defaults also apply to saves without a revision field.
const settings={
 starwars:['Medpac',50,5,200,2,1,'grit','reflex'],
 me:['Healing herbs',4,4,20,2,2,'Strength','Wits'],
 br:['First aid kit',6,4,20,2,1,'Strength','Agility'],
 nc:['MaxDoc',100,4,500,2,1,'Body','Reflexes'],
 ad2:['Healing potion',10,4,20,2,1,'Constitution','Dexterity'],
 dd35:['Healing potion',10,4,20,4,1,'Constitution','Dexterity'],
 dd5:['Healing potion',10,4,20,2,1,'Constitution','Dexterity']
};
function validateProfile(p){
 const require=(ok,label)=>{if(!ok)throw Error('Invalid rules for '+p.id+' · '+label)};
 const unique=rows=>Array.isArray(rows)&&rows.every(x=>typeof x==='string'&&x.trim())&&new Set(rows).size===rows.length;
 require(unique(p.attributes)&&p.attributes.includes(p.hpAttr)&&p.attributes.includes(p.defAttr),'attributes');
 require(unique(p.skills.map(s=>s.id))&&p.skills.length&&p.skills.every(s=>p.attributes.includes(s.attr)),'skill attributes');
 require(Object.keys(p.dc).length===6&&Object.values(p.dc).every(n=>Number.isSafeInteger(n)&&n>0),'difficulty');
 require(unique(p.catalog.map(i=>i.id))&&p.catalog.every(i=>i.name&&Number.isSafeInteger(i.cost)&&i.cost>=0&&i.kind),'catalog');
 require(p.money&&p.catalog.some(i=>i.id===p.supply&&i.kind==='consumable'),'currency or supply');
 for(const k of ['die','heal','max','qty','duration','cover','start','hpBase','hpScale','guardBase','training'])require(Number.isSafeInteger(p[k])&&p[k]>0&&p[k]<=999999,k);
 require(p.die>=2&&p.die<=100&&p.duration<=20&&p.cover<=10&&['confirm','double','normal','saga'].includes(p.critical),'dice or effects');
 return p;
}
function makeProfile(id,r){
 const sw=id==='starwars',names=sw?PACK.attributes.map(a=>a.id):r.names;
 const [label,cost,heal,start,training,duration,hpAttr,defAttr]=settings[id]||['Bandage',3,4,20,2,1,'Might','Agility'];
 const supply=sw?'medpac':'custom:'+label;
 const catalog=sw?PACK.items.map(i=>({...i,cost:i.cost??0})):r.items.map(i=>{
  const armor=/mail|armou?r|vest|jacket/i.test(i.name),shield=i.name==='Shield'||i.name==='Round shield';
  return {...i,kind:armor?'armor':shield?'shield':/sword|blade|pistol|bow|katana|spear|blaster|dagger|sidearm/i.test(i.name)?'weapon':'gear',guard:armor?(/mail/i.test(i.name)?(id==="dd5"?6:4):/leather/i.test(i.name)&&id==="dd5"?1:2):shield?(id==="dd5"?2:1):0,cost:armor?cost*3:cost*2};
 });
 if(!sw)catalog.push({name:label,id:supply,kind:'consumable',cost});
 const p=validateProfile({id,attributes:names,skills:r.skills,dc:r.dc,money:sw?'Credits':r.money,die:sw?20:r.die,
  critical:sw?'saga':id==='dd35'?'confirm':id==='dd5'?'double':'normal',hpAttr,defAttr,training,start,
  hpBase:sw?PACK.derived.vitality_base:8,hpScale:sw?PACK.derived.vitality_per_grit:1,guardBase:sw?PACK.derived.guard_base:10,
  supply,catalog,heal,max:sw?2000:500,qty:sw?10:5,cover:2,duration});
 if(!sw){
  if(r.values.length!==names.length||r.values.some(v=>!Number.isInteger(v)||v<r.min||v>r.max)||!r.pressure||!r.rules||
    r.roles.some(([name,i,skills,gear])=>!name||!names[i]||!skills.split(' ').every(k=>p.skills.some(s=>s.id===k))||!gear))throw Error('Check roles or ability scores for '+id);
  r.items=catalog;
  r.rules+=' Vi adaptation · '+label+' restores up to '+heal+' HP. Cover grants +2 for '+duration+' combat exchange(s).'+(id==='dd35'?' Natural 20 threatens a critical. Confirm with another attack roll.':id==='dd5'?' Natural 20 on an attack doubles damage dice.':'');
 }
 return p;
}
function validateStar(pack){
 const bad=label=>{throw Error('Star Wars · check '+label)};
 const skills=new Set(pack.skills.map(x=>x.id)),items=new Set(pack.items.map(x=>x.id));
 if(!pack.force?.trait||!Number.isInteger(pack.force.pool)||!pack.derived||!pack.meters?.length)bad('resources');
 if(pack.meters.some(m=>!m.id||![m.min,m.max,m.start].every(Number.isFinite)||m.start<m.min||m.start>m.max))bad('meter bounds');
 for(const a of pack.archetypes){
  if(!a.id||!a.name||!a.trait?.id||!Array.isArray(a.gear)||!a.skill_ranks)bad('archetype fields');
  if(!a.gear.every(id=>items.has(id))||Object.entries(a.skill_ranks).some(([k,v])=>!skills.has(k)||!Number.isInteger(v)))bad(a.id+' gear or training');
 }
}
validateStar(PACK);
const profiles=Object.fromEntries([['starwars',PACK],...Object.entries(systems)].map(([k,r])=>[k,makeProfile(k,r)]));
function profile(sh){
 const key=sh.system||'starwars';
 if(!Object.hasOwn(profiles,key))throw Error('Unknown rules system. Restore the original campaign pack.');
 return profiles[key];
}
const gear=(sh,id)=>profile(sh).catalog.find(i=>i.id===id)||{id,name:String(id).replace(/^custom:/,''),kind:'story'};
const coverBonus=sh=>sh.cover?profile(sh).cover:0;
function tickCover(sh){
 if(!sh.cover)return;
 if((sh.coverLeft||1)>1)sh.coverLeft--;else{delete sh.cover;delete sh.coverLeft}
}
function protection(sh){
 return ['armor','shield'].reduce((sum,k)=>sum+(sh.inv.some(i=>i.id===sh.worn?.[k]&&i.qty>0)?gear(sh,sh.worn[k]).guard||0:0),0);
}
function combatLoss(sh,base){
 return Math.max(0,base-protection(sh)-coverBonus(sh));
}
function effectiveAC(sh){
 const diff=protection(sh)-(sh.baseProtection||0)+coverBonus(sh);
 return sh.ac+(sh.system==='ad2'?-diff:diff);
}
 const SK=PACK.skills;
const saves=[{id:'fortitude',name:'Fortitude',attr:'grit'},{id:'save_reflex',name:'Reflex',attr:'reflex'},{id:'will',name:'Will',attr:'insight'}];
const checks=c=>systems[c.sheet?.system]?.skills||baseChecks(c);
const baseChecks=c=>(!c.setup || c.setup.world==='starwars')?SK.concat(saves):SK;
const mod=(sh,sk)=>isDn(sh.system)?diceBonus(sh,sk):sh.system?sh.attrs[systems[sh.system].skills.find(x=>x.id===sk).attr]+(sh.skills[sk]||0)-(sh.meters.pressure>=3?1:0):saves.some(x=>x.id===sk)?2+sh.attrs[saves.find(x=>x.id===sk).attr]:sh.attrs[SK.find(s=>s.id===sk).attr]+(sh.skills[sk]||0);
const guard=sh=>profile(sh).guardBase+sh.attrs[profile(sh).defAttr]+coverBonus(sh)+Math.max(0,...sh.inv.filter(i=>i.qty>0&&(!sh.worn||sh.worn.armor===i.id)).map(i=>item(i.id).guard||0));
function preset(a){const v=[...PACK.attribute_array].sort((x,y)=>y-x),o={};PRIO[a].forEach((k,i)=>{o[k]=v[i]});return o}
function newSheet(name,a,attrs){const ar=arch(a),hp=profiles.starwars.hpBase+profiles.starwars.hpScale*attrs[profiles.starwars.hpAttr];
  const sh={name:name,arch:a,attrs:attrs,skills:Object.fromEntries(SK.map(s=>[s.id,ar.skill_ranks[s.id]||0])),hp:hp,hpMax:hp,credits:profiles.starwars.start,
    inv:ar.gear.map(id=>({id:id,qty:1})),meters:Object.fromEntries(PACK.meters.map(m=>[m.id,m.start]))};
  sh.worn={armor:sh.inv.filter(i=>item(i.id).guard).sort((a,b)=>item(b.id).guard-item(a.id).guard)[0]?.id};
  if(ar.trait.id===PACK.force.trait)sh.force={pool:PACK.force.pool,max:PACK.force.pool};return sh}
function check(sh,sk,dcName,mode,override){
  const sides=profile(sh).die,dc=PACK.dc[dcName],m=override ?? mod(sh,sk),dice=[{sides,value:d(sides)}];
  if(mode){dice.push({sides,value:d(sides)});const v=dice.map(x=>x.value),k=mode==='adv'?Math.max(...v):Math.min(...v);let done=false;
    dice.forEach(x=>{if(!done&&x.value===k)done=true;else x.dropped=true})}
  const k=dice.find(x=>!x.dropped).value,total=k+m,gap=total-dc;
  const degree=k===sides&&profile(sh).critical==='saga'?'critical':(k===1||gap<=-5)?'complication':gap>=5?'strong':gap>=0?'success':'fail';
  return{label:SK.concat(saves).find(s=>s.id===sk).name+' check',expr:'1d'+sides+(m<0?'-':'+')+Math.abs(m)+(mode?(mode==='adv'?' with advantage':' with disadvantage'):''),
    dice:dice,modifier:m,total:total,dc:dc,degree:degree}}

const weapon=id=>['melee','archery'].includes(id);
function diceBonus(sh,id){
 const attr=systems[sh.system].skills.find(s=>s.id===id).attr;
 if(sh.system==='ad2')return weapon(id)?Math.max(0,sh.scores[attr]-(id==='archery'?15:16)):sh.scores[attr]+sh.skills[id];
 return sh.attrs[attr]+(weapon(id)?sh.bab:sh.skills[id]);
}
function diceTarget(sh,id,dc,npc=false){
 const idx=Object.keys(PACK.dc).indexOf(dc);
 if(weapon(id)){
 const ac=(sh.system==='ad2'?[10,9,7,5,3,0]:[10,12,13,15,18,21])[idx];
 return sh.system==='ad2'?20-ac:ac;
 }
 if(sh.system==='ad2')return Math.max(1,Math.min(19,(npc?10:diceBonus(sh,id))+[4,2,0,-2,-4,-6][idx]));
 return systems[sh.system].dc[dc];
}
function diceTest(sh,id,dc,npc,mode){
 const low=sh.system==='ad2'&&!weapon(id),target=diceTarget(sh,id,dc,npc);
 const dice=[{sides:20,value:d(20)}];
 if(mode&&sh.system==='dd5'){
  dice.push({sides:20,value:d(20)});
  dice[(mode==='adv'?dice[0].value>=dice[1].value:dice[0].value<=dice[1].value)?1:0].dropped=true;
 }
 const face=dice.find(x=>!x.dropped).value,modifier=low?0:npc?3:diceBonus(sh,id),total=face+modifier;
 const win=low?face<=target:weapon(id)?face===20||(face!==1&&total>=target):total>=target;
 let critical=false,confirmation;
 if(!npc&&weapon(id)&&face===20){
  if(profile(sh).critical==='double')critical=true;
  if(profile(sh).critical==='confirm'){
   confirmation=d(20);critical=confirmation===20||(confirmation!==1&&confirmation+modifier>=target);
  }
 }
 return {dice,total,modifier,dc:target,critical,confirmation,low,label:id+(low?' ≤ '+target:''),expr:'1d20 '+fmt(modifier),degree:critical?'critical':win?'success':'fail'};
}
function exchange(c,hit,critical=false){
 const sh=c.sheet,old=sh.system==='ad2';
 const enemy=c.enemies?.find(x=>x.hp>0)||{name:'Opponent',hp:8,defense:old?7:13};
 if(!c.enemies?.includes(enemy))c.enemies=[enemy];
 const damage=hit?d(sh.damage)+(critical?d(sh.damage):0):0;
 enemy.hp=Math.max(0,enemy.hp-damage);
 const notes=['Damage '+damage+' · foe '+enemy.hp+' HP'];
 if(enemy.hp){
  const face=d(20),bonus=old?0:2,target=old?20-effectiveAC(sh):effectiveAC(sh);
  const hitBack=face===20||(face!==1&&face+bonus>=target);
  let extra=face===20&&profile(sh).critical==='double';
  if(face===20&&profile(sh).critical==='confirm'){
   const confirm=d(20);extra=confirm===20||(confirm!==1&&confirm+bonus>=target);
   notes.push('Foe confirmation · '+confirm);
  }
  const lost=hitBack?d(6)+(extra?d(6):0):0;
  sh.hp=Math.max(0,sh.hp-lost);
  const text='Counterattack · d20 ['+face+'] '+fmt(bonus)+' vs '+target+' · −'+lost+' HP';
  c.journal.unshift({kind:'roll',actor:enemy.name,text,t:Date.now(),degree:lost?'success':'fail'});notes.push(text);
 }
 return notes.join(' · ');
}
function realmRoll(sh,id,dc,npc){
 const r=systems[sh.system],skill=r.skills.find(s=>s.id===id);
 const dice=[{sides:profile(sh).die,value:d(profile(sh).die)}];
 if(sh.system==='br'||sh.system==='free6'||(sh.system==='me'&&!npc&&sh.skills[id]>0))dice.push({sides:6,value:d(6)});
 const modifier=npc?3:mod(sh,id),total=dice.reduce((n,x)=>n+x.value,modifier);
 return {label:skill.name,expr:dice.map(x=>'1d'+x.sides).join('+')+' '+fmt(modifier),modifier,total,dc:r.dc[dc],dice,degree:total>=r.dc[dc]?'success':'fail'};
}
function canRoll(sh,id){return id!=='quickhacking'||sh.inv.some(i=>i.id==='custom:Cyberdeck')}
function rollCheck(sh,skill,dc,{npc=null,mode='',pending=false}={}){
 const rules=sh.system?systems[sh.system]:PACK;
 if(!rules||!Object.hasOwn(rules.dc,dc)||
    !(sh.system?rules.skills:SK.concat(saves)).some(s=>s.id===skill))
  throw new Error('Check the skill and difficulty for this character.');
 if(isDn(sh.system))return diceTest(sh,skill,dc,npc,mode);
 if(sh.system)return realmRoll(sh,skill,dc,npc);
 return check(sh,skill,dc,pending?'':mode,npc?0:undefined);
}
// Describe the campaign's rule parameters without rolling in the browser.
function describeCheck(sh,id,dc,{mode='',pending=false}={}){
 const rules=sh.system?systems[sh.system]:PACK;
 const skill=(sh.system?rules?.skills:SK.concat(saves))?.find(s=>s.id===id);
 if(!rules||!skill||!Object.hasOwn(rules.dc,dc))throw Error('Check the skill and difficulty for this character.');
 const system=sh.system||'starwars';
 const label=isDn(sh.system)?id+(system==='ad2'&&!weapon(id)?' ≤ '+diceTarget(sh,id,dc):''):sh.system?skill.name:skill.name+' check';
 return {spec:{system,mode:(system==='dd5'||(system==='starwars'&&!pending))?mode:''},label};
}
function customRoll(formula){
  const match=/^(\d{1,2})d(\d{1,3})([+-]\d{1,3})?$/i.exec(formula.trim());
  if(!match||+match[1]<1||+match[1]>20||+match[2]<2||+match[2]>100)return null;
  const dice=Array.from({length:+match[1]},()=>({sides:+match[2],value:d(+match[2])}));
  const modifier=Number(match[3]||0),total=dice.reduce((a,x)=>a+x.value,modifier);
  const result=dice.map(x=>x.value).join(' + ')+fmt(modifier)+' = '+total;
 return result;
}
function actionRoll(actor,label,bonus,dc,target,sheet){
  const sides=profiles.starwars.die,die=d(sides),total=die+bonus;
  const hit=target?die===sides || (die!==1 && total>=dc):total>=dc;
  const display={label:actor+' · '+label,expr:'1d20 '+fmt(bonus),dice:[{sides,value:die}],modifier:bonus,total,dc,degree:hit?'success':'fail'};
  let text=label+' · d20 ['+die+'] '+(bonus>=0?'+':'')+bonus+' = '+total+' vs '+dc+(hit?' · Success':' · Failure');
  if(hit && target){
   const damage=[d(target===sheet?6:8)];
   if(die===sides&&profiles.starwars.critical==='saga') damage.push(d(target===sheet?6:8));
   target.hp=Math.max(0,target.hp-damage.reduce((a,b)=>a+b,0));
   text+=' · '+target.name+' −'+damage.join(' −')+' HP → '+target.hp+' HP';
  }
  return {hit,text,display};
}
return Object.freeze({validateStar,combatLoss,profile,gear,validateProfile,effectiveAC,protection,tickCover,coverBonus,checks,mod,guard,preset,newSheet,weapon,diceTarget,exchange,canRoll,rollCheck,describeCheck,customRoll,actionRoll});
}
root.ViGmRules=Object.freeze({create,version:'15.2'});
})(globalThis);
