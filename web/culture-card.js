// Culture Corn: what a work looks like, its card, and the search that fills one in.
// Loaded before culture.js, whose helpers and data it uses once the page runs.

const HEART = '<svg class="heart" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21C5 15.5 3 12.4 3 8.8A4.8 4.8 0 0 1 12 6.500a4.8 4.8 0 0 1 9 2.300c0 3.600-2 6.700-9 12.200z"/></svg>';

/* ---------- drawn covers: one pattern per type, varied by the title ---------- */
const hash = s => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
const kindColor = kind => `--c:var(--k-${kind})`;
// An album has a square sleeve: its picture is shown whole.
const shape = kind => kind === "music" ? "square" : "";

function art(w){
  let s = hash(w.title || "?");
  const r = (a, b) => { s = Math.imul(s ^ s >>> 15, 2246822519) + 1 >>> 0; return a + s / 4294967296 * (b - a); };
  const D = "#0e0e10", L = "#f2f0ea"; let o = "";
  if (w.kind === "film") {                                                      // a projector and its beam
    const x = r(35, 60), y = r(150, 172), up = r(80, 100);
    o = `<path fill="${L}" fill-opacity=".85" d="M${x} ${y}L150 ${up}V${up + r(70, 95)}z"/><circle cx="${x - 14}" cy="${y - 22}" r="17" fill="${D}"/><circle cx="${x + 16}" cy="${y - 17}" r="12" fill="${D}"/><path fill="${D}" d="M${x - 30} ${y - 10}h48v28h-48z"/>`;
  } else if (w.kind === "series") {                                             // one screen behind the other
    const n = 3 + Math.floor(r(0, 2)), dx = r(8, 14);
    for (let i = n; i--;) o += `<rect x="${14 + i * dx}" y="${142 - i * 18}" width="84" height="52" rx="5" fill="${i % 2 ? L : D}" fill-opacity="${i ? .75 : 1}"/>`;
    o += `<path fill="${L}" d="M48 ${156}l20 12-20 12z"/>`;
  } else if (w.kind === "book") {                                               // a pile of books
    for (let i = 0, y = 200; i < 6; i++) { const h = r(12, 21), x = r(8, 34); y -= h; o += `<path fill="${i % 2 ? L : D}" fill-opacity="${i % 2 ? .9 : .85}" d="M${x} ${y}h${r(88, 112)}v${h - 2}h-${r(86, 88)}z"/>`; }
  } else if (w.kind === "music") {                                              // a disc half out of its sleeve
    const x = r(12, 26), y = r(100, 110), size = 84, cx = x + size, cy = y + size / 2;
    o = `<circle cx="${cx}" cy="${cy}" r="38" fill="${D}"/><circle cx="${cx}" cy="${cy}" r="12" fill="${L}"/><rect x="${x}" y="${y}" width="${size}" height="${size}" rx="3" fill="${L}" fill-opacity=".9"/><circle cx="${x + r(24, 60)}" cy="${y + r(24, 60)}" r="${r(9, 18)}" fill="${D}" fill-opacity=".8"/>`;
  } else {                                                                      // panels and a burst
    const a = r(50, 100), b = r(118, 142), x = r(55, 95), y = r(120, 150);
    o = `<path fill="${D}" d="M8 84h${a - 12}l-6 ${b - 88}H8zM${a + 4} 84H142v${b - 88}H${a - 2}zM8 ${b + 4}h134v${192 - b}H8z"/><path fill="${L}" d="M${Array.from({length:20}, (_, i) => { const t = i * Math.PI / 10, q = i % 2 ? 15 : r(26, 38); return `${x + q * Math.cos(t)} ${y + q * Math.sin(t)}`; }).join("L")}z"/>`;
  }
  return `<svg viewBox="0 0 150 200" preserveAspectRatio="none" aria-hidden="true">${o}</svg>`;
}
// The drawn cover is always there, behind the picture: it shows while the picture loads and when it is missing.
const box = (w, more = "") => `<div class="box ${shape(w.kind)}" style="${kindColor(w.kind)}">${art(w)}<div class="bt"><b>${esc(w.title || "New " + KIND[w.kind].one.toLowerCase())}</b><span>${esc([by(w), w.year].filter(Boolean).join(", "))}</span></div>${w.cover ? `<img src="/api/culture/cover/${esc(w.cover)}" alt="" loading="lazy" decoding="async">` : ""}${more}${w.rating === null ? "" : `<div class="bn">${num(w.rating)}</div>`}</div>`;
document.addEventListener("error", e => { if (e.target.matches?.(".box img, #tip img, .thumb img")) e.target.remove(); }, true);

/* ---------- the shape of a card ---------- */
// The fields of each type: [name, label, what it holds]. "size": a number or nothing; "place": how far, 0 when
// not started; "seen", "airing", "types", "units": one of these choices. The fields of TOP sit beside the picture.
const OWN = {
  film:[["director","Director"],["cast","Cast"],["runtime","Runtime (minutes)","size"],["saga","Saga"],["seen","Seen","seen"]],
  series:[["season","Season reached","place"],["episode","Episode reached","place"],["creator","Creator"],["network","Network"],["runtime","Episode length (minutes)","size"],["airing","Airing","airing"]],
  book:[["page","Page reached","place"],["pages","Pages","size"],["author","Author"],["publisher","Publisher"],["cycle","Cycle"],["cycle_number","Number in the cycle","size"]],
  comic:[["reached","Number reached","place"],["total","Total","size"],["unit","Counted in","units"],["type","Type","types"],["writer","Writer"],["artist","Artist"],["publisher","Publisher"],["airing","Airing","airing"]],
  music:[["artist","Artist"],["label","Label"],["tracks","Tracks","size"]]};
const TOP = ["season","episode","page","pages","reached","total","unit"];
// What is typed, as the server expects it. A number that is not one goes as typed: the server says what is wrong.
const READ = {
  word:v => v,
  size:v => v.trim() === "" ? null : /^\d+$/.test(v.trim()) ? Number(v) : v,
  place:v => v.trim() === "" ? 0 : READ.size(v),
  rating:v => v === "" ? null : Number(v)};
const blank = kind => ({kind, title:"", year:null, genres:[], summary:"", cover:"", status:"todo", rating:null, review:"", recommended_by:"",
  added:"", started:"", finished:"", times:0, owned:[], source:"", source_id:"", link:"", favorite:false,
  fields:Object.fromEntries(OWN[kind].map(([f, , as]) => [f, as === "size" ? null : as === "place" ? 0 : as === "units" ? "Volume" : ""])), parts:[]});
// What a card sends: a work without id, rev, updated, progress and step.
const payload = w => structuredClone(Object.fromEntries(Object.keys(blank(w.kind)).map(k => [k, w[k]])));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const takesParts = kind => kind === "series" || kind === "comic";
const partWord = d => d.kind === "series" ? "season" : d.fields.unit === "Issue" ? "issue" : "volume";

// The card as the server has it now, with what was typed here since `base` kept on top.
function merge(base, mine, now){
  const out = structuredClone(now), over = (to, a, b) => { for (const k in a) if (!same(a[k], b[k])) to[k] = a[k]; return to; };
  const {fields, parts, ...rest} = mine, {fields:oldFields, parts:oldParts, ...oldRest} = base;
  over(out, rest, oldRest); over(out.fields, fields, oldFields);
  if (!same(parts, oldParts)) {
    const at = (list, n) => list.find(p => p.number === n);
    out.parts = parts.map(p => { const old = at(oldParts, p.number), next = at(now.parts, p.number); return old && next ? over({...next}, p, old) : p; })
      .concat(now.parts.filter(p => !at(oldParts, p.number) && !at(parts, p.number)));
  }
  return out;
}

/* ---------- the card on screen ---------- */
// The open card: work (as saved, null when new), base (what it held when opened), d (what is on screen),
// ask (what waits for an answer: "delete", or what to do once the changes are saved or dropped),
// stale (why it can no longer be saved), busy (a change is on its way), back (where the focus was).
let sheet = null, footHtml = "";
const dirty = () => sheet && !same(sheet.d, sheet.base);

const shownValue = (v, as) => v === null || (as === "place" && v === 0) ? "" : v;
const input = (id, set, label, value, as = "word", more = "") => `<div class="f"><label for="${id}">${label}</label><input class="field" id="${id}" data-set="${set}" data-as="${as}" value="${esc(shownValue(value, as))}" autocomplete="off" ${as === "word" ? "" : 'inputmode="numeric"'} ${more}></div>`;
const area = (id, label, value, rows) => `<div class="f"><label for="${id}">${label}</label><textarea class="field" id="${id}" data-set="${id.slice(2)}" data-as="word" rows="${rows}" maxlength="4000">${esc(value)}</textarea></div>`;
const select = (id, set, value, options, as = "word", more = "") => `<select class="field" id="${id}" data-set="${set}" data-as="${as}" ${more}>${options.map(([v, t = v]) => `<option value="${esc(v)}" ${String(v) === String(value ?? "") ? "selected" : ""}>${esc(t)}</option>`).join("")}</select>`;
function own([f, label, as = "word"], d){
  const id = "i-" + f, set = "fields." + f, value = d.fields[f];
  if (!choices[as]) return input(id, set, label, value, as);
  return `<div class="f"><label for="${id}">${label}</label>${select(id, set, value, [...(as === "units" ? [] : [["", "Not set"]]), ...choices[as].map(x => [x])])}</div>`;
}
const toggles = (attr, items, on) => items.map(([v, t]) => `<button type="button" data-${attr}="${esc(v)}" aria-pressed="${on(v)}">${esc(t)}</button>`).join("");
const tokens = d => d.genres.map((g, i) => `<button type="button" data-ungenre="${i}" aria-label="Remove ${esc(g)}">${esc(g)} ✕</button>`).join("") + '<input id="i-genres" list="dl-genre" maxlength="60" placeholder="Add…" autocomplete="off">';
const RATINGS = [["", "–"], ...Array.from({length:21}, (_, i) => [(20 - i) / 2])];

function partRows(d){
  const word = partWord(d), Word = word[0].toUpperCase() + word.slice(1), series = d.kind === "series";
  const cell = (i, key, label, value, as, more = "") => `<input class="field" id="p-${i}-${key}" data-part="${i}" data-set="${key}" data-as="${as}" aria-label="${label}" value="${esc(shownValue(value, as))}" autocomplete="off" ${as === "word" ? "" : 'inputmode="numeric"'} ${more}>`;
  const rows = d.parts.map((p, i) => { const n = esc(p.number); return `<div class="part">${cell(i, "number", `Number of ${word} ${n}`, p.number, "size")}${cell(i, "title", `Title of ${word} ${n}`, p.title, "word", 'maxlength="300"')}
    ${series ? cell(i, "episodes", `Episodes of ${word} ${n}`, p.episodes, "size") : ""}${select(`p-${i}-rating`, "rating", p.rating, RATINGS, "rating", `data-part="${i}" aria-label="Rating of ${word} ${n}"`)}
    <input type="checkbox" id="p-${i}-owned" data-part="${i}" data-check="owned" aria-label="${Word} ${n} owned" ${p.owned ? "checked" : ""}><button type="button" class="mv" data-unpart="${i}" aria-label="Remove ${word} ${n}">✕</button></div>`; }).join("");
  return `<legend>${Word}s</legend>${rows ? `<div class="part heads" aria-hidden="true"><span>No.</span><span>Title</span>${series ? "<span>Episodes</span>" : ""}<span>Rating</span><span>Owned</span><span></span></div>${rows}` : ""}<button type="button" class="btn" id="addpart">Add ${word === "issue" ? "an" : "a"} ${word}</button>`;
}

function drawCard(){
  const {work:w, d, note} = sheet, name = KIND[d.kind].one, inTop = ([f]) => TOP.includes(f);
  const site = w && w.source && w.source_id && takesParts(w.kind) ? w.source : "", link = /^https:\/\//.test(d.link) ? d.link : "";
  $("#db").innerHTML = `<h2 id="dt" class="sr">${w ? esc(w.title) : `New ${name.toLowerCase()}`}</h2>
  ${note ? `<p class="cardnote" role="status">${esc(note)}</p>` : ""}
  <div class="hero"><div><div id="cover">${box(d)}</div><button type="button" class="link" id="chg">Change picture</button></div><div class="side">
    <p class="sort" style="${kindColor(d.kind)}">${name}</p>
    ${input("i-title", "title", "Title", d.title, "word", 'maxlength="300"')}
    <button type="button" class="btn" id="favorite">${HEART}Favorite</button>
    <div class="f"><span>Status</span><div class="seg wrap" id="s-status" role="group" aria-label="Status">${toggles("st", Object.entries(choices.statuses), v => d.status === v)}</div></div>
    ${!OWN[d.kind].some(inTop) ? "" : `<div class="place">${OWN[d.kind].filter(inTop).map(f => own(f, d)).join("")}${w && w.step ? `<button type="button" class="btn go" id="plus">${esc(w.step)}</button>` : ""}</div>`}
    ${site ? `<button type="button" class="btn" id="refresh">Update from ${esc(site)}</button>` : ""}
    ${w && w.status === "todo" ? `<button type="button" class="btn" id="tonext">${queue.includes(w.id) ? "Remove from up next" : "Add to up next"}</button>` : ""}
    <div class="f"><label for="i-rating">Rating out of 10</label><div class="note"><output id="no"></output><input type="range" id="i-rating" min="0" max="10" step="0.5" value="${d.rating ?? 0}"></div><div class="quick"><button type="button" class="link" id="unrate">No rating</button></div></div>
  </div></div>
  <div class="pick" id="pick" hidden></div>
  <div class="stack">
    <div class="f"><span>Owned</span><div class="seg wrap" id="s-owned" role="group" aria-label="Owned">${toggles("own", choices.formats[d.kind].map(f => [f, f]), v => d.owned.includes(v))}</div><p class="mute" id="noown"></p></div>
    ${takesParts(d.kind) ? `<fieldset id="parts" class="k-${d.kind}">${partRows(d)}</fieldset>` : ""}
    <div class="three">${input("i-started", "started", "Started", d.started, "word", 'maxlength="10" placeholder="Year or date"')}${input("i-finished", "finished", "Finished", d.finished, "word", 'maxlength="10" placeholder="Year or date"')}${input("i-times", "times", "Times", d.times, "place")}</div>
    <p class="mute hint">A year such as 2012, a date such as 2012-05-31, or nothing.</p>
    ${area("i-review", "Review", d.review, 4)}
    ${input("i-recommended_by", "recommended_by", "Recommended by", d.recommended_by, "word", 'maxlength="120"')}
    <div class="f"><label for="i-genres">Genres</label><div class="tokens" id="genres">${tokens(d)}</div><datalist id="dl-genre">${choices.genres[d.kind].map(g => option(g)).join("")}</datalist></div>
    <div class="two">${input("i-year", "year", "Year", d.year, "size")}${OWN[d.kind].filter(f => !inTop(f)).map(f => own(f, d)).join("")}</div>
    ${area("i-summary", "Summary", d.summary, 6)}
    ${d.source || d.added ? `<p class="mute">${[d.source && (link ? `<a class="link" href="${esc(link)}" target="_blank" rel="noopener noreferrer">From ${esc(d.source)}</a>` : `From ${esc(d.source)}`), d.added && `Added ${esc(d.added)}`].filter(Boolean).join(" · ")}</p>` : ""}
  </div>`;
  const i = w ? shown.findIndex(x => x.id === w.id) : -1;
  $("#prev").hidden = $("#next").hidden = i < 0 || shown.length < 2;
  footHtml = ""; paint(); foot();
}
// What follows the fields without redrawing them.
function paint(){
  const {d} = sheet, cover = box(d), c = $("#cover");
  if (c.dataset.drawn !== JSON.stringify([d.title, d.year, d.rating, d.cover, by(d)])) { c.innerHTML = cover; c.dataset.drawn = JSON.stringify([d.title, d.year, d.rating, d.cover, by(d)]); }
  $("#no").textContent = d.rating === null ? "Not rated" : num(d.rating); $("#no").className = d.rating === null ? "off" : "";
  $("#unrate").hidden = d.rating === null;
  if ($("#tonext")) $("#tonext").hidden = d.status !== "todo";      // only a work to discover can be queued
  $("#noown").textContent = d.owned.length ? "" : d.parts.some(p => p.owned) ? "Owned in part" : "Not owned";
  $$("[data-st]").forEach(b => b.setAttribute("aria-pressed", b.dataset.st === d.status));
  $$("[data-own]").forEach(b => b.setAttribute("aria-pressed", d.owned.includes(b.dataset.own)));
  $("#favorite").setAttribute("aria-pressed", d.favorite === true);
}
const changed = () => { if (sheet.ask) sheet.ask = null; paint(); foot(); };

function foot(error = "", settings = false){
  const s = sheet, off = s.busy ? "disabled" : "", b = (a, text, cls = "") => `<button class="btn ${cls}" id="b-${a}" data-a="${a}" ${off}>${text}</button>`;
  const line = s.ask === "delete" ? `<p>Delete “${esc(s.work.title)}” from your collection?</p>${b("keep", "Keep")}${b("delete", "Delete", "bad")}`
    : s.ask ? `<p>Your changes are not saved.</p>${b("keep", "Keep editing")}${b("drop", "Discard")}${s.stale ? "" : b("save", "Save", "go")}`
    : s.stale ? `<p class="mute">${dirty() ? "What you typed stays here until then." : ""}</p>${b("reload", "Reload", "go")}`
    : !s.work ? `<p class="mute">Not in your collection yet</p>${b("cancel", "Cancel")}${b("save", "Save", "go")}`
    : dirty() ? `<p>Unsaved changes</p>${b("undo", "Undo")}${b("save", "Save", "go")}`
    : `<p class="mute">Everything is saved</p>${b("askdel", "Delete…")}`;
  const why = error || s.stale;
  const html = (why ? `<p class="err" role="alert">${esc(why)}</p>${settings ? b("settings", "Open Settings") : ""}` : "") + line;
  // Never recreate an identical button: the click in progress would be lost.
  if (html !== footHtml) $("#df").innerHTML = footHtml = html;
  for (const x of $$("#plus, #refresh, #tonext")) x.disabled = !!s.busy;
}
// Puts the focus back when a redrawn or disabled button took it away.
function refocus(id){
  const now = document.activeElement;
  if (now && now !== document.body && now !== $("#dlg") && now.isConnected && !now.disabled) return;
  const to = id && document.getElementById(id);
  (to && !to.disabled ? to : $("#close")).focus({preventScroll:true, focusVisible:false});
}
function redraw(){
  const now = document.activeElement, id = now?.id, start = now?.selectionStart, end = now?.selectionEnd, y = $("#db").scrollTop;
  drawCard(); $("#db").scrollTop = y;
  const to = id && $("#dlg").contains(document.getElementById(id)) && document.getElementById(id);
  if (to && to !== document.activeElement) { to.focus({preventScroll:true}); if (typeof start === "number") to.setSelectionRange(start, end); }
}

function openSheet(work, d, note = ""){
  sheet = {work, base:work ? payload(work) : blank(d.kind), d:work ? payload(work) : d, ask:null, stale:"", busy:false, note, proposed:{}};
  drawCard(); $("#db").scrollTop = 0;
}
// Once the dialog is there: a hidden one keeps the scrolling of the card before.
function showSheet(){ $("#dlg").showModal(); $("#db").scrollTop = 0; }
function openWork(id, el = null){
  const w = works.find(x => x.id === id);
  if (!w) return toast("This work is no longer in your collection.");
  tip(); morph(el, () => { openSheet(w); showSheet(); $("#close").focus({focusVisible:false}); });
}
function openNew(d, note){ openSheet(null, d, note); showSheet(); (d.title ? $("#close") : $("#i-title")).focus({focusVisible:!d.title, preventScroll:true}); }

function leave(then){
  if (!dirty()) return then();
  if (!sheet.ask) sheet.back = document.activeElement?.id;
  sheet.ask = then; foot(); $("#b-keep").focus();
  $("#df").classList.remove("hot"); void $("#df").offsetWidth; $("#df").classList.add("hot");
}
// Closes the card and gives the focus back to its work, on the screen below.
function shut(id = sheet.work?.id){
  sheet = null; $("#dlg").close();
  const e = id && $$("main section:not([hidden]) [data-id]").find(x => x.dataset.id === id);
  if (e) (e.matches("tr") ? $("button", e) : e).focus({preventScroll:true});
  else if (id) $("#add").focus({preventScroll:true, focusVisible:false});      // hidden by the filters
}
function turn(n){ const i = shown.findIndex(w => w.id === sheet.work?.id); if (i >= 0) leave(() => openSheet(shown[(i + n + shown.length) % shown.length])); }

/* ---------- changes ---------- */
const CHANGED = "This card changed since it was opened. Reload it and try again.";
// Sends a change of the open card. Gives the answer, or nothing once the reason of a refusal is on screen.
async function change(body){
  const s = sheet, id = document.activeElement?.id;
  s.busy = true; foot();
  const r = await send(body);
  s.busy = false;
  if (sheet !== s) return null;                       // left meanwhile
  if (r.error) {
    // 409: this card is no longer the latest, except when it is the key of a site that is missing.
    const key = body.op === "refresh" && r.status === 409 && s.work.source === "Comic Vine" && !keys.comicvine;
    if (!key && (r.status === 409 || r.status === 404)) { s.stale = r.error; foot(); } else foot(r.error, key);
    refocus(id);
    return null;
  }
  return r;
}
// The saved card changed: takes it, with what was typed since `base` kept.
function follow(base, id){
  const s = sheet, now = works.find(w => w.id === s.work.id), was = s.work.rev;
  if (!now || (now.rev > was + 1 && dirty())) { s.stale = CHANGED; foot(); return refocus(id); }
  const mine = s.d;
  s.work = now; s.base = payload(now); s.d = merge(base, mine, s.base);
  redraw(); refocus(id);
}
async function save(){
  const s = sheet, then = typeof s.ask === "function" ? s.ask : null;
  if (s.busy || s.stale) return;
  s.ask = null; s.d.title = s.d.title.trim();
  if (!s.d.title) { foot("Give this work a title."); return $("#i-title").focus(); }
  const sentWork = structuredClone(s.d), r = await change(s.work ? {op:"save", id:s.work.id, rev:s.work.rev, work:sentWork} : {op:"add", work:sentWork});
  if (!r) return;
  if (!s.work) { pref.last = s.d.kind; keep(); closeFind(); shut(r.id); }
  else if (then && same(s.d, sentWork)) { s.base = s.d; then(); }
  else follow(sentWork);
  toast(`“${sentWork.title}” ${s.work ? "saved" : "added"}`);
}
async function remove(){
  const {id, rev, title} = sheet.work;
  sheet.ask = null;
  if (!await change({op:"delete", id, rev})) return;
  shut(); $("#add").focus({focusVisible:false}); toast(`“${title}” deleted`);
}
async function advance(op){
  const s = sheet, rev = s.work.rev, id = op === "step" ? "plus" : "refresh";
  if (!await change({op, id:s.work.id})) return;
  follow(s.base, id);
  if (op === "refresh" && !s.stale) toast(s.work.rev === rev ? `Nothing new on ${s.work.source}` : `Updated from ${s.work.source}`);
}
async function toggleNext(){
  const s = sheet, out = queue.includes(s.work.id);
  if (!await change({op:"next", id:s.work.id, ...(out ? {remove:true} : {})})) return;
  follow(s.base, "tonext");
  toast(out ? "Removed from up next" : "Added to up next");
}
async function reload(){
  const s = sheet, {data, error} = await ask();
  if (sheet !== s) return;
  if (error) return foot(error);
  apply(data);
  const now = works.find(w => w.id === s.work.id);
  if (now) { openSheet(now); $("#close").focus({focusVisible:false}); } else { shut(); toast("This work is no longer in your collection."); }
}
// Today is proposed when a work starts or ends; changing one's mind takes the proposal back.
function setStatus(status){
  const {d, base, proposed} = sheet; d.status = status;
  const offer = (f, on) => {
    if (on && d[f] === base[f] && (f === "finished" ? base.status !== "done" : !d[f])) { d[f] = today; proposed[f] = true; }
    else if (!on && proposed[f] && d[f] === today) d[f] = base[f];
    if (!on) proposed[f] = false;
    $("#i-" + f).value = d[f];
  };
  offer("started", status === "doing"); offer("finished", status === "done"); changed();
}
function addGenres(text, focus = true){
  const {d} = sheet;
  for (const g of text.split(",").map(x => x.trim()).filter(Boolean)) if (!d.genres.some(x => fold(x) === fold(g))) d.genres.push(g);
  drawGenres(focus);
}
function drawGenres(focus = true){ $("#genres").innerHTML = tokens(sheet.d); if (focus) $("#i-genres").focus(); changed(); }
function drawParts(focus){ $("#parts").innerHTML = partRows(sheet.d); $(focus)?.focus(); changed(); }

/* ---------- events of the card, bound by culture.js once everything is loaded ---------- */
function bindCard(){
  const dlg = $("#dlg"), db = $("#db");
  $("#close").onclick = () => leave(shut);
  $("#prev").onclick = () => turn(-1); $("#next").onclick = () => turn(1);
  dlg.addEventListener("cancel", e => { e.preventDefault(); leave(shut); });
  dlg.addEventListener("pointerdown", e => { if (e.target === dlg && e.clientX < dlg.getBoundingClientRect().left) leave(shut); });
  dlg.addEventListener("close", () => ($("#find[open]") || document.body).append($("#toast")));
  $("#df").onclick = e => {
    const a = e.target.dataset.a, s = sheet;
    if (a === "save") save(); else if (a === "delete") remove(); else if (a === "reload") reload();
    else if (a === "cancel") leave(shut); else if (a === "settings") tell("culture:settings");
    else if (a === "askdel") { s.ask = "delete"; foot(); $("#b-keep").focus(); }
    else if (a === "keep") { const id = s.ask === "delete" ? "b-askdel" : s.back; s.ask = null; foot(); refocus(id); }
    else if (a === "undo") { s.d = structuredClone(s.base); s.proposed = {}; redraw(); refocus(); }
    else if (a === "drop") { const then = s.ask; s.ask = null; s.d = s.base; then(); }
  };
  db.addEventListener("input", e => {
    const i = e.target, {d} = sheet;
    if (i.dataset.set) {
      const [a, b] = i.dataset.set.split("."), to = i.dataset.part ? d.parts[i.dataset.part] : b ? d[a] : d;
      to[b || a] = READ[i.dataset.as](i.value);
      if (i.id === "i-unit") $("#parts").innerHTML = partRows(d);
      changed();
    } else if (i.dataset.check) { d.parts[i.dataset.part].owned = i.checked; changed(); }
    else if (i.id === "i-rating") { d.rating = Number(i.value); changed(); }
    // A suggestion picked in the list arrives whole.
    else if (i.id === "i-genres" && (i.value.includes(",") || e.inputType === "insertReplacementText" || e.inputType === undefined)) addGenres(i.value);
  });
  db.addEventListener("change", e => { if (e.target.id === "i-genres" && e.target.isConnected && e.target.value.trim()) addGenres(e.target.value, false); });
  db.addEventListener("keydown", e => {
    const i = e.target, {d} = sheet;
    if (i.id === "i-genres") {
      if (e.key === "Enter" && i.value.trim()) { e.preventDefault(); addGenres(i.value); }
      else if (e.key === "Backspace" && !i.value && d.genres.length) { d.genres.pop(); drawGenres(); }
    } else if (e.key === "Enter" && i.matches("input[data-set]") && (dirty() || !sheet.work)) save();
  });
  db.addEventListener("click", e => {
    const t = e.target.closest("button"); if (!t) return; const s = t.dataset, {d} = sheet;
    if (t.id === "chg") openPick();
    else if (s.pic) keepPicture({url:pictures[s.pic].image || pictures[s.pic].picture});
    else if (t.id === "nopic") { d.cover = ""; $("#pick").hidden = true; changed(); $("#chg").focus(); }
    else if (s.settings !== undefined) tell("culture:settings");
    else if (t.id === "plus") advance("step");
    else if (t.id === "refresh") advance("refresh");
    else if (t.id === "tonext") toggleNext();
    else if (t.id === "favorite") { d.favorite = !d.favorite; changed(); }
    else if (t.id === "unrate") { d.rating = null; $("#i-rating").value = 0; changed(); $("#i-rating").focus(); }
    else if (t.id === "addpart") { d.parts.push({number:Math.max(0, ...d.parts.map(p => Number(p.number) || 0)) + 1, title:"", episodes:null, rating:null, owned:false}); drawParts(`#p-${d.parts.length - 1}-title`); }
    else if (s.unpart) { d.parts.splice(s.unpart, 1); drawParts("#addpart"); }
    else if (s.ungenre) { d.genres.splice(s.ungenre, 1); drawGenres(); }
    else if (s.st) setStatus(s.st);
    else if (s.own) { const on = new Set(d.owned); on.has(s.own) ? on.delete(s.own) : on.add(s.own); d.owned = choices.formats[d.kind].filter(f => on.has(f)); changed(); }
  });
  $("#fclose").onclick = closeFind;
  $("#find").addEventListener("cancel", e => { e.preventDefault(); closeFind(); });
  $("#find").addEventListener("pointerdown", e => { if (e.target === e.currentTarget && e.clientX < e.currentTarget.getBoundingClientRect().left) closeFind(); });
  $("#find").addEventListener("close", () => document.body.append($("#toast")));
  $("#find").addEventListener("submit", e => { e.preventDefault(); search(); });
  $("#find").addEventListener("click", e => {
    const t = e.target.closest("button"); if (!t) return; const s = t.dataset;
    if (s.type) { finding = s.type; asked++; hits = []; drawFind($("#fq")?.value); $("#fq").focus(); }
    else if (s.found) choose(hits[s.found]);
    else if (s.settings !== undefined) tell("culture:settings");
    else if (t.id === "byhand") { const {query, year} = readQuery($("#fq").value); asked++; say("#fmsg"); openNew({...blank(finding), title:query, year}); }
  });
}

/* ---------- looking a work up ---------- */
// asked: the number of the last request; an answer to an earlier one is ignored. hits: the results on screen.
let finding = "", asked = 0, hits = [];

// "Dune (2021)" or "Dune 2021": the year is taken out. "1984", "Room 1408" or "Blade Runner 2049" stay titles.
function readQuery(text){
  const t = text.trim(), [, a, y] = t.match(/^(.+?)\s*\((\d{4})\)$/) || [], [, b, z] = t.match(/^(.+?)\s+(\d{4})$/) || [];
  if (a && y >= 1000 && y <= 2100) return {query:a, year:Number(y)};
  if (b && z >= 1800 && z <= Number(today.slice(0, 4)) + 2) return {query:b, year:Number(z)};
  return {query:t, year:null};
}
// The same card of the same site, or the same title unless both years are known and differ.
const already = (kind, hit) => works.some(w => w.kind === kind && ((w.source === hit.source && w.source_id === hit.source_id)
  || (fold(w.title) === fold(hit.title) && (!w.year || !hit.year || Math.abs(w.year - hit.year) < 2))));
// A line about the search: what goes on, or why it failed. Status 409 on a lookup is a missing key.
function say(where, text = "", failed = null){
  const at = $(where); if (!at) return;
  at.innerHTML = !text ? "" : failed ? `<p class="err" role="alert">${esc(text)}</p>${failed.status === 409 ? '<button type="button" class="btn" data-settings>Open Settings</button>' : ""}` : `<p class="mute" role="status">${esc(text)}</p>`;
}
const remote = (address, cls = "") => `<span class="thumb ${cls}">${/^https:\/\//.test(address) ? `<img src="${esc(address)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ""}</span>`;

function openFind(){
  tip(); finding = pref.kind || pref.last; hits = []; asked++;
  if (!KIND[finding]) finding = "";
  drawFind(); $("#find").showModal();
  $(finding ? "#fq" : "[data-type]").focus();
}
function closeFind(){ asked++; $("#find").close(); }
function drawFind(typed = ""){
  // An album is found by its title, its artist or both.
  const [asked, example] = finding === "music" ? ["Title or artist", "Kind of Blue, Miles Davis, or both"] : ["Title", "With its year if you know it: Dune (2021)"];
  $("#fb").innerHTML = `<div class="stack"><div class="f"><span>What are you adding?</span><div class="seg wrap" role="group" aria-label="Type of work">${toggles("type", Object.entries(KIND).map(([k, x]) => [k, x.one]), v => v === finding)}</div></div>
  ${finding ? `<form class="f"><label for="fq">${asked}</label><div class="ask"><input class="field" id="fq" value="${esc(typed)}" maxlength="300" autocomplete="off" placeholder="${example}"><button class="btn go">Search</button></div></form><div class="say" id="fmsg"></div><div id="hits"></div>` : ""}</div>`;
  $("#ff").innerHTML = finding ? '<p class="mute">Not online, or in a hurry?</p><button class="btn" id="byhand">Write it myself</button>' : '<p class="mute">Choose a type first</p>';
}
function drawHits(){
  $("#hits").innerHTML = hits.map((h, i) => `<button type="button" class="hit" data-found="${i}">${remote(h.picture, shape(finding))}<span><b>${esc(h.title)}</b>${h.year ? ` <span>${esc(h.year)}</span>` : ""}<br>${[h.by, h.detail].filter(Boolean).map(x => `<span class="mute">${esc(x)}</span><br>`).join("")}<small class="mute">${esc(h.source)}</small>${already(finding, h) ? '<em>Already in your collection</em>' : ""}</span></button>`).join("");
}
async function search(){
  const {query, year} = readQuery($("#fq").value), mine = ++asked;
  hits = []; drawHits();
  if (!query) return say("#fmsg", "Enter a title to search.", {});
  say("#fmsg", "Searching…");
  const r = await send({op:"search", kind:finding, query, year});
  if (mine !== asked) return;
  if (r.error) return say("#fmsg", r.error, r);
  hits = r.items; drawHits();
  say("#fmsg", hits.length ? "" : "Nothing found. Check the spelling, or write it yourself.");
}
async function choose(hit){
  const mine = ++asked;
  // The line sits above the results: brought into view, or a click far down would seem to do nothing.
  const told = (...line) => { say("#fmsg", ...line); $("#fmsg").scrollIntoView({block:"nearest"}); };
  told(`Opening “${hit.title}”…`);
  const r = await send({op:"details", kind:finding, source:hit.source, source_id:hit.source_id});
  if (mine !== asked) return;
  if (r.error) return told(r.error, r);
  say("#fmsg"); openNew(r.work, r.warning);       // the results stay below, for another choice
}

/* ---------- another picture for the open card, kept once the card is saved ---------- */
let picking = 0, pictures = [];
function openPick(){
  const p = $("#pick"), {d} = sheet;
  if (!p.hidden) { p.hidden = true; picking++; return; }
  p.hidden = false;
  p.innerHTML = `<form><input class="field" id="pq" value="${esc(d.title)}" maxlength="300" aria-label="Title to search" autocomplete="off"><button class="btn">Search</button></form><div class="say" id="pmsg"></div><div class="found" id="pics"></div>
    <div class="quick"><label class="link" id="pl" tabindex="0">Choose an image<input type="file" id="pf" class="sr" tabindex="-1" accept="image/jpeg,image/png,image/webp"></label>${d.cover ? '<button type="button" class="link" id="nopic">Remove picture</button>' : ""}</div>`;
  $("form", p).onsubmit = e => { e.preventDefault(); findPictures(); };
  $("#pl").onkeydown = e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); $("#pf").click(); } };
  $("#pf").onchange = e => { const file = e.target.files[0]; if (file) upload(file); };
  if (d.title.trim()) findPictures();
}
async function findPictures(){
  const s = sheet, mine = ++picking, query = $("#pq").value.trim();
  $("#pics").innerHTML = "";
  if (!query) return say("#pmsg", "Enter a title to search.", {});
  say("#pmsg", "Searching…");
  const r = await send({op:"search", kind:s.d.kind, query, year:typeof s.d.year === "number" ? s.d.year : null});
  if (sheet !== s || mine !== picking) return;
  if (r.error) return say("#pmsg", r.error, r);
  pictures = r.items;       // not hits: a search may be open below this card
  const list = pictures.map((h, i) => h.picture || h.image ? `<button type="button" data-pic="${i}">${remote(h.picture || h.image, shape(sheet.d.kind))}<b>${esc(h.title)}</b><br>${esc([h.year, h.source].filter(Boolean).join(", "))}</button>` : "").join("");
  $("#pics").innerHTML = list; say("#pmsg", list ? "" : "No picture found. Try another title, or choose an image.");
}
async function upload(file){
  if (file.size > 8e6) return say("#pmsg", "This picture is over 8 MB. Choose a smaller one.", {});
  const url = await new Promise(done => { const r = new FileReader(); r.onload = () => done(r.result); r.onerror = () => done(""); r.readAsDataURL(file); });
  if (sheet && $("#pmsg")) keepPicture({data:url.split(",")[1] || ""});
}
async function keepPicture(from){
  const s = sheet, mine = ++picking;
  say("#pmsg", "Getting the picture…");
  const r = await send({op:"picture", ...from});
  if (sheet !== s || mine !== picking) return;
  if (r.error) return say("#pmsg", r.error, r);
  s.d.cover = r.cover; $("#pick").hidden = true; changed(); $("#chg").focus();
}
