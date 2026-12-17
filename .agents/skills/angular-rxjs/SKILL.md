---
name: angular-rxjs
description: RxJS in Angular. Use when composing observables, choosing flattening operators, handling HTTP streams, subscriptions and cleanup, error handling, or interop with signals.
---
# RxJS in Angular
- Flattening: `switchMap` replaces the previous request (search, route params), `concatMap` keeps order, `mergeMap` runs concurrently, `exhaustMap` ignores new triggers while busy (submit buttons).
- Prefer declarative pipes with the `async` pipe or `toSignal()` over manual `subscribe()`.
- When you must subscribe: `takeUntilDestroyed()` (injection context or with `DestroyRef`).
- Handle errors where recovery is meaningful (`catchError` returning a fallback); never swallow silently.
- Share expensive streams with `shareReplay({ bufferSize: 1, refCount: true })`.
- Debounce user input (`debounceTime`, `distinctUntilChanged`) before HTTP.
- Use functional HTTP interceptors for auth, retries and error mapping.
- No nested subscribes. Do not expose Subjects publicly; expose `asObservable()` or a readonly signal.
