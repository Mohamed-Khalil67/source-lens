---
name: angular-animations
description: Animating Angular apps. Use for enter/leave animations, route transitions, list animations, or migrating from the deprecated @angular/animations package.
---
# Angular animations
- `@angular/animations` is deprecated (20.2, removal planned for v23). Do not use it in new code.
- Use native CSS plus `animate.enter` and `animate.leave` (class or event binding). With an event handler, call `event.animationComplete()` when done.
- Route transitions: router `withViewTransitions()`.
- Animate only `transform` and `opacity`. Keep UI feedback durations around 150-400ms.
- Wrap motion in `@media (prefers-reduced-motion: no-preference)` or provide a reduced alternative.
- Complex timelines and scroll sequences: GSAP, created in `afterNextRender` and cleaned up with `DestroyRef` / `gsap.context().revert()`.
