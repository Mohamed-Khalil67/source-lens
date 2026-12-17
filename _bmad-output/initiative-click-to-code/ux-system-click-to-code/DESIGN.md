---
name: Source Lens
status: draft
updated: "2026-12-17"
colors:
  paper:     { light: "#f4f6fb", dark: "#151826" }
  surface:   { light: "#ffffff", dark: "#1d2133" }
  sunken:    { light: "#eaeef6", dark: "#11131e" }
  ink:       { light: "#1c2233", dark: "#e3e7f2" }
  ink-2:     { light: "#4d566d", dark: "#a9b1c7" }
  ink-3:     { light: "#6e778d", dark: "#7f88a1" }
  line:      { light: "#d9deea", dark: "#2c3148" }
  lens:      { light: "#3550e6", dark: "#8ea2ff" }
  lens-soft: { light: "#e6eaff", dark: "#252c55" }
  on-lens:   { light: "#ffffff", dark: "#0f1330" }
  ok:        { light: "#1e8a5a", dark: "#5bd19a" }
  ok-soft:   { light: "#e3f5ec", dark: "#173326" }
  warn:      { light: "#9a5c00", dark: "#f2b44c" }
  warn-soft: { light: "#fff3dc", dark: "#3a2d14" }
  bad:       { light: "#c2303a", dark: "#ff7a80" }
  bad-soft:  { light: "#fde8ea", dark: "#3d1d24" }
  info:      { light: "#2f6f9f", dark: "#7fc0ee" }
  exact:     "{colors.ok}"
  approx:    "{colors.warn}"
  overlay:   "rgba(53, 80, 230, 0.18)"
  overlay-line: "#3550e6"
typography:
  sans: 'ui-sans-serif, system-ui, "Segoe UI", Roboto, sans-serif'
  mono: 'ui-monospace, "Cascadia Code", "SF Mono", Consolas, monospace'
  body:  { family: "{typography.sans}", size: 13px, line: 1.45 }
  small: { family: "{typography.sans}", size: 12px, line: 1.4 }
  title: { family: "{typography.sans}", size: 15px, weight: 650 }
  code:  { family: "{typography.mono}", size: 12px }
rounded:
  s: 4px
  m: 8px
  pill: 999px
spacing:
  unit: 4px
  xs: 4px
  s: 8px
  m: 12px
  l: 16px
elevation:
  float: "0 4px 16px rgba(15, 19, 48, 0.18)"
---

# Source Lens — DESIGN.md

The tokens above are the current `static/panel/panel.css` values, named. Code uses them as CSS custom properties (`--lens`, `--ok`, …) with `light-dark()`. New tokens: `exact`, `approx`, `overlay`, `overlay-line`, `title`, `pill`, `float`.

## Overview

Quiet, dense, developer-tool look. Neutral surfaces, one indigo accent for the one main action, status colors only for status. Code and paths always in mono.

## Colors

- `{colors.lens}` only for the primary action (Open in IDE, Pick) and the selected tab. Never for decoration.
- Status colors mean status: `{colors.bad}` failed/errors, `{colors.warn}` warnings and approximate locations, `{colors.ok}` exact locations and healthy setup.
- Contrast: all `ink` on `paper`/`surface` pairs meet 4.5:1; `ink-3` is for secondary text at 12 px+ only.

## Typography

`{typography.body}` everywhere; `{typography.title}` only for the element name in the Source card; `{typography.code}` for file paths, line numbers, selectors and code.

## Layout

Single column, 12 px side padding, 380 px design width, works from 320 px. Top bar 40 px, tabs 34 px. Sticky footer only for the Console prompt.

## Elevation & Depth

Flat inside the panel (1 px `{colors.line}` borders). `{elevation.float}` only for the on-page label, toasts and menus.

## Shapes

`{rounded.s}` for inputs, rows and code blocks; `{rounded.m}` for cards and the overlay label; `{rounded.pill}` for chips, counts and badges.

## Components

- **Source card** — element name (`{typography.title}`), component class, confidence badge, `file:line` in mono, primary **Open in IDE** button (`{colors.lens}`), secondary **Copy path**.
- **Confidence badge** — pill: `Exact` on `{colors.ok-soft}` / `{colors.ok}`; `Approximate` on `{colors.warn-soft}` / `{colors.warn}`, with a tooltip saying why.
- **Target list** — rows: Template, Class, Styles, Parent, Handlers. Each row: icon, label, `file:line` mono right-aligned, opens on click or `Enter`.
- **Hierarchy breadcrumb** — `app-root › layout › product-card › button`, last item bold; arrow keys walk it.
- **Status chip** — pill in the top bar: dot (`ok`/`warn`/`bad`) + project name + editor name; opens the setup sheet.
- **Problem row** — kind icon (error / failed call), one-line message, `file:line` link, count when repeated.
- **Toast** — bottom of the page or panel, `{elevation.float}`, 3 s, with result text: "Opened app.component.html:42 in VS Code" or the failure and a fix button.
- **Setup card** — 3 numbered checks (App found, Project folder, Editor reachable), each with a state dot and one action.
- **Overlay** — `{colors.overlay}` fill, 2 px `{colors.overlay-line}` outline; label above the box: `<tag> · component · file:line`, mono, `{elevation.float}`.

## Do's and Don'ts

- Do show the `file:line` before the jump. Don't open a guessed line without the Approximate badge (INV-3).
- Do keep one primary button per view. Don't color rows by status unless they are a problem.
- Do use plain-sentence messages. Don't show raw stack traces before the line link.
