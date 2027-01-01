// The games page of Vi Studio, ported from the separate "Mes Jeux" app.
// It talks to /api/games only; text from the spreadsheet always goes through esc().
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const calm = matchMedia("(prefers-reduced-motion:reduce)");

/* ---------- data ---------- */
const FIELDS = ["title","progression","year","note","completion","difficulty","genre","lore","studio","platform","story","gameplay","ambiance"];
/* The categories the user chose: FAMS lists their identifiers, in order. */
let CATS = [], FAMS = [], FAM = {}, HOME = new Map();
const homes = cats => new Map(cats.flatMap(c => c.genres.map(x => [fold(x), c.id])));
// A priority category wins, the highest first; otherwise the first genre of the game counts.
const sortInto = (cats, home, genre) => { const ids = split(genre).map(x => home.get(fold(x))).filter(Boolean);
  return (cats.find(c => c.first && ids.includes(c.id)) || {}).id || ids[0] || cats.find(c => c.rest).id; };
function setCats(cats){
  CATS = cats; FAMS = cats.map(c => c.id); HOME = homes(cats); FAM = Object.fromEntries(cats.map(c => [c.id, [c.name]]));
  cats.forEach(c => document.documentElement.style.setProperty("--k-" + c.id, c.color)); F.fams = F.fams.filter(k => FAM[k]);
}
const LEVELS = ["NO","MEH","UP AND DOWNS","IT'S ALRIGHT","QUITE COOL","QUITE GOOD","GREAT","REALLY GREAT"];
const LCOL = {"NO":"#ff7575","MEH":"#ffab5c","UP AND DOWNS":"#ffe98a","IT'S ALRIGHT":"#d3eeb8","QUITE COOL":"#a9dfa0","QUITE GOOD":"#a9dfa0","GREAT":"#6fd486","REALLY GREAT":"#22c065","NO STORY":"#f2f0ea"};
const nice = s => s ? s[0] + s.slice(1).toLowerCase() : "";
const split = s => [...new Set(s.split(",").map(x => x.trim()).filter(Boolean))];
const isYear = s => /^\d{4}$/.test(s);
const num = n => (+n).toLocaleString("en-GB", {maximumFractionDigits:2});
const plural = (n, w = "game") => `${n} ${w}${n === 1 ? "" : "s"}`;
const fold = s => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const status = g => isYear(g.completion) ? "done" : (g.completion === "NO STORY" || g.progression === "NO STORY") ? "free" : "todo";
const STATUS = {"":"All", done:"Finished", todo:"To play", free:"No story", next:"Next games"};
const family = g => sortInto(CATS, HOME, g.genre);
const cv = g => `--c:var(--k-${family(g)})`;
const hash = s => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
const hasNote = g => g.note !== "" && !isNaN(+g.note);
// How a game is recognised outside the spreadsheet, where rows move. Same rule as the server.
const keyOf = g => `${g.title.trim()}|${g.year.trim()}`;
// Says what happened to the window around this page, which is Vi Studio on the same origin.
const tell = type => window.parent.postMessage({type}, location.origin);

let games = [], version = "", shown = [], queue = [], ready = false;
const NOFILT = () => ({q:"", status:"", platform:"", fams:[], studio:"", note:"", level:null});
let F = NOFILT(), sort = ["title", 1], axis = "completion";
let pref = {mode:"covers", group:"genre"};
try { pref = {...pref, ...JSON.parse(localStorage.getItem("vi.games.pref") || "{}")}; } catch {}
const keep = () => { try { localStorage.setItem("vi.games.pref", JSON.stringify(pref)); } catch {} };

/* ---------- drawn boxes: one pattern per category, varied by the title ---------- */
const ART = ["horreur","rpg","strategie","recit","monde","arcade","aventure","tir"];
function art(g){
  let s = hash(g.title || "?"); const r = (a, b) => { s = Math.imul(s ^ s >>> 15, 2246822519) + 1 >>> 0; return a + s / 4294967296 * (b - a); };
  const D = "#0e0e10", L = "#f2f0ea", id = family(g), k = ART.includes(id) ? id : ART[hash(id) % ART.length]; let o = "";
  if (k === "horreur") { const n = 4 + Math.floor(r(0,4)), w = 150/n; for (let i = 0; i < n; i++) o += `<path fill="${D}" d="M${i*w} 80h${w}L${(i+.5)*w} ${r(115,150)}zM${i*w} 200h${w}L${(i+.5)*w} ${r(150,175)}z"/>`; }
  else if (k === "rpg") { const x = r(55,95), y = r(125,145); for (let i = 5; i > 0; i--) o += `<path fill="${i%2?D:L}" fill-opacity="${i%2?.9:.85}" d="M${x} ${y-i*15}l${i*13} ${i*15}l${-i*13} ${i*15}l${-i*13} ${-i*15}z"/>`; }
  else if (k === "strategie") { for (let y = 0; y < 6; y++) for (let x = 0; x < 6; x++) { const v = r(0,1), X = x*28+(y%2)*14, Y = 84+y*24; if (v > .45) o += `<path fill="${v>.85?L:D}" fill-opacity="${v>.85?1:v}" d="M${X} ${Y-15}l13 7.500v15l-13 7.500l-13-7.500v-15z"/>`; } }
  else if (k === "recit") { const x = r(20,60); o = `<path fill="${L}" d="M${x} 90h62v75h-62z"/><path fill="${D}" d="M0 165h150v35H0z"/><path fill="${L}" fill-opacity=".35" d="M${x} 165h62l${r(10,40)} 35h-${r(90,110)}z"/><path fill="${D}" d="M${x+r(12,40)} 115a8 8 0 1 1 .1 0l9 50h-18z"/>`; }
  else if (k === "monde") { const x = r(35,115), a = r(120,150), b = r(120,150); o = `<circle cx="${x}" cy="${r(100,118)}" r="${r(16,26)}" fill="${L}"/><path fill="${D}" fill-opacity=".45" d="M0 ${a}L45 ${b-22}L95 ${a+8}L150 ${b-14}V200H0z"/><path fill="${D}" d="M0 ${b+28}L60 ${a+12}L110 ${b+34}L150 ${a+20}V200H0z"/>`; }
  else if (k === "arcade") { for (let y = 0; y < 6; y++) for (let x = 0; x < 4; x++) if (r(0,1) > .45) { const c = r(0,1) > .7 ? L : D; o += `<path fill="${c}" d="M${11+x*16} ${88+y*16}h16v16h-16zM${123-x*16} ${88+y*16}h16v16h-16z"/>`; } }
  else if (k === "aventure") { const n = 5; for (let i = 0; i < n; i++) o += `<path fill="${i%2?L:D}" fill-opacity="${.95-i*.08}" d="M${-20+i*r(24,34)} 200L${60+i*r(20,30)} 78h${r(10,18)}L${10+i*32} 200z"/>`; }
  else { const x = r(50,100), y = r(125,150); for (let i = 5; i > 0; i--) o += `<circle cx="${x}" cy="${y}" r="${i*13}" fill="${i%2?D:L}"/>`; o += `<path stroke="${L}" stroke-width="3" d="M${x} 70v130M0 ${y}h150"/>`; }
  return `<svg viewBox="0 0 150 200" preserveAspectRatio="none" aria-hidden="true">${o}</svg>`;
}
const box = (g, cls = "", more = "") => `<div class="box ${cls}" style="${cv(g)}">${g.cover ? `<img src="/api/games/cover/${esc(g.cover)}" alt="" loading="lazy" decoding="async">` : `${art(g)}<div class="bt"><b>${esc(g.title || "New game")}</b><span>${esc([g.studio, g.year].filter(Boolean).join(", "))}</span></div>`}${more}${hasNote(g) ? `<div class="bn">${num(g.note)}</div>` : ""}</div>`;
const card = g => `<button class="card" style="${cv(g)}" data-row="${g.row}" data-notip tabindex="-1" aria-label="${esc(g.title)}">${box(g, "", status(g) === "todo" ? '<div class="st">To play</div>' : "")}<div class="cap"><span>${esc(g.title)}</span></div></button>`;

/* ---------- collection ---------- */
const GROUPS = {
  genre:["by category", g => FAMS.indexOf(family(g)), k => FAM[FAMS[k]][0]],
  note:["by rating", g => hasNote(g) ? -g.note : 99, k => k == 99 ? "No rating" : num(-k)],
  completion:["by year finished", g => isYear(g.completion) ? -g.completion : 1, k => k == 1 ? "Not finished" : -k],
  year:["by release year", g => isYear(g.year) ? -g.year : 1, k => k == 1 ? "No date" : -k],
  studio:["by studio", g => g.studio || "No studio", k => k],
  title:["A to Z", g => { const c = fold(g.title)[0].toUpperCase(); return /[A-Z]/.test(c) ? c : "0-9"; }, k => k]};
const cmp = (a, b) => typeof a === "number" && typeof b === "number" ? a - b : String(a).localeCompare(String(b), "en", {numeric:true});

function filtered(){
  const q = fold(F.q.trim());
  return games.filter(g => (!q || fold([g.title,g.studio,g.genre,g.platform,g.year,g.lore].join(" ")).includes(q))
    && (!F.status || (F.status === "next" ? queue.includes(g.row) : status(g) === F.status)) && (!F.platform || split(g.platform).includes(F.platform))
    && (!F.studio || g.studio === F.studio) && (!F.note || g.note === F.note)
    && (!F.level || g[F.level[0]] === F.level[1]) && (!F.fams.length || F.fams.includes(family(g))));
}
const spine = g => { const s = status(g), h = hash(g.title) % 4 * 6;
  return `<button class="spine ${g.title.length > 25 ? "big" : ""} ${s === "todo" ? "todo" : ""}" style="${cv(g)};--h:${h}px" data-row="${g.row}" tabindex="-1" aria-label="${esc(g.title)}"><span class="t">${esc(g.title)}</span>${hasNote(g) ? `<span class="n">${num(g.note)}</span>` : ""}</button>`; };
const HEAD = [["title","Title"],["note","Rating"],["completion","Finished in"],["year","Released"],["genre","Genre"],["studio","Studio"],["platform","Platform"]];

function collection(){
  const list = filtered(), active = F.q || F.status || F.platform || F.fams.length || F.studio || F.note || F.level;
  $("#status").innerHTML = Object.entries(STATUS).map(([k, t]) => `<button data-status="${k}" aria-pressed="${F.status === k}">${t}</button>`).join("");
  $$("#mode button").forEach(b => b.setAttribute("aria-pressed", b.dataset.mode === pref.mode));
  // The next games have their own order: no grouping and no other view.
  const next = F.status === "next";
  $("#mode").hidden = next;
  $("#group").hidden = next || pref.mode === "list";
  const fams = F.fams; F.fams = []; const base = filtered(); F.fams = fams;
  const extra = [["studio", F.studio], ["note", F.note && "Rating " + num(F.note)], ["level", F.level && `${{story:"Story",gameplay:"Gameplay",ambiance:"Atmosphere"}[F.level[0]]}: ${nice(F.level[1])}`]];
  $("#chips").innerHTML = FAMS.map(k => `<button class="chip" style="--c:var(--k-${k})" data-fam="${k}" aria-pressed="${fams.includes(k)}">${esc(FAM[k][0])} ${base.filter(g => family(g) === k).length}</button>`).join("")
    + `<button class="link" id="editcats">Edit categories</button>`
    + extra.filter(e => e[1]).map(([k, t]) => `<button class="chip extra" data-drop="${k}" aria-label="Remove the filter ${esc(t)}">${esc(t)} ✕</button>`).join("");
  $("#count").textContent = active ? `${plural(list.length)} of ${games.length}` : plural(list.length) + (pref.mode === "shelf" ? ", pale spine: to play" : "");
  $("#reset").hidden = !active;
  if (next) $("#count").textContent = `${plural(list.length)}, in the order you will play them`;
  if (next && !queue.length) { shown = []; $("#out").innerHTML = '<div class="none"><h2>No game is next yet</h2><p class="mute">Open a game still to play and choose Play next.</p></div>'; return; }
  if (!list.length) { shown = []; $("#out").innerHTML = `<div class="none"><h2>No game here</h2><p class="mute">No game matches these filters.</p><button class="btn" data-clear>Show all</button></div>`; return; }
  if (next) {
    shown = list.sort((a, b) => queue.indexOf(a.row) - queue.indexOf(b.row));
    // Each arrow holds the place its game would take: the one of its neighbour on screen.
    const arrow = (g, other, label, mark) => `<button class="btn" data-move="${g.row}|${other ? queue.indexOf(other.row) : ""}" aria-label="Move ${esc(g.title)} ${label}"${other ? "" : " disabled"}>${mark}</button>`;
    $("#out").innerHTML = `<div data-rove><div class="covers queue">${shown.map((g, i) => `<div class="turn" draggable="true" data-turn="${queue.indexOf(g.row) + 1}">${card(g)}<div class="moves">${arrow(g, shown[i-1], "earlier", "←")}${arrow(g, shown[i+1], "later", "→")}</div></div>`).join("")}</div></div>`;
    rove($("#out")); return;
  }
  if (pref.mode === "list") {
    const [k, d] = sort;
    shown = list.sort((a, b) => (!a[k] - !b[k]) || d * cmp(a[k], b[k]) || cmp(a.title, b.title));
    $("#out").innerHTML = `<table class="tbl"><thead><tr>${HEAD.map(([f, t]) => `<th aria-sort="${f === k ? (d > 0 ? "ascending" : "descending") : "none"}"><button data-sort="${f}">${t}${f === k ? (d > 0 ? " ↑" : " ↓") : ""}</button></th>`).join("")}</tr></thead><tbody>${shown.map(g => `<tr data-row="${g.row}" data-notip>${HEAD.map(([f]) => f === "title" ? `<td><button class="open ${status(g) === "todo" ? "todo" : ""}" style="${cv(g)}">${esc(g.title)}</button></td>` : `<td>${f === "note" && hasNote(g) ? num(g.note) : g[f] ? esc(g[f]) : '<span class="mute">–</span>'}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
    return;
  }
  const [, key, label] = GROUPS[pref.group], map = new Map();
  list.sort((a, b) => cmp(a.title, b.title)).forEach(g => { const k = key(g); map.has(k) ? map.get(k).push(g) : map.set(k, [g]); });
  const groups = [...map].sort((a, b) => cmp(a[0], b[0]));
  shown = groups.flatMap(x => x[1]);
  if (pref.mode === "covers") $("#out").innerHTML = `<div data-rove>${groups.map(([k, l]) => `<div class="gh"><h2>${esc(label(k))}</h2><span class="mute">${plural(l.length)}</span></div><div class="covers">${l.map(card).join("")}</div>`).join("")}</div>`;
  else $("#out").innerHTML = `<div class="shelf" data-rove>${groups.map(([k, l]) => `<div class="end cond" role="heading" aria-level="2"><b>${esc(label(k))}</b><span>${plural(l.length)}</span></div>${l.map(spine).join("")}`).join("")}</div>`;
  rove($("#out"));
}

/* ---------- timeline and stats ---------- */
function columns(list, key, cats, label, bh){
  return `<div class="colsbox"><div class="cols" data-rove style="--bh:${bh}px">${cats.map(c => { const l = list.filter(g => key(g) === c).sort((a, b) => FAMS.indexOf(family(b)) - FAMS.indexOf(family(a)));
    return `<div class="col">${l.length ? `<div class="top">${l.length}</div>` : ""}${l.map(g => `<button class="block ${status(g) === "todo" ? "todo" : ""}" style="${cv(g)}" data-row="${g.row}" tabindex="-1" aria-label="${esc(g.title)}"></button>`).join("")}<div class="lab">${label(c)}</div></div>`; }).join("")}</div></div>`;
}
const legend = () => `<div class="key">${FAMS.map(k => `<span><i style="--c:var(--k-${k})"></i>${esc(FAM[k][0])}</span>`).join("")}</div>`;
function timeline(){
  const list = games.filter(g => isYear(g[axis])), ys = list.map(g => +g[axis]), cats = [];
  for (let y = Math.min(...ys); y <= Math.max(...ys); y++) cats.push(String(y));
  const best = cats.map(c => [c, list.filter(g => g[axis] === c).length]).sort((a, b) => b[1] - a[1])[0];
  $("#fh").textContent = !best ? "No dated game yet" : axis === "completion" ? `${best[0]}, your biggest year: ${plural(best[1])} finished` : `${best[0]}, the most common release year: ${plural(best[1])}`;
  $$("#axis button").forEach(b => b.setAttribute("aria-pressed", b.dataset.axis === axis));
  $("#fc").innerHTML = best ? columns(list, g => g[axis], cats, c => `<span aria-label="${c}">’${c.slice(2)}</span>`, 15) + legend() : "";
  shown = cats.flatMap(c => list.filter(g => g[axis] === c)); rove($("#fc"));
}
function stats(){
  const n = s => games.filter(g => status(g) === s).length, done = n("done"), rated = games.filter(hasNote);
  const mean = l => l.reduce((a, g) => a + +g.note, 0) / l.length;
  const fams = FAMS.map(k => [k, games.filter(g => family(g) === k)]).filter(x => x[1].length).sort((a, b) => b[1].length - a[1].length), mx = Math.max(...fams.map(x => x[1].length));
  const avg = fams.map(([k, l]) => [k, l.filter(hasNote)]).filter(x => x[1].length > 2).map(([k, l]) => [k, mean(l), l.length]).sort((a, b) => b[1] - a[1]);
  const notes = [...new Set(rated.map(g => g.note))].sort((a, b) => a - b), cats = [];
  if (notes.length) for (let v = +notes[0]; v <= +notes.at(-1); v += .5) cats.push(String(v));
  const tally = pick => { const m = {}; games.forEach(g => pick(g).forEach(x => x && (m[x] = (m[x] || 0) + 1))); return Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, 8); };
  const barsOf = (data, attr) => data.map(([k, v]) => `<button class="line" data-${attr}="${esc(k)}"><span>${esc(k)}</span><span class="track"><i style="width:${v / data[0][1] * 100}%"></i></span><span class="v">${v}</span></button>`).join("");
  $("#v-stats").innerHTML = `<h1>${done} finished, ${n("todo")} still waiting</h1>
  <p class="lead">${rated.length ? `You have rated ${plural(rated.length)}, with an average of ${num(Math.round(mean(rated) * 10) / 10)} out of 10. ` : ""}Click a row to see those games in your collection.</p>
  <div class="report">
  <section class="w7"><h2>What you finish, by category</h2><p class="mute">Bright part: finished. Pale part: the rest.</p>${fams.map(([k, l]) => { const d = l.filter(g => status(g) === "done").length; return `<button class="line" style="--c:var(--k-${k})" data-gofam="${k}"><span>${esc(FAM[k][0])}</span><span class="track">${d ? `<i style="width:${d / mx * 100}%"></i>` : ""}${l.length - d ? `<i class="rest" style="width:${(l.length - d) / mx * 100}%"></i>` : ""}</span><span class="v">${d} / ${l.length}</span></button>`; }).join("")}</section>
  <section class="w5"><h2>The categories you rate best</h2><p class="mute">Average rating, on a scale from 5 to 9.</p>${avg.map(([k, v, c]) => `<button class="line" style="--c:var(--k-${k})" data-gofam="${k}" title="${c} rated games"><span>${esc(FAM[k][0])}</span><span class="dot"><i style="left:${Math.max(0, Math.min(1, (v - 5) / 4)) * 100}%"></i></span><span class="v">${num(v)}</span></button>`).join("")}<div class="line"><span></span><span class="scale"><span>5</span><span>6</span><span>7</span><span>8</span><span>9</span></span><span></span></div></section>
  <section class="w5"><h2>Your ratings</h2><p class="mute">One block per game, colored by category.</p>${columns(rated, g => g.note, cats, num, 6)}</section>
  <section class="w7"><h2>Your opinions</h2><p class="mute">Number of games for each opinion, from worst to best.</p>${[["story","Story"],["gameplay","Gameplay"],["ambiance","Atmosphere"]].map(([f, t]) => { const c = LEVELS.map(l => [l, games.filter(g => g[f] === l).length]).filter(x => x[1]), tot = c.reduce((a, x) => a + x[1], 0); return `<div class="line"><span>${t}</span><span class="track" style="height:34px">${c.map(([l, v]) => `<button style="flex:${v} 0 0;min-width:4px;border-radius:2px;background:${LCOL[l]};color:var(--dark);font-weight:700;font-size:13px;overflow:hidden" data-level="${f}|${esc(l)}" title="${esc(nice(l))}: ${v}" aria-label="${t}, ${esc(nice(l))}: ${v}">${v > 4 ? v : ""}</button>`).join("")}</span><span class="v">${tot}</span></div>`; }).join("")}<div class="key">${LEVELS.filter(l => l !== "QUITE COOL").map(l => `<span><i style="--c:${LCOL[l]}"></i>${esc(l === "QUITE GOOD" ? "Quite good / cool" : nice(l))}</span>`).join("")}</div></section>
  <section><h2>Your studios</h2><p class="mute">The most frequent.</p>${barsOf(tally(g => [g.studio]), "gostudio")}</section>
  <section><h2>Your platforms</h2><p class="mute">A game can count for several.</p>${barsOf(tally(g => split(g.platform)), "goplat")}</section></div>`;
  shown = rated; rove($("#v-stats"));
}

/* ---------- what to play ---------- */
let winner = null, spinning = false;
// One box of the reel and its gap; where the strip stands when a box is under the pointer.
const STEP = 198, under = i => -(i * STEP + 90);
const pool = () => games.filter(g => status(g) === "todo" && (!$("#pf").value || family(g) === $("#pf").value) && (!$("#pp").value || split(g.platform).includes($("#pp").value)));
function playView(){
  const p = pool(); shown = p; winner = null; $("#won").innerHTML = "";
  $("#ph").textContent = p.length ? `${plural(p.length)} waiting for ${p.length === 1 ? "its" : "their"} turn` : "Nothing to draw with these choices";
  $("#pull").disabled = !p.length;
  const s = $("#strip"); s.style.transform = "none"; s.getAnimations().forEach(a => a.cancel());
  const sample = [...p].sort(() => Math.random() - .5).slice(0, 7);
  s.innerHTML = sample.map(g => box(g)).join(""); s.style.transform = `translateX(${under(Math.floor(sample.length / 2))}px)`;
}
// While the reel turns, lights the box passing under the pointer and makes the pointer tick.
function follow(strip){
  let lit = null;
  const frame = () => {
    if (!spinning) return lit?.classList.remove("under");
    const x = new window.DOMMatrixReadOnly(getComputedStyle(strip).transform).m41;
    const passing = strip.children[Math.round((-x - 90) / STEP)];
    if (passing && passing !== lit) {
      lit?.classList.remove("under"); passing.classList.add("under"); lit = passing;
      $(".reel .pin").animate([{rotate:"-16deg"}, {rotate:"0deg"}], 90);
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
async function pull(){
  const p = pool(); if (!p.length || spinning) return;
  spinning = true; $("#pull").disabled = true; $("#won").innerHTML = "";
  let next; do next = p[Math.floor(Math.random() * p.length)]; while (p.length > 1 && winner && next.row === winner.row); winner = next;
  const n = 60, at = n - 4, seq = Array.from({length:n}, (_, i) => i === at ? next : p[Math.floor(Math.random() * p.length)]);
  const s = $("#strip"); s.innerHTML = seq.map(g => box(g)).join("");
  $$("img", s).forEach(i => i.loading = "eager");           // a lazy cover would arrive after it has passed
  const to = `translateX(${under(at)}px)`; s.style.transform = to;
  if (!calm.matches) {
    // A fast start, a long slowing down, then a little past the game and back onto it.
    const reel = $(".reel"), ms = 5600;
    const roll = s.animate([
      {transform:`translateX(${under(3)}px)`, easing:"cubic-bezier(.15,.55,.2,1)"},
      {transform:`translateX(${under(at) - 56}px)`, offset:.9, easing:"ease-in-out"},
      {transform:to}], {duration:ms});
    reel.classList.add("spinning"); follow(s);
    await Promise.race([new Promise(r => setTimeout(r, ms + 600)), roll.finished.catch(() => {})]);
    reel.classList.remove("spinning");
  }
  spinning = false; $("#pull").disabled = false; $("#pull").textContent = "Draw another game";
  if (!s.children[at]) return;
  s.children[at].classList.add("win");
  $("#won").innerHTML = `<h2>${esc(next.title)}</h2><p class="mute" style="margin:4px 0 14px">${esc([next.genre, next.platform, next.year].filter(Boolean).join(", "))}</p><button class="btn" data-row="${next.row}" data-notip>Open details</button>`;
}

/* ---------- game sheet ---------- */
let orig = null, d = null, asking = null, footHtml = "";
const blank = () => Object.fromEntries(FIELDS.map(f => [f, ""]));
const dirty = () => d && FIELDS.some(f => d[f] !== (orig || blank())[f]);
const inp = (f, label, more = "") => `<div class="f"><label for="i-${f}">${label}</label><input class="field" id="i-${f}" data-f="${f}" value="${esc(d[f])}" autocomplete="off" ${more}></div>`;
const tokens = f => split(d[f]).map(t => `<button type="button" data-untoken="${f}|${esc(t)}" aria-label="Remove ${esc(t)}">${esc(t)} ✕</button>`).join("") + `<input id="i-${f}" data-token="${f}" list="dl-${f}" placeholder="Add…" autocomplete="off">`;
const rate = (f, t) => `<div class="rate" data-rate="${f}">${rateIn(f, t)}</div>`;
function rateIn(f, t){
  const lv = LEVELS.filter(l => l !== "QUITE COOL" || f === "ambiance"), at = lv.indexOf(d[f]);
  return `<span>${t}</span><div class="pips" role="group" aria-label="${t}">${f === "story" ? `<button type="button" class="nos ${d[f] === "NO STORY" ? "on" : ""}" style="--p:${LCOL["NO STORY"]}" data-pip="NO STORY" aria-pressed="${d[f] === "NO STORY"}">None</button>` : ""}${lv.map((l, i) => `<button type="button" class="${i <= at ? "on" : ""}" style="--p:${LCOL[d[f]] || ""}" data-pip="${esc(l)}" title="${esc(nice(l))}" aria-label="${esc(nice(l))}" aria-pressed="${i === at}"></button>`).join("")}</div><output class="${d[f] ? "" : "mute"}">${esc(nice(d[f])) || "No opinion"}</output>`;
}
const noteOut = () => hasNote(d) ? num(d.note) : "Not rated";
const diffs = () => ["Easy","Normal","Hard","Really Hard","NO STORY"].map(x => `<button type="button" data-diff="${x}" aria-pressed="${d.difficulty === x}">${x === "NO STORY" ? "None" : x}</button>`).join("");

function drawForm(){
  $("#db").innerHTML = `<h2 id="dt" class="sr">${orig ? esc(orig.title) : "Add a game"}</h2>
  <div class="hero"><div><div id="cover">${box(d)}</div>${orig ? '<button type="button" class="link" id="chg" style="margin-top:12px;font-size:14px">Change cover</button>' : ""}</div><div class="side">
    ${inp("title", "Title")}
    <div class="f"><label for="i-note">Rating out of 10</label><div class="note"><output id="no" class="${hasNote(d) ? "" : "off"}">${noteOut()}</output><input type="range" id="i-note" min="0" max="10" step="0.5" value="${hasNote(d) ? +d.note : 0}"></div></div>
    <div class="f"><label for="i-completion">Finished in</label><input class="field" id="i-completion" data-f="completion" value="${esc(d.completion)}" placeholder="Not finished yet" autocomplete="off">
      <div class="quick"><button type="button" class="link" data-set="${new Date().getFullYear()}">This year</button><button type="button" class="link" data-set="">Not yet</button></div></div>
    ${orig && status(orig) === "todo" ? `<button type="button" class="btn" id="upnext" style="align-self:start">${upNextLabel()}</button>` : ""}
  </div></div>
  <div class="pick" id="pick" hidden></div>
  <div class="stack">
    <fieldset><legend>Your opinion</legend>${rate("story","Story")}${rate("gameplay","Gameplay")}${rate("ambiance","Atmosphere")}</fieldset>
    <div class="f"><span>Hardest difficulty</span><div class="seg" id="diff" role="group" aria-label="Hardest difficulty" style="align-self:start;max-width:100%;overflow-x:auto">${diffs()}</div></div>
    <div class="f"><label for="i-genre">Genres</label><div class="tokens" data-tokens="genre">${tokens("genre")}</div><p class="mute" id="infam" style="font-size:14px">${inFam()}</p></div>
    <div class="f"><label for="i-platform">Platforms</label><div class="tokens" data-tokens="platform">${tokens("platform")}</div></div>
    <div class="two">${inp("studio","Studio",'list="dl-studio"')}${inp("year","Release year",'inputmode="numeric"')}</div>
    ${inp("lore","Story setting",'placeholder="e.g. 1942–1945"')}
    <label class="check"><input type="checkbox" id="prog" ${d.progression === "NO STORY" ? "checked" : ""}>Game without a story to finish</label>
  </div>`;
  const i = orig ? shown.findIndex(g => g.row === orig.row) : -1;
  $("#prev").hidden = $("#next").hidden = i < 0 || shown.length < 2;
  foot();
}
function foot(err = ""){
  const t = asking === "delete" ? `<p>Delete “${esc(orig.title)}” from the spreadsheet?</p><button class="btn" data-a="stay">Keep</button><button class="btn bad" data-a="delete">Delete game</button>`
    : asking ? `<p>Your changes are not saved.</p><button class="btn" data-a="drop">Discard</button><button class="btn go" data-a="save">Save</button>`
    : orig ? (dirty() ? `<p>Unsaved changes</p><button class="btn" data-a="undo">Undo</button><button class="btn go" data-a="save">Save</button>` : `<p class="mute">Written straight to your spreadsheet</p><button class="btn" data-a="askdel">Delete…</button>`)
    : `<p class="mute">Placed in alphabetical order in the spreadsheet</p><button class="btn go" data-a="save">Add to collection</button>`;
  const html = (err ? `<p class="err" role="alert" style="flex-basis:100%">${esc(err)}</p>` : "") + t;
  // Never recreate an identical button: the click in progress would be lost.
  if (html !== footHtml || err || $("#df button:disabled")) $("#df").innerHTML = footHtml = html;
}
const inFam = () => `Category: ${esc(FAM[family(d)][0])}`;
const changed = () => { asking = null; $("#cover").innerHTML = box(d); $("#infam").innerHTML = inFam(); foot(); };
function load1(g){ orig = g; d = g ? {...g} : blank(); asking = null; drawForm(); $("#db").scrollTop = 0; }

/* The clicked spine turns into the box of the game sheet. */
function morph(el, act){
  if (!document.startViewTransition || calm.matches || document.hidden) return act();
  if (el) el.style.viewTransitionName = "box";
  const t = document.startViewTransition(() => { if (el) el.style.viewTransitionName = ""; act(); const b = $("#cover .box"); if (b && el) b.style.viewTransitionName = "box"; });
  const end = () => { const b = $("#cover .box"); if (b) b.style.viewTransitionName = ""; };
  t.ready.catch(() => {}); t.finished.then(end, end);
}
function openGame(g, el){ tip(); morph(el, () => { load1(g); $("#dlg").showModal(); if (!g) $("#i-title").focus(); else $("#close").focus({focusVisible:false}); }); }
function leave(then){ if (dirty()) { asking = then; foot(); $("#df").classList.remove("hot"); void $("#df").offsetWidth; $("#df").classList.add("hot"); } else then(); }
const shut = () => { const r = orig && orig.row; d = null; $("#dlg").close(); const e = r && $(`main section:not([hidden]) [data-row="${r}"]`); if (e) (e.matches("tr") ? $("button", e) : e).focus({preventScroll:true}); };
function step(n){ const i = shown.findIndex(g => g.row === orig.row); if (i >= 0) leave(() => load1(shown[(i + n + shown.length) % shown.length])); }

// One request to Vi Studio: {data} or {error}. Without a body it loads the games.
async function api(body){
  let r, data;
  try { r = await fetch("/api/games", body && {method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(body)}); data = await r.json(); }
  catch { return {error:"Vi Studio is not responding. Restart it, then try again: your entry is still here."}; }
  return r.ok ? {data} : {error:data.error?.message || "The request failed."};
}
function apply(data){ games = data.games; version = data.version; queue = data.queue; setCats(data.categories); lists(); render(); }
async function send(body){
  $$("#df button").forEach(b => b.disabled = true);
  const {data, error} = await api({...body, version});
  if (error) {
    if (!error.startsWith("The games file changed")) return error;
    const now = (await api()).data;
    if (now?.configured) apply(now);
    if (orig) orig = games.find(g => g.title === orig.title) || orig;
    return "The spreadsheet was changed elsewhere. I reloaded the latest version: check it, then save again.";
  }
  // Choosing a next game changes nothing in the spreadsheet: only the list of next games is redrawn.
  if (body.op !== "next") apply(data);
  else { queue = data.queue; if (F.status === "next") render(); }
  tell("games:changed");
  return "";
}
const isUpNext = g => games.some(n => queue.includes(n.row) && keyOf(n) === keyOf(g));
const upNextLabel = () => isUpNext(orig) ? "Remove from next" : "Play next";
async function playNext(button){
  const g = orig;
  button.disabled = true;
  const err = await send({op:"next", row:g.row, ...(isUpNext(g) && {remove:true})});
  if (!orig || orig.row !== g.row || !button.isConnected) return;
  button.disabled = false; button.textContent = upNextLabel(); button.focus(); foot(err);
}
const payload = g => Object.fromEntries(FIELDS.map(f => [f, g[f]]));
async function save(){
  if (!d.title.trim()) { asking = null; foot("Give the game a title."); $("#i-title").focus(); return; }
  const then = typeof asking === "function" ? asking : null, was = orig, g = payload(d); g.title = g.title.trim(); asking = null;
  const err = await send(was ? {op:"update", row:was.row, game:g} : {op:"add", game:g});
  if (err) return foot(err);
  toast(was ? `“${g.title}” saved` : `“${g.title}” added`);
  if (then) { d = null; then(); } else { const now = was ? games.find(x => x.row === was.row) : games.find(x => FIELDS.every(f => x[f] === g[f])) || games.find(x => x.title === g.title); if (was) { const y = $("#db").scrollTop; load1(now); $("#db").scrollTop = y; } else { orig = now; shut(); if (now && !now.cover) autoCover(now); } }
}
async function remove(){
  const g = payload(orig), err = await send({op:"delete", row:orig.row});
  if (err) { asking = null; return foot(err); }
  orig = null; shut();
  toast(`“${g.title}” deleted`, async () => { const e = await send({op:"add", game:g}); toast(e || `“${g.title}” put back in the collection`); });
}
let tt; function toast(text, undo){
  const t = $("#toast"); t.innerHTML = `<span>${esc(text)}</span>${undo ? '<button class="link">Undo</button>' : ""}`; t.hidden = false;
  ($("dialog[open]") || document.body).append(t);
  if (undo) $("button", t).onclick = undo; clearTimeout(tt); tt = setTimeout(() => t.hidden = true, undo ? 9000 : 3200);
}

/* ---------- choosing a cover: saved apart, the spreadsheet is not touched ---------- */
let found = [];
async function coverApi(action, body){
  const {data, error} = await api({op:"cover_" + action, ...body});
  return error ? {error} : data;
}
function setCover(row, file){ const g = games.find(g => g.row === row); if (!g) return; g.cover = file; if (orig && orig.row === row && d) { orig.cover = d.cover = file; $("#cover").innerHTML = box(d); } render(); }
function openPick(){
  const p = $("#pick"); if (!p.hidden) { p.hidden = true; return; } p.hidden = false;
  p.innerHTML = `<form><input class="field" id="cq" value="${esc(orig.title.replace(/\([^)]*\)/g, "").trim())}" aria-label="Title to search"><button class="btn">Search</button></form><div id="cf" aria-live="polite"></div><label class="link" style="cursor:pointer" tabindex="0" id="cl">Choose an image from my PC<input type="file" id="cu" class="sr" tabindex="-1" accept="image/jpeg,image/png,image/webp"></label>`;
  $("form", p).onsubmit = e => { e.preventDefault(); findCovers(); };
  $("#cl").onkeydown = e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); $("#cu").click(); } };
  $("#cu").onchange = async e => { const f = e.target.files[0], g = orig; if (!f) return; if (f.size > 8e6) return pickErr("The image is over 8 MB. Choose a smaller one.");
    const url = await new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(f); }); useCover(g, "upload", {data:url.split(",")[1]}); };
  findCovers();
}
const pickErr = t => { const c = $("#cf"); if (c) c.innerHTML = `<p class="err" role="alert" style="margin-bottom:12px">${esc(t)}</p>`; };
async function findCovers(){
  const g = orig; $("#cf").innerHTML = `<p class="mute" style="margin-bottom:12px">Searching for covers…</p>`;
  const r = await coverApi("search", {title:g.title, year:g.year, query:$("#cq").value});
  if (orig !== g || !$("#cf")) return; if (r.error) return pickErr(r.error);
  found = r.items;
  $("#cf").innerHTML = found.length ? `<div class="found">${found.map((x, i) => `<button type="button" data-found="${i}"><img src="${esc(x.url)}" alt="" referrerpolicy="no-referrer"><b>${esc(x.name)}</b><br>${esc([x.source, x.year].filter(Boolean).join(", "))}</button>`).join("")}</div>` : `<p style="margin-bottom:12px">Nothing found. Try the exact English title.</p>`;
}
async function useCover(g, action, body){
  $("#cf").innerHTML = `<p class="mute" style="margin-bottom:12px">Saving the cover…</p>`;
  const r = await coverApi(action, {title:g.title, year:g.year, ...body});
  if (r.error) return pickErr(r.error); setCover(g.row, r.cover); if (orig && orig.row === g.row && $("#pick")) $("#pick").hidden = true; tell("games:changed"); toast("Cover saved");
}
async function autoCover(g){ const r = await coverApi("auto", {title:g.title, year:g.year}), now = games.find(x => x.title === g.title && x.year === g.year); if (r.cover && now) { setCover(now.row, r.cover); tell("games:changed"); toast(`Cover found for “${g.title}”`); } }

/* ---------- categories: one draft, saved at once ---------- */
const SWATCH = ["#3f8cf3","#e5484d","#9a6bf2","#a99a14","#e263a6","#35a45c","#d98a12","#18a0ad","#f2e05a","#b8b8c0","#ff9d8a","#8ee07f","#c9a7ff","#c08a5a","#ffb3d9","#8fb3ff"];
let draft = null, before = "", openId = "", catMsg = "", catAsk = false;
const catCount = id => { const home = homes(draft); return games.filter(g => sortInto(draft, home, g.genre) === id).length; };
const lum = hex => { const c = [1,3,5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126*c[0] + .7152*c[1] + .0722*c[2]; };
// The text on a category color is dark: a color that is too deep is lightened.
function legible(hex){ let h = hex; for (let i = 1; (lum(h) + .05) / (lum("#0e0e10") + .05) < 4.5; i++) h = "#" + [1,3,5].map(p => { const v = parseInt(hex.slice(p, p + 2), 16); return Math.round(v + (255 - v) * i / 40).toString(16).padStart(2, "0"); }).join(""); return h; }
const catDirty = () => draft && JSON.stringify(draft) !== before;
function openCats(){ tip(); draft = JSON.parse(JSON.stringify(CATS)); before = JSON.stringify(draft); openId = ""; catMsg = ""; catAsk = false; drawCats(); $("#cats").showModal(); $("#cb").scrollTop = 0; $("#newcat").focus({focusVisible:false}); }
function shutCats(){ draft = null; $("#cats").close(); $("#editcats")?.focus({preventScroll:true}); }
function leaveCats(){ if (!catDirty()) return shutCats(); catAsk = true; catFoot(); const f = $("#cfoot"); f.classList.remove("hot"); void f.offsetWidth; f.classList.add("hot"); }
function catForm(c){
  const known = homes(draft), loose = [...new Map(games.flatMap(g => split(g.genre)).map(x => [fold(x), x])).values()].filter(x => !known.has(fold(x))).sort(cmp);
  return `<div class="catform">
    <div class="f"><label for="cname">Name</label><input class="field" id="cname" maxlength="40" value="${esc(c.name)}" autocomplete="off"></div>
    <div class="f"><span>Color</span><div class="sw">${SWATCH.map(x => `<button type="button" style="--c:${x}" data-color="${x}" aria-pressed="${x === c.color}" aria-label="Color ${x}"></button>`).join("")}<label>Other <input type="color" id="ccolor" value="${c.color}"></label></div></div>
    <div class="f"><label for="cgenre">Genres filed here</label><div class="tokens">${c.genres.map((x, i) => `<button type="button" data-ungenre="${i}" aria-label="Remove ${esc(x)}">${esc(x)} ✕</button>`).join("")}<input id="cgenre" list="dl-genre" maxlength="60" placeholder="Add…" autocomplete="off"></div></div>
    ${loose.length ? `<div class="free"><span class="mute">No category:</span>${loose.map(x => `<button type="button" data-togenre="${esc(x)}" aria-label="Add ${esc(x)}">+ ${esc(x)}</button>`).join("")}</div>` : ""}
    <label class="check"><input type="checkbox" id="cfirst" ${c.first ? "checked" : ""}>Priority</label>
    <p class="mute">A game with several genres goes here rather than to a category without priority.</p>
    ${c.rest ? '<p class="mute" style="font-size:14px">This category also takes the games that go nowhere else. It cannot be deleted.</p>' : '<div><button type="button" class="link" id="cdel">Delete this category</button></div>'}
  </div>`;
}
function drawCats(focus){
  $("#cb").innerHTML = `<p class="mute">Each game is filed by its genres. The order below is the order of your collection; between two priority categories, the higher one wins.</p>
  <button type="button" class="btn" id="newcat" style="margin-bottom:18px">New category</button>
  ${draft.map((c, i) => `<div class="cat" data-cat="${c.id}" style="--c:${c.color}"><div class="cathead"><button type="button" class="name" data-toggle="${c.id}" aria-expanded="${c.id === openId}"><i></i><b>${esc(c.name || "Unnamed")}</b><span>${plural(catCount(c.id))}</span></button>
  <button type="button" class="mv" data-mv="-1" aria-label="Move ${esc(c.name)} up" ${i ? "" : "disabled"}>↑</button><button type="button" class="mv" data-mv="1" aria-label="Move ${esc(c.name)} down" ${i < draft.length - 1 ? "" : "disabled"}>↓</button></div>${c.id === openId ? catForm(c) : ""}</div>`).join("")}`;
  catFoot(); if (focus) $(focus, $("#cb"))?.focus();
}
function catFoot(err = ""){
  $("#cfoot").innerHTML = (err ? `<p class="err" role="alert" style="flex-basis:100%">${esc(err)}</p>` : catMsg ? `<p role="status" style="flex-basis:100%">${esc(catMsg)}</p>` : "")
    + (catAsk ? `<p>Your changes are not saved.</p><button class="btn" data-c="drop">Discard</button><button class="btn go" data-c="save">Save</button>`
    : catDirty() ? `<p>Unsaved changes</p><button class="btn" data-c="undo">Undo</button><button class="btn go" data-c="save">Save</button>` : `<p class="mute">Your games and your spreadsheet are not changed</p>`);
}
const cur = () => draft.find(c => c.id === openId);
// A light update while typing: the row changes, the field keeps the cursor.
function catLine(){ const c = cur(), e = $(`[data-cat="${c.id}"]`); e.style.setProperty("--c", c.color); $(".name b", e).textContent = c.name || "Unnamed"; $$("[data-color]", e).forEach(b => b.setAttribute("aria-pressed", b.dataset.color === c.color)); catAsk = false; catFoot(); }
function addGenres(text, refocus = true){
  const c = cur(), moved = [];
  for (const x of split(text)) { const from = draft.find(o => o.genres.some(y => fold(y) === fold(x))); if (from === c) continue;
    if (from) { from.genres = from.genres.filter(y => fold(y) !== fold(x)); moved.push(`“${x}” moved from “${from.name}”`); } c.genres.push(x); }
  catMsg = moved.length ? moved.join(", ") + "." : ""; catAsk = false; drawCats(refocus ? "#cgenre" : "");
}
async function saveCats(){
  const bad = draft.find(c => !c.name.trim()); catAsk = false; catMsg = "";
  if (bad) { openId = bad.id; drawCats("#cname"); return catFoot("Give this category a name."); }
  $$("#cfoot button").forEach(b => b.disabled = true);
  const {data, error} = await api({op:"categories", categories:draft});
  if (error) return catFoot(error);
  apply(data); tell("games:changed"); shutCats(); toast("Categories saved");
}

/* ---------- tip and keyboard ---------- */
function tip(el, x, y){
  const t = $("#tip"), g = el && games.find(g => g.row === +el.dataset.row);
  if (!g) { t.hidden = true; return; }
  t.className = g.cover ? "pic" : "";
  t.innerHTML = `${g.cover ? `<img src="/api/games/cover/${esc(g.cover)}" alt="">` : ""}<div><b>${esc(g.title)}</b>${esc([g.studio, g.year].filter(Boolean).join(", "))}<br>${status(g) === "done" ? `Finished in ${g.completion}` : status(g) === "todo" ? "To play" : "No story"}${hasNote(g) ? `, rated ${num(g.note)}` : ""}</div>`;
  t.hidden = false; const r = el.getBoundingClientRect(), w = t.offsetWidth, h = t.offsetHeight;
  const X = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)), up = r.top - h - 12;
  t.style.transform = `translate(${X}px,${up > 60 ? up : r.bottom + 12}px)`;
}
const tipEl = e => e.target.closest?.("main [data-row]:not([data-notip])");
document.addEventListener("pointerover", e => { if (e.pointerType !== "touch") tip(tipEl(e)); });
document.addEventListener("focusin", e => { const el = tipEl(e); tip(el && el.matches(":focus-visible") ? el : null); });
addEventListener("scroll", () => tip(), {passive:true});
/* ---------- the order of the next games ---------- */
async function moveTo(row, at){
  const err = await send({op:"next", row, at});
  if (err) toast(err);
}
let dragged = null;
document.addEventListener("click", async e => {
  const b = e.target.closest("[data-move]"); if (!b) return;
  const [row, at] = b.dataset.move.split("|").map(Number), label = b.getAttribute("aria-label");
  b.disabled = true;
  await moveTo(row, at);
  // The same arrow of the same game again, or its other one once the game is at an end.
  const again = $$("#out [data-move]").filter(x => x.dataset.move.startsWith(row + "|"));
  (again.find(x => x.getAttribute("aria-label") === label && !x.disabled) || again.find(x => !x.disabled))?.focus();
});
document.addEventListener("dragstart", e => { dragged = e.target.closest?.(".turn") || null; if (dragged) e.dataTransfer.effectAllowed = "move"; });
document.addEventListener("dragend", () => dragged = null);
document.addEventListener("dragover", e => { if (dragged && e.target.closest?.(".turn")) e.preventDefault(); });
document.addEventListener("drop", e => {
  const over = e.target.closest?.(".turn"), from = dragged; dragged = null;
  if (!from || !over || over === from) return;
  e.preventDefault();
  moveTo(Number($("[data-row]", from).dataset.row), Number(over.dataset.turn) - 1);
});

function rove(root){ $$("[data-rove]", root).forEach(r => { const f = $("[data-row]", r); if (f) f.tabIndex = 0; }); }
document.addEventListener("keydown", e => {
  const typing = e.target.matches("input:not([type=checkbox]),select");
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if ($("#cats").open) return;
  if ($("#dlg").open) { if (!typing && orig && (e.key === "ArrowLeft" || e.key === "ArrowRight") && !$("#prev").hidden) step(e.key === "ArrowLeft" ? -1 : 1); return; }
  // Escape with nothing open closes the window around the page. In a filled search field it only clears it.
  if (e.key === "Escape" && !e.defaultPrevented && !(e.target.type === "search" && e.target.value)) return tell("games:close");
  const r = e.target.closest?.("[data-rove]");
  if (r && e.key.startsWith("Arrow")) {
    const all = $$("[data-row]", r), i = all.indexOf(e.target); if (i < 0) return; e.preventDefault();
    let to = all[i + (e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0)];
    if (e.key === "ArrowUp" || e.key === "ArrowDown") { const a = e.target.getBoundingClientRect(), s = e.key === "ArrowUp" ? -1 : 1, cx = a.left + a.width / 2;
      to = all.map(b => [b, b.getBoundingClientRect()]).filter(([, b]) => s * (b.bottom - a.bottom) > 4).sort((p, q) => (Math.abs(p[1].bottom - a.bottom) * 9 + Math.abs(p[1].left + p[1].width / 2 - cx)) - (Math.abs(q[1].bottom - a.bottom) * 9 + Math.abs(q[1].left + q[1].width / 2 - cx)))[0]?.[0]; }
    if (to) { e.target.tabIndex = -1; to.tabIndex = 0; to.focus({focusVisible:true}); }
  } else if (e.key === "/" && !typing) { e.preventDefault(); if (view() !== "collection") location.hash = "collection"; setTimeout(() => $("#q").focus(), 60); }
});

/* ---------- navigation ---------- */
const VIEWS = {collection, timeline, stats, play:playView};
const view = () => VIEWS[location.hash.slice(1)] ? location.hash.slice(1) : "collection";
function render(){
  if (!ready) return;
  const v = view();
  for (const k in VIEWS) $("#v-" + k).hidden = k !== v;
  $$("nav a").forEach(a => a.hash === "#" + v ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"));
  if (v === "collection") { $("#q").value = F.q; $("#platform").value = F.platform; $("#group").value = pref.group; }
  VIEWS[v]();
}
function goto(filter){ F = {...NOFILT(), ...filter}; view() === "collection" ? render() : location.hash = "collection"; }
function lists(){
  const u = f => [...new Set(games.flatMap(g => split(g[f])))].sort((a, b) => cmp(a, b)), op = (v, t = v) => `<option value="${esc(v)}">${esc(t)}</option>`;
  const plats = op("", "All platforms") + u("platform").map(x => op(x)).join(""), pf = $("#pf").value, pp = $("#pp").value;
  $("#platform").innerHTML = plats; $("#pp").innerHTML = plats; $("#pp").value = pp;
  $("#pf").innerHTML = op("", "All categories") + FAMS.map(k => op(k, FAM[k][0])).join(""); $("#pf").value = FAM[pf] ? pf : "";
  $("#group").innerHTML = Object.entries(GROUPS).map(([k, x]) => op(k, "Group " + x[0])).join("");
  for (const f of ["genre","platform"]) $("#dl-" + f).innerHTML = u(f).map(x => op(x)).join("");
  $("#dl-studio").innerHTML = [...new Set(games.map(g => g.studio).filter(Boolean))].sort(cmp).map(x => op(x)).join("");
}
// #add and #game/<key> open the game sheet over the collection; the other addresses name a screen.
const sheetAsked = () => { const h = location.hash.slice(1); return h === "add" || h.startsWith("game/"); };
function route(){
  if (!sheetAsked()) return morph(null, render);
  const asked = location.hash.slice(1);
  history.replaceState(null, "", "#collection"); render();
  if (asked === "add") return openGame(null);
  let key = ""; try { key = decodeURIComponent(asked.slice(5)); } catch {}
  const g = games.find(x => keyOf(x) === key);
  g ? openGame(g) : toast("This game is no longer in the spreadsheet.");
}
// Nothing to show yet: the reason takes the whole page.
function blocked(html){ const f = $("#fatal"); f.hidden = !html; f.innerHTML = html; $("#add").hidden = $("nav").hidden = !!html; }
async function load(){
  const {data, error} = await api();
  if (error) return blocked(`<h2>Quest Log is unavailable</h2><p>${esc(error)}</p><button class="btn" id="retry">Retry</button>`);
  if (!data.configured) return blocked('<h2>No games yet</h2><p>Choose your games file in Settings.</p><button class="btn go" id="settings">Open Settings</button>');
  blocked(""); ready = true; apply(data);
  if (sheetAsked()) route();
}
addEventListener("hashchange", () => { if (!ready) return; if ($("#dlg").open) { d = null; $("#dlg").close(); } if ($("#cats").open) shutCats(); tip(); route(); scrollTo(0, 0); });

/* ---------- events ---------- */
document.addEventListener("click", e => {
  const t = e.target.closest("button,tr[data-row]"); if (!t) return; const s = t.dataset;
  if (t.id === "editcats") openCats();
  else if (t.id === "settings") tell("games:settings");
  else if (t.id === "retry") load();
  else if (s.status !== undefined) { F.status = s.status; collection(); }
  else if (s.mode) { pref.mode = s.mode; keep(); collection(); }
  else if (s.fam) { F.fams = F.fams.includes(s.fam) ? F.fams.filter(x => x !== s.fam) : [...F.fams, s.fam]; collection(); $(`[data-fam=${s.fam}]`).focus({preventScroll:true}); }
  else if (s.drop) { F[s.drop] = NOFILT()[s.drop]; collection(); }
  else if (s.sort) { sort = [s.sort, sort[0] === s.sort ? -sort[1] : s.sort === "note" ? -1 : 1]; collection(); $(`[data-sort=${s.sort}]`).focus(); }
  else if (s.axis) { axis = s.axis; morph(null, timeline); }
  else if (s.gofam) goto({fams:[s.gofam]});
  else if (s.gostudio) goto({studio:s.gostudio});
  else if (s.goplat) goto({platform:s.goplat});
  else if (s.level) goto({level:s.level.split("|")});
  else if (s.clear !== undefined || t.id === "reset") goto({});
  else { const r = t.closest("main [data-row]"); if (r) openGame(games.find(g => g.row === +r.dataset.row), r.matches(".spine,.block") ? r : r.matches(".card") ? $(".box", r) : view() === "play" ? $(".box.win") : null); }
});
$("#q").oninput = e => { F.q = e.target.value; collection(); };
$("#platform").onchange = e => { F.platform = e.target.value; collection(); };
$("#group").onchange = e => { pref.group = e.target.value; keep(); morph(null, collection); };
$("#pf").onchange = $("#pp").onchange = () => { $("#pull").textContent = "Draw a game"; playView(); };
$("#pull").onclick = pull;
$("#add").onclick = () => openGame(null);
$("#close").onclick = () => leave(shut);
$("#prev").onclick = () => step(-1); $("#next").onclick = () => step(1);
$("#dlg").addEventListener("cancel", e => { e.preventDefault(); leave(shut); });
$("#dlg").addEventListener("pointerdown", e => { if (e.target === e.currentTarget && e.clientX < e.currentTarget.getBoundingClientRect().left) leave(shut); });
$("#dlg").addEventListener("close", () => document.body.append($("#toast")));
$("#df").onclick = e => { const a = e.target.dataset.a;
  if (a === "save") save(); else if (a === "delete") remove();
  else if (a === "askdel") { asking = "delete"; foot(); } else if (a === "stay") { asking = null; foot(); }
  else if (a === "undo") load1(orig); else if (a === "drop") { const f = asking; d = null; f(); } };
function addToken(i, focus = true){ const f = i.dataset.token, v = i.value.trim(); if (!v) return; d[f] = [...new Set([...split(d[f]), ...split(v)])].join(", "); retoken(f, focus); }
function retoken(f, focus = true){ $(`[data-tokens=${f}]`).innerHTML = tokens(f); if (focus) $("#i-" + f).focus(); changed(); }
$("#db").addEventListener("input", e => { const i = e.target;
  if (i.dataset.f) { d[i.dataset.f] = i.value; changed(); }
  else if (i.id === "i-note") { d.note = +i.value ? String(+i.value) : ""; $("#no").textContent = noteOut(); $("#no").className = hasNote(d) ? "" : "off"; changed(); }
  else if (i.id === "prog") { d.progression = i.checked ? "NO STORY" : ""; changed(); }
  else if (i.dataset.token && (i.value.includes(",") || e.inputType === "insertReplacementText" || e.inputType === undefined)) addToken(i); });
$("#db").addEventListener("change", e => { if (e.target.dataset.token && e.target.isConnected) addToken(e.target, false); });
$("#db").addEventListener("keydown", e => { const f = e.target.dataset.token;
  if (e.key === "Enter" && f && e.target.value.trim()) { e.preventDefault(); addToken(e.target); }
  else if (e.key === "Enter" && e.target.matches(".stack input,.side input") && dirty()) save();
  else if (e.key === "Backspace" && f && !e.target.value && split(d[f]).length) { d[f] = split(d[f]).slice(0, -1).join(", "); retoken(f); } });
$("#db").addEventListener("click", e => { const t = e.target.closest("button"); if (!t) return; const s = t.dataset;
  if (t.id === "chg") openPick();
  else if (t.id === "upnext") playNext(t);
  else if (s.found) useCover(orig, "set", {item:found[+s.found]});
  else if (s.set !== undefined) { d.completion = $("#i-completion").value = s.set; changed(); }
  else if (s.untoken) { const [f, v] = s.untoken.split("|"); d[f] = split(d[f]).filter(x => x !== v).join(", "); retoken(f); }
  else if (s.diff) { d.difficulty = d.difficulty === s.diff ? "" : s.diff; $("#diff").innerHTML = diffs(); $(`[data-diff="${s.diff}"]`).focus(); changed(); }
  else if (s.pip) { const r = t.closest("[data-rate]"), f = r.dataset.rate; d[f] = d[f] === s.pip ? "" : s.pip; r.innerHTML = rateIn(f, r.firstElementChild.textContent); $$("[data-pip]", r).find(b => b.dataset.pip === s.pip).focus(); changed(); } });
$("#cclose").onclick = leaveCats;
$("#cats").addEventListener("cancel", e => { e.preventDefault(); leaveCats(); });
$("#cats").addEventListener("pointerdown", e => { if (e.target === e.currentTarget && e.clientX < e.currentTarget.getBoundingClientRect().left) leaveCats(); });
$("#cats").addEventListener("close", () => document.body.append($("#toast")));
$("#cfoot").onclick = e => { const a = e.target.dataset.c; if (a === "save") saveCats(); else if (a === "drop") shutCats(); else if (a === "undo") { draft = JSON.parse(before); if (!cur()) openId = ""; catMsg = ""; drawCats("#newcat"); } };
$("#cb").addEventListener("input", e => { const i = e.target, c = cur();
  if (i.id === "cname") { c.name = i.value; catLine(); }
  else if (i.id === "ccolor") { c.color = legible(i.value); catMsg = c.color === i.value ? "" : "Color lightened so the text stays readable."; catLine(); }
  else if (i.id === "cfirst") { c.first = i.checked; drawCats("#cfirst"); }
  else if (i.id === "cgenre" && (i.value.includes(",") || e.inputType === "insertReplacementText" || e.inputType === undefined)) addGenres(i.value); });
$("#cb").addEventListener("change", e => { if (e.target.id === "cgenre" && e.target.isConnected && e.target.value.trim()) addGenres(e.target.value, false); });
$("#cb").addEventListener("keydown", e => { const i = e.target; if (e.key === "Enter" && i.id === "cgenre" && i.value.trim()) { e.preventDefault(); addGenres(i.value); } });
$("#cb").addEventListener("click", e => { const t = e.target.closest("button"); if (!t || !t.isConnected) return; const s = t.dataset, c = cur(); catAsk = false;
  if (t.id === "newcat") { const used = draft.map(x => x.color), id = "c" + Date.now().toString(36);
    draft.unshift({id, name:"", color:SWATCH.find(x => !used.includes(x)) || SWATCH[0], first:true, rest:false, genres:[]}); openId = id; catMsg = ""; drawCats("#cname"); }
  else if (s.toggle) { openId = openId === s.toggle ? "" : s.toggle; catMsg = ""; drawCats(`[data-toggle="${s.toggle}"]`); }
  else if (s.mv) { const id = t.closest(".cat").dataset.cat, i = draft.findIndex(x => x.id === id), j = i + +s.mv; [draft[i], draft[j]] = [draft[j], draft[i]]; catMsg = ""; drawCats(`[data-cat="${id}"] [data-mv="${s.mv}"]:not(:disabled),[data-cat="${id}"] .mv:not(:disabled)`); }
  else if (s.color) { c.color = s.color; $("#ccolor").value = s.color; catMsg = ""; catLine(); }
  else if (s.ungenre) { c.genres.splice(+s.ungenre, 1); catMsg = ""; drawCats("#cgenre"); }
  else if (s.togenre) addGenres(s.togenre);
  else if (t.id === "cdel") { draft = draft.filter(x => x !== c); openId = ""; catMsg = `“${c.name || "Unnamed"}” will be deleted when you save.`; drawCats("#newcat"); } });
load();
