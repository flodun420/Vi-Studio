# Vi Ear: wake word "Vi" (option B2)

## Intent
Say "Vi", then a command ("open Spotify"), without touching the computer.

## Approaches
- A: the page transcribes every phrase with Whisper. Nothing to install, tied to the tab.
- B1: Vosk in the backend, page captures the microphone. Tied to the tab.
- **B2 (chosen by Flo):** a local Vi Ear process captures the microphone itself; a future desktop widget can reuse it.

## Design
- `backend/ear_process.py` runs in `.venv-ear` (Vosk): `pw-record` capture, phrase segmentation, wake word only. It talks to the backend over stdin/stdout JSON lines, so there is no new port. Nothing leaves it before a wake word at the start of a phrase.
- `backend/ear.py` (standard library): starts and stops the process, transcribes through Open WebUI Whisper, runs commands through the existing Bridge intent and per-model permission.
- Started by the launcher with the other services ("Vosk" in the list). No autostart.
- Light: green listening, red waiting for "Vi", grey stopped.
- After a command: "Anything else?", 2 seconds to start answering; "no" / "non" ends.
- "close" keeps its spoken yes/no confirmation.
- Settings → Vi Core → Voice commands: wake words, stop words, follow-up delay, custom phrases.
- Out of scope: free chat by voice from the wake word, a separate desktop widget.

Install once: `bash scripts/setup-ear.sh` (Vosk 0.3.45 and vosk-model-small-en-us-0.15).
