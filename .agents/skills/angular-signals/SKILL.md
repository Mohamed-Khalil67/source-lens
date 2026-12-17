---
name: angular-signals
description: Modern Angular reactivity with signals. Use when writing component state, computed/derived values, effects, linkedSignal, input()/model()/output(), signal queries, resource/rxResource/httpResource, or converting between RxJS and signals (toSignal/toObservable).
---
# Angular signals
Check the installed Angular version first; only use APIs that exist in it.
- Standalone components only; no NgModules for new code. Use `inject()` over constructor injection.
- `signal()` = writable local state. `computed()` = derived state (never duplicate derived data in a second signal). `linkedSignal()` = writable state reset by another source.
- `effect()` is only for syncing with non-reactive things (DOM, storage, logging). Never use it to set other signals.
- Use `input()`, `input.required()`, `model()`, `output()`, `viewChild()`/`contentChild()` signal APIs instead of decorators.
- Async data: `resource()` / `rxResource()` / `httpResource()`; always render loading, error, empty and success states.
- Signals for synchronous UI state, RxJS for event streams over time. Bridge with `toSignal()` / `toObservable()`; they are not interchangeable.
- Use `ChangeDetectionStrategy.OnPush` where zone-based change detection is still in use.
- Update immutably: `set()` / `update()` with new objects/arrays.
