// The message bar of the Assistant and the Dashboard: files, web search, emoji, keys.
// The Dashboard and the Assistant show one message bar each, never together: same controls, same ids, same code.
const composerInput = () => $("#message-input,#dashboard-message");
const composerParts = {
 get start() {
  return (
   `<div class="composer-start"><input type="file" id="vi-file" hidden multiple accept=".txt,.md,.csv,.log,.json,.srt">` +
   `<button type="button" class="button secondary" id="vi-add" title="Add files or emoji" aria-label="Add" aria-haspopup="menu" aria-expanded="false" popovertarget="vi-add-menu">` +
   `<svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round">` +
   `<path d="M12 5v14M5 12h14"/></svg></button>` +
   `<div id="vi-add-menu" class="composer-add" popover="auto" role="menu" aria-label="Add">` +
   `<button type="button" role="menuitem" id="vi-attach" autofocus title="Add text files · TXT, MD, CSV, LOG, JSON, SRT" aria-label="Attach text files">` +
   `${line27("clip")}<span>Attach text files</span></button>` +
   `<button type="button" role="menuitem" id="vi-emoji" aria-label="Emoji" aria-controls="emoji-picker" aria-expanded="false">` +
   `<svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round">` +
   `<circle cx="12" cy="12" r="9.5"/><path d="M8 14q4 5 8 0M9 9v.5M15 9v.5"/></svg><span>Emoji</span></button></div>` +
   `</div>`
  );
 },
 model: (id, label = "Model") =>
  `<select class="composer-model"${id ? ` id="${id}"` : ""} aria-label="${label}" title="Model" disabled>` +
  `<option value="">${id ? "No models available" : "No model available"}</option></select>`,
 get actions() {
  return (
   `<div class="composer-actions">` +
   `<button type="button" class="button secondary" id="vi-web" aria-label="Web search" aria-pressed="false" title="Search the web for the next message">` +
   `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true">` +
   `<circle cx="12" cy="12" r="10"/><ellipse cx="12" cy="12" rx="4" ry="10"/><path d="M2 12h20"/></svg><span>Web</span>` +
   `</button>` +
   `<button type="button" class="button secondary" id="vi-engine-menu" aria-label="Choose search engine" title="Choose search engine">` +
   `${iconSvg("down")}</button>` +
   `<button class="button secondary" id="voice-record" type="button" aria-label="Record a voice message" title="Hold to record or click for hands-free recording">` +
   `${line27("mic")}</button>` +
   `<button id="vi-talk" type="button" class="button" title="Voice chat · review each turn" aria-label="Voice chat" aria-pressed="false">` +
   `${line27("talk")}</button>` +
   `<button class="button primary" id="send-button" aria-label="Send" title="Send · Enter" type="submit">Send</button>` +
   `</div>`
  );
 },
 panels:
  `<div id="emoji-picker" popover="auto" role="dialog" aria-label="Choose an emoji">` +
  `<nav aria-label="Emoji categories"></nav><div class="emoji-grid"></div></div>` +
  `<section id="voice-panel" class="voice-panel" hidden aria-live="polite"><div class="voice-meter">` +
  `<canvas id="voice-waveform" width="600" height="72" aria-label="Live audio waveform"></canvas>` +
  `<span id="voice-duration">00:00</span><span id="voice-state">Ready</span></div>` +
  `<audio id="voice-preview" controls hidden></audio><div class="inline-actions">` +
  `<button class="button secondary" id="voice-stop" type="button">Stop recording</button>` +
  `<button class="button secondary" id="voice-cancel" type="button">Cancel</button>` +
  `<button class="button secondary" id="voice-transcribe" type="button" hidden>Transcribe</button>` +
  `<button class="button primary" id="voice-send" type="button" hidden>Transcribe & Send</button></div>` +
  `<label class="field" id="voice-transcript-wrap" hidden><span>Transcription · edit before sending</span>` +
  `<textarea id="voice-transcript" rows="3"></textarea></label></section>`,
};
function bindAttachments() {
 const input = composerInput(),
  file = $("#vi-file"),
  form = input.form;
 $("#vi-attach").onclick = () => {
  $("#vi-add-menu").hidePopover();
  file.click();
 };
 async function insert(files) {
  if (!files.length) return;
  const chat = state.chat?.id;
  try {
   if (webOn || talkMode) throw Error("Turn off web search and voice chat before attaching text.");
   if (
    files.length > 5 ||
    files.some(f => !/[.](txt|md|csv|json|log|srt)$/i.test(f.name)) ||
    files.reduce((n, f) => n + f.size, 0) > 64000
   )
    throw Error("Choose up to 5 text files, 64 KB total (TXT, MD, CSV, JSON, LOG, SRT).");
   const parts = [];
   for (const f of files) {
    const text = await f.text();
    if (text.includes("\0")) throw Error("Choose a plain text file.");
    parts.push("[File: " + f.name + "]\n" + text + "\n[End of file]");
   }
   if (!input.isConnected || chat !== state.chat?.id || webOn || state.sending || talkMode) return;
   const val = (input.value ? "\n\n" : "") + parts.join("\n\n") + "\n\n";
   if (val.length + input.value.length > input.maxLength) throw Error("This draft is too long.");
   input.value += val;
   input.focus();
   input.dispatchEvent(new Event("input", { bubbles: true }));
   input.scrollTop = input.scrollHeight;
   toast("Text added to draft. Review before sending to the selected model.");
  } catch (e) {
   toast(e.message);
  }
 }
 file.onchange = () => {
  insert([...file.files]);
  file.value = "";
 };
 form.ondragover = e => {
  if (e.dataTransfer.types.includes("Files")) e.preventDefault();
 };
 form.ondrop = e => {
  if (e.dataTransfer.files.length) {
   e.preventDefault();
   insert([...e.dataTransfer.files]);
  }
 };
}
const engines = { news: "Google News", duckduckgo: "DuckDuckGo", google: "Google via Serper", openwebui: "Open WebUI" };
let engine = "duckduckgo",
 webOn = false;
try {
 const pref = localStorage.getItem("vi.engine");
 if (Object.hasOwn(engines, pref)) engine = pref;
 webOn = sessionStorage.getItem("vi.webOn") === "yes";
} catch {}
function webPreferences() {
 const pick = $("#search-engine");
 if (!pick) return;
 const draw = () => {
  $("#serper-fields").hidden = engine !== "google";
  foldValue(pick, engines[engine]);
  $("#search-note").textContent = {
   news: "Dated headlines from the last 24 hours. Today uses your computer’s local date. No Serper key required.",
   duckduckgo: "No key required. Uses DuckDuckGo HTML results. Requests may be rate limited.",
   google: "Uses Serper to retrieve Google results. A separate Serper API key is required. Usage may incur charges.",
   openwebui: "Uses the search engine already configured in Open WebUI. Web Search must be enabled there.",
  }[engine];
 };
 pick.value = engine;
 draw();
 pick.onchange = () => {
  engine = pick.value;
  draw();
  try {
   localStorage.setItem("vi.engine", engine);
   toast("Search engine saved · " + engines[engine]);
  } catch {
   toast("Saved for this session only.");
  }
 };
 for (const [id, name] of [
  ["serper", "Serper"],
  ["anthropic", "Anthropic"],
 ])
  for (const action of ["save", "remove"])
   $("#" + id + "-" + action).onclick = async () => {
    const key = $("#" + id + "-key");
    try {
     if (
      action === "remove" &&
      !(await confirmAction("Remove " + name + " key?", "Remove this key from the selected credential store?"))
     )
      return;
     await api(
      "/api/credentials/" + id,
      action === "save" ? { method: "POST", body: JSON.stringify({ secret: key.value.trim() }) } : { method: "DELETE" },
     );
     key.value = "";
     toast(name + (action === "save" ? " key saved." : " key removed."));
    } catch (e) {
     toast(e.message);
    }
   };
}
let dismissedFollowup = null;
function followupNote() {
 const bar = $("#vi-followup");
 if (!bar?.isConnected) return false;
 const last = state.chat?.messages?.at(-1),
  key = state.chat?.id + "/" + last?.id;
 const parts = (last?.content || "").split("\n\nWeb sources:\n");
 const show =
  webOn &&
  last?.role === "assistant" &&
  parts.length > 1 &&
  /\?(?:\s*\[[\d, ]+\]|[\s*])*$/.test(parts[0]) &&
  key !== dismissedFollowup;
 bar.hidden = !show;
 if (show)
  bar.querySelector("button").onclick = () => {
   dismissedFollowup = key;
   bar.hidden = true;
   $("#message-input").focus();
  };
 return show;
}

function bindWeb() {
 const btn = $("#vi-web"),
  input = composerInput();
 function draw() {
  followupNote();
  btn.setAttribute("aria-pressed", String(webOn));
  input.placeholder = webOn ? "Search with " + engines[engine] + "…" : "Write a message…";
  btn.title = "Web search " + (webOn ? "on" : "off") + " · " + engines[engine];
  btn.querySelector("span").textContent = webOn ? engines[engine] : "Web search";
 }
 const menu = $("#vi-engine-menu");
 menu.onclick = () => {
  const dialog = document.createElement("dialog");
  dialog.className = "dialog-card vi-engines";
  dialog.innerHTML = "<h2>Search engine</h2><p>Selecting an engine turns on web search. Press Send to submit your question.</p>";
  for (const [id, name] of Object.entries(engines)) {
   const choice = document.createElement("button");
   choice.type = "button";
   choice.className = "button secondary";
   choice.textContent =
    (engine === id ? "✓ " : "") +
    name +
    { news: " · dated headlines", google: " · API key", duckduckgo: " · web", openwebui: " · configured engine" }[id];
   choice.onclick = () => {
    if (state.sending) return;
    engine = id;
    webOn = true;
    menu.classList.remove("attention");
    try {
     localStorage.setItem("vi.engine", engine);
     sessionStorage.setItem("vi.webOn", "yes");
    } catch {}
    draw();
    dialog.close();
    input.focus();
   };
   dialog.append(choice);
  }
  const cancel = document.createElement("button");
  cancel.className = "button secondary";
  cancel.textContent = "Cancel";
  cancel.onclick = () => dialog.close();
  dialog.append(cancel);
  document.body.append(dialog);
  dialog.onclose = () => dialog.remove();
  dialog.showModal();
 };
 draw();
 btn.onclick = () => {
  webOn = !webOn;
  try {
   sessionStorage.setItem("vi.webOn", webOn ? "yes" : "no");
  } catch {}
  draw();
  input.focus();
  toast(
   webOn
    ? "Web search on · Each new message goes to " + engines[engine] + " until switched off."
    : "Web search off · Normal chat restored.",
  );
 };
 checkAccess().catch(e => toast(e.message));
}
// `Add` holds the files and the emoji: arrows move between them, Escape gives the focus back.
function bindAddMenu() {
 const add = $("#vi-add"),
  menu = $("#vi-add-menu");
 if (!add || !menu) return;
 menu.addEventListener("toggle", e => {
  const open = e.newState === "open";
  add.setAttribute("aria-expanded", String(open));
  if (!open) return;
  const r = add.getBoundingClientRect();
  menu.style.left = Math.max(6, Math.min(innerWidth - menu.offsetWidth - 6, r.left)) + "px";
  menu.style.top = Math.max(6, r.top - menu.offsetHeight - 8) + "px";
 });
 menu.onkeydown = e => {
  if (!["ArrowUp", "ArrowDown"].includes(e.key)) return;
  e.preventDefault();
  const items = [...menu.querySelectorAll("[role=menuitem]")];
  items[(items.indexOf(document.activeElement) + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length].focus();
 };
}
function bindEmoji(input) {
 const trigger = $("#vi-emoji"),
  picker = $("#emoji-picker"),
  add = $("#vi-add");
 if (!trigger || !picker) return;
 const groups = {
  Smileys:
   "😀 😃 😄 😁 😆 😅 😂 🤣 🥲 😊 😇 🙂 🙃 😉 😌 😍 🥰 😘 😋 😛 😜 🤪 🤨 🧐 🤓 😎 🥸 🤩 🥳 😏 😒 😞 😔 😟 😕 🙁 😣 😫 🥺 😢 😭 😤 😠 😡 🤯 😳 🥵 🥶 😱 😰 🤗 🤔 🫡 🤭 🤫 🫠 😐 🙄 😬 😮 🥱 😴 🤤 😵 🤐 🤢 🤧 😷 🤠 😈 👻 💀 👽 🤖 😺",
  Gestures: "👋 🤚 ✋ 🖖 👌 ✌️ 🤞 🫰 🤟 🤘 🤙 👈 👉 👆 👇 ☝️ 👍 👎 ✊ 👊 👏 🙌 🫶 🤝 🙏 💪 ✍️ 👀 💅 🤦 🤷 🧠 🫂",
  Hearts: "❤️ 🧡 💛 💚 💙 💜 🖤 🤍 🤎 🩵 🩷 💔 ❤️‍🔥 💕 💞 💓 💗 💖 💘 💝 💟 💯 💋 💌 🥀 🌹 🌻",
  Nature: "🐱 🐶 🦊 🐺 🦁 🐯 🐰 🐻 🐼 🐸 🐔 🦉 🐦 🦋 🐍 🐉 🐬 🐳 🐾 🌵 🌲 🌿 🍀 🍄 🌸 🌍 🌙 🌞 ⭐ 🌟 🌈 ⚡ 🔥 ❄️ 💧 🌊",
  Objects:
   "☕ 🍺 🍷 🍕 🍔 🍜 🎂 🎁 🎉 🏆 ⚽ 🎲 🎮 🕹️ 🎧 🎤 🎵 🎸 🎬 📷 📚 ✏️ 📝 💻 🖥️ 📱 💡 🔋 ⚙️ 🔧 🔑 🔒 🛡️ ⚔️ 🚀 🛸 🪐 💎 ✨ 💥 ✅ ❌ ⚠️ ❓ ❗ 💬",
 };
 const tabs = picker.querySelector("nav"),
  grid = picker.querySelector(".emoji-grid");
 const valid = new Set(Object.values(groups).join(" ").split(" "));
 let recent = [];
 try {
  recent = JSON.parse(localStorage.getItem("vi.recentEmoji") || "[]")
   .filter(x => valid.has(x))
   .slice(0, 16);
 } catch {}
 function draw(name) {
  grid.replaceChildren();
  for (const tab of tabs.children) tab.setAttribute("aria-pressed", String(tab.textContent === name));
  const values = name === "Recent" ? recent : groups[name].split(" ");
  for (const emoji of values) {
   const b = document.createElement("button");
   b.type = "button";
   b.textContent = emoji;
   b.onclick = () => {
    if (input.value.length - input.selectionEnd + input.selectionStart + emoji.length > input.maxLength) {
     toast("Message is too long.");
     return;
    }
    input.setRangeText(emoji, input.selectionStart, input.selectionEnd, "end");
    recent = [emoji, ...recent.filter(x => x !== emoji)].slice(0, 16);
    try {
     localStorage.setItem("vi.recentEmoji", JSON.stringify(recent));
    } catch {}
    picker.hidePopover();
    input.focus({ preventScroll: true });
    input.dispatchEvent(new Event("input", { bubbles: true }));
   };
   grid.append(b);
  }
  grid.scrollTop = 0;
 }
 function position() {
  const r = add.getBoundingClientRect(),
   w = picker.offsetWidth,
   h = picker.offsetHeight;
  picker.style.left = Math.max(6, Math.min(innerWidth - w - 6, r.right - w)) + "px";
  picker.style.top = Math.max(6, Math.min(innerHeight - h - 6, r.top - h - 8)) + "px";
 }
 const observer = new ResizeObserver(position);
 picker.addEventListener("toggle", e => {
  const open = e.newState === "open";
  trigger.setAttribute("aria-expanded", String(open));
  if (open) {
   observer.observe(document.documentElement);
   observer.observe(picker);
   position();
  } else observer.disconnect();
 });
 trigger.onclick = () => {
  $("#vi-add-menu").hidePopover();
  picker.showPopover();
 };
 picker.addEventListener("keydown", e => {
  if (e.key === "Escape") {
   e.preventDefault();
   picker.hidePopover();
   add.focus();
  }
 });
 picker.onbeforetoggle = e => {
  if (e.newState !== "open") return;
  tabs.replaceChildren();
  for (const name of [...(recent.length ? ["Recent"] : []), ...Object.keys(groups)]) {
   const tab = document.createElement("button");
   tab.type = "button";
   tab.textContent = name;
   tab.onclick = () => draw(name);
   tabs.append(tab);
  }
  draw("Smileys");
  requestAnimationFrame(() => {
   if (picker.matches(":popover-open")) position();
  });
 };
}

function bindComposerKeys() {
 const input = composerInput();
 if (!input) return;
 bindWeb();
 bindAddMenu();
 bindEmoji(input);
 const resize = () => {
  input.style.height = "auto";
  input.style.height = `${Math.min(input.scrollHeight + 2, 168)}px`;
 };
 input.addEventListener("input", resize);
 input.addEventListener("keydown", event => {
  if (event.key !== "Enter" || event.shiftKey || event.isComposing || event.keyCode === 229) return;
  event.preventDefault();
  if (!state.sending) input.form.requestSubmit();
 });
 resize();
}
