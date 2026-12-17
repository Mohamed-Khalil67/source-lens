---
name: shopify-product-catalog
description: Models and maintains a Shopify catalogue - one product per design with colour/size variants, colour-to-photo mapping through alt text, file naming, product types and tags, SEO fields, pricing rules, stock, drafts vs archived, and publishing to the Online Store. Use when the user says add a product, add colours, assign photos to colours, organise the catalogue, set SEO, change prices across products, hide a product, or archive old products.
---

# Shopify product catalogue

## One product, many variants
- One product per design. Colours and sizes are variants of an option named exactly `Color` / `Size` (the same spelling everywhere).
- Use one colour vocabulary across the store (`Burgundy`, never `Wine` on one product and `Burgundy` on another).
- Create only combinations that really exist. Keep handles and variant ids stable on updates.

## Photos and colours
- Each colour's main photo is linked to its variant (variant media), so selecting the colour shows it.
- Every photo's alt text is `<Product title> in <Colour>`. Themes can then group photos by colour, and the alt text also serves accessibility. Make sure it has no trailing whitespace.
- File names are product-specific and descriptive: `<product-slug>-<colour>.png`, `<product-slug>-<colour>-model.png`. Shopify reuses a Files entry with the same name, so a generic `pink.png` uploaded for two products can attach the wrong picture.
- Put the worn/model photo first when the theme leads with it; keep flat product photos consistent in framing and background.

## Types, tags, collections
- Product type = the shop category (one small fixed list, for example Jacket / Set / Knitwear). Validate it in import scripts.
- Tags: lower-case, specific words shoppers search (`bomber`, `suede`, `tunic`). Keep the word the type replaced as a tag so search still finds it.
- Smart collections built on type or tag fill themselves; manual collections are for curated edits.

## SEO
- Title tag about 50-60 characters: `<Title> - one size, <N> colours | <Shop>`.
- Description about 150 characters: what it is, one detail, delivery/payment promise.
- Set through `global.title_tag` and `global.description_tag` metafields or the SEO fields; script it so every product follows one pattern.

## Prices and stock
- A pricing rule (for example supplier cost x 2) lives in one place: the import script config, not hand-typed per product.
- Changing a rule later: list affected products with old and new prices, then apply with `productVariantsBulkUpdate`, then verify on the storefront.
- Track stock per variant, refuse overselling, and set a starting quantity on creation.

## Status
- Draft: hidden, editable, for products being prepared or paused. Active + published to Online Store: for sale. Archived: discontinued, kept for order history.
- Hiding a product is a status change, not a delete. Delete only on explicit request.

## After any bulk change
Print a summary (products, colours, prices, stock, status) and spot-check two products on the storefront (`/products/<handle>.js` and the product page).

## Common mistakes
- A separate product per colour without a reason.
- Generic image file names reused across products.
- Assuming Active means visible in the shop.
