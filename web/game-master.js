/* >>> vi-gm */
;/* Vi Studio · Game Master: dice animation and turn choices. No dependencies.
 *
 * ViDice.roll("1d20+5", {label, mode})  rolls here (crypto RNG) and animates. mode: "adv" | "dis" (single d20 only)
 * ViDice.show({label, expr, dice:[{sides,value,dropped?}], modifier, total?})  animates a roll made by the backend (preferred)
 * Both return a Promise<{total, modifier, dice, crit}>; crit is "crit" (natural 20), "fumble" (natural 1) or null.
 * Rolls are queued, so several calls play one after the other.
 *
 * ViChoices.mount(el, {onPick}) -> {set(choices), setBusy(bool), destroy()}
 * choices: 4 to 7 items {id?, label, tag?, roll?}. A free action is always added as choice 8 (key 8).
 * onPick({id, label, tag, roll, custom}) where custom is true for the free action.
 */
(() => {
  const SIDES = [4, 6, 8, 10, 12, 20, 100];
  const rnd = n => { const m = Math.floor(4294967296 / n) * n; let x; do { x = crypto.getRandomValues(new Uint32Array(1))[0]; } while (x >= m); return x % n + 1; };
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const reduced = () => window.viAppearance.reduced();
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

  function parse(expr) {
    const m = /^\s*(\d*)d(\d+)\s*([+-]\s*\d+)?\s*$/i.exec(expr || '');
    if (!m) throw new Error('Invalid dice expression: ' + expr);
    const count = +(m[1] || 1), sides = +m[2], mod = m[3] ? +m[3].replace(/\s/g, '') : 0;
    if (!SIDES.includes(sides) || count < 1 || count > 10) throw new Error('Unsupported dice: ' + expr);
    return { count, sides, mod };
  }

  function roll(expr, o = {}) {
    const { count, sides, mod } = parse(expr);
    const two = (o.mode === 'adv' || o.mode === 'dis') && sides === 20 && count === 1;
    const dice = Array.from({ length: two ? 2 : count }, () => ({ sides, value: rnd(sides) }));
    if (two) {
      const v = dice.map(d => d.value), keep = o.mode === 'adv' ? Math.max(...v) : Math.min(...v);
      let done = false;
      dice.forEach(d => { if (!done && d.value === keep) done = true; else d.dropped = true; });
    }
    return show({ label: o.label, expr: expr + (two ? (o.mode === 'adv' ? ' with advantage' : ' with disadvantage') : ''), dice, modifier: mod }, o);
  }

  let chain = Promise.resolve();
  function show(r, o = {}) {
    const run = chain.then(() => play(r, o));
    chain = run.then(x => x.done, () => {});
    return run.then(x => x.result);
  }

  async function play(r, o) {
    const kept = r.dice.filter(d => !d.dropped), mod = r.modifier || 0;
    const total = r.total ?? kept.reduce((a, d) => a + d.value, 0) + mod;
    const n20 = kept.length === 1 && kept[0].sides === 20 ? kept[0].value : null;
    const crit = n20 === 20 ? 'crit' : n20 === 1 ? 'fumble' : null;
    const quick = reduced();

    const tray = el('div', 'vd-tray'); tray.setAttribute('role', 'status');
    const head = el('div', 'vd-head'); head.append(el('b', '', r.label || 'Roll'), el('span', '', r.expr || ''));
    const row = el('div', 'vd-row'), out = el('div', 'vd-total');
    tray.append(head, row, out);
    const faces = r.dice.map(d => {
      const slot = el('div', 'vd-slot'), die = el('div', 'vd-die' + (quick ? '' : ' vd-roll'));
      die.dataset.s = d.sides; die.style.setProperty('--t', (0.42 + Math.random() * 0.25).toFixed(2) + 's');
      die.style.animationDelay = '-' + (Math.random() * 0.5).toFixed(2) + 's';
      const face = el('span', '', '?'); die.append(face); slot.append(die); row.append(slot);
      return { d, die, face };
    });
    const checkBox=o.anchor?.closest('.gm-check');
    if(checkBox?.isConnected){
      checkBox.append(tray);
      tray.scrollIntoView({block:'nearest',inline:'nearest'});
    }else document.body.append(tray);
    void tray.offsetWidth; tray.classList.add('vd-on');

    const flicker = quick ? 0 : setInterval(() => faces.forEach(f => { if (f.die.classList.contains('vd-roll')) f.face.textContent = rnd(f.d.sides); }), 70);
    for (let i = 0; i < faces.length; i++) {
      await wait(quick ? 120 : i === 0 ? 850 : 190);
      const f = faces[i];
      f.face.textContent = f.d.value; f.die.classList.remove('vd-roll'); f.die.classList.add('vd-set');
      if (f.d.dropped) f.die.classList.add('vd-drop');
    }
    clearInterval(flicker);
    if (crit) tray.classList.add('vd-' + crit);

    const big = el('span', '', quick ? String(total) : '0'), note = el('small', '',
      [mod ? 'modifier ' + (mod > 0 ? '+' : '') + mod : '', n20 === 20 ? 'Natural 20' : n20 === 1 ? 'Natural 1' : ''].filter(Boolean).join(' · '));
    out.append(big, note); void out.offsetWidth; out.classList.add('vd-show');
    if (!quick) {
      const t0 = performance.now(), dur = 420;
      await new Promise(res => { const step = t => { const k = Math.min(1, (t - t0) / dur); big.textContent = Math.round(total * k); k < 1 ? requestAnimationFrame(step) : res(); }; requestAnimationFrame(step); });
    }
    await wait(checkBox ? 950 : 250);
    const done = (async () => { if (!checkBox) await wait(o.hold ?? 1800); tray.classList.remove('vd-on'); await wait(300); tray.remove(); })();
    return { result: { total, modifier: mod, dice: r.dice, crit }, done };
  }

  /* Prompt snippet for the GM model: paste into the system prompt. */
  const PROMPT = 'End every turn with one JSON block and nothing after it: {"choices":[{"label":"short action","tag":"combat|social|explore|risky|calm","roll":"d20+2 or null"}]}. ' +
    'Give 4 to 7 distinct choices that fit the scene. Never add a free-form option: the app adds it.';

  function mount(host, { onPick } = {}) {
    host.classList.add('vc');
    let items = [], free;
    const pick = c => onPick && onPick(c);
    function set(choices) {
      items = (choices || []).filter(c => c && c.label).slice(0, 7);
      if (items.length < 4) console.warn('ViChoices: expected 4 to 7 choices, got ' + items.length);
      host.replaceChildren();
      items.forEach((c, i) => {
        const b = el('button', 'vc-item'); b.type = 'button';
        const tags = el('span', 'vc-tags');
        if (c.tag) tags.append(el('span', 'vc-tag', c.tag));
        if (c.roll) tags.append(el('span', 'vc-tag vc-roll', c.roll));
        b.append(el('span', 'vc-key', String(i + 1)), el('span', '', c.label), tags);
        b.onclick = () => pick({ id: c.id ?? i, label: c.label, tag: c.tag || null, roll: c.roll || null, custom: false });
        host.append(b);
      });
      const row = el('div', 'vc-item vc-free'); free = el('input'); free.type = 'text'; free.maxLength = 400;
      free.placeholder = 'Something else: describe what you do'; free.setAttribute('aria-label', 'Your own action');
      const go = el('button', 'vc-go', 'Do it'); go.type = 'button';
      const send = () => { const t = free.value.trim(); if (t) { free.value = ''; pick({ id: null, label: t, tag: null, roll: null, custom: true }); } };
      go.onclick = send; free.onkeydown = e => { if (e.key === 'Enter') send(); };
      row.append(el('span', 'vc-key', '8'), free, go); host.append(row);
    }
    const onKey = e => {
      if (e.ctrlKey || e.metaKey || e.altKey || !host.isConnected || host.getAttribute('aria-busy') === 'true') return;
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
      if (e.key === '8') { e.preventDefault(); free && free.focus(); }
      else if (/^[1-7]$/.test(e.key) && items[+e.key - 1]) host.querySelectorAll('.vc-item')[+e.key - 1].click();
    };
    document.addEventListener('keydown', onKey);
    return { set, setBusy: v => host.setAttribute('aria-busy', v ? 'true' : 'false'), destroy: () => { document.removeEventListener('keydown', onKey); host.replaceChildren(); } };
  }

  window.ViDice = { roll, show, parse };
  window.ViChoices = { mount, PROMPT };
})();

/* Vi Studio · Game Master (solo play, step 1): campaigns, character sheet, checks with animated dice, journal. */
;(function(){
'use strict';
if(window.__viGm)return;window.__viGm=true;
const PACK={"name":"Star Wars","era_default":"Rebellion era: the Empire rules, the Rebellion is small and hunted.","attributes":[{"id":"might","name":"Might"},{"id":"reflex","name":"Reflex"},{"id":"grit","name":"Grit"},{"id":"wits","name":"Wits"},{"id":"insight","name":"Insight"},{"id":"presence","name":"Presence"}],"attribute_array":[3,2,1,1,0,-1],"skills":[{"id":"blasters","name":"Blasters","attr":"reflex"},{"id":"melee","name":"Melee","attr":"might"},{"id":"piloting","name":"Piloting","attr":"reflex"},{"id":"stealth","name":"Stealth","attr":"reflex"},{"id":"tech","name":"Tech","attr":"wits"},{"id":"medicine","name":"Medicine","attr":"wits"},{"id":"survival","name":"Survival","attr":"grit"},{"id":"persuasion","name":"Persuasion","attr":"presence"},{"id":"deception","name":"Deception","attr":"presence"},{"id":"perception","name":"Perception","attr":"insight"},{"id":"streetwise","name":"Streetwise","attr":"wits"},{"id":"lore","name":"Lore","attr":"wits"},{"id":"force","name":"The Force","attr":"insight"}],"dc":{"easy":8,"routine":10,"moderate":12,"hard":15,"very_hard":18,"heroic":21},"derived":{"vitality_base":12,"vitality_per_grit":2,"guard_base":10},"start_credits":200,"meters":[{"id":"light_dark","name":"Light and dark","min":-5,"max":5,"start":0,"low":"Dark","high":"Light"},{"id":"attention","name":"Imperial attention","min":0,"max":5,"start":0}],"force":{"trait":"force_sensitive","pool":3},"archetypes":[{"id":"smuggler","name":"Smuggler","summary":"A pilot with a past and a fast ship.","skill_ranks":{"piloting":2,"deception":1,"streetwise":1,"blasters":1},"gear":["blaster_pistol","comlink","padded_vest"],"trait":{"id":"always_an_exit","name":"Always an exit","text":"Once per scene the GM offers a way out of a bad spot, for a price."}},{"id":"bounty_hunter","name":"Bounty hunter","summary":"Tracks people for pay, with or without a badge.","skill_ranks":{"blasters":2,"survival":1,"perception":1,"streetwise":1},"gear":["blaster_rifle","vibroknife","comlink"],"trait":{"id":"patient_hunter","name":"Patient hunter","text":"Gain a clear lead when tracking a target you have studied."}},{"id":"rebel_operative","name":"Rebel operative","summary":"Quiet work for a hunted cause.","skill_ranks":{"stealth":2,"deception":1,"tech":1,"blasters":1},"gear":["blaster_pistol","datapad","comlink"],"trait":{"id":"cell_contact","name":"Cell contact","text":"The Rebellion has a contact on most worlds, who may help or be watched."}},{"id":"mechanic","name":"Mechanic","summary":"Keeps ships and droids alive on scrap and stubbornness.","skill_ranks":{"tech":3,"piloting":1,"lore":1},"gear":["toolkit","datapad","vibroknife"],"trait":{"id":"jury_rig","name":"Jury-rig","text":"Can attempt repairs with almost nothing, at a harder difficulty."}},{"id":"envoy","name":"Envoy","summary":"Talks for a living, in rooms where mistakes are fatal.","skill_ranks":{"persuasion":3,"lore":1,"perception":1},"gear":["datapad","comlink","padded_vest"],"trait":{"id":"silver_tongue","name":"Silver tongue","text":"Gain a clear lead when negotiating with someone who wants to be convinced."}},{"id":"hidden_adept","name":"Hidden adept","summary":"Force-sensitive and hiding it from an Empire that hunts them.","skill_ranks":{"force":2,"melee":1,"perception":1,"persuasion":1},"gear":["vibroknife","comlink"],"trait":{"id":"force_sensitive","name":"Force-sensitive","text":"Has a Force pool and access to the Force powers. Using them openly raises Imperial attention."}}],"items":[{"id":"blaster_pistol","name":"Blaster pistol","kind":"weapon","cost":150},{"id":"blaster_rifle","name":"Blaster rifle","kind":"weapon","cost":300},{"id":"vibroknife","name":"Vibroknife","kind":"weapon","cost":80},{"id":"lightsaber","name":"Lightsaber","kind":"weapon","cost":null},{"id":"padded_vest","name":"Padded vest","kind":"armor","cost":100,"guard":1},{"id":"combat_armor","name":"Combat armor","kind":"armor","cost":350,"guard":2},{"id":"comlink","name":"Comlink","kind":"gear","cost":25},{"id":"datapad","name":"Datapad","kind":"gear","cost":60},{"id":"toolkit","name":"Toolkit","kind":"gear","cost":90},{"id":"medpac","name":"Medpac","kind":"consumable","cost":50}],"scenario_seeds":[{"id":"cold_cargo","title":"Cold cargo","text":"A sealed crate that is warm to the touch and slightly too heavy. The buyer is late; someone else is on time."},{"id":"quiet_beacon","title":"The quiet beacon","text":"A dead cell's distress beacon switches on after two years of silence. Nobody who answered it last time came back."},{"id":"tarvos_debt","title":"Debt on Tarvos Station","text":"A debt you did not make comes due at a trading station where every door has a camera."}]};
const KEY='vi-studio-gm-v1';
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,6);
const fmt=n=>(n>0?'+':'')+n;
const A=PACK.attributes,SK=PACK.skills,AR=[...PACK.archetypes];
const arch=id=>AR.find(a=>a.id===id)||AR[0];
const item=id=>PACK.items.find(i=>i.id===id)||{id:id,name:String(id).replace(/^custom:/,''),kind:'story'};
const dcLabel=k=>k.charAt(0).toUpperCase()+k.slice(1).replace('_',' ');
const DEG={critical:'Critical success',strong:'Strong success',success:'Success',fail:'Failure',complication:'Complication'};
const PRIO={smuggler:['reflex','presence','wits','grit','might','insight'],bounty_hunter:['reflex','grit','might','insight','wits','presence'],
  rebel_operative:['reflex','wits','presence','insight','grit','might'],mechanic:['wits','reflex','grit','insight','presence','might'],
  envoy:['presence','wits','insight','grit','reflex','might'],hidden_adept:['insight','reflex','presence','grit','might','wits']};

AR.push(
 {id:'mandalorian',oldOnly:true,name:'Mandalorian',summary:'A clan warrior skilled in close combat, marksmanship and survival.',skill_ranks:{melee:2,blasters:2,survival:1},gear:['blaster_rifle','combat_armor','vibroknife'],trait:{id:'clan',name:'Clan training',text:'Trained to fight in armor and survive behind enemy lines.'}},
 {id:'custom',oldOnly:true,name:'Custom class',summary:'Define your role and adjust your starting scores.',skill_ranks:{perception:1,tech:1,survival:1,streetwise:1,persuasion:1},gear:['comlink','medpac','datapad'],trait:{id:'specialist',name:'Background',text:'Independent specialist.'}},
 {id:'agent',oldOnly:true,name:'Imperial Agent',summary:'Infiltrate hostile networks and uncover double agents.',skill_ranks:{deception:2,tech:2,perception:1},gear:['datapad','comlink','blaster_pistol'],trait:{id:'cover',name:'Deep cover',text:'Specializes in surveillance and false identities.'}},
 {id:'thief',oldOnly:true,name:'Thief',summary:'Slip past patrols, bypass locks and find a discreet buyer.',skill_ranks:{stealth:2,tech:2,streetwise:1},gear:['toolkit','vibroknife','comlink'],trait:{id:'bypass',name:'Light touch',text:'Trained in covert entry and theft.'}},
 {id:'republic_medic',oldOnly:true,name:'Republic Medic',summary:'Stabilize wounded allies and organize battlefield evacuations.',skill_ranks:{medicine:3,perception:1,survival:1},gear:['medpac','comlink','blaster_pistol'],trait:{id:'triage',name:'Field triage',text:'Trained to treat casualties under fire.'}},
 {id:'jedi',name:'Jedi',summary:'A guardian trained in diplomacy, perception and the Force.',
  skill_ranks:{force:2,persuasion:2,perception:1},gear:['lightsaber','comlink','medpac'],
  trait:{id:'force_sensitive',name:'Jedi training',text:'Uses the Force to protect and guide.'}},
 {id:'sith',name:'Sith',summary:'A Force wielder trained in combat and manipulation.',
  skill_ranks:{force:2,melee:2,deception:1},gear:['lightsaber','comlink','datapad'],
  trait:{id:'force_sensitive',name:'Sith training',text:'Draws on ambition and passion.'}},
 {id:'assassin',name:'Assassin',summary:'A covert specialist trained in stealth and precision.',
  skill_ranks:{stealth:3,melee:1,blasters:1},gear:['vibroknife','blaster_pistol','comlink'],
  trait:{id:'silent_step',name:'Silent step',text:'Specializes in approaching unseen.'}}
);
PRIO.mandalorian=['might','grit','reflex','insight','wits','presence'];
PRIO.custom=['might','reflex','grit','wits','insight','presence'];
PRIO.agent=['presence','wits','insight','reflex','grit','might'];
PRIO.thief=['reflex','wits','presence','insight','grit','might'];
PRIO.republic_medic=['wits','insight','grit','reflex','presence','might'];
PRIO.jedi=['insight','presence','reflex','grit','might','wits'];
PRIO.sith=['might','insight','grit','presence','reflex','wits'];
PRIO.assassin=['reflex','might','wits','insight','grit','presence'];

let gmSequence=0,draftWrites=0,draftTimer;
function gmDraftSaved(){
 draftWrites++;
 clearTimeout(draftTimer);
 draftTimer=setTimeout(()=>{gmLog('Draft · '+draftWrites+' local writes · OK',false);draftWrites=0},800);
}
let gmBatch=false;
const store=window.viGameStore({key:KEY,api,log:gmLog,notify:toast,newId:uid,busy:()=>gmBatch||!!(ui.busy||ui.playing||ui.uploading)});
let S=load(),root=null,ui={view:'home',form:null,msg:null,skill:'stealth',dc:'moderate',mode:'',busy:false};
function gmConfirm(operation,prompt){
 const approved=confirm(prompt);
 gmLog('Confirmation · '+operation+(approved?' · Approved':' · Cancelled'),false);
 return approved;
}
function gmLog(label,bad=true){
  try{if(typeof viFx!=='undefined')viFx.log('Game Master · '+label,bad,true)}catch{/* Logs never block a save. */}
}
function load(){try{const s=store.load();if(s&&s.v===1&&Array.isArray(s.campaigns)){gmLog('Campaigns · Read local storage · OK',false);return s}
 if(s)gmLog('Campaigns · Invalid local data');else gmLog('Campaigns · Empty local storage',false)}catch(e){gmLog('Campaigns · Could not read browser storage')}return{v:1,campaigns:[],current:null}}
function save(operation='Campaign save'){
 if(gmBatch)return true;
 const started=Date.now();
 try{store.write(S);
  if(operation==='draft')gmDraftSaved();
  else gmLog((typeof operation==='string'?operation:'Campaign save')+' · Local · '+(Date.now()-started)+' ms · OK',false);
  return true}catch(e){gmLog(e.name==='QuotaExceededError'?'Save · Browser storage full':'Save · Browser storage unavailable');ui.msg={bad:1,t:'Could not save: browser storage is unavailable.'}}}
const cur=()=>S.campaigns.find(c=>c.id===S.current);

/* views */
const opt=(rows,sel)=>rows.map(r=>'<option value="'+esc(r[0])+'"'+(String(r[0])===String(sel)?' selected':'')+'>'+esc(r[1])+'</option>').join('');
const msg=()=>ui.msg?'<p class="'+(ui.msg.bad?'gm-err':'gm-ok')+'" role="alert">'+esc(ui.msg.t)+'</p>':'';
const worlds={
  custom:['Custom setting','',''],
  dnd:['Dungeons & Dragons','The impossible coin','A messenger disappears beneath the city. The only clue is a coin minted tomorrow.'],
  middle:['Middle-Earth','The last ford','The ford is rising. A wounded courier begs you to carry a sealed letter across.'],
  starwars:['Star Wars','Cold cargo','The buyer is late. A patrol arrives at the hangar just as your cargo starts humming.'],
  cyberpunk:['Cyberpunk','Dead drop','Your contact has vanished. Their implant is still broadcasting from a locked lift.'],
  scifi:['Sci-fi','Lost signal on Io','Your airlock opens on its own. A distress signal is coming from beneath your landing gear.'],
  mystery:['Mystery','The silent witness','The chief witness slides you a ticket and abruptly denies ever seeing you.'],
  horror:['Horror','The room upstairs','Someone upstairs knocks three times. The floor plan shows no room above you.']
};
const quick={world:'starwars',tone:'epic',duration:'campaign',lines:'',veils:''};
const tones=[['epic','Epic'],['dark','Dark'],['light','Light']];
const durations=[['oneshot','One-shot · ~15 min'],['campaign','Campaign']];
const worldOf=c=>worlds[c.setup?.world] || worlds.starwars;
const gameState=c=>c.worldState || {location:'',objective:'',npcs:[],factions:[],keys:[],clock:0};
const activeCampaigns=()=>S.campaigns.filter(c=>!c.archivedAt);
function campaignDate(c){
 return Math.max(0,...[c.lastPlayedAt,c.created,c.scene?.at(-1)?.t,c.hostTurns?.at(-1)?.t,c.journal?.[0]?.t].filter(t=>Number.isFinite(t)&&t>0&&t<8640000000000000));
}
const latest=()=>activeCampaigns().slice().sort((a,b)=>campaignDate(b)-campaignDate(a))[0];
function campaignDateLabel(c){const t=campaignDate(c);return t?new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'}).format(t):'Date not recorded'}
const gmPrefs={provider:['auto','ollama','gemini','claude'],language:['English','Français'],speech:['manual','off']};
function gmPreference(key){try{const v=localStorage.getItem('vi.gm.default.'+key);if(gmPrefs[key].includes(v))return v}catch{}return gmPrefs[key][0]}
const narratorList=[['auto','Auto · Cloud → Local'],['ollama','Local · Ollama'],['gemini','Cloud · Open WebUI'],['claude','Cloud · Claude API']];
// Every cloud narrator is agreed to by name. Auto may use Claude Haiku, never a dearer Claude model.
function cloudConsent(provider,what='your campaign context'){
 if(provider==='claude')return gmConfirm('Claude API','Send '+what+' to Anthropic? Each scene is billed to your Anthropic account. If a safety check declines a scene, Anthropic may retry it on another Claude model.');
 if(provider==='auto'&&gmAutoOrder()!=='local-only')return gmConfirm('Cloud access','Allow '+what+' to be sent to Claude Haiku, billed to your Anthropic account when a key is saved, and to cloud providers via Open WebUI? Provider charges may apply.');
 return provider!=='gemini'||gmConfirm('Cloud access','Allow '+what+' to be sent to configured cloud providers via Open WebUI? Provider charges may apply.');
}
const newGMAnswers=()=>({language:gmPreference('language'),provider:gmPreference('provider')});
function gmIcon(name){
 const paths={export:'M12 15V3m-5 5 5-5 5 5M4 16v5h16v-5',import:'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',settings:'M4 6h16M4 12h16M4 18h16M8 3v6m8 0v6m-6 0v6',add:'M12 4v16M4 12h16',folder:'M3 7h7l2 3h9v10H3z',file:'M5 3h10l4 4v14H5zM14 3v5h5M8 12h8m-8 4h6',book:'M12 6Q7 3 3 5v15q4-2 9 1 5-3 9-1V5q-4-2-9 1v15',right:'m10 5 7 7-7 7',back:'M20 12H4m7-7-7 7 7 7',up:'m6 15 6-6 6 6',down:'m6 9 6 6 6-6',listen:'M3 10v4h4l5 4V6l-5 4H3zm13-1a5 5 0 0 1 0 6m2-8a8 8 0 0 1 0 10',stop:'M6 6h12v12H6z'};
 return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+(paths[name]||'')+'"/></svg>';
}
function gmCover(value){return typeof value==='string'&&value.length<=180000&&/^data:image\/jpeg;base64,[a-z0-9+/=]+$/i.test(value)?'<img alt="" class="gm-cover" src="'+value+'">':''}
function coverField(x){
 return '<label>Cover image (optional) · JPEG or PNG<input type="file" data-setting-cover accept="image/jpeg,image/png"></label>'+
 (gmCover(x.cover)?'<div class="gm-cover-edit">'+gmCover(x.cover)+libraryButton('remove-cover','','Remove cover')+'</div>':'');
}
async function readCover(x,file){
 if(!file||ui.uploading)return;
 ui.uploading=true;
 try{
  if(!['image/jpeg','image/png'].includes(file.type)||file.size>8*1024*1024)throw Error();
  const bitmap=await createImageBitmap(file);
  try{
   const scale=Math.min(1,640/Math.max(bitmap.width,bitmap.height));
   const cv=document.createElement('canvas');cv.width=Math.max(1,Math.round(bitmap.width*scale));cv.height=Math.max(1,Math.round(bitmap.height*scale));
   const ctx=cv.getContext('2d');ctx.fillStyle='#101b28';ctx.fillRect(0,0,cv.width,cv.height);ctx.drawImage(bitmap,0,0,cv.width,cv.height);
   const image=cv.toDataURL('image/jpeg',.72);if(!gmCover(image))throw Error();
   x.cover=image;ui.msg=null;
  }finally{bitmap.close()}
 }catch{ui.msg={bad:1,t:'Choose a readable JPEG or PNG under 8 MB.'}}
 finally{ui.uploading=false;render()}
}
function useWorld(id){
 const prefs=changes(id);
 if(prefs.name)Object.assign(quick,{tone:prefs.tone,duration:prefs.duration,lines:prefs.lines,veils:prefs.veils});
}
// The picture of a game, an era or a period; a setting's own cover stands in until there is one.
const coverOf=id=>changes(id).cover||settingsList().find(x=>x.id===id)?.cover;
function gameBanner(world,era,period,own=coverOf(world),large=false){
 if(!window.viAppearance.get().pictures)return '';
 return '<span class="gm-banner">'+gmPictures.html({world,era,period},{large,cover:own})+'</span>';
}
let selectedDefaults=false;
function launchBar(){
 if(!selectedDefaults){useWorld(quick.world);selectedDefaults=true}
 const choices=worldOptions();
 if(!choices.some(row=>row[0]===quick.world))quick.world=choices[0]?.[0]||'custom';
 return '<section class="gm-card gm-launch" aria-label="Game settings"><h3>Game settings</h3>'+
 '<label>Setting<select data-quick="world">'+opt(choices,quick.world)+'</select></label>'+
 gameBanner(quick.world)+
 '<div class="gm-row gm-launch-pair"><label>Tone<select data-quick="tone">'+opt(tones,quick.tone)+'</select></label>'+
 '<label>Length<select data-quick="duration">'+opt(durations,quick.duration)+'</select></label></div>'+
 '<label>Default narrator<select data-gm-default="provider">'+opt(narratorList,gmPreference('provider'))+'</select></label>'+
 '<label>Default language<select data-gm-default="language">'+opt(gmPrefs.language.map(v=>[v,v]),gmPreference('language'))+'</select></label>'+
 gmProfilePicker(false)+'<label>Auto routing<select data-gm-routing>'+opt([['cloud','Cloud first'],['local','Local first'],['local-only','Local only']],gmAutoOrder())+'</select></label>'+
 '<label>Narration audio<select data-gm-default="speech">'+opt([['manual','Read aloud on demand'],['off','Disabled']],gmPreference('speech'))+'</select></label>'+
 '<small class="gm-muted">Narrator and language defaults apply to new games. Profile, routing and audio are global. Choose the model and rules in your campaign.</small>'+
 '<div class="gm-row gm-pictures-link"><button class="gm-btn" data-act="pictures-open">Pictures</button></div>'+
 '<h4>Star Wars · Old Republic</h4><div class="gm-row"><button class="gm-btn" data-act="contexts-open">Starting situations</button><button class="gm-btn" data-act="exam-open">Test narrators</button></div>'+
 '</section>';
}
const eras=[
 ['Old Republic','From the Mandalorian advance to a fragile peace with the Sith, wars divide the Jedi and turn yesterday’s allies into enemies.'],
 ['Galactic Republic','From the first frontier beacons to the battlefields of the Clone Wars, the Jedi struggle to hold a changing Republic together.'],
 ['Galactic Empire','Star Destroyers loom over occupied worlds. A forged pass, a quiet act of defiance or a single betrayal can decide the fate of a rebel cell.'],
 ['New Republic','The Empire has fallen, but its warlords still control distant systems. On the frontier, fragile alliances hold a new government together.']
];
// Species told by the three Old Republic dossiers. Each period adds one of its own.
const oldSpecies=['Human',"Twi'lek",'Cathar','Zabrak','Rodian','Duros','Ithorian','Arkanian','Snivvian','Wookiee','Droid'];
const periods=[
 {name:'Mandalorian Wars',dates:'3976–3960 BBY',dossier:'starwars-mandalorian-wars',species:[...oldSpecies,'Taung'],
 agent:{name:'Information Broker',summary:'Buy, verify and sell what others hide.'},
 context:"The Mandalorian Neo-Crusaders, led by Mandalore the Ultimate, sweep across the Outer Rim. The Republic is overwhelmed, and the Jedi Council holds back, fearing the Dark Side's influence.",
 atmosphere:"Total, brutal, and desperate warfare. A deep moral rift divides the Jedi loyal to the Council (urging caution) from the Revanchists, led by Revan and Malak, who shatter dogma to save the galaxy."},
 {name:"Revan's Empire",dates:'3959–3956 BBY',dossier:'starwars-revans-empire',species:[...oldSpecies,'Taung'],
 agent:{name:'Double Agent',summary:'Live under a name both sides trust, and choose who hears the truth.'},
 context:"One year after the Mandalorian defeat, Revan and Malak return from the Unknown Regions… as Sith Lords. They bring a massive fleet and turn a large portion of Republic veterans against their own government.",
 atmosphere:"An exhausted galaxy, barely recovered from one war, plunged straight back into chaos. The enemy is no longer a foreign invader, but former allies, friends, and Jedi protectors. It is an era of paranoia, betrayal, and colossal naval battles."},
 {name:'Galactic Cold War',dates:'3653–3642 BBY',dossier:'starwars-galactic-cold-war',species:[...oldSpecies,'Chiss'],
 context:"Three hundred years after Revan, a Sith Empire hidden for centuries strikes the Republic and sacks Coruscant. A fragile truce (the Treaty of Coruscant) freezes the frontlines, splitting the galaxy between two superpowers.",
 atmosphere:"More politicized, peace is a facade: spies, smugglers, bounty hunters, and rogue factions thrive in the gray zones, while the Jedi and Sith Academies rebuild full armies."}
];
periods.push(...[{"era": 1, "name": "The High Republic", "dates": "c. 382–228 BBY", "classes": ["nihil_marauder", "jedi", "hunter", "republic_pathfinder", "bounty_hunter", "smuggler"], "context": "Republic Pathfinders chart hyperspace lanes alongside the Jedi. In the later frontier years, the Nihil turn those routes into weapons. For the main Nihil conflict, start around 232–228 BBY.", "atmosphere": "A beacon comes online and a hundred worlds feel closer. Then the first distress call reaches it."}, {"era": 1, "name": "The Galactic Crisis", "dates": "24–22 BBY", "classes": ["dark_jedi", "jedi", "separatist_agent", "republic_agent", "thief", "mechanic", "bounty_hunter", "smuggler"], "context": "Count Dooku rallies systems to leave the Republic. As the Senate debates an army, the Jedi shuttle between failing negotiations, unaware of the Sith design behind the crisis.", "atmosphere": "In the Senate corridors, a missing witness can cost a sector its peace. Every delegation has a price and someone is keeping receipts."}, {"era": 1, "name": "The Clone Wars", "dates": "22–19 BBY", "classes": ["dark_jedi", "jedi", "separatist_agent", "clone_trooper", "thief", "mechanic", "bounty_hunter", "smuggler"], "context": "After Geonosis, Jedi generals lead clone troops against Separatist droid armies. Neutral systems face pressure from both sides as emergency powers reshape the Republic.", "atmosphere": "Gunships skim the rooftops. The clones know each other by name, and every order to hold the line costs someone a friend."}, {"era": 2, "name": "The Imperial Consolidation", "dates": "19–5 BBY", "classes": ["inquisitor", "jedi_survivor", "isb_agent", "partisan_fighter", "thief", "mechanic", "bounty_hunter", "smuggler"], "context": "Order 66 has scattered the surviving Jedi. The Empire phases out clone units, hunts Separatist holdouts and brings independent worlds under military rule.", "atmosphere": "Old uniforms disappear overnight. A chain code, an overheard name or a familiar lightsaber hilt can bring the authorities to your door."}, {"era": 2, "name": "The Age of Rebellion", "dates": "5–0 BBY", "classes": ["inquisitor", "force_sensitive", "isb_agent", "rebel_spy", "thief", "mechanic", "bounty_hunter", "smuggler"], "context": "Isolated resistance cells begin to coordinate. As the Rebel Alliance takes shape, evidence of a secret Imperial weapons project surfaces piece by piece.", "atmosphere": "A stolen manifest changes hands in a crowded market. Somewhere above, a fleet is waiting for one coded signal."}, {"era": 2, "name": "The Galactic Civil War", "dates": "0–5 ABY", "classes": ["inquisitor", "force_sensitive", "isb_agent", "rebel_fighter", "thief", "mechanic", "bounty_hunter", "smuggler"], "context": "Yavin proves the Empire can bleed. The Alliance fights to keep its bases hidden until Endor fractures Imperial command in 4 ABY. The war reaches Jakku a year later. Treat an Inquisitor as a rare surviving operative.", "atmosphere": "Hope travels faster than the fleet. Every liberated port risks retaliation, and every evacuation is a race against the next blockade."}, {"era": 3, "name": "The Imperial Remnant", "dates": "5–9 ABY", "classes": ["dark_cultist", "jedi_apprentice", "death_trooper", "ranger", "thief", "mandalorian", "bounty_hunter", "smuggler"], "context": "After Jakku and the Galactic Concordance, Imperial commanders carve out hidden strongholds. The New Republic pursues fugitives while local governors quietly bargain with them.", "atmosphere": "A peace treaty hangs in the customs office. Outside, the same soldiers collect the toll beneath a different flag."}, {"era": 3, "name": "The Outer Rim Frontier", "dates": "9–12 ABY", "classes": ["dark_cultist", "jedi_apprentice", "death_trooper", "ranger", "thief", "mandalorian", "bounty_hunter", "smuggler"], "context": "New Republic patrols cover vast distances with too few ships. Syndicates, Mandalorian clans and independent settlements negotiate their own uneasy borders.", "atmosphere": "A lonely landing pad, a cantina full of witnesses and a bounty nobody wants to claim. Your reputation usually arrives first."}, {"era": 3, "name": "The First Order", "dates": "c. 28–34 ABY", "classes": ["trooper", "jedi", "spy", "ranger", "thief", "mechanic", "bounty_hunter", "smuggler"], "context": "As the Senate divides, the First Order emerges from the Unknown Regions. Leia builds the Resistance to investigate its growing military reach. A Jedi after the destruction of Luke’s temple must be an isolated survivor or independent student.", "atmosphere": "Cargo records vanish and border posts fall silent. In the capital, diplomats still insist the peace will hold."}]);
// Compare names: a hosted game keeps a copy of the era, not the same object.
const availablePeriods=f=>f.setting||f.system?[]:periods.filter(p=>eras[p.era||0][0]===f.era?.[0]);
const pathsByWorld={
 middle:[
 ['The Fall of Arthedain','T.A. 1974–1975','The Witch-king has taken Fornost. Refugees flee across the ice while Lindon waits for sails from Gondor. A winter journey through a kingdom losing its roads, its records and its king.','west'],
 ['The Long Twilight','T.A. 2965–2977','Bard’s Dale trades with Erebor again, but the forest paths are closing. Carry news between scattered hearths, bargain for shelter and learn what stirs behind the walls of Dol Guldur.','wild'],
 ['The War of the Ring','T.A. 3018–3019','The Nine ride abroad. As the great hosts gather, an unguarded bridge or a warning delivered at dawn could save a village the chronicles will never mention.','ring']],
 cyberpunk:[
 ['Blade Runner','Los Angeles · 2037','Rain washes the ash off the towers of the Wallace Corporation. A Nexus-9 can carry a badge and a childhood that belongs to someone else. Work a case across crowded precincts and abandoned districts. Decide what evidence to put on record.','br'],
 ['Night City','2077','The corporations own the skyline. Below it, fixers trade in favors, ripperdocs install second chances and every crew wants a way into the Afterlife. Take a contract, choose your approach and live with the fallout.','nc']]
};
const systems={
 me:{names:['Strength','Heart','Wits'],values:[6,5,3],min:2,max:7,die:12,dc:[8,10,12,14,16,18],money:'Silver pennies',pressure:'Shadow',
 skills:'melee:0 archery:2 travel:0 healing:1 courage:1 persuasion:1 lore:2 perception:2 stealth:2',
 rules:'Vi rules · d12 + attribute + training. Trained heroes add a d6. A failed story check adds Shadow and advances Peril. At 3 Shadow you suffer −1. A successful Courage check lifts one Shadow. Combat failure costs 2 Endurance.',
 roles:[
 ['Warden',0,'melee travel','Spear|Round shield','Hold a crossing or escort travellers.'],
 ['Scholar',2,'lore healing','Herb pouch|Old maps','Read old scripts and tend wounds.'],
 ['Champion',0,'melee courage','Long sword|Mail','Stand firm when others falter.'],
 ['Messenger',1,'persuasion travel','Sealed letters|Travel cloak','Carry news and win an audience.'],
 ['Scout',2,'archery stealth','Bow|Hunting knife','Move unseen and pick out a distant target.'],
 ['Counsellor',1,'courage persuasion','Staff|Token of friendship','Rally a company and settle disputes.']]},
 br:{names:['Strength','Agility','Intelligence','Empathy'],values:[5,4,3,2],min:2,max:5,die:6,dc:[7,9,11,13,15,17],money:'Chinyen',pressure:'Stress',
 skills:'melee:0 firearms:1 stealth:1 driving:1 investigation:2 forensics:2 technology:2 empathy:3 interrogation:3',
 rules:'Vi noir rules · 2d6 + attribute + training. Failure adds Stress and advances Exposure. At 3 Stress take −1. Successful Empathy eases one Stress. Failed combat costs 2 HP. A failed investigation still reveals a lead at a price.',
 roles:[
 ['Blade Runner',1,'firearms investigation','Blaster|Spinner pass','Track a suspect across precinct boundaries.'],
 ['Analyst',2,'forensics technology','ESPER terminal|Evidence kit','Reconstruct a scene from damaged records.'],
 ['Interrogator',3,'interrogation empathy','Recorder|Case files','Test testimony without assuming guilt.'],
 ['Enforcer',0,'melee firearms','Protective vest|Sidearm','Protect witnesses during an extraction.'],
 ['Street Contact',3,'stealth empathy','Burner handset|Forged papers','Find safe passage through the underground.'],
 ['Memory Specialist',2,'investigation technology','Memory reader|Optical archive','Trace the origin of an implanted memory.']]},
 nc:{names:['Body','Reflexes','Technical Ability','Intelligence','Cool'],values:[6,5,4,4,3],min:3,max:6,die:10,dc:[7,9,11,13,15,17],money:'Eurodollars',pressure:'Heat',
 skills:'melee:0 athletics:0 firearms:1 driving:1 engineering:2 explosives:2 quickhacking:3 breach:3 persuasion:4 stealth:4',
 rules:'2077 build · start at 3 and allocate 7 points, maximum 6. Vi checks use d10 + attribute + training. A failed story check raises Heat and Exposure. At 3 Heat take −1. Successful Stealth drops Heat by one. Combat failure costs 2 HP. Quickhacking requires a cyberdeck.',
 roles:[
 ['Solo',0,'melee athletics','Gorilla Arms|Armoured jacket','Break through obstacles and fight up close.'],
 ['Netrunner',3,'quickhacking breach','Cyberdeck|Optical scanner','Breach a local subnet and deploy quickhacks.'],
 ['Techie',2,'engineering explosives','Toolkit|EMP grenade','Rewire a device or improvise a distraction.'],
 ['Gunslinger',1,'firearms driving','Power pistol|Kerenzikov','Shoot on the move and escape a tail.'],
 ['Fixer',4,'persuasion stealth','Encrypted shard|Smartphone','Negotiate a contract and disappear quietly.'],
 ['Shinobi',1,'melee stealth','Katana|Optical camo','Cross a guarded floor without raising the alarm.']]}
};
pathsByWorld.dnd=[
 ['AD&D 2e · 2.5 style','Sword Coast · 1368–1369 DR','Iron breaks in the hands of caravan guards. Merchants hoard sound steel and Amnian patrols mass along the border. Follow the coast south as the guilds of Athkatla trade secrets for favours.','ad2'],
 ['D&D 3.5','Neverwinter · 1374 DR','In the wake of war with Luskan, Neverwinter needs builders, scouts and discreet agents. Beyond its walls the Mere of Dead Men is stirring, and old Illefarn ruins draw rival expeditions.','dd35'],
 ['D&D 5e','Baldur’s Gate · 1492 DR','Refugees crowd the roads from Elturel. The Flaming Fist guards the gates while rival patriars, cults and smugglers compete for power along the Chionthar.','dd5']
];
const classicRaces=['Human','Dwarf','Elf','Gnome','Half-Elf','Half-Orc','Halfling'];
const diceRaces={ad2:classicRaces,dd35:[...classicRaces,'Aasimar','Tiefling','Drow','Duergar','Deep Gnome','Wood Elf','Sun Elf','Strongheart Halfling'],dd5:[...classicRaces,'Dragonborn','Drow','Githyanki','Tiefling']};
const diceRoles={
 Fighter:[0,10,'athletics perception','Longsword|Chain mail|Shield','Hold the line with armour and steel.'],
 Ranger:[1,10,'survival archery','Longbow|Leather armour|Shortsword','Track prey and strike from cover.'],
 Paladin:[0,10,'persuasion religion','Longsword|Chain mail|Holy symbol','Defend a sworn oath and confront the undead.'],
 Barbarian:[0,12,'athletics survival','Greataxe|Hide armour','Break enemy lines in a rage.'],
 Bard:[5,8,'performance persuasion','Lute|Rapier|Leather armour','Turn song and gossip into influence.'],
 Cleric:[4,8,'religion healing','Mace|Scale mail|Holy symbol','Channel divine magic and tend the wounded.'],
 Druid:[4,8,'survival healing','Quarterstaff|Leather armour|Mistletoe','Read the wild and call on nature.'],
 Monk:[1,8,'athletics stealth','Quarterstaff|Robes','Fight unarmed with discipline and speed.'],
 Rogue:[1,8,'stealth locks','Shortsword|Leather armour|Thieves’ tools','Scout ahead and disable traps.'],
 Wizard:[3,6,'arcana investigation','Spellbook|Quarterstaff|Robes','Study spells and decipher ancient wards.'],
 Sorcerer:[5,6,'arcana persuasion','Dagger|Arcane focus','Shape magic through innate power.'],
 Warlock:[5,8,'arcana deception','Arcane focus|Leather armour','Draw power from a dangerous pact.']
};
diceRoles.Thief=diceRoles.Rogue;diceRoles.Mage=diceRoles.Wizard;
diceRoles.Illusionist=[3,4,'arcana deception','Spellbook|Dagger','Weave illusions and misdirection.'];
const classicClasses={Human:'Fighter Ranger Paladin Barbarian Bard Cleric Druid Monk Thief Mage Sorcerer',Dwarf:'Fighter Barbarian Cleric Thief',Elf:'Fighter Ranger Thief Mage Sorcerer',Gnome:'Fighter Cleric Thief Illusionist','Half-Elf':'Fighter Ranger Bard Cleric Druid Thief Mage Sorcerer','Half-Orc':'Fighter Barbarian Cleric Thief',Halfling:'Fighter Cleric Thief'};
const isDn=key=>['ad2','dd35','dd5'].includes(key);
const narrativeModes={free20:['d20',20,[6,9,12,15,18,21]],free10:['d10',10,[4,6,8,10,12,14]],free6:['2d6',6,[5,7,9,11,13,15]]};
const skillList='melee:0 athletics:0 archery:1 stealth:1 locks:1 endurance:2 arcana:3 investigation:3 religion:3 perception:4 survival:4 healing:4 persuasion:5 deception:5 performance:5';
for(const key of Object.keys(diceRaces)){
 const old=key==='ad2',third=key==='dd35';
 const names=old?[...new Set(Object.values(classicClasses).join(' ').split(' '))]:Object.keys(diceRoles).slice(0,12);
 systems[key]={names:['Strength','Dexterity','Constitution','Intelligence','Wisdom','Charisma'],values:[15,14,13,12,10,8],min:8,max:third||old?18:15,die:20,money:'Gold',pressure:'Danger',skills:skillList,
 dc:old?[12,11,10,9,8,7]:[5,8,12,15,20,25],
 rules:'Vi adaptation · Level 1. '+(old?'Attacks need d20 + bonus ≥ THAC0 − enemy AC. Lower AC is better. Other checks roll at or under the adjusted ability on d20.':third?'Attack with d20 + base attack + ability vs AC. Trained skills add 4 ranks. Fortitude, Reflex and Will use class saves.':'Attack with d20 + ability + 2 proficiency vs AC. Trained skills add 2. Advantage and disadvantage keep the higher or lower d20.')+' Story attacks target a single foe. A survivor retaliates. Other failures advance danger. Spells, travel and features are adjudicated by the GM.',
 roles:names.map(n=>{const [i,,skills,gear,t]=diceRoles[n];return [n,i,skills,gear,t]})};
}
for(const [id,[label,die,dc]] of Object.entries(narrativeModes)){
 systems[id]={names:['Might','Agility','Mind','Presence'],values:[4,3,2,1],min:1,max:5,die,dc,money:'Funds',pressure:'Pressure',
 skills:'melee:0 athletics:0 ranged:1 stealth:1 investigation:2 technology:2 perception:2 persuasion:3 deception:3 empathy:3',
 rules:label+' + attribute + training vs difficulty. A failed story roll increases pressure. At 3 pressure take −1. A successful Empathy check relieves one point.',roles:[]};
}

for(const [key,r] of Object.entries(systems)){
 r.skills=r.skills.split(' ').map(pair=>{const [id,i]=pair.split(':');return {id,name:id[0].toUpperCase()+id.slice(1),attr:r.names[i]}});
 r.dc=Object.fromEntries(Object.keys(PACK.dc).map((k,i)=>[k,r.dc[i]]));
 r.items=[...new Set(r.roles.flatMap(row=>row[3].split('|')))].map(name=>({name,id:'custom:'+name}));
 r.classes=r.roles.map(([name,primary,skills,gear,summary],i)=>{
  const id=key+'_'+i;
  AR.push({id,name,primary,oldOnly:true,summary,trait:{id,name:'Specialty',text:summary},gear:gear.split('|').map(v=>'custom:'+v),skill_ranks:Object.fromEntries(skills.split(' ').map(v=>[v,2]))});
  return id;
 });
}
const {validateStar,combatLoss,profile,gear,validateProfile,effectiveAC,protection,tickCover,coverBonus,checks,mod,guard,preset,newSheet,weapon,diceTarget,exchange,canRoll,rollCheck,describeCheck,customRoll,actionRoll}=
 globalThis.ViGmRules.create({PACK,systems,PRIO,arch,item,isDn,fmt});
// Older D&D sheets already include their starting armor in AC.
function restoreLoadout(sh){
 if(!sh||!isDn(sh.system)||sh.baseProtection!=null||!Array.isArray(sh.inv))return;
 const initial=arch(sh.arch);
 if(initial.id!==sh.arch)return;
 sh.worn={...sh.worn};
 for(const id of initial.gear){
  const spec=gear(sh,id);
  if(spec.guard&&sh.inv.some(i=>i.id===id&&i.qty>0))sh.worn[spec.kind]??=id;
 }
 sh.baseProtection=protection(sh);
}
for(const c of S.campaigns){
 restoreLoadout(c.sheet);
 for(const player of c.hostPlayers||[])restoreLoadout(player.sheet);
}
function pointCost(key,n){
 if(key==='dd5')return [0,1,2,3,4,5,7,9][n-8];
 if(key==='dd35')return prices[n-8];
 return n-systems[key].min;
}
function ancestry(f){
 const names=systems[f.system].names;
 if(f.system==='dd5'){
  const high=f.plusTwo||names[arch(f.arch).primary],other=f.plusOne&&f.plusOne!==high?f.plusOne:'Constitution';
  return {[high]:2,[other===high?'Dexterity':other]:1};
 }
 const old=f.system==='ad2',n=old?1:2;
 const shifts={Dwarf:[2,5],Elf:[1,2],Halfling:[1,0],Gnome:[old?3:2,old?4:0],'Half-Orc':[0,3],Drow:[1,2],'Wood Elf':[0,3],'Sun Elf':[3,2],Tiefling:[1,5],Duergar:[2,5],'Strongheart Halfling':[1,0]};
 const pair=shifts[f.species];
 const changes=pair?{[names[pair[0]]]:n,[names[pair[1]]]:-n}:{};
 if(f.species==='Half-Orc')Object.assign(changes,old?{Constitution:1,Intelligence:-2}:{Charisma:-2});
 if(f.species==='Aasimar')Object.assign(changes,{Wisdom:2,Charisma:2});
 if(f.species==='Tiefling')changes.Intelligence=2;
 if(f.species==='Drow')Object.assign(changes,{Charisma:2,Intelligence:2});
 if(f.species==='Deep Gnome')Object.assign(changes,{Dexterity:2,Wisdom:2,Strength:-2,Charisma:-4});
 return changes;
}
function diceSheet(f){
 const sh=realmSheet(f),n=arch(f.arch).name,old=f.system==='ad2',third=f.system==='dd35';
 sh.baseScores={...sh.scores};
 for(const [k,v] of Object.entries(ancestry(f)))sh.scores[k]+=v;
 sh.attrs=Object.fromEntries(Object.entries(sh.scores).map(([k,v])=>[k,Math.floor((v-10)/2)]));
 const a=sh.attrs,war=['Fighter','Ranger','Paladin','Barbarian'].includes(n);
 const hd=(old?{Mage:4,Thief:6,Bard:6,Sorcerer:4}:third?{Wizard:4,Sorcerer:4,Warlock:6,Rogue:6,Bard:6,Ranger:8}:{})[n]||diceRoles[n]?.[1]||8;
 sh.hp=sh.hpMax=Math.max(1,hd+(old?Math.max(-1,sh.scores[profile(sh).hpAttr]-14):a[profile(sh).hpAttr]));
 const heavy=['Fighter','Paladin'].includes(n),leather=sh.inv.some(i=>i.id.includes('Leather'));
 const dex=profile(sh).defAttr;
 sh.ac=old?(heavy?4:leather?8:n==='Cleric'?6:10)-Math.max(0,sh.scores[dex]-14):third?(heavy?17:leather?12:n==='Cleric'?14:10)+Math.min(heavy?2:6,a[dex]):heavy?18:n==='Cleric'?14+Math.min(2,a[dex]):(leather?11:10)+a[dex];
 sh.worn={};
 for(const i of sh.inv){const spec=gear(sh,i.id);if(spec.guard)sh.worn[spec.kind]=i.id}
 sh.baseProtection=protection(sh);
 sh.bab=old?0:third?Number(war):2;
 sh.thac0=old?20:undefined;
 sh.damage=['Mage','Illusionist','Sorcerer','Wizard'].includes(n)?4:war?8:6;
 if(third)for(const id in sh.skills)sh.skills[id]*=profile(sh).training/2;
 if(third){
 sh.skills.fortitude=war||['Cleric','Druid','Monk'].includes(n)?2:0;
 sh.skills.reflex=['Bard','Rogue','Monk','Ranger'].includes(n)?2:0;
 sh.skills.will=['Bard','Wizard','Sorcerer','Druid','Monk','Warlock','Cleric'].includes(n)?2:0;
 }
 return sh;
}
systems.dd35.skills.push({id:'fortitude',name:'Fortitude',attr:'Constitution'},{id:'reflex',name:'Reflex',attr:'Dexterity'},{id:'will',name:'Will',attr:'Wisdom'});
const templateFields={
 name:['Setting name',60,'Name your world'],period:['Period / place',80,'Year, city or alternate timeline'],description:['World & atmosphere',1600,'What is normal here? What has just changed?'],stakes:['Factions & conflict',600,'Who wants what, and who stands in their way?'],opening:['Opening premise',500,'Optional. Leave blank for the GM to decide.'],rules:['GM instructions & house rules',1500,'Powers, limits, social customs and consequences. The GM interprets this text. Dice and HP use the controls below.'],origins:['Origins / species',400,'Comma-separated, e.g. Human, Android'],money:['Currency',24,'Funds'],lines:['Lines · exclude',500,'Never include…'],veils:['Veils · offscreen',500,'Fade to black…']
};
const settingsList=()=>Array.isArray(S.settings)?S.settings:[];
const cloneData=x=>JSON.parse(JSON.stringify(x));
function blankRole(name=''){return {name,description:'',focus:'Mind',skill:'investigation',gear:''}}
function newSetting(world){
 const starter={scifi:['Sci-fi','A frontier of scattered colonies, long delays and fragile supply lines.'],mystery:['Mystery','A close-knit town where every witness is protecting someone.'],horror:['Horror','An isolated community. Something impossible has become routine.']}[world]||['',''];
 return {name:starter[0],period:'',description:starter[1],stakes:'',opening:'',rules:'',origins:'Human',money:'Funds',lines:quick.lines,veils:quick.veils,system:'free20',level:'moderate',cost:'1',tone:quick.tone,duration:quick.duration,roles:[blankRole('Investigator')]};
}
function editorView(){
 const x=ui.template;
 const field=k=>{
  const [label,max,hint]=templateFields[k],attrs='data-template="'+k+'" maxlength="'+max+'" placeholder="'+esc(hint)+'"';
  return '<label>'+label+(['name','description'].includes(k)?' *':'')+(max>200?'<textarea '+attrs+' rows="'+(max>=1000?4:2)+'">'+esc(x[k])+'</textarea>':'<input '+attrs+' value="'+esc(x[k])+'">')+'</label>';
 };
 const select=(k,label,list)=>'<label>'+label+'<select data-template="'+k+'">'+opt(list,x[k])+'</select></label>';
 const role=(a,i)=>{
  const attrs=k=>'data-job="'+i+'" data-field="'+k+'"';
  return `<fieldset><legend>Class ${i+1}</legend><label>Name *<input ${attrs('name')} maxlength="45" value="${esc(a.name)}"></label>
  <label>Special ability & limits<textarea rows="2" ${attrs('description')} maxlength="320">${esc(a.description)}</textarea></label>
  <div class="gm-row"><label>Primary attribute<select ${attrs('focus')}>${opt(systems.free20.names.map(n=>[n,n]),a.focus)}</select></label>
  <label>Training +2<select ${attrs('skill')}>${opt(systems.free20.skills.map(s=>[s.id,s.name]),a.skill)}</select></label></div>
  <label>Starting items · comma-separated<input ${attrs('gear')} maxlength="240" value="${esc(a.gear)}"></label>
  ${x.roles.length>1?'<button class="gm-btn" data-act="remove-job" data-id="'+i+'">Remove class</button>':''}</fieldset>`;
 };
 return `<div class="gm-top"><button class="gm-btn" data-act="home">← Campaigns</button><h2>${x.id?'Edit setting':'Add setting'}</h2>${x.id?'':libraryButton('instant','','Quick setting')}</div>
 <div class="gm-setting-grid"><section class="gm-card gm-form"><h3>World</h3>${['name','period','description','stakes','opening','origins','money'].map(field).join('')}${coverField(x)}</section>
 <section class="gm-card gm-form"><h3>Rules & pacing</h3>
 <div class="gm-row">${select('system','Dice',Object.entries(narrativeModes).map(([id,v])=>[id,v[0]]))}${select('level','Default difficulty',Object.entries(systems[x.system].dc).map(([k,v])=>[k,dcLabel(k)+' · '+v]))}${select('cost','HP lost on failure',[0,1,2,3].map(n=>[n,String(n)]))}</div>
 <small>${systems[x.system].rules} The HP cost applies to player story checks only.</small>
 <div class="gm-row">${select('tone','Tone',tones)}${select('duration','Length',durations)}</div>${field('rules')}<label>Starting situations · one per line<textarea data-template="contexts" maxlength="12000" rows="4" placeholder="One is drawn for each new game. Optional.">${esc(x.contexts||'')}</textarea></label>${atlasField(x)}</section>
 <section class="gm-card gm-form"><h3>Playable classes</h3>${x.roles.map(role).join('')}<button class="gm-btn" data-act="add-job"${disabled(x.roles.length>=20)}>+ Add class</button></section></div>
 <div class="gm-setting-actions">${msg()}<div class="gm-row"><button class="gm-btn" data-act="try-setting">Play once</button><button class="gm-btn primary" data-act="save-setting">${x.id?'Save changes':'Save setting'}</button>${libraryButton('home','','Cancel')}<small>Saved settings appear on this device. Existing sessions keep their own rules.</small></div></div>`;
}
function validSetting(x){
 const r=systems.free20;
 return x&&Object.hasOwn(narrativeModes,x.system)&&Object.hasOwn(PACK.dc,x.level)&&['0','1','2','3'].includes(x.cost)&&tones.some(a=>a[0]===x.tone)&&durations.some(a=>a[0]===x.duration)&&
 Object.entries(templateFields).every(([k,[,max]])=>typeof x[k]==='string'&&x[k].length<=max)&&(x.contexts===undefined||typeof x.contexts==='string'&&x.contexts.length<=12000)&&x.name.trim()&&x.description.trim()&&Array.isArray(x.roles)&&x.roles.length>0&&x.roles.length<=20&&
 x.roles.every(a=>a&&typeof a.name==='string'&&a.name.trim()&&a.name.length<=45&&typeof a.description==='string'&&a.description.length<=320&&typeof a.gear==='string'&&a.gear.length<=240&&r.names.includes(a.focus)&&r.skills.some(s=>s.id===a.skill))&&new Set(x.roles.map(a=>a.name.trim().toLowerCase())).size===x.roles.length;
}
let lastSituation='';
const entries=t=>t.split(',').map(x=>x.trim()).filter(Boolean);
function startSetting(x){
 const setting=cloneData(x),lines=(setting.contexts||'').split('\n').map(t=>t.trim()).filter(Boolean);
 // One starting situation per game, never the same twice in a row.
 if(lines.length){
  const fresh=lines.filter(t=>t!==lastSituation),pick=(fresh.length?fresh:lines)[Math.floor(Math.random()*(fresh.length||lines.length))];
  lastSituation=pick;setting.opening=[setting.opening,pick].filter(Boolean).join(' ');
 }
 ui.hero={world:'custom',setting,system:x.system,name:'',arch:'job0',era:[x.name,x.period||'Custom adventure',x.description],species:entries(x.origins)[0]||'Human',answers:{...newGMAnswers(),period:x.period||'Custom adventure',tone:setting.tone||quick.tone,duration:setting.duration||quick.duration}};
 const kept=ui.kept;ui.kept=null;
 if(kept&&kept.setting.id===x.id){
  const {setting:_,era,system,roleChosen,ready,...mine}=kept;
  Object.assign(ui.hero,mine,{answers:{...ui.hero.answers,...kept.answers,period:ui.hero.answers.period}});
  if(!classesFor(ui.hero).some(a=>a.id===ui.hero.arch))ui.hero.arch='job0';
  fitSpecies(ui.hero);
 }
 ui.view='new';ui.express=false;render();
}
function jobList(f){
 return f.setting.roles.map((job,i)=>({id:'job'+i,name:job.name,summary:job.description||'Training · '+job.skill,primary:systems.free20.names.indexOf(job.focus),gear:entries(job.gear).map(x=>'custom:'+x),skill_ranks:{[job.skill]:2}}));
}
const selectedRole=f=>f.setting&&f.arch!=='custom'?jobList(f).find(a=>a.id===f.arch):periodClass(f,arch(f.arch));
function settingAction(a,id){
 const found=settingsList().find(x=>x.id===id);
 if(a==='use-setting'&&found)return startSetting(found);
 if(a==='add-setting'||a==='edit-setting'){
  ui.template=found?cloneData(found):newSetting();ui.view='setting';
 }else if(a==='delete-setting'&&found){
  if(!gmConfirm('Remove setting','Remove '+found.name+'? Saved campaigns will stay playable.'))return;
  const old=S.settings;S.settings=old.filter(x=>x.id!==id);if(!save())S.settings=old;
  if(quick.world===id)quick.world='custom';
 }else if(a==='add-job'&&ui.template.roles.length<20)ui.template.roles.push(blankRole());
 else if(a==='remove-job'&&ui.template.roles.length>1)ui.template.roles.splice(Number(id),1);
 else if(a==='save-setting'||a==='try-setting'){
  const x=cloneData(ui.template);
  if(!validSetting(x)){ui.msg={bad:true,t:'Enter a setting name, a description and a unique name for every class.'};render();return}
  x.name=x.name.trim();
  if(a==='try-setting')return startSetting(x);
  const old=settingsList();
  if(old.some(y=>y.id!==x.id&&y.name.toLowerCase()===x.name.toLowerCase())){ui.msg={bad:true,t:'Choose a different setting name.'};render();return}
  x.id=x.id||'set_'+uid();
  S.settings=[...old.filter(y=>y.id!==x.id),x];
  if(!save()){S.settings=old;render();return}
  quick.world=x.id;ui.view='home';
 }
 render();
}

function origins(f){
 if(f.setting)return entries(f.setting.origins).length?entries(f.setting.origins):['Human'];
 if(isDn(f.system))return diceRaces[f.system];
 return ({west:['Dúnadan of Arthedain','Elf of Lindon','Dwarf of the Blue Mountains','Hobbit of the Shire','Man of Gondor'],
 wild:['Barding','Beorning','Woodman','Dwarf of Erebor','Elf of Mirkwood','Hobbit of the Shire'],
 ring:['Dúnadan of the North','Man of Gondor','Rider of Rohan','Elf of Lórien','Hobbit of the Shire','Dwarf of Erebor'],
 br:['Human','Nexus-9 Replicant','Nexus-8 Replicant (fugitive)'],nc:['Nomad','Streetkid','Corpo']})[f.era?.[3]]||periodFor(f)?.species||speciesList;
}
function fitSpecies(f){if(!origins(f).includes(f.species))f.species='Human'}
function realmStats(sh,editing,left){
 const r=systems[sh.system];
 return (isDn(sh.system)?'<p>Level 1 · AC '+effectiveAC(sh)+(sh.thac0?' · THAC0 20':sh.system==='dd35'?' · BAB '+fmt(sh.bab):' · Proficiency +2')+'</p>':'')+'<div class="sw-stats">'+r.names.map(id=>{
 const n=(sh.baseScores||sh.scores)[id],v=sh.scores[id];
 return '<div><span>'+id+'</span><b>'+v+'</b>'+(editing&&n!==v?'<small>'+n+' '+fmt(v-n)+'</small>':'')+(editing?['decrease','increase'].map((act,i)=>'<button class="gm-btn" data-act="'+act+'" data-id="'+id+'" aria-label="'+act+' '+id+'"'+disabled(i?n>=r.max||left<pointCost(sh.system,n+1)-pointCost(sh.system,n):n<=r.min)+'>'+(i?'+':'−')+'</button>').join(''):'')+'</div>'
 }).join('')+'</div>';
}
function realmSheet(f){
 const r=systems[f.system],ar=selectedRole(f),scores={...allocation(f)},policy=profile(f),hp=policy.hpBase+policy.hpScale*scores[policy.hpAttr];
 const skills=Object.fromEntries(r.skills.map(s=>[s.id,ar.skill_ranks[s.id]||0]));
 const bonus=f.system==='nc'?{Corpo:'persuasion',Streetkid:'stealth',Nomad:'driving'}[f.species]:f.system==='br'?(f.species==='Human'?'empathy':'melee'):(/Elf/.test(f.species)?'perception':/Dwarf/.test(f.species)?'lore':/Hobbit/.test(f.species)?'stealth':/Dúnadan|Woodman/.test(f.species)?'travel':'courage');
 if(bonus&&['nc','me','br'].includes(f.system))skills[bonus]++;
 return {name:f.name.trim(),arch:f.arch,job:f.setting&&f.arch!=='custom'?{name:ar.name,text:ar.summary}:null,system:f.system,species:f.system==='nc'?'Human':f.species,lifepath:f.system==='nc'?f.species:undefined,gender:f.gender,scores,attrs:scores,skills,hp,hpMax:hp,credits:policy.start,meters:{pressure:0},inv:ar.gear.map(id=>({id,qty:1})),...(f.arch==='custom'?{customClass:{name:f.customName?.trim(),description:f.customDescription?.trim()}}:{})};
}
function realmSkill(sh,action){
 const words=[
 ['locks',/pick.*lock|crochet/i],['arcana',/spell|magic|sortilège|cast a/i],['survival',/forage|surviv|hunt|chass/i],['performance',/perform|sing|chant/i],['investigation',/fouill|inspect|investig|examin/i],
 ['breach',/breach|subnet/i],['quickhacking',/quickhack|hack|pirat/i],['melee',/sword|blade|épée|ép[eé]e|dagger|katana/i],['investigation',/investig|enquêt|search|fouill/i],['forensics',/analy|autops/i],['interrogation',/interrog/i],['archery',/arrow|bow|flèche|tir à l.arc/i],['travel',/track|pist|travers|cross the/i],['courage',/rally|ralli|brav/i],['healing',/heal|soign/i],['lore',/decipher|déchiffr/i],['driving',/drive|condui/i],['engineering',/repair|répar/i],['empathy',/comfort|rassur/i],...actionRules];
 const mapped={blasters:isDn(sh.system)?(/attack|attaque|combat/i.test(action)?'melee':'archery'):sh.system.startsWith('free')?'ranged':sh.system==='me'?(/attack|attaque|combat/i.test(action)?'melee':'archery'):'firearms',tech:sh.system==='nc'?'breach':'technology',deception:'persuasion'};
 const skill=words.find(([k,re])=>re.test(action)&&Object.hasOwn(sh.skills,mapped[k]||k))?.[0];
 return skill?mapped[skill]||skill:null;
}
function realmPlan(c,action){
 const sh=c.sheet,r=systems[sh.system],id=realmSkill(sh,action);
 if(!id)return false;
 if(!canRoll(sh,id)){ui.msg={bad:1,t:'Equip a cyberdeck first.'};render();toast('Equip a cyberdeck first.');return true}
 const combat=['melee','archery','firearms','ranged'].includes(id);
 const baseLoss=c.setup.setting?Number(c.setup.setting.cost):combat?2:0;
 const cost=combat?combatLoss(sh,baseLoss):baseLoss;
 c.pendingCheck={action,skill:id,dc:c.setup.setting?.level||'moderate',stakes:action+(isDn(sh.system)&&weapon(id)?' · A surviving foe strikes back.':' · Failure raises '+r.pressure+(cost?' and costs '+cost+' HP.':'.'))};
 save();render();return true;
}


const periodFor=f=>availablePeriods(f).find(p=>p.name===f.answers?.period);
for(const [id,name,base,skills,summary] of [["republic_pathfinder", "Republic Pathfinder", "mechanic", ["survival", "perception", "tech"], "Survey new routes and make first contact."], ["hunter", "Hunter", "bounty_hunter", ["survival", "stealth", "perception"], "Follow quarry through unfamiliar terrain."], ["nihil_marauder", "Nihil Marauder", "smuggler", ["piloting", "blasters", "deception"], "Ambush convoys and escape through hidden routes."], ["republic_agent", "Republic Agent", "agent", ["perception", "persuasion", "tech"], "Investigate threats to the Senate."], ["separatist_agent", "Separatist Agent", "agent", ["deception", "stealth", "tech"], "Recruit informants for the Separatist cause."], ["dark_jedi", "Dark Jedi", "sith", ["force", "melee", "deception"], "Use forbidden teachings outside the Jedi Order."], ["clone_trooper", "Clone Trooper", "mandalorian", ["blasters", "survival", "medicine"], "Coordinate fire and protect your squad."], ["jedi_survivor", "Jedi Survivor", "jedi", ["force", "stealth", "perception"], "Hide your training while protecting fugitives."], ["partisan_fighter", "Partisan Fighter", "bounty_hunter", ["stealth", "blasters", "tech"], "Sabotage occupation forces behind the lines."], ["isb_agent", "ISB Agent", "agent", ["perception", "deception", "persuasion"], "Trace dissident networks for Imperial Security."], ["inquisitor", "Inquisitor", "sith", ["force", "perception", "melee"], "Track fugitives trained in the Force."], ["force_sensitive", "Force Sensitive", "jedi", ["force", "perception", "survival"], "Sense danger without formal Jedi training."], ["rebel_spy", "Rebel Spy", "agent", ["stealth", "deception", "tech"], "Extract intelligence from Imperial installations."], ["rebel_fighter", "Rebel Fighter", "bounty_hunter", ["blasters", "piloting", "survival"], "Strike Imperial targets and extract allies."], ["jedi_apprentice", "Jedi Apprentice", "jedi", ["force", "perception", "persuasion"], "Recover fragments of Jedi teaching under a mentor."], ["ranger", "Ranger", "bounty_hunter", ["perception", "survival", "blasters"], "Patrol remote settlements and track fugitives."], ["death_trooper", "Death Trooper", "mandalorian", ["blasters", "stealth", "perception"], "Guard remnant officers and conduct covert raids."], ["dark_cultist", "Dark Cultist", "sith", ["force", "deception", "survival"], "Seek forbidden relics and interpret visions."], ["spy", "Spy", "agent", ["deception", "perception", "stealth"], "Uncover covert supply chains."], ["trooper", "Trooper", "mandalorian", ["blasters", "melee", "survival"], "Hold a position under heavy fire."]]){
 const parent=arch(base);
 const gear=['force_sensitive','dark_cultist'].includes(id)?['comlink','medpac','datapad']:parent.gear;
 AR.push({...parent,id,name,gear,summary,oldOnly:true,skill_ranks:Object.fromEntries(skills.map((k,i)=>[k,i===2?1:2])),trait:{...parent.trait,name,text:summary}});
 PRIO[id]=PRIO[base];
}
// The steps of a new game. The first one carries the name the game gives its choice.
const firstStep=f=>f.setting?'Setting':({middle:'Period',dnd:'Edition',cyberpunk:'Setting'})[f.world]||'Era';
function creationSteps(f){
 const hosting=f.roleChosen&&f.answers?.role==='gm';
 const list=[['era',firstStep(f)],['role','Role'],['story','Story'],...(hosting?[]:[['character','Character']])];
 const at=!f.era?0:f.ready?3:f.roleChosen?2:1;
 return list.map(([id,label],i)=>({id,label,state:i<at?'done':i===at?'current':'next'}));
}
const stepBar=f=>'<nav class="gm-steps" aria-label="Steps"><ol>'+creationSteps(f).map(x=>
 '<li><button class="gm-step is-'+x.state+'" data-act="step" data-id="'+x.id+'"'+(x.state==='current'?' aria-current="step"':'')+disabled(x.state!=='done')+'>'+x.label+'</button></li>').join('')+'</ol></nav>';
const resetLine=f=>f.reset?'<p class="gm-reset" role="status">'+esc(f.reset)+'</p>':'';
function periodPicker(f){
 const p=periodFor(f);
 if(!p)return '';
 return `<div class="gm-period"><label>Story period<select data-brief="period">${opt(availablePeriods(f).map(x=>[x.name,x.name+(x.dates?' · '+x.dates:'')]),p.name)}</select></label>
 <div aria-live="polite"><p><b>Context</b> ${esc(p.context)}</p><p><b>Atmosphere</b> ${esc(p.atmosphere)}</p></div></div>`;
}
const prompts=[
 ['focus','What draws you into the story?',['Exploration','Espionage','Survival','Political intrigue','The Force','Underworld']],
 ['ties','Who do you answer to?',['Independent','Local community','Military command','Criminal syndicate','A Force tradition']],
 ['setting','Where would you like to begin?',['Dense city','Remote frontier','Aboard a ship','Orbital station','Ancient ruins']],
 ['company','Who is with you?',['Alone','A trusted companion','A small crew','An uneasy ally']],
 ['pace','How should the opening feel?',['Slow burn','Immediate danger','A mystery unfolding','Social encounter']],
 ['language','Narration language',['English','Français']]
];
function adventureBrief(f){
 const top='<div class="gm-top"><button class="gm-btn" data-act="eras">← Settings</button><h2>'+esc(f.era[0])+' · Your adventure</h2></div>'+stepBar(f);
 const role=id=>f.answers.role?' aria-pressed="'+(f.answers.role===id)+'"':'';
 if(!f.roleChosen)return top+resetLine(f)+'<p class="gm-muted">Choose who controls the story.</p><div class="gm-list gm-suggestions">'+
   '<article class="gm-card"><h3>I am the Player</h3><p>Create your character. The AI narrates and runs NPCs. Write your own actions or use cloud suggestions.</p><button class="gm-btn gm-choice" data-act="role-player"'+role('player')+'>Play as player</button></article>'+
   '<article class="gm-card"><h3>I am the Game Master</h3><p>Write the scenes and consequences. AI players decide what their characters do.</p><button class="gm-btn gm-choice" data-act="role-gm"'+role('gm')+'>Run the game</button></article></div>';
 const host=f.answers.role==='gm';
 const select=(label,id,values,current)=>'<label>'+label+'<select data-brief="'+id+'">'+opt(values,current)+'</select></label>';
 const ask=(...ids)=>ids.map(wanted=>{
   const [id,label,options]=prompts.find(row=>row[0]===wanted);
   const values=id==='language'?options:[host?'Let player decide':'Let GM decide',...options];
   return select(label,id,values.map(v=>[v,v]),values.includes(f.answers[id])?f.answers[id]:values[0]);
 }).join('');
 const area=(label,id,max,rows,placeholder)=>'<label class="sw-wide">'+label+'<textarea data-brief="'+id+'" maxlength="'+max+'" rows="'+rows+'" placeholder="'+placeholder+'">'+esc(f.answers[id]||'')+'</textarea></label>';
 const block=(title,fields)=>'<div class="sw-block" role="group" aria-label="'+title+'"><h4>'+title+'</h4><div class="sw-fields">'+fields+'</div></div>';
 // A drawn start decides where and how a dossier game opens.
 const drawn=!host&&!f.system&&periodFor(f)?.dossier;
 return top+resetLine(f)+'<section class="gm-card sw-brief"><div class="gm-top"><h3>'+(host?'Game Master setup':'Player setup')+'</h3><button class="gm-btn" data-act="role-back">Change role</button></div>'+
 block('The story',gameBanner(f.world||'starwars',f.era[0],f.answers.period,f.setting?f.setting.cover:undefined)+(f.system?'<div class="gm-period"><b>'+esc(f.era[1])+'</b><p>'+esc(f.era[2])+'</p><p>'+systems[f.system].rules+'</p></div>':periodPicker(f))+
  select('Story tone','tone',tones,f.answers.tone||quick.tone)+select('Campaign length','duration',durations,f.answers.duration||quick.duration)+
  ask('focus',...(drawn?[]:['setting','pace']))+(host?area('Adventure premise','motivation',400,3,'Optional'):''))+
 block('Your place in it',(host?select('Number of AI players','partySize',[1,2,3,4].map(n=>[String(n),String(n)]),f.answers.partySize||'1')+
  area('Player characters','partyDescription',1600,4,'Describe the party, or leave blank for the players to decide.'):'')+
  ask('ties','company')+area(host?'World notes for the players':'Anything the GM should know?','background',400,3,'Optional'))+
 block('Game Master',select(host?'AI players':'Narrator','provider',narratorList,f.answers.provider)+ask('language'))+
 '<button class="gm-btn primary" data-act="'+(host?'host-start':'hero')+'">'+(host?'Open GM session':'Create character →')+'</button></section>';
}
async function startOpening(c){
 if(ui.models===undefined || ui.modelProvider!==gmProvider() || !ui.models.length) await loadGMModels();
 if(cur()!==c || ui.view!=='play' || !ui.models?.length || c.scene.length)return;
 if(gmProvider()==='gemini'&&!ui.models.includes(c.model)&&!ui.models[0].toLowerCase().replace(/[^a-z0-9]/g,'').includes('gemini35flashlite'))return;
 c.model=ui.models.find(m=>m===c.model) || ui.models[0];
 save();
 return playTurn(c,'');
}
const gmCards=[
 ['dnd','Dungeons & Dragons','Choose your edition and a corner of the Forgotten Realms. From the iron crisis to the crowded gates of Baldur’s Gate, the Sword Coast changes with each generation.'],
  ['starwars','Star Wars','From crowded spaceports to forgotten temples, smugglers and Force users navigate a galaxy divided by war and shifting loyalties.'],
  ['middle','Middle-Earth','Beyond the warm light of village inns, ancient roads wind through ruined kingdoms. Companionship and small acts of courage keep the growing shadow at bay.'],
  ['cyberpunk','Cyberpunk','Investigate memories in the rain of Los Angeles, 2037, or build a reputation among the mercenaries of Night City, 2077.']
 ];
function campaignMood(c){if(c.setup?.profile?.instant)return c.setup.profile.context||c.setup.profile.atmosphere||'Narrator’s choice';if(c.setup?.guide?.description)return c.setup.guide.description.slice(0,200);if(c.setup?.setting)return c.setup.setting.description.slice(0,200);
 const period=periods.find(p=>p.name===c.setup?.profile?.period);
 const era=eras.find(e=>e[0]===c.setup?.era?.[0]);
 const world=gmCards.find(card=>card[0]===(c.setup?.world||'starwars'));
 if(c.sheet.system){const path=pathsByWorld[c.setup.world]?.find(row=>row[0]===c.setup.era[0]);if(path)return path[1]+' · '+path[2]}
 if(period)return period.name+' · '+period.atmosphere.split('. ')[0].replace(/\.?$/,'.');
 if(era)return era[0]+' · '+era[1];
 return world?world[1]+' · '+world[2]:worldOf(c)[0];
}
const stock=id=>gmCards.find(row=>row[0]===id);
const changes=id=>S.catalog?.[id]||{};
function cards(){
 const rows=gmCards.map(([id,name,description])=>({id,name,description,...changes(id),native:true})).filter(x=>!x.hidden)
  .concat(settingsList().map(x=>({...x,native:false})));
 const order=new Map((S.cardOrder||[]).map((id,i)=>[id,i]));
 return rows.sort((a,b)=>(order.get(a.id)??Infinity)-(order.get(b.id)??Infinity));
}
const worldOptions=()=>[...cards().map(x=>[x.id,x.name]),...Object.entries(worlds).filter(([id])=>!stock(id)).map(([id,w])=>[id,w[0]])];
function commitLibrary(patch){
 const old=Object.fromEntries(Object.keys(patch).map(k=>[k,S[k]]));
 Object.assign(S,patch);
 if(save('Campaign library'))return true;
 Object.assign(S,old);return false;
}
function saveStock(id,x){return commitLibrary({catalog:{...S.catalog,[id]:x}})}
function moveCard(kind,from,to){
 const list=kind==='world'?cards().map(x=>x.id):S.campaigns.slice();
 if(![from,to].every(n=>Number.isInteger(n)&&n>=0&&n<list.length)||from===to)return;
 list.splice(to,0,list.splice(from,1)[0]);
 commitLibrary(kind==='world'?{cardOrder:list}:{campaigns:list});render();
}
function bindCardDrag(el){
 let drag=null,over=null;
 const clean=()=>{over?.classList.remove('gm-drop');drag?.classList.remove('gm-lift');drag=over=null};
 const target=e=>e.target.closest('[data-gm-stack]');
 el.addEventListener('dragstart',e=>{
  clean();const tile=target(e);if(!tile)return;
  drag=tile;e.dataTransfer.setData('text/plain',tile.dataset.gmIndex);e.dataTransfer.effectAllowed='move';tile.classList.add('gm-lift')
 });
 el.addEventListener('dragover',e=>{
  const tile=target(e);if(!drag||tile?.dataset.gmStack!==drag.dataset.gmStack)return;
  e.preventDefault();e.dataTransfer.dropEffect='move';
  over?.classList.remove('gm-drop');over=tile;if(tile!==drag)tile.classList.add('gm-drop')
 });
 el.addEventListener('drop',e=>{
  const tile=target(e);
  if(drag&&tile?.dataset.gmStack===drag.dataset.gmStack){
   e.preventDefault();moveCard(drag.dataset.gmStack,+drag.dataset.gmIndex,+tile.dataset.gmIndex)
  }
  clean()
 });
 el.addEventListener('dragend',clean);
 el.addEventListener('keydown',e=>{
  const t=target(e);if(!t||t!==e.target||!e.altKey||!['ArrowLeft','ArrowRight'].includes(e.key))return;
  e.preventDefault();const n=+t.dataset.gmIndex+(e.key==='ArrowLeft'?-1:1);
  moveCard(t.dataset.gmStack,+t.dataset.gmIndex,n);
  el.querySelector('[data-gm-stack="'+t.dataset.gmStack+'"][data-gm-index="'+n+'"]')?.focus()
 })
}
const tile=(kind,i)=>`<article class="gm-card gm-sortable" draggable="true" tabindex="0" data-gm-stack="${kind}" data-gm-index="${i}" aria-keyshortcuts="Alt+ArrowLeft Alt+ArrowRight"><span class="gm-grip" title="Drag to reorder · Alt + ← / →">⠿</span>`;
const libraryButton=(act,id,label)=>`<button class="gm-btn" data-act="${act}" data-id="${esc(id)}">${label}</button>`;
function presets(){
 const hidden=gmCards.filter(([id])=>changes(id).hidden);
 return '<div class="gm-list gm-suggestions gm-setting-list">'+cards().map((x,i)=>tile('world',i)+
 `<div class="gm-setting-art gm-world-${esc(x.id)}">${gmPictures.html({world:x.id},{cover:x.cover})||gmIcon('book')}${overText(esc(x.description.slice(0,240)))}</div><div class="gm-setting-copy"><h3 class="${x.native?'gm-gold':''}">${esc(x.name)}</h3>${x.native?'':'<small>'+esc(x.period)+' · '+(narrativeModes[x.system]?.[0]||'Custom rules')+'</small>'}</div><div class="gm-row gm-setting-card-actions">${libraryButton(x.native?'preset':'use-setting',x.id,'New Game')}<details class="gm-card-options"><summary aria-label="Setting options" title="Setting options">⋯</summary><div>${libraryButton(x.native?'edit-stock':'edit-setting',x.id,'Edit')}${libraryButton(x.native?'hide-stock':'delete-setting',x.id,'Delete')}</div></details></div></article>`).join('')+'</div>'+
 (hidden.length?'<details class="gm-card"><summary>Restore built-in settings</summary><div class="gm-row">'+hidden.map(([id,name])=>libraryButton('restore-stock',id,esc(changes(id).name||name))).join('')+'</div></details>':'');
}
function inputFor(k,label,max=160,multi=false,hint=''){
 const attrs=`data-draft-key="${k}" maxlength="${max}" placeholder="${esc(hint)}"`;
 return '<label>'+label+(multi?`<textarea rows="4" ${attrs}>${esc(ui.draft[k])}</textarea>`:`<input ${attrs} value="${esc(ui.draft[k])}">`)+'</label>'
}
const pickFor=(k,label,list)=>`<label>${label}<select data-draft-key="${k}">${opt(list,ui.draft[k])}</select></label>`;
function draftView(){
 const x=ui.draft,q=ui.view==='instant',stockMode=ui.view==='stock';
 const content=q?
 '<p class="gm-muted">Everything is optional. Leave a field blank for the narrator to decide.</p>'+
 inputFor('context','Context',1600,true,'Where and when does the story begin?')+inputFor('atmosphere','Atmosphere',500,true,'Quiet suspense, absurd comedy, slow-burn horror…')+inputFor('party','Character or group',1200,true,'Who are you playing? What do they want?')+
 '<div class="gm-row">'+pickFor('language','Language',[['English','English'],['Français','Français']])+pickFor('provider','Narrator',narratorList)+'</div><small>One shared sheet · d20 · no setting saved</small>':
 inputFor('name',stockMode?'Setting name':'Campaign title',100)+
 (stockMode?inputFor('description','World & atmosphere',1600,true)+inputFor('opening','Opening instructions',600,true):
 inputFor('character','Character or group name',60)+inputFor('bio','Biography',1200,true)+(ui.view==='runEdit'?pickFor('gender','Gender',genders.map(g=>[g,g]))+
 '<div>'+portrait(x.photo)+'<label>Portrait · JPEG / PNG<input type="file" accept="image/jpeg,image/png" data-edit-photo></label><button class="gm-btn" data-act="remove-photo">Remove portrait</button></div>':'')+inputFor('location','Current location',240)+inputFor('objective','Active objective',400))+
 inputFor('rules','Narrator instructions & house rules',1500,true,'Story guidance. The existing dice system stays active.')+
 '<div class="gm-row">'+pickFor('tone','Tone',tones)+pickFor('duration','Length',durations)+'</div>'+(stockMode?coverField(x)+atlasField(x):'')+
 (stockMode?'<small>These defaults apply to new games. Original eras, classes and dice stay available.</small><div class="gm-row">'+libraryButton('branch-stock',x.id,'Create custom variant')+libraryButton('reset-stock',x.id,'Reset defaults')+'</div>':'<small>Updates future turns. Past scenes and rolls stay unchanged.</small>');
 return `<div class="gm-top">${libraryButton(q?'full-form':'home','',q?'← Add setting':'← Campaigns')}<h2>${q?'Quick setting':stockMode?'Edit setting':'Edit campaign'}</h2></div><section class="gm-form gm-card gm-draft">${content}${msg()}<div class="gm-row gm-draft-actions"><button class="gm-btn primary" data-act="commit-draft">${q?'Start adventure':'Save changes'}</button>${libraryButton('home','','Cancel')}${q?libraryButton('expand-quick','','Continue in full editor'):''}</div></section>`
}
function quickGame(x){
 if(!cloudConsent(x.provider))return;
 const t=ui.template;
 const profile={language:x.language,provider:x.provider,instant:true,party:x.party.trim(),atmosphere:x.atmosphere.trim(),context:x.context.trim()};
 const title=x.context.trim().split('\n')[0].slice(0,64)||'Quick adventure '+(S.campaigns.length+1);
 const f={system:'free20',arch:'custom',customName:'Protagonist',customDescription:'Use the character or group described in the adventure.',name:'Player',species:'Unspecified',gender:'Unspecified',organic:{custom:{Might:2,Agility:3,Mind:3,Presence:2}}};
 const sheet=realmSheet(f);sheet.bio=profile.party;
 const camp=launchCampaign({world:'custom',era:[title],profile,lines:t.lines,veils:t.veils,tone:t.tone,duration:t.duration},sheet);
 render();return startOpening(camp);
}
function catalogAction(a,id){
 const x=ui.draft;
 if(a==='instant'){
  ui.draft={context:ui.template.description,party:'',atmosphere:'',...newGMAnswers()};ui.view='instant'
 }else if(a==='full-form'||a==='expand-quick'){
  if(a==='expand-quick'){
   ui.template.description=[x.context,x.atmosphere].filter(Boolean).join('\n').slice(0,1600);
   ui.template.opening=x.party.slice(0,500);if(x.party.length>500)ui.template.rules=(ui.template.rules+' '+x.party.slice(500)).slice(0,1500)
  }
  ui.view='setting'
 }else if(a==='edit-stock'||a==='reset-stock'){
  if(a==='reset-stock'&&!gmConfirm('Reset setting','Load the original defaults? Save changes to apply.'))return;
  const [,name,description]=stock(id);
  ui.draft={id,name,description,opening:'',rules:'',tone:'epic',duration:'campaign',lines:'',veils:'',...(a==='edit-stock'?changes(id):{})};ui.view='stock'
 }else if(a==='branch-stock'){
  const {name,description,rules,opening,tone,duration,lines,veils}=x;
  ui.template={...newSetting(),atlasKey:x.atlasKey,atlasName:x.atlasName,cover:x.cover,name:(name+' variant').slice(0,60),description,rules,opening,tone,duration,lines,veils};ui.view='setting'
 }else if(a==='hide-stock'||a==='restore-stock'){
  if(a==='hide-stock'&&!gmConfirm('Hide setting','Remove this setting from Game Master? Existing campaigns remain playable. You can restore the setting later.'))return;
  if(saveStock(id,{...changes(id),hidden:a==='hide-stock'})&&quick.world===id)quick.world='custom';
 }else if(a==='edit-run'){
  const c=S.campaigns.find(v=>v.id===id);if(!c)return;
  ui.draft={id,name:c.name,character:c.sheet.name,bio:c.sheet.bio||'',gender:wholeGender(c.sheet.gender),photo:c.sheet.photo||'',location:gameState(c).location,objective:gameState(c).objective,rules:c.directives||'',tone:c.setup?.tone||'epic',duration:c.setup?.duration||'campaign',lines:c.setup?.lines||'',veils:c.setup?.veils||''};ui.view='runEdit'
 }else if(a==='commit-draft'){
  if(ui.draft?.loading)return;
  if(ui.view==='instant')return quickGame(x);
  if(!x.name.trim()||!(ui.view==='stock'?x.description:x.character).trim()){ui.msg={bad:true,t:'Complete the name and description or character name.'};render();return}
  if(ui.view==='stock'){
   if(!saveStock(x.id,cloneData(x))){render();return}
   if(quick.world===x.id)Object.assign(quick,{tone:x.tone,duration:x.duration,lines:x.lines,veils:x.veils})
  }else{
   const campaigns=S.campaigns.map(c=>c.id!==x.id?c:{...c,name:x.name.trim(),directives:x.rules,
    sheet:{...c.sheet,name:x.character.trim(),bio:x.bio,gender:x.gender,photo:x.photo},setup:{world:'starwars',...c.setup,tone:x.tone,duration:x.duration,lines:x.lines,veils:x.veils},
    worldState:{...gameState(c),environment:x.location===gameState(c).location?gameState(c).environment:'',location:x.location,objective:x.objective},recap:''});
   if(!commitLibrary({campaigns})){render();return}
  }
  ui.view='home'
 }
 render()
}
const abilities=['Strength','Dexterity','Constitution','Intelligence','Wisdom','Charisma'];
function defenses(sh){if(isDn(sh.system))return {HP:sh.hpMax,AC:effectiveAC(sh),THAC0:sh.thac0,BAB:sh.bab};if(sh.system)return {HP:sh.hpMax};
 return {Vitality:sh.hpMax,Defense:guard(sh),Fortitude:2+sh.attrs.grit,Reflex:2+sh.attrs.reflex,Will:2+sh.attrs.insight};
}
function portrait(value){
 return /^data:image\/(jpeg|png);base64,[a-z0-9+/=]+$/i.test(value || '')?
   '<img class="sw-face" alt="Character portrait" src="'+value+'">':'';
}
const oldClasses=['bounty_hunter','smuggler','agent','mechanic','thief','republic_medic','sith','jedi'];
const speciesList=['Aqualish','Bith','Chiss','Droid','Ewok','Geonosian','Gungan','Human','Hutt','Jawa','Kaminoan','Mon Calamari','Rodian',"Twi'lek",'Wookiee','Zabrak'];
const genders=['Female','Male','Non-binary','Agender','Unspecified'];
// Edit campaign once saved the first letter only.
const wholeGender=v=>genders.find(g=>g[0]===v)||v||'Unspecified';
const prices=[0,1,2,3,4,5,6,8,10,13,16];
// The same class can carry another name in another period.
const periodClass=(f,a)=>a.id==='agent'?{...a,...periodFor(f)?.agent}:a;
function classesFor(f){
 if(f.setting)return [...jobList(f),arch('custom')];
 if(isDn(f.system))return systems[f.system].classes.map(arch).filter(a=>f.system!=='ad2'||classicClasses[f.species].split(' ').includes(a.name));
 if(f.system)return [...systems[f.system].classes,'custom'].map(arch);
 const chosen=periodFor(f);if(chosen?.classes)return [...chosen.classes,'custom'].map(arch);
 const war=chosen===periods[0];
 return [...oldClasses.map(id=>war && id==='sith'?'mandalorian':id),'custom'].map(id=>periodClass(f,arch(id)));
}
function classOf(sh){if(sh.job)return {name:sh.job.name,trait:{name:'Specialty',text:sh.job.text}};
 const ar=arch(sh.arch);
 if(sh.arch!=='custom'||!sh.customClass)return sh.className?{...ar,name:sh.className}:ar;
 return {...ar,name:sh.customClass.name,trait:{...ar.trait,text:sh.customClass.description}};
}
function customFields(f){
 return `<div class="gm-form gm-custom"><label>Class name<input data-custom="name" maxlength="60" required value="${esc(f.customName)}"></label>
 <label>Class description<textarea data-custom="description" rows="4" maxlength="600" required placeholder="Training, background and specialties…">${esc(f.customDescription)}</textarea></label></div>`;
}
function recommendations(f){if(f.system)return Object.entries(freshScores(f)).sort((a,b)=>b[1]-a[1]).slice(0,2).map(([k,v])=>k+' '+v).join(' · ');
 const scores=freshScores(f);
 return Object.entries(scores).slice(0,2).map(([id,n])=>abilities[A.findIndex(a=>a.id===id)]+' '+n).join(' · ');
}
function budget(f){if(f.system==='dd5')return 27;if(f.system==='dd35')return 32;if(f.system){const r=systems[f.system];return r.values.reduce((a,b)=>a+b)-r.names.length*r.min}return f.species==='Droid'?21:25}
function freshScores(f){
 if(f.system){
  const r=systems[f.system],order=[...r.names];
  if(isDn(f.system)){
   const primary=selectedRole(f).primary;
   const priorities=[primary,2,1,4,0,3,5];
   return Object.fromEntries([...new Set(priorities)].map((index,i)=>[r.names[index],(f.system==='dd35'?[16,14,14,14,12,8]:r.values)[i]]))
  }
  order.unshift(...order.splice(selectedRole(f).primary||0,1));
  return Object.fromEntries(order.map((key,i)=>[key,r.values[i]]))
 }
 const droid=f.species==='Droid';
 const values=f.arch==='custom'?(droid?[13,13,12,12,11]:[13,13,13,12,12,10]):(droid?[15,14,13,10,8]:[15,14,13,12,10,8]);
 return Object.fromEntries(PRIO[f.arch].filter(id=>!droid||id!=='grit').map((id,i)=>[id,values[i]]));
}
function allocation(f){
 f.species??='Human';
 f.gender??='Unspecified';
 const pool=f.system|| (f.species==='Droid'?'machine':'organic');
 f[pool]??={};
 return f[pool][f.arch]??=freshScores(f);
}
function balance(f){
 const scores=allocation(f);
 if(f.system)return budget(f)-Object.values(scores).reduce((a,v)=>a+pointCost(f.system,v),0);
 return budget(f)-Object.values(scores).reduce((sum,n)=>sum+prices[n-8],0);
}
function heroSheet(f){if(isDn(f.system))return diceSheet(f);if(f.system)return realmSheet(f);

 const scores={...allocation(f)};
 const mods=Object.fromEntries(A.map(({id})=>[id,Math.floor(((scores[id]??10)-10)/2)]));
 return {...newSheet(f.name.trim(),f.arch,mods),species:f.species,gender:f.gender,scores,
   ...(f.arch==='agent'&&periodFor(f)?.agent?{className:periodFor(f).agent.name}:{}),
   ...(f.arch==='custom'?{customClass:{name:(f.customName||'').trim(),description:(f.customDescription||'').trim()}}:{})};
}
function identityFields(f){
 const field=(label,key,list,value)=>`<label>${label}<select data-identity="${key}">${opt(list.map(x=>[x,x]),value)}</select></label>`;
 const bonus=f.system==='dd5'?Object.keys(ancestry(f)):[];
 return field(({me:'Culture',br:'Origin',nc:'Lifepath'})[f.system]||'Species','species',origins(f),f.species)+field('Gender','gender',genders,f.gender)+(bonus.length?field('Ability bonus +2','plusTwo',systems.dd5.names,bonus[0])+field('Ability bonus +1','plusOne',systems.dd5.names.filter(k=>k!==bonus[0]),bonus[1]):'');
}
function pointControls(id,i,score,left){
 const minus=score<=8, cost=prices[score-7]-prices[score-8];
 const plus=score>=18 || left<cost;
 return `<button class="gm-btn" data-act="decrease" data-id="${id}" aria-label="Decrease ${abilities[i]}"${disabled(minus)}>−</button><button class="gm-btn" data-act="increase" data-id="${id}" aria-label="Increase ${abilities[i]}" title="${score===18?'Maximum': 'Cost: '+cost}"${disabled(plus)}>+</button>`;
}
function stats(sh,editing=false,left=0){if(sh.system)return realmStats(sh,editing,left);
 const rows=A.map(({id},i)=>sh.scores && !(id in sh.scores)?'':`<div><span>${abilities[i]}</span><b>${sh.scores?.[id]??(10+2*sh.attrs[id])}</b><small>${fmt(sh.attrs[id])}</small>
 ${editing&&sh.scores?pointControls(id,i,sh.scores[id],left):editing?'<button class="gm-btn" data-act="shift" data-id="'+i+'" title="Swap with next attribute">↕</button>':''}</div>`);
 return '<div class="sw-stats">'+rows.join('')+Object.entries(defenses(sh)).map(([k,v],i)=>
  '<div><span>'+k+'</span><b>'+(i<2?v:fmt(v))+'</b></div>').join('')+'</div>';
}
// The text of a game or an era, laid over its picture on hover or focus.
function overText(text){return '<div class="gm-over"><p>'+text+'</p></div>'}
function creation(){
 const f=ui.hero;
 if(!f.era&&pathsByWorld[f.world])return `<div class="gm-top"><button class="gm-btn" data-act="home">← Campaigns</button><h2>New Game · ${worlds[f.world][0]}</h2></div>${stepBar(f)}
 <h3>Choose a ${f.world==='middle'?'period':f.world==='dnd'?'edition':'setting'}</h3><div class="gm-list gm-suggestions gm-eras">${pathsByWorld[f.world].map(([title,date,hook],i)=>`<article class="gm-card"><div class="gm-pick">${gameBanner(f.world,title)}${overText(hook)}${gmPictures.control({world:f.world,era:title})}</div><h3>${title}</h3><small>${date}</small><button class="gm-btn" data-act="era" data-id="${i}">Choose ${f.world==='middle'?'period':f.world==='dnd'?'edition':'setting'}</button></article>`).join('')}</div>`;
 if(!f.era) return `<div class="gm-top"><button class="gm-btn" data-act="home">← Campaigns</button><h2>New Game · Star Wars</h2></div>${stepBar(f)}
 <h3>Choose an era</h3><div class="gm-list gm-suggestions gm-eras">${eras.map(([era,hook],i)=>
 `<article class="gm-card"><div class="gm-pick">${gameBanner('starwars',era)}${overText(hook)}${gmPictures.control({world:'starwars',era})}</div><h3>${era}</h3><button class="gm-btn" data-act="era" data-id="${i}">Choose era</button></article>`).join('')}</div>`;
 if(!f.ready)return adventureBrief(f);
 const sh=heroSheet(f);
 return `<div class="gm-top"><button class="gm-btn" data-act="brief">← Your adventure</button><h2>${esc(f.era[0])} · ${esc(f.answers.period)}</h2></div>${stepBar(f)}${msg()}
 <div class="sw-builder sw-old"><section class="gm-card gm-form">
 ${portrait(f.photo)||'<div class="sw-face sw-empty">Portrait</div>'}
 <label>JPEG / PNG<input type="file" accept="image/jpeg,image/png" data-photo></label>
 <label>Name<input maxlength="60" data-hero value="${esc(f.name)}"></label>
 ${identityFields(f)}
 <label>Biography (optional)<textarea data-bio maxlength="1200" rows="5" placeholder="What brought you here? The GM will use this in your opening scene.">${esc(f.bio)}</textarea></label>
 ${f.answers.role==='gm'?'':`<label>What do you want, and why?<textarea data-brief="motivation" maxlength="400" rows="3" placeholder="Optional">${esc(f.answers.motivation||'')}</textarea></label>`}
 </section><section class="gm-card"><h3>Class</h3>
 <div class="gm-classes" role="group" aria-label="Class">${classesFor(f).map(a=>
   `<button type="button" class="gm-btn" data-role="${a.id}" data-act="class" data-id="${a.id}" aria-pressed="${f.arch===a.id}">${a.id==='bounty_hunter'?'Bounty Hunter':esc(a.name)}</button>`).join('')}</div>
 ${f.arch==='custom'?customFields(f):'<p>'+esc(selectedRole(f).summary)+'</p>'}
 
 <h3>Attributes</h3><p class="gm-budget"><b>${balance(f)} / ${budget(f)} points left</b> · ${f.system?'Scores '+systems[f.system].min+'–'+systems[f.system].max:'Scores 8–18'}</p><button class="gm-btn" data-act="reset-scores">Reset to class defaults</button><p class="gm-muted">Selecting a class restores its recommended scores. Use − to free points, then + to spend them. ${isDn(f.system)?'Base scores shown with ancestry bonuses. Higher scores can cost more points.':f.system?'Each increase costs one point.':'+1 costs 1 up to 14, 2 up to 16, then 3.'}${f.species==='Droid'?' Droids have no Constitution.':''}</p>${stats(sh,true,balance(f))}</section>
 <section class="gm-card"><h3>${esc(periodFor(f)?.dates || f.era[1])}</h3><p>${esc(periodFor(f)?.context || f.era[2] || f.era[1])}</p><h3>Training</h3>${f.system?'<p class="gm-muted">Vitality '+sh.hpMax+' · '+systems[f.system].pressure+' 0 · '+sh.credits+' '+esc(f.setting?.money||systems[f.system].money)+'</p>':''}
 ${(systems[f.system]?.skills||SK).filter(s=>sh.skills[s.id]).map(s=>'<p>'+esc(s.name)+' '+fmt(mod(sh,s.id))+'</p>').join('')}
 <h3>Equipment</h3><p>${sh.inv.map(i=>esc(item(i.id).name)).join(' · ')}</p>
 <div class="gm-row"><button class="gm-btn primary" data-act="begin" ${f.loading?'disabled':''}>${periodFor(f)?.dossier?'Your start →':'Start game'}</button>${periodFor(f)?.dossier?`<button class="gm-btn" data-act="begin-blind" ${f.loading?'disabled':''}>Start without looking</button>`:''}</div></section></div>`;
}
async function readPortrait(file, target=ui.hero){
 const f=target;
 f.loading=true;
 render();
 try{
  if(!['image/jpeg','image/png'].includes(file.type)) throw Error();
  const bitmap=await createImageBitmap(file);
  const canvas=document.createElement('canvas');
  const ratio=Math.min(1,420/Math.max(bitmap.width,bitmap.height));
  const width=Math.max(1,Math.round(bitmap.width*ratio)),height=Math.max(1,Math.round(bitmap.height*ratio));
  canvas.width=420;canvas.height=420;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#08121c';ctx.fillRect(0,0,420,420);
  ctx.drawImage(bitmap,(420-width)/2,(420-height)/2,width,height);
  bitmap.close();
  f.photo=canvas.toDataURL('image/jpeg',.84);gmLog('Portrait · Image processed',false);
  ui.msg=null;
 }catch{gmLog('Portrait · Could not read image');ui.msg={bad:1,t:'Choose a readable JPEG or PNG.'}}
 finally{f.loading=false;if(f===ui.hero||f===ui.draft)render()}
}
const premades={
  dnd:['Mira','rebel_operative'], middle:['Aerin','rebel_operative'], starwars:['Kol','smuggler'],
  cyberpunk:['Nyx','mechanic'], scifi:['Sera','mechanic'], mystery:['Ada','envoy'], horror:['Rowan','hidden_adept']
};
const openingChoices={
  dnd:['Examine the coin','Follow the trail','Visit the mint','Question a witness'],
  middle:['Take the sealed letter','Help the courier across','Search for higher ground','Ask who is pursuing them'],
  starwars:['Talk to the patrol','Hide the cargo','Follow the buyer’s last signal','Inspect the crate'],
  cyberpunk:['Open the lift','Trace the implant signal','Call the contact’s backup','Find the security feed'],
  scifi:['Seal the airlock','Scan beneath the lander','Answer the distress call','Send a probe outside'],
  mystery:['Read the ticket','Follow the witness','Check where the ticket was issued','Ask who is watching'],
  horror:['Knock back','Check the attic access','Compare the original plans','Step outside and look up']
};
const dossierOf=setup=>setup.world==='starwars'&&setup.era?.[0]===eras[0][0]?periods.find(p=>p.name===setup.profile?.period)?.dossier:'';
// "Your start": the server draws from the period, the player decides line by line.
const startLines=[['mood','How it begins'],['world','Starting world'],['class','Your story'],['species','In the background'],['memory','A memory'],['story','Story type']];
const startHero=(setup,sheet)=>({species:sheet.species,class:classOf(sheet).name,bio:sheet.bio||'',
 ...Object.fromEntries(['focus','ties','company'].map(k=>[k,setup.profile?.[k]]).filter(([,v])=>v&&!v.startsWith('Let '))),
 instructions:[setup.guide?.rules,setup.guide?.opening,setup.profile?.background,setup.profile?.motivation].filter(Boolean).join('\n').slice(0,3000)});
const askStart=(d,extra={})=>api('/api/game-master',{method:'POST',body:JSON.stringify({op:'start',dossier:d.dossier,hero:startHero(d.setup,d.sheet),
 log:S.startLog||[],contexts:S.contexts?.[d.dossier],...extra})}).then(r=>extra.list?r.options:r.start);
async function drawStart(d,lines){
 if(d.loading)return;
 d.loading=true;ui.msg=null;render();
 try{
  if(!lines)d.start=await askStart(d);
  else for(const line of lines)d.start=await askStart(d,{start:d.start,change:line});
 }catch(e){gmLog('Your start · Draw failed');ui.msg={bad:1,t:e.message+' You can still start the game.'}}
 finally{d.loading=false;render()}
}
// Read every choice of one line, then take one. What the player picks is kept.
async function listStart(d,line,pick){
 if(d.list?.line===line&&!pick){d.list=null;return render()}
 d.loading=true;ui.msg=null;render();
 try{
  if(pick){d.start=await askStart(d,{start:d.start,change:line,pick});d.list=null;d.kept=[...new Set([...d.kept,line])]}
  else d.list={line,rows:await askStart(d,{list:line})};
 }catch(e){gmLog('Your start · Choices failed');ui.msg={bad:1,t:e.message}}
 finally{d.loading=false;render()}
}
function openStart(setup,sheet,blind,extra={}){
 const d=ui.start={dossier:dossierOf(setup),setup,sheet,kept:[],removed:[],...extra};
 if(!blind){ui.view='start';return drawStart(d)}
 return drawStart(d).then(()=>launchStart(d));
}
function launchStart(d){
 if(d.loading||ui.start!==d)return;
 let setup=d.setup;
 if(d.start){
  const start=Object.fromEntries(Object.entries(d.start).filter(([k,v])=>v&&!d.removed.includes(k)));
  const row={dossier:d.dossier,...Object.fromEntries(startLines.map(([id])=>[id,d.start[id]?.[id==='world'?'name':'id']])),motifs:d.start.motifs||[],names:(d.start.names||[]).map(n=>n.name)};
  setup={...setup,start};S.startLog=[...(S.startLog||[]),row].slice(-12);
 }
 ui.start=null;
 const camp=launchCampaign(setup,d.sheet);
 render();return startOpening(camp);
}
function startView(){
 const d=ui.start,busy=disabled(d.loading);
 const text=(id,v)=>id==='world'?'<p><b>'+esc(v.name)+'</b> · '+esc(v.opening)+'</p>'+(v.from==='you'?'<small>Chosen from what you wrote.</small>':''):
  id==='mood'?'<p><b>'+esc(v.name)+'</b> · '+esc(v.text)+'</p>':
  id==='story'?'<p>Hidden, so it can surprise you.</p><details><summary>Show it</summary><p>'+esc(v.name)+'</p></details>':'<p>'+esc(v.text)+'</p>';
 const rows=d.start?startLines.filter(([id])=>d.start[id]).map(([id,label])=>{
  const v=d.start[id],gone=d.removed.includes(id),kept=d.kept.includes(id);
  const open=d.list?.line===id&&!gone;
  const choices=open?'<div class="gm-start-choices">'+(d.list.rows.length?d.list.rows.map(r=>'<button class="gm-btn" data-act="start-pick" data-id="'+id+'" data-pick="'+esc(r.id)+'"'+busy+'>'+(r.name?'<b>'+esc(r.name)+'</b>'+(r.text?' · ':''):'')+esc(r.text)+'</button>').join(''):'<p class="gm-muted">No other choice for this hero.</p>')+'</div>':'';
  const button=(act,name,extra='')=>'<button class="gm-btn" data-act="'+act+'" data-id="'+id+'"'+extra+busy+'>'+name+'</button>';
  return '<article class="gm-card gm-start-line'+(gone?' is-removed':'')+'" data-start-line="'+id+'"><div><h3>'+esc(id==='memory'?v.title:label)+'</h3>'+(gone?'<p class="gm-muted">Removed. The narrator decides.</p>':text(id,v))+'</div><div class="gm-row">'+
   (gone?button('start-remove','Put back'):button('start-keep','Keep',' aria-pressed="'+kept+'"')+button('start-change','Change')+button('start-list',open?'Hide choices':'See all choices',' aria-expanded="'+open+'"')+button('start-remove','Remove'))+'</div>'+choices+'</article>';
 }).join(''):d.loading?'<p class="gm-muted" role="status">Drawing your start…</p>':'';
 return '<div class="gm-top"><button class="gm-btn" data-act="start-back"'+busy+'>← '+(d.back?'Campaign':'Character')+'</button><h2>Your start · '+esc(d.sheet.name)+'</h2></div>'+(d.back?'':stepBar(ui.hero))+msg()+
  '<p class="gm-muted">Your notes and your biography always come first. Keep what you like, change or remove the rest.</p>'+rows+
  '<div class="gm-row">'+(d.start?'<button class="gm-btn" data-act="start-reroll"'+busy+'>Change everything not kept</button>':'')+'<button class="gm-btn primary" data-act="start-play"'+busy+'>Start game</button></div>';
}
// What the new choice could not keep, said in one line.
function keptChoices(f,before){
 f.picked=true;
 const lost=before?[before.species!==f.species&&'species',before.class!==f.arch&&'class',before.system!==f.system&&'ability scores'].filter(Boolean):[];
 f.reset=lost.length?'Reset for this choice: '+lost.join(', ')+'.':'';
}
function startAction(a,id,pick){
 const d=ui.start;if(!d||d.loading)return;
 const toggle=list=>list.includes(id)?list.filter(x=>x!==id):[...list,id];
 if(a==='start-play')return launchStart(d);
 if(a==='start-back'){ui.view=d.back||'new';ui.start=null}
 if(a==='start-keep')d.kept=toggle(d.kept);
 if(a==='start-remove')d.removed=toggle(d.removed);
 if(a==='start-list'||a==='start-pick')return listStart(d,id,pick);
 if(a==='start-change')return drawStart(d,[id]);
 if(a==='start-reroll')return drawStart(d,startLines.map(([k])=>k).filter(k=>d.start[k]&&!d.kept.includes(k)&&!d.removed.includes(k)));
 render();
}
const nextPeriod={'starwars-mandalorian-wars':"Revan's Empire"};
const canCarry=c=>dossierGame(c)&&nextPeriod[c.setup.dossier]&&gameState(c).time?.done?.some(e=>e.id==='malachor');
// The war is over. The same hero, one year later, in a campaign of their own.
function carryHero(c){
 if(!canCarry(c)||ui.playing||ui.busy)return;
 const sheet=cloneData(c.sheet),{start,dossier,...setup}=cloneData(c.setup);
 const past=(c.chapters||[]).map(x=>x.text).join(' ').slice(-900)||memoryOf(c).facts.slice(-6).map(f=>f.text).join(' · ').slice(0,600);
 sheet.bio=[sheet.bio,past&&'One year ago, in the Mandalorian Wars: '+past].filter(Boolean).join('\n\n').slice(0,2400);
 sheet.hp=sheet.hpMax;
 gmLog('Hero · Continues after '+dossier+' · '+(start?.world?.name||''),false);
 return openStart({...setup,profile:{...setup.profile,period:nextPeriod[dossier]}},sheet,false,{back:'play'});
}

const verdicts=[['right','Right'],['partial','Partly right'],['wrong','Wrong']];
const periodName=dossier=>periods.find(p=>p.dossier===dossier)?.name||dossier;
async function examModels(x){
 x.models=null;x.model='';render();
 try{x.models=gmRankModels(gmShown((await sceneRequest({op:'models',provider:x.provider})).models),x.provider);x.model=x.models[0]||''}
 catch(e){x.models=[];ui.msg={bad:1,t:e.message}}
 if(ui.exam===x)render();
}
async function runExam(){
 const x=ui.exam;if(!x?.model||x.running)return;
 if(!cloudConsent(x.provider,'40 short exam requests'))return;
 x.running=true;x.stop=false;x.rows=[];ui.msg=null;render();
 try{
  for(let n=1;n&&!x.stop;){
   const row=await sceneRequest({op:'exam',provider:x.provider,model:x.model,dossier:x.dossier,withPeriod:x.withPeriod,n});
   x.rows.push(row);n=row.next;if(ui.exam===x)render();
   if(!n){
    const count=v=>x.rows.filter(r=>r.verdict===v).length;
    commitLibrary({exams:[...(S.exams||[]),{t:Date.now(),dossier:x.dossier,provider:x.provider,model:x.model,withPeriod:x.withPeriod,total:row.total,cost:x.rows.reduce((sum,r)=>sum+(r.cost||0),0),...Object.fromEntries(verdicts.map(([v])=>[v,count(v)]))}].slice(-24)});
   }
  }
 }catch(e){ui.msg={bad:1,t:e.message}}
 x.running=false;if(ui.exam===x)render();
}
function examView(){
 const x=ui.exam,off=disabled(x.running),old=periods.filter(p=>p.dossier);
 return '<div class="gm-top"><button class="gm-btn" data-act="home">← Campaigns</button><h2>Test narrators</h2></div>'+msg()+
 '<section class="gm-card gm-form"><p class="gm-muted">Twenty questions about a period. The narrator answers, then grades each answer against the expected one. A word from another era always counts as wrong.</p>'+
 '<div class="gm-row"><label>Period<select data-exam="dossier"'+off+'>'+opt(old.map(p=>[p.dossier,p.name]),x.dossier)+'</select></label>'+
 '<label>Narrator<select data-exam="provider"'+off+'>'+opt(narratorList.filter(([id])=>id!=='auto'),x.provider)+'</select></label>'+
 '<label>Model<select data-exam="model"'+off+'>'+opt(x.models?.length?x.models.map(m=>[m,m]):[['',x.models?'No model found':'Loading…']],x.model)+'</select></label></div>'+
 '<label class="gm-inline"><input type="checkbox" data-exam="withPeriod"'+(x.withPeriod?' checked':'')+off+'> Give it the period file, as in play</label>'+
 '<div class="gm-row"><button class="gm-btn primary" data-act="exam-run"'+disabled(!x.model||x.running)+'>Start exam</button>'+(x.running?'<button class="gm-btn" data-act="exam-stop">Stop</button><span role="status">Question '+(x.rows.length+1)+' of 20</span>':'')+'</div></section>'+
 (x.rows.length?'<section class="gm-card"><h3>'+verdicts.map(([v,name])=>name+' '+x.rows.filter(r=>r.verdict===v).length).join(' · ')+'</h3>'+x.rows.map(r=>'<article class="gm-exam-row" data-verdict="'+esc(r.verdict)+'"><b>'+esc(verdicts.find(([v])=>v===r.verdict)?.[1]||r.verdict)+'</b><div><p>'+esc(r.question)+'</p><p>'+esc(r.answer||'No answer')+'</p><details><summary>Expected answer (spoilers)</summary><p>'+esc(r.expected)+'</p><p>'+esc(r.reason)+'</p></details></div></article>').join('')+'</section>':'')+
 ((S.exams||[]).length?'<section class="gm-card"><h3>Past exams</h3><table class="gm-exam-table"><thead><tr><th>Date</th><th>Period</th><th>Narrator</th><th>Period file</th><th>Right</th><th>Partly</th><th>Wrong</th></tr></thead><tbody>'+S.exams.slice().reverse().map(e=>'<tr><td>'+esc(new Date(e.t).toLocaleDateString('en-GB'))+'</td><td>'+esc(periodName(e.dossier))+'</td><td>'+esc(e.model)+'</td><td>'+(e.withPeriod?'Yes':'No')+'</td><td>'+e.right+'</td><td>'+e.partial+'</td><td>'+e.wrong+'</td></tr>').join('')+'</tbody></table></section>':'');
}
// The player's own version of a period's starting situations. The original file never changes.
async function openContexts(dossier){
 const x=ui.contexts={dossier,rows:null,edits:cloneData(S.contexts?.[dossier]||{})};
 ui.view='contexts';render();
 try{x.rows=(await api('/api/game-master',{method:'POST',body:JSON.stringify({op:'contexts',dossier})})).contexts}
 catch(e){x.rows=[];ui.msg={bad:1,t:e.message}}
 if(ui.contexts===x)render();
}
function contextRows(x){
 const off=new Set(x.edits.off||[]);
 return [...(x.rows||[]).map(r=>({...r,text:x.edits.text?.[r.id]??r.text,changed:x.edits.text?.[r.id]!==undefined,on:!off.has(r.id)})),...(x.edits.added||[]).map(r=>({...r,own:true,on:true}))];
}
function contextsView(){
 const x=ui.contexts,rows=contextRows(x),groups=[...new Set(rows.map(r=>r.category+'|'+r.for))].sort((a,b)=>b.startsWith('class')-a.startsWith('class'));
 const title=g=>{const [kind,name]=g.split('|');return kind==='memory'?'Memories of the last war':name+(kind==='species'?' · species':' · class')};
 return '<div class="gm-top"><button class="gm-btn" data-act="home">← Campaigns</button><h2>Starting situations</h2></div>'+msg()+
 '<section class="gm-card gm-form"><p class="gm-muted">One situation per class leads each new game, one per species stays in the background. Uncheck what you never want to draw, or rewrite it. Games already started do not change.</p>'+
 '<div class="gm-row"><label>Period<select data-contexts-period>'+opt(periods.filter(p=>p.dossier).map(p=>[p.dossier,p.name]),x.dossier)+'</select></label><button class="gm-btn primary" data-act="contexts-save">Save changes</button><button class="gm-btn" data-act="contexts-reset">Restore the originals</button><button class="gm-btn" data-act="contexts-template">Use as a template</button></div></section>'+
 (x.rows?groups.map(g=>'<details class="gm-card gm-contexts"><summary>'+esc(title(g))+' <span>'+rows.filter(r=>r.category+'|'+r.for===g&&r.on).length+'</span></summary>'+
  rows.filter(r=>r.category+'|'+r.for===g).map(r=>'<div class="gm-context-row"><input type="checkbox" data-context-on="'+esc(r.id)+'" aria-label="Use this situation"'+(r.on?' checked':'')+'><textarea rows="2" maxlength="400" data-context-text="'+esc(r.id)+'" aria-label="Situation">'+esc(r.text)+'</textarea>'+(r.own?'<button class="gm-btn" data-act="context-drop" data-id="'+esc(r.id)+'">Remove</button>':'')+'</div>').join('')+
  (g.startsWith('memory')?'':'<button class="gm-btn" data-act="context-add" data-id="'+esc(g)+'">+ Add a situation</button>')+'</details>').join(''):'<p class="gm-muted" role="status">Loading…</p>');
}
function contextInput(t){
 const e=ui.contexts.edits;
 if(t.dataset.contextOn){const id=t.dataset.contextOn;e.off=(e.off||[]).filter(x=>x!==id);if(!t.checked)e.off.push(id)}
 else{
  const id=t.dataset.contextText,own=(e.added||[]).find(r=>r.id===id),row=ui.contexts.rows.find(r=>r.id===id);
  if(own)own.text=t.value;
  else{e.text={...e.text};if(t.value.trim()&&t.value!==row.text)e.text[id]=t.value;else delete e.text[id]}
 }
}
function contextsAction(a,id){
 const x=ui.contexts;
 if(a==='context-add'){const [category,name]=id.split('|');x.edits.added=[...(x.edits.added||[]),{id:'own_'+uid(),category,for:name,text:''}]}
 if(a==='context-drop')x.edits.added=x.edits.added.filter(r=>r.id!==id);
 if(a==='contexts-reset'&&gmConfirm('Restore the originals','Remove your changes to this period’s starting situations?')){x.edits={};commitLibrary({contexts:{...S.contexts,[x.dossier]:undefined}})}
 if(a==='contexts-save'){
  x.edits.added=(x.edits.added||[]).filter(r=>r.text.trim());
  if(commitLibrary({contexts:{...S.contexts,[x.dossier]:cloneData(x.edits)}}))ui.msg={t:'Starting situations saved.'};
 }
 if(a==='contexts-template'){
  const p=periods.find(v=>v.dossier===x.dossier);
  // Lines about one class or species would not fit new ones: keep their text, the player adapts it.
  ui.template={...newSetting(),name:(p.name+' variant').slice(0,60),period:p.name.slice(0,templateFields.period[1]),description:p.context.slice(0,templateFields.description[1]),origins:p.species.join(', ').slice(0,templateFields.origins[1]),
   contexts:contextRows(x).filter(r=>r.on&&r.category==='class').map(r=>r.text.replace(/\s+/g,' ')).join('\n').slice(0,12000)};
  ui.view='setting';
 }
 render();
}
function launchCampaign(setup,sheet){
  const w=worlds[setup.world], t=Date.now();
  const dossier=dossierOf(setup);
  if(dossier){
    setup={...setup,dossier};
    // The start is drawn there: a player's older answers about it stay out.
    if(setup.profile&&setup.profile.role!=='gm'){const {setting,pace,...profile}=setup.profile;setup={...setup,profile}}
  }
  const camp={id:uid(),name:setup.era?sheet.name+" · "+setup.era[0]:w[1],created:t,sheet,setup,provider:setup.profile?.provider || "ollama",journal:[],scene:setup.era?[]:[{t,action:'',narration:w[2],
    choices:openingChoices[setup.world]}],
    worldState:{location:'',objective:setup.era?'':'Respond to the immediate danger.',keys:[],npcs:[],factions:[],clock:0}};
  S.campaigns.unshift(camp);
  S.current=camp.id;
  ui.view='play';
  ui.panel=null;ui.rightPanel=null;
  ui.showLog=false;
  save('Create campaign');
  return camp;
}
function episode(c){
  const st=gameState(c), turn=c.scene?.at(-1);
  return [
    'Last scene · '+(readableScene(turn?.narration).replace(/\s+/g,' ').slice(0,220) || 'The adventure is about to begin.'),
    'Situation · '+[st.location,st.objective].filter(Boolean).join(' — '),
    'Next · '+(c.pendingCheck?'Resolve the pending check.':(['gemini','claude'].includes(c.provider)&&turn?.choices?.[0]) || 'Write your next action.')
  ].join('\n');
}
function encodeCampaign(c,mapFiles=[]){
 const bytes=new TextEncoder().encode(JSON.stringify({v:1,campaigns:[c],mapFiles}));
 let binary='';for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
 return btoa(binary);
}
function decodeCampaign(encoded){
 return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(atob(encoded),c=>c.charCodeAt(0))));
}
function markdownState(c,mapFiles=[]){return '\n\n<!-- vi-studio-gm-state-v1:'+encodeCampaign(c,mapFiles)+' -->\n'}
async function exportEpisode(c){
  let mapFiles;
  try{mapFiles=await collectBackupMaps({campaigns:[c]})}
  catch{ui.msg={bad:1,t:'Could not export all campaign maps.'};gmLog('Markdown export · Map collection failed');render();return}
  gmLog('Export · Markdown requested',false);
  if(hosted(c)){
    const md=['# '+c.name,'',...(c.hostTurns||[]).flatMap(t=>['## Narration',t.narration,'',...t.decisions.map((v,i)=>'- '+(c.hostPlayers[i]?.name||'Player')+' · '+v.action+' — '+v.reason),''])].join('\n')+markdownState(c,mapFiles);
    const link=document.createElement('a'),url=URL.createObjectURL(new Blob([md],{type:'text/markdown;charset=utf-8'}));
    link.href=url;link.download=c.name.replace(/[^\p{L}\p{N}-]+/gu,'-')+'.md';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);return;
  }
  const md=['# '+c.name,'',c.recap || episode(c),'',...(c.scene || []).flatMap(t=>
    [t.action?'### Action · '+t.action:'### Opening', '', readableScene(t.narration), '']),
    '## Decision and dice journal','',...c.journal.slice().reverse().filter(e=>e.kind!=='scene').map(e=>'- '+(e.actor?e.actor+' · ':'')+e.text)].join('\n')+markdownState(c,mapFiles);
  const link=document.createElement('a');
  const url=URL.createObjectURL(new Blob([md],{type:'text/markdown;charset=utf-8'}));
  link.href=url;
  link.download=(c.name.replace(/[^\p{L}\p{N}-]+/gu,'-') || 'session')+'.md';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
// Game time of a period. The server owns it, the page only keeps and shows it.
const dossierGame=c=>!hosted(c)&&Boolean(c.setup?.dossier);
const momentText=at=>'Day '+(Math.floor(at/1440)+1)+' · '+String(Math.floor(at%1440/60)).padStart(2,'0')+':'+String(at%60).padStart(2,'0');
function clockView(c){
 const label=gameState(c).time?.label;
 return label?'<p class="gm-time"><span aria-hidden="true">◷</span> '+esc(label)+'</p>':'';
}
function deadlineView(c){
 const list=gameState(c).time?.deadlines||[];
 return list.length?'<h4>Deadlines</h4>'+list.map(d=>'<p>'+esc(d.text)+' · '+esc(momentText(d.at))+'</p>').join(''):'';
}
// About one scene in ten brings back an old detail, or someone the player has not seen for a while.
function callbackFor(c){
 const st=gameState(c),turns=c.scene?.length||0;
 if(turns<10||turns-(st.calledBack||0)<10)return '';
 const seed=(st.seeds||[]).find(s=>turns-s.turn>=6);if(seed)return seed.text;
 const recent=(c.scene||[]).slice(-6).map(t=>readableScene(t.narration)+' '+(t.dialogue||[]).map(d=>d.npc).join(' ')).join(' ').toLowerCase();
 return st.npcs.find(n=>n.lastInteraction&&!recent.includes(n.name.toLowerCase()))?.name||'';
}
const secretRules=[
 ['lie',/\b(lying|lies to me|telling (?:me )?the truth|being honest|sincere|hiding something|can i trust|do i (?:trust|believe)|read (?:his|her|their) (?:face|intentions)|ment|mens|mentent|la verite|sinceres?|cache quelque chose|lui faire confiance)\b/],
 ['trap',/\b(?:look|check|search|watch|scan|inspect|examine|is|cherche|verifie|fouille|inspecte|examine|repere|est)\b.*\b(?:traps?|tripwires?|ambush|booby|pieges?|embuscade)\b/]
];
const secretAbout=(c,action)=>dossierGame(c)?secretRules.find(([,rule])=>rule.test(plain(action)))?.[0]:undefined;
// The player learns only what the character notices. Kept until the scene is accepted, so a failed narration cannot reroll it.
async function secretCheck(c,action){
 const about=secretAbout(c,action);
 if(!about||c.resolved)return null;
 if(c.secret?.about!==about)c.secret={about,noticed:!['fail','complication'].includes((await systemCheck(c.sheet,'perception','moderate')).degree)};
 return c.secret;
}
async function turnFields(c,action,continuing){
 if(!dossierGame(c))return {};
 const st=gameState(c);
 return {dossier:c.setup.dossier,start:c.setup.start,time:st.time,threatFull:st.clock>=6,plot:c.plot,downfall:c.downfall,calm:st.calm,
  callback:continuing?undefined:callbackFor(c)||undefined,secret:continuing?undefined:await secretCheck(c,action)||undefined};
}
// Written once, before the first scene. The game is complete without it.
async function hiddenStory(c,provider,model){
 if(!dossierGame(c)||!c.setup.start||c.scene?.length||c.plot||c.plotTried)return;
 c.plotTried=true;
 try{
  const reply=await sceneRequest({op:'plot',provider,model,dossier:c.setup.dossier,start:c.setup.start,hero:startHero(c.setup,c.sheet)});
  c.plot=reply.plot;addSpend(c,reply);
 }catch{gmLog('Hidden story · The game starts without one')}
}
function plotDrawer(c){
 let plot;try{plot=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(c.plot||''),x=>x.charCodeAt(0))))}catch{return ''}
 return '<details class="gm-npc-goals"><summary>Hidden story (spoilers)</summary><p>'+esc(plot.truth)+'</p><p><b>'+esc(plot.antagonist.name)+'</b> · '+esc(plot.antagonist.wants)+'</p><ul>'+plot.clues.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul><p>False lead · '+esc(plot.falseLead)+'</p></details>';
}
// Closed chapters go out as summaries. The current one goes out whole, as far as the narrator can read.
function withStory(context,c,provider){
 if(!dossierGame(c)||!c.scene?.length)return context;
 const chapters=(c.chapters||[]).map(x=>x.text);
 if(provider==='ollama')return chapters.length?{...context,chapters:[chapters.at(-1).slice(0,300)]}:context;
 let room=(provider==='claude'?150000:20000)-JSON.stringify(context).length;
 const newest=rows=>{const kept=[];for(const row of rows.slice().reverse()){room-=JSON.stringify(row).length+2;if(room<0)break;kept.unshift(row)}return kept};
 const story=newest(c.scene.slice(c.chapters?.at(-1)?.to||0).map(t=>[String(t.action||''),sceneText(t)])),past=newest(chapters);
 return {...context,...(past.length?{chapters:past}:{}),...(story.length?{story}:{})};
}
const sceneText=t=>[readableScene(t.narration),...(t.dialogue||[]).map(d=>d.npc+': '+d.line)].join(' ');
function trimChapters(c){if(c.chapters)c.chapters=c.chapters.filter(x=>x.to<=c.scene.length)}
async function closeChapter(c,event,provider,model){
 if(!dossierGame(c))return;
 const from=c.chapters?.at(-1)?.to||0,to=c.scene.length,last=c.scene.at(-1);
 if(to-from<20&&!(event&&to-from>=5))return;
 const scenes=c.scene.slice(from,to),since=scenes[0].t;
 let text=[...new Set(c.journal.filter(e=>e.kind==='event'&&e.t>=since&&e.text!=='Secret check').reverse().map(e=>e.text)),readableScene(last.narration).slice(0,240)].join(' · ').slice(-900);
 if(provider!=='ollama')try{
  const reply=await sceneRequest({op:'chapter',provider,model,dossier:c.setup.dossier,language:c.setup.profile?.language,scenes:scenes.map(t=>[String(t.action||'').slice(0,300),sceneText(t).slice(0,1500)])});
  text=reply.summary;addSpend(c,reply);
 }catch{gmLog('Chapter summary · Short version kept')}
 if(!S.campaigns.includes(c)||c.scene[to-1]!==last||(c.chapters?.at(-1)?.to||0)!==from)return;
 c.chapters=[...(c.chapters||[]),{from,to,text}];save('Chapter closed');
}
function keepTurnFields(c,reply,sent,t){
 if(!reply.time)return;
 const st=c.worldState,turns=c.scene.length;
 st.time=reply.time;
 if(reply.threatSpent)st.clock=0;
 if(Number.isInteger(reply.calm))st.calm=reply.calm;
 if(sent.callback){st.calledBack=turns;st.seeds=(st.seeds||[]).filter(s=>s.text!==sent.callback)}
 if(reply.seed)st.seeds=[...(st.seeds||[]),{text:reply.seed,turn:turns}].slice(-12);
 if(reply.event)c.journal.unshift({kind:'event',t,text:'Major event · '+reply.event.name+(reply.event.result==='happened'?'':' · '+reply.event.result)});
 if(sent.secret)c.journal.unshift({kind:'event',t,text:'Secret check'});
 delete c.secret;delete c.downfall;
}
// At 0 vitality the story goes on somewhere worse.
const falls=[
 ['Captured. The character wakes up locked in, their equipment out of reach nearby.',()=>{}],
 ['Robbed and left for dead. Half of the money is gone.',sh=>{sh.credits=Math.floor(sh.credits/2)}],
 ['Saved by a stranger who paid for the treatment and expects 150 in return.',(sh,c)=>{const m=memoryOf(c);c.memory={...m,facts:[...m.facts,{kind:'debt',text:'Owes 150 to the stranger who saved them',t:Date.now()}].slice(-80)}}]
];
async function downfall(c){
 if(!dossierGame(c)||ui.busy||ui.playing)return;
 if(!c.downfall){
  if(c.sheet.hp>0)return;
  let roll;ui.busy=true;
  try{roll=await api('/api/game-master/roll',{method:'POST',body:JSON.stringify({kind:'pool',formula:'1d6'})})}
  catch{ui.busy=false;ui.msg={bad:1,t:'Rules service unavailable. Try again.'};render();return}
  ui.busy=false;
  const previous=rollSnapshot(c),point=beforeAction(c,'action'),[text,apply]=falls[Math.ceil(roll.total/2)-1];
  point.resources=resources(c);
  apply(c.sheet,c);c.sheet.hp=Math.max(1,Math.ceil(c.sheet.hpMax/4));
  c.enemies=undefined;c.pendingCheck=null;c.intent=undefined;c.downfall=text;
  c.journal.unshift({kind:'event',t:Date.now(),text});
  rememberAction(c,point);if(!saveRoll(c,previous,'After the fall')){render();return}
 }
 return playTurn(c,'');
}
// A short reminder after a real break. Written by code, so it costs nothing and invents nothing.
function previously(c){
 const story=c.scene||[],last=story.at(-1);
 if(!dossierGame(c)||story.length<3||Date.now()-last.t<3*3600e3)return '';
 const first=text=>readableScene(text).replace(/\s+/g,' ').match(/^.*?[.!?…](?=\s|$)/)?.[0].slice(0,200)||readableScene(text).slice(0,160);
 const st=gameState(c);
 return ['Previously',...story.slice(-3).map(t=>'· '+first(t.narration)),[st.time?.label,st.objective].filter(Boolean).join(' · ')].filter(Boolean).join('\n');
}
// Between two scenes the player decides how long life goes on quietly.
const pauses=[['A few hours','Let three hours pass.'],['Until morning','Let time pass until morning.'],['A day','Let one day pass.'],['A week','Let one week pass.']];
function pauseView(c,canPlay){
 if(!dossierGame(c)||!c.scene?.length||c.enemies?.some(e=>e.hp>0))return '';
 return '<details class="gm-pass"><summary class="gm-btn">Let time pass</summary><div class="gm-row">'+pauses.map(([name],i)=>'<button type="button" class="gm-btn" data-act="pass-time" data-n="'+i+'"'+disabled(!canPlay)+'>'+name+'</button>').join('')+'</div></details>';
}
async function skipTime(c,days){
 if(!dossierGame(c)||ui.playing||c.intent||c.resolved)return;
 try{
  const {time}=await api('/api/game-master',{method:'POST',body:JSON.stringify({op:'time',dossier:c.setup.dossier,time:gameState(c).time,world:c.setup.start?.world?.name,days})});
  const previous=rollSnapshot(c),point=beforeAction(c,'action');
  c.worldState={...gameState(c),time};
  c.journal.unshift({kind:'event',t:Date.now(),text:'Cheat · '+time.label});
  rememberAction(c,point);saveRoll(c,previous,'Move time');
 }catch(e){ui.msg={bad:1,t:e.message}}
 render();
}
function worldPanel(c){
  const st=gameState(c);
  const label=({dnd:'Siege',middle:'Peril',starwars:'Alert',cyberpunk:'Exposure',scifi:'Storm',mystery:'Pressure',horror:'Dread'})[c.setup?.world || 'starwars'];
  return '<section class="gm-card gm-world"><h3>Campaign state</h3>'+clockView(c)+(canCarry(c)?'<button class="gm-btn gm-choice gm-wide" data-act="carry-hero"'+disabled(ui.playing)+'>Continue one year later, in Revan’s Empire</button>':'')+
    '<p>'+esc(st.location || 'Location to discover')+'</p>'+
    '<h4>Active objective</h4><p>'+esc(st.objective || 'Play to discover an objective.')+'</p>'+
    '<h4>'+label+' · '+st.clock+'/6</h4><meter aria-label="'+label+'" min="0" max="6" value="'+st.clock+'"></meter>'+
    deadlineView(c)+'<h4>Key objects</h4><p>'+esc(st.keys.join(', ') || 'None recorded')+'</p>'+
    '<h4>Factions</h4><p>'+esc(st.factions.join(', ') || 'None encountered')+'</p>'+
    '<h4>NPCs</h4>'+(st.npcs.map(n=>'<p><b>'+esc(n.name)+'</b> · '+esc(n.attitude||'Unknown')+(hosted(c)&&n.goal?'<br>'+esc(n.goal):'')+'</p>').join('') || '<p>None encountered</p>')+'<button class="gm-btn" data-act="npc-roster">NPC relationships</button>'+
    '</section>';
}
let gameSettingsExpanded=false;
let campaignsExpanded=true,archivesExpanded=false,settingsExpanded=true;
function campaignSummary(c){
 const turns=hosted(c)?(c.hostTurns||[]).length:(c.scene||[]).length;
 return esc(c.sheet.name)+' · '+esc(classOf(c.sheet).name)+' · '+turns+' '+(turns===1?'turn':'turns');
}
function campaignArt(c){
 const image=portrait(c.sheet.photo);
 return '<div class="gm-campaign-art">'+(image||gmIcon('file'))+'</div>';
}
function campaignCard(c,i){
 const archived=!!c.archivedAt;
 return tile('run',i)+campaignArt(c)+'<div class="gm-campaign-copy"><h3>'+esc(c.name)+'</h3><p class="gm-muted">'+campaignSummary(c)+'</p><p class="gm-campaign-date">'+esc(campaignDateLabel(c))+'</p></div>'+
 '<div class="gm-row">'+(archived?libraryButton('restore-run',c.id,'Restore'):libraryButton('open',c.id,'Continue'))+
 '<details class="gm-card-options"><summary aria-label="Campaign options" title="Campaign options">⋯</summary><div>'+libraryButton('edit-run',c.id,'Edit')+
 (archived?'':libraryButton('archive-run',c.id,'Archive'))+libraryButton('del',c.id,'Delete')+'</div></details></div></article>';
}
// The last game, large: its picture, and what is needed to pick it up again, on a dark veil.
function resumeCard(c){
 const setup=c.setup||{},own=setup.setting?setup.setting.cover:coverOf(setup.world);
 const said=readableScene(c.scene?.at(-1)?.narration||c.hostTurns?.at(-1)?.narration).replace(/\s+/g,' ').trim(),brief=said.length>320?said.slice(0,321).replace(/[\s.,;:!?]*\s\S*$/,'')+'…':said;
 return '<article class="gm-card gm-resume-card">'+gameBanner(setup.world,setup.era?.[0],setup.profile?.period,own,true)+
  '<div class="gm-resume-veil">'+campaignArt(c)+'<div class="gm-resume-copy"><h3>'+esc(c.name)+'</h3><p class="gm-muted">'+campaignSummary(c)+'</p><p class="gm-resume-said">'+esc(brief||gameState(c).objective||'Ready for the next turn.')+'</p><small>'+esc(campaignDateLabel(c))+'</small></div>'+
  '<button class="gm-btn primary" data-act="resume">Continue '+gmIcon('right')+'</button></div></article>';
}
function vHome(){
 const last=latest(),active=activeCampaigns(),archived=S.campaigns.filter(c=>c.archivedAt);
 return '<header class="gm-home-head"><h1>Game Master</h1><div class="gm-row gm-game-files">'+
 '<button class="gm-btn" data-act="export-game" aria-label="Export" title="Export"'+disabled(!S.campaigns.length)+'>'+gmIcon('export')+'</button>'+
 '<button class="gm-btn" data-act="import" aria-label="Import" title="Import">'+gmIcon('import')+'</button><input type="file" data-file accept="application/json,text/markdown,.json,.md,.markdown" hidden>'+
 '<details class="gm-settings-menu" data-game-settings '+(gameSettingsExpanded?'open':'')+'><summary class="gm-btn">'+gmIcon('settings')+'<span>Game settings</span>'+gmIcon('down')+'</summary>'+launchBar()+'</details><button class="gm-btn'+(last?'':' primary')+'" data-act="new">'+gmIcon('add')+'<span>New campaign</span></button></div></header>'+msg()+
 '<div class="gm-home-grid"><section class="gm-last"><h2>Last played</h2>'+
 (last?resumeCard(last):'<div class="gm-card gm-empty"><p>No campaign played yet.</p><span>Choose a game to begin.</span></div>')+'</section>'+
 '<section class="gm-home-settings"><details class="gm-settings-fold" data-settings-fold '+(settingsExpanded?'open':'')+'><summary>Games <span>'+cards().length+'</span></summary><button class="gm-btn" data-act="add-setting">'+gmIcon('add')+'<span>Add game</span></button>'+presets()+'</details></section>'+
 '<div class="gm-home-main"><details class="gm-campaigns" data-campaigns '+(campaignsExpanded?'open':'')+'><summary>Saved campaigns <span>'+active.length+'</span></summary><div class="gm-campaign-grid">'+
 (S.campaigns.map((c,i)=>!c.archivedAt?campaignCard(c,i):'').join('')||'<p class="gm-muted gm-empty">No saved campaigns.</p>')+'</div></details>'+
 '<details class="gm-campaigns gm-archives" data-archives '+(archivesExpanded?'open':'')+'><summary>Archived campaigns <span>'+archived.length+'</span></summary><div class="gm-campaign-grid">'+
 (S.campaigns.map((c,i)=>c.archivedAt?campaignCard(c,i):'').join('')||'<p class="gm-muted gm-empty">No archived campaigns.</p>')+'</div></details></div></div>';
}
function vNew(){
  if(ui.hero) return creation();
  if(ui.express) return '<div class="gm-head"><h2>New Game</h2><p>'+esc(worlds[quick.world][0])+'</p></div>'+
    '<form class="gm-card gm-form" data-gm-express>'+msg()+'<label>Character concept<input name="concept" required maxlength="60" placeholder="A disgraced navigator"></label>'+
    '<label>Strength<input name="strength" required maxlength="100"></label>'+
    '<label>Flaw<input name="flaw" required maxlength="100"></label>'+
    '<div class="gm-row"><button type="submit" class="gm-btn primary">Start adventure</button><label class="gm-import-sheet">Import Vi character<input type="file" data-gm-sheet accept=".json,application/json"></label><button type="button" class="gm-btn" data-act="home">Cancel</button></div></form>';
  const f=ui.form,ar=arch(f.arch),vals=[...PACK.attribute_array].sort((a,b)=>b-a).filter((v,i,x)=>x.indexOf(v)===i);
  return '<div class="gm-head"><h2>New campaign</h2><p>'+esc(PACK.name)+'. '+esc(PACK.era_default)+'</p></div>'+msg()+
  '<div class="gm-card gm-form">'+
  '<label>Campaign name<input data-f="camp" value="'+esc(f.camp)+'" maxlength="80" placeholder="Optional"></label>'+
  '<label>Scenario<select data-f="seed">'+opt([['','Start with a blank page']].concat(PACK.scenario_seeds.map(s=>[s.id,s.title])),f.seed)+'</select></label>'+
  '<label>Character name<input data-f="name" value="'+esc(f.name)+'" maxlength="60"></label>'+
  '<label>Archetype<select data-f="arch">'+opt(AR.filter(a=>!a.oldOnly).map(a=>[a.id,a.name]),f.arch)+'</select></label>'+
  '<p class="gm-muted">'+esc(ar.summary)+' <b>'+esc(ar.trait.name)+':</b> '+esc(ar.trait.text)+'</p>'+
  '<fieldset><legend>Attributes: use each value once ('+PACK.attribute_array.map(fmt).join(', ')+')</legend><div class="gm-attrs">'+
  A.map(a=>'<label>'+esc(a.name)+'<select data-a="'+a.id+'">'+vals.map(v=>'<option value="'+v+'"'+(f.attrs[a.id]===v?' selected':'')+'>'+fmt(v)+'</option>').join('')+'</select></label>').join('')+'</div></fieldset>'+
  '<div class="gm-row"><button class="gm-btn primary" data-act="create">Create campaign</button><button class="gm-btn" data-act="home">Cancel</button></div></div>'}
const steps=(k,list)=>list.map(n=>'<button class="gm-btn" data-act="adj" data-k="'+k+'" data-n="'+n+'" aria-label="'+(n>0?'Add ':'Remove ')+Math.abs(n)+'">'+fmt(n)+'</button>').join('');
function gmModelName(model){
 return String(model||'').replace(/[^a-z0-9._:/-]/gi,'').slice(0,70);
}
function logGMTrace(trace,tag){
 if(!Array.isArray(trace))return;
 for(const row of trace){
  const stage=({catalog:'Model list',generation:'Generation',scene:'Scene check',lore:'Period cards'})[row.stage];
  if(!stage||!['ok','limit','error','obstacle','combat','cleaned','conflict','period','noted','unfinished','incomplete'].includes(row.status))continue;
  const parts=[tag,stage,row.status];
  if(['hit','miss','refresh'].includes(row.cache))parts.push('cache '+row.cache);
  if(Array.isArray(row.cards))parts.push(row.cards.join(', ')||'none');
  if(Number.isFinite(row.ms))parts.push(row.ms+' ms');
  if(Number.isFinite(row.input))parts.push('in '+row.input);
  if(Number.isFinite(row.output))parts.push('out '+row.output);
  if(row.stage==='generation'&&row.ms>0&&Number.isFinite(row.output))parts.push('end-to-end '+Math.round(row.output*10000/row.ms)/10+' tok/s');
  gmLog(parts.join(' · '),row.status==='error');
 }
}
function logLocalTurns(stats,model,tag){
 if(!Array.isArray(stats))return;
 const name=gmModelName(model);
 for(const [index,row] of stats.entries()){
  const parts=[tag,name,index?'Retry':'Turn',row.outcome,'ctx '+row.ctx];
  const add=(label,n,unit='')=>{if(Number.isFinite(n))parts.push(label+' '+n+unit)};
  add('total',row.elapsedMs,' ms');add('load',row.loadMs,' ms');
  add('prompt',row.promptMs,' ms');add('generation',row.generationMs,' ms');
  add('in',row.input);add('out',row.output);add('cap',row.limit);
  if(row.diagnosis)parts.push('Ollama '+row.diagnosis);
  if(row.generationMs>0)add('speed',Math.round(row.output*10000/row.generationMs)/10,' tok/s');
  gmLog(parts.join(' · '),false);
 }
}

function gmRankModels(models,provider){
 const preferred=m=>provider==='claude'?/haiku/i.test(m):provider==='ollama'?/^gemma3:4b(?:$|-)/i.test(m):/gemini35flashlite/i.test(m.replace(/[^a-z0-9]/gi,''));
 return [...new Set(models)].filter(m=>typeof m==='string'&&!/:batch$/i.test(m)).sort((a,b)=>Number(preferred(b))-Number(preferred(a)));
}
function gmProfile(){
 try{const p=localStorage.getItem('vi.gm.profile');if(['Fast','Immersive'].includes(p))return p}catch{}
 return 'Balanced'
}
function gmProfilePicker(waiting){
 return '<label>Generation profile<select data-gm-profile'+disabled(waiting)+'>'+opt(['Fast','Balanced','Immersive'].map(v=>[v,v]),gmProfile())+'</select></label>'
}
// Claude writes the scene live. The draft is only shown: the checked result arrives last.
async function liveScene(data){
 const response=await fetch('/api/game-master/stream',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...data,technical:true})});
 if(!response.ok){
  const body=await response.json().catch(()=>({}));
  throw Object.assign(Error(body.error?.message||'Request failed ('+response.status+').'),{status:response.status,code:body.error?.code});
 }
 const reader=response.body.getReader(),decoder=new TextDecoder();let buffer='';
 for(;;){
  const {done,value}=await reader.read();
  buffer+=decoder.decode(value||new Uint8Array(),{stream:!done});
  const packets=buffer.split('\n\n');buffer=packets.pop();
  for(const packet of packets){
   const row=JSON.parse(packet.replace(/^data: ?/,''));
   if(row.type==='draft'){ui.draft=row.text;const box=root?.querySelector('[data-live-scene]');if(box){box.textContent=readableScene(row.text);const story=box.closest('.gm-story');if(story)story.scrollTop=story.scrollHeight}}
   else if(row.type==='result')return row.result;
   else if(row.type==='error')throw Object.assign(Error(row.error.message),{status:row.status,code:row.error.code,gmTrace:row.gmTrace});
  }
  if(done)throw Error('The scene was cut short. Try again.');
 }
}
const money=n=>'$'+(n<.1?n.toFixed(3):n.toFixed(2));
const spendText=c=>c.spend?' Last scene '+money(c.spend.last)+' · Campaign '+money(c.spend.total)+'.':'';
function addSpend(c,reply){if(reply?.cost>0)c.spend={last:reply.cost,total:(c.spend?.total||0)+reply.cost}}
async function sceneRequest(data,fallback=false){
  data={...data,profile:gmProfile()};
  if(data.context?.campaignMemory)gmLog('Memory · '+data.provider+' · '+data.op+' · '+data.context.campaignMemory.recent.length+' records',false);
  const operation=({models:'Load models',turn:data.context?.continuing?'Continue narration':'Narration',plot:'Hidden story',chapter:'Chapter summary',exam:'Narrator exam',players:'Generate players',player_decision:'Player decision'})[data.op];
  const provider=({gemini:/gemini/i.test(data.model||'')?'Gemini / Open WebUI':'Open WebUI',claude:'Claude API'})[data.provider]||'Ollama';
  const started=Date.now();
  const id='#'+started.toString(36).slice(-5)+'-'+(++gmSequence);
  const title=[id,operation,provider,gmModelName(data.model),data.profile].filter(Boolean).join(' · ');
  const label=()=>title+' · '+(Date.now()-started)+' ms';
  gmLog(title+(fallback?' · Fallback':'')+' · Started',false);
  try{
    const reply=data.provider==='claude'&&data.op==='turn'?await liveScene(data):await api('/api/game-master',{method:'POST',body:JSON.stringify({...data,technical:true})});
    logGMTrace(reply?.gmTrace,id);
    logLocalTurns(reply?.gmStats,data.model,id);
    if(reply){delete reply.gmStats;delete reply.gmTrace}
    if(data.op==='models'){
      if(!Array.isArray(reply?.models)) throw new SyntaxError();
      gmLog(id+' · Available models · '+reply.models.length,false);
      if(!reply.models.length){
        gmLog(label()+' · No compatible model found');
        return reply;
      }
    }else if(data.op==='players'||data.op==='player_decision'){
      const rows=data.op==='players'?reply?.players:reply?.decisions;
      if(!Array.isArray(rows)||rows.length!==data.context.count)throw new SyntaxError();
    }else if(['plot','chapter','exam'].includes(data.op)){
      if(!reply?.[{plot:'plot',chapter:'summary',exam:'question'}[data.op]])throw new SyntaxError();
    }else if(!reply?.narration || !Array.isArray(reply.choices)) throw new SyntaxError();
    gmLog(label()+' · HTTP 200 · OK',false);
    return reply;
  }catch(error){
    logGMTrace(error.gmTrace,id);
    logLocalTurns(error.gmStats,data.model,id);
    const reasons={
      gm_conflict:'Narrative contradiction',gm_repeat:'Repeated scene rejected',gm_turn:'Incomplete or invalid model reply',gm_context:'Campaign context too large',
      gm_key:'Missing Open WebUI key',gm_model:'Model unavailable',gm_cloud:'Open WebUI request failed',
      gm_http:'Ollama request rejected',gm_timeout:'Ollama timed out',gm_offline:'Ollama unreachable',
      gm_invalid:'Unreadable Ollama reply',openwebui_auth:'Open WebUI access denied',
      openwebui_unavailable:'Open WebUI unreachable',credential_missing:'Missing Open WebUI key'
    };
    if(data.provider==='claude')Object.assign(reasons,{gm_key:'Missing Anthropic key',gm_cloud:'Claude API request failed',gm_refusal:'Declined by a safety check',credential_missing:'Missing Anthropic key'});
    const status=error.status?' · HTTP '+error.status:'';
    const reason=Object.hasOwn(reasons,error.code)?reasons[error.code]:
      error.name==='SyntaxError'?'Invalid response format':error.status?'Request rejected':'Connection failed';
    const upstream=error.message?.match(/returned HTTP (\d{3})/);
    gmLog(label()+status+' · '+reason+(upstream?' · Upstream HTTP '+upstream[1]:''));
    throw error;
  }
}
const disabled = value => value ? ' disabled' : '';
const viewTabs = {character:'Character',inventory:'Inventory',npcs:'NPCs',cheats:'Cheats & checks',map:'Map',history:'History'};
const rightTab=id=>['map','history'].includes(id);
const activeLeft=()=>ui.panel||(root?.clientWidth<960?'closed':'character');
const activeRight=()=>ui.rightPanel||(root?.clientWidth<960?'closed':'map');
const drafts = new Map();

function campaignDraft(c){
  if(!drafts.has(c.id)) drafts.set(c.id, {});
  return drafts.get(c.id);
}

function gmProvider(){
  return cur()?.provider==='groq'?'auto':['gemini','auto','claude'].includes(cur()?.provider)?cur().provider:'ollama';
}
const gmShown=models=>models.filter(m=>!(state.hiddenModels||[]).includes(m));
// The list is filtered when loaded, so a new choice means loading it again.
// The rules engine is also loaded without a page, by the parity tests.
document.addEventListener?.('vi:models-shown',()=>{ui.models=undefined;if(route()==='game-master'&&ui.view==='play'&&cur())loadGMModels()});
async function loadGMModels(refresh=false){
  const provider=gmProvider();
  const request=Symbol();
  ui.modelRequest=request;
  ui.loadingModels=true;
  ui.models=[];
  ui.modelProvider=provider;
  ui.modelError='';
  render();
  try{
    let result;
    if(provider==='auto'){
      const order=gmAutoOrder();const providers=order==='local-only'?['ollama']:order==='local'?['ollama','claude','gemini']:['claude','gemini','ollama'];
      let supported=false;
      const results=await Promise.all(providers.map(async p=>{
        try{
          const r=await sceneRequest({op:'models',provider:p,refresh});
          if(r.playersVersion===2)supported=true;
          const models=gmRankModels(gmShown(r.models),p).filter(m=>p!=='claude'||/haiku/i.test(m)).slice(0,1);
          return models.map(m=>p+'::'+m);
        }catch{return []}
      }));
      result={playersVersion:supported?2:0,models:results.flat()};gmLog('Auto routing · '+order+' · '+result.models.map(gmModelName).join(' → '),false);
    }else{
      result=await sceneRequest({op:'models',provider,refresh});
      result={...result,models:gmRankModels(gmShown(result.models),provider)};
    }
    if(ui.modelRequest===request){
      ui.models=result.models;
      if(provider!=='auto')ui.playerSupport=result.playersVersion===2;
      else ui.playerSupport=result.playersVersion===2;
      const c=cur();
      if(c && provider!=='auto' && !ui.models.includes(c.model)){c.model=provider==='gemini'?(ui.models.find(m=>m.toLowerCase().replace(/[^a-z0-9]/g,'').includes('gemini35flashlite'))||''):ui.models[0]||'';save()}
    }
  }catch(error){
    if(ui.modelRequest===request) ui.modelError=error.message;
  }finally{
    if(ui.modelRequest===request){
      ui.loadingModels=false;
      render();
    }
  }
}

const journalFilters=[['all','All'],['scene','Narration'],['decision','Decisions'],['roll','Dice'],['damage','Damage'],['event','World'],['note','Notes'],['direction','Director']];
function journalEvents(c){
 const turns=[...(c.scene||[]),...(c.resolved?.started?[c.resolved]:[])];
 const events=c.journal.slice().reverse().concat(turns.filter(t=>t.action).map(t=>({t:t.started||t.t,kind:'decision',text:t.action})));
 const order=e=>e.kind==='decision'?-1:e.kind==='scene'?1:0;
 return events.sort((a,b)=>a.t-b.t || order(a)-order(b));
}
const journalRows=c=>{
 const filter=ui.journalFilter||'all',names={decision:'Decision',damage:'Damage',event:'World',scene:'Narration',direction:'Director'};
 return journalEvents(c).filter(e=>filter==='all'||e.kind===filter).map(e=>({...e,time:new Date(e.t).toTimeString().slice(0,5),who:e.kind==='roll'?e.actor||c.sheet.name:names[e.kind]||'Note'}));
};
// Copies what the filter shows.
async function copyJournal(c){
 try{await navigator.clipboard.writeText(journalRows(c).map(e=>e.time+' '+e.who+' · '+e.text).join('\n'));toast('Copied')}
 catch{toast('Clipboard unavailable')}
}
function logView(c){
  const filter=ui.journalFilter||'all',events=journalRows(c);
  const rows=events.map(e=>`<li class="gm-kind-${esc(e.kind)} deg-${esc(e.degree||'')}"><time>${e.time}</time><span><b>${esc(e.who)}</b> · ${esc(e.text)}</span></li>`).join('');
  return `<section class="gm-card gm-ledger"><h3>Journal</h3><div class="gm-row gm-ledger-tools"><button class="gm-btn" data-act="copy-journal" title="Copy the entries shown"${disabled(!events.length)}>Copy</button><label>Filter <select data-journal-filter aria-label="Filter journal">${opt(journalFilters,filter)}</select></label></div><ol class="gm-log" role="log" tabindex="0">${rows||'<li>No entries in this view.</li>'}</ol>
    <div class="gm-row gm-note"><textarea data-j data-gm-draft="note" rows="1" aria-label="Journal note" placeholder="Add a note…">${esc(campaignDraft(c).note||'')}</textarea><button class="gm-btn" data-act="note">Add</button></div>
    <div class="gm-row gm-note gm-direct"><textarea data-gm-draft="director" rows="2" maxlength="1600" aria-label="Director instructions" placeholder="Instructions">${esc(campaignDraft(c).director||'')}</textarea><button class="gm-btn" data-act="direct">Queue</button></div>
    ${c.directorQueue?.length?'<div class="gm-direct-queue">'+c.directorQueue.map((v,i)=>'<p>'+esc(v)+' <button class="gm-btn" data-act="unqueue" data-index="'+i+'">Remove</button></p>').join('')+'</div>':''}</section>`;
}
const actionRules=[
 ['save_reflex',/\b(take cover|duck behind|step aside|roll aside|me mets a couvert|mets a couvert|me mets à couvert|roule sur le cote|roule sur le côté)\b/i],
 ['blasters',/\b(fire my blaster|fire the blaster|fire my rifle|squeeze the trigger|tire au blaster|tire au fusil|ouvre le feu)\b/i],
 ['tech',/\b(disable the terminal|override the console|bypass the lock|neutralise le terminal|contourne le verrou)\b/i],
 ['perception',/\b(look around|check my surroundings|listen for|regarde autour|ecoute attentivement|écoute attentivement)\b/i],
 ['save_reflex',/\b(leap|leag|dodge|evade|roll away|disengage|recule|esquive|bondis|fuis|saute)\b/i],
 ['melee',/\b(vibroknife|melee|stab|slash|punch|parry|frappe|poignarde|pare|sabre)\b/i],
 ['blasters',/\b(blast|shoot|fire at|open fire|attack|engage in direct combat|tire|tirer|attaque|abats|mitraille)\b/i],
 ['tech',/\b(hack|slice|bypass|repair|pirate|répare|déverrouille)\b/i],
 ['stealth',/\b(sneak|hide|slip past|infiltrate|cache|infiltre|discrètement)\b/i],
 ['persuasion',/\b(persuade|convince|negotiate|intimidate|convaincs|négocie|intimide)\b/i],
 ['deception',/\b(bluff|deceive|lie to|trompe|mens)\b/i],
 ['perception',/\b(scan|search|inspect|detect|fouille|inspecte|repère)\b/i]
];
// Resolve explicit self-treatment locally. The narrator receives the committed result.
const medpacName=name=>/^med\s*-?\s*pack?$/i.test(name.trim());
function speculativeAction(action){
 return /\b(?:don['’]?t|do not|never|ne pas|sans|pas de|if I|si je|refuse to|refuse de|should I|could I|what if|j.hésite|je ne .*pas|je n.*pas)\b/i.test(action||'') ||
  /^\s*(?:(?:I |je )?(?:ask|tell|discuss|demande|parle)\b|[“"«])/i.test(action||'');
}
const plain=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/['’]/g,' ').replace(/[.!?]+$/,'').trim().replace(/\s+/g,' ').trim();
const worn=sh=>sh.worn||{armor:sh.inv.filter(i=>i.qty&&item(i.id).guard).sort((a,b)=>item(b.id).guard-item(a.id).guard)[0]?.id};
function loadout(sh){
 const names=Object.values(worn(sh)).filter(id=>id&&sh.inv.some(i=>i.id===id)).map(id=>item(id).name);
 return '<p class="gm-muted">Equipped · '+esc(names.join(', ')||'None')+(sh.cover?' · Cover +'+coverBonus(sh)+' · remaining: '+(sh.coverLeft||1):'')+'</p>';
}
function resources(c){
 const {inv,credits,worn,cover,coverLeft}=c.sheet;
 return cloneData({inv,credits,worn,cover,coverLeft,hostEnemies:c.hostEnemies,hostDraft:c.hostDraft,
  allies:(c.hostPlayers||[]).slice(1).map(({sheet:s})=>s)});
}
function restoreResources(c,r){
 for(const k of ['inv','credits','worn','cover','coverLeft'])if(k in r)c.sheet[k]=r[k];else delete c.sheet[k];
 if(r.hostEnemies)c.hostEnemies=r.hostEnemies;
 if(r.hostDraft)c.hostDraft=r.hostDraft;
 if(c.hostPlayers)c.hostPlayers=c.hostPlayers.map((p,i)=>i&&r.allies?.[i-1]?{...p,sheet:r.allies[i-1]}:i?p:{...p,sheet:c.sheet});
}
async function applyHostEffects(c){
 const count=c.hostPlayers?.length||0;
 if(ui.hostEffectTarget!==-1||count<2)return medpacIntent(c,c.hostDraft?.action,true);
 const previous=rollSnapshot(c),point=beforeAction(c,'action'),raw=c.hostDraft?.action;
 if(!raw)return false;
 point.resources=resources(c);
 let ok=true,message='';
 gmBatch=true;
 try{
  for(let i=0;i<count;i++){
   ui.hostEffectTarget=i;ui.msg=null;c.hostDraft={...c.hostDraft,action:raw};
   if(!await medpacIntent(c,raw,true)||ui.msg?.bad){ok=false;message=ui.msg?.t||'Could not apply effects.';break}
  }
 }catch(e){ok=false;message=e.message}
 finally{gmBatch=false;ui.hostEffectTarget=-1}
 if(!ok){
  for(const key of Object.keys(c))if(!Object.hasOwn(previous,key))delete c[key];
  Object.assign(c,previous);ui.msg={bad:1,t:message};gmLog('All players · Effects rolled back');return true;
 }
 c.undoSteps=previous.undoSteps||[];rememberAction(c,point);
 if(saveRoll(c,previous,'Apply effects to all players'))ui.msg={t:'Effects applied to all players.'};
 return true;
}
function medpacIntent(c,raw,host=false){
 if(!raw||ui.busy||ui.playing||c.pendingCheck||c.intent||c.resolved||speculativeAction(raw)||raw.includes('?'))return false;
 const parts=plain(raw).split(/\s*(?:[,;]\s*(?:(?:and|then|puis|et)\s+)?|\s+(?:and then|et puis|and|then|puis|et|ensuite)\s+)\s*/).map(s=>s.replace(/^(?:i |je |j )/,'').replace(/^m (injecte|equipe)/,'$1'));
 const cover=/^(?:take cover|duck behind|hide behind|me mets a couvert|me cache derriere|me mets derriere|prends couverture)\b/;
 const kind=s=>/^(?:eat|mange|manger)\b/.test(s)?'food':cover.test(s)?'cover':/^(?:buy|purchase|sell|give|pay|repay|rembourse|send|transfer|trade|exchange|donne|achete|vends|paie|paye|transfere|echange|equip|unequip|wear|equipe|desequipe|enfile|drink|bois|consume|consomme|inject|injecte|heal|soigne|me soigne|leave cover|quitte la couverture)\b/.test(s)||/^(?:use|utilise|apply|applique|take|prends|administer) .*?(?:med[ -]?pac|stimpa|trousse|bandage|potion|medkit|maxdoc|herbs|herbes|first aid kit)/.test(s);
 const skill=s=>shSystem?realmSkill(c.sheet,s):starSkill(s);
 const shSystem=!!c.sheet.system;
 if(!parts.some(kind)&&!(parts.length>1&&parts.some(skill)))return false;
 const refuse=t=>{ui.msg={bad:1,t};gmLog('Action · Refused · '+t,false);render();return true};
 if(parts.length>4||parts.some(s=>/\b(?:not|never|refuse|might|maybe|if|si|pas|sans|pourrais|should|could|would)\b/.test(s)))return refuse('Clarify your intent. Use up to four explicit steps.');
 const party=cloneData(c.hostPlayers||[]);
 const targetIndex=host?Math.min(Math.max(0,Number(ui.hostEffectTarget??ui.hostCharacterIndex)||0),Math.max(0,party.length-1)):0;
 const sh=cloneData(targetIndex?party[targetIndex].sheet:c.sheet),world=cloneData(gameState(c)),foes=cloneData((host?c.hostEnemies:c.enemies)||[]);
 sh.worn={...worn(sh)};
 const limits=profile(sh),currency=c.setup?.setting?.money||limits.money;
 const events=[],outcomes=[],started=Date.now();
 const paid={...(c.paidCommitments||{})},payments=[];
 let approval=host,roll,success=true;
 const fail=t=>{throw Error(t)};
 function person(name){
  const allies=host?[c.sheet,...party.slice(1).map(p=>p.sheet)].filter((_,i)=>i!==targetIndex):party.slice(1).map(p=>p.sheet);
  const found=[...(world.npcs||[]),...allies,...(host?foes:[])].filter(p=>p&&plain(p.name)===name);
  if(found.length!==1)fail('Specify one known NPC or ally by exact name.');
  return found[0];
 }
 const aliases=new Map(Object.entries({medpack:'medpac','med pack':'medpac','med pac':'medpac','med-pac':'medpac','trousse de soins':'medpac',stimpack:'medpac',stimpak:'medpac','pistolet blaster':'blaster pistol','fusil blaster':'blaster rifle','armure de combat':'combat armor','gilet rembourre':'padded vest','vibrolame':'vibroknife'}));
 function goods(text,list=sh.inv){
  const [,count,label]=text.match(/^(?:(\d+|a|an|the|my|un|une|mon|ma|le|la|du|des|les|l) )?(.+)$/);
  const q=/^\d+$/.test(count)?Number(count):1;
  if(q<1||q>limits.qty)fail('Quantity outside system limits.');
  const names=[label,label.replace(/s$/,'')].flatMap(n=>[n,aliases.get(n)]);
  if(['potion de soin','potion de soins','herbes de soin','trousse de secours'].includes(label))names.push(plain(gear(sh,limits.supply).name));
  const ids=list.filter(i=>names.includes(plain(item(i.id).name))||names.includes(plain(i.id.replace(/_/g,' '))));
  if(ids.length!==1)fail('Specify one available item. Check inventory and spelling.');
  return {id:ids[0].id,q};
 }
 function move(bag,g,sign){
  const row=bag.find(i=>i.id===g.id),n=(row?.qty??0)+sign*g.q;
  if(!Number.isSafeInteger(n)||n<0||n>999)fail('Insufficient stock or inventory limit.');
  if(!n)bag.splice(bag.indexOf(row),1);else if(row)row.qty=n;else bag.push({id:g.id,qty:n});
 }
 const spend=g=>{if(Object.values(worn(sh)).includes(g.id))fail('Unequip this item first.');move(sh.inv,g,-1)};
 function money(p,d){
  const n=p.credits+d;
  if(!Number.isSafeInteger(n)||n<0||n>9999999||Math.abs(d)>limits.max)fail('Insufficient funds or transfer outside system limits.');
  p.credits=n;
 }
 function step(s,i){
  const food=s.match(/^(?:eat|mange|manger) (.+)$/);
  if(food){
   const g=goods(food[1]),entry=item(g.id),name=plain(entry.name);
   const edible=/^(?:apples?|pommes?|bread|pain|berries|baies|fruit|fruits|ration[s]?|food|nourriture|meal|repas|banana|banane|cheese|fromage|meat|viande|fish|poisson|rice|riz|nuts|noix|snack[s]?|carrot[s]?|carotte[s]?)$/.test(name);
   if(!edible)fail('Specify a food item from this character’s inventory.');
   spend(g);return 'Ate '+g.q+' × '+entry.name+' · '+sh.name
  }
  if(cover.test(s)){if(host)fail("Use the defense modifier in a hosted check.");sh.cover=limits.cover;sh.coverLeft=limits.duration;return 'Cover · +'+limits.cover+' · exchanges: '+limits.duration}
  if(/^(leave cover|quitte la couverture)$/.test(s)){delete sh.cover;delete sh.coverLeft;return 'Cover ended'}
  let m=s.match(/^(equip|unequip|wear|equipe|desequipe|enfile) (.+)$/);
  if(m){
   const {id,q}=goods(m[2].replace(/^de /,"")),slot=gear(sh,id).kind;
   if(q!==1||slot==='consumable'||slot==='story')fail('Choose one wearable item.');
   sh.worn={...worn(sh)};
   if(/^(unequip|desequipe)$/.test(m[1])){
    if(sh.worn[slot]!==id)fail('That item is not equipped.');
    delete sh.worn[slot];return 'Unequipped · '+item(id).name
   }
   sh.worn[slot]=id;return 'Equipped · '+item(id).name
  }
  m=s.match(/^(buy|purchase|sell|achete|vends) (.+?)(?: (?:from|to|a|chez) (.+))?$/);
  if(m){
   const buy=!/^(sell|vends)$/.test(m[1]);
   
   const traders=(world.npcs||[]).filter(n=>/merchant|vendor|trader|marchand|vendeur/i.test([n.name,n.role,n.relationship,n.goal].join(' ')));
   const seller=m[3]?person(m[3]):traders.length===1?traders[0]:null;
   if(!seller||!traders.includes(seller)||seller.attitude==='hostile')fail('Specify an available NPC trader by name.');
   const g=goods(m[2],buy?limits.catalog:sh.inv),cost=gear(sh,g.id).cost;
   if(!Number.isSafeInteger(cost)||cost<1)fail('No catalog price.');
   const price=(buy?cost:Math.floor(cost/2))*g.q;
   money(sh,buy?-price:price);
   if(buy)move(sh.inv,g,1);else spend(g);
   approval=true;return (buy?'Buy ':'Sell ')+g.q+' × '+item(g.id).name+' · '+seller.name+' · '+(buy?'−':'+')+price+' '+currency
  }
  // Accept both recipient-first and amount-first payments.
  const direct=s.match(/^(?:pay|repay|paie|paye|rembourse) (.+?) (\d+) (credits?|coins?|pieces?|gold|or|chinyen|eurodollars?|silver pennies|funds)$/);
  m=direct?[s,direct[2]+' '+direct[3],direct[1]]:s.match(/^(?:give|send|pay|repay|transfer|donne|paie|paye|rembourse|transfere) (.+?) (?:to|a) (.+)$/);
  if(m){
   const p=person(m[2]),cash=m[1].match(/^(\d+) (?:credits?|coins?|pieces?|gold|or|chinyen|eurodollars?|silver pennies|funds)$/);
   approval=true;
   if(cash){
    const n=Number(cash[1]);if(n<1)fail('Enter a positive amount.');
    const debts=/^(?:give|donne) /.test(s)?[]:continuity(c).tracked.filter(x=>x.payment&&plain(x.payment.name)===plain(p.name)&&!c.closedTasks?.includes(x.id));
    const outstanding=debts.filter(x=>(paid[x.id]||0)<x.payment.amount);
    if(debts.length&&!outstanding.length)fail('Commitment already paid. Use give for a new gift.');
    if(outstanding.length>1)fail('Multiple commitments to this recipient. Resolve the ambiguity in Memory first.');
    if(outstanding.length){
     const x=outstanding[0],remaining=x.payment.amount-(paid[x.id]||0);
     if(n>remaining)fail('Payment exceeds remaining commitment: '+remaining);
     paid[x.id]=(paid[x.id]||0)+n;payments.push({name:p.name,n,remaining:remaining-n});
    }
    money(sh,-n);p.credits??=0;money(p,n);return 'Transfer · '+n+' → '+p.name
   }
   const g=goods(m[1]);spend(g);p.inv??=[];move(p.inv,g,1);return 'Give '+g.q+' × '+item(g.id).name+' → '+p.name
  }
  m=s.match(/^(?:trade|exchange|echange) (.+?) (?:for|contre) (.+?) (?:with|avec) (.+)$/);
  if(m){
   const p=person(m[3]),give=goods(m[1]),get=goods(m[2],p.inv||[]);
   spend(give);move(p.inv,get,-1);move(p.inv,give,1);move(sh.inv,get,1);approval=true;
   return 'Trade with '+p.name+' · −'+give.q+' '+item(give.id).name+' / +'+get.q+' '+item(get.id).name
  }
  if(kind(s)){
   m=s.match(/^(?:heal|soigne) (.+?)(?: (?:with|avec) (.+))?$/);
   const use=s.match(/^(?:use|take|inject|apply|administer|drink|consume|injecte|utilise|applique|prends|bois|consomme) (.+?)(?: (?:on|to|sur|a|pour) (.+))?$/);
   if(!m&&!use&&s!=='me soigne')fail('Specify the item and recipient.');
   const name=m?.[1]||use?.[2];
   const p=name&&!/^(me|myself|moi|moi meme|up)$/.test(name)?person(name):sh;
   const g=goods(use?.[1]||m?.[2]||plain(gear(sh,limits.supply).name));
   if(g.id!==limits.supply&&(!g.id.startsWith('custom:')||!/^(med[ -]?pack?|stimpack?|stimpak|medkit|bandage|healing potion|potion of healing|potion de soin[s]?|trousse de soins)$/i.test(item(g.id).name)))fail('Unknown consumable effect.');
   const max=p.hpMax??p.max;
   if(!Number.isSafeInteger(max)||!Number.isSafeInteger(p.hp)||p.hp<0)fail('Set current and maximum HP for this target first.');
   if(p.hp>=max)return 'Full HP · nothing consumed';
   const qty=Math.min(g.q,Math.ceil((max-p.hp)/limits.heal)),amount=Math.min(max-p.hp,qty*limits.heal);
   move(sh.inv,{...g,q:qty},-1);p.hp+=amount;
   return item(g.id).name+' × '+qty+' · '+p.name+' +'+amount+' HP → '+p.hp+'/'+max
  }
  if(skill(s)&&!host&&i===parts.length-1){
   if(sh.system){if(!canRoll(sh,skill(s)))fail('Equip a cyberdeck first.');roll={id:skill(s),realm:true};return 'Check requested · '+roll.id}
   const id=skill(s),attack=['blasters','melee'].includes(id),living=foes.filter(e=>e.hp>0);
   const named=living.filter(e=>(' '+s+' ').includes(' '+plain(e.name)+' '));
   const target=attack?(named.length===1?named[0]:living.length===1?living[0]:null):null;
   if(attack&&!target)fail('Specify one active enemy by name or attack separately.');
   roll={id,target};approval=true;return 'Roll · '+id+(target?' → '+target.name:'')
  }
  fail('Clarify the action or separate the steps. Put one dice check last.');
 }
 try{parts.forEach((s,i)=>events.push(step(s,i)))}
 catch(e){return refuse(e instanceof TypeError?'Invalid campaign data. Check inventory and targets.':e.message)}
 gmLog('Action · Detected '+events.length+' steps · '+parts.map(s=>s.split(' ')[0]).join(' + '),false);
 if(approval&&!gmConfirm('Action plan',events.join('\n')+'\nApply these consequences?'))return true;
 const commit=()=>{
 const previous=rollSnapshot(c),point=beforeAction(c,'action');
 point.resources=resources(c);
 if(!targetIndex)c.sheet=sh;
 if(host&&party[targetIndex])party[targetIndex].sheet=sh;
 c.worldState=world;
 if(payments.length)c.paidCommitments=paid;
 if(host){c.hostPlayers=party;c.hostEnemies=foes;c.hostDraft={...c.hostDraft,action:''}}
 else if(roll?.realm){
  c.enemies=foes;c.pendingCheck={action:raw,skill:roll.id,dc:c.setup?.setting?.level||'moderate',stakes:raw};
 }else{c.enemies=foes;c.resolved={action:raw,started,results:events,success,outcomes,effects:events.slice(0,parts.length)}}
 for(const text of events)c.journal.unshift({kind:'event',text,t:started});
 rememberAction(c,point);
 if(saveRoll(c,previous,'Action applied')){
  for(const p of payments){gmLog('Economy · Payment · '+p.name+' · −'+p.n+' '+currency,false);gmLog('Memory · '+p.name+' · '+(p.remaining?'Remaining '+p.remaining:'Paid'),false)}
  gmLog('Action · '+parts.length+' steps · '+outcomes.length+' rolls · '+(success?'OK':'Partial'),false);
  ui.msg={t:events.join(' · ')};
 }
 render();return true
 };
 if(!roll||roll.realm)return commit();
 return (async()=>{
 if(roll){
  async function check(actor,id,bonus,dc,target){
   const hp=target?.hp;
   const r=await actionCheck(actor,id,bonus,dc,target,sh);
   outcomes.push({actor,skill:id,hit:r.hit,target:target?.name,damage:target?hp-target.hp:0,hpAfter:target?.hp});
   events.push(actor+' · '+r.text);return r.hit;
  }
  success=await check(sh.name,roll.id,mod(sh,roll.id),roll.target?.defense||12,roll.target);
  if(!success)world.clock=Math.min(6,(world.clock||0)+1);
  if(roll.target||!success)for(const e of foes)if(e.hp>0&&sh.hp>0)await check(e.name,'Counterattack',3,guard(sh),sh);
  if(roll.target||outcomes.length>1)tickCover(sh);
 }

 return commit();
 })().catch(e=>{ui.msg={bad:1,t:'Rules service unavailable. No action was applied.'};gmLog('Rules · Action failed');render();return true});
}

const things=/\b(?:controls?|sequence|thrusters?|throttles?|keypad|buttons?|panels?|consoles?|levers?|switch|doors?|gates?|hatch|locks?|walls?|windows?|glass|codes?|coordinates|engines?|hyperdrive|terminals?|cables?|pipes?|conduits?|crates?|lights?|lamps?|cameras?|seals?|barrels?|tanks?|flares?|ceiling|table|portes?|murs?|fenetres?|panneaux?|boutons?|leviers?|serrures?|verrous?|plafond|caisses?|commandes|moteurs?|lumieres?)\b/;
const roles=/\b(enforcer|guard|trooper|soldier|thug|bandit|pirate|hunter|mercenary|assassin|officer|inspector|warrior|raider|gangster|beast|creature|garde|soldat|chasseur|mercenaire|guerrier|creature|bete)s?\b/;
const shotRule=/\b(?:fire|firing) (?:an?|another|two|three|some|several|my|the|at|on|back|blindly|over|past|into)\b/;
const warningShot=/\b(?:warning shots?|(?:over|past|above) (?:his|her|their|the \w+ s) heads?|into the air|fire blindly|covering fire|suppressing fire|tir de sommation|en l air)\b/;
// "Punch the thruster sequence" hits a machine, not a person. Only what follows the verb counts.
function atThing(action,rule){
 const text=plain(action),hit=rule.exec(text);if(!hit)return false;
 const object=text.slice(hit.index).split(/[,;.]| (?:near|by|behind|beside|from|before|while|and|to|with|pres|derriere|et|avec|pour) /)[0];
 return /^punch it\b/.test(object)||(things.test(object)&&!roles.test(object));
}
const starSkill=text=>actionRules.find(([id,rule])=>rule.test(text)&&!(['blasters','melee'].includes(id)&&atThing(text,rule)))?.[0];
const nameParts=name=>plain(name).split(' ').filter(x=>x.length>3&&!/^\d+$/.test(x));
const speaksOf=(text,name)=>{const said=' '+plain(text).replace(/[^\p{L}\p{N}]+/gu,' ')+' ',parts=nameParts(name);return parts.length?parts.some(x=>said.includes(' '+x+' ')||said.includes(' '+x+'s ')):said.includes(' '+plain(name)+' ')};
const sameFoe=(a,b)=>plain(a).replace(/ \d+$/,'')===plain(b);
const namedNpc=(c,action)=>gameState(c).npcs.find(n=>speaksOf(action,n.name));
// Who the hero faces: the person named, then a hostile one on the scene, then the kind of person described.
function foeName(c,action,attack){
 const recent=(c.scene||[]).slice(-2).map(sceneText).join(' ');
 const found=(attack&&namedNpc(c,action))||gameState(c).npcs.find(n=>n.attitude==='hostile'&&speaksOf(recent,n.name));
 if(found)return found.name;
 const role=attack&&roles.exec(plain(action))?.[1];
 return role?role[0].toUpperCase()+role.slice(1):'';
}
// A fight ends when nobody stands, when the story moves on without the enemy, or after two scenes without a sign of them.
function settleEnemies(c,reply,moved,action){
 if(!c.enemies)return;
 const text=sceneText(reply),fought=!moved&&['blasters','melee'].includes(starSkill(action)),general=/\b(?:opponents?|enem(?:y|ies)|attackers?|adversaires?|ennemis?)\b/i.test(text);
 const left=c.enemies.filter(e=>{
  if(e.hp<=0||speaksOf(text,e.name)||fought||(!moved&&general)){delete e.away;return true}
  e.away=(e.away||0)+1;return !moved&&e.away<2;
 });
 if(left.some(e=>e.hp>0))c.enemies=left;else delete c.enemies;
}
function planAction(c,action){
 if(action?.includes('?')||speculativeAction(action))return false;
 if(action&&c.sheet.system&&!c.pendingCheck&&!c.resolved)return realmPlan(c,action);
 if(!action || (c.setup && c.setup.world!=='starwars') || c.resolved || c.pendingCheck) return false;
 const active=c.enemies?.some(e=>e.hp>0);
 const skill=starSkill(action)||(shotRule.test(plain(action))&&!atThing(action,shotRule)?'blasters':'');
 if(!skill) return false;
 // A warning shot is a check, not a wound.
 const attack=['blasters','melee'].includes(skill)&&!warningShot.test(plain(action));
 const known=foeName(c,action,attack);
 const combat=active || attack || (skill==='save_reflex' && known);
 const recent=(c.scene||[]).slice(-3).map(t=>t.narration).join(' ');
 const count=/\b(two|2|deux) (sith |imperial )?(troopers|guards|soldats|gardes)/i.test(recent)?2:1;
 const name=known||(/sith trooper/i.test(recent)?'Sith Trooper':'Opponent');
 const target=active&&attack&&known&&!c.enemies.some(e=>e.hp>0&&sameFoe(e.name,known))&&namedNpc(c,action);
 const enemies=target?[...c.enemies,{name:known,hp:8,defense:13}]:active?c.enemies:combat?Array.from({length:known?1:count},(_,i)=>({name:known||name+' '+(i+1),hp:8,defense:13})):[];
 const named=enemies.filter(e=>e.hp>0&&(' '+plain(action)+' ').includes(' '+plain(e.name)+' '));
 c.intent={action,skill,attack,enemies,target:named.length===1?enemies.indexOf(named[0]):enemies.findIndex(e=>e.hp>0),
   dc:attack?(enemies.find(e=>e.hp>0)?.defense||12):12,
   stakes:attack?'A hit damages the target. Surviving enemies may counterattack.':'Failure advances the threat clock and may trigger enemy attacks.'};
 save();
 render();
 return true;
}
function combatPanel(c){
 const plan=c.intent;
 const enemies=plan?.enemies || c.enemies || [];
 const status=enemies.map(e=>esc(e.name)+' · '+e.hp+' HP').join(' / ');
 if(c.resolved) return '<div class="gm-check">'+status+' <button class="gm-btn primary" data-act="resolve-again"'+disabled(ui.playing)+'>Continue narration</button></div>';
 if(!plan) return status?'<p>'+status+'</p>':'';
 const target=plan.attack?'<select aria-label="Target" data-target>'+opt(enemies.flatMap((e,i)=>e.hp?[[i,e.name]]:[]),plan.target)+'</select>':'';
 return `<div class="gm-check"><p>${esc(plan.action)}</p>${status}<div class="gm-row">${target}
 <b>${esc(plan.skill==='save_reflex'?'Reflex':plan.skill)} · d20 ${fmt(mod(c.sheet,plan.skill))} vs ${plan.attack?'Defense '+(enemies[plan.target]?.defense||12):'DC '+(plan.dc||12)}</b>
 <button class="gm-btn primary" data-act="resolve">Roll d20</button><button class="gm-btn" data-act="cancel-plan">Cancel</button></div>
 <small>${esc(plan.stakes||(plan.attack?'Hit damages the target. Survivors may counterattack.':enemies.length?'Failure triggers enemy attacks.':'Failure raises tension.'))}</small></div>`;
}
// Campaign facts are derived from recorded actions and confirmed state changes.
function memoryOf(c){
 if(c.memory)return c.memory;
 const facts=(c.scene||[]).filter(t=>t.action).slice(-24).map(t=>({kind:'decision',text:String(t.action).slice(0,400),t:t.t}));
 return {facts,notes:[]}
}
function continuity(c,query=''){
 const turns=(hosted(c)?c.hostTurns:c.scene)||[],people=new Map(),timeline=[],tasks=[];
 let goal='',location='';
 const key=s=>String(s||'').trim().toLowerCase();
 const update=n=>{
  if(!n?.name)return;
  const id=key(n.name),old=people.get(id)||{name:n.name,visits:[]};
  for(const field of ['role','attitude','relationship','goal','lastInteraction'])if(n[field])old[field]=String(n[field]).slice(0,100);
  people.set(id,old);return old;
 };
 turns.forEach((turn,i)=>{
  const next=turns[i+1]?.previousState||gameState(c);
  const state=turn.record||(!hosted(c)?next:{});
  const action=[turn.action,turn.adjudication,...(turn.decisions||[]).map(x=>x.action)].filter(Boolean).join(' · ');
  const story=[turn.narration,...(turn.dialogue||[]).map(d=>d.npc+' '+d.line)].join(' ');
  const text=(action+' '+story).replace(/\s+/g,' ').trim();
  const changes=[];
  if(state.location&&location!==state.location){location=state.location;changes.push(location)}
  if(state.objective&&goal!==state.objective){goal=state.objective;changes.push('Objective · '+goal)}
  const seen=new Set();
  for(const n of [...(state.npcs||[]),...(turn.dialogue||[]).map(d=>({name:d.npc}))]){
   if(!n.name)continue;
   const old=people.get(key(n.name)),before=old?.attitude;
   const person=update(n);
   if(before!==person.attitude&&person.attitude)changes.push(person.name+' · '+person.attitude);
   if(turn.record||key(text).includes(key(n.name)))seen.add(person);
  }
  for(const person of people.values())if(key(text).includes(key(person.name)))seen.add(person);
  for(const person of seen)person.visits.push(i+1);
  const detail=[...changes,action||story].filter(Boolean).join(' · ').slice(0,240);
  timeline.push({turn:i+1,text:detail});
  for(const phrase of text.split(/(?<=[.!?])\s+/)){
   const debt=/\b(owe[sd]?|debt|dette|dois rembourser)\b/i.test(phrase);
   if(!debt&&!/\b(promis(?:e[sd]?|es)?|promets|promesse|swear|pledge|je jure|engage à)\b/i.test(phrase))continue;
   const payment=plain(action).match(/^(?:i promise|i owe|je promets|je dois) (?:to pay |de payer |de rembourser )?(.+?) (\d+) (?:credits?|coins?|pieces?|gold|or|chinyen|eurodollars?|silver pennies|funds)(?:\s|$)/);
   const entry={id:String(turn.t)+'-'+i+'-'+tasks.length,turn:i+1,text:(debt?'Debt · ':'Promise · ')+phrase.slice(0,180)};
   if(payment&&!tasks.some(x=>x.turn===i+1&&x.payment)&&Number.isSafeInteger(Number(payment[2]))&&Number(payment[2])>0)entry.payment={name:payment[1],amount:Number(payment[2])};
   tasks.push(entry);
  }
 });
 for(const n of gameState(c).npcs||[])update(n);
 const next=turns.length+1;
 const tracked=[...tasks,...(c.reminders||[]).filter(r=>!r.anchor||turns.some(t=>t.t===r.anchor))];
 const active=tracked.filter(x=>!c.closedTasks?.includes(x.id)&&(!x.payment||(c.paidCommitments?.[x.id]||0)<x.payment.amount)&&(!x.due||x.due<=next));
 const words=key(query).split(/[^\p{L}\p{N}]+/u).filter(w=>w.length>3);
 const score=t=>words.reduce((n,w)=>n+Number(key(t).includes(w)),0);
 const npcs=[...people.values()].sort((a,b)=>Number(key(query).includes(key(b.name)))-Number(key(query).includes(key(a.name)))||(b.visits.at(-1)||0)-(a.visits.at(-1)||0));
 const relevant=timeline.filter(x=>score(x.text)).reverse().sort((a,b)=>score(b.text)-score(a.text))[0];
 const summary=[gameState(c).objective||goal,location,relevant?.text,timeline.at(-1)?.text].filter(Boolean).join(' · ').slice(0,350);
 const recent=[
  ...active.slice().reverse().sort((a,b)=>Number(!!b.due)-Number(!!a.due)||score(b.text)-score(a.text)).slice(0,2).map(x=>({kind:x.due?'due':'possible commitment',text:x.text+(x.payment?' · Remaining '+Math.max(0,x.payment.amount-(c.paidCommitments?.[x.id]||0)):'')})),
  ...npcs.slice(0,2).map(n=>({kind:'contact',text:[n.name,n.role,n.attitude,n.relationship,n.goal,n.lastInteraction].filter(Boolean).join(' · ').slice(0,180)}))
 ];
 return {summary,timeline,npcs,tracked,recent,next};
}
function memoryContext(c,query=''){
 const m=memoryOf(c),v=continuity(c,query);
 const terms=String(query).toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(w=>w.length>3);
 const score=f=>terms.reduce((n,w)=>n+Number(String(f.text).toLowerCase().includes(w)),0);
 const relevant=m.facts.slice(0,-4).filter(f=>score(f)>0).sort((a,b)=>score(b)-score(a)).slice(0,2);
 const mechanics=(c.journal||[]).filter(e=>['roll','damage','economy','inventory','heal','effect'].includes(e.kind)).slice(0,2).reverse().map(e=>({kind:'recorded consequence',text:[e.actor,e.text].filter(Boolean).join(' · ').slice(0,180)}));
 const recent=[...relevant,...m.facts.slice(-2),...mechanics,...v.recent];
 const result={pinned:m.notes.slice(0,12),checkpoints:v.summary?[{turn:v.next-1,scene:v.summary}]:[],recent:recent.slice(-8)};
 gmLog('Memory · '+(hosted(c)?'Player AI':'Narrator')+' · '+v.npcs.length+' contacts · '+v.recent.length+' selected · '+JSON.stringify(result).length+' chars',false);
 return result;
}
function memoryPanel(dialog,c){
 const v=continuity(c),box=document.createElement('div');
 gmLog('Memory · Open · '+v.tracked.length+' commitments',false);
 const row=(tag,text)=>{const e=document.createElement(tag);e.textContent=text;box.append(e);return e};
 row('h3','Campaign summary');row('p',v.summary||'No recorded events yet.');
 row('h3','Contacts & reputation');
 for(const n of v.npcs)row('p',[n.name,n.role,n.attitude,n.relationship,hosted(c)&&n.goal,n.lastInteraction,n.visits.length?'Mentioned on turns '+n.visits.join(', '):''].filter(Boolean).join(' · '));
 row('h3','Commitments & reminders');
 row('p','Detected promises and debts are suggestions. Mark resolved or dismiss inaccurate entries. Reminders inform the narrator without changing stats.');
 const closed=new Set(c.closedTasks||[]);
 for(const x of v.tracked.slice().reverse()){
  const line=row('label',''),check=document.createElement('input');check.type='checkbox';check.checked=closed.has(x.id)||Boolean(x.payment&&(c.paidCommitments?.[x.id]||0)>=x.payment.amount);if(x.payment&&(c.paidCommitments?.[x.id]||0)>=x.payment.amount)check.disabled=true;
  check.onchange=()=>check.checked?closed.add(x.id):closed.delete(x.id);
  line.append(check,document.createTextNode(' Resolved · '+(x.due?'Due turn '+x.due:'Turn '+x.turn)+' · '+x.text+(x.payment?' · Paid '+(c.paidCommitments?.[x.id]||0)+' / '+x.payment.amount:'')));box.append(document.createElement('br'));
 }
 const note=row('input','');note.className='vi-input';note.placeholder='Future consequence';note.maxLength=180;
 const delay=row('input','');delay.className='vi-input';delay.type='number';delay.min=1;delay.max=100;delay.value=1;delay.setAttribute('aria-label','Turns until due');
 row('small','Turns until due · 1 means next turn');
 const history=row('details','');const title=document.createElement('summary');title.textContent='Timeline · '+v.timeline.length;history.append(title);
 for(const x of v.timeline.reverse()){const line=document.createElement('p');line.textContent='#'+x.turn+' · '+x.text;history.append(line)}
 dialog.querySelector('section').before(box);
 return ()=>{
  if(note.value.trim()&&!delay.valueAsNumber){delay.focus();return false}
  if(!delay.reportValidity())return false;
  c.closedTasks=[...closed];
  if(note.value.trim())c.reminders=[...(c.reminders||[]),{id:uid(),text:note.value.trim(),due:v.next-1+delay.valueAsNumber,anchor:(hosted(c)?c.hostTurns:c.scene)?.at(-1)?.t}];
  return true;
 };
}
function recordMemory(c,action,previous,patch){
 const m=memoryOf(c), facts=[...m.facts];
 const add=(kind,text)=>{
  text=String(text||'').trim().slice(0,400);if(!text)return;
  if(facts.at(-1)?.kind===kind&&facts.at(-1)?.text===text)return;
  facts.push({kind,text,t:Date.now()})
 };
 if(action)add('decision',action);
 for(const k of ['location','objective'])if(patch[k]&&patch[k]!==previous[k])add(k,patch[k]);
 for(const npc of patch.npcs||[]){
  const old=(previous.npcs||[]).find(n=>n.name.toLowerCase()===npc.name.toLowerCase());
  if(!old||(npc.goal&&old.goal!==npc.goal))add('npc',npc.name+(npc.goal?' · Goal: '+npc.goal:' · Encountered'));
  if(npc.attitude&&old?.attitude!==npc.attitude)add('relationship',npc.name+' · '+npc.attitude+(npc.relationship?' · '+npc.relationship:''));
  else if(npc.relationship&&old?.relationship!==npc.relationship)add('relationship',npc.name+' · '+npc.relationship);
 }
 c.memory={...m,facts:facts.slice(-80)};
 gmLog('Memory · Recorded · '+facts.length+' facts',false)
}
// Goals are recorded for the narrator. A player only reads that the meeting happened.
function visibleFacts(c,facts){
 if(hosted(c))return facts;
 const met=new Set();
 return facts.map(f=>f.kind==='npc'?{...f,text:f.text.replace(/ · Goal: [^]*$/,' · Encountered')}:f)
  .filter(f=>f.kind!=='npc'||!met.has(f.text)&&met.add(f.text));
}
function npcRoster(c){
 const dialog=document.createElement('dialog');dialog.className='gm-memory gm-galaxy';
 dialog.innerHTML='<article><header><strong>NPC relationships</strong><button class="gm-btn gm-close" aria-label="Close">'+iconSvg('x')+'</button></header><section></section></article>';
 const list=dialog.querySelector('section');
 for(const npc of gameState(c).npcs||[]){
  const card=document.createElement('div'),title=document.createElement('h3');
  title.textContent=npc.name;card.append(title);
  for(const [label,key] of [['Attitude','attitude'],...(hosted(c)?[['Goal','goal']]:[]),['Relationship','relationship'],['Last interaction','lastInteraction']]){
   const line=document.createElement('p');line.textContent=label+' · '+(npc[key]||'Unknown');card.append(line)
  }
  list.append(card)
 }
 if(!list.children.length)list.textContent='No NPCs encountered yet.';
 document.body.append(dialog);dialog.querySelector('button').onclick=()=>dialog.close();
 dialog.onclose=()=>dialog.remove();dialog.showModal()
}
function editMemory(c){
 if(!c)return;
 const dialog=document.createElement('dialog');dialog.className='gm-memory gm-galaxy';
 dialog.innerHTML='<article><header><strong>Campaign memory</strong><button class="gm-btn gm-close" data-close aria-label="Close">'+iconSvg('x')+'</button></header>'+
 '<p>Automatic records follow your actions and changes. Pin up to 12 facts for the narrator.</p>'+
 '<label>Pinned facts · one per line<textarea rows="7" maxlength="2400"></textarea></label>'+
 '<h3>Recent records</h3><section></section><footer><button class="gm-btn" data-save>Save memory</button></footer></article>';
 document.body.append(dialog);
 const m=memoryOf(c),input=dialog.querySelector('textarea'),list=dialog.querySelector('section');
 const applyMemory=memoryPanel(dialog,c);
 input.value=m.notes.join('\n');
 for(const f of [...visibleFacts(c,m.facts)].reverse()){
  const row=document.createElement('p'),pin=document.createElement('button');
  row.textContent=f.kind+' · '+f.text+' ';pin.textContent='Pin';pin.className='gm-btn';
  pin.onclick=()=>{const lines=input.value.split('\n').filter(Boolean);if(lines.length<12&&!lines.includes(f.text))input.value=[...lines,f.text].join('\n')};
  row.append(pin);list.append(row)
 }
 dialog.querySelector('[data-close]').onclick=()=>dialog.close();
 dialog.querySelector('[data-save]').onclick=()=>{
  const old={...c};if(!applyMemory())return;
  c.memory={...memoryOf(c),notes:[...new Set(input.value.split('\n').map(x=>x.trim().slice(0,200)).filter(Boolean))].slice(0,12)};
  if(!saveRoll(c,old,'Campaign memory'))return;dialog.close();render()
 };
 dialog.onclose=()=>dialog.remove();dialog.showModal()
}
// Turns append scenes and prepend journal entries. Never duplicate the campaign or portrait.
function beforeAction(c,kind){
 return JSON.parse(JSON.stringify({
   kind, hostCount:c.hostTurns?.length||0, sceneCount:c.scene?.length || 0, journalCount:c.journal.length,
   memory:memoryOf(c), paidCommitments:c.paidCommitments||{}, world:gameState(c), enemies:c.enemies, intent:c.intent, check:c.pendingCheck,
   pressure:c.sheet.meters?.pressure,draft:campaignDraft(c).action || '', hp:c.sheet.hp
 }));
}
// Snapshot only mutable game fields. Scenes, maps and portraits stay shared.
function rollSnapshot(c){
 return {...cloneData(c),journal:c.journal.slice(),sheet:cloneData(c.sheet),
   ...(c.enemies?{enemies:cloneData(c.enemies)}:{}),...(c.intent?{intent:cloneData(c.intent)}:{})};
}
function saveRoll(c,previous,operation='Dice result'){
 if(save(operation))return true;
 gmLog('Action · Rolled back after save failure');
 for(const key of Object.keys(c))if(!Object.hasOwn(previous,key))delete c[key];
 Object.assign(c,previous);
 return false;
}
function rememberAction(c,point){
 point.damage=point.hp-c.sheet.hp;
 c.undoSteps=[...(c.undoSteps || []).slice(-9),point];
}
function undoAction(c){
 const point=c?.undoSteps?.at(-1);
 if(!point || ui.busy || ui.playing || c.intent)return;
 if(point.hostCount!=null&&point.hostCount!==(c.hostTurns?.length||0)){ui.msg={bad:1,t:'Rewind the newer decision in History first.'};render();return}
 const added=c.journal.length-point.journalCount;
 if(added<0 || point.sceneCount>(c.scene?.length || 0))return;
 const prev={...c,sheet:cloneData(c.sheet)},hp=c.sheet.hp;
 c.scene=(c.scene || []).slice(0,point.sceneCount);
 trimChapters(c);
 c.journal=c.journal.filter((entry,i)=>i>=added || entry.kind==='note');
 c.sheet.hp=Math.min(c.sheet.hpMax, Math.max(0,hp+point.damage));
 if(point.resources){restoreResources(c,point.resources);if(isDn(c.sheet.system)&&!c.sheet.worn){delete c.sheet.baseProtection;restoreLoadout(c.sheet)}}
 if(point.usedItem){
  const entry=c.sheet.inv.find(i=>i.id===point.usedItem);
  if(entry)entry.qty++;else c.sheet.inv.push({id:point.usedItem,qty:1});
 }
 if(point.pressure!=null)c.sheet.meters.pressure=point.pressure;
 c.worldState=point.world;
 if(point.paidCommitments)c.paidCommitments=point.paidCommitments;
 if(point.memory)c.memory=point.memory;else delete c.memory;
 c.enemies=point.enemies;
 c.pendingCheck=point.check || null;
 c.intent=point.intent;
 c.resolved=undefined;c.downfall=undefined;c.secret=undefined;
 c.recap='';
 c.undoSteps=c.undoSteps.slice(0,-1);
 if(saveRoll(c,prev,'Undo action')){
   const draft=campaignDraft(c);
   if(!draft.action)draft.action=point.draft;
   ui.msg={t:point.intent || point.check?'Roll undone. You can roll again.':'Last action undone.'};
 }
 render();
}
async function resolveAction(c){
 const plan=cloneData(c.intent);
 if(!plan || ui.playing || ui.busy) return;
 const point=beforeAction(c,'roll'),previous=rollSnapshot(c);
 point.resources=resources(c);
 const staged=cloneData(c.sheet),journal=[];
 const results=[],started=Date.now(),outcomes=[];
 ui.busy=true;
 let animation;
 async function roll(actor,label,bonus,dc,target){
  const before=target?.hp;
  const {hit,text,display}=await actionCheck(actor,label,bonus,dc,target,staged);
  if(!animation)animation=display;
  results.push(actor+' · '+text);
  const damage=target?before-target.hp:0,t=Date.now();
  outcomes.push({actor,skill:label,hit,target:target?.name,damage,hpAfter:target?.hp});
  const split=damage?text.lastIndexOf(' · '+target.name+' −'):-1;
  journal.unshift({kind:'roll',actor,degree:hit?'success':'fail',text:split<0?text:text.slice(0,split),t});
  if(damage)journal.unshift({kind:'damage',text:target.name+' −'+damage+' HP → '+target.hp+' HP',t});

  return hit;
 }
 const foe=plan.attack?plan.enemies[plan.target]:null;
 try{
 const success=await roll(staged.name,plan.skill,mod(staged,plan.skill),foe?.defense || plan.dc || 12,foe);
 const nextWorld=!success?{...gameState(c),clock:Math.min(6,gameState(c).clock+1)}:null;
 if(plan.attack || !success){
  for(const enemy of plan.enemies){
   if(enemy.hp && staged.hp) await roll(enemy.name,'Counterattack',3,guard(staged),staged);
  }
 }
 c.enemies=plan.skill==='save_reflex'&&!plan.attack&&success?[]:plan.enemies;
 if(nextWorld)c.worldState=nextWorld;
 if(plan.attack||outcomes.length>1)tickCover(staged);
 Object.assign(c.sheet,staged);c.journal.unshift(...journal);
 ui.busy=false;
 c.resolved={action:plan.action,started,results,success,outcomes};
 delete c.intent;
 rememberAction(c,point);
 if(!saveRoll(c,previous,'Resolve action')){render();return}
 for(const row of outcomes)gmLog('Dice · '+(row.skill==='Counterattack'?'Counterattack':'Action')+' · '+(row.hit?'Success':'Failure')+' · Damage '+row.damage,false);
 ui.busy=true;
 root?.querySelectorAll('button,select').forEach(el=>el.disabled=true);
 try{await window.ViDice?.show(animation,{anchor:root?.querySelector('[data-act=resolve]')})}
 catch{gmLog('Dice · Animation failed')}
 finally{ui.busy=false}
 render();
 if(cur()===c && ui.view==='play' && c.resolved) return playTurn(c,plan.action);
 }catch(e){ui.busy=false;ui.msg={bad:1,t:'Rules service unavailable. No action was applied.'};gmLog('Rules · Action failed');render()}

}

function atlasField(x){
 return '<label>Setting map · PNG, JPEG or WebP<input type="file" data-map-upload accept="image/png,image/jpeg,image/webp"></label>'+
 (x.atlasKey?'<div class="gm-row">'+esc(x.atlasName)+' <button type="button" class="gm-btn" data-act="clear-atlas">Remove map</button></div>':'')
}
async function attachAtlas(x,file){
 if(!file||ui.uploading)return;
 ui.uploading=true;
 try{
  if(!['image/png','image/jpeg','image/webp'].includes(file.type))throw Error();
  const bitmap=await createImageBitmap(file);bitmap.close();
  const key='atlas:'+crypto.randomUUID();
  await galaxyImage(key,file);x.atlasKey=key;x.atlasName=file.name;ui.msg=null
 }catch{gmLog('Map · Upload failed');ui.msg={bad:true,t:'Cannot store this map. Check the image format and local storage.'}}
 finally{ui.uploading=false;render()}
}
const mapName=c=>!c.setup?.world||c.setup.world==='starwars'?'Galaxy Map':'World Map';
const mapButton=c=>'<button class="gm-btn gm-atlas" data-act="galaxy">Maps</button>';
function mapInfo(c){
 const w=gameState(c);
 const maps=(c.maps||[]).slice().sort((a,b)=>['Galaxy Map','World Map','Local Map'].indexOf(a.type)-['Galaxy Map','World Map','Local Map'].indexOf(b.type));
 return '<h3>Current location</h3><strong>'+esc(w.location||'Not established yet')+'</strong><p>'+esc(w.environment||'')+'</p>'+
 '<h3>Maps</h3><div class="gm-map-list">'+(maps.map(m=>'<button class="gm-btn" data-act="open-map" data-id="'+esc(m.id)+'"><img class="gm-map-thumb" data-map-thumb="'+esc(m.id)+'" alt=""><small>'+esc(m.type)+'</small><span>'+esc(m.name)+'</span></button>').join('')||'<p>No maps saved yet.</p>')+'</div>'+
 '<button class="gm-btn" data-act="galaxy">Manage maps</button>'
}
const mapMigrations=new Set();
async function discoverMaps(c){
 if(c.maps||mapMigrations.has(c.id)||typeof indexedDB==='undefined')return;
 mapMigrations.add(c.id);
 try{
  const setting=c.setup?.setting;
  const defaults=setting?(settingsList().find(x=>x.id===setting.id)||setting):changes(c.setup?.world||'starwars');
  const ids=['session:'+c.id,defaults.atlasKey,...(mapName(c)==='Galaxy Map'?[galaxyKey(c)]:[])].filter(Boolean);
  const found=[];
  for(const id of new Set(ids)){const file=await galaxyImage(id);if(file)found.push({id,type:mapName(c),name:file.name})}
  if(!c.maps&&S.campaigns.includes(c)){c.maps=found;if(!save())delete c.maps;else if(cur()===c&&ui.view==='play'&&activeRight()==='map')render()}
 }catch{gmLog('Map library · Could not load existing maps')}
 finally{mapMigrations.delete(c.id)}
}
const mapThumbCache=new Map();
async function loadMapThumb(id){
 if(!mapThumbCache.has(id)){
  const task=(async()=>{
   const file=await galaxyImage(id);if(!file)return '';
   const bitmap=await createImageBitmap(file);
   try{
    const scale=Math.min(700/bitmap.width,400/bitmap.height,1);
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
    canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);
    return canvas.toDataURL('image/webp',.82);
   }finally{bitmap.close()}
  })().catch(()=>{gmLog('Map · Thumbnail failed');mapThumbCache.delete(id);return ''});
  if(mapThumbCache.size>=64)mapThumbCache.delete(mapThumbCache.keys().next().value);
  mapThumbCache.set(id,task);
 }
 return mapThumbCache.get(id);
}
function hydrateMapThumbs(){
 for(const img of root?.querySelectorAll('[data-map-thumb]')||[]){
  loadMapThumb(img.dataset.mapThumb).then(src=>{
   if(src&&img.isConnected)img.src=src;
  });
 }
}
function galaxyKey(c){
  return JSON.stringify([c.setup?.world || 'starwars', c.setup?.era?.[0] || (c.setup?'default':'Galactic Empire')]);
}
async function galaxyImage(key,file){
 const start=Date.now(),label='Map · IndexedDB '+(file?'write':'read');
 try{
  const result=await gmMapStore(key,file);
  gmLog(label+' · '+(Date.now()-start)+' ms · '+(result===undefined?'Empty':'OK'),false);
  return result;
 }catch(error){gmLog(label+' · Failed');throw error}
}
function gmMapStore(key,file){
  return new Promise((resolve,reject)=>{
    const open=indexedDB.open('vi-galaxy-maps',1);
    open.onupgradeneeded=()=>open.result.createObjectStore('maps');
    open.onerror=()=>reject(open.error);
    open.onsuccess=()=>{
      const db=open.result;
      const tx=db.transaction('maps',file?'readwrite':'readonly');
      const maps=tx.objectStore('maps');
      const request=file?maps.put(file,key):maps.get(key);
      tx.oncomplete=()=>resolve(request.result);
      tx.onabort=()=>reject(tx.error);
      db.close();
    };
  });
}
function rotatePoint(u,v,angle){
  switch((angle+360)%360){
    case 90:return [1-v,u];
    case 180:return [1-u,1-v];
    case 270:return [v,1-u];
    default:return [u,v];
  }
}
function mapPin(c,file,status,mapId){
  const identity=mapId||JSON.stringify([galaxyKey(c),file.name,file.size,file.lastModified]);
  const siteKey=JSON.stringify([identity,(gameState(c).location||'').trim().toLowerCase()]);
  const pins=c.locationPins??={};
  if(c.galaxyPin?.image===identity&&!c.legacyPinSite)c.legacyPinSite=siteKey;
  let point=pins[siteKey]||(c.legacyPinSite===siteKey?c.galaxyPin:null);
  return function attach(viewport,image,button,draw,angle){
    const pin=document.createElement('span');
    pin.className='gm-position';
    pin.textContent='You are here · '+(gameState(c).location||'Current location');
    pin.hidden=true;
    viewport.append(pin);
    let placing=false;
    function update(){
      pin.hidden=!point;
      if(!point)return;
      const rect=image.getBoundingClientRect();
      const bounds=viewport.getBoundingClientRect();
      const [u,v]=rotatePoint(point.u,point.v,angle());
      pin.style.left=(rect.left-bounds.left+rect.width*u)+'px';
      pin.style.top=(rect.top-bounds.top+rect.height*v)+'px';
    }
    function mode(active){
      placing=active;
      place.textContent=active?'Cancel':point?'Move pin':'Place pin';
      place.setAttribute('aria-pressed',String(active));
      remove.hidden=!point;
      viewport.style.cursor=active?'crosshair':'grab';
      status.textContent=active?'Click to place '+(gameState(c).location||'the current location')+'.':file.name+' · '+(gameState(c).location||'Current location');
    }
    function commit(next){
      const previous=pins[siteKey],legacy=c.galaxyPin;
      if(c.legacyPinSite===siteKey)delete c.galaxyPin;
      if(next)pins[siteKey]=next;else delete pins[siteKey];
      if(!save()){
        pins[siteKey]=previous;c.galaxyPin=legacy;
        status.textContent='Could not save your position.';
        return;
      }
      point=next;
      mode(false);
      draw();
    }
    const place=button('Place pin',()=>{
      if(!gameState(c).location){status.textContent='Establish a location in the story first.';return}
      mode(!placing)
    });
    const remove=button('Remove pin',()=>commit(null));
    mode(false);
    viewport.addEventListener('pointerdown',event=>{
      if(!placing || !event.isPrimary || event.button!==0)return;
      event.stopImmediatePropagation();
      const rect=image.getBoundingClientRect();
      if(!rect.width || !rect.height)return;
      const x=(event.clientX-rect.left)/rect.width;
      const y=(event.clientY-rect.top)/rect.height;
      if(x<0 || x>1 || y<0 || y>1)return;
      const [u,v]=rotatePoint(x,y,-angle());
      commit({image:identity,u,v});
    },true);
    return update;
  };
}

async function openGalaxy(c,initialId){
 const legacyKey='session:'+c.id;
 const setting=c.setup?.setting;
 const defaults=setting?(settingsList().find(x=>x.id===setting.id)||setting):changes(c.setup?.world||'starwars');
 const kinds=mapName(c)==='Galaxy Map'?['Galaxy Map','World Map','Local Map']:['World Map','Local Map'];
 const dialog=document.createElement('dialog');
 dialog.className='gm-galaxy'+(initialId?' gm-map-full':'');dialog.dataset.location=gameState(c).location||'';
 dialog.setAttribute('aria-label','Map library');
 dialog.innerHTML='<article><header><strong>Maps · '+esc(gameState(c).location||'Current location')+'</strong><button class="gm-btn gm-close" aria-label="Close">'+iconSvg('x')+'</button></header>'+
 '<div class="map-library"><label>Map type<select></select></label><label>Saved maps<select></select></label>'+
 '<label class="gm-btn">Add map<input type="file" accept="image/png,image/jpeg,image/webp" hidden></label>'+
 '<button class="gm-btn" data-remove>Remove selected</button></div><div class="map-tools"></div><small role="status"></small><section></section></article>';
 document.body.append(dialog);
 const [type,list]=dialog.querySelectorAll('select'),input=dialog.querySelector('input'),status=dialog.querySelector('small'),tools=dialog.querySelector('.map-tools'),preview=dialog.querySelector('section');
 const remove=dialog.querySelector('[data-remove]');
 let viewer,url,selected,seq=0;
 function clear(){viewer?.dispose();viewer=null;if(url)URL.revokeObjectURL(url);url=null;tools.replaceChildren();preview.replaceChildren()}
 function persist(next){const old=c.maps;c.maps=next;if(!save()){c.maps=old;throw Error('Could not save map library.')}}
 function options(){
  list.replaceChildren(...(c.maps||[]).filter(m=>m.type===type.value).map(m=>new Option(m.name,m.id)));
  remove.disabled=!list.options.length;
 }
 async function display(){
  const ticket=++seq;clear();selected=list.value;remove.disabled=!selected;
  if(!selected){status.textContent='Add a map image to this category.';return}
  status.textContent='Loading…';
  try{
   const file=await galaxyImage(selected);
   if(ticket!==seq||!dialog.open)return;
   if(!file){status.textContent='Map image unavailable in local storage.';return}
   url=URL.createObjectURL(file);
   viewer=imageViewer(preview,tools,file,url,{},false,mapPin(c,file,status,selected));
   const known=Object.keys(c.locationPins||{}).flatMap(key=>{
     try{const [id,place]=JSON.parse(key);return id===selected&&c.locationPins[key]&&place?[place]:[]}catch{return []}
   });
   if(known.length){const index=document.createElement('small');index.textContent='Mapped locations · '+known.join(' / ');tools.append(index)}
   status.textContent=file.name;
  }catch{if(ticket===seq)status.textContent='Could not load map.'}
 }
 function refresh(id){options();if(id&&Array.from(list.options).some(o=>o.value===id))list.value=id;display()}
 type.replaceChildren(...kinds.map(k=>new Option(k,k)));
 type.onchange=()=>refresh();list.onchange=display;
 dialog.querySelector('button').onclick=()=>dialog.close();
 dialog.onclose=()=>{seq++;clear();dialog.remove();if(root?.isConnected&&cur()===c&&ui.view==='play'&&activeRight()==='map')render()};
 input.onchange=async()=>{
  const file=input.files[0];input.value='';if(!file)return;
  const kind=type.value;input.disabled=type.disabled=true;
  try{
   if(!['image/png','image/jpeg','image/webp'].includes(file.type))throw Error();
   const bitmap=await createImageBitmap(file);bitmap.close();
   if(!dialog.open)return;
   const id='map:'+crypto.randomUUID();
   await galaxyImage(id,file);
   persist([...(c.maps||[]),{id,type:kind,name:file.name}]);
   if(dialog.open)refresh(id);
  }catch{status.textContent='Could not save map. Check image format and storage.'}
  finally{input.disabled=type.disabled=false}
 };
 remove.onclick=()=>{
  const id=list.value;if(!id||!gmConfirm('Remove map','Remove this map from the campaign?'))return;
  try{persist(c.maps.filter(m=>m.id!==id));refresh()}catch(e){status.textContent=e.message}
 };
 dialog.showModal();
 // Keep maps installed by earlier versions available without replacing them.
 if(!c.maps){
  try{
   const candidates=[legacyKey,defaults.atlasKey,...(mapName(c)==='Galaxy Map'?[galaxyKey(c)]:[])].filter(Boolean);
   const found=[];
   for(const id of [...new Set(candidates)]){
    const file=await galaxyImage(id);
    if(file)found.push({id,type:mapName(c),name:file.name});
   }
   if(!c.maps&&dialog.open)persist(found);
  }catch{status.textContent='Could not migrate existing maps.'}
 }
 if(dialog.open){
   const initial=(c.maps||[]).find(m=>m.id===initialId);
   if(initial)type.value=initial.type;
   refresh(initial?.id);
 }
}

function hosted(c){return c.setup?.profile?.role==='gm'}
function startHostedGame(f){
  if(!f?.era || ui.playing)return;
  if(!cloudConsent(f.answers.provider))return;
  const builder=cloneData(f);
  builder.arch=classesFor(builder).find(x=>x.id!=='custom').id;
  builder.name='AI party';builder.gender='Unspecified';
  const sheet=heroSheet(builder);
  const prefs=f.setting?{world:'custom',setting:cloneData(f.setting),lines:f.setting.lines,veils:f.setting.veils}:{};
  const guide=changes(f.world);
  const camp=launchCampaign({...quick,...prefs,tone:f.answers.tone||quick.tone,duration:f.answers.duration||quick.duration,
    guide:guide.name?{name:guide.name,description:guide.description,rules:guide.rules,opening:guide.opening}:undefined,
    era:[f.era[0]],profile:{...f.answers}},sheet);
  camp.hostBuilder=builder;camp.hostPlayers=[];camp.hostDraft={};save();render();return loadGMModels();
}
function hostView(c){
  const d=c.hostDraft||{}, players=c.hostPlayers||[], waiting=Boolean(ui.playing);
  const model=gmProvider()==='auto'?ui.models?.[0]:(ui.models?.includes(c.model)?c.model:gmProvider()==='gemini'?'':ui.models?.[0]);
  const ready=!!model && !waiting && !ui.loadingModels && ui.playerSupport!==false;
  const field=(key,label,max,rows)=>'<label>'+label+'<textarea data-host-field="'+key+'" maxlength="'+max+'" rows="'+rows+'">'+esc(d[key]||'')+'</textarea></label>';
  const last=c.hostTurns?.at(-1), st=gameState(c);
  const rollIndex=Math.min(Math.max(0,ui.hostRollPlayer||0),Math.max(0,players.length-1));
  const rollSheet=rollIndex===0?c.sheet:players[rollIndex]?.sheet;
  const skills=rollSheet?checks({...c,sheet:rollSheet}).filter(sk=>canRoll(rollSheet,sk.id)):[];
  const rollTools=players.length?'<details><summary>Player dice checks</summary><div class="gm-row">'+
    '<select data-host-roll="player" aria-label="Player">'+opt(players.map((p,i)=>[String(i),p.name]),String(rollIndex))+'</select>'+
    '<select data-host-roll="skill" aria-label="Skill">'+opt(skills.map(k=>[k.id,k.name]),ui.hostRollSkill||skills[0]?.id)+'</select>'+
    '<select data-host-roll="dc" aria-label="Difficulty">'+opt(Object.keys(PACK.dc).map(k=>[k,dcLabel(k)+' ('+(systems[rollSheet?.system]?.dc||PACK.dc)[k]+')']),ui.hostRollDc||'moderate')+'</select>'+
    '<button class="gm-btn" data-act="host-roll"'+disabled(waiting||ui.busy||!skills.length)+'>Roll check</button></div></details>':'';

  const tools='<details class="gm-host-tools"><summary>Game Tool</summary>'+
    '<details><summary>Add an enemy / NPC</summary><label>Name<input data-host-tool="enemyName" maxlength="80" value="'+esc(d.enemyName||'')+'"></label>'+
    '<label>Role / motivation<textarea data-host-tool="enemyReason" rows="2" maxlength="600">'+esc(d.enemyReason||'')+'</textarea></label>'+
    '<label>Vitality<input data-host-tool="enemyHp" type="number" min="1" max="999" value="'+esc(d.enemyHp||'10')+'"></label>'+
    '<button class="gm-btn" data-act="host-add-enemy">Add to scene</button>'+
    (c.hostEnemies||[]).map((n,i)=>'<div class="gm-stat"><span>'+esc(n.name)+' · '+n.hp+'/'+n.max+'</span><button class="gm-btn" data-act="host-remove-enemy" data-id="'+i+'">Remove</button></div>').join('')+'</details>'+
    '<details><summary>Request a dice check</summary><label>Reason<textarea data-host-tool="reason" maxlength="1000" rows="2" placeholder="Why is this check needed?">'+esc(d.reason||'')+'</textarea></label>'+
    '<label>Check type<select data-host-tool="checkType">'+opt([['skill','System skill'],['custom','Custom dice']],d.checkType||'skill')+'</select></label>'+
    (players.length?'<label>Player<select data-host-roll="player">'+opt(players.map((p,i)=>[String(i),p.name]),String(rollIndex))+'</select></label>'+
      '<label>Skill<select data-host-roll="skill">'+opt(skills.map(k=>[k.id,k.name]),ui.hostRollSkill||skills[0]?.id)+'</select></label>'+
      '<label>Difficulty<select data-host-roll="dc">'+opt(Object.keys(PACK.dc).map(k=>[k,dcLabel(k)]),ui.hostRollDc||'moderate')+'</select></label>':'')+
    '<label>Custom dice (e.g. 2d6+3)<input data-host-tool="formula" value="'+esc(d.formula||'2d6')+'" maxlength="16"></label>'+
    '<button class="gm-btn" data-act="host-request-roll"'+disabled(waiting||ui.busy)+'>Request and roll</button>'+
    (c.hostCheck?'<p>'+esc(c.hostCheck.reason)+' · '+esc(c.hostCheck.result)+'</p>':'')+'</details></details>';
  const stateField=(key,label,value)=>'<label>'+label+'<input data-host-state="'+key+'" maxlength="180" value="'+esc(value||'')+'"></label>';
  return '<section class="gm-card gm-scene gm-form"><div class="gm-scene-head"><h3>You are the Game Master</h3>'+
    '<select data-provider aria-label="Player AI provider"'+disabled(waiting)+'>'+opt(narratorList,gmProvider())+'</select>'+
    '<select data-gm-model aria-label="Player AI model"'+disabled(gmProvider()==='auto'||waiting)+'>'+opt([['','Choose a model'],...(ui.models||[]).map(m=>[m,m])],model||'')+'</select>'+
    gmProfilePicker(waiting)+'<button class="gm-btn" data-act="models"'+disabled(ui.loadingModels||waiting)+'>Refresh models</button></div>'+
    '<div class="gm-row gm-session-actions"><button class="gm-btn" data-act="rules">Rules</button><button class="gm-btn" data-act="host-rewind"'+disabled(waiting||!c.hostTurns?.length)+'>Rewind</button><button class="gm-btn" data-act="pause"'+disabled(waiting)+'>Pause</button><button class="gm-btn" data-act="episode">Export Markdown</button></div>'+
    (ui.rules?'<section class="gm-rulebox"><h4>Game rules</h4><p>'+rulesText(c)+'</p></section>':'')+
    (gmProvider()!=='ollama'?'<p class="gm-muted">Cloud requests send campaign context to the configured provider and may incur charges.</p>':'')+
    (ui.playerSupport===false?'<p class="gm-err">The server does not support AI players yet. Fully restart Vi Studio after installing this update.</p>':
     !ui.loadingModels&&!model?'<p class="gm-muted">No model available. Refresh models or change provider. You can still write your scene below.</p>':'')+
    (!players.length?'<p>Generate the AI party from your setup, or let the model create it.</p><button class="gm-btn'+(c.hostManual?'':' primary')+'" data-act="host-players"'+disabled(!ready)+'>Generate players</button> <button class="gm-btn" data-act="host-manual"'+disabled(waiting)+'>Create players manually</button>':
      '')+
    tools.replace('</details></details>','</details>')+rollTools+'<details><summary>World controls</summary>'+stateField('location','Current location',st.location)+stateField('objective','Active objective',st.objective)+'</details></details>'+
    (last?'<details><summary>Last player decisions</summary>'+last.decisions.map((v,i)=>'<p><b>'+esc(players[i]?.name||'Player')+'</b> · '+esc(v.action)+' <small>'+esc(v.reason)+'</small></p>').join('')+'</details>':'')+
    '<h4>Describe the situation</h4>'+field('narration','Your narration',4000,6)+
    field('action','Action / adjudication',2000,3)+
    (players.length?'<p class="gm-muted">Inventory · '+esc(players[Math.min(Math.max(0,ui.hostEffectTarget??ui.hostCharacterIndex??0),players.length-1)]?.name||'Player')+' · '+esc(((ui.hostEffectTarget===-1?[]:(Number(ui.hostEffectTarget??ui.hostCharacterIndex)||0)===0?c.sheet:players[Number(ui.hostEffectTarget??ui.hostCharacterIndex)||0]?.sheet)?.inv||[]).map(i=>item(i.id).name+' ×'+i.qty).join(', ')||(ui.hostEffectTarget===-1?'Each player uses their own inventory':'Empty'))+'</p>':'')+
    '<div class="gm-row gm-apply-effects">'+(players.length?'<label>Apply to<select data-host-target aria-label="Apply effects to"'+disabled(waiting)+'>'+opt([...(players.length>1?[['-1','All players']]:[]),...players.map((p,i)=>[String(i),p.name])],String(ui.hostEffectTarget??Math.min(ui.hostCharacterIndex||0,players.length-1)))+'</select></label>':'')+'<button class="gm-btn" data-act="apply-effects"'+disabled(waiting||!players.length)+'>Apply effects</button><button class="gm-btn" data-act="undo-action"'+disabled(waiting||!c.undoSteps?.length)+'>Undo action</button></div>'+loadout(c.sheet)+
    '<p class="gm-muted">Record the NPC response, defense and consequences here. This is passed to the players with the scene.</p>'+
    [0,1,2,3].map(i=>field('choice'+i,'Choice '+(i+1),600,1)).join('')+
    '<p class="gm-muted">Each AI player chooses one option or invents a fifth. You decide the consequences.</p>'+
    '<button class="gm-btn'+(players.length?' primary':'')+'" data-act="host-decide"'+disabled(!ready||!players.length)+'>Ask players</button>'+
    (waiting?'<p>Players are thinking…</p>':'')+
    (ui.hostHistory && c.hostTurns?.length?'<h4>Session history</h4>'+c.hostTurns.slice().reverse().map(t=>'<article class="gm-card"><p>'+esc(t.narration)+'</p>'+t.decisions.map((v,i)=>'<p>'+esc(players[i]?.name||'Player')+' · '+esc(v.action)+'</p>').join('')+'</article>').join(''):'')+
    '</section>';
}
function manualHostPlayers(c){
  if(!c||!hosted(c)||c.hostPlayers?.length)return;
  c.hostManual??=Array.from({length:Math.max(1,Math.min(4,Number(c.setup.profile.partySize)||1))},()=>({}));
  render();
}
function manualHostForm(c){
  if(!c.hostManual||c.hostPlayers?.length)return '';
  const classes=classesFor(c.hostBuilder).filter(x=>x.id!=='custom'), species=origins(c.hostBuilder);
  return '<section class="gm-card gm-form"><h4>Manual player sheets</h4>'+c.hostManual.map((p,i)=>{
    const field=(k,label)=>'<label>'+label+'<input data-manual-index="'+i+'" data-manual-field="'+k+'" maxlength="300" value="'+esc(p[k]||'')+'"></label>';
    return '<fieldset><legend>Player '+(i+1)+'</legend>'+field('name','Name')+field('concept','Concept')+field('personality','Personality')+field('goal','Goal')+field('bio','Biography')+
      '<label>Class<select data-manual-index="'+i+'" data-manual-field="classId">'+opt(classes.map(x=>[x.id,x.name]),p.classId||classes[0].id)+'</select></label>'+
      '<label>Species / origin<select data-manual-index="'+i+'" data-manual-field="species">'+opt(species.map(x=>[x,x]),p.species||species[0])+'</select></label></fieldset>';
  }).join('')+'<button class="gm-btn primary" data-act="host-manual-save">Save players</button> <button class="gm-btn" data-act="host-manual-cancel">Cancel</button></section>';
}
function saveManualHost(c){
  if(!c?.hostManual)return;
  try{
    const classes=classesFor(c.hostBuilder).filter(x=>x.id!=='custom'), species=origins(c.hostBuilder);
    const players=c.hostManual.map(p=>{
      if(!p.name?.trim())throw Error('Enter a name for each player.');
      const f=cloneData(c.hostBuilder);f.arch=p.classId||classes[0].id;f.species=p.species||species[0];
      if(!classes.some(x=>x.id===f.arch)||!species.includes(f.species))throw Error('Choose a valid class and species.');
      f.name=p.name.trim();const sheet=heroSheet(f);sheet.bio=p.bio||'';
      return {name:f.name,concept:p.concept||classOf(sheet).name,personality:p.personality||'',goal:p.goal||'',bio:p.bio||'',classId:f.arch,species:f.species,sheet};
    });
    c.hostPlayers=players;c.sheet=players[0].sheet;c.name=players[0].name+' · '+c.setup.era[0];delete c.hostManual;save();render();
  }catch(e){ui.msg={bad:1,t:e.message};render()}
}
function hostAddEnemy(c){
  if(!hosted(c))return;
  const d=c.hostDraft||{},name=(d.enemyName||'').trim(),hp=Number(d.enemyHp||10);
  if(!name||!Number.isInteger(hp)||hp<1||hp>999){ui.msg={bad:1,t:'Enter a name and valid vitality.'};render();return}
  c.hostEnemies??=[];c.hostEnemies.push({name,reason:d.enemyReason||'',hp,max:hp});
  c.journal.unshift({t:Date.now(),kind:'note',text:'NPC added: '+name});
  delete d.enemyName;delete d.enemyReason;delete d.enemyHp;save();render();
}
async function hostRequestRoll(c){
  if(!hosted(c)||ui.busy||ui.playing)return;
  const draft=c.hostDraft||{},reason=(draft.reason||'').trim();
  if(!reason){gmLog('Dice check · Missing reason',false);ui.msg={bad:1,t:'Enter the reason for the check.'};render();return}
  if(draft.checkType!=='custom'){
    if(!c.hostPlayers?.length){ui.msg={bad:1,t:'Create players before requesting a system check.'};render();return}
    return hostRoll(c,reason);
  }
  let result;
  try{result=(await api('/api/game-master/roll',{method:'POST',body:JSON.stringify({kind:'pool',formula:draft.formula||'2d6'})})).result}catch{}
  if(!result){gmLog('Custom roll · Invalid formula');ui.msg={bad:1,t:'Use 1–20 dice with 2–100 sides, e.g. 2d6+3.'};render();return}
  const previous=rollSnapshot(c);
  c.hostCheck={reason,result,sourceAction:draft.action};
  c.journal.unshift({t:Date.now(),kind:'roll',text:(draft.formula||'2d6')+' · '+result+' · '+reason});
  saveRoll(c,previous,'Custom dice check');render();
}
async function prepareExchange(c,hit,critical){
 const sh=c.sheet,enemy=c.enemies?.find(x=>x.hp>0)||{name:'Opponent',hp:8,defense:sh.system==='ad2'?7:13};
 const result=await api('/api/game-master/roll',{method:'POST',body:JSON.stringify({
  kind:'exchange',system:sh.system,hit,critical:!!critical,damage_die:sh.damage||6,
  enemy_hp:enemy.hp,hp:sh.hp,ac:effectiveAC(sh)
 })});
 return {result,enemy};
}
function applyExchange(c,prepared){
 const {result:r,enemy}=prepared,sh=c.sheet;
 if(!c.enemies?.includes(enemy))c.enemies=[enemy];
 enemy.hp=r.enemy_hp;sh.hp=r.hp;
 const notes=['Damage '+r.damage+' · foe '+enemy.hp+' HP'];
 if(r.counter){
  const k=r.counter;
  if(k.confirmation)notes.push('Foe confirmation · '+k.confirmation);
  const text='Counterattack · d20 ['+k.face+'] '+fmt(k.bonus)+' vs '+k.target+' · −'+k.lost+' HP';
  c.journal.unshift({kind:'roll',actor:enemy.name,text,t:Date.now(),degree:k.lost?'success':'fail'});notes.push(text);
 }
 return notes.join(' · ');
}
async function actionCheck(actor,label,bonus,dc,target,sheet){
 const check={system:'starwars',action:true,skill:label,counter:label==='Counterattack',
  target:dc,hasTarget:!!target,sheet:{attrs:sheet.attrs,skills:sheet.skills}};
 const r=await api('/api/game-master/roll',{method:'POST',body:JSON.stringify({check})});
 if(!Array.isArray(r.dice)||!Array.isArray(r.damage))throw Error('Invalid rules response.');
 const hit=['success','strong','critical'].includes(r.degree);
 const display={label:actor+' · '+label,expr:'1d20 '+fmt(r.modifier),dice:r.dice,modifier:r.modifier,total:r.total,dc,degree:r.degree};
 let text=label+' · d20 ['+r.dice[0].value+'] '+fmt(r.modifier)+' = '+r.total+' vs '+dc+(hit?' · Success':' · Failure');
 if(hit&&target){
  target.hp=Math.max(0,target.hp-r.damage.reduce((a,b)=>a+b,0));
  text+=' · '+target.name+' −'+r.damage.join(' −')+' HP → '+target.hp+' HP';
 }
 gmLog('Rules · starwars · '+label+' · Python · '+r.degree,false);
 return {hit,text,display};
}
async function systemCheck(sh,skill,dc,options={}){
 const {spec,label}=describeCheck(sh,skill,dc,options),started=Date.now();
 const check={system:spec.system,skill,difficulty:dc,npc:!!options.npc,mode:options.mode||'',pending:!!options.pending,
  sheet:{attrs:sh.attrs,skills:sh.skills,scores:sh.scores,bab:sh.bab,meters:sh.meters}};
 try{
  const result=await api('/api/game-master/roll',{method:'POST',body:JSON.stringify({check})});
  if(!Array.isArray(result.dice)||!Number.isInteger(result.total)||!result.degree)throw Error('Invalid rules response.');
  const expr=result.dice.map(d=>'1d'+d.sides).join('+')+' '+fmt(result.modifier)+(spec.mode?(spec.mode==='adv'?' with advantage':' with disadvantage'):'');
  gmLog('Rules · '+spec.system+' · '+skill+' · Python · '+result.degree+' · '+(Date.now()-started)+' ms',false);
  return {...result,label,expr};
 }catch(e){
  gmLog('Rules · '+spec.system+' · '+skill+' · Python unavailable',true);
  throw Error('Rules service unavailable. No dice were applied. Try again.');
 }
}
async function hostRoll(c,reason=''){
  if(!hosted(c)||ui.busy||ui.playing)return;
  const i=Math.min(Math.max(0,ui.hostRollPlayer||0),c.hostPlayers.length-1), sh=i===0?c.sheet:c.hostPlayers[i].sheet;
  const skills=checks({...c,sheet:sh}).filter(sk=>canRoll(sh,sk.id));
  const skill=skills.find(x=>x.id===ui.hostRollSkill)?.id||skills[0]?.id, dc=ui.hostRollDc||'moderate';
  if(!skill)return;
  ui.busy=true;render();
  try{
    const roll=await systemCheck(sh,skill,dc);
    try{if(window.ViDice)await window.ViDice.show(roll)}catch{gmLog('Dice · Animation failed')}
    const previous=rollSnapshot(c);
    c.journal.unshift({t:Date.now(),kind:'roll',actor:sh.name,degree:roll.degree,text:skill+' · '+roll.dice.map(d=>d.value).join(' + ')+' '+fmt(roll.modifier||0)+' = '+roll.total+' vs '+roll.dc});
    if(reason){
      const entry=c.journal[0];
      entry.text+=' · '+reason;
      c.hostCheck={reason,result:entry.text,sourceAction:c.hostDraft?.action};
    }
    saveRoll(c,previous,'AI player check · '+roll.degree);
  }catch(e){gmLog('AI player check · Failed');ui.msg={bad:1,t:'Could not finish the roll.'}}
  finally{ui.busy=false;render()}
}
function requestFromAction(text){
 const match=/^(?:(?:you must|please|can you|you should)\s+)?(?:roll|request|make)\s+(?:(?:a|the)\s+)?(?:dice\s+check|check|dice|a d20)(?:\s+for\s+(.+?))?[.!?]*$/i.exec(text.trim())
   || /^(?:fais|demande|lance) (?:un |le )?jet(?: de dés?)?(?: (?:de |pour )?(.+?))?[.!?]*$/i.exec(text.trim());
 return match?(match[1]||text.trim()):'';
}
async function hostedRequest(c,op){
  if(!c || !hosted(c) || ui.playing)return;
  const count=Math.max(1,Math.min(4,Number(c.setup.profile.partySize)||1));
  const d=c.hostDraft||{}, choices=[0,1,2,3].map(i=>(d['choice'+i]||'').trim());
  if(op==='player_decision' && (!(d.narration||'').trim() && !(d.action||'').trim())){
    ui.msg={bad:1,t:'Enter a narration or an action.'};render();return;
  }
  if(op==='player_decision' && choices.some(Boolean) && choices.some(x=>!x)){
    ui.msg={bad:1,t:'Leave all choices blank for a free reaction, or fill all four.'};render();return;
  }
  const reason=op==='player_decision'&&requestFromAction(d.action||'');
  if(reason && c.hostCheck?.sourceAction!==d.action){
    d.reason=reason;d.checkType='skill';
    ui.msg={t:'Choose the player and skill, then select Request and roll. Click Ask players again for their reaction.'};
    render();
    const input=root?.querySelector('[data-host-tool="reason"]');
    if(input){
      input.closest('.gm-host-tools').open=true;
      input.closest('details').open=true;
      input.focus();input.scrollIntoView({block:'center'});
    }
    return;
  }
  const provider=gmProvider();
  const selected=ui.models?.includes(c.model)?c.model:provider==='gemini'?'':ui.models?.[0];
  const candidates=provider==='auto'?(ui.models||[]).map(m=>[m.split('::')[0],m.split('::').slice(1).join('::')]):
    [[provider,selected]];
  if(!candidates.length || !candidates[0][1]){gmLog('AI player · No model selected');return}
  ui.playing=c.id;render();
  try{
    let result, failure;
    const context={count,setting:c.setup.setting?.name||worldOf(c)[0],era:c.setup.era?.[0],
      period:c.setup.profile.period,tone:c.setup.tone,duration:c.setup.duration,language:c.setup.profile.language,
      description:c.setup.profile.partyDescription||'',premise:c.setup.profile.motivation||'',worldNotes:c.setup.profile.background||'',preferences:Object.fromEntries(prompts.map(([id])=>[id,c.setup.profile[id]])),guide:c.setup.guide,
      settingGuide:c.setup.setting?{description:c.setup.setting.description,rules:c.setup.setting.rules}:undefined,
      worldState:gameState(c),hostEnemies:c.hostEnemies||[],requestedCheck:c.hostCheck,
      sheets:(c.hostPlayers||[]).map((p,i)=>{const sh=i===0?c.sheet:p.sheet;return {name:sh.name,hp:sh.hp,hpMax:sh.hpMax,scores:sh.scores,skills:sh.skills,inventory:sh.inv,credits:sh.credits}}),
      recentJournal:(c.journal||[]).slice(0,8),
      classes:classesFor(c.hostBuilder).filter(x=>x.id!=='custom').map(x=>[x.id,x.name]),species:origins(c.hostBuilder),
      players:(c.hostPlayers||[]).map(({name,concept,personality,goal,bio})=>({name,concept,personality,goal,bio})),
      narration:op==='player_decision'?d.narration:undefined,adjudication:op==='player_decision'?d.action||'':undefined,choices:op==='player_decision'?choices.filter(Boolean):undefined,
      campaignMemory:op==='player_decision'?memoryContext(c,[d.action,d.narration].join(' ')):undefined,history:op==='player_decision'?(c.hostTurns||[]).slice(-4).map(t=>({narration:t.narration.slice(0,600),decisions:t.decisions})):undefined};
    for(const [p,m] of candidates){
      try{
        result=await sceneRequest({op,provider:p,model:m,context},!!failure);break;
      }catch(e){failure=e}
    }
    if(!result)throw failure||Error('No model available');
    const rollback=rollSnapshot(c);
    if(op==='players'){
      const players=result.players.map(p=>{
        const f=cloneData(c.hostBuilder);
        if(!classesFor(f).some(x=>x.id===p.classId && x.id!=='custom') || !origins(f).includes(p.species))throw Error('Invalid character class or species');
        f.arch=p.classId;f.species=p.species;
        f.name=p.name;const sheet=heroSheet(f);sheet.bio=p.bio;
        return {...p,sheet};
      });
      c.hostPlayers=players;c.sheet=players[0].sheet;c.name=players[0].name+' · '+c.setup.era[0];
    }else{
      const decisionId=uid();const decisionTime=Date.now();
      c.hostTurns??=[];c.hostTurns.push({decisionId,record:{location:gameState(c).location,objective:gameState(c).objective,npcs:[]},t:decisionTime,narration:(d.narration||'').trim(),adjudication:d.action||'',choices:choices.filter(Boolean),decisions:result.decisions});
      c.journal.unshift({t:decisionTime,decisionId,kind:'decision',text:result.decisions.map((v,i)=>c.hostPlayers[i].name+': '+v.action).join(' · ')});
      c.hostDraft={};delete c.hostCheck;
    }
    if(!saveRoll(c,rollback,op==='players'?'AI party':'AI decision'))return;
  }catch(e){gmLog('AI player · Operation failed');ui.msg={bad:1,t:e.message||'AI player request failed. Your draft is preserved.'}}
  finally{ui.playing=null;render()}
}
function rulesDescription(c){
 const key=c.sheet.system||'starwars';
 const descriptions={
 starwars:'Vi Star Wars rules. Roll d20 + ability modifier + skill rank against the announced difficulty. A natural 20 is a critical success and doubles damage dice in combat. A natural 1 causes a complication. Equipped armor adds to Guard. A medpac restores up to 5 HP. The GM sets the stakes before each roll.',
 me:'Vi Middle-Earth adaptation. Roll d12 + attribute + training. Trained heroes add a d6. Failure raises Shadow and Peril. At 3 Shadow, checks take −1. A successful Courage check removes one Shadow. Healing herbs restore up to 4 HP. Cover lasts two exchanges.',
 br:'Vi Blade Runner adaptation. Roll 2d6 + attribute + training against the difficulty. Failure raises Stress and Exposure. At 3 Stress, checks take −1. Successful Empathy removes one Stress. Failed combat checks can cost HP. The published RPG uses a different dice system.',
 nc:'Vi Cyberpunk 2077 adaptation. Roll d10 + attribute + training. The five attributes are Body, Reflexes, Technical Ability, Intelligence and Cool. Failure raises Heat and Exposure. At 3 Heat, checks take −1. Successful Stealth reduces Heat. Quickhacking requires a cyberdeck.',
 ad2:'AD&D 2e inspired. Lower AC is better. Weapon attacks use d20 + bonus against 20 − target AC, reflecting THAC0. Other checks roll at or below an adjusted ability. Vi uses level-one story encounters and simplified damage.',
 dd35:'D&D 3.5 inspired. Roll d20 + attack bonus against AC. A natural 20 threatens a critical and requires a confirmation roll. Skills and saves use their relevant modifiers. Vi uses simplified level-one encounters.',
 dd5:'D&D 5e inspired. Roll d20 + ability modifier + proficiency when applicable against DC or AC. Advantage keeps the higher d20 and disadvantage the lower. A natural 20 weapon attack rolls damage dice twice. Vi uses simplified encounters.',
 free20:'Custom d20 rules. Roll d20 + attribute + training against the selected difficulty. Failed checks raise Pressure. At 3 Pressure, checks take −1. Successful Empathy reduces Pressure.',
 free10:'Custom d10 rules. Roll d10 + attribute + training against the selected difficulty. Failed checks raise Pressure. At 3 Pressure, checks take −1. Successful Empathy reduces Pressure.',
 free6:'Custom 2d6 rules. Roll two d6 + attribute + training against the selected difficulty. Failed checks raise Pressure. At 3 Pressure, checks take −1. Successful Empathy reduces Pressure.'
 };
 return (descriptions[key]||'Use the campaign difficulty and skill settings.')+(c.setup?.setting?.rules?'\nSetting guidance · '+c.setup.setting.rules:'');
}
function rulesText(c){return esc(rulesDescription(c)).replace(/\n/g,'<br>')}
let gmSpeechEpoch=null;
function stopGMSpeech(){if(gmSpeechEpoch!==null&&gmSpeechEpoch===playbackEpoch)stopAssistantAudio();gmSpeechEpoch=null}
function sceneView(c){
  if(hosted(c))return hostView(c)+manualHostForm(c);
  const story=c.scene || [];
  const last=story.at(-1);
  const model=gmProvider()==='auto'?ui.models?.[0]:(c.model || (gmProvider()==='gemini'?'':ui.models?.[0]));
  const waiting=Boolean(ui.playing);
  const draft=campaignDraft(c);
  const canPlay=model && (ui.models || []).includes(model) && !waiting && !ui.busy && !c.pendingCheck && !c.intent && !c.resolved && c.sheet.hp>0;
  const opening=!last && c.setup?.era && c.setup.profile;
  const localTurn=gmProvider()==='ollama'||(gmProvider()==='auto'&&c.lastNarrator?.startsWith('ollama::'));
  const checkInfo=c.pendingCheck;
  const system=systems[c.sheet.system];
  const formula=checkInfo&&isDn(c.sheet.system)?(c.sheet.system==='ad2'&&!weapon(checkInfo.skill)?'d20 ≤ ':'d20 '+fmt(checkInfo.npc?3:mod(c.sheet,checkInfo.skill))+' ≥ '):checkInfo&&system?(system.die===6?'2d6':system.die===12&&!checkInfo.npc&&c.sheet.skills[checkInfo.skill]?'d12 + d6':'d'+system.die)+' '+fmt(checkInfo.npc?3:mod(c.sheet,checkInfo.skill))+' · ':'';
  const recap=c.recap?'<p class="gm-recap">'+esc(readableScene(c.recap))+'</p>':'';
  const checkBanner=checkInfo?'<div class="gm-check"><b>'+esc(checkInfo.npc || c.sheet.name)+' · '+esc(checks(c).find(sk=>sk.id===checkInfo.skill)?.name)+' · '+formula+(isDn(c.sheet.system)?diceTarget(c.sheet,checkInfo.skill,checkInfo.dc,checkInfo.npc):'DC '+(systems[c.sheet.system]?.dc||PACK.dc)[checkInfo.dc])+'</b> · '+esc(checkInfo.stakes)+(c.sheet.system==='dd5'?'<select data-r="mode" aria-label="Story roll mode">'+opt([['','Normal'],['adv','Advantage'],['dis','Disadvantage']],ui.mode)+'</select>':'')+' <button class="gm-btn primary" data-act="story-roll"'+disabled(ui.busy || waiting)+'>Roll check</button>'+(checkInfo.action?'<button class="gm-btn" data-act="cancel-test"'+disabled(ui.busy)+'>Cancel</button>':'')+'</div>':'';
  const speech=last&&gmPreference('speech')==='manual'?'<button class="gm-btn gm-icon-btn" data-act="read-scene" aria-label="Read latest scene aloud" title="Read latest scene aloud">'+gmIcon('listen')+'</button><button class="gm-btn gm-icon-btn" data-act="stop-scene" aria-label="Stop narration audio" title="Stop narration audio">'+gmIcon('stop')+'</button>':'';
  const storyActions='<div class="gm-row gm-session-actions"><button class="gm-btn" data-act="rules" aria-expanded="'+Boolean(ui.rules)+'" aria-controls="gm-rules">Rules</button><button class="gm-btn" data-act="pause"'+disabled(waiting || ui.busy)+'>Pause</button><button class="gm-btn" data-act="rewind" title="Rewind the last narration and keep dice rolls"'+disabled(!last?.previousState || waiting || ui.busy || c.intent || c.resolved)+'>Rewind</button><button class="gm-btn gm-export-action" data-act="episode">Export Markdown</button>'+speech+clockView(c)+'</div>';
  const turns=story.slice(-6).map(turn=>'<div class="gm-turn">'+
    (turn.action?'<p class="gm-action">'+esc(turn.action)+'</p>':'')+
    '<p class="gm-narration">'+esc(readableScene(turn.narration)).replace(/\*([^*]+)\*/g,'<em>$1</em>')+'</p>'+ (turn.dialogue || []).map(line=>'<blockquote><strong>'+esc(line.npc.replace(/^world\.npcs\./i,''))+'</strong><p>'+esc(readableScene(line.line))+'</p></blockquote>').join('')+'</div>').join('')+(waiting&&gmProvider()==='claude'?'<div class="gm-turn"><p class="gm-narration" data-live-scene aria-live="off">'+esc(readableScene(ui.draft||''))+'</p></div>':'');
  return '<section class="gm-card gm-scene"><div class="gm-scene-head"><h3>Scene</h3>'+
    '<select data-provider aria-label="Game Master provider"'+disabled(waiting)+'>'+opt(narratorList,gmProvider())+'</select>'+
    '<select data-gm-model aria-label="Game Master model"'+disabled(gmProvider()==='auto')+'>'+opt([['','Choose a model'],...(ui.models || []).map(m=>[m,m])],model || '')+'</select>'+
    gmProfilePicker(waiting)+'<button class="gm-btn" data-act="models"'+disabled(ui.loadingModels)+'>Refresh models</button></div>'+(gmProvider()==='gemini'?'<p class="gm-muted">Campaign context goes to the selected Open WebUI model. Provider charges may apply.</p>':gmProvider()==='claude'?'<p class="gm-muted">Campaign context goes to Anthropic. Each scene is billed to your account.'+spendText(c)+'</p>':'')+storyActions+(gmProvider()==='auto'?'<p class="gm-muted">Automatic fallback · '+esc(c.lastNarrator||'No narrator used yet')+'.'+spendText(c)+'</p>':'')+
    (ui.modelError?'<p class="gm-err" role="status">'+esc(ui.modelError)+'</p>':'')+
    (!ui.loadingModels && !ui.modelError && ui.models?.length===0?(gmProvider()==='gemini'?'<p class="gm-muted">No chat model found in Open WebUI. Check Assistant and refresh.</p>':gmProvider()==='claude'?'<p class="gm-muted">No Claude model is available for this API key.</p>':'<p class="gm-muted">Install a local Ollama model to play with the GM.</p>'):'')+
    (ui.rules?'<section class="gm-rulebox" id="gm-rules"><h4>Game rules</h4><p>'+rulesText(c)+'</p></section>':'')+
    '<div class="gm-story" tabindex="0" aria-label="Scene narration">'+recap+(turns || (opening?'<p class="gm-muted">'+(waiting?'The GM is writing your introduction…':'Choose a model and start your introduction.')+'</p>':'<p class="gm-muted">Start the scene or describe what your character does.</p>'))+'</div>'+
    (waiting?'<div class="gm-generation" role="progressbar" aria-label="Narrator generating"><span></span></div>':'')+
    '<div class="gm-row"><button type="button" class="gm-btn" data-act="undo-action" title="Undo the last action and its consequences. Cancel any planned action first."'+disabled(waiting || ui.busy || c.intent || !c.undoSteps?.length)+'>↶ Undo action</button><button type="button" class="gm-btn" data-act="continue-story" title="Continue the scene without taking an action"'+disabled(!canPlay||!last)+'>Continue</button>'+pauseView(c,canPlay)+'</div>'+
    checkBanner+combatPanel(c)+((c.sheet.hp===0||c.downfall)&&dossierGame(c)?'<div class="gm-check"><b>'+(c.downfall?esc(c.downfall):'Your character is down.')+'</b> <button class="gm-btn primary" data-act="downfall"'+disabled(!model||waiting||ui.busy)+'>What happens next</button></div>':c.sheet.hp===0?'<p class="gm-err">Incapacitated · recover vitality in Cheats before acting.</p>':'')+
    (last&&!localTurn&&last.choices?.length?'<div class="gm-choices" aria-label="Suggested actions">'+last.choices.map((choice,i)=>
      '<button class="gm-btn" data-act="choice" data-index="'+i+'"'+disabled(!canPlay)+'><span class="gm-choice-key" aria-hidden="true">'+(i+1)+'</span><span>'+esc(choice)+'</span></button>').join('')+'</div>':'')+
    '<div class="gm-row gm-note gm-action-bar"><textarea data-gm-draft="action" aria-label="Free action" title="Enter to play · Shift+Enter for a new line" rows="2" maxlength="1600" '+(opening?'hidden disabled':'')+' placeholder="What do you do?">'+esc(draft.action || '')+'</textarea>'+
    '<button class="gm-btn'+(checkInfo||c.intent||c.resolved||c.downfall||c.sheet.hp===0?'':' primary')+'" data-act="play"'+disabled(!canPlay)+'>'+
    (waiting?'GM is writing…':last?'Play action':opening?'Generate introduction':'Start scene')+'</button>'+
    (last&&!localTurn?'<button class="gm-btn" data-act="delay"'+disabled(!canPlay)+'>Wait · +1 tension</button>':'')+'</div></section>';
}

function recentSpeakers(story){
 const cast=new Map();
 for(const turn of story.slice(-5)){
  for(const entry of turn.dialogue||[]){
   const name=String(entry.npc||'').trim();
   if(!name)continue;
   const key=name.toLowerCase(),first=cast.get(key)?.intro;
   const text=readableScene(turn.narration),pos=text.toLowerCase().indexOf(key);
   const intro=first||(pos<0?'':text.slice(Math.max(0,pos-35),pos+100));
   cast.delete(key);
   cast.set(key,{name,intro,lastLine:String(entry.line||'').slice(0,100)});
  }
 }
 return [...cast.values()].slice(-4);
}
function continueStory(c){
 if(!c?.scene?.length||hosted(c)||c.intent||c.resolved||c.pendingCheck||ui.busy||ui.playing||c.sheet.hp<=0)return;
 return playTurn(c,'',true);
}
async function playTurn(c, action,continuing=false){
  const model=gmProvider()==='auto'?ui.models?.[0]:(c.model || (gmProvider()==='gemini'?'':ui.models?.[0]));
  if(ui.playing || ui.busy || c.pendingCheck || !model || !ui.models?.includes(model)) return;
  const story=c.scene || [];
  const since=story.at(-1)?.t || 0;
  ui.playing=c.id;ui.draft='';
  render();
  let closing;
  try{
    const first=gmProvider()==='auto'?ui.models[0].split('::'):[gmProvider(),model];
    await hiddenStory(c,first[0],first.slice(1).join('::'));
    const extra=await turnFields(c,action,continuing);
    const point=!c.resolved && !c.downfall && (story.length || action) ? beforeAction(c,'action') : null;
    const previousState=gameState(c);
    const queued=continuing?[]:(c.directorQueue||[]).slice();
    const context={
      setting:c.setup?.setting?'Custom setting':c.sheet.system==='br'?'Blade Runner':c.sheet.system==='nc'?'Night City':worldOf(c)[0], era:c.setup?.era?.[0] || ((!c.setup || c.setup.world==='starwars')?PACK.era_default:''),
      campaignInstructions:c.directives,worldGuide:c.setup?.guide,settingGuide:c.setup?.setting?Object.fromEntries(['name','period','description','stakes','opening','rules','money','level','cost'].map(k=>[k,c.setup.setting[k]])):undefined,
      resolution:c.resolved,equipped:worn(c.sheet),cover:c.sheet.cover,enemies:c.enemies?.map(({away,...e})=>e),defenses:defenses(c.sheet), attributes:c.sheet.attrs,
      tone:c.setup?.tone, duration:c.setup?.duration, boundaries:{lines:c.setup?.lines,veils:c.setup?.veils},
      opening:!story.length && Boolean(c.setup?.era && c.setup.profile),
      period:c.setup?.profile?.period, classDescription:c.sheet.job?.text||c.sheet.customClass?.description,
      species:c.sheet.species,gender:c.sheet.gender,abilityScores:c.sheet.scores,biography:c.sheet.bio,archetypeProfile:c.setup?.profile,training:c.sheet.skills,trait:classOf(c.sheet).trait.name,
      campaignMemory:memoryContext(c,action),recentSpeakers:recentSpeakers(story),
      directorInstructions:queued,
      ...extra,
      worldState:{...previousState,time:undefined,seeds:undefined,calledBack:undefined,calm:undefined,npcs:previousState.npcs.slice(-6),factions:previousState.factions.slice(-6)},
      rules:{skills:checks(c).filter(sk=>canRoll(c.sheet,sk.id)).map(sk=>sk.id),difficulty:systems[c.sheet.system]?.dc||PACK.dc,system:systems[c.sheet.system]?.rules},lifepath:c.sheet.lifepath,
      turnsPlayed:story.length,
      premise:PACK.scenario_seeds.find(seed=>seed.id===c.seed)?.text || '',
      campaign:c.name, character:c.sheet.name, archetype:classOf(c.sheet).name,
      vitality:c.sheet.hp, credits:c.sheet.credits, meters:c.sheet.meters,
      inventory:c.sheet.inv.slice(0,20).map(i=>[item(i.id).name,i.qty]),
      map:(c.map || '').slice(0,1200),
      previous:story.slice(-2).map(t=>[String(t.action||'').slice(0,300),readableScene(t.narration).slice(-600)]),
      journal:c.journal.filter(e=>e.kind!=='scene' && (!['roll','damage'].includes(e.kind) || e.t>since))
        .slice(0,8).map(e=>[e.kind,(e.actor?e.actor+' · ':'')+e.text.slice(0,320)]),
      continuing,action:continuing?'Continue the current scene. No player action.':action || (c.downfall?'Wake up after the fall.':story.length?'Continue after the latest recorded roll.':'Open the first scene.'),
    };
    let reply,activeModel=model,used=first;
    const automatic=gmProvider()==='auto';
    const candidates=automatic?ui.models:[model];
    // Try the preferred provider first on each turn. No state is committed until a reply validates.
    const ask=(provider,actual,again)=>{used=[provider,actual];return sceneRequest({op:'turn',model:actual,provider,context:withStory(context,c,provider)},again)};
    for(const candidate of candidates){
      const split=automatic?candidate.indexOf('::'):-1;
      const provider=automatic?candidate.slice(0,split):gmProvider();
      const actual=automatic?candidate.slice(split+2):candidate;
      try{
        reply=await ask(provider,actual,candidate!==candidates[0]);
        activeModel=candidate;break;
      }catch(error){
        if(provider==='claude'&&!automatic&&(!error.status||error.status>=500)){
          const local=gmRankModels(gmShown((await sceneRequest({op:'models',provider:'ollama'}).catch(()=>null))?.models||[]),'ollama')[0];
          if(!local)throw error;
          reply=await ask('ollama',local,true);
          ui.msg={t:error.message+' Your local narrator wrote this scene.'};break;
        }
        if(error.code==='gm_repeat'||!automatic || (error.status && error.status<500 && ![408,429].includes(error.status) && !['gm_model','gm_key','openwebui_auth','credential_missing'].includes(error.code)))throw error;
      }
    }
    if(!reply)throw Error('All configured narrators are unavailable. Refresh models or try again later.');
    if(!S.campaigns.includes(c)) return;
    if(continuing&&readableScene(reply.narration).trim()===readableScene(story.at(-1).narration).trim())throw Error('The narrator repeated the scene. Try Continue again.');
    if(automatic){c.lastNarrator=activeModel;gmLog('Narrator · '+gmModelName(activeModel),false)}
    const rollback=rollSnapshot(c);
    const rewindMeta={undoCount:(c.undoSteps||[]).length,queue:cloneData(c.directorQueue||[]),check:c.pendingCheck||null,spent:reply.threatSpent||undefined,enemies:cloneData(c.enemies||null)};
    if(queued.length){
      c.directorQueue=(c.directorQueue||[]).filter(v=>!queued.includes(v));
      for(const instruction of queued)c.journal.unshift({kind:'direction',t:Date.now(),text:instruction});
    }
    const t=Date.now();
    const worldPatch=reply.world || {};
    const memoryBefore=memoryOf(c);recordMemory(c,action,previousState,worldPatch);
    const facts=[];
    if(point&&point.hp!==c.sheet.hp)facts.push('Vitality '+point.hp+' → '+c.sheet.hp);
    if(c.resolved)facts.push('Resolution · '+JSON.stringify(c.resolved).slice(0,300));
    if(facts.length){const m=memoryOf(c);c.memory={...m,facts:[...m.facts,...facts.map(text=>({kind:'consequence',text,t}))].slice(-80)}}
    const npcs=new Map(previousState.npcs.map(npc=>[npc.name.toLowerCase(),npc]));
    for(const npc of worldPatch.npcs || []){
      const key=npc.name.trim().toLowerCase(),old=npcs.get(key)||{};
      const next={...old,...Object.fromEntries(Object.entries(npc).filter(([,v])=>typeof v==='string'&&v.trim()))};
      if(next.attitude&&!['hostile','wary','neutral','friendly','allied'].includes(next.attitude.toLowerCase()))delete next.attitude;
      else if(next.attitude)next.attitude=next.attitude.toLowerCase();
      npcs.delete(key);npcs.set(key,next);
    }
    const factions=[...new Set([...previousState.factions,...(worldPatch.factions || [])])].slice(-12);
    c.scene=[...story,{...reply,world:undefined,time:undefined,seed:undefined,cost:undefined,action,started:c.resolved?.started||t,t,previousState,previousMemory:memoryBefore,rewindMeta,record:{location:worldPatch.location,objective:worldPatch.objective,npcs:worldPatch.npcs||[]}}];
    c.worldState={...previousState,environment:worldPatch.location&&worldPatch.location!==previousState.location?'':previousState.environment,...worldPatch,npcs:[...npcs.values()].slice(-12),factions,clock:previousState.clock};
    const atlas=document.querySelector?.("dialog.gm-galaxy[open]");if(atlas&&atlas.dataset.location!==(c.worldState.location||""))atlas.close();
    c.pendingCheck=c.resolved || (!story.length && c.setup?.era && c.setup.profile)?null:reply.check || null;
    delete c.resolved;
    // Another world leaves the whole fight behind.
    if(reply.time&&previousState.time&&reply.time.world!==previousState.time.world)delete c.enemies;
    settleEnemies(c,reply,Boolean(worldPatch.location)&&plain(worldPatch.location)!==plain(previousState.location),action);
    keepTurnFields(c,reply,extra,t);addSpend(c,reply);
    if(c.pendingCheck?.npc && !c.worldState.npcs.some(n=>n.name===c.pendingCheck.npc)) c.pendingCheck=null;
    for(const key of ['location','objective']){
      if(c.worldState[key] && c.worldState[key]!==previousState[key])
        c.journal.unshift({kind:'event',t,text:key+' · '+c.worldState[key]});
    }
    if(action==='Wait and accept the delay.') c.worldState.clock=Math.min(6,c.worldState.clock+1);
    c.recap='';
    c.journal.unshift({kind:'scene',t,text:[reply.narration,...(reply.dialogue||[]).map(line=>line.npc+' · '+line.line)].join('\n')});
    if(point)rememberAction(c,point);
    if(saveRoll(c,rollback,continuing?'Continue narration':'Narration saved')){
      if(campaignDraft(c).action===action)delete campaignDraft(c).action;
      closing=()=>closeChapter(c,reply.event,...used);
    }
  }catch(error){
    if(cur()===c) ui.msg={bad:1,t:error.message};
  }finally{
    ui.playing=null;
    render();
  }
  // The player can already go on while an old chapter is being summed up.
  return closing?.();
}

const widthKey='vi-studio-gm-panel-widths';
const widths={};
try{
 const saved=JSON.parse(localStorage.getItem(widthKey));gmLog('Layout · Read panel widths',false);
 for(const side of ['left','right'])if(Number.isFinite(saved?.[side]))widths[side]=saved[side];
}catch{gmLog('Layout · Cannot read panel widths')}
function splitter(side){
 return '<div class="gm-split" role="separator" aria-orientation="vertical" aria-label="Resize '+side+' panel" tabindex="0" data-split="'+side+'" title="Drag to resize · Double-click to reset"></div>';
}
function sizePanels(grid){
 if(!grid || !grid.clientWidth)return;
 const w=grid.clientWidth, leftOn=!grid.classList.contains('gm-no-character'),rightOn=!grid.classList.contains('gm-no-world');
 const minL=leftOn?205:0,minR=rightOn?230:0;
 const space=Math.max(minL+minR,w-440);
 const clamp=(v,min,max)=>Math.round(Math.max(min,Math.min(v,max)));
 const left=leftOn?clamp(widths.left??w*.21,minL,space-minR):0;
 const r=rightOn?clamp(widths.right??Math.max(250,w*.24),minR,space-left):0;
 const sizes={left:[left,minL,space-r],right:[r,minR,space-left]};
 for(const handle of grid.querySelectorAll('[data-split]')){
   const side=handle.dataset.split,[value,min,max]=sizes[side];
   grid.style.setProperty('--gm-'+side,value+'px');
   handle.setAttribute('aria-valuenow',value);
   handle.setAttribute('aria-valuemin',min);
   handle.setAttribute('aria-valuemax',max);
 }
}
let panelObserver;
function bindWidths(host){
 panelObserver?.disconnect();
 if(typeof ResizeObserver!=='undefined'){
   panelObserver=new ResizeObserver(()=>sizePanels(host.querySelector('.gm-session')));
   panelObserver.observe(host);
 }
 function saveWidths(){
   try{localStorage.setItem(widthKey,JSON.stringify(widths));gmLog('Layout · Panel widths saved',false)}catch{gmLog('Could not save panel widths')}
 }
 function resize(h,value){
   const side=h.dataset.split;
   if(value===null)delete widths[side];
   else widths[side]=Math.round(Math.max(+h.getAttribute('aria-valuemin'),Math.min(+h.getAttribute('aria-valuemax'),value)));
   sizePanels(h.parentElement);
 }
 host.addEventListener('pointerdown',e=>{
   const h=e.target.closest('[data-split]');
   if(!h || e.button!==0 || !e.isPrimary)return;
   e.preventDefault();
   const x=e.clientX, start=+h.getAttribute('aria-valuenow'),sign=h.dataset.split==='left'?1:-1;
   h.setPointerCapture(e.pointerId);
   h.classList.add('dragging');
   h.onpointermove=ev=>{if(ev.pointerId===e.pointerId)resize(h,start+sign*(ev.clientX-x))};
   h.onlostpointercapture=()=>{
     h.classList.remove('dragging');
     h.onpointermove=h.onlostpointercapture=null;
     saveWidths();
   };
 });
 host.addEventListener('dblclick',e=>{
   const h=e.target.closest('[data-split]');
   if(h){resize(h,null);saveWidths()}
 });
 host.addEventListener('keydown',e=>{
   const h=e.target.closest('[data-split]');
   if(!h || !['ArrowLeft','ArrowRight','Home','End','Enter'].includes(e.key))return;
   e.preventDefault();
   const sign=h.dataset.split==='left'?1:-1;
   const delta=(e.key==='ArrowRight'?1:-1)*sign*(e.shiftKey?40:10);
   resize(h,e.key==='Enter'?null:e.key==='Home'?0:e.key==='End'?Infinity:+h.getAttribute('aria-valuenow')+delta);
   saveWidths();
 });
}

function vPlay(){
  const c=cur(), party=hosted(c)?(c.hostPlayers||[]):[];
  const pi=Math.min(ui.hostCharacterIndex||0,Math.max(0,party.length-1));
  const sh=pi===0?c.sheet:party[pi].sheet, ar=classOf(sh);
  const r=systems[sh.system];
  if(!checks(c).some(s=>s.id===ui.skill)) ui.skill='stealth';
  const character='<section class="gm-card">'+(party.length>1?'<div class="gm-row gm-character-tabs">'+party.map((p,i)=>'<button class="gm-btn" data-act="host-character" data-id="'+i+'" aria-pressed="'+(i===pi)+'">'+esc(p.name)+'</button>').join('')+'</div>':'')+portrait(sh.photo)+'<h3>'+esc(sh.name)+'</h3>'+libraryButton('edit-run',c.id,'Edit character')+'<p class="gm-muted">'+esc(ar.name)+'. '+esc(ar.trait.name)+': '+esc(c.setup?.era && sh.force?'Force pool available. Public use attracts attention.':ar.trait.text)+'</p>'+
    '<div class="gm-stat"><span>'+(sh.system==='me'?'Endurance':'Vitality')+'</span><b>'+sh.hp+' / '+sh.hpMax+'</b></div><div class="gm-meter" role="progressbar" aria-label="Vitality" aria-valuenow="'+sh.hp+'" aria-valuemin="0" aria-valuemax="'+sh.hpMax+'"><i style="width:'+Math.round(100*sh.hp/sh.hpMax)+'%"></i></div>'+
    (c.setup?.era?stats(sh):'<div class="gm-stat"><span>Guard</span><b>'+guard(sh)+'</b></div>')+
    '<div class="gm-stat">'+esc(c.setup?.setting?.money||r?.money||'Credits')+' <b>'+sh.credits+'</b></div>'+
    (sh.force?'<div class="gm-stat">Force pool <b>'+sh.force.pool+' / '+sh.force.max+'</b></div>':'')+
    (r?'<div class="gm-stat">'+r.pressure+' <b>'+sh.meters.pressure+'</b></div>':PACK.meters.map(m=>'<div class="gm-stat">'+esc(m.id==='attention'?'Faction attention':m.name)+'<b>'+fmt(sh.meters[m.id])+'</b></div>').join(''))+
    (sh.species?'<p>'+esc(sh.species)+(sh.lifepath?' · '+esc(sh.lifepath):'')+' · '+esc(sh.gender)+'</p>':'')+
    (sh.bio?'<details><summary>Biography</summary><p class="gm-bio">'+esc(sh.bio)+'</p></details>':'')+'<button class="gm-btn gm-wide" data-act="panel" data-id="inventory">Inventory · '+sh.inv.length+' items</button></section>';
  function adjust(label,value,key,amounts){
    return '<div class="gm-stat"><span>'+esc(label)+'</span><b>'+esc(value)+'</b></div><div class="gm-row">'+steps(key,amounts)+'</div>';
  }
  const adjustments='<section class="gm-card"><h3>Cheats</h3>'+
    adjust(sh.system==='me'?'Endurance':'Vitality',sh.hp+' / '+sh.hpMax,'hp',[-5,-1,1,5])+
    adjust(c.setup?.setting?.money||r?.money||'Credits',sh.credits,'credits',[-50,-10,10,50])+
    (sh.force?adjust('Force pool',sh.force.pool,'force',[-1,1]):'')+
    (r?adjust(r.pressure,sh.meters.pressure,'pressure',[-1,1]):PACK.meters.map(m=>adjust(m.id==='attention'?'Faction attention':'Light and dark',fmt(sh.meters[m.id]),'m:'+m.id,[-1,1])).join(''))+
    (gameState(c).time?'<h4>Time</h4><p>'+esc(gameState(c).time.label)+'</p><div class="gm-row">'+[[1,'+1 day'],[7,'+1 week'],[400,'To the next major event']].map(([n,name])=>'<button class="gm-btn" data-act="time-skip" data-n="'+n+'"'+disabled(ui.playing||c.intent||c.resolved)+'>'+name+'</button>').join('')+'</div>':'')+
    '<h4>Skills</h4>'+(r?.skills||SK).map(skill=>adjust(skill.name,fmt(mod(sh,skill.id)),'skill:'+skill.id,[-1,1])).join('')+
    (hosted(c)?'':'<details class="gm-npc-goals"><summary>NPC goals (spoilers)</summary>'+(gameState(c).npcs.filter(n=>n.goal).map(n=>'<p><b>'+esc(n.name)+'</b> · '+esc(n.goal)+'</p>').join('')||'<p>No goals recorded yet.</p>')+'</details>'+plotDrawer(c))+'</section>';
  const inventory='<section class="gm-card"><h3>Inventory</h3>'+(party.length>1?'<div class="gm-row gm-character-tabs">'+party.map((p,i)=>'<button class="gm-btn" data-act="host-character" data-id="'+i+'" aria-pressed="'+(i===pi)+'">'+esc(p.name)+'</button>').join('')+'</div>':'')+loadout(sh)+'<ul class="gm-inv">'+sh.inv.map(i=>'<li><span>'+esc(item(i.id).name)+(gear(sh,i.id).kind==='story'?' · Story item':'')+(i.qty>1?' ×'+i.qty:'')+'</span><button class="gm-btn" data-act="idel" data-id="'+esc(i.id)+'" aria-label="Remove one '+esc(item(i.id).name)+'">Remove</button></li>').join('')+'</ul>'+
    '<div class="gm-row"><select data-add aria-label="Inventory item">'+opt(profile(sh).catalog.map(i=>[i.id,i.name+(i.cost?' · '+i.cost:'')]),'')+'</select><button class="gm-btn" data-act="iadd">Add</button></div>'+
    '<div class="gm-row"><input data-c aria-label="Custom inventory item" placeholder="Custom item (apple, key, map…)" maxlength="40"><button class="gm-btn" data-act="icustom">Add</button></div></section>';
  const participants=gameState(c).npcs;
  if(!participants.some(n=>n.name===ui.roller)) ui.roller='';
  const dice='<section class="gm-card" data-panel-key="Dice"><h3>Roll a check</h3><p class="gm-muted">Optional manual roll for you or an NPC ('+(r?'+3':'+0')+'). Recorded in the journal. Resolve story checks in Scene.</p>'+
    '<div class="gm-row"><select aria-label="Roll for" data-r="roller">'+opt([['',sh.name],...participants.map(n=>[n.name,n.name])],ui.roller)+'</select><select data-r="skill" aria-label="Skill">'+opt(checks(c).map(s=>[s.id,s.name+' '+fmt(ui.roller?(r?3:0):mod(sh,s.id))]),ui.skill)+'</select>'+
    '<select data-r="dc" aria-label="Difficulty">'+opt(Object.keys(PACK.dc).map(k=>[k,dcLabel(k)+' ('+(r?.dc||PACK.dc)[k]+')']),ui.dc)+'</select>'+
    (r&&sh.system!=='dd5'?'':'<select data-r="mode" aria-label="Mode">'+opt([['','Normal'],['adv','Advantage'],['dis','Disadvantage']],ui.mode)+'</select>')+
    '<button class="gm-btn" data-act="roll"'+disabled(ui.busy || ui.playing || c.intent || c.resolved)+'>Roll</button></div></section>';
  const tab=activeLeft(),right=activeRight();
  const map='<section class="gm-card gm-map-panel" data-panel-key="Map">'+mapInfo(c)+'</section>';
  const stateOn=c.panels?.state??!(root?.clientWidth<610), logOn=c.panels?.log??!(root?.clientWidth<610);
  const tabs='<div class="gm-tabs gm-row" role="group" aria-label="Session panels">'+
    '<button class="gm-btn" data-act="state-toggle" aria-pressed="'+stateOn+'">Campaign state</button>'+
    '<button class="gm-btn" data-act="journal" aria-pressed="'+logOn+'">Journal</button>'+
    Object.entries(viewTabs).map(([id,label])=>
    '<button class="gm-btn" data-act="panel" data-id="'+id+'" aria-pressed="'+((rightTab(id)?right:tab)===id)+'">'+label+'</button>').join('')+'<button class="gm-btn" data-act="memory">Memory</button></div>';
  const npcs=[...(c.hostEnemies||[]),...gameState(c).npcs];
  const ni=Math.min(ui.hostNpcIndex||0,Math.max(0,npcs.length-1)), npc=npcs[ni];
  const npcPanel='<section class="gm-card"><h3>NPCs</h3><div class="gm-row gm-character-tabs">'+npcs.map((n,i)=>'<button class="gm-btn" data-act="host-npc" data-id="'+i+'" aria-pressed="'+(i===ni)+'">'+esc(n.name)+'</button>').join('')+'</div>'+
    (npc?'<h4>'+esc(npc.name)+'</h4>'+(gameState(c).npcs.includes(npc)?'<button class="gm-btn" data-act="npc-vitals" data-id="'+gameState(c).npcs.indexOf(npc)+'"'+disabled(ui.playing||c.resolved||c.intent)+'>Set HP</button>':'')+Object.entries(npc).filter(([k,v])=>k!=='name'&&(hosted(c)||!['goal','secret'].includes(k))&&v!==''&&v!=null).map(([k,v])=>'<p><b>'+esc(k)+'</b> · '+esc(typeof v==='object'?JSON.stringify(v):v)+'</p>').join(''):'<p>No NPCs yet. Add one using Game Master tools.</p>')+'</section>';
  const history='<section class="gm-card" data-panel-key="History"><h3>Session history</h3>'+(hosted(c)&&c.hostTurns?.length?'<button class="gm-btn" data-act="host-rewind">Rewind last decision</button>':'')+(
    hosted(c)?(c.hostTurns||[]).slice().reverse().map(t=>'<article class="gm-card"><p>'+esc(t.narration||'')+'</p><p>'+esc(t.adjudication||'')+'</p>'+(t.decisions||[]).map((v,i)=>'<p>'+esc(c.hostPlayers?.[i]?.name||'Player')+' · '+esc(v.action)+'</p>').join('')+'</article>').join(''):
    (c.scene||[]).slice().reverse().map(t=>'<article class="gm-card"><p>'+esc(t.action||'')+'</p><p>'+esc(readableScene(t.narration))+'</p></article>').join(''))+
    ((!c.hostTurns?.length && !c.scene?.length)?'<p>No sessions recorded yet.</p>':'')+'</section>';
  const content={history,character,npcs:npcPanel,inventory,map,cheats:adjustments+dice}[tab];
  const sidebar=content?'<aside class="gm-col gm-panel" aria-label="'+viewTabs[tab]+'">'+content+'</aside>':'';
  const rightContent=(right==='map'?map:right==='history'?history: '')+(stateOn?worldPanel(c):'')+(logOn?logView(c):'');
  return sessionHead(c)+tabs+msg()+
    '<div class="gm-session">'+sidebar+'<section class="gm-col gm-play" aria-label="Play session">'+sceneView(c)+'</section>'+(rightContent?'<aside class="gm-col gm-left">'+rightContent+'</aside>':'')+'</div>'}
// The title line of the session, under the picture of its period unless the player folded it.
function sessionHead(c){
 const setup=c.setup||{},own=setup.setting?setup.setting.cover:coverOf(setup.world);
 const shut=Boolean(c.panelFolds?.Banner),art=gameBanner(setup.world,setup.era?.[0],setup.profile?.period,own,true),name=(shut?'Expand':'Collapse')+' banner';
 return '<header class="gm-session-head'+(art&&!shut?' has-picture':'')+'">'+(shut?'':art)+'<div class="gm-session-bar"><button class="gm-btn gm-back" data-act="home">'+gmIcon('back')+'<span>Campaigns</span></button>'+
  '<div class="gm-session-name"><h1>'+esc(c.name)+'</h1><small>'+esc(setup.profile?.period||setup.era?.[0]||(c.setup?worldOf(c)[0]:PACK.name))+' · '+(hosted(c)?'Game Master':'Player')+'</small></div>'+
  (art?'<button type="button" class="gm-btn gm-panel-fold" data-act="banner" aria-expanded="'+!shut+'" aria-label="'+name+'" title="'+name+'">'+gmIcon(shut?'down':'up')+'</button>':'')+'</div></header>';
}
function foldBanner(c){
 const before=c.panelFolds;c.panelFolds={...before,Banner:!before?.Banner};
 if(!save('Banner fold'))c.panelFolds=before;
 render();root.querySelector('[data-act="banner"]')?.focus();
}
function arrangePanels(c){
 const session=root?.querySelector('.gm-session');if(!session)return;
 const character=session.querySelector('.gm-panel'), world=session.querySelector('.gm-left'), center=session.querySelector('.gm-play');
 if(!center)return;
 const slots={};
 for(const [side,anchor] of [['left',character],['right',world]]){
  const col=document.createElement('aside');col.className='gm-col gm-arranged';col.dataset.side=side;
  col.setAttribute('aria-label',side==='left'?'Character panels':'World panels');
  session.insertBefore(col,side==='left'?center:center.nextSibling);slots[side]=col;
  if(anchor){while(anchor.firstChild)col.append(anchor.firstChild);anchor.remove()}
 }
 const layout=c.panelLayout||{},cards=[...slots.left.children,...slots.right.children];
 const key=el=>el.dataset.panelKey||(el.classList.contains('gm-world')?'state':el.classList.contains('gm-ledger')?'journal':(activeLeft()==='cheats'?'Cheats':viewTabs[activeLeft()])||'');
 for(const card of cards){
  const id=key(card);if(!id)continue;
  card.dataset.panelKey=id;
  const heading=card.querySelector('h3,h4,header')||card.firstElementChild;
  if(heading){heading.draggable=true;heading.dataset.gmHandle=id;heading.title='Drag to move panel'}
  card.addEventListener('dragstart',e=>{if(!e.target.closest('[data-gm-handle]'))return;e.dataTransfer.setData('text/plain',id);e.dataTransfer.effectAllowed='move';session.classList.add('gm-dragging-panels')});
  card.addEventListener('dragend',()=>session.classList.remove('gm-dragging-panels'));
  const position=layout[id]||(id==='Dice'?layout.Cheats:null);
  if(position)slots[position.side==='left'?'left':'right'].append(card);
  // A local, reversible fold leaves the panel title visible and preserves its data.
  const closed=Boolean(c.panelFolds?.[id]);
  const fold=document.createElement('button');fold.className='gm-btn gm-panel-fold';fold.type='button';
  fold.setAttribute('aria-expanded',String(!closed));fold.setAttribute('aria-label',(closed?'Expand ':'Collapse ')+id);fold.title=fold.getAttribute('aria-label');fold.innerHTML=gmIcon(closed?'down':'up');
  const body=document.createElement('div');body.className='gm-panel-body';body.hidden=closed;
  // Keep the first heading in the title area; all other content stays in the body.
  const header=document.createElement('header');header.className='gm-panel-heading';
  if(heading)header.append(heading);else header.append(document.createTextNode(id));
  header.append(fold);while(card.firstChild)body.append(card.firstChild);card.append(header,body);
  fold.onclick=()=>{
   const before=c.panelFolds;c.panelFolds={...before,[id]:!body.hidden};
   if(!save('Panel fold')){c.panelFolds=before;return}
   body.hidden=!body.hidden;fold.setAttribute('aria-expanded',String(!body.hidden));fold.setAttribute('aria-label',(body.hidden?'Expand ':'Collapse ')+id);fold.title=fold.getAttribute('aria-label');fold.innerHTML=gmIcon(body.hidden?'down':'up');
  };
 }
 for(const [side,col] of Object.entries(slots)){
  col.addEventListener('dragover',e=>{if(e.dataTransfer.types.includes('text/plain'))e.preventDefault()});
  col.addEventListener('drop',e=>{
   const id=e.dataTransfer.getData('text/plain'),card=cards.find(x=>x.dataset.panelKey===id);
   if(!card)return;e.preventDefault();
   const target=e.target.closest('[data-panel-key]');
   if(target&&target!==card)col.insertBefore(card,target);else col.append(card);
   const old=c.panelLayout;c.panelLayout={...old};
   for(const [name,slot] of Object.entries(slots))[...slot.children].forEach((el,i)=>{if(el.dataset.panelKey)c.panelLayout[el.dataset.panelKey]={side:name,order:i}});
   if(!save('Panel layout'))c.panelLayout=old;render();
  });
  [...col.children].sort((a,b)=>(layout[a.dataset.panelKey]?.order??999)-(layout[b.dataset.panelKey]?.order??999)).forEach(el=>col.append(el));
 }
 session.classList.add('gm-arranged-grid');
 session.classList.toggle('gm-no-character',!slots.left.children.length);
 session.classList.toggle('gm-no-world',!slots.right.children.length);
 if(slots.left.children.length)center.insertAdjacentHTML('beforebegin',splitter('left'));
 if(slots.right.children.length)slots.right.insertAdjacentHTML('beforebegin',splitter('right'));
 sizePanels(session);
}
function arrangeSessionButtons(){
 const session=root?.querySelector('.gm-session');if(!session)return;
 const rewind=root.querySelector('[data-act="rewind"]'),undo=root.querySelector('[data-act="undo-action"]'),next=root.querySelector('[data-act="continue-story"]');
 if(rewind){if(undo)rewind.after(undo);if(next)(undo||rewind).after(next)}
 const pass=root.querySelector('.gm-pass');if(pass)root.querySelector('.gm-session-actions')?.append(pass);
 const glyphs={'host-rewind':'<path d="M9 5l-6 7 6 7M3 12h16"/>',rules:'<path d="M4 4h7v16H4zm9 0h7v16h-7z"/>',pause:'<path d="M8 5v14m8-14v14"/>',rewind:'<path d="M9 5l-6 7 6 7M3 12h16"/>','undo-action':'<path d="M9 5l-6 6 6 6M3 11h12a5 5 0 0 1 5 5"/>','continue-story':'<path d="M5 5l12 7-12 7z"/>',episode:'<path d="M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4"/>'};
 for(const id of Object.keys(glyphs)){
  const b=root.querySelector('[data-act="'+id+'"]');if(!b)continue;
  const label=b.textContent.trim().replace(/^[↶↩]\s*/,'');
  b.setAttribute('aria-label',label);b.title=label;b.classList.add('gm-icon-btn');b.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+glyphs[id]+'</svg>';
 }
}
function render(){
  if(!root)return;
  const offsets=Object.fromEntries([...root.querySelectorAll('.gm-arranged')].map(col=>[col.dataset.side,col.scrollTop]));
  const centerTop=root.querySelector('.gm-play')?.scrollTop||0,asked=Boolean(root.querySelector('.gm-check')),picture=root.querySelector('.gm-session-head .gm-picture');
  const v=ui.view==='play'&&!cur()?'home':ui.view,at=v==='new'&&ui.hero?creationSteps(ui.hero).find(x=>x.state==='current').id:'';
  // A new view, or a new step of the creation, is read from its top.
  const changed=root.dataset.gmView!==v||root.dataset.gmStep!==at;root.dataset.gmStep=at;if(v!=='play')stopGMSpeech();
  // The toggle event comes late: a menu opened just before this drawing would close.
  gameSettingsExpanded=root.querySelector('[data-game-settings]')?.open??gameSettingsExpanded;
  campaignsExpanded=root.querySelector('[data-campaigns]')?.open??campaignsExpanded;
  settingsExpanded=root.querySelector('[data-settings-fold]')?.open??settingsExpanded;
  root.classList.toggle('gm-home-page',v==='home');root.dataset.gmView=v;root.dataset.gmVersion='15.1.2';
  root.innerHTML=['stock','runEdit','instant'].includes(v)?draftView():v==='setting'?editorView():v==='new'?vNew():v==='start'&&ui.start?startView():v==='exam'&&ui.exam?examView():v==='pictures'?gmPictures.open():v==='contexts'&&ui.contexts?contextsView():v==='play'?vPlay():vHome();
  // The same picture stays in place: drawn again, it would blink at each turn.
  const next=root.querySelector('.gm-session-head .gm-picture');
  if(picture&&next?.dataset.picture===picture.dataset.picture)next.replaceWith(picture);
  hydrateMapThumbs();
  const campaigns=root.querySelector('[data-campaigns]');
  const gameSettings=root.querySelector('[data-game-settings]');if(gameSettings)gameSettings.ontoggle=()=>{if(gameSettings.isConnected)gameSettingsExpanded=gameSettings.open};
  if(campaigns)campaigns.ontoggle=()=>{if(campaigns.isConnected)campaignsExpanded=campaigns.open};
  const archives=root.querySelector('[data-archives]');if(archives)archives.ontoggle=()=>{if(archives.isConnected)archivesExpanded=archives.open};
  const settings=root.querySelector('[data-settings-fold]');if(settings)settings.ontoggle=()=>{if(settings.isConnected)settingsExpanded=settings.open};
  if(v==='play'){arrangeSessionButtons();arrangePanels(cur());if(root.isConnected&&activeRight()==='map')discoverMaps(cur())}
  for(const col of root.querySelectorAll('.gm-arranged'))col.scrollTop=offsets[col.dataset.side]||0;
  const story=root.querySelector('.gm-story');
  const log=root.querySelector('.gm-ledger .gm-log');
  if(log) log.scrollTop=log.scrollHeight;
  if(story) story.scrollTop=story.scrollHeight;
  const center=root.querySelector('.gm-play');
  // A check waits for the player: a session opened on one shows it.
  if(center)center.scrollTop=!changed?centerTop:root.querySelector('.gm-check')?center.scrollHeight:0;
  if(changed)root.closest('#main-content')?.scrollTo(0,0);
  else if(!asked)root.querySelector('.gm-check')?.scrollIntoView({block:'nearest'});
}

/* actions */
function hostedSafe(c){return !!c && hosted(c)}
async function onClick(e){
  // The card of a game or of an era stands for its button, its other controls aside.
  const card=e.target.closest('button,summary,input,.gm-card-options,.gm-grip')?null:e.target.closest('.gm-setting-list>article,.gm-eras>article');
  const b=card?.querySelector('[data-act="preset"],[data-act="use-setting"],[data-act="era"]')||e.target.closest('[data-act]');if(!b)return;const a=b.dataset.act,c=cur();
  const index=hostedSafe(c)?Math.min(Math.max(0,ui.hostCharacterIndex||0),Math.max(0,(c.hostPlayers||[]).length-1)):0;
  const sh=c&&(index&&['iadd','icustom','idel','adj'].includes(a)?c.hostPlayers[index].sheet:c.sheet);
  if(ui.busy||ui.uploading)return;
  if(a==='remove-photo'){ui.draft.photo='';render();return}
  if(a==='remove-cover'){delete (ui.view==='stock'?ui.draft:ui.template).cover;render();return}
  if(a==='archive-run'||a==='restore-run'){
   const found=S.campaigns.find(x=>x.id===b.dataset.id);if(!found||ui.playing)return;
   const next={...found};if(a==='archive-run')next.archivedAt=Date.now();else delete next.archivedAt;
   if(commitLibrary({campaigns:S.campaigns.map(x=>x===found?next:x),current:a==='archive-run'&&S.current===found.id?null:S.current})){
    if(a==='archive-run')archivesExpanded=true;
    ui.msg={t:a==='archive-run'?'Campaign archived. All progress is kept.':'Campaign restored.'};
   }render();return;
  }
  if(a==='clear-atlas'){const x=ui.view==='stock'?ui.draft:ui.template;delete x.atlasKey;delete x.atlasName;render();return}
  if(a!=='roll'&&a!=='export')ui.msg=null;
  if(['edit-stock','reset-stock','branch-stock','hide-stock','restore-stock','edit-run','instant','full-form','expand-quick','commit-draft'].includes(a))return catalogAction(a,b.dataset.id);
  if(a==='npc-roster')return npcRoster(c);
  if(a==='memory')return editMemory(c);
  if(a==='open-map')return openGalaxy(c,b.dataset.id);
  if(a==='galaxy') return openGalaxy(c);
  if(a==='models') return loadGMModels(true);
  if(a==='apply-effects'&&hosted(c)){
   if(!await applyHostEffects(c)){ui.msg={bad:1,t:'Specify an item, transaction or cover action.'};render()}return
  }
  if(a==='npc-vitals'){
   const npc=gameState(c).npcs[Number(b.dataset.id)];if(!npc)return;
   const val=prompt('Current / maximum HP',String(npc.hp??'')+'/'+String(npc.hpMax??''));
   if(!val)return;
   const m=val.match(/^([0-9]{1,4}) *\/ *([1-9][0-9]{0,3})$/);
   if(!m||+m[1]>+m[2]){ui.msg={bad:1,t:'Use HP like 4/12.'};render();return}
   const previous=rollSnapshot(c),point=beforeAction(c,'action');
   c.worldState=cloneData(gameState(c));Object.assign(c.worldState.npcs[Number(b.dataset.id)],{hp:+m[1],hpMax:+m[2]});
   c.journal.unshift({kind:'event',text:npc.name+' · HP '+val,t:Date.now()});rememberAction(c,point);saveRoll(c,previous,'NPC health');render();return
  }
  if(a==='undo-action')return undoAction(c);
  if(a==='downfall')return downfall(c);
  if(a==='time-skip')return skipTime(c,Number(b.dataset.n));
  if(a==='resolve') return resolveAction(c);
  if(a==='continue-story')return continueStory(c);
  if(a==='resolve-again' && !ui.busy && c.resolved) return playTurn(c,c.resolved.action);
  if(a==='cancel-plan'){const previous=rollSnapshot(c);delete c.intent;saveRoll(c,previous,'Cancel plan');render();return}
  if(a==='cancel-test'&&c.pendingCheck?.action&&!ui.busy){const previous=rollSnapshot(c);c.pendingCheck=null;saveRoll(c,previous,'Cancel test');render();return}
  if(a==='story-roll'){
    const check=c.pendingCheck;
    if(check) return doRoll(c,check);
    return;
  }
  if(a==='pause' && !ui.playing && !ui.busy){
    const previous=rollSnapshot(c);c.recap=hosted(c)?(c.hostTurns||[]).at(-1)?.narration||'':episode(c);
    if(!saveRoll(c,previous,'Pause campaign')){render();return}
    ui.view='home';
    render();
    return;
  }
  if(a==='read-scene'){const last=c?.scene?.at(-1);if(last&&gmPreference('speech')==='manual'){const text=[readableScene(last.narration),...(last.dialogue||[]).map(line=>line.npc+': '+readableScene(line.line))].join('\n');const playback=playAssistantAudio(text,c.model||state.model,null,null,null,"game-master");gmSpeechEpoch=playbackEpoch;return playback}return}
  if(a==='stop-scene'){stopGMSpeech();return}
  if(a==='episode') return exportEpisode(c);
  if(a==='rules'){
    ui.rules=!ui.rules;
    render();
    return;
  }
  if(a==='host-rewind' && hosted(c))return rewindHost(c);
  if(a==='rewind')return rewindScene(c);
  if(['add-setting','edit-setting','delete-setting','use-setting','add-job','remove-job','save-setting','try-setting'].includes(a))return settingAction(a,b.dataset.id);
  if(a==='preset' || a==='new'){
    if(a==='preset'){
     if(quick.world!==b.dataset.id)useWorld(b.dataset.id);
     quick.world=b.dataset.id;
    }
    const template=settingsList().find(x=>x.id===quick.world);
    if(template)return startSetting(template);
    if(['custom','scifi','mystery','horror'].includes(quick.world)){ui.view='setting';ui.template=newSetting(quick.world);render();return}
    ui.hero=['starwars','middle','cyberpunk','dnd'].includes(quick.world)?{world:quick.world,name:'',arch:'smuggler',attrs:preset('smuggler')}:null;
    ui.express=!ui.hero;
    ui.view='new';
    render();
    return;
  }
  if(a==='step'){
    const f=ui.hero,id=b.dataset.id;
    if(ui.view==='start'){ui.view='new';ui.start=null}
    ui.msg=null;
    if(id==='era'&&f.setting){ui.kept=f;ui.template=cloneData(f.setting);ui.view='setting'}
    else{if(id==='era')f.era=null;if(id==='role')f.roleChosen=false;f.ready=false}
    render();return;
  }
  if(a==='era'){
    const f=ui.hero,before=f.picked&&{species:f.species,class:f.arch,system:f.system};
    f.roleChosen=false;
    f.era=(pathsByWorld[f.world]||eras)[Number(b.dataset.id)];
    if(pathsByWorld[f.world]){
      f.system=f.world==='middle'?'me':f.era[3];
      f.answers={...f.answers,language:f.answers?.language||gmPreference('language'),provider:f.answers?.provider||gmPreference('provider'),period:f.era[1],tone:f.answers?.tone||f.setting?.tone||quick.tone,duration:f.answers?.duration||f.setting?.duration||quick.duration};
      if(!before||!origins(f).includes(f.species))f.species=origins(f)[0];
      if(!before||!classesFor(f).some(x=>x.id===f.arch))f.arch=before?classesFor(f)[0].id:systems[f.system].classes[0];
      f.ready=false;keptChoices(f,before);render();return;
    }
    f.answers ??= newGMAnswers();
    f.answers.period=f.byEra?.[f.era[0]]||(f.era===eras[0]?periods[1]:availablePeriods(f)[0]).name;
    if(!classesFor(f).some(a=>a.id===f.arch)){
      f.arch='smuggler';
      f.attrs=preset(f.arch);
    }
    fitSpecies(f);
    keptChoices(f,before);
  }
  if(a==='eras'&&ui.hero.setting){ui.kept=ui.hero;ui.template=cloneData(ui.hero.setting);ui.view='setting';render();return}
  if(a==='eras') ui.hero.era=null;
  if(a==='brief') ui.hero.ready=false;
  if(a==='role-player'||a==='role-gm'){
    ui.hero.answers.role=a==='role-gm'?'gm':'player';ui.hero.roleChosen=true;
    for(const [id,,options] of prompts)if(!options.includes(ui.hero.answers[id]))ui.hero.answers[id]=id==='language'?gmPreference('language'):(a==='role-gm'?'Let player decide':'Let GM decide');
    render();return;
  }
  if(a==='role-back'){ui.hero.roleChosen=false;render();return}
  if(a==='hero') ui.hero.ready=true;
  if(a==='reset-scores' && ui.hero){
    Object.assign(allocation(ui.hero),freshScores(ui.hero));
    render();
    return;
  }
  if(a==='increase'||a==='decrease'){
    const f=ui.hero,id=b.dataset.id;
    if(!f || !f.era)return;
    const scores=allocation(f);
    if(!Object.hasOwn(scores,id))return;
    const n=scores[id],next=n+(a==='increase'?1:-1);
    if(f.system?(next<systems[f.system].min||next>systems[f.system].max||pointCost(f.system,next)-pointCost(f.system,n)>balance(f)):next<8 || next>18 || prices[next-8]-prices[n-8]>balance(f))return;
    scores[id]=next;
    render();
    root?.querySelector('[data-act="'+a+'"][data-id="'+id+'"]')?.focus({preventScroll:true});
    return;
  }
  if(a==='class'){
    const id=b.dataset.id;
    if(!ui.hero || !classesFor(ui.hero).some(ar=>ar.id===id))return;
    ui.hero.arch=id;
    Object.assign(allocation(ui.hero),freshScores(ui.hero));
    render();
    root?.querySelector('[data-role="'+id+'"]')?.focus({preventScroll:true});
    return;
  }
  if(a==='shift'){
    const i=Number(b.dataset.id), x=A[i].id,y=A[(i+1)%6].id;
    const attrs=ui.hero.attrs;
    [attrs[x],attrs[y]]=[attrs[y],attrs[x]];
  }
  if(a==='host-start')return startHostedGame(ui.hero);
  if(a==='host-manual')return manualHostPlayers(c);
  if(a==='host-manual-save')return saveManualHost(c);
  if(a==='host-manual-cancel'){delete c.hostManual;save();render();return}
  if(a==='host-history'){ui.hostHistory=!ui.hostHistory;render();return}
  if(a==='host-character'){ui.hostCharacterIndex=Number(b.dataset.id);render();return}
  if(a==='host-npc'){ui.hostNpcIndex=Number(b.dataset.id);render();return}
  if(a==='host-add-enemy')return hostAddEnemy(c);
  if(a==='host-remove-enemy'){c.hostEnemies?.splice(Number(b.dataset.id),1);save();render();return}
  if(a==='host-request-roll')return hostRequestRoll(c);
  if(a==='host-roll')return hostRoll(c);
  if(a==='host-players')return hostedRequest(c,'players');
  if(a==='host-decide')return hostedRequest(c,'player_decision');
  if(a==='pictures-open'){ui.view='pictures';gmPictures.enter();render();return}
  if(a==='home'&&ui.view==='pictures'&&!await gmPictures.leave())return;
  if(a==='exam-open'){ui.view='exam';ui.exam??={dossier:periods[0].dossier,provider:'ollama',model:'',withPeriod:true,rows:[]};return examModels(ui.exam)}
  if(a==='exam-run')return runExam();
  if(a==='exam-stop'){ui.exam.stop=true;return}
  if(a==='contexts-open')return openContexts(periods[0].dossier);
  if(a.startsWith('context'))return contextsAction(a,b.dataset.id);
  if(a==='carry-hero')return carryHero(c);
  if(a.startsWith('start-'))return startAction(a,b.dataset.id,b.dataset.pick);
  if(a==='begin'||a==='begin-blind'){
    const f=ui.hero;
    if(!f.name.trim()){ui.msg={bad:1,t:'Enter a character name.'};render();return}
    if(!(balance(f)>=0) || !classesFor(f).some(item=>item.id===f.arch))return;
    if(f.arch==='custom' && (!f.customName?.trim() || !f.customDescription?.trim())){
      ui.msg={bad:1,t:'Enter a class name and description.'};render();
      root?.querySelector('[data-custom="'+(!f.customName?.trim()?'name':'description')+'"]')?.focus();return;
    }
    const sheet=heroSheet(f);
    sheet.photo=f.photo;
    sheet.bio=(f.bio || '').trim();
    if(ui.view!=='new' || ui.playing || f.loading)return;
    if(!cloudConsent(f.answers.provider))return;
    const prefs=f.setting?{world:'custom',setting:cloneData(f.setting),tone:f.setting.tone,duration:f.setting.duration,lines:f.setting.lines,veils:f.setting.veils}:{}; 
    const guide=changes(f.world);
    const setup={...quick,...prefs,tone:f.answers.tone||prefs.tone||quick.tone,duration:f.answers.duration||prefs.duration||quick.duration,guide:guide.name?{name:guide.name,description:guide.description,rules:guide.rules,opening:guide.opening}:undefined,era:[f.era[0]],profile:{...f.answers}};
    if(dossierOf(setup))return openStart(setup,sheet,a==='begin-blind');
    const camp=launchCampaign(setup,sheet);
    render();
    return startOpening(camp);
  }
  if(a==='resume' || a==='open'){ui.panel=null;ui.rightPanel=null;ui.showLog=false}
  if(a==='resume' && latest()){
    S.current=latest().id;
    cur().recap=previously(cur())||cur().recap;
    cur().lastPlayedAt=Date.now();
    ui.view='play';
    save();
  }

  if(a==='pass-time'){if(c.resolved||c.intent||c.pendingCheck)return;return playTurn(c,pauses[Number(b.dataset.n)][1])}
  if(a==='copy-journal')return copyJournal(c);
  if(a==='delay'){const wait='Wait and accept the delay.';if(!planAction(c,wait))return playTurn(c,wait);return}
  if(a==='play' && hosted(c)){render();return}
  if(a==='play' && !c.scene?.length && c.setup?.era && c.setup.profile)return startOpening(c);
  if(a==='play' || a==='choice'){
    const action=a==='choice'?c.scene.at(-1).choices[Number(b.dataset.index)]:(campaignDraft(c).action || '').trim();
    if(!action && c.scene?.length && !c.journal.some(e=>e.kind==='roll' && e.t>c.scene.at(-1).t)){
      ui.msg={bad:1,t:'Write your action or roll a check first.'};
      render();
      return;
    }
    if(c.resolved||c.intent||c.pendingCheck||ui.playing)return;
    if(await medpacIntent(c,action)){if(c.resolved)return playTurn(c,action);return}
    if(!secretAbout(c,action)&&planAction(c,action)) return;
    return playTurn(c,action);
  }
  if(a==='banner')return foldBanner(c);
  if(a==='journal'||a==='state-toggle'){
    const k=a==='journal'?'log':'state', old=c.panels;
    c.panels={...old,[k]:!(old?.[k]??!(root.clientWidth<610))};
    if(!save())c.panels=old;render();return
  }
  if(a==='panel'){
    const id=b.dataset.id,key=rightTab(id)?'rightPanel':'panel',openTab=rightTab(id)?activeRight():activeLeft();
    ui[key]=openTab===id?'closed':id;
    if(ui.rightPanel==='map')discoverMaps(c);
    ui.showLog=false;
  }
  else if(a==='save-map'){const previous=rollSnapshot(c);c.map=campaignDraft(c).map ?? c.map ?? ''; if(saveRoll(c,previous,'Map saved'))ui.msg={t:'Map saved.'}}
  else if(a==='home'){ui.roller='';ui.view='home'}
  
  else if(a==='classic'){ui.hero=null;ui.express=false;ui.form={camp:'',seed:PACK.scenario_seeds[0].id,name:'',arch:AR[0].id,attrs:preset(AR[0].id)};ui.view='new'}
  else if(a==='create'){const f=ui.form,vals=A.map(x=>f.attrs[x.id]).sort((x,y)=>x-y).join(),want=[...PACK.attribute_array].sort((x,y)=>x-y).join();
    if(!f.name.trim())ui.msg={bad:1,t:'Give your character a name.'};
    else if(vals!==want)ui.msg={bad:1,t:'Use each attribute value exactly once: '+PACK.attribute_array.map(fmt).join(', ')+'.'};
    else{const seed=PACK.scenario_seeds.find(s=>s.id===f.seed),n=f.name.trim();
      const camp={id:uid(),name:f.camp.trim()||n+'’s story',created:Date.now(),seed:f.seed,sheet:newSheet(n,f.arch,Object.assign({},f.attrs)),journal:[]};
      if(seed)camp.journal.push({t:Date.now(),kind:'note',text:'Scenario: '+seed.title+'. '+seed.text});
      S.campaigns.unshift(camp);S.current=camp.id;ui.view='play';save('Create campaign')}}
  else if(a==='open'){const target=S.campaigns.find(x=>x.id===b.dataset.id&&!x.archivedAt);if(!target)return;S.current=target.id;target.recap=previously(target)||target.recap;target.lastPlayedAt=Date.now();ui.hostCharacterIndex=0;ui.hostRollPlayer=0;ui.hostEffectTarget=undefined;ui.view='play';save('Open campaign')}
  else if(a==='del'){if(gmConfirm('Delete campaign','Delete this campaign and its journal? This cannot be undone.')){commitLibrary({campaigns:S.campaigns.filter(x=>x.id!==b.dataset.id),current:S.current===b.dataset.id?null:S.current})}}
  else if(a==='adj'){const n=+b.dataset.n,k=b.dataset.k;
    if(k==='hp')sh.hp=Math.max(0,Math.min(sh.hpMax,sh.hp+n));
    else if(k==='pressure'&&sh.system)sh.meters.pressure=Math.max(0,sh.meters.pressure+n);else if(k==='credits')sh.credits=Math.max(0,sh.credits+n);
    else if(k==='force'&&sh.force)sh.force.pool=Math.max(0,Math.min(sh.force.max,sh.force.pool+n));
    else if(k.startsWith('skill:')){
      const id=k.slice(6);
      if(checks(c).some(skill=>skill.id===id))sh.skills[id]=Math.max(0,(sh.skills[id]||0)+n);
    }
    else if(k.slice(0,2)==='m:'){const m=PACK.meters.find(x=>x.id===k.slice(2));sh.meters[m.id]=Math.max(m.min,Math.min(m.max,sh.meters[m.id]+n))}
    save('Character adjustment')}
  else if(a==='skill'){ui.skill=b.dataset.id}
  else if(a==='iadd'){sh.worn={...worn(sh)};const id=root.querySelector('[data-add]').value,r=sh.inv.find(i=>i.id===id);if(r)r.qty++;else sh.inv.push({id:id,qty:1});save('Inventory change')}
  else if(a==='icustom'){const t=root.querySelector('[data-c]').value.trim().slice(0,40);if(t){const id=!sh.system&&medpacName(t)?'medpac':'custom:'+t,r=sh.inv.find(i=>i.id===id);if(r)r.qty++;else sh.inv.push({id:id,qty:1});save('Inventory change')}}
  else if(a==='idel'){sh.worn={...worn(sh)};const r=sh.inv.find(i=>i.id===b.dataset.id);if(r){r.qty--;if(!r.qty)for(const slot in sh.worn)if(sh.worn[slot]===r.id)delete sh.worn[slot];sh.inv=sh.inv.filter(i=>i.qty>0);save('Inventory change')}}
  else if(a==='direct'){
    const t=(campaignDraft(c).director||'').trim();
    if(t){const previous=rollSnapshot(c);c.directorQueue=[...(c.directorQueue||[]),t].slice(0,12);if(saveRoll(c,previous,'Journal instruction'))delete campaignDraft(c).director}
  }
  else if(a==='unqueue'){c.directorQueue=(c.directorQueue||[]).filter((_,i)=>i!==Number(b.dataset.index));save()}
  else if(a==='note'){const t=root.querySelector('[data-j]').value.trim();if(t){const previous=rollSnapshot(c);c.journal.unshift({t:Date.now(),kind:'note',text:t});if(saveRoll(c,previous,'Journal note'))delete campaignDraft(c).note}}
  else if(a==='roll'){if(!c.intent && !c.resolved)return doRoll(c);return}
  else if(a==='export-game'){return exportGame()}
  else if(a==='import'){return root.querySelector('[data-file]').click()}
  if(ui.view==='play' && (ui.models===undefined || ui.modelProvider!==gmProvider())) return loadGMModels();
  render()}
async function importCharacter(file){
  try{
    if(file.size>2_000_000) throw Error();
    const decoded=JSON.parse(await file.text());
    if(!ui.express || ui.view!=='new') return;
    const source=decoded.sheet || decoded.campaigns?.[0]?.sheet || decoded;
    const values=A.map(a=>source.attrs?.[a.id]);
    const sorted=values.slice().sort((x,y)=>x-y);
    if(!AR.some(a=>a.id===source.arch&&a.primary===undefined) || typeof source.name!=='string' || !source.name.trim()
        || sorted.join()!==PACK.attribute_array.slice().sort((x,y)=>x-y).join()
        || values.some(value=>!Number.isInteger(value))) throw Error();
    const sheet=newSheet(source.name.slice(0,60),source.arch,Object.fromEntries(A.map((a,i)=>[a.id,values[i]])));
    if(typeof source.bio==='string') sheet.bio=source.bio.slice(0,1200);
    if(Number.isInteger(source.hp)) sheet.hp=Math.max(0,Math.min(sheet.hpMax,source.hp));
    if(Number.isInteger(source.credits)) sheet.credits=Math.max(0,source.credits);
    if(Array.isArray(source.inv)) sheet.inv=source.inv.slice(0,100).filter(entry=>entry
      && typeof entry.id==='string' && entry.id.length<64 && (entry.id.startsWith('custom:') || PACK.items.some(i=>i.id===entry.id))
      && Number.isInteger(entry.qty) && entry.qty>0).map(({id,qty})=>({id,qty}));
    launchCampaign({...quick},sheet);gmLog('Import · Character read',false);
    if(ui.models===undefined || ui.modelProvider!==gmProvider()) await loadGMModels();
    else render();
  }catch{
    gmLog('Import · Invalid character sheet');ui.msg={bad:1,t:'Choose a valid Vi Studio character JSON or Game Master backup.'};
    render();
  }
}
function onInput(e){
  const t=e.target;
  if(t.hasAttribute?.('data-journal-filter')){if(e.type==='change'){ui.journalFilter=t.value;render()}return}

  if(t.dataset.gmDefault){if(e.type==='change'&&gmPrefs[t.dataset.gmDefault]?.includes(t.value)){try{localStorage.setItem('vi.gm.default.'+t.dataset.gmDefault,t.value)}catch{ui.msg={bad:1,t:'Could not save Game Master preferences.'};render()}}return}
  if(t.hasAttribute('data-gm-routing')){if(e.type==='change'&&['cloud','local','local-only'].includes(t.value)){try{localStorage.setItem('vi.gm.autoOrder',t.value);ui.modelProvider=null}catch{ui.msg={bad:1,t:'Could not save routing preference.'};render()}}return}
  if(t.hasAttribute('data-setting-cover')){if(e.type==='change')return readCover(ui.view==='stock'?ui.draft:ui.template,t.files[0]);return}
  if(t.dataset.mapUpload!==undefined){if(e.type==='change')return attachAtlas(ui.view==='stock'?ui.draft:ui.template,t.files[0]);return}
  if(['stock','runEdit','instant'].includes(ui.view)&&t.dataset.draftKey){ui.draft[t.dataset.draftKey]=t.value;return}
  if(ui.view==='setting'){
   const k=t.dataset.template;
   if(k&&Object.hasOwn(ui.template,k)){ui.template[k]=t.value;if(k==='system'&&e.type==='change')render()}
   if(t.dataset.job!==undefined)ui.template.roles[Number(t.dataset.job)][t.dataset.field]=t.value;
   return
  }
  const c=cur();
  if(c?.intent && t.hasAttribute('data-target')) c.intent.target=Number(t.value);
  if(t.hasAttribute('data-gm-profile')){
    if(e.type==='change'){
      try{localStorage.setItem('vi.gm.profile',t.value)}catch{gmLog('Could not save generation profile.');render()}
    }
    return
  }
  if(t.dataset.contextOn||t.dataset.contextText){contextInput(t);return}
  if(t.hasAttribute('data-contexts-period')){if(e.type==='change')return openContexts(t.value);return}
  if(t.dataset.exam&&ui.exam){
    if(e.type!=='change')return;
    ui.exam[t.dataset.exam]=t.type==='checkbox'?t.checked:t.value;
    if(t.dataset.exam==='provider')return examModels(ui.exam);
    return;
  }
  if(c && t.hasAttribute('data-provider')){
    if(e.type!=='change' || ui.playing) return;
    if(!cloudConsent(t.value,'this campaign’s context, including recent notes and safety preferences,')){
      t.value=gmProvider();
      return;
    }
    if(c.model) c[gmProvider()+'Model']=c.model;
    c.provider=t.value;
    c.model=c[c.provider+'Model'] || '';
    save();
    return loadGMModels();
  }
  if(t.hasAttribute('data-edit-photo') && t.files?.[0] && e.type==='change') return readPortrait(t.files[0],ui.draft);
  if(t.hasAttribute('data-photo') && t.files?.[0] && e.type==='change') return readPortrait(t.files[0]);
  if(t.dataset.identity){
    if(e.type!=='change')return;
    const key=t.dataset.identity;
    if(ui.hero.system==='dd5'&&['plusTwo','plusOne'].includes(key)&&systems.dd5.names.includes(t.value))ui.hero[key]=t.value;
    if(key==='species' && origins(ui.hero).includes(t.value))ui.hero.species=t.value;
    if(key==='species'&&ui.hero.system==='ad2'&&!classesFor(ui.hero).some(v=>v.id===ui.hero.arch))ui.hero.arch=classesFor(ui.hero)[0].id;
    if(key==='gender' && genders.includes(t.value))ui.hero.gender=t.value;
    render();
    root?.querySelector('[data-identity="'+key+'"]')?.focus({preventScroll:true});
    return;
  }
  if(t.hasAttribute('data-bio')) ui.hero.bio=t.value;
  if(t.dataset.custom==='name')ui.hero.customName=t.value;
  if(t.dataset.custom==='description')ui.hero.customDescription=t.value;
  if(t.dataset.brief==='period'){
    if(e.type!=='change' || !availablePeriods(ui.hero).some(p=>p.name===t.value))return;
    const f=ui.hero;
    (f.byEra??={})[f.era[0]]=f.answers.period=t.value;
    if(!classesFor(f).some(x=>x.id===f.arch))f.arch=periodFor(f)?.classes?'smuggler':periodFor(f)===periods[0]?'mandalorian':'sith';
    fitSpecies(f);
    render();
    root?.querySelector('[data-brief="period"]')?.focus({preventScroll:true});
    return;
  }
  if(t.dataset.brief){
    ui.hero.answers[t.dataset.brief]=t.value;
    if(t.dataset.brief==='role' && e.type==='change'){render();return}
  }
  if(c && t.dataset.hostTool){c.hostDraft??={};c.hostDraft[t.dataset.hostTool]=t.value;save('draft');return}
  if(c && t.dataset.manualField){
    const p=c.hostManual?.[Number(t.dataset.manualIndex)];if(p){p[t.dataset.manualField]=t.value;save()}return;
  }
  if(t.dataset.hostRoll && e.type==='change'){
    if(t.dataset.hostRoll==='player'){ui.hostRollPlayer=Number(t.value);ui.hostRollSkill='';render()}
    if(t.dataset.hostRoll==='skill')ui.hostRollSkill=t.value;
    if(t.dataset.hostRoll==='dc')ui.hostRollDc=t.value;
    return;
  }
  if(c && t.dataset.hostState && e.type==='change' && ['location','objective'].includes(t.dataset.hostState)){
    c.worldState={...gameState(c),[t.dataset.hostState]:t.value.trim()};save('World updated');return;
  }
  if(c && t.dataset.hostField){
    c.hostDraft??={};c.hostDraft[t.dataset.hostField]=t.value;save('draft');return;
  }
  if(c?.hostPlayers && t.hasAttribute('data-host-target')){
    if(e.type==='change'){ui.hostEffectTarget=Number(t.value);render()}return;
  }
  if(c?.hostPlayers && t.dataset.hostHp!==undefined && e.type==='change'){
    const i=Number(t.dataset.hostHp), sh=i===0?c.sheet:c.hostPlayers[i]?.sheet;
    if(sh){sh.hp=Math.max(0,Math.min(sh.hpMax,Number(t.value)||0));save('Player HP adjusted');render()}return;
  }
  if(t.hasAttribute('data-hero')) ui.hero.name=t.value;

  if(t.hasAttribute('data-gm-sheet')){
    if(e.type==='change' && t.files?.[0]) importCharacter(t.files[0]);
  }else if(t.dataset.quick){quick[t.dataset.quick]=t.value;if(t.dataset.quick==='world' && e.type==='change'){useWorld(t.value);render()}}
  else if(c && t.dataset.gmDraft) campaignDraft(c)[t.dataset.gmDraft]=t.value;
  else if(c && t.hasAttribute('data-gm-model')){c.model=t.value;save('Select model');render()}
  else if(t.dataset.f&&ui.form){ui.form[t.dataset.f]=t.value;if(t.dataset.f==='arch'&&e.type==='change'){ui.form.attrs=preset(t.value);render()}}
  else if(t.dataset.a&&ui.form){ui.form.attrs[t.dataset.a]=+t.value}
  else if(t.dataset.r){ui[t.dataset.r]=t.value;if(t.dataset.r==='roller' && e.type==='change')render()}
  else if(t.hasAttribute('data-file')&&t.files&&t.files[0]&&e.type==='change'){importData(t.files[0]);t.value=''}}
async function doRoll(c, pending){
  if(!c||ui.busy||ui.playing)return;ui.busy=true;render();
  const point=beforeAction(c,'roll');
  const dc=pending?.dc || ui.dc;
  const skill=pending?.skill || ui.skill;
  const npc=pending?pending.npc:ui.roller;
  const actor=npc || c.sheet.name;
  if(c.sheet.system&&!npc&&!canRoll(c.sheet,skill)){ui.busy=false;render();toast('Equip a cyberdeck first.');return}
  let p;
  try{p=await systemCheck(c.sheet,skill,dc,{npc,mode:ui.mode,pending:!!pending})}
  catch(e){gmLog('Dice · Check failed');ui.busy=false;ui.msg={bad:1,t:e.message||'Check the skill and difficulty for this character.'};render();return}
  let exchangeResult;
  if(pending&&c.sheet.system&&isDn(c.sheet.system)&&weapon(skill)&&!npc){
   try{exchangeResult=await prepareExchange(c,p.degree!=='fail',p.critical)}
   catch{ui.busy=false;ui.msg={bad:1,t:'Rules service unavailable. No dice were applied.'};gmLog('Rules · Exchange failed');render();return}
  }
  p.label=actor+' · '+p.label;
  root?.querySelectorAll('button,select').forEach(el=>el.disabled=true);
  try{if(window.ViDice)await window.ViDice.show(p,{anchor:pending?root?.querySelector('[data-act=story-roll]'):null})}catch(e){gmLog('Dice · Animation failed')}
  const previous=rollSnapshot(c);
  const dice=p.dice.map(d=>d.value+(d.dropped?' (dropped)':'')).join(', ');
  c.journal.unshift({t:Date.now(),kind:'roll',actor,degree:p.degree,text:p.label.slice(actor.length+3)+' · ['+dice+'] '+(p.modifier===0?'+0':fmt(p.modifier))+' = '+p.total+(p.low?' · roll under or equal to ':' vs DC ')+p.dc+' · '+DEG[p.degree]+'.'+(pending?' Stakes: '+pending.stakes:'')});
  if(p.confirmation)c.journal[0].text+=' · Confirmation d20 ['+p.confirmation+']';
  gmLog('Rules · '+profile(c.sheet).id+' · '+skill+' · '+p.degree,false);
  if(pending){
    c.pendingCheck=null;
    if(!pending.npc && ['fail','complication'].includes(p.degree)){
      c.worldState={...gameState(c),clock:Math.min(6,gameState(c).clock+1)};
    }
  }
  if(pending&&c.sheet.system){
    const sh=c.sheet,failed=p.degree==='fail';
    if(!npc){
     if(failed){
      sh.meters.pressure++;
      if(c.setup?.setting)sh.hp=Math.max(0,sh.hp-Math.max(0,Number(c.setup.setting.cost)-(['melee','ranged'].includes(skill)?coverBonus(sh):0)));
      else if(!isDn(sh.system)&&['melee','archery','firearms'].includes(skill))sh.hp=Math.max(0,sh.hp-combatLoss(sh,2));
     }else if(skill===({me:'courage',br:'empathy',nc:'stealth'})[sh.system])sh.meters.pressure=Math.max(0,sh.meters.pressure-1);
     if(!isDn(sh.system)&&['melee','archery','firearms','ranged'].includes(skill)){point.resources=resources(c);tickCover(sh)}
     if(isDn(sh.system)&&weapon(skill)){point.resources=resources(c);const entry=c.journal[0];entry.text+=' · '+applyExchange(c,exchangeResult);tickCover(sh)}
     c.journal[0].text+=' · '+systems[sh.system].pressure+' '+sh.meters.pressure+' · HP '+sh.hp;
    }
    c.resolved={action:pending.action||'Continue after the recorded check.',started:c.journal[0].t,results:c.journal.slice(0,c.journal.length-point.journalCount).reverse().map(v=>v.actor+' · '+v.text),success:!failed};
  }
  rememberAction(c,point);const saved=saveRoll(c,previous,'Dice check · '+p.degree);ui.busy=false;render();
  if(!saved)return;
  if(pending&&c.sheet.system&&cur()===c&&ui.view==='play')return playTurn(c,c.resolved.action);
}
function rewindHost(c){
 const last=c.hostTurns?.at(-1);if(!last||ui.playing||ui.busy||!gmConfirm('Undo decision','Remove the last AI decision and restore your draft?'))return;
 const previous=rollSnapshot(c);
 const text=(last.decisions||[]).map((v,i)=>(c.hostPlayers?.[i]?.name||'')+': '+v.action).join(' · ');
 const index=c.journal.findIndex(e=>e.kind==='decision'&&(last.decisionId?e.decisionId===last.decisionId:e.text===text&&Math.abs(e.t-last.t)<1000));
 c.hostTurns=c.hostTurns.slice(0,-1);if(index>=0)c.journal=c.journal.filter((_,i)=>i!==index);
 c.hostDraft={narration:last.narration,action:last.adjudication||''};(last.choices||[]).forEach((v,i)=>c.hostDraft['choice'+i]=v);
 saveRoll(c,previous,'Rewind AI decision');render();
}
function rewindScene(c){
 const last=c.scene?.at(-1);
 if(c.intent||c.resolved||ui.playing||ui.busy||!last?.previousState||!gmConfirm('Rewind','Rewind the last narrated turn? Recorded rolls and sheet edits are kept.'))return;
 const previous=rollSnapshot(c),count=c.scene.length-1;
 c.worldState={...last.previousState,clock:last.rewindMeta?.spent?6:gameState(c).clock};
 if(last.previousMemory)c.memory=last.previousMemory;else delete c.memory;
 c.scene=c.scene.slice(0,-1);trimChapters(c);
 // Retain earlier mechanical undo points; discard only points invalidated by the removed scene.
 c.undoSteps=(c.undoSteps||[]).filter(p=>p.sceneCount<count||(p.sceneCount===count&&p.kind!=='action')); 
 c.journal=c.journal.filter(e=>!(['scene','event'].includes(e.kind)&&e.t===last.t));
 c.pendingCheck=last.rewindMeta?.check||null;c.recap='';
 if(last.rewindMeta&&'enemies' in last.rewindMeta){if(last.rewindMeta.enemies)c.enemies=last.rewindMeta.enemies;else delete c.enemies}
 if(last.rewindMeta?.queue)c.directorQueue=[...new Set([...last.rewindMeta.queue,...(c.directorQueue||[])])].slice(0,12);
 if(saveRoll(c,previous,'Rewind turn'))campaignDraft(c).action=last.action;
 render();
}
function validateBackup(j){
 if(!j||j.v!==1||!Array.isArray(j.campaigns))throw Error('Invalid backup');
 const ids=new Set();
 for(const c of j.campaigns){
  if(!c||typeof c.id!=='string'||!c.id||ids.has(c.id)||!c.sheet||!c.sheet.attrs||typeof c.sheet.attrs!=='object'||!Array.isArray(c.journal)||!Array.isArray(c.sheet.inv)||!Number.isFinite(c.sheet.hp)||!Number.isFinite(c.sheet.hpMax)||c.sheet.hpMax<0||c.sheet.hp<0||c.sheet.hp>c.sheet.hpMax)throw Error('Invalid campaign');
  ids.add(c.id);
  for(const key of ['scene','hostTurns','undoSteps','maps'])if(c[key]!==undefined&&!Array.isArray(c[key]))throw Error('Invalid campaign history');
  if(c.maps?.some(m=>!m||typeof m.id!=='string'||typeof m.name!=='string'))throw Error('Invalid map reference');
 }
 if(j.settings!==undefined&&(!Array.isArray(j.settings)||j.settings.some(x=>!validSetting(x))))throw Error('Invalid settings');
 if(j.catalog!==undefined&&(!j.catalog||typeof j.catalog!=='object'||Array.isArray(j.catalog)))throw Error('Invalid catalog');
 if(j.mapFiles!==undefined&&(!Array.isArray(j.mapFiles)||j.mapFiles.length>500))throw Error('Invalid map archive');
}
function backupMapKeys(j){
 const keys=new Set();const add=k=>{if(typeof k==='string'&&k)keys.add(k)};
 for(const x of [...Object.values(j.catalog||{}),...(j.settings||[])])add(x?.atlasKey);
 for(const c of j.campaigns){for(const m of c.maps||[])add(m.id);add(c.setup?.setting?.atlasKey);add('session:'+c.id);if(mapName(c)==='Galaxy Map')add(galaxyKey(c))}
 return keys;
}
async function collectBackupMaps(data){
 const files=[];
 for(const key of backupMapKeys(data)){
  const file=await galaxyImage(key);if(!file)continue;
  const bytes=new Uint8Array(await file.arrayBuffer());let binary='';for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
  files.push({key,name:file.name,type:file.type,lastModified:file.lastModified,data:btoa(binary)});
 }
 return files;
}
function exportGame(){
 if(!S.campaigns.length||ui.uploading)return;
 const dialog=document.createElement('dialog');dialog.className='gm-dialog gm-game-export';
 dialog.innerHTML='<form method="dialog"><h3>Export game</h3><label>Campaign<select name="campaign">'+opt(S.campaigns.map(c=>[c.id,c.name]),S.current||S.campaigns[0].id)+'</select></label><label>Format<select name="format"><option value="json">JSON · Full game</option><option value="md">Markdown · Story and full game</option></select></label><div class="gm-row"><button type="button" data-cancel>Cancel</button><button type="submit" class="gm-btn primary">Export</button></div></form>';
 document.body.append(dialog);
 dialog.querySelector('[data-cancel]').onclick=()=>dialog.close();
 dialog.onclose=()=>dialog.remove();
 dialog.querySelector('form').onsubmit=async e=>{
  e.preventDefault();const f=new FormData(e.target),c=S.campaigns.find(x=>x.id===f.get('campaign'));
  if(!c)return;
  const format=f.get('format');dialog.close();
  if(format==='md')return exportEpisode(c);
  ui.uploading=true;
  try{
   const data={v:1,campaigns:[cloneData(c)],settings:c.setup?.setting?[cloneData(c.setup.setting)]:[]};
   data.mapFiles=await collectBackupMaps(data);
   const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
   const link=document.createElement('a');link.href=url;link.download=(c.name.replace(/[^\p{L}\p{N}-]+/gu,'-')||'game')+'.json';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);
   gmLog('Export game · Full campaign · OK',false);
  }catch{gmLog('Export game · Failed');ui.msg={bad:1,t:'Could not export the complete game.'}}
  finally{ui.uploading=false;render()}
 };
 dialog.showModal();
}
async function exportData(){
 if(ui.uploading||ui.playing||ui.busy)return;ui.uploading=true;
 try{
  const data=cloneData(S);data.mapFiles=await collectBackupMaps(data);
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,1)],{type:'application/json'}));
  a.download='vi-studio-gm-backup-'+new Date().toISOString().slice(0,10)+'.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),1500);gmLog('Export · Backup with '+data.mapFiles.length+' maps · OK',false);
 }catch(e){gmLog('Export · Failed');ui.msg={bad:1,t:'Could not export complete backup: '+e.message}}
 finally{ui.uploading=false;render()}
}
async function restoreBackupMaps(j){
 const keys=backupMapKeys(j),seen=new Set(),files=[];
 for(const m of j.mapFiles||[]){
  if(!m||!keys.has(m.key)||seen.has(m.key)||typeof m.name!=='string'||!['image/png','image/jpeg','image/webp'].includes(m.type)||typeof m.data!=='string'||m.data.length>40000000)throw Error('Invalid map data');
  seen.add(m.key);const bytes=Uint8Array.from(atob(m.data),c=>c.charCodeAt(0));const file=new File([bytes],m.name,{type:m.type,lastModified:m.lastModified});
  const bitmap=await createImageBitmap(file);bitmap.close();files.push([m.key,file]);
 }
 for(const [key,file] of files){const old=await galaxyImage(key);if(old){const a=new Uint8Array(await old.arrayBuffer()),b=new Uint8Array(await file.arrayBuffer());if(a.length!==b.length||a.some((v,i)=>v!==b[i]))throw Error('Map conflict: existing map preserved');}}
 const missing=[];for(const [key,file] of files)if(!await galaxyImage(key))missing.push([key,file]);
 if(missing.length)await new Promise((resolve,reject)=>{const open=indexedDB.open('vi-galaxy-maps',1);open.onupgradeneeded=()=>open.result.createObjectStore('maps');open.onerror=()=>reject(open.error);open.onsuccess=()=>{const db=open.result,tx=db.transaction('maps','readwrite');tx.oncomplete=()=>{db.close();resolve()};tx.onabort=()=>{db.close();reject(tx.error)};for(const [key,file] of missing)tx.objectStore('maps').add(file,key)}});
}
function importData(file){
  if(ui.uploading||ui.playing||ui.busy)return;ui.uploading=true;
  return file.text().then(async txt=>{
    let j;
    if(/\.(md|markdown)$/i.test(file.name||'')){
      const match=txt.match(/<!-- vi-studio-gm-state-v1:([A-Za-z0-9+/=]+) -->/);
      if(match)j=decodeCampaign(match[1]);
      else{
        const title=txt.match(/^#\s+(.+)$/m)?.[1]?.trim()||file.name.replace(/\.[^.]+$/,'');
        const prose=txt.trim();if(!prose)throw Error('Empty Markdown');
        if(!gmConfirm('Import narrative','This Markdown has no campaign data. Create a new Star Wars campaign with a default character and the text as a journal note?'))return;
        const t=Date.now(),sheet=newSheet('Imported character',AR[0].id,preset(AR[0].id));
        j={v:1,campaigns:[{id:uid(),name:title.slice(0,100),created:t,sheet,setup:{world:'starwars'},provider:'ollama',scene:[],journal:[{t,kind:'note',text:prose}],worldState:{location:'',objective:'',npcs:[],factions:[],keys:[],clock:0}}]};
      }
    }else j=JSON.parse(txt);
    validateBackup(j);
    await restoreBackupMaps(j);
    const previous=cloneData(S);
    const duplicates=j.campaigns.filter(c=>S.campaigns.some(x=>x.id===c.id));
    if(duplicates.length && gmConfirm('Import duplicate','Create separate copies of the matching campaigns? Existing campaigns will be kept.')){
      const ids=new Set([...S.campaigns,...j.campaigns].map(c=>c.id));
      for(const c of duplicates){let id;do{id=uid()}while(ids.has(id));ids.add(id);c.id=id;c.name=(c.name||'Campaign')+' (imported)';}
    }
    let n=0;
    if(!S.cardOrder&&Array.isArray(j.cardOrder))S.cardOrder=j.cardOrder.filter(k=>typeof k==='string');
    for(const [key] of gmCards){
     const x=j.catalog?.[key];
     if(!S.catalog?.[key]&&x&&typeof x==='object'&&['name','description','rules','opening','tone','duration','lines','veils','cover'].every(k=>x[k]===undefined||typeof x[k]==='string')){
      (S.catalog??={})[key]=x;n++;
     }
    }
    for(const x of Array.isArray(j.settings)?j.settings:[]){
      if(validSetting(x)&&/^set_[a-z0-9]+$/.test(x.id)&&!settingsList().some(y=>y.id===x.id)){(S.settings??=[]).push(x);n++}
    }
    j.campaigns.forEach(c=>{if(c&&typeof c.id==='string'&&c.sheet&&c.sheet.attrs&&Array.isArray(c.journal)&&!S.campaigns.some(x=>x.id===c.id)){S.campaigns.push(c);n++}});
    if(!save('Backup import')){Object.assign(S,previous);for(const k of Object.keys(S))if(!Object.hasOwn(previous,k))delete S[k];render();return}gmLog('Import · '+n+' items · OK',false);ui.msg={t:n?'Imported '+n+' item'+(n>1?'s':'')+'.':'Nothing new to import. Matching campaigns may already exist in My campaigns.'};render()
  }).catch(error=>{gmLog('Import · Failed · '+(error instanceof SyntaxError?'Invalid JSON or Markdown':'Invalid campaign data'));ui.msg={bad:1,t:'Could not import this campaign. Check the file format and campaign data.'};render()}).finally(()=>{ui.uploading=false;render()})}

/* mount: replaces the placeholder whenever the Game Master page is shown */
const route=()=>{const n=document.querySelector('#primary-nav .nav-item.active');return n&&n.dataset.route};
function sync(){
  const v=document.getElementById('view');if(route()!=='game-master'){stopGMSpeech();return}store.connect(S,()=>{if(root?.isConnected)render()});if(!v||v.querySelector('#gm-root'))return;
  root=document.createElement('div');root.id='gm-root';root.className='gm-root';
  root.addEventListener('submit',event=>{
    if(!event.target.matches('[data-gm-express]')) return;
    event.preventDefault();
    const profile=Object.fromEntries(new FormData(event.target));
    for(const key of Object.keys(profile)) profile[key]=profile[key].trim();
    if(Object.values(profile).some(value=>!value)) return;
    const [,archId]=premades[quick.world];
    launchCampaign({...quick,profile},newSheet(profile.concept,archId,preset(archId)));
    if(ui.models===undefined || ui.modelProvider!==gmProvider()) loadGMModels();
    else render();
  });
  root.addEventListener('keydown',event=>{
    if(event.key==='Enter'&&!event.defaultPrevented&&!event.isComposing&&event.keyCode!==229&&
       !event.shiftKey&&!event.ctrlKey&&!event.metaKey&&!event.altKey){
      const field=event.target;
      const key=field.dataset?.gmDraft;
      if(field.matches('textarea[data-gm-draft="note"],textarea[data-gm-draft="director"]')){
        event.preventDefault();event.stopPropagation();
        if(event.repeat||ui.playing||ui.busy)return;
        const button=root.querySelector('button[data-act="'+(key==='note'?'note':'direct')+'"]');
        if(button&&!button.disabled)button.click();
        return;
      }
    }
    if(event.key!=='Enter'||event.defaultPrevented||event.isComposing||event.keyCode===229||
       event.shiftKey||event.ctrlKey||event.metaKey||event.altKey||
       !event.target.matches('textarea[data-gm-draft="action"]'))return;
    event.preventDefault();
    event.stopPropagation();
    if(event.repeat||ui.playing||ui.busy)return;
    const play=root.querySelector('button[data-act="play"]');
    if(play&&!play.disabled)play.click();
  });
  root.addEventListener('click',onClick);root.addEventListener('input',onInput);root.addEventListener('change',onInput);
  const soon=document.querySelector('[data-route="game-master"] .nav-soon');if(soon)soon.remove();
  bindCardDrag(root);bindWidths(root);
  v.replaceChildren(root);
  render();
  // A dropped model list (the choice of shown models changed) is loaded again.
  if(ui.view==='play' && ui.models===undefined && cur()) loadGMModels();
  const host=root;
  let warned=false;
  function warn(detail){
    if(!host.isConnected || warned)return;
    warned=true;
    const alert=document.createElement('p');
    alert.className='gm-err';
    alert.setAttribute('role','alert');
    alert.textContent='GM 15.1.2 · '+detail+' Fully stop Vi Studio, then relaunch it.';
    host.prepend(alert);
    gmLog(detail);
  }
  if(getComputedStyle(host).getPropertyValue('--gm-build').trim()!=='14')warn('Different stylesheet loaded.');
  api('/api/build').then(info=>{
    if(info.game_master!=='GM15.4')warn('Previous server still running.');
    else if(host.isConnected && !warned)gmLog('GM 15.4 · Interface and server ready',false);
  }).catch(()=>warn('Server version unavailable.'));
}
let tm=0;const later=()=>{clearTimeout(tm);tm=setTimeout(sync,40)};
function start(){
  const v=document.getElementById('view'),n=document.getElementById('primary-nav');if(!v||!n)return false;
  new MutationObserver(later).observe(v,{childList:true});
  new MutationObserver(later).observe(n,{attributes:true,attributeFilter:['class','aria-current'],subtree:true});later();return true}
if(!start())document.addEventListener('DOMContentLoaded',start);
})();
