---
name: shopify-storefront-ux
description: Designs and reviews Shopify storefront pages for phones first - homepage hero, product grid and cards, product page buy box, sticky add to cart, search, accessibility and Core Web Vitals. Use when the user says improve the product page, redesign the homepage, hero banner options, make it mobile friendly, the grid looks wrong, check the phone view, speed up the store, or shuffle products.
---

# Shopify storefront UX

Most shoppers arrive on a phone. Design and check at 375 px first, then tablet and desktop.

## Homepage
- Hero: one clear message about the products, one button, a photo that shows the product worn. Avoid slogans built around the brand name.
- Text never covers the subject: on phones stack the photo above a solid panel, or keep the subject in the half the text avoids. Offer a "photo focus" setting (`object-position`) so the merchant can re-crop.
- The hero image is the LCP element: `loading="eager"`, `fetchpriority="high"`, correct `sizes`, a fixed aspect ratio so nothing jumps.
- Showing every product on the homepage is fine for small catalogues (under about 50 pieces). To vary the order per visit, shuffle in JS (Liquid output is cached) and keep a product's colour cards together.

## Product grid and cards
- Two columns on phones, three or four on desktop. Equal card heights: fixed image aspect ratio, title clamped to two lines.
- Card: photo (a worn photo first, flat product photo on hover), title, colour, price, sale price when on sale. One clear action.
- One card per colour works well for fashion; group a product's colour cards together.

## Product page
- Buy box order: title, price, colour swatches, quantity, primary action, secondary action (wishlist), delivery / payment / returns facts.
- Swatches change the variant id, price, gallery lead image and URL together.
- Sticky bar on phones once the buy box scrolls away, driven by the same form state; respect `env(safe-area-inset-bottom)`.

## Accessibility
- Tap targets at least 44 x 44 px, including the logo link and icon buttons.
- Every icon button has an `aria-label`; the logo link has a visually hidden shop name.
- Visible focus styles; colour contrast 4.5:1 for text; `prefers-reduced-motion` respected.
- Alt text describes the product and colour.

## Performance
- Targets at the 75th percentile: LCP under 2.5 s, INP under 200 ms, CLS under 0.1.
- One deferred JS bundle; no library for what a few lines do. Fonts: two families, `font-display: swap`.
- Below-the-fold images lazy; widths/sizes sized to the real slot.

## Phone check (run it every time)
At 375 x 812 on home, collection, product, cart, search and one content page:
- `document.documentElement.scrollWidth - innerWidth` must be 0 (no sideways scroll).
- No broken images (`img.complete && img.naturalWidth === 0`).
- Interactive elements under 32 px tall are a bug.
- Screenshot the first screen of each page.

## Common mistakes
- Lazy-loading the hero or main product image.
- A sticky bar that adds a different variant from the main form.
- Checking only desktop.
