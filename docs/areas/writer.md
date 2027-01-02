# Writer and notes

- `web/writer.js`, `web/notes-widget.js` (loaded before `app.js`) and `web/game-master.js` (after it): Writer, the Quick Note and Vi widget, Game Master. `web/colors.js` (before `writer.js`) holds the colors given to conversations, projects, notes and folders. They share the page's global scope; a new script must be added to `index.html`, to the served files in `backend/app.py`, and to `eslint.config.js`.
