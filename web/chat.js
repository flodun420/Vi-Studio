// The Assistant page: opening a conversation, sending a message, and typed commands.
function assistant() {
 return (
  `${pageHead("LOCAL MODEL WORKSPACE", "Assistant", "Your conversations stay in the local Vi Studio database.")}<div class="assistant-layout" id="assistant-layout">` +
  `<section class="card chat-panel"><div class="chat-column"><div class="chat-head"><div class="vi-title">` +
  `<span class="eyebrow">ACTIVE CONVERSATION</span><div id="chat-title" class="muted">` +
  `${escapeHtml(state.chat?.title || "New chat")}</div></div><div class="vi-chat-actions">` +
  `<button class="button secondary widget-icon" id="resume-vi-widget" type="button" title="Resume in Vi Widget" aria-label="Resume in Vi Widget">` +
  `${widgetActionIcon("resume")}</button>` +
  `<button class="button secondary" id="new-chat" type="button" title="New chat" aria-label="New chat">` +
  `${iconSvg("chatAdd")}</button>` +
  `<button class="button secondary" id="new-project" type="button" title="New project" aria-label="New project">` +
  `${iconSvg("projectAdd")}</button></div></div><div id="chat-messages" class="chat-messages" aria-live="polite">` +
  `</div><div id="vi-access" hidden role="status"><span></span>` +
  `<button type="button" class="button secondary">Unlock vault</button></div><div id="vi-followup" hidden>` +
  `<span>Follow-up · Include the last search and Vi’s question</span><button type="button">New topic</button></div>` +
  `<div id="talk-banner" hidden><span>Voice chat · Stop recording to review each turn</span>` +
  `<button type="button" id="talk-unmute" hidden>Unmute</button>` +
  `<button type="button" id="talk-focus" title="Only Vi and the voice · Escape to come back">Focus mode</button>` +
  `<button type="button" id="talk-exit">End voice chat</button></div>` +
  `<form id="composer" class="composer dashboard-compose"><label class="sr-only" for="message-input">Message</label>` +
  `<textarea rows="1" id="message-input" maxlength="100000" placeholder="Write a message…" required></textarea>` +
  `${composerParts.start}${composerParts.model("assistant-model", "Select a model")}<button id="model-refresh" class="button secondary" type="button" title="Refresh model list" aria-label="Refresh model list">` +
  `${iconSvg("refresh")}</button>${composerParts.actions}</form>${composerParts.panels}</div></section>` +
  `<aside class="card history" id="vi-history-panel"><div class="history-head"><h2>` +
  `<button type="button" id="vi-fold" title="Collapse chat history" aria-label="Collapse chat history">History</button>` +
  `</h2></div><div class="history-tabs" role="group" aria-label="History view">` +
  `<button type="button" data-history-tab="chats" title="Chats" aria-label="Chats">${iconSvg("chat")}</button>` +
  `<button type="button" data-history-tab="projects" title="Projects" aria-label="Projects">${iconSvg("folder")}</button>` +
  `</div><div id="history-project-name"><span></span>` +
  `<button type="button" title="Project settings" aria-label="Project settings">${projectGear()}</button></div>` +
  `<label class="sr-only" for="history-search">Search conversations</label><div class="finder27">${line27("search")}<input id="history-search" class="text-input history-search" type="search" placeholder="Search conversations…" value="${escapeHtml(state.search)}">` +
  `</div><div id="row-options" popover="auto"><button data-pin>Pin conversation</button>` +
  `<button data-rename>Rename…</button><button data-move>Move to project…</button>` +
  `<button data-export title="Export conversation" aria-label="Export conversation">${iconSvg("export")}</button>` +
  `<button data-remove title="Delete conversation" aria-label="Delete conversation">${iconSvg("clear")}</button></div>` +
  `<div id="history-list" class="history-list"></div></aside></div>`
 );
}
function bindStudio27() {
 $("#vi-talk").onclick = beginTalk;
 $("#talk-exit").onclick = endTalk;
 $("#talk-unmute").onclick = unmuteTalk;
 $("#talk-focus").onclick = () => window.viFocus.open();
 $("#vi-web").addEventListener("click", endTalk, true);
 $("#vi-engine-menu").addEventListener("click", endTalk, true);
 $("#voice-cancel").onclick = () => {
  if (talkMode) endTalk();
  else cancelVoiceRecording();
 };
 $("#new-chat").addEventListener("click", endTalk, true);
 $("#assistant-model").addEventListener("change", endTalk, true);
 bindAttachments();
}

async function createChat() {
 try {
  const result = await api("/api/chats", {
   method: "POST",
   body: JSON.stringify({ model_id: state.model, project_id: activeProject }),
  });
  state.chat = result.chat;
  historyTab = "chats";
  state.search = "";
  $("#history-search").value = "";
  renderMessages();
  $("#chat-title").textContent = state.chat.title;
  await loadChats();
  $("#message-input").focus();
 } catch (e) {
  toast(e.message);
 }
}
async function openChat(id) {
 try {
  state.chat = (await api(`/api/chats/${encodeURIComponent(id)}`)).chat;
  activeProject = state.chat.project_id || "personal";
  renderMessages();
  $("#chat-title").textContent = state.chat.title;
  await loadChats();
 } catch (e) {
  toast(e.message);
 }
}
async function deleteChat(id) {
 endTalk();
 const chat = state.chats.find(c => c.id === id);
 if (
  !(await confirmAction(
   "Delete conversation",
   `Delete “${chat?.title || "this conversation"}” and its messages? This cannot be undone.`,
  ))
 )
  return;
 try {
  await api(`/api/chats/${encodeURIComponent(id)}`, { method: "DELETE" });
  if (state.chat?.id === id) state.chat = null;
  renderMessages();
  await loadChats();
  toast("Conversation deleted.");
 } catch (e) {
  toast(e.message);
 }
}
function studioShortcut(raw) {
 const t = raw
  .toLowerCase()
  .trim()
  .normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "")
  .replace(/^\//, "")
  .replace(/^(?:hey )?vi[, ]+/, "")
  .replace(/[.!?]+$/, "")
  .trim()
  .replace(/\s+/g, " ");
 const alias = {
  "go builder": "go library",
  "aller a builder": "go library",
  "aller a game master": "go game-master",
  "go to game master": "go game-master",
  "ouvre le journal": "log all",
  "affiche le journal": "log all",
  "montre les logs": "log all",
  "ouvre une note rapide": "note",
  "ouvre une nouvelle note": "note",
  "nouvelle note": "note",
  "ouvre les parametres": "go settings",
  "go library": "go library",
  "ouvre la bibliotheque": "go library",
  "ouvre la bibliotheque de vi": "go library",
  "ouvrir game master": "go game-master",
  "va sur game master": "go game-master",
  "ouvre vi watcher": "watcher",
  "affiche vi watcher": "watcher",
  "show vi watcher": "watcher",
  "open watcher": "watcher",
  "open quick notes": "note",
  sauvegarde: "save",
  "decharge les modeles": "unload",
  "ouvre les commandes": "help",
  commandes: "help",
  commands: "help",
  "game master": "go game-master",
  "go game master": "go game-master",
  "open quick note": "note",
  "ouvre une note": "note",
  "ouvre quick note": "note",
  "open vi": "ask",
  "ouvre vi": "ask",
  "show logs": "log all",
  "open logs": "log all",
  "ouvre les logs": "log all",
  "affiche les logs": "log all",
  "show watcher": "watcher",
  "ouvre watcher": "watcher",
  "free memory": "unload",
  "libere la memoire": "unload",
  "new conversation": "new",
  "nouvelle conversation": "new",
  "save document": "save",
  "enregistre le document": "save",
  aide: "help",
  recherche: "search",
  "affiche les erreurs": "log errors",
 };
 const page = window.viCore.pageCommand(raw);
 if (page) return page;
 if (Object.hasOwn(alias, t)) return "/" + alias[t];
 return /^(help|note|ask|save|search|log errors|log all|watcher|unload|new)$/.test(t) ? "/" + t : null;
}
async function viShortcut(cmd) {
 const start = performance.now();
 viFx.log("Command requested · " + cmd);
 try {
  const result = await window.viRunShortcut(cmd, "assistant");
  viFx.log(cmd + " · " + result.slice(0, 100) + " · " + Math.round(performance.now() - start) + " ms");
  toast(result);
  if (talkMode) await playAssistantAudio(result, state.model);
  return true;
 } catch (e) {
  viFx.log(cmd + " · " + e.message, true);
  toast(e.message);
  return false;
 }
}
async function reviewStudioCommand(text, approved = false) {
 await window.viPermissionQueue;
 const plan = await api("/api/commands/preview", { method: "POST", body: JSON.stringify({ text }) });
 if (plan.kind === "file_unavailable") {
  toast("Vi cannot open files yet.");
  return false;
 }
 if (plan.kind === "typing_unavailable") {
  toast("Text input requires a verified Vi Bridge typing integration.");
  return false;
 }
 if (plan.confirm && plan.kind !== "open" && !(approved && plan.kind === "close")) {
  const accepted = await confirmAction("Review system command", plan.kind + " · " + plan.target + "\nContinue?");
  if (!accepted) {
   viFx.log("Command · cancelled");
   return false;
  }
  viFx.log("Command approved · " + plan.kind + " · " + plan.target);
 }
 return true;
}
async function sendMessage(...turn) {
 talkTurns++;
 try {
  return await sendOneMessage(...turn);
 } finally {
  talkTurns--;
 }
}
async function sendOneMessage(event, textOverride = null, operation = null, approved = false) {
 event?.preventDefault();
 if (globalThis.viLinkedBusy?.() || state.sending || (!operation && state.replaying)) {
  toast("Please wait for the current request.");
  return;
 }
 const input = $("#message-input"),
  button = $("#send-button"),
  regenerate = operation?.type === "regenerate",
  text = (textOverride ?? input.value).trim();
 if (!regenerate && !text) return;
 if (!operation) {
  const custom = await viTypedCommand(text);
  if (custom === true) {
   input.value = "";
   input.dispatchEvent(new Event("input"));
   if (talkMode) await playAssistantAudio("Done.", state.model);
   return;
  }
  if (custom) {
   input.value = custom;
   return sendMessage(null);
  }
 }
 if (!operation && studioShortcut(text)) {
  if ((await viShortcut(studioShortcut(text))) && input.value.trim() === text) {
   input.value = "";
   input.dispatchEvent(new Event("input"));
  }
  return;
 }
 if (webOn && text.includes("[End of file]")) {
  toast("Turn off web search before sending a file.");
  return;
 }
 if ($("#vi-access")?.isConnected && !$("#vi-access").hidden) {
  $("#vi-access button").click();
  return;
 }
 if (!state.models.length || !state.model) {
  toast("Refresh the model list and select an available model in Settings.");
  return;
 } // An answer is continued by the model that wrote it, whatever the list shows.
 const modelId = operation?.model_id || state.model;
 if (!state.models.some(m => m.id === modelId)) {
  toast("The model that wrote this answer is not available.");
  return;
 }
 const webSearch = !operation && webOn,
  provider = engine,
  followup = webSearch && followupNote();
 if (webSearch && text.length > 500 && !/^https:\/\/\S{1,2040}$/.test(text)) {
  toast("Use a search query of up to 500 characters.");
  return;
 }
 if (
  !operation &&
  !webSearch &&
  !(await reviewStudioCommand(text, approved).catch(e => {
   toast(e.message);
   return false;
  }))
 )
  return;
 state.sending = true;
 button.disabled = true;
 let confirmedSwitch = false;
 try {
  if (!regenerate && !state.chat) await createChat();
  if (!state.chat) return;
  if (state.chat.messages?.length && state.chat.model_id !== modelId) {
   confirmedSwitch = true;
  }
  if (webSearch) viFx.log("Web search · " + engines[provider]);
  setOrbState("thinking");
  if (!regenerate) {
   if (textOverride === null) {
    input.value = "";
    input.style.height = "auto";
   }
   const temp = { id: `pending-${Date.now()}`, role: "user", content: text, model_id: modelId, versions: [] };
   state.chat.messages = [...(state.chat.messages || []), temp];
   renderMessages();
  }
  const assistantNode = document.createElement("article");
  assistantNode.className = "message assistant pending-message";
  assistantNode.innerHTML = '<div class="role">Assistant</div><div class="message-content">Thinking…</div>';
  if (webSearch) assistantNode.querySelector(".message-content").textContent = "Finding sources and reading accessible articles…";
  const host = $("#chat-messages");
  const target = regenerate ? host.querySelector('[data-message-id="' + operation.message_id + '"]') : null;
  if (target) target.after(assistantNode);
  else host.append(assistantNode);
  assistantNode.scrollIntoView({ block: "nearest" });
  const started = performance.now(),
   kind = regenerate ? "Regenerate" : operation?.type === "resend" ? "Resend" : "Message";
  viFx.log(kind + " requested · " + viFx.name(modelId));
  const requestId = state.chat.id;
  let assistantText = "",
   finished = false;
  const response = await sendTurn(
   webSearch ? "/api/chat/web-stream" : "/api/chat/stream",
   {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
     search_provider: provider,
     followup,
     web_search: webSearch,
     direct_bridge: !webSearch,
     voice: talkMode,
     chat_id: requestId,
     model_id: modelId,
     message: regenerate ? "" : text,
     confirm_model_switch: confirmedSwitch,
     operation: regenerate ? "regenerate" : "send",
     message_id: operation?.message_id,
     confirmed_repeat: operation?.confirmed_repeat === true,
    }),
   },
   state.chat.project_id || "personal",
   modelId,
  );
  if (!response.ok) {
   const err = await response.json().catch(() => ({}));
   if (response.status === 428) {
    if (!input.value && !regenerate) input.value = text;
    await checkAccess();
    viFx.log("Chat · Open WebUI key unavailable. Check the vault.", true);
   }
   throw Object.assign(new Error(err.error?.message || `Request failed (${response.status}).`), {
    status: response.status,
    code: err.error?.code,
   });
  }
  const reader = response.body.getReader(),
   decoder = new TextDecoder();
  let buffer = "";
  const consumePacket = packet => {
   const line = packet.split("\n").find(x => x.startsWith("data: "));
   if (!line) return;
   const item = JSON.parse(line.slice(6));
   if (item.type === "delta") {
    assistantText += item.text;
    const content = assistantNode.querySelector(".message-content");
    content.textContent = assistantText;
   }
   if (item.type === "done") finished = true;
   if (item.type === "error") throw new Error(item.message);
   if (item.type === "web_sources")
    viFx.log("Web search · " + Number(item.read || 0) + " article excerpts / " + Number(item.count) + " sources");
   if (item.type === "action" && item.action !== "vi_core.read") setOrbState("executing");
  };
  while (true) {
   const { value, done } = await reader.read();
   if (done) break;
   buffer += decoder.decode(value, { stream: true });
   const packets = buffer.split("\n\n");
   buffer = packets.pop() || "";
   for (const packet of packets) consumePacket(packet);
  }
  buffer += decoder.decode();
  if (buffer.trim()) consumePacket(buffer);
  if (regenerate && !finished) throw new Error("The new answer was interrupted. The previous one is kept.");
  if (!assistantText.trim())
   throw new Error(
    "Open WebUI completed the request without returning a response. Check that the selected model has its authorized tool enabled.",
   );
  const updated = (await api("/api/chats/" + encodeURIComponent(requestId))).chat;
  viFx.log(
   "Reply received · " + ((performance.now() - started) / 1000).toFixed(1) + " s · " + assistantText.length + " characters",
  );
  const latest = regenerate ? updated.messages.find(m => m.id === operation.message_id) : updated.messages.at(-1);
  if (Array.isArray(latest?.tool_actions)) latest.tool_actions.forEach(viFx.action);
  if (state.chat?.id !== requestId || state.route !== "assistant") {
   setOrbState("idle");
   return;
  }
  state.chat = updated;
  viFx.feel(assistantText);
  renderMessages();
  $("#chat-title").textContent = updated.title;
  if (regenerate) {
   const current = updated.messages.find(x => x.id === operation.message_id);
   host.querySelector('[data-message-id="' + operation.message_id + '"]')?.scrollIntoView({ block: "nearest" });
   viFx.log("Response version " + (current.active_version + 1) + " saved");
   toast("Response version " + (current.active_version + 1) + " saved.");
  } else if (operation?.type === "resend") {
   viFx.log("Resent in a new branch · Original preserved");
   toast("Resent in a new branch. Original chat preserved.");
  }
  await loadChats();
  if ((talkMode || state.voicePrefs.auto_play) && assistantText) playAssistantAudio(assistantText, modelId);
  else setOrbState("idle");
 } catch (error) {
  const cancelled = error.code === "cancelled";
  if (talkMode) endTalk(cancelled ? "" : error.message);
  if (
   !regenerate &&
   (textOverride === null || (cancelled && operation?.type !== "continue")) &&
   !input.value &&
   input.isConnected
  ) {
   input.value = text;
   input.dispatchEvent(new Event("input"));
  }
  if (webSearch && !cancelled && error.status !== 428) {
   viFx.log(
    engines[provider] +
     " · " +
     (["provider_http", "provider_down", "challenge", "serper_key", "no_sources", "search_failed"].includes(error.code)
      ? error.message
      : "Search request failed"),
    true,
   );
   if (!input.value) input.value = text;
   if (error.code === "challenge") $("#vi-engine-menu")?.classList.add("attention");
  }
  setOrbState(cancelled ? "idle" : "error");
  toast(error.message);
  if (state.chat?.id) {
   try {
    state.chat = (await api(`/api/chats/${encodeURIComponent(state.chat.id)}`)).chat;
    renderMessages();
   } catch {}
  }
 } finally {
  state.sending = false;
  globalThis.viRefreshLinked?.();
  button.disabled = false;
  input.focus({ preventScroll: true });
 }
}
async function checkAccess() {
 const host = $("#vi-access");
 if (!host?.isConnected) return true;
 const access = await api("/api/chat/access");
 if (!host.isConnected) return false;
 host.hidden = access.ready;
 if (access.ready) return true;
 host.querySelector("span").textContent = access.locked
  ? "Unlock your vault to chat."
  : "Open WebUI key unavailable. Check Settings.";
 const button = host.querySelector("button");
 button.textContent = access.locked ? "Unlock vault" : "Settings";
 button.onclick = () => (access.locked ? showUnlock() : $('.nav-item[data-route="settings"]').click());
 return false;
}
function showUnlock() {
 if ($("#quick-unlock")) return;
 const d = document.createElement("dialog");
 d.className = "dialog-card";
 d.id = "quick-unlock";
 d.innerHTML =
  '<form><h2>Unlock vault</h2><p>Enter your Vi Studio vault password to resume this session.</p><input class="history-search" type="password" autocomplete="off" required aria-label="Vault password"><p role="alert"></p><div class="dialog-actions"><button type="button" class="button secondary">Cancel</button><button type="submit" class="button primary">Unlock</button></div></form>';
 document.body.append(d);
 d.onclose = () => d.remove();
 d.querySelector("button").onclick = () => d.close();
 d.querySelector("form").onsubmit = async e => {
  e.preventDefault();
  const password = d.querySelector("input"),
   submit = d.querySelector("[type=submit]");
  submit.disabled = true;
  try {
   await vaultRequest("unlock", password.value);
   password.value = "";
   d.close();
   if (await checkAccess()) {
    await refreshModels(false);
    setOrbState("idle");
    toast("Vault unlocked. You can send your message.");
    composerInput()?.focus();
   }
  } catch (err) {
   password.value = "";
   if (d.open) d.querySelector("[role=alert]").textContent = err.message;
   else toast(err.message);
  } finally {
   submit.disabled = false;
  }
 };
 d.showModal();
}
// A typed command: true when it was handled here, or what a custom phrase stands for.
async function viTypedCommand(text, model = state.model) {
 if (!text || text.length > 2000 || text.startsWith("/")) return null;
 if (text.length > 200) return (await viCapture(text, model)) ? true : null;
 let found;
 try {
  found = await api("/api/voice/commands", { method: "POST", body: JSON.stringify({ text }) });
 } catch {
  return null;
 }
 if (found.ui) {
  // A failure is reported here: a command is never passed on to the model.
  try {
   await window.viPerform(found.ui, found.arg);
  } catch (e) {
   toast(e.message);
  }
  return true;
 }
 if (found.say) {
  toast(found.say);
  return true;
 }
 const command = found.custom && found.command !== text ? found.command : null;
 return (await viCapture(command || text, model)) ? true : command;
}
// The server decides: null means an ordinary message.
async function viCapture(text, model) {
 let say, log;
 try {
  ({ say, log } = await api("/api/capture", { method: "POST", body: JSON.stringify({ text, model }) }));
 } catch {
  return false;
 }
 for (const line of log || []) viFx.log(line);
 if (!say) return false;
 toast(say);
 return true;
}
