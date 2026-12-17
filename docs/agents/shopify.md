<!-- ai-skills: managed file. Re-running the installer updates it; put project-specific rules in your own docs. -->
# Shopify conventions

Rules that hold on every Shopify theme task. The skills go deeper; this page is the short list.

## Where things go
| Need | Put it in |
|---|---|
| Global HTML shell, `content_for_header`, global CSS/JS | `layout/theme.liquid` |
| A page module the merchant can add, move or configure | `sections/<name>.liquid` with a `{% schema %}` |
| Markup reused by several sections | `snippets/<name>.liquid`, called with `{% render %}` |
| Which sections a page uses, and their settings | `templates/<page>.json` (no markup in JSON templates) |
| Store-wide settings (colours, fonts, social) | `config/settings_schema.json`; values live in `config/settings_data.json` |
| Every customer-facing string | `locales/en.default.json` (+ other locales), read with the `t` filter |
| CSS and JS | `assets/`, one file per area (base, sections, page-specific), loaded once |

## Liquid
- `{% render %}` with every variable passed explicitly; never `{% include %}`.
- Images: `image_url: width:` + `image_tag` with `widths` and `sizes`. First visible image `loading: 'eager'` and `fetchpriority: 'high'`; the rest lazy.
- Prices through `money` filters or a `money` snippet; never build currency strings by hand.
- `escape` plain text in HTML attributes; `json` when handing Liquid values to JavaScript.

## Deploy safety
- Develop with `shopify theme dev` (a temporary dev theme). Push only the files you changed: `shopify theme push --theme <id> --nodelete --only <file> --only <file>`.
- Before pushing `config/settings_data.json` or any `templates/*.json`, pull the live copy into a temp folder and diff it; merchant edits made in the theme editor live only there.
- `--allow-live` only when the user asked to change the live store.

## Verify before you say done
- Check the change on the dev theme at 375 px and desktop width: no horizontal scroll, no broken images, tap targets 44 px.
- For store data changes, read the result back from the storefront (`/products/<handle>.js`, `/products/<handle>?view=<alt template>`), not only from the Admin API response.
