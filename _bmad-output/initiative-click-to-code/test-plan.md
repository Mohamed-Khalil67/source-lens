# Source Lens test plan

Made with BMAD's edge-case method (`bmad-review`, edge-case lens): walk each
branch and boundary the panel's output depends on, and keep only the paths that
have a visible result. **Unit** = `npm test`, **Browser** = `npm run test:e2e`
(a real Chromium with the extension, on `tests/e2e/fixture`). GitHub runs both
on Linux, Windows and macOS.

## Clicks

| Case | Expected | Covered by |
|---|---|---|
| Button with a handler, redirect follows | Template line, request, console, page change | Browser |
| Enter in a form | The form's submit line | Browser |
| Click that does nothing, label and its field | Says nothing followed; one card | Browser |
| Double click; name longer than 40 characters with emoji | Two cards; no half emoji | Browser |
| Editable text | Never recorded | Browser |
| Server error after a click | Marked on the card and in Network | Browser |
| More than 300 console messages a second | Says how many were skipped | Browser |
| Copy report | Values in URLs hidden, place of click named | Unit, Browser |
| Click that removes its own element | Card still names the line | Browser |
| Element outside any Angular component | "No source found" | Browser |

## Alt+click and Pick

| Case | Expected | Covered by |
|---|---|---|
| Alt+click | Opens the template line; app does not react | Browser |
| Disabled button | Opens its line | Browser |
| Two template lines fit equally | Labelled approximate | Unit |
| Loop rows, links differing only in address, multi-line tags | The right line | Unit |

## Network

| Case | Expected | Covered by |
|---|---|---|
| Service builds the call, component subscribes | Button to service, step by step | Browser |
| `httpResource`, concatenated URL, other host | Matched by method and URL only | Unit, Browser |
| Failed call, HTML answer, markup from the server | What to check; markup stays text | Browser |
| Types: array root, empty list, plurals, built-in names, ids in the URL | Valid, readable TypeScript | Unit |
| URL containing `${` or a backtick | Escaped in the generated service | Unit |
| Answer cut at the size limit | Says why there are no types | Browser |
| Non-Latin path and query | Readable letters; hidden characters stay escaped | Unit, Browser |
| `blob:` and `data:` URLs | Not listed as API calls | Browser |
| More than 600 calls | Oldest rows dropped | Browser |
| WebSocket, EventSource, `sendBeacon` | Not captured: use F12 | Known limit |

## Console

| Case | Expected | Covered by |
|---|---|---|
| log, info, debug, warn, error, table, assert, uncaught | One list, in time order; repeats share a row | Browser |
| Uncaught error | Explained, with the failing line | Browser |
| `%s` and `%c` messages, objects, circular objects | Read as in F12 | Browser |
| `console.error()` with no argument | Skipped | Browser |
| Angular codes `NG0100`, `NG01101` | Link to that page | Browser |
| Very long message | Folded to four lines, cut at 2000 characters | Browser |
| More than 500 messages | Oldest rows dropped | Browser |
| Warning logged through a dev-server wrapper | Points at the app's line | Browser |
| Code typed at the prompt: value, `await`, error, ↑, Clear | `›` then `‹` rows | Browser |
| Messages the browser writes itself (CORS, deprecations) | Not captured: use F12 | Known limit |

## Inspect

| Case | Expected | Covered by |
|---|---|---|
| Component, template line, layout warnings | Shown | Browser |
| Picked element removed | Panel keeps working | Browser |
| Server-rendered, hydrated, zoned app | SSR badge, no zoneless badge, transfer cache listed, right lines | Manual, checked once on a copy of the fixture |

## The panel and the editor

| Case | Expected | Covered by |
|---|---|---|
| 320, 360, 430 px, narrow and wide fonts | Nothing cut off or scrolling sideways | Browser |
| Keyboard only | All four tabs reachable | Browser |
| Page reload | Panel empties and reconnects | Browser |
| Paths outside the project folder, `..` | Refused | Unit |
| WebStorm busy (429) or missing | Says which | Unit |
| Real VS Code, docked side panel | Every file link lands on its line | Manual |
| Real editor on Windows or macOS; real WebStorm | Same | Not yet run; the automated runs use a stand-in for the editor |

## Third-party app

Run by hand on [angular-realworld-example-app](https://github.com/gothinkster/angular-realworld-example-app)
(Angular 21, templates in files and inside components), with a fake backend.
Each template element was marked with its true line and the extension was built
to ignore the marks. 116 reachable elements: Alt+click landed on the line for
109 and said "approximate" for the other 7; none was wrong without saying so.

## Dead and hardcoded code

Checked with knip, `tsc --noUnusedLocals` and a scan of the panel's styles,
ids and messages. Removed: styles of the old waterfall, status chips and Console
rows, and three unused functions. The editor port is now written once. Classes
such as `f-ok`, `m-post` and `l-warn` look unused to a text search because they
are built at run time.

