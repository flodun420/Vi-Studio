// Assistant projects and the history of conversations.
function readPins() {
 try {
  const a = JSON.parse(localStorage.getItem("vi.pinnedChats") || "[]");
  return new Set(a.map(String));
 } catch {
  return new Set();
 }
}
let historyRequest = 0,
 activeProject = "personal",
 historyTab = "chats",
 projectList = [];
function projectGear() {
 return '<svg viewBox="0 0 24 24" width="16" height="16" stroke="currentColor" stroke-width="1.7" fill="none" stroke-linecap="round" aria-hidden="true"><path d="M3 7h3m6 0h9M3 17h9m6 0h3"/><circle cx="9" cy="7" r="3"/><circle cx="15" cy="17" r="3"/></svg>';
}
function projectDialog(title, body, action, submit) {
 const d = document.createElement("dialog");
 d.className = "dialog-card project-dialog";
 d.setAttribute("aria-labelledby", "project-dialog-title");
 d.innerHTML =
  '<form><h2 id="project-dialog-title"></h2>' +
  body +
  '<p role="alert"></p><footer><button type="button" class="button" data-cancel>Cancel</button><button type="submit" class="button primary"></button></footer></form>';
 const form = d.querySelector("form"),
  save = form.querySelector("[type=submit]"),
  err = form.querySelector("[role=alert]");
 form.querySelector("h2").textContent = title;
 save.textContent = action;
 form.querySelector("[data-cancel]").onclick = () => d.close();
 d.onclose = () => d.remove();
 d.oncancel = e => {
  if (form.inert) e.preventDefault();
 };
 form.onsubmit = async e => {
  e.preventDefault();
  if (form.inert || save.disabled) return;
  form.inert = true;
  err.textContent = "";
  try {
   await submit(form);
   d.close();
  } catch (error) {
   err.textContent = error.message;
  } finally {
   form.inert = false;
  }
 };
 document.body.append(d);
 d.showModal();
 return d;
}
function projectPost(path, body) {
 return api(path, { method: "POST", body: JSON.stringify(body) });
}
// Asked once per project: what is kept here decides every later message to a cloud model. '' means cancelled.
function askProjectShare(id, model) {
 return new Promise(resolve => {
  let choice = "";
  const keep = async cloud => {
   await projectPost("/api/projects/" + encodeURIComponent(id) + "/cloud", { cloud });
   choice = cloud;
  };
  const d = projectDialog("Share this project with cloud models?", '<p class="project-share"></p>', "Share this project", () =>
   keep("yes"),
  );
  d.querySelector(".project-share").textContent =
   (state.models.find(m => m.id === model)?.name || model) +
   " runs outside this computer. It would receive this project's instructions, memory and matching parts of its files. Earlier messages of this conversation are sent in both cases.";
  const form = d.querySelector("form"),
   without = document.createElement("button");
  without.type = "button";
  without.className = "button";
  without.textContent = "Send without it";
  without.onclick = async () => {
   if (form.inert) return;
   form.inert = true;
   try {
    await keep("no");
    d.close();
   } catch (e) {
    d.querySelector("[role=alert]").textContent = e.message;
   } finally {
    form.inert = false;
   }
  };
  d.querySelector("[type=submit]").before(without);
  d.addEventListener("close", () => resolve(choice), { once: true });
 });
}
// Before a voice chat listens. False: do not start.
async function projectAllowsTalk(id, model) {
 try {
  const { ask } = await api("/api/projects/" + encodeURIComponent(id) + "/cloud?model_id=" + encodeURIComponent(model));
  return !ask || !!(await askProjectShare(id, model));
 } catch (e) {
  toast(e.message);
  return false;
 }
}
// A refused turn was neither saved nor sent: once the question is answered, the same one leaves again.
async function sendTurn(path, options, projectId, model) {
 const response = await fetch(path, options);
 if (response.status !== 409) return response;
 const refused = await response
  .clone()
  .json()
  .catch(() => ({}));
 if (refused.error?.code !== "project_share_needed") return response;
 if (!(await askProjectShare(projectId, model)))
  throw Object.assign(Error("Cancelled. Nothing was sent."), { code: "cancelled" });
 return fetch(path, options);
}
function projectBusy() {
 return state.sending || state.replaying || globalThis.viLinkedBusy?.();
}
function projectCaption() {
 const caption = $("#history-project-name");
 if (!caption) return;
 caption.hidden = historyTab !== "chats";
 const project = projectList.find(p => p.id === activeProject);
 caption.querySelector("span").textContent = project?.name || (activeProject === "personal" ? "Personal workspace" : "Project");
 paintColor(caption, project?.color);
}
function bindProjectUI() {
 $("#history-project-name button").onclick = () => editProject(activeProject);
 $("#new-project").onclick = () => {
  if (projectBusy()) return toast("Finish the current turn first.");
  projectDialog(
   "New project",
   '<label>Project name<input class="text-input" name="projectName" maxlength="100" required autofocus></label>',
   "Create project",
   async form => {
    const name = form.elements.projectName.value.trim();
    if (!name) throw Error("Enter a project name.");
    const { project } = await projectPost("/api/projects", { name });
    projectList.push({ ...project, chat_count: 0 });
    await selectProject(project.id);
    if (!$("#assistant-layout")?.classList.contains("history-open")) $("#vi-history")?.click();
    toast("Project created.");
   },
  );
 };
 $("#history-search").value = state.search;
 $$("[data-history-tab]").forEach(
  b =>
   (b.onclick = () => {
    historyTab = b.dataset.historyTab;
    state.search = "";
    $("#history-search").value = "";
    loadChats();
   }),
 );
}
async function editProject(id, remember = "") {
 try {
  const path = "/api/projects/" + encodeURIComponent(id) + "/settings",
   profile = await api(path);
  const files = profile.files.slice();
  let color = profile.color,
   cloud = profile.cloud;
  const d = projectDialog(
   "Project settings",
   `
   <label>Project name<input class="text-input" name="projectName" maxlength="100" required>` +
    `</label>
   <div class="project-color"><span>Color</span>` +
    `</div>
   <label>Instructions<textarea name="instructions" maxlength="1500" rows="3" placeholder="How should Vi respond in this project?">` +
    `</textarea>` +
    `</label>
   <label>Project memory<textarea name="memory" maxlength="2000" rows="4" placeholder="Facts and decisions to remember across chats…">` +
    `</textarea></label>
   <div class="project-files"><div><strong>Reference files</strong>` +
    `<button class="button" type="button" data-add>Add files</button>` +
    `</div>
    <input type="file" accept=".txt,.md,.csv,.json,.srt,.log" multiple hidden>
    <small>Up to 10 UTF-8 files, 200 KB each · TXT, MD, CSV, JSON, SRT, LOG</small>
    <div data-files>` +
    `</div>
   </div>
   <label class="check-row">` +
    `<input type="checkbox" name="cloud"> Share with cloud models</label>
   <p class="project-notice">Stored locally. Models that run on this computer always receive the instructions, memory and matching parts of the files. Cloud models receive them only when the box is ticked. Until you choose, Vi asks before the first message. Keep secrets out of this project.</p>`,
   "Save changes",
   async form => {
    const data = {
     name: form.elements.projectName.value.trim(),
     instructions: form.elements.instructions.value,
     memory: form.elements.memory.value,
     color,
     files,
     cloud,
     revision: profile.revision,
    };
    if (data.memory.length > 2000) throw Error("Shorten the memory to 2,000 characters.");
    const saved = await projectPost(path, data);
    projectList = projectList.filter(p => p.id !== id);
    projectList.push(saved);
    await loadChats();
    toast("Project settings saved.");
   },
  );
  const form = d.querySelector("form"),
   fields = form.elements;
  d.querySelector(".project-color").append(
   colorSwatches("Project color", color, value => {
    color = value;
   }),
  );
  // An untouched box keeps the question for later.
  fields.cloud.checked = cloud === "yes";
  fields.cloud.onchange = () => {
   cloud = fields.cloud.checked ? "yes" : "no";
  };
  fields.projectName.value = profile.name;
  fields.instructions.value = profile.instructions;
  fields.memory.value = [profile.memory, remember].filter(Boolean).join("\n");
  const err = d.querySelector("[role=alert]"),
   save = d.querySelector("[type=submit]");
  if (remember) {
   fields.memory.focus();
   fields.memory.scrollTop = fields.memory.scrollHeight;
  }
  if (fields.memory.value.length > 2000) err.textContent = "Review and shorten this memory to 2,000 characters before saving.";
  const pick = d.querySelector("[type=file]"),
   list = d.querySelector("[data-files]"),
   add = d.querySelector("[data-add]");
  function drawFiles() {
   list.replaceChildren();
   files.forEach((f, i) => {
    const row = document.createElement("div"),
     detail = document.createElement("details"),
     label = document.createElement("summary");
    label.textContent = f.name;
    detail.append(label);
    detail.ontoggle = () => {
     if (detail.open && !detail.querySelector("pre")) {
      const pre = document.createElement("pre");
      pre.textContent = f.text;
      detail.append(pre);
     }
    };
    const remove = document.createElement("button");
    remove.type = "button";
    remove.textContent = "Remove";
    remove.setAttribute("aria-label", "Remove " + f.name);
    remove.onclick = () => {
     files.splice(i, 1);
     drawFiles();
    };
    row.append(detail, remove);
    list.append(row);
   });
   add.disabled = files.length >= 10;
  }
  drawFiles();
  add.onclick = () => pick.click();
  pick.onchange = async () => {
   const batch = [...pick.files];
   pick.value = "";
   err.textContent = "";
   save.disabled = add.disabled = true;
   try {
    if (batch.length + files.length > 10) throw Error("Use up to 10 files.");
    const pending = [];
    for (const f of batch) {
     if (!/\.(txt|md|csv|json|srt|log)$/i.test(f.name) || f.size > 200000 || f.name.length > 180)
      throw Error("Check the file type, name and size.");
     if ([...files, ...pending].some(old => old.name.toLowerCase() === f.name.toLowerCase()))
      throw Error("Remove the existing file before replacing " + f.name + ".");
     const text = new TextDecoder("utf-8", { fatal: true }).decode(await f.arrayBuffer());
     if (!text.trim() || text.includes("\0")) throw Error("Choose a non-empty UTF-8 text file.");
     pending.push({ name: f.name, text });
    }
    files.push(...pending);
   } catch (e) {
    err.textContent = e.message;
   } finally {
    save.disabled = false;
    drawFiles();
   }
  };
 } catch (e) {
  toast(e.message);
 }
}
function renameChat(chat) {
 const d = projectDialog(
  "Rename conversation",
  '<label>Name<input name="title" maxlength="120" autocomplete="off"></label>',
  "Rename",
  async form => {
   const { title } = await projectPost("/api/chats/" + encodeURIComponent(chat.id) + "/rename", {
    title: form.elements.title.value,
   });
   if (state.chat?.id === chat.id) {
    state.chat.title = title;
    $("#chat-title").textContent = title;
   }
   await loadChats();
   $('[data-options="' + chat.id + '"]')?.focus();
  },
 );
 const name = d.querySelector("input");
 name.value = chat.title;
 name.focus();
 name.select();
}
async function moveToProject(chat) {
 if (!chat || projectBusy()) return toast("Finish the current turn first.");
 try {
  const { projects } = await api("/api/projects");
  const targets = projects.filter(p => p.id !== chat.project_id);
  if (!targets.length) return toast("Create another project first with + Project.");
  const d = projectDialog(
   "Move to project",
   '<p class="move-title"></p><label>Destination<select name="destination"></select></label><p class="project-notice">The conversation keeps its entire history. Future replies use the destination’s settings.</p>',
   "Move conversation",
   async form => {
    if (projectBusy()) throw Error("Finish the current turn first.");
    const dest = form.elements.destination.value;
    await projectPost("/api/chats/" + encodeURIComponent(chat.id) + "/move", { from_project: chat.project_id, project_id: dest });
    projectList = projects;
    if (state.chat?.id === chat.id) {
     state.chat.project_id = dest;
     activeProject = dest;
     state.search = "";
     $("#history-search").value = "";
    }
    await loadChats();
    toast("Moved to " + projects.find(p => p.id === dest).name);
   },
  );
  d.querySelector(".move-title").textContent = chat.title;
  for (const p of targets) d.querySelector("select").add(new Option(p.name, p.id));
 } catch (e) {
  toast(e.message);
 }
}
async function selectProject(id) {
 if (state.sending || state.replaying || globalThis.viLinkedBusy?.()) return;
 if (id !== activeProject) {
  if (
   $("#message-input")?.value.trim() &&
   !(await confirmAction("Switch project?", "The unsent Assistant draft will be cleared."))
  )
   return;
  endTalk();
  activeProject = id;
  state.chat = null;
  const input = $("#message-input");
  if (input) input.value = "";
  renderMessages();
  if ($("#chat-title")) $("#chat-title").textContent = "New chat";
 }
 historyTab = "chats";
 state.search = "";
 const search = $("#history-search");
 if (search) search.value = "";
 await loadChats();
}
async function loadProjectHistory(request) {
 const { projects } = await api("/api/projects");
 if (request !== historyRequest || state.route !== "assistant") return;
 projectList = projects;
 const host = $("#history-list"),
  q = ($("#history-search")?.value || "").trim().toLowerCase();
 if (!host) return;
 host.innerHTML =
  projects
   .filter(p => p.name.toLowerCase().includes(q))
   .map(
    p =>
     '<div class="project-entry"' +
     colorAttributes(p.color) +
     '><button type="button" class="project-row" data-project-id="' +
     escapeHtml(p.id) +
     '"><span>' +
     escapeHtml(p.name) +
     "</span>" +
     (Number.isInteger(p.chat_count) ? "<small>" + p.chat_count + (p.chat_count === 1 ? " chat" : " chats") + "</small>" : "") +
     '</button><button type="button" data-project-settings="' +
     escapeHtml(p.id) +
     '" title="Project settings" aria-label="Settings for ' +
     escapeHtml(p.name) +
     '">' +
     projectGear() +
     "</button></div>",
   )
   .join("") || '<div class="empty-state">No projects found.</div>';
 $$("[data-project-settings]").forEach(b => (b.onclick = () => editProject(b.dataset.projectSettings)));
 $$("[data-project-id]").forEach(b => (b.onclick = () => selectProject(b.dataset.projectId)));
}

async function loadChats() {
 if (state.route !== "assistant") return;
 const request = ++historyRequest;
 $$("[data-history-tab]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.historyTab === historyTab)));
 projectCaption();
 const box = $("#history-search");
 if (box) box.placeholder = historyTab === "projects" ? "Search projects…" : "Search conversations…";
 try {
  if (historyTab === "projects") {
   await loadProjectHistory(request);
   return;
  }
  if (!projectList.some(p => p.id === activeProject)) {
   const result = await api("/api/projects");
   if (request !== historyRequest || state.route !== "assistant") return;
   projectList = result.projects;
   projectCaption();
  }
  const data = await api("/api/chats?project_id=" + encodeURIComponent(activeProject) + "&q=" + encodeURIComponent(state.search));
  if (request !== historyRequest || state.route !== "assistant") return;
  state.chats = data.chats;
  const host = $("#history-list");
  if (!host) return;
  const pins = readPins(),
   y = new Date();
  y.setDate(y.getDate() - 1);
  const pinned = c => pins.has(String(c.id));
  const items = [...data.chats].sort((a, b) => Number(pinned(b)) - Number(pinned(a)));
  let last = "";
  host.innerHTML =
   items
    .map(c => {
     const d = new Date(c.updated_at),
      key = d.toDateString();
     const group = pinned(c)
      ? "Pinned"
      : key === new Date().toDateString()
        ? "Today"
        : key === y.toDateString()
          ? "Yesterday"
          : d.toLocaleDateString("en-GB", { month: "short", day: "numeric", year: "numeric" });
     const heading = group === last ? "" : '<div class="history-date">' + escapeHtml(group) + "</div>";
     last = group;
     const title = escapeHtml(c.title),
      id = escapeHtml(String(c.id));
     return (
      heading +
      '<div class="chat-row ' +
      (state.chat?.id === c.id ? "active" : "") +
      '"' +
      colorAttributes(c.color) +
      '><button class="chat-open" data-chat-id="' +
      id +
      '" title="' +
      title +
      " · " +
      escapeHtml(c.model_id || "") +
      " · " +
      c.message_count +
      ' messages">' +
      (pinned(c) ? line27("pin") : "") +
      "<span>" +
      title +
      '</span></button><button type="button" class="chat-more" aria-label="Options for ' +
      title +
      '" data-options="' +
      id +
      '">⋯</button></div>'
     );
    })
    .join("") || '<div class="empty-state">No conversations yet.</div>';
  $$("[data-chat-id]").forEach(
   b =>
    (b.onclick = () => {
     endTalk();
     openChat(b.dataset.chatId);
    }),
  );
  $$("[data-options]").forEach(
   b =>
    (b.onclick = () => {
     const id = b.dataset.options,
      menu = $("#row-options"),
      chat = data.chats.find(c => c.id === id);
     const pin = menu.querySelector("[data-pin]");
     pin.textContent = pins.has(id) ? "Unpin" : "Pin conversation";
     pin.onclick = () => {
      menu.hidePopover();
      try {
       const saved = readPins();
       if (saved.has(id)) saved.delete(id);
       else saved.add(id);
       localStorage.setItem("vi.pinnedChats", JSON.stringify([...saved]));
       loadChats();
      } catch {
       toast("Could not save your pins.");
      }
     };
     menu.querySelector("[data-rename]").onclick = () => {
      menu.hidePopover();
      renameChat(chat);
     };
     menu.querySelector("[data-move]").onclick = () => {
      menu.hidePopover();
      moveToProject(chat);
     };
     menu.querySelector(".color-swatches")?.remove();
     menu.querySelector("[data-export]").before(
      colorSwatches("Conversation color", chat.color, async color => {
       menu.hidePopover();
       try {
        await projectPost("/api/chats/" + encodeURIComponent(id) + "/color", { color });
        await loadChats();
        $('[data-options="' + id + '"]')?.focus();
       } catch (e) {
        toast(e.message);
       }
      }),
     );
     menu.querySelector("[data-export]").onclick = () => {
      menu.hidePopover();
      exportChat(id);
     };
     menu.querySelector("[data-remove]").onclick = () => {
      menu.hidePopover();
      deleteChat(id);
     };
     menu.showPopover();
     placeDrawer(menu, b);
    }),
  );
 } catch (e) {
  toast(e.message);
 }
}
// The whole conversation as plain text, saved by the browser.
async function exportChat(id) {
 try {
  const chat = (await api("/api/chats/" + encodeURIComponent(id))).chat;
  const lines = [chat.title, "Exported from Vi Studio on " + new Date().toLocaleDateString("en-CA"), ""];
  for (const m of chat.messages)
   lines.push(
    (m.role === "user" ? "You" : viFx.name(m.model_id) || "Unknown model") + ":",
    m.content,
    ...(m.role === "assistant" && answerNotice(m) ? ["[" + answerNotice(m) + "]"] : []),
    "",
   );
  const url = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/plain;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = (chat.title.replace(/[\\/:*?"<>|]/g, "_").trim() || "Conversation") + ".txt";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
 } catch (e) {
  toast(e.message);
 }
}
