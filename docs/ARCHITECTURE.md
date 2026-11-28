# Architecture

This is a deliberately boring architecture: one state object, one write path, one optional
local server. The complexity that remains is concentrated in **lifecycle and persistence**,
because that is where the interesting failures live.

## Runtime modes

```
Browser (web mode)                 Browser + local Node server (file mode)
──────────────────                 ──────────────────────────────────────
index.html                         index.html
  localStorage  ◀── store.js ──▶     fetch('/api/state') ◀── server.mjs
                                         │
                                         ├─ data/workbench.json
                                         ├─ data/workbench.bak.json
                                         └─ data/server.log
```

`app-config.js` is served by the server with `window.__WORKBENCH_FILE_MODE__ = true`.
Opening `index.html` directly loads the static version with file mode disabled.

## State model

A single normalized object is persisted under `life-workbench-state-v1` (web) or in
`data/workbench.json` (file mode):

| Field | Meaning |
|---|---|
| `tasks` | Everything with a title, line/category, optional stage and date, estimate, actual minutes, notes, status |
| `stages` | Time-bounded stages inside a line; includes `certainty` (`confirmed / planned / possible`) |
| `categories` | Optional second level inside a line |
| `routines` | Daily or weekly recurring actions, with per-day/week counters |
| `habits` + `habitLogs` | Three-state daily check-ins (`done / pending / missed`) |
| `reviews` | Per-week plan, reflection fields, rating |
| `timer` + `focusSessions` | Focus timer state and immutable completed sessions |
| `settings` | Theme, time zone, budgets, quote, lines, habits, plugin enablement |

`store.js` is the only module that mutates this object. Views read derived values through
store helpers (`daySummary`, `statsRange`, `habitStats`, `stageStats`, …). This keeps
normalization, validation, migration and persistence in one place.

## Persistence

- Writes are debounced (~200 ms) and coalesced; concurrent writes are queued.
- The server writes `workbench.json.tmp` and renames it over `workbench.json` (atomic on
  the same volume), keeping the previous file as `workbench.bak.json`.
- On a failed save the client marks storage unavailable, shows a non-blocking banner and
  retries with backoff. A page heartbeat also retries when the server returns.
- `beforeunload` / `pagehide` flush the latest state with `sendBeacon`.

## Window / server lifecycle

The server is intentionally disposable:

1. Page load sends `POST /api/window-open` and starts a 10 s heartbeat.
2. Page unload sends a `window-closing` beacon (also via `sendBeacon`).
3. `window-closing` schedules an exit in 25 s.
4. Any heartbeat (`window-open`) cancels the pending exit.

This was added after a real bug: on refresh, the old page's closing beacon could arrive
after the new page's open beacon, and the server exited 25 s later while the new page was
still open, producing "save failed" errors. The heartbeat makes a stale closing beacon
harmless. The lifecycle test in `tests/server.test.mjs` reproduces the old race.

## Optional local server

`server.mjs` serves static files from the project root and exposes:

| Endpoint | Purpose |
|---|---|
| `GET /api/health` | Launcher / tests: is the service ready? |
| `GET/PUT /api/state` | Read/write the workbench state |
| `POST /api/window-open` / `window-closing` | Page lifecycle |
| `GET /api/plugins`, `GET /api/plugins/start` | Optional extension host |
| `/api/integrations/*` | Optional Windows Outlook + AI summary (disabled by default) |
| `/api/pet/*` | Optional private desktop-companion bridge (not used by the public build) |

Static serving refuses any path segment named `data`, `node_modules` or `.git`, and any
`_backup*`/`_patch*` directories, so the JSON state and local secrets cannot be fetched
over `127.0.0.1`.

## Extension host

`js/host.js` is an optional layer: a `plugins.json` entry points at a local HTTP service
that is started on demand and embedded in an iframe. The public repo ships with an empty
plugin list; the host remains so the mechanism is inspectable. Extensions own their data
under `plugins/<id>/data/` and never touch `workbench.json`.

## Testing strategy

The tests target semantics, not DOM coverage:

- **Store tests** instantiate the real `store.js` in a Node VM with a fake `localStorage`.
  They exercise task transitions, routines, habits, statistics, migration and JSON
  import/export.
- **Server tests** spawn the real server on an ephemeral port and a temporary data dir.
  They assert exact state round-trips, atomic file persistence and the window lifecycle.

The design choice behind both suites is the same as the lesson in
[`../VIBE_CODING_NOTES.md`](../VIBE_CODING_NOTES.md): test the invariants that connect
components, not only the components themselves.
