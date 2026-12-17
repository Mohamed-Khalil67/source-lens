---
type: epic
title: "Every target of an element"
parent: "initiative-click-to-code"
covers: ["CAP-1", "CAP-6", "E03"]
okrs: ["OKR-1"]
invariants: ["INV-1", "INV-2", "INV-3", "INV-4", "INV-5"]
sources: ["_bmad-output/initiative-click-to-code/prd-click-to-code/prd-click-to-code.md"]
companions: ["_bmad-output/initiative-click-to-code/arch-spine-click-to-code/arch-spine-click-to-code.md"]
after: ["epic-jump-to-ide", "epic-zero-setup-paths"]
refined: false
risk: medium
---

# Every target of an element

## Description

Open the component class, the SCSS/CSS rule through CSS source maps, the parent component and the handler of an event listener.

## Outcome

The component class, SCSS/CSS rule, parent component and event handler of an element each open at the right line.

## Done when

- Each target kind opens the right line on the fixture (OKR-1).

## References

- parent — _bmad-output/initiative-click-to-code/initiative-click-to-code.md, section Capabilities
- prd — _bmad-output/initiative-click-to-code/prd-click-to-code/prd-click-to-code.md, section Epic map

## Notes

- Assumption: Styles are today attributed by _ngcontent scope only (css-inspect.ts).
