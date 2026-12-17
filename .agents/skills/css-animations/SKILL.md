---
name: css-animations
description: CSS transitions, keyframes, easing, @starting-style and performance/accessibility of motion. Use for hover/focus states, entrance effects, loaders and micro-interactions.
---
# CSS animations
- Transitions for state changes; `@keyframes` for repeated or multi-step sequences.
- Animate `transform` and `opacity` (compositor-friendly). Avoid animating width/height/top/left; for height use `grid-template-rows: 0fr -> 1fr` or `interpolate-size: allow-keywords`.
- `@starting-style` for entry animations on `display`/popover/dialog elements; `transition-behavior: allow-discrete` for display toggling.
- Use easing and duration tokens (`--ease-out: cubic-bezier(.22, 1, .36, 1)`).
- `will-change` sparingly and only temporarily.
- Always honor `prefers-reduced-motion: reduce` (remove movement, keep fades and state cues).
- Never convey essential information by motion alone.
