# Handoff

Where the work stands, for a new session. State as of version 0.12.0. Update or
delete this file as things change.

## Start here

1. Read `AGENTS.md` (the goal and the rules), then this file.
2. `git pull`, then `npm ci`, `npm run typecheck`, `npm test`, and
   `npm ci --prefix tests/e2e/fixture` followed by `npm run test:e2e`.
   The browser tests use a free port for their stand-in editor, so they run with
   a real IDE open. If Playwright's Chromium will not start (it did not on the
   owner's PC, 2026-12-23), set `CHROMIUM_PATH` to another Chromium's `chrome.exe`.
3. The test plan is `_bmad-output/initiative-click-to-code/test-plan.md`; what is
   left is in `_bmad-output/initiative-click-to-code/plan-remaining-and-tests.md`.

## The one open problem: WebStorm on Windows

The owner's panel says "Nothing answered on port 63342" with WebStorm open
(paid version, Built-in Server set to port 63342, "Allow unsigned requests"
ticked). It has never been confirmed working on their machine.

- The HTTP link was checked against a real IntelliJ IDEA on Linux only. The
  browser tests use a stand-in editor.
- The extension tries the saved port, then 63342 to 63346, then falls back to
  the `webstorm://` link (`src/shared/ide.ts`, `src/background/open.ts`).
- Next step, in PowerShell on their PC with the project open:
  `curl.exe -i "http://127.0.0.1:63342/api/file?file=package.json&line=1"`
  and, if that cannot connect,
  `netstat -ano | findstr "LISTENING" | findstr "6334"`.
  No connection means WebStorm is not listening there. Any reply means the
  fault is in the extension or its settings.
- VS Code was tested for real on Linux only. The other editors' links are only
  unit-tested.

## Not checked

- The side panel in a real Chrome on Windows or macOS.
- macOS tests on GitHub often wait a long time for a runner. That is not a
  failure; rerun if "not acquired by Runner".

## What changed recently

- 0.7.0: version shown in the panel header; JavaScript prompt back in Console.
- 0.8.0: Clicks tab removed; settings are only project folder and editor; the
  API address setting removed; more editors; whole files shown in Inspect.
- 0.9.0: Inspect like F12: full-height element tree beside the code, draggable
  divider, panel in its own window, a component's own template.
- 0.12.0 also: the Network detail has two tabs, Code and "Request and response" (tab key `exchange`): a summary list, then a Request section (open when a body was sent) and a Response section (open), each with its headers folded in a nested `<details>`. Find-in-response looks only inside its own section. Failures open on this tab; otherwise Code first.
- 0.12.0: the Network "Types" tab is removed (TypeScript interfaces and Angular service generated from a response): off the click-to-code path, guessed from one response, and extra code to keep. `types.ts`, `shared/schema.ts` and their tests are gone; Copy as fetch / cURL / response stay.
- 0.11.2 also: the pop-out window opens focused and centered (`focused: true`, then `windows.update({ focused, drawAttention })` after the docked panel closes, since closing it hands focus back to the browser window). Chrome has no always-on-top for normal windows; on Windows a window can still go behind when the user clicks the browser. Checked: popup `focused: true`, browser window `false`.
- 0.11.2: the default side panel is switched off at start (`setOptions({ enabled: false })`). Found with the real side panel in Chromium over the debugging port: with the default on, Chrome showed the default panel on every other tab as soon as one was open, so 0.11.0/0.11.1 did not give one panel per tab. Now verified there: open on tab A makes one `?tab=A` panel, tab B has none and A's comes back, pop-out closes the docked panel and opens `?tabId=A`, dock-back does the reverse. Method: Playwright Chromium with `--remote-debugging-port`, `/json/list` for the panel targets, clicks by `Runtime.evaluate` with `userGesture: true`.
- 0.11.1: one panel in two forms. The button next to Settings (same place in both) pops the docked panel out into a window and closes the docked one (`sidePanel.close`), or, in the window, docks it back (`setOptions` + `open` in the click, then the window closes). Like 0.11.0 this needs a real Chrome to confirm; the tests check the labels and the `?tab=` / `?tabId=` binding.
- 0.11.0: the side panel belongs to one tab. The toolbar click (and the shortcut) call `setOptions({tabId, path: panel/index.html?tab=<id>})` then `sidePanel.open({tabId})` in `background/index.ts`; `openPanelOnActionClick` is switched off (it persists, so it is set false explicitly). The panel with `?tab=` has no "follow" choice and stays on its tab until another is picked from the list. NOT verified in a real Chrome: automation cannot click the toolbar icon, only the `?tab=` page behavior is tested. Check by hand: open on tab A, switch to B (panel gone), back to A (panel back).
- 0.10.1: a panel in a window of its own stays when its tab closes (or the docked panel does) and joins the tab that comes back on the same origin (dev server restarted, page reopened), with no click.
- 0.10.0 also: a note in the health strip when Angular Source Jump (global `__ngSourceJump`) is on the page. Found on the owner's Chrome, profile 1: Source Lens `dist` and `angular-source-jump` 2.1.0 are both loaded unpacked and enabled; both stop Alt+click in the capture phase, so with both on, Source Lens gets no Alt+click in either load order (measured with `check:live --also-load`). The Pick button then a plain click still works. Chrome 159, Source Lens enabled with its localhost permissions granted, so the earlier guess "wrong folder / old Chrome / shared `__feLensHooked` guard" is refuted for this machine.
- 0.10.0: a tab list under the title (docked: follow the active tab or pick any page of any window; own window: pick the tab, none is followed). A chosen tab that closes sends a docked panel back to following, and an own-window panel to "Choose a tab". Pure part in `src/shared/tablist.ts`.
- 0.9.1: the right line for look-alike elements (position and contents only
  rule lines out, never make one certain); Alt+click on an element's edge; a
  leak on page reload; accessibility fixes.

## How the owner likes to work

- Plan with BMAD, use the matching BoomAI skills, review the code, then test on
  a real Angular app and report briefly with screenshots.
- Changes have been committed and pushed to `main` as they were finished, with
  no pull requests. `AGENTS.md` says to do that only when asked.
- Bump the version in `package.json`, `package-lock.json` and
  `static/manifest.json` with each release, so they can tell which copy Chrome
  loaded. `dist/` is committed and must match the sources.
- To update: `git pull`, reload the extension, refresh the app.

## Checking line accuracy on a real app

This found the 0.9.1 bugs. In a copy of the app, add
`data-truth="<file>:<line>"` to every template element. Build a copy of `dist/`
whose line matcher ignores `data-truth` (add it to the two ignored-attribute
patterns, the ones naming `data-felens` and `style|i18n`). Alt+click every
element and compare the line that was asked for with the mark. A wrong line is
acceptable only if the panel said "approximate".

The scripts used for this were temporary and are not in the repository.
