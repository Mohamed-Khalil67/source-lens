---
name: view-transitions-scroll-driven
description: View Transitions API and CSS scroll-driven animations (scroll()/view() timelines, animation-timeline). Use for page/state transitions and scroll-linked effects.
---
# View Transitions and scroll-driven animations
- Same-document: `document.startViewTransition(() => update())`; cross-document: `@view-transition { navigation: auto; }`. Name shared elements with `view-transition-name` (unique per page).
- Style with `::view-transition-old(name)` / `::view-transition-new(name)`. Feature-detect and fall back to instant updates.
- Scroll-driven (progress tied to scroll position): `animation-timeline: scroll()` or `view()`, with `animation-range`. Scroll-triggered (scroll starts a timed animation) is different; use IntersectionObserver for that.
- Prefer CSS over JS scroll listeners; wrap in `@supports (animation-timeline: scroll())`.
- Respect reduced motion; do not hijack scroll or hide content behind animations.
