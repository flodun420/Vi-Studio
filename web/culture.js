// The Culture Corn page of Vi Studio: data, collection and addresses. On the model of games.js.
// It talks to /api/culture only. Any text of a work or of a site goes through esc(), attributes included.
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const calm = matchMedia("(prefers-reduced-motion:reduce)");
const num = n => (+n).toLocaleString("en-GB", {maximumFractionDigits:2});
const plural = (n, word = "work") => `${num(n)} ${word}${n === 1 ? "" : "s"}`;
const fold = s => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const cmp = (a, b) => typeof a === "number" && typeof b === "number" ? a - b : String(a).localeCompare(String(b), "en", {numeric:true});
const option = (value, text = value) => `<option value="${esc(value)}">${esc(text)}</option>`;
// Says what happened to the window around this page, which is Vi Studio on the same origin.
const post = type => window.parent.postMessage({type}, location.origin);
// Leaving for Settings closes that window: it first asks about what was typed, as its Close does.
const tell = type => type === "culture:settings" ? unlessUnsaved(() => post(type)) : post(type);

/* ---------- data ---------- */
const KIND = {film:{one:"Film", many:"Films", by:"director"}, series:{one:"Series", many:"Series", by:"creator"},
  book:{one:"Book", many:"Books", by:"author"}, comic:{one:"Comic", many:"Comics", by:"writer"},
  music:{one:"Album", many:"Music", by:"artist"}};
let works = [], queue = [], today = "", choices = {}, keys = {}, shown = [], ready = false;
const NOFILT = () => ({q:"", status:"", genre:"", owned:"", fav:false});
let F = NOFILT(), sort = ["title", 1];
let pref = {mode:"covers", group:"kind", kind:"", last:""};
try { pref = {...pref, ...JSON.parse(localStorage.getItem("vi.culture.pref") || "{}")}; } catch {}
const keep = () => { try { localStorage.setItem("vi.culture.pref", JSON.stringify(pref)); } catch {} };

const inKind = () => pref.kind ? works.filter(w => w.kind === pref.kind) : works;
const by = w => w.fields[KIND[w.kind].by];
// A series counts as owned as soon as one of its seasons is.
const isOwned = w => w.owned.length > 0 || w.parts.some(p => p.owned);
const finishedYear = w => w.finished.slice(0, 4);
const PEOPLE = ["director","cast","creator","author","writer","artist","publisher","network","saga","cycle","type","label"];
const words = w => fold([w.title, w.year || "", ...w.genres, ...PEOPLE.map(f => w.fields[f] || ""), w.recommended_by].join(" "));
// The title, with its year when another work has the same one.
const called = w => w.year && works.some(o => o.id !== w.id && fold(o.title) === fold(w.title)) ? `${w.title} (${w.year})` : w.title;

// One request to Vi Studio: {data}, or {error, status}. Without a body it loads the collection.
async function ask(body){
  let r, data;
  try { r = await fetch("/api/culture", body && {method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(body)}); data = await r.json(); }
  catch { return {error:"Vi Studio is not responding. Restart it, then try again: what you typed is still here."}; }
  return r.ok ? {data} : {error:data.error?.message || "The request failed.", status:r.status};
}
function apply(data){ ({works, queue, today, choices} = data); keys = data.keys || {}; lists(); render(); }
// A change or a lookup: gives the answer of the server, or {error, status}. After a change the page and its parent follow.
async function send(body){
  const {data, ...failed} = await ask(body);
  if (!data) return failed;
  if (data.works) { apply(data); tell("culture:changed"); }
  return data;
}

/* ---------- collection ---------- */
const GROUPS = {
  kind:["Group by type", w => Object.keys(KIND).indexOf(w.kind), k => Object.values(KIND)[k].many],
  genre:["Group by genre", w => w.genres[0] || "\uffff", k => k === "\uffff" ? "No genre" : k],
  rating:["Group by rating", w => w.rating === null ? 1 : -w.rating, k => k === 1 ? "No rating" : num(-k)],
  year:["Group by release year", w => w.year ? -w.year : 1, k => k === 1 ? "No year" : -k],
  finished:["Group by year finished", w => w.finished ? -finishedYear(w) : w.status === "done" ? 1 : 2, k => k === 1 ? "Finished, no date" : k === 2 ? "Not finished" : -k],
  title:["Group A to Z", w => { const c = fold(w.title)[0].toUpperCase(); return /[A-Z]/.test(c) ? c : /[0-9]/.test(c) ? "0-9" : "Other"; }, k => k]};
if (!GROUPS[pref.group]) pref.group = "kind";
if (!KIND[pref.kind]) pref.kind = "";

function filtered(){
  const typed = fold(F.q).split(/\s+/).filter(Boolean);
  return inKind().filter(w => (!F.status || w.status === F.status) && (!F.genre || w.genres.includes(F.genre))
    && (!F.fav || w.favorite) && (!F.owned || (F.owned === "yes" ? isOwned(w) : F.owned === "no" ? !isOwned(w) : w.owned.includes(F.owned)))
    && (!typed.length || typed.every(x => words(w).includes(x))));
}
const ribbon = w => w.status === "done" ? "" : `<div class="st">${esc(w.status === "doing" && w.progress || choices.statuses[w.status])}</div>`;
const label = w => esc([w.title, KIND[w.kind].one, w.year, w.favorite && "favorite"].filter(Boolean).join(", "));
const heart = w => w.favorite ? HEART : "";
const card = w => `<button class="card" style="${kindColor(w.kind)}" data-id="${esc(w.id)}" data-notip tabindex="-1" aria-label="${label(w)}">${box(w, ribbon(w) + heart(w))}<div class="cap"><span><b>${esc(w.title)}</b><small>${esc([w.year, by(w)].filter(Boolean).join(" · ") || KIND[w.kind].one)}</small></span></div></button>`;
const spine = w => { const name = called(w);
  return `<button class="spine ${name.length > 25 ? "big" : ""} ${w.status === "todo" ? "todo" : ""}" style="${kindColor(w.kind)};--h:${hash(w.title) % 4 * 6}px" data-id="${esc(w.id)}" tabindex="-1" aria-label="${label(w)}">${heart(w)}<span class="t">${esc(name)}</span>${w.rating === null ? "" : `<span class="n">${num(w.rating)}</span>`}</button>`; };
// Column: [name, what it sorts by, what it shows].
const HEAD = {title:["Title", w => w.title], kind:["Type", w => KIND[w.kind].one], year:["Year", w => w.year], by:["By", by],
  status:["Status", w => Object.keys(choices.statuses).indexOf(w.status) + 1, w => choices.statuses[w.status]], progress:["Progress", w => w.progress],
  rating:["Rating", w => w.rating, w => w.rating === null ? "" : num(w.rating)], finished:["Finished", w => w.finished],
  owned:["Owned", w => w.owned.join(", ") || (isOwned(w) ? "In part" : "")]};

function table(list){
  const [k, d] = sort, value = HEAD[k][1], none = w => value(w) === null || value(w) === "";
  shown = list.sort((a, b) => none(a) - none(b) || d * cmp(value(a), value(b)) || cmp(a.title, b.title) || a.year - b.year);
  const cell = (w, f) => { const [, sorted, text = sorted] = HEAD[f], t = text(w); return f === "title" ? `<td><button class="open ${w.status === "todo" ? "todo" : ""}" style="${kindColor(w.kind)}" aria-label="${label(w)}">${esc(t)}</button></td>` : `<td>${t ? esc(t) : '<span class="mute">–</span>'}</td>`; };
  return `<table class="tbl"><thead><tr>${Object.entries(HEAD).map(([f, [t]]) => `<th scope="col" aria-sort="${f === k ? d > 0 ? "ascending" : "descending" : "none"}"><button data-sort="${f}">${t}${f === k ? `<span aria-hidden="true">${d > 0 ? " ↑" : " ↓"}</span>` : ""}</button></th>`).join("")}</tr></thead>
    <tbody>${shown.map(w => `<tr data-id="${esc(w.id)}" data-notip>${Object.keys(HEAD).map(f => cell(w, f)).join("")}</tr>`).join("")}</tbody></table>`;
}
function collection(){
  const list = filtered(), all = inKind(), active = F.q.trim() || F.status || F.genre || F.owned || F.fav, out = $("#out");
  $("#tools").hidden = $("#sum").hidden = !works.length;
  $("#group").hidden = pref.mode === "list";
  $("#fav").setAttribute("aria-pressed", F.fav);
  $$("#mode button").forEach(b => b.setAttribute("aria-pressed", b.dataset.mode === pref.mode));
  $("#count").textContent = active ? `${num(list.length)} of ${plural(all.length)}` : plural(list.length) + (pref.mode === "shelf" ? ", pale spine: to discover" : "");
  $("#reset").hidden = !active;
  shown = [];
  if (!works.length) return out.innerHTML = '<div class="none"><h2>Your collection is empty.</h2><p class="mute">Films, series, books, comics and music: look one up, or write its card yourself.</p><button class="btn go" id="first">Add your first work</button></div>';
  if (!list.length) return out.innerHTML = '<div class="none"><h2>No work matches.</h2><p class="mute">Nothing in your collection fits these filters.</p><button class="btn" id="clear">Show all</button></div>';
  if (pref.mode === "list") return out.innerHTML = table(list);
  const [, key, name] = GROUPS[pref.group], map = new Map();
  list.sort((a, b) => cmp(a.title, b.title) || a.year - b.year).forEach(w => { const k = key(w); map.has(k) ? map.get(k).push(w) : map.set(k, [w]); });
  const groups = [...map].sort((a, b) => cmp(a[0], b[0]));
  shown = groups.flatMap(g => g[1]);
  if (pref.mode === "shelf") out.innerHTML = `<div class="shelf" data-rove>${groups.map(([k, l]) => `<div class="end cond"><h2>${esc(name(k))}</h2><span>${plural(l.length)}</span></div>${l.map(spine).join("")}`).join("")}</div>`;
  else out.innerHTML = `<div data-rove>${groups.map(([k, l]) => `<div class="gh"><h2>${esc(name(k))}</h2><span class="mute">${plural(l.length)}</span></div><div class="covers">${l.map(card).join("")}</div>`).join("")}</div>`;
  rove(out);
}

/* The clicked cover turns into the one of the card. */
function morph(el, act){
  if (!document.startViewTransition || calm.matches || document.hidden) return act();
  if (el) el.style.viewTransitionName = "box";
  const t = document.startViewTransition(() => { if (el) el.style.viewTransitionName = ""; act(); const b = $("#cover .box"); if (b && el) b.style.viewTransitionName = "box"; });
  const end = () => { const b = $("#cover .box"); if (b) b.style.viewTransitionName = ""; };
  t.ready.catch(() => {}); t.finished.then(end, end);
}
let tt; function toast(text){
  const t = $("#toast"); t.textContent = text; t.hidden = false;
  ($("#dlg[open]") || $("#find[open]") || document.body).append(t);      // the one on top
  clearTimeout(tt); tt = setTimeout(() => t.hidden = true, 3200);
}

/* ---------- tip and keyboard ---------- */
function tip(el){
  const t = $("#tip"), w = el && works.find(w => w.id === el.dataset.id);
  if (!w) { t.hidden = true; return; }
  t.className = w.cover ? `pic ${shape(w.kind)}` : "";
  t.innerHTML = `${w.cover ? `<img src="/api/culture/cover/${esc(w.cover)}" alt="">` : ""}<div><b>${esc(w.title)}</b>${esc([KIND[w.kind].one, w.year, by(w)].filter(Boolean).join(", "))}<br>${esc([choices.statuses[w.status], w.progress, w.rating === null ? "" : `rated ${num(w.rating)}`].filter(Boolean).join(", "))}</div>`;
  t.hidden = false; const r = el.getBoundingClientRect(), up = r.top - t.offsetHeight - 12;
  const x = Math.max(8, Math.min(innerWidth - t.offsetWidth - 8, r.left + r.width / 2 - t.offsetWidth / 2));
  t.style.transform = `translate(${x}px,${up > 60 ? up : r.bottom + 12}px)`;
}
const tipEl = e => e.target.closest?.("main [data-id]:not([data-notip])");
document.addEventListener("pointerover", e => { if (e.pointerType !== "touch") tip(tipEl(e)); });
document.addEventListener("focusin", e => { const el = tipEl(e); tip(el && el.matches(":focus-visible") ? el : null); });
addEventListener("scroll", () => tip(), {passive:true});

function rove(root){ $$("[data-rove]", root).forEach(r => { const f = $("[data-id]", r); if (f) f.tabIndex = 0; }); }
document.addEventListener("keydown", e => {
  const typing = e.target.matches("input:not([type=checkbox]),select,textarea");
  // The question about typed pages closes itself on Escape, which keeps them.
  if (e.ctrlKey || e.metaKey || e.altKey || $("#unsaved")?.open) return;
  // Escape with nothing open closes the window around the page. In a filled search field it only clears it.
  if (sheet) {
    // Stopped here every time: a second Escape in a row would close the dialog without asking.
    if (e.key === "Escape") { e.preventDefault(); leave(shut); }
    else if (!typing && sheet.work && (e.key === "ArrowLeft" || e.key === "ArrowRight") && !$("#prev").hidden) turn(e.key === "ArrowLeft" ? -1 : 1);
    return;
  }
  if ($("#find").open) { if (e.key === "Escape") { e.preventDefault(); closeFind(); } return; }
  if ($("#bulk").open) { if (e.key === "Escape") { e.preventDefault(); leaveBulk(); } return; }
  if (e.key === "Escape" && !e.defaultPrevented && !(e.target.type === "search" && e.target.value)) return tell("culture:close");
  const r = e.target.closest?.("[data-rove]");
  if (r && e.key.startsWith("Arrow")) {
    const all = $$("[data-id]", r), i = all.indexOf(e.target); if (i < 0) return; e.preventDefault();
    let to = all[i + (e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0)];
    if (e.key === "ArrowUp" || e.key === "ArrowDown") {      // the nearest one in the next row that way
      const a = e.target.getBoundingClientRect(), s = e.key === "ArrowUp" ? -1 : 1, middle = q => q.left + q.width / 2;
      const far = q => Math.abs(q.bottom - a.bottom) * 9 + Math.abs(middle(q) - middle(a));
      to = all.map(b => [b, b.getBoundingClientRect()]).filter(([, q]) => s * (q.bottom - a.bottom) > 4).sort((p, q) => far(p[1]) - far(q[1]))[0]?.[0];
    }
    if (to) { e.target.tabIndex = -1; to.tabIndex = 0; to.focus({focusVisible:true}); }
  } else if (e.key === "/" && !typing && works.length) { e.preventDefault(); if (view() !== "collection") location.hash = "collection"; setTimeout(() => $("#q").focus(), 60); }
});

/* ---------- navigation ---------- */
// A view: its address, which is also the end of the id of its section, and the function that draws it.
const VIEWS = {collection, progress:progressView, next:nextView, timeline:timelineView, stats:statsView, draw:drawView};
const view = () => VIEWS[location.hash.slice(1)] ? location.hash.slice(1) : "collection";
function render(){
  if (!ready) return;
  const v = view();
  for (const k in VIEWS) $("#v-" + k).hidden = k !== v;
  $$("nav a").forEach(a => a.hash === "#" + v ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"));
  $("#kinds").hidden = !works.length;
  $("#kinds").innerHTML = [["", "All", works.length], ...Object.entries(KIND).map(([k, x]) => [k, x.many, works.filter(w => w.kind === k).length])]
    .map(([k, name, n]) => `<button class="chip" style="--c:var(${k ? "--k-" + k : "--violet"})" data-kind="${k}" aria-pressed="${pref.kind === k}">${name} ${n}</button>`).join("");
  VIEWS[v]();
}
// The choices of the filters: only what exists for the chosen type.
function lists(){
  const all = inKind(), kinds = pref.kind ? [pref.kind] : Object.keys(KIND);
  const fill = (id, options) => { const s = $("#" + id); s.innerHTML = options.map(o => option(...o)).join(""); s.value = F[id]; if (s.selectedIndex < 0) s.value = F[id] = ""; };
  fill("status", [["", "Any status"], ...Object.entries(choices.statuses)]);
  fill("genre", [["", "All genres"], ...[...new Set(all.flatMap(w => w.genres))].sort(cmp).map(g => [g])]);
  fill("owned", [["", "Any"], ["yes", "Owned"], ["no", "Not owned"], ...[...new Set(kinds.flatMap(k => choices.formats[k]))].map(f => [f])]);
  $("#group").innerHTML = Object.entries(GROUPS).map(([k, g]) => option(k, g[0])).join(""); $("#group").value = pref.group;
}
function showAll(){ F = NOFILT(); if (!inKind().length) { pref.kind = ""; keep(); } $("#q").value = ""; lists(); render(); }
// #add and #work/<id> open the search or a card over the collection; the other addresses name a view.
const opens = () => location.hash === "#add" || location.hash.startsWith("#work/");
function route(){
  if (!opens()) return morph(null, render);
  const asked = location.hash;
  history.replaceState(null, "", "#collection"); render();
  asked === "#add" ? openFind() : openWork(asked.slice(6));
}
// Nothing to show yet: the reason takes the whole page.
function blocked(error){
  const f = $("#fatal"); f.hidden = !error; $("#add").hidden = $("nav").hidden = !!error;
  f.innerHTML = error ? `<h2>Culture Corn is unavailable</h2><p>${esc(error)}</p><button class="btn" id="retry">Retry</button>` : "";
}
async function load(){
  const {data, error} = await ask();
  blocked(error);
  if (error) return;
  ready = true; apply(data);
  if (opens()) route();
}
addEventListener("hashchange", e => {
  if (!ready) return;
  const [wait, close] = dirty() ? [leave, shut] : bulkDirty() ? [leaveBulk, shutBulk] : [];
  if (wait) {        // the address waits for the answer
    const asked = location.hash;
    history.replaceState(null, "", e.oldURL);
    return wait(() => { close(); location.hash = asked; });
  }
  if (sheet) shut();
  if ($("#find").open) closeFind();
  if ($("#bulk").open) shutBulk();
  tip(); route(); scrollTo(0, 0);
});
addEventListener("beforeunload", e => { if (dirty() || bulkDirty()) e.preventDefault(); });

/* ---------- leaving the window ---------- */
// Pages typed in In progress have no question of their own, as the card and the pasted list do: this is theirs.
function leavePages(drop){
  let d = $("#unsaved");
  if (!d) {
    d = document.createElement("dialog"); d.id = "unsaved"; d.setAttribute("aria-labelledby", "ut");
    d.style.cssText = "margin:auto;height:fit-content;width:min(420px,92vw);border:1px solid var(--line);border-radius:20px";
    d.innerHTML = '<div class="db"><h2 id="ut">Your changes are not saved.</h2><p class="mute"></p></div><div class="df"><button class="btn go" id="ukeep">Keep editing</button><button class="btn" id="udrop">Discard</button></div>';
    document.body.append(d);
  }
  $("p", d).textContent = `Page typed in In progress: ${works.filter(w => w.kind === "book" && pageTyped(w) !== String(w.fields.page)).map(called).join(", ")}`;
  d.onclick = e => { if (e.target.id === "ukeep") d.close(); else if (e.target.id === "udrop") { d.close(); drop(); } };
  if (!d.open) d.showModal();
  $("#ukeep").focus();
}
function dropPages(){
  for (const id in typed) delete typed[id];
  if (view() === "progress") progressView();
}
// Runs `then` once nothing typed would be lost. Until then the page asks, and tells its window that it does.
function unlessUnsaved(then){
  const again = () => unlessUnsaved(then);
  if (dirty()) leave(() => { shut(); again(); });
  else if (bulkDirty()) leaveBulk(() => { shutBulk(); again(); });
  else if (pagesDirty()) leavePages(() => { dropPages(); again(); });
  else return then();
  post("culture:asking");
}
// The window asks before it closes; whatever else posts this is not it.
addEventListener("message", e => {
  if (e.source !== window.parent || e.origin !== location.origin || e.data?.type !== "culture:leave") return;
  unlessUnsaved(() => post("culture:close"));
});

/* ---------- events ---------- */
document.addEventListener("click", e => {
  const t = e.target.closest("button,tr[data-id]"); if (!t || t.closest("dialog")) return; const s = t.dataset;
  if (t.id === "retry") load();
  else if (t.id === "add" || t.id === "first") openFind();
  else if (t.id === "reset" || t.id === "clear") showAll();
  else if (t.id === "fav") { F.fav = !F.fav; collection(); }
  else if (s.kind !== undefined && t.closest("#kinds")) { pref.kind = s.kind; keep(); lists(); render(); $(`#kinds [data-kind="${s.kind}"]`).focus({preventScroll:true}); }
  else if (s.mode) { pref.mode = s.mode; keep(); collection(); }
  else if (s.sort) { sort = [s.sort, sort[0] === s.sort ? -sort[1] : s.sort === "rating" ? -1 : 1]; collection(); $(`[data-sort=${s.sort}]`).focus(); }
  else { const r = t.closest("main [data-id]"); if (r) openWork(r.dataset.id, r.matches(".card") ? $(".box", r) : r.matches(".spine") ? r : null); }
});
$("#q").oninput = e => { F.q = e.target.value; collection(); };
for (const id of ["status","genre","owned"]) $("#" + id).onchange = e => { F[id] = e.target.value; collection(); };
$("#group").onchange = e => { pref.group = e.target.value; keep(); morph(null, collection); };
bindCard();
bindBulk();
bindViews();
load();
