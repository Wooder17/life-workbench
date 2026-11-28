# Life Workbench

A local-first personal workbench for planning, executing and auditing long-term goals.
It is also a field note on a harder problem: **how do you know that AI-generated UI
software is actually correct?**

The UI is intentionally in Chinese (it was built for daily personal use). Code, tests and
documentation are in English. [中文说明](README.zh-CN.md).

![Life Workbench demo](docs/screenshots/demo.gif)

> **For reviewers in a hurry:** open [`VIBE_CODING_NOTES.md`](VIBE_CODING_NOTES.md).
> It documents 12 real failure modes I hit while building this with coding agents, and why
> they are fundamentally *oracle* problems rather than syntax problems.

## What it does

The workbench closes a personal planning loop:

**capture → schedule → execute → archive → review**

- **Today** — tasks grouped into morning / noon / evening, with per-task notes, energy,
  estimated minutes and actual minutes; a built-in focus timer (count-down and count-up).
- **Week** — 7-day workload, weekly time budget, routines, habit matrix, and a weekly
  **plan + audit** section (plan at the start, automatic numbers and reflection questions
  at the end).
- **Long term** — lines (life tracks) → stages with month-level Gantt bars. Stages can be
  marked `confirmed` / `planned` / `possible`; uncertain stages render grey so the
  difference between a commitment and a maybe is visible.
- **Tasks** — a board grouped by line and category, plus search/filter and unscheduled work.
- **Month / Stats** — calendar overview, completion rate, focus minutes, energy, and
  time distribution.
- **Settings** — themes, time zone, JSON import/export, routines, habits, lines and
  categories.

Nothing is sent to a server. The optional local Node server exists only so the app can
persist to `data/workbench.json` instead of browser `localStorage`.

## Quick start

Requires **Node.js 18+**. No build step and no npm dependencies.

```bash
git clone https://github.com/<your-username>/life-workbench.git
cd life-workbench
npm start
# open http://127.0.0.1:47821
```

Or run the zero-server web demo:

```bash
# simply open index.html in a browser
```

In web mode, data lives in that browser's `localStorage`; in server mode it lives in
`data/workbench.json`. The two stores are deliberately separate.

```bash
npm test
```

## How it works

```
index.html
  └─ js/store.js          one in-memory state object; all mutations go through here
       ├─ localStorage    web mode
       └─ POST /api/state server mode (atomic write + .bak)
  └─ js/views/*.js        seven views, rendered from the store
  └─ server.mjs           ~650-line local server: static files, state, lifecycle
```

Some deliberate choices:

- **No framework.** Plain `<script>` tags, a tiny `h()` DOM helper, CSS variables for
  theming. The whole client is readable in an afternoon.
- **One write path.** Views never mutate state directly; they call store actions. This
  keeps validation, persistence and derived statistics in one place.
- **The server is disposable.** It only runs while a window is open, writes atomically,
  keeps a backup, and exits after 25 s when the page is gone. A page heartbeat prevents
  a late `window-closing` event (e.g. from a refresh) from killing the server underneath
  the new page.
- **Failure is visible.** If persistence fails, the UI says so and retries; when the
  server comes back, the pending state is flushed automatically.

See [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) for the data model and lifecycle.

## Screenshots

| Today | Weekly audit |
|---|---|
| ![Today](docs/screenshots/01-today.png) | ![Weekly audit](docs/screenshots/02-week-audit.png) |

| Long-term lines and stages | Statistics |
|---|---|
| ![Long term](docs/screenshots/03-long-term.png) | ![Stats](docs/screenshots/05-stats.png) |

A demo state is included at [`examples/demo-state.json`](examples/demo-state.json);
it can be imported from **Settings → Data → Import**.

## Testing and verification

The public test suite is deliberately small but targets the failure modes that actually
hurt:

- `tests/store.test.mjs` — data layer: task operations, routines, habits, statistics,
  migration, export/import.
- `tests/server.test.mjs` — local server: exact state round-trip, atomic file write,
  page-refresh lifecycle race, exit after the page is gone.

```bash
npm test
```

The interesting part is not the coverage percentage; it is the choice of **invariants**
worth checking. `VIBE_CODING_NOTES.md` explains the full list.

## Scope and limitations

- Personal, single-user, local-only. No accounts, sync, mobile app or encryption.
- The UI is Chinese; there is no i18n layer.
- Optional integrations (`Settings → Email & AI`) are Windows/Outlook-specific and
  disabled until configured. They are not required for any core feature.
- This public build **omits the desktop companion** (and its third-party art/audio) for
  licensing reasons, and ships with an empty extension list. The extension host itself is
  included. See [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).
- This is a personal artifact and a field report, not a research result. I do not claim
  that the observations generalize; I claim that they were real, reproducible and useful.

## Repository layout

```
├─ index.html
├─ server.mjs               optional local persistence server
├─ js/
│  ├─ store.js              single source of truth
│  ├─ data.js / util.js     seed data, date and duration helpers
│  ├─ ui.js                 modal / bubble / row primitives
│  ├─ host.js               optional extension host
│  └─ views/                today, week, month, long, tasks, stats, settings
├─ css/app.css
├─ tests/                   data-layer and server lifecycle tests
├─ docs/
│  ├─ ARCHITECTURE.md
│  └─ screenshots/
├─ examples/demo-state.json
├─ VIBE_CODING_NOTES.md     ← the AI-assisted development / oracle field notes
└─ THIRD_PARTY_NOTICES.md
```

## License

MIT for the code in this repository. See [`LICENSE`](LICENSE) and
[`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).
