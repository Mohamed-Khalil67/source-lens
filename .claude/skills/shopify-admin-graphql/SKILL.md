---
name: shopify-admin-graphql
description: Reads and changes Shopify store data through the Admin GraphQL API with `shopify store execute` or an app - products with productSet, media via staged uploads, variant bulk updates, inventory with inventorySetQuantities and idempotency keys, metafields, collections, files, pagination and userErrors. Use when the user says create products, upload images, bulk update prices, set stock, add metafields, create a collection, run a GraphQL mutation, or sync the catalogue.
---

# Shopify Admin GraphQL

## Running queries from a terminal
```bash
shopify store execute -s <shop>.myshopify.com --query-file q.graphql --variable-file v.json --json            # read
shopify store execute -s <shop>.myshopify.com --query-file q.graphql --variable-file v.json --json --allow-mutations   # write
```
- Write the query and variables to files; inline shell quoting breaks on `$` and quotes.
- The CLI prints progress lines before the JSON. Parse from the first line that starts with `{`.
- Wrap it in a small Node helper (`gql(query, variables)`) and reuse it in every script; scripts default to a dry run and need `--apply` to write.

## Before any mutation
- Read the records first and print what will change (old → new). Ask before changing more than the user named.
- Check the schema for your API version when a field is unfamiliar (introspection or the docs); fields and required arguments change between versions.

## Every mutation
- Select `userErrors { field message }` (media: `mediaUserErrors`) and treat any entry as failure. HTTP 200 does not mean success.
- Paginate with `pageInfo { hasNextPage endCursor }`; do not assume `first: 50` saw everything.

## Products and variants
- `productSet` creates or replaces a product with options, variants and files in one call. Lists you send replace the existing ones; for small edits use `productUpdate` and `productVariantsBulkUpdate`.
- Publish to a sales channel separately: find the Online Store publication id, then `publishablePublish`. Active does not mean published.
- Prices: `productVariantsBulkUpdate(productId, variants: [{ id, price }])`.

## Media
1. `stagedUploadsCreate` (resource `IMAGE` for product media, `FILE` for Files), POST the bytes with the returned parameters.
2. Attach: product media through `productSet`/`productUpdate` files or `productCreateMedia`; library files through `fileCreate`.
3. Poll the media `status` until `READY` before linking it to a variant (`productVariantAppendMedia`; detach the old one with `productVariantDetachMedia`).
- **Trim every string you send.** Values built from Windows text files carry `\r`; an alt text ending in `\r` looks right in admin but breaks theme logic that matches on it. Fix with `productUpdateMedia` and a trimmed alt.

## Inventory
- Tracking and overselling are variant fields: `productVariantsBulkUpdate` with `inventoryPolicy: DENY` and `inventoryItem: { tracked: true }`.
- `inventorySetQuantities` sets absolute counts. Recent API versions require `changeFromQuantity` per row (send `null` to skip the compare) and an `@idempotent(key: $key)` directive **on the mutation field**, not the operation:
  ```graphql
  mutation($i: InventorySetQuantitiesInput!, $k: String!) {
    inventorySetQuantities(input: $i) @idempotent(key: $k) { userErrors { message } }
  }
  ```
- One key per logical operation; reuse it only to retry that same operation. A reused key with different input is rejected.

## Collections, metafields, files
- Smart collection: `collectionCreate` with `ruleSet { appliedDisjunctively: false, rules: [{ column: TYPE, relation: EQUALS, condition: "Jacket" }] }`, then publish it.
- Metafields: `metafieldsSet` with owner GID, namespace, key, type and string value. SEO title/description are `global.title_tag` / `global.description_tag` on the product.
- Some scopes are not granted to the CLI app (for example `menus`); report it instead of working around it.

## Verify on the storefront
- `GET /products/<handle>.js` shows price, variants and media alts as customers get them. Some stores block `/products.json`; use per-product `.js`.
- Listings (collections, search) can lag a few minutes after media changes; product pages update first.

## Common mistakes
- Treating a 200 response as success without reading `userErrors`.
- Sending a partial variant list to `productSet` and deleting the rest.
- New idempotency key on each retry of an ambiguous inventory write.
