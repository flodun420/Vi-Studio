// Culture Corn: "Paste a list". Titles are read, matched one after the other, checked, then added at once.
// Loaded before culture.js, whose helpers and data it uses once the page runs.

/* ---------- reading the lines ---------- */
// "- Dune (2021) 8/10": a list mark, then the title, a year only in brackets, a rating only out of 10 at the end.
function parseList(text){
  const read = new Map();
  for (const line of String(text).split("\n").map(x => x.trim()).filter(Boolean)) {
    let title = line.replace(/^(?:[-*•–]\s+|\d{1,3}[.)]\s+)/, ""), year = null, rating = null;
    const [, before, score] = title.match(/^(.+?)\s+(\d{1,2}(?:[.,]\d)?)\s*\/\s*10$/) || [];
    const value = Number(score?.replace(",", "."));
    if (before && value <= 10 && value * 2 % 1 === 0) { rating = value; title = before.replace(/(\s+[-–—:|]|\s*[,;])$/, ""); }
    const [, name, y] = title.match(/^(.+?)\s*\((\d{4})\)$/) || [];
    if (name && y >= 1000 && y <= 2100) { title = name; year = Number(y); }
    const key = `${fold(title)}|${year}`;
    if (!read.has(key)) read.set(key, {line, title, year, rating});
  }
  return [...read.values()];
}

/* ---------- the list on screen ---------- */
// kind, status, owned: what the whole list gets. rows: one per title read. error: why nothing goes on.
// asking: what to do once the rows are dropped. A new object each time, so an answer for an old list is ignored.
let pasted = null;
const MOST = 100, SURE = .86;
const freshList = (kind, status = "done", owned = []) => ({kind, status, owned, rows:[], searching:false, adding:false, said:"", error:null, asking:null});
const freshRow = read => ({...read, state:"wait", hits:[], pick:null, sure:true, on:false, open:false, added:false, error:"", addError:"", warning:""});
// No other row of the list can be searched: the key, the vault, the daily limit or Vi Studio itself.
const blocksAll = r => !r.status || [409, 428, 503].includes(r.status) || /daily limit|refused the key/.test(r.error);
const sameHit = (a, b) => a && b && a.source === b.source && a.source_id === b.source_id;
// Why a row is not ticked by itself: "collection", "list" or "".
function known(row){
  if (already(pasted.kind, row.pick || {title:row.title, year:row.year})) return "collection";
  return pasted.rows.slice(0, pasted.rows.indexOf(row)).some(r => sameHit(r.pick, row.pick)) ? "list" : "";
}
function choosePick(row, hit){
  row.pick = hit; row.on = !known(row);
  for (const r of pasted.rows.slice(pasted.rows.indexOf(row) + 1)) if (sameHit(r.pick, hit)) r.on = false;
}
const toAdd = () => pasted.rows.filter(r => r.on && !r.added);
// Leaving would lose something: rows never added, or some still ticked or in trouble.
function bulkDirty(){
  const rows = pasted?.rows || [], left = rows.filter(r => !r.added);
  return left.length > 0 && (left.length === rows.length || left.some(r => r.on || r.error || r.addError));
}

/* ---------- drawing ---------- */
// Only what changed is redrawn, so that a click in progress is not lost and the focus stays.
function put(el, html){
  if (el.html === html) return;
  const id = el.contains(document.activeElement) && document.activeElement.id;
  el.innerHTML = el.html = html;
  if (id) document.getElementById(id)?.focus({preventScroll:true});
}
function matchText(row){
  const bad = text => `<span class="err">${esc(text)}</span>`;
  if (row.added) return `<b>Added</b>${row.warning ? ` <span class="mute">${esc(row.warning)}</span>` : ""}`;
  const failed = row.addError ? bad(row.addError) : "";
  if (row.state === "wait") return '<span class="mute">Waiting…</span>';
  if (row.state === "now") return '<span class="mute">Searching…</span>';
  // Ticked all the same, a row never searched is added with its title alone.
  const alone = row.on ? '<span class="mute">: only the title is kept</span>' : "";
  if (row.state === "failed") return bad(row.error) + failed;
  if (row.state === "skipped") return `<span class="mute">Not searched</span>${alone}${failed}`;
  const p = row.pick, why = known(row);
  const text = p ? esc([p.title, p.year, p.by || p.detail].filter(Boolean).join(", "))
    : `<span class="mute">${row.hits.length ? "Only the title is kept" : "No match: only the title is kept"}</span>`;
  const note = why === "collection" ? "Already in your collection" : why === "list" ? "Same work as a line above" : p && !row.sure ? "Check this one" : "";
  return text + (note ? `<em>${note}</em>` : "") + failed;
}
function altList(row, i){
  const off = pasted.adding ? "disabled" : "";
  return `<div class="alts">${row.hits.map((h, j) => sameHit(h, row.pick) ? "" : `<button type="button" class="hit" id="bm-${i}-${j}" data-alt="${i}" data-hit="${j}" ${off}>${remote(h.picture, shape(pasted.kind))}<span><b>${esc(h.title)}</b>${h.year ? ` ${esc(h.year)}` : ""}<br>${[h.by, h.detail].filter(Boolean).map(x => `<span class="mute">${esc(x)}</span><br>`).join("")}<small class="mute">${esc(h.source)}</small></span></button>`).join("")}
    ${row.pick ? `<button type="button" class="btn" id="bm-${i}-title" data-alt="${i}" data-hit="-1" ${off}>Only the title</button>` : ""}</div>`;
}
function rowHtml(row, i){
  const busy = pasted.adding, waits = row.state === "wait" || row.state === "now";
  const retry = !row.added && (row.addError || row.state === "failed");
  const others = !row.added && row.state === "found" && row.hits.length;
  return `<input type="checkbox" id="bc-${i}" data-tick="${i}" aria-label="Add ${esc(row.title)}" ${row.on && !row.added ? "checked" : ""} ${busy || waits || row.added ? "disabled" : ""}>
    <span class="typed"><b>${esc(row.title)}${row.year ? ` (${row.year})` : ""}</b>${row.rating === null ? "" : `<span class="mute">${num(row.rating)}/10</span>`}</span>
    <span class="match">${matchText(row)}</span>
    <span class="acts">${retry ? `<button type="button" class="btn" id="br-${i}" data-retry="${i}" ${busy || (row.addError && pasted.searching) ? "disabled" : ""}>Retry</button>` : ""}
    ${others ? `<button type="button" class="link" id="bo-${i}" data-others="${i}" aria-expanded="${row.open}" ${busy ? "disabled" : ""}>Other matches</button>` : ""}</span>
    ${row.open && others ? altList(row, i) : ""}`;
}
function drawFoot(){
  const s = pasted, foot = $("#bf"), n = toAdd().length;
  foot.hidden = !s.rows.length;
  put(foot, s.asking ? '<p>This list is not added yet.</p><button class="btn" id="bkeep">Keep editing</button><button class="btn" id="bdrop">Discard</button>'
    : `<p class="mute" role="status">${esc(s.adding ? "Adding…" : s.said)}</p><button class="btn go" id="badd" ${s.adding || s.searching || !n ? "disabled" : ""}>Add ${plural(n)}</button>`);
}
function drawBulk(){
  const s = pasted, has = s.rows.length > 0, find = $("#bfind");
  $("#blist").readOnly = has;
  $("#btype").value = s.kind; $("#btype").disabled = has;
  $("#bstatus").value = s.status; $("#bstatus").disabled = s.adding;
  put($("#bowned"), toggles("bown", choices.formats[s.kind].map(f => [f, f]), v => s.owned.includes(v)));
  find.textContent = has ? "Edit the list" : "Find matches"; find.classList.toggle("go", !has); find.disabled = s.adding;
  $("#bdates").hidden = !has || s.status !== "done";
  const done = s.rows.filter(r => r.state === "found" || r.state === "failed").length;
  $("#bcount").textContent = has ? `${done} of ${s.rows.length} searched${s.searching ? "…" : ""}` : "";
  $("#bstop").hidden = !s.rows.some(r => r.state === "wait");
  $("#brest").hidden = s.searching || s.adding || !s.rows.some(r => r.state === "skipped");
  const msg = $("#bmsg"), failed = JSON.stringify(s.error);
  if (msg.failed !== failed) { msg.failed = failed; say("#bmsg", s.error?.error, s.error); }
  const list = $("#brows");
  while (list.children.length > s.rows.length) list.lastChild.remove();
  s.rows.forEach((row, i) => put(list.children[i] || list.appendChild(document.createElement("li")), rowHtml(row, i)));
  drawFoot();
  // A button that was pressed may be hidden or disabled by now: the keyboard stays in the window.
  const at = document.activeElement;
  if ($("#bulk").open && (at === document.body || at.disabled)) $("#bclose").focus({preventScroll:true, focusVisible:false});
}

/* ---------- opening and leaving ---------- */
function openBulk(kind){
  tip(); pasted = freshList(KIND[kind] ? kind : KIND[pref.kind] ? pref.kind : KIND[pref.last] ? pref.last : "film");
  $("#blist").value = "";
  $("#btype").innerHTML = Object.entries(KIND).map(([k, x]) => option(k, x.many)).join("");
  $("#bstatus").innerHTML = Object.entries(choices.statuses).map(([k, x]) => option(k, x)).join("");
  drawBulk(); $("#bulk").showModal(); $("#blist").focus();
}
function shutBulk(){
  pasted = null; $("#bulk").close();
  $("#add").focus({preventScroll:true, focusVisible:false});
}
function leaveBulk(then = shutBulk){
  if (!bulkDirty()) return then();
  pasted.asking = then; drawFoot(); $("#bkeep").focus();
  $("#bf").classList.remove("hot"); void $("#bf").offsetWidth; $("#bf").classList.add("hot");
}
// Back to the text, which is still there.
function editList(){
  pasted = freshList(pasted.kind, pasted.status, pasted.owned);
  drawBulk(); $("#blist").focus();
}

/* ---------- searching: one title at a time, in the order of the list ---------- */
function findMatches(){
  const read = parseList($("#blist").value);
  const why = !read.length ? "Paste at least one title." : read.length > MOST ? `${MOST} titles at most. Paste the rest afterwards.` : "";
  pasted.error = why ? {error:why} : null;
  if (!why) pasted.rows = read.map(freshRow);
  why ? drawBulk() : runSearch();
}
async function runSearch(){
  const s = pasted;
  if (s.searching) return drawBulk();       // the running search takes the waiting rows
  s.searching = true; s.error = null; s.said = "";
  for (let row; (row = s.rows.find(r => r.state === "wait")); ) {
    row.state = "now"; drawBulk();
    const r = await ask({op:"search", kind:s.kind, query:row.title, year:row.year});
    if (pasted !== s) return;
    if (r.data) {
      row.state = "found"; row.hits = r.data.items;
      row.sure = !row.hits.length || row.hits[0].score >= SURE;
      choosePick(row, row.hits[0] || null);
    } else if (blocksAll(r)) {
      s.error = r; row.state = "skipped";
      for (const x of s.rows) if (x.state === "wait") x.state = "skipped";
    } else { row.state = "failed"; row.error = r.error; }
  }
  s.searching = false; drawBulk();
}

/* ---------- adding ---------- */
// One work: its card from the site when a match is kept, else the title alone. No date is made up.
async function addOne(s, row){
  let work = {...blank(s.kind), title:row.title, year:row.year}, warning = "";
  if (row.pick) {
    const r = await ask({op:"details", kind:s.kind, source:row.pick.source, source_id:row.pick.source_id});
    if (!r.data) return r;
    ({work, warning} = r.data);
  }
  if (pasted !== s) return {};          // dropped meanwhile: nothing more is sent
  const r = await ask({op:"add", work:payload({...work, status:s.status, rating:row.rating, owned:[...s.owned], started:"", finished:""})});
  return r.data ? {data:r.data, warning} : r;
}
async function addRows(rows){
  const s = pasted;
  if (s.adding || s.searching || !rows.length) return;
  s.adding = true; s.asking = null;
  let last = null, added = 0;
  for (const row of rows) {
    if (pasted !== s) break;
    row.addError = ""; row.open = false; drawBulk();
    const r = await addOne(s, row);
    if (r.data) { last = r.data; added++; row.added = true; row.warning = r.warning; }
    else if (r.error) row.addError = r.error;
    if (pasted === s) drawBulk();
  }
  if (last) { apply(last); tell("culture:changed"); }        // once for the whole list
  if (pasted !== s) return;
  s.adding = false; s.said = added ? `${plural(added)} added.` : "Nothing was added.";
  drawBulk();
}

/* ---------- events, bound by culture.js once everything is loaded ---------- */
function bindBulk(){
  const dlg = $("#bulk");
  $("#fpaste").onclick = () => { const kind = finding; closeFind(); openBulk(kind); };
  dlg.addEventListener("cancel", e => { e.preventDefault(); leaveBulk(); });
  dlg.addEventListener("pointerdown", e => { if (e.target === dlg && e.clientX < dlg.getBoundingClientRect().left) leaveBulk(); });
  $("#btype").onchange = e => { pasted.kind = e.target.value; pasted.owned = pasted.owned.filter(f => choices.formats[pasted.kind].includes(f)); drawBulk(); };
  $("#bstatus").onchange = e => { pasted.status = e.target.value; drawBulk(); };
  dlg.addEventListener("change", e => {
    const i = e.target.dataset.tick;
    if (i !== undefined) { pasted.rows[i].on = e.target.checked; pasted.said = ""; drawBulk(); }
  });
  dlg.addEventListener("click", e => {
    const t = e.target.closest("button"); if (!t) return; const s = t.dataset;
    if (t.id === "bclose") leaveBulk();
    else if (t.id === "bfind") pasted.rows.length ? leaveBulk(editList) : findMatches();
    else if (t.id === "bstop") { for (const r of pasted.rows) if (r.state === "wait") r.state = "skipped"; drawBulk(); }
    else if (t.id === "brest") { for (const r of pasted.rows) if (r.state === "skipped") r.state = "wait"; runSearch(); }
    else if (t.id === "badd") addRows(toAdd());
    else if (t.id === "bkeep") { pasted.asking = null; drawFoot(); $("#bclose").focus(); }
    else if (t.id === "bdrop") pasted.asking();
    else if (s.settings !== undefined) tell("culture:settings");
    else if (s.bown) {
      if (pasted.adding) return;
      const on = new Set(pasted.owned); on.has(s.bown) ? on.delete(s.bown) : on.add(s.bown);
      pasted.owned = choices.formats[pasted.kind].filter(f => on.has(f)); drawBulk();
    } else if (s.retry) {
      const row = pasted.rows[s.retry];
      if (row.addError) addRows([row]); else { row.state = "wait"; row.error = ""; runSearch(); }
    } else if (s.others) { const row = pasted.rows[s.others]; row.open = !row.open; drawBulk(); }
    else if (s.alt) {
      const row = pasted.rows[s.alt];
      choosePick(row, row.hits[s.hit] || null); row.sure = true; row.open = false; pasted.said = "";
      drawBulk(); $(`#bo-${s.alt}`).focus();
    }
  });
}
