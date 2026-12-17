---
type: epic
title: "Quality rails"
parent: "initiative-click-to-code"
covers: ["CAP-8", "E05"]
okrs: ["OKR-1", "OKR-4"]
invariants: ["INV-1", "INV-2", "INV-3", "INV-4", "INV-5"]
sources: ["_bmad-output/initiative-click-to-code/prd-click-to-code/prd-click-to-code.md"]
companions: ["_bmad-output/initiative-click-to-code/arch-spine-click-to-code/arch-spine-click-to-code.md"]
after: []
refined: false
risk: medium
---

# Quality rails

## Description

Fixture Angular apps (17.x and latest, application builder and webpack), Vitest for pure modules, Playwright with the unpacked extension, GitHub Actions, release zip instead of committed dist/.

## Outcome

Fixture apps, unit and e2e tests and CI report the correct-jump rate on every PR; dist/ is built, not committed.

## Done when

- CI runs on every PR and reports the OKR-1 rate; it fails below Passable.
- dist/ is git-ignored and a tag builds a release zip (AD-9).
- Page-load overhead measured (OKR-4).

## References

- parent — _bmad-output/initiative-click-to-code/initiative-click-to-code.md, section Capabilities
- prd — _bmad-output/initiative-click-to-code/prd-click-to-code/prd-click-to-code.md, section Epic map

## Notes

- Assumption: Start the unit tests (sourcemap.ts, findTemplateLine, editorUrl, guards) alongside E01.
