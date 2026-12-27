# Step 7: Focus mode of the voice chat

**Model: Opus.** Read `00-overview.md` and the spec first (`Focus vocal`).

**Goal:** during a voice chat in the Assistant, a screen with only Vi and the sound wave, over the same running conversation.

**Files:**
- Create: `web/voice-focus.js`, `web/voice-focus.css`, `tests-frontend/voice-focus.spec.js`
- Modify: `web/app.js` (`endTalk`, `beginTalk`, `bindGlobal`, `#talk-banner`), `web/index.html`, `backend/app.py`, `eslint.config.js`, `package.json`

**What exists** (read it before anything else, all in `web/app.js`):
- `talkMode` is true during a voice chat. `beginTalk()` refuses without a model, with a draft, or with web search on. `endTalk()` ends everything.
- One turn: `startVoiceRecording()` → `watchSpeechEnd` hears the silence → `stopVoiceRecording()` → `transcribeVoice(true)` → `sendVoiceTranscript()` → answer → `playAssistantAudio()` → at the end, `startVoiceRecording()` again.
- `cancelVoiceRecording()` throws the take away without transcribing and does not end the talk by itself. But after `startVoiceRecording()`, both callers end the talk when `state.voiceMode` is `idle`.
- `render()` ends the talk. So does `document.hidden`. So does `Escape`, through a listener on `document`.
- `--vi-audio-level` (0 to 1, on `<html>`) follows the microphone while listening and Vi's voice while speaking.
- The wake word is already paused while `talkMode` is true, and comes back afterwards. Nothing to do.

**Interfaces produced:** `viFocus = {open(), close(), active}` in `voice-focus.js`; in `app.js`, `muteTalk()` and `unmuteTalk()`, with `state.talkMuted`.

**Approach:** a `<section id="voice-focus" role="dialog" aria-modal="true" aria-label="Voice chat focus">` appended to `<body>`; `#app` becomes `inert` while it is open. Never call `render()`, never start or stop a recording or a playback when opening or closing. The wave is one `<canvas>`, drawn from `--vi-audio-level` and the state of `viFx`, in one `requestAnimationFrame` loop that stops when Focus closes.

### Task 1: in and out

- [ ] **Failing tests**, with a fake microphone and a fake audio element as in `ear.spec.js` and `music-ducking.spec.js`, counting `getUserMedia`, `MediaRecorder.start`, `/api/voice/transcribe`, message posts and `Audio.play`:
  - `Focus mode` (`#talk-focus`) is in `#talk-banner`, only during a voice chat, only in the Assistant;
  - opened and closed while listening, while transcribing, while Vi thinks and while Vi speaks: every count is the same as without Focus, and the turn ends normally;
  - `Escape` in Focus closes Focus only: `talkMode` stays true, `Focus mode` has the focus again; a second `Escape`, outside Focus, ends the talk as today;
  - the end of the talk for any reason (`End voice chat`, the word that stops it, an error) closes Focus;
  - `document.hidden`: the talk ends, Focus closes, the microphone tracks are stopped;
  - Focus opened while the microphone is still starting: the take starts once (Review Focus 4).
- [ ] Implement, pass, commit `Add the voice chat focus mode`.

### Task 2: mute and interrupt

- [ ] **Failing tests**:
  - `Space` while listening: `muteTalk()` throws the take away, stops the tracks, sends nothing; `Microphone off` is shown; the talk is still on; `Space` again starts one recording;
  - `Space` while the microphone starts: muted, the talk is not ended, no track left open (Review Focus 4);
  - `Space` while Vi thinks or speaks: the answer goes on, and no recording starts at its end until `Space` is pressed again;
  - `Space` with a button focused presses that button and does nothing else; a held key counts once (`event.repeat`);
  - a click on Vi while speaking stops the voice and starts exactly one recording, even on a double click; muted, it stops the voice and stays muted; in any other state it does nothing;
  - ambient sound while Vi speaks never interrupts: the microphone is closed then;
  - leaving Focus while muted: the talk goes on muted, and `#talk-banner` shows `Microphone off` with an `Unmute` button.
- [ ] Implement, pass, commit `Mute and interrupt from the focus mode`.

### Task 3: the wave, the controls, the errors

- [ ] **Failing tests**:
  - listening: cyan bars whose height follows `--vi-audio-level`; speaking: violet curves; thinking or muted: nearly flat; the state is also written in words (`Listening`, `Thinking`, `Speaking`, `Microphone off`) for a screen reader, politely and once per change;
  - reduced motion: no canvas animation, one level bar (`role="meter"`) instead;
  - controls (`Mute` / `Unmute`, `Leave focus`, `End voice chat`) hide after 3 s without pointer or key, come back at once on either, and never hide while one of them has the keyboard focus;
  - microphone refused, transcription failed, voice playback failed: the present message is shown in Focus and stays until the next action; the controls stay visible;
  - after closing, no animation frame, timer or listener of Focus is left; twenty openings do not add any.
- [ ] Implement, pass, whole suite, inventory, lint. Screenshots `artifacts/aurora-step-7-*.png`: the four states, muted, error, reduced motion, 700 px. Look at each one.
- [ ] Tick step 7, commit `Draw the voice in the focus mode`.

**Done when:** all of the above, then a live try with Flo's microphone. Fakes do not prove the sound: if Flo is not there, say in the report that it was not tried live.
