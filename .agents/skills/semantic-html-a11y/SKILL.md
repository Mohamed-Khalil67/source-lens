---
name: semantic-html-a11y
description: Semantic HTML and WCAG 2.2 AA accessibility, ARIA patterns, keyboard and screen reader support. Use when building or reviewing markup, forms, dialogs, menus, tabs.
---
# Semantic HTML and accessibility (WCAG 2.2 AA)
- Native elements first: `button` for actions, `a href` for navigation, `label`, `fieldset`/`legend`, `table`, `dialog`, `details`. ARIA only when no native element exists; no redundant roles.
- One `h1`, logical heading order; landmarks (`header nav main aside footer`).
- Every control has an accessible name; images have meaningful `alt` (empty for decorative).
- Keyboard: everything operable, logical tab order, visible `:focus-visible`, no traps, manage focus in dialogs and on route changes. Target size at least 24x24 CSS px.
- Forms: associated labels, error text linked via `aria-describedby`, `aria-invalid`, never color-only.
- Contrast 4.5:1 for text, 3:1 for UI. Support 200% zoom and reflow at 320px width.
- Dynamic updates via `aria-live` regions, sparingly. Respect `prefers-reduced-motion`.
- Verify with axe-core plus a manual keyboard and screen reader pass. In Angular use CDK `a11y` (FocusTrap, LiveAnnouncer).
