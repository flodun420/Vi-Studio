# Music: formats, folder dialog, merged albums, dock volume

Approved by Flo on 2026-12-23. Small change to the existing player; tests first.

## Intent

- Play FLAC and MP4 (`.mp4`, `.m4a`) as well as MP3. Read title, artist, album and track number. Audio only.
- `Browse…` in Folders opens the KDE folder dialog and adds the chosen folder. The path field stays.
- Albums with the same name (ignoring case) are one album; artist shows `Various artists` when there are several.
  Two unrelated albums that share a name are merged on purpose.
- Dock player: title and artist on one line, plus a volume button that opens a slider.

## Approaches

- Folder choice: `kdialog` run by the loopback backend (chosen; returns an absolute path) or the browser
  directory picker (rejected; no path).
- Tags: small standard-library readers (chosen; matches the ID3 reader) or a tag library (rejected; new dependency).

## Plan (test, watch it fail, implement)

1. `backend/music.py`: `tags()` reads FLAC Vorbis comments and MP4 `ilst` atoms; scan, stream and content type
   accept the four suffixes. Tests: `tests/test_music_formats.py`.
2. `Library.query`: group and filter albums by name only. `voice_commands.music`: a whole-album entry for
   albums with several artists. Same test file.
3. `change({'op':'pick_folder'})` returns `{'path': str}`, empty on cancel, 503 if `kdialog` is missing.
4. `web/music.js`, `web/music.css`: `Browse…`, inline dock text, volume button and popover.
   Test: `tests-frontend/music-dock.spec.js`.
5. Update `MUSIC-2.5.md` and in-app hints.

## Limits

AAC playback depends on the browser build; the Playwright Chromium may not decode it. Verify MP4 in Brave.

## Addendum, same day: folded folder list and video player (approved)

- Folders view: the registered folders sit under `Indexed folders (N)`, folded until opened or a folder is added.
- One `<video>` element replaces the `<audio>` element. It shows only when the file has a picture: inside the
  open panel, otherwise in a floating window above the dock.
- Full screen, drag (and arrow keys), remembered position, `Hide video` / `Show video`.
- `.mp4` is served as `video/mp4`.
- Tests: `tests-frontend/music-video.spec.js` with `fixtures/video-tiny.mp4` (VP9 recorded in Chromium).
