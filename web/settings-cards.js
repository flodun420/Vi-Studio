// The cards of Settings that hold choices: models, Vi, greetings, reminders, games, appearance, voice commands.
function modelVisibilityList() {
 const host = $("#model-visibility-list");
 if (!host) return;
 if (!state.models.length) {
  host.textContent = "No models loaded. Check the Open WebUI connection.";
  foldValue(host, "");
  return;
 }
 host.replaceChildren(
  ...state.models.map(m => {
   const row = document.createElement("label"),
    box = document.createElement("input");
   box.type = "checkbox";
   box.value = m.id;
   box.checked = !(state.hiddenModels || []).includes(m.id);
   box.onchange = async () => {
    const boxes = [...host.querySelectorAll("input")],
     listed = boxes.map(b => b.value);
    // Hidden models that Open WebUI does not list right now stay hidden.
    const hidden = [
     ...(state.hiddenModels || []).filter(id => !listed.includes(id)),
     ...boxes.filter(b => !b.checked).map(b => b.value),
    ];
    boxes.forEach(b => (b.disabled = true));
    try {
     state.hiddenModels = (
      await api("/api/settings", { method: "POST", body: JSON.stringify({ hidden_models: hidden }) })
     ).hidden_models;
     updateModelSelects();
     document.dispatchEvent(new Event("vi:models-shown"));
    } catch (e) {
     toast(e.message);
     modelVisibilityList();
    }
   };
   row.append(box, document.createTextNode(" " + m.name));
   return row;
  }),
 );
 foldValue(host, counted(host.querySelectorAll("input:checked").length, "model") + " shown");
}
function behaviourCard() {
 const card = document.createElement("details");
 card.className = "card behaviour-settings";
 const fields = [
  ["personality", "Personality", 4],
  ["assistant", "In Assistant", 4],
  ["widget", "In Vi Widget", 4],
 ];
 card.innerHTML =
  "<summary>Vi behaviour</summary><p>How Vi talks. Personality applies everywhere; the two other texts set the style of each place. An empty field brings the built-in text back.</p>" +
  fields
   .map(
    ([key, label, rows]) =>
     '<label class="field">' +
     label +
     '<textarea name="' +
     key +
     '" rows="' +
     rows +
     '" maxlength="1500" disabled></textarea></label>',
   )
   .join("") +
  '<div class="inline-actions"><button type="button" class="button primary" name="save" disabled>Save</button><button type="button" class="button secondary" name="defaults" disabled>Reset to defaults</button></div><p>Safety rules are always applied and cannot be edited.</p>';
 const boxes = [...card.querySelectorAll("textarea")],
  [save, defaults] = card.querySelectorAll("button");
 const busy = on => [...boxes, save, defaults].forEach(n => (n.disabled = on));
 const show = saved => {
  boxes.forEach(box => (box.value = saved.vi_behaviour[box.name]));
  busy(false);
 };
 const send = async (texts, done) => {
  busy(true);
  try {
   show(await api("/api/settings", { method: "POST", body: JSON.stringify({ vi_behaviour: texts }) }));
   toast(done);
  } catch (e) {
   busy(false);
   toast(e.message);
  }
 };
 save.onclick = () => send(Object.fromEntries(boxes.map(box => [box.name, box.value])), "Vi behaviour saved.");
 defaults.onclick = async () => {
  if (await confirmAction("Reset Vi behaviour?", "Your own texts are replaced by the built-in ones."))
   send(Object.fromEntries(boxes.map(box => [box.name, ""])), "Vi behaviour reset.");
 };
 api("/api/settings")
  .then(show)
  .catch(e => toast(e.message));
 boxes[0].closest("label").after(filesBlock("behaviour"));
 return card;
}
// Text files read together with the box above them.
function filesBlock(section) {
 const block = document.createElement("div");
 block.innerHTML =
  '<label class="field">Add text files (.txt or .md), read with the text above<input type="file" accept=".txt,.md" multiple></label><ul class="vi-files"></ul>';
 const input = block.querySelector("input"),
  list = block.querySelector("ul");
 const send = async body => {
  input.disabled = true;
  try {
   show(await api("/api/settings", { method: "POST", body: JSON.stringify({ vi_files: { section, ...body } }) }));
  } catch (e) {
   toast(e.message);
  }
  input.disabled = false;
 };
 const show = saved =>
  list.replaceChildren(
   ...saved.vi_files[section].map(file => {
    const item = document.createElement("li"),
     name = document.createElement("span"),
     remove = document.createElement("button");
    name.textContent = file.name;
    remove.type = "button";
    remove.className = "button secondary";
    remove.innerHTML = iconSvg("clear");
    remove.title = "Remove " + file.name;
    remove.setAttribute("aria-label", remove.title);
    remove.onclick = () => send({ remove: file.name });
    item.append(name, remove);
    return item;
   }),
  );
 input.onchange = async () => {
  for (const file of input.files) await send({ name: file.name, text: await file.text() });
  input.value = "";
 };
 api("/api/settings")
  .then(show)
  .catch(e => toast(e.message));
 return block;
}
// One box for what cloud models may know: personal information and everything Vi reads in Vi Studio.
function personalCard() {
 const card = document.createElement("details");
 card.className = "card personal-settings";
 card.innerHTML =
  '<summary>Personal information</summary><p>What Vi should know about you. Stored on this computer. Models that run here always receive it.</p><label class="field">About you<textarea name="text" rows="8" maxlength="2000" placeholder="Your name, where you live, your work, what you like…" disabled></textarea></label><div class="inline-actions"><button type="button" class="button primary" disabled>Save</button></div><label class="check-row"><input type="checkbox" name="cloud" disabled> Share with cloud models such as Claude: my personal information and everything Vi reads</label><p role="status"></p><p>Unticked, cloud models also lose the earlier exchanges where Vi used any of it.</p>';
 const text = card.querySelector("textarea"),
  cloud = card.querySelector("input"),
  save = card.querySelector("button"),
  status = card.querySelector("[role=status]");
 const busy = on => [text, cloud, save].forEach(n => (n.disabled = on));
 const show = saved => {
  cloud.checked = saved.personal_info.cloud;
  foldValue(card, cloud.checked ? "Shared with cloud" : "Not shared with cloud");
  status.textContent = cloud.checked
   ? "Cloud models receive your personal information and everything Vi reads."
   : "Cloud models receive nothing about you or your work, except projects you chose to share.";
  busy(false);
 };
 const send = async (body, done) => {
  const before = cloud.checked;
  busy(true);
  try {
   show(await api("/api/settings", { method: "POST", body: JSON.stringify(body) }));
   toast(done);
  } catch (e) {
   cloud.checked = before;
   busy(false);
   toast(e.message);
  }
 };
 save.onclick = () => send({ personal_info: { text: text.value } }, "Personal information saved.");
 cloud.onchange = () => send({ personal_info: { cloud: cloud.checked } }, "Cloud sharing saved.");
 api("/api/settings")
  .then(saved => {
   text.value = saved.personal_info.text;
   show(saved);
  })
  .catch(e => toast(e.message));
 text.closest("label").after(filesBlock("personal"));
 return card;
}
function greetingsCard(entry = false) {
 const field = entry ? "entry_greetings" : "greetings",
  id = entry ? "entry-greeting-list" : "greeting-list";
 const title = entry ? "Unlock screen messages" : "Greeting messages",
  place = entry ? "unlock screen" : "Dashboard";
 const card = document.createElement("details");
 card.className = "card message-settings " + (entry ? "entry-greeting-settings" : "greeting-settings");
 card.innerHTML =
  "<summary>" +
  title +
  "</summary><p>One message per line, up to 100 messages of 80 characters. The " +
  place +
  ' shows one of them and picks another each time Vi Studio restarts.</p><label for="' +
  id +
  '">Messages</label><textarea id="' +
  id +
  '" rows="' +
  (entry ? 5 : 12) +
  '" disabled></textarea><div class="inline-actions"><button type="button" class="button primary" name="save" disabled>Save messages</button><button type="button" class="button secondary" name="defaults" disabled>Restore defaults</button></div>' +
  (entry
   ? ""
   : '<label for="greeting-size">Text size <output for="greeting-size">100%</output></label><input id="greeting-size" type="range" min="50" max="250" step="5" disabled><p class="greeting-preview" aria-hidden="true"></p>');
 const list = card.querySelector("textarea"),
  [save, defaults] = card.querySelectorAll("button");
 const size = card.querySelector("input[type=range]"),
  percent = card.querySelector("output");
 let savedSize = 100;
 const resize = value => {
  size.value = value;
  percent.textContent = value + "%";
  sizeGreeting(value);
 };
 const busy = on => [list, save, defaults].forEach(n => (n.disabled = on));
 const show = saved => {
  list.value = saved[field].join("\n");
  busy(false);
  foldValue(card, counted(saved[field].length, "message"));
  if (entry) return;
  state.greeting = saved.greeting;
  savedSize = saved.greeting_size;
  resize(savedSize);
  size.disabled = false;
  card.querySelector(".greeting-preview").textContent = saved.greeting;
 };
 if (size) size.oninput = () => resize(Number(size.value));
 if (size)
  size.onchange = async () => {
   try {
    savedSize = (await api("/api/settings", { method: "POST", body: JSON.stringify({ greeting_size: Number(size.value) }) }))
     .greeting_size;
   } catch (e) {
    resize(savedSize);
    toast(e.message);
   }
  };
 const send = async greetings => {
  busy(true);
  try {
   show(await api("/api/settings", { method: "POST", body: JSON.stringify({ [field]: greetings }) }));
   toast(title + " saved.");
  } catch (e) {
   busy(false);
   toast(e.message);
  }
 };
 save.onclick = () => send(list.value.split("\n").filter(line => line.trim()));
 defaults.onclick = async () => {
  if (await confirmAction("Restore the default messages?", "Your own list of messages is replaced.")) send([]);
 };
 api("/api/settings")
  .then(show)
  .catch(e => toast(e.message));
 return card;
}
function sessionStartCard() {
 const card = document.createElement("section");
 card.className = "card session-start";
 card.innerHTML =
  '<h2>When Vi Studio opens</h2><label class="check-row"><input type="checkbox" name="briefing" disabled> Read the Daily Briefing aloud</label><p>The briefing uses the sources chosen in its Dashboard widget.</p>';
 const boxes = [...card.querySelectorAll("input")];
 const show = saved => {
  boxes.forEach(b => {
   b.checked = saved[b.name];
   b.disabled = false;
  });
  foldValue(card, saved.briefing ? "Reads the briefing" : "Briefing off");
 };
 for (const box of boxes)
  box.onchange = async () => {
   const wanted = box.checked;
   box.disabled = true;
   try {
    show(
     (await api("/api/settings", { method: "POST", body: JSON.stringify({ session_start: { [box.name]: wanted } }) }))
      .session_start,
    );
   } catch (e) {
    if (box.disabled) {
     box.checked = !wanted;
     box.disabled = false;
    }
    toast(e.message);
   }
  };
 api("/api/settings")
  .then(s => show(s.session_start))
  .catch(e => toast(e.message));
 return card;
}
function remindersCard() {
 const card = document.createElement("section");
 card.className = "card reminders-card";
 card.innerHTML =
  '<h2>Reminders</h2><label class="check-row"><input type="checkbox" name="enabled" disabled> Desktop reminders</label><label class="check-row"><input type="checkbox" name="speak" disabled> Speak reminders</label><p>Planner events, due tasks and LouLou vet visits, while the Vi Studio server runs. With Full shutdown, closing the window stops it: choose Keep services running to stay reminded.</p><p class="reminders-missing" role="status" hidden>Desktop notifications are unavailable: notify-send was not found.</p>';
 const boxes = [...card.querySelectorAll("input")];
 const show = saved => {
  boxes.forEach(b => {
   b.checked = saved[b.name];
   b.disabled = false;
  });
  foldValue(card, saved.enabled ? "On" : "Off");
 };
 for (const box of boxes)
  box.onchange = async () => {
   const wanted = box.checked;
   box.disabled = true;
   try {
    show(
     (await api("/api/settings", { method: "POST", body: JSON.stringify({ desktop_reminders: { [box.name]: wanted } }) }))
      .desktop_reminders,
    );
   } catch (e) {
    box.checked = !wanted;
    box.disabled = false;
    toast(e.message);
   }
  };
 api("/api/settings")
  .then(s => {
   show(s.desktop_reminders);
   card.querySelector(".reminders-missing").hidden = s.reminders_available;
  })
  .catch(e => toast(e.message));
 return card;
}
function backupCard() {
 const card = document.createElement("section");
 card.className = "card backup-card";
 card.innerHTML =
  '<h2>Daily backup</h2><p role="status">Checking…</p><p>One copy a day of the database and the encrypted vault, in ~/.local/share/vi-studio/backups/daily. The last seven are kept, on the same disk as the originals.</p>';
 const line = card.querySelector("[role=status]");
 api("/api/settings")
  .then(s => {
   line.textContent = s.last_backup ? "Last backup: " + s.last_backup : "No daily backup yet.";
   foldValue(card, s.last_backup ? "Last backup: " + String(s.last_backup).slice(0, 10) : "No backup yet");
  })
  .catch(e => {
   line.textContent = e.message;
  });
 return card;
}
// The spreadsheet and folder of Quest Log; the IGDB keys for covers go to the credential store.
function gamesCard() {
 const card = document.createElement("section");
 card.className = "card games-card";
 card.innerHTML =
  '<h2>Games</h2><p>The spreadsheet of your collection and the folder holding its covers. Both stay where they are.</p><p>The covers folder is your Mes Jeux app folder, the one holding “jaquettes” and “categories.json”, not the folder where games are installed.</p><form novalidate><label class="field">Excel file<input class="text-input" name="file" autocomplete="off" placeholder="/path/to/GAMES.xlsx"></label><label class="field">Covers folder<input class="text-input" name="folder" autocomplete="off" placeholder="/path/to/mes-jeux"></label><label class="field">IGDB client ID<input class="text-input" name="ident" autocomplete="off" placeholder="Optional"></label><label class="field">IGDB client secret<input class="text-input" name="secret" type="password" autocomplete="off" placeholder="Optional"></label><p>With IGDB keys, more covers are found. They are saved in your credential store.</p><button class="button primary">Save games settings</button> <button class="button secondary" type="button">Remove IGDB keys</button><p role="status"></p></form>';
 const form = card.querySelector("form"),
  [save, remove] = form.querySelectorAll("button"),
  status = form.querySelector("[role=status]"),
  fields = form.elements;
 const chosen = file => foldValue(card, file ? "Spreadsheet chosen" : "Not set up");
 api("/api/settings")
  .then(s => {
   chosen(s.games_file);
   fields.file.value ||= s.games_file || "";
   fields.folder.value ||= s.games_folder || "";
  })
  .catch(e => {
   status.textContent = e.message;
  });
 form.onsubmit = async e => {
  e.preventDefault();
  const [file, folder, ident, secret] = ["file", "folder", "ident", "secret"].map(name => fields[name].value.trim());
  if (!ident !== !secret) {
   status.textContent = "Enter both the IGDB client ID and the client secret.";
   return;
  }
  save.disabled = true;
  status.textContent = "Saving…";
  try {
   const { games } = await api("/api/games", { method: "POST", body: JSON.stringify({ op: "paths", file, folder }) });
   if (ident) {
    await api("/api/credentials/igdb", { method: "POST", body: JSON.stringify({ secret: ident + ":" + secret }) });
    fields.ident.value = fields.secret.value = "";
   }
   chosen(file);
   status.textContent = "Saved. " + games.length + (games.length === 1 ? " game" : " games") + " found.";
  } catch (x) {
   status.textContent = x.message;
  } finally {
   save.disabled = false;
  }
 };
 remove.onclick = async () => {
  if (!(await confirmAction("Remove IGDB keys?", "Remove them from the selected credential store?"))) return;
  try {
   await api("/api/credentials/igdb", { method: "DELETE" });
   status.textContent = "IGDB keys removed.";
  } catch (e) {
   status.textContent = e.message;
  }
 };
 return card;
}
// The Culture Corn keys: the page only learns whether each one is saved, never its value.
function cultureCard() {
 const card = document.createElement("section");
 card.className = "card culture-card";
 card.innerHTML =
  '<h2>Culture Corn</h2><p>Films are looked up on OMDb, which needs a free key from omdbapi.com. American comics can also be looked up on Comic Vine with a free key. Series, books, manga and music need no key.</p><form novalidate><label class="field">OMDb key<input class="text-input" name="omdb" type="password" autocomplete="off" placeholder="Optional"></label><label class="field">Comic Vine key<input class="text-input" name="comicvine" type="password" autocomplete="off" placeholder="Optional"></label><button class="button primary">Save keys</button> <button class="button secondary" type="button">Remove keys</button> <a class="button secondary" href="/api/culture/export.csv" download>Export to CSV</a><p role="status">Checking…</p></form>';
 const form = card.querySelector("form"),
  [save, remove] = form.querySelectorAll("button"),
  status = form.querySelector("[role=status]"),
  fields = form.elements;
 const saved = keys =>
  (keys.omdb ? "OMDb key saved." : "No OMDb key.") + " " + (keys.comicvine ? "Comic Vine key saved." : "No Comic Vine key.");
 const count = keys => {
  const n = [keys.omdb, keys.comicvine].filter(Boolean).length;
  foldValue(card, n ? counted(n, "key") + " saved" : "No keys");
 };
 const recount = () =>
  api("/api/culture")
   .then(s => count(s.keys))
   .catch(() => foldValue(card, ""));
 api("/api/culture")
  .then(s => {
   status.textContent = saved(s.keys);
   count(s.keys);
  })
  .catch(e => {
   status.textContent = e.message;
  });
 form.onsubmit = async e => {
  e.preventDefault();
  const sent = [
   ["omdb", "/api/credentials/omdb"],
   ["comicvine", "/api/credentials/comicvine"],
  ].filter(([name]) => fields[name].value.trim());
  if (!sent.length) {
   status.textContent = "Enter a key first.";
   return;
  }
  save.disabled = true;
  status.textContent = "Saving…";
  try {
   for (const [name, path] of sent) {
    await api(path, { method: "POST", body: JSON.stringify({ secret: fields[name].value.trim() }) });
    fields[name].value = "";
   }
   status.textContent = "Saved.";
  } catch (x) {
   status.textContent = x.message;
  } finally {
   save.disabled = false;
   recount();
  }
 };
 remove.onclick = async () => {
  if (!(await confirmAction("Remove keys?", "Remove the OMDb and Comic Vine keys from the selected credential store?"))) return;
  remove.disabled = true;
  status.textContent = "Removing…";
  try {
   for (const path of ["/api/credentials/omdb", "/api/credentials/comicvine"]) await api(path, { method: "DELETE" });
   status.textContent = "Keys removed.";
  } catch (x) {
   status.textContent = x.message;
  } finally {
   remove.disabled = false;
   recount();
  }
 };
 return card;
}
const APPEARANCE = [
 ["motion", "Reduce animations", "Stops movement, Vi's orbits included."],
 ["solid", "Solid panels", "Panels without transparency."],
 ["pictures", "Show Game Master pictures", "Shows your pictures in Game Master."],
];
function appearanceCard() {
 const card = document.createElement("section");
 card.className = "card appearance-card";
 card.innerHTML =
  "<h2>Appearance</h2>" +
  APPEARANCE.map(
   ([key, label, help]) =>
    '<label class="check-row"><input type="checkbox" role="switch" name="' +
    key +
    '" aria-labelledby="look-' +
    key +
    '" aria-describedby="look-' +
    key +
    '-help"> <span id="look-' +
    key +
    '">' +
    label +
    '</span></label><small id="look-' +
    key +
    '-help">' +
    help +
    "</small>",
  ).join("") +
  '<p class="appearance-system" hidden>Your system already reduces animations.</p>';
 for (const box of card.querySelectorAll("input")) box.onchange = () => window.viAppearance.set({ [box.name]: box.checked });
 // The same function every time, so it is only registered once.
 document.addEventListener("vi:appearance", showAppearance);
 return card;
}
function showAppearance() {
 const card = $(".appearance-card");
 if (!card) return;
 const look = window.viAppearance.get();
 for (const box of card.querySelectorAll("input")) box.checked = look[box.name];
 card.querySelector(".appearance-system").hidden = !matchMedia("(prefers-reduced-motion: reduce)").matches;
 const changes = [look.motion, look.solid, !look.pictures].filter(Boolean).length;
 foldValue(card, changes ? counted(changes, "change") : "Default look");
}

// Vi Ear: the Commands card, the light, and the actions spoken commands ask of this page.
async function saveQuietClose(id, quiet) {
 const chosen = new Set((await api("/api/settings")).quiet_close || []);
 if (quiet) chosen.add(id);
 else chosen.delete(id);
 await api("/api/settings", { method: "POST", body: JSON.stringify({ quiet_close: [...chosen] }) });
}
function quietCloseCard() {
 const card = document.createElement("section");
 card.className = "card quiet-close";
 card.innerHTML =
  '<span class="eyebrow">ASSISTANT</span><h2>Close without confirmation</h2>' +
  "<p>Checked applications close as soon as you ask, by voice or by text. Every other one still asks first. Only applications Vi Bridge marks full control are listed.</p>" +
  '<p>By voice: "stop asking before closing Spotify" · "ne me demande plus pour fermer Spotify". To restore: "ask before closing Spotify" · "demande confirmation pour fermer Spotify".</p>' +
  '<div class="quiet-close-list"></div><button type="button" class="button secondary" data-load>Reload applications</button><p role="status"></p>';
 const list = card.querySelector(".quiet-close-list"),
  note = card.querySelector('[role="status"]');
 const count = () => {
  const n = list.querySelectorAll("input:checked").length;
  foldValue(card, n ? counted(n, "application") : "Always asks");
 };
 async function load() {
  try {
   const [settings, tools] = await Promise.all([api("/api/settings"), api("/api/tools")]);
   const apps = tools.applications.filter(a => a.permission === "full_control");
   list.replaceChildren(
    ...apps.map(a => {
     const label = document.createElement("label"),
      box = document.createElement("input"),
      name = a.name || a.id;
     box.type = "checkbox";
     box.checked = (settings.quiet_close || []).includes(a.id);
     let queue = Promise.resolve();
     box.onchange = () => {
      const quiet = box.checked;
      queue = (window.viQuietQueue || queue).then(async () => {
       try {
        await saveQuietClose(a.id, quiet);
        count();
        note.textContent = quiet ? name + " closes without confirmation." : "Vi asks before closing " + name + ".";
       } catch (e) {
        box.checked = !quiet;
        note.textContent = e.message;
       }
      });
      window.viQuietQueue = queue;
     };
     label.append(box, document.createTextNode(" " + name));
     return label;
    }),
   );
   note.textContent = apps.length ? "" : "No application found. Unlock the vault, start Vi Bridge, then reload.";
   if (apps.length) count();
  } catch (e) {
   note.textContent = e.message;
  }
 }
 card.querySelector("[data-load]").onclick = load;
 load();
 return card;
}
function voiceCommandsCard() {
 const card = document.createElement("section");
 card.className = "card ear-settings";
 card.innerHTML =
  "<h2>Commands</h2><p>Type a shortcut, or say a wake word then a command. Every voice command works in English and in French.</p>" +
  '<details><summary>Typed shortcuts</summary><dl class="core-commands"></dl></details><div class="ear-builtin"></div>' +
  '<h3>My commands</h3><ul class="ear-custom" aria-label="My commands"></ul>' +
  '<div class="ear-row"><label class="field">When I say<input class="text-input" name="phrase" type="text" maxlength="60" autocomplete="off"></label>' +
  '<label class="field">Vi does<select name="target"></select></label><button type="button" class="button secondary" data-add>Add command</button></div>' +
  '<h3>Try a phrase</h3><div class="ear-row"><label class="field">Try a phrase<input class="text-input" name="try" type="text" maxlength="200" autocomplete="off"></label>' +
  '<button type="button" class="button secondary" data-try>Test phrase</button></div><p class="ear-try" role="status"></p><p class="ear-note" role="status"></p>';
 const listen = document.createElement("section");
 listen.className = "card listening-settings";
 listen.innerHTML =
  '<h2>Listening</h2><p>Click the Vi logo at the top left of the Vi widget to start or stop listening. The listening shortcut makes Vi listen for a command at once, without the wake word; press it again while Vi listens to stop.</p><label class="check-row"><input type="checkbox" role="switch" name="listening" data-ear-switch> Listening</label>' +
  '<label class="field">Listening shortcut<input class="text-input" name="hotkey" type="text" readonly placeholder="Off"></label>' +
  "<p>Select the field, then press the keys. Backspace turns the shortcut off. It works while Vi Studio has the keyboard.</p>" +
  '<ul class="vi-badge-legend" aria-label="Dot on the Vi icon"></ul><label class="field">Wake words<input class="text-input" name="wake" type="text" autocomplete="off"></label>' +
  '<label class="field">Stop words<input class="text-input" name="stop" type="text" autocomplete="off"></label>' +
  '<label class="field">Seconds to answer "Anything else?"<input class="text-input" name="follow_up" type="number" min="1" max="10" step="1"></label>' +
  '<p>Separate words with commas. "stop" and "arrête" always end a voice chat.</p>' +
  '<button type="button" class="button secondary" data-save>Save voice settings</button><p class="listening-note" role="status"></p><p class="ear-heard"></p>';
 const field = name => card.querySelector('[name="' + name + '"]') || listen.querySelector('[name="' + name + '"]'),
  note = card.querySelector(".ear-note"),
  custom = card.querySelector(".ear-custom");
 const listenNote = listen.querySelector(".listening-note");
 const buttons = [...card.querySelectorAll("button"), ...listen.querySelectorAll("button")];
 let voice = null,
  targets = [];
 const element = (tag, text) => {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
 };
 listen.querySelector(".vi-badge-legend").append(
  ...[
   ["listening", "Listening for commands: dot at the top right"],
   ["standby", "Waiting for the wake word: dot at the bottom left"],
   ["off", "Off: no dot"],
  ].map(([state, text]) => {
   const item = element("li", "");
   item.dataset.ear = state;
   item.append(viBadge(), element("span", text));
   return item;
  }),
 );
 const listening = field("listening");
 listening.checked = window.viEarState() !== "off";
 const heard = () => foldValue(listen, listening.checked ? "On" : "Off");
 listening.onchange = async () => {
  listening.disabled = true;
  await window.viEarToggle();
  listening.disabled = false;
  heard();
 };
 function show() {
  const own = Object.keys(voice.shortcuts).length;
  foldValue(card, own ? own + " of your own" : "Built-in only");
  heard();
  field("wake").value = voice.wake.join(", ");
  field("stop").value = voice.stop.join(", ");
  field("follow_up").value = voice.follow_up;
  field("hotkey").value = voice.hotkey;
  custom.replaceChildren(
   ...Object.entries(voice.shortcuts).map(([phrase, command]) => {
    const item = element("li", ""),
     text = element("span", phrase + " → " + (targets.find(t => t.value.toLowerCase() === command)?.label || command));
    const remove = element("button", "Remove");
    remove.type = "button";
    remove.className = "button secondary";
    remove.setAttribute("aria-label", "Remove " + phrase);
    remove.onclick = () => {
     const shortcuts = { ...voice.shortcuts };
     delete shortcuts[phrase];
     store({ ...voice, shortcuts }, "Command removed.");
    };
    item.append(text, remove);
    return item;
   }),
  );
 }
 async function store(next, done, out = note) {
  buttons.forEach(b => (b.disabled = true));
  try {
   const saved = await api("/api/settings", { method: "POST", body: JSON.stringify({ vi_voice: next }) });
   voice = saved.vi_voice;
   show();
   window.viEarHotkey(voice.hotkey);
   const ear = await api("/api/ear");
   out.textContent = ear.unknown_words.length ? "Saved. Vosk does not know: " + ear.unknown_words.join(", ") + "." : done;
   return true;
  } catch (e) {
   out.textContent = e.message;
   return false;
  } finally {
   buttons.forEach(b => (b.disabled = false));
  }
 }
 const list = name =>
  field(name)
   .value.split(",")
   .map(x => x.trim())
   .filter(Boolean);
 listen.querySelector("[data-save]").onclick = () =>
  store(
   {
    ...voice,
    wake: list("wake"),
    stop: list("stop"),
    follow_up: Number(field("follow_up").value),
    hotkey: field("hotkey").value,
   },
   "Voice settings saved.",
   listenNote,
  );
 field("hotkey").onkeydown = e => {
  if (e.key === "Tab" || e.key === "Escape") return;
  e.preventDefault();
  if (e.key === "Backspace" || e.key === "Delete") {
   e.target.value = "";
   return;
  }
  const combo = viCombo(e);
  if (combo) e.target.value = combo;
 };
 card.querySelector("[data-add]").onclick = async () => {
  const phrase = field("phrase").value.trim(),
   command = field("target").value;
  if (!phrase || !command) {
   note.textContent = "Enter a phrase and choose what Vi does.";
   return;
  }
  if (await store({ ...voice, shortcuts: { ...voice.shortcuts, [phrase]: command } }, "Command added."))
   field("phrase").value = "";
 };
 card.querySelector("[data-try]").onclick = async () => {
  const out = card.querySelector(".ear-try");
  try {
   out.textContent =
    "Vi would do: " +
    (await api("/api/voice/commands", { method: "POST", body: JSON.stringify({ text: field("try").value }) })).label;
  } catch (e) {
   out.textContent = e.message;
  }
 };
 buttons.forEach(b => (b.disabled = true));
 Promise.all([api("/api/settings"), api("/api/voice/commands"), api("/api/ear")])
  .then(([settings, catalog, ear]) => {
   voice = settings.vi_voice;
   targets = catalog.targets;
   const groups = new Map();
   for (const row of catalog.commands) {
    if (!groups.has(row.group)) groups.set(row.group, []);
    groups.get(row.group).push(row);
   }
   card.querySelector(".ear-builtin").replaceChildren(
    ...[...groups].map(([name, rows]) => {
     const box = element("details", ""),
      items = element("ul", "");
     box.append(element("summary", name), items);
     for (const row of rows) {
      const item = element("li", ""),
       text = element("div", "");
      text.append(
       element("strong", row.label),
       element("small", "EN: " + row.en.join(" · ")),
       element("small", "FR: " + row.fr.join(" · ")),
      );
      item.append(text);
      items.append(item);
     }
     return box;
    }),
   );
   const names = element(
    "p",
    'Writer folders, projects and documents, Assistant projects, campaigns and applications: say "open" or "ouvre" then the name.',
   );
   card.querySelector(".ear-builtin").append(names);
   const options = new Map();
   for (const t of targets) {
    if (!options.has(t.group)) {
     const group = document.createElement("optgroup");
     group.label = t.group;
     options.set(t.group, group);
    }
    options.get(t.group).append(new Option(t.label, t.value));
   }
   field("target").replaceChildren(new Option("Choose an action", ""), ...options.values());
   if (ear.message) listen.querySelector(".ear-heard").textContent = "Last: " + ear.message;
   show();
   buttons.forEach(b => (b.disabled = false));
  })
  .catch(e => {
   note.textContent = listenNote.textContent = e.message;
  });
 return [card, listen];
}
function writerKeysCard() {
 const card = document.createElement("section");
 card.className = "card writer-keys";
 card.innerHTML =
  '<h2>Writer</h2><label class="field">Focus shortcut<input class="text-input" name="focusKey" type="text" readonly placeholder="Off"></label><p>Select the field, then press a key from F1 to F12, or a key with Ctrl, Alt or Meta. Backspace turns the shortcut off. In an open Writer document, it enters and leaves Focus.</p>';
 const field = card.querySelector("input");
 field.value = focusKey();
 field.onkeydown = e => {
  if (e.key === "Tab" || e.key === "Escape") return;
  e.preventDefault();
  const off = e.key === "Backspace" || e.key === "Delete",
   next = off ? "" : keyPress(e);
  if (!off && !next) return;
  field.value = next;
  localStorage.setItem("vi.writer.focusKey", next);
 };
 return card;
}
