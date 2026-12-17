---
name: angular-zoneless-control-flow
description: Zoneless change detection and built-in template control flow in Angular. Use when migrating off ZoneJS, writing @if/@for/@switch/@defer templates, or debugging views that do not update.
---
# Zoneless + control flow
- Zoneless is the default from Angular 21; on older versions use `provideZonelessChangeDetection()`. Verify the project version.
- Angular learns of changes via signals, `markForCheck`, the async pipe, template events and `ChangeDetectorRef`. Do not rely on ZoneJS side effects (setTimeout, promises mutating plain fields).
- Plain mutable fields read in templates will not update: make them signals.
- Test third-party libraries for zoneless compatibility.
- Templates: use `@if / @else`, `@for (x of xs; track x.id)`, `@empty`, `@switch`. Always give `@for` a stable `track` (not `$index` for reorderable data).
- Use `@defer (on viewport | on interaction | on idle)` with `@placeholder` / `@loading` to cut initial JS.
- No expensive function calls in templates; use `computed()`.
- Migrate old `*ngIf` / `*ngFor` with `ng generate @angular/core:control-flow`.
