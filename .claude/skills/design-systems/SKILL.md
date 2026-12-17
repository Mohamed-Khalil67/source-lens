---
name: design-systems
description: Design systems and component API design - tokens, theming, composition, Storybook, versioning. Use when building reusable UI components or a component library.
---
# Design systems
- Layers: tokens, primitives, components, patterns. Semantic tokens drive themes (light/dark via custom properties, `prefers-color-scheme`, `light-dark()`).
- Small, predictable component APIs; compose with content projection/slots instead of many boolean flags.
- Accessibility is part of the contract (keyboard, focus, ARIA); build on Angular CDK or headless primitives.
- Document each component in Storybook with states, usage and do/don't; add interaction, a11y and visual-regression tests.
- Support RTL via logical properties and responsive behavior via container queries.
- Semantic versioning, deprecation notices, changelog.
