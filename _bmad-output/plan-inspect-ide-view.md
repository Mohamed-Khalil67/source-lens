---
title: 'Inspect as an IDE-like view: full element tree beside the code'
type: feature
ticket: ''
created: '2026-12-23'
status: done
baseline_revision: '427dd36eaf0f30db0d6fdcda455f7fc38855cfb1'
route: full
route_source: auto
risk: medium
review: 'code-review, inline'
review_source: ''
lenses_ran: []
review_loop_iteration: 0
context: [AGENTS.md, docs/agents/accessibility.md, .agents/skills/css-styling/SKILL.md, .agents/skills/semantic-html-a11y/SKILL.md]
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The Inspect tree shows only the way to the picked element, in a short box, above the code. The user wants to walk it like an IDE or F12: every child clickable, full height, code beside it.

**Approach:** A tree that opens and closes at any level, in its own full-height pane next to the code. Success: click any element in the tree and read its whole template and class without picking on the page again.

## Boundaries & Constraints

**Always:** Page data is escaped. Works by keyboard. Nothing scrolls sideways or is cut off at 320px.

**Never:** Editing or saving files from the browser. CSS rules (F12 has them). New permissions.

## Is it doable?

| Request | Answer |
|---|---|
| Click any child, open and close branches | Yes |
| Tree at full height | Yes, from 640px wide; stacked above the code when narrower |
| Layout like F12 | Yes: two panes, a divider to drag, and the panel in its own window |
| See the whole file | Yes, done in 0.8.0 |
| Like an IDE, in the browser | Reading only: files come from the dev server's source maps |
| File opened in WebStorm by itself | Built, but not provable here: the user's WebStorm has not answered yet |

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| E1 | Open a branch | click its arrow | children listed; code pane unchanged | gone from the page: no children |
| E2 | Click a child | any row | its template and class; a component also shows its own template | gone: selection stays |
| E3 | Wide panel | 900px | tree and code side by side, both reach the bottom | |
| E4 | Narrow panel | 320px | stacked, nothing cut off | |
| E5 | Child past the listing limit | 400 siblings, last picked | the picked row is in the tree | a note says how many are listed |
| E6 | Keyboard | arrows | ↑↓ rows, → opens or enters, ← closes or goes up; one Tab stop | |
| E7 | Divider | drag, or ← → on it | widths change and survive a new selection | clamped |
| E8 | Own window | button in the header | a window showing the same tab | hidden in that window |

</frozen-after-approval>

## Code Map

- `src/panel/features/inspect/inspect.ts` -- selection, code, sub-tabs; the tree leaves it
- `src/content/isolated.ts` `domNode`, `domChildrenOf`, `dom:children` -- rows; asks the page once per row
- `src/content/hook.main.ts` `inspect(el, full)` -- the short form builds the whole component chain to return one name
- `src/panel/main.ts` `PINNED_TAB` -- `index.html?tabId=` already pins a panel to a tab; reuse for the window
- `static/panel/panel.css` -- `.panels` is the size container

## Tasks & Acceptance

**Execution:**
- [x] `src/panel/features/inspect/tree.ts` -- the tree, its state and keys, out of inspect.ts
- [x] `src/content/hook.main.ts` -- name one row without reading every ancestor's state
- [x] `src/content/isolated.ts` -- higher limit
- [x] `static/panel/*`, `main.ts` -- two panes, divider, own window
- [x] `tests/e2e/extension.test.mjs` -- one check per matrix row

**Acceptance Criteria:**
- WHEN a tree row is selected, the system shall keep the tree's scroll position.
- WHILE the panel is at least 640px wide, the system shall show tree and code side by side.

## Implementation Notes

- E1, E2: "opens and closes like a file tree"; "a row whose element is gone". E3, E4: "stands beside the code". E5: "past the listing limit". E6: "works by keyboard". E7: "the divider moves". E8: "a window of its own".
- 1,600 open rows: about 0.2 s per selection.
- Not checked: axe (not installed), a real Windows or macOS side panel, the user's WebStorm.

## Plan Change Log

## Review Triage Log

| Finding | Verdict | Outcome |
|---|---|---|
| Code pane keeps the previous element's scroll | medium | fixed, browser check added |
| Selected row off screen after reopening the panel | medium | fixed, browser check added |
| Resize observers pile up on every page reload | medium | fixed |
| Two open panels overwrite each other's settings | medium | fixed, browser check added |

## Verification

**Commands:**
- `npm run typecheck && npm test && npm run test:e2e` -- expected: all pass
