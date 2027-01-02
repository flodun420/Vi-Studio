// Vi Watcher and the system monitor of the bottom bar.
const meterValue = m => {
 const s = String(m.value).trim(),
  num = s.match(/^(-?\d+(?:[.,]\d+)?)\s*([%°a-zA-Z/]+)?$/);
 if (!num) return null;
 const n = Number(num[1].replace(",", ".")),
  k = m.label.toLowerCase().replace(/[^a-z0-9]+/g, " ");
 const suffix = (num[2] || "").toLowerCase();
 let unit = suffix || "",
  limit = 0;
 if (suffix === "%" || (!suffix && /percent|utilization|pct|usage$/.test(k))) {
  unit = "%";
  limit = 100;
 } else if (/temp|thermal/.test(k) || m.source === "temperatures" || suffix === "°c" || suffix === "°f") {
  unit = /^(?:°?f)$/.test(suffix) || (!suffix && / f$/.test(k)) ? "°F" : "°C";
  limit = unit === "°C" ? 100 : 212;
 } else {
  const match = k.match(/\b(gib|gb|mb|mib|tb|kb|mhz|ghz|rpm|watts|w|seconds|hours)\b/);
  unit = unit || match?.[1] || (/power/.test(k) ? "w" : "");
  unit =
   {
    mib: "MiB",
    gib: "GiB",
    gb: "GB",
    mb: "MB",
    tb: "TB",
    kb: "KB",
    w: "W",
    watts: "W",
    rpm: "RPM",
    mhz: "MHz",
    ghz: "GHz",
    seconds: "s",
    hours: "h",
   }[unit] || unit;
 }
 const title = m.label
  .replace(/_/g, " ")
  .replace(/\b(cpu|gpu|ram|vram|r2d2|ssd)\b/gi, x => x.toUpperCase())
  .replace(/\s+(gb|mb|tb|gib|mib|percent|pct|c|watts|mhz|rpm)$/i, "");
 return { n, unit, k, limit, title, source: m.source };
};
function meterScale(m, all) {
 let max = m.limit;
 if (!max) {
  const family = k =>
   k
    .replace(/\b(used|usage|total|free|available|limit|maximum|max|capacity|current|draw)\b/g, "")
    .replace(/ +/g, " ")
    .trim();
  const total = all.find(
   x =>
    x.source === m.source &&
    x.unit === m.unit &&
    family(x.k) === family(m.k) &&
    /\b(total|limit|max|capacity)\b/.test(x.k) &&
    x.n > 0,
  );
  max = total?.n || 0;
 }
 const relative = !max;
 if (relative) {
  const top = Math.max(1, ...all.filter(x => x.unit === m.unit && !x.limit).map(x => Math.abs(x.n)));
  const base = 10 ** Math.floor(Math.log10(top));
  max = Math.ceil(top / base) * base;
 }
 const fraction = Math.max(0, Math.min(1, m.n / max));
 return { fraction, max, relative };
}
function gauge(m, scale) {
 const f = scale.fraction,
  idx = Math.min(4, Math.floor(f * 5));
 const tint = ["#61e4ff", "#69e7cd", "#c4a0ff", "#ffb45c", "#ff7186"][idx];
 const label = m.title,
  unit = m.unit,
  cap = scale.max;
 const card = document.createElement("div");
 card.className = "wt-gauge";
 card.style.setProperty("--level", (100 * f).toFixed(2) + "%");
 card.style.setProperty("--tint", tint);
 card.innerHTML = '<div class="wt-track" aria-hidden="true"><div></div></div><strong></strong><span></span><small></small>';
 card.querySelector("strong").textContent = String(m.n) + (unit === "%" ? "" : " ") + unit;
 card.querySelector("span").textContent = label;
 card.querySelector("small").textContent = "0–" + Number(cap.toPrecision(5)) + unit + (scale.relative ? " · relative" : "");
 card.title = label + " · " + card.querySelector("strong").textContent;
 return card;
}
function watcherCards(all) {
 const visible = [],
  temps = [];
 for (const m of all) {
  if (/\btotal\b/.test(m.k) && /\b(ram|vram|disk|r2d2|memory|storage)\b/.test(m.k)) continue;
  if (m.source === "temperatures") {
   if (
    !/\b(fan|rpm|threshold|critical|crit|limit|high|low|max|min|trip|power|voltage|alarm|count)\b/.test(m.k) &&
    ["°C", "°F"].includes(m.unit) &&
    Number.isFinite(m.n)
   )
    temps.push(m.unit === "°F" ? ((m.n - 32) * 5) / 9 : m.n);
  } else visible.push(m);
 }
 if (temps.length)
  visible.push({
   source: "temperatures",
   title: "Average",
   unit: "°C",
   limit: 100,
   k: "average",
   n: Math.round((10 * temps.reduce((a, b) => a + b, 0)) / temps.length) / 10,
  });
 return visible;
}
function drawWatcher(data, host) {
 const metrics = data.metrics || [],
  all = metrics.map(meterValue).filter(Boolean);
 const graph = document.createDocumentFragment();
 const legend = document.createElement("div");
 legend.className = "wt-legend";
 legend.innerHTML = "<span>LOW</span><i></i><span>HIGH</span>";
 graph.append(legend);
 function group(name, list, core = false) {
  if (!list.length) return;
  const section = document.createElement("section"),
   title = document.createElement("h3"),
   bars = document.createElement("div");
  title.textContent = name;
  bars.className = "wt-bars" + (core ? " wt-cores" : "");
  if (core) section.className = "wt-cpu";
  list.forEach(m => bars.append(gauge(m, meterScale(m, all))));
  section.append(title, bars);
  graph.append(section);
 }
 const cores = (data.logical_cpus || []).map(c => ({
  title: "CPU " + c.index,
  n: c.load,
  unit: "%",
  limit: 100,
  k: "cpu",
  source: "Linux",
 }));
 group("CPU · Logical processors", cores, true);
 const cards = watcherCards(all);
 const buckets = new Map();
 for (const m of cards) {
  const key =
   m.source === "temperatures"
    ? "Thermal sensors"
    : m.source === "gpu" || /gpu|vram/.test(m.k)
      ? "GPU"
      : /disk|storage|r2d2/.test(m.k)
        ? "Storage"
        : /ram|memory/.test(m.k)
          ? "Memory"
          : "System";
  if (!buckets.has(key)) buckets.set(key, []);
  buckets.get(key).push(m);
 }
 for (const [name, items] of buckets) group(name, items);
 const foot = document.createElement("p");
 foot.className = "wt-info";
 foot.textContent = [
  ...metrics
   .filter(m => m.source !== "temperatures" && !meterValue(m) && !/total/i.test(m.label))
   .map(m => m.label + " · " + m.value),
  ...(data.sampled_at ? ["Sampled " + data.sampled_at] : []),
 ].join("   /   ");
 if (!cores.length && !cards.length) foot.textContent = "No readings available.";
 graph.append(foot);
 host.replaceChildren(graph);
}
const dockPrefs = (() => {
 let mode = "standard",
  height = 260;
 try {
  const v = JSON.parse(localStorage.getItem("vi.dock") || "{}");
  if (["minimal", "standard", "expanded"].includes(v.mode)) mode = v.mode;
  if (Number.isFinite(v.height)) height = v.height;
 } catch {}
 return {
  mode,
  height,
  save() {
   try {
    localStorage.setItem("vi.dock", JSON.stringify({ height: this.height, mode: this.mode }));
   } catch {}
  },
 };
})();
// What the floating buttons take at the bottom of the window: see --dock-space in shell.css.
const dockSpace = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--dock-space")) || 0;
// Under this width, the monitor is one icon: the same limit as in shell.css.
const smallMonitor = globalThis.matchMedia ? matchMedia("(max-width:820px)") : { matches: false };
let watcherBusy = false,
 watcherPrompt = "",
 watchEpoch = 0;
function shortReadings(data) {
 const all = (data.metrics || []).map(meterValue).filter(Boolean);
 const cards = watcherCards(all);
 const rows = [];
 for (const [name, re] of [
  ["CPU", /\bcpu\b/],
  ["GPU", /\bgpu\b/],
  ["VRAM", /vram|gpu.*memory|memory.*gpu/],
  ["RAM", /\bram\b|memory/],
  ["Disk", /disk|storage/],
  ["R2D2", /r2d2/],
  ["Temp", /^average$/],
 ]) {
  const pool = cards.filter(
   m =>
    re.test(m.k) &&
    !(name === "RAM" && /gpu|vram/.test(m.k)) &&
    !(name === "Disk" && /r2d2/.test(m.k)) &&
    !(name === "GPU" && /memory|vram|fan|power|temp/.test(m.k)),
  );
  if (name === "CPU" && !pool.length && data.logical_cpus?.length) {
   const f = data.logical_cpus.reduce((a, c) => a + c.load, 0) / data.logical_cpus.length / 100;
   rows.push({ label: "CPU", value: Math.round(f * 100) + "%", f });
   continue;
  }
  const m =
   pool.find(x => x.unit === "%") || pool.find(x => /used|free|available/.test(x.k)) || (name === "Temp" ? pool[0] : null);
  if (!m) continue;
  const scale = meterScale(m, all),
   free = /free|available/.test(m.k);
  let value = m.n + m.unit,
   f = scale.fraction,
   label = name;
  if (free && scale.relative) {
   label += " free";
   f = 0;
  } else if (free) {
   f = 1 - f;
   value = Math.round(f * 100) + "%";
  } else if (!scale.relative && m.unit !== "%" && name !== "Temp") value = m.n + "/" + scale.max + m.unit;
  rows.push({ label, value, f });
 }
 return rows;
}
function dockStatus(message) {
 renderDockReadings([], message);
 $("#watcher-content").textContent = message;
 $("#wt-ask").disabled = true;
 watcherPrompt = "";
}
function reportWatcher(data) {
 updateWorkspaceMemory(data);
 const rows = shortReadings(data);
 const summary = watcherCards((data.metrics || []).map(meterValue).filter(Boolean)).map(m => m.title + " " + m.n + m.unit);
 for (const cpu of data.logical_cpus || []) summary.push("CPU " + cpu.index + " " + cpu.load + "%");
 watcherPrompt = summary.length
  ? "Analyze this performance snapshot. Explain likely bottlenecks and suggest safe next steps. Temperature is an average across sensors.\n" +
    summary.join(" · ")
  : "";
 $("#wt-ask").disabled = !watcherPrompt;
 renderDockReadings(rows, "System monitor · current readings");
}
function renderDockReadings(rows, status) {
 const strip = $("#vi-strip");
 const primary = ["CPU", "GPU", "RAM", "VRAM"];
 const values = primary.map(label => rows.find(r => r.label === label) || { label, value: "—", f: 0 });
 if (strip.children.length !== values.length || strip.dataset.key !== primary.join(",")) {
  strip.dataset.key = primary.join(",");
  strip.replaceChildren();
  for (const row of values) {
   const el = document.createElement("span");
   el.dataset.metric = row.label;
   el.innerHTML = "<b></b><i></i><strong></strong>";
   el.firstChild.textContent = row.label;
   strip.append(el);
  }
 }
 values.forEach(({ value, f }, i) => {
  const el = strip.children[i];
  el.lastChild.textContent = value;
  el.style.setProperty("--fill", 100 * f + "%");
  el.style.setProperty(
   "--tone",
   value === "—"
    ? "var(--vi-muted)"
    : ["#69dfff", "#6deaca", "#bea7ff", "#ffbf75", "#ff8294"][Math.min(4, Math.max(0, Math.floor(f * 5)))],
  );
 });
 const button = $("#watcher-open");
 button.dataset.readings = values.map(r => r.label + " " + r.value).join(", ") + ". " + status;
 updateMonitorLabel();
}
async function watcherSnapshot() {
 if (document.hidden || watcherBusy) return;
 const epoch = watchEpoch;
 watcherBusy = true;
 try {
  const data = await api("/api/watcher");
  if (epoch !== watchEpoch) return;
  if (data.status === "paused") dockStatus("Watcher paused");
  else if (data.status === "credential_missing") dockStatus("Watcher · Add Bridge key in Settings");
  else if (!data.metrics?.length && !data.logical_cpus?.length) dockStatus("Watcher · No readings");
  else {
   drawWatcher(data, $("#watcher-content"));
   reportWatcher(data);
  }
 } catch (e) {
  if (epoch === watchEpoch) dockStatus("Watcher · Unavailable");
 } finally {
  watcherBusy = false;
  if (epoch !== watchEpoch && state.watcherTimer) watcherSnapshot();
 }
}
function watchTimer() {
 clearInterval(state.watcherTimer);
 state.watcherTimer = setInterval(
  () => {
   if (!document.hidden) watcherSnapshot();
  },
  dockPrefs.mode === "expanded" ? 8000 : 15000,
 );
}
let telemetryModule;
function startWatcherPolling() {
 telemetryModule?.setOpen(true);
 if (!document.hidden) {
  watchTimer();
  watcherSnapshot();
 }
}
function stopWatcherPolling() {
 telemetryModule?.setOpen(false);
 watchEpoch++;
 clearInterval(state.watcherTimer);
 state.watcherTimer = null;
 dockStatus("Watcher paused");
}
function dockSize() {
 const h = Math.min(Math.max(128, dockPrefs.height), Math.max(92, Math.min(innerHeight * 0.48, innerHeight - 335)));
 $("#wt-detail").style.height = (dockPrefs.mode === "expanded" ? h : 0) + "px";
 $("#wt-grip").setAttribute("aria-valuenow", Math.round(h));
}
function updateMonitorLabel() {
 const button = $("#watcher-open"),
  action = dockPrefs.mode === "expanded" ? "Collapse" : "Expand";
 const label = action + " system monitor" + (button.dataset.readings ? " · " + button.dataset.readings : "");
 button.title = label;
 button.setAttribute("aria-label", smallMonitor.matches ? "Toggle system monitor" : label);
}
function dockMode(mode) {
 const open = mode === "expanded";
 if (!open) $("#vi-dock").dataset.closed = mode;
 dockPrefs.mode = mode;
 dockPrefs.save();
 $("#vi-dock").dataset.mode = mode;
 $("#wt-detail").inert = !open;
 $("#watcher-open").setAttribute("aria-expanded", String(open));
 updateMonitorLabel();
 if ($("#wt-mode")) $("#wt-mode").value = mode;
 dockSize();
 if (state.watcherTimer) watchTimer();
 if (open) watcherSnapshot();
}
function bindWatcher() {
 const grip = $("#wt-grip"),
  detail = $("#wt-detail");
 const collapse = () => dockMode($("#vi-dock").dataset.closed || "standard");
 $("#watcher-open").onclick = () => (dockPrefs.mode === "expanded" ? collapse() : dockMode("expanded"));
 $("#watcher-refresh").onclick = watcherSnapshot;
 $("#wt-ask").onclick = () => {
  if (watcherPrompt) window.viWatcherAsk?.(watcherPrompt);
 };

 let drag;
 grip.onpointerdown = e => {
  if (e.button !== 0) return;
  drag = { y: e.clientY, h: detail.offsetHeight };
  grip.setPointerCapture(e.pointerId);
  detail.classList.add("sizing");
 };
 grip.onpointermove = e => {
  if (drag) {
   dockPrefs.height = Math.max(128, Math.min(innerHeight * 0.48, drag.h + drag.y - e.clientY));
   dockSize();
  }
 };
 grip.onlostpointercapture = () => {
  drag = null;
  detail.classList.remove("sizing");
  dockPrefs.save();
 };
 grip.ondblclick = () => {
  dockPrefs.height = 260;
  dockSize();
  dockPrefs.save();
 };
 grip.onkeydown = e => {
  if (["ArrowUp", "ArrowDown"].includes(e.key)) {
   e.preventDefault();
   dockPrefs.height = Math.max(128, detail.offsetHeight + (e.key === "ArrowUp" ? 16 : -16));
   dockSize();
   dockPrefs.save();
  }
 };
 window.addEventListener("resize", dockSize);
 smallMonitor.addEventListener?.("change", updateMonitorLabel);
 document.addEventListener("keydown", e => {
  if (
   e.key === "Escape" &&
   dockPrefs.mode === "expanded" &&
   !$("dialog[open]") &&
   !$("#watcher-mode-menu:not([hidden])") &&
   $("#vx-log")?.hidden
  )
   collapse();
 });
 window.viCore.track("watcher", $("#watcher-open"), "aria-expanded");
 telemetryModule = window.viCore.register(
  "telemetry",
  {
   suspend() {
    clearInterval(state.watcherTimer);
    state.watcherTimer = null;
    watchEpoch++;
   },
   resume() {
    watchTimer();
    watcherSnapshot();
   },
   dispose() {
    clearInterval(state.watcherTimer);
   },
  },
  false,
 );
 dockMode(dockPrefs.mode);
}

function updateWorkspaceMemory(data) {
 const button = document.getElementById("workspace-release");
 if (!button) return;
 const rows = shortReadings(data);
 const values = rows
  .filter(r => r.label === "RAM" || r.label === "VRAM")
  .map(r => r.f)
  .filter(Number.isFinite);
 const level = values.length ? Math.max(...values) : null;
 button.dataset.pressure = level === null ? "unknown" : level >= 0.9 ? "critical" : level >= 0.75 ? "medium" : "light";
 button.title =
  level === null
   ? "Unload Ollama models · memory reading unavailable"
   : "Unload Ollama models · RAM/VRAM peak " + Math.round(level * 100) + "%";
 if (button.draggable) button.title += " · Drag or Alt+Left/Right to reorder";
}
