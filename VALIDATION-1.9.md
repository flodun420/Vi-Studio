# Vi Studio 3.1 — phase 1.9 (validation candidate)

This patch upgrades phase 1.8 in the existing Vi-Studio-1.3 directory; it retains the desktop launcher, port 8782, data directory, database schema, browser storage keys and Vi Core 1.8. No new runtime dependency or model. The installer backs up replaced source files, rejects mismatched source versions, and refuses to replace files while a process listens on port 8782. It does not back up personal data; export campaigns and back up the Studio data directory separately.

## Changes
- Identify the release in the page title and /api/build (studio 3.1, phase 1.9).
- Show actionable startup guidance if Vi Core is unavailable rather than a secondary JavaScript exception.
- Add browser regression tests for navigation, release identity and missing Core script.

## Verification
- Python unittest suite, ESLint, Playwright isolated browser suite.
- Browser scenarios with test data: Assistant (mock model and Bridge), Writer (mock AI edit), Game Master (mock narration and voice, real local dice/storage). Screenshots reviewed across six pages, Writer editor, Game Master game and host views.
- Live services, audio hardware, KDE Wallet and the installed desktop shortcut must be checked on the actual Bazzite machine. Builder and Appearance are still placeholders; Dashboard widgets and MP3 implementation belong to later phases.

Do not mark the phase approved until these local checks pass.
