---
title: "Source Lens — UX system"
template: ux-system
version: 1.0.0
status: draft
created: "2026-12-17"
updated: "2026-12-17"
---

# Source Lens — UX system

> Written headless by the BMad UX flow from the PRD, the architecture spine and the current panel (`static/panel/`, v0.6.0). Items marked **(proposal)** are for you to confirm. [`DESIGN.md`](DESIGN.md) and [`EXPERIENCE.md`](EXPERIENCE.md) win over the mockup on any conflict.

## Table of Contents

- [Design brief and foundation](#design-brief-and-foundation)
- [What is wrong with the current UI](#what-is-wrong-with-the-current-ui)
- [Visual identity and tokens](#visual-identity-and-tokens)
- [Information architecture](#information-architecture)
- [Component and state patterns](#component-and-state-patterns)
- [Interaction and accessibility](#interaction-and-accessibility)
- [Key system flows](#key-system-flows)
- [Artifacts and handoffs](#artifacts-and-handoffs)
- [Open questions](#open-questions)

## Design brief and foundation

- **Product:** Source Lens, a Chrome side panel plus an on-page overlay. Sources: [PRD](../prd-click-to-code/prd-click-to-code.md) (UJ-1 to UJ-4), [architecture spine](../arch-spine-click-to-code/arch-spine-click-to-code.md), [initiative](../initiative-click-to-code.md).
- **Form factor:** Chrome side panel, 320–600 px wide (design at 380 px), full browser height; plus an overlay drawn on the inspected page.
- **Design system posture:** organic growth. The current `panel.css` tokens are kept and named; no UI library (the extension has no dependencies, AD-7 spirit).
- **Themes:** light and dark through `light-dark()`, following the OS.
- **Accessibility:** WCAG 2.2 AA (proposal) — it is a developer tool, used all day, with keyboard.

**The one idea (decided 2026-12-17):** select something on the UI → be redirected to that code, in the project you are working on, in your IDE. The jump happens on the page, from one Alt+click, without opening the panel. The panel is for when the jump needs help (approximate line, setup, choosing another target). Console, Network, Requests and Problems are second.

## What is wrong with the current UI

| Problem | Where | Fix |
|---|---|---|
| The core feature is the third tab; the panel opens on Console | `static/panel/index.html:61-64` | **Element** becomes the first tab and the home |
| Opening the IDE is a small text link among many | `src/panel/core/editor.ts:50` | One primary **Open in IDE** button, plus `Enter` |
| No feedback on the page after Alt+click; result shows only in the panel | `src/content/picker.ts` | On-page label with `file:line` while hovering, and a toast after the jump |
| Setup hides in a gear popover; failures are found only when a jump fails | `#settings` popover | Status chip in the top bar (project + editor), first-run setup card, **Test jump** |
| Errors and failed calls are split across two tabs | Console, Network | One **Problems** view that lists both, each with its line |
| Requests (an HTTP client) sits at the same level as the core tools | 4th tab | Moves under a **More** menu (see OQ-6) |
| Template line is shown as exact even when it is a text guess | `src/panel/features/inspect/inspect.ts:104` | A visible **Exact / Approximate** badge (INV-3) |

## Visual identity and tokens

Kept from the current panel and named in [`DESIGN.md`](DESIGN.md): cool neutral paper and surface, one accent `{color.lens}` (indigo), status colors ok / warn / bad / info, each with a soft tint. System sans 13 px for UI, system mono 12 px for code and paths. Radius 4 / 8 px. Flat: borders, no shadows except the overlay label and toasts.

New tokens: `{color.exact}` (= ok) and `{color.approx}` (= warn) for location confidence; `{color.overlay}` for the on-page highlight; one type step `{type.title}` 15 px for the element name.

## Information architecture

Full detail in [`EXPERIENCE.md#information-architecture`](EXPERIENCE.md#information-architecture).

```
Top bar:  [Source Lens]  [● my-app · VS Code ▾]          [⌖ Pick]
Tabs:     Element | Problems (n) | Console | Network | More ▾ (Requests, Settings, Help)
Overlay:  hover box + file:line label · toast after a jump
```

## Component and state patterns

See [`DESIGN.md#components`](DESIGN.md#components) for anatomy and [`EXPERIENCE.md#state-patterns`](EXPERIENCE.md#state-patterns) for empty, loading, error, offline and permission states. Main components: Source card, Target list, Hierarchy breadcrumb, Status chip, Problem row, Toast, Setup card, Confidence badge.

## Interaction and accessibility

See [`EXPERIENCE.md#interaction`](EXPERIENCE.md#interaction) and [`EXPERIENCE.md#accessibility-floor`](EXPERIENCE.md#accessibility-floor). Keyboard first: `Alt+Shift+X` pick, `Enter` open, `↑ ↓ ← →` walk the tree, `1–4` switch tabs.

## Key system flows

See [`EXPERIENCE.md#key-flows`](EXPERIENCE.md#key-flows): UJ-1 jump from the page, UJ-2 walk to the right code, UJ-3 symptom to line, UJ-4 first run — each with failure paths.

## Artifacts and handoffs

- Mockup (promoted): [`mockups/panel.html`](mockups/panel.html) — four panel states and the on-page overlay, light and dark.
- Build order for the UI: E01 takes the Element tab, overlay, toast and Open-in-IDE button; E02 takes the status chip, setup card and Test jump; E04 takes Problems; E03 adds targets to the Target list.

## Open questions

| ID | Question | Owner | Revisit when |
|---|---|---|---|
| UX-OQ-1 | Decided 2026-12-17: Alt+click jumps straight to the IDE; the panel only follows along | You | Done |
| UX-OQ-2 | Requests under **More**, or removed from this product (PRD OQ-6)? | You | E06 |
| UX-OQ-3 | Keep the current indigo accent, or a new brand color for Source Lens? | You | Before Web Store listing |
