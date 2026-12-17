---
type: epic
title: "Jump to the IDE from the page"
parent: "initiative-click-to-code"
covers: ["CAP-1", "CAP-3", "CAP-4", "E01"]
okrs: ["OKR-1", "OKR-2"]
invariants: ["INV-1", "INV-2", "INV-3", "INV-4", "INV-5"]
sources: ["_bmad-output/initiative-click-to-code/prd-click-to-code/prd-click-to-code.md"]
companions: ["_bmad-output/initiative-click-to-code/arch-spine-click-to-code/arch-spine-click-to-code.md"]
after: []
refined: false
risk: medium
---

# Jump to the IDE from the page

## Description

Hold Alt and click, or press Alt+Shift+X, and the IDE opens at the element's template line. Moves open-in-IDE from the panel into one service in the service worker (AD-5) and puts positions before the text guess (AD-3).

## Outcome

Alt+click or the picker opens the element's template line in the IDE, with or without the panel open.

## Done when

- Alt+click on 20 listed fixture elements opens the right line (OKR-1 Passable or better).
- p95 click-to-IDE under 1.5 s (OKR-2 Passable).
- A plain click still reaches the page (INV-4).

## References

- parent — _bmad-output/initiative-click-to-code/initiative-click-to-code.md, section Capabilities
- prd — _bmad-output/initiative-click-to-code/prd-click-to-code/prd-click-to-code.md, section Epic map

## Notes

- Assumption: Hover overlay shows file:line before the click.
- Assumption: Today openInEditor lives in src/panel/core/editor.ts and needs the panel open.
- Assumption: Measure the current text-match guess first; if under 80 %, bring the build plugin (OQ-2) into this epic.
