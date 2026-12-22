# Music Player and audio focus (2.6)

The permanent dock player uses a separate HTML audio element. Click Music to open the library, then Folders to add one or more absolute folder paths (including a mounted R2D2 music directory). Click Scan folders to index MP3s. Scans are user-triggered, incremental by file size, modification time and file identity. Unmounted folders preserve the index and favorites. Reconnect and rescan to restore availability. Removing a registered folder removes its index and playlist links, never the source files.

The standard-library ID3 reader reads common ID3v1 and v2.2–2.4 title, artist, album and track-number text fields. Unknown or absent tags use the filename or Unknown artist/album. It skips compressed/encrypted frames and oversized tags. No artwork is decoded or downloaded.

Music files are streamed from the registered folder by opaque track IDs using authenticated same-origin HTTP GET and byte ranges. Symlinks within indexed folders are not followed. No music data is provided to models or remote services. The SQLite database includes the catalog, favorites and playlists. Browser-local storage remembers volume, queue (up to 2,000 tracks), current track and position; playback does not autoplay after a reload. The collection Play all button queues up to 2,000 matching tracks. Clicking an individual track starts the visible page's queue.

The Music panel contains search, artist and album browsing, playlist creation and organization, favorites, queue ordering, seek, volume, shuffle and repeat. Media Session API handlers are installed for supported browsers. Actual hardware key routing depends on Brave and KDE.

Use Read briefing on the Dashboard to hear the date, time and available workspace counts. Vi speech reduces music to 20% of the selected volume. Music pauses for microphone recording and throughout continuous voice chat, and resumes if it was playing and the user has not manually paused it. It is not paused by route changes or tab visibility by default. Folders contains an optional pause-when-hidden preference. No automatic filesystem polling or separate service is used.

Verification uses temporary synthetic silent MP3s, local HTTP streaming, the real Chromium audio element, and mocked speech/microphone sources. The installed Bazzite session and hardware media keys require a local check.
