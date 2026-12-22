---
title: "Click to code: from any element in the browser to its source line in the IDE"
template: prd
version: 1.5.0
status: draft
created: "2026-12-17"
updated: "2026-12-17"
---

# Click to code: from any element in the browser to its source line in the IDE

> Draft written headless by the BMad PM flow from the current code (v0.6.0, `README.md`, `src/`).
> Everything tagged **(proposal)** is a suggestion for you to confirm or change. Open questions are in the last section.

## Table of Contents

- [Problem and users](#problem-and-users)
- [OKRs](#okrs)
- [Scope and non-goals](#scope-and-non-goals)
- [Invariants](#invariants)
- [Shared nouns and seams](#shared-nouns-and-seams)
- [Journeys](#journeys)
- [Capabilities Matrix](#capabilities-matrix)
- [Epic map](#epic-map)
- [Deferred decisions and risks](#deferred-decisions-and-risks)

## Problem and users

> **North star (decided 2026-12-17):** select something on the UI → land on that code, in the project you are working on, in your IDE. Every epic and screen is ranked by how much it serves this one action. Console, Network, Requests and Problems are secondary.


Readers: you, and the coding agents that will build the epics. Inputs: the existing extension "Angular Lens" v0.6.0 (`README.md`, `src/`), and the architecture review in [`../arch-spine-click-to-code/arch-spine-click-to-code.md`](../arch-spine-click-to-code/arch-spine-click-to-code.md).

**Problem.** A front-end developer sees something on the page (a wrong label, a broken layout, an error, a failed call) and must find the code that made it. Today they search the repo for a text string or a CSS class, guess the component, then search inside it. On a large Angular app this takes minutes for each element, and new team members take longest because they do not know the folder layout.

**What this is.** A Chrome extension that maps any element on a running dev app to its source: the template line that created it, its component class, the style rules that apply, and the code that logged an error or sent a request. One Alt+click opens that line in the developer's IDE (VS Code, Cursor, WebStorm). The existing Console, Network and Requests tools stay, and every source location they show uses the same open-in-IDE path.

**Why now.** The extension already resolves the component file for Angular (v0.6.0, through `ɵcmp.debugInfo`). But the template line is a guess: it swaps `.ts` for `.html` and scores lines by matching text, so repeated rows (`@for`) and shared markup jump to the wrong line. Setup is manual (project folder, IDE port) and there is no automated test, so the jump is not reliable enough to depend on daily.

**Users.** Primary: Angular developers running `ng serve` on localhost (you and your team). Secondary, later: React and Vue developers on Vite or webpack dev servers. Non-users: people who debug production sites without source maps; QA testers without the code on disk.

## OKRs

Objective 1: **A developer gets from an element to the right line in the IDE in one action.**

| ID | Measure | Today | Passable | Good | Excellent | How measured | Epics |
|---|---|---|---|---|---|---|---|
| OKR-1 **Correct jump** | Picks that open the correct file and line, over a fixture set of Angular apps (v17 to latest, application builder and webpack) | Not measured | 80 % | 95 % | 99 % | Automated e2e suite on every PR, report per fixture | E01, E02, E03 |
| OKR-2 **Jump speed** | p95 time from Alt+click to IDE window focused on the line | Not measured | < 1.5 s | < 500 ms | < 200 ms | e2e timer to the IDE bridge stub, and manual check per release | E01 |
| OKR-3 **Setup time** | Time for a new developer from install to first correct jump | Manual project folder + IDE settings | < 5 min | < 2 min | 0 setup (auto-detected) | Onboarding test with 3 developers per minor release | E02 |

Objective 2: **The tool stays safe and invisible to the app under test.**

| ID | Measure | Today | Passable | Good | Excellent | How measured | Epics |
|---|---|---|---|---|---|---|---|
| OKR-4 **Page overhead** | Main-thread time the extension adds at page load | Not measured | < 30 ms | < 10 ms | < 5 ms | Performance trace on the fixture apps, per release | E05 |

All bands are **(proposal)**. Counter-metric: OKR-1 must not be raised by hiding results. The rate counts a "could not resolve" answer as a miss, so the tool cannot score well by declining hard cases.

## Scope and non-goals

**In now**

- Alt+click (and the picker) on an element opens its template line in the IDE, without having to open the side panel first.
- Jump targets: template line, component class, style rule (CSS/SCSS line), parent component, error line, request line.
- Automatic project-folder detection and a setup check that says what is wrong.
- VS Code, Cursor, WebStorm and other JetBrains IDEs.
- The existing Network tab (kept, made to use the same jump service). Console became Errors and Requests was removed in December 2026: F12 covers the rest.
- Automated tests and CI for the extension.

**Later** (with what brings it in)

- React and Vue adapters: when the Angular jump reaches OKR-1 Good.
- Optional build plugin that writes exact source positions into the DOM: when runtime resolution misses OKR-1 Passable on a fixture.
- Chrome Web Store release: when E05 is done.
- Firefox / Edge builds: on request.

**Never**

- No editing code from the browser. The tool opens files; the IDE edits them.
- No cloud service, account or telemetry sent off the machine.
- No production-site debugging without source maps.

**What stays, what changes** (existing product)

| Stays | Changes | Added | Must not change |
|---|---|---|---|
| Console, Network, Requests, Inspect tabs; localhost-only default | Open-in-editor becomes one shared service; settings auto-filled | Direct jump without panel; adapter boundary; tests; CI | Plain clicks reach the page; page data is treated as untrusted |

**First release (decided 2026-12-17, from the north star).** E01 + E02 + the unit and e2e tests of E05: select an element, land on the right line in your own project, with no setup. E03 extends the same action to more targets and comes next. E04 (errors, requests) and E06 (React, Vue) wait; they do not serve select → code on an Angular app.

## Invariants

- **INV-1 — Local only:** The extension shall send page data, source and paths only to the inspected origins and the IDE on `127.0.0.1`.
- **INV-2 — Inside the project:** The extension shall open only files inside the configured or detected project folder.
- **INV-3 — No wrong jump:** IF the extension cannot resolve a source line, THEN it shall show the reason and offer the nearest known location, and not open a guessed line.
- **INV-4 — Page untouched:** The extension shall pass a click without the Alt key to the page unchanged.
- **INV-5 — Untrusted page data:** The extension shall validate every message from the page world with the guards in `src/shared/messages.ts` before use.
- **INV-6 — Dev builds:** IF the page has no Angular debug information, THEN the extension shall say that a development build is needed.

## Shared nouns and seams

| Noun | What it is | States | Record held by |
|---|---|---|---|
| **Element** | A DOM node the user picks | hovered, picked | Page |
| **Component** | The framework component that owns or hosts the element | resolved, unknown | Framework adapter |
| **Source location** | `{ file, line, column, kind }`; kind is template, class, style, log, request | resolved, approximate, unresolved | Resolver |
| **Project root** | The folder on disk that holds the app source | unset, detected, confirmed | `chrome.storage` settings |
| **Editor target** | Which IDE and how to reach it (URL scheme or local HTTP port) | untested, reachable, unreachable | Settings |
| **Source map** | Map from a served bundle to original files | not loaded, loaded, missing | Dev server, cached in the panel |
| **Framework adapter** | Code that knows one framework's debug API | Angular now, React/Vue later | Extension |

**Seams**

```mermaid
flowchart LR
  Page["Dev app page<br/>(Angular debug API)"] -- "element, component, debugInfo" --> Ext["Extension<br/>(content scripts + panel)"]
  DevServer["Dev server<br/>(ng serve / Vite)"] -- "bundles + source maps" --> Ext
  Ext -- "vscode:// cursor:// URL" --> OS["OS URL handler"] --> IDE1["VS Code / Cursor"]
  Ext -- "HTTP 127.0.0.1:63342" --> IDE2["WebStorm / JetBrains"]
  Plugin["Optional build plugin (later)"] -. "data-source attributes" .-> Page
```

Other sides: Angular team owns the `ng` global debug API and `ɵcmp.debugInfo` (private, can change); IDE vendors own the URL schemes and the JetBrains built-in server.

## Journeys

- **UJ-1 — Jump from the page (Amira, front-end developer).** Amira sees a wrong label at `localhost:4200`. She holds Alt and clicks it. The IDE comes to the front at the template line of that label. Steps: pick (E01) → resolve element to template line (E01) → map to disk path (E02) → open in IDE (E01).
- **UJ-2 — Walk to the right code (Amira).** The label comes from an input of the parent. In the panel she walks up the hierarchy, opens the parent component class, then the SCSS rule that sets its color. Steps: hierarchy (exists) → class and style targets (E03) → open (E01).
- **UJ-3 — From a symptom to the line (Karim, developer).** An error shows in Console and a call fails in Network. Karim clicks the location in each row and the IDE opens the line that logged the error and the line that sent the request. Steps: capture (exists) → resolve (E04) → open (E01).
- **UJ-4 — First run (Lina, new to the team).** Lina loads the extension, opens the app and Alt+clicks. The extension detects the project folder from the source maps, asks her to confirm it and which IDE she uses, runs a test jump, and opens the line. Steps: detect (E02) → test (E02) → open (E01).

## Capabilities Matrix

| ID | Capability | Owning Epics | OKRs Moved |
|---|---|---|---|
| CAP-1 | **Element to source:** resolve a picked element to template line, component class and host | E01, E03, E06 | OKR-1 |
| CAP-2 | **Path mapping:** turn a source-map path (`webpack://`, `/@fs/`, relative) into a path on disk, on Windows, macOS and Linux | E02 | OKR-1, OKR-3 |
| CAP-3 | **Open in IDE:** one service that opens a location in VS Code, Cursor or JetBrains and reports if it worked | E01, E02 | OKR-2 |
| CAP-4 | **Direct jump:** Alt+click and shortcut open the IDE without the panel | E01 | OKR-2 |
| CAP-5 | **Setup check:** detect project root and IDE, test the link, explain failures | E02 | OKR-3 |
| CAP-6 | **Rich targets:** styles, parent components, inputs, event handlers | E03 | OKR-1 |
| CAP-7 | **Symptom to source:** console errors and network calls to their line | E04 | OKR-1 |
| CAP-8 | **Quality rails:** fixture apps, e2e tests, CI, release build | E05 | OKR-1, OKR-4 |
| CAP-9 | **Framework adapters:** adapter boundary, then React and Vue | E06 | OKR-1 |

## Epic map

### E01: Jump to the IDE from the page
CAP-1, CAP-3, CAP-4. Alt+click or the picker shortcut opens the element's template line in the IDE, with or without the panel open. The open-in-IDE logic moves out of the panel into one service the service worker owns. Check: on a fixture app, Alt+click on 20 listed elements opens the right line. Moves OKR-1, OKR-2. Needs nothing.
Saved for this epic:
- Hover overlay shows `file:line` before the click.
- Today `openInEditor` lives in `src/panel/core/editor.ts` and needs the panel open.

### E02: Zero-setup path mapping
CAP-2, CAP-3, CAP-5. Detects the project root from source maps and Angular `debugInfo.filePath`, maps every path shape to disk, and has a "Test jump" that says what failed. Check: a new user on Windows and macOS gets a correct first jump in under 2 minutes. Moves OKR-1, OKR-3. Needs the service from E01.

### E03: Every target of an element
CAP-1, CAP-6. Opens the component class, the SCSS/CSS rule (through CSS source maps), the parent component and the handler of an event listener. Check: on the fixture, each target kind opens the right line. Moves OKR-1. Needs E01, E02.

### E04: From errors and requests to the line
CAP-7. Console and Network rows open the logging and calling line through the E01 service (they already compute the line). Check: a thrown error and a failed `HttpClient` call in the fixture open the right lines. Moves OKR-1. Needs E01, E02.

### E05: Quality rails
CAP-8. Fixture Angular apps (oldest and newest supported version, application builder and webpack), unit tests for resolvers and path mapping, Playwright e2e that loads the unpacked extension, CI on GitHub Actions, release zip instead of committed `dist/`. Check: CI runs on every PR and reports the OKR-1 rate. Moves OKR-1, OKR-4. Needs nothing; start the unit-test part together with E01.

### E06: Framework adapters
CAP-1, CAP-9. Moves all Angular-specific code behind one adapter interface, then adds React (fiber `_debugSource` / `_debugOwner`, or a build plugin) and Vue (`__file` on components). Check: the same e2e suite passes on a React and a Vue fixture. Moves OKR-1. Needs E05.

**First epic: E01** — it is the north star itself. Alt+click opens the IDE directly (UX-OQ-1 decided), with no panel step. Least certain: **E06**, because React 19 removed `_debugSource`, so React may need a build plugin (see OQ-2).

## Deferred decisions and risks

| ID | Question | Owner | Needed by |
|---|---|---|---|
| OQ-1 | Decided 2026-12-17: product and repo are named **Source Lens** (`source-lens`) | You | Done |
| OQ-2 | Runtime-only resolution, or also an optional build plugin (Angular builder / Vite plugin) that writes `data-src="file:line:col"` | Architect, in E06 (Angular part in E01 if OKR-1 misses Passable) | E01 review |
| OQ-3 | Which Angular versions to support (proposal: 17+, because `debugInfo` arrived late in v17) | You | E05 start |
| OQ-4 | Keep committing `dist/` or ship release zips only | You | E05 |
| OQ-5 | Chrome Web Store listing, or developer-mode install only | You | After E05 |
| OQ-6 | Resolved: the Requests tab is removed. Type generation moved to Network | You | E06 |

**Risks**

- Angular's `ng` debug API and `ɵcmp.debugInfo` are private and can change in any major version → E05 fixtures cover the newest Angular and run on every PR.
- Today's template line is a text-matching guess (`src/panel/core/code.ts:99-128`) → E01 measures it on the fixtures; if it misses OKR-1 Passable, OQ-2 (build plugin) moves into E01.
- File paths come from page-controlled data and absolute paths bypass the project root (`src/panel/core/editor.ts:8`) → INV-2 is enforced in E02.
- The `vscode://` hand-off navigates through `chrome.tabs.update` and can show an OS prompt → E01 moves it to a dedicated path and tests it.
- One developer and six epics → first release limited to E01, E02 and the unit tests of E05.
