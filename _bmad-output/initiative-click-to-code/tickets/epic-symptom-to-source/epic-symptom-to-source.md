---
type: epic
title: "From errors and requests to the line"
parent: "initiative-click-to-code"
covers: ["CAP-7", "E04"]
okrs: ["OKR-1"]
invariants: ["INV-1", "INV-2", "INV-3", "INV-4", "INV-5"]
sources: ["_bmad-output/initiative-click-to-code/prd-click-to-code/prd-click-to-code.md"]
companions: ["_bmad-output/initiative-click-to-code/arch-spine-click-to-code/arch-spine-click-to-code.md"]
after: ["epic-jump-to-ide", "epic-zero-setup-paths"]
refined: false
risk: medium
---

# From errors and requests to the line

## Description

Console and Network rows open the logging and calling line through the shared open service.

## Outcome

Console errors and network calls open the line that logged or sent them through the shared open service.

## Done when

- A thrown error and a failed HttpClient call in the fixture open the right lines (OKR-1).

## References

- parent — _bmad-output/initiative-click-to-code/initiative-click-to-code.md, section Capabilities
- prd — _bmad-output/initiative-click-to-code/prd-click-to-code/prd-click-to-code.md, section Epic map

## Notes

- Assumption: Add the nonce channel (AD-6) here if not done earlier.
