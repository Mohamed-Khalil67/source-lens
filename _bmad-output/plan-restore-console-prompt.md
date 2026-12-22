---
title: 'Restore the JavaScript prompt in the Console tab'
type: feature
ticket: ''
created: '2026-12-22'
status: done
baseline_revision: '967d4a9b5c153f7b0cc98de46cce7b047b0bd878'
route: full
route_source: auto
risk: medium
review: quick
review_source: ''
lenses_ran: []
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The Console tab shows messages but has no prompt to run JavaScript.

**Approach:** Restore the prompt removed in 2fcdffc. Typed lines start with `›`, results with `‹`. Success: typing `1 + 1` and Enter shows `‹ 2` under `› 1 + 1`.

## Boundaries & Constraints

**Always:** Code runs only when the user submits it in the panel. Page replies are untrusted and escaped.

**Never:** Restore the Requests or Styles features; bring back level filters.

</frozen-after-approval>

## Code Map

- `src/shared/messages.ts` -- `eval` request, `eval:done` event, `EvalResult`
- `src/content/isolated.ts` -- forwards the code, waits up to 30 s
- `src/content/hook.main.ts` -- runs it in the page, `$0` is the picked element
- `src/panel/features/console/console.ts` -- prompt, history, result rows
- `static/panel/index.html`, `panel.css` -- the form and markers

## Tasks & Acceptance

**Execution:**
- [x] Messages, isolated, hook -- restore the eval path
- [x] Panel -- restore the prompt under the list
- [x] `tests/e2e/extension.test.mjs` -- cover it

**Acceptance Criteria:**
- WHEN the user presses Enter, the system shall show the code and then its value or error.
- WHEN the user presses ↑, the system shall recall the previous line.
- WHEN the user clears the console, the system shall remove typed lines and results.

## Implementation Notes

- Code restored from 2fcdffc's parent, including `picker.selected` for `$0`.
- Typed lines and results ignore the filter, so a result is never hidden.

## Plan Change Log

## Review Triage Log

- Self-review only, no reviewer subagents. Fixed: error results lost the `‹` marker; the prompt was not pinned to the bottom.

## Verification

**Commands:**
- `npm run typecheck && npm test && npm run test:e2e` -- expected: all pass
