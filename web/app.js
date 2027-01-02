async function loadSettings() {
 try {
  const s = await api("/api/settings");
  state.model = s.selected_model || "";
  state.modelToolPermissions = s.model_tool_permissions || {};
  const hidden = s.hidden_models || [],
   changed = hidden.join() !== (state.hiddenModels || []).join();
  state.hiddenModels = hidden;
  state.greeting = s.greeting;
  sizeGreeting(s.greeting_size);
  showGreeting();
  updateModelSelects();
  if (changed) document.dispatchEvent(new Event("vi:models-shown"));
  state.viLocalModel = s.vi_local_model || "";
  window.viContext.sync(api, s).catch(() => {});
  state.voicePrefs = {
   auto_play: s.voice_preferences?.auto_play === true,
   speed: Number(s.voice_preferences?.speed || 1),
   voices: s.voice_preferences?.voices || {},
  };
  $("#watcher-state").textContent = s.watcher_enabled ? "Enabled" : "Paused";
  $("#status-watcher").textContent = `Watcher · ${s.watcher_enabled ? "Enabled" : "Paused"}`;
  $("#watcher-dot").className = "status-dot";
  if (s.watcher_enabled) startWatcherPolling();
  else stopWatcherPolling();
 } catch (e) {
  state.greeting ||= "Welcome back, Flo";
  showGreeting();
  toast(e.message);
 }
}
let viBackendOnline = null;
async function health() {
 try {
  const h = await api("/api/health");
  viBackendOnline = h.openwebui.status === "online";
  $("#status-overall").innerHTML =
   `<i class="status-dot ${h.openwebui.status === "online" ? "online" : "offline"}"></i> Open WebUI · ${h.openwebui.status === "online" ? "Online" : "Unavailable"}`;
 } catch {
  viBackendOnline = false;
  $("#status-overall").innerHTML = '<i class="status-dot offline"></i> Local services unavailable';
 } finally {
  if (!state.sending && state.voiceMode === "idle" && (!state.audio || state.audio.paused)) setOrbState("idle");
 }
}
async function refreshModels(show = true) {
 try {
  const result = await api("/api/models");
  state.models = result.models || [];
  if (state.model && !state.models.some(m => m.id === state.model)) {
   state.models.unshift({ id: state.model, name: `${state.model} (currently selected)` });
  }
  updateModelSelects();
  if (show) toast(`Model list refreshed · ${result.models.length} model${result.models.length === 1 ? "" : "s"} available.`);
  return result.models;
 } catch (e) {
  if (show) toast(e.message);
  throw e;
 }
}
// Unchecked in Settings → Assistant: left out of the Assistant, Vi widget and Game Master lists only.
function shownModels() {
 return state.models.filter(m => !(state.hiddenModels || []).includes(m.id));
}
function updateModelSelects() {
 if (state.models.length && (state.hiddenModels || []).includes(state.model)) state.model = shownModels()[0]?.id || "";
 const shown = shownModels();
 for (const select of $$("select.composer-model, #assistant-model")) {
  select.innerHTML = shown.length
   ? shown.map(m => `<option value="${escapeHtml(m.id)}">${escapeHtml(m.name)}</option>`).join("")
   : `<option value="">${select.id ? "No models available" : "No model available"}</option>`;
  select.value = state.model;
  select.disabled = !shown.length;
 }
 modelVisibilityList();
 $("#status-model").textContent =
  `Assistant · ${state.models.find(m => m.id === state.model)?.name || state.model || "No model selected"}`;
}
async function persistModel(select) {
 state.model = select.value;
 for (const other of $$("select.composer-model, #assistant-model")) other.value = state.model;
 await api("/api/settings", { method: "POST", body: JSON.stringify({ selected_model: state.model }) });
 $("#status-model").textContent =
  `Assistant · ${state.models.find(m => m.id === state.model)?.name || state.model || "No model selected"}`;
}
// Once per window: a reload keeps sessionStorage, so nothing is replayed.
async function startSession() {
 if (sessionStorage.getItem("vi.session.started")) return;
 const { session_start: start } = await api("/api/settings");
 sessionStorage.setItem("vi.session.started", "1"); // only once read: a failed read is tried again on reload
 if (!start?.briefing) return;
 // Kokoro may still be starting with the other services.
 for (let tries = 0; tries < 30; tries++) {
  try {
   await api("/api/voice/voices");
   break;
  } catch {
   await new Promise(done => setTimeout(done, 2000));
  }
 }
 if (state.route !== "dashboard") return toast("The Daily Briefing is ready on the Dashboard.");
 await window.viPerform("briefing").catch(() => toast("Show the Daily Briefing widget on the Dashboard to hear it at start."));
}
function featurePage(route) {
 if (route === "game-master") return "";
 if (route === "library")
  return (
   `<div class="builder-page"><header class="builder-head"><div><h1>Builder</h1><p>Create tools for Vi Studio.</p>` +
   `</div><span class="builder-status">Coming soon</span></header><section class="card"><h2>Your tools</h2>` +
   `<p>Custom tool creation will be available in a future update.</p></section></div>`
  );
 const names = {
  writer: [
   "WRITER",
   "A considered place for your words.",
   "Document editing and model-assisted suggestions will be developed in this workspace.",
  ],
  library: ["BUILDER", "Build and test ideas.", "Prototype features here before integrating them into Vi Studio."],
 };
 const [name, headline, description] = names[route];
 return (
  `${pageHead(name, headline, description)}<section class="card feature-placeholder"><div>` +
  `<strong>PLANNED MILESTONE</strong>` +
  `<p>This area is a preview placeholder. No sample content is presented as saved work.</p></div></section>`
 );
}
function render() {
 document.documentElement.dataset.space = state.route;
 if (state.voiceMode !== "idle" && $("#voice-panel")) cancelVoiceRecording();
 if (state.route !== "dashboard") greetingDone = true;
 if (briefingReset) stopAssistantAudio();
 disposeDashboard?.();
 disposeDashboard = null;
 endTalk();
 panels.before();
 viFx.route();
 const routes = { dashboard, assistant, settings, writer };
 $("#view").innerHTML = routes[state.route] ? routes[state.route]() : featurePage(state.route);
 panels.update();
 $$(".nav-item").forEach(b => {
  b.classList.toggle("active", b.dataset.route === state.route);
  if (b.dataset.route === state.route) b.setAttribute("aria-current", "page");
  else b.removeAttribute("aria-current");
 });
 if (state.route === "assistant") {
  $("#resume-vi-widget").onclick = () => window.viResume?.();
  viFx.mount();
  drawWave();
  updateModelSelects();
  renderMessages();
  bindProjectUI();
  loadChats();
  $("#assistant-model").addEventListener("change", e => persistModel(e.target).catch(err => toast(err.message)));
  $("#model-refresh").addEventListener("click", () => requestModels(true));
  $("#new-chat").addEventListener("click", async e => {
   if (state.sending || state.replaying) return;
   const b = e.currentTarget;
   b.disabled = true;
   try {
    await createChat();
   } finally {
    b.disabled = false;
   }
  });
  $("#history-search").addEventListener("input", e => {
   state.search = e.target.value;
   loadChats();
  });
  $("#composer").addEventListener("submit", sendMessage);
  bindVoiceRecorder();
  bindComposerKeys();
  bindStudio27();
  globalThis.bindStoryCheck?.();
 }
 if (state.route === "dashboard") bindDashboard();
 if (state.route === "settings") {
  organizeSettingsTabs();
  bindWidgetLibrary();
  bindSettings();
 }
 if (state.route === "writer") setupNotes();
}
function gmAutoOrder() {
 try {
  const v = localStorage.getItem("vi.gm.autoOrder");
  if (["local", "local-only"].includes(v)) return v;
 } catch {}
 return "cloud";
}
// Floating workspace panels share one stacking order, including keyboard focus.
const workspacePanelStack = (() => {
 const selectors = ["#pocket-panel", ".pocket-note", "#ask-vi-panel", "#vx-log"];
 let order = [];
 function arrange() {
  order.forEach((p, i) => {
   p.style.zIndex = String(90 + i);
  });
 }
 function release(panel) {
  order = order.filter(p => p !== panel && p.isConnected);
  panel?.style.removeProperty("z-index");
  arrange();
 }
 function raise(panel) {
  if (!panel || panel.hidden || !selectors.some(s => panel.matches(s))) return;
  if (panel.id === "vx-log" && !panel.classList.contains("free-log")) return;
  order = order.filter(p => p !== panel && p.isConnected);
  order.push(panel);
  arrange();
 }
 function fromEvent(e) {
  const panel = e.target instanceof Element ? e.target.closest(selectors.join(",")) : null;
  if (panel) raise(panel);
 }
 function boot() {
  document.addEventListener("pointerdown", fromEvent, true);
  document.addEventListener("focusin", fromEvent, true);
 }
 return { boot, raise, release };
})();
const logWindow = (() => {
 let box = null,
  drag = null;
 const key = "vi.logWindow.v2";
 const clip = (v, l, h) => Math.max(l, Math.min(v, h));
 function restore() {
  try {
   const v = JSON.parse(localStorage.getItem(key));
   if (v && ["x", "y", "w", "h"].every(k => Number.isFinite(v[k]))) box = v;
  } catch {}
 }
 function persist() {
  try {
   if (box) localStorage.setItem(key, JSON.stringify(box));
   else localStorage.removeItem(key);
  } catch {}
 }
 function apply() {
  const p = $("#vx-log");
  if (!p || !box) return;
  const maxW = Math.max(1, innerWidth - 12),
   maxH = Math.max(1, innerHeight - dockSpace() - 6);
  const w = clip(box.w, Math.min(230, maxW), maxW),
   h = clip(box.h, Math.min(142, maxH), maxH);
  const x = clip(box.x, 6, innerWidth - w - 6),
   y = clip(box.y, 6, innerHeight - h - dockSpace());
  Object.assign(p.style, { width: w + "px", height: h + "px", left: x + "px", top: y + "px" });
 }
 function sync() {
  const p = $("#vx-log");
  if (!p) return;
  p.classList.toggle("free-log", !!box);
  if (box) {
   if (p.parentNode !== document.body) document.body.append(p);
   apply();
  } else {
   for (const k of ["width", "height", "left", "top"]) p.style.removeProperty(k);
  }
 }
 function float() {
  const p = $("#vx-log");
  if (!p || p.hidden) return;
  if (!box) {
   const w = Math.min(410, Math.max(1, innerWidth - 12)),
    h = Math.min(440, Math.max(1, innerHeight - dockSpace() - 6));
   box = { x: Math.max(6, innerWidth - w - 14), y: Math.max(6, innerHeight - h - dockSpace()), w, h };
   persist();
   sync();
   panels.update();
  }
  workspacePanelStack.raise(p);
 }
 function dock() {
  box = null;
  persist();
  sync();
  workspacePanelStack.release($("#vx-log"));
  panels.update();
 }
 function boot() {
  workspacePanelStack.boot();
  const p = $("#vx-log"),
   bar = p.querySelector("header"),
   grip = bar.querySelector("b");
  bar.insertAdjacentHTML(
   "beforeend",
   '<button id="vx-reset" title="Reset size and dock" aria-label="Reset size and dock">↺</button>',
  );
  $("#vx-reset").onclick = dock;
  grip.ondblclick = dock;
  grip.title = "Drag to move · Double-click to dock";
  grip.tabIndex = 0;
  grip.setAttribute("aria-label", "Logs. Arrow keys move. Shift and arrows resize. Home docks.");
  for (const dir of ["n", "e", "s", "w", "ne", "nw", "se", "sw"]) {
   const handle = document.createElement("i");
   handle.dataset.edge = dir;
   handle.className = "log-edge log-" + dir;
   handle.style.cursor = dir + "-resize";
   p.append(handle);
  }
  const pos = () => {
   const r = p.getBoundingClientRect();
   return { x: r.left, y: r.top, w: r.width, h: r.height };
  };
  function change(b, dir, dx, dy) {
   const mx = Math.max(1, innerWidth - 12),
    my = Math.max(1, innerHeight - dockSpace() - 6);
   box = { ...b };
   if (dir === "move") {
    box.x += dx;
    box.y += dy;
   } else {
    if (dir.includes("e")) box.w = clip(b.w + dx, Math.min(230, mx), innerWidth - b.x - 6);
    if (dir.includes("s")) box.h = clip(b.h + dy, Math.min(142, my), innerHeight - b.y - dockSpace());
    if (dir.includes("w")) {
     box.x = clip(b.x + dx, 6, b.x + b.w - Math.min(230, mx));
     box.w = b.x + b.w - box.x;
    }
    if (dir.includes("n")) {
     box.y = clip(b.y + dy, 6, b.y + b.h - Math.min(142, my));
     box.h = b.y + b.h - box.y;
    }
   }
   if (!p.classList.contains("free-log")) {
    sync();
    panels.update();
   } else apply();
  }
  p.addEventListener("pointerdown", e => {
   const dir = e.target === grip ? "move" : e.target.dataset.edge;
   if (!dir || e.button !== 0) return;
   drag = { dir, b: pos(), x: e.clientX, y: e.clientY, id: e.pointerId };
   e.target.setPointerCapture(e.pointerId);
  });
  document.addEventListener("pointermove", e => {
   if (!drag || drag.id !== e.pointerId) return;
   const dx = e.clientX - drag.x,
    dy = e.clientY - drag.y;
   if (Math.abs(dx) + Math.abs(dy) < 3) return;
   change(drag.b, drag.dir, dx, dy);
   if (!p.hasPointerCapture(e.pointerId) && e.buttons) p.setPointerCapture(e.pointerId);
  });
  function end(e) {
   if (drag && e.pointerId === drag.id) {
    drag = null;
    if (box) {
     box = pos();
     persist();
    }
   }
  }
  document.addEventListener("pointerup", end);
  document.addEventListener("pointercancel", end);
  grip.onkeydown = e => {
   if (e.key === "Home") {
    dock();
    return;
   }
   const d = { ArrowLeft: [-16, 0], ArrowRight: [16, 0], ArrowDown: [0, 16], ArrowUp: [0, -16] }[e.key];
   if (!d) return;
   e.preventDefault();
   change(pos(), e.shiftKey ? "se" : "move", ...d);
   box = pos();
   persist();
  };
  window.addEventListener("resize", apply);
  restore();
  sync();
 }
 return { boot, sync, float, free: () => !!box };
})();
function bindGlobal() {
 document.addEventListener("visibilitychange", () => document.documentElement.classList.toggle("vi-background", document.hidden));
 document.addEventListener("keydown", e => {
  if (e.key === "Escape" && talkMode) endTalk();
 });
 document.addEventListener("visibilitychange", () => {
  if (document.hidden) endTalk();
 });
 $$("[data-icon]").forEach(n => (n.innerHTML = art27[n.dataset.icon] ? line27(n.dataset.icon) : "•"));
 document.addEventListener("click", e => {
  const route = e.target.closest("[data-route]")?.dataset.route;
  if (route) {
   if (route === "settings" || route === "assistant" || ["dashboard", "writer", "game-master", "library"].includes(route)) {
    state.route = route;
    render();
    $("#main-content").focus();
   }
  }
  const close = e.target.closest("[data-close-dialog]")?.dataset.closeDialog;
  if (close) $(`#${close}`).close();
 });
 document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
   setOrbState("sleeping");
   if (state.voiceMode === "recording") stopVoiceRecording();
   if (briefingReset) stopAssistantAudio();
   else if (state.audio && !state.audio.paused) state.audio.pause();
  } else {
   setOrbState("idle");
   if (state.route === "assistant") loadChats();
  }
 });
}

function setOrbState(value) {
 if (value === "idle" && viBackendOnline === false) value = "offline";
 viFx.set(value);
 for (const node of document.querySelectorAll("[data-orb]")) {
  node.dataset.state = value;
  node.title = `Assistant ${value}`;
 }
 const badge = $("#orb-state");
 if (badge) badge.textContent = value[0].toUpperCase() + value.slice(1);
 const daily = $("#daily-vi-status");
 if (daily) daily.textContent = "Vi · " + value[0].toUpperCase() + value.slice(1);
}

const viFx = (() => {
 let mode = "idle",
  emotion = "",
  timer,
  rows = [],
  filter = "activity",
  lastRoute = "",
  small = false;
 const health = new Map(),
  levels = new WeakMap();
 const el = id => document.getElementById(id);
 const cleared = new WeakSet();
 function draw() {
  const list = el("vx-list");
  if (!list) return;
  const items = rows
   .filter(x => !cleared.has(x))
   .filter(x => (filter === "errors" ? x.bad : filter === "technical" ? x.tech : !x.text.includes("Game Master ·") || x.bad));
  list.textContent = items.length ? "" : "No events";
  for (const item of items.slice().reverse()) {
   const line = document.createElement("div");
   const stamp = document.createElement("time");
   stamp.textContent = item.text.slice(0, 8);
   line.append(stamp, document.createTextNode(item.text.slice(10)));
   if (item.bad) line.className = "vx-bad";
   list.append(line);
  }
 }
 function log(label, bad = false, tech = false) {
  rows.push({ text: new Date().toTimeString().slice(0, 8) + "  " + label, bad, tech });
  if (rows.length > 150) rows.shift();
  try {
   sessionStorage.setItem("vi.events.13", JSON.stringify(rows));
  } catch {}
  if (el("vx-log") && !el("vx-log").hidden) draw();
  if (bad) el("vx-toggle")?.classList.add("vx-bad");
 }
 function boot() {
  if (el("vx-log")) return;
  try {
   small = localStorage.getItem("vi.hidePortrait") === "true";
  } catch {}
  try {
   rows = JSON.parse(sessionStorage.getItem("vi.events.13") || "[]")
    .filter(i => typeof i?.text === "string")
    .slice(-150);
  } catch {
   rows = [];
  }
  document.querySelector(".status-app").outerHTML =
   '<button id="vx-toggle" type="button" aria-label="Logs" title="Logs" aria-expanded="false" aria-controls="vx-log"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><path d="M5 6h14M5 12h14M5 18h14"/></svg><span>Logs</span></button>';
  document.body.insertAdjacentHTML(
   "beforeend",
   '<section hidden id="vx-log" aria-label="Logs"><header><b>Logs</b><select id="vx-filter" aria-label="Log view"><option value="activity">Activity</option><option value="errors">Errors only</option><option value="technical">Technical</option></select><button id="vx-copy">Copy</button><button id="vx-clear">Clear</button><button id="vx-hide" aria-label="Collapse log">' +
    iconSvg("down") +
    '</button></header><div id="vx-list" tabindex="0"></div></section>',
  );

  window.viCore.track("activity-logs", el("vx-log"));
  const toggle = () => {
   const p = el("vx-log"),
    b = el("vx-toggle");
   p.hidden = !p.hidden;
   logWindow.sync();
   panels.update();
   b.setAttribute("aria-expanded", String(!p.hidden));
   b.classList.remove("vx-bad");
   if (!p.hidden) {
    logWindow.float();
    draw();
   } else b.focus();
  };
  el("vx-toggle").onclick = el("vx-hide").onclick = toggle;
  el("vx-filter").onchange = e => {
   filter = e.target.value;
   draw();
  };
  el("vx-copy").onclick = async e => {
   const b = e.currentTarget;
   try {
    await navigator.clipboard.writeText(
     Array.from(el("vx-list").children, x => x.firstChild.textContent + "  " + x.lastChild.textContent).join("\n"),
    );
    b.title = "Copied";
   } catch {
    b.title = "Copy failed";
   }
   setTimeout(() => (b.title = "Copy"), 1500);
  };
  el("vx-clear").onclick = () => {
   rows.forEach(x => cleared.add(x));
   draw();
  };
  iconButtonLabel(el("vx-copy"), "copy", "Copy logs");
  iconButtonLabel(el("vx-clear"), "clear", "Clear logs");
  const logTrigger = el("vx-toggle");
  iconButtonLabel(logTrigger, "terminal", "Logs");
  window.addEventListener("keydown", e => {
   if (e.key === "Escape" && !el("vx-log").hidden) toggle();
  });
  window.addEventListener("error", e =>
   log(
    state.route === "game-master" ? "Game Master · Interface error · line " + e.lineno : "Interface error",
    true,
    state.route === "game-master",
   ),
  );
  window.addEventListener("unhandledrejection", () =>
   log(
    state.route === "game-master" ? "Game Master · Unhandled task failure" : "Unhandled task failure",
    true,
    state.route === "game-master",
   ),
  );
  const request = window.fetch.bind(window);
  window.fetch = async (...args) => {
   let path = "";
   try {
    const u = new URL(args[0]?.url || args[0], location.href);
    if (u.origin === location.origin && u.pathname.startsWith("/api/")) path = u.pathname;
   } catch {}
   if (!path || path === "/api/terminal") return request(...args);
   if (path === "/api/game-master") return request(...args); // sceneRequest owns the sanitized event.
   const category =
    [
     "health",
     "watcher",
     "system",
     "gpu",
     "bridge",
     "applications",
     "desktop",
     "chat",
     "chats",
     "models",
     "voice",
     "tools",
     "settings",
     "vault",
     "build",
    ].find(k => path.split("/").includes(k)) || "service";
   const label =
    {
     "/api/voice/speech": "Speech synthesis",
     "/api/voice/transcribe": "Transcription",
     "/api/tools/application": "Desktop request",
     "/api/tools/test": "Connection test",
     "/api/chat/web-stream": "Web search",
     "/api/chat/stream": "Chat stream",
    }[path] || category[0].toUpperCase() + category.slice(1);
   const start = performance.now();
   try {
    const r = await request(...args);
    if (health.get(category) !== r.status || !["watcher", "health"].includes(category)) {
     const hint = {
      401: "Check credentials",
      403: "Check permissions",
      404: "Resource not found",
      409: "Conflicting change",
      428: "Check vault or Open WebUI key",
      429: "Rate limit reached",
      503: "Service unavailable",
     }[r.status];
     log(
      label + " · HTTP " + r.status + " · " + Math.round(performance.now() - start) + " ms" + (hint ? " · " + hint : ""),
      !r.ok,
      true,
     );
    }
    if (r.ok && health.get(category) >= 400) log(label + " · Connection restored");
    if (r.ok && path === "/api/chats" && r.status === 201) log("New conversation created");
    if (r.ok && path === "/api/tools/test") log("Connection checks completed · See Settings for results");
    health.set(category, r.status);
    return r;
   } catch (e) {
    if (e.name !== "AbortError") log(label + " · Connection failed", true);
    throw e;
   }
  };
  log("Vi Studio started");
 }
 function route() {
  if (lastRoute === state.route) return;
  lastRoute = state.route;
  globalThis.viCore?.route(lastRoute);
  if (["dashboard", "assistant", "library", "settings", "writer", "game-master"].includes(lastRoute))
   log("View · " + lastRoute, false, true);
 }
 function refresh() {
  const box = el("vx-face");
  if (!box) return;
  box.dataset.mode = mode;
  box.dataset.mood = emotion;
  const label = mode === "idle" && emotion ? emotion : mode;
  el("vx-state").textContent = label[0].toUpperCase() + label.slice(1);
 }
 function set(v) {
  if (mode !== v && ["idle", "speaking", "thinking", "listening", "sleeping", "executing", "error", "offline"].includes(v)) {
   mode = v;
   globalThis.viCore?.setMode(v);
   if (v === "thinking") emotion = "";
   if (v === "listening") log("Microphone · Recording started");
   else if (v === "error") log("Assistant operation failed · Check the latest error", true);
   refresh();
  }
 }
 function feel(t) {
  emotion = /sorry|unavailable|failed|désolé|impossible/i.test(t)
   ? "concerned"
   : /\?\s*$/.test(t)
     ? "curious"
     : /great|happy|perfect|merci|parfait|glad|excellent|avec plaisir|!/.test(t.toLowerCase())
       ? "happy"
       : "";
  refresh();
  clearTimeout(timer);
  timer = setTimeout(() => {
   emotion = "";
   refresh();
  }, 9500);
 }
 async function track(audio, blob) {
  window.viAudio?.trackVoice(audio);
  const lip = () => {
   const mouth = el("vx-mouth");
   const power = levels.get(audio)?.[Math.floor(audio.currentTime * 25)] ?? 0;
   if (mouth) mouth.setAttribute("ry", audio.paused || audio.ended ? 1 : 1 + power * 6);
   document.documentElement.style.setProperty("--vi-audio-level", String(audio.paused || audio.ended ? 0 : power));
  };
  let tick;
  audio.addEventListener("playing", () => {
   clearInterval(tick);
   tick = setInterval(() => {
    if (!document.hidden) lip();
   }, 40);
  });
  const stop = () => {
   clearInterval(tick);
   lip();
  };
  audio.addEventListener("pause", stop);
  audio.addEventListener("ended", stop);
  try {
   if (blob.size > 12000000) return;
   const ctx = new OfflineAudioContext(1, 1, 16000),
    buf = await ctx.decodeAudioData(await blob.arrayBuffer()),
    d = buf.getChannelData(0),
    a = [];
   for (let i = 0; i < d.length; i += 640) {
    let sum = 0;
    for (let j = i; j < Math.min(i + 640, d.length); j += 4) sum += d[j] * d[j];
    a.push(Math.min(1, Math.sqrt(sum / 160) * 7));
   }
   levels.set(audio, a);
  } catch {}
 }
 function mount() {
  if (el("vx-face")) return;
  el("chat-messages").insertAdjacentHTML("beforebegin", portrait);
  const compact = () => {
   el("vx-face").classList.toggle("vx-small", small);
   el("vx-size").textContent = small ? "Show portrait" : "";
   el("vx-size").title = small ? "Show portrait" : "Hide portrait";
   el("vx-size").setAttribute("aria-label", el("vx-size").title);
   el("vx-size").setAttribute("aria-expanded", String(!small));
  };
  el("vx-size").onclick = () => {
   small = !small;
   try {
    localStorage.setItem("vi.hidePortrait", String(small));
   } catch {}
   compact();
  };
  compact();
  refresh();
  conversationFit.start();
 }
 const portrait =
  `<div id="vx-face"><span id="vx-state"></span><button id="vx-size">` +
  `</button>
<svg viewBox="0 0 480 260" aria-hidden="true"><defs>` +
  `<linearGradient id="vxGradient" x1="0" x2="1" y1="0" y2="1"><stop stop-color="#81f6ed"/>` +
  `<stop offset="1" stop-color="#a993ff"/></linearGradient></defs>` +
  `<g fill="none" stroke="url(#vxGradient)" class="vi-rings"><ellipse cx="240" cy="130" rx="120" ry="43"/>` +
  `<ellipse cx="240" cy="130" rx="94" ry="75" transform="rotate(-32 240 130)"/>` +
  `<ellipse cx="240" cy="130" rx="94" ry="75" transform="rotate(32 240 130)"/></g>` +
  `<circle cx="240" cy="130" r="112" fill="none" stroke="#90d5ff" stroke-width=".8" opacity=".36" stroke-dasharray="74 12 2 6 2 8 33 39"/>
<path fill="none" stroke="#89fff6" stroke-width="1.4" d="M136 130a104 104 0 0 1 43-84 M301 214a104 104 0 0 0 43-84"/>
<path class="vi-mark" transform="translate(-6 0)" stroke="#d4ffff" stroke-width=".6" d="M192 87h20l25 62 25-48h20l-38 73h-18z M267 91l7-13h20l-7 13z" fill="url(#vxGradient)"/>` +
  `<circle class="vi-orbit-point" cx="357" cy="119" r="3" fill="#b9faff"/>` +
  `<ellipse id="vx-mouth" cx="240" cy="130" rx="1" ry="1" opacity="0"/></svg></div>`;
 function name(v) {
  return String(v || "")
   .replace(/[^a-zA-Z0-9 ._():/-]/g, "")
   .slice(0, 48);
 }
 function action(a) {
  if (["open", "close"].includes(a?.action)) log("Vi Bridge · " + a.action + " request accepted · " + name(a.application));
 }
 return { boot, route, set, feel, track, mount, log, name, action, portrait };
})();

const conversationFit = (() => {
 let size, changes;
 function stop() {
  size?.disconnect();
  changes?.disconnect();
 }
 function start() {
  stop();
  const host = document.getElementById("chat-messages"),
   face = document.getElementById("vx-face");
  if (!host || !face || !window.ResizeObserver) return;
  function fit() {
   const first = host.firstElementChild,
    last = host.lastElementChild;
   let rise = 0;
   const beside = parseFloat(getComputedStyle(face).marginBottom) < 0;
   if (
    !beside &&
    first?.matches(".message.user") &&
    host.childElementCount <= 2 &&
    host.clientWidth >= 450 &&
    face.offsetHeight > 40
   ) {
    const status = document.getElementById("vx-state");
    const space = first.getBoundingClientRect().left - status.getBoundingClientRect().right;
    face.style.setProperty("--wave-end", Math.max(0, space - 18) + "px");
    if (space > 18) {
     const height = face.offsetHeight;
     const limit = Math.min(height, first.offsetHeight);
     const needed = last.getBoundingClientRect().bottom - first.getBoundingClientRect().top + 24;
     const available = host.clientHeight + parseFloat(getComputedStyle(host).marginTop);
     if (needed <= available + limit - 2) rise = limit;
    }
   }
   if (!rise) face.style.setProperty("--wave-end", "36cqw");
   const margin = -rise + "px";
   if (host.style.marginTop !== margin) host.style.marginTop = margin;
  }
  size = new ResizeObserver(fit);
  function observe() {
   size.disconnect();
   size.observe(host);
   size.observe(face);
   size.observe(document.getElementById("vx-state"));
   if (host.childElementCount <= 2) for (const m of host.children) size.observe(m);
   fit();
  }
  changes = new MutationObserver(observe);
  changes.observe(host, { childList: true });
  observe();
 }
 return { start, stop };
})();

const panels = (() => {
 const get = (k, d) => {
  try {
   return localStorage.getItem("vi14." + k) ?? d;
  } catch {
   return d;
  }
 };
 const save = (k, v) => {
  try {
   localStorage.setItem("vi14." + k, String(v));
  } catch {}
 };
 const narrow = globalThis.matchMedia ? matchMedia("(max-width: 760px)") : { matches: false };
 let menu = get("menu", globalThis.innerWidth > 1050 ? "1" : "0") === "1",
  history = get("history", "1") === "1",
  mobile = false;
 function rail() {
  $("#app").classList.remove("folded");
  for (const b of document.querySelectorAll("#primary-nav button")) {
   const t = b.querySelector(".nav-text");
   if (b.dataset.route === "library" && t) t.textContent = "Builder";
   b.title = t?.textContent.trim() || b.title;
   b.setAttribute("aria-label", b.title);
  }
 }
 function update() {
  const layout = $("#assistant-layout"),
   panel = $("#vx-log"),
   btn = $("#vi-history");
  if (!btn) return;
  btn.hidden = !layout;
  $("#shell-new-chat").hidden = true;
  if (!layout) return;
  const head = $(".vi-chat-actions");
  if (btn.parentNode !== head) head.append(btn);
  if (panel && !logWindow.free() && panel.parentNode !== layout) layout.append(panel);
  const log = panel && !panel.hidden;
  const show = narrow.matches ? mobile : history;
  const fold = $("#vi-fold");
  if (fold) fold.onclick = () => btn.click();
  btn.setAttribute("aria-controls", "vi-history-panel");
  layout.classList.toggle("history-open", show);
  layout.classList.toggle("log-up", !!log && !logWindow.free());
  btn.setAttribute("aria-expanded", String(show));
  btn.title = show ? "Hide chat history" : "Show chat history";
  btn.setAttribute("aria-label", btn.title);
 }
 function before() {
  conversationFit.stop();
  const btn = $("#vi-history");
  if (btn) {
   btn.hidden = true;
   $(".topbar-actions").prepend(btn);
  }
  const p = $("#vx-log");
  if (p && p.parentNode !== document.body) document.body.append(p);
 }
 function boot() {
  rail();
  $("#shell-new-chat").innerHTML = iconSvg("add");
  $("#shell-new-chat").onclick = () => $("#new-chat")?.click();
  $(".topbar-actions").insertAdjacentHTML(
   "afterbegin",
   '<button id="vi-history" type="button" hidden><svg width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><rect x="2" y="3" width="16" height="14" rx="2"/><path d="M12 3v14"/></svg><span>History</span></button>',
  );
  $("#vi-history").onclick = () => {
   if (narrow.matches) mobile = !mobile;
   else {
    history = !history;
    save("history", history ? 1 : 0);
   }
   update();
   $("#vi-history").focus();
  };
  narrow.addEventListener("change", () => {
   mobile = false;
   update();
  });
  document.addEventListener("keydown", e => {
   if (e.key === "Escape" && narrow.matches) {
    mobile = false;
    menu = false;
    rail();
    update();
   }
  });
 }
 return { boot, before, update };
})();

function vaultClosed(s) {
 return s.credential_storage_mode === "encrypted_vault" && s.encrypted_vault?.exists && !s.encrypted_vault.unlocked;
}
function vaultNotice(s) {
 const slot = $("#vault-notice");
 if (!slot) return;
 slot.hidden = !vaultClosed(s);
 if (slot.hidden) return;
 slot.querySelector("button").onclick = () => {
  const field = $("#vault-password");
  if (!field) return;
  $("#" + field.closest("[role=tabpanel]")?.getAttribute("aria-labelledby"))?.click();
  for (let box = field.closest("details"); box; box = box.parentElement.closest("details")) box.open = true;
  field.scrollIntoView({ block: "center" });
  field.focus({ preventScroll: true });
 };
}
async function requestModels(show = false) {
 try {
  const s = await api("/api/settings");
  if (vaultClosed(s) || s.openwebui_credential_saved === false) {
   state.models = [];
   updateModelSelects();
   const msg = vaultClosed(s) ? "Vault locked. Unlock it to load models." : "Open WebUI key unavailable. Check Settings.";
   if (show) toast(msg);
   if ($("#model-summary")) $("#model-summary").textContent = msg;
   if (state.route === "assistant") await checkAccess();
   return null;
  }
  return await refreshModels(show);
 } catch (e) {
  if (e.status === 428 && state.route === "assistant") await checkAccess().catch(() => {});
  if (show) toast(e.status === 428 ? "Check your vault and Open WebUI key in Settings." : e.message);
  return null;
 }
}
function installErrorClose() {
 const panel = $("#startup-error");
 if (!panel || panel.querySelector("button")) return;
 const close = document.createElement("button");
 close.type = "button";
 close.className = "button secondary";
 close.textContent = "Dismiss";
 close.onclick = () => {
  panel.hidden = true;
 };
 panel.append(close);
}

const serviceUI = (() => {
 let last = null,
  timer,
  tab;
 const names = ["Ollama", "Open WebUI", "Kokoro", "Whisper", "Vosk", "Vi Bridge"];
 const card =
  `<section class="card vi-search-settings" id="ops-card"><span class="eyebrow">Smart Launcher</span>` +
  `<h2>Local services</h2><div id="ops-list"></div>` +
  `<p>Services start in this order. Whisper runs inside Open WebUI and is loaded as soon as that answers.</p>
 <div class="ops-buttons">` +
  `<button data-op="check">Check</button><button data-op="retry">Start missing</button>` +
  `<button data-op="choose">Choose Bridge launcher</button></div>
 <label class="field">On exit<select id="op-mode">` +
  `<option value="keep">Keep services running</option>` +
  `<option value="owned">Stop services started by Vi Studio</option>` +
  `<option value="full">Full shutdown · ask first</option></select>` +
  `</label>
 <p>Only managed processes can be stopped. Other apps may share these services. Use Quit for a reliable exit.</p>
 <div class="ops-buttons">` +
  `<button data-op="quit">Quit Vi Studio</button></div>
 <h2>Diagnostics</h2>` +
  `<p>Automatic on launch. Screenshots use a separate test profile and fictional chats. Live errors include type and location only.</p>
 <div class="ops-buttons">` +
  `<button data-op="diagnose">Run checks</button><span id="op-result"></span>` +
  `<a id="op-report" hidden href="/api/diagnostic.zip" download>Download ZIP</a></div></section>`;
 function show(d) {
  last = d;
  const entry = $("#startup-services");
  if (entry) entry.textContent = names.map(n => n + " · " + d.services[n]).join("\n");
  const pills = $("#op-pills");
  if (pills && !pills.hidden) {
   for (const [i, n] of names.entries()) {
    const b = pills.children[i];
    b.textContent = n + " · " + d.services[n] + " ↻";
    b.disabled = d.busy;
    b.title = "Restart " + n;
   }
  }
  const list = $("#ops-list");
  if (!list) return;
  if (!list.childElementCount)
   names.forEach((name, i) => {
    const row = document.createElement("div");
    row.innerHTML = '<b></b><span></span><button data-op="restart" data-i="' + i + '">Restart</button>';
    row.firstChild.textContent = name;
    list.append(row);
   });
  names.forEach((n, i) => {
   const row = list.children[i];
   row.children[1].textContent = d.services[n];
   row.lastChild.disabled = d.busy;
   row.dataset.up = String(/^(Online|Reachable)/.test(d.services[n]));
  });
  foldValue(list, list.querySelectorAll("[data-up=true]").length + " of " + names.length + " online");
  if (document.activeElement !== $("#op-mode")) $("#op-mode").value = d.mode;
  $("#op-result").textContent = d.diagnostics;
  $("#op-report").hidden = ["Running", "Not run", "Report failed"].includes(d.diagnostics);
 }
 async function refresh() {
  try {
   const d = await api("/api/ops");
   if (!d.services) return;
   const before = last;
   show(d);
   // Open WebUI is used as soon as it answers, without waiting for the other services.
   const webuiUp = before && before.services["Open WebUI"] !== "Online" && d.services["Open WebUI"] === "Online";
   if ((webuiUp || (before?.busy && !d.busy)) && !$("#vi-entry")) {
    health().catch(() => {});
    if (!state.models.length) requestModels(false).catch(() => {});
   }
  } catch {}
 }
 async function act(action, extra = {}) {
  try {
   const data = await api("/api/ops", { method: "POST", body: JSON.stringify({ action, ...extra }) });
   if (data.busyExit) throw Error("Wait for the current service check before quitting.");
   if (!data.services) throw Error("Operation unavailable.");
   show(data);
   if (action === "quit") {
    document.body.replaceChildren();
    const message = document.createElement("p");
    message.style.padding = "10vw";
    message.textContent = "Vi Studio is closing. You can close this window.";
    document.body.append(message);
    clearInterval(timer);
   }
  } catch (e) {
   toast(e.message);
  }
 }
 function settings() {
  const target = $("#ops-card");
  if (!target) return;
  if (location.port !== "8776") {
   target.innerHTML =
    '<h2>Local services</h2><div id="ops-list" aria-live="polite"></div><button class="button secondary" type="button">Check services</button>';
   const check = target.querySelector("button"),
    list = target.querySelector("#ops-list");
   check.onclick = async () => {
    if (check.disabled || document.hidden) return;
    check.disabled = true;
    list.textContent = "Checking…";
    try {
     const data = await api("/api/ops");
     list.replaceChildren();
     for (const name of names) {
      const row = document.createElement("div"),
       label = document.createElement("b"),
       value = document.createElement("span");
      label.textContent = name;
      value.textContent = data.services[name] || "Unknown";
      row.append(label, value);
      list.append(row);
     }
    } catch {
     list.textContent = "Service status unavailable.";
    } finally {
     check.disabled = false;
    }
   };
   check.click();
   return;
  }
  if (last) show(last);
  refresh();
  $("#op-mode").onchange = e => act("mode", { mode: e.target.value });
  target.onclick = async e => {
   const btn = e.target.closest("[data-op]");
   if (!btn) return;
   const action = btn.dataset.op,
    name = names[+btn.dataset.i];
   if (
    action === "restart" &&
    !(await confirmAction("Restart " + name + "?", "This can interrupt other applications using the service."))
   )
    return;
   if (
    action === "quit" &&
    !(await confirmAction(
     "Quit Vi Studio?",
     (last?.mode === "full"
      ? "Stop all managed Vi services, including those already running. "
      : last?.mode === "owned"
        ? "Stop services started by this session. "
        : "Leave services running. ") + "Unsaved drafts may be lost.",
    ))
   )
    return;
   act(action, { name, confirmed: true });
  };
 }
 function boot() {
  if (location.port !== "8776" && location.hash !== "#ui-test") {
   const b = $("#wt-services");
   if (b) b.onclick = () => $('.nav-item[data-route="settings"]').click();
   return;
  }
  tab = crypto.randomUUID();
  const notify = open => {
   try {
    navigator.sendBeacon("/api/presence", new Blob([JSON.stringify({ tab, open })], { type: "application/json" }));
   } catch {}
  };
  notify(true);
  window.addEventListener("pagehide", () => notify(false));
  window.addEventListener("pageshow", e => {
   if (e.persisted) notify(true);
  });
  refresh();
  timer = setInterval(() => {
   if (
    !document.hidden &&
    ($("#op-pills:not([hidden])") || $("#vi-entry") || $("#ops-card") || last?.busy || last?.diagnostics === "Running")
   )
    refresh();
  }, 1800);
  const pills = $("#op-pills");
  for (const name of names) {
   const b = document.createElement("button");
   b.textContent = name;
   b.onclick = async () => {
    if (await confirmAction("Restart " + name + "?", "This can interrupt other applications using this service."))
     act("restart", { name, confirmed: true });
   };
   pills.append(b);
  }
  $("#wt-services").onclick = () => {
   pills.hidden = !pills.hidden;
   if (!pills.hidden) {
    if (last) show(last);
    act("check");
    $("#wt-scroll").scrollTop = 0;
   }
  };
 }
 async function quit() {
  const mode = last?.mode;
  const services = {
   full: "All managed Vi services will stop.",
   owned: "Services started by Vi Studio will stop.",
   keep: "Local services will stay running.",
  };
  if (
   !(await confirmAction(
    "Quit Vi Studio?",
    "The Vi Studio server will stop. " + (services[mode] || "Local services follow the On exit setting."),
   ))
  )
   return;
  if (noteGuard?.root.isConnected && noteGuard.pending()) {
   if (!(await noteGuard.save()) || noteGuard.pending()) {
    toast("Finish saving in Writer before quitting.");
    return;
   }
  }
  if (location.port !== "8776") {
   try {
    await api("/api/studio/quit", { method: "POST", body: "{}" });
    document.body.replaceChildren();
    const message = document.createElement("p");
    message.textContent = "Vi Studio is closing. You can close this window.";
    document.body.append(message);
   } catch (e) {
    toast(e.message);
   }
  } else await act("quit", { confirmed: true });
 }
 return { settings, card, boot, quit };
})();

async function init() {
 if (typeof window.viCore?.track !== "function" || !window.viCore.catalog?.length) {
  window.viReportStartupError?.("Vi Core could not load. Quit the old Studio server, relaunch Vi Studio, then reload this page.");
  return;
 }
 bindNotes();
 installErrorClose();
 let flight;
 try {
  serviceUI.boot();
  flight = await welcome();
  try {
   viFx.boot();
   logWindow.boot();
  } catch (e) {
   console.warn("Logs unavailable");
  }
  panels.boot();
  bindGlobal();
  bindWatcher();
  window.viMusic?.boot();
  api("/api/build")
   .then(result => {
    if (result.build !== "vi-studio-23") throw Error();
   })
   .catch(() => toast("Restart Vi Studio to load R2.3."));
  render();
  flight?.land();
  // Keep the shell usable while optional local services are checked.
  await Promise.allSettled([health(), loadSettings(), requestModels(false)]);
  if (state.route === "dashboard") refreshDashboardWidgets();
  startSession().catch(e => toast(e.message));
 } catch (error) {
  flight?.end();
  window.viReportStartupError?.(error);
 }
}
// The scripts after this one still have to run: shell-autohide.js changes the room of the Dashboard, and a first
// visit keeps the layout made for the room it finds.
document.addEventListener("DOMContentLoaded", () => init().catch(error => window.viReportStartupError?.(error)));

/* Logs terminal: explicit local shell access, never started automatically. */
(function () {
 if (!document.documentElement || typeof TextDecoder === "undefined") return;
 let id = null,
  timer = null,
  decoder = new TextDecoder(),
  mounted = false;
 const call = async (op, extra = {}) => {
  const r = await fetch("/api/terminal", {
   method: "POST",
   headers: { "Content-Type": "application/json" },
   body: JSON.stringify({ op, id, ...extra }),
  });
  const data = await r.json();
  if (!r.ok) throw Error(data.error?.message || "Terminal unavailable");
  return data;
 };
 function mount() {
  const panel = document.getElementById("vx-log");
  if (!panel || mounted) return false;
  mounted = true;
  const tabs = document.createElement("div"),
   term = document.createElement("section"),
   out = document.createElement("pre"),
   input = document.createElement("textarea");
  tabs.className = "vx-modes";
  term.className = "vx-terminal";
  term.hidden = true;
  const button = (label, fn) => {
   const b = document.createElement("button");
   b.type = "button";
   b.textContent = label;
   b.onclick = fn;
   const icon = { "Start Shell": "playNext", "Close Shell": "stop" }[label];
   if (icon) iconButtonLabel(b, icon, label);
   return b;
  };
  const logs = button("Logs", () => show(false)),
   terminal = button("Terminal", () => show(true));
  const copy = document.getElementById("vx-copy"),
   clear = document.getElementById("vx-clear"),
   copyLog = copy.onclick,
   clearLog = clear.onclick;
  tabs.append(logs, terminal, copy, clear);
  copy.onclick = async e => {
   if (term.hidden) return copyLog(e);
   try {
    await navigator.clipboard.writeText(out.textContent);
    toast("Copied");
   } catch {
    toast("Copy unavailable");
   }
  };
  clear.onclick = () => {
   if (term.hidden) clearLog();
   else out.textContent = "";
  };
  panel.querySelector("header").after(tabs);
  out.className = "vx-terminal-output";
  out.tabIndex = 0;
  input.rows = 3;
  input.placeholder = "Enter a shell command or paste Python code…";
  input.setAttribute("aria-label", "Terminal input");
  const controls = document.createElement("div");
  controls.className = "vx-shell-controls";
  const start = button("Start Shell", async () => {
   if (!confirm("Start a local shell with your user permissions? Commands can modify your files.")) return;
   try {
    id = (await call("start")).id;
    start.disabled = true;
    poll();
    timer = setInterval(poll, 700);
   } catch (e) {
    out.textContent += e.message + "\n";
   }
  });
  const sendCommand = async () => {
   if (!id) return;
   try {
    await call("input", { text: input.value + "\n" });
    input.value = "";
   } catch (e) {
    out.textContent += e.message + "\n";
   }
  };
  const stop = button("Close Shell", async () => {
   if (id)
    try {
     await call("close");
    } catch {}
   id = null;
   clearInterval(timer);
   start.disabled = false;
  });
  const interrupt = button("Ctrl+C", async () => {
   if (id) await call("input", { text: "\x03" });
  });
  input.addEventListener("keydown", e => {
   if (e.ctrlKey && e.key.toLowerCase() === "c" && input.selectionStart === input.selectionEnd) {
    e.preventDefault();
    interrupt.onclick().catch(e => toast(e.message));
   }
  });
  controls.append(start, stop);
  term.append(out, input, controls);
  panel.append(term);
  function show(t) {
   term.hidden = !t;
   for (const x of ["vx-list", "vx-filter"]) document.getElementById(x).hidden = t;
   terminal.setAttribute("aria-pressed", String(t));
   logs.setAttribute("aria-pressed", String(!t));
   if (t) input.focus();
  }
  async function poll() {
   if (!id) return;
   try {
    const r = await call("poll");
    if (r.output) {
     const bytes = Uint8Array.from(atob(r.output), c => c.charCodeAt(0));
     out.textContent = (
      out.textContent +
      decoder
       .decode(bytes, { stream: true })
       .replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, "")
       .replace(/\r/g, "")
     ).slice(-100000);
     out.scrollTop = out.scrollHeight;
    }
    if (r.closed) {
     id = null;
     clearInterval(timer);
     start.disabled = false;
    }
   } catch (e) {
    out.textContent += e.message + "\n";
    id = null;
    clearInterval(timer);
    start.disabled = false;
   }
  }
  input.addEventListener("keydown", e => {
   if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    sendCommand();
   }
  });
  show(false);
  return true;
 }
 if (!mount()) {
  const observer = new MutationObserver(() => {
   if (mount()) observer.disconnect();
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });
 }
})();
/* Vi Workspace: compact floating Watcher and command placement. */
(function () {
 if (!document.documentElement) return;
 function apply() {
  const commands = document.querySelector("#ask-vi-panel #vx-prompts");
  const message = document.querySelector('#ask-vi-panel textarea[aria-label="Message Vi"]');
  if (commands && message && commands.nextElementSibling !== message) {
   message.before(commands);
  }
  const detail = document.getElementById("wt-detail");
  if (detail && !detail.classList.contains("workspace-watcher")) {
   detail.classList.add("workspace-watcher");
   const head = detail.querySelector(".wt-head");
   const grip = document.createElement("button");
   grip.type = "button";
   grip.className = "workspace-watcher-resize";
   grip.textContent = "⤢";
   grip.title = "Resize Watcher (drag or use arrow keys)";
   grip.setAttribute("aria-label", "Resize Vi Watcher");
   detail.append(grip);
   const sizeKey = "vi.workspace.watcher.size";
   const setSize = (w, h) => {
    detail.style.width = Math.max(Math.min(280, innerWidth - 16), Math.min(w, innerWidth - 16)) + "px";
    // Pulled down from where it stands, it stops at the floating buttons.
    const most = innerHeight - dockSpace() - (parseFloat(detail.style.top) || 8);
    detail.style.height = Math.max(Math.min(160, most), Math.min(h, most)) + "px";
    detail.style.setProperty("--watcher-height", detail.style.height);
    detail.classList.add("watcher-sized");
   };
   // The size asked for: the one on screen is still moving towards it.
   const sizeNow = () => {
    const r = detail.getBoundingClientRect(),
     sized = detail.classList.contains("watcher-sized");
    return {
     w: (sized && parseFloat(detail.style.width)) || r.width,
     h: (sized && parseFloat(detail.style.getPropertyValue("--watcher-height"))) || r.height,
    };
   };
   const saveSize = () => {
    try {
     localStorage.setItem(sizeKey, JSON.stringify(sizeNow()));
    } catch {}
   };
   try {
    const size = JSON.parse(localStorage.getItem(sizeKey));
    if (Number.isFinite(size?.w) && Number.isFinite(size?.h)) setSize(size.w, size.h);
   } catch {}
   let resize = null;
   grip.onpointerdown = e => {
    if (e.button !== 0) return;
    const r = detail.getBoundingClientRect();
    resize = { x: e.clientX, y: e.clientY, w: r.width, h: r.height };
    detail.style.left = r.left + "px";
    detail.style.top = r.top + "px";
    detail.style.right = detail.style.bottom = "auto";
    grip.setPointerCapture(e.pointerId);
    e.preventDefault();
   };
   grip.onpointermove = e => {
    if (resize) setSize(resize.w + e.clientX - resize.x, resize.h + e.clientY - resize.y);
   };
   grip.onlostpointercapture = () => {
    if (resize) saveSize();
    resize = null;
   };
   grip.onkeydown = e => {
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) return;
    e.preventDefault();
    const { w, h } = sizeNow();
    setSize(
     w + (e.key === "ArrowRight" ? 16 : e.key === "ArrowLeft" ? -16 : 0),
     h + (e.key === "ArrowDown" ? 16 : e.key === "ArrowUp" ? -16 : 0),
    );
    saveSize();
   };

   let drag = null;
   const clamp = (x, y) => {
    const r = detail.getBoundingClientRect();
    detail.style.left = Math.max(4, Math.min(x, innerWidth - r.width - 4)) + "px";
    detail.style.top = Math.max(4, Math.min(y, innerHeight - r.height - dockSpace())) + "px";
    detail.style.right = detail.style.bottom = "auto";
   };
   head?.addEventListener("pointerdown", e => {
    if (e.button !== 0 || e.target.closest("button")) return;
    const r = detail.getBoundingClientRect();
    drag = [e.clientX - r.left, e.clientY - r.top];
    head.setPointerCapture(e.pointerId);
    e.preventDefault();
   });
   head?.addEventListener("pointermove", e => {
    if (drag) clamp(e.clientX - drag[0], e.clientY - drag[1]);
   });
   head?.addEventListener("lostpointercapture", () => {
    drag = null;
   });
   window.addEventListener("resize", () => {
    if (detail.style.left && !detail.inert) {
     const r = detail.getBoundingClientRect();
     clamp(r.left, r.top);
    }
   });
  }
 }
 const observer = new MutationObserver(apply);
 observer.observe(document.documentElement, { childList: true, subtree: true });
 apply();
})();
/* Workspace resource control */
(function () {
 if (!document.documentElement) return;
 function mount() {
  const pocket = document.getElementById("vi-pocket");
  if (!pocket || document.getElementById("workspace-release")) return;
  const button = document.createElement("button");
  button.id = "workspace-release";
  button.type = "button";
  button.innerHTML =
   '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><rect x="5" y="6" width="14" height="12" rx="2"/><path d="M8 3v3m4-3v3m4-3v3M8 18v3m4-3v3m4-3v3M8 10h8m-8 4h8"/></svg>';
  button.title = "Unload local Ollama models";
  button.setAttribute("aria-label", "Free local model memory");
  const clock = document.createElement("time");
  clock.id = "studio-clock";
  const part = (name, label) => {
   const b = document.createElement("button");
   b.type = "button";
   b.className = name;
   b.setAttribute("aria-label", label);
   b.title = label;
   clock.append(b);
   return b;
  };
  const date = part("studio-date", "Open calendar"),
   time = part("studio-time", "Timer");
  date.onclick = () =>
   window.viPlanner.open(
    api,
    "calendar",
    () => {
     if (state.route === "dashboard") refreshDashboardWidgets();
    },
    undefined,
    undefined,
    { view: "month" },
   );
  time.onclick = () => window.viTimer?.open(time);
  const tick = () => {
   const d = new Date(),
    two = n => String(n).padStart(2, "0");
   const day = [two(d.getDate()), two(d.getMonth() + 1), two(d.getFullYear() % 100)].join("-");
   const hours = [two(d.getHours()), two(d.getMinutes()), two(d.getSeconds())].join(":");
   if (date.textContent !== day) date.textContent = day;
   if (time.textContent !== hours) time.textContent = hours;
   clock.title = day + "  " + hours;
   clock.dateTime = d.toISOString();
  };
  tick();
  setInterval(tick, 1000);
  pocket.prepend(clock, button);
  button.onclick = () => window.viUnload().catch(() => {});
  window.viUnload = async () => {
   if (button.disabled) return "Unload in progress.";
   const start = performance.now();
   viFx.log("Unload · requested");
   button.disabled = true;
   try {
    const r = await api("/api/workspace/release", { method: "POST", body: JSON.stringify({}) });
    const result = r.released.length ? "Unloaded: " + r.released.join(", ") : "No Ollama models were loaded.";
    viFx.log("Unload · " + result + " · " + Math.round(performance.now() - start) + " ms");
    toast(result);
    if (typeof watcherSnapshot === "function") watcherSnapshot();
    return result;
   } catch (e) {
    viFx.log("Unload · " + e.message, true);
    toast(e.message);
    throw e;
   } finally {
    button.disabled = false;
   }
  };
 }
 const observer = new MutationObserver(mount);
 observer.observe(document.documentElement, { childList: true, subtree: true });
 mount();
})();
// Game Master is an available workspace.
document.querySelector('.nav-item[data-route="game-master"] .nav-soon')?.remove();

// Reorder status controls without changing their click handlers.
(function () {
 const ids = ["studio-clock", "workspace-release", "quick", "vi", "vx-toggle"];
 function init() {
  const pocket = document.getElementById("vi-pocket");
  if (!pocket) return false;
  const quick = pocket.querySelector('[aria-label="Quick Note"]');
  const vi = pocket.querySelector('[aria-label="Vi"]');
  const items = [document.getElementById(ids[0]), document.getElementById(ids[1]), quick, vi, document.getElementById(ids[4])];
  if (items.some(x => !x)) return false;
  const map = new Map(ids.map((id, i) => [id, items[i]]));
  let order = ids.slice();
  try {
   const saved = JSON.parse(localStorage.getItem("vi-status-order"));
   if (Array.isArray(saved)) order = [...new Set([...saved.filter(x => map.has(x)), ...ids])];
  } catch {}
  function apply() {
   order.forEach(id => {
    const el = map.get(id);
    el.style.order = "0";
    pocket.append(el);
   });
  }
  apply();
  function persist() {
   try {
    localStorage.setItem("vi-status-order", JSON.stringify(order));
   } catch {}
  }
  let dragged = null;
  for (const [id, el] of map) {
   el.draggable = true;
   el.title = (el.title || id) + " · Drag or Alt+Left/Right to reorder";
   el.setAttribute("aria-keyshortcuts", "Alt+ArrowLeft Alt+ArrowRight");
   if (id === "studio-clock") {
    el.tabIndex = 0;
    el.setAttribute("aria-label", "Clock · Alt+Left/Right to reorder");
   }
   el.addEventListener("keydown", e => {
    if (!e.altKey || !["ArrowLeft", "ArrowRight"].includes(e.key)) return;
    e.preventDefault();
    const focused = document.activeElement,
     from = order.indexOf(id),
     to = from + (e.key === "ArrowLeft" ? -1 : 1);
    if (to < 0 || to >= order.length) return;
    [order[from], order[to]] = [order[to], order[from]];
    apply();
    persist();
    focused.focus();
   });
   el.addEventListener("dragstart", e => {
    dragged = id;
    e.dataTransfer.setData("text/plain", id);
    e.dataTransfer.effectAllowed = "move";
   });
   el.addEventListener("dragover", e => {
    if (dragged) {
     e.preventDefault();
     e.dataTransfer.dropEffect = "move";
    }
   });
   el.addEventListener("drop", e => {
    if (!dragged) return;
    e.preventDefault();
    if (dragged !== id) {
     order = order.filter(x => x !== dragged);
     const rect = el.getBoundingClientRect();
     const index = order.indexOf(id) + (e.clientX > rect.left + rect.width / 2 ? 1 : 0);
     order.splice(index, 0, dragged);
     apply();
     persist();
    }
    dragged = null;
   });
   el.addEventListener("dragend", () => (dragged = null));
  }
  return true;
 }
 if (!init()) {
  const observer = new MutationObserver(() => {
   if (init()) observer.disconnect();
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });
 }
})();

(function () {
 function init() {
  const chevron = document.getElementById("watcher-mode");
  if (!chevron) return;
  const menu = document.createElement("div");
  menu.id = "watcher-mode-menu";
  menu.hidden = true;
  menu.setAttribute("role", "menu");
  document.body.append(menu);
  chevron.setAttribute("aria-expanded", "false");
  chevron.setAttribute("aria-controls", menu.id);
  function close(restore = false) {
   menu.hidden = true;
   chevron.setAttribute("aria-expanded", "false");
   if (restore) chevron.focus();
  }
  function toggle(e) {
   e.preventDefault();
   e.stopPropagation();
   if (!menu.hidden) {
    close();
    return;
   }
   const r = chevron.getBoundingClientRect();
   menu.style.left = Math.max(8, Math.min(innerWidth - 160, r.left)) + "px";
   menu.style.bottom = innerHeight - r.top + 6 + "px";
   for (const b of menu.querySelectorAll("button")) b.setAttribute("aria-checked", String(b.dataset.mode === dockPrefs.mode));
   menu.hidden = false;
   chevron.setAttribute("aria-expanded", "true");
   (menu.querySelector("[aria-checked=true]") || menu.firstElementChild).focus();
  }
  for (const mode of ["minimal", "standard", "expanded"]) {
   const b = document.createElement("button");
   b.type = "button";
   b.textContent = mode[0].toUpperCase() + mode.slice(1);
   b.dataset.mode = mode;
   b.setAttribute("role", "menuitemradio");
   b.onclick = () => {
    dockMode(mode);
    close(true);
   };
   menu.append(b);
  }
  chevron.addEventListener("click", toggle);
  menu.addEventListener("keydown", e => {
   const buttons = [...menu.querySelectorAll("button")],
    i = buttons.indexOf(document.activeElement);
   if (["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) {
    e.preventDefault();
    buttons[
     e.key === "Home"
      ? 0
      : e.key === "End"
        ? buttons.length - 1
        : (i + (e.key === "ArrowDown" ? 1 : -1) + buttons.length) % buttons.length
    ].focus();
   }
   if (e.key === "Tab") close();
  });
  document.addEventListener("click", e => {
   if (!menu.contains(e.target) && e.target !== chevron) close();
  });
  document.addEventListener(
   "keydown",
   e => {
    if (e.key === "Escape" && !menu.hidden) {
     e.preventDefault();
     e.stopImmediatePropagation();
     close(true);
    }
   },
   true,
  );
 }
 if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
 else init();
})();
// 'Ctrl+Q' for a key press, or '' when it cannot be a shortcut. Digits go by
// position, so that AZERTY keyboards need no Shift.
function viCombo(e) {
 const key = /^Digit\d$/.test(e.code)
  ? e.code.slice(5)
  : e.code === "Space"
    ? "Space"
    : /^([a-z0-9]|f([1-9]|1[0-2]))$/i.test(e.key)
      ? e.key.toUpperCase()
      : "";
 if (!key || !(e.ctrlKey || e.altKey || e.metaKey)) return "";
 return [e.ctrlKey && "Ctrl", e.altKey && "Alt", e.shiftKey && "Shift", e.metaKey && "Meta", key].filter(Boolean).join("+");
}
(() => {
 const labels = {
  off: "Vi is not listening. Click to start listening.",
  standby: "Vi is waiting for the wake word. Click to stop listening.",
  listening: "Vi is listening to you. Click to stop listening.",
  busy: "Vi is working. Click to stop listening.",
 };
 const sleep = ms => new Promise(ok => setTimeout(ok, ms));
 const dotStates = {
  off: "Not listening",
  standby: "Waiting for the wake word",
  listening: "Listening for commands",
  busy: "Listening for commands",
 };
 // The widget logo is the switch; it and the Vi icon in the dock carry the same dot.
 let current = "off",
  chatting = false,
  starting = false,
  heard = "";
 window.viIsStop = text =>
  ["stop", "arrete", "stop stop"].includes(
   String(text)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z ]+/g, " ")
    .trim(),
  );
 function show(data) {
  current = labels[data.state] ? data.state : "off";
  heard = data.message || "";
  // From the wake word until Vi Ear is back in standby, the music is lowered.
  window.viAudio?.hold("ear", current === "listening" || current === "busy");
  paint();
 }
 function paint() {
  const face = $("#ask-vi-panel .mini-vi");
  if (face) {
   face.dataset.ear = current;
   face.setAttribute("aria-label", labels[current]);
   face.title = labels[current] + (heard ? "\n" + heard : "") + "\nDrag or use the arrow keys to resize.";
  }
  const icon = $('#vi-pocket [aria-label="Vi"]');
  if (icon) {
   icon.dataset.ear = current;
   icon.setAttribute("aria-description", dotStates[current]);
  }
  for (const box of document.querySelectorAll("[data-ear-switch]")) box.checked = current !== "off";
 }
 async function until(find) {
  for (let i = 0; i < 60; i++) {
   const found = find();
   if (found) return found;
   await sleep(50);
  }
  throw Error("That page is not ready.");
 }
 const route = name => $('.nav-item[data-route="' + name + '"]')?.click();
 function expanded(button, open) {
  if (button && (button.getAttribute("aria-expanded") === "true") !== open) button.click();
 }
 // The Game Master page is driven through its own buttons, as a click would.
 async function game({ op, id, stock }) {
  document.querySelectorAll("dialog[open]").forEach(d => d.close());
  route("game-master");
  const root = await until(() => $("#gm-root")?.querySelector(".gm-home-head,[data-act]") && $("#gm-root"));
  if (!root.querySelector(".gm-home-head")) (await until(() => root.querySelector('[data-act="home"]'))).click();
  await until(() => root.querySelector(".gm-home-head"));
  const unfold = selector => {
   const box = root.querySelector(selector);
   if (box) {
    box.open = true;
    box.scrollIntoView({ block: "nearest" });
   }
  };
  if (op === "settings") unfold("[data-game-settings]");
  else if (op === "campaigns") unfold("[data-campaigns]");
  else if (op === "new") root.querySelector('[data-act="new"]').click();
  else if (op === "last") {
   const resume = root.querySelector('[data-act="resume"]');
   if (resume) resume.click();
   else toast("No campaign played yet.");
  } else {
   unfold("[data-settings-fold]");
   const button = [...root.querySelectorAll('[data-act="preset"],[data-act="use-setting"]')].find(b => b.dataset.id === id);
   if (!button) toast("That game is hidden or no longer exists.");
   else if (op === "new-game") button.click();
   else {
    button.scrollIntoView({ block: "center" });
    button.focus();
   }
  }
 }
 // Only a typed custom phrase arrives here; a spoken one is handled by the backend.
 async function quietClose({ app, quiet }) {
  const found = (await api("/api/tools")).applications.find(a => [a.name, a.id].some(v => String(v).toLowerCase() === app));
  if (!found) {
   toast("I can't find " + app + " in Vi Bridge.");
   return;
  }
  if (
   quiet &&
   !(await confirmAction("Close without confirmation?", "Vi will close " + (found.name || found.id) + " without asking."))
  )
   return;
  await saveQuietClose(found.id, quiet);
 }
 const setChat = async active => {
  chatting = active;
  try {
   await api("/api/ear", { method: "POST", body: JSON.stringify({ action: "chat", active }) });
  } catch {}
 };
 const talking = () => talkMode || !!window.viWidgetTalking?.();
 async function chat(text) {
  starting = true;
  await setChat(true);
  try {
   if (state.route !== "assistant") await window.viWidgetChat(text);
   else if (!state.model) toast("Choose a model first.");
   else if (!text) {
    if (!talkMode) await beginTalk();
   } else {
    talkMode = true;
    window.viAudio?.hold("assistant-talk", true);
    $("#talk-banner").hidden = false;
    $("#vi-talk").setAttribute("aria-pressed", "true");
    $("#message-input").value = text;
    $("#composer").requestSubmit();
   }
  } finally {
   starting = false;
  }
 }
 window.viPerform = async (ui, arg) => {
  if (["page", "folder", "result", "settings", "briefing"].includes(ui))
   document.querySelectorAll("dialog[open]").forEach(d => d.close());
  if (ui === "page") route(arg);
  else if (ui === "log") viFx.log(arg);
  else if (ui === "quicknote") {
   if (arg === "open") window.viShowQuickNote();
   else expanded($('#vi-pocket [aria-label="Quick Note"]'), false);
  } else if (ui === "music") {
   if (arg === "open" || arg === "close") expanded($('[data-mp="open"]'), arg === "open");
   else await window.viMusic.command(arg);
  } else if (ui === "planner") window.viPlanner.open(api, arg, () => {});
  else if (ui === "loulou") {
   if (arg === "open") louOpen(() => {});
   else await louWrite({ op: arg, moment: louNow() });
  } else if (ui === "shortcut") {
   if (arg === "/search" && state.route !== "writer") {
    route("writer");
    await until(() => noteGuard?.root.isConnected && noteGuard);
   }
   toast(await window.viCore.run(arg, "widget"));
  } else if (ui === "search") $('.shell-dock-right button[title^="Global search"]')?.click();
  else if (ui === "settings") {
   route("settings");
   (await until(() => $("#settings-tab-" + arg))).click();
  } else if (ui === "briefing") {
   route("dashboard");
   (await until(() => window.viReadBriefing))();
  } else if (ui === "folder") {
   route("writer");
   await (await until(() => noteGuard?.root.isConnected && noteGuard)).openFolder(arg);
  } else if (ui === "result") await window.viOpenResult(arg);
  else if (ui === "writer") {
   route("writer");
   await (await until(() => noteGuard?.root.isConnected && noteGuard)).openSection(arg);
  } else if (ui === "game") await game(arg);
  else if (ui === "quiet_close") await quietClose(arg);
  else if (ui === "chat") await chat(arg);
 };
 async function refresh() {
  try {
   show(await api("/api/ear"));
  } catch {
   show({ state: "off" });
  }
 }
 // One switch at a time, so that two quick clicks end where they started.
 let switching = Promise.resolve();
 const toggle = () => (switching = switching.then(() => ask(current === "off" ? "start" : "stop")));
 // The shortcut skips the wake word; pressed while Vi listens, it stops.
 const shortcut = () =>
  (switching = switching.then(() => ask(current === "listening" || current === "busy" ? "stop" : "listen")));
 async function ask(action) {
  try {
   const data = await api("/api/ear", { method: "POST", body: JSON.stringify({ action }) });
   show(data);
   if (data.state === "off" && data.message) toast(data.message);
  } catch (e) {
   toast(e.message);
   paint();
  }
 }
 // The widget logo is also the resize grip: a drag is not a click.
 function bindFace(face) {
  if (face.dataset.earSwitchBound) return;
  face.dataset.earSwitchBound = "true";
  let from = null;
  face.addEventListener("pointerdown", e => {
   from = [e.clientX, e.clientY];
  });
  face.addEventListener("click", e => {
   if (!from || Math.hypot(e.clientX - from[0], e.clientY - from[1]) < 5) toggle();
   from = null;
  });
  face.addEventListener("keydown", e => {
   if (e.key !== "Enter" && e.key !== " ") return;
   e.preventDefault();
   if (!e.repeat) toggle();
  });
 }
 window.viEarState = () => current;
 window.viEarToggle = toggle;
 let hotkey = "";
 window.viEarHotkey = combo => {
  hotkey = combo;
 };
 api("/api/settings")
  .then(settings => {
   hotkey = settings.vi_voice.hotkey;
  })
  .catch(() => {});
 // Capture phase: the shortcut works in fields and dialogs too, except in its own setting.
 document.addEventListener(
  "keydown",
  e => {
   if (!hotkey || e.defaultPrevented || e.isComposing || viCombo(e) !== hotkey || e.target.name === "hotkey") return;
   e.preventDefault();
   e.stopImmediatePropagation();
   if (!e.repeat) shortcut();
  },
  true,
 );
 // Long poll: the server holds the request until something changes, so a covered window stays responsive.
 async function listen() {
  // The last command taken by this tab survives a reload, so a queued one still runs, once.
  let version = null,
   last = null;
  try {
   const saved = sessionStorage.getItem("vi.ear.last");
   if (saved !== null) last = Number(saved);
  } catch {}
  for (;;) {
   let wait = 0;
   const started = performance.now();
   try {
    const data = await api("/api/ear" + (version === null ? "" : "?since=" + version));
    show(data);
    if (last === null || data.sequence < last) {
     last = data.sequence;
     try {
      sessionStorage.setItem("vi.ear.last", last);
     } catch {}
    }
    for (const action of data.actions.filter(a => a.seq > last)) {
     last = action.seq;
     try {
      sessionStorage.setItem("vi.ear.last", last);
     } catch {}
     await built;
     window.viPerform(action.ui, action.arg).catch(e => toast(e.message));
    }
    if (data.version === version && performance.now() - started < 500) wait = 700;
    version = data.version;
   } catch {
    show({ state: "off" });
    wait = 2000;
   }
   await sleep(wait);
  }
 }
 // While a voice chat runs, however it was started, Vi Ear stops listening for the wake word.
 setInterval(() => {
  if (!starting && talking() !== chatting) setChat(talking());
 }, 700);
 // A spoken capture is done by the model the open Vi widget shows.
 let told = "";
 setInterval(() => {
  const panel = document.querySelector("#ask-vi-panel"),
   model = panel && !panel.hidden ? panel.querySelector(".presence select")?.value || "" : "";
  if (model === told) return;
  told = model;
  api("/api/ear", { method: "POST", body: JSON.stringify({ action: "model", model }) }).catch(() => {
   told = null;
  });
 }, 700);
 // The toolbar and the Vi widget are built after this script; they call this once ready.
 // Commands wait for them, or one queued during a reload would find nothing to act on.
 let ready;
 const built = new Promise(done => {
  ready = done;
 });
 window.viEarMount = () => {
  if (document.querySelector("#vi-pocket")) ready();
  const face = document.querySelector("#ask-vi-panel .mini-vi");
  if (face) bindFace(face);
  paint();
 };
 window.viEarMount();
 show({ state: "off" });
 listen();
})();
