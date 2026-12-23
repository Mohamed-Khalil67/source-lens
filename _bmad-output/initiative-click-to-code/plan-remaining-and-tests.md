# Source Lens: what is left, and what must be tested

Planned 2026-12-23 at version 0.9.1, from the PRD and epics in this folder, the
code, `HANDOFF.md`, `test-plan.md` and the checks listed under "Evidence".
Nothing was changed in `src/` and nothing was committed.

**Method.** BMAD, in this repo's own style: the Product Owner's slicing (epics
to stories, `tickets.toml`), the edge-case lens of `bmad-review` (the one
`test-plan.md` already uses), and risk scored probability × impact, 1 to 3 each,
as in TEA's test design (a score of 6 or more is high). The TEA module itself is
not installed here (`_bmad/config.toml` has no `modules.tea`), so its workflow
was not run. No hours and no NFR thresholds are given: none are set in the PRD.

North star, unchanged: select an element, land on that code in the user's IDE.
Everything below is ranked by how much it serves that.

## Evidence (verified 2026-12-23, on the owner's PC)

| Fact | How it was checked |
|---|---|
| Typecheck is clean and 43 of 43 unit tests pass | `npm run typecheck`, `npm test` |
| The committed `dist/` has the same content as a fresh local build | `git diff --ignore-cr-at-eol -- dist` is empty; only line endings differ |
| `dist/manifest.json` is version 0.9.1 and the eight files it names exist | script over the manifest |
| WebStorm 2026.2.2 listens on `127.0.0.1:63342` and answers the extension's own request shape with `200` | `netstat -ano`, `curl.exe -i "http://127.0.0.1:63342/api/file?file=package.json&line=1"` |
| Browser tests: **34 of 34 pass** on this PC with WebStorm open, after the port fix (S5.6). Before it, none could run: the harness opened its stand-in editor on the fixed port 63342, which WebStorm holds. They need `CHROMIUM_PATH` set to Chromium build 1248 here, because Playwright's current build will not start (S5.7). This also shows Source Lens loads and its service worker runs in Chromium on Windows. It is not Chrome | `npm run test:e2e` |
| CI on `main`: Windows and Ubuntu pass; **macOS is cancelled after 15 minutes on the last three pushes**, so those runs show red. The last run with all three green is 0.8.0 | `gh run list`, `gh run view` |
| Source Lens and the older Angular Lens (`projects/frontend-extension`) both guard their page hook with `window.__feLensHooked` | `hook.main.ts:43` in both |
| The CSS source-map jump (E03) is not in `src/` | grep for style-sheet and rule handling found only the picker's own styles |
| Uncommitted: `package.json` (`allowScripts` for esbuild). `dist/` shows changes only because of line endings | `git status`, `git diff` |

## Blockers, first (P0)

These stop the owner from using the tool at all, so they come before any epic.

### B1. "It doesn't load the extension" (open since the last session)

Chrome's exact message was never captured. The files are fine, so the cause is
on the loading side. In order of cost:

| # | Hypothesis | Check | Fix if true |
|---|---|---|---|
| a | Wrong folder picked | The folder is `C:\Workspace\source-lens\dist`, the one that holds `manifest.json`; not the repo root, not `static/` | Say it in the README and in the error text |
| b | Angular Lens is still enabled in the same Chrome | `chrome://extensions`: both listed. Both set `window.__feLensHooked` in the page world, so whichever injects first wins and the other does nothing, silently | Disable or remove Angular Lens. Then story S0.2 |
| c | Chrome older than 125 | `chrome://version` | Chrome refuses with a version message; update Chrome |
| d | The Chrome that was driven is not on this PC | The last session's two connected browsers served another machine's app on `localhost:4200` | Load it by hand in this PC's Chrome |

**Evidence, 2026-12-23 (read from this PC's Chrome profiles, nothing else touched):**
Chrome is 159. In profile 1, Source Lens (`C:\Workspace\source-lens\dist`) is loaded unpacked, enabled, with its localhost permissions granted, and was reloaded today: a, c and d are refuted here. Angular Lens is not installed in any profile (b as written is refuted). A different extension is: **Angular Source Jump 2.1.0** (`C:\Workspace\chrome-extensions\angular-source-jump`), enabled in the same profile, content scripts on the same localhost pages in the page world, and it stops Alt+click in the capture phase. Measured with `check:live --also-load`: with both loaded, in either order, Source Lens receives no Alt+click (0 of 2 picks reached the editor; alone: 5 of 5). Pick then a plain click still works. Result: the extension is loaded, but one extension hides Alt+click from the other. 0.10.0 shows a note in the panel when it sees `__ngSourceJump`.
Still open: the owner turns one of the two off and confirms; any other extension that takes Alt+click is not known to us.

**Needed from the owner, once:** the exact text Chrome shows (an error on the
card, or nothing happening), the Chrome version, and whether "Angular Lens" is
in the list.

### B2. WebStorm on Windows has never been confirmed

HANDOFF's open problem: the panel says "Nothing answered on port 63342".
Today the IDE side answers (see Evidence), so the fault is not "WebStorm is not
listening". Ladder, stop at the first step that fails:

1. `curl.exe` as above: done, `200`.
2. Panel: Settings, editor WebStorm, project folder set, **Test editor link**.
3. Alt+click an element of `tests/e2e/fixture` with that project open in WebStorm.
4. The right file and line are on screen in WebStorm, seen by a person: the
   server also answers `200` for a file it cannot find (`ide.ts`), so a reply
   proves nothing about the jump.

### B3. CI cannot show a full green

macOS is cancelled on every run now. Decide one: a longer timeout and a retry,
or macOS as a separate, non-blocking job. Until then "CI is green" means
Windows and Ubuntu only.

## What is left, epic by epic

| Epic | State | Left |
|---|---|---|
| E01 Jump to the IDE | Built (Alt+click, picker, service worker `open.ts`) | OKR-2 is not measured: no timer in the tests. Hover label with `file:line` not confirmed by a test |
| E02 Zero-setup paths | **Mostly open** | The project root is typed by hand; nothing detects it. The link test is for JetBrains only. The path guard is a case-sensitive prefix check. OKR-3 never measured |
| E03 Every target | **Mostly open** | Class and template open. No style rule through CSS source maps. The event handler went away with the Clicks tab (0.8.0). Parent component: only by walking the tree |
| E04 Errors and requests to the line | Looks covered | Console rows and the Network code view open their lines (existing browser tests). Confirm with one explicit test for a thrown error and one for a failed `HttpClient` call, then close it |
| E05 Quality rails | Partly | One fixture (Angular 22.2.6 only). No OKR-1 rate report. No OKR-2 timer, no OKR-4 trace. `dist/` is still committed (OQ-4 open). No release zip. The line-accuracy scripts that found the 0.9.1 bugs are not in the repo |
| E06 Framework adapters | Not started | Deferred by decision (2026-12-17) |
| All epics | `refined: false`, no stories in `tickets.toml` | Slicing is itself work (below) |
| PRD | Out of date | It still describes Console, Requests and a "Problems" tab as they were in 0.6; 0.9.1 has Network, Console, Inspect |

## Stories (proposed; for the owner to confirm)

Ordered by risk. Each carries its test level.

**E00, blockers**

- **S0.1 Find why it does not load.** Done when the owner's Chrome shows Source Lens running on a dev app, and the cause is written in HANDOFF. Test: manual on the owner's Chrome.
- **S0.2 One page-hook guard per product.** Rename the guard so two lenses on one page do not silence each other, or detect the other and say so in the panel. Done when both loaded together still give Source Lens a working hook. Test: Unit for the name, Browser with a second stand-in script that sets the old name.
- **S0.3 WebStorm confirmed on Windows.** B2 ladder passes and the result is recorded in `test-plan.md`. If it fails, the panel says which step, not "Nothing answered".
- **S0.4 macOS in CI decided.** B3.

**E05, measure before building more** (it makes every later epic provable)

- **S5.1 Line-accuracy harness in the repo.** The `data-truth` method from HANDOFF, as `npm run measure:accuracy`, printing the OKR-1 rate per fixture and failing under Passable (80 %). A "could not resolve" counts as a miss.
- **S5.2 More fixtures.** An Angular 17 app on webpack and one on the application builder, next to the current one (OQ-3 asks for 17+).
- **S5.3 OKR-2 timer.** p95 from Alt+click to the stand-in IDE receiving the request, over 20 elements.
- **S5.4 OKR-4 trace.** Main-thread time the hook adds at load, on a fixture.
- **S5.5 `dist/` policy (OQ-4).** Keep committed, or release zip from a tag. Owner decides.
- **S5.6 Browser tests that run beside a real IDE.** **Done 2026-12-23.** The harness takes a free port for its stand-in editor and passes it as `idePort` (the extension tries the saved port first, so no source change is needed). `CHROMIUM_PATH` picks another Chromium build. Result on the owner's PC with WebStorm 2026.2.2 open: **34 of 34 pass, 0 skipped, 80 s**, on Playwright's Chromium build 1248. Not committed.
- **S5.7 Playwright's current Chromium will not start on this PC.** Builds 1243 (the one Playwright 1.63 installs) and 1255 fail with `spawn UNKNOWN` / "Permission denied"; build 1248 runs. Smart App Control is off, Defender has no detection and no attack-surface rules are set, and the files' permissions are normal, so the cause is unknown (third-party security software is the next thing to look at). Until found, run `CHROMIUM_PATH=<build 1248 chrome.exe> npm run test:e2e`. Done when plain `npm run test:e2e` runs here.

**E02, zero setup**

- **S2.1 Detect the project root** from source-map paths and `debugInfo.filePath`; the owner confirms it once. Test: Unit on path shapes; Browser: fresh settings, first Alt+click lands.
- **S2.2 Link test for every editor**, saying which step failed (no answer, answered but refused, file outside the project, editor has no handler).
- **S2.3 Path mapping** for `webpack://`, `/@fs/`, relative paths and Windows drive letters. Guard comparison that ignores drive-letter case and refuses a symlink or junction that leaves the folder (INV-2). Test: Unit.
- **S2.4 Onboarding run (OKR-3).** Three developers, install to first correct jump, timed.

**E03, more targets** (after E02)

- **S3.1 Style rule opens its SCSS/CSS line** through CSS source maps.
- **S3.2 Event handler opens its line** (the target the Clicks tab carried).
- **S3.3 Parent component** in one action from the picked element.

**E04, close**

- **S4.1 Two explicit tests**, a thrown error and a failed `HttpClient` call, each ending at the right file and line.

**Housekeeping**

- **S9.1 Bring the PRD to 0.9.1**, mark each epic `refined`, add the stories above to `tickets.toml`.
- **S9.2 Decide the uncommitted `package.json` change** (`allowScripts`) with the first story that commits.

## Risks

| ID | Risk | P | I | Score | Mitigation |
|---|---|---|---|---|---|
| R-1 | The owner cannot load the extension | 3 | 3 | 9 | B1, S0.1 |
| R-2 | WebStorm on Windows never opens the right line | 3 | 3 | 9 | B2, S0.3 |
| R-3 | Two lenses on one page silence each other | 2 | 3 | 6 | S0.2 |
| R-4 | A wrong line is shown without saying "approximate" | 2 | 3 | 6 | S5.1 on 3 fixtures; INV-3 |
| R-5 | The root check lets a path out of the project, or refuses a valid one, on Windows (case, symlink) | 2 | 3 | 6 | S2.3 |
| R-6 | An Angular major changes `debugInfo` or `ng` | 2 | 3 | 6 | S5.2 on the newest and oldest supported |
| R-7 | CI shows red or hides macOS failures | 3 | 2 | 6 | S0.4 |
| R-8 | Setup takes too long for a new developer | 2 | 2 | 4 | S2.1, S2.4 |
| R-9 | Alt+click slows the page or the jump | 1 | 2 | 2 | S5.3, S5.4 |
| R-10 | The browser tests cannot run on a machine with a real IDE open, so they are skipped in practice | 3 | 2 | 6 | S5.6 |

## Test cases still to run

Same table style as `test-plan.md`. **Status** is new: *Run* means it ran and
passed on a named date; *Not yet run* means no result exists.

| Case | Expected | Covered by | Status |
|---|---|---|---|
| Load `dist/` in the owner's Chrome, Angular Lens off | Card shows Source Lens 0.9.1, header says the version | Manual | Not yet run |
| Load with Angular Lens on | Source Lens still works, or the panel says another lens is active | Browser (stand-in script) | Not yet run |
| Test editor link, WebStorm 2026.2, Windows | Reports which step answered | Manual | Not yet run |
| Alt+click on the fixture, WebStorm | The file and line are on screen in the IDE | Manual | Not yet run |
| Alt+click, VS Code on Windows and macOS | Same | Manual | Not yet run |
| Side panel in real Chrome on Windows and macOS | All tabs reachable, nothing cut off | Manual | Not yet run |
| Root `c:/work/app`, a map path `C:/work/app/src/a.ts` | Opens (same folder, other letter case) | Unit | Not yet run |
| A symlink or junction inside the project that points out | Refused | Unit | Not yet run |
| `webpack://app/./src/a.ts`, `/@fs/C:/work/app/src/a.ts`, relative | The same file on disk | Unit | Not yet run |
| First Alt+click with empty settings | Root detected, one confirmation, the line opens | Browser | Not yet run |
| Link test for VS Code, Cursor, Zed | Says what failed | Unit, Browser | Not yet run |
| 20 listed fixture elements, each fixture | At least 95 % right; the rest "approximate" | Browser (S5.1) | Not yet run |
| Alt+click to the stand-in IDE, 20 times | p95 under 1.5 s (Passable), 500 ms (Good) | Browser (S5.3) | Not yet run |
| Page load with and without the hook | Added main-thread time under 30 ms | Trace (S5.4) | Not yet run |
| Angular 17 app on webpack | Detected, lines right | Browser (S5.2) | Not yet run |
| A style rule in an SCSS file | Opens that rule's line | Browser (S3.1) | Not built |
| A `(click)` handler | Opens the handler's line | Browser (S3.2) | Not built |
| A thrown error | Opens the line that threw | Browser (S4.1) | Partly covered |
| A failed `HttpClient` call | Opens the line that sent it | Browser (S4.1) | Partly covered |
| Three developers, install to first jump | Under 2 minutes | Manual | Not yet run |

Known limits stay as in `test-plan.md` (WebSocket, EventSource, `sendBeacon`,
messages the browser writes itself).

## Order

1. **B1, B2, B3** with S0.2: the owner can use it, and CI says something true.
2. **S5.6** (browser tests run here), then **S5.1 to S5.4**: numbers for OKR-1, 2 and 4 before more features.
3. **E02** (S2.1 to S2.4): this is what the first release was defined as.
4. **S4.1, S9.1**: close E04, bring the documents up to date.
5. **E03**, then the Web Store question (OQ-5). E06 stays deferred.

## Decisions for the owner

- Chrome's message when loading fails (B1).
- OQ-4: keep `dist/` committed, or ship a release zip from a tag.
- B3: wait longer for macOS, or make it non-blocking.
- OQ-3: oldest Angular version to support (the PRD proposes 17).
