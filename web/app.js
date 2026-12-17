const icons={dashboard:"⌂",assistant:"◈",writer:"✎",game:"◇",library:"▤",settings:"⚙"};
const state={route:"dashboard",models:[],model:"",chat:null,chats:[],watcherTimer:null,toastTimer:null,search:"",voicePrefs:{auto_play:false,speed:1,voices:{}},voices:[],audio:null,recorder:null,micStream:null,audioContext:null,voiceMode:"idle",voiceChunks:[],voiceFrame:0,voiceStarted:0,voiceUrl:null,heldPointer:null,holdStarted:0,voiceSession:0,sending:false,modelToolPermissions:{}};
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
function escapeHtml(value){return String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
async function api(path,options={}){const response=await fetch(path,{cache:"no-store",...options,headers:{...(options.body?{"Content-Type":"application/json"}:{}),...(options.headers||{})}});let data={};try{data=await response.json()}catch{}if(!response.ok){const error=new Error(data?.error?.message||`Request failed (${response.status}).`);error.status=response.status;error.code=data?.error?.code;throw error}return data}
function toast(message){const node=$("#toast");node.textContent=message;node.classList.add("show");clearTimeout(state.toastTimer);state.toastTimer=setTimeout(()=>node.classList.remove("show"),3600)}
function confirmAction(title,message){
  const dialog=$("#confirm-dialog");
  if(!dialog?.showModal)return Promise.resolve(window.confirm(title+"\n"+message));
  if(dialog.open)return Promise.resolve(false);
  $("#confirm-title").textContent=title;
  $("#confirm-message").textContent=message;
  return new Promise(resolve=>{
    dialog.returnValue="";
    $("#confirm-accept").onclick=()=>dialog.close("yes");
    $("#confirm-cancel").onclick=()=>dialog.close("");
    dialog.addEventListener("close",()=>resolve(dialog.returnValue==="yes"),{once:true});
    dialog.showModal();
  });
}
async function loadSettings(){try{const s=await api("/api/settings");state.model=s.selected_model||"";state.modelToolPermissions=s.model_tool_permissions||{};state.voicePrefs={auto_play:s.voice_preferences?.auto_play===true,speed:Number(s.voice_preferences?.speed||1),voices:s.voice_preferences?.voices||{}};$("#watcher-state").textContent=s.watcher_enabled?"Enabled":"Paused";$("#status-watcher").textContent=`Watcher · ${s.watcher_enabled?"Enabled":"Paused"}`;$("#watcher-dot").className="status-dot";if(s.watcher_enabled)startWatcherPolling();else stopWatcherPolling()}catch(e){toast(e.message)}}
async function health(){try{const h=await api("/api/health");$("#status-overall").innerHTML=`<i class="status-dot ${h.openwebui.status==="online"?"online":"offline"}"></i> Open WebUI · ${h.openwebui.status==="online"?"Online":"Unavailable"}`}catch{$("#status-overall").innerHTML='<i class="status-dot offline"></i> Local services unavailable'}}
async function refreshModels(show=true){try{const result=await api("/api/models");state.models=result.models||[];if(state.model&&!state.models.some(m=>m.id===state.model)){state.models.unshift({id:state.model,name:`${state.model} (currently selected)`})}updateModelSelects();if(show)toast(`Model list refreshed · ${result.models.length} model${result.models.length===1?"":"s"} available.`);return result.models}catch(e){if(show)toast(e.message);throw e}}
function updateModelSelects(){const select=$("#assistant-model");if(select){const old=state.model;select.innerHTML=state.models.length?state.models.map(m=>`<option value="${escapeHtml(m.id)}">${escapeHtml(m.name)}</option>`).join(""):'<option value="">No models available</option>';select.value=old;select.disabled=!state.models.length}$("#status-model").textContent=`Assistant · ${state.models.find(m=>m.id===state.model)?.name||state.model||"No model selected"}`}
async function persistModel(){const select=$("#assistant-model");state.model=select.value;await api("/api/settings",{method:"POST",body:JSON.stringify({selected_model:state.model})});$("#status-model").textContent=`Assistant · ${state.models.find(m=>m.id===state.model)?.name||state.model||"No model selected"}`}
function pageHead(kicker,title,description,action=""){return `<div class="page-heading"><div><span class="eyebrow">${kicker}</span><h1>${title}</h1><p>${description}</p></div>${action}</div>`}
function dashboard(){return `${pageHead("PERSONAL WORKSPACE","A quieter space to think.","Your local creative studio, ready when you are.")}<section class="card hero"><div class="hero-copy"><span class="eyebrow">VI STUDIO · PREVIEW</span><h1>Make room for the next idea.</h1><p>Bring your local models and creative work into one calm, focused workspace.</p><button class="button primary" data-route="assistant">Open Assistant</button></div><div class="orb" data-orb data-state="idle" role="img" aria-label="Abstract cyan and violet holographic orb"></div></section><div class="grid quick-grid"><article class="card quick-card" data-route="assistant"><span class="card-kicker">CONVERSATION</span><h2>Assistant</h2><p>Continue a thought or start a new conversation.</p></article><article class="card quick-card" data-route="settings"><span class="card-kicker">CONNECTIONS</span><h2>Local services</h2><p>Open WebUI and Watcher connection settings.</p></article><article class="card quick-card" data-route="writer"><span class="card-kicker">IN DEVELOPMENT</span><h2>Writer</h2><p>A focused space for long-form work.</p></article><article class="card quick-card" data-route="game-master"><span class="card-kicker">IN DEVELOPMENT</span><h2>Game Master</h2><p>Campaigns and character tools are planned.</p></article></div>`}
function assistant(){return `${pageHead("LOCAL MODEL WORKSPACE","Assistant","Your conversations stay in the local Vi Studio database.",'<button class="button secondary" id="history-toggle" type="button">History</button>')}<div class="assistant-layout" id="assistant-layout"><section class="card chat-panel"><div class="chat-head"><div class="vi-title"><span class="eyebrow">ACTIVE CONVERSATION</span><div id="chat-title" class="muted">${escapeHtml(state.chat?.title||"New chat")}</div></div><div class="select-wrap"><label class="vi-label" for="assistant-model">Model</label><select id="assistant-model" aria-label="Select a model"></select><button id="model-refresh" class="button secondary" type="button" title="Refresh model list" aria-label="Refresh model list">${iconSvg("refresh")}</button></div><div class="vi-chat-actions"><button class="button secondary" id="new-chat" type="button">+ New</button></div></div><div id="chat-messages" class="chat-messages" aria-live="polite"></div><div id="vi-access" hidden role="status"><span></span><button type="button" class="button secondary">Unlock vault</button></div><div id="vi-followup" hidden><span>Follow-up · Include the last search and Vi’s question</span><button type="button">New topic</button></div><div id="talk-banner" hidden><span>Voice chat · Stop recording to review each turn</span><button type="button" id="talk-exit">End voice chat</button></div><form id="composer" class="composer"><label class="sr-only" for="message-input">Message</label><div class="composer-start"><input type="file" id="vi-file" hidden multiple accept=".txt,.md,.csv,.log,.json,.srt"><button class="button" id="vi-attach" type="button" title="Add text files · TXT, MD, CSV, LOG, JSON, SRT" aria-label="Attach text files">${line27("clip")}</button><button type="button" class="button secondary" id="vi-emoji" title="Emoji" aria-label="Emoji" aria-controls="emoji-picker" aria-expanded="false"><svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><circle cx="12" cy="12" r="9.5"/><path d="M8 14q4 5 8 0M9 9v.5M15 9v.5"/></svg></button> </div><textarea rows="1" id="message-input" maxlength="100000" placeholder="Write a message…" required></textarea><div class="composer-actions"><button type="button" class="button secondary" id="vi-web" aria-label="Web search" aria-pressed="false" title="Search the web for the next message"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><circle cx="12" cy="12" r="10"/><ellipse cx="12" cy="12" rx="4" ry="10"/><path d="M2 12h20"/></svg><span>Web</span></button><button type="button" class="button secondary" id="vi-engine-menu" aria-label="Choose search engine" title="Choose search engine">${iconSvg("down")}</button><button class="button secondary" id="voice-record" type="button" aria-label="Record a voice message" title="Hold to record or click for hands-free recording">${line27("mic")}</button><button id="vi-talk" type="button" class="button" title="Voice chat · review each turn" aria-label="Voice chat" aria-pressed="false">${line27("talk")}</button><button class="button primary" id="send-button" aria-label="Send" title="Send · Enter" type="submit">Send</button></div></form><div id="emoji-picker" popover="auto" role="dialog" aria-label="Choose an emoji"><nav aria-label="Emoji categories"></nav><div class="emoji-grid"></div></div><section id="voice-panel" class="voice-panel" hidden aria-live="polite"><div class="voice-meter"><canvas id="voice-waveform" width="600" height="72" aria-label="Live audio waveform"></canvas><span id="voice-duration">00:00</span><span id="voice-state">Ready</span></div><audio id="voice-preview" controls hidden></audio><div class="inline-actions"><button class="button secondary" id="voice-stop" type="button">Stop recording</button><button class="button secondary" id="voice-cancel" type="button">Cancel</button><button class="button secondary" id="voice-transcribe" type="button" hidden>Transcribe</button><button class="button primary" id="voice-send" type="button" hidden>Transcribe & Send</button></div><label class="field" id="voice-transcript-wrap" hidden><span>Transcription · edit before sending</span><textarea id="voice-transcript" rows="3"></textarea></label></section></section><aside class="card history" id="vi-history-panel"><div class="history-head"><h2><button type="button" id="vi-fold" title="Collapse chat history" aria-label="Collapse chat history">History</button></h2></div><label class="sr-only" for="history-search">Search conversations</label><div class="finder27">${line27("search")}<input id="history-search" class="text-input history-search" type="search" placeholder="Search conversations…" value="${escapeHtml(state.search)}"></div><div id="row-options" popover="auto"><button data-pin>Pin conversation</button><button data-remove>Delete…</button></div><div id="history-list" class="history-list"></div></aside></div>`}
function settings(){return `${pageHead("PREFERENCES","Settings","Configure local connections and privacy controls.")}<div class="callout" id="vault-notice" hidden><strong>Vault locked</strong> · Your saved keys cannot be checked yet. <button class="button secondary" type="button">Go to unlock</button></div><section class="settings-group" aria-labelledby="sg-connections"><div class="settings-group-head"><h2 id="sg-connections">Connections</h2><p>Services Vi Studio uses on this computer.</p></div><div class="grid settings-grid"><section class="card"><span class="eyebrow">OPEN WEBUI</span><h2>Model connection</h2><p>Connect to Open WebUI running locally at 127.0.0.1:3000.</p><div class="field"><label for="owui-key">API key</label><input id="owui-key" class="text-input" type="password" autocomplete="new-password" placeholder="${credentialLabel("openwebui")}" aria-describedby="owui-note"></div><div id="owui-note" class="callout">Choose where credentials are stored below. Keys are never saved in browser storage or chat history.</div><div class="field"><label for="credential-storage">Credential storage</label><select id="credential-storage" class="text-input"><option value="encrypted_vault">Encrypted local vault (recommended)</option><option value="system_keyring">System keyring (KDE Wallet / Secret Service)</option></select><small class="muted">The selected storage is used exclusively. Vi Studio will not copy credentials between storage options.</small></div><section class="vault-box" aria-labelledby="vault-heading"><span class="eyebrow">ENCRYPTED LOCAL VAULT</span><h3 id="vault-heading">Credential vault</h3><p class="muted">The master password is never saved. Use at least 12 characters. Unlock once after each Vi Studio server restart; it stays unlocked for that server session.</p><div class="field"><label for="vault-password">Vault master password</label><input id="vault-password" class="text-input" type="password" autocomplete="new-password" minlength="12"></div><div id="vault-confirm-wrap" class="field"><label for="vault-password-confirm">Confirm master password</label><input id="vault-password-confirm" class="text-input" type="password" autocomplete="new-password" minlength="12"></div><div class="inline-actions"><button id="vault-create" class="button secondary" type="button">Create encrypted vault</button><button id="vault-unlock" class="button secondary" type="button">Unlock vault</button><button id="vault-lock" class="button secondary" type="button">Lock vault</button></div><label class="check-row"><input id="vault-remember" type="checkbox"> Unlock automatically at startup</label><small>Uses your system keyring. Vi Studio asks for the vault password again if the keyring is unavailable.</small><div id="vault-status" class="callout" role="status" aria-live="polite" style="margin-top:12px"></div></section><div class="inline-actions"><button id="save-owui" class="button primary" type="button">Save API key</button><button id="clear-owui" class="button secondary" type="button">Remove saved key</button><button id="settings-refresh-models" class="button secondary" type="button">Refresh models</button></div><div id="model-summary" class="muted" style="margin-top:14px"></div></section>${serviceUI.card}<section class="card"><span class="eyebrow">READ-ONLY TELEMETRY</span><h2>Vi Watcher</h2><p>Read local system metrics through Vi Bridge. No screen capture, app control or external transmission.</p><label class="check-row"><input id="watcher-enabled" type="checkbox"> Enable Watcher polling</label><div class="field"><label for="bridge-key">Vi Bridge API key</label><input id="bridge-key" class="text-input" type="password" autocomplete="new-password" placeholder="${credentialLabel("bridge")}"></div><div class="inline-actions"><button id="save-bridge" class="button primary" type="button">Save API key</button><button id="clear-bridge" class="button secondary" type="button">Remove saved key</button></div><div class="callout" style="margin-top:14px">Polling runs every 60 seconds only while enabled. Requests are limited to read-only report, system, GPU and temperature endpoints.</div></section></div></section><section class="settings-group" aria-labelledby="sg-assistant"><div class="settings-group-head"><h2 id="sg-assistant">Assistant</h2><p>How replies are found, spoken and allowed to act.</p></div><div class="grid settings-grid"><section class="card vi-search-settings"><span class="eyebrow">ASSISTANT</span><h2>Web search</h2><label class="field">Search engine<select id="search-engine"><option value="news">Google News · dated headlines</option><option value="duckduckgo">DuckDuckGo</option><option value="google">Google via Serper</option><option value="openwebui">Open WebUI</option></select></label><p id="search-note"></p><div id="serper-fields" hidden><label class="field">Serper API key<input id="serper-key" type="password" autocomplete="off" placeholder="Enter a new key"></label><button class="button primary" id="serper-save">Save key</button> <button class="button secondary" id="serper-remove">Remove key</button></div><p>When Follow-up is visible, the search uses terms from the last web exchange and your reply. Choose New topic to start fresh. Web search contacts the selected provider and public source sites. General US news requests also check US publisher feeds. Paste a public HTTPS article URL alone to read it directly. The selected model receives extracted passages. Switch off Web search before sending private information or desktop commands.</p></section><section class="card"><span class="eyebrow">VOICE</span><h2>Kokoro playback</h2><label class="check-row"><input id="voice-auto-play" type="checkbox"> Automatically play assistant responses</label><div class="field"><label for="voice-assistant">Assistant voice profile</label><select id="voice-assistant" class="text-input"></select></div><div class="field"><label for="voice-select">Kokoro voice</label><select id="voice-select" class="text-input"><option>Loading voices…</option></select></div><div class="field"><label for="voice-speed">Playback speed</label><select id="voice-speed" class="text-input"><option value="0.75">0.75×</option><option value="1">1×</option><option value="1.25">1.25×</option><option value="1.5">1.5×</option></select></div><div class="inline-actions"><button id="voice-preview-button" class="button secondary" type="button">Preview voice</button></div><div id="voice-settings-status" class="callout" role="status" aria-live="polite" style="margin-top:12px">Voice services are checked when settings are opened.</div></section><section class="card"><span class="eyebrow">TOOLS & PERMISSIONS</span><h2>Vi tools</h2><p>Read-only monitoring and desktop actions have separate per-model permissions. New models start with both disabled. Desktop actions use only the allowlisted Vi Bridge application API.</p><div class="inline-actions"><button id="tools-refresh" class="button secondary" type="button">Refresh available tools</button><button id="tools-test" class="button secondary" type="button">Test connections</button></div><div id="diagnostic-list" class="diagnostic-list" aria-live="polite"><div class="empty-state">Connection status has not been tested.</div></div><div id="tools-status" class="callout" role="status" aria-live="polite" style="margin-top:12px">Use Refresh available tools to inspect Open WebUI and Vi Bridge.</div><div id="tool-model-permissions" class="tool-permissions"></div><div class="field"><label for="tool-model">Model for desktop actions</label><select id="tool-model" class="text-input"></select></div><div class="field"><label for="tool-application">Available application</label><select id="tool-application" class="text-input"><option value="">Refresh tools to load applications</option></select></div><div class="inline-actions"><button id="app-open" class="button secondary" type="button">Open application</button><button id="app-close" class="button secondary" type="button">Close application</button></div><div id="app-action-status" class="muted" aria-live="polite"></div></section></div></section><section class="settings-group" aria-labelledby="sg-workspace"><div class="settings-group-head"><h2 id="sg-workspace">Workspace and data</h2><p>Interface, history and local storage.</p></div><div class="grid settings-grid"><section class="card vi-search-settings"><span class="eyebrow">Appearance</span><h2>Watcher panel</h2><label class="field">Display mode<select id="wt-mode"><option value="minimal">Minimal</option><option value="standard">Standard</option><option value="expanded">Expanded</option></select></label></section><section class="card"><span class="eyebrow">PORTABILITY</span><h2>Conversation history</h2><p>Import a JSON export created from your original Vi widget. Imported conversations are deduplicated and a database backup is created first.</p><div class="inline-actions"><button id="import-legacy" class="button secondary" type="button">Import Vi history export</button><button id="export-legacy-help" class="button secondary" type="button">How to export</button></div></section><section class="card"><span class="eyebrow">LOCAL STORAGE</span><h2>Project context</h2><p>Chats belong to the Personal workspace. Each conversation keeps its exact model identifier and project context in SQLite.</p><div class="stat-line"><span>Database</span><strong>~/.local/share/vi-studio</strong></div><div class="stat-line"><span>Application ID</span><strong>org.vi.studio</strong></div><div class="callout">This is a manual-start development preview. It does not configure boot autostart.</div></section></div></section>`}
function featurePage(route){const names={writer:["WRITER","A considered place for your words.","Document editing and model-assisted suggestions will be developed in this workspace."],"game-master":["GAME MASTER","Build a world worth returning to.","Campaign state, character sheets and verified game mechanics are planned for a later milestone."],library:["LIBRARY","Your work, gathered locally.","Search and organization for documents, chats and campaigns are planned here."]};const [name,headline,description]=names[route];return `${pageHead(name,headline,description)}<section class="card feature-placeholder"><div><strong>PLANNED MILESTONE</strong><p>This area is a preview placeholder. No sample content is presented as saved work.</p></div></section>`}
function render(){endTalk();panels.before();viFx.route();const routes={dashboard,assistant,settings,writer};$("#view").innerHTML=routes[state.route]?routes[state.route]():featurePage(state.route);panels.update();const title=({"game-master":"Game Master"}[state.route]||state.route[0].toUpperCase()+state.route.slice(1));$("#page-title").textContent=title;$$(".nav-item").forEach(b=>{b.classList.toggle("active",b.dataset.route===state.route);if(b.dataset.route===state.route)b.setAttribute("aria-current","page");else b.removeAttribute("aria-current")});if(state.route==="assistant"){viFx.mount();drawWave();updateModelSelects();renderMessages();loadChats();$("#assistant-model").addEventListener("change",()=>persistModel().catch(e=>toast(e.message)));$("#model-refresh").addEventListener("click",()=>requestModels(true));$("#new-chat").addEventListener("click",async e=>{if(state.sending||state.replaying)return;const b=e.currentTarget;b.disabled=true;try{await createChat()}finally{b.disabled=false}});$("#history-toggle").addEventListener("click",()=>$("#vi-history").click());$("#history-search").addEventListener("input",e=>{state.search=e.target.value;loadChats()});$("#composer").addEventListener("submit",sendMessage);bindVoiceRecorder();bindComposerKeys();bindStudio27()}if(state.route==="settings")bindSettings();if(state.route==="writer")setupNotes()}
function iconSvg(name){const paths={copy:'<rect x="4" y="4" width="12" height="14" rx="2"/><path d="M8 4V3a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3"/>',check:'<path d="m4 12 5 5L20 6"/>',listen:'<path d="M3 10v4h4l5 4V6l-5 4H3Z"/><path d="M16 9a5 5 0 0 1 0 6M18 5a10 10 0 0 1 0 14"/>',pause:'<path d="M8 5v14M16 5v14"/>',play:'<path d="m7 4 13 8-13 8V4Z"/>',stop:'<rect x="5" y="5" width="14" height="14" rx="2"/>',regen:'<path d="M20 7v5h-5M4 17v-5h5"/><path d="M5.5 9A7 7 0 0 1 18 6l2 2M4 16l2 2a7 7 0 0 0 12.5-3"/>',edit:'<path d="m4 16-.8 4.8L8 20l11-11-4-4L4 16Z"/><path d="m13.5 6.5 4 4"/>',resend:'<path d="M4 12V8a3 3 0 0 1 3-3h12"/><path d="m15 2 4 3-4 3M20 12v4a3 3 0 0 1-3 3H5"/><path d="m9 22-4-3 4-3"/>',left:'<path d="m14 5-7 7 7 7"/>',right:'<path d="m10 5 7 7-7 7"/>',refresh:'<path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/>',down:'<path d="m6 9 6 6 6-6"/>'};return `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]||""}</svg>`}
function iconButton(icon,label,action){const button=document.createElement("button");button.type="button";button.className="message-action";button.dataset.action=action;button.title=label;button.setAttribute("aria-label",label);button.innerHTML=iconSvg(icon);return button}
async function copyMessage(text,button){try{await navigator.clipboard.writeText(text);button.innerHTML=iconSvg("check");button.title="Copied";button.setAttribute("aria-label","Copied");button.classList.add("copied");setTimeout(()=>{if(button.isConnected){button.innerHTML=iconSvg("copy");button.title="Copy message";button.setAttribute("aria-label","Copy message");button.classList.remove("copied")}},1400)}catch{toast("Clipboard access is unavailable in this browser.")}}
function messageHasSideEffects(message){return message.side_effects_possible===true||message.tool_actions?.length>0||state.modelToolPermissions[state.model]?.application_control===true}
async function confirmRepeat(message){return !messageHasSideEffects(message)||await confirmAction("Repeat desktop action?","This conversation may have opened or closed an application. Continue and allow the action to run again?")}
async function selectMessageVersion(messageId,index){try{const result=await api(`/api/chats/${encodeURIComponent(state.chat.id)}/messages/${messageId}/version`,{method:"POST",body:JSON.stringify({version_index:index})});state.chat=result.chat;renderMessages()}catch(e){toast(e.message)}}
function beginMessageEdit(message,node){const body=node.querySelector(".message-content"),toolbar=node.querySelector(".message-toolbar"),form=document.createElement("div"),textarea=document.createElement("textarea"),actions=document.createElement("div"),save=document.createElement("button"),cancel=document.createElement("button");textarea.className="message-edit-input";textarea.value=message.content;textarea.rows=Math.max(2,Math.min(8,message.content.split("\n").length));textarea.setAttribute("aria-label","Edit your message");save.type=cancel.type="button";save.className="button primary compact";save.textContent="Save";cancel.className="button secondary compact";cancel.textContent="Cancel";actions.className="message-edit-actions";actions.append(save,cancel);form.className="message-edit-form";form.append(textarea,actions);body.replaceWith(form);toolbar.hidden=true;textarea.focus();textarea.setSelectionRange(textarea.value.length,textarea.value.length);const close=()=>renderMessages();const submit=async()=>{const text=textarea.value.trim();if(!text){toast("Messages cannot be empty.");return}if(text===message.content){close();return}if(!await confirmRepeat(message))return;save.disabled=true;try{const branch=await api(`/api/chats/${encodeURIComponent(state.chat.id)}/messages/${message.id}/branch`,{method:"POST",body:JSON.stringify({model_id:state.model,confirmed_repeat:messageHasSideEffects(message)})});state.chat=branch.chat;renderMessages();await loadChats();await sendMessage(null,text)}catch(e){save.disabled=false;toast(e.message)}};save.onclick=submit;cancel.onclick=close;textarea.addEventListener("keydown",event=>{if(event.key==="Escape"){event.preventDefault();close()}else if(event.key==="Enter"&&event.ctrlKey&&!event.isComposing){event.preventDefault();submit()}})}
async function runMessageAction(button,workingTitle,action){
  if(state.sending||state.replaying){toast("A response is already in progress.");return}
  state.replaying=true;
  const original=button.title;
  button.disabled=true;
  button.title=workingTitle;
  button.setAttribute("aria-label",workingTitle);
  button.classList.add("is-working");
  try{await action()}catch(error){toast(error.message||"The message action failed.");setOrbState("error")}
  finally{state.replaying=false;button.disabled=false;button.title=original;button.setAttribute("aria-label",original);button.classList.remove("is-working")}
}
async function replay(m,kind){
  const chat=state.chat, model=state.model;
  if(!chat?.id||!Number.isInteger(m.id))throw Error("Wait for the current turn to finish.");
  if(!model||!state.models.some(x=>x.id===model))throw Error("Select an available model first.");
  const settings=await api("/api/settings");
  state.modelToolPermissions=settings.model_tool_permissions||{};
  if(state.chat!==chat||state.model!==model||state.route!=="assistant")throw Error("The active conversation changed.");
  if(kind==="resend"&&chat.model_id!==model&&!await confirmAction("Switch model?","Send the previous context to the selected model?"))return;
  const repeat=messageHasSideEffects(m);
  if(repeat&&!await confirmRepeat(m)){toast("Cancelled. No request sent.");return}
  if(state.chat!==chat||state.model!==model||state.route!=="assistant")return;
  if(kind==="regenerate"){
    await sendMessage(null,null,{type:kind,message_id:m.id,confirmed_repeat:repeat});
  }else{
    const branch=await api("/api/chats/"+encodeURIComponent(chat.id)+"/messages/"+m.id+"/branch",{
      method:"POST",body:JSON.stringify({model_id:model,confirmed_repeat:repeat})
    });
    if(!branch.chat?.id)throw Error("Unable to create the conversation branch.");
    if(state.chat!==chat||state.model!==model||state.route!=="assistant")return;
    state.chat=branch.chat;
    $("#chat-title").textContent=branch.chat.title;
    renderMessages();
    await sendMessage(null,m.content,{type:kind});
  }
}
function renderMessages(){const host=$("#chat-messages");if(!host)return;followupNote();host.replaceChildren();const messages=state.chat?.messages||[];if(!messages.length){host.innerHTML='<div class="empty-state">Choose a model and send a message to begin.</div>';return}for(const m of messages){const node=document.createElement("article");node.className=`message ${m.role}`;node.dataset.messageId=m.id;const role=document.createElement("div");role.className="role";role.textContent=m.role==="assistant"?(state.models.find(o=>o.id===m.model_id)?.name?.replace(/^Vi \(Clone\)$/i,'Vi')||m.model_id||'Vi'):'You' ;const body=document.createElement("div");body.className="message-content";body.textContent=m.content;if(m.role==="assistant")formatted27(body,m.content);node.append(role,body);const toolbar=document.createElement("div");toolbar.className="message-toolbar";toolbar.setAttribute("role","group");toolbar.setAttribute("aria-label",m.role==="assistant"?"Assistant message actions":"Your message actions");const copy=iconButton("copy","Copy message","copy");copy.onclick=()=>copyMessage(m.content,copy);toolbar.append(copy);if(m.role==="assistant"){attachAudioControls(node,{...m,content:sourceLinks(body,m.content)},toolbar);const regenerate=iconButton("regen","Regenerate response","regenerate");regenerate.onclick=()=>runMessageAction(regenerate,"Regenerating…",()=>replay(m,"regenerate"));toolbar.append(regenerate);const versions=m.versions||[];if(versions.length>1){const versionNav=document.createElement("span");versionNav.className="message-version-nav";const previous=iconButton("left","Previous response version","previous-version"),next=iconButton("right","Next response version","next-version"),label=document.createElement("span");previous.disabled=m.active_version<=0;next.disabled=m.active_version>=versions.length-1;label.textContent=`${m.active_version+1} / ${versions.length}`;previous.onclick=()=>selectMessageVersion(m.id,m.active_version-1);next.onclick=()=>selectMessageVersion(m.id,m.active_version+1);versionNav.append(previous,label,next);toolbar.append(versionNav)}}else{const edit=iconButton("edit","Edit message","edit"),resend=iconButton("resend","Resend message","resend");edit.onclick=()=>beginMessageEdit(m,node);resend.onclick=()=>runMessageAction(resend,"Resending…",()=>replay(m,"resend"));toolbar.append(edit,resend)}node.append(toolbar);host.append(node)}host.scrollTop=host.scrollHeight}
const art27={
 dashboard:'M3 10 12 3l9 7v11h-7v-7h-4v7H3z',
 assistant:'M6 4h12q3 0 3 3v8q0 3-3 3H9l-6 4V7q0-3 3-3Z',
 writer:'m4 15 12-12q1-1 2 0l3 3q1 1 0 2L9 20l-6 1zM14 5l5 5',
 game:'M7 6h10q3 0 4 5l1 7q-1 4-5 0l-2-2H9l-2 2q-4 4-5 0l1-7q1-5 4-5ZM6 11h4m-2-2v4m7-1h.2M18 10h.2',
 library:'M3 3h7v18H3zM6.5 3v18M13 4l4-1 5 17-4 1z',
 pin:'M7 3h10l-1 8 3 4H5l3-4zM12 15v7',
 file:'M5 2h10l4 4v16H5zM14 2v5h5M8 12h8m-8 4h6',
 clip:'M20 11 11 20a5.7 5.7 0 0 1-8-8l9-9a4 4 0 0 1 6 6l-9 9a2 2 0 0 1-3-3l8-8',
 mic:'M9 5a3 3 0 1 1 6 0v7a3 3 0 1 1-6 0zM5 11v1a7 7 0 0 0 14 0v-1M12 19v3m-4 0h8',
 talk:'M3 10v4m4-8v12m5-15v18m5-14v10m4-7v4',
 send:'M12 20V4m-7 7 7-7 7 7',
 clock:'M3 4v6h6M3 10a9 9 0 1 1 2 8M12 7v6l4 2',
 search:'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0ZM15 15l6 6',
 model:'M12 2 2 12l10 10 10-10zM12 2v20M8 8v8'
};
function line27(key){return '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+art27[key]+'"/></svg>'}
function readPins(){
 try{const a=JSON.parse(localStorage.getItem('vi.pinnedChats')||'[]');return new Set(a.map(String))}catch{return new Set()}
}
let historyRequest=0;
async function loadChats(){
 if(state.route!=='assistant')return;
 const request=++historyRequest;
 try{
  const data=await api('/api/chats?project_id=personal&q='+encodeURIComponent(state.search));
  if(request!==historyRequest||state.route!=='assistant')return;
  state.chats=data.chats;const host=$('#history-list');if(!host)return;
  const pins=readPins(),y=new Date();y.setDate(y.getDate()-1);
  const pinned=c=>pins.has(String(c.id));
  const items=[...data.chats].sort((a,b)=>Number(pinned(b))-Number(pinned(a)));
  let last='';
  host.innerHTML=items.map(c=>{
   const d=new Date(c.updated_at),key=d.toDateString();
   const group=pinned(c)?'Pinned':key===new Date().toDateString()?'Today':key===y.toDateString()?'Yesterday':d.toLocaleDateString('en-GB',{month:'short',day:'numeric',year:'numeric'});
   const heading=group===last?'':'<div class="history-date">'+escapeHtml(group)+'</div>';last=group;
   const title=escapeHtml(c.title),id=escapeHtml(String(c.id));
   return heading+'<div class="chat-row '+(state.chat?.id===c.id?'active':'')+'"><button class="chat-open" data-chat-id="'+id+'" title="'+title+' · '+escapeHtml(c.model_id||'')+' · '+c.message_count+' messages">'+(pinned(c)?line27('pin'):'')+'<span>'+title+'</span></button><button type="button" class="chat-more" aria-label="Options for '+title+'" data-options="'+id+'">⋯</button></div>'
  }).join('')||'<div class="empty-state">No conversations yet.</div>';
  $$('[data-chat-id]').forEach(b=>b.onclick=()=>{endTalk();openChat(b.dataset.chatId)});
  $$('[data-options]').forEach(b=>b.onclick=()=>{
   const id=b.dataset.options,menu=$('#row-options'),r=b.getBoundingClientRect();
   menu.style.top=Math.max(6,Math.min(innerHeight-106,r.bottom))+'px';menu.style.left=Math.max(6,r.right-166)+'px';
   const pin=menu.querySelector('[data-pin]');pin.textContent=pins.has(id)?'Unpin':'Pin conversation';
   pin.onclick=()=>{
    menu.hidePopover();
    try{const saved=readPins();if(saved.has(id))saved.delete(id);else saved.add(id);localStorage.setItem('vi.pinnedChats',JSON.stringify([...saved]));loadChats()}catch{toast('Could not save your pins.')}
   };
   menu.querySelector('[data-remove]').onclick=()=>{menu.hidePopover();deleteChat(id)};
   menu.showPopover()
  })
 }catch(e){toast(e.message)}
}
function formatted27(body,text){
 if(!document.createTextNode||text.includes('\n\nWeb sources:\n')||text.includes('```'))return;
 const lines=text.split('\n');if(lines.length>500)return;
 body.replaceChildren();
 for(const line of lines){
  const block=document.createElement('div'),m=line.match(/^\s*(\d{1,3}\.|[-*•])\s+(.+)/);
  if(m){block.className='vi-point';block.dataset.marker=m[1].length===1?'•':m[1].slice(0,-1).padStart(2,'0')}
  const content=m?m[2]:line;
  const heading=/^#{1,4} /.test(content);
  if(heading)block.className='vi-subhead';
  const parts=content.replace(/^#{1,4} /,'').split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  for(const part of parts){
   if(part.startsWith('**')&&part.endsWith('**')&&part.length>4||part.startsWith('`')&&part.endsWith('`')&&part.length>2){
    const code=part.startsWith('`'),el=document.createElement(code?'code':'strong');
    el.textContent=code?part.slice(1,-1):part.slice(2,-2);block.append(el)
   }else block.append(document.createTextNode(part))
  }
  if(!line)block.className='vi-break';
  body.append(block)
 }
}
function drawWave(){
 const face=$('#vx-face');if(!face)return;
 const holder=document.createElement('div');holder.className='vi-wave';holder.setAttribute('aria-hidden','true');
 const paths=Array.from({length:15},(_,i)=>'<path d="M0 40 C90 '+(2+i*3)+' 130 '+(90-i*2)+' 225 40 S360 '+(95-i*4)+' 460 40 S550 '+(15+i*3)+' 640 40"/>').join('');
 holder.innerHTML='<svg viewBox="0 0 640 80" preserveAspectRatio="none"><defs><linearGradient id="wave27"><stop stop-color="#4efaff" stop-opacity="0"/><stop offset=".25" stop-color="#5aeeff"/><stop offset=".6" stop-color="#bf8dff"/><stop offset="1" stop-color="#8561ff" stop-opacity="0"/></linearGradient></defs><g stroke="url(#wave27)" fill="none" stroke-width="1" opacity=".27">'+paths+'</g></svg>';
 face.append(holder);
 const necklace=face.querySelector('#vx-necklace'),front=face.querySelector('path[stroke="#473175"]');
 if(necklace&&front){
  const tmp=document.createElement('template');tmp.innerHTML=signInFace();
  const coat=tmp.content.querySelector('#vi-leather');
  if(coat){necklace.remove();front.before(coat)}
 }
}
let talkMode=false;
function endTalk(){
 if(!talkMode)return;
 talkMode=false;
 if($('#talk-banner'))$('#talk-banner').hidden=true;
 $('#vi-talk')?.setAttribute('aria-pressed','false');
 if($('#voice-panel')&&state.voiceMode!=='idle')cancelVoiceRecording();
 stopAssistantAudio()
}
async function beginTalk(){
 if(talkMode){endTalk();return}
 if(state.sending||state.voiceMode!=='idle'||!state.model||webOn){toast('Choose a model, finish recording and turn off web search first.');return}
 if($('#message-input').value.trim()){toast('Finish your draft before starting voice chat.');return}
 if(!await confirmAction('Start voice chat?','Review each transcript before sending. Vi will read the reply and reopen the microphone. Press Escape to exit.'))return;
 talkMode=true;$('#talk-banner').hidden=false;$('#vi-talk').setAttribute('aria-pressed','true');await startVoiceRecording();
 if(state.voiceMode==='idle')endTalk()
}
function bindStudio27(){
 const input=$('#message-input'),file=$('#vi-file'),form=$('#composer');
 $('#vi-talk').onclick=beginTalk;
 $('#talk-exit').onclick=endTalk;
 $('#vi-web').addEventListener('click',endTalk,true);
 $('#vi-engine-menu').addEventListener('click',endTalk,true);
 $('#voice-cancel').onclick=()=>{if(talkMode)endTalk();else cancelVoiceRecording()};
 $('#vi-attach').onclick=()=>file.click();
 async function insert(files){
  if(!files.length)return;
  const chat=state.chat?.id;
  try{
   if(webOn||talkMode)throw Error('Turn off web search and voice chat before attaching text.');
   if(files.length>5||files.some(f=>!/[.](txt|md|csv|json|log|srt)$/i.test(f.name))||files.reduce((n,f)=>n+f.size,0)>64000)throw Error('Choose up to 5 text files, 64 KB total (TXT, MD, CSV, JSON, LOG, SRT).');
   const parts=[];
   for(const f of files){
    const text=await f.text();if(text.includes('\0'))throw Error('Choose a plain text file.');
    parts.push('[File: '+f.name+']\n'+text+'\n[End of file]')
   }
   if(!input.isConnected||chat!==state.chat?.id||webOn||state.sending||talkMode)return;
   const val=(input.value?'\n\n':'')+parts.join('\n\n')+'\n\n';
   if(val.length+input.value.length>input.maxLength)throw Error('This draft is too long.');
   input.value+=val;input.focus();input.dispatchEvent(new Event('input',{bubbles:true}));input.scrollTop=input.scrollHeight;
   toast('Text added to draft. Review before sending to the selected model.')
  }catch(e){toast(e.message)}
 }
 file.onchange=()=>{insert([...file.files]);file.value=''};
 form.ondragover=e=>{if(e.dataTransfer.types.includes('Files'))e.preventDefault()};
 form.ondrop=e=>{if(e.dataTransfer.files.length){e.preventDefault();insert([...e.dataTransfer.files])}};
 $('#new-chat').addEventListener('click',endTalk,true);
 $('#assistant-model').addEventListener('change',endTalk,true);
}

async function createChat(){try{const result=await api("/api/chats",{method:"POST",body:JSON.stringify({model_id:state.model,project_id:"personal"})});state.chat=result.chat;renderMessages();$("#chat-title").textContent=state.chat.title;await loadChats();$("#message-input").focus()}catch(e){toast(e.message)}}
async function openChat(id){try{state.chat=(await api(`/api/chats/${encodeURIComponent(id)}`)).chat;renderMessages();$("#chat-title").textContent=state.chat.title;await loadChats()}catch(e){toast(e.message)}}
async function deleteChat(id){endTalk();const chat=state.chats.find(c=>c.id===id);if(!await confirmAction("Delete conversation",`Delete “${chat?.title||"this conversation"}” and its messages? This cannot be undone.`))return;try{await api(`/api/chats/${encodeURIComponent(id)}`,{method:"DELETE"});if(state.chat?.id===id)state.chat=null;renderMessages();await loadChats();toast("Conversation deleted.")}catch(e){toast(e.message)}}
async function sendMessage(event,textOverride=null,operation=null){event?.preventDefault();if(state.sending||(!operation&&state.replaying)){toast("Please wait for the current request.");return}const input=$("#message-input"),button=$("#send-button"),regenerate=operation?.type==="regenerate",text=(textOverride??input.value).trim();if(!regenerate&&!text)return;
if(webOn&&text.includes('[End of file]')){toast('Turn off web search before sending a file.');return}
if($("#vi-access")?.isConnected&&!$("#vi-access").hidden){$("#vi-access button").click();return}
if(!state.models.length||!state.model){toast("Refresh the model list and select an available model in Settings.");return}const webSearch=!operation&&webOn,provider=engine,followup=webSearch&&followupNote();
if(webSearch&&text.length>500&&!/^https:\/\/\S{1,2040}$/.test(text)){toast("Use a search query of up to 500 characters.");return}
state.sending=true;button.disabled=true;let confirmedSwitch=false;try{if(!regenerate&&!state.chat)await createChat();if(!state.chat)return;if(state.chat.messages?.length&&state.chat.model_id!==state.model){confirmedSwitch=await confirmAction("Switch conversation model?","The existing conversation history will be sent to the newly selected model. Continue?");if(!confirmedSwitch)return}if(webSearch)viFx.log("Web search · "+engines[provider]);
setOrbState("thinking");if(!regenerate){if(textOverride===null){input.value="";input.style.height="auto";}const temp={id:`pending-${Date.now()}`,role:"user",content:text,model_id:state.model,versions:[]};state.chat.messages=[...(state.chat.messages||[]),temp];renderMessages()}const assistantNode=document.createElement("article");assistantNode.className="message assistant pending-message";assistantNode.innerHTML='<div class="role">Assistant</div><div class="message-content">Thinking…</div>';if(webSearch)assistantNode.querySelector(".message-content").textContent="Finding sources and reading accessible articles…";const host=$("#chat-messages");
const target=regenerate?host.querySelector('[data-message-id="'+operation.message_id+'"]'):null;
if(target)target.after(assistantNode);else host.append(assistantNode);
assistantNode.scrollIntoView({block:"nearest"});
const started=performance.now(),kind=regenerate?'Regenerate':operation?.type==='resend'?'Resend':'Message';
viFx.log(kind+' requested · '+viFx.name(state.model));const requestId=state.chat.id;let assistantText="";const response=await fetch(webSearch?"/api/chat/web-stream":"/api/chat/stream",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({search_provider:provider,followup,web_search:webSearch,direct_bridge:!webSearch,chat_id:requestId,model_id:state.model,message:regenerate?"":text,confirm_model_switch:confirmedSwitch,operation:regenerate?"regenerate":"send",message_id:operation?.message_id,confirmed_repeat:operation?.confirmed_repeat===true})});if(!response.ok){const err=await response.json().catch(()=>({}));if(response.status===428){
 if(!input.value&&!regenerate)input.value=text;
 await checkAccess();viFx.log("Chat · Open WebUI key unavailable. Check the vault.",true)
}
throw Object.assign(new Error(err.error?.message||`Request failed (${response.status}).`),{status:response.status,code:err.error?.code})}const reader=response.body.getReader(),decoder=new TextDecoder();let buffer="";const consumePacket=packet=>{const line=packet.split("\n").find(x=>x.startsWith("data: "));if(!line)return;const item=JSON.parse(line.slice(6));if(item.type==="delta"){assistantText+=item.text;const content=assistantNode.querySelector(".message-content");content.textContent=assistantText}if(item.type==="error")throw new Error(item.message);if(item.type==="web_sources")viFx.log("Web search · "+Number(item.read||0)+" article excerpts / "+Number(item.count)+" sources");if(item.type==="action")setOrbState("executing")};while(true){const {value,done}=await reader.read();if(done)break;buffer+=decoder.decode(value,{stream:true});const packets=buffer.split("\n\n");buffer=packets.pop()||"";for(const packet of packets)consumePacket(packet)}buffer+=decoder.decode();if(buffer.trim())consumePacket(buffer);if(!assistantText.trim())throw new Error("Open WebUI completed the request without returning a response. Check that the selected model has its authorized tool enabled.");const updated=(await api("/api/chats/"+encodeURIComponent(requestId))).chat;
viFx.log('Reply received · '+((performance.now()-started)/1000).toFixed(1)+' s · '+assistantText.length+' characters');
const latest=regenerate?updated.messages.find(m=>m.id===operation.message_id):updated.messages.at(-1);
if(Array.isArray(latest?.tool_actions))latest.tool_actions.forEach(viFx.action);
if(state.chat?.id!==requestId||state.route!=="assistant"){setOrbState("idle");return}
state.chat=updated;viFx.feel(assistantText);renderMessages();$("#chat-title").textContent=updated.title;
if(regenerate){
 const current=updated.messages.find(x=>x.id===operation.message_id);
 host.querySelector('[data-message-id="'+operation.message_id+'"]')?.scrollIntoView({block:"nearest"});
 viFx.log("Response version "+(current.active_version+1)+" saved");toast("Response version "+(current.active_version+1)+" saved.");
}else if(operation?.type==="resend"){viFx.log("Resent in a new branch · Original preserved");toast("Resent in a new branch. Original chat preserved.");}
await loadChats();if((talkMode||state.voicePrefs.auto_play)&&assistantText)playAssistantAudio(assistantText,state.model);else setOrbState("idle")}catch(error){if(talkMode)endTalk();if(webSearch&&error.status!==428){viFx.log(engines[provider]+" · "+(["provider_http","provider_down","challenge","serper_key","no_sources","search_failed"].includes(error.code)?error.message:"Search request failed"),true);if(!input.value)input.value=text;if(error.code==="challenge")$("#vi-engine-menu")?.classList.add("attention")}setOrbState("error");toast(error.message);if(state.chat?.id){try{state.chat=(await api(`/api/chats/${encodeURIComponent(state.chat.id)}`)).chat;renderMessages()}catch{}}}finally{state.sending=false;button.disabled=false;input.focus({preventScroll:true})}}
const engines={news:'Google News',duckduckgo:'DuckDuckGo',google:'Google via Serper',openwebui:'Open WebUI'};
let engine='duckduckgo',webOn=false;
try{
 const pref=localStorage.getItem('vi.engine');
 if(Object.hasOwn(engines,pref))engine=pref;
 webOn=sessionStorage.getItem('vi.webOn')==='yes'
}catch{}
function webPreferences(){
 const pick=$('#search-engine');if(!pick)return;
 const draw=()=>{
  $('#serper-fields').hidden=engine!=='google';
  $('#search-note').textContent=({news:'Dated headlines from the last 24 hours. Today uses your computer’s local date. No Serper key required.',duckduckgo:'No key required. Uses DuckDuckGo HTML results. Requests may be rate limited.',google:'Uses Serper to retrieve Google results. A separate Serper API key is required. Usage may incur charges.',openwebui:'Uses the search engine already configured in Open WebUI. Web Search must be enabled there.'})[engine];
 };
 pick.value=engine;draw();
 pick.onchange=()=>{
  engine=pick.value;draw();
  try{localStorage.setItem('vi.engine',engine);toast('Search engine saved · '+engines[engine])}catch{toast('Saved for this session only.')}
 };
 const key=$('#serper-key');
 for(const action of ['save','remove'])$('#serper-'+action).onclick=async()=>{
  try{
   if(action==='remove'&&!await confirmAction('Remove Serper key?','Remove this key from the selected credential store?'))return;
   await api('/api/credentials/serper',action==='save'?{method:'POST',body:JSON.stringify({secret:key.value.trim()})}:{method:'DELETE'});
   key.value='';toast(action==='save'?'Serper key saved.':'Serper key removed.')
  }catch(e){toast(e.message)}
 };
}
let dismissedFollowup=null;
function followupNote(){
 const bar=$("#vi-followup");
 if(!bar?.isConnected)return false;
 const last=state.chat?.messages?.at(-1),key=state.chat?.id+'/'+last?.id;
 const parts=(last?.content||'').split('\n\nWeb sources:\n');
 const show=webOn&&last?.role==='assistant'&&parts.length>1&&/\?(?:\s*\[[\d, ]+\]|[\s*])*$/.test(parts[0])&&key!==dismissedFollowup;
 bar.hidden=!show;
 if(show)bar.querySelector('button').onclick=()=>{dismissedFollowup=key;bar.hidden=true;$('#message-input').focus()};
 return show
}

function bindWeb(){
 const btn=$("#vi-web"),input=$("#message-input");
 function draw(){
  followupNote();btn.setAttribute('aria-pressed',String(webOn));
  input.placeholder=webOn?'Search with '+engines[engine]+'…':'Write a message…';
  btn.title='Web search '+(webOn?'on':'off')+' · '+engines[engine];
  btn.querySelector('span').textContent=webOn?engines[engine]:'Web search';
 }
 const menu=$("#vi-engine-menu");
 menu.onclick=()=>{
  const dialog=document.createElement("dialog");dialog.className="dialog-card vi-engines";
  dialog.innerHTML='<h2>Search engine</h2><p>Selecting an engine turns on web search. Press Send to submit your question.</p>';
  for(const [id,name] of Object.entries(engines)){
   const choice=document.createElement("button");choice.type="button";choice.className="button secondary";
   choice.textContent=(engine===id?"✓ ":"")+name+({news:" · dated headlines",google:" · API key",duckduckgo:" · web",openwebui:" · configured engine"})[id];
   choice.onclick=()=>{
    if(state.sending)return;
    engine=id;webOn=true;menu.classList.remove("attention");
    try{localStorage.setItem("vi.engine",engine);sessionStorage.setItem("vi.webOn","yes")}catch{}
    draw();dialog.close();input.focus();
   };
   dialog.append(choice)
  }
  const cancel=document.createElement("button");cancel.className="button secondary";cancel.textContent="Cancel";cancel.onclick=()=>dialog.close();dialog.append(cancel);
  document.body.append(dialog);dialog.onclose=()=>dialog.remove();dialog.showModal()
 };
 draw();
 btn.onclick=()=>{
  webOn=!webOn;try{sessionStorage.setItem('vi.webOn',webOn?'yes':'no')}catch{}
  draw();input.focus();
  toast(webOn?'Web search on · Each new message goes to '+engines[engine]+' until switched off.':'Web search off · Normal chat restored.')
 };
 checkAccess().catch(e=>toast(e.message))
}
async function checkAccess(){
 const host=$('#vi-access');if(!host?.isConnected)return true;
 const access=await api('/api/chat/access');
 if(!host.isConnected)return false;
 host.hidden=access.ready;
 if(access.ready)return true;
 host.querySelector('span').textContent=access.locked?'Unlock your vault to chat.':'Open WebUI key unavailable. Check Settings.';
 const button=host.querySelector('button');
 button.textContent=access.locked?'Unlock vault':'Settings';
 button.onclick=()=>access.locked?showUnlock():$('.nav-item[data-route="settings"]').click();
 return false
}
function showUnlock(){
 if($('#quick-unlock'))return;
 const d=document.createElement('dialog');d.className='dialog-card';d.id='quick-unlock';
 d.innerHTML='<form><h2>Unlock vault</h2><p>Enter your Vi Studio vault password to resume this session.</p><input class="history-search" type="password" autocomplete="off" required aria-label="Vault password"><p role="alert"></p><div class="dialog-actions"><button type="button" class="button secondary">Cancel</button><button type="submit" class="button primary">Unlock</button></div></form>';
 document.body.append(d);
 d.onclose=()=>d.remove();d.querySelector('button').onclick=()=>d.close();
 d.querySelector('form').onsubmit=async e=>{
  e.preventDefault();const password=d.querySelector('input'),submit=d.querySelector('[type=submit]');
  submit.disabled=true;
  try{
   await vaultRequest('unlock',password.value);password.value='';d.close();
   if(await checkAccess()){await refreshModels(false);setOrbState('idle');toast('Vault unlocked. You can send your message.');$('#message-input')?.focus()}
  }catch(err){password.value='';if(d.open)d.querySelector('[role=alert]').textContent=err.message;else toast(err.message)}
  finally{submit.disabled=false}
 };d.showModal()
}
function sourceLinks(body,raw){
 const cut=raw.lastIndexOf("\n\nWeb sources:\n");
 if(cut<0)return raw;
 const lines=raw.slice(cut+"\n\nWeb sources:\n".length).split("\n");
 if(lines.length>5)return raw;
 const sources=[];
 for(const [i,line] of lines.entries()){
  const m=line.match(/^\[(\d)\] (https?:\/\/\S+)(?: (.+))?$/);
  if(!m||Number(m[1])!==i+1)return raw;
  try{
   const url=new URL(m[2]);if(url.username||url.password||!['https:','http:'].includes(url.protocol))return raw;
   const parts=(m[3]||'').split(' · ');
   const type=/^(Article excerpt|Feed summary|Search snippet|Headline)$/.test(parts[0])?parts.shift():'';
   const publisher=(type&&parts.shift())||url.hostname.replace(/^www\./,'');
   const date=/^\d{4}-\d\d-\d\d/.test(parts[0]||'')?parts.shift():'';
   sources.push({url:url.href,publisher,date,type,title:parts.join(' · ')||publisher});
  }catch{return raw}
 }
 const text=raw.slice(0,cut);
 if(!document.createTextNode)return text;
 function add(parent,tag,cls,value){
  const n=document.createElement(tag);if(cls)n.className=cls;if(value)n.textContent=value;parent.append(n);return n
 }
 function link(parent,id,label,cls){
  const s=sources[id-1],a=add(parent,'a',cls,label);
  a.href=s.url;a.target='_blank';a.rel='noopener noreferrer';a.title=s.title+' · '+s.url;return a
 }
 function citations(line){
  return [...new Set([...line.matchAll(/\[([1-5](?:\s*,\s*[1-5])*)\]/g)].flatMap(m=>m[1].split(',').map(Number)).filter(id=>sources[id-1]))]
 }
 function inline(parent,line){
  line=line.replace(/\[([1-5](?:\s*,\s*[1-5])+)\]/g,(_,v)=>v.split(',').map(n=>'['+n.trim()+']').join(''));
  const re=/\*\*([^*\n]+)\*\*|\*([^*\n]+)\*|`([^`\n]+)`|\[([1-5])\]/g;
  let start=0;
  for(const m of line.matchAll(re)){
   parent.append(document.createTextNode(line.slice(start,m.index)));
   if(m[4]&&sources[m[4]-1])link(parent,+m[4],m[4],'vr-ref');
   else if(m[4])parent.append(document.createTextNode(m[0]));
   else add(parent,m[1]?'strong':m[2]?'em':'code','',m[1]||m[2]||m[3]);
   start=m.index+m[0].length
  }
  parent.append(document.createTextNode(line.slice(start)))
 }
 const view=document.createElement('div');view.className='vr-read';
 const headings=[...text.matchAll(/^[ \t]*(?:#{1,4}\s*)?(\d{1,2})[.)][ \t]+\*\*([^*\n]+)\*\*/gm)];
 function paragraphs(parent,content){
  for(const part of content.trim().split(/\n\s*\n/)){
   if(!part)continue;
   for(const chunk of part.trim().split(/\n(?=\s*[-•*]\s+\*\*)/)){
    const row=add(parent,'p'),m=chunk.match(/^\s*(?:[-•*]\s+|#{1,4}\s+)?\*\*([^*\n]+)\*\*/);
    const id=citations(chunk)[0];
    if(m&&id){
     link(row,id,m[1],'vr-title');inline(row,chunk.slice(m[0].length))
    }else inline(row,chunk)
   }
  }
 }
 if(!headings.length||text.includes('```')){
  if(text.includes('```'))add(view,'p','',text);else paragraphs(view,text)
 }else{
  paragraphs(view,text.slice(0,headings[0].index));
  for(const [i,h] of headings.entries()){
   const section=add(view,'section','vr-story');
   const title=add(section,'h3');add(title,'span','vr-num',h[1].padStart(2,'0'));
   let summary=text.slice(h.index+h[0].length,headings[i+1]?.index??text.length).trim();
   const ids=citations(h[2]+' '+summary);
   const name=h[2].replace(/\s*\[[\d, ]+\]/g,'').trim();
   const id=ids[0]||sources.findIndex(s=>s.title.toLowerCase()===name.toLowerCase())+1;
   if(id)link(title,id,name,'vr-title');else inline(add(title,'span'),name);
   let publication='';
   summary=summary.replace(/\*?\((?:Published|Publié(?:e)?(?: le)?|Publication)\s*:?\s*([^()\n]{1,160})\)\*?/i,(_,v)=>{publication=v;return ''});
   summary=summary.replace(/^\s*\[[\d, ]+\]\s*/,'');
   if(ids.length===1)summary=summary.replaceAll('['+ids[0]+']','').replace(/[ \t]+([.,;!?])/g,'$1').trim();
   paragraphs(section,summary);
   if(ids.length||publication){
    const meta=add(section,'div','vr-meta');
    for(const id of ids){
     const s=sources[id-1];link(meta,id,s.publisher+' ↗','vr-pub');
     if(s.date)add(meta,'span','vr-date',s.date)
    }
    if(publication&&!ids.some(id=>sources[id-1].date)){
     const pub=ids.length===1?sources[ids[0]-1].publisher:'';
     if(pub&&publication.endsWith(', '+pub))publication=publication.slice(0,-pub.length-2);
     add(meta,'span','vr-date',publication)
    }
   }
  }
 }
 const list=add(view,'details','vr-list');
 add(list,'summary','',sources.length+' source'+(sources.length===1?'':'s'));
 const box=add(list,'div','vi-sources');
 sources.forEach((s,i)=>{
  const a=link(box,i+1,'','vi-news');
  add(a,'small','',[(i+1)+'. '+s.publisher,s.type,s.date].filter(Boolean).join(' · '));
  if(s.title!==s.publisher)add(a,'span','',s.title+' ↗')
 });
 body.replaceChildren(view);
 return text
}
function bindEmoji(input){
 const trigger=$('#vi-emoji'),picker=$('#emoji-picker');
 if(!trigger||!picker)return;
 const groups={
  Smileys:'😀 😃 😄 😁 😆 😅 😂 🤣 🥲 😊 😇 🙂 🙃 😉 😌 😍 🥰 😘 😋 😛 😜 🤪 🤨 🧐 🤓 😎 🥸 🤩 🥳 😏 😒 😞 😔 😟 😕 🙁 😣 😫 🥺 😢 😭 😤 😠 😡 🤯 😳 🥵 🥶 😱 😰 🤗 🤔 🫡 🤭 🤫 🫠 😐 🙄 😬 😮 🥱 😴 🤤 😵 🤐 🤢 🤧 😷 🤠 😈 👻 💀 👽 🤖 😺',
  Gestures:'👋 🤚 ✋ 🖖 👌 ✌️ 🤞 🫰 🤟 🤘 🤙 👈 👉 👆 👇 ☝️ 👍 👎 ✊ 👊 👏 🙌 🫶 🤝 🙏 💪 ✍️ 👀 💅 🤦 🤷 🧠 🫂',
  Hearts:'❤️ 🧡 💛 💚 💙 💜 🖤 🤍 🤎 🩵 🩷 💔 ❤️‍🔥 💕 💞 💓 💗 💖 💘 💝 💟 💯 💋 💌 🥀 🌹 🌻',
  Nature:'🐱 🐶 🦊 🐺 🦁 🐯 🐰 🐻 🐼 🐸 🐔 🦉 🐦 🦋 🐍 🐉 🐬 🐳 🐾 🌵 🌲 🌿 🍀 🍄 🌸 🌍 🌙 🌞 ⭐ 🌟 🌈 ⚡ 🔥 ❄️ 💧 🌊',
  Objects:'☕ 🍺 🍷 🍕 🍔 🍜 🎂 🎁 🎉 🏆 ⚽ 🎲 🎮 🕹️ 🎧 🎤 🎵 🎸 🎬 📷 📚 ✏️ 📝 💻 🖥️ 📱 💡 🔋 ⚙️ 🔧 🔑 🔒 🛡️ ⚔️ 🚀 🛸 🪐 💎 ✨ 💥 ✅ ❌ ⚠️ ❓ ❗ 💬'
 };
 const tabs=picker.querySelector('nav'),grid=picker.querySelector('.emoji-grid');
 const valid=new Set(Object.values(groups).join(' ').split(' '));
 let recent=[];
 try{recent=JSON.parse(localStorage.getItem('vi.recentEmoji')||'[]').filter(x=>valid.has(x)).slice(0,16)}catch{}
 function draw(name){
  grid.replaceChildren();
  for(const tab of tabs.children)tab.setAttribute('aria-pressed',String(tab.textContent===name));
  const values=name==='Recent'?recent:groups[name].split(' ');
  for(const emoji of values){
   const b=document.createElement('button');b.type='button';b.textContent=emoji;
   b.onclick=()=>{
    if(input.value.length-input.selectionEnd+input.selectionStart+emoji.length>input.maxLength){toast('Message is too long.');return}
    input.setRangeText(emoji,input.selectionStart,input.selectionEnd,'end');
    recent=[emoji,...recent.filter(x=>x!==emoji)].slice(0,16);
    try{localStorage.setItem('vi.recentEmoji',JSON.stringify(recent))}catch{}
    picker.hidePopover();input.focus({preventScroll:true});input.dispatchEvent(new Event('input',{bubbles:true}))
   };
   grid.append(b)
  }
  grid.scrollTop=0
 }
 function position(){
  const r=trigger.getBoundingClientRect(),w=picker.offsetWidth,h=picker.offsetHeight;
  picker.style.left=Math.max(6,Math.min(innerWidth-w-6,r.right-w))+'px';
  picker.style.top=Math.max(6,Math.min(innerHeight-h-6,r.top-h-8))+'px'
 }
 const observer=new ResizeObserver(position);
 picker.addEventListener('toggle',e=>{
  const open=e.newState==='open';trigger.setAttribute('aria-expanded',String(open));
  if(open){observer.observe(document.documentElement);observer.observe(picker);position()}else observer.disconnect()
 });
 trigger.setAttribute('popovertarget','emoji-picker');
 picker.onbeforetoggle=e=>{
  if(e.newState!=='open')return
  tabs.replaceChildren();
  for(const name of [...(recent.length?['Recent']:[]),...Object.keys(groups)]){
   const tab=document.createElement('button');tab.type='button';tab.textContent=name;tab.onclick=()=>draw(name);tabs.append(tab)
  }
  draw('Smileys');requestAnimationFrame(()=>{if(picker.matches(':popover-open'))position()})
 }
}

function bindComposerKeys(){bindWeb();bindEmoji($("#message-input"));const input=$("#message-input");if(!input)return;const resize=()=>{input.style.height="auto";input.style.height=`${Math.min(input.scrollHeight+2,168)}px`};input.addEventListener("input",resize);input.addEventListener("keydown",event=>{if(event.key!=="Enter"||event.shiftKey||event.isComposing||event.keyCode===229)return;event.preventDefault();if(!state.sending)$("#composer").requestSubmit()});resize()}
function credentialLabel(kind){return "Checking credential store…"}
async function bindSettings(){serviceUI.settings();const mode=$('#wt-mode');mode.value=dockPrefs.mode;mode.onchange=()=>dockMode(mode.value);webPreferences();let s={watcher_enabled:false,credential_storage_mode:"encrypted_vault",voice_preferences:{},encrypted_vault:{exists:false,unlocked:false,algorithm:"scrypt + AES-256-GCM"},model_tool_permissions:{}};try{s=await api("/api/settings");if(!$("#watcher-enabled"))return;vaultNotice(s);$("#watcher-enabled").checked=s.watcher_enabled;$("#credential-storage").value=s.credential_storage_mode||"encrypted_vault";state.voicePrefs={auto_play:s.voice_preferences?.auto_play===true,speed:Number(s.voice_preferences?.speed||1),voices:s.voice_preferences?.voices||{}};$("#owui-key").placeholder=s.openwebui_credential_saved===null?"Unlock vault to check saved key":s.openwebui_credential_saved?"A key is saved in secure storage":"No key saved";$("#bridge-key").placeholder=s.bridge_credential_saved===null?"Unlock vault to check saved key":s.bridge_credential_saved?"A key is saved in secure storage":"No key saved";$("#vault-confirm-wrap").hidden=s.encrypted_vault.exists;$("#vault-password-confirm").required=!s.encrypted_vault.exists;$("#vault-create").hidden=s.encrypted_vault.exists;$("#vault-unlock").hidden=!s.encrypted_vault.exists;$("#vault-lock").disabled=!s.encrypted_vault.unlocked;
 const remember=$("#vault-remember");
 remember.checked=s.remember_vault_session;
 remember.disabled=s.credential_storage_mode!=="encrypted_vault"||!s.encrypted_vault.unlocked;
 remember.onchange=async()=>{
  const enabled=remember.checked;
  remember.disabled=true;
  try{
   const result=await api("/api/vault/remember",{method:"POST",body:JSON.stringify({enabled})});
   remember.checked=result.enabled;
   toast(enabled?"Automatic unlock enabled.":"Automatic unlock disabled.");
  }catch(error){remember.checked=!enabled;toast(error.message)}
  finally{remember.disabled=false}
 };
 renderVaultStatus(s)}catch(e){toast(e.message)}$("#save-owui").onclick=()=>saveCredential("openwebui");$("#clear-owui").onclick=()=>clearCredential("openwebui");$("#save-bridge").onclick=()=>saveCredential("bridge");$("#clear-bridge").onclick=()=>clearCredential("bridge");$("#vault-create").onclick=createVault;$("#vault-unlock").onclick=unlockVault;$("#vault-lock").onclick=lockVault;$("#credential-storage").onchange=async e=>{const previous=e.target.value;try{const result=await api("/api/settings",{method:"POST",body:JSON.stringify({credential_storage_mode:e.target.value})});e.target.value=result.credential_storage_mode;renderVaultStatus(result);toast("Credential storage preference saved.");bindSettings()}catch(error){e.target.value=previous;toast(error.message)}};$("#settings-refresh-models").onclick=async()=>{try{const models=await requestModels(true);if(!models)return;$("#model-summary").textContent=`${models.length} accessible model${models.length===1?"":"s"} found.`;bindToolSettings(s);bindVoiceSettings()}catch{}};$("#watcher-enabled").onchange=async e=>{try{const status=await api("/api/settings",{method:"POST",body:JSON.stringify({watcher_enabled:e.target.checked})});$("#watcher-state").textContent=status.watcher_enabled?"Enabled":"Paused";$("#watcher-dot").className="status-dot";$("#status-watcher").textContent=`Watcher · ${status.watcher_enabled?"Enabled":"Paused"}`;if(status.watcher_enabled)startWatcherPolling();else stopWatcherPolling();toast(status.watcher_enabled?"Watcher enabled.":"Watcher paused.")}catch(error){e.target.checked=!e.target.checked;toast(error.message)}};bindToolSettings(s);bindVoiceSettings();$("#import-legacy").onclick=()=>$("#legacy-import-file").click();$("#legacy-import-file").onchange=importLegacy;$("#export-legacy-help").onclick=()=>toast("Open the original widget at http://127.0.0.1:8766 and use its history export in the browser developer console. See LEGACY-IMPORT.md.")}
function renderVaultStatus(settings){const v=settings.encrypted_vault;const node=$("#vault-status");const vaultSelected=settings.credential_storage_mode==="encrypted_vault";$("#vault-heading").textContent=vaultSelected?"Credential vault":"Optional encrypted local vault";$("#vault-password").disabled=!vaultSelected;$("#vault-password-confirm").disabled=!vaultSelected;$("#vault-create").disabled=!vaultSelected;$("#vault-unlock").disabled=!vaultSelected;$("#vault-lock").disabled=!vaultSelected||!v.unlocked;if(!vaultSelected){node.textContent="System keyring selected. The local vault is not accessed while this option is active.";return}if(v.unlocked){node.textContent=`Encrypted vault unlocked · ${v.algorithm}. It will remain available for this server session.`;return}if(v.exists){node.textContent="Encrypted vault found and locked. Unlock it to use saved credentials.";return}node.textContent="Create an encrypted local vault to store credentials with a master password."}
async function vaultRequest(action,password){return api(`/api/vault/${action}`,{method:"POST",body:JSON.stringify({password})})}
async function createVault(){const password=$("#vault-password").value,confirm=$("#vault-password-confirm").value;if(password!==confirm){toast("The master passwords do not match.");return}try{const result=await vaultRequest("create",password);$("#vault-password").value="";$("#vault-password-confirm").value="";const settings=await api("/api/settings");settings.encrypted_vault=result.vault;renderVaultStatus(settings);toast("Encrypted vault created and unlocked.");bindSettings()}catch(e){$("#vault-password").value="";$("#vault-password-confirm").value="";toast(e.message)}}
async function unlockVault(){const password=$("#vault-password").value;if(!password){toast("Enter the vault master password.");return}try{const result=await vaultRequest("unlock",password);$("#vault-password").value="";const settings=await api("/api/settings");settings.encrypted_vault=result.vault;renderVaultStatus(settings);vaultNotice(settings);await requestModels(false);setOrbState("idle");toast("Encrypted vault unlocked.");if(state.route==="settings"){await bindSettings();const host=$("#diagnostic-list");if(host)host.replaceChildren();if($("#tools-status"))$("#tools-status").textContent="Vault unlocked. Run Test connections again."}}catch(e){$("#vault-password").value="";toast(e.message)}}
async function lockVault(){try{await vaultRequest("lock","");location.reload()}catch(e){toast(e.message)}}
async function saveCredential(kind){const input=$(kind==="openwebui"?"#owui-key":"#bridge-key"),service=kind==="openwebui"?"openwebui":"bridge",value=input.value;if(!value.trim()){toast("Enter a credential first.");return}try{await api(`/api/credentials/${service}`,{method:"POST",body:JSON.stringify({secret:value})});input.value="";if(kind==="openwebui")await requestModels(false);toast("Credential saved to secure storage.");bindSettings()}catch(e){toast(e.message)}}
async function clearCredential(service){if(!await confirmAction("Remove saved credential?","This removes the saved credential from secure storage."))return;try{await api(`/api/credentials/${service}`,{method:"DELETE"});toast("Saved credential removed.");bindSettings()}catch(e){toast(e.message)}}
async function importLegacy(event){const file=event.target.files?.[0];event.target.value="";if(!file)return;try{const payload=JSON.parse(await file.text());if(!await confirmAction("Import Vi history?","A backup of the current Vi Studio database will be created before import. Existing conversations will be deduplicated."))return;const result=await api("/api/import/legacy",{method:"POST",body:JSON.stringify(payload)});toast(`Imported ${result.imported} conversations · ${result.skipped} skipped · database backup created.`)}catch(e){toast(e.message||"The selected file is not valid JSON.")}}
function signInFace(){
 const svg=viFx.portrait.slice(viFx.portrait.indexOf('<svg'),viFx.portrait.indexOf('</svg>')+6);
 return svg.replace(/<g id="vx-necklace">.*?<\/g>/,'').replace('<path fill="url(#vxSkin)" stroke="#473175"',`<g id="vi-leather">
<defs>
<linearGradient id="black-hide"><stop stop-color="#01030a"/><stop offset=".18" stop-color="#273548"/><stop offset=".27" stop-color="#0b1019"/><stop offset=".49" stop-color="#030409"/><stop offset=".72" stop-color="#141320"/><stop offset=".84" stop-color="#332941"/><stop offset="1" stop-color="#040510"/></linearGradient>
<linearGradient id="lapel" x2=".28" y2="1"><stop stop-color="#44485a"/><stop offset=".24" stop-color="#0f121e"/><stop offset=".62" stop-color="#03050b"/><stop offset=".85" stop-color="#232939"/><stop offset="1" stop-color="#050911"/></linearGradient>
</defs>
<path fill="url(#black-hide)" stroke="#516585" d="M104 280Q118 246 145 241L202 223L199 199L209 197Q240 236 271 197L281 200L278 223L335 241Q364 246 377 280Z"/>
<path fill="url(#lapel)" stroke="#566478" d="M199 199Q218 205 239 231L239 259L201 233Z M281 199Q262 205 241 231L241 259L279 233Z"/>
<path fill="#060911" stroke="#424c68" d="M201 225L187 238L219 251L211 254L237 272Z M279 225L293 238L261 251L269 254L243 272Z"/>
<path fill="none" stroke="#9eecff" stroke-width="1.5" d="M200 200Q213 204 226 218M191 239L208 246"/>
<path fill="none" stroke="#c492ff" stroke-width="1.5" d="M280 200Q267 204 254 218M289 239L272 246"/>
<path stroke="#909bac" stroke-width="2" stroke-dasharray="1 2" d="M240 231V270"/>
<rect x="238" y="231" width="4" height="9" rx="1" fill="#8091a6"/>
</g>
<path fill="url(#vxSkin)" stroke="#473175"`).replace('<defs>',`<defs><linearGradient id="glass" x2=".28" y2="1"><stop stop-color="#314363"/><stop offset=".34" stop-color="#070d1d"/><stop offset=".8" stop-color="#100f24"/><stop offset="1" stop-color="#453569"/></linearGradient>`)
 .replace(/<g id="vx-eyes">.*?<\/g>/,`<g stroke="#0a1125" stroke-width="2.5" fill="url(#glass)">
 <path d="M167 111 Q198 106 233 116 C235 133 220 141 201 139 Q175 137 167 111 Z"/>
 <path d="M313 111 Q282 106 247 116 C245 133 260 141 279 139 Q305 137 313 111 Z"/>
 <path d="M232 119 Q240 115 248 119" fill="none" stroke-width="4"/>
 <path d="M175 114 Q201 110 228 118 M253 118 Q276 111 303 114" fill="none" stroke="#90fbff" stroke-width="1.2"/>
 <path d="M194 114 L181 128 L187 132 L204 114 M275 116 L258 133 L265 136 L287 114" fill="#bddaff" opacity=".23" stroke="none"/>
 </g>`);
}
async function welcome(){
 const screen=$('#vi-entry'),form=$('#vi-entry form'),input=$('#entry-key'),note=$('#entry-note'),go=$('#entry-go');
 $('#entry-face').innerHTML=signInFace();
 let retry=false;
 async function probe(){
  go.disabled=true;note.textContent='Checking vault…';
  try{
   const status=await api('/api/chat/access');
   if(!status.locked)return true;
   retry=false;input.hidden=false;input.required=true;go.textContent='Unlock';
   note.textContent='';input.focus();
  }catch{
   retry=true;input.hidden=true;input.required=false;go.textContent='Try again';
   note.textContent='Vi Studio is not responding. Check the local server.';
  }
  go.disabled=false;return false
 }
 if(!await probe())await new Promise(resolve=>{
  form.onsubmit=async e=>{
   e.preventDefault();if(go.disabled)return;
   if(retry){if(await probe())resolve();return}
   go.disabled=true;input.disabled=true;go.textContent='Unlocking…';note.textContent='';
   try{
    await vaultRequest('unlock',input.value);
    input.value='';resolve()
   }catch(error){
    input.value='';input.disabled=false;go.disabled=false;go.textContent='Unlock';
    note.textContent=error.status===403?'Could not unlock. Check your vault password.':error.message;
    input.focus()
   }
  }
 });
 screen.remove();$('#app').hidden=false;
}
const meterValue=m=>{
 const s=String(m.value).trim(),num=s.match(/^(-?\d+(?:[.,]\d+)?)\s*([%°a-zA-Z/]+)?$/);
 if(!num)return null;
 const n=Number(num[1].replace(',','.')),k=m.label.toLowerCase().replace(/[^a-z0-9]+/g,' ');
 const suffix=(num[2]||'').toLowerCase();
 let unit=suffix||'',limit=0;
 if(suffix==='%'||(!suffix&&/percent|utilization|pct|usage$/.test(k))){unit='%';limit=100}
 else if(/temp|thermal/.test(k)||m.source==='temperatures'||suffix==='°c'||suffix==='°f'){unit=/^(?:°?f)$/.test(suffix)||(!suffix&&/ f$/.test(k))?'°F':'°C';limit=unit==='°C'?100:212}
 else{
  const match=k.match(/\b(gib|gb|mb|mib|tb|kb|mhz|ghz|rpm|watts|w|seconds|hours)\b/);
  unit=unit||(match?.[1]||(/power/.test(k)?'w':''));
  unit=({mib:'MiB',gib:'GiB',gb:'GB',mb:'MB',tb:'TB',kb:'KB',w:'W',watts:'W',rpm:'RPM',mhz:'MHz',ghz:'GHz',seconds:'s',hours:'h'})[unit]||unit
 }
 const title=m.label.replace(/_/g,' ').replace(/\b(cpu|gpu|ram|vram|r2d2|ssd)\b/gi,x=>x.toUpperCase()).replace(/\s+(gb|mb|tb|gib|mib|percent|pct|c|watts|mhz|rpm)$/i,'');
 return {n,unit,k,limit,title,source:m.source}
};
function meterScale(m,all){
 let max=m.limit;
 if(!max){
  const family=k=>k.replace(/\b(used|usage|total|free|available|limit|maximum|max|capacity|current|draw)\b/g,'').replace(/ +/g,' ').trim();
  const total=all.find(x=>x.source===m.source&&x.unit===m.unit&&family(x.k)===family(m.k)&&/\b(total|limit|max|capacity)\b/.test(x.k)&&x.n>0);
  max=total?.n||0;
 }
 const relative=!max;
 if(relative){
  const top=Math.max(1,...all.filter(x=>x.unit===m.unit&&!x.limit).map(x=>Math.abs(x.n)));
  const base=10**Math.floor(Math.log10(top));
  max=Math.ceil(top/base)*base;
 }
 const fraction=Math.max(0,Math.min(1,m.n/max));
 return {fraction,max,relative}
}
function gauge(m,scale){
 const f=scale.fraction,idx=Math.min(4,Math.floor(f*5));
 const tint=['#61e4ff','#69e7cd','#c4a0ff','#ffb45c','#ff7186'][idx];
 const label=m.title,unit=m.unit,cap=scale.max;
 const card=document.createElement('div');card.className='wt-gauge';
 card.style.setProperty('--level',(100*f).toFixed(2)+'%');card.style.setProperty('--tint',tint);
 card.innerHTML='<div class="wt-track" aria-hidden="true"><div></div></div><strong></strong><span></span><small></small>';
 card.querySelector('strong').textContent=String(m.n)+(unit==='%'?'':' ')+unit;
 card.querySelector('span').textContent=label;
 card.querySelector('small').textContent='0–'+Number(cap.toPrecision(5))+unit+(scale.relative?' · relative':'');
 card.title=label+' · '+card.querySelector('strong').textContent;
 return card
}
function watcherCards(all){
 const visible=[],temps=[];
 for(const m of all){
  if(/\btotal\b/.test(m.k)&&/\b(ram|vram|disk|r2d2|memory|storage)\b/.test(m.k))continue;
  if(m.source==='temperatures'){
   if(!/\b(fan|rpm|threshold|critical|crit|limit|high|low|max|min|trip|power|voltage|alarm|count)\b/.test(m.k)&&['°C','°F'].includes(m.unit)&&Number.isFinite(m.n))
    temps.push(m.unit==='°F'?(m.n-32)*5/9:m.n);
  }else visible.push(m);
 }
 if(temps.length)visible.push({source:'temperatures',title:'Average',unit:'°C',limit:100,k:'average',n:Math.round(10*temps.reduce((a,b)=>a+b,0)/temps.length)/10});
 return visible
}
function drawWatcher(data,host){
 const metrics=data.metrics||[],all=metrics.map(meterValue).filter(Boolean);
 const graph=document.createDocumentFragment();
 const legend=document.createElement('div');legend.className='wt-legend';legend.innerHTML='<span>LOW</span><i></i><span>HIGH</span>';graph.append(legend);
 function group(name,list,core=false){
  if(!list.length)return;
  const section=document.createElement('section'),title=document.createElement('h3'),bars=document.createElement('div');
  title.textContent=name;bars.className='wt-bars'+(core?' wt-cores':'');
  if(core)section.className='wt-cpu';list.forEach(m=>bars.append(gauge(m,meterScale(m,all))));section.append(title,bars);graph.append(section)
 }
 const cores=(data.logical_cpus||[]).map(c=>({title:'CPU '+c.index,n:c.load,unit:'%',limit:100,k:'cpu',source:'Linux'}));
 group('CPU · Logical processors',cores,true);
 const cards=watcherCards(all);
 const buckets=new Map();
 for(const m of cards){
  const key=m.source==='temperatures'?'Thermal sensors':m.source==='gpu'||/gpu|vram/.test(m.k)?'GPU':/disk|storage|r2d2/.test(m.k)?'Storage':/ram|memory/.test(m.k)?'Memory':'System';
  if(!buckets.has(key))buckets.set(key,[]);
  buckets.get(key).push(m)
 }
 for(const [name,items] of buckets)group(name,items);
 const foot=document.createElement('p');foot.className='wt-info';
 foot.textContent=[...metrics.filter(m=>m.source!=='temperatures'&&!meterValue(m)&&!/total/i.test(m.label)).map(m=>m.label+' · '+m.value),...(data.sampled_at?['Sampled '+data.sampled_at]:[])].join('   /   ');
 if(!cores.length&&!cards.length)foot.textContent='No readings available.';
 graph.append(foot);host.replaceChildren(graph)
}
const dockPrefs=(()=>{
 let mode='standard',height=260;
 try{
  const v=JSON.parse(localStorage.getItem('vi.dock')||'{}');
  if(['minimal','standard','expanded'].includes(v.mode))mode=v.mode;
  if(Number.isFinite(v.height))height=v.height
 }catch{}
 return {mode,height,save(){try{localStorage.setItem('vi.dock',JSON.stringify({height:this.height,mode:this.mode}))}catch{}}}
})();
let watcherBusy=false,watcherPrompt='',watchEpoch=0;
function shortReadings(data){
 const all=(data.metrics||[]).map(meterValue).filter(Boolean);
 const cards=watcherCards(all);
 const rows=[];
 for(const [name,re] of [['CPU',/\bcpu\b/],['GPU',/\bgpu\b/],['VRAM',/vram|gpu.*memory|memory.*gpu/],['RAM',/\bram\b|memory/],['Disk',/disk|storage/],['R2D2',/r2d2/],['Temp',/^average$/]]){
  const pool=cards.filter(m=>re.test(m.k)&&!(name==='RAM'&&/gpu|vram/.test(m.k))&&!(name==='Disk'&&/r2d2/.test(m.k))&&!(name==='GPU'&&/memory|vram|fan|power|temp/.test(m.k)));
  if(name==='CPU'&&!pool.length&&data.logical_cpus?.length){
   const f=data.logical_cpus.reduce((a,c)=>a+c.load,0)/data.logical_cpus.length/100;
   rows.push({label:'CPU',value:Math.round(f*100)+'%',f});continue
  }
  const m=pool.find(x=>x.unit==='%')||pool.find(x=>/used|free|available/.test(x.k))||(name==='Temp'?pool[0]:null);
  if(!m)continue;
  const scale=meterScale(m,all),free=/free|available/.test(m.k);
  let value=m.n+m.unit,f=scale.fraction,label=name;
  if(free&&scale.relative){label+=' free';f=0}
  else if(free){f=1-f;value=Math.round(f*100)+'%'}
  else if(!scale.relative&&m.unit!=='%'&&name!=='Temp')value=m.n+'/'+scale.max+m.unit;
  rows.push({label,value,f})
 }
 return rows
}
function dockStatus(message){
 $('#vi-strip').textContent=message;$('#watcher-content').textContent=message;
 $('#wt-ask').disabled=true;watcherPrompt=''
}
function reportWatcher(data){
 const rows=shortReadings(data),strip=$('#vi-strip');
 const summary=watcherCards((data.metrics||[]).map(meterValue).filter(Boolean)).map(m=>m.title+' '+m.n+m.unit);
 for(const cpu of data.logical_cpus||[])summary.push('CPU '+cpu.index+' '+cpu.load+'%');
 watcherPrompt=summary.length?'Analyze this performance snapshot. Explain likely bottlenecks and suggest safe next steps. Temperature is an average across sensors.\n'+summary.join(' · '):'';
 $('#wt-ask').disabled=!watcherPrompt;
 const key=rows.map(r=>r.label).join(',');
 if(!rows.length){strip.textContent='Watcher · Details';return}
 if(strip.children.length!==rows.length||strip.dataset.key!==key){
  strip.dataset.key=key;strip.replaceChildren();
  for(const row of rows){
   const el=document.createElement('span');el.innerHTML='<b></b><i></i><strong></strong>';el.firstChild.textContent=row.label;strip.append(el)
  }
 }
 rows.forEach(({value,f},i)=>{
  const el=strip.children[i];el.lastChild.textContent=value;
  el.style.setProperty('--fill',100*f+'%');el.style.setProperty('--tone',['#69dfff','#6deaca','#bea7ff','#ffbf75','#ff8294'][Math.min(4,Math.floor(f*5))])
 })
}
async function watcherSnapshot(){
 if(watcherBusy)return;
 const epoch=watchEpoch;watcherBusy=true;
 try{
  const data=await api('/api/watcher');
  if(epoch!==watchEpoch)return;
  if(data.status==='paused')dockStatus('Watcher paused');
  else if(data.status==='credential_missing')dockStatus('Watcher · Add Bridge key in Settings');
  else if(!data.metrics?.length&&!data.logical_cpus?.length)dockStatus('Watcher · No readings');
  else{drawWatcher(data,$('#watcher-content'));reportWatcher(data)}
 }catch(e){if(epoch===watchEpoch)dockStatus('Watcher · Unavailable')}
 finally{watcherBusy=false;if(epoch!==watchEpoch&&state.watcherTimer)watcherSnapshot()}
}
function watchTimer(){
 clearInterval(state.watcherTimer);
 state.watcherTimer=setInterval(()=>{if(!document.hidden)watcherSnapshot()},dockPrefs.mode==='expanded'?8000:15000)
}
function startWatcherPolling(){watchTimer();watcherSnapshot()}
function stopWatcherPolling(){watchEpoch++;clearInterval(state.watcherTimer);state.watcherTimer=null;dockStatus('Watcher paused')}
function dockSize(){
 const h=Math.min(Math.max(128,dockPrefs.height),Math.max(92,Math.min(innerHeight*.48,innerHeight-335)));
 $('#wt-detail').style.height=(dockPrefs.mode==='expanded'?h:0)+'px';
 $('#wt-grip').setAttribute('aria-valuenow',Math.round(h))
}
function dockMode(mode){
 const open=mode==='expanded';
 if(!open)$('#vi-dock').dataset.closed=mode;
 dockPrefs.mode=mode;dockPrefs.save();
 $('#vi-dock').dataset.mode=mode;$('#wt-detail').inert=!open;
 $('#watcher-open').setAttribute('aria-expanded',String(open));
 $('#watcher-open').title=open?'Collapse Watcher':'Expand Watcher';
 if($('#wt-mode'))$('#wt-mode').value=mode;
 dockSize();if(state.watcherTimer)watchTimer();
 if(open)watcherSnapshot()
}
function bindWatcher(){
 const grip=$('#wt-grip'),detail=$('#wt-detail');
 const collapse=()=>dockMode($('#vi-dock').dataset.closed||'standard');
 $('#watcher-open').onclick=()=>dockPrefs.mode==='expanded'?collapse():dockMode('expanded');
 $('#watcher-refresh').onclick=watcherSnapshot;
 $('#wt-ask').onclick=()=>{
  if(!watcherPrompt||state.sending||state.replaying)return;
  if(state.route!=='assistant')$('.nav-item[data-route="assistant"]').click();
  const field=$('#message-input');if(!field||field.value.trim()){toast('Finish your draft before adding a snapshot.');return}
  if(webOn)$('#vi-web')?.click();
  if(webOn){toast('Turn off web search first.');return}
  field.value=watcherPrompt;field.dispatchEvent(new Event('input',{bubbles:true}));collapse();field.focus();
  toast('Review the snapshot, then send it to the selected model.')
 };
 let drag;
 grip.onpointerdown=e=>{
  if(e.button!==0)return;
  drag={y:e.clientY,h:detail.offsetHeight};grip.setPointerCapture(e.pointerId);detail.classList.add('sizing')
 };
 grip.onpointermove=e=>{if(drag){dockPrefs.height=Math.max(128,Math.min(innerHeight*.48,drag.h+drag.y-e.clientY));dockSize()}};
 grip.onlostpointercapture=()=>{drag=null;detail.classList.remove('sizing');dockPrefs.save()};
 grip.ondblclick=()=>{dockPrefs.height=260;dockSize();dockPrefs.save()};
 grip.onkeydown=e=>{if(['ArrowUp','ArrowDown'].includes(e.key)){e.preventDefault();dockPrefs.height=Math.max(128,detail.offsetHeight+(e.key==='ArrowUp'?16:-16));dockSize();dockPrefs.save()}};
 window.addEventListener('resize',dockSize);
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&dockPrefs.mode==='expanded'&&!$('dialog[open]')&&$('#vx-log')?.hidden)collapse()});
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&state.watcherTimer)watcherSnapshot()});
 dockMode(dockPrefs.mode)
}
const logWindow=(()=>{
 let box=null,drag=null;
 const key='vi.logWindow.v2';
 const clip=(v,l,h)=>Math.max(l,Math.min(v,h));
 function restore(){
  try{
   const v=JSON.parse(localStorage.getItem(key));
   if(v&&['x','y','w','h'].every(k=>Number.isFinite(v[k])))box=v
  }catch{}
 }
 function persist(){
  try{if(box)localStorage.setItem(key,JSON.stringify(box));else localStorage.removeItem(key)}catch{}
 }
 function apply(){
  const p=$('#vx-log');if(!p||!box)return;
  const maxW=Math.max(1,innerWidth-12),maxH=Math.max(1,innerHeight-52);
  const w=clip(box.w,Math.min(230,maxW),maxW),h=clip(box.h,Math.min(142,maxH),maxH);
  const x=clip(box.x,6,innerWidth-w-6),y=clip(box.y,6,innerHeight-h-40);
  Object.assign(p.style,{width:w+'px',height:h+'px',left:x+'px',top:y+'px'});
 }
 function sync(){
  const p=$('#vx-log');if(!p)return;
  p.classList.toggle('free-log',!!box);
  if(box){
   if(p.parentNode!==document.body)document.body.append(p);
   apply()
  }else{
   for(const k of ['width','height','left','top'])p.style.removeProperty(k)
  }
 }
 function dock(){box=null;persist();sync();panels.update()}
 function boot(){
  const p=$('#vx-log'),bar=p.querySelector('header'),grip=bar.querySelector('b');
  bar.insertAdjacentHTML('beforeend','<button id="vx-reset" title="Reset size and dock" aria-label="Reset size and dock">↺</button>');
  $('#vx-reset').onclick=dock;grip.ondblclick=dock;
  grip.title='Drag to move · Double-click to dock';grip.tabIndex=0;
  grip.setAttribute('aria-label','Activity log. Arrow keys move. Shift and arrows resize. Home docks.');
  for(const dir of ['n','e','s','w','ne','nw','se','sw']){
   const handle=document.createElement('i');handle.dataset.edge=dir;handle.className='log-edge log-'+dir;handle.style.cursor=dir+'-resize';p.append(handle)
  }
  const pos=()=>{const r=p.getBoundingClientRect();return {x:r.left,y:r.top,w:r.width,h:r.height}};
  function change(b,dir,dx,dy){
   const mx=Math.max(1,innerWidth-12),my=Math.max(1,innerHeight-52);
   box={...b};
   if(dir==='move'){box.x+=dx;box.y+=dy}
   else{
    if(dir.includes('e'))box.w=clip(b.w+dx,Math.min(230,mx),innerWidth-b.x-6);
    if(dir.includes('s'))box.h=clip(b.h+dy,Math.min(142,my),innerHeight-b.y-40);
    if(dir.includes('w')){box.x=clip(b.x+dx,6,b.x+b.w-Math.min(230,mx));box.w=b.x+b.w-box.x}
    if(dir.includes('n')){box.y=clip(b.y+dy,6,b.y+b.h-Math.min(142,my));box.h=b.y+b.h-box.y}
   }
   if(!p.classList.contains('free-log')){sync();panels.update()}else apply()
  }
  p.addEventListener('pointerdown',e=>{
   const dir=e.target===grip?'move':e.target.dataset.edge;
   if(!dir||e.button!==0)return;
   drag={dir,b:pos(),x:e.clientX,y:e.clientY,id:e.pointerId};
   e.target.setPointerCapture(e.pointerId)
  });
  document.addEventListener('pointermove',e=>{
   if(!drag||drag.id!==e.pointerId)return;
   const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
   if(Math.abs(dx)+Math.abs(dy)<3)return;
   change(drag.b,drag.dir,dx,dy);
   if(!p.hasPointerCapture(e.pointerId)&&e.buttons)p.setPointerCapture(e.pointerId)
  });
  function end(e){if(drag&&e.pointerId===drag.id){drag=null;if(box){box=pos();persist()}}}
  document.addEventListener('pointerup',end);document.addEventListener('pointercancel',end);
  grip.onkeydown=e=>{
   if(e.key==='Home'){dock();return}
   const d={ArrowLeft:[-16,0],ArrowRight:[16,0],ArrowDown:[0,16],ArrowUp:[0,-16]}[e.key];if(!d)return;
   e.preventDefault();change(pos(),e.shiftKey?'se':'move',...d);box=pos();persist()
  };
  window.addEventListener('resize',apply);restore();sync()
 }
 return {boot,sync,free:()=>!!box}
})();
function bindGlobal(){document.addEventListener("keydown",e=>{if(e.key==="Escape"&&talkMode)endTalk()});document.addEventListener("visibilitychange",()=>{if(document.hidden)endTalk()});$$("[data-icon]").forEach(n=>n.innerHTML=art27[n.dataset.icon]?line27(n.dataset.icon):"•");document.addEventListener("click",e=>{const route=e.target.closest("[data-route]")?.dataset.route;if(route){if(state.route==="assistant"&&route!=="assistant"&&state.voiceMode!=="idle")cancelVoiceRecording();if(route==="settings"||route==="assistant"||["dashboard","writer","game-master","library"].includes(route)){state.route=route;render();$("#main-content").focus()}}const close=e.target.closest("[data-close-dialog]")?.dataset.closeDialog;if(close)$(`#${close}`).close()});document.addEventListener("visibilitychange",()=>{if(document.hidden){setOrbState("sleeping");if(state.voiceMode==="recording")stopVoiceRecording();if(state.audio&&!state.audio.paused)state.audio.pause()}else{setOrbState("idle");if(state.route==="assistant")loadChats()}})}

function setOrbState(value){viFx.set(value);for(const node of document.querySelectorAll("[data-orb]")){node.dataset.state=value;node.title=`Assistant ${value}`}const badge=$("#orb-state");if(badge)badge.textContent=value[0].toUpperCase()+value.slice(1)}
let playbackEpoch=0;
function stopAssistantAudio(){playbackEpoch++;document.querySelectorAll(".is-playing27").forEach(n=>n.classList.remove("is-playing27"));if(state.audio){const src=state.audio.src;state.audio.pause();state.audio.removeAttribute("src");state.audio.load();if(src.startsWith("blob:"))URL.revokeObjectURL(src);state.audio=null}setOrbState("idle")}
function attachAudioControls(node,message,toolbar){const text=message.content,modelId=message.model_id;const play=iconButton("listen","Read aloud","read-aloud"),progress=document.createElement("input"),speed=document.createElement("select"),stop=iconButton("stop","Stop playback","stop-audio");play.classList.add("audio-play-action");progress.type="range";progress.min="0";progress.max="100";progress.value="0";progress.setAttribute("aria-label","Audio playback progress");progress.title="Audio playback progress";speed.setAttribute("aria-label","Playback speed");speed.title="Playback speed";for(const value of ["0.75","1","1.25","1.5"]){const option=new Option(`${value}×`,value);option.selected=Number(state.voicePrefs.speed||1)===Number(value);speed.add(option)}let local=null;play.onclick=async()=>{if(state.audio&&state.audio===local&&!local.paused){local.pause();play.innerHTML=iconSvg("play");play.title="Resume playback";play.setAttribute("aria-label","Resume playback");setOrbState("idle");return}if(state.audio&&state.audio===local&&local.paused){await local.play();play.innerHTML=iconSvg("pause");play.title="Pause playback";play.setAttribute("aria-label","Pause playback");setOrbState("speaking");return}await playAssistantAudio(text,modelId,play,progress,speed)};stop.onclick=()=>{if(talkMode)endTalk();if(state.audio===local)stopAssistantAudio();if(local){local.pause();local.currentTime=0}play.innerHTML=iconSvg("listen");play.title="Read aloud";play.setAttribute("aria-label","Read aloud");progress.value="0"};speed.onchange=()=>{state.voicePrefs.speed=Number(speed.value);if(local)local.playbackRate=state.voicePrefs.speed;saveVoicePreferences().catch(e=>toast(e.message))};toolbar.append(play,progress,speed,stop);node._audioControls={getLocal:()=>local,setLocal:value=>{local=value}}}
async function playAssistantAudio(text,modelId,button=null,progress=null,speed=null){if(!text?.trim())return;stopAssistantAudio();const currentPlayback=playbackEpoch;setOrbState("speaking");const prefs=state.voicePrefs;const voice=(prefs.voices||{})[modelId]||state.voices[0]||"af_heart";try{const response=await fetch("/api/voice/speech",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({input:text.slice(0,20000),voice})});if(!response.ok){const data=await response.json().catch(()=>({}));throw Error(data.error?.message||"Kokoro is unavailable.")}const voiceBlob=await response.blob();if(currentPlayback!==playbackEpoch)return;const audio=new Audio(URL.createObjectURL(voiceBlob));state.audio=audio;viFx.track(audio,voiceBlob);const controlNode=button?.closest(".message")||[...document.querySelectorAll(".message.assistant")].at(-1);const control=controlNode?._audioControls;if(control)control.setLocal(audio);audio.playbackRate=Number(speed?.value||prefs.speed||1);audio.onplay=()=>{controlNode?.classList.add("is-playing27");viFx.log("Voice · Playback started");if(button){button.innerHTML=iconSvg("pause");button.title="Pause playback";button.setAttribute("aria-label","Pause playback");}setOrbState("speaking")};audio.onpause=()=>{if(button&&audio.currentTime<audio.duration){button.innerHTML=iconSvg("play");button.title="Resume playback";button.setAttribute("aria-label","Resume playback");}setOrbState("idle")};audio.ontimeupdate=()=>{if(progress&&audio.duration)progress.value=String(Math.round(audio.currentTime/audio.duration*100))};audio.onended=()=>{viFx.log("Voice · Playback finished");if(button){button.innerHTML=iconSvg("listen");button.title="Read aloud again";button.setAttribute("aria-label","Read aloud again");}progress&&(progress.value="100");URL.revokeObjectURL(audio.src);controlNode?.classList.remove("is-playing27");if(state.audio===audio&&currentPlayback===playbackEpoch){state.audio=null;setOrbState("idle");if(talkMode&&!button&&!document.hidden&&state.route==='assistant'&&state.voiceMode==='idle'&&!webOn)startVoiceRecording().then(()=>{if(state.voiceMode==='idle')endTalk()})}};if(progress)progress.oninput=()=>{if(audio.duration)audio.currentTime=audio.duration*Number(progress.value)/100};await audio.play()}catch(error){if(currentPlayback!==playbackEpoch)return;setOrbState("warning");endTalk();toast(`Voice playback unavailable: ${error.message}`)}}
function attachHistoricalAudio(){document.querySelectorAll(".message.assistant").forEach(node=>{const text=node.querySelector(".message-content")?.textContent;if(text&&!node.querySelector(".message-audio"))attachAudioControls(node,text,node.querySelector(".role")?.textContent)})}
async function loadKokoroVoices(){const select=$("#voice-select"),status=$("#voice-settings-status");try{const data=await api("/api/voice/voices");const values=data.voices||data.data||[];state.voices=values.map(v=>typeof v==="string"?v:v?.id||v?.name).filter(Boolean);select.replaceChildren(...state.voices.map(name=>new Option(name,name)));const model=$("#voice-assistant")?.value||state.model;select.value=state.voicePrefs.voices?.[model]||state.voices[0]||"";status.textContent=state.voices.length?`${state.voices.length} Kokoro voices available.`:"Kokoro returned no voices."}catch(error){select.replaceChildren(new Option("Voice service unavailable",""));status.textContent=`Kokoro is unavailable: ${error.message}`}}
function saveVoicePreferences(){return api("/api/settings",{method:"POST",body:JSON.stringify({voice_preferences:state.voicePrefs})})}
async function bindVoiceSettings(){const models=state.models||[];const assistantSelect=$("#voice-assistant");assistantSelect.replaceChildren(...models.map(m=>new Option(m.name,m.id)));if(!models.length)assistantSelect.add(new Option("No models loaded",""));assistantSelect.value=state.model||models[0]?.id||"";$("#voice-auto-play").checked=state.voicePrefs.auto_play===true;$("#voice-speed").value=String(state.voicePrefs.speed||1);assistantSelect.onchange=()=>{const model=assistantSelect.value;$("#voice-select").value=state.voicePrefs.voices?.[model]||state.voices[0]||""};$("#voice-select").onchange=async()=>{const model=assistantSelect.value;state.voicePrefs.voices={...(state.voicePrefs.voices||{}),[model]:$("#voice-select").value};try{await saveVoicePreferences()}catch(e){toast(e.message)}};$("#voice-auto-play").onchange=async()=>{state.voicePrefs.auto_play=$("#voice-auto-play").checked;try{await saveVoicePreferences()}catch(e){toast(e.message)}};$("#voice-speed").onchange=async()=>{state.voicePrefs.speed=Number($("#voice-speed").value);try{await saveVoicePreferences()}catch(e){toast(e.message)}};$("#voice-preview-button").onclick=()=>playAssistantAudio("Hello. This is a preview of the selected Vi Studio voice.",assistantSelect.value);loadKokoroVoices()}
function renderConnectionDiagnostics(payload){const host=$("#diagnostic-list"),items=payload.connections||{},labels={openwebui:"Open WebUI",ollama:"Ollama",vi_bridge:"Vi Bridge",kokoro:"Kokoro",whisper:"Whisper",vi_system_monitor:"Vi System Monitor",credential_storage:"Credential storage",selected_model:"Selected model",desktop_control:"Desktop control"};host.replaceChildren();for(const [key,label] of Object.entries(labels)){const item=items[key]||{status:"not_tested"},row=document.createElement("div"),dot=document.createElement("span"),name=document.createElement("span"),detail=document.createElement("small");row.className="diagnostic-row";dot.className=`diagnostic-dot ${["online","enabled","available"].includes(item.status)?"green":["error","unauthorized"].includes(item.status)?"red":["limited","unavailable","credential_missing"].includes(item.status)?"orange":"grey"}`;dot.setAttribute("aria-hidden","true");name.textContent=label;detail.textContent=key==="selected_model"&&item.id?`${item.id} · ${item.message||item.status}`:item.message||item.status.replaceAll("_"," ");row.append(dot,name,detail);host.append(row)}}
async function bindToolSettings(settings){const host=$("#tool-model-permissions"),modelSelect=$("#tool-model"),appSelect=$("#tool-application");let perms=settings.model_tool_permissions||{};host.replaceChildren();modelSelect.replaceChildren(...state.models.map(m=>new Option(m.name,m.id)));if(!state.models.length)modelSelect.add(new Option("Refresh models first",""));const viModels=state.models.filter(m=>["vi","vi (clone)"].includes(String(m.name).trim().toLocaleLowerCase())).map(m=>({id:m.id,name:m.name}));if(!settings.vi_permissions_initialized&&viModels.length===2){try{const granted=await api("/api/settings",{method:"POST",body:JSON.stringify({initialize_vi_permissions:true,vi_models:viModels})});perms=granted.model_tool_permissions||perms;state.modelToolPermissions=perms;settings.vi_permissions_initialized=granted.vi_permissions_initialized===true;settings.model_tool_permissions=perms}catch(e){toast(`Could not initialize Vi model permissions: ${e.message}`)}}const savedDesktopModel=settings.desktop_action_model||"";const preferredVi=viModels.find(m=>m.name.trim().toLocaleLowerCase()==="vi")?.id||"";modelSelect.value=state.models.some(m=>m.id===savedDesktopModel)?savedDesktopModel:preferredVi;if(!modelSelect.value&&savedDesktopModel)modelSelect.add(new Option(`${savedDesktopModel} (unavailable)`,savedDesktopModel));if(!modelSelect.value&&!preferredVi)modelSelect.add(new Option("Select a model",""));if(!settings.desktop_action_model&&preferredVi){try{await api("/api/settings",{method:"POST",body:JSON.stringify({desktop_action_model:preferredVi})});settings.desktop_action_model=preferredVi}catch(e){toast(`Could not save the default desktop model: ${e.message}`)}}modelSelect.onchange=async()=>{try{await api("/api/settings",{method:"POST",body:JSON.stringify({desktop_action_model:modelSelect.value})});settings.desktop_action_model=modelSelect.value;toast("Desktop action model saved.")}catch(e){toast(e.message);modelSelect.value=settings.desktop_action_model||preferredVi}};for(const model of state.models){const row=document.createElement("div");row.className="tool-permission-row";const title=document.createElement("strong");title.textContent=model.name;const monitor=document.createElement("label"),monitorInput=document.createElement("input");monitorInput.type="checkbox";monitorInput.checked=perms[model.id]?.system_monitor===true;monitor.append(monitorInput,document.createTextNode(" System monitoring"));const actions=document.createElement("label"),actionsInput=document.createElement("input");actionsInput.type="checkbox";actionsInput.checked=perms[model.id]?.application_control===true;actions.append(actionsInput,document.createTextNode(" Application control"));const save=async()=>{const next={...(settings.model_tool_permissions||{}),[model.id]:{system_monitor:monitorInput.checked,application_control:actionsInput.checked}};try{const saved=await api("/api/settings",{method:"POST",body:JSON.stringify({model_tool_permissions:next})});settings.model_tool_permissions=saved.model_tool_permissions;state.modelToolPermissions=saved.model_tool_permissions;toast("Model tool permissions saved.")}catch(e){toast(e.message)}};monitorInput.onchange=save;actionsInput.onchange=save;row.append(title,monitor,actions);host.append(row)}$("#tools-refresh").onclick=async()=>{if(vaultClosed(settings)){$("#vault-notice button")?.click();return}try{const data=await api("/api/tools");appSelect.replaceChildren(...data.applications.map(a=>new Option(`${a.name} · ${a.permission}`,a.id)));const toolText=data.openwebui_tools.map(t=>t.id).join(", ")||"No Open WebUI tools found";const legacyStatus=data.status.openwebui_tools==="online"?(data.legacy_monitor_available?"available":"not found in tool list"):`could not be checked (${data.status.openwebui_tools})`;$("#tools-status").textContent=`Open WebUI tools: ${toolText}. Vi Bridge: ${data.status.bridge}. Legacy monitor tool: ${legacyStatus}. ${data.applications.length} applications listed.`;setOrbState("idle")}catch(e){$("#tools-status").textContent=`Tool refresh failed: ${e.message}`}};$("#tools-test").onclick=async()=>{const host=$("#diagnostic-list");if(vaultClosed(settings)){host.replaceChildren();$("#tools-status").textContent="Vault locked. Unlock before testing saved credentials.";$("#vault-notice button")?.click();return}host.innerHTML="<div class=\"empty-state\">Testing local connections…</div>";try{const data=await api("/api/tools/test",{method:"POST",body:JSON.stringify({})});renderConnectionDiagnostics(data);$("#tools-status").textContent="Connection test completed. Credentials are never shown.";setOrbState(Object.values(data.connections||{}).some(v=>["error","unavailable","unauthorized"].includes(v.status))?"warning":"idle")}catch(e){host.textContent=`Connection test failed: ${e.message}`;setOrbState("error")}};for(const [id,action] of [["app-open","open"],["app-close","close"]])$("#"+id).onclick=async()=>{const modelId=modelSelect.value,appId=appSelect.value;if(!modelId||!appId){toast("Select a model and an available application first.");return}if(settings.model_tool_permissions?.[modelId]?.application_control!==true){toast("Enable application control for this model first.");return}if(!await confirmAction(`${action==="open"?"Open":"Close"} application?`,`Send a ${action} request to Vi Bridge for ${appSelect.selectedOptions[0]?.textContent}?`))return;setOrbState("executing");try{const result=await api("/api/tools/application",{method:"POST",body:JSON.stringify({model_id:modelId,app_id:appId,action})});viFx.action({action,application:result.application});$("#app-action-status").textContent=`Vi Bridge confirmed the ${action} request for ${result.application}.`;setOrbState("idle")}catch(e){$("#app-action-status").textContent=`Action failed: ${e.message}`;setOrbState("error")}}}
function bindVoiceRecorder(){const button=$("#voice-record");if(!button)return;const release=e=>{if(state.heldPointer!==e.pointerId)return;state.heldPointer=null;const held=performance.now()-state.holdStarted;if(state.gestureStarted&&held>=350&&state.voiceMode==="recording")stopVoiceRecording();else if(state.gestureStarted&&held>=350&&state.voiceMode==="starting")state.stopOnStart=true;else if(!state.gestureStarted&&state.voiceMode==="recording")stopVoiceRecording();state.gestureStarted=false};button.onpointerdown=e=>{if(e.button!==0)return;e.preventDefault();state.heldPointer=e.pointerId;state.holdStarted=performance.now();state.gestureStarted=state.voiceMode==="idle";if(state.voiceMode==="idle")startVoiceRecording();else if(state.voiceMode==="recording")state.gestureStarted=false};button.onpointerup=release;window.onpointerup=release;window.onpointercancel=e=>{if(state.heldPointer===e.pointerId){state.heldPointer=null;if(state.voiceMode==="recording")stopVoiceRecording()}};button.onclick=e=>{if(e.detail!==0)return;if(state.voiceMode==="idle")startVoiceRecording();else if(state.voiceMode==="recording")stopVoiceRecording()};$("#voice-stop").onclick=stopVoiceRecording;$("#voice-cancel").onclick=cancelVoiceRecording;$("#voice-transcribe").onclick=()=>transcribeVoice(false);$("#voice-send").onclick=()=>state.voiceMode==="preview"?transcribeVoice(true):sendVoiceTranscript()}
async function startVoiceRecording(){if(state.voiceMode!=="idle"||!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder){toast("Voice recording is not supported in this browser context.");return}const session=++state.voiceSession;stopAssistantAudio();state.voiceMode="starting";state.voiceChunks=[];state.recordingCancelled=false;state.stopOnStart=false;$("#voice-transcript").value="";$("#voice-transcript-wrap").hidden=true;$("#voice-send").disabled=false;$("#voice-transcribe").disabled=false;$("#voice-send").textContent="Transcribe & Send";$("#voice-send").onclick=()=>state.voiceMode==="preview"?transcribeVoice(true):sendVoiceTranscript();$("#voice-panel").hidden=false;$("#composer").classList.add("voice-recording");$("#voice-state").textContent="Requesting microphone permission…";try{const stream=await navigator.mediaDevices.getUserMedia({audio:true});if(session!==state.voiceSession){stream.getTracks().forEach(t=>t.stop());return}state.micStream=stream;state.audioContext=new AudioContext();await state.audioContext.resume();if(session!==state.voiceSession)return;const analyser=state.audioContext.createAnalyser();analyser.fftSize=512;state.audioContext.createMediaStreamSource(state.micStream).connect(analyser);const values=new Uint8Array(analyser.fftSize),canvas=$("#voice-waveform"),ctx=canvas.getContext("2d");state.recorder=new MediaRecorder(state.micStream);state.recorder.ondataavailable=event=>{if(event.data.size)state.voiceChunks.push(event.data)};state.recorder.onstop=()=>{if(session!==state.voiceSession)return;releaseMicResources();if(state.recordingCancelled||session!==state.voiceSession){return}if(!state.voiceChunks.length){cancelVoiceRecording();return}const blob=new Blob(state.voiceChunks,{type:state.recorder.mimeType||"audio/webm"});if(state.voiceUrl)URL.revokeObjectURL(state.voiceUrl);state.voiceUrl=URL.createObjectURL(blob);$("#voice-preview").src=state.voiceUrl;$("#voice-preview").hidden=false;$("#voice-state").textContent="Preview recording";$("#voice-stop").hidden=true;$("#voice-transcribe").hidden=false;$("#voice-send").hidden=false;state.voiceMode="preview";setOrbState("idle");if(talkMode)transcribeVoice(false)};state.recorder.onerror=()=>{releaseMicResources();state.voiceStateError=true;state.voiceMode="idle";$("#voice-state").textContent="Recording failed. Check microphone permissions.";setOrbState("error")};state.recorder.start(200);state.voiceStarted=performance.now();state.voiceMode="recording";$("#voice-state").textContent="Recording · hold to preview or click once for hands-free recording";$("#voice-stop").hidden=false;$("#voice-transcribe").hidden=true;$("#voice-send").hidden=true;setOrbState("listening");if(state.stopOnStart)stopVoiceRecording();const draw=()=>{if(state.voiceMode!=="recording")return;analyser.getByteTimeDomainData(values);ctx.clearRect(0,0,canvas.width,canvas.height);ctx.strokeStyle="#71b8ff";ctx.lineWidth=2;ctx.beginPath();for(let i=0;i<values.length;i++){const x=i*canvas.width/values.length,y=values[i]/255*canvas.height;i?ctx.lineTo(x,y):ctx.moveTo(x,y)}ctx.stroke();const seconds=Math.floor((performance.now()-state.voiceStarted)/1000);$("#voice-duration").textContent=`${String(Math.floor(seconds/60)).padStart(2,"0")}:${String(seconds%60).padStart(2,"0")}`;state.voiceFrame=requestAnimationFrame(draw)};draw()}catch(error){if(session!==state.voiceSession)return;releaseMicResources();state.voiceMode="idle";$("#voice-state").textContent=error.name==="NotAllowedError"?"Microphone permission denied. Allow microphone access for Brave and reload Vi Studio.":error.name==="NotFoundError"?"No microphone was found.":`Microphone unavailable: ${error.message}`;setOrbState("error")}}
function releaseMicResources(){cancelAnimationFrame(state.voiceFrame);if(state.micStream){state.micStream.getTracks().forEach(track=>track.stop());state.micStream=null}if(state.audioContext){state.audioContext.close().catch(()=>{});state.audioContext=null}}
function stopVoiceRecording(){if(state.voiceMode==="starting")return;if(state.voiceMode!=="recording")return;state.voiceMode="stopping";$("#voice-stop").disabled=true;state.recorder.stop();$("#voice-stop").disabled=false}
function cancelVoiceRecording(){state.recordingCancelled=true;state.voiceSession++;if(state.recorder&&["recording","starting","stopping"].includes(state.voiceMode)){state.voiceMode="cancelled";try{if(state.recorder.state!=="inactive")state.recorder.stop()}catch{}releaseMicResources()}state.voiceMode="idle";state.voiceChunks=[];releaseMicResources();if(state.voiceUrl){URL.revokeObjectURL(state.voiceUrl);state.voiceUrl=null}$("#voice-panel").hidden=true;$("#voice-preview").pause();$("#voice-preview").removeAttribute("src");$("#voice-preview").hidden=true;$("#composer").classList.remove("voice-recording");setOrbState("idle")}
async function transcribeVoice(sendAfter){const activeTurn=state.voiceSession;if(!state.voiceUrl)return;const button=$("#voice-transcribe");button.disabled=true;$("#voice-send").disabled=true;$("#voice-state").textContent="Transcribing with local Open WebUI Whisper…";try{const fd=new FormData();fd.append("file",await(await fetch(state.voiceUrl)).blob(),"recording.webm");const response=await fetch("/api/voice/transcribe",{method:"POST",body:fd});const data=await response.json();if(activeTurn!==state.voiceSession)return;if(!response.ok)throw Error(data.error?.message||"Whisper transcription failed.");$("#voice-transcript").value=(data.text||"").trim();if(!$("#voice-transcript").value)throw Error("No speech was detected.");viFx.log("Whisper · Transcript ready");$("#voice-transcript-wrap").hidden=false;$("#voice-state").textContent="Review or edit the transcription before sending.";state.voiceMode="transcribed";$("#voice-send").disabled=false;$("#voice-send").textContent="Send transcript";$("#voice-send").onclick=sendVoiceTranscript;if(sendAfter)await sendVoiceTranscript()}catch(error){if(activeTurn!==state.voiceSession)return;$("#voice-state").textContent=`Transcription failed: ${error.message}`;button.disabled=false;$("#voice-send").disabled=false}}
async function sendVoiceTranscript(){const text=$("#voice-transcript").value.trim();if(!text){toast("Transcribe the recording or enter its text first.");return}cancelVoiceRecording();$("#message-input").value=text;await sendMessage(new Event("submit",{cancelable:true}))}

const viFx=(()=>{
let mode='idle',emotion='',timer,rows=[],filter='activity',lastRoute='',small=false;
const health=new Map(),levels=new WeakMap();
const el=id=>document.getElementById(id);
function draw(){
 const list=el('vx-list');if(!list)return;
 const items=rows.filter(x=>filter==='errors'?x.bad:filter==='technical'?x.tech:!x.tech||x.bad);
 list.textContent=items.length?'':'No events';
 for(const item of items.slice().reverse()){
 const line=document.createElement('div');const stamp=document.createElement('time');stamp.textContent=item.text.slice(0,8);line.append(stamp,document.createTextNode(item.text.slice(10)));if(item.bad)line.className='vx-bad';list.append(line);
 }
}
function log(label,bad=false,tech=false){
 rows.push({text:new Date().toTimeString().slice(0,8)+'  '+label,bad,tech});
 if(rows.length>150)rows.shift();
 try{sessionStorage.setItem('vi.events.13',JSON.stringify(rows))}catch{}
 if(el('vx-log')&&!el('vx-log').hidden)draw();
 if(bad)el('vx-toggle')?.classList.add('vx-bad');
}
function boot(){
 if(el('vx-log'))return;
 try{small=localStorage.getItem('vi.hidePortrait')==='true'}catch{}
 try{rows=JSON.parse(sessionStorage.getItem('vi.events.13')||'[]').filter(i=>typeof i?.text==='string').slice(-150)}catch{rows=[]}
 document.querySelector('.status-app').outerHTML='<button id="vx-toggle" aria-expanded="false" aria-controls="vx-log">≡ &nbsp; Activity log ⌃</button>';
 document.body.insertAdjacentHTML('beforeend','<section hidden id="vx-log" aria-label="Activity log"><header><b>Activity log</b><select id="vx-filter" aria-label="Log view"><option value="activity">Activity</option><option value="errors">Errors only</option><option value="technical">Technical</option></select><button id="vx-copy">Copy</button><button id="vx-clear">Clear</button><button id="vx-hide" aria-label="Collapse log">'+iconSvg('down')+'</button></header><div id="vx-list" tabindex="0"></div></section>');
 mountActivityPrompts(el('vx-log'));
 const toggle=()=>{const p=el('vx-log'),b=el('vx-toggle');p.hidden=!p.hidden;logWindow.sync();b.textContent=p.hidden?'≡  Activity log ⌃':'≡  Activity log ⌄';panels.update();b.setAttribute('aria-expanded',String(!p.hidden));b.classList.remove('vx-bad');if(!p.hidden)draw();else b.focus()};
 el('vx-toggle').onclick=el('vx-hide').onclick=toggle;
 el('vx-filter').onchange=e=>{filter=e.target.value;draw()};
 el('vx-copy').onclick=async e=>{const b=e.currentTarget;try{await navigator.clipboard.writeText(Array.from(el('vx-list').children,x=>x.firstChild.textContent+'  '+x.lastChild.textContent).join('\n'));b.textContent='Copied'}catch{b.textContent='Copy failed'}setTimeout(()=>b.textContent='Copy',1500)};
 el('vx-clear').onclick=()=>{rows=[];log('Log cleared')};
 window.addEventListener('keydown',e=>{if(e.key==='Escape'&&!el('vx-log').hidden)toggle()});
 window.addEventListener('error',()=>log('Interface error',true));
 window.addEventListener('unhandledrejection',()=>log('Unhandled task failure',true));
 const request=window.fetch.bind(window);
 window.fetch=async(...args)=>{
 let path='';
 try{const u=new URL(args[0]?.url||args[0],location.href);if(u.origin===location.origin&&u.pathname.startsWith('/api/'))path=u.pathname}catch{}
 if(!path)return request(...args);
 const category=['health','watcher','system','gpu','bridge','applications','desktop','chat','chats','models','voice','tools','settings','vault','build'].find(k=>path.split('/').includes(k))||'service';
 const label=({'/api/voice/speech':'Speech synthesis','/api/voice/transcribe':'Transcription','/api/tools/application':'Desktop request','/api/tools/test':'Connection test','/api/chat/web-stream':'Web search','/api/chat/stream':'Chat stream'})[path]||category[0].toUpperCase()+category.slice(1);
 const start=performance.now();
 try{const r=await request(...args);
 if(health.get(category)!==r.status||!['watcher','health'].includes(category)){
 const hint=({401:'Check credentials',403:'Check permissions',404:'Resource not found',409:'Conflicting change',428:'Check vault or Open WebUI key',429:'Rate limit reached',503:'Service unavailable'})[r.status];
 log(label+' · HTTP '+r.status+' · '+Math.round(performance.now()-start)+' ms'+(hint?' · '+hint:''),!r.ok,true);
 }
 if(r.ok&&health.get(category)>=400)log(label+' · Connection restored');
 if(r.ok&&path==='/api/chats'&&r.status===201)log('New conversation created');
 if(r.ok&&path==='/api/tools/test')log('Connection checks completed · See Settings for results');
 health.set(category,r.status);return r
 }catch(e){if(e.name!=='AbortError')log(label+' · Connection failed',true);throw e}
 };
 log('Vi Studio started');
}
function route(){
 if(lastRoute===state.route)return;
 lastRoute=state.route;
 if(['dashboard','assistant','library','settings','writer','game-master'].includes(lastRoute))log('View · '+lastRoute,false,true);
}
function refresh(){
 const box=el('vx-face');if(!box)return;
 box.dataset.mode=mode;box.dataset.mood=emotion;
 const label=mode==='idle'&&emotion?emotion:mode;el('vx-state').textContent=label[0].toUpperCase()+label.slice(1);
}
function set(v){
 if(mode!==v&&['idle','speaking','thinking','listening','sleeping','executing','error'].includes(v)){
 mode=v;if(v==='thinking')emotion='';if(v==='listening')log('Microphone · Recording started');else if(v==='error')log('Assistant operation failed · Check the latest error',true);refresh()
 }
}
function feel(t){
 emotion=/sorry|unavailable|failed|désolé|impossible/i.test(t)?'concerned':/\?\s*$/.test(t)?'curious':/great|happy|perfect|merci|parfait|glad|excellent|avec plaisir|!/.test(t.toLowerCase())?'happy':'';
 refresh();clearTimeout(timer);timer=setTimeout(()=>{emotion='';refresh()},9500)
}
async function track(audio,blob){
 const lip=()=>{const mouth=el('vx-mouth');if(!mouth)return;
 const power=levels.get(audio)?.[Math.floor(audio.currentTime*25)]??Math.abs(Math.sin(audio.currentTime*14));
 mouth.setAttribute('ry',audio.paused||audio.ended?1:1+power*6)};
 let tick;audio.addEventListener('playing',()=>{clearInterval(tick);tick=setInterval(lip,40)});
 const stop=()=>{clearInterval(tick);lip()};audio.addEventListener('pause',stop);audio.addEventListener('ended',stop);
 try{if(blob.size>12000000)return;
 const ctx=new OfflineAudioContext(1,1,16000),buf=await ctx.decodeAudioData(await blob.arrayBuffer()),d=buf.getChannelData(0),a=[];
 for(let i=0;i<d.length;i+=640){let sum=0;for(let j=i;j<Math.min(i+640,d.length);j+=4)sum+=d[j]*d[j];a.push(Math.min(1,Math.sqrt(sum/160)*7))}
 levels.set(audio,a)
 }catch{}
}
function mount(){
 if(el('vx-face'))return;
 el('chat-messages').insertAdjacentHTML('beforebegin',portrait);
 const compact=()=>{el('vx-face').classList.toggle('vx-small',small);el('vx-size').textContent=small?'Show portrait':'';el('vx-size').title=small?'Show portrait':'Hide portrait';el('vx-size').setAttribute('aria-label',el('vx-size').title);el('vx-size').setAttribute('aria-expanded',String(!small))};
 el('vx-size').onclick=()=>{small=!small;try{localStorage.setItem("vi.hidePortrait",String(small))}catch{}compact()};compact();refresh();conversationFit.start();
}
const portrait=`<div id="vx-face"><span id="vx-state"></span><button id="vx-size"></button>
<svg viewBox="0 0 480 260" aria-hidden="true">
<defs>
<linearGradient id="vxHair" x2="1" y2=".35"><stop stop-color="#59fff9"/><stop offset=".23" stop-color="#4978ce"/><stop offset=".54" stop-color="#312564"/><stop offset=".89" stop-color="#a577fb"/><stop offset="1" stop-color="#ffaffe"/></linearGradient>
<linearGradient id="vxSkin" x2="1" y2=".24"><stop stop-color="#62ffff"/><stop offset=".35" stop-color="#a2c6fc"/><stop offset=".7" stop-color="#db9cf6"/><stop offset="1" stop-color="#8752d2"/></linearGradient>
<radialGradient id="vxEye"><stop stop-color="#171438"/><stop offset=".5" stop-color="#302371"/><stop offset=".85" stop-color="#43faff"/><stop offset="1" stop-color="#36205a"/></radialGradient>
<g id="vxEyeShape"><path d="M-23 -4Q-4 -21 19 1Q-1 18 -23 -4" fill="#ecfaff"/><circle r="10" cy="-2" fill="url(#vxEye)"/><circle r="5" cy="-3" fill="#14132f"/><circle r="3" cx="-4" cy="-6" fill="white"/><path d="M-30 -11L-22 -9Q0 -21 20 2Q-4 -15 -21 -1Z" fill="#19173e"/></g>
</defs>
<g fill="none" stroke="#81faff" opacity=".45"><circle cx="240" cy="142" r="127" stroke-dasharray="85 10 5 7"/><circle cx="240" cy="142" r="139" stroke-dasharray="1 6"/><path d="M0 139H92m296 0h92M55 132h30m310 0h30"/></g>
<g id="vx-head">
<path fill="url(#vxHair)" stroke="#82f7ff" d="M116 290Q137 202 142 101Q149 2 241 6Q335 5 338 118L364 290Z"/>
<path fill="#221d56" d="M155 264L180 63H303L327 268Z"/>
<path fill="url(#vxSkin)" d="M211 181L207 220Q202 232 145 242Q117 249 102 282H386Q363 245 329 240Q274 233 272 216L267 181Z"/>
<path fill="#572978" opacity=".66" d="M210 186L270 185L270 209L212 232Z"/>
<path fill="url(#vxSkin)" stroke="#473175" d="M168 97Q162 162 188 181Q225 214 241 213Q256 211 292 181Q316 158 311 87L290 49L189 52Z"/>
<g fill="none" stroke="#442358" stroke-width="3" stroke-linecap="round"><path class="vx-brow" d="M181 102Q199 92 221 103"/><path class="vx-brow" d="M259 103Q278 92 297 101"/></g>
<g id="vx-eyes"><use href="#vxEyeShape" x="202" y="126"/><use href="#vxEyeShape" transform="translate(278 126) scale(-1 1)"/></g>
<path d="M239 136L233 155L242 158" fill="#7753bc" opacity=".65"/>
<path d="M242 139L239 152" stroke="#dbffff" stroke-width="2"/>
<path d="M220 174Q235 168 240 171Q246 168 260 174Q241 192 220 174" fill="#a34499"/>
<ellipse id="vx-mouth" cx="240" cy="175" rx="16" ry="1" fill="#402054"/>
<path id="vx-smile" d="M219 171Q240 185 261 171" fill="none" stroke="#581c60" stroke-width="2"/>
<path d="M234 180h11" stroke="#ffe0ff" stroke-width="2"/>
<path fill="url(#vxHair)" stroke="#adfaff" d="M142 267Q149 182 147 115Q139 14 236 9Q330 4 333 101L352 265L301 255Q317 145 295 76L291 88L263 87L257 55L257 87L195 88L194 70Q174 117 181 260Z"/>
<g fill="none" stroke="#cefdff" opacity=".4">
${Array.from({length:14},(_,i)=>'<path d="M'+(218+i*3)+' 14 Q'+(152+i*2)+' 39 '+(146+i*2.35)+' 256 M'+(250-i*2)+' 14 Q'+(319-i*2)+' 29 '+(348-i*3)+' 255"/>').join('')}
${Array.from({length:15},(_,i)=>'<path d="M'+(228+i*1.6)+' 13 Q'+(210+i*4)+' 30 '+(195+i*6.8)+' 85"/>').join('')}
</g><path d="M156 86Q169 27 221 16M326 119L339 234" stroke="#bcffff" fill="none" stroke-width="3"/>
<g id="vx-necklace"><path d="M209 218Q238 239 274 218L277 231Q242 250 205 232Z" fill="#302456"/><path d="M233 233L240 244L247 233Z" fill="#74ffff"/></g>
</g></svg></div>`;
function name(v){return String(v||'').replace(/[^a-zA-Z0-9 ._():/-]/g,'').slice(0,48)}
function action(a){if(['open','close'].includes(a?.action))log('Vi Bridge · '+a.action+' request accepted · '+name(a.application))}
return {boot,route,set,feel,track,mount,log,name,action,portrait}
})();

const conversationFit=(()=>{
 let size,changes;
 function stop(){size?.disconnect();changes?.disconnect()}
 function start(){
  stop();
  const host=document.getElementById('chat-messages'),face=document.getElementById('vx-face');
  if(!host||!face||!window.ResizeObserver)return;
  function fit(){
   const first=host.firstElementChild,last=host.lastElementChild;
   let rise=0;
   if(first?.matches('.message.user')&&host.childElementCount<=2&&host.clientWidth>=450&&face.offsetHeight>40){
    const status=document.getElementById('vx-state');
    const space=first.getBoundingClientRect().left-status.getBoundingClientRect().right;
    face.style.setProperty('--wave-end',Math.max(0,space-18)+'px');
    if(space>18){
     const height=face.offsetHeight;
     const limit=Math.min(height,first.offsetHeight);
     const needed=last.getBoundingClientRect().bottom-first.getBoundingClientRect().top+24;
     const available=host.clientHeight+parseFloat(getComputedStyle(host).marginTop);
     if(needed<=available+limit-2)rise=limit;
    }
   }
   if(!rise)face.style.setProperty('--wave-end','36cqw');const margin=(-rise)+'px';
   if(host.style.marginTop!==margin)host.style.marginTop=margin;
  }
  size=new ResizeObserver(fit);
  function observe(){
   size.disconnect();size.observe(host);size.observe(face);size.observe(document.getElementById('vx-state'));
   if(host.childElementCount<=2)for(const m of host.children)size.observe(m);
   fit();
  }
  changes=new MutationObserver(observe);changes.observe(host,{childList:true});
  observe();
 }
 return {start,stop}
})();

const panels=(()=>{
 const get=(k,d)=>{try{return localStorage.getItem('vi14.'+k)??d}catch{return d}};
 const save=(k,v)=>{try{localStorage.setItem('vi14.'+k,String(v))}catch{}};
 const narrow=globalThis.matchMedia?matchMedia('(max-width: 760px)'):{matches:false};
 let menu=get('menu',globalThis.innerWidth>1050?'1':'0')==='1',history=get('history','1')==='1',mobile=false;
 function rail(){
  $('#app').classList.toggle('folded',!menu);
  const a=$('.brand');a.setAttribute('aria-expanded',String(menu));a.title=menu?'Collapse navigation':'Expand navigation';a.setAttribute('aria-label',a.title)
 }
 function update(){
  const layout=$('#assistant-layout'),panel=$('#vx-log'),btn=$('#vi-history');
  if(!btn)return;
  btn.hidden=!layout;
  if(!layout)return;
  const head=layout.querySelector('.vi-chat-actions');
  if(head&&btn.parentNode!==head)head.append(btn);
  if(panel&&!logWindow.free()&&panel.parentNode!==layout)layout.append(panel);
  const log=panel&&!panel.hidden;
  const show=narrow.matches?mobile:history;
  const fold=$('#vi-fold');
  if(fold)fold.onclick=()=>btn.click();
  btn.setAttribute('aria-controls','vi-history-panel');
  layout.classList.toggle('history-open',show);
  layout.classList.toggle('log-up',!!log&&!logWindow.free());
  btn.setAttribute('aria-expanded',String(show));btn.title=show?'Hide chat history':'Show chat history';
  btn.setAttribute('aria-label',btn.title);
 }
 function before(){conversationFit.stop();
  const btn=$('#vi-history');if(btn){btn.hidden=true;$('.topbar-actions').prepend(btn)}
  const p=$('#vx-log');if(p&&p.parentNode!==document.body)document.body.append(p);
 }
 function boot(){
  
  const a=$('.brand');a.removeAttribute('href');a.tabIndex=0;a.setAttribute('role','button');a.setAttribute('aria-controls','primary-nav');
  a.onclick=()=>{menu=!menu;save('menu',menu?1:0);rail()};
  a.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();a.click()}};
  $('.rail').addEventListener('click',e=>{if(innerWidth<=1050&&e.target.closest('[data-route]')){menu=false;rail()}});
  rail();
  $('.topbar-actions').insertAdjacentHTML('afterbegin','<button id="vi-history" type="button" hidden><svg width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><rect x="2" y="3" width="16" height="14" rx="2"/><path d="M12 3v14"/></svg><span>History</span></button>');
  $('#vi-history').onclick=()=>{
   if(narrow.matches)mobile=!mobile;
   else{history=!history;save('history',history?1:0)}
   update();$('#vi-history').focus()
  };
  narrow.addEventListener('change',()=>{mobile=false;update()});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&narrow.matches){mobile=false;menu=false;rail();update()}});

 }
 return {boot,before,update}
})();

function vaultClosed(s){
 return s.credential_storage_mode==='encrypted_vault'&&s.encrypted_vault?.exists&&!s.encrypted_vault.unlocked
}
function vaultNotice(s){
 const slot=$('#vault-notice');
 if(!slot)return;
 slot.hidden=!vaultClosed(s);
 if(slot.hidden)return;
 slot.querySelector('button').onclick=()=>{
  const field=$('#vault-password');
  if(field){field.scrollIntoView({block:'center'});field.focus({preventScroll:true})}
 };
}
async function requestModels(show=false){
 try{
  const s=await api('/api/settings');
  if(vaultClosed(s)||s.openwebui_credential_saved===false){
   state.models=[];updateModelSelects();
   const msg=vaultClosed(s)?'Vault locked. Unlock it to load models.':'Open WebUI key unavailable. Check Settings.';
   if(show)toast(msg);
   if($('#model-summary'))$('#model-summary').textContent=msg;
   if(state.route==='assistant')await checkAccess();
   return null
  }
  return await refreshModels(show)
 }catch(e){
  if(e.status===428&&state.route==='assistant')await checkAccess().catch(()=>{});
  if(show)toast(e.status===428?'Check your vault and Open WebUI key in Settings.':e.message);
  return null
 }
}
function installErrorClose(){
 const panel=$('#startup-error');
 if(!panel||panel.querySelector('button'))return;
 const close=document.createElement('button');close.type='button';close.className='button secondary';close.textContent='Dismiss';
 close.onclick=()=>{panel.hidden=true};panel.append(close);
}

const serviceUI=(()=>{
 let last=null,timer,tab;
 const names=['Ollama','Open WebUI','Kokoro','Vi Bridge'];
 const card=`<section class="card vi-search-settings" id="ops-card"><span class="eyebrow">Smart Launcher</span><h2>Local services</h2><div id="ops-list"></div><p>Whisper uses Open WebUI. Check transcription in Test connections.</p>
 <div class="ops-buttons"><button data-op="check">Check</button><button data-op="retry">Start missing</button><button data-op="choose">Choose Bridge launcher</button></div>
 <label class="field">On exit<select id="op-mode"><option value="keep">Keep services running</option><option value="owned">Stop services started by Vi Studio</option><option value="full">Full shutdown · ask first</option></select></label>
 <p>Only managed processes can be stopped. Other apps may share these services. Use Quit for a reliable exit.</p>
 <div class="ops-buttons"><button data-op="quit">Quit Vi Studio</button></div>
 <h2>Diagnostics</h2><p>Automatic on launch. Screenshots use a separate test profile and fictional chats. Live errors include type and location only.</p>
 <div class="ops-buttons"><button data-op="diagnose">Run checks</button><span id="op-result"></span><a id="op-report" hidden href="/api/diagnostic.zip" download>Download ZIP</a></div></section>`;
 function show(d){
  last=d;
  const entry=$('#startup-services');
  if(entry)entry.textContent=names.map(n=>n+' · '+d.services[n]).join('\n')+'\nWhisper · via Open WebUI';
  const pills=$('#op-pills');
  if(pills&&!pills.hidden){
   for(const [i,n] of names.entries()){
    const b=pills.children[i];b.textContent=n+' · '+d.services[n]+' ↻';b.disabled=d.busy;b.title='Restart '+n
   }
  }
  const list=$('#ops-list');
  if(!list)return;
  if(!list.childElementCount)names.forEach((name,i)=>{
    const row=document.createElement('div');row.innerHTML='<b></b><span></span><button data-op="restart" data-i="'+i+'">Restart</button>';
    row.firstChild.textContent=name;list.append(row)
  });
  names.forEach((n,i)=>{
   const row=list.children[i];row.children[1].textContent=d.services[n];row.lastChild.disabled=d.busy;
   row.dataset.up=String(/^(Online|Reachable)/.test(d.services[n]))
  });
  if(document.activeElement!==$('#op-mode'))$('#op-mode').value=d.mode;
  $('#op-result').textContent=d.diagnostics;
  $('#op-report').hidden=['Running','Not run','Report failed'].includes(d.diagnostics)
 }
 async function refresh(){
  try{
   const d=await api('/api/ops');if(!d.services)return;
   const before=last;show(d);
   if(before?.busy&&!d.busy&&!$('#vi-entry')){health().catch(()=>{});if(!state.models.length)requestModels(false).catch(()=>{})}
  }catch{}
 }
 async function act(action,extra={}){
  try{
   const data=await api('/api/ops',{method:'POST',body:JSON.stringify({action,...extra})});
   if(data.busyExit)throw Error('Wait for the current service check before quitting.');if(!data.services)throw Error('Operation unavailable.');
   show(data);if(action==='quit'){document.body.replaceChildren();const message=document.createElement('p');message.style.padding='10vw';message.textContent='Vi Studio is closing. You can close this window.';document.body.append(message);clearInterval(timer)}
  }catch(e){toast(e.message)}
 }
 function settings(){
  const target=$('#ops-card');if(!target)return;
  if(last)show(last);refresh();
  $('#op-mode').onchange=e=>act('mode',{mode:e.target.value});
  target.onclick=async e=>{
   const btn=e.target.closest('[data-op]');if(!btn)return;
   const action=btn.dataset.op,name=names[+btn.dataset.i];
   if(action==='restart'&&!await confirmAction('Restart '+name+'?','This can interrupt other applications using the service.'))return;
   if(action==='quit'&&!await confirmAction('Quit Vi Studio?',(last?.mode==='full'?'Stop all managed Vi services, including those already running. ':last?.mode==='owned'?'Stop services started by this session. ':'Leave services running. ')+'Unsaved drafts may be lost.'))return;
   act(action,{name,confirmed:true})
  }
 }
 function boot(){
  if(location.port!=='8776'&&location.hash!=='#ui-test'){const b=$('#wt-services');if(b)b.onclick=()=>$('.nav-item[data-route="settings"]').click();return}
  tab=crypto.randomUUID();
  const notify=open=>{try{navigator.sendBeacon('/api/presence',new Blob([JSON.stringify({tab,open})],{type:'application/json'}))}catch{}};
  notify(true);window.addEventListener('pagehide',()=>notify(false));window.addEventListener('pageshow',e=>{if(e.persisted)notify(true)});
  refresh();timer=setInterval(()=>{if(!document.hidden&&($('#op-pills:not([hidden])')||$('#vi-entry')||$('#ops-card')||last?.busy||last?.diagnostics==='Running'))refresh()},1800);
  const pills=$('#op-pills');
  for(const name of names){
   const b=document.createElement('button');b.textContent=name;
   b.onclick=async()=>{if(await confirmAction('Restart '+name+'?','This can interrupt other applications using this service.'))act('restart',{name,confirmed:true})};
   pills.append(b)
  }
  $('#wt-services').onclick=()=>{
   pills.hidden=!pills.hidden;
   if(!pills.hidden){if(last)show(last);act('check');$('#wt-scroll').scrollTop=0}
  }
 }
 async function quit(){
  const mode=last?.mode;
  const services={full:'All managed Vi services will stop.',owned:'Services started by Vi Studio will stop.',keep:'Local services will stay running.'};
  if(!await confirmAction('Quit Vi Studio?', 'The Vi Studio server will stop. '+(services[mode]||'Local services follow the On exit setting.')))return;
  if(noteGuard?.root.isConnected&&noteGuard.pending()){
   if(!await noteGuard.save()||noteGuard.pending()){toast('Finish saving in Writer before quitting.');return}
  }
  await act('quit',{confirmed:true});
 }
 return {settings,card,boot,quit}
})();

function writer(){return '<section id="notes"><div id="book">Opening Writer…</div><dialog id="paper"></dialog></section>'}
let noteGuard=null;
function setupNotes(){
 const root=$('#notes'),book=$('#book'),dialog=$('#paper'),q=id=>root.querySelector('#w'+id);
 const call=(op,data={})=>api('/api/writer',{method:'POST',body:JSON.stringify({op,...data})});
 const esc=t=>String(t??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const btn=(action,text,id='',cls='')=>`<button type="button" class="${cls}" data-wact="${action}" data-wid="${esc(id)}">${esc(text)}</button>`;
 const options=(xs,value)=>xs.map(x=>{const [id,label]=Array.isArray(x)?x:[x,x];return '<option value="'+esc(id)+'"'+(id===value?' selected':'')+'>'+esc(label)+'</option>'}).join('');
 const projectCategories={Novel:'Novels','Short story':'Short Stories',Play:'Plays',Screenplay:'Screenplays',Blank:'Blank Projects'};
 const formats=['Novel','Short story','Play','Screenplay','Blank'];
 const fields={Character:['Identity','Goals','Narrative arc','Relationships','Appearances'],Location:['Atmosphere','Geography','Sensory details','Related scenes'],Lore:['Rules','History','Systems','Institutions','Timeline'],Reference:['Source','Related documents'],Scene:['Characters present','Stage directions','Visual & directing notes'],Text:[]};
 const characterGroups={
 'Overview':['Story role','Age','Gender','One sentence description','Long descriptions'],
 'Story':['Short term goal','Long term goal','Initial beliefs','What leads to change','First appearance','Plot involvement','Conflict','Most defining moment'],
 'Personal info':['Real name','Date of birth','Place of birth','Ethnicity','Family'],
 'Physique':['Height','Weight','Body','Skin tone','Hair style','Hair color','Eye shape','Eye color','Facial shape','Distinguishing features','Other facial features','Posture','Other physical appearance'],
 'Life':['Skills','How skills developed','Incompetence','Strengths and talents','Weaknesses','Hobbies','Habits','Health','Speech','Pets','Dress','Items always carried, weapons and tools','Accessories','Area of residence and environment','Home description','Neighborhood','Organizations','Income','Job or occupation','Rank or position','Job satisfaction'],
 'Attitude':['Personality','Morals','Motivation','Discouragement','Philosophy','Greatest fear','Intelligence level','Confidence level'],
 'Biography':['Childhood','Important past event','Best accomplishment','Worst moment','Failures','Secrets','Best memories','Worst memories'],
 'Connections & continuity':['Relationships','Appearances','Identity','Goals','Narrative arc']
 };
 fields.Character=Object.values(characterGroups).flat();
 function photo(m){
  return m.avatar?.startsWith('data:image/jpeg;base64,')?'<img alt="Character portrait" src="'+esc(m.avatar)+'">':'<span aria-hidden="true">◇</span>'
 }
 async function portraitFile(file){
  if(!file)return;
  if(!['image/jpeg','image/webp','image/png'].includes(file.type)||file.size>12582912)throw Error('Choose a JPEG, PNG or WebP up to 12 MB.');
  const bitmap=await createImageBitmap(file,{imageOrientation:'from-image'});
  try{
   if(bitmap.width*bitmap.height>50000000)throw Error('Choose a smaller image.');
   const c=document.createElement('canvas'),scale=Math.min(1,600/bitmap.width,750/bitmap.height);
   c.width=Math.max(1,Math.round(bitmap.width*scale));c.height=Math.max(1,Math.round(bitmap.height*scale));
   const ctx=c.getContext('2d');ctx.fillStyle='#122331';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(bitmap,0,0,c.width,c.height);
   return c.toDataURL('image/jpeg',.88)
  }finally{bitmap.close()}
 }
 function sheet(){
  const m=active.meta;
  let idx=0;
  const compact=new Set(['Story role','Age','Gender','Real name','Date of birth','Place of birth','Ethnicity','Height','Weight','Body','Skin tone','Hair style','Hair color','Eye shape','Eye color','Facial shape','Posture','Pets','Income','Rank or position','Job or occupation']);
  const sections=Object.entries(characterGroups).map(([group,names])=>{
   const cells=names.map(f=>{
    const id='wfield'+idx++,short=compact.has(f);
    return '<label class="'+(short?'brief':'long')+'">'+f+(short?'<input id="'+id+'" maxlength="8000">':'<textarea id="'+id+'" rows="'+(f==='Long descriptions'?5:2)+'" maxlength="8000"></textarea>')+'</label>'
   }).join('');
   return '<details '+(group==='Overview'?'open':'')+'><summary>'+group+'<small></small></summary><div class="cells">'+cells+'</div></details>'
  }).join('');
  const scroll=document.createElement('div');scroll.className='character';
  scroll.innerHTML='<div class="profileTop"><div id="wphoto">'+photo(m)+'</div><div><small>CHARACTER SHEET</small><label>Full name<input id="wfull" maxlength="160" placeholder="Character name"></label><div class="portraitActions"><button type="button" id="wupload">Choose avatar</button><button type="button" id="wremovePhoto">Remove</button><input hidden type="file" id="wimage" accept="image/jpeg,image/png,image/webp"></div><small>JPEG, PNG or WebP · 12 MB max</small></div></div><div class="sheetTools"><input id="wlookup" placeholder="Find a field…" aria-label="Find a field"><button type="button" id="wexpand">Expand all</button></div>'+sections+'<label class="extra">Additional notes</label>';
  const b=q('b');b.before(scroll);scroll.append(b);b.placeholder='Free notes, dialogue, references…';b.setAttribute('aria-label','Additional notes');
  q('t').hidden=true;q('full').value=q('t').value;
  q('full').oninput=()=>{q('t').value=q('full').value;dirty()};
  const blocks=[...scroll.querySelectorAll('details')];
  function progress(el){const n=[...el.querySelectorAll('textarea,input')];el.querySelector('summary small').textContent=n.filter(v=>v.value.trim()).length+' / '+n.length}
  fields.Character.forEach((f,i)=>{const a=q('field'+i);a.value=m[f]||'';a.oninput=()=>{m[f]=a.value;progress(a.closest('details'));dirty()}});
  blocks.forEach(progress);
  q('lookup').oninput=e=>{const term=e.target.value.trim().toLowerCase();blocks.forEach((el,i)=>{
   let found=false;for(const label of el.querySelectorAll('label')){
    label.hidden=!!term&&!label.textContent.toLowerCase().includes(term)&&!el.querySelector('summary').firstChild.textContent.toLowerCase().includes(term);if(!label.hidden)found=true
   }el.hidden=!found;el.open=term?found:i===0
  });q('expand').textContent=term?'Collapse all':'Expand all'};
  q('expand').onclick=e=>{const open=e.target.textContent==='Expand all';blocks.forEach(el=>el.open=open);e.target.textContent=open?'Collapse all':'Expand all'};
  function preview(){q('photo').innerHTML=photo(m);q('removePhoto').hidden=!m.avatar}
  preview();q('upload').onclick=()=>q('image').click();
  q('image').onchange=e=>{const file=e.target.files[0];e.target.value='';if(!file)return;
   run(async()=>{m.avatar=await portraitFile(file);preview();dirty();await save()})};
  q('removePhoto').onclick=()=>{delete m.avatar;preview();dirty()};
 }
 function exportText(){
  const m=active.meta;
  if(m.type!=='Character')return q('b').value;
  const sections=Object.entries(characterGroups).map(([group,names])=>group.toUpperCase()+'\n'+names.filter(k=>m[k]).map(k=>k+': '+m[k]).join('\n')).join('\n\n');
  return 'CHARACTER SHEET\nFull Name: '+q('t').value+'\n\n'+sections+'\n\nAdditional notes\n'+q('b').value
 }
 const resources=['Character','Location','Lore','Reference'],types=Object.keys(fields);
 let nodes=[],docs=[],here='',screen='hub',active=null,busy=false,pending=false,timer,saveJob,editId=0,drawerId=0,scope='',filter='',term='';
 const tree=document.createElement('aside');tree.className='wtree';tree.setAttribute('aria-label','Writer projects');
 root.classList.add('writer-layout');root.prepend(tree);
 let treeOpen=localStorage.getItem('vi.writer.tree')!=='closed',expanded=new Set();
 const treeGrip=document.createElement('div');
 treeGrip.className='writer-tree-grip';
 treeGrip.tabIndex=0;
 treeGrip.setAttribute('role','separator');
 treeGrip.setAttribute('aria-orientation','vertical');
 treeGrip.setAttribute('aria-label','Resize Writer sidebar');
 treeGrip.title='Resize sidebar';
 let treeWidth=260,treeDrag=null;
 try{
  const saved=Number(localStorage.getItem('vi.writer.treeWidth'));
  if(saved>=170&&saved<=560)treeWidth=saved;
 }catch{}
 function resizeTree(width,remember=false){
  const max=Math.min(560,Math.max(170,Math.floor(root.clientWidth*.46)));
  treeWidth=Math.round(Math.max(170,Math.min(width,max)));
  root.style.setProperty('--writer-tree-width',treeWidth+'px');
  treeGrip.setAttribute('aria-valuemin','170');
  treeGrip.setAttribute('aria-valuemax',String(max));
  treeGrip.setAttribute('aria-valuenow',String(treeWidth));
  if(remember)try{localStorage.setItem('vi.writer.treeWidth',String(treeWidth))}catch{}
 }
 root.style.setProperty('--writer-tree-width',treeWidth+'px');
 treeGrip.onfocus=()=>resizeTree(tree.getBoundingClientRect().width);
 treeGrip.onpointerdown=e=>{
  if(e.button!==0)return;
  treeDrag={x:e.clientX,width:tree.getBoundingClientRect().width};
  treeGrip.setPointerCapture(e.pointerId);e.preventDefault();
 };
 treeGrip.onpointermove=e=>{if(treeDrag)resizeTree(treeDrag.width+e.clientX-treeDrag.x)};
 treeGrip.onlostpointercapture=()=>{if(treeDrag)resizeTree(treeWidth,true);treeDrag=null};
 treeGrip.ondblclick=()=>resizeTree(260,true);
 treeGrip.onkeydown=e=>{
  if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
  e.preventDefault();
  const width=e.key==='Home'?170:e.key==='End'?560:treeWidth+(e.key==='ArrowRight'?16:-16);
  resizeTree(width,true);
 };

 const rank=x=>x?.meta?.sortOrder??x?.sortOrder??'';
 const priority=n=>{const t=n.name.toLowerCase();return ['outline','manuscript','manuscripts','script','acts','characters','locations','world & lore','visual notes','notes & documents'].indexOf(t)};
 function ordered(xs,folders=false){return [...xs].sort((a,b)=>{
  const x=rank(a),y=rank(b);if(x!==''||y!=='')return (x===''?1:y===''?-1:Number(x)-Number(y));
  if(folders){const i=priority(a),j=priority(b);if(i!==j)return (i<0?99:i)-(j<0?99:j)}
  return (a.name||a.title||'').localeCompare(b.name||b.title||'',undefined,{numeric:true})
 })}
 function treeRender(){
  root.classList.toggle('tree-closed',!treeOpen);
  const escName=esc;
  const branch=(parent,depth,seen=new Set(),kind)=>{
   if(depth>32)return '';
   let html='';
   for(const n of ordered(nodes.filter(n=>(n.parent||'')===parent&&!seen.has(n.id)&&!n.meta.paused&&(!kind||n.kind===kind)),true)){
    const next=new Set(seen);next.add(n.id);
    if(n.parent===project(n.id)?.id&&/^outline$/i.test(n.name))continue;
    const open=expanded.has(n.id),activeNode=here===n.id;
    html+='<div class="tree-row" style="--depth:'+depth+'"><button data-tree-toggle="'+esc(n.id)+'" aria-label="Expand or collapse" aria-expanded="'+open+'">'+(open?'▾':'▸')+'</button><button data-wact="folder" data-wid="'+esc(n.id)+'" '+(activeNode?'aria-current="true"':'')+'>'+(n.parent?esc(n.name):'<em>'+esc(n.name)+'</em>')+(depth===0?' <small>'+esc(n.kind)+'</small>':'')+'</button></div>';
    if(open){
     if(!n.parent){
      const outline=docs.find(d=>d.node===n.id&&d.outline&&visible(d));
      html+='<div class="tree-row" style="--depth:'+(depth+1)+'">'+
       (outline?btn('edit','Outline',outline.id):btn('outline','Outline',n.id))+'</div>';
     }
     html+=branch(n.id,depth+1,next)
    }
   }
   for(const d of ordered(docs.filter(d=>d.node===parent&&!d.outline&&visible(d)))){
    if(!parent)continue;
    html+='<div class="tree-row tree-doc" style="--depth:'+depth+'"><button data-wact="edit" data-wid="'+esc(d.id)+'" '+(active?.note.id===d.id?'aria-current="true"':'')+'>'+esc(label(d))+'</button></div>';
   }
   return html
  };
  tree.innerHTML=(treeOpen?'<div class="tree-list">'+btn('hub','Hub')+btn('notes','Quick Notes')+'<div class="tree-row writer-projects-root"><button aria-label="Expand or collapse projects" data-tree-toggle="projects" aria-expanded="'+(!expanded.has('projects')?'false':'true')+'">'+(expanded.has('projects')?'▾':'▸')+'</button>'+btn('projects','Projects')+'</div>'+ (expanded.has('projects')?formats.map(kind=>{const content=branch('',2,new Set(),kind);return content?'<div class="tree-row" style="--depth:1"><strong class="writer-tree-category">'+esc(projectCategories[kind]||kind)+'</strong></div>'+content:''}).join(''):'')+btn('resources','World & Files')+btn('trash','Trash')+'</div>':'');
  if(treeOpen)tree.append(treeGrip);
  markReorderRows(tree,'.tree-row');
 }
 function toggleTree(){
  treeOpen=!treeOpen;
  localStorage.setItem('vi.writer.tree',treeOpen?'open':'closed');
  treeRender();
 }
 tree.tabIndex=0;
 tree.title='Click the panel background to collapse or expand';
 tree.addEventListener('click',e=>{
  const toggle=e.target.closest('[data-tree-toggle]');
  if(toggle){
   const id=toggle.dataset.treeToggle;expanded.has(id)?expanded.delete(id):expanded.add(id);treeRender();
  }else if(!e.target.closest('button, input, select, a, .writer-tree-grip, strong, em')){
   toggleTree();
  }
 });
 tree.addEventListener('keydown',e=>{
  if(e.target!==tree||!['Enter',' '].includes(e.key))return;
  e.preventDefault();toggleTree();
 });
 const node=id=>nodes.find(n=>n.id===id);
 function path(id){const result=[];for(let n=node(id);n&&result.length<=nodes.length;n=node(n.parent))result.unshift(n);return result}
 const project=id=>path(id)[0],where=id=>path(id).map(n=>n.name).join(' / ')||'Quick Notes';
 let binFolders=[],library={},marks=[],fileLinks=[],fileProjects=[];
 const selectedFiles=new Set();
 const isImported=d=>!!(d.imported||d.attachment);
 const visible=d=>!d.deleted&&d.status==='Active'&&!project(d.node)?.meta.paused;
 const category=id=>node(id)?.meta.category||({Characters:'Character',Locations:'Location','World & Lore':'Lore',Notes:'Reference',Sources:'Reference'})[node(id)?.name];
 const label=d=>d.title||'Untitled';
 let hits=new Set(),searchId=0;
 const match=t=>String(t).toLowerCase().includes(term.toLowerCase());
 const crumb=()=>'';
 function row(a,b,c,id){
 const title='Move '+b+' to Trash';
 return '<div class="witem"><button class="line" data-wact="'+a+'" data-wid="'+esc(id)+'"><b>'+esc(b)+'</b><small>'+esc(c)+'</small><span>›</span></button>'+(a==='outline'?'':'<button class="wdelete" data-wact="'+(a==='edit'?'removeDoc':'removeFolder')+'" data-wid="'+esc(id)+'" aria-label="'+esc(title)+'" title="'+esc(title)+'">×</button>')+'</div>'
 }
 const docRow=d=>row('edit',label(d),[d.type,where(d.node),d.words.toLocaleString()+' words',d.status==='Active'?'':d.status,d.goal?Math.min(100,Math.round(d.words/d.goal*100))+'%':''].filter(Boolean).join(' · '),d.id);
 const empty='<p class="dim">Nothing here yet.</p>';
 function message(e){if(dialog.open)q('error').textContent=e.message;else toast(e.message)}
 async function refresh(){const r=await call('catalog');if(!r.nodes||!r.docs)throw Error('Restart the Vi Studio server to load Writer 3.2.');nodes=r.nodes;docs=r.docs;links=graph();treeRender();binFolders=r.binFolders||[];library=r.library||{};marks=r.marks||[];fileLinks=r.fileLinks||[];fileProjects=r.fileProjects||[]}
 function hub(){
 const last=docs.find(d=>visible(d)&&(d.words||d.title||d.rev>1));
 const cards=[
 ['notes','Quick Notes','Capture an idea outside a project.','M5 3h14v18H5z M3 7h4M3 12h4M3 17h4M10 8h6M10 12h5'],
 ['projects','Projects','Browse your writing by format or collection.','M3 6h7l2 2h9v12H3z M3 6V4h7l2 2'],
 ['project','New project','Choose a format and a starting structure.','M12 4v16M4 12h16'],
 ['resume','Continue',last?label(last)+' · '+(project(last.node)?.name||'Quick Notes')+' · '+last.words.toLocaleString()+' words':'Your latest saved document will appear here.','M4 5v6h6M4 11a8 8 0 1 1 2 7M12 8v5l3 2'],
 ['resources','World & Files','Files imported from your computer.','M12 5Q8 2 2 5v15q6-3 10 0 4-3 10 0V5q-6-3-10 0v15'],
 ['trash','Trash','Review deleted and archived work.','M3 4h18v5H3z M5 9v11h14V9M10 13h4']];
 book.innerHTML='<div class="hub"><h1>Writer</h1><div class="tiles">'+cards.map(([a,t,h,d])=>`<button data-wact="${a}" data-wid="${a==='resume'&&last?esc(last.id):''}" ${a==='resume'&&!last?'disabled':''}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg><strong>${t}</strong><span>${esc(h)}</span></button>`).join('')+'</div></div>';
 }
 function browse(){
 const p=project(here),names={projects:'Projects',resources:'World & Files',archive:'Trash',trash:'Trash',notes:'Quick Notes',folder:node(here)?.name};
 const choices=screen==='projects'?formats:screen==='archive'?['Draft','Archived','Paused']:screen==='resources'?resources:types;
 const roots=nodes.filter(n=>!n.parent&&!n.meta.paused);
 const collections=[...new Set(roots.map(n=>n.meta.collection).filter(Boolean))].sort();
 const scopes=screen==='projects'?collections:screen==='resources'?roots.map(n=>[n.id,n.name]):[];
 let actions=screen==='trash'?btn('archive','Back to archives'):screen==='archive'?btn('trash','Trash · '+(docs.filter(d=>d.deleted).length+binFolders.length)):screen==='projects'?btn('project','＋ Add','','main'):screen==='notes'?btn('new','＋ Add','','main'):screen==='folder'?btn('new','＋ Document','','main')+btn('add','＋ Folder'):screen==='resources'?btn('import','Import files','','main'):'';
 
 if(screen==='folder'&&p){
  actions=btn('new','＋ Add','','main')+
   (inNotesAndDocuments(here)||['notes','sources'].includes(node(here)?.name.toLowerCase())?btn('import','Import files'):'');
 }
 if(screen==='resources')actions+=btn('fileBatch','Organize selected');
 if(screen==='trash'&&(binFolders.length||docs.some(d=>d.deleted)))actions+=btn('emptyTrash','Empty Trash','','danger');
 if(screen==='folder'&&node(here))actions+=btn('removeFolder','Move to Trash',here,'danger');
 let info='';
 if(p){
  const all=docs.filter(d=>project(d.node)?.id===p.id&&visible(d)),total=all.filter(d=>!resources.includes(d.type)).reduce((a,d)=>a+d.words,0);
  info='<p class="dim">'+esc(p.kind)+' · '+total.toLocaleString()+' words'+(p.kind==='Short story'?' · Target 3,000–7,000 words':'')+'</p>';
 }
 book.innerHTML=crumb()+'<section class="shelf"><header><h1>'+esc(names[screen])+'</h1>'+actions+'</header>'+info+'<header class="filters"><input id="wfind" aria-label="Search" placeholder="Find by title, folder or text…" maxlength="200"><select id="wfilter" aria-label="Filter">'+options([['','All '+(screen==='projects'?'formats':'types')],...choices])+'</select>'+(scopes.length?'<select id="wscope" aria-label="Scope">'+options([['',screen==='projects'?'All collections':'All projects'],...scopes])+'</select>':'')+'</header><div id="wrows"></div></section>';
 if(screen==='folder')q('filter')?.remove();
 if(screen==='resources'){
  q('filter').innerHTML=options([['','All file types'],['pdf','PDF'],['image','Images'],['document','Documents'],['text','Text']]);
  q('filter').closest('header').insertAdjacentHTML('beforeend','<select id="wlibraryMode" aria-label="File collection">'+options([['','All files'],['favorite','Favorites'],['recent','Recent']])+'</select>');
  q('libraryMode').onchange=rows;
 }
 q('find').oninput=e=>{
  term=e.target.value.trim();hits.clear();rows();
  const ticket=++searchId;
  if(term)setTimeout(async()=>{if(ticket!==searchId||!root.isConnected)return;
   try{const r=await call('find',{query:term});if(ticket===searchId&&q('rows')){hits=new Set(r.ids);rows()}}catch(e){if(ticket===searchId)message(e)}
  },260)
 };if(q('filter'))q('filter').onchange=e=>{filter=e.target.value;rows()};if(q('scope'))q('scope').onchange=e=>{scope=e.target.value;rows()};rows()
 }
 function projectContents(id){
  const folders=ordered(nodes.filter(n=>n.parent===id&&!(id===here&&/^outline$/i.test(n.name))),true);
  const documents=ordered(docs.filter(d=>d.node===id&&visible(d)));
  const outline=documents.find(d=>d.outline);
  let html=id===here?(outline?docRow(outline):row('outline','Outline','Project outline',id)):'';
  for(const folder of folders){
   html+='<details class="writer-project-folder" open><summary data-project-folder="'+esc(folder.id)+'">'+esc(folder.name)+'</summary>'+
    projectContents(folder.id)+'</details>';
  }
  return html+documents.filter(d=>d!==outline||id!==here).map(docRow).join('');
 }
 function rows(){
 const currentProject=project(here);
 if(screen==='folder'&&here===currentProject?.id&&!term&&!filter){
  q('rows').innerHTML=projectContents(here);
  markReorderRows(q('rows'),'.witem, [data-project-folder]');
  return;
 }
 let html='';
 if(screen==='trash')for(const p of nodes.filter(n=>!n.parent&&n.meta.paused&&match(n.name)))html+=row('unpause',p.name,'Paused project · Restore',p.id);
 if(screen==='trash')for(const x of binFolders.filter(x=>match(x.name)&&!filter)){
 html+='<div class="trashline"><div><b>'+esc(x.name)+'</b><small>'+esc(x.kind)+' · '+x.folders+' folders · '+x.documents+' documents</small></div>'+btn('restoreFolder','Restore',x.id)+btn('eraseFolder','Delete forever',x.id,'danger')+'</div>'
 }
 if(screen==='projects'||screen==='archive'){
  let lastKind;
  for(const p of ordered(nodes.filter(n=>!n.parent&&match(n.name+' '+(n.meta.collection||''))),true).sort((a,b)=>formats.indexOf(a.kind)-formats.indexOf(b.kind))){
   if(screen==='archive'){if(p.meta.paused&&(!filter||filter==='Paused'))html+=row('unpause',p.name,'Paused · Restore project',p.id);continue}
   if(p.meta.paused||filter&&filter!==p.kind||scope&&p.meta.collection!==scope)continue;
   if(lastKind!==p.kind){html+='<h2 style="font-size:1.125rem">'+esc(projectCategories[p.kind]||p.kind)+'</h2>';lastKind=p.kind}
   html+=row('folder',p.name,[p.meta.collection,p.kind,docs.filter(d=>project(d.node)?.id===p.id&&visible(d)).length+' documents'].filter(Boolean).join(' · '),p.id)
  }
 } 
 if(screen==='folder'&&!filter){
  if(here===currentProject?.id&&!docs.some(d=>d.node===here&&d.outline))html+=row('outline','Outline','Project outline',here);
  html+='<h2>Folders</h2>';
  for(const n of ordered(nodes.filter(n=>n.parent===here&&match(n.name)&&!(n.parent===project(n.id)?.id&&/^outline$/i.test(n.name))),true)){
   const inside=docs.filter(d=>visible(d)&&path(d.node).some(f=>f.id===n.id));
   const words=inside.reduce((a,d)=>a+d.words,0),goal=inside.reduce((a,d)=>a+d.goal,0);
   html+=row('folder','▸ '+n.name,inside.length+' documents · '+words+' words'+(goal?' · '+Math.round(100*words/goal)+'% of goal':''),n.id)
  }
 }
 const collection=screen==='resources'?q('libraryMode')?.value:'';
 const listing=ordered(docs);
 if(collection==='recent')listing.sort((a,b)=>(library[b.id]?.recent||0)-(library[a.id]?.recent||0));
 for(const d of listing){
  if(!match(label(d)+' '+where(d.node)+' '+(library[d.id]?.tags||[]).join(' '))&&!hits.has(d.id))continue;
  if(screen==='trash'){
   if(!d.deleted&&d.status!=='Active'&&(!filter||d.type===filter))html+= '<div class="trashline"><div><b>'+esc(label(d))+'</b><small>'+esc(d.status+' · '+where(d.node))+'</small></div>'+btn('activate','Restore',d.id)+'</div>';
   if(d.deleted&&(!filter||d.type===filter))html+='<div class="trashline"><div><b>'+esc(label(d))+'</b><small>'+esc(d.type+' · '+where(d.node))+'</small></div>'+btn('recover','Restore',d.id)+btn('purge','Delete forever',d.id,'danger')+'</div>';
   continue
  }
  if(d.deleted)continue;
  if(screen==='archive'){if(project(d.node)?.meta.paused||d.status==='Active'||filter&&d.status!==filter)continue}
  else{
   if(!visible(d)||screen!=='resources'&&filter&&filter!==d.type)continue;
   if(screen==='projects'||screen==='notes'&&(d.node||d.imported||d.attachment))continue;
   if(screen==='resources'){
    const ext=(d.attachment||d.title||'').split('.').pop().toLowerCase();
    const type=ext==='pdf'?'pdf':/^(png|jpe?g|gif|webp)$/.test(ext)?'image':/^(txt|md)$/.test(ext)?'text':'document';
    if(!isImported(d)||filter&&filter!==type||collection==='favorite'&&!library[d.id]?.favorite||
      collection==='recent'&&!library[d.id]?.recent)continue;
    if(scope&&project(d.node)?.id!==scope&&!fileProjects.some(link=>link.file===d.id&&link.project===scope)&&!fileLinks.some(link=>link.file===d.id&&docs.some(owner=>owner.id===link.owner&&visible(owner)&&project(owner.node)?.id===scope)))continue;
   }
   if(screen==='folder'&&d.node!==here)continue;
  }
  if(screen==='resources'){
   html+='<div style="display:flex;align-items:center;gap:8px"><input type="checkbox" data-file-pick="'+esc(d.id)+'" aria-label="Select '+esc(label(d))+'" '+(selectedFiles.has(d.id)?'checked':'')+'><div style="flex:1;min-width:0">'+docRow(d)+'</div></div>';
  }else html+=docRow(d)
 }
 q('rows').innerHTML=html||empty;
 if(screen==='resources')q('rows').onchange=e=>{
  const id=e.target.dataset.filePick;
  if(id){if(e.target.checked)selectedFiles.add(id);else selectedFiles.delete(id)}
 };
 markReorderRows(q('rows'),'.witem');
 }
 function markReorderRows(container,selector){
  for(const row of container.querySelectorAll(selector)){
   const action=row.querySelector('[data-wact="folder"],[data-wact="edit"]');
   const headingId=row.dataset.projectFolder;
   if(!action&&!headingId)continue;
   const id=headingId||action.dataset.wid;
   const folder=!!headingId||action.dataset.wact==='folder';
   const parent=folder?node(id)?.parent:docs.find(doc=>doc.id===id)?.node;
   if(!parent||!path(parent).some(n=>/^(manuscripts?|script|acts|characters)$/i.test(n.name)))continue;
   row.draggable=true;
   row.dataset.dragId=id;
   row.dataset.dragParent=parent;
   row.dataset.dragGroup=folder?'folders':'documents';
   row.style.cursor='grab';
  }
 }
 function form(heading,inner,ok,fn,permanent,permanentInner=inner){
 dialog.innerHTML='<form><header><h2>'+esc(heading)+'</h2>'+btn('cancel','×')+'</header>'+inner+'<small id="werror" role="alert"></small><footer>'+btn('cancel','Cancel')+(permanent?btn('deleteChoice','Delete forever','','danger'):'')+'<button class="main" type="submit">'+esc(ok)+'</button></footer></form>';
 dialog.querySelector('form').onsubmit=e=>{e.preventDefault();run(async()=>{if(!await save()){q('error').textContent='Save failed. Close this window and export your text.';return}const next=await fn();dialog.close();if(next)await go(...next)})};
 if(permanent)dialog.querySelector('[data-wact="deleteChoice"]').onclick=()=>{
  dialog.close();
  form('Delete forever?',permanentInner+'<p>This cannot be undone.</p>','Delete forever',permanent);
 };
 dialog.showModal();
 }
 const nameBox=(v='')=>'<label>Name<input id="wname" required maxlength="80" value="'+esc(v)+'" autofocus></label>';
 const coll=(v='')=>'<label>Collection / subfolder<input id="wcollection" maxlength="240" value="'+esc(v)+'" list="wpaths" placeholder="Winter cycle / Volume 1"></label><datalist id="wpaths">'+options([...new Set(nodes.map(n=>n.meta.collection).filter(Boolean))])+'</datalist>';
 function wizard(){
 form('New project',nameBox()+'<label>Format<select id="wkind">'+options(formats)+'</select></label>'+coll()+'<label>Starting structure<select id="wstarter"><option value="yes">Guided</option><option value="no">Resource folders only</option></select></label><label id="wgroupBox">Organize by<select id="wgroup">'+options(['Chapters','Parts','Acts'])+'</select></label><p id="wpreview"></p>','Create project',async()=>{
 const r=await call('project',{guided:true,name:q('name').value,collection:q('collection').value,kind:q('kind').value,group:q('group').value,starter:q('starter').value==='yes'});return ['folder',r.node]});
 const preview=()=>{const k=q('kind').value,starter=q('starter').value==='yes';q('groupBox').hidden=k!=='Novel'||!starter;
 q('preview').textContent=(starter?({Novel:'Manuscript · '+q('group').value+' · Outline','Short story':'Draft · Version 1 · Revision · Intentions',Play:'Acts · Act 1 · Outline',Screenplay:'Script · Acts · Act 1 · Visual notes',Blank:''})[k]:'')+'\nCharacters · Locations · World & Lore · Notes & Documents'};
 for(const id of ['kind','group','starter'])q(id).onchange=preview;preview()
 }
 const destinations=(exclude='',quick=false)=>options([...(quick?[['','Quick Notes']]:[]),...nodes.filter(n=>!project(n.id)?.meta.paused&&(!exclude||!path(n.id).some(x=>x.id===exclude))).map(n=>[n.id,where(n.id)]).sort((a,b)=>a[1].localeCompare(b[1]))],here);
 function reorderDialog(){
  const groups=[['folders',ordered(nodes.filter(n=>(n.parent||'')===here),true)]];
  if(here)groups.push(['documents',ordered(docs.filter(d=>d.node===here&&!d.deleted))]);
  const lists=Object.fromEntries(groups.map(([k,x])=>[k,x.map(y=>y.id)]));
  const names=new Map([...nodes.map(n=>[n.id,n.name]),...docs.map(d=>[d.id,label(d)])]);
  form('Reorder folder contents','<div id="worderlist"></div>','Save order',async()=>{
   for(const [group,ids] of Object.entries(lists))await call('reorder',{node:here,group,ids});
   return here?['folder',here]:['projects']
  });
  const host=q('orderlist');
  function draw(){
   host.innerHTML=Object.entries(lists).map(([group,ids])=>'<h3>'+group+'</h3>'+ids.map((id,i)=>'<div class="order-row"><span>'+esc(names.get(id))+'</span><button type="button" data-ord="'+group+':'+i+':-1" '+(!i?'disabled':'')+'>↑</button><button type="button" data-ord="'+group+':'+i+':1" '+(i===ids.length-1?'disabled':'')+'>↓</button></div>').join('')).join('')
  }
  host.onclick=e=>{const b=e.target.closest('[data-ord]');if(!b)return;const [g,i,delta]=b.dataset.ord.split(':');const a=lists[g],j=+i+(+delta);if(j<0||j>=a.length)return;[a[+i],a[j]]=[a[j],a[+i]];draw()};draw()
 }
 function importDialog(){
  const external=screen==='resources';
  const targets=nodes.filter(n=>n.parent&&['notes & documents','notes','sources'].includes(n.name.toLowerCase()));
  form('Import files',(external?'<label>Destination<select id="wimportdest">'+options([['','World & Files'],...targets.map(n=>[n.id,where(n.id)])],scope?targets.find(n=>n.parent===scope&&n.name.toLowerCase()==='notes & documents')?.id:'')+'</select></label>':'')+'<label>Files<input id="wimport" type="file" multiple accept=".txt,.md,.png,.jpg,.jpeg,.webp,.gif,.pdf,.doc,.docx,.odt"></label><small>UTF-8 text, Markdown, images, PDF, Word (DOC or DOCX) or ODT. Up to 8 MB per file.</small>','Import',async()=>{
   const files=[...q('import').files];if(!files.length)throw Error('Choose a file.');
   if(files.some(f=>f.size>8*1024*1024||! /\.(txt|md|png|jpe?g|webp|gif|pdf|docx?|odt)$/i.test(f.name)))throw Error('Check file formats and sizes.');
   let done=0;
   try{for(const f of files){
    const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=reject;reader.readAsDataURL(f)});
    await call('importFile',{node:external?q('importdest').value:here,name:f.name,mime:f.type,data,checkDuplicate:true}).then(async result=>{
     if(result.duplicate&&await confirmAction('File already in World & Files','Import a separate copy of '+f.name+'?')){
      await call('importFile',{node:external?q('importdest').value:here,name:f.name,mime:f.type,data});
     }
    });done++;q('error').textContent=done+' / '+files.length+' imported';
   }}catch(e){await refresh();throw Error(done+' imported. '+e.message+' Remove completed files from your selection before retrying.')}
   return external?['resources']:['folder',here]
  })
 }
 async function assetBlob(id){
  const r=await call('asset',{id});const bytes=Uint8Array.from(atob(r.data),c=>c.charCodeAt(0));
  return {blob:new Blob([bytes],{type:r.mime}),name:r.name,mime:r.mime}
 }
 async function openAsset(id){
  try{
   const r=await assetBlob(id),url=URL.createObjectURL(r.blob);
   if(r.mime.startsWith('image/')){
    side('Attachment','<img class="asset-preview" alt="Imported image"><button type="button" id="wdownload">Download original</button>');
    q('side').querySelector('img').src=url;
    q('download').onclick=()=>downloadAsset(url,r.name);
    const observer=new MutationObserver(()=>{if(!q('side')?.contains(observer.host)){URL.revokeObjectURL(url);observer.disconnect()}});
    observer.host=q('side').querySelector('img');observer.observe(q('side'),{childList:true});
   }else{downloadAsset(url,r.name);setTimeout(()=>URL.revokeObjectURL(url),5000)}
  }catch(e){message(e)}
 }
 function downloadAsset(url,name){const a=document.createElement('a');a.href=url;a.download=name;a.click()}
 function organize(){
 const n=node(here);
 if(n.parent){
 form('Organize folder',nameBox(n.name)+'<label>Move to<select id="wdest">'+destinations(here)+'</select></label><small>Moves the entire folder, including its documents and files.</small>','Save',async()=>{
 const dest=q('dest').value;
 if(n.name!==q('name').value&&dest!==n.parent)throw Error('Rename and move in separate steps.');
 if(n.name!==q('name').value)await call('rename',{node:here,name:q('name').value});
 if(dest!==n.parent)await call('relocate',{id:here,node:dest});
 return ['folder',here]});q('dest').value=n.parent
 }else form('Organize project',nameBox(n.name)+coll(n.meta.collection)+'<label><input id="wpause" type="checkbox"> Pause and move to Archives</label>','Save',async()=>{
 if(n.name!==q('name').value)await call('rename',{node:here,name:q('name').value});
 const paused=q('pause').checked;await call('projectMeta',{node:here,paused,collection:q('collection').value});return paused?['trash']:['folder',here]})
 }
 function transfer(){
 form('Move, copy or convert','<label>Action<select id="wmethod">'+options(['Move','Copy'])+'</select></label><label>Destination<select id="wdest">'+destinations('',true)+'</select></label><label>Save as<select id="wtype">'+options(types,active.meta.type||'Text')+'</select></label><small>Move keeps revisions. Copy starts a separate history. Structured fields are retained.</small>','Confirm',async()=>{
 const r=await call(q('method').value.toLowerCase(),{id:active.note.id,rev:active.note.rev,node:q('dest').value,meta:{...active.meta,type:q('type').value,status:'Active'}});return ['edit',r.id]});
 q('dest').onchange=()=>{const cat=category(q('dest').value);if(cat)q('type').value=cat}
 }
 async function projectFolder(parent,name){
  const existing=nodes.find(folder=>folder.parent===parent&&folder.name.toLowerCase()===name.toLowerCase());
  return existing?.id||(await call('folder',{node:parent,name})).node;
 }
 function addToProject(){
  const current=project(here),names=path(here).map(n=>n.name.toLowerCase());
  if(!current)return;
  const play=current.kind==='Play',screenplay=current.kind==='Screenplay';
  const destinations={Text:'Notes & Documents',Character:'Characters',Location:'Locations',Lore:'World & Lore'};
  const choices=[];
  const hasActs=play||screenplay;
  if(hasActs)choices.push(['Act','Act']);
  if(current.kind==='Novel')choices.push(['Chapter','Chapter']);
  choices.push(['Scene','Scene'],['Character','Character'],['Location','Location'],
   ['Lore','Lore'],['Text','Note'],['Folder','Folder']);
  const manuscript=nodes.find(n=>n.parent===current.id&&/^manuscripts?$/i.test(n.name));
  const script=screenplay?nodes.find(n=>n.parent===current.id&&n.name.toLowerCase()==='script'):null;
  const actsParent=screenplay?script?.id:current.id;
  const sections=hasActs?nodes.find(n=>n.parent===actsParent&&n.name.toLowerCase()==='acts'):manuscript;
  const ensureActs=async()=>projectFolder(screenplay?await projectFolder(current.id,'Script'):current.id,'Acts');
  const sceneFolders=sections?ordered(nodes.filter(n=>n.parent===sections.id),true):[];
  const currentSection=path(here).find(n=>sceneFolders.some(folder=>folder.id===n.id));
  const preferred=names.includes('characters')?'Character':names.includes('locations')?'Location':
   names.includes('world & lore')?'Lore':names.some(n=>/^(manuscripts?|script|acts)$/.test(n))?'Scene':'Text';
  form('Add to '+current.name,'<label>Type<select id="wtype">'+options(choices,preferred)+'</select></label>'+
   nameBox()+'<label id="wsceneChoice" hidden>'+ (hasActs?'Act':'Section')+
   '<select id="wsceneDest">'+options([['',hasActs?'Act 1':'Manuscript'],...sceneFolders.map(n=>[n.id,n.name])],currentSection?.id||'')+
   '</select></label><small id="waddDestination"></small>','Create',async()=>{
   const type=q('type').value,title=q('name').value.trim();
   if(['Act','Chapter','Folder'].includes(type)){
    if(!title)throw Error('Enter a name.');
    const parent=type==='Folder'?here:type==='Act'?await ensureActs():
     manuscript?.id||await projectFolder(current.id,'Manuscript');
    return ['folder',(await call('folder',{node:parent,name:title})).node];
   }
   let destination;
   if(type!=='Scene')destination=await projectFolder(current.id,destinations[type]);
   else if(q('sceneDest').value)destination=q('sceneDest').value;
   else if(hasActs)destination=await projectFolder(await ensureActs(),'Act 1');
   else destination=manuscript?.id||await projectFolder(current.id,'Manuscript');
   const created=await call('new',{node:destination,title,meta:{type}});
   return ['edit',created.note.id];
  });
  const updateDestination=()=>{
   const type=q('type').value;
   q('sceneChoice').hidden=type!=='Scene'||(!hasActs&&!sceneFolders.length);
   q('name').required=['Act','Chapter','Folder'].includes(type);
   q('addDestination').textContent=destinations[type]||({Act:screenplay?'Script / Acts':'Acts',Chapter:'Manuscript',Folder:where(here),
    Scene:(screenplay?'Script / Acts / ':'')+(q('sceneDest').selectedOptions[0]?.text||(hasActs?'Act 1':'Manuscript'))})[type];
  };
  q('type').onchange=q('sceneDest').onchange=updateDestination;
  updateDestination();
 }
 function newDoc(file=false){
 const names=path(here).map(n=>n.name.toLowerCase());
 const type=names.includes('characters')?'Character':names.includes('locations')?'Location':names.includes('world & lore')?'Lore':names.some(n=>/^(manuscripts?|script|acts)$/.test(n))?'Scene':'Text';
 const world=type==='Lore'&&!file;
 form(world?'Add to World & Lore':'New '+type,nameBox()+(world?'<label>Type<select id="wtype">'+options([['Lore','Lore'],['Reference','Note']])+'</select></label>':'')+
 '<label>Word goal (optional)<input type="number" id="wgoal" min="0" max="10000000"></label>','Create',async()=>{
 const selected=world?q('type').value:type;
 const destination=['Text','Reference'].includes(selected)&&project(here)?await projectFolder(project(here).id,'Notes & Documents'):here;
 const r=await call('new',{node:destination,title:q('name').value,meta:{type:selected,goal:Number(q('goal').value)}});return ['edit',r.note.id]});
 q('name').maxLength=160;
 }
 function segments(t,g){let n=0;for(const x of new Intl.Segmenter(undefined,{granularity:g}).segment(t))if(g==='grapheme'||x.isWordLike)n++;return n}
 function inNotesAndDocuments(id){
  return path(id).slice(1).some(folder=>folder.name.toLowerCase()==='notes & documents');
 }
 function counts(){
 if(inNotesAndDocuments(here)&&(active.meta.type||'Text')==='Text')return;
 const b=q('b'),t=b.value,sel=t.slice(b.selectionStart,b.selectionEnd);
 const words=segments(t,'word'),goal=active.meta.goal;
 const chars=x=>segments(q('spaces').checked?x:x.replace(/\s/gu,''),'grapheme');
 q('c').textContent=(active.meta.type==='Character'?'Notes · ':'')+words.toLocaleString()+(goal?' / '+goal:'')+' words · '+chars(t).toLocaleString()+' characters · '+Math.ceil(words/220)+' min'+(sel?'    /    Selected · '+segments(sel,'word')+' words · '+chars(sel)+' characters':'')
 }
 function versions(){
  const history=q('historyButton');
  history.textContent='History'+(active.versions.length?' · '+active.versions.length:'');
 }
 async function versionHistory(){
  const documentId=active?.note.id;if(!documentId)return;
  side('Version history','<small>Loading history…</small>');
  const ticket=drawerId;
  try{
   const {revisions}=await call('history',{id:documentId});
   if(ticket!==drawerId||active?.note.id!==documentId)return;
   const panel=q('side');
   const list=document.createElement('div'),preview=document.createElement('section');
   list.style.cssText='display:grid;gap:6px;max-height:34vh;overflow:auto';
   preview.style.cssText='display:grid;gap:8px;min-height:0';
   panel.querySelector('small')?.remove();
   panel.append(list,preview);
   if(!revisions.length){list.textContent='No saved versions yet.';return}
   const selected=new Set();
   const toolbar=document.createElement('div'),selectAll=document.createElement('input');
   const allLabel=document.createElement('label'),remove=document.createElement('button');
   toolbar.style.cssText='display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap';
   selectAll.type='checkbox';selectAll.setAttribute('aria-label','Select all versions');
   allLabel.append(selectAll,document.createTextNode(' Select all versions'));
   remove.type='button';remove.className='danger';
   toolbar.append(allLabel,remove);panel.insertBefore(toolbar,list);
   function updateSelection(){
    selectAll.checked=selected.size===revisions.length;
    selectAll.indeterminate=selected.size>0&&!selectAll.checked;
    remove.disabled=!selected.size;remove.textContent='Delete selected'+(selected.size?' · '+selected.size:'');
   }
   selectAll.onchange=()=>{
    selected.clear();
    if(selectAll.checked)for(const version of revisions)selected.add(version.rev);
    draw();
   };
   remove.onclick=()=>{
    const targets=[...selected];if(!targets.length)return;
    form('Delete '+targets.length+' saved '+(targets.length===1?'version':'versions')+'?',
     '<p>This permanently deletes the selected versions. The current document stays available.</p>',
     'Delete forever',async()=>{
      const result=await call('deleteRevision',{id:documentId,targets,confirm:true});
      if(active?.note.id===documentId){
       active.versions=result.versions;versions();await versionHistory();
      }
     });
   };
   const date=new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'});
   let chosen=0,all=false,previewRequest=0;
   async function show(version){
    chosen=version.rev;draw();
    const request=++previewRequest;
    preview.textContent='Loading preview…';
    try{
     const snapshot=await call('revision',{id:documentId,target:version.rev});
     if(request!==previewRequest||ticket!==drawerId||!preview.isConnected)return;
     preview.innerHTML='<h2>Version '+version.rev+' · Preview</h2><strong>'+esc(snapshot.title||'Untitled')+
      '</strong><pre style="white-space:pre-wrap;overflow-wrap:anywhere;max-height:28vh;overflow:auto;margin:0">'+esc(snapshot.body||'')+
      '</pre>'+btn('restore','Restore this version',String(version.rev))+btn('deleteRevision','Delete version',String(version.rev),'danger');
    }catch(error){if(request===previewRequest&&preview.isConnected)preview.textContent=error.message}
   }
   function draw(){
    list.replaceChildren();updateSelection();
    for(const version of (all?revisions:revisions.slice(0,5))){
     const item=document.createElement('button');item.type='button';
     item.style.cssText='display:grid;text-align:left;gap:3px;white-space:normal;overflow-wrap:anywhere';
     item.setAttribute('aria-pressed',String(chosen===version.rev));
     const when=version.time?date.format(new Date(version.time)):'';
     item.innerHTML='<strong>Version '+version.rev+'</strong>'+
      (when?'<small>'+esc(when)+'</small>':'')+'<small>'+esc(version.excerpt.trim()||version.title||'Empty document')+'</small>';
     const row=document.createElement('div'),check=document.createElement('input');
     row.style.cssText='display:grid;grid-template-columns:auto minmax(0,1fr);align-items:center;gap:8px';
     check.type='checkbox';check.checked=selected.has(version.rev);
     check.setAttribute('aria-label','Select version '+version.rev);
     check.onchange=()=>{if(check.checked)selected.add(version.rev);else selected.delete(version.rev);updateSelection()};
     item.onclick=()=>show(version);row.append(check,item);list.append(row);
    }
    if(revisions.length>5){
     const more=document.createElement('button');more.type='button';
     more.textContent=all?'Show recent versions':'Show '+(revisions.length-5)+' older versions';
     more.onclick=()=>{all=!all;draw()};list.append(more);
    }
   }
   draw();preview.textContent='Choose a version to preview it.';
  }catch(error){if(ticket===drawerId)q('side').querySelector('small').textContent=error.message}
 }
 function dirty(){pending=true;editId++;q('s').textContent='Unsaved';clearTimeout(timer);timer=setTimeout(save,750);if(q('y'))q('y').disabled=true}
 async function save(checkpoint=false){
 clearTimeout(timer);
 if(saveJob){
  if(!checkpoint)return saveJob;
  if(!await saveJob)return false;
  return save(true);
 }
 if(!pending&&!checkpoint)return true;
 saveJob=(async()=>{try{while(pending||checkpoint){
 const rev=editId;q('s').textContent='Saving…';
 const r=await call('save',{id:active.note.id,rev:active.note.rev,title:q('t').value,body:q('b').value,meta:active.meta,checkpoint:checkpoint===true});
 checkpoint=false;
 active.note=r.note;active.versions=r.versions;versions();reindex(r);
 pending=rev!==editId;if(!pending)q('s').textContent='Saved · v'+active.note.rev
 }return true}catch(e){q('s').textContent=e.message;message(e);return false}finally{saveJob=null}})();return saveJob
 }
 // Resolve wikilinks against the current catalog. Duplicate titles can be pinned to an ID.
 const norm=s=>String(s||'').trim().normalize('NFC').toLowerCase();
 const fold=s=>norm(s).normalize('NFD').replace(/\p{M}/gu,'');
 const usable=d=>!d.deleted&&d.title?.trim()&&!/[\[\]\r\n]/.test(d.title);
 function graph(){
  const titles=new Map(),ids=new Map(),incoming=new Map();
  for(const d of docs.filter(usable)){
   const k=norm(d.title);
   if(!titles.has(k))titles.set(k,[]);
   titles.get(k).push(d);ids.set(d.id,d)
  }
  function resolve(name,from){
   const key=norm(name),pin=key.match(/#([a-f0-9]{32})$/);
   if(pin&&ids.has(pin[1]))return ids.get(pin[1]);
   const list=titles.get(key)||[];
   if(list.length===1)return list[0];
   const local=list.filter(d=>project(d.node)?.id===project(from?.node)?.id);
   if(local.length===1)return local[0]
  }
  for(const d of docs)if(!d.deleted)for(const name of d.links||[]){
   const target=resolve(name,d);if(!target||target.id===d.id)continue;
   if(!incoming.has(target.id))incoming.set(target.id,new Set());
   incoming.get(target.id).add(d)
  }
  return {resolve,incoming,ids,titles}
 }
 let links=graph(),dismiss=()=>{},redraw=()=>{};
 function backlinkBox(id){
  const list=Array.from(links.incoming.get(id)||[]);
  return '<section class="wmentions" data-for="'+esc(id)+'"><strong>Mentioned in (Backlinks)</strong>'+
    (list.length?list.map(d=>btn('edit',label(d)+' · '+where(d.node),d.id)).join(''):'<small>No mentions yet</small>')+'</section>'
 }
 function reindex(r){
  const d=docs.find(x=>x.id===r.note.id);
  if(d)Object.assign(d,{title:r.note.title,links:r.links||[],rev:r.note.rev});
  links=graph();
  root.querySelectorAll('.wmentions').forEach(el=>{el.outerHTML=backlinkBox(el.dataset.for)});
  redraw()
 }
 const searchDialog=document.createElement('dialog');
 searchDialog.id='wsearch';searchDialog.setAttribute('aria-label','Writer search');
 searchDialog.innerHTML='<header><input aria-label="Search Writer" type="search" placeholder="Search projects, files and notes…" autocomplete="off"><button type="button" aria-label="Close search">×</button></header><div class="wresults"></div>';
 root.append(searchDialog);
 const query=searchDialog.querySelector('input'),results=searchDialog.querySelector('.wresults');
 searchDialog.querySelector('button').onclick=()=>searchDialog.close();
 searchDialog.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();searchDialog.close()}});
 dialog.addEventListener('close',()=>{if(queuedSearch&&!busy&&root.isConnected)search()});
 searchDialog.onclick=e=>{if(e.target===searchDialog)searchDialog.close()};
 function listPicker(el,items,choose){
  let selected=0;
  el.replaceChildren();
  if(!items.length)el.textContent='No matches';
  items.forEach((v,i)=>{
   const b=document.createElement('button');b.type='button';
   b.innerHTML='<span>'+esc(v.name)+'</span><small>'+esc(v.info)+'</small>';
   b.onmousedown=e=>e.preventDefault();b.onclick=()=>choose(v);
   b.classList.toggle('picked',!i);el.append(b)
  });
  el.scrollTop=0;
  return e=>{
   if(e.isComposing||!items.length)return;
   if(e.key==='Enter'){e.preventDefault();choose(items[selected]);return}
   if(!['ArrowDown','ArrowUp'].includes(e.key))return;
   e.preventDefault();el.children[selected].classList.remove('picked');
   selected=(selected+(e.key==='ArrowDown'?1:-1)+items.length)%items.length;
   el.children[selected].classList.add('picked');el.children[selected].scrollIntoView({block:'nearest'})
  }
 }
 const entry=d=>({id:d.id,name:label(d),info:d.type+' · '+where(d.node),action:'edit'});
 function matches(items,text){
  const k=fold(text);
  return items.filter(v=>fold(v.name+' '+v.info).includes(k)).sort((a,b)=>Number(fold(b.name).startsWith(k))-Number(fold(a.name).startsWith(k)))
 }
 let queuedSearch=false;
 function search(){
  if(!root.isConnected||searchDialog.open)return;
  if(busy||dialog.open){queuedSearch=true;return}
  queuedSearch=false;
  dismiss();query.value='';searchDialog.showModal();query.focus();
  const renderResults=()=>{
   const all=[...docs.filter(d=>!d.deleted).map(entry),...nodes.map(n=>({action:'folder',id:n.id,name:n.name,info:n.kind+' · '+where(n.parent||n.id)}))];
   query.onkeydown=listPicker(results,matches(all,query.value),v=>{
    if(busy)return;searchDialog.close();run(()=>go(v.action,v.id))
   })
  };
  query.oninput=renderResults;renderResults()
 }
 let launcher=document.getElementById('writer-launch');
 if(!launcher){
  launcher=document.createElement('button');launcher.id='writer-launch';launcher.type='button';
  launcher.textContent=/Mac|iPhone|iPad/.test(navigator.platform)?'Search · ⌘K':'Search · Ctrl+K';
  document.querySelector('.topbar')?.append(launcher)
 }
 launcher.onclick=search;
 function wireEditor(){
  const b=q('b'),m=active.meta,editorDoc=docs.find(d=>d.id===active.note.id);
  const wrap=document.createElement('div'),mirror=document.createElement('div'),menu=document.createElement('div');
  wrap.className='wsource';mirror.className='wmirror';mirror.setAttribute('aria-hidden','true');
  menu.className='wresults wcomplete';menu.hidden=true;
  b.before(wrap);wrap.append(mirror,b,menu);
  if(resources.includes(m.type))wrap.insertAdjacentHTML('afterend',backlinkBox(active.note.id));
  const syncScroll=()=>{mirror.scrollTop=b.scrollTop;mirror.scrollLeft=b.scrollLeft};
  function size(){
   if(!b.isConnected)return;
   const css=getComputedStyle(b);
   for(const p of ['padding','font','letterSpacing','wordSpacing','tabSize','textAlign','direction'])mirror.style[p]=css[p];
   mirror.style.width=b.clientWidth+'px';mirror.style.height=b.clientHeight+'px';syncScroll()
  }
  const observer=new ResizeObserver(()=>{if(!b.isConnected)observer.disconnect();else size()});observer.observe(b);
  b.addEventListener('scroll',syncScroll);
  redraw=()=>{
   mirror.replaceChildren();let last=0;
   const source=b.value;
   for(const hit of source.matchAll(/\[\[([^\[\]\r\n]{1,256})\]\]/g)){
    mirror.append(source.slice(last,hit.index));
    const mark=document.createElement('span');mark.textContent=hit[0];
    const dest=links.resolve(hit[1],editorDoc);
    if(dest)mark.dataset.link=dest.id;
    mirror.append(mark);last=hit.index+hit[0].length
   }
   wrap.classList.toggle('hasLinks',!!last);
   if(last)mirror.append(source.slice(last)+(source.endsWith('\n')?'\u200b':''));
   size()
  };
  dismiss=()=>{menu.hidden=true;menu.replaceChildren()};
  let control;
  function suggest(){
   dismiss();const end=b.selectionStart;
   if(end!==b.selectionEnd)return;
   const windowStart=Math.max(0,end-258),partial=b.value.slice(windowStart,end);
   const offset=partial.lastIndexOf('[[');if(offset<0)return;
   const start=windowStart+offset;
   if(start<0||end-start>258||end<start+2)return;
   const word=b.value.slice(start+2,end);
   if(/[\[\]\n\r]/.test(word))return;
   const candidates=docs.filter(d=>usable(d)&&d.id!==active.note.id);
   candidates.sort((a,c)=>Number(project(c.node)?.id===project(here)?.id)-Number(project(a.node)?.id===project(here)?.id));
   menu.hidden=false;
   control=listPicker(menu,matches(candidates.map(entry),word).slice(0,40),v=>{
    const ref=v.name.trim()+((links.titles.get(norm(v.name))?.length||0)>1?'#'+v.id:'');
    const stop=b.value.startsWith(']]',end)?end+2:end;
    if(b.value.length+ref.length+4-(stop-start)>b.maxLength){toast('Document too long.');return}
    b.setRangeText('[['+ref+']]',start,stop,'end');b.focus();b.dispatchEvent(new Event('input',{bubbles:true}))
   })
  }
  b.addEventListener('input',e=>{redraw();if(!e.isComposing)suggest()});
  b.addEventListener('blur',dismiss);
  b.addEventListener('keydown',e=>{
   if(!menu.hidden){
    if(e.key==='Escape'){dismiss();e.preventDefault();return}
    if(['ArrowLeft','ArrowRight','Home','End','Tab'].includes(e.key))dismiss();
    else control(e)
   }
  });
  b.addEventListener('click',e=>{
   dismiss();if(b.selectionStart!==b.selectionEnd)return;
   for(const span of mirror.querySelectorAll('span')){
    if(!Array.from(span.getClientRects()).some(r=>e.clientX>=r.left&&e.clientX<=r.right&&e.clientY>=r.top&&e.clientY<=r.bottom))continue;
    if(span.dataset.link)references(span.dataset.link);else toast('No unique match. Type [[ to select a file.');
    break
   }
  });
  const grip=document.createElement('div'),sidePanel=q('side'),desk=sidePanel.parentElement;
  grip.className='wgrip';grip.tabIndex=0;grip.setAttribute('role','separator');grip.setAttribute('aria-label','Resize panel');grip.setAttribute('aria-orientation','vertical');
  sidePanel.before(grip);
  function width(px){
   const w=Math.min(desk.clientWidth*.6,Math.max(230,px));
   sidePanel.style.setProperty('--split',w+'px');grip.setAttribute('aria-valuenow',Math.round(100*w/desk.clientWidth))
  }
  grip.onpointerdown=e=>{grip.setPointerCapture(e.pointerId);e.preventDefault()};
  grip.onpointermove=e=>{if(grip.hasPointerCapture(e.pointerId))width(desk.getBoundingClientRect().right-e.clientX)};
  grip.onkeydown=e=>{if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();width(sidePanel.offsetWidth+(e.key==='ArrowLeft'?20:-20))}};
  q('format').onchange=async e=>{
   const ext=e.target.value;if(!ext)return;
   if(['docx','pdf','odt','html'].includes(ext)){
    e.target.value='';
    try{await exportDocument(ext,b.value)}catch(error){toast(error.message)}
    return;
   }
   const a=document.createElement('a');
   const raw=ext==='md'?b.value:exportText();
   a.href=URL.createObjectURL(new Blob([raw],{type:(ext==='md'?'text/markdown':'text/plain')+';charset=utf-8'}));
   a.download=(q('t').value.trim()||'Note').replace(/[\\/:*?"<>|]/g,'_')+'.'+ext;
   a.click();e.target.value='';setTimeout(()=>URL.revokeObjectURL(a.href),3000)
  };
  redraw()
 }
 function imageViewer(preview,actions,file,url,view={},fullSize=true){
  const article=preview.closest('article')||preview.closest('#wside');
  if(fullSize)article.closest('.desk').classList.add('image-desk');
  const readOnly=fullSize&&article.querySelector(':scope > small');if(readOnly)actions.prepend(readOnly);
  const title=fullSize&&article.querySelector('h1');
  if(title)title.title=file.name;
  const viewport=document.createElement('div'),image=document.createElement('img');
  const controls=document.createElement('div'),status=document.createElement('output');
  viewport.style.cssText='position:relative;display:grid;place-items:center;overflow:hidden;min-height:240px;flex:1;background:#090f17;border-radius:8px;cursor:grab;touch-action:none';
  preview.style.cssText='flex:1;min-height:240px;display:flex;flex-direction:column';
  image.alt=file.name;image.draggable=false;
  image.style.cssText='display:block;position:absolute;max-width:none;max-height:none;user-select:none;pointer-events:none';
  controls.style.cssText='display:flex;flex-wrap:wrap;align-items:center;gap:6px';
  status.setAttribute('aria-live','polite');
  let {zoom=1,angle=0,x=0,y=0}=view,drag=null;
  function draw(){
   if(!image.naturalWidth)return;
   const turned=angle%180!==0;
   const width=turned?image.naturalHeight:image.naturalWidth;
   const height=turned?image.naturalWidth:image.naturalHeight;
   const fit=Math.min(viewport.clientWidth/width,viewport.clientHeight/height);
   image.style.width=(image.naturalWidth*fit)+'px';
   image.style.height=(image.naturalHeight*fit)+'px';
   image.style.transform='translate('+x+'px,'+y+'px) rotate('+angle+'deg) scale('+zoom+')';
   status.textContent=Math.round(zoom*100)+'%';
  }
  function changeZoom(factor){
   zoom=Math.min(8,Math.max(0.25,zoom*factor));draw();
  }
  function button(label,fn){
   const el=document.createElement('button');el.type='button';el.textContent=label;el.onclick=fn;controls.append(el);
  }
  button('Zoom −',()=>changeZoom(1/1.2));
  button('Zoom +',()=>changeZoom(1.2));
  button('Rotate left',()=>{angle=(angle+270)%360;x=y=0;draw()});
  button('Rotate right',()=>{angle=(angle+90)%360;x=y=0;draw()});
  button('Fit image',()=>{zoom=1;x=y=0;draw()});
  controls.append(status);
  button('Full screen',async()=>{
   try{
    if(document.fullscreenElement===article)await document.exitFullscreen();
    else await article.requestFullscreen();
   }catch{toast('Full screen is unavailable.')}
  });
  const fullscreen=controls.lastElementChild;
  article.onfullscreenchange=()=>{fullscreen.textContent=document.fullscreenElement===article?'Exit full screen':'Full screen'};

  actions.append(controls);viewport.append(image);preview.append(viewport);
  viewport.addEventListener('wheel',e=>{
   if(e.deltaY){e.preventDefault();changeZoom(e.deltaY<0?1.2:1/1.2)}
  },{passive:false});
  viewport.onpointerdown=e=>{
   if(!e.isPrimary||e.button!==0)return;
   viewport.setPointerCapture(e.pointerId);
   drag={id:e.pointerId,x:e.clientX-x,y:e.clientY-y};viewport.style.cursor='grabbing';
  };
  viewport.onpointermove=e=>{
   if(drag?.id!==e.pointerId)return;
   x=e.clientX-drag.x;y=e.clientY-drag.y;draw();
  };
  viewport.onlostpointercapture=()=>{drag=null;viewport.style.cursor='grab'};
  image.onload=draw;
  image.onerror=()=>{viewport.textContent='Image preview unavailable.'};
  const resize=new ResizeObserver(draw);resize.observe(viewport);
  image.src=url;
  return {dispose:()=>resize.disconnect(),view:()=>({zoom,angle,x,y})};
 }
 function importedFileEditor(){
  const {note,meta}=active;
  book.innerHTML='<section class="desk"><article><header>'+btn('writerBack','← Back')+
   '<h1>'+esc(label(note))+'</h1>'+btn('delete','Delete','','danger')+'</header>'+
   '<small>Read only</small><div id="wfileActions"></div><div id="wfilePreview"></div></article></section>';
  showFileLibrary(note.id,q('fileActions'),q('filePreview'));
 }
 function showFileLibrary(id,actions,preview,owner='',selection=''){
  const file=docs.find(d=>d.id===id);
  if(!file)return;
  const favorite=library[id]?.favorite;
  const availableMarks=marks.filter(m=>m.file===id);
  const links=fileLinks.filter(l=>l.file===id);
  const controls=document.createElement('div'),media=document.createElement('div');
  actions.replaceChildren();
  preview.replaceChildren(media);
  preview.style.cssText='display:flex;flex-direction:column;flex:1;min-height:320px';
  media.style.cssText='flex:1;min-height:320px;display:flex;flex-direction:column';
  controls.style.cssText='display:flex;align-items:center;gap:8px;flex-wrap:wrap';
  actions.append(controls);
  const button=(label,fn)=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=fn;controls.append(b);return b};
  const mutate=(op,payload,next=selection)=>run(async()=>{
   await call(op,{file:id,...payload});await refresh();
   if(actions.isConnected){if(owner)q('linkedFiles')?.dispatchEvent(new Event('writer-links-updated'));showFileLibrary(id,actions,preview,owner,next);}
  });
  button(favorite?'★ Favorite':'☆ Favorite',()=>mutate('fileLibrary',{favorite:!favorite}));
  button('Tags',()=>form('Edit tags','<label>Tags, separated by commas<input id="wfileTags" maxlength="800" value="'+esc((library[id]?.tags||[]).join(', '))+'"></label>','Save',async()=>{
   await call('fileLibrary',{file:id,tags:q('fileTags').value.split(',').map(t=>t.trim()).filter(Boolean)});await refresh();
   if(actions.isConnected)showFileLibrary(id,actions,preview,owner,selection);
  }));
  function selectBookmark(mark){
   showFileLibrary(id,actions,preview,owner,mark);
  }
  if(availableMarks.length){
   const select=document.createElement('select');select.setAttribute('aria-label','Bookmark');
   select.innerHTML=options([['','Original view'],...availableMarks.map(m=>[m.id,m.label])],selection);
   select.onchange=()=>selectBookmark(select.value);controls.append(select);
  }
  if(owner){
   const linked=links.some(l=>l.owner===owner&&l.mark===selection);
   button(linked?'Unlink reference':'Link reference',()=>mutate('fileLink',{owner,mark:selection,remove:linked}));
  }else{
   const related=[...new Set(links.map(l=>l.owner))].map(id=>docs.find(d=>d.id===id)).filter(d=>d&&visible(d));
   if(related.length){
    const select=document.createElement('select');select.setAttribute('aria-label','Referenced by');
    select.innerHTML=options([['','Referenced by'],...related.map(d=>[d.id,label(d)+' · '+where(d.node)])]);
    select.onchange=()=>{if(select.value)run(()=>go('edit',select.value))};controls.append(select);
   }
  }
  // Recording a recent file is independent of the current editor state.
  call('fileLibrary',{file:id,recent:true}).catch(()=>{});
  const valid=()=>controls.isConnected;
  const selected=availableMarks.find(m=>m.id===selection)?.view||{};
  Promise.all([call('get',{id}),file.attachment?assetBlob(id):null]).then(([documentData,asset])=>{
   if(!valid())return;
   if(documentData.note.body){
    const text=document.createElement('pre');text.style.whiteSpace='pre-wrap';
    text.textContent=documentData.note.body;media.append(text);
   }
   if(!asset)return;
   const url=URL.createObjectURL(asset.blob);
   const download=document.createElement('a');download.href=url;download.download=asset.name;download.textContent='Download original';controls.append(download);
   let dispose=()=>{};
   function addBookmark(view,page){
    form('Add bookmark','<label>Name<input id="wmarkName" required maxlength="120"></label>'+
     (page?'<label>PDF page<input id="wmarkPage" type="number" min="1" max="100000" required value="'+(selected.page||1)+'"></label>':''),'Save',async()=>{
     const r=await call('fileMark',{file:id,label:q('markName').value,view:page?{page:Number(q('markPage').value)}:view});
     await refresh();
     if(valid())selectBookmark(r.id);
    });
   }
   if(asset.mime.startsWith('image/')){
    const viewer=imageViewer(media,actions,asset,url,selected,!owner);dispose=viewer.dispose;
    button('Bookmark image view',()=>addBookmark(viewer.view(),false));
   }else if(asset.mime==='application/pdf'){
    const reader=document.createElement('iframe');reader.title='PDF reader — '+asset.name;
    reader.style.cssText='flex:1;min-height:320px;width:100%;border:0';
    reader.src=url+'#page='+(selected.page||1)+'&view=FitH';media.append(reader);
    button('Bookmark page',()=>addBookmark({},true));
    button('Full screen',()=>{media.requestFullscreen().catch(()=>toast('Full screen is unavailable.'))});
    if(!owner)preview.closest('.desk').classList.add('pdf-desk');
   }
   const observer=new MutationObserver(()=>{
    if(!valid()){dispose();URL.revokeObjectURL(url);observer.disconnect()}
   });
   observer.observe(book,{childList:true,subtree:true});
  }).catch(error=>{if(valid())media.textContent=error.message});
 }
 function organizeFiles(){
  const files=[...selectedFiles].filter(id=>docs.some(d=>d.id===id&&isImported(d)&&visible(d)));
  if(!files.length)return toast('Select files to organize.');
  const projects=ordered(nodes.filter(n=>!n.parent&&!n.meta.paused),true);
  form('Organize '+files.length+' files','<label>Add to project<select id="wbatchProject">'+options([['','Keep current projects'],...projects.map(p=>[p.id,p.name])])+'</select></label>'+
   '<label>Add tags, separated by commas<input id="wbatchTags" maxlength="800"></label>','Apply',async()=>{
   await call('fileBatch',{files,project:q('batchProject').value,tags:q('batchTags').value.split(',').map(t=>t.trim()).filter(Boolean)});
   selectedFiles.clear();await refresh();rows();
  });
 }
 function linkedFiles(){
  const owner=active?.note.id;if(!owner)return;
  const files=ordered(docs.filter(d=>isImported(d)&&visible(d)));
  let linked=fileLinks.filter(l=>l.owner===owner&&files.some(f=>f.id===l.file));
  side('References','<label>Pane width<input id="wreferenceWidth" type="range" min="30" max="60" value="44" aria-label="Reference pane width"></label>'+
   '<label>Linked references<select id="wlinkedFiles">'+options([['','Choose a linked reference'],...linked.map((l,i)=>[String(i),label(files.find(f=>f.id===l.file))+(l.mark?' · '+(marks.find(m=>m.id===l.mark)?.label||'Bookmark'):'')])])+'</select></label>'+
   '<label>World &amp; Files<select id="wreferencePick">'+options([['','Choose a file'],...files.map(f=>[f.id,label(f)+' · '+where(f.node)])])+'</select></label>'+
   '<div id="wreferenceActions"></div><div id="wreferencePreview"></div>');
  const drawer=q('side');
  const resize=()=>drawer.style.setProperty('--split',q('referenceWidth').value+'%');
  q('referenceWidth').oninput=resize;resize();
  const show=(id,mark)=>{if(id)showFileLibrary(id,q('referenceActions'),q('referencePreview'),owner,mark)};
  q('referencePick').onchange=e=>show(e.target.value,'');
  q('referencePreview').style.minHeight='320px';
  q('referencePreview').style.flex='1';
  q('linkedFiles').addEventListener('writer-links-updated',e=>{
   linked=fileLinks.filter(l=>l.owner===owner&&files.some(f=>f.id===l.file));
   e.target.innerHTML=options([['','Choose a linked reference'],...linked.map((l,i)=>[String(i),label(files.find(f=>f.id===l.file))+(l.mark?' · '+(marks.find(m=>m.id===l.mark)?.label||'Bookmark'):'')])]);
  });
  q('linkedFiles').onchange=e=>{if(e.target.value!==''){const link=linked[Number(e.target.value)];show(link.file,link.mark)}};
  if(linked.length){q('linkedFiles').value='0';show(linked[0].file,linked[0].mark)}
 }
 function editor(){
 const m=active.meta,k=m.type||'Text',n=active.note;
 if(m.imported||m.attachment)return importedFileEditor();
 book.innerHTML=crumb()+'<section class="desk"><article><header>'+btn('writerBack','← Back')+'<input aria-label="Title" id="wt" maxlength="160" placeholder="Untitled">'+btn('delete','Delete','','danger')+btn('refs','Files')+btn('linkedFiles','References')+(['Location','Scene'].includes(k)?btn('details',k+' details'):'')+'</header><textarea id="wb" placeholder="Start writing…" aria-label="Document" maxlength="500000"></textarea><footer><small id="wc"></small><label><input id="wspaces" type="checkbox" checked> Spaces</label></footer><footer><small id="ws" role="status">Saved · v'+n.rev+'</small>'+btn('save','Save')+'<select id="wformat" aria-label="Export"><option value="" disabled selected>Export ↓</option><option value="docx">Word (.docx)</option><option value="pdf">PDF</option><option value="odt">OpenDocument (.odt)</option><option value="html">HTML</option><option value="md">.md</option><option value="txt">.txt</option></select><button id="whistoryButton" data-wact="versionHistory">History</button></footer></article><aside id="wside" hidden></aside></section>';
 q('t').value=n.title;q('b').value=n.body;versions();
 if(k==='Text'&&inNotesAndDocuments(here))q('c').closest('footer').style.display='none';
 let frame;q('b').oninput=()=>{dirty();cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>{if(q('b'))counts()})};q('t').oninput=dirty;q('b').onselect=q('b').onclick=q('spaces').onchange=counts;counts();
 if(k==='Character'){
  q('b').closest('article').classList.add('sheetArticle');
  sheet()
 }else{if(fields[k].length)details();requestAnimationFrame(()=>q('b')?.focus())}
 wireEditor();
 if(m.attachment){const a=document.createElement('button');a.type='button';a.textContent='View / download '+m.attachment;a.dataset.wact='asset';a.dataset.wid=n.id;q('b').before(a)}
 if(active.note.id&&m.attachment)q('side').hidden=true;
 if(project(here))projectFormat()
 }
 async function exportDocument(format,body){
  const title=q('t').value.trim()||'Untitled';
  const filename=title.replace(/[\\/:*?"<>|]/g,'_');
  const character=active.meta.type==='Character';
  const paperback=project(here),key='vi.writer.format.'+paperback?.id;
  let cfg={align:'left',font:'serif',size:12};
  if(paperback)try{Object.assign(cfg,JSON.parse(localStorage.getItem(key)||'{}'))}catch{}
  const align=choice=>['left','right','center','justify'].includes(choice)?choice:'left';
  const fonts={serif:'Liberation Serif','system-ui':'Liberation Sans',monospace:'Liberation Mono'};
  const font=fonts[cfg.font]||fonts.serif;
  const screenplay=paperback?.kind==='Screenplay';
  const points=Number.isFinite(Number(cfg.size))?Math.max(9,Math.min(24,Math.round(Number(cfg.size)*.75))):12;
  const blocks=paragraphBlocks(character?exportText():body,character?'':active.meta.blockLayout);
  const paragraphs=[];
  for(const block of blocks){
   const lines=block.value.split('\n');
   if(block.style==='dialogue')paragraphs.push({text:lines.shift()||'',align:'center',kind:'cue'});
   paragraphs.push({text:lines.join('\n'),align:align(block.align||(block.style==='text'?cfg.align:'left')),
    kind:block.style==='dialogue'?(screenplay?'screenplay':'play'):'text'});
  }
  if(format==='docx'||format==='odt'){
   const data=await call('exportDocument',{format,title,font,points,paragraphs});
   const bytes=Uint8Array.from(atob(data.data),c=>c.charCodeAt(0));
   const url=URL.createObjectURL(new Blob([bytes],{type:data.mime}));
   downloadAsset(url,filename+'.'+format);setTimeout(()=>URL.revokeObjectURL(url),5000);return;
  }
  const styles='@page{size:A4;margin:20mm}body{max-width:175mm;margin:auto;padding:16px;color:#111;background:#fff;font:'+points+'pt/1.5 "'+font+'",serif}h1{font-size:1.55em;overflow-wrap:anywhere}p{white-space:pre-wrap;overflow-wrap:anywhere;margin:0 0 .85em}.cue{font-weight:bold;break-after:avoid;margin-bottom:.15em}.screenplay{max-width:38ch;margin-inline:auto}.play{max-width:54ch;margin-inline:auto}@media print{body{padding:0}}';
  const html='<!doctype html><html lang="fr"><meta charset="utf-8"><title>'+esc(title)+'</title><style>'+styles+'</style><body><h1>'+esc(title)+'</h1>'+
   paragraphs.map(p=>'<p class="'+p.kind+'" style="text-align:'+p.align+'">'+esc(p.text)+'</p>').join('')+'</body></html>';
  if(format==='html'){
   const url=URL.createObjectURL(new Blob([html],{type:'text/html;charset=utf-8'}));
   downloadAsset(url,filename+'.html');setTimeout(()=>URL.revokeObjectURL(url),5000);return;
  }
  const frame=document.createElement('iframe');frame.title='PDF print preview';
  frame.style.cssText='position:fixed;left:-10000px;top:0;width:800px;height:1100px;border:0';
  frame.onload=()=>{
   const preview=frame.contentWindow;
   if(!preview){frame.remove();toast('Print preview unavailable.');return}
   preview.addEventListener('afterprint',()=>frame.remove(),{once:true});
   try{preview.print()}catch{frame.remove();toast('Print preview unavailable.')}
  };
  frame.srcdoc=html;document.body.append(frame);
 }
 function paragraphFingerprint(text){
  let hash=2166136261;
  for(let i=0;i<text.length;i++)hash=Math.imul(hash^text.charCodeAt(i),16777619);
  return (hash>>>0).toString(36);
 }
 function paragraphBlocks(text,layout){
  let saved=[];
  try{const parsed=JSON.parse(layout||'[]');if(Array.isArray(parsed))saved=parsed}catch{}
  const alignments=['','left','center','right','justify'];
  const styles=['text','dialogue','narration'];
  const unpack=(value,separator,entry)=>({value,separator,
   align:alignments[entry?.[3]]||'',style:styles[entry?.[4]]||'text'});
  let offset=0;
  const exact=[];
  for(const entry of saved){
   if(!Array.isArray(entry)||!Number.isInteger(entry[0])||entry[0]<0||!Number.isInteger(entry[1])||entry[1]<0)break;
   const value=text.slice(offset,offset+entry[0]);offset+=entry[0];
   const separator=text.slice(offset,offset+entry[1]);offset+=entry[1];
   if(value.length!==entry[0]||separator.length!==entry[1]||paragraphFingerprint(value)!==entry[2]||/[^\n \t]/.test(separator))break;
   exact.push(unpack(value,separator,entry));
  }
  if(exact.length&&exact.length===saved.length&&offset===text.length)return exact;
  const parts=text.split(/(\n[ \t]*\n(?:[ \t]*\n)*)/);
  const known=new Map();
  for(const entry of saved){
   if(!Array.isArray(entry))continue;
   known.set(entry[2],known.has(entry[2])?null:entry);
  }
  const blocks=[];
  for(let i=0;i<parts.length;i+=2){
   const value=parts[i],fingerprint=paragraphFingerprint(value);
   const entry=saved[i/2]?.[2]===fingerprint?saved[i/2]:known.get(fingerprint);
   blocks.push(unpack(value,parts[i+1]||'',entry));
  }
  return blocks;
 }
 function dialogueCue(value){
  const line=value.trim().normalize('NFC');
  if(line.length<2||line.length>32||!/^[\p{Lu}][\p{Lu}\p{M}]*(?:[-’'][\p{Lu}][\p{Lu}\p{M}]*)*$/u.test(line))return '';
  return /^(INT|EXT|FIN|END|ACTE|ACT|SCENE|SCÈNE|FADE|CUT|NOIR|BLACKOUT)$/.test(line)?'':line;
 }
 function blockControls(bar,wrap,b,align,appearance,scripted){
  const alignments=['','left','center','right','justify'];
  const styles=['text','dialogue','narration'];
  const blockPane=document.createElement('div');
  blockPane.hidden=true;
  blockPane.style.cssText='flex:1;min-height:180px;overflow:auto;background:#0d1926;border:1px solid var(--edge);border-radius:9px;padding:12px;box-sizing:border-box';
  wrap.after(blockPane);
  function button(label,fn){
   const action=document.createElement('button');action.type='button';action.textContent=label;
   action.onclick=fn;bar.append(action);return action;
  }
  let blocks=[],current=0,editors=[];
  const toggle=button('Edit blocks',()=>{
   if(blockPane.hidden)openBlocks();
   else{blockPane.hidden=true;wrap.hidden=false;toggle.textContent='Edit blocks';redraw();b.focus()}
  });
  if(scripted){
   button('Add dialogue',()=>insert('dialogue'));
   button('Add narration',()=>insert('narration'));
  }
  function applyAppearance(){
   const cfg=appearance();
   blockPane.style.fontFamily=cfg.font;
   blockPane.style.fontSize=cfg.size+'px';
   blockPane.style.lineHeight=cfg.spacing;
   for(const area of blockPane.querySelectorAll('textarea')){
    area.style.textIndent=cfg.indent&&area.dataset.paragraph==='text'?'2em':'0';
    area.style.textAlign=area.dataset.alignment||cfg.align;
    fit(area);
   }
  }
  function fit(area){
   area.style.height='0px';area.style.height=Math.max(42,area.scrollHeight+2)+'px';
  }
  function serialize(){
   const text=blocks.map(block=>block.value+block.separator).join('');
   if(text.length>500000){toast('The document has reached its text limit.');return false}
   const state=blocks.map(block=>[block.value.length,block.separator.length,paragraphFingerprint(block.value),
    alignments.indexOf(block.align),styles.indexOf(block.style)]);
   const encoded=JSON.stringify(state);
   if(encoded.length>120000){toast('Too many formatted blocks.');return false}
   b.value=text;active.meta.blockLayout=encoded;dirty();counts();return true;
  }
  function showAlignment(){
   align.value=blocks[current]?.align||(blocks[current]?.style==='text'?appearance().align:'left');
  }
  function renderBlocks(){
   blockPane.replaceChildren();editors=[];
   blocks.forEach((block,index)=>{
    const row=document.createElement('div');
    row.style.cssText='margin:0 auto 8px;max-width:'+(block.style==='dialogue'?(appearance().screenplay?'38ch':'54ch'):'none');
    const area=document.createElement('textarea');
    area.rows=1;area.maxLength=500000;
    area.style.cssText='width:100%;display:block;resize:none;overflow:hidden;background:transparent';
    area.dataset.paragraph=block.style;
    area.dataset.alignment=block.align||(block.style==='text'?'':'left');
    area.setAttribute('aria-label',(block.style==='narration'?'Narration':block.style==='dialogue'?'Dialogue':'Paragraph')+' '+(index+1));
    area.placeholder=block.style==='dialogue'?'Write dialogue…':block.style==='narration'?'Describe the action…':'Write a paragraph…';
    let cue=null,action=null;
    function populateDialogue(value){
     const newline=value.indexOf('\n');
     cue.value=newline<0?value:value.slice(0,newline);
     const rest=newline<0?'':value.slice(newline+1);
     const direction=action?/^(\([^\n]*\))\n/.exec(rest):null;
     if(action)action.value=direction?.[1]||'';
     area.value=direction?rest.slice(direction[0].length):rest;
    }
    if(block.style==='dialogue'){
     cue=document.createElement('input');cue.type='text';cue.maxLength=120;
     cue.placeholder='CHARACTER';cue.setAttribute('aria-label','Character name');
     cue.style.cssText='display:block;width:100%;background:transparent;text-align:center;text-transform:uppercase;font-weight:650';
     row.append(cue);
     if(scripted){
      action=document.createElement('input');action.type='text';action.maxLength=180;
      action.placeholder='(Action or delivery, optional)';action.setAttribute('aria-label','Optional dialogue action');
      action.style.cssText='display:block;width:90%;margin:3px auto;background:transparent;font-style:italic';
      action.onkeydown=e=>{
       if(!plainEnter(e))return;
       e.preventDefault();
       const value=action.value.trim().replace(/^\(/,'').replace(/\)$/,'').trim();
       action.value=value?'('+value+')':'';
       update();area.focus();
      };
      row.append(action);
     }
     populateDialogue(block.value);
     cue.onkeydown=e=>{if(plainEnter(e)){e.preventDefault();(action||area).focus()}};
    }else area.value=block.value;
    const select=()=>{current=index;showAlignment()};
    const update=()=>{
     const before=block.value;
     const direction=action?.value.trim().replace(/^\(/,'').replace(/\)$/,'').trim();
     block.value=cue?cue.value.toUpperCase()+'\n'+(direction?'('+direction+')\n':'')+area.value:area.value;
     if(!serialize()){
      block.value=before;
      if(cue)populateDialogue(before);
      else area.value=before;
     }
     fit(area);
    };
    area.onfocus=select;area.oninput=update;
    if(scripted&&!cue)area.onkeydown=e=>{
     if(!plainEnter(e)||area.selectionStart!==area.selectionEnd||area.selectionEnd!==area.value.length)return;
     const split=cueAtEnd(area.value);if(!split)return;
     e.preventDefault();convertCue(index,split);
    };
    if(cue){cue.onfocus=select;cue.oninput=update}
    if(action){action.onfocus=select;action.oninput=update}
    row.append(area);blockPane.append(row);editors.push({area,cue,action});
   });
   applyAppearance();showAlignment();
  }
  function openBlocks(focus=true){
   const start=b.selectionStart,end=b.selectionEnd;
   blocks=paragraphBlocks(b.value,active.meta.blockLayout);
   let from=0;const covered=[];
   blocks.forEach((block,i)=>{
    const to=from+block.value.length+block.separator.length;
    if(end>start?start<to&&end>from:start>=from&&(start<to||i===blocks.length-1))covered.push(i);
    from=to;
   });
   current=covered[0]??0;
   wrap.hidden=true;blockPane.hidden=false;toggle.textContent='Edit plain text';
   renderBlocks();
   if(focus)editors[current]?.area.focus();
   return covered;
  }
  const plainEnter=e=>e.key==='Enter'&&!e.defaultPrevented&&!e.isComposing&&!e.shiftKey&&!e.ctrlKey&&!e.altKey&&!e.metaKey;
  function cueAtEnd(value){
   const boundary=value.lastIndexOf('\n')+1;
   const name=dialogueCue(value.slice(boundary));
   return name?{name,prefix:value.slice(0,boundary).replace(/\n$/,'')}:null;
  }
  function convertCue(index,split){
   const before=blocks,original=blocks[index];
   const dialogue={value:split.name+'\n',separator:original.separator,align:'',style:'dialogue'};
   const replacements=split.prefix?[{...original,value:split.prefix,separator:'\n\n'},dialogue]:[dialogue];
   blocks=[...blocks.slice(0,index),...replacements,...blocks.slice(index+1)];
   if(!serialize()){blocks=before;return}
   current=index+replacements.length-1;
   renderBlocks();(editors[current].action||editors[current].area).focus();
  }
  if(scripted)b.addEventListener('keydown',e=>{
   if(!plainEnter(e)||b.selectionStart!==b.selectionEnd)return;
   const raw=b.value,position=b.selectionEnd;
   // Only convert a cue at the end of a block, without consuming existing prose.
   if(position<raw.length&&!/^\n[ \t]*\n/.test(raw.slice(position)))return;
   const split=cueAtEnd(raw.slice(0,position));if(!split)return;
   const parsed=paragraphBlocks(raw,active.meta.blockLayout);
   let offset=0;
   const index=parsed.findIndex(block=>{
    const ends=offset+block.value.length;
    offset=ends+block.separator.length;
    return ends===position;
   });
   if(index<0||parsed[index].style==='dialogue')return;
   const local=cueAtEnd(parsed[index].value);if(!local)return;
   e.preventDefault();openBlocks(false);convertCue(index,local);
  },true);
  function insert(style){
   if(blockPane.hidden)openBlocks(false);
   const position=blocks[current].value.trim()||blocks[current].style!=='text'?current+1:current;
   const block={value:style==='dialogue'?'\n':'',separator:'',align:'',style};
   const next=blocks.slice();
   if(position===current)next[current]={...block,separator:blocks[current].separator};
   else{
    const previous=next[position-1];
    if(!previous.separator)next[position-1]={...previous,separator:'\n\n'};
    block.separator=position<next.length?'\n\n':'';
    next.splice(position,0,block);
   }
   const before=blocks;blocks=next;
   if(!serialize()){blocks=before;return}
   current=position;renderBlocks();(editors[current].cue||editors[current].area).focus();
  }
  align.onchange=()=>{
   const value=align.value,targets=blockPane.hidden?openBlocks(false):[current];
   const touched=targets.length?targets:[current];
   const before=touched.map(i=>blocks[i].align);
   touched.forEach(i=>{blocks[i].align=value});
   if(!serialize())touched.forEach((i,j)=>{blocks[i].align=before[j]});
   touched.forEach(i=>{editors[i].area.dataset.alignment=blocks[i].align});
   applyAppearance();editors[current]?.area.focus();showAlignment();
  };
  if(active.meta.blockLayout)openBlocks(false);
  return applyAppearance;
 }
 function projectFormat(){
  const b=q('b'),wrap=b.closest('.wsource'),key='vi.writer.format.'+project(here).id;
  let cfg={align:'justify',indent:true,font:'serif',size:17,spacing:'1.85'};
  try{Object.assign(cfg,JSON.parse(localStorage.getItem(key)||'{}'))}catch{}
  const bar=document.createElement('div');bar.className='wformatting';
  bar.innerHTML='<label>Font <select aria-label="Font"><option value="serif">Serif</option><option value="system-ui">Sans serif</option><option value="monospace">Monospace</option></select></label><label>Size <select aria-label="Font size">'+[13,14,15,16,17,18,20,22,24,28,32].map(n=>'<option>'+n+'</option>').join('')+'</select></label><label>Spacing <select aria-label="Line spacing"><option>1.3</option><option>1.6</option><option>1.85</option><option>2</option><option>2.5</option></select></label><label>Alignment <select aria-label="Paragraph alignment"><option value="justify">Justified</option><option value="left">Left</option><option value="center">Center</option><option value="right">Right</option></select></label><label><input type="checkbox"> First-line indent</label>';
  wrap.before(bar);
  const align=bar.querySelector('[aria-label="Paragraph alignment"]'),indent=bar.querySelector('input'),font=bar.querySelector('[aria-label="Font"]'),size=bar.querySelector('[aria-label="Font size"]'),spacing=bar.querySelector('[aria-label="Line spacing"]');
  font.value=['serif','system-ui','monospace'].includes(cfg.font)?cfg.font:'serif';size.value=String(cfg.size||17);spacing.value=cfg.spacing||'1.85';
  align.value=['justify','left','center','right'].includes(cfg.align)?cfg.align:'justify';indent.checked=cfg.indent!==false;
  const kind=project(here).kind,screenplay=kind==='Screenplay';
  let updateBlocks=()=>{};
  function apply(){
   cfg={...cfg,indent:indent.checked,font:font.value,size:Number(size.value),spacing:spacing.value};
   wrap.style.setProperty('--font',cfg.font);wrap.style.setProperty('--size',cfg.size+'px');wrap.style.setProperty('--leading',cfg.spacing);
   localStorage.setItem(key,JSON.stringify(cfg));
   wrap.classList.add('project-format');wrap.style.setProperty('--align',cfg.align);
   wrap.style.setProperty('--indent',cfg.indent?'2em':'0px');
   redraw();updateBlocks();
  }
  font.onchange=size.onchange=spacing.onchange=apply;indent.onchange=()=>{
   if(wrap.hidden){apply();return}
   if(indent.checked){
    const old=b.value, next=old.replace(/^(?![\s#>*+\-\d]|$)(?=.)/gm,(m,offset)=>offset===0?m:'\u2003');
    if(next!==old){b.value=next;dirty();redraw();counts()}
   }
   if(!indent.checked){const next=b.value.replace(/^ /gm,'');if(next!==b.value){b.value=next;dirty();redraw();counts()}}
   apply()
  };apply();
  updateBlocks=blockControls(bar,wrap,b,align,()=>({...cfg,screenplay}),
   ['Play','Screenplay'].includes(kind)&&active.meta.type==='Scene');
  // Normalize paragraph indentation on the next edit, preserving the selection.
  b.addEventListener('input',()=>{
   if(!indent.checked||!b.value.includes('\n'))return;
   const old=b.value, start=b.selectionStart,end=b.selectionEnd;
   const pattern=/^(?![\s#>*+\-\d]|$)(?=.)/gm;
   const adjust=pos=>pos+[...old.matchAll(pattern)].filter(m=>m.index>0&&m.index<pos).length;
   const next=old.replace(pattern,(m,offset)=>offset===0?m:'\u2003');
   if(next!==old){b.value=next;b.setSelectionRange(adjust(start),adjust(end));redraw()}
  },true);
  // Indent new paragraphs with a Unicode em space, valid Markdown text.
  b.addEventListener('keydown',e=>{
   if(e.key!=='Enter'||e.shiftKey||e.isComposing||!indent.checked||e.ctrlKey||e.metaKey||e.altKey)return;
   if(e.defaultPrevented)return;
   e.preventDefault();b.setRangeText('\n\u2003',b.selectionStart,b.selectionEnd,'end');
   b.dispatchEvent(new Event('input',{bubbles:true}))
  });
 }
 
 function side(title,inner){
 drawerId++;const el=q('side');el.hidden=false;el.innerHTML='<header><b>'+esc(title)+'</b>'+btn('close','×')+'</header>'+inner;
 }
 function details(){
 const type=active.meta.type||'Text';
 side(type+' details',fields[type].map((f,i)=>'<label>'+f+'<textarea id="wfield'+i+'" maxlength="2500" rows="3"></textarea></label>').join('')+'<label>Word goal<input id="wtarget" type="number" min="0" max="10000000"></label>');
 fields[type].forEach((f,i)=>{const a=q('field'+i);a.value=active.meta[f]||'';a.oninput=()=>{active.meta[f]=a.value;dirty()}});
 q('target').value=active.meta.goal||'';q('target').oninput=()=>{active.meta.goal=Math.min(10000000,Math.max(0,Math.floor(+q('target').value)));dirty();counts()}
 }
 function references(target){
 const files=docs.filter(d=>d.id===target||here&&project(d.node)?.id===project(here)?.id&&resources.includes(d.type)&&visible(d)&&d.id!==active.note.id);
 side('Project files',files.length?'<select id="wref" aria-label="File">'+options(files.map(d=>[d.id,d.type+' · '+label(d)]))+'</select><div id="wcard"></div>':'<small>No other files in this project.</small>');
 if(!files.length)return;
 if(target)q('ref').value=target;
 const show=async()=>{const ticket=++drawerId;try{const r=await call('get',{id:q('ref').value});if(ticket!==drawerId)return;
 q('card').innerHTML=(r.meta.type==='Character'&&r.meta.avatar?'<div class="miniPhoto">'+photo(r.meta)+'</div>':'')+'<h2>'+esc(label(r.note))+'</h2>'+fields[r.meta.type].filter(k=>r.meta[k]).map(k=>'<b>'+k+'</b><p>'+esc(r.meta[k])+'</p>').join('')+'<p>'+esc(r.note.body)+'</p>'+backlinkBox(r.note.id)
 }catch(e){if(ticket===drawerId)message(e)}};q('ref').onchange=show;show()
 }
 function ai(){
 if(!q('b'))return toast('Open an editable document first.');
 if(q('b').closest('[hidden]'))return toast('Switch to plain text to select a passage.');
 const b=q('b'),v=b.value,all=b.selectionStart===b.selectionEnd,a=all?0:b.selectionStart,z=all?v.length:b.selectionEnd,text=v.slice(a,z);
 if(!text.trim()||text.length>4000){toast('Select a passage of 1–4,000 characters.');return}
 side('Ask Vi','<small>Only this text and your instruction go to local Ollama.</small><p>'+esc(text)+'</p><select id="wm" aria-label="Model"></select><input id="wi" maxlength="500" aria-label="Instruction" value="Improve clarity. Keep my voice."><button id="wg" disabled>Suggest edit</button><small id="wu">Checking Ollama…</small><textarea rows="9" id="wo" readonly aria-label="Suggestion"></textarea><button id="wy" disabled>Apply replacement</button>');
 const ticket=drawerId,base=editId;
 call('models').then(r=>{if(ticket!==drawerId)return;q('m').innerHTML=options(r.models);q('g').disabled=!r.models.length;q('u').textContent=r.models.length?'':'No local models.'}).catch(message);
 q('g').onclick=async()=>{q('g').disabled=q('y').disabled=true;q('u').textContent='Writing…';
 try{const r=await call('ask',{text,task:q('i').value,model:q('m').value});if(ticket!==drawerId)return;
 q('o').value=r.text;q('y').disabled=editId!==base;q('u').textContent=editId!==base?'Text changed. Select again.':'Tokens · '+(r.input??'—')+' in / '+(r.output??'—')+' out'
 }catch(e){message(e)}finally{if(ticket===drawerId)q('g').disabled=false}};
 q('y').onclick=()=>run(async()=>{if(!await save()||ticket!==drawerId||base!==editId)return;b.setRangeText(q('o').value,a,z,'select');redraw();dirty();counts();q('side').hidden=true;drawerId++;await save()})
 }
 const navigation=[];
 async function go(to,id='',back=false){
 if(!await save())return;
 if(to==='archive')to='trash';
 await refresh();
 const d=to==='edit'?docs.find(x=>x.id===id):null;
 if(to==='edit'&&!d)throw Error('Document unavailable.');
 const r=d?await call('get',{id}):null;
 if(back)navigation.pop();
 else{
  const previousId=active?.note.id||(screen==='folder'?here:'');
  if(to!==screen||id!==previousId)navigation.push([screen,previousId]);
 }
 active=r;here=d?d.node:to==='folder'?id:'';if(here){expanded.add('projects');path(here).forEach(n=>expanded.add(n.id));}treeRender();screen=to;scope=filter=term='';hits.clear();searchId++;drawerId++;
 if(to==='hub')hub();else if(d)editor();else browse()
 }
 async function run(fn){
 if(busy)return;busy=true;book.inert=true;
 try{await fn()}catch(e){message(e);if(book.textContent==='Opening Writer…')book.innerHTML='<p>'+esc(e.message)+'</p>'+btn('hub','Retry')}
 finally{busy=false;book.inert=false;if(queuedSearch&&!dialog.open&&root.isConnected)search()}
 }
 function tools(){
 side('Document',(active.meta.type==='Character'?'':btn('details','Details & word goal'))+btn('transfer','Move, copy or convert')+'<small>Current status · '+esc(active.meta.status||'Active')+'</small>'+['Draft','Archived'].map(x=>btn('status',x==='Active'?'Return to workspace':x==='Draft'?'Send to drafts':'Archive',x)).join('')+btn('delete','Move to Trash','','danger'))
 }
 let dragged=null;
 const dragRow=event=>event.target.closest('[data-drag-id][draggable=true]');
 const canDrop=row=>dragged&&row&&row.dataset.dragParent===dragged.dragParent&&row.dataset.dragGroup===dragged.dragGroup;
 root.addEventListener('dragstart',e=>{
  const row=dragRow(e);if(!row)return;
  dragged={...row.dataset};
  e.dataTransfer.effectAllowed='move';
  e.dataTransfer.setData('text/plain',dragged.dragId);
 });
 root.addEventListener('dragover',e=>{
  if(canDrop(dragRow(e))){e.preventDefault();e.dataTransfer.dropEffect='move'}
 });
 root.addEventListener('dragend',()=>dragged=null);
 root.addEventListener('drop',e=>{
  const target=dragRow(e),source=dragged;
  if(!canDrop(target)||target.dataset.dragId===source.dragId)return;
  e.preventDefault();
  dragged=null;
  const parent=source.dragParent,group=source.dragGroup,folders=group==='folders';
  const siblings=folders?nodes.filter(n=>n.parent===parent):docs.filter(d=>d.node===parent&&visible(d));
  const ids=ordered(siblings,folders).map(item=>item.id);
  const from=ids.indexOf(source.dragId);
  if(from<0||!ids.includes(target.dataset.dragId))return;
  ids.splice(from,1);
  const {top,height}=target.getBoundingClientRect();
  const after=e.clientY>=top+height/2;
  ids.splice(ids.indexOf(target.dataset.dragId)+Number(after),0,source.dragId);
  run(async()=>{
   await call('reorder',{node:parent,group,ids});
   await refresh();
   if(q('rows'))rows();
  });
 });
 root.onclick=e=>{
 const b=e.target.closest('[data-wact]');if(!b||busy)return;
 const a=b.dataset.wact,id=b.dataset.wid;
 if(a==='cancel'){dialog.close();return}
 if(a==='close'){drawerId++;q('side').hidden=true;q('b').focus();return}

 if(a==='emptyTrash')return form('Empty Trash?', '<p>All documents and folders in Trash will be permanently deleted. This cannot be undone.</p>','Empty Trash',async()=>{
  await call('emptyTrash',{confirm:true});
  return ['trash'];
 });
 if(a==='removeDoc'||a==='removeFolder'){
 const folder=a==='removeFolder',x=folder?node(id):docs.find(d=>d.id===id);
 const counts=folder?[nodes.filter(n=>n.id!==id&&path(n.id).some(f=>f.id===id)).length,docs.filter(d=>path(d.node).some(f=>f.id===id)).length]:[];
 return form('Move to Trash?', '<p>'+esc(folder?x.name:label(x))+'</p><small>'+(folder?counts[0]+' subfolders · '+counts[1]+' documents. ':'')+'Restore from Trash.</small>','Move to Trash',async()=>{
 await call(folder?'binFolder':'trash',{id,rev:x.rev,name:x.name,counts});
 toast('Moved to Trash.');
 if(folder&&here===id)return x.parent?['folder',x.parent]:['projects'];
 await refresh();rows();
 },async()=>{
  await call(folder?'deleteFolder':'deleteDocument',{id,rev:x.rev,name:x.name,counts,confirm:true});
  if(folder&&here===id)return x.parent?['folder',x.parent]:['projects'];
  await refresh();rows();
 })
 }
 if(a==='eraseFolder'||a==='restoreFolder'){
 const x=binFolders.find(f=>f.id===id);
 const act=async()=>{await call(a,{id,stamp:x.stamp,confirm:a==='eraseFolder'});return ['trash']};
 if(a==='restoreFolder')return run(async()=>{await act();await go('trash')});
 return form('Delete forever?', '<p>'+esc(x.name)+'</p><small>Deletes '+x.folders+' subfolders and '+x.documents+' documents including revisions, portraits and previously trashed files inside. This cannot be undone.</small>','Delete forever',act)
 }
 if(a==='activate')return run(async()=>{
  const r=await call('get',{id});await call('save',{id,rev:r.note.rev,title:r.note.title,body:r.note.body,meta:{...r.meta,status:'Active'},checkpoint:false});await go('trash')
 });
 if(a==='delete'){
  const opened=active?.note;
  if(!opened)return toast('Open a document before deleting it.');
  const documentId=opened.id,folderId=here;
  const title='<p>'+esc(q('t')?.value||opened.title||'Untitled')+'</p>';
  const revision=()=>active?.note?.id===documentId?active.note.rev:opened.rev;
  return form('Move to Trash?',title+'<small>Restore this file from Trash.</small>','Move to Trash',async()=>{
   await call('trash',{id:documentId,rev:revision()});
   return ['trash'];
  },async()=>{
   await call('deleteDocument',{id:documentId,rev:revision(),confirm:true});
   return folderId?['folder',folderId]:['notes'];
  },title);
 }
 if(a==='deleteRevision'){
  const documentId=active?.note.id,target=Number(id);
  if(!documentId||!Number.isInteger(target)||target<1)return;
  return form('Delete version '+target+'?', '<p>This permanently deletes this saved version. The current document stays available.</p>',
   'Delete forever',async()=>{
    const result=await call('deleteRevision',{id:documentId,target,confirm:true});
    if(active?.note.id===documentId){
     active.versions=result.versions;versions();await versionHistory();
    }
   });
 }
 if(a==='purge')return form('Delete forever?', '<p>'+esc(label(docs.find(d=>d.id===id)))+'</p><small>This permanently deletes this document, its portrait and all its revisions from Writer.</small>','Delete forever',async()=>{
   await call('purge',{id,rev:docs.find(d=>d.id===id).rev,confirm:true});return ['trash']
 });
 if(a==='outline')return run(async()=>{const r=await call('outline',{id});await go('edit',r.id)});
 if(a==='chapter'){
  const p=project(here);if(!p)return;
  return form('Add a chapter',nameBox()+'<small>Placed in Manuscript.</small>','Create',async()=>{
   let m=nodes.find(n=>n.parent===p.id&&/^manuscripts?$/i.test(n.name));
   const dest=m?.id||(await call('folder',{node:p.id,name:'Manuscript'})).node;
   const r=await call('folder',{node:dest,name:q('name').value});
   expanded.add(p.id);expanded.add(dest);return ['folder',r.node]
  })
 }
 if(a==='order')return reorderDialog();
 if(a==='import')return importDialog();
 if(a==='asset')return openAsset(id);
 if(a==='new'&&here)return addToProject();
 if(a==='resource')return newDoc(true);
 if(a==='add')return form('New folder',nameBox(),'Create',async()=>['folder',(await call('folder',{node:here,name:q('name').value})).node]);
 const actions={project:wizard,manage:organize,tools,details,transfer,refs:references,linkedFiles,versionHistory,fileBatch:organizeFiles,ai};
 if(actions[a])return actions[a]();
 run(async()=>{
 if(a==='recover'){await call('recover',{id,rev:docs.find(d=>d.id===id).rev});toast('Restored to original location.');return go('trash')}
 if(a==='writerBack'){const [view,key]=navigation.at(-1)||(here?['folder',here]:['notes','']);return go(view,key,true)}
 if(a==='save')return save(true);
 if(a==='new'){
  const parent=project(here);
  const destination=parent?await projectFolder(parent.id,'Notes & Documents'):here;
  const created=await call('new',destination?{node:destination,meta:{type:'Text'}}:{});
  return go('edit',created.note.id);
 }
 if(a==='unpause'){await call('projectMeta',{node:id,paused:false});return go('folder',id)}
 if(a==='status'){active.meta.status=id;dirty();return go(id==='Active'?(here?'folder':'notes'):'trash',here)}
 if(a==='restore'){
 const target=Number(id);
 if(confirm('Restore this revision?')&&await save()){const r=await call('restore',{id:active.note.id,rev:active.note.rev,target,checkpoint:false});active=r;drawerId++;reindex(r);editor()}return}
 await go(a==='resume'?'edit':a,id)
 })
 };
 noteGuard={root,search,save,edit:ai,context:()=>active?.note.id||here||screen,destination:()=>here,
 noteDestination:async()=>{const p=project(here);return p?projectFolder(p.id,'Notes & Documents'):''},
 async sync(){if(!busy&&!active&&root.isConnected&&!dialog.open){await refresh();if(root.isConnected&&!active){if(screen==='hub')hub();else rows()}}},
 pending:()=>pending||saveJob||busy};
 run(()=>go('hub'))
}
function mountActivityPrompts(log){
 const panel=document.createElement('details');
 panel.id='vx-prompts';
 panel.innerHTML='<summary>Commands</summary><form><label>Preset<select aria-label="Command preset"></select></label>'+
  '<small>Choose a preset or type a command starting with /. Use Ask Vi for conversations.</small>'+
  '<textarea aria-label="Vi Studio command" placeholder="/help" maxlength="160" required></textarea>'+
  '<button type="submit" disabled>Run</button><div class="vx-prompt-result" role="status" hidden></div></form>';
 log.append(panel);
 const form=panel.querySelector('form'),input=form.querySelector('textarea'),
  send=form.querySelector('button'),result=form.querySelector('[role="status"]');
 let busy=false;
 const preset=form.querySelector('[aria-label="Command preset"]');
 const commands={
  '/help':'Show available commands','/go writer':'Open Writer','/go assistant':'Open Assistant',
  '/go settings':'Open Settings','/note':'Open Quick Note','/ask':'Open Ask Vi',
  '/save':'Save the current Writer document','/search':'Search in Writer',
  '/log errors':'Show log errors','/log all':'Show activity'
 };
 preset.append(new Option('Choose a command',''),...Object.entries(commands).map(([command,label])=>new Option(command+' — '+label,command)));
 preset.onchange=()=>{if(preset.value){input.value=preset.value;update();input.focus()}};
 const update=()=>{send.disabled=busy||!input.value.trim()};
 async function runCommand(command){
  if(!Object.hasOwn(commands,command))return 'Unknown command. Run /help for the list.';
  if(command==='/help')return Object.entries(commands).map(([name,label])=>name+' — '+label).join('\n');
  if(command.startsWith('/go ')){
   const route=command.slice(4);
   const target=$('.nav-item[data-route="'+route+'"]');
   if(!target)return 'This section is unavailable.';
   target.click();return 'Navigation requested.';
  }
  if(command==='/note'||command==='/ask'){
   const button=$('#vi-pocket button[aria-label="'+(command==='/note'?'Quick Note':'Ask Vi')+'"]');
   if(!button)return 'This pane is unavailable.';
   if(button.getAttribute('aria-expanded')!=='true')button.click();
   return command==='/note'?'Quick Note is open.':'Ask Vi is open.';
  }
  if(command==='/save'||command==='/search'){
   const writer=noteGuard?.root.isConnected?noteGuard:null;
   if(!writer)return 'Open Writer first.';
   if(command==='/search'){writer.search();return 'Writer search opened.'}
   if(!$('#wb'))return 'Open an editable Writer document first.';
   return await writer.save()?'Document saved.':'Save failed. Check Writer.';
  }
  const filter=$('#vx-filter');
  filter.value=command==='/log errors'?'errors':'activity';
  filter.dispatchEvent(new Event('change'));
  return 'Activity Log filter updated.';
 }

 const feedback=text=>{result.hidden=false;result.textContent=text};
 input.oninput=update;
 form.onsubmit=async e=>{
  e.preventDefault();
  const prompt=input.value.trim();
  if(!prompt||send.disabled)return;
  busy=true;update();feedback('Thinking…');
  try{
   if(!prompt.startsWith('/')){feedback('Enter a command starting with /. Use Ask Vi for conversations.');return}
   feedback(await runCommand(prompt));
   if(input.value.trim()===prompt)input.value='';
  }catch(error){feedback(error.message)}
  finally{busy=false;update()}
 };
}
function bindNotes(){
 const settingsButton=$('#vi-settings');
 const railBottom=settingsButton?.closest('.rail-bottom');
 if(railBottom&&!$('#vi-quit')){
  const quitButton=document.createElement('button');
  quitButton.type='button';
  quitButton.id='vi-quit';
  quitButton.textContent='⏻';
  quitButton.title='Quit Vi Studio';
  quitButton.setAttribute('aria-label','Quit Vi Studio');
  quitButton.onclick=()=>serviceUI.quit();
  settingsButton.after(quitButton);
 }
 document.addEventListener('keydown',e=>{
  if(noteGuard?.root.isConnected&&(e.ctrlKey||e.metaKey)&&!e.altKey&&e.key.toLowerCase()==='k'){
   e.preventDefault();noteGuard.search()
  }
 });
 function mountTools(){
 const dock=$('#vi-dock'),app=$('#app');
 const bar=document.createElement('div');bar.id='vi-pocket';
 bar.innerHTML='<button aria-label="Quick Note" title="Quick Note" aria-expanded="false"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M12 4H4v16h16v-8M9 15l1-4L19 2l3 3-9 9z"/></svg><span>Quick Note</span></button><button aria-label="Ask Vi" title="Ask Vi" aria-expanded="false"><i></i><span>Ask Vi</span></button>';
 $('#watcher-open').after(bar);
 const [quick,vi]=bar.querySelectorAll('button');
 const box=document.createElement('section');box.id='pocket-panel';box.hidden=true;box.setAttribute('aria-label','Quick Note');app.append(box);
 box.innerHTML=`<header><strong>Quick Note</strong><button title="Minimize" aria-label="Minimize">−</button></header>
 <section class="capture"><input maxlength="160" placeholder="Title (optional)" aria-label="Note title">
 <textarea placeholder="Capture an idea…" aria-label="Quick note text" maxlength="500000"></textarea>
 <label>Save to<select aria-label="Save to"></select></label><small role="status"></small>
 <footer><button>Clear</button><button class="accent">Save note</button></footer></section>
 <section class="companion" hidden><div class="presence"><div class="mini-vi"></div><div><b>Vi</b><small role="status">Ready</small><select aria-label="Local Ollama model"></select></div></div>
 <div class="thread" role="log"></div><textarea maxlength="4000" aria-label="Message Vi" placeholder="Message Vi…"></textarea>
 <footer><button title="Clear conversation">Clear</button><button title="Review a passage in Writer">Edit passage</button><button class="accent">Send</button></footer></section>`;
 const svg=viFx.portrait.slice(viFx.portrait.indexOf('<svg'),viFx.portrait.indexOf('</svg>')+6).replaceAll('vx','pocketVX').replace('0 0 480 260','104 0 272 260');
 box.querySelector('.mini-vi').innerHTML=svg;
 const pane=box.querySelector('.capture'),chat=box.querySelector('.companion'),title=pane.querySelector('input'),body=pane.querySelector('textarea'),dest=pane.querySelector('select'),info=pane.querySelector('small'),thread=chat.querySelector('.thread'),msg=chat.querySelector('textarea'),model=chat.querySelector('select'),mood=chat.querySelector('small');
 const askBox=document.createElement('section');
 askBox.id='ask-vi-panel';askBox.hidden=true;askBox.setAttribute('aria-label','Ask Vi');
 askBox.append(box.querySelector('header').cloneNode(true),chat);
 askBox.querySelector('strong').textContent='Ask Vi';chat.hidden=false;app.append(askBox);
 const [clear,commit]=pane.querySelectorAll('button'),[reset,edit,send]=chat.querySelectorAll('button');
 const call=(op,data={})=>api('/api/writer',{method:'POST',body:JSON.stringify({op,...data})});
 const writer=()=>noteGuard?.root.isConnected?noteGuard:null;
 let paths=new Map(),saving=false,request=0,preferred='',saved='',chosen=false,modelRequest=0;
 const sessions=new Map();
 function context(){return state.route+'|'+(writer()?.context()||(state.route==='assistant'?state.chat?.id:'')||'')}
 let session;
 function sync(){
  const k=context();if(!sessions.has(k))sessions.set(k,{turns:[],draft:'',status:'Ready',waiting:false});
  session=sessions.get(k);edit.hidden=!(writer()&&$('#wb'));
  msg.value=session.draft;display()
 }
 function display(){
  thread.replaceChildren();
  if(!session.turns.length)thread.textContent='Local chat · '+state.route+'\nOnly your messages are shared. Use Edit passage in Writer for corrections.';
  for(let i=0;i<session.turns.length;i++){const p=document.createElement('p');p.className=i%2?'reply':'prompt';p.textContent=session.turns[i];thread.append(p)}
  thread.scrollTop=thread.scrollHeight;mood.textContent=session.status;
  chat.dataset.state=session.waiting?'thinking':session.turns.length?'awake':'idle';
  send.disabled=session.waiting||!model.value;msg.disabled=reset.disabled=session.waiting
 }
 async function models(){
  const ticket=++modelRequest,old=model.value;
  try{const r=await call('models');if(ticket!==modelRequest)return;
   model.replaceChildren(...r.models.map(m=>new Option(m,m)));if(r.models.includes(old))model.value=old;
   if(!model.value)session.status='No local model available.';else if(!session.waiting&&!session.turns.length)session.status='Ready';display()
  }catch(e){if(ticket===modelRequest){session.status=e.message;display()}}
 }
 async function places(){
  if(saving)return;
  const ticket=++request;
  dest.disabled=commit.disabled=true;info.textContent='Loading destinations…';
  try{
   const defaultDestination=!chosen&&!body.value&&!title.value?await writer()?.noteDestination():undefined;
   const r=await call('destinations');if(ticket!==request)return;
   const lookup=new Map(r.nodes.map(n=>[n.id,n]));
   paths=new Map([['',[]]]);
   for(const n of r.nodes){
    const chain=[];let x=n;while(x){chain.unshift(x);x=lookup.get(x.parent)}
    if(!chain[0].meta.paused&&chain.length===2&&['Notes & Documents','World & Lore'].includes(n.name))
     paths.set(n.id,chain.map(t=>t.name))
   }
   dest.replaceChildren(...[...paths].sort((a,b)=>a[1].join('/').localeCompare(b[1].join('/'))).map(([id,path])=>new Option(path.join(' / ')||'Main Quick Notes',id)));
   if(!chosen&&!body.value&&!title.value)preferred=paths.has(defaultDestination)?defaultDestination:'';
   dest.disabled=false;
   if(!paths.has(preferred)){dest.selectedIndex=-1;info.textContent='Destination unavailable. Choose another folder.';return}
   dest.value=preferred;commit.disabled=false;info.textContent=saved||'Destination · '+dest.selectedOptions[0].text
  }catch(e){info.textContent=e.message}
 }
 dest.onchange=()=>{chosen=true;preferred=dest.value;saved='';commit.disabled=false;info.textContent='Destination · '+dest.selectedOptions[0].text};
 body.oninput=title.oninput=()=>{saved='';chosen=true;quick.classList.toggle('draft',!!(title.value||body.value));if(!dest.disabled&&dest.selectedIndex>=0)info.textContent='Destination · '+dest.selectedOptions[0].text};
 clear.onclick=()=>{if((body.value||title.value)&&!confirm('Discard this unsaved note?'))return;body.value=title.value='';body.oninput();body.focus()};
 commit.onclick=async()=>{
  if(saving||!body.value.trim()){info.textContent='Write a note first.';return}
  saving=true;dest.disabled=commit.disabled=clear.disabled=body.readOnly=title.readOnly=true;
  const location=dest.selectedOptions[0].text;
  try{
   await call('capture',{body:body.value,title:title.value,node:dest.value,path:paths.get(dest.value)});
   body.value=title.value='';quick.classList.remove('draft');chosen=true;saved='Saved in '+location;info.textContent=saved;toast(saved);
   writer()?.sync().catch(()=>toast('Note saved. Reopen Writer to refresh.'))
  }catch(e){info.textContent=e.message}
  finally{saving=false;dest.disabled=commit.disabled=clear.disabled=body.readOnly=title.readOnly=false}
 };
 const noteWindow=panelControls(box,'note'),askWindow=panelControls(askBox,'vi');
 function toggleWindow(panel,trigger,controls,focus,prepare){
  panel.hidden=!panel.hidden;
  trigger.setAttribute('aria-expanded',String(!panel.hidden));
  if(panel.hidden)return;
  controls.restoreSize();controls.clamp();controls.raise();
  prepare();focus.focus();
 }
 quick.onclick=()=>toggleWindow(box,quick,noteWindow,body,places);
 vi.onclick=()=>toggleWindow(askBox,vi,askWindow,msg,()=>{sync();models()});
 function closeWindow(panel,trigger){
  panel.hidden=true;trigger.setAttribute('aria-expanded','false');trigger.focus();
 }
 for(const [panel,trigger] of [[box,quick],[askBox,vi]]){
  panel.querySelector('header button[aria-label="Minimize"]').onclick=()=>closeWindow(panel,trigger);
  panel.onkeydown=e=>{if(e.key==='Escape'){e.stopPropagation();closeWindow(panel,trigger)}};
 }
 msg.oninput=()=>{session.draft=msg.value};
 reset.onclick=()=>{session.turns=[];session.status='Ready';session.draft=msg.value='';display()};
 edit.onclick=()=>{closeWindow(askBox,vi);writer()?.edit()};
 send.onclick=async()=>{
  const text=msg.value.trim(),s=session;if(!text||s.waiting||!model.value)return;
  s.turns.push(text);s.waiting=true;s.status='Thinking…';s.draft=msg.value='';display();
  try{
   const turns=s.turns.slice(-9).map(t=>t.slice(0,4000));
   const r=await call('companion',{turns,model:model.value});
   s.turns.push(r.text);s.status='Ready';if(s.turns.length>40)s.turns.splice(0,2)
  }catch(e){s.turns.pop();s.draft=text;s.status=e.message}
  finally{s.waiting=false;if(s===session){display();msg.value=s.draft;if(!askBox.hidden&&askBox.contains(document.activeElement))msg.focus()}}
 };
 msg.onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();send.click()}};
 window.addEventListener("beforeunload",e=>{if(body.value||title.value||saving){e.preventDefault();e.returnValue=''}});
 const watch=new MutationObserver(()=>{if(!askBox.hidden&&(sessions.get(context())!==session||edit.hidden===!!(writer()&&$('#wb'))))sync()});
 watch.observe($('#view'),{childList:true,subtree:true});
 function panelControls(box,mode){
 const head=box.querySelector('header');
 const grip=document.createElement('button');
 grip.type='button';grip.className='pocket-resize';grip.textContent='⤢';
 grip.title='Resize (drag or use arrow keys)';grip.setAttribute('aria-label','Resize panel');
 head.prepend(grip);
 const sizeKey=()=> 'vi.pocket.size.'+mode;
 let drag,resize;
 function setSize(width,height){
  box.style.width=Math.max(Math.min(280,innerWidth-12),Math.min(width,innerWidth-12))+'px';
  box.style.height=Math.max(Math.min(190,innerHeight-60),Math.min(height,innerHeight-60))+'px';
  box.classList.add('pocket-sized');
 }
 function restoreSize(){
  box.style.width=box.style.height='';
  box.classList.remove('pocket-sized');
  try{
   const saved=JSON.parse(localStorage.getItem(sizeKey()));
   if(Number.isFinite(saved?.width)&&Number.isFinite(saved?.height))setSize(saved.width,saved.height);
  }catch{}
 }
 function rememberSize(){
  const {width,height}=box.getBoundingClientRect();
  try{localStorage.setItem(sizeKey(),JSON.stringify({width,height}))}catch{}
 }
 function resizeFromCorner(width,height,right,bottom){
  setSize(width,height);
  if(box.style.left){const r=box.getBoundingClientRect();clamp(right-r.width,bottom-r.height)}
 }
 grip.onpointerdown=e=>{
  if(e.button!==0)return;
  const r=box.getBoundingClientRect();
  resize={x:e.clientX,y:e.clientY,width:r.width,height:r.height,right:r.right,bottom:r.bottom};
  grip.setPointerCapture(e.pointerId);e.preventDefault();
 };
 grip.onpointermove=e=>{
  if(resize)resizeFromCorner(resize.width+resize.x-e.clientX,resize.height+resize.y-e.clientY,resize.right,resize.bottom);
 };
 grip.onlostpointercapture=()=>{if(resize&&mode)rememberSize();resize=null};
 grip.onkeydown=e=>{
  if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;
  e.preventDefault();
  const r=box.getBoundingClientRect();
  resizeFromCorner(r.width+(e.key==='ArrowLeft'?16:e.key==='ArrowRight'?-16:0),
   r.height+(e.key==='ArrowUp'?16:e.key==='ArrowDown'?-16:0),r.right,r.bottom);
  rememberSize();
 };
 function clamp(x,y){
  if(box.hidden)return;const r=box.getBoundingClientRect();
  if(x===undefined&&!box.style.left)return;
  box.style.left=Math.max(4,Math.min(x??r.left,innerWidth-r.width-4))+'px';
  box.style.top=Math.max(4,Math.min(y??r.top,innerHeight-r.height-46))+'px';
  box.style.bottom=box.style.right='auto'
 }
 head.onpointerdown=e=>{if(e.target.closest('button'))return;const r=box.getBoundingClientRect();drag=[e.clientX-r.left,e.clientY-r.top];head.setPointerCapture(e.pointerId)};
 head.onpointermove=e=>{if(drag)clamp(e.clientX-drag[0],e.clientY-drag[1])};
 head.onlostpointercapture=()=>drag=null;
 function raise(){
  for(const panel of [$('#pocket-panel'),$('#ask-vi-panel')])panel.style.zIndex=panel===box?'91':'90';
 }
 box.addEventListener('pointerdown',raise);
 window.addEventListener('resize',()=>clamp());new ResizeObserver(()=>clamp()).observe(box);
 return {restoreSize,clamp,raise};
 }
 }
 const appHost=$('#app');
 const bootTools=()=>{try{mountTools()}catch(e){console.error('Studio widgets unavailable',e)}};
 if(appHost.hidden){const ready=new MutationObserver(()=>{if(!appHost.hidden){ready.disconnect();bootTools()}});ready.observe(appHost,{attributes:true,attributeFilter:['hidden']})}else bootTools();

window.addEventListener('beforeunload',e=>{if(noteGuard?.root.isConnected&&noteGuard.pending()){e.preventDefault();e.returnValue=''}});
document.addEventListener('click',async e=>{
 const b=e.target.closest('[data-route]'),g=noteGuard;
 if(!b||!g?.root.isConnected||!g.pending())return;
 e.preventDefault();e.stopImmediatePropagation();if(await g.save()&&!g.pending()&&g.root.isConnected)b.click();
},true);
}
async function init(){
  bindNotes();
  installErrorClose();
  try{
    serviceUI.boot();await welcome();
    try{viFx.boot();logWindow.boot()}catch(e){console.warn("Activity log unavailable")}
    panels.boot();bindGlobal();bindWatcher();
    api("/api/build").then(result=>{
      if(result.build!=="vi-studio-23")throw Error();
      const mark=document.createElement("small");
      mark.textContent=" · R3.4";
      $(".brand span").append(mark);
    }).catch(()=>toast("Restart Vi Studio to load R2.3."));
    render();
    // Keep the shell usable while optional local services are checked.
    await Promise.allSettled([health(),loadSettings(),requestModels(false)]);
    if(state.route==="dashboard")render();
  }catch(error){
    window.viReportStartupError?.(error);
  }
}
init().catch(error=>window.viReportStartupError?.(error));
