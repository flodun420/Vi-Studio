// Culture Corn: the views of the window besides the collection. Loaded before culture.js, whose helpers and data
// they use once the page runs; their events are bound by bindViews(), which culture.js calls at its end.
// Each view fills `shown`, which Previous and Next follow in the card.

/* ---------- changes made from a view ---------- */
// One change at a time. typed: the pages typed and not saved, as {rev, text} of each book.
let sending = false, typed = {};

// A refusal is written where it happened; nothing is reloaded unless asked.
function refused(control, r){
  const at = $(".say", control.closest("[data-line]") || control.closest("section")) || $(".say", control.closest("section"));
  at.innerHTML = `<p class="err" role="alert">${esc(r.error)}</p>${r.status === 409 || r.status === 404 ? '<button class="btn" data-key="reload">Reload</button>' : ""}`;
}
// A view is redrawn whole: the control in use is found again by its line and its data-key. When the line is gone,
// the one that took its place takes over, then the title of the view.
function keepFocus(view, key, line, at){
  const now = document.activeElement;
  if (sheet || view.hidden || (now && now !== document.body && !view.contains(now))) return;
  const rows = $$("[data-line]", view), row = rows.find(r => r.dataset.line === line) || rows[Math.min(at, rows.length - 1)];
  const usable = selector => row && $$(selector, row).find(c => !c.disabled);
  const arrows = key === "earlier" || key === "later" ? "[data-key=earlier],[data-key=later]" : "[data-key]";
  (usable(`[data-key="${key}"]`) || usable(arrows) || $("h1", view)).focus();
}
// Sends the change of a control, or reloads when there is no change to send. True when it was done.
async function act(control, body, said = ""){
  if (sending) return false;
  const view = control.closest("section"), line = control.closest("[data-line]")?.dataset.line;
  const at = $$("[data-line]", view).findIndex(r => r.dataset.line === line), had = view.contains(document.activeElement);
  const key = control.dataset.key;
  $$(".say", view).forEach(s => s.innerHTML = "");
  sending = true;
  const r = await send(body);
  sending = false;
  if (r.error) { refused(control, r); return false; }
  if (had) keepFocus(view, key, line, at);
  if (said) toast(said);
  return true;
}
const workOf = el => works.find(w => w.id === el.closest("[data-line]")?.dataset.line);

/* ---------- in progress ---------- */
// How far along, out of what, counted in what: nothing when the end is not known.
function reached(w){
  const f = w.fields;
  if (w.kind === "book") return f.pages ? [f.page, f.pages, "page"] : null;
  if (w.kind === "comic") return f.total ? [Math.min(f.reached, f.total), f.total, f.unit === "Issue" ? "issue" : "volume"] : null;
  if (w.kind !== "series") return null;
  const known = w.parts.filter(p => p.episodes), season = f.season || Math.min(...known.map(p => p.number));
  const current = known.find(p => p.number === season);
  if (!current) return null;
  const before = known.filter(p => p.number < season).reduce((n, p) => n + p.episodes, 0);
  return [before + Math.min(f.episode, current.episodes), known.reduce((n, p) => n + p.episodes, 0), "episode"];
}
const pageTyped = w => typed[w.id]?.rev === w.rev ? typed[w.id].text : String(w.fields.page);
function actions(w){
  const name = `<span class="sr">, ${esc(called(w))}</span>`;
  const finish = `<button class="btn" data-key="finish">Mark finished${name}</button>`;
  if (w.kind === "book") return `<form class="paged" novalidate><label for="pg-${esc(w.id)}">Page<span class="sr"> of ${esc(called(w))}</span></label><input class="field" id="pg-${esc(w.id)}" data-key="page" inputmode="numeric" autocomplete="off" value="${esc(pageTyped(w))}"><button class="btn go" data-key="save">Save page${name}</button></form>${finish}`;
  if (w.step) return `<button class="btn go" data-key="plus">${esc(w.step)}${name}</button>`;
  return w.fields.airing === "Running" ? '<span class="mute">Up to date</span>' : finish;
}
function nowLine(w){
  const far = reached(w);
  return `<li class="now" data-line="${esc(w.id)}" style="${kindColor(w.kind)}">
  <button class="what" data-id="${esc(w.id)}" data-key="open" data-notip>${box(w)}<span><b>${esc(w.title)}</b><small>${esc([KIND[w.kind].one, w.year, w.progress].filter(Boolean).join(" · "))}</small></span></button>
  <div class="meter">${far ? `<progress value="${esc(far[0])}" max="${esc(far[1])}" aria-label="Progress of ${esc(called(w))}"></progress><small class="mute">${num(far[0])} of ${plural(far[1], far[2])}</small>` : ""}</div>
  <div class="do">${actions(w)}</div><div class="say"></div></li>`;
}
function progressView(){
  shown = inKind().filter(w => w.status === "doing").sort((a, b) => b.updated - a.updated);
  $("#now").innerHTML = shown.length ? `<ul class="lines">${shown.map(nowLine).join("")}</ul>` : '<div class="none"><p>Nothing in progress.</p></div>';
}
async function savePage(control){
  const w = workOf(control), text = $("input", control.closest("form")).value.trim(), page = Number(text);
  const wrong = !/^\d+$/.test(text) ? "Page must be a whole number from 0 to 100,000."
    : w.fields.pages && page > w.fields.pages ? "The page reached is past the last page." : "";
  if (wrong) return refused(control, {error:wrong});
  if (await act(control, {op:"page", id:w.id, page}, `“${w.title}”: page ${num(page)} saved`)) delete typed[w.id];
}
const pagesDirty = () => works.some(w => w.kind === "book" && pageTyped(w) !== String(w.fields.page));

/* ---------- up next ---------- */
function nextView(){
  shown = queue.map(id => works.find(w => w.id === id)).filter(w => w && (!pref.kind || w.kind === pref.kind));
  $("#v-next .say").innerHTML = "";
  // Each arrow holds the place its work would take in the whole queue: the one of its neighbour on screen.
  const arrow = (w, other, key, mark) => `<button class="btn" data-key="${key}" data-at="${other ? queue.indexOf(other.id) : ""}"${other ? "" : " disabled"}><span aria-hidden="true">${mark}</span><span class="sr">Move ${esc(called(w))} ${key}</span></button>`;
  const turnOf = (w, i) => `<div class="turn" draggable="true" data-line="${esc(w.id)}" data-turn="${queue.indexOf(w.id) + 1}">${card(w)}<div class="moves">${arrow(w, shown[i-1], "earlier", "←")}${arrow(w, shown[i+1], "later", "→")}</div><button class="btn out" data-key="remove">Remove<span class="sr"> ${esc(called(w))} from up next</span></button></div>`;
  $("#upnext").innerHTML = shown.length ? `<div data-rove><div class="covers queue">${shown.map(turnOf).join("")}</div></div>` : '<div class="none"><p>Nothing up next. Add works from their card.</p></div>';
  rove($("#upnext"));
}

/* ---------- timeline ---------- */
// Finished once: said so by its status or by a date. Without a date it goes to No date, never to this year.
const finished = w => w.status === "done" || w.finished !== "";
let axis = "finished";

function timelineView(){
  const past = axis === "finished", mine = past ? inKind().filter(finished) : inKind();
  const yearOf = w => past ? finishedYear(w) : String(w.year || "");
  // The first type at the foot of each column, in the order of the legend.
  const order = w => Object.keys(KIND).indexOf(w.kind), stack = list => list.sort((a, b) => order(b) - order(a) || cmp(a.title, b.title));
  const years = [...new Set(mine.map(yearOf).filter(Boolean))].sort();
  const columns = years.map(y => [y, stack(mine.filter(w => yearOf(w) === y))]), undated = stack(mine.filter(w => !yearOf(w)));
  shown = [...columns.flatMap(c => c[1]), ...undated];
  const block = w => `<button class="block ${w.status === "todo" ? "todo" : ""}" style="${kindColor(w.kind)}" data-id="${esc(w.id)}" tabindex="-1" aria-label="${label(w)}"></button>`;
  // A year without anything takes no column: the gap says that time passed.
  const column = ([y, list], i) => `<div class="col${i && y - years[i-1] > 1 ? " jump" : ""}" data-year="${esc(y)}"><div class="top">${list.length}</div>${list.map(block).join("")}<div class="lab">${esc(y)}</div></div>`;
  const best = [...columns].sort((a, b) => b[1].length - a[1].length || cmp(b[0], a[0]))[0];
  $("#th").textContent = best ? past ? `${best[0]}, your biggest year: ${plural(best[1].length)} finished` : `${best[0]}, the most common release year: ${plural(best[1].length)}`
    : mine.length ? "No dated work yet" : past ? "Nothing finished yet" : "No work yet";
  $$("#axis button").forEach(b => b.setAttribute("aria-pressed", b.dataset.axis === axis));
  const legend = Object.entries(KIND).filter(([k]) => mine.some(w => w.kind === k)).map(([k, x]) => `<span><i style="${kindColor(k)}"></i>${x.many}</span>`).join("");
  $("#tl").innerHTML = mine.length ? `<div data-rove>${years.length ? `<div class="colsbox"><div class="cols">${columns.map(column).join("")}</div></div>` : ""}
    ${undated.length ? `<div class="undated" data-year="none"><h2>No date <span class="mute">${plural(undated.length)}</span></h2><div>${undated.map(block).join("")}</div></div>` : ""}</div><div class="key">${legend}</div>` : "";
  $("#tl").hidden = !mine.length;
  rove($("#tl"));
}

/* ---------- stats ---------- */
// A section without data is left out, never filled with zeros.
function statsView(){
  const all = inKind(), done = all.filter(finished);
  const part = (title, body, width = "w4") => `<section class="${width}"><h2>${title}</h2>${body}</section>`;
  // Rows: [name, how many, color]. The number is written beside each bar.
  const bars = rows => { const most = Math.max(...rows.map(r => r[1]));
    return rows.map(([name, n, color = ""]) => `<div class="line" style="${color}"><span>${esc(name)}</span><span class="track" aria-hidden="true"><i style="width:${n / most * 100}%"></i></span><span class="v">${num(n)}</span></div>`).join(""); };
  const figure = (value, unit, note) => `<p class="figure"><b>${value}</b> ${unit}</p><p class="mute">${note}</p>`;
  const sum = (list, of) => list.reduce((n, w) => n + of(w), 0);
  const kinds = Object.entries(KIND).map(([k, x]) => [x.many, done.filter(w => w.kind === k).length, kindColor(k)]).filter(r => r[1]);
  const years = [...new Set(done.map(finishedYear).filter(Boolean))].sort().map(y => [y, done.filter(w => finishedYear(w) === y).length]);
  const undated = done.filter(w => !w.finished).length;
  if (undated) years.push(["No date", undated]);
  const rated = all.filter(w => w.rating !== null);
  const watched = all.filter(w => w.kind === "film" && w.times > 0), timed = watched.filter(w => w.fields.runtime);
  const books = done.filter(w => w.kind === "book"), paged = books.filter(w => w.fields.pages);
  const formats = {};
  all.forEach(w => w.owned.forEach(f => formats[f] = (formats[f] || 0) + 1));
  const owned = all.filter(isOwned).length;
  const hours = sum(timed, w => w.fields.runtime * w.times) / 60, pages = sum(paged, w => w.fields.pages);
  const sections = [
    kinds.length && part("Finished by type", bars(kinds), "w5"),
    years.length && part("Finished per year", bars(years), "w7"),
    rated.length && part("Average rating", figure(num(sum(rated, w => w.rating) / rated.length), "out of 10", `From ${plural(rated.length, "rated work")}.`)),
    timed.length && part("Hours of film watched", figure(num(Math.round(hours * 10) / 10), hours === 1 ? "hour" : "hours", `Based on ${timed.length} of ${plural(watched.length, "film")}.`)),
    paged.length && part("Pages read", figure(num(pages), pages === 1 ? "page" : "pages", `Based on ${paged.length} of ${plural(books.length, "book")}.`)),
    owned && part("Formats owned", `<p class="mute">Owned ${owned} of ${all.length}</p>${Object.keys(formats).length ? bars(Object.entries(formats).sort((a, b) => b[1] - a[1] || cmp(a[0], b[0]))) : ""}`, "w12")
  ].filter(Boolean).join("");
  $("#figures").innerHTML = sections ? `<div class="report">${sections}</div>` : '<div class="none"><p>No figures yet. Finish, rate or own a work and they show here.</p></div>';
}

/* ---------- events ---------- */
function bindViews(){
  const now = $("#v-progress"), next = $("#v-next");
  now.addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b) return; const key = b.dataset.key, w = workOf(b);
    if (key === "plus") act(b, {op:"step", id:w.id}).then(done => done && toast(`“${w.title}”: ${works.find(x => x.id === w.id)?.progress}`));
    else if (key === "finish") act(b, {op:"status", id:w.id, status:"done"}, `“${w.title}” finished`);
    else if (key === "reload") act(b);
  });
  now.addEventListener("submit", e => {
    e.preventDefault();
    savePage(e.target.contains(document.activeElement) ? document.activeElement : e.submitter);
  });
  now.addEventListener("input", e => { const w = workOf(e.target); if (w) typed[w.id] = {rev:w.rev, text:e.target.value}; });
  // Escape in a changed page field takes the saved page back; the window only closes on the next one.
  now.addEventListener("keydown", e => {
    const w = e.key === "Escape" && e.target.matches(".paged input") && workOf(e.target);
    if (!w || e.target.value === String(w.fields.page)) return;
    e.preventDefault(); e.target.value = w.fields.page; delete typed[w.id];
    $$(".say", now).forEach(s => s.innerHTML = "");
  });
  addEventListener("beforeunload", e => { if (pagesDirty()) e.preventDefault(); });

  next.addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b) return; const key = b.dataset.key, id = workOf(b)?.id;
    if (key === "earlier" || key === "later") act(b, {op:"next", id, at:Number(b.dataset.at)});
    else if (key === "remove") act(b, {op:"next", id, remove:true}, "Removed from up next");
    else if (key === "reload") act(b);
  });
  $("#axis").addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b) return;
    axis = b.dataset.axis; timelineView();
  });

  let dragged = "";
  const turnUnder = e => e.target.closest?.("#upnext .turn");
  next.addEventListener("dragstart", e => {
    dragged = turnUnder(e)?.dataset.line || "";
    if (dragged) { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", dragged); }
  });
  next.addEventListener("dragend", () => dragged = "");
  next.addEventListener("dragover", e => { if (dragged && turnUnder(e)) e.preventDefault(); });
  next.addEventListener("drop", e => {
    const over = turnUnder(e), from = dragged; dragged = "";
    if (!from || !over) return;
    e.preventDefault();
    if (over.dataset.line !== from) act(over, {op:"next", id:from, at:queue.indexOf(over.dataset.line)});
  });
}
