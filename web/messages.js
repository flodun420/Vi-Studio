// How a conversation is drawn: messages, versions, code, sources and the buttons under an answer.
function messageHasSideEffects(message) {
 return (
  message.side_effects_possible === true ||
  window.viContext.effects(message.tool_actions) ||
  [state.model, state.viLocalModel].some(id => state.modelToolPermissions[id]?.application_control === true)
 );
}
async function confirmRepeat(message) {
 return (
  !messageHasSideEffects(message) ||
  (await confirmAction(
   "Repeat desktop action?",
   "This conversation may have opened or closed an application. Continue and allow the action to run again?",
  ))
 );
}
async function selectMessageVersion(messageId, index) {
 try {
  const result = await api(`/api/chats/${encodeURIComponent(state.chat.id)}/messages/${messageId}/version`, {
   method: "POST",
   body: JSON.stringify({ version_index: index }),
  });
  state.chat = result.chat;
  renderMessages();
 } catch (e) {
  toast(e.message);
 }
}
function beginMessageEdit(message, node) {
 const body = node.querySelector(".message-content"),
  toolbar = node.querySelector(".message-toolbar"),
  form = document.createElement("div"),
  textarea = document.createElement("textarea"),
  actions = document.createElement("div"),
  save = document.createElement("button"),
  cancel = document.createElement("button");
 textarea.className = "message-edit-input";
 textarea.value = message.content;
 textarea.rows = Math.max(2, Math.min(8, message.content.split("\n").length));
 textarea.setAttribute("aria-label", "Edit your message");
 save.type = cancel.type = "button";
 save.className = "button primary compact";
 save.textContent = "Save";
 cancel.className = "button secondary compact";
 cancel.textContent = "Cancel";
 actions.className = "message-edit-actions";
 actions.append(save, cancel);
 form.className = "message-edit-form";
 form.append(textarea, actions);
 body.replaceWith(form);
 toolbar.hidden = true;
 textarea.focus();
 textarea.setSelectionRange(textarea.value.length, textarea.value.length);
 const close = () => renderMessages();
 const submit = async () => {
  const text = textarea.value.trim();
  if (!text) {
   toast("Messages cannot be empty.");
   return;
  }
  if (text === message.content) {
   close();
   return;
  }
  if (!(await confirmRepeat(message))) return;
  save.disabled = true;
  try {
   const branch = await api(`/api/chats/${encodeURIComponent(state.chat.id)}/messages/${message.id}/branch`, {
    method: "POST",
    body: JSON.stringify({ model_id: state.model, confirmed_repeat: messageHasSideEffects(message) }),
   });
   state.chat = branch.chat;
   renderMessages();
   await loadChats();
   await sendMessage(null, text);
  } catch (e) {
   save.disabled = false;
   toast(e.message);
  }
 };
 save.onclick = submit;
 cancel.onclick = close;
 textarea.addEventListener("keydown", event => {
  if (event.key === "Escape") {
   event.preventDefault();
   close();
  } else if (event.key === "Enter" && event.ctrlKey && !event.isComposing) {
   event.preventDefault();
   submit();
  }
 });
}
async function runMessageAction(button, workingTitle, action) {
 if (state.sending || state.replaying) {
  toast("A response is already in progress.");
  return;
 }
 state.replaying = true;
 const original = button.title;
 button.disabled = true;
 button.title = workingTitle;
 button.setAttribute("aria-label", workingTitle);
 button.classList.add("is-working");
 try {
  await action();
 } catch (error) {
  toast(error.message || "The message action failed.");
  setOrbState("error");
 } finally {
  state.replaying = false;
  button.disabled = false;
  button.title = original;
  button.setAttribute("aria-label", original);
  button.classList.remove("is-working");
 }
}
async function replay(m, kind) {
 const chat = state.chat,
  model = state.model;
 if (!chat?.id || !Number.isInteger(m.id)) throw Error("Wait for the current turn to finish.");
 if (!model || !state.models.some(x => x.id === model)) throw Error("Select an available model first.");
 const settings = await api("/api/settings");
 state.modelToolPermissions = settings.model_tool_permissions || {};
 if (state.chat !== chat || state.model !== model || state.route !== "assistant") throw Error("The active conversation changed.");

 const repeat = messageHasSideEffects(m);
 if (repeat && !(await confirmRepeat(m))) {
  toast("Cancelled. No request sent.");
  return;
 }
 if (state.chat !== chat || state.model !== model || state.route !== "assistant") return;
 if (kind === "regenerate") {
  await sendMessage(null, null, { type: kind, message_id: m.id, confirmed_repeat: repeat });
 } else {
  const branch = await api("/api/chats/" + encodeURIComponent(chat.id) + "/messages/" + m.id + "/branch", {
   method: "POST",
   body: JSON.stringify({ model_id: model, confirmed_repeat: repeat }),
  });
  if (!branch.chat?.id) throw Error("Unable to create the conversation branch.");
  if (state.chat !== chat || state.model !== model || state.route !== "assistant") return;
  state.chat = branch.chat;
  $("#chat-title").textContent = branch.chat.title;
  renderMessages();
  await sendMessage(null, m.content, { type: kind });
 }
}
// Why an answer is not finished, or nothing. The Vi widget and the export use the same words.
function answerNotice(m) {
 if (m?.cut) return "The model reached its length limit. This answer is not finished.";
 return { interrupted: "This answer was interrupted.", error: "This answer ended with an error." }[m?.status] || "";
}
function noticeNode(m) {
 const text = answerNotice(m);
 if (!text) return null;
 const node = document.createElement("div");
 node.className = "answer-notice";
 node.textContent = text;
 return node;
}
function continueButton(m) {
 const button = document.createElement("button");
 button.type = "button";
 button.className = "button secondary compact";
 button.textContent = "Continue";
 button.onclick = async () => {
  button.disabled = true;
  try {
   await sendMessage(null, "Continue exactly where you stopped.", { type: "continue", model_id: m.model_id });
  } finally {
   button.disabled = false;
  }
 };
 return button;
}
function renderMessages() {
 globalThis.viRefreshLinked?.();
 const host = $("#chat-messages");
 if (!host) return;
 followupNote();
 host.replaceChildren();
 const messages = state.chat?.messages || [];
 if (!messages.length) {
  host.innerHTML = '<div class="empty-state"></div>';
  return;
 }
 for (const m of messages) {
  const node = document.createElement("article");
  node.className = `message ${m.role}`;
  node.dataset.messageId = m.id;
  const role = document.createElement("div");
  role.className = "role";
  role.textContent =
   m.role === "assistant"
    ? state.models.find(o => o.id === m.model_id)?.name?.replace(/^Vi \(Clone\)$/i, "Vi") || m.model_id || "Unknown model"
    : "You";
  const body = document.createElement("div");
  body.className = "message-content";
  body.textContent = m.content;
  if (m.role === "assistant") formatted27(body, m.content);
  node.append(role, body);
  const readNote = window.viContext.label(m.tool_actions);
  if (readNote) node.append(readNote);
  const cited = globalThis.storyDocuments?.(m);
  if (cited) node.append(cited);
  const notice = m.role === "assistant" && noticeNode(m);
  if (notice) {
   if (m.cut && m === messages.at(-1)) notice.append(continueButton(m));
   node.append(notice);
  }
  const toolbar = document.createElement("div");
  toolbar.className = "message-toolbar";
  toolbar.setAttribute("role", "group");
  toolbar.setAttribute("aria-label", m.role === "assistant" ? "Assistant message actions" : "Your message actions");
  const copy = iconButton("copy", "Copy message", "copy");
  copy.onclick = () => copyMessage(m.content, copy);
  toolbar.append(copy);
  const remember = iconButton("projectMemory", "Remember in project", "project-memory");
  remember.onclick = () => editProject(state.chat.project_id || "personal", m.content);
  toolbar.append(remember);
  if (m.role === "assistant") {
   attachAudioControls(node, { ...m, content: sourceLinks(body, m.content) }, toolbar);
   const regenerate = iconButton("regen", "Regenerate response", "regenerate");
   regenerate.onclick = () => runMessageAction(regenerate, "Regenerating…", () => replay(m, "regenerate"));
   toolbar.append(regenerate);
   const versions = m.versions || [];
   if (versions.length > 1) {
    const versionNav = document.createElement("span");
    versionNav.className = "message-version-nav";
    const previous = iconButton("left", "Previous response version", "previous-version"),
     next = iconButton("right", "Next response version", "next-version"),
     label = document.createElement("span");
    previous.disabled = m.active_version <= 0;
    next.disabled = m.active_version >= versions.length - 1;
    label.textContent = `${m.active_version + 1} / ${versions.length}`;
    previous.onclick = () => selectMessageVersion(m.id, m.active_version - 1);
    next.onclick = () => selectMessageVersion(m.id, m.active_version + 1);
    versionNav.append(previous, label, next);
    toolbar.append(versionNav);
   }
  } else {
   const edit = iconButton("edit", "Edit message", "edit"),
    resend = iconButton("resend", "Resend message", "resend");
   edit.onclick = () => beginMessageEdit(m, node);
   resend.onclick = () => runMessageAction(resend, "Resending…", () => replay(m, "resend"));
   toolbar.append(edit, resend);
  }
  node.append(toolbar);
  host.append(node);
 }
 host.scrollTop = host.scrollHeight;
}
const art27 = {
 dashboard: "M3 10 12 3l9 7v11h-7v-7h-4v7H3z",
 assistant: "M6 4h12q3 0 3 3v8q0 3-3 3H9l-6 4V7q0-3 3-3Z",
 writer: "m4 15 12-12q1-1 2 0l3 3q1 1 0 2L9 20l-6 1zM14 5l5 5",
 game: "M7 6h10q3 0 4 5l1 7q-1 4-5 0l-2-2H9l-2 2q-4 4-5 0l1-7q1-5 4-5ZM6 11h4m-2-2v4m7-1h.2M18 10h.2",
 library: "M12 2 3 7v10l9 5 9-5V7zM3 7l9 5 9-5M12 12v10M7.5 4.5l9 5",
 pin: "M7 3h10l-1 8 3 4H5l3-4zM12 15v7",
 file: "M5 2h10l4 4v16H5zM14 2v5h5M8 12h8m-8 4h6",
 clip: "M20 11 11 20a5.7 5.7 0 0 1-8-8l9-9a4 4 0 0 1 6 6l-9 9a2 2 0 0 1-3-3l8-8",
 mic: "M9 5a3 3 0 1 1 6 0v7a3 3 0 1 1-6 0zM5 11v1a7 7 0 0 0 14 0v-1M12 19v3m-4 0h8",
 talk: "M3 10v4m4-8v12m5-15v18m5-14v10m4-7v4",
 send: "M12 20V4m-7 7 7-7 7 7",
 clock: "M3 4v6h6M3 10a9 9 0 1 1 2 8M12 7v6l4 2",
 search: "M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0ZM15 15l6 6",
 model: "M12 2 2 12l10 10 10-10zM12 2v20M8 8v8",
};
// Cuts a reply into plain text and fenced code. A fence still open at the end holds the rest.
function codeParts(text) {
 const parts = [{ lines: [] }];
 let fence = null;
 for (const line of text.split("\n")) {
  if (fence) {
   if (new RegExp("^\\s*" + fence.mark[0] + "{" + fence.mark.length + ",}\\s*$").test(line)) {
    fence = null;
    parts.push({ lines: [] });
   }
   // Code inside a list is indented with its fence.
   else parts.at(-1).lines.push(line.slice(Math.min(fence.indent, line.length - line.trimStart().length)));
   continue;
  }
  const open = line.match(/^(\s*)(`{3,}|~{3,})\s*([^\s`]*)[^`]*$/);
  if (open) {
   fence = { indent: open[1].length, mark: open[2] };
   parts.push({ code: true, language: open[3], lines: [] });
  } else parts.at(-1).lines.push(line);
 }
 return parts
  .map(({ lines, ...part }) => ({ ...part, text: part.code ? lines.join("\n") : lines.join("\n").replace(/^\n+|\s+$/g, "") }))
  .filter(part => part.code || part.text);
}
function codeBlock(language, code) {
 const block = document.createElement("div"),
  head = document.createElement("header"),
  name = document.createElement("span"),
  pre = document.createElement("pre"),
  body = document.createElement("code");
 const copy = iconButton("copy", "Copy code", "copy-code");
 copy.onclick = () => copyMessage(code, copy, "Copy code");
 block.className = "code-block";
 name.textContent = language || "code";
 body.textContent = code;
 pre.tabIndex = 0;
 pre.setAttribute("role", "region");
 pre.setAttribute("aria-label", "Code · " + name.textContent);
 pre.append(body);
 head.append(name, copy);
 block.append(head, pre);
 return block;
}
function formatted27(body, text) {
 if (!document.createTextNode || text.includes("\n\nWeb sources:\n")) return;
 body.replaceChildren();
 formattedParts(body, text);
}
function formattedParts(body, text) {
 // Without code the text is kept as it is, blank lines included.
 const parts = /^\s*(```|~~~)/m.test(text) ? codeParts(text) : [{ text }];
 for (const part of parts)
  if (part.code) body.append(codeBlock(part.language, part.text));
  else formattedLines(body, part.text);
}
function formattedLines(body, text) {
 const lines = text.split("\n");
 if (lines.length > 500) {
  body.append(document.createTextNode(text));
  return;
 }
 for (const line of lines) {
  const block = document.createElement("div"),
   m = line.match(/^\s*(\d{1,3}\.|[-*•])\s+(.+)/);
  if (m) {
   block.className = "message-list-point";
   block.dataset.marker = m[1].length === 1 ? "•" : m[1].slice(0, -1).padStart(2, "0");
  }
  const content = m ? m[2] : line;
  const heading = /^#{1,4} /.test(content);
  if (heading) block.className = "vi-subhead";
  const parts = content.replace(/^#{1,4} /, "").split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  for (const part of parts) {
   if (
    (part.startsWith("**") && part.endsWith("**") && part.length > 4) ||
    (part.startsWith("`") && part.endsWith("`") && part.length > 2)
   ) {
    const code = part.startsWith("`"),
     el = document.createElement(code ? "code" : "strong");
    el.textContent = code ? part.slice(1, -1) : part.slice(2, -2);
    block.append(el);
   } else block.append(document.createTextNode(part));
  }
  if (!line) block.className = "vi-break";
  body.append(block);
 }
}
function sourceLinks(body, raw) {
 const cut = raw.lastIndexOf("\n\nWeb sources:\n");
 if (cut < 0) return raw;
 const lines = raw.slice(cut + "\n\nWeb sources:\n".length).split("\n");
 if (lines.length > 5) return raw;
 const sources = [];
 for (const [i, line] of lines.entries()) {
  const m = line.match(/^\[(\d)\] (https?:\/\/\S+)(?: (.+))?$/);
  if (!m || Number(m[1]) !== i + 1) return raw;
  try {
   const url = new URL(m[2]);
   if (url.username || url.password || !["https:", "http:"].includes(url.protocol)) return raw;
   const parts = (m[3] || "").split(" · ");
   const type = /^(Article excerpt|Feed summary|Search snippet|Headline)$/.test(parts[0]) ? parts.shift() : "";
   const publisher = (type && parts.shift()) || url.hostname.replace(/^www\./, "");
   const date = /^\d{4}-\d\d-\d\d/.test(parts[0] || "") ? parts.shift() : "";
   sources.push({ url: url.href, publisher, date, type, title: parts.join(" · ") || publisher });
  } catch {
   return raw;
  }
 }
 const text = raw.slice(0, cut);
 if (!document.createTextNode) return text;
 function add(parent, tag, cls, value) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (value) n.textContent = value;
  parent.append(n);
  return n;
 }
 function link(parent, id, label, cls) {
  const s = sources[id - 1],
   a = add(parent, "a", cls, label);
  a.href = s.url;
  a.target = "_blank";
  a.rel = "noopener noreferrer";
  a.title = s.title + " · " + s.url;
  return a;
 }
 function citations(line) {
  return [
   ...new Set(
    [...line.matchAll(/\[([1-5](?:\s*,\s*[1-5])*)\]/g)].flatMap(m => m[1].split(",").map(Number)).filter(id => sources[id - 1]),
   ),
  ];
 }
 function inline(parent, line) {
  line = line.replace(/\[([1-5](?:\s*,\s*[1-5])+)\]/g, (_, v) =>
   v
    .split(",")
    .map(n => "[" + n.trim() + "]")
    .join(""),
  );
  const re = /\*\*([^*\n]+)\*\*|\*([^*\n]+)\*|`([^`\n]+)`|\[([1-5])\]/g;
  let start = 0;
  for (const m of line.matchAll(re)) {
   parent.append(document.createTextNode(line.slice(start, m.index)));
   if (m[4] && sources[m[4] - 1]) link(parent, +m[4], m[4], "vr-ref");
   else if (m[4]) parent.append(document.createTextNode(m[0]));
   else add(parent, m[1] ? "strong" : m[2] ? "em" : "code", "", m[1] || m[2] || m[3]);
   start = m.index + m[0].length;
  }
  parent.append(document.createTextNode(line.slice(start)));
 }
 const view = document.createElement("div");
 view.className = "vr-read";
 const headings = [...text.matchAll(/^[ \t]*(?:#{1,4}\s*)?(\d{1,2})[.)][ \t]+\*\*([^*\n]+)\*\*/gm)];
 function paragraphs(parent, content) {
  for (const part of content.trim().split(/\n\s*\n/)) {
   if (!part) continue;
   for (const chunk of part.trim().split(/\n(?=\s*[-•*]\s+\*\*)/)) {
    const row = add(parent, "p"),
     m = chunk.match(/^\s*(?:[-•*]\s+|#{1,4}\s+)?\*\*([^*\n]+)\*\*/);
    const id = citations(chunk)[0];
    if (m && id) {
     link(row, id, m[1], "vr-title");
     inline(row, chunk.slice(m[0].length));
    } else inline(row, chunk);
   }
  }
 }
 if (!headings.length || text.includes("```")) {
  if (text.includes("```")) formattedParts(view, text);
  else paragraphs(view, text);
 } else {
  paragraphs(view, text.slice(0, headings[0].index));
  for (const [i, h] of headings.entries()) {
   const section = add(view, "section", "vr-story");
   const title = add(section, "h3");
   add(title, "span", "vr-num", h[1].padStart(2, "0"));
   let summary = text.slice(h.index + h[0].length, headings[i + 1]?.index ?? text.length).trim();
   const ids = citations(h[2] + " " + summary);
   const name = h[2].replace(/\s*\[[\d, ]+\]/g, "").trim();
   const id = ids[0] || sources.findIndex(s => s.title.toLowerCase() === name.toLowerCase()) + 1;
   if (id) link(title, id, name, "vr-title");
   else inline(add(title, "span"), name);
   let publication = "";
   summary = summary.replace(/\*?\((?:Published|Publié(?:e)?(?: le)?|Publication)\s*:?\s*([^()\n]{1,160})\)\*?/i, (_, v) => {
    publication = v;
    return "";
   });
   summary = summary.replace(/^\s*\[[\d, ]+\]\s*/, "");
   if (ids.length === 1)
    summary = summary
     .replaceAll("[" + ids[0] + "]", "")
     .replace(/[ \t]+([.,;!?])/g, "$1")
     .trim();
   paragraphs(section, summary);
   if (ids.length || publication) {
    const meta = add(section, "div", "vr-meta");
    for (const id of ids) {
     const s = sources[id - 1];
     link(meta, id, s.publisher + " ↗", "vr-pub");
     if (s.date) add(meta, "span", "vr-date", s.date);
    }
    if (publication && !ids.some(id => sources[id - 1].date)) {
     const pub = ids.length === 1 ? sources[ids[0] - 1].publisher : "";
     if (pub && publication.endsWith(", " + pub)) publication = publication.slice(0, -pub.length - 2);
     add(meta, "span", "vr-date", publication);
    }
   }
  }
 }
 const list = add(view, "details", "vr-list");
 add(list, "summary", "", sources.length + " source" + (sources.length === 1 ? "" : "s"));
 const box = add(list, "div", "vi-sources");
 sources.forEach((s, i) => {
  const a = link(box, i + 1, "", "vi-news");
  add(a, "small", "", [i + 1 + ". " + s.publisher, s.type, s.date].filter(Boolean).join(" · "));
  if (s.title !== s.publisher) add(a, "span", "", s.title + " ↗");
 });
 body.replaceChildren(view);
 return text;
}
function attachAudioControls(node, message, toolbar) {
 const text = message.content,
  modelId = message.model_id;
 const play = iconButton("listen", "Read aloud", "read-aloud"),
  progress = document.createElement("input"),
  speed = document.createElement("select"),
  stop = iconButton("stop", "Stop playback", "stop-audio");
 play.classList.add("audio-play-action");
 progress.type = "range";
 progress.min = "0";
 progress.max = "100";
 progress.value = "0";
 progress.setAttribute("aria-label", "Audio playback progress");
 progress.title = "Audio playback progress";
 speed.setAttribute("aria-label", "Playback speed");
 speed.title = "Playback speed";
 for (const value of ["0.75", "1", "1.25", "1.5"]) {
  const option = new Option(`${value}×`, value);
  option.selected = Number(state.voicePrefs.speed || 1) === Number(value);
  speed.add(option);
 }
 let local = null;
 play.onclick = async () => {
  if (state.audio && state.audio === local && !local.paused) {
   local.pause();
   play.innerHTML = iconSvg("play");
   play.title = "Resume playback";
   play.setAttribute("aria-label", "Resume playback");
   setOrbState("idle");
   return;
  }
  if (state.audio && state.audio === local && local.paused) {
   try {
    await window.viAudio.startVoice(local);
   } catch (e) {
    toast(e.message);
    return;
   }
   play.innerHTML = iconSvg("pause");
   play.title = "Pause playback";
   play.setAttribute("aria-label", "Pause playback");
   setOrbState("speaking");
   return;
  }
  await playAssistantAudio(text, modelId, play, progress, speed);
 };
 stop.onclick = () => {
  if (talkMode) endTalk();
  if (state.audio === local) stopAssistantAudio();
  if (local) {
   local.pause();
   local.currentTime = 0;
  }
  play.innerHTML = iconSvg("listen");
  play.title = "Read aloud";
  play.setAttribute("aria-label", "Read aloud");
  progress.value = "0";
 };
 speed.onchange = () => {
  state.voicePrefs.speed = Number(speed.value);
  if (local) local.playbackRate = state.voicePrefs.speed;
  saveVoicePreferences().catch(e => toast(e.message));
 };
 toolbar.append(play, progress, speed, stop);
 node._audioControls = {
  getLocal: () => local,
  setLocal: value => {
   local = value;
  },
 };
}
function attachHistoricalAudio() {
 document.querySelectorAll(".message.assistant").forEach(node => {
  const text = node.querySelector(".message-content")?.textContent;
  if (text && !node.querySelector(".message-audio")) attachAudioControls(node, text, node.querySelector(".role")?.textContent);
 });
}
