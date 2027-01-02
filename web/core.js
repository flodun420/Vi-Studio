// What every page script uses: the page state, the server calls, messages, icons and small buttons.
const icons = { dashboard: "⌂", assistant: "◈", writer: "✎", game: "◇", library: "▤", settings: "⚙" };
const state = {
 route: "dashboard",
 models: [],
 model: "",
 chat: null,
 chats: [],
 watcherTimer: null,
 toastTimer: null,
 search: "",
 voicePrefs: { auto_play: false, speed: 1, voices: {} },
 voices: [],
 audio: null,
 recorder: null,
 micStream: null,
 audioContext: null,
 voiceMode: "idle",
 voiceChunks: [],
 voiceFrame: 0,
 voiceStarted: 0,
 voiceUrl: null,
 heldPointer: null,
 holdStarted: 0,
 voiceSession: 0,
 sending: false,
 modelToolPermissions: {},
};
const $ = s => document.querySelector(s),
 $$ = s => [...document.querySelectorAll(s)];
function escapeHtml(value) {
 return String(value ?? "").replace(
  /[&<>"']/g,
  c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
 );
}
async function api(path, options = {}) {
 const response = await fetch(path, {
  cache: "no-store",
  ...options,
  headers: { ...(options.body ? { "Content-Type": "application/json" } : {}), ...(options.headers || {}) },
 });
 let data = {};
 try {
  data = await response.json();
 } catch {}
 if (!response.ok) {
  const error = new Error(data?.error?.message || `Request failed (${response.status}).`);
  error.status = response.status;
  error.code = data?.error?.code;
  if (path === "/api/game-master") {
   error.gmStats = data?.gmStats;
   error.gmTrace = data?.gmTrace;
  }
  throw error;
 }
 return data;
}
function toast(message) {
 const node = $("#toast");
 node.textContent = message;
 node.classList.add("show");
 clearTimeout(state.toastTimer);
 state.toastTimer = setTimeout(() => node.classList.remove("show"), 3600);
}
function confirmAction(title, message) {
 const dialog = $("#confirm-dialog");
 if (!dialog?.showModal) return Promise.resolve(window.confirm(title + "\n" + message));
 if (dialog.open) return Promise.resolve(false);
 $("#confirm-title").textContent = title;
 $("#confirm-message").textContent = message;
 return new Promise(resolve => {
  dialog.returnValue = "";
  $("#confirm-accept").onclick = () => dialog.close("yes");
  $("#confirm-cancel").onclick = () => dialog.close("");
  dialog.addEventListener("close", () => resolve(dialog.returnValue === "yes"), { once: true });
  dialog.showModal();
 });
}
function pageHead(kicker, title, description, action = "") {
 return `<div class="page-heading"><div><span class="eyebrow">${kicker}</span><h1>${title}</h1><p>${description}</p></div>${action}</div>`;
}
// A scene without the dice and choice lines the narrator sometimes adds after it.
function readableScene(text) {
 return String(text || "")
  .split(/(?:^|<start_of_image>)\s*(?:turns played\s*:|dice roll\s*:|\d+\s+credits awarded|1[.)]\s+)/im)[0]
  .replace(/<(?:start|end)_of_image>/gi, " ")
  .trim()
  .replace(/\}+$/, "");
}
const counted = (n, word) => n + " " + word + (n === 1 ? "" : "s");
function iconButtonLabel(button, icon, label) {
 button.innerHTML = iconSvg(icon);
 button.title = label;
 button.setAttribute("aria-label", label);
 button.classList.add("action-icon");
}
function widgetActionIcon(name) {
 const paths = {
  continue: '<path d="M13 5h6v6M19 5l-9 9"/><path d="M11 5H5v14h14v-6"/>',
  save: '<path d="M6 4h12v16l-6-4-6 4z"/>',
  resume: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M12 9h6v6M18 9l-7 7"/>',
 };
 return (
  '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  paths[name] +
  "</svg>"
 );
}
// The Dashboard's glowing V, without its rings, with room for the Vi Ear dot.
let viBadges = 0;
function viBadge() {
 const holder = document.createElement("template");
 holder.innerHTML = viFx.portrait;
 const drawing = holder.content.querySelector("svg"),
  logo = drawing.cloneNode(false),
  id = "vi-badge-gradient-" + ++viBadges;
 const defs = drawing.querySelector("defs").cloneNode(true),
  glyph = drawing.querySelector("path.vi-mark").cloneNode(true);
 defs.querySelector("linearGradient").id = id;
 glyph.setAttribute("fill", "url(#" + id + ")");
 logo.setAttribute("viewBox", "180 69 114 114");
 logo.append(defs, glyph);
 const badge = document.createElement("b"),
  dot = document.createElement("b");
 badge.className = "vi-badge";
 dot.className = "vi-badge-dot";
 badge.append(logo, dot);
 return badge;
}
function iconSvg(name) {
 const paths = {
  palette:
   '<path d="M12 3a9 9 0 0 0 0 18c1.6 0 2-1 1.6-2.2-.5-1.4.3-2.3 1.7-2.3H18a3 3 0 0 0 3-3C21 7 17 3 12 3z"/><circle cx="7.5" cy="12" r="1"/><circle cx="10" cy="7.5" r="1"/><circle cx="15" cy="7.5" r="1"/>',
  export: '<path d="M12 15V3m-5 5 5-5 5 5M4 16v5h16v-5"/>',
  fileAdd: '<path d="M5 3h10l4 4v5M5 3v18h9M14 3v5h5m-1 7v7m-3.5-3.5h7"/>',
  projectAdd: '<path d="M3 7a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v3M3 7v12h10M18 15v7m-3.5-3.5h7"/>',
  more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  chatAdd: '<path d="M20 11V6a3 3 0 0 0-3-3H6a3 3 0 0 0-3 3v9a3 3 0 0 0 3 3h2l-1 4 6-4h2M19 14v8m-4-4h8"/>',
  chat: '<path d="M20 15a3 3 0 0 1-3 3h-5l-5 4v-4H6a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3h11a3 3 0 0 1 3 3z"/>',
  x: '<path d="m6 6 12 12M18 6 6 18"/>',
  up: '<path d="m6 15 6-6 6 6"/>',
  deleteForever: '<path d="M6 12V3h9l3 3v6M3 12h18M7 16v5m3.3-5v2.5m3.4-2.5v5M17 16v2.5"/>',
  bookAdd: '<path d="M12 19H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11v8M5 17a2 2 0 0 1 2-2h5M18 14v8m-4-4h8"/>',
  import: '<path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/>',
  reorder: '<path d="M7 20V4M3 8l4-4 4 4M17 4v16m-4-4 4 4 4-4"/>',
  star: '<path d="m12 3 2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.8l-5.4 2.9 1.1-6.1L3.2 9.4l6.1-.8z"/>',
  tag: '<path d="M3 4h8l10 10-7 7L3 11zM7.5 8h.01"/>',
  unlink: '<path d="M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-2 2M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l2-2M4 4l16 16"/>',
  zoomIn: '<circle cx="10" cy="10" r="7"/><path d="m15 15 6 6M10 7v6m-3-3h6"/>',
  zoomOut: '<circle cx="10" cy="10" r="7"/><path d="m15 15 6 6M7 10h6"/>',
  rotateLeft: '<path d="M4 4v6h6M4.5 10a8 8 0 1 1-.4 4"/>',
  rotateRight: '<path d="M20 4v6h-6M19.5 10a8 8 0 1 0 .4 4"/>',
  fit: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 12h10M9 10l-2 2 2 2m6-4 2 2-2 2"/>',
  dailyGoal: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4.5"/><path d="M11.6 12h.8"/>',
  bold: '<path d="M7 5h6a3.5 3.5 0 0 1 0 7H7zM7 12h7a3.5 3.5 0 0 1 0 7H7z"/>',
  italic: '<path d="M11 5h7M6 19h7M14.5 5l-5 14"/>',
  storyCheck: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5M7.5 10.5l2 2 4-4"/>',
  fullscreen: '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>',
  exitFullscreen: '<path d="M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5"/>',
  blocks: '<rect x="4" y="4" width="16" height="6" rx="1"/><rect x="4" y="14" width="16" height="6" rx="1"/>',
  lines: '<path d="M4 6h16M4 12h16M4 18h10"/>',
  clear: '<path d="M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13M10 10v7m4-7v7"/>',
  save: '<path d="M4 3h13l4 4v14H3V3zM7 3v6h10V3M7 21v-8h10v8"/>',
  folder: '<path d="M3 7a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  notes: '<path d="M5 3h14v18H5zM8 8h8M8 12h8M8 16h5"/>',
  quickOpen: '<path d="M12 4H4v16h16v-8M8 9h5m-5 4h3m3-9h7v7m0-7-8 8"/>',
  quick: '<path d="M12 4H4v16h16v-8M9 15l1-4L19 2l3 3-9 9z"/>',
  mic: '<rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v4m-4 0h8"/>',
  voice: '<path d="M3 10v4m4-8v12m5-15v18m5-15v12m4-8v4"/>',
  send: '<path d="m3 3 19 9-19 9 4-9-4-9zm4 9h15"/>',
  terminal: '<path d="m4 6 6 6-6 6m8 0h8"/>',
  file: '<path d="M5 3h10l4 4v14H5zM14 3v5h5M8 12h8m-8 4h6"/>',
  back: '<path d="M20 12H4m7-7-7 7 7 7"/>',
  archive: '<path d="M3 4h18v5H3zM5 9v11h14V9M10 13h4"/>',
  add: '<path d="M12 4v16M4 12h16"/>',
  erase: '<path d="M9 20h11M4 15l9-10 7 7-8 8H9z"/>',
  link: '<path d="M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-2 2M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l2-2"/>',
  move: '<path d="M12 3v18M3 12h18m-12-6 3-3 3 3m-6 12 3 3 3-3M6 9l-3 3 3 3m12-6 3 3-3 3"/>',
  playNext: '<path d="m6 4 12 8-12 8z"/>',
  projectMemory: '<path d="M6 4h12v17l-6-4-6 4zM9 10h6m-3-3v6"/>',
  copy: '<rect x="4" y="4" width="12" height="14" rx="2"/><path d="M8 4V3a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3"/>',
  check: '<path d="m4 12 5 5L20 6"/>',
  listen: '<path d="M3 10v4h4l5 4V6l-5 4H3Z"/><path d="M16 9a5 5 0 0 1 0 6M18 5a10 10 0 0 1 0 14"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  play: '<path d="m7 4 13 8-13 8V4Z"/>',
  stop: '<rect x="5" y="5" width="14" height="14" rx="2"/>',
  regen: '<path d="M20 7v5h-5M4 17v-5h5"/><path d="M5.5 9A7 7 0 0 1 18 6l2 2M4 16l2 2a7 7 0 0 0 12.5-3"/>',
  edit: '<path d="m4 16-.8 4.8L8 20l11-11-4-4L4 16Z"/><path d="m13.10 6.5 4 4"/>',
  resend: '<path d="M4 12V8a3 3 0 0 1 3-3h12"/><path d="m15 2 4 3-4 3M20 12v4a3 3 0 0 1-3 3H5"/><path d="m9 22-4-3 4-3"/>',
  left: '<path d="m14 5-7 7 7 7"/>',
  right: '<path d="m10 5 7 7-7 7"/>',
  refresh: '<path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
 };
 return (
  `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">` +
  `${paths[name] || ""}</svg>`
 );
}
function iconButton(icon, label, action) {
 const button = document.createElement("button");
 button.type = "button";
 button.className = "message-action";
 button.dataset.action = action;
 button.title = label;
 button.setAttribute("aria-label", label);
 button.innerHTML = iconSvg(icon);
 return button;
}
async function copyMessage(text, button, label = "Copy message") {
 try {
  await navigator.clipboard.writeText(text);
  button.innerHTML = iconSvg("check");
  button.title = "Copied";
  button.setAttribute("aria-label", "Copied");
  button.classList.add("copied");
  setTimeout(() => {
   if (button.isConnected) {
    button.innerHTML = iconSvg("copy");
    button.title = label;
    button.setAttribute("aria-label", label);
    button.classList.remove("copied");
   }
  }, 1400);
 } catch {
  toast("Clipboard access is unavailable in this browser.");
 }
}
function line27(key) {
 return (
  '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' +
  art27[key] +
  '"/></svg>'
 );
}
