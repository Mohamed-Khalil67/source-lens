---
name: core-web-vitals
description: Front-end performance and Core Web Vitals (LCP, INP, CLS), bundle size, images, fonts, loading. Use when auditing or improving speed.
---
# Core Web Vitals
Targets at p75: LCP <= 2.5s, INP <= 200ms, CLS <= 0.1. Measure first (Lighthouse/DevTools for lab data, CrUX/RUM for field data); verify after.
- LCP: prioritize the hero image (`fetchpriority="high"`), never lazy-load it; cut render-blocking CSS/JS; SSR/prerender.
- INP: break up long tasks, defer non-critical JS, avoid heavy handlers, move CPU work to workers.
- CLS: set width/height or `aspect-ratio` on media, reserve space for embeds, `font-display` plus size-adjusted fallbacks.
- Bundles: lazy routes, `@defer`, dynamic `import()`, no whole-library imports, budgets in CI.
- Images: AVIF/WebP, `srcset`/`sizes`, `NgOptimizedImage` in Angular.
- Caching: long-lived hashed assets, compression, CDN.
