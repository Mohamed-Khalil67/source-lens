---
title: "Click to code — architecture spine"
template: arch-spine
version: 1.0.0
status: draft
created: "2026-12-17"
updated: "2026-12-17"
---

# Click to code — architecture spine

> Brownfield spine, written headless from a read of `src/` at v0.6.0. Decisions tagged **[ADOPTED]** ratify what the code already does well; the others are **proposals** for you to confirm.

## Table of Contents

- [Context and inherited invariants](#context-and-inherited-invariants)
- [Review of the current architecture](#review-of-the-current-architecture)
- [Design paradigm and boundaries](#design-paradigm-and-boundaries)
- [Invariants and decisions](#invariants-and-decisions)
- [Consistency conventions](#consistency-conventions)
- [Stack](#stack)
- [Structural seed and operations](#structural-seed-and-operations)
- [Capability map](#capability-map)
- [Explicitly deferred decisions](#explicitly-deferred-decisions)
- [Open questions](#open-questions)

## Context and inherited invariants

Built under [the PRD](../prd-click-to-code/prd-click-to-code.md) and [the initiative ticket](../initiative-click-to-code.md). Bounds that every decision must clear: **OKR-1 Correct jump** (Passable 80 %, Good 95 %), **OKR-2 Jump speed** (p95 < 1.5 s / < 500 ms), **OKR-3 Setup time** (< 5 min / < 2 min), **OKR-4 Page overhead** (< 30 ms / < 10 ms). Invariants: INV-1 Local only, INV-2 Inside the project, INV-3 No wrong jump, INV-4 Page untouched, INV-5 Untrusted page data, INV-6 Dev builds.

## Review of the current architecture

**Verdict: the foundation is right; the core feature sits on the weakest part.** The MV3 skeleton is sound and worth keeping. The piece the new product depends on most (element → exact line → IDE) is a heuristic with no tests, inside a file that mixes five jobs.

**Good — keep**

| What | Where |
|---|---|
| Correct MV3 split: stateless service worker, buffers in the content script, settings in `chrome.storage`, panel reconnects with a fresh snapshot | `src/background/index.ts`, `src/content/isolated.ts`, `src/panel/main.ts:248-296` |
| MAIN world / isolated world split, with typed message guards | `src/content/hook.main.ts`, `src/shared/messages.ts` |
| Typed panel RPC map (`PanelRpc` / `ResponseOf`) | `src/shared/messages.ts:239-256`, `src/panel/core/rpc.ts` |
| localhost-only by default, `<all_urls>` only as an optional per-site grant | `static/manifest.json`, `src/panel/main.ts:207-224` |
| No runtime dependencies, esbuild, strict TypeScript | `package.json`, `tsconfig.json` |
| Component file from `ɵcmp.debugInfo` and code from source-map `sourcesContent` (no disk access) | `src/content/hook.main.ts:24-32`, `src/shared/sourcemap.ts` |

**Change — ranked by importance for this product**

1. **Template line is a guess.** `templateFor` swaps `.ts` → `.html` and scores lines by matching text (`src/panel/core/code.ts:99-128`). It fails for `templateUrl` with another name, `@for` rows and repeated markup. This is the core of the product, so it needs exact positions (AD-3).
2. **No framework boundary.** The Angular code is one section of `hook.main.ts` (lines 489-627), next to fetch/XHR hooks, SSR replay, console capture and eval. Angular assumptions leak into `isolated.ts:167,209,302` and the panel. Split it behind an adapter (AD-2).
3. **Path mapping is lossy.** `cleanSource` strips prefixes and `../` (`src/shared/sourcemap.ts:89-93`), `/@fs/` sources are treated as libraries (`:96`), and `findSource` matches with `endsWith` (`:121`), which can pick a same-named file. Needs one mapping layer with rules and several roots (AD-4).
4. **Open-in-IDE is unsafe and panel-bound.** Paths are not URL-encoded (`src/panel/core/editor.ts:18,20`), absolute paths bypass the project root (`:8`), and it only runs inside the panel. Move it to one service and enforce INV-2 (AD-5).
5. **No tests.** No runner, no test file. `sourcemap.ts`, `findTemplateLine`, `editorUrl` and the guards are pure functions and easy to test first (AD-8).
6. **Page channel can be forged.** Replies are read from `replies.last` with a predictable `rid` counter (`src/content/isolated.ts:56-74,101-103`); payloads are checked only on their discriminant (`src/shared/messages.ts:205`). Add a per-session nonce and full payload guards (AD-6).
7. **`dist/` is committed.** Build it in CI and attach a zip to releases (AD-9).
8. Top frame only (no `all_frames`, no `frameId`); styles are not mapped to `.scss` lines; panel renders by full `innerHTML` rebuilds from a global mutable `S`. Each is handled in its epic.

## Design paradigm and boundaries

Ports and adapters inside an MV3 extension. Framework knowledge lives only in adapters in the page world; the resolver turns adapter output into a `SourceLocation`; one open service is the only code that talks to IDEs.

```mermaid
flowchart TD
  subgraph Page["Page (MAIN world)"]
    Probe["probes: network, console, ssr, eval"]
    Adapters["adapters/angular (later react, vue)"]
  end
  subgraph Iso["Content script (isolated world)"]
    Bridge["bridge: nonce channel + guards"]
    Picker["picker / Alt+click"]
  end
  subgraph SW["Service worker"]
    Open["open-service: path mapping + IDE launch"]
  end
  subgraph Panel["Side panel"]
    Features["features: inspect, console, network, requests"]
  end
  Resolver["shared/resolver: element info + source maps -> SourceLocation"]
  Adapters --> Bridge
  Probe --> Bridge
  Picker --> Bridge
  Bridge --> Resolver
  Features --> Resolver
  Resolver --> Open
  Features --> Open
  Open -->|vscode:// cursor://| OS[OS handler]
  Open -->|127.0.0.1:63342| JB[JetBrains]
```

Dependency direction: features → resolver → open-service; adapters know nothing outside the page. Nothing imports from `panel/` except the panel.

## Invariants and decisions

### AD-1 — MV3 world split and stateless worker [ADOPTED]
- **Binds:** all
- **Prevents:** state lost when the service worker sleeps.
- **Rule:** Buffers stay in the content script, settings in `chrome.storage`; the worker holds no state it cannot rebuild.

### AD-2 — Framework adapter interface
- **Binds:** E01, E03, E06
- **Prevents:** Angular code spread across worlds blocking React/Vue.
- **Rule:** Each framework implements `FrameworkAdapter { id; detect(); componentChain(el); sourceOf(component); templateLocation(el) }` in `src/content/adapters/<id>.ts`. No other file names a framework.

### AD-3 — Exact positions first, heuristic last
- **Binds:** E01, E03, E06
- **Prevents:** wrong jumps (INV-3) and OKR-1 below Passable.
- **Rule:** Resolution order: (1) `data-src="file:line:col"` attributes from the optional build plugin; (2) framework debug data (`debugInfo`, template source maps); (3) text heuristic, shown as "approximate" and never opened without saying so.
- **Why:** Tools that hit high accuracy (LocatorJS, Vue/React inspector plugins) inject positions at build time; runtime data alone cannot tell two `@for` rows apart.

### AD-4 — One path-mapping layer
- **Binds:** E02, E03, E04
- **Prevents:** wrong same-named files and lost monorepo paths.
- **Rule:** `shared/paths.ts` turns any source-map source (`webpack://`, `/@fs/`, relative, Windows) into a normalized path through ordered `{ prefix → root }` rules; exact match only, never `endsWith`.

### AD-5 — One open service in the service worker
- **Binds:** E01, E02, E04
- **Prevents:** jumps that need the panel open; unsafe URLs.
- **Rule:** Only `background/open.ts` launches an IDE. It URL-encodes every part, rejects paths outside the project roots or containing `..` (INV-2), and returns `opened | unreachable | refused` with a reason.

### AD-6 — Authenticated page channel
- **Binds:** all
- **Prevents:** a page forging replies, errors or network rows (INV-5).
- **Rule:** The isolated script creates a random nonce per page load and passes it to the MAIN world once; every event carries it, and every payload goes through a full guard, not only its `type`.

### AD-7 — Local only [ADOPTED]
- **Binds:** all
- **Prevents:** leaking source or tokens (INV-1).
- **Rule:** No network call except to the inspected origins (requests the user makes) and `127.0.0.1` IDE ports. No telemetry.

### AD-8 — Tests gate every PR
- **Binds:** all
- **Prevents:** silent regressions when Angular or Chrome changes.
- **Rule:** Vitest for pure modules; Playwright loads the unpacked extension on fixture apps and records the OKR-1 rate; CI fails below Passable.

### AD-9 — Build output is not source
- **Binds:** E05
- **Prevents:** stale `dist/` in git and noisy diffs.
- **Rule:** `dist/` is git-ignored; CI builds it and attaches a zip to each GitHub release.

## Consistency conventions

| Concern | Convention |
|---|---|
| Files | kebab-case; one feature per folder under `src/panel/features/` |
| Locations | `SourceLocation { file; line; column; kind: 'template' \| 'class' \| 'style' \| 'log' \| 'request'; exact: boolean }`, 1-based line and column |
| Paths | Forward slashes inside the extension; converted only in the open service |
| Messages | Every message type in `src/shared/messages.ts` with a guard; no `as` casts on received data |
| Errors to the user | Plain sentence that names what failed and what to do |
| HTML | Text through `esc()`; no new `innerHTML` with unescaped data |

## Stack

| Name | Version |
|---|---|
| Chrome MV3, side panel API | Chrome ≥ 125 (current minimum) |
| TypeScript | 7.x (current `package.json`) |
| esbuild | 0.28.x (current) |
| Vitest | to pin at E05 start |
| Playwright (extension testing) | to pin at E05 start |
| Fixture apps | Angular 17.x and latest stable, application builder + one webpack fixture |

Versions marked "to pin" are checked on the web when E05 starts.

## Structural seed and operations

Target layout (moves only, as each epic touches the code):

```
src/
  background/       index.ts, open.ts (AD-5)
  content/
    adapters/       angular.ts (AD-2), later react.ts, vue.ts
    probes/         network.ts, console.ts, ssr.ts, eval.ts  (split from hook.main.ts)
    bridge.ts       nonce channel (AD-6)
    isolated.ts, picker.ts, css-inspect.ts
  panel/            core/, features/
  shared/           messages.ts, sourcemap.ts, paths.ts (AD-4), resolver.ts
packages/           (later) build plugin for Angular / Vite (AD-3 step 1)
test/               unit/, e2e/, fixtures/
```

Operations: GitHub Actions runs typecheck, unit, e2e and build on every PR; a tag builds the release zip. No servers, no cost.

## Capability map

| Epic | Location | Governing decisions |
|---|---|---|
| E01 Jump to the IDE | `content/picker.ts`, `content/adapters/angular.ts`, `background/open.ts` | AD-2, AD-3, AD-5 |
| E02 Zero-setup path mapping | `shared/paths.ts`, settings | AD-4, AD-5 |
| E03 Every target | `content/css-inspect.ts`, `shared/resolver.ts` | AD-3, AD-4 |
| E04 Errors and requests | `content/probes/`, panel console/network | AD-5, AD-6 |
| E05 Quality rails | `test/`, `.github/workflows/` | AD-8, AD-9 |
| E06 Framework adapters | `content/adapters/`, `packages/` | AD-2, AD-3 |

## Explicitly deferred decisions

| Deferred | Owner | Revisit when |
|---|---|---|
| Build plugin form (Angular builder, Vite plugin, webpack loader) | E06 (E01 if OKR-1 < Passable) | E01 fixture results |
| Iframe support (`all_frames` + `frameId`) | E03 | A user needs it |
| Panel rendering model (small store + views vs full `innerHTML` rebuilds) | E03 | When a feature file passes ~400 lines again |
| SCSS line mapping through CSS source maps | E03 | E03 start |

## Open questions

- Minimum Angular version (17.1+ for `debugInfo`)? — you, before E05.
- Keep the Requests tab in this product? — you, before E06.
