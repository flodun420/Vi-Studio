# Vi Studio development preview

Vi Studio is a separate, manually started local project. It does not replace or edit Vi Desktop Widget. This milestone uses Python's standard library, a local HTML/CSS/JavaScript interface and SQLite; it is not a packaged desktop application.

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
bash scripts/npm.sh run test:frontend
bash scripts/npm.sh run test:backend
bash scripts/npm.sh run lint
```

`dev:restart` runs an isolated development backend on port 8778 with `.dev-data/manual/`, separate from the normal Vi Studio server and its data. It uses a transient systemd user service for reliable process lifetime; it is not enabled at login or boot. `dev:browser` opens a persistent isolated profile in `.dev-profile/`, captures `artifacts/dashboard.png`, and writes sanitized browser errors to `.dev-run/browser-errors.json`. Set `VI_STUDIO_HEADED=1` to open a visible Chromium window when the KDE session is accessible; set `VI_STUDIO_URL` to inspect another instance. Frontend tests start a separate backend on port 8777 with `.dev-data/test/`; they exercise navigation, the Assistant history layout, Watcher dialog and Settings, and save a Dashboard screenshot. Test artifacts and data directories are ignored by Git. Never put real credentials or conversations in those test databases.

Open WebUI must be available at `127.0.0.1:3000`. Add its API key under Settings. Credential Storage defaults to the encrypted local vault. In Settings you can explicitly select the optional system keyring (KDE Wallet / Secret Service); the selected store is used exclusively and Vi Studio does not fall back, copy, or migrate credentials between stores. The local vault uses scrypt and AES-256-GCM, stores only ciphertext in `credentials.vault`, and asks for its master password once after each backend start. The master password is held only in process memory while the vault is unlocked. Credentials never enter browser storage, the SQLite database, application logs or URLs. Vi Studio does not change KDE Wallet settings or wallet files. Watcher is opt-in and reads only the documented local Vi Bridge endpoints on port 8765.

## Legacy chat history

See [LEGACY-IMPORT.md](LEGACY-IMPORT.md) for a manual browser-console export from the original widget. The export contains chat records only. Do not copy the widget's `vi-cfg` setting or browser profile. Importing creates a SQLite backup and skips duplicate source IDs.

## Scope and limits

Dashboard, Assistant, Settings, local streaming, SQLite chat persistence, legacy import and read-only Watcher are implemented for development. Settings now includes model-specific tool permissions, fixed-route Bridge application controls, Kokoro voice settings, and microphone transcription through local Open WebUI. Game Master supports campaigns, character sheets, dice checks and journals. No server-side Open WebUI changes are made. The mock model names in the supplied reference are not treated as actual models: the UI displays exact IDs and names returned by Open WebUI.

## Tests

```sh
python3 -m unittest discover -s tests -v
python3 -m py_compile backend/app.py tests/test_app.py
```

The tests use temporary databases and mocked local-service responses. The Open WebUI tool payload, Bridge application allowlist, Whisper bearer forwarding, and Kokoro route adapter are covered with dummy fixtures; these tests do not prove compatibility with the running services. The encrypted-vault test uses the real local cryptographic implementation and a temporary dummy credential to exercise create, encrypt, lock, unlock, retrieve and delete on disk. Tests do not need a real API key, network service or the original widget's local storage.

## Game Master 14.0

See [Game Master rules and tests](GM-14.md). The live rules run in web/gm-rules.js. backend/gm_rules.py is a legacy pack reference.
