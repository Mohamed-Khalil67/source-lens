---
name: angular-ssr-hydration
description: Angular SSR, prerendering, hydration, incremental hydration and server routes. Use when enabling SSR, fixing hydration mismatches, using browser-only APIs, or setting SEO metadata.
---
# Angular SSR
- Use `provideClientHydration()` (plus `withIncrementalHydration()` with `@defer (hydrate on ...)`).
- Never touch `window`, `document` or `localStorage` directly in shared code; use `inject(DOCUMENT)`, `isPlatformBrowser`, or `afterNextRender()` / `afterEveryRender()`.
- Hydration mismatches: avoid random or time-based output during render, avoid manual DOM manipulation, keep valid HTML nesting.
- HTTP transfer cache is automatic with `HttpClient`; avoid duplicate requests after hydration.
- Choose the render mode per route (Server / Prerender / Client) in the server routes config.
- Set title, meta description, canonical and Open Graph via the `Title` / `Meta` services.
- Never leak secrets into the client bundle or transferred state.
