// The Settings page: its layout, its search, the vault, connections, voices and tool permissions.
// Where a Weather tile without a location sends to: its card in the Widget library, ready to type in.
function openWeatherSettings() {
 try {
  sessionStorage.setItem("vi-settings-tab", "0");
 } catch {}
 $('.nav-item[data-route="settings"]').click();
 const field = $('[data-config-widget="weather"] input[name="name"]');
 for (let fold = field.closest("details"); fold; fold = fold.parentElement.closest("details")) fold.open = true;
 field.focus();
}
// Where the Quest Log tile and its page send to: the Games card, ready to type in.
function openGamesSettings() {
 try {
  sessionStorage.setItem("vi-settings-tab", "3");
 } catch {}
 $('.nav-item[data-route="settings"]').click();
 const card = $(".games-card");
 card.closest("details").open = true;
 card.querySelector("input").focus();
}
// Where a Culture Corn tile or page sends to: the Culture Corn card, ready to type in.
function openCultureSettings() {
 try {
  sessionStorage.setItem("vi-settings-tab", "3");
 } catch {}
 $('.nav-item[data-route="settings"]').click();
 const card = $(".culture-card");
 card.closest("details").open = true;
 card.querySelector("input").focus();
}
// Every Settings card is a closed <details>; its heading becomes the line that opens it.
function foldCard(card) {
 if (card.matches("details")) {
  card.classList.add("settings-fold");
  return card;
 }
 const fold = document.createElement("details"),
  summary = document.createElement("summary");
 fold.className = "card settings-fold";
 summary.append(card.querySelector("h2"));
 card.replaceWith(fold);
 card.classList.add("fold-body");
 fold.append(summary, card);
 return fold;
}
// A few words on a folded card. Only words written here, choices from a fixed list, counts and a date:
// never what a field holds, a key, an address or a personal text.
// The stylesheet draws them, so the line's text and name stay the card's title; they describe it.
function foldValue(node, text) {
 const summary = node?.closest("details.settings-fold")?.querySelector(":scope>summary");
 if (!summary) return;
 summary.dataset.value = text;
 summary.setAttribute("aria-description", text);
}
function foldPanel(panel) {
 const grid = document.createElement("div");
 grid.className = "grid settings-grid";
 const columns = [0, 1].map(() => {
  const column = document.createElement("div");
  column.className = "settings-column";
  return column;
 });
 const folds = [...panel.querySelectorAll(".card")].filter(card => !card.parentElement.closest(".card")).map(foldCard);
 // Down the first column, then the second: neighbours in the list stay stacked.
 folds.forEach((fold, i) => columns[i < Math.ceil(folds.length / 2) ? 0 : 1].append(fold));
 grid.append(...columns);
 panel.replaceChildren(grid);
}
function organizeSettingsTabs() {
 const view = $("#view"),
  groups = [...view.querySelectorAll(".settings-group")];
 if (!groups.length) return;
 const cards = groups.flatMap(g => [...g.querySelector(".settings-grid").children]);
 const names = ["Appearance", "Assistant", "Connections", "Workplace and data", "Vi Core"];
 const headings = [
  [],
  ["Models shown", "Web search", "Kokoro playback", "Vi tools"],
  ["Model connection", "Claude API", "Local services", "Vi Watcher"],
  ["Game Master", "Watcher panel", "Conversation history", "Project context"],
 ];
 const assigned = new Map();
 for (const card of cards) {
  const title = card.querySelector("h2")?.textContent.trim();
  const index = headings.findIndex(list => list.includes(title));
  assigned.set(card, index < 0 ? 3 : index);
 }
 const shell = document.createElement("div");
 shell.className = "settings-tabs";
 const nav = document.createElement("div");
 nav.className = "settings-tablist";
 nav.setAttribute("role", "tablist");
 nav.setAttribute("aria-label", "Settings");
 nav.setAttribute("aria-orientation", "vertical");
 const side = document.createElement("div"),
  body = document.createElement("div");
 side.className = "settings-side";
 body.className = "settings-panels";
 side.innerHTML =
  '<input type="search" class="text-input settings-search" aria-label="Search settings" placeholder="Search settings" autocomplete="off" spellcheck="false">';
 side.append(nav);
 shell.append(side, body);
 const panels = [],
  tabs = [];
 names.forEach((name, i) => {
  const tab = document.createElement("button");
  tab.type = "button";
  tab.id = "settings-tab-" + i;
  tab.textContent = name;
  tab.setAttribute("role", "tab");
  tab.setAttribute("aria-controls", "settings-panel-" + i);
  const panel = document.createElement("section");
  panel.id = "settings-panel-" + i;
  panel.className = "settings-tabpanel";
  panel.setAttribute("role", "tabpanel");
  panel.setAttribute("aria-labelledby", tab.id);
  if (i === 4) {
   panel.innerHTML =
    '<section class="card core-overview"><h2>Vi Core</h2><div class="core-reading"></div><h3>Status</h3><div class="core-summary"></div><h3>Widget lifecycle</h3><dl class="core-widgets"></dl><h3>Model permissions</h3><p>Each model uses its own grants in Assistant → Vi tools.</p><dl class="core-grants"></dl></section>';
   const row = (list, key, value) => {
    const label = document.createElement("dt"),
     data = document.createElement("dd");
    label.textContent = key;
    data.textContent = value;
    list.append(label, data);
   };
   window.viContext.panel(panel.querySelector(".core-reading"), {
    api,
    toast,
    all: state.models,
    permission: id => state.modelToolPermissions[id],
    onChange: ({ auto, local }) => {
     if (auto !== undefined) state.model = auto;
     if (local !== undefined) state.viLocalModel = local;
    },
   });
   const [commands, listening] = voiceCommandsCard();
   panel.prepend(sessionStartCard(), listening, writerKeysCard());
   panel.append(commands, greetingsCard(true));
   const core = window.viCore;
   for (const cap of core.catalog) {
    if (cap.shortcut) row(panel.querySelector(".core-commands"), cap.title, cap.shortcut);
    else row(panel.querySelector(".core-grants"), cap.id, cap.permission.replaceAll("_", " "));
   }
   function refreshCore() {
    const snapshot = core.snapshot(),
     list = panel.querySelector(".core-widgets");
    panel.querySelector(".core-summary").textContent =
     "Vi · " + snapshot.mode + "  /  Widget · " + snapshot.widgetMode + "  /  " + snapshot.route;
    list.replaceChildren();
    for (const [name, phase] of Object.entries(snapshot.widgets)) row(list, name.replaceAll("-", " "), phase);
   }
   refreshCore();
   const remove = [core.on("state", refreshCore), core.on("lifecycle", refreshCore)];
   const teardown = new MutationObserver(() => {
    if (!panel.isConnected) {
     teardown.disconnect();
     remove.forEach(off => off());
    }
   });
   teardown.observe(view, { childList: true });
  } else if (i === 0) {
   panel.append(appearanceCard());
   const library = document.createElement("details");
   library.className = "card builder-config";
   library.innerHTML =
    '<summary>Widget library</summary><div class="grid">' +
    dashboardModules
     .map(
      m =>
       `<article class="card"><h3>${escapeHtml(m.title)}</h3><details class="builder-config">` +
       `<summary>Configure widget</summary><div data-config-widget="${m.id}"></div></details></article>`,
     )
     .join("") +
    "</div>";
   panel.append(library);
  } else {
   const grid = document.createElement("div");
   grid.className = "grid settings-grid";
   for (const [card, index] of assigned) if (index === i) grid.append(card);
   panel.append(grid);
  }
  if (i === 1) panel.append(behaviourCard(), personalCard(), greetingsCard());
  if (i === 3) panel.append(remindersCard(), backupCard(), gamesCard(), cultureCard());
  tabs.push(tab);
  panels.push(panel);
  nav.append(tab);
  body.append(panel);
 });
 let current = 0,
  find = null;
 function select(i, focus = false) {
  find?.clear();
  current = i;
  tabs.forEach((tab, j) => {
   tab.setAttribute("aria-selected", String(j === i));
   tab.tabIndex = j === i ? 0 : -1;
   panels[j].hidden = j !== i;
  });
  try {
   sessionStorage.setItem("vi-settings-tab", String(i));
  } catch {}
  if (focus) tabs[i].focus();
 }
 tabs.forEach((tab, i) => {
  tab.addEventListener("click", () => select(i));
  tab.addEventListener("keydown", e => {
   const next = { ArrowDown: (i + 1) % tabs.length, ArrowUp: (i + tabs.length - 1) % tabs.length, Home: 0, End: tabs.length - 1 }[
    e.key
   ];
   if (next !== undefined) {
    e.preventDefault();
    select(next, true);
   }
  });
 });
 panels.forEach(foldPanel);
 groups[0].before(shell);
 groups.forEach(g => g.remove());
 let initial = 0;
 try {
  const saved = Number(sessionStorage.getItem("vi-settings-tab"));
  if (Number.isInteger(saved) && saved >= 0 && saved < tabs.length) initial = saved;
 } catch {}
 find = settingsSearch(side.querySelector("input"), body, names, panels, () => select(current));
 select(initial);
 modelVisibilityList();
 showAppearance();
 foldValue($(".writer-keys"), focusKey() ? "Shortcut set" : "No shortcut");
 foldValue($("[data-config-widget]"), counted(dashboardModules.length, "widget"));
}
const plain = text => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
// What the search reads: titles, labels and help texts. Never what a field holds, nor what is written
// from the user's own data: status lines, greetings, file names, spoken words, own commands.
const SEARCHED = "h2,h3,h4,legend,label,p,small,dt,summary";
const UNSEARCHED =
 "select,textarea,output,[role=status],[aria-live],.greeting-preview,.ear-custom,.ear-heard,.core-reading,.core-summary,.core-widgets,.vi-files";
// Only what stands inside the card counts: the page around it is a live region too.
const unsearched = (node, fold) => fold.contains(node.closest(UNSEARCHED));
function helpText(node, fold) {
 const walk = document.createTreeWalker(node, window.NodeFilter.SHOW_TEXT);
 let text = "";
 while (walk.nextNode()) if (!unsearched(walk.currentNode.parentElement, fold)) text += walk.currentNode.textContent;
 return plain(text).replace(/\s+/g, " ");
}
// Matching cards of all categories, under their category's name. Cards are only hidden and opened,
// never redrawn, so nothing typed in them is lost.
function settingsSearch(input, body, names, panels, restore) {
 const heads = panels.map((panel, i) => {
  const head = document.createElement("h2");
  head.className = "settings-result-head";
  head.textContent = names[i];
  head.hidden = true;
  panel.prepend(head);
  return head;
 });
 const none = document.createElement("div");
 none.className = "settings-none";
 none.hidden = true;
 none.innerHTML = '<p role="status">No setting matches.</p><button type="button" class="button secondary">Clear search</button>';
 body.append(none);
 let folds = null; // how each <details> was before the search
 function reset() {
  for (const [details, open] of folds || []) details.open = open;
  body.querySelectorAll(".settings-match").forEach(n => n.classList.remove("settings-match"));
  body.querySelectorAll(".settings-nomatch").forEach(n => n.classList.remove("settings-nomatch"));
 }
 function clear() {
  if (!folds) {
   input.value = "";
   return;
  }
  input.value = "";
  reset();
  folds = null;
  none.hidden = true;
  body.classList.remove("searching");
  heads.forEach(h => (h.hidden = true));
 }
 input.addEventListener("input", () => {
  const query = plain(input.value.trim()).replace(/\s+/g, " ");
  if (!query) {
   if (folds) {
    clear();
    restore();
   }
   return;
  }
  if (folds) reset();
  else folds = [...body.querySelectorAll("details")].map(d => [d, d.open]);
  body.classList.add("searching");
  let total = 0;
  panels.forEach((panel, i) => {
   let found = 0;
   for (const fold of panel.querySelectorAll(".settings-fold")) {
    const title = fold.querySelector(":scope>summary");
    let match = helpText(title, fold).includes(query) ? title : null;
    match ||= [...fold.querySelectorAll(SEARCHED)].find(
     n => n !== title && !fold.contains(n.closest("[hidden]")) && !unsearched(n, fold) && helpText(n, fold).includes(query),
    );
    fold.classList.toggle("settings-nomatch", !match);
    if (!match) continue;
    found++;
    if (match === title) continue;
    match.classList.add("settings-match");
    for (let box = match.closest("details"); box && fold.contains(box); box = box.parentElement.closest("details"))
     box.open = true;
   }
   panel.hidden = !found;
   heads[i].hidden = !found;
   total += found;
  });
  none.hidden = total > 0;
 });
 input.addEventListener("keydown", e => {
  if (e.key !== "Escape" || (!input.value && !folds)) return;
  e.preventDefault();
  e.stopPropagation();
  clear();
  restore();
 });
 none.querySelector("button").onclick = () => {
  clear();
  restore();
  input.focus();
 };
 return { clear };
}
function settings() {
 return (
  `${pageHead("PREFERENCES", "Settings", "Configure local connections and privacy controls.")}<div class="callout" id="vault-notice" hidden>` +
  `<strong>Vault locked</strong> · Your saved keys cannot be checked yet. <button class="button secondary" type="button">Go to unlock</button>` +
  `</div><section class="settings-group" aria-labelledby="sg-connections"><div class="settings-group-head">` +
  `<h2 id="sg-connections">Connections</h2><p>Services Vi Studio uses on this computer.</p></div>` +
  `<div class="grid settings-grid"><section class="card"><span class="eyebrow">OPEN WEBUI</span>` +
  `<h2>Model connection</h2><p>Connect to Open WebUI running locally at 127.0.0.1:3000.</p><div class="field">` +
  `<label for="owui-key">API key</label>` +
  `<input id="owui-key" class="text-input" type="password" autocomplete="new-password" placeholder="${credentialLabel("openwebui")}" aria-describedby="owui-note">` +
  `</div>` +
  `<div id="owui-note" class="callout">Choose where credentials are stored below. Keys are never saved in browser storage or chat history.</div>` +
  `<div class="field"><label for="credential-storage">Credential storage</label>` +
  `<select id="credential-storage" class="text-input">` +
  `<option value="encrypted_vault">Encrypted local vault (recommended)</option>` +
  `<option value="system_keyring">System keyring (KDE Wallet / Secret Service)</option></select>` +
  `<small class="muted">The selected storage is used exclusively. Vi Studio will not copy credentials between storage options.</small>` +
  `</div><section class="vault-box" aria-labelledby="vault-heading"><span class="eyebrow">ENCRYPTED LOCAL VAULT</span>` +
  `<h3 id="vault-heading">Credential vault</h3>` +
  `<p class="muted">The master password is never saved. Use at least 12 characters. Unlock once after each Vi Studio server restart; it stays unlocked for that server session.</p>` +
  `<div class="field"><label for="vault-password">Vault master password</label>` +
  `<input id="vault-password" class="text-input" type="password" autocomplete="new-password" minlength="12"></div>` +
  `<div id="vault-confirm-wrap" class="field"><label for="vault-password-confirm">Confirm master password</label>` +
  `<input id="vault-password-confirm" class="text-input" type="password" autocomplete="new-password" minlength="12">` +
  `</div><div class="inline-actions">` +
  `<button id="vault-create" class="button secondary" type="button">Create encrypted vault</button>` +
  `<button id="vault-unlock" class="button secondary" type="button">Unlock vault</button>` +
  `<button id="vault-lock" class="button secondary" type="button">Lock vault</button></div><label class="check-row">` +
  `<input id="vault-remember" type="checkbox"> Unlock automatically at startup</label>` +
  `<small>Uses your system keyring. Vi Studio asks for the vault password again if the keyring is unavailable.</small>` +
  `<div id="vault-status" class="callout" role="status" aria-live="polite" style="margin-top:12px"></div></section>` +
  `<div class="inline-actions"><button id="save-owui" class="button primary" type="button">Save API key</button>` +
  `<button id="clear-owui" class="button secondary" type="button">Remove saved key</button>` +
  `<button id="settings-refresh-models" class="button secondary" type="button">Refresh models</button></div>` +
  `<div id="model-summary" class="muted" style="margin-top:14px"></div></section>${serviceUI.card}<section class="card">` +
  `<span class="eyebrow">READ-ONLY TELEMETRY</span><h2>Vi Watcher</h2>` +
  `<p>Read local system metrics through Vi Bridge. No screen capture, app control or external transmission.</p>` +
  `<label class="check-row"><input id="watcher-enabled" type="checkbox"> Enable Watcher polling</label>` +
  `<div class="field"><label for="bridge-key">Vi Bridge API key</label>` +
  `<input id="bridge-key" class="text-input" type="password" autocomplete="new-password" placeholder="${credentialLabel("bridge")}">` +
  `</div><div class="inline-actions">` +
  `<button id="save-bridge" class="button primary" type="button">Save API key</button>` +
  `<button id="clear-bridge" class="button secondary" type="button">Remove saved key</button></div>` +
  `<div class="callout" style="margin-top:14px">Polling runs every 60 seconds only while enabled. Requests are limited to read-only report, system, GPU and temperature endpoints.</div>` +
  `</section></div></section><section class="settings-group" aria-labelledby="sg-assistant">` +
  `<div class="settings-group-head"><h2 id="sg-assistant">Assistant</h2>` +
  `<p>How replies are found, spoken and allowed to act.</p></div><div class="grid settings-grid">` +
  `<section class="card model-visibility"><span class="eyebrow">ASSISTANT</span><h2>Models shown</h2>` +
  `<p>Unchecked models do not appear in the Assistant, the Vi widget or the Game Master.</p>` +
  `<div id="model-visibility-list" role="group" aria-label="Models shown"></div></section>` +
  `<section class="card vi-search-settings"><span class="eyebrow">ASSISTANT</span><h2>Web search</h2>` +
  `<label class="field">Search engine<select id="search-engine">` +
  `<option value="news">Google News · dated headlines</option><option value="duckduckgo">DuckDuckGo</option>` +
  `<option value="google">Google via Serper</option><option value="openwebui">Open WebUI</option></select></label>` +
  `<p id="search-note"></p><div id="serper-fields" hidden>` +
  `<label class="field">Serper API key<input id="serper-key" type="password" autocomplete="off" placeholder="Enter a new key">` +
  `</label>` +
  `<button class="button primary" id="serper-save">Save key</button> <button class="button secondary" id="serper-remove">Remove key</button>` +
  `</div>` +
  `<p>When Follow-up is visible, the search uses terms from the last web exchange and your reply. Choose New topic to start fresh. Web search contacts the selected provider and public source sites. General US news requests also check US publisher feeds. Paste a public HTTPS article URL alone to read it directly. The selected model receives extracted passages. Switch off Web search before sending private information or desktop commands.</p>` +
  `</section><section class="card"><span class="eyebrow">VOICE</span><h2>Kokoro playback</h2><label class="check-row">` +
  `<input id="voice-auto-play" type="checkbox"> Automatically play assistant responses</label><div class="field">` +
  `<label for="voice-assistant">Assistant voice profile</label><select id="voice-assistant" class="text-input">` +
  `</select></div><div class="field"><label for="voice-select">Kokoro voice</label>` +
  `<select id="voice-select" class="text-input"><option>Loading voices…</option></select></div><div class="field">` +
  `<label for="voice-speed">Playback speed</label><select id="voice-speed" class="text-input">` +
  `<option value="0.75">0.75×</option><option value="1">1×</option><option value="1.25">1.25×</option>` +
  `<option value="1.5">1.5×</option></select></div><div class="inline-actions">` +
  `<button id="voice-preview-button" class="button secondary" type="button">Preview voice</button></div>` +
  `<div id="voice-settings-status" class="callout" role="status" aria-live="polite" style="margin-top:12px">Voice services are checked when settings are opened.</div>` +
  `</section><section class="card"><span class="eyebrow">TOOLS & PERMISSIONS</span><h2>Vi tools</h2>` +
  `<p>Read-only monitoring and desktop actions have separate per-model permissions. New models start with both disabled. Desktop actions use only the allowlisted Vi Bridge application API.</p>` +
  `<div class="inline-actions">` +
  `<button id="tools-refresh" class="button secondary" type="button">Refresh available tools</button>` +
  `<button id="tools-test" class="button secondary" type="button">Test connections</button></div>` +
  `<div id="diagnostic-list" class="diagnostic-list" aria-live="polite">` +
  `<div class="empty-state">Connection status has not been tested.</div></div>` +
  `<div id="tools-status" class="callout" role="status" aria-live="polite" style="margin-top:12px">Use Refresh available tools to inspect Open WebUI and Vi Bridge.</div>` +
  `<div id="tool-model-permissions" class="tool-permissions"></div><div class="field">` +
  `<label for="tool-model">Model for desktop actions</label><select id="tool-model" class="text-input"></select></div>` +
  `<div class="field"><label for="tool-application">Available application</label>` +
  `<select id="tool-application" class="text-input"><option value="">Refresh tools to load applications</option>` +
  `</select></div><div class="inline-actions">` +
  `<button id="app-open" class="button secondary" type="button">Open application</button>` +
  `<button id="app-close" class="button secondary" type="button">Close application</button></div>` +
  `<div id="app-action-status" class="muted" aria-live="polite"></div></section></div></section>` +
  `<section class="settings-group" aria-labelledby="sg-workspace"><div class="settings-group-head">` +
  `<h2 id="sg-workspace">Workplace and data</h2><p>Interface, history and local storage.</p></div>` +
  `<div class="grid settings-grid"><section class="card"><span class="eyebrow">ANTHROPIC</span><h2>Claude API</h2>` +
  `<p>Optional. Lets the Game Master use Claude directly. Scenes are sent to Anthropic and billed to your account, only in campaigns where you choose it.</p>` +
  `<label class="field">Anthropic API key<input id="anthropic-key" class="text-input" type="password" autocomplete="off" placeholder="Enter a new key">` +
  `</label>` +
  `<button class="button primary" id="anthropic-save">Save key</button> <button class="button secondary" id="anthropic-remove">Remove key</button>` +
  `</section><section class="card" aria-labelledby="sg-gm"><h2 id="sg-gm">Game Master</h2>` +
  `<label>Generation profile<select id="gm-profile"><option>Fast</option><option selected>Balanced</option>` +
  `<option>Immersive</option></select></label><label>Auto routing<select id="gm-auto-order">` +
  `<option value="cloud">Cloud first</option><option value="local">Local first</option>` +
  `<option value="local-only">Local only</option></select></label>` +
  `<p>Auto uses the available preferred models. Cloud fallback may send campaign context to Open WebUI.</p>` +
  `<p>Fast for short turns · Balanced for everyday play · Immersive for more detail. Applies to all campaigns on this device.</p>` +
  `</section><section class="card vi-search-settings"><span class="eyebrow">Appearance</span><h2>Watcher panel</h2>` +
  `<label class="field">Display mode<select id="wt-mode"><option value="minimal">Minimal</option>` +
  `<option value="standard">Standard</option><option value="expanded">Expanded</option></select></label></section>` +
  `<section class="card"><span class="eyebrow">PORTABILITY</span><h2>Conversation history</h2>` +
  `<p>Import a JSON export created from your original Vi widget. Imported conversations are deduplicated and a database backup is created first.</p>` +
  `<div class="inline-actions">` +
  `<button id="import-legacy" class="button secondary" type="button">Import Vi history export</button>` +
  `<button id="export-legacy-help" class="button secondary" type="button">How to export</button></div></section>` +
  `<section class="card"><span class="eyebrow">LOCAL STORAGE</span><h2>Project context</h2>` +
  `<p>Chats belong to the Personal workspace. Each conversation keeps its exact model identifier and project context in SQLite.</p>` +
  `<div class="stat-line"><span>Database</span><strong>~/.local/share/vi-studio</strong></div><div class="stat-line">` +
  `<span>Application ID</span><strong>org.vi.studio</strong></div>` +
  `<div class="callout">This is a manual-start development preview. It does not configure boot autostart.</div>` +
  `</section></div></section>`
 );
}
function credentialLabel(kind) {
 return "Checking credential store…";
}
async function bindSettings() {
 const autoSelect = $("#gm-auto-order");
 if (autoSelect) {
  autoSelect.value = gmAutoOrder();
  autoSelect.onchange = () => {
   try {
    localStorage.setItem("vi.gm.autoOrder", autoSelect.value);
   } catch {
    toast("Could not save routing preference.");
   }
  };
 }
 const gmSelect = $("#gm-profile");
 if (gmSelect) {
  try {
   gmSelect.value = localStorage.getItem("vi.gm.profile") || "Balanced";
  } catch {}
  if (!gmSelect.value) gmSelect.value = "Balanced";
  foldValue(gmSelect, gmSelect.value);
  gmSelect.onchange = () => {
   foldValue(gmSelect, gmSelect.value);
   try {
    localStorage.setItem("vi.gm.profile", gmSelect.value);
   } catch {
    toast("Could not save generation profile.");
   }
  };
 }
 serviceUI.settings();
 const mode = $("#wt-mode");
 mode.value = dockPrefs.mode;
 const modeValue = () => foldValue(mode, mode.selectedOptions[0]?.textContent || "");
 modeValue();
 mode.onchange = () => {
  dockMode(mode.value);
  modeValue();
 };
 webPreferences();
 let s = {
  watcher_enabled: false,
  credential_storage_mode: "encrypted_vault",
  voice_preferences: {},
  encrypted_vault: { exists: false, unlocked: false, algorithm: "scrypt + AES-256-GCM" },
  model_tool_permissions: {},
 };
 try {
  s = await api("/api/settings");
  if (!$("#watcher-enabled")) return;
  vaultNotice(s);
  $("#watcher-enabled").checked = s.watcher_enabled;
  foldValue($("#watcher-enabled"), s.watcher_enabled ? "Enabled" : "Paused");
  foldValue(
   $("#owui-key"),
   s.openwebui_credential_saved === true ? "Key saved" : s.openwebui_credential_saved === false ? "No key" : "",
  );
  $("#credential-storage").value = s.credential_storage_mode || "encrypted_vault";
  state.voicePrefs = {
   auto_play: s.voice_preferences?.auto_play === true,
   speed: Number(s.voice_preferences?.speed || 1),
   voices: s.voice_preferences?.voices || {},
  };
  $("#owui-key").placeholder =
   s.openwebui_credential_saved === null
    ? "Unlock vault to check saved key"
    : s.openwebui_credential_saved
      ? "A key is saved in secure storage"
      : "No key saved";
  $("#bridge-key").placeholder =
   s.bridge_credential_saved === null
    ? "Unlock vault to check saved key"
    : s.bridge_credential_saved
      ? "A key is saved in secure storage"
      : "No key saved";
  $("#vault-confirm-wrap").hidden = s.encrypted_vault.exists;
  $("#vault-password-confirm").required = !s.encrypted_vault.exists;
  $("#vault-create").hidden = s.encrypted_vault.exists;
  $("#vault-unlock").hidden = !s.encrypted_vault.exists;
  $("#vault-lock").disabled = !s.encrypted_vault.unlocked;
  const remember = $("#vault-remember");
  remember.checked = s.remember_vault_session;
  remember.disabled = s.credential_storage_mode !== "encrypted_vault" || !s.encrypted_vault.unlocked;
  remember.onchange = async () => {
   const enabled = remember.checked;
   remember.disabled = true;
   try {
    const result = await api("/api/vault/remember", { method: "POST", body: JSON.stringify({ enabled }) });
    remember.checked = result.enabled;
    toast(enabled ? "Automatic unlock enabled." : "Automatic unlock disabled.");
   } catch (error) {
    remember.checked = !enabled;
    toast(error.message);
   } finally {
    remember.disabled = false;
   }
  };
  renderVaultStatus(s);
 } catch (e) {
  toast(e.message);
 }
 $(".quiet-close")?.closest(".settings-fold").remove();
 $("#tool-model-permissions")?.closest(".settings-fold")?.after(foldCard(quietCloseCard()));
 $("#save-owui").onclick = () => saveCredential("openwebui");
 $("#clear-owui").onclick = () => clearCredential("openwebui");
 $("#save-bridge").onclick = () => saveCredential("bridge");
 $("#clear-bridge").onclick = () => clearCredential("bridge");
 $("#vault-create").onclick = createVault;
 $("#vault-unlock").onclick = unlockVault;
 $("#vault-lock").onclick = lockVault;
 $("#credential-storage").onchange = async e => {
  const previous = e.target.value;
  try {
   const result = await api("/api/settings", {
    method: "POST",
    body: JSON.stringify({ credential_storage_mode: e.target.value }),
   });
   e.target.value = result.credential_storage_mode;
   renderVaultStatus(result);
   toast("Credential storage preference saved.");
   bindSettings();
  } catch (error) {
   e.target.value = previous;
   toast(error.message);
  }
 };
 $("#settings-refresh-models").onclick = async () => {
  try {
   const models = await requestModels(true);
   if (!models) return;
   $("#model-summary").textContent = `${models.length} accessible model${models.length === 1 ? "" : "s"} found.`;
   bindToolSettings(s);
   bindVoiceSettings();
  } catch {}
 };
 $("#watcher-enabled").onchange = async e => {
  try {
   const status = await api("/api/settings", { method: "POST", body: JSON.stringify({ watcher_enabled: e.target.checked }) });
   foldValue(e.target, status.watcher_enabled ? "Enabled" : "Paused");
   if ($("#watcher-state")) $("#watcher-state").textContent = status.watcher_enabled ? "Enabled" : "Paused";
   if ($("#watcher-dot")) $("#watcher-dot").className = "status-dot";
   if ($("#status-watcher")) $("#status-watcher").textContent = `Watcher · ${status.watcher_enabled ? "Enabled" : "Paused"}`;
   if (status.watcher_enabled) startWatcherPolling();
   else stopWatcherPolling();
   toast(status.watcher_enabled ? "Watcher enabled." : "Watcher paused.");
  } catch (error) {
   e.target.checked = !e.target.checked;
   toast(error.message);
  }
 };
 bindToolSettings(s);
 bindVoiceSettings();
 $("#import-legacy").onclick = () => $("#legacy-import-file").click();
 $("#legacy-import-file").onchange = importLegacy;
 $("#export-legacy-help").onclick = () =>
  toast(
   "Open the original widget at http://127.0.0.1:8766 and use its history export in the browser developer console. See LEGACY-IMPORT.md.",
  );
}
function renderVaultStatus(settings) {
 const v = settings.encrypted_vault;
 const node = $("#vault-status");
 const vaultSelected = settings.credential_storage_mode === "encrypted_vault";
 $("#vault-heading").textContent = vaultSelected ? "Credential vault" : "Optional encrypted local vault";
 $("#vault-password").disabled = !vaultSelected;
 $("#vault-password-confirm").disabled = !vaultSelected;
 $("#vault-create").disabled = !vaultSelected;
 $("#vault-unlock").disabled = !vaultSelected;
 $("#vault-lock").disabled = !vaultSelected || !v.unlocked;
 if (!vaultSelected) {
  node.textContent = "System keyring selected. The local vault is not accessed while this option is active.";
  return;
 }
 if (v.unlocked) {
  node.textContent = `Encrypted vault unlocked · ${v.algorithm}. It will remain available for this server session.`;
  return;
 }
 if (v.exists) {
  node.textContent = "Encrypted vault found and locked. Unlock it to use saved credentials.";
  return;
 }
 node.textContent = "Create an encrypted local vault to store credentials with a master password.";
}
async function vaultRequest(action, password) {
 return api(`/api/vault/${action}`, { method: "POST", body: JSON.stringify({ password }) });
}
async function createVault() {
 const password = $("#vault-password").value,
  confirm = $("#vault-password-confirm").value;
 if (password !== confirm) {
  toast("The master passwords do not match.");
  return;
 }
 try {
  const result = await vaultRequest("create", password);
  $("#vault-password").value = "";
  $("#vault-password-confirm").value = "";
  const settings = await api("/api/settings");
  settings.encrypted_vault = result.vault;
  renderVaultStatus(settings);
  toast("Encrypted vault created and unlocked.");
  bindSettings();
 } catch (e) {
  $("#vault-password").value = "";
  $("#vault-password-confirm").value = "";
  toast(e.message);
 }
}
async function unlockVault() {
 const password = $("#vault-password").value;
 if (!password) {
  toast("Enter the vault master password.");
  return;
 }
 try {
  const result = await vaultRequest("unlock", password);
  $("#vault-password").value = "";
  const settings = await api("/api/settings");
  settings.encrypted_vault = result.vault;
  renderVaultStatus(settings);
  vaultNotice(settings);
  await requestModels(false);
  setOrbState("idle");
  toast("Encrypted vault unlocked.");
  if (state.route === "settings") {
   await bindSettings();
   const host = $("#diagnostic-list");
   if (host) host.replaceChildren();
   if ($("#tools-status")) $("#tools-status").textContent = "Vault unlocked. Run Test connections again.";
  }
 } catch (e) {
  $("#vault-password").value = "";
  toast(e.message);
 }
}
async function lockVault() {
 try {
  await vaultRequest("lock", "");
  location.reload();
 } catch (e) {
  toast(e.message);
 }
}
async function saveCredential(kind) {
 const input = $(kind === "openwebui" ? "#owui-key" : "#bridge-key"),
  service = kind === "openwebui" ? "openwebui" : "bridge",
  value = input.value;
 if (!value.trim()) {
  toast("Enter a credential first.");
  return;
 }
 try {
  await api(`/api/credentials/${service}`, { method: "POST", body: JSON.stringify({ secret: value }) });
  input.value = "";
  if (kind === "openwebui") await requestModels(false);
  toast("Credential saved to secure storage.");
  bindSettings();
 } catch (e) {
  toast(e.message);
 }
}
async function clearCredential(service) {
 if (!(await confirmAction("Remove saved credential?", "This removes the saved credential from secure storage."))) return;
 try {
  await api(`/api/credentials/${service}`, { method: "DELETE" });
  toast("Saved credential removed.");
  bindSettings();
 } catch (e) {
  toast(e.message);
 }
}
async function importLegacy(event) {
 const file = event.target.files?.[0];
 event.target.value = "";
 if (!file) return;
 try {
  const payload = JSON.parse(await file.text());
  if (
   !(await confirmAction(
    "Import Vi history?",
    "A backup of the current Vi Studio database will be created before import. Existing conversations will be deduplicated.",
   ))
  )
   return;
  const result = await api("/api/import/legacy", { method: "POST", body: JSON.stringify(payload) });
  toast(`Imported ${result.imported} conversations · ${result.skipped} skipped · database backup created.`);
 } catch (e) {
  toast(e.message || "The selected file is not valid JSON.");
 }
}
async function loadKokoroVoices() {
 const select = $("#voice-select"),
  status = $("#voice-settings-status");
 try {
  const data = await api("/api/voice/voices");
  const values = data.voices || data.data || [];
  state.voices = values.map(v => (typeof v === "string" ? v : v?.id || v?.name)).filter(Boolean);
  select.replaceChildren(...state.voices.map(name => new Option(name, name)));
  const model = $("#voice-assistant")?.value || state.model;
  select.value = state.voicePrefs.voices?.[model] || state.voices[0] || "";
  status.textContent = state.voices.length ? `${state.voices.length} Kokoro voices available.` : "Kokoro returned no voices.";
 } catch (error) {
  select.replaceChildren(new Option("Voice service unavailable", ""));
  status.textContent = `Kokoro is unavailable: ${error.message}`;
 }
}
function saveVoicePreferences() {
 return api("/api/settings", { method: "POST", body: JSON.stringify({ voice_preferences: state.voicePrefs }) });
}
async function bindVoiceSettings() {
 const models = state.models || [];
 const assistantSelect = $("#voice-assistant");
 assistantSelect.replaceChildren(...models.map(m => new Option(m.name, m.id)));
 if (!models.length) assistantSelect.add(new Option("No models loaded", ""));
 assistantSelect.value = state.model || models[0]?.id || "";
 $("#voice-auto-play").checked = state.voicePrefs.auto_play === true;
 const voiceValue = () =>
  foldValue(
   $("#voice-speed"),
   ($("#voice-auto-play")?.checked ? "Auto-play on" : "Auto-play off") +
    " · " +
    ($("#voice-speed")?.selectedOptions[0]?.textContent || ""),
  );
 $("#voice-speed").closest(".settings-fold").onchange = voiceValue;
 $("#voice-speed").value = String(state.voicePrefs.speed || 1);
 voiceValue();
 assistantSelect.onchange = () => {
  const model = assistantSelect.value;
  $("#voice-select").value = state.voicePrefs.voices?.[model] || state.voices[0] || "";
 };
 $("#voice-select").onchange = async () => {
  const model = assistantSelect.value;
  state.voicePrefs.voices = { ...(state.voicePrefs.voices || {}), [model]: $("#voice-select").value };
  try {
   await saveVoicePreferences();
  } catch (e) {
   toast(e.message);
  }
 };
 $("#voice-auto-play").onchange = async () => {
  state.voicePrefs.auto_play = $("#voice-auto-play").checked;
  try {
   await saveVoicePreferences();
  } catch (e) {
   toast(e.message);
  }
 };
 $("#voice-speed").onchange = async () => {
  state.voicePrefs.speed = Number($("#voice-speed").value);
  try {
   await saveVoicePreferences();
  } catch (e) {
   toast(e.message);
  }
 };
 $("#voice-preview-button").onclick = () =>
  playAssistantAudio("Hello. This is a preview of the selected Vi Studio voice.", assistantSelect.value);
 loadKokoroVoices();
}
function renderConnectionDiagnostics(payload) {
 const host = $("#diagnostic-list"),
  items = payload.connections || {},
  labels = {
   openwebui: "Open WebUI",
   ollama: "Ollama",
   vi_bridge: "Vi Bridge",
   kokoro: "Kokoro",
   whisper: "Whisper",
   vi_system_monitor: "Vi System Monitor",
   credential_storage: "Credential storage",
   selected_model: "Selected model",
   desktop_control: "Desktop control",
  };
 host.replaceChildren();
 for (const [key, label] of Object.entries(labels)) {
  const item = items[key] || { status: "not_tested" },
   row = document.createElement("div"),
   dot = document.createElement("span"),
   name = document.createElement("span"),
   detail = document.createElement("small");
  row.className = "diagnostic-row";
  dot.className = `diagnostic-dot ${["online", "enabled", "available"].includes(item.status) ? "green" : ["error", "unauthorized"].includes(item.status) ? "red" : ["limited", "unavailable", "credential_missing"].includes(item.status) ? "orange" : "grey"}`;
  dot.setAttribute("aria-hidden", "true");
  name.textContent = label;
  detail.textContent =
   key === "selected_model" && item.id
    ? `${item.id} · ${item.message || item.status}`
    : item.message || item.status.replaceAll("_", " ");
  row.append(dot, name, detail);
  host.append(row);
 }
}
async function bindToolSettings(settings) {
 const host = $("#tool-model-permissions"),
  modelSelect = $("#tool-model"),
  appSelect = $("#tool-application");
 let perms = settings.model_tool_permissions || {};
 host.replaceChildren();
 const activeModels = new Set([state.model, document.querySelector("#ask-vi-panel .presence select")?.value].filter(Boolean));
 const hint = document.createElement("p");
 hint.textContent = "Active models first · Enable Application control for desktop commands and System monitor for live readings.";
 host.append(hint);
 modelSelect.replaceChildren(...state.models.map(m => new Option(m.name, m.id)));
 if (!state.models.length) modelSelect.add(new Option("Refresh models first", ""));
 const viModels = state.models
  .filter(m => ["vi", "vi (clone)"].includes(String(m.name).trim().toLocaleLowerCase()))
  .map(m => ({ id: m.id, name: m.name }));
 if (!settings.vi_permissions_initialized && viModels.length === 2) {
  try {
   const granted = await api("/api/settings", {
    method: "POST",
    body: JSON.stringify({ initialize_vi_permissions: true, vi_models: viModels }),
   });
   perms = granted.model_tool_permissions || perms;
   state.modelToolPermissions = perms;
   settings.vi_permissions_initialized = granted.vi_permissions_initialized === true;
   settings.model_tool_permissions = perms;
  } catch (e) {
   toast(`Could not initialize Vi model permissions: ${e.message}`);
  }
 }
 const savedDesktopModel = settings.desktop_action_model || "";
 const preferredVi = viModels.find(m => m.name.trim().toLocaleLowerCase() === "vi")?.id || "";
 modelSelect.value = state.models.some(m => m.id === savedDesktopModel) ? savedDesktopModel : preferredVi;
 if (!modelSelect.value && savedDesktopModel)
  modelSelect.add(new Option(`${savedDesktopModel} (unavailable)`, savedDesktopModel));
 if (!modelSelect.value && !preferredVi) modelSelect.add(new Option("Select a model", ""));
 if (!settings.desktop_action_model && preferredVi) {
  try {
   await api("/api/settings", { method: "POST", body: JSON.stringify({ desktop_action_model: preferredVi }) });
   settings.desktop_action_model = preferredVi;
  } catch (e) {
   toast(`Could not save the default desktop model: ${e.message}`);
  }
 }
 modelSelect.onchange = async () => {
  try {
   await api("/api/settings", { method: "POST", body: JSON.stringify({ desktop_action_model: modelSelect.value }) });
   settings.desktop_action_model = modelSelect.value;
   toast("Desktop action model saved.");
  } catch (e) {
   toast(e.message);
   modelSelect.value = settings.desktop_action_model || preferredVi;
  }
 };
 for (const model of [...state.models].sort((a, b) => Number(activeModels.has(b.id)) - Number(activeModels.has(a.id)))) {
  const row = document.createElement("div");
  row.className = "tool-permission-row";
  const title = document.createElement("strong");
  title.textContent = model.name + (activeModels.has(model.id) ? " · Active" : "");
  title.title = model.id;
  const monitor = document.createElement("label"),
   monitorInput = document.createElement("input");
  monitorInput.type = "checkbox";
  monitorInput.checked = perms[model.id]?.system_monitor === true;
  monitor.append(monitorInput, document.createTextNode(" System monitoring"));
  const actions = document.createElement("label"),
   actionsInput = document.createElement("input");
  actionsInput.type = "checkbox";
  actionsInput.checked = perms[model.id]?.application_control === true;
  actions.append(actionsInput, document.createTextNode(" Application control"));
  let queue = window.viPermissionQueue || Promise.resolve();
  const save = async () => {
   const next = {
    ...(settings.model_tool_permissions || {}),
    [model.id]: { system_monitor: monitorInput.checked, application_control: actionsInput.checked },
   };
   try {
    const saved = await api("/api/settings", { method: "POST", body: JSON.stringify({ model_tool_permissions: next }) });
    settings.model_tool_permissions = saved.model_tool_permissions;
    state.modelToolPermissions = saved.model_tool_permissions;
    toast("Model tool permissions saved.");
   } catch (e) {
    const previous = settings.model_tool_permissions?.[model.id];
    monitorInput.checked = !!previous?.system_monitor;
    actionsInput.checked = !!previous?.application_control;
    toast(e.message);
   }
  };
  monitorInput.onchange = actionsInput.onchange = () => {
   window.viPermissionQueue = (window.viPermissionQueue || queue).then(save, save);
  };
  row.append(title, monitor, actions);
  host.append(row);
 }
 $("#tools-refresh").onclick = async () => {
  if (vaultClosed(settings)) {
   $("#vault-notice button")?.click();
   return;
  }
  try {
   const data = await api("/api/tools");
   appSelect.replaceChildren(...data.applications.map(a => new Option(`${a.name} · ${a.permission}`, a.id)));
   const toolText = data.openwebui_tools.map(t => t.id).join(", ") || "No Open WebUI tools found";
   const legacyStatus =
    data.status.openwebui_tools === "online"
     ? data.legacy_monitor_available
       ? "available"
       : "not found in tool list"
     : `could not be checked (${data.status.openwebui_tools})`;
   $("#tools-status").textContent =
    `Open WebUI tools: ${toolText}. Vi Bridge: ${data.status.bridge}. Legacy monitor tool: ${legacyStatus}. ${data.applications.length} applications listed.`;
   setOrbState("idle");
  } catch (e) {
   $("#tools-status").textContent = `Tool refresh failed: ${e.message}`;
  }
 };
 $("#tools-test").onclick = async () => {
  const host = $("#diagnostic-list");
  if (vaultClosed(settings)) {
   host.replaceChildren();
   $("#tools-status").textContent = "Vault locked. Unlock before testing saved credentials.";
   $("#vault-notice button")?.click();
   return;
  }
  host.innerHTML = '<div class="empty-state">Testing local connections…</div>';
  try {
   const data = await api("/api/tools/test", { method: "POST", body: JSON.stringify({}) });
   renderConnectionDiagnostics(data);
   $("#tools-status").textContent = "Connection test completed. Credentials are never shown.";
   setOrbState(
    Object.values(data.connections || {}).some(v => ["error", "unavailable", "unauthorized"].includes(v.status))
     ? "warning"
     : "idle",
   );
  } catch (e) {
   host.textContent = `Connection test failed: ${e.message}`;
   setOrbState("error");
  }
 };
 for (const [id, action] of [
  ["app-open", "open"],
  ["app-close", "close"],
 ])
  $("#" + id).onclick = async () => {
   const modelId = modelSelect.value,
    appId = appSelect.value;
   if (!modelId || !appId) {
    toast("Select a model and an available application first.");
    return;
   }
   if (settings.model_tool_permissions?.[modelId]?.application_control !== true) {
    toast("Enable application control for this model first.");
    return;
   }
   if (
    !(action === "close" && (await api("/api/settings")).quiet_close?.includes(appId)) &&
    !(await confirmAction(
     `${action === "open" ? "Open" : "Close"} application?`,
     `Send a ${action} request to Vi Bridge for ${appSelect.selectedOptions[0]?.textContent}?`,
    ))
   )
    return;
   setOrbState("executing");
   try {
    const result = await api("/api/tools/application", {
     method: "POST",
     body: JSON.stringify({ model_id: modelId, app_id: appId, action }),
    });
    viFx.action({ action, application: result.application });
    $("#app-action-status").textContent = `Vi Bridge confirmed the ${action} request for ${result.application}.`;
    setOrbState("idle");
   } catch (e) {
    $("#app-action-status").textContent = `Action failed: ${e.message}`;
    setOrbState("error");
   }
  };
}
