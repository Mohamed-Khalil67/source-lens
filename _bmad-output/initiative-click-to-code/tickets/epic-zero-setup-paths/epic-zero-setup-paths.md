---
type: epic
title: "Zero-setup path mapping"
parent: "initiative-click-to-code"
covers: ["CAP-2", "CAP-3", "CAP-5", "E02"]
okrs: ["OKR-1", "OKR-3"]
invariants: ["INV-1", "INV-2", "INV-3", "INV-4", "INV-5"]
sources: ["_bmad-output/initiative-click-to-code/prd-click-to-code/prd-click-to-code.md"]
companions: ["_bmad-output/initiative-click-to-code/arch-spine-click-to-code/arch-spine-click-to-code.md"]
after: ["epic-jump-to-ide"]
refined: false
risk: medium
---

# Zero-setup path mapping

## Description

Detect the project root from source maps and debugInfo.filePath, map webpack://, /@fs/, relative and Windows paths through one layer (AD-4), and add a Test jump that names the failure.

## Outcome

The project root is detected and every source-map path maps to the right file on disk, with a test jump that explains failures.

## Done when

- A new developer on Windows and macOS reaches a first correct jump in under 2 minutes (OKR-3 Good).
- A path outside the project root or with .. is refused (INV-2).

## References

- parent — _bmad-output/initiative-click-to-code/initiative-click-to-code.md, section Capabilities
- prd — _bmad-output/initiative-click-to-code/prd-click-to-code/prd-click-to-code.md, section Epic map

## Notes

- Assumption: Keep /@fs/ workspace sources; stop filtering them as libraries (sourcemap.ts:96).
- Assumption: Replace endsWith matching (sourcemap.ts:121).
