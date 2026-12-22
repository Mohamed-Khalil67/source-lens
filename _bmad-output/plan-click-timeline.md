---
title: 'What happened when I clicked: a click timeline in the panel'
type: feature
ticket: ''
created: '2026-12-22'
status: built
baseline_revision: '4b42d59995977f2c291d808e7fbefac9000c0c31'
route: 'full'
route_source: 'pinned'
risk: 'medium'
review: 'thorough'
review_source: 'pinned'
lenses_ran: ['architecture', 'edge-case-hunter', 'verification-gap', 'security']
review_loop_iteration: 0
context: ['AGENTS.md', '_bmad-output/initiative-click-to-code/arch-spine-click-to-code/arch-spine-click-to-code.md']
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** When a button "does nothing" or misbehaves, the panel lists requests, errors and logs separately and never says which click led to them, so there is no place to start.

**Approach:** Record clicks and page changes, and show one timeline per click with the template line of the handler, what followed, and a report to copy. Success signal: a guest's "Add to cart" shows the click, its `(click)` line and the redirect to /login.

## Boundaries & Constraints

**Always:** INV-1 local only. INV-3 an uncertain line is labelled approximate, and linking by time is labelled as such. INV-5 page data is untrusted: validated and escaped. No runtime dependencies.

**Never:** record input values, headers or bodies in a click entry or report; claim a click caused something; change how the page behaves.

## I/O & Edge-Case Matrix

| ID | Scenario | Expected |
|----|----------|----------|
| CAP-7 | Click leads to a request | click, handler line, request with status |
| CAP-7 | Click only redirects | click and page change |
| CAP-7 | Nothing follows | says no request, page change or message was recorded |
| CAP-7 | Submit button, handler on the form | the form's (ngSubmit) line |
| INV-3 | Template line not found | component file only, said so |
| INV-1 | URL with a query string | report keeps names, hides values |
| — | Alt+click or picker click | not recorded |

</frozen-after-approval>

## Code Map

- `src/shared/messages.ts` -- page and panel message types
- `src/content/hook.main.ts` -- MAIN world; wrap history for page changes
- `src/content/isolated.ts` -- buffers, snapshot, elementDesc, template lookup
- `src/shared/template.ts` -- templateFor / findTemplateLine
- `src/panel/main.ts`, `static/panel/index.html`, `panel.css` -- tabs and events

## Tasks & Acceptance

**Execution:**
- [x] `src/shared/timeline.ts` -- pure: handler line in a tag, steps per click, report text
- [x] `tests/timeline.test.ts` -- the matrix rows
- [x] content scripts and messages -- record clicks and page changes, buffer, snapshot, clear
- [x] `src/panel/features/activity/activity.ts` -- "Clicks" tab with Copy report

**Acceptance Criteria:**
- CAP-7: WHEN a guest clicks "Add to cart", the panel shall show the click, the handler line and the change to /login.

## Implementation Notes

Approval checkpoint skipped: the request asked to plan and build in one go. Choices made: a separate "Clicks" tab; 5 s window; console messages folded past three.

## Plan Change Log

## Review Triage Log

Pass 1, architecture (on 4b42d59). Patched: cURL method injection, cancelled XHR shown as blocked, unchecked page events, call-site cache and tab race, concatenated and foreign-host URL matches, inline template lookup, refusal message.
Deferred: framework adapter (AD-2), path mapping layer (AD-4), page channel nonce (AD-6), CI with a fixture app (AD-8), untracking dist/ (AD-9), template text stale after HMR in the content script, mapStack fetching any URL in a page stack (AD-7).

Pass 2, this diff. Patched: app code run on click, editable text recorded, non-handler line shown as a handler, repeated errors, hash routes, history wrap, non-string header, refresh starvation, cleared data, warnings, clocks, templated host, report redaction, binding precedence.
Deferred: unchecked 'reply' payloads; no automated test for content/activity.ts (checked by a browser run only).

## Design Notes

A click owns what starts before the next click or within 5 s. Request, error and log data is already captured, so only clicks and page changes are new.

## Verification

**Commands:**
- `npm run typecheck && npm test && npm run build` -- all pass
- browser run on the shop app, loading `dist/`
