---
name: vi-voice-integration
description: "Use when implementing microphone input, Whisper transcription, Kokoro speech, or playback state."
---

# Vi Voice Integration

## Verified local endpoints

Open WebUI Whisper is `POST /api/v1/audio/transcriptions` on 127.0.0.1:3000 and uses a Bearer token. Kokoro is `GET /v1/audio/voices` and `POST /v1/audio/speech` on 127.0.0.1:8880. Proxy requests through the backend so credentials never enter browser storage.

## Lifecycle requirements

- Keep audio recording in memory only by default; stop MediaRecorder, microphone tracks, AudioContext, animation frames, and object URLs on every exit path.
- Support hold-to-preview and click-to-toggle recording, clear microphone permission errors, and editable transcription before message submission.
- Share one playback controller to prevent overlap; expose pause/resume, stop, progress, speed, and per-model voice choice.
- TTS and Whisper failures must leave text chat usable and report unavailable status without switching to cloud services.
