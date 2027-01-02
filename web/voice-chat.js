// Voice: the voice chat, the recorder, and reading aloud.
function drawWave() {
 const face = $("#vx-face");
 if (!face) return;
 const holder = document.createElement("div");
 holder.className = "vi-wave";
 holder.setAttribute("aria-hidden", "true");
 const paths = Array.from(
  { length: 15 },
  (_, i) =>
   '<path d="M0 40 C90 ' +
   (2 + i * 3) +
   " 130 " +
   (90 - i * 2) +
   " 225 40 S360 " +
   (95 - i * 4) +
   " 460 40 S550 " +
   (15 + i * 3) +
   ' 640 40"/>',
 ).join("");
 holder.innerHTML =
  '<svg viewBox="0 0 640 80" preserveAspectRatio="none"><defs><linearGradient id="wave27"><stop stop-color="#4efaff" stop-opacity="0"/><stop offset=".25" stop-color="#5aeeff"/><stop offset=".6" stop-color="#bf8dff"/><stop offset="1" stop-color="#8561ff" stop-opacity="0"/></linearGradient></defs><g stroke="url(#wave27)" fill="none" stroke-width="1" opacity=".27">' +
  paths +
  "</g></svg>";
 face.append(holder);
 const necklace = face.querySelector("#vx-necklace"),
  front = face.querySelector('path[stroke="#473175"]');
 if (necklace && front) {
  const tmp = document.createElement("template");
  tmp.innerHTML = signInFace();
  const coat = tmp.content.querySelector("#vi-leather");
  if (coat) {
   necklace.remove();
   front.before(coat);
  }
 }
}
let talkMode = false;
const voiceRequests = new Map();
function acceptVoice(text) {
 return /^(oui|yes|confirm|je confirme|confirme)$/i.test(
  text
   .trim()
   .replace(/[.!?]+$/, "")
   .trim(),
 );
}
async function voiceDecision(channel, text, model) {
 const pending = voiceRequests.get(channel);
 voiceRequests.delete(channel);
 if (pending) {
  if (acceptVoice(text) && pending.model === model && Date.now() < pending.until) {
   viFx.log("Voice · confirmed · close " + pending.target);
   return { text: pending.text, approved: true };
  }
  viFx.log("Voice · cancelled");
  return { reply: "Cancelled." };
 }
 if (!/\b(close|exit|quit|ferme|fermer|quitte|quitter)\b/i.test(text)) return { text };
 const plan = await api("/api/commands/preview", { method: "POST", body: JSON.stringify({ text }) });
 if (plan.kind !== "close") return { text };
 if (plan.confirm === false) return { text, approved: true };
 voiceRequests.set(channel, { model, text, target: plan.target, until: Date.now() + 30000 });
 viFx.log("Voice · awaiting confirmation · " + plan.target);
 return { reply: "Close " + plan.target + "? Say yes or no." };
}
// What a voice chat is doing: listening, thinking, speaking, starting (the microphone opens) or off.
let talkTurns = 0;
function talkState() {
 if (state.voiceMode === "recording") return "listening";
 if (state.voiceMode === "starting") return "starting";
 // A sound that ends is paused for a moment before it is cleared: nobody is thinking then.
 if (state.audio && (!state.audio.paused || state.audio.ended)) return "speaking";
 return talkTurns || state.sending || state.audio || state.voiceMode !== "idle" || state.speechWait === playbackEpoch
  ? "thinking"
  : "off";
}
function showTalkMuted(muted) {
 state.talkMuted = muted;
 if (!$("#talk-banner")) return;
 $("#talk-banner span").textContent = muted ? "Microphone off" : "Voice chat · Stop recording to review each turn";
 $("#talk-unmute").hidden = !muted;
}
// The take under way is thrown away; an answer under way goes on.
function muteTalk() {
 if (!talkMode || state.talkMuted) return;
 showTalkMuted(true);
 if (["starting", "recording"].includes(state.voiceMode)) cancelVoiceRecording();
}
function unmuteTalk() {
 if (!talkMode) return;
 showTalkMuted(false);
 if (talkState() === "off") listenTalk();
}
async function listenTalk() {
 const problem = await startVoiceRecording();
 if (state.voiceMode === "idle" && !state.talkMuted) endTalk(problem);
}
function interruptTalk() {
 if (!talkMode || talkState() !== "speaking") return;
 stopAssistantAudio();
 if (!state.talkMuted) listenTalk();
}
// problem: the message of the error that ends it, if any. Also a click handler, hence the check.
function endTalk(problem) {
 voiceRequests.delete("assistant");
 if (!talkMode) return;
 talkMode = false;
 showTalkMuted(false);
 if ($("#talk-banner")) $("#talk-banner").hidden = true;
 $("#vi-talk")?.setAttribute("aria-pressed", "false");
 if ($("#voice-panel") && state.voiceMode !== "idle") cancelVoiceRecording();
 stopAssistantAudio();
 window.viAudio?.hold("assistant-talk", false);
 if (typeof problem === "string" && problem) window.viFocus?.fail(problem);
 else window.viFocus?.close();
}
let talkAsking = false;
async function beginTalk() {
 if (talkMode) {
  endTalk();
  return;
 }
 if (talkAsking) return;
 if (state.sending || state.voiceMode !== "idle" || !state.model || webOn) {
  toast("Choose a model, finish recording and turn off web search first.");
  return;
 }
 if (composerInput().value.trim()) {
  toast("Finish your draft before starting voice chat.");
  return;
 }
 const chat = state.chat,
  model = state.model,
  project = chat?.project_id || activeProject;
 talkAsking = true;
 try {
  if (!(await projectAllowsTalk(project, model))) return;
 } finally {
  talkAsking = false;
 }
 if (talkMode || state.sending || state.voiceMode !== "idle" || webOn || state.chat !== chat || state.model !== model) return;
 // The conversation is followed in the Assistant.
 if (state.route !== "assistant") {
  state.route = "assistant";
  render();
 }
 talkMode = true;
 window.viAudio?.hold("assistant-talk", true);
 $("#talk-banner").hidden = false;
 $("#vi-talk").setAttribute("aria-pressed", "true");
 await listenTalk();
}
let playbackEpoch = 0,
 briefingReset = null;
function stopAssistantAudio() {
 briefingReset?.();
 briefingReset = null;
 playbackEpoch++;
 window.viAudio?.cancelSpeech("assistant");
 document.querySelectorAll(".is-playing27").forEach(n => n.classList.remove("is-playing27"));
 if (state.audio) {
  const src = state.audio.src;
  const old = state.audio;
  old.onpause = old.onplay = old.onended = old.onerror = old.ontimeupdate = null;
  old.pause();
  window.viAudio?.releaseVoice(old);
  state.audio.removeAttribute("src");
  state.audio.load();
  if (src.startsWith("blob:")) URL.revokeObjectURL(src);
  state.audio = null;
 }
 setOrbState("idle");
}
async function playAssistantAudio(text, modelId, button = null, progress = null, speed = null, source = "assistant") {
 if (!text?.trim()) return;
 if (window.viAudio.capturing()) return toast("Finish recording before playing voice audio.");
 if (talkMode && (button || source !== "assistant")) endTalk();
 window.viEndWidgetVoice?.();
 stopAssistantAudio();
 const currentPlayback = (state.speechWait = playbackEpoch),
  prefs = state.voicePrefs;
 const voice = (prefs.voices || {})[modelId] || state.voices[0] || "af_heart";
 const controlNode =
  button?.closest(".message") || (source === "assistant" ? [...document.querySelectorAll(".message.assistant")].at(-1) : null);
 const label = (icon, title) => {
  if (button) {
   button.innerHTML = iconSvg(icon);
   button.title = title;
   button.setAttribute("aria-label", title);
  }
 };
 const failed = error => {
  if (currentPlayback !== playbackEpoch) return;
  const problem = "Voice playback unavailable: " + error.message;
  stopAssistantAudio();
  endTalk(problem);
  label("listen", "Read aloud");
  setOrbState("warning");
  toast(problem);
 };
 try {
  const blob = await window.viAudio.synthesize("assistant", text, voice);
  if (currentPlayback === playbackEpoch) state.speechWait = null;
  if (!blob || currentPlayback !== playbackEpoch) return;
  const audio = new Audio(URL.createObjectURL(blob));
  state.audio = audio;
  viFx.track(audio, blob);
  controlNode?._audioControls?.setLocal(audio);
  audio.playbackRate = Number(speed?.value || prefs.speed || 1);
  audio.onplay = () => {
   controlNode?.classList.add("is-playing27");
   viFx.log("Voice · Playback started");
   label("pause", "Pause playback");
   setOrbState("speaking");
  };
  audio.onpause = () => {
   if (!audio.ended) label("play", "Resume playback");
   setOrbState("idle");
  };
  audio.onerror = () => failed(Error("Audio could not be decoded."));
  audio.ontimeupdate = () => {
   if (progress && audio.duration) progress.value = String(Math.round((audio.currentTime / audio.duration) * 100));
  };
  audio.onended = () => {
   if (state.audio !== audio || currentPlayback !== playbackEpoch) return;
   briefingReset?.();
   briefingReset = null;
   viFx.log("Voice · Playback finished");
   label("listen", "Read aloud again");
   if (progress) progress.value = "100";
   URL.revokeObjectURL(audio.src);
   controlNode?.classList.remove("is-playing27");
   state.audio = null;
   setOrbState("idle");
   if (
    talkMode &&
    !state.talkMuted &&
    !button &&
    !document.hidden &&
    state.route === "assistant" &&
    state.voiceMode === "idle" &&
    !webOn
   )
    listenTalk();
  };
  if (progress)
   progress.oninput = () => {
    if (audio.duration) audio.currentTime = (audio.duration * Number(progress.value)) / 100;
   };
  await window.viAudio.startVoice(audio);
 } catch (error) {
  const blocked = source === "briefing" && error.name === "NotAllowedError" && currentPlayback === playbackEpoch;
  failed(error);
  if (blocked) readBriefingOnClick();
 }
}
// A window opened by the launcher has had no click yet, so the browser refuses sound until one.
function readBriefingOnClick() {
 toast("Click anywhere to hear the Daily Briefing.");
 document.addEventListener(
  "click",
  e => {
   // A click on the button itself already reads it.
   if (e.target.closest?.("button")?.textContent !== "Read briefing") window.viReadBriefing?.();
  },
  { once: true, capture: true },
 );
}
function bindVoiceRecorder() {
 const button = $("#voice-record");
 if (!button) return;
 const preview = $("#voice-preview");
 if (preview) window.viAudio?.trackVoice(preview);
 const release = e => {
  if (state.heldPointer !== e.pointerId) return;
  state.heldPointer = null;
  const held = performance.now() - state.holdStarted;
  if (state.gestureStarted && held >= 350 && state.voiceMode === "recording") stopVoiceRecording();
  else if (state.gestureStarted && held >= 350 && state.voiceMode === "starting") state.stopOnStart = true;
  else if (!state.gestureStarted && state.voiceMode === "recording") stopVoiceRecording();
  state.gestureStarted = false;
 };
 button.onpointerdown = e => {
  if (e.button !== 0) return;
  e.preventDefault();
  state.heldPointer = e.pointerId;
  state.holdStarted = performance.now();
  state.gestureStarted = state.voiceMode === "idle";
  if (state.voiceMode === "idle") startVoiceRecording();
  else if (state.voiceMode === "recording") state.gestureStarted = false;
 };
 button.onpointerup = release;
 window.onpointerup = release;
 window.onpointercancel = e => {
  if (state.heldPointer === e.pointerId) {
   state.heldPointer = null;
   if (state.voiceMode === "recording") stopVoiceRecording();
  }
 };
 button.onclick = e => {
  if (e.detail !== 0) return;
  if (state.voiceMode === "idle") startVoiceRecording();
  else if (state.voiceMode === "recording") stopVoiceRecording();
 };
 $("#voice-stop").onclick = stopVoiceRecording;
 $("#voice-cancel").onclick = cancelVoiceRecording;
 $("#voice-transcribe").onclick = () => transcribeVoice(false);
 $("#voice-send").onclick = () => (state.voiceMode === "preview" ? transcribeVoice(true) : sendVoiceTranscript());
}
async function startVoiceRecording() {
 if (window.viAudio?.capturing()) return;
 if (state.talkMuted) showTalkMuted(false);
 if (state.voiceMode !== "idle" || !navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
  const problem = "Voice recording is not supported in this browser context.";
  toast(problem);
  return problem;
 }
 const session = ++state.voiceSession;
 window.viAudio?.hold("assistant-mic", true);
 window.viEndWidgetVoice?.();
 stopAssistantAudio();
 state.voiceMode = "starting";
 state.voiceChunks = [];
 state.recordingCancelled = false;
 state.stopOnStart = false;
 $("#voice-transcript").value = "";
 $("#voice-transcript-wrap").hidden = true;
 $("#voice-send").disabled = false;
 $("#voice-transcribe").disabled = false;
 $("#voice-send").textContent = "Transcribe & Send";
 $("#voice-send").onclick = () => (state.voiceMode === "preview" ? transcribeVoice(true) : sendVoiceTranscript());
 $("#voice-panel").hidden = false;
 composerInput().form.classList.add("voice-recording");
 $("#voice-state").textContent = "Requesting microphone permission…";
 try {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  if (session !== state.voiceSession) {
   stream.getTracks().forEach(t => t.stop());
   return;
  }
  state.micStream = stream;
  state.audioContext = new AudioContext();
  await state.audioContext.resume();
  if (session !== state.voiceSession) return;
  const analyser = state.audioContext.createAnalyser();
  analyser.fftSize = 512;
  state.audioContext.createMediaStreamSource(state.micStream).connect(analyser);
  const values = new Uint8Array(analyser.fftSize),
   canvas = $("#voice-waveform"),
   ctx = canvas.getContext("2d");
  state.recorder = new MediaRecorder(state.micStream);
  state.recorder.ondataavailable = event => {
   if (event.data.size) state.voiceChunks.push(event.data);
  };
  state.recorder.onstop = () => {
   if (session !== state.voiceSession) return;
   releaseMicResources();
   if (state.recordingCancelled || session !== state.voiceSession) {
    return;
   }
   if (!state.voiceChunks.length) {
    cancelVoiceRecording();
    return;
   }
   const blob = new Blob(state.voiceChunks, { type: state.recorder.mimeType || "audio/webm" });
   if (state.voiceUrl) URL.revokeObjectURL(state.voiceUrl);
   state.voiceUrl = URL.createObjectURL(blob);
   $("#voice-preview").src = state.voiceUrl;
   $("#voice-preview").hidden = false;
   $("#voice-state").textContent = "Preview recording";
   $("#voice-stop").hidden = true;
   $("#voice-transcribe").hidden = false;
   $("#voice-send").hidden = false;
   state.voiceMode = "preview";
   setOrbState("idle");
   if (talkMode) transcribeVoice(true);
  };
  state.recorder.onerror = () => {
   releaseMicResources();
   state.voiceStateError = true;
   state.voiceMode = "idle";
   const problem = "Recording failed. Check microphone permissions.";
   if (talkMode) endTalk(problem);
   $("#voice-state").textContent = problem;
   setOrbState("error");
  };
  state.recorder.start(200);
  state.voiceStarted = performance.now();
  state.voiceMode = "recording";
  $("#voice-state").textContent = "Recording · hold to preview or click once for hands-free recording";
  $("#voice-stop").hidden = false;
  $("#voice-transcribe").hidden = true;
  $("#voice-send").hidden = true;
  setOrbState("listening");
  if (talkMode)
   watchSpeechEnd(
    analyser,
    () => {
     if (talkMode && state.voiceMode === "recording") stopVoiceRecording();
    },
    () => talkMode && state.voiceMode === "recording" && session === state.voiceSession,
   );
  if (state.stopOnStart) stopVoiceRecording();
  const draw = () => {
   if (state.voiceMode !== "recording") return;
   analyser.getByteTimeDomainData(values);
   let energy = 0;
   for (const sample of values) energy += Math.abs(sample - 128);
   document.documentElement.style.setProperty("--vi-audio-level", String(Math.min(1, energy / values.length / 18)));
   ctx.clearRect(0, 0, canvas.width, canvas.height);
   ctx.strokeStyle = "#71b8ff";
   ctx.lineWidth = 2;
   ctx.beginPath();
   for (let i = 0; i < values.length; i++) {
    const x = (i * canvas.width) / values.length,
     y = (values[i] / 255) * canvas.height;
    i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
   }
   ctx.stroke();
   const seconds = Math.floor((performance.now() - state.voiceStarted) / 1000);
   $("#voice-duration").textContent =
    `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
   state.voiceFrame = requestAnimationFrame(draw);
  };
  draw();
 } catch (error) {
  if (session !== state.voiceSession) return;
  releaseMicResources();
  state.voiceMode = "idle";
  composerInput()?.form.classList.remove("voice-recording");
  $("#voice-state").textContent =
   error.name === "NotAllowedError"
    ? "Microphone permission denied. Allow microphone access for Brave and reload Vi Studio."
    : error.name === "NotFoundError"
      ? "No microphone was found."
      : `Microphone unavailable: ${error.message}`;
  setOrbState("error");
  return $("#voice-state").textContent;
 }
}
function releaseMicResources() {
 cancelAnimationFrame(state.voiceFrame);
 if (state.micStream) {
  state.micStream.getTracks().forEach(track => track.stop());
  state.micStream = null;
 }
 if (state.audioContext) {
  state.audioContext.close().catch(() => {});
  state.audioContext = null;
 }
 window.viAudio?.hold("assistant-mic", false);
}
function stopVoiceRecording() {
 if (state.voiceMode === "starting") return;
 if (state.voiceMode !== "recording") return;
 state.voiceMode = "stopping";
 $("#voice-stop").disabled = true;
 state.recorder.stop();
 $("#voice-stop").disabled = false;
}
function cancelVoiceRecording() {
 state.recordingCancelled = true;
 state.voiceSession++;
 if (state.recorder && ["recording", "starting", "stopping"].includes(state.voiceMode)) {
  state.voiceMode = "cancelled";
  try {
   if (state.recorder.state !== "inactive") state.recorder.stop();
  } catch {}
  releaseMicResources();
 }
 state.voiceMode = "idle";
 state.voiceChunks = [];
 releaseMicResources();
 if (state.voiceUrl) {
  URL.revokeObjectURL(state.voiceUrl);
  state.voiceUrl = null;
 }
 $("#voice-panel").hidden = true;
 $("#voice-preview").pause();
 $("#voice-preview").removeAttribute("src");
 $("#voice-preview").hidden = true;
 composerInput().form.classList.remove("voice-recording");
 setOrbState("idle");
}
async function transcribeVoice(sendAfter) {
 talkTurns++;
 try {
  await transcribeTake(sendAfter);
 } finally {
  talkTurns--;
 }
}
async function transcribeTake(sendAfter) {
 const activeTurn = state.voiceSession;
 if (!state.voiceUrl) return;
 const button = $("#voice-transcribe");
 button.disabled = true;
 $("#voice-send").disabled = true;
 $("#voice-state").textContent = "Transcribing with local Open WebUI Whisper…";
 try {
  const fd = new FormData();
  fd.append("file", await (await fetch(state.voiceUrl)).blob(), "recording.webm");
  const response = await fetch("/api/voice/transcribe", { method: "POST", body: fd });
  const data = await response.json();
  if (activeTurn !== state.voiceSession) return;
  if (!response.ok) throw Error(data.error?.message || "Whisper transcription failed.");
  $("#voice-transcript").value = (data.text || "").trim();
  if (!$("#voice-transcript").value) throw Error("No speech was detected.");
  viFx.log("Whisper · Transcript ready");
  $("#voice-transcript-wrap").hidden = false;
  $("#voice-state").textContent = "Review or edit the transcription before sending.";
  state.voiceMode = "transcribed";
  $("#voice-send").disabled = false;
  $("#voice-send").textContent = "Send transcript";
  $("#voice-send").onclick = sendVoiceTranscript;
  if (sendAfter) await sendVoiceTranscript();
 } catch (error) {
  if (activeTurn !== state.voiceSession) return;
  if (talkMode) {
   const problem = "Transcription failed. Voice chat stopped.";
   endTalk(problem);
   toast(problem);
   return;
  }
  $("#voice-state").textContent = `Transcription failed: ${error.message}`;
  button.disabled = false;
  $("#voice-send").disabled = false;
 }
}
async function sendVoiceTranscript() {
 const text = $("#voice-transcript").value.trim();
 if (!text) {
  toast("Transcribe the recording or enter its text first.");
  return;
 }
 cancelVoiceRecording();
 if (talkMode && window.viIsStop(text)) {
  endTalk();
  return;
 }
 const decision = talkMode ? await voiceDecision("assistant", text, state.model) : { text };
 if (decision.reply) {
  if (!talkMode) {
   voiceRequests.delete("assistant");
   return;
  }
  if (talkMode) await playAssistantAudio(decision.reply, state.model);
  return;
 }
 if (decision.approved && !talkMode) return;
 if (state.route === "dashboard") {
  const input = composerInput();
  input.value = decision.text;
  input.form.requestSubmit();
  return;
 }
 $("#message-input").value = decision.text;
 await sendMessage(new Event("submit", { cancelable: true }), null, null, decision.approved);
}

// Speech endpoint detection for the opt-in conversation mode.
function watchSpeechEnd(analyser, onEnd, isActive) {
 const samples = new Float32Array(analyser.fftSize);
 const started = performance.now();
 let lastVoice = started,
  voiceSince = 0,
  heard = false;
 function tick() {
  if (!isActive()) return;
  analyser.getFloatTimeDomainData(samples);
  const rms = Math.sqrt(samples.reduce((sum, v) => sum + v * v, 0) / samples.length);
  const now = performance.now();
  if (rms > 0.018 / 1.3) {
   if (!voiceSince) voiceSince = now;
   if (now - voiceSince > 120) heard = true;
   lastVoice = now;
  } else voiceSince = 0;
  if ((heard && now - lastVoice > 1100) || now - started > 30000) {
   onEnd(heard);
   return;
  }
  setTimeout(tick, 80);
 }
 tick();
}
