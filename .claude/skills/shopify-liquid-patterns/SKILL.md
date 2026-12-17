---
name: shopify-liquid-patterns
description: Writes and reviews Shopify Liquid - render vs include, responsive images with image_url and image_tag, money filters, translations, escaping, loops and pagination limits, whitespace control and per-variant or per-colour logic. Use when writing or fixing Liquid, a Liquid error, rendering product cards or prices, making images responsive, adding translations, slow Liquid, or the user says fix this Liquid, show the price, or optimise the template.
---

# Shopify Liquid patterns

## Snippets
- `{% render 'product-card', product: product, variant: v, eager: forloop.first %}`. A rendered snippet cannot see the caller's variables and its assigns do not leak back. Pass everything it needs.
- `{% include %}` is deprecated; replace it when you touch the file.
- Use `{%- capture -%}` to build a fragment once and print it in two layouts (e.g. a hero's copy used by a split and an overlay variant).

## Images
```liquid
{{ image | image_url: width: 1200 | image_tag:
     widths: '360, 540, 720, 960, 1200',
     sizes: '(min-width: 990px) 33vw, 50vw',
     loading: 'lazy', alt: image.alt }}
```
- The first above-the-fold image: `loading: 'eager', fetchpriority: 'high'`. Everything else lazy.
- `img_url` is deprecated. Never print the original-size image into a thumbnail.
- Filenames come from `image.src | split: '?' | first | split: '/' | last` when logic depends on the file name.

## Money, text and safety
- Prices: `{{ price | money }}` or a `money` snippet so the store's format is used everywhere. Never concatenate a currency symbol.
- Strings: `{{ 'products.add_to_cart' | t }}`; pluralisable keys use `count:`. JS templates read strings from `data-*` attributes rendered with `t`, with placeholders like `__N__` replaced in JS.
- `| escape` for text in attributes; `| json` for values handed to scripts.

## Matching on product data
- Compare normalised values: `| downcase | strip`. Data from APIs can carry trailing spaces or `\r`; an unstripped compare fails silently.
- Pattern: media belongs to a colour when its alt text ends in `" in <Colour>"`. `assign key = media.alt | downcase | split: ' in ' | last | strip`.
- `product.options_with_values` + `value.variant` gives one card per colour without looping every variant.

## Loops and limits
- `for` loops stop at 50 items unless paginated; `paginate` up to 250 per page. Pick 24-48 products per page on storefronts.
- Do not loop `all_products[handle]` per item; at most 20 unique handles per page are resolved. Use collections, metafield references or `product` objects you already have.
- Move filters and lookups that do not change out of the loop. `break` once you found what you need.

## Whitespace
- `{%- -%}` and `{{- -}}` to stop stray whitespace in attributes and inline elements; keep a real space between inline words.
- Group logic in `{%- liquid ... -%}` blocks instead of many tag pairs.

## Debugging
- Print a value into an HTML comment on a dev theme: `<!--DBG {{ media.alt | json }} size={{ media.alt.size }}-->`. Hidden characters show up as an unexpected size. Remove every debug line before pushing.
- Render one card through an alternate template (`?view=card`) and grep the HTML to check a change without reading the whole page.

## Common mistakes
- Assuming a snippet's `assign` is visible after `{% render %}` returns.
- Comparing raw strings from the Admin API (trailing `\r`, spaces, case).
- Lazy-loading the hero or main product image.
