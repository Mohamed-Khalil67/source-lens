---
type: initiative
title: "Developers jump from any element in the browser to its source line in the IDE"
okrs: [OKR-1, OKR-2, OKR-3, OKR-4]
sources: ["_bmad-output/initiative-click-to-code/prd-click-to-code/prd-click-to-code.md", "README.md", "src/"]
companions: ["_bmad-output/initiative-click-to-code/arch-spine-click-to-code/arch-spine-click-to-code.md", "_bmad-output/initiative-click-to-code/ux-system-click-to-code/DESIGN.md", "_bmad-output/initiative-click-to-code/ux-system-click-to-code/EXPERIENCE.md"]
risk: medium
---

# Developers jump from any element in the browser to its source line in the IDE

## Description

Turn the existing extension (Angular Lens v0.6.0) into a reliable "click to code" tool: one Alt+click on a dev app opens the exact template, class or style line in VS Code, Cursor or WebStorm, with no manual setup. See the [PRD](prd-click-to-code/prd-click-to-code.md) and [architecture spine](arch-spine-click-to-code/arch-spine-click-to-code.md).

## Outcome

Angular developers open the right source line from the page in one action, at least 95 % of the time, in under 500 ms.

## OKRs

| ID | Measure | Baseline | Passable | Good | Excellent | How Measured | Owning Children |
| --- | --- | --- | --- | --- | --- | --- | --- |
| OKR-1 | Picks that open the correct file and line on fixture apps | Not measured | 80 % | 95 % | 99 % | e2e suite on every PR | E01, E02, E03 |
| OKR-2 | p95 Alt+click to IDE focused | Not measured | < 1.5 s | < 500 ms | < 200 ms | e2e timer, manual per release | E01 |
| OKR-3 | Install to first correct jump | Manual setup | < 5 min | < 2 min | 0 setup | Onboarding test, 3 developers | E02 |
| OKR-4 | Main-thread time added at page load | Not measured | < 30 ms | < 10 ms | < 5 ms | Performance trace per release | E05 |

## Capabilities

| ID | Capability / Workstream | Owning Children | OKRs Moved |
| --- | --- | --- | --- |
| CAP-1 | Element to source | E01, E03, E06 | OKR-1 |
| CAP-2 | Path mapping | E02 | OKR-1, OKR-3 |
| CAP-3 | Open in IDE | E01, E02 | OKR-2 |
| CAP-4 | Direct jump | E01 | OKR-2 |
| CAP-5 | Setup check | E02 | OKR-3 |
| CAP-6 | Rich targets | E03 | OKR-1 |
| CAP-7 | Symptom to source | E04 | OKR-1 |
| CAP-8 | Quality rails | E05 | OKR-1, OKR-4 |
| CAP-9 | Framework adapters | E06 | OKR-1 |

## Invariants

- **INV-1 — Local only:** The extension shall send page data, source and paths only to the inspected origins and the IDE on 127.0.0.1.
- **INV-2 — Inside the project:** The extension shall open only files inside the configured or detected project folder.
- **INV-3 — No wrong jump:** IF the extension cannot resolve a source line, THEN it shall show the reason and offer the nearest known location.
- **INV-4 — Page untouched:** The extension shall pass a click without the Alt key to the page unchanged.
- **INV-5 — Untrusted page data:** The extension shall validate every message from the page world with a full guard before use.
- **INV-6 — Dev builds:** IF the page has no Angular debug information, THEN the extension shall say that a development build is needed.

## Done when

- The e2e suite reports OKR-1 at Good (95 %) on every Angular fixture.
- OKR-2 p95 is under 500 ms on the fixtures.
- Three developers reach a first correct jump in under 2 minutes (OKR-3).
- CI enforces INV-2 and INV-5 with tests.

## Boundaries

- Non-goal: editing code from the browser.
- Non-goal: any cloud service, account or telemetry.
- Non-goal: production sites without source maps.

## References

- prd — _bmad-output/initiative-click-to-code/prd-click-to-code/prd-click-to-code.md, section Epic map
- architecture — _bmad-output/initiative-click-to-code/arch-spine-click-to-code/arch-spine-click-to-code.md, section Review of the current architecture

## Notes

- Decision (2026-12-17): product and repo are named Source Lens (OQ-1).
- Open question: optional build plugin for exact positions (OQ-2); owner: architect, at E01 review.
- Decision (2026-12-17): north star is select on the UI → that code in the user's IDE; Alt+click jumps directly (UX-OQ-1).
- Decision (2026-12-17): first release is E01 + E02 + the tests of E05; E04 and E06 wait.
