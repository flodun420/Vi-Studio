# Step 4 — Culture Corn: music

**Goal:** a fifth type, for Flo's CD collection.
**Spec:** `../../specs/2027-01-01-vi-studio-notes-design.md` (Culture Corn). **Rules:** `00-overview.md`.

Read the current MusicBrainz web service and Cover Art Archive documentation before writing Task 2.

### Task 1: the type

**Files:** modify `backend/culture.py`; `tests/test_culture.py`; `backend/vi_context.py` if it lists the types.

**Interfaces — produces:** `KINDS` ends with `"music"`; `FORMATS["music"]=("CD","Vinyl","Cassette","Digital file")`; genres `Classical, Electronic, Folk, Hip-hop, Jazz, Metal, Pop, Rock, Soul, Soundtrack, World`; `FIELDS["music"]=(("artist","word","Artist"),("label","word","Label"),("tracks","size","Tracks"))`; export type `Music`, by `artist`.

- [x] Tests: a music card is cleaned and saved with those fields; `DVD` is refused as a format; no progress, no step; export row; the error for an unknown type names music ("Choose a film, a series, a book, a comic or an album."). Fail, implement, pass. Commit "Keep albums in Culture Corn".

### Task 2: MusicBrainz

**Files:** modify `backend/culture_sources.py`; `tests/test_culture_sources.py`.

**Interfaces — produces:** `SITES["musicbrainz.org"]=("MusicBrainz",1.1)`; `FOR["music"]=("MusicBrainz",)`; `coverartarchive.org` in `PICTURE_HOSTS`; `_brainz_search(kind,query,year,keys)` and `_brainz_card(kind,source_id,keys)` like the other sources.

- [x] Tests with a replaced `request`: search on release groups returns `_item` rows (title, first release year, artist); the card gives title, year, artist, label, tracks, genres kept to the list, link, picture `https://coverartarchive.org/release-group/<id>/front-500`; a source id that is not a UUID never reaches the address; a work without a picture still saves; the query carries only the typed title and year; `User-Agent` holds no personal detail; the redirect of a picture to `*.archive.org` is allowed, elsewhere refused. Fail, implement, pass. Commit "Look albums up on MusicBrainz".

### Task 3: the page and the tile

**Files:** modify `web/culture.js`, `web/culture-card.js`, `web/culture-views.js`, `web/culture-bulk.js`, `web/culture.html`, `web/culture.css`, `web/dashboard-widgets.js` (`workKinds`, descriptions); tests `culture-page`, `culture-views`, `culture-bulk`, `culture-widget` specs.

- [x] Tests: type tab `Music`; `+ Add` → Music → search → card with Artist, Label, Tracks, formats CD/Vinyl/Cassette/Digital file; a pasted list adds albums; the timeline legend, stats, "What to play" and the shelves count music; the card text says "Album"; the Large tile shows five figures without overflow. Fail.
- [x] `KIND.music={one:"Album",many:"Music",by:"artist"}` with its own colour; a drawn cover for albums (a square sleeve and a disc) and square pictures shown whole (`object-fit:contain`).
- [x] Tests pass, whole suites, inventory, screenshots of the page and the tile. Update the Culture Corn lines of `AGENTS.md` (sites, what is sent). Commit "Show albums in Culture Corn". Tick step 4.
- [x] Ask Flo to try one real search. Tried by Flo on 2027-01-01, with the artist search: all good.
