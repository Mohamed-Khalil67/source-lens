---
name: Source Lens
status: draft
updated: "2026-12-17"
---

# Source Lens — EXPERIENCE.md

## Information architecture

**Primary path:** Alt+click on the page → the IDE opens at that line in the user's project. It works with the panel closed. Every other surface supports this path or is secondary.

**Surfaces**

| Surface | Purpose | Epic |
|---|---|---|
| On-page overlay | Hover highlight with `file:line` label; toast after a jump | E01 |
| Top bar | Brand, **status chip** (project · editor), **Pick** | E01, E02 |
| **Element** tab (home) | Source card, Target list, Hierarchy, then details (Inputs & state, Styles, Layout) as collapsible sections | E01, E03 |
| **Problems** tab | Console errors and warnings + failed API calls, one list, newest first, each with its line | E04 |
| **Console** tab | Full log + JS prompt (unchanged behavior) | exists |
| **Network** tab | API / All calls (unchanged behavior), call line opens through the shared service | exists, E04 |
| **More** menu | Requests (HTTP client), Settings, Help & shortcuts | E02 |
| Setup sheet | Opened from the status chip or on first run: 3 checks and Test jump | E02 |

**Tab order:** Element · Problems · Console · Network · More. The panel opens on **Element**. A tab badge shows counts (Problems in `{colors.bad}`).

**Widths:** 320–600 px. Below 360 px tab labels shrink to icons with `aria-label`s. No modal stacking: one sheet or menu at a time.

## Component patterns

- **Open in IDE** is the only primary button in the Element tab. `Enter` triggers it when the panel has focus.
- Every `file:line` anywhere is a button that opens the IDE (one shared component, AD-5). It always shows the line number.
- Detail sections (Inputs & state, Styles, Layout, Listeners) are `<details>` closed by default except the one last opened (remembered).
- Problem rows group repeats ("×12") and open on click.
- The status chip is always visible; its dot is the worst of the three setup checks.

## State patterns

| State | Where | What the user sees |
|---|---|---|
| No app page | Panel | "Open your app to start" + example `http://localhost:4200` |
| Needs reload | Panel | "Reload to connect" + **Reload page** |
| Site not enabled | Panel | "Source Lens is off for {host}" + **Turn on for this site** |
| Nothing picked | Element | Large Pick illustration: "Hold **Alt** and click any element, or press **Alt+Shift+X**" |
| Prod build | Element | "This page has no Angular debug info. Run a development build (`ng serve`)." (INV-6) |
| Approximate | Source card | Approximate badge + reason ("matched by text; 2 similar lines") + list of candidate lines |
| Unresolved | Source card | "No source line for this element" + reason + nearest location (component file) button (INV-3) |
| Jump failed | Toast | "VS Code did not open. Is it installed?" + **Fix setup** |
| Path outside project | Toast | "Blocked: {path} is outside {project}." (INV-2) |
| Setup incomplete | Status chip | Amber/red dot; chip text says what is missing ("Set project folder") |
| No problems | Problems | "No errors or failed calls since the page loaded." |

## Interaction

| Action | Mouse | Keyboard |
|---|---|---|
| Pick mode | **Pick** button | `Alt+Shift+X` |
| Pick without mode | Alt+click on page | — |
| Jump straight to IDE | Alt+click, or a click in pick mode (decided: direct, no panel step) | `Enter` on Source card |
| Walk tree | Breadcrumb / hierarchy rows | `↑` parent, `↓` child, `← →` siblings |
| Switch tab | Tab | `1`–`4`, `Ctrl+Tab` |
| Cancel pick | — | `Esc` |

While picking, the overlay label shows `file:line` of the hovered element, so the user knows where the jump goes before they click. After a jump, a toast confirms on the page and in the panel.

**Banned:** opening a URL that navigates the inspected tab away; modal dialogs for errors; auto-opening the IDE without a user action.

## Accessibility floor

- WCAG 2.2 AA (proposal). Contrast per `DESIGN.md#colors`.
- Tabs follow the ARIA tabs pattern (`role="tablist"`, roving focus, which the current `focusgroup` already does).
- Every icon-only control has an `aria-label`; the status chip has `aria-describedby` with the full status.
- Toasts and setup results use `role="status"`; errors in Problems use a `role="log"` list.
- `prefers-reduced-motion`: no overlay animation, toasts appear without sliding.
- Focus is visible (`2px {colors.lens}` outline) and never trapped; `Esc` closes any menu or sheet.

## Tone of voice

Short, plain, second person. Say what happened and what to do. Name files and lines exactly. No blame, no jargon beyond what developers use. Examples: "Opened product-card.component.html:42 in VS Code." · "Can't reach WebStorm on port 63342. Turn on Allow unsigned requests." · "Matched by text, so this line may be wrong."

## Key flows

**UJ-1 — Jump from the page (Amira).**
1. Amira holds Alt; the overlay outlines the element under the cursor with `product-card.component.html:42`.
2. She clicks. **Climax:** VS Code comes to the front on line 42; a toast on the page says "Opened … in VS Code".
3. The panel (if open) shows the element in the Element tab.
Failure: approximate → toast says "Approximate line" and the panel lists candidates; editor unreachable → toast with **Fix setup**.

**UJ-2 — Walk to the right code (Amira).**
1. In Element, she presses `↑` twice to reach the parent component.
2. In the Target list she clicks **Styles** → the SCSS rule line opens.
Failure: no style source map → row says "CSS only (no source map)" and opens the compiled rule in the panel.

**UJ-3 — Symptom to line (Karim).**
1. The Problems badge shows 3. Karim opens Problems: one error, two failed calls.
2. He clicks the error's `file:line` → IDE opens. He clicks a failed call → IDE opens the line that sent it.

**UJ-4 — First run (Lina).**
1. Lina opens the panel on `localhost:4200`. The Setup card shows: ✓ App found (Angular 21), ● Project folder detected `C:\work\my-app` (Confirm), ● Editor (VS Code ▾).
2. She confirms and presses **Test jump**. **Climax:** her IDE opens `main.ts:1`; all three checks turn green, and the card collapses into the status chip.
Failure: folder not detected → text field with the hint "the folder that contains `src/`"; test jump fails → the exact reason and the fix.
