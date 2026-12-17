---
name: typescript-strict
description: Strict, safe TypeScript for front-end code. Use when typing APIs, models, generics, unions, or fixing type errors.
---
# Strict TypeScript
- `strict: true`; consider `noUncheckedIndexedAccess`, `noImplicitOverride`, `exactOptionalPropertyTypes` (do not force them onto an existing project without asking).
- No `any`; use `unknown` and narrow. No `as` casts or `!` to silence errors; validate external data at runtime (zod/valibot or hand-written guards).
- Model states with discriminated unions and exhaustive `switch` (a `never` check).
- `satisfies` to check without widening; `as const` for literals.
- Separate API DTO types from domain models when they differ.
- Keep generics simple and justified; prefer built-in utility types.
- Prefer `readonly` / immutable data for state.
