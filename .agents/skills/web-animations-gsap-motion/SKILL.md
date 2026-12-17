---
name: web-animations-gsap-motion
description: JavaScript animation with the Web Animations API, GSAP (timelines, ScrollTrigger) and Motion. Use when CSS alone cannot express sequencing, springs, gestures or complex scroll choreography.
---
# JS animation
Order of preference: CSS, then Web Animations API, then Motion/GSAP.
- WAAPI: `el.animate(keyframes, options)`; keep the `Animation` object, call `.cancel()` / `.finish()` on cleanup; use the `.finished` promise.
- GSAP: timelines for sequencing, `stagger`, `ScrollTrigger`; wrap in `gsap.context()` and `revert()` on destroy. Check the current GSAP licence terms before shipping commercial code.
- Motion (motion.dev): springs, gestures, layout and scroll animations; import only what you use.
- Never animate layout properties in loops; batch reads and writes.
- Skip or simplify when `prefers-reduced-motion` is set.
