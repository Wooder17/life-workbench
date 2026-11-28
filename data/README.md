# Runtime data

The local server writes personal state to this folder when you run `node server.mjs`:

- `workbench.json` — the current workbench state
- `workbench.bak.json` — automatic previous-version backup
- `server.log` — local server log

These files are intentionally ignored by git. Open `index.html` directly if you want a
quick browser-local demo without creating any files here.
