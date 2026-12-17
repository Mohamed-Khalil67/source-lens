---
name: shopify-cart-and-checkout
description: Builds and fixes Shopify cart behaviour with the Ajax Cart API - product forms and variant ids, add/change/clear, quantity steppers with debouncing, cart badge and cart page updates, clear cart, and Buy now buttons that keep the existing cart and go to checkout. Use when the user says add to cart, buy now, cart count not updating, quantity stepper, clear the cart, cart drawer, or redirect to checkout.
---

# Shopify cart and checkout

## Endpoints (prefix with `window.Shopify.routes.root`)
| Need | Call |
|---|---|
| Read the cart | `GET cart.js` |
| Add a variant | `POST cart/add.js` `{ id: <variantId>, quantity }` |
| Set a line's quantity (0 removes) | `POST cart/change.js` `{ id: <line key or variant id>, quantity }` |
| Empty the cart | `POST cart/clear.js` |
| Go to checkout | `location.href = root + 'checkout'` |

Send JSON with `Content-Type: application/json` and `Accept: application/json`. A non-2xx answer carries `{ description }` (for example not enough stock); show it.

## Product form
- Keep Shopify's `{% form 'product', product %}` with a hidden or select `name="id"` holding the **variant** id, so the page works without JS.
- When the colour or size changes, update that id, the price, the media and the URL (`?variant=`) together.

## Quantity steppers
- Keep two numbers: what the cart really holds and what the stepper shows. Taps change the shown number at once; send one request 250-400 ms after the last tap.
- Use `cart/add.js` when the line does not exist yet, `cart/change.js` when it does. Then re-read `cart.js` and repaint from it; the cart is the truth.
- Ignore late answers: keep a request counter and apply a response only if it is the latest.
- Disable `+` at the stock limit when the variant tracks stock and refuses overselling (pass stock per variant in a `data-` attribute).

## Buy now
1. Work out the target quantity: the stepper's number, or 1 if it shows 0, capped at stock.
2. If the cart already holds that many, go to checkout. Otherwise add or change the line and wait for success.
3. `location.href = root + 'checkout'`. The checkout receives the **whole** cart, so other items stay. Never clear the cart for Buy now.
4. Disable the button while it works; re-enable on `pageshow` with `persisted` (the back button restores the page from cache).

## Badge and other views
- After every change, update the header badge from `cart.item_count`. One shared helper (`window.Theme.updateBadge(n)`) instead of each feature writing the DOM.
- Cart page: after a change, repaint line prices and totals from the returned cart; if `item_count` is 0, reload to show the empty state.
- Clear cart: `POST cart/clear.js`, then reload. No confirm dialog needed unless the owner wants one.

## Testing
- Start from a known cart (`cart/clear.js`, then add items), run the flow, read `cart.js` or the checkout's item count and total, then clear the test cart.
- Test: 0 in bag + Buy now, stepper at 3 + Buy now, out-of-stock variant, double tap.

## Common mistakes
- Sending a product id instead of a variant id.
- Writing the badge count by hand instead of from the cart response.
- Redirecting to checkout before the add request finished.
