# Culture Corn in Vi Studio

Status: vision accepted by Flo on 26 December 2026, with three changes (everything in English, one card per series, ownership). Design and plans approved by Flo the same day. Nothing is coded.

"Culture Corn" is the final name, confirmed by Flo on 2026-12-26. It appears only in page titles, the widget record, the Settings card and Vi's source name, so that it can be renamed in one small change.

## Intent

Flo wants for films, TV series, books and comics what My Games does for games: a personal collection, a card for each work with the details that make sense for its type, and help choosing what comes next. There is no spreadsheet to start from: the collection is built inside Vi Studio.

## Goals

- One widget and one large window for the four types: Films, Series, Books, Comics (comics, Franco-Belgian albums and manga).
- Cards filled in from online databases, always editable, and always possible to write by hand.
- Follow what is in progress: episode, page or volume reached.
- Record whether a work is owned, and in which formats.
- Everything in English: interface, errors, looked-up titles, summaries and genres. French titles are neither looked up nor stored.

## Non-goals

- Changing My Games, its files or its page script.
- Streaming availability, trailers, recommendations by an online service, accounts or synchronisation with other sites.
- Phone access. Changes made by Vi: Vi reads only.
- Import from a spreadsheet. Global search.

## What would be a failure

- A card, a rating or a review lost.
- Vi shrinking on the Dashboard without Flo enlarging the widget.
- An API key visible in a log, an error, an address shown on screen or the browser.
- A rating, a review or the collection sent to an outside site.

## A work

One card is one film, one whole TV series, one book, or one whole comic series. A novel of a cycle is a book of its own. Seasons and volumes are rows inside the series card.

### Fields of every card

| Field | Rule |
|---|---|
| Type | `film`, `series`, `book`, `comic`. Fixed once saved |
| Title | 1 to 300 characters |
| Year | first release, empty or 1000 to 2100 |
| Genres | up to 12 |
| Summary | up to 4,000 characters |
| Picture | poster or cover, optional |
| Status | `todo` "To discover", `doing` "In progress", `done` "Finished", `dropped` "Dropped" |
| Rating | empty, or 0 to 10 by half points |
| Review | up to 4,000 characters |
| Recommended by | up to 120 characters |
| Added, Started, Finished | `Finished` and `Started` accept nothing, a year (`2012`) or a full date: an old viewing rarely has a day |
| Times | how many times it was watched or read |
| Owned | the formats owned, none or several |
| Source | site and link the card was filled from |

### Fields by type

| Type | Fields |
|---|---|
| Film | Director, Cast, Runtime (minutes), Saga, Seen (`Cinema`, `Home`) |
| Series | Creator, Network, Episode length, Airing (`Running`, `Ended`), season and episode reached, seasons |
| Book | Author, Publisher, Pages, page reached, Cycle, Number in the cycle |
| Comic | Type (`Comic`, `Franco-Belgian`, `Manga`), Writer, Artist, Publisher, counted in `Volume` or `Issue`, total, number reached, Airing, volumes |

A season or volume row has a number, a title, its number of episodes (series), a rating and an `Owned` box. This is how a half-owned series is described.

### Owned formats

`Not owned` is simply no format chosen. Several can be chosen.

| Type | Formats |
|---|---|
| Film, Series | `DVD`, `Blu-ray`, `Blu-ray 4K`, `VHS`, `Digital file`, `Digital purchase` |
| Book | `Hardcover`, `Paperback`, `Pocket book`, `EPUB`, `PDF`, `Audiobook` |
| Comic | `Single issues`, `Paperback`, `Hardcover`, `Omnibus`, `Digital file` |

A streaming subscription is not ownership.

### Rules

- Marking a work finished from a button writes today's date. In the form the date is proposed and can be changed or emptied.
- Starting a work writes today's date when `Started` is empty.
- `+1` starts a work that was not started. At the end of a season it goes to episode 1 of the next season that has episodes. It never goes past the last known episode or volume, and does not exist on a finished or dropped work.
- `Update from <site>` reads the source again for a series or a comic: new seasons, episode counts, total and airing only. Titles, ratings, owned boxes, status and progress are never changed by it.
- Only a work `To discover` can be in Up next. It leaves the queue as soon as its status changes.
- Going back to `In progress` after `Finished`, then finishing again, adds one to `Times`.

## The widget

| Size | Content |
|---|---|
| Small | the work in progress touched last: `Severance · S2 E4`. Without one, `Next · Title`; then the last finished one with its rating; then `12 to discover`; then `Add your first work` |
| Medium | the work in progress: picture, title, progress, `+1 episode` or `+1 volume` (`Mark finished` for a film, `Update page` for a book), `Other` when several are in progress, and `Draw`. Without one, a drawn work with `Draw again` and `Up next` |
| Large | number finished by type, `In progress` and `Last finished` pictures (`Up next` when nothing is in progress), `Add` |

Clicking a picture or a title opens its card in the large window. The widget arrives in Small on the first side where Vi keeps her size, otherwise it waits in the gallery.

## The large window

The window of My Games, with a page of its own in a same-origin frame and the same Violet night style. At the top, the type filter `All`, `Films`, `Series`, `Books`, `Comics` applies to every view.

- **Collection**: covers, shelf or list; search; status, genre and ownership filters (`Any`, `Owned`, `Not owned`, or one format); grouping by type, genre, rating, year, year finished, or A to Z.
- **In progress**: one line per work with its progress bar and `+1`, or the page field.
- **Up next**: an ordered queue, moved by buttons or by dragging.
- **Timeline**: works by year finished or by release year.
- **Stats**: finished by type and by year, average rating, hours of film watched, pages read, formats owned.
- **What's next?**: a draw among works to discover, filtered by type, genre, ownership and longest runtime.
- **Add**: search one title, or paste a list.

`Escape` closes the open card first, then the window. Unsaved changes are never lost without asking.

### Adding a list

One title per line, `Title (Year) 8/10`, where year and rating are optional, 100 lines at most, all of one type, with one status and the same owned formats. The best match of each line is proposed; Flo confirms, picks another match, keeps the bare title, or skips the line. Nothing is saved before `Add`.

## Online databases

| Type | Site | Key | Checked on 26 December 2026 |
|---|---|---|---|
| Films | OMDb (IMDb identifiers) | free, 1,000 requests a day | needs a key; answers not tried |
| Series | TVmaze | none | search, seasons, crew, pictures |
| Books | Open Library | none | English edition title, author, pages, cover |
| Comics | AniList (manga), Open Library | none | both |
| American comics | Comic Vine | free, optional, 200 requests an hour | needs a key; answers not tried |

- TMDB is not used: its terms forbid use in an AI-based application and keeping data longer than six months.
- IMDb has no free service with pictures; OMDb carries its identifiers.
- Only the typed title, the year and the type leave the computer, when Flo asks for a search. OMDb and Comic Vine also receive their own key.
- Each card shows its source with a link, as these sites require.
- Without the OMDb key, films are written by hand and the page says how to add it.

## Data and safety

- Works are in Vi Studio's SQLite database, so the daily backup already covers them. Pictures are files in `<data_dir>/culture-covers/`; they are not in the daily backup, and a missing one is replaced by a drawn cover.
- Export of the whole collection to CSV, which any spreadsheet opens.
- Keys in the credential store (entries `omdb` and `comicvine`), backend only. Both sites want the key in the address, so an address is never logged, returned or quoted in an error, and such a request never follows a redirect.
- Pictures are downloaded over HTTPS from a closed list of hosts and checked to be JPEG, PNG or WebP, 8 MB at most.
- Everything is unreachable while the vault is locked, as for the other data.
- A card changed in another window since it was opened is not overwritten: saving is refused with a request to reload.

## Vi

Vi reads the collection: totals and the works in progress with every message, details when the question asks about films, series, books or comics. A cloud model receives them only when the share box is ticked. Reviews are part of the details.

## Approaches

- **A, accepted by Flo with the vision.** A new page on the model of My Games. It loads the stylesheet of My Games and adds its own; My Games' script is untouched. Works are in Vi Studio's database.
- **B.** One engine for games and culture. Less code in the end, but My Games is tied to its spreadsheet and works well: the risk is not worth it.
- **C.** Three or four separate widgets. Simpler records, but they would fill the Dashboard and shrink Vi.

## Left to the builder

Exact spacing, the icon (a popcorn box), the drawn cover of a work without a picture, wording of small hints. Kind colors: film `#e263a6`, series `#3f8cf3`, book `#d98a12`, comic `#35a45c`, adjusted only if contrast demands it. No cyan: it is kept for Vi.
