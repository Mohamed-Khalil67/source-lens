# Source Lens

A Chrome side-panel extension for debugging Angular apps:

| Tab | What it tells you |
|---|---|
| **Network** | The calls your app makes to its backend (fetch/XHR), each with **the file and line that made it** and the component it was called from. Code shows up to 8 of your files on the call stack, then the line where the request is written, found by matching method and URL in your sources, and the requests that started right around it (linked by timing only). **API** lists backend calls only, **All** lists every fetch and XHR captured. At the top, **Responses by status code** explains each code from the backend's side. Click a bar to filter. Click a call for what the backend is saying, what to check in the front end and the backend, the server's own message, then Code, Request, Response and **Types**: TypeScript interfaces and an Angular service method generated from the JSON answer (optional fields worked out across array items). **Copy as fetch** gives a call to paste in the browser console to send it again. |
| **Console** | Everything the app logs, in one list and in time order, like the browser's console, each with the line of your code that wrote it. Expand an error for what it means, the failing line and the stack. Type JavaScript at the `›` prompt to run it in the page; results are marked `‹` and `$0` is the picked element. Messages the browser writes itself (CORS, deprecations) are only in F12. |
| **Inspect** | Click **Pick**, or hold **Alt** and click any part of the page while you use it. The **element tree** opens and closes like an IDE's file tree: click any element, or use **↑ ↓ ← →**, to see its code without picking again. In a wide panel the tree stands beside the code at full height; drag the line between them. The button next to Settings moves the panel between the browser and a window of its own (the same button docks it back), leaving only one of them. If Alt+click does nothing, another extension may be taking the click (Angular Source Jump does): the panel says so under its title. Turn one of them off in `chrome://extensions`, or use **Pick**, then a plain click. Click the toolbar icon on a tab and the panel opens for that tab only; other tabs have none until you click there too. The list under the title says which tab the panel is connected to: **Follow the active tab** (docked) or any open page of any window, so a panel in its own window can be moved to another tab without reopening it. That window stays open when its tab closes, and connects by itself to the app when it is opened again. **Component**: the component, its class and **the template line that created the element, shown as code in the panel**, inputs, signals, state and event listeners, and the parent components. **Layout**: plain-language problems (overflow, hidden, covered, contrast, z-index). |

For ordinary logs, running JavaScript, CSS rules, and WebSocket or EventSource traffic, use the browser's own DevTools (F12).

The header shows a health strip (errors, failed API calls, layout issues) that jumps to the right tab.

## Install (developer mode)

1. Use the built `dist/` folder as it is (it is committed), or rebuild it with `npm install` then `npm run build`.
2. Open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and select the `dist/` folder.
3. Open your app (`ng serve` → `http://localhost:4200`), then click the Source Lens icon to open the side panel.
4. In ⚙ settings, set **Project folder** (the folder that contains `src/`) and pick your **Editor**: VS Code, VS Code Insiders, VSCodium, Cursor, Windsurf, Zed, WebStorm, IntelliJ IDEA or PhpStorm. The JetBrains ones are asked through their built-in server (ports 63342 to 63346), which needs the **IDE Remote Control** plugin (*Settings › Plugins*). Also turn on **Allow unsigned requests** (search Settings for “unsigned”), or the IDE asks you to confirm every open. **Test editor link** says whether the IDE answers.

While you work on the extension, `npm run watch` rebuilds on every change. Reload it at `chrome://extensions` afterwards.

Source Lens runs on `localhost`, `127.0.0.1`, `*.localhost` and `*.test` by default. On any other site, the panel offers **Turn on for this site**.

**Shortcuts:**
- **Alt+Shift+X** starts the picker.
- While picking:
  - **↑** selects the parent.
  - **↓** steps back toward the element under the cursor.
  - **Enter** or a click selects.
  - **Esc** cancels.
- **Alt+click** picks while the panel is open, without entering pick mode. A plain click still works as usual.

## Notes

- **Which calls Network lists.** On **API** it finds your backend by itself: calls to another host that answer with JSON count, as do another port on the same machine (`ng serve` on 4200 → an API on 8080) and calls on the app's own host to paths without a file extension (`/api/...`). Static files fetched by code, such as `/assets/i18n/en.json`, are left out. If calls were captured but none look like a backend, every call is listed rather than none. **All** always shows the raw capture.
- **The line shown for a call** is where it was sent. `HttpClient` sends when the observable is subscribed, so that is usually the component that subscribes, followed by the template event that triggered it. Calls started by Angular itself (`httpResource`, `resource`, `effect`) show "Started by Angular".
- **Code in the panel** comes from the dev server's source maps (`sourcesContent`), so no file access is needed.
- **Component names and files** need a development build (`ng serve`). In production builds, Network, Console and the layout checks still work.
- **Debugging the panel itself:** it can be opened as a page pinned to one tab, at `chrome-extension://<id>/panel/index.html?tabId=<tabId>`.

## Layout

```
src/
  background/index.ts      service worker: opens the panel, shortcut, error badge
  content/hook.main.ts     page world: fetch/XHR, errors, console messages, Angular adapter
  content/isolated.ts      isolated world: buffers, messaging with the panel
  content/picker.ts        pick overlay and Alt+click (top-layer popover + Shadow DOM)
  content/layout.ts        layout warnings
  panel/main.ts            panel shell: tabs, settings, connection, health strip
  panel/core/              state, DOM helpers, typed event bus, formatting, editor links, code view
  panel/features/          console, network, inspect
  shared/                  typed messages between worlds, source maps, status codes, JSON → TS
static/                    manifest.json, panel HTML and CSS, icons
scripts/build.mjs          esbuild: one bundle per entry, copies static/ into dist/
```

`npm run typecheck` runs the strict TypeScript check. Rules for coding agents are in [AGENTS.md](AGENTS.md).

## Tests

```bash
npm run typecheck
npm test                              # unit tests
(cd tests/e2e/fixture && npm ci)      # once
npm run test:e2e                      # builds, then drives the extension in Chromium
```

The browser tests run the built extension against a small Angular app in `tests/e2e/fixture`, with a stand-in for WebStorm. They need port 4310 free (the stand-in editor takes any free port, so WebStorm can stay open). If Playwright's own Chromium will not start, point `CHROMIUM_PATH` at another Chromium or Chrome. If Playwright has no browser yet, run `npx playwright install chromium`. GitHub Actions runs all of this on every push.

`npm run check:live -- --url http://localhost:4200/login --root <your project folder>` is a check against your own running app and your real editor: it Alt+clicks the page title, a field, a button and a link, and reports for each the file and line, the time to the editor's answer, and whether Inspect shows the whole file with that line marked. Run `npm run build` first. It exits 1 on a failure.
