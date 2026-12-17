---
name: modern-css
description: Modern CSS - Grid/Flexbox, container queries, cascade layers, nesting, custom properties, :has(), clamp(), logical properties, color-mix/oklch, responsive design. Use for any styling or layout work.
---
# Modern CSS
- Grid for 2D layout, Flexbox for 1D; `subgrid` for aligned nested grids; `gap` over margins.
- Components respond to their container: `container-type: inline-size` + `@container`. Viewport media queries only for page-level layout.
- Order styles with `@layer reset, tokens, base, components, utilities;` instead of raising specificity. Avoid `!important`.
- Tokens as custom properties (semantic: `--color-surface`, not `--blue-500` inside components); register typed ones with `@property`.
- Native nesting (max about 3 levels). Selectors: `:is() :where() :has() :not()`, `:focus-visible`.
- Fluid sizing: `clamp()`, `min()`, `max()`, `aspect-ratio`, logical properties (`margin-inline`, `padding-block`), `dvh` units.
- Colors: `oklch()`, `color-mix()`, `light-dark()`; typography: `text-wrap: balance | pretty`.
- Mobile-first, content-driven breakpoints. Check browser support (Baseline / caniuse) before using new features; add `@supports` fallbacks.
- Performance: `content-visibility: auto`, `contain`. Keep selectors shallow.
