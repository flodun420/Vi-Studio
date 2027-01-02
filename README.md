# Vi Studio development preview

Vi Studio is a separate, manually started local project. It does not replace or edit Vi Desktop Widget. It uses Python's standard library, a local HTML/CSS/JavaScript interface and SQLite; it is not a packaged desktop application.

## Start

From this directory, run:

```sh
python3 backend/app.py
```

Open `http://127.0.0.1:8776` in your browser. Stop with Ctrl+C. The default database is `~/.local/share/vi-studio/vi-studio.sqlite3`; set `VI_STUDIO_DATA_DIR` to use another directory or `VI_STUDIO_PORT` to choose another port. The backend binds to loopback only. No autostart is installed.

## Isolated development and browser checks

Run `bash scripts/setup-dev.sh` once to install a pinned Node.js runtime under `.tools/`, npm dependencies, Playwright-managed Chromium, and pytest in `.venv/`. No system package or browser profile is modified. Use the wrapper below so the project-local Node runtime is added to `PATH`:

```sh
bash scripts/npm.sh run dev:restart
bash scripts/npm.sh run dev:browser
bash scripts/npm.sh run test:unit
bash scripts/npm.sh run test:frontend
bash scripts/npm.sh run test:backend
bash scripts/npm.sh run lint
```

`dev:restart` runs an isolated development backend on port 8778 with `.dev-data/manual/`, separate from the normal Vi Studio server and its data. It uses a transient systemd user service for reliable process lifetime; it is not enabled at login or boot. `dev:browser` opens a persistent isolated profile in `.dev-profile/`, captures `artifacts/dashboard.png`, and writes sanitized browser errors to `.dev-run/browser-errors.json`. Set `VI_STUDIO_HEADED=1` to open a visible Chromium window when the KDE session is accessible; set `VI_STUDIO_URL` to inspect another instance. Frontend tests start a separate backend on port 8777 with `.dev-data/test/`; they exercise navigation, the Assistant history layout, Watcher dialog and Settings, and save a Dashboard screenshot. Test artifacts and data directories are ignored by Git. Never put real credentials or conversations in those test databases.

When started from the launcher, Vi Studio starts its local services in this order: Ollama, Open WebUI, Kokoro, Whisper, Vi Bridge. Vosk (Vi Ear) keeps its place in the service list but is only started by you. The start commands are sent one after another and the services then start side by side. Open WebUI is given up to three minutes to answer. Whisper runs inside Open WebUI, which loads it on its first recording, so Vi Studio sends it half a second of silence as soon as it answers; if the credential vault is still locked, this happens when you unlock it. Choose **Settings → Local services → On exit → Keep services running** to avoid waiting for Open WebUI at the next launch.

Open WebUI must be available at `127.0.0.1:3000`. Add its API key under Settings. Credential Storage defaults to the encrypted local vault. In Settings you can explicitly select the optional system keyring (KDE Wallet / Secret Service); the selected store is used exclusively and Vi Studio does not fall back, copy, or migrate credentials between stores. The local vault uses scrypt and AES-256-GCM, stores only ciphertext in `credentials.vault`, and asks for its master password once after each backend start. The master password is held only in process memory while the vault is unlocked. Credentials never enter browser storage, the SQLite database, application logs or URLs. Vi Studio does not change KDE Wallet settings or wallet files. Watcher is opt-in and reads only the documented local Vi Bridge endpoints on port 8765.

## Features and local data

- **Unlock screen** text is set in Settings → Vi Core → Unlock screen messages; its local service list is folded.
- **Bottom buttons** float over the page: Quit and the system monitor at the left, music in the middle, clock, memory, Quick Note, Vi, Logs and Search at the right. In a narrow window some of them shrink; what leaves the music buttons stays in the open library.
- **Settings** has its categories at the left with a search over all of them. Cards are collapsed by default and show their value when it is short; click a title to open one.
- **Appearance** (Settings) has three switches: `Reduce animations`, `Solid panels` (no transparency) and `Show Game Master pictures`.
- **Greeting** shows one message at random under the Vi logo when the app opens; after you visit another tab it stays off the Dashboard until the next opening. The message changes when Vi Studio restarts. Edit or add messages, and set the text size (50% to 250%), in Settings → Assistant → Greeting messages.
- **Dashboard and Assistant** provide local chat history, streaming, model permissions, and optional Watcher integration. Desktop actions use the live Vi Bridge catalog and its allowlist. Both share one message bar: `Add` holds the files and the emoji, the model is chosen beside it, and web search and voice messages are set in place. From the Dashboard, only Send and Voice chat open the Assistant.
- **Focus mode of the voice chat** shows only Vi and the sound wave. `Space` mutes the microphone, a click on Vi stops an answer, `Esc` goes back to the voice chat without ending it.
- **Dashboard widgets** sit around Vi in three sizes: `Small` (one key fact), `Medium` (the main facts and an action) and `Large` (everything, usable in place). Vi takes the room they leave. Click a widget's title or an empty part of it for its full view. Its `…` button sets the size, place and refresh, or hides it; you can also drag it. The icon at the top right opens the gallery to add or remove widgets, preview them and restore the defaults. The layout is kept in this browser.
- **Writer and Game Master** keep documents and campaign state local. Writer documents are stored in the Studio database. Game Master campaigns are saved there too, with the browser's local storage as the immediate working copy; map images stay in the browser that added them. Use the Game Master export controls to make a portable copy that includes the maps. See [GM 14](GM-14.md).
- **Game Master pictures**: add your own for each game, era and period in Game settings, `Pictures`, one by one or many at once by file name. Vi Studio provides none; without one, the picture of the era, of the game, then a gradient is shown. They stay in `<data_dir>/gm-pictures/` and are not in the daily backup, so keep your originals.
- **Conversations** are renamed, pinned, moved, colored and deleted from their options drawer (⋯). Code in a reply shows in its own block with a copy button.
- **Quick Note windows**: the dock icon hides every open note window, then brings them back. Hold Shift while resizing one, or while dragging its title bar, to resize or move them all. Click a note in My notes to open or delete it.
- **Writer home** offers the last text to continue, the recent projects and the latest changes; the sidebar counts notes, projects, files, archive and trash.
- **Manuscript export**: a Writer project page exports the whole manuscript or script to one file (Word, PDF, OpenDocument, HTML, `.md`, `.txt`). Scenes stay separate documents.
- **Story check**: `Check consistency` on a scene, `Check project` on a project page or in Assistant. Vi lists contradictions and never rewrites. A cloud model reads the story only when the share box is ticked.
- **Bold and italic**: `Ctrl+B` and `Ctrl+I` in any Writer text, or the `B` and `I` buttons of a project document. The text is stored with Markdown stars (`**bold**`, `*italic*`), which Writer never shows. `Ctrl+Z` and `Ctrl+Y` undo and redo.
- **Focus**: the Writer editor's `Focus` button shows only the title, the text and the counter in full screen. `Esc` leaves it. `F2` enters and leaves it too; change the key in Settings, Vi Core, `Writer`.
- **Daily word goal** (off by default): document options, `Daily word goal`. The counter then shows the words added today; an empty number turns it off. Novel and short story scenes have `Point of view`, `Date and time` and `Scene goal` details.
- **Colors**: conversations (options drawer), projects (Project settings), Quick Notes and every Writer folder (palette button) can each take one of eight colors. They are stored in the local database and change appearance only.
- **Music** indexes MP3, FLAC and MP4 audio files only inside folders the user adds. It stores track metadata, favorites, and playlists in the Vi Studio SQLite database; audio files stay in their original folders. See [Music 2.5](MUSIC-2.5.md).
- **Planner** stores events, tasks, reminders, and history in SQLite. Calendar import and export use ICS files. See [Planner 2.7](PLANNER-2.7.md).
- **Global Search** searches local Studio records and locally stored Game Master campaign names. Search results stay in the local app.
- **LouLou** stores a local pet-care journal and supports CSV export.
- **Weather** requests a seven-day forecast from Open-Meteo and needs network access. Set the place in the widget's full view; its coordinates are sent to Open-Meteo.
- **Vi Core** defines the stable interface shortcuts and per-model monitoring/application permissions. See [Vi Core 1.8](VI-CORE-1.8.md).

The Logs panel includes an optional interactive shell. It starts only after the user selects **Start Shell** and confirms the prompt; commands run as the Vi Studio user and can change that user's files. Model output cannot start or send commands to this shell. Close it when finished.

## Daily backup

While the server runs, Vi Studio copies the database and the encrypted vault once a day to `~/.local/share/vi-studio/backups/daily/<date>/` and keeps the last seven. To restore, quit Vi Studio, keep a copy of the current `vi-studio.sqlite3`, then copy the dated files back into `~/.local/share/vi-studio/`. The copies are on the same disk, and leave out Game Master map images, settings held by the browser and music files.

## Legacy chat history

See [LEGACY-IMPORT.md](LEGACY-IMPORT.md) for a manual browser-console export from the original widget. The export contains chat records only. Do not copy the widget's `vi-cfg` setting or browser profile. Importing creates a SQLite backup and skips duplicate source IDs.

## Scope and limits

Vi Studio remains a local development preview. Service integrations require the corresponding local services and are not proven by mocked tests. Music, Planner, LouLou, Writer and Game Master state is local; cloud model requests, when configured by the user, are sent through Open WebUI. No server-side Open WebUI changes are made. Model IDs and names come from Open WebUI rather than the static visual reference.

## Tests

```sh
bash scripts/npm.sh run test:unit
bash scripts/npm.sh run test:backend
bash scripts/npm.sh run test:frontend
bash scripts/npm.sh run lint
```

`test:unit` checks page logic in Node, without a browser, in about two seconds. `test:frontend` runs several spec files at once, each worker with its own server and database: half the processor's cores by default, `VI_TEST_WORKERS=2` to leave room for a local model. One area only: `bash scripts/npm.sh run test:frontend -- writer timer`.

The wrappers use the project-pinned Node runtime under `.tools/`. Backend and frontend tests use isolated data and dummy credentials; they do not prove compatibility with running Open WebUI, Vi Bridge, Whisper, Kokoro, microphone permissions, or visual behavior in the user's browser session. `bash scripts/npm.sh run dev:browser` checks a separate development instance and captures a Dashboard screenshot. Tests do not need real API keys, production conversations, or the original widget's local storage.

## Game Master

The Python service in `backend/gm_checks.py` resolves live checks, dice pools and counter-results; if it is unavailable, there is no JavaScript fallback. `web/gm-rules.js` remains for campaign UI helpers and regression comparison. See [Game Master 15.2](GM-15.2.md); older GM-14 documents are retained as version references. `backend/gm_rules.py` is a legacy pack reference.

## Vi Ear (wake word)

Say "Vi", then a command such as "open Spotify". Install once on the host:

```bash
bash scripts/setup-ear.sh
```

Listening is off every time Vi Studio opens or restarts: nothing turns it on but you, with a Vi logo, the Listening switch or the Vosk row under Settings → Local services. **Start missing** leaves it off. The Vi icon in the status bar shows a dot: green (`#62fbba`) at the top right while Vi listens for commands, violet (`#c562fb`) at the bottom left while it waits for the wake word, and no dot when stopped. The Vi logo at the top left of the window, and the animated one of the Vi widget, show the same dot; click either to start or stop listening, or use the Listening switch in Settings → Vi Core. While the Vi Studio window has the keyboard, Ctrl+Q makes Vi listen for a command at once, without the wake word (green dot), and pressing it again while Vi listens stops listening; change or turn off this Listening shortcut in the same card. Dragging the widget logo still resizes the widget. Wake words, stop words and custom phrases are in Settings → Vi Core → Voice commands. Spoken replies use Kokoro and transcription uses Open WebUI Whisper, so the vault must be unlocked. Commands use the same per-model permission as typed ones, and closing an application asks for a spoken yes.

### Voice commands and conversation

All commands, with their English and French phrases, are listed in Settings → Vi Core → Commands, where you can also add your own ("When I say" / "Vi does") and test a phrase. Writer folders, projects and documents, Assistant projects, campaigns and applications open by name ("open …", "ouvre …"). After a command, answer within the follow-up delay with another command or a question: a question starts a voice chat in Assistant or in the Vi widget. Say "stop" or "arrête" to end it. Studio must be open for page commands and for conversations; Quit, Restart, the terminal and deletions are not available by voice.

Further commands, in English and French:

- **Writer:** "open quick notes" / "ouvre mes notes", "open projects", "open world and files", "open trash". The singular "quick note" / "note rapide" opens the floating widget.
- **Game Master:** "open game settings", "open saved campaigns", "new campaign", "new game in Star Wars", "open Cyberpunk setting", "continue my last campaign", "continue <campaign name>".
- **Music:** "volume up", "volume down", "mute", "set volume to 40", "play <title>", "play album <name>", "play artist <name>", "play playlist <name>".
- **Closing applications:** Settings → Assistant → Close without confirmation lists the applications Vi Bridge marks full control. By voice, "stop asking before closing Spotify" (confirmed once with yes) and "ask before closing Spotify". Model permissions and Bridge access levels still apply.

Every phrase listed in Settings → Vi Core → Commands works spoken or typed: in the Dashboard field, the Assistant composer and the Vi widget, and during a voice chat. No model is needed to run one.

Microphone detection is 30% more sensitive than the initial Vi Ear thresholds, for the wake word and for voice chat.
