---
name: shopify-theme-architecture
description: Structures and reviews Shopify Online Store 2.0 themes - layout, sections, snippets, theme blocks, JSON templates, section schema and settings, locales and asset organisation. Use when creating or refactoring a section, adding a theme setting, building a reusable component, organising theme code, reviewing a theme, or the user says add a section, make this configurable, clean up the theme, or where should this code go.
---

# Shopify theme architecture

A theme is easy to change when every piece of code has one obvious home and the merchant can configure what changes often without a developer.

## Map before you change
1. Read `layout/theme.liquid`, `config/settings_schema.json`, the template JSON for the page, and the section you will touch.
2. List the snippets and CSS files the section already uses. Reuse them; do not create a second product card or a second button style.

## Where code goes
- **Section** (`sections/*.liquid`): a page module with a `{% schema %}`. Markup, its settings, its blocks, its presets. One job per section.
- **Snippet** (`snippets/*.liquid`): markup reused by more than one section (product card, price, icon, quantity stepper). Rendered with `{% render 'name', var: value %}`. Document its parameters in a `{% comment %}` header: name, type, meaning.
- **Theme blocks** (`blocks/*.liquid`): blocks reused across sections. Section-only blocks stay in the section schema.
- **JSON templates** (`templates/*.json`): which sections a page uses and their settings. No markup. The merchant edits these in the theme editor.
- **Alternate templates** (`templates/product.card.liquid` with `{% layout none %}`): bare fragments fetched by JS (`/products/<handle>?view=card`). Good for wishlists, quick views and verifying a card renders.
- **Locales**: every customer-facing string in `locales/en.default.json`, read with `{{ 'key' | t }}`. Schema labels may stay plain English unless the theme ships schema locales.
- **Assets**: CSS split by area (`base.css` tokens + layout, `sections.css` components). JS in one deferred `global.js` of small IIFEs, one per feature, each returning early when its markup is missing.

## Schema design
- Setting `id`s are a contract with saved merchant data. Never rename or delete one that is in use; add a new id and migrate.
- Give every setting a sensible `default` so a fresh install renders well. Use `info` to say when a setting applies ("Split layout only").
- Prefer one `select` for layout variants over several booleans that conflict.
- Add `presets` so the section can be added from the editor. Put `{{ block.shopify_attributes }}` on block wrappers.
- Scope element ids and JS by `section.id` so a section can appear twice on a page.

## Styling
- Colours, fonts and spacing as CSS custom properties set once in `layout/theme.liquid` from theme settings; components read the tokens.
- Mobile first: base styles for phones, `min-width` media queries for larger screens.
- No inline styles except a CSS variable fed from a setting (`style="--focus: {{ section.settings.focus }}%"`).

## Review checklist
- Does each file have one job and a header comment saying what it accepts?
- Is any markup duplicated across sections that should be a snippet?
- Are there hardcoded strings, colours or prices that should be locale keys, tokens or settings?
- Is any setting id renamed, or any JS assuming one instance per page?
- Does `shopify theme check` pass (if available)?

## Common mistakes
- Markup inside a JSON template, or editing `settings_data.json` by hand when a schema default would do.
- A snippet that reads variables from the caller's scope instead of parameters.
- A new feature bolted into `theme.liquid` instead of its own section or snippet.
