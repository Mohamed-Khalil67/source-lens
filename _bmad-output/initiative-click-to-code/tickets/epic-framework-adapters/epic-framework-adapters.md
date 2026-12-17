---
type: epic
title: "Framework adapters"
parent: "initiative-click-to-code"
covers: ["CAP-1", "CAP-9", "E06"]
okrs: ["OKR-1"]
invariants: ["INV-1", "INV-2", "INV-3", "INV-4", "INV-5"]
sources: ["_bmad-output/initiative-click-to-code/prd-click-to-code/prd-click-to-code.md"]
companions: ["_bmad-output/initiative-click-to-code/arch-spine-click-to-code/arch-spine-click-to-code.md"]
after: ["epic-quality-rails"]
refined: false
risk: medium
---

# Framework adapters

## Description

Move every Angular-specific line behind FrameworkAdapter (AD-2), split hook.main.ts into probes, then add React and Vue adapters.

## Outcome

Angular code sits behind one adapter interface, and React and Vue adapters pass the same e2e suite.

## Done when

- The same e2e suite passes on a React and a Vue fixture.

## References

- parent — _bmad-output/initiative-click-to-code/initiative-click-to-code.md, section Capabilities
- prd — _bmad-output/initiative-click-to-code/prd-click-to-code/prd-click-to-code.md, section Epic map

## Notes

- Assumption: React 19 removed _debugSource, so React likely needs the build plugin.
