# Vibe-Coding Notes

### What building this workbench taught me about the missing test oracle

I built this workbench over a few weeks, mostly by describing features to coding agents
and then living with the result. The code usually ran on the first try. That was the
problem.

Every serious defect I hit was a **relationship** between two things that each looked
correct in isolation: the page and the local server, the UI and the file on disk, the
clock and the time zone, the plan and the audit. The generated code had no model of those
relationships, and I had no way to ask "is the current state allowed?" while using it. I
had to click through the app and notice that something felt wrong.

This file is a field log of those failures. It is not a claim that AI cannot write code.
It is a claim that **writing code was never the bottleneck; knowing whether the running
system is in a correct state was.**

---

## 1. The defect log

Twelve failures I actually encountered. None was caught by a pre-existing automated test;
all were found by using the app or by a test written *after* the symptom appeared.

| # | What the agent produced | How it actually failed | How I found it | Failure class | What changed |
|---|---|---|---|---|---|
| 1 | A launcher that starts Node and immediately opens a browser app window | The page could load before the server was ready; blank screen / "cannot connect" | Double-clicking the launcher on a slow start | **Startup ordering** | Launcher polls `/api/health` up to 20 s, cleans stale processes, logs each step |
| 2 | Page lifecycle handlers (`window-open` on load, `window-closing` on `pagehide`) | On refresh, the old page's closing beacon could arrive *after* the new page's open beacon. The server exited 25 s later, under the open page; saves failed | Banner said "save failed" while the page was clearly open; server log showed `window closing` after reload | **Lifecycle race** | Page heartbeat every 10 s; server cancels a pending exit on any heartbeat; failed saves retry automatically |
| 3 | A desktop pet that polls `/api/pet/state` from a WinForms timer | The synchronous HTTP call ran on the UI thread. With the local server down, each poll blocked for 1.5–2 s; clicks felt frozen | Clicking the pet and waiting; custom lines also disappeared | **Blocking I/O on UI thread** | Poll reads `workbench.json` immediately, then fetches HTTP on a background thread; local file is the fallback |
| 4 | Bubble expiry: a timer clears `bubbleText` and stops | The variable was cleared, but no repaint was requested; the old bubble stayed on screen | Watching a bubble outlive its 10 s expiry | **Missing state invalidation** | Explicit render after expiry; regression screenshot |
| 5 | Timer bubble text shared between count-down and count-up modes | In count-up mode the bubble still said "remaining"; it described the wrong quantity | Running a count-up timer and reading the bubble | **Semantic mismatch** | Mode is parsed and the copy is mode-aware ("already …" vs "remaining …") |
| 6 | Date helpers using `new Date()` directly in several components | The app's configured time zone was Europe/Berlin, the machine was in Asia/Shanghai; "today" and the pet's greeting disagreed with the plan | A task scheduled for today appeared under the wrong day near midnight; greeting was wrong | **Environment assumption** | One `util.todayISO()` / `nowParts()` path, tests for a non-local time zone |
| 7 | Long-term stages with a single `title/start/end` shape | Planned and possible stages were rendered exactly like committed ones. The UI asserted certainty the data did not have | Looking at a plan and being unable to tell what was actually decided | **Missing domain state** | Explicit `certainty: confirmed / planned / possible`; grey dashed rendering; "N unconfirmed" count |
| 8 | Default configuration for the optional email/AI integration | An agent put a real personal email address into a default value, and the settings UI pre-filled it | Security review before publishing anything | **PII in generated defaults** | Defaults are blank; no personal identifiers in the public repo; configuration lives only in ignored local data |
| 9 | Mail summary cache with a "last summary" object | Yesterday's summary was still presented as today's; the app marked the day handled even when no new mail had arrived | Reopening the app and seeing a stale summary popup | **Cache / freshness** | Summary carries `generatedAt`; UI marks old summaries; no-new-mail does not acknowledge the day |
| 10 | Excel import that created tasks from rows | The import preserved titles and categories but silently created 45 undated tasks; it assumed rows could be scheduled later | Inspecting the resulting task list after import | **Data contract** | Import is explicit about missing dates; unscheduled tasks are visible in the backlog; backup before import |
| 11 | A page pet that initializes immediately on load | It flashed for a second before the app knew whether a desktop pet was already running | Opening the desktop build and looking at the corner | **Visibility race** | Suppress page pet before init; query `/api/pet/desktop` and post a heartbeat before showing |
| 12 | A desktop pet with a standard window | It disappeared after fullscreen apps, lock/unlock, Explorer restarts and display/DPI changes | Coming back to the desktop and finding the pet gone | **OS lifecycle integration** | Watchdog that re-shows/re-asserts topmost on timer and on `WM_TASKBARCREATED` / display / power / theme events |

A thirteenth, smaller one is worth mentioning because it is the same pattern: the launcher
used to kill every `server.mjs` process after a single failed health check. A slow disk
write was enough to make a healthy server look dead. It now retries the health check for a
few seconds before declaring the process stale.

---

## 2. What these twelve have in common

None is a syntax error. None is a missing null check. Each one is a statement about a
**state transition** that the generated code did not represent:

- process started ≠ service ready (#1)
- page opened ≠ old page's close event is irrelevant (#2)
- network available ≠ UI thread may block (#3)
- variable cleared ≠ screen updated (#4)
- timer running ≠ timer counts down (#5)
- system date ≠ configured date (#6)
- stage exists ≠ stage is committed (#7)
- configuration loaded ≠ configuration is safe (#8)
- summary exists ≠ summary is current (#9)
- rows imported ≠ rows scheduled (#10)
- desktop pet exists ≠ page pet should hide (#11)
- window exists ≠ window is visible (#12)

That list is the missing test oracle. An oracle is not "the code compiles" or "the button
exists"; it is a predicate over the observable state that tells you whether *this* state is
acceptable. For a local-first app the observable state is not just the DOM. It includes:

- the browser page,
- the JSON file on disk,
- the local server process,
- the wall clock and the configured time zone,
- the operating system's window manager.

The agent could generate each component. It could not generate the **cross-product
invariant** that connects them.

---

## 3. The invariants I would now check

These are the predicates I would want a harness to check continuously, in the order of how
much pain they caused me.

1. **Persistence round-trip.** Every UI mutation eventually appears in
   `data/workbench.json`; reloading the page restores exactly that state. No "saved" label
   before the write actually lands.
2. **Lifecycle coherence.** If a page is open, the persistence service is alive. If the
   page is gone, the service exits after the grace period. A refresh is a hand-off, not a
   close.
3. **Time coherence.** For every displayed date, task bucket and "today" count:
   the value must agree with the configured time zone at the boundary (23:59 → 00:00,
   DST transitions, travel between time zones).
4. **Derived-value consistency.** Totals, percentages, weekly budget and audit numbers
   must be derived from the same task set the list renders. No summary computed from a
   stale copy.
5. **Interaction feedback budget.** Every click produces a visible state change within
   ~100 ms. No synchronous network, disk or OS call on the UI thread.
6. **Degraded mode.** With the server down, the app still opens, still shows the last
   known state, and says clearly that saving is unavailable. It does not silently pretend
   to save.
7. **Representation fidelity.** The UI must not imply more certainty than the data
   contains: `planned` vs `confirmed`, estimate vs actual, count-up vs count-down,
   "today" vs "this week".
8. **Privacy defaults.** An empty configuration is empty. No real email address, API key,
   path or name appears in generated defaults or sample data.

A useful exercise: for each invariant, write one sentence beginning with **"when …"**.
When I refresh the page, the server must still be alive. When I close the page, the server
must exit. When I change the time zone, every "today" must move together. The generated
code was good at implementing *what*; it was blind to *when*.

---

## 4. What I would build next

The obvious next step is a small oracle harness for local-first web apps, with four layers:

1. **State probes** — read the store and the persisted file, assert the invariants above
   after every scripted interaction.
2. **Fault injection** — kill the server mid-edit, refresh during a save, deny write
   permission, freeze the clock, change the time zone, throttle the network. These are the
   conditions that produced nine of the twelve bugs.
3. **Visual assertions only where semantics cannot be read** — "a bubble is visible",
   "the uncertain stage is grey", "the page pet is not rendered". Use screenshots as an
   oracle of last resort, not as the primary one.
4. **A small benchmark** — 10–20 local web apps with seeded state and injected faults,
   scored on whether an agent's patch preserves the invariants. That would turn "vibe
   coding works for me" into a measurable question.

This is where the work connects to GUI testing. The hard part of testing a GUI is not
generating clicks. It is deciding whether the screen after the click is **acceptable**.
Automated tools are good at crashes because a crash is its own oracle. The failures above
were not crashes: the app was alive and rendering a plausible but wrong state. That is
exactly the oracle gap — and it is why I kept this workbench instead of throwing it away
after the first broken save.

---

## 5. Honest limitations

- This is a single case study. I did not run a controlled comparison between agents,
  prompts or verification strategies.
- The defects were found opportunistically, not from a pre-registered taxonomy. The
  categories above are a retrospective reading.
- The public build is smaller than the private one: the desktop companion and personal
  extensions are omitted (see `THIRD_PARTY_NOTICES.md`), so some OS-integration defects
  are described but not reproducible here.
- The tests in `tests/` are integration tests for this app, not a general benchmark. They
  demonstrate the invariants; they do not prove a general method.

What I am confident about is narrower and more useful: **the failures were real, they
were reproducible, and each one required a predicate that the code did not have.** That is
the research question I would like to work on.
