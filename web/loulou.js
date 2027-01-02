// LouLou: the local dog journal, opened from its Dashboard tile.
/* LouLou: local journal, opened from the dashboard widget. */
const louKinds = { walk: "Walk", meal: "Meal", mood: "Mood", weight: "Weight", vet: "Vet reminder" };
const louMoods = ["Very low", "Low", "Okay", "Good", "Great"];
function louNow() {
 const d = new Date();
 return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}
function louShift(day, offset) {
 const d = new Date(day + "T12:00");
 d.setDate(d.getDate() + offset);
 return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}
function louDuration(seconds) {
 const n = Math.max(0, Math.floor(seconds));
 return Math.floor(n / 60) + "m " + String(n % 60).padStart(2, "0") + "s";
}
function louRead(day = louNow().slice(0, 10), signal) {
 return api("/api/loulou?day=" + encodeURIComponent(day), { signal });
}
function louWrite(data) {
 return api("/api/loulou", { method: "POST", body: JSON.stringify(data) });
}
function louSummary(data) {
 const due = data.reminders.filter(e => e.moment <= louNow()).length;
 return (
  (data.active ? "Walk in progress · " : "") +
  data.walks +
  (data.walks === 1 ? " walk · " : " walks · ") +
  Math.round((data.totals.walk || 0) / 60) +
  " min · " +
  (data.totals.meal || 0) +
  " g" +
  (due ? " · " + due + " due" : data.reminders.length ? " · Next vet " + data.reminders[0].moment.slice(5, 10) : "")
 );
}
function louEntryValue(e) {
 return e.kind === "walk"
  ? louDuration(e.value)
  : e.kind === "meal"
    ? e.value + " g"
    : e.kind === "weight"
      ? e.value + " kg"
      : e.kind === "mood"
        ? louMoods[e.value - 1]
        : e.done
          ? "Done"
          : "Reminder";
}
function louOpen(onClose, add) {
 const dialog = document.createElement("dialog");
 dialog.className = "lou-dialog";
 dialog.dataset.space = "loulou";
 dialog.setAttribute("aria-labelledby", "lou-title");
 dialog.innerHTML =
  '<header class="lou-header"><div><span class="eyebrow">PERSONAL DASHBOARD</span><h2 id="lou-title">LouLou Tracker</h2></div><div class="lou-actions"><a class="button secondary" href="/api/loulou/export.csv" download>Export CSV</a><button type="button" class="button secondary" data-lou-close aria-label="Close LouLou Tracker">' +
  iconSvg("x") +
  '</button></div></header><div class="lou-content"><p role="status">Loading…</p></div>';
 document.body.append(dialog);
 dialog.showModal();
 const host = dialog.querySelector(".lou-content");
 let selected = louNow().slice(0, 10),
  view = "today",
  data = null,
  edit = null,
  request = null,
  busy = false,
  timer = null;
 dialog.querySelector("[data-lou-close]").onclick = () => dialog.close();
 dialog.addEventListener(
  "close",
  () => {
   clearInterval(timer);
   document.removeEventListener("visibilitychange", visibility);
   request?.abort();
   dialog.remove();
   onClose?.();
  },
  { once: true },
 );
 function tick() {
  if (document.hidden || !data) return;
  const node = host.querySelector("[data-lou-timer]");
  if (node && data.active) node.textContent = louDuration(Date.now() / 1000 - data.active.started);
  const due = host.querySelector("[data-lou-due]");
  if (due) {
   const count = data.reminders.filter(e => e.moment <= louNow()).length;
   due.textContent = count + " due reminders";
   due.classList.toggle("lou-due", count > 0);
  }
 }
 function visibility() {
  clearInterval(timer);
  if (!document.hidden) {
   tick();
   timer = setInterval(tick, 1000);
  }
 }
 document.addEventListener("visibilitychange", visibility);
 visibility();
 const esc = escapeHtml;
 const btn = (label, action, cls = "secondary") =>
  '<button type="button" class="button ' +
  cls +
  '" data-lou="' +
  action +
  '"' +
  (action === "prev" ? ' aria-label="Previous period"' : action === "next" ? ' aria-label="Next period"' : "") +
  ">" +
  label +
  "</button>";
 function entry(e) {
  return (
   "<li><div><strong>" +
   esc(louKinds[e.kind]) +
   " · " +
   esc(louEntryValue(e)) +
   "</strong><small>" +
   esc(e.moment.replace("T", " · ")) +
   "</small>" +
   (e.note ? "<p>" + esc(e.note) + "</p>" : "") +
   '</div><div class="lou-actions">' +
   (e.kind === "vet" ? btn(e.done ? "Reopen" : "Done", "done:" + e.id) : "") +
   btn("Edit", "edit:" + e.id) +
   btn("Delete", "delete:" + e.id) +
   "</div></li>"
  );
 }
 function list(entries, empty) {
  return entries.length
   ? '<ul class="lou-list">' + entries.map(entry).join("") + "</ul>"
   : '<p class="lou-empty">' + empty + "</p>";
 }
 function graph() {
  const days = Array.from({ length: 7 }, (_, i) => louShift(selected, i - 6));
  const stats = days.map(day => ({
   day,
   walk: Math.round(
    data.entries.filter(e => e.kind === "walk" && !e.started && e.moment.startsWith(day)).reduce((a, e) => a + e.value, 0) / 60,
   ),
   meal: data.entries.filter(e => e.kind === "meal" && e.moment.startsWith(day)).reduce((a, e) => a + e.value, 0),
   mood: data.entries.find(e => e.kind === "mood" && e.moment.startsWith(day))?.value,
  }));
  return ["walk", "meal", "mood"]
   .map(kind => {
    const max = kind === "mood" ? 5 : Math.max(1, ...stats.map(d => d[kind] || 0));
    return (
     '<section class="lou-chart"><h3>' +
     { walk: "Walk minutes", meal: "Food · g", mood: "Mood · /5" }[kind] +
     '</h3><div class="lou-bars">' +
     stats
      .map(
       d =>
        "<div><span>" +
        esc(d[kind] ?? "–") +
        '</span><i style="height:' +
        ((d[kind] || 0) / max) * 100 +
        '%"></i><small>' +
        d.day.slice(5) +
        "</small></div>",
      )
      .join("") +
     "</div></section>"
    );
   })
   .join("");
 }
 function weights() {
  const rows = [...data.weights].reverse();
  if (!rows.length) return '<p class="lou-empty">No weight measurements yet.</p>';
  const lo = Math.min(...rows.map(e => e.value)),
   hi = Math.max(...rows.map(e => e.value)),
   points = rows.map((e, i) => [
    rows.length === 1 ? 150 : 12 + (i * 276) / (rows.length - 1),
    hi === lo ? 55 : 100 - ((e.value - lo) / (hi - lo)) * 90,
   ]);
  return (
   '<div class="lou-weight"><strong>' +
   rows.at(-1).value +
   " kg</strong><small>Latest measurement · " +
   esc(rows.at(-1).moment.slice(0, 10)) +
   '</small><svg viewBox="0 0 300 110" role="img" aria-label="Weight history"><path d="M12 100H288 M12 55H288 M12 10H288" stroke="#304655" fill="none"/><polyline points="' +
   points.map(p => p.join(",")).join(" ") +
   '" fill="none" stroke="#8bded7" stroke-width="2"/>' +
   points.map(p => '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="3" fill="#8bded7"/>').join("") +
   "</svg><small>" +
   lo +
   "–" +
   hi +
   " kg · " +
   rows.length +
   " measurement(s)</small></div>"
  );
 }
 function editor() {
  if (!edit) return "";
  const k = edit.kind,
   value = edit.value ?? "",
   when = edit.moment || selected + louNow().slice(10),
   unit = { walk: "Duration (minutes)", meal: "Quantity (g)", mood: "Mood", weight: "Weight (kg)" }[k];
  const field =
   k === "vet"
    ? ""
    : k === "mood"
      ? '<label>Mood<select name="value" aria-label="Mood">' +
        louMoods
         .map((m, i) => '<option value="' + (i + 1) + '" ' + (Number(value) === i + 1 ? "selected" : "") + ">" + m + "</option>")
         .join("") +
        "</select></label>"
      : "<label>" +
        unit +
        '<input name="value" type="number" min="' +
        (k === "walk" ? 0.016 : 0.01) +
        '" step="any" required value="' +
        esc(k === "walk" && value !== "" ? Number((value / 60).toFixed(3)) : value) +
        '"></label>';
  return (
   '<form class="lou-editor"><div class="lou-section-title"><h3>' +
   (edit.id ? "Edit " : "Add ") +
   louKinds[k] +
   "</h3>" +
   btn("Cancel", "cancel") +
   '</div><div class="lou-fields"><label>Date and time<input name="moment" type="datetime-local" required value="' +
   esc(when) +
   '"></label>' +
   field +
   "</div>" +
   (k === "meal"
    ? '<div class="lou-actions lou-presets">' + [50, 100, 150].map(n => btn(n + " g", "portion:" + n)).join("") + "</div>"
    : "") +
   "<label>" +
   (k === "vet" ? "Appointment / reminder" : "Notes") +
   '<textarea name="note" rows="2" maxlength="2000" ' +
   (k === "vet" ? "required" : "") +
   ">" +
   esc(edit.note || "") +
   '</textarea></label><button class="button" type="submit">Save entry</button></form>'
  );
 }
 function draw() {
  if (!data) return;
  const today = view === "today",
   health = view === "health";
  const entries = data.entries.filter(e => !e.started && (today ? e.moment.startsWith(selected) : true));
  const due = data.reminders.filter(e => e.moment <= louNow()).length;
  host.innerHTML =
   '<div class="lou-toolbar"><div class="lou-tabs" role="group" aria-label="Journal view">' +
   ["today", "week", "health"]
    .map(
     v =>
      '<button type="button" class="button secondary" data-lou="view:' +
      v +
      '" aria-pressed="' +
      (view === v) +
      '">' +
      v[0].toUpperCase() +
      v.slice(1) +
      "</button>",
    )
    .join("") +
   '</div><div class="lou-actions">' +
   btn("‹", "prev") +
   '<input type="date" aria-label="Journal date" value="' +
   selected +
   '">' +
   btn("›", "next") +
   '</div></div><div class="lou-metrics"><article><small>Walks</small><strong>' +
   data.walks +
   "</strong><small>" +
   louDuration(data.totals.walk || 0) +
   "</small></article><article><small>Food</small><strong>" +
   (data.totals.meal || 0) +
   " <span>g</span></strong><small>Daily total</small></article><article><small>Mood</small><strong>" +
   esc(louMoods[(data.totals.mood || 0) - 1] || "—") +
   '</strong><small data-lou-due class="' +
   (due ? "lou-due" : "") +
   '">' +
   due +
   ' due reminders</small></article></div><div class="lou-walk"><div><strong>' +
   (data.active ? "Walk in progress" : "Walk timer") +
   "</strong><p data-lou-timer>" +
   (data.active ? louDuration(Date.now() / 1000 - data.active.started) : "Ready when you are.") +
   "</p></div>" +
   btn(data.active ? "End walk" : "Start walk", data.active ? "end" : "start", "primary") +
   '</div><div class="lou-actions lou-quick">' +
   btn("+ 15 min walk", "quickwalk:15") +
   btn("+ 30 min walk", "quickwalk:30") +
   btn("+ Meal", "add:meal") +
   btn("+ Mood", "add:mood") +
   btn("+ Weight", "add:weight") +
   btn("+ Vet reminder", "add:vet") +
   '</div><div class="lou-error" role="alert"></div>' +
   editor() +
   (view === "week" ? '<div class="lou-charts">' + graph() + "</div>" : "") +
   (health
    ? '<div class="lou-health"><section><h3>Weight history</h3>' +
      weights() +
      "</section><section><h3>Open reminders</h3>" +
      list(data.reminders, "No open reminders.") +
      "</section></div>"
    : "") +
   "<h3>" +
   (health ? "Health journal" : today ? "Daily journal" : "Seven-day journal") +
   "</h3>" +
   list(
    entries.filter(e => !health || e.kind === "weight" || e.kind === "vet"),
    "No entries for this period.",
   ) +
   (data.truncated ? "<p>Showing the latest 2,000 entries. Export CSV for the full journal.</p>" : "");
  if (edit) host.querySelector(".lou-editor input, .lou-editor select")?.focus();
 }
 async function load() {
  request?.abort();
  const job = (request = new AbortController());
  try {
   const result = await louRead(selected, job.signal);
   if (!job.signal.aborted && dialog.open) {
    data = result;
    if (add) {
     edit = newEntry(add);
     add = null;
    }
    draw();
   }
  } catch (e) {
   if (!job.signal.aborted && dialog.open) {
    host.innerHTML = '<p role="alert">' + esc(e.message) + "</p>" + btn("Retry", "retry");
   }
  }
 }
 const newEntry = kind =>
  kind === "mood" ? data.entries.find(x => x.kind === "mood" && x.moment.startsWith(selected)) || { kind, value: 3 } : { kind };
 function error(e) {
  const node = host.querySelector(".lou-error");
  if (node) node.textContent = e.message;
  else toast(e.message);
 }
 async function mutate(payload) {
  if (busy) return;
  busy = true;
  try {
   await louWrite(payload);
   edit = null;
   await load();
  } catch (e) {
   error(e);
  } finally {
   busy = false;
  }
 }
 host.addEventListener("change", e => {
  if (e.target.type === "date") {
   if (!busy && e.target.value) {
    selected = e.target.value;
    edit = null;
    load();
   }
  }
 });
 host.addEventListener("submit", e => {
  if (!e.target.matches(".lou-editor")) return;
  e.preventDefault();
  const f = new FormData(e.target);
  let value = Number(f.get("value"));
  if (edit.kind === "walk") value = Math.round(value * 60);
  mutate({ op: "save", id: edit.id, kind: edit.kind, moment: f.get("moment"), note: f.get("note"), value });
 });
 host.addEventListener("click", async e => {
  const b = e.target.closest("[data-lou]");
  if (!b || busy) return;
  const [action, arg] = b.dataset.lou.split(":");
  if (action === "retry") return load();
  if (action === "prev" || action === "next") {
   selected = louShift(selected, (action === "prev" ? -1 : 1) * (view === "week" ? 7 : 1));
   edit = null;
   return load();
  }
  if (action === "view") {
   view = arg;
   edit = null;
   return draw();
  }
  if (action === "cancel") {
   edit = null;
   return draw();
  }
  if (action === "portion") {
   host.querySelector("[name=value]").value = arg;
   return;
  }
  if (action === "start" || action === "end") return mutate({ op: action, moment: louNow() });
  if (action === "quickwalk")
   return mutate({ op: "save", kind: "walk", moment: selected + louNow().slice(10), value: Number(arg) * 60 });
  if (action === "add") {
   edit = newEntry(arg);
   return draw();
  }
  if (action === "edit") {
   edit = [...data.entries, ...data.reminders, ...data.weights].find(x => x.id === arg);
   return draw();
  }
  if (action === "done") return mutate({ op: "done", id: arg });
  if (action === "delete" && window.confirm("Delete this LouLou entry?")) return mutate({ op: "delete", id: arg });
 });
 load();
}
