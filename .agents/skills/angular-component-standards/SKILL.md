---
name: angular-component-standards
description: >-
  Mandatory Angular component standards. ALWAYS load this skill before ANY Angular component work - creating, generating (ng g c), editing, moving, renaming, splitting, refactoring, reviewing or fixing a component, its .component.ts, .component.html, .component.scss or .component.spec.ts, selectors, templates, styles, inputs, outputs, signals, forms, pages, dialogs, widgets or routes. Defines the one-folder-per-component layout (three files, templateUrl and styleUrl, no inline template or styles), feature-based organisation, modern Angular 19+ rules, accessibility and the build check. Applies even to one-line edits and to existing components.
---

# Angular component standards

These rules are mandatory for every Angular component task, however small. Apply them before, during and after the work. The project's own AGENTS.md or CLAUDE.md wins on any direct conflict. Long examples: [references/implementation.md](references/implementation.md).

## 1. Layout: one folder per component
- Put EVERY component in its own folder named after it (kebab-case, without `.component`).
- The folder holds exactly three files with the same base name: `<name>.component.ts`, `<name>.component.html`, `<name>.component.scss`.
- Reference them with `templateUrl` and `styleUrl` (or `styleUrls`) using relative paths.
- NEVER use inline `template:` or `styles:`, not even for tiny components.
- Only exception: a component with no styles of its own has no scss file. Never keep an empty scss.
- Put `<name>.component.spec.ts` beside them when tests are written.
- If a component has both `styleUrl` and `styleUrls`, merge them into one `styleUrls` array.
- Never put services, stores, models, guards, DTOs, directives or pipes inside a component folder.

## 2. Generate and name
- Prefer the CLI: `ng g c <feature-path>/<name>` (the project is set to scss). Check the generated files match section 1 before writing logic; fix them if not.
- kebab-case folders, files and selectors; selector prefix `app-`; class name PascalCase ending in `Component`.
- Keep the suffix convention already used nearby (`-page`, `-dialog`, `-card`).

## 3. Organise by feature, with one folder per kind
- Group closely related files in the feature folder; one concept per file; tests next to the code; hyphenated names matching the class; no `utils.ts`, `helpers.ts`, `common.ts`.
- Each feature groups non-component code by kind, in folders created only when needed, with CLI-style suffixes:
  - `stores/*.store.ts`, `services/*.service.ts`, `api/*.api.ts` (HTTP clients)
  - `guards/*.guard.ts`, `resolvers/*.resolver.ts`, `interceptors/*.interceptor.ts`
  - `directives/*.directive.ts`, `pipes/*.pipe.ts`
  - `models/*.model.ts` (types, constants, small pure helpers; replaces `domain/`)
  - `dtos/*.dto.ts` (wire shapes; replaces `wire/` and `data-access/`)
  - `utils/*.util.ts`, `constants/*.constants.ts`
- Single-file concepts stay flat inside their kind folder: no per-file folders. Only components get their own folder.
- NEVER use a catch-all `data-access/` folder, and no loose store or service files in a feature root.
- Shared stylesheets live in a `styles/` folder next to the components that use them and are referenced through `styleUrls`.
- After moving files, rebuild with `ng build` to catch broken relative imports.
- Follow https://angular.dev/style-guide unless this skill says otherwise.

## 4. Modern Angular (19+)
- Standalone by default: NEVER write `standalone: true`.
- State with `signal`, `computed`, `linkedSignal`; update with `set`/`update`, never `mutate`.
- `input()`, `input.required()`, `output()`, `model()` instead of decorators.
- `host: {}` instead of `@HostBinding` / `@HostListener`.
- `inject()` instead of constructor injection.
- Native `@if` / `@for` (always with `track`) / `@switch`; never `*ngIf`, `*ngFor`, `*ngSwitch`.
- `class` and `style` bindings instead of `ngClass` / `ngStyle`.
- NEVER import `CommonModule`; import only the pipes and directives the template uses.
- `NgOptimizedImage` for static images (not for inline base64).
- Lazy-load feature routes (`loadComponent` / `loadChildren`).
- Signal Forms (`@angular/forms/signals`) for new forms when the Angular version has them, otherwise Reactive Forms.
- Strict TypeScript; no `any` (use `unknown` and narrow).

## 5. Accessibility (WCAG AA, must pass AXE)
- Semantic HTML and native controls first; ARIA only when native semantics are not enough.
- Every control has an accessible name and a label; errors are announced.
- Keyboard operable, visible focus, logical tab order, managed focus for dialogs and route changes.
- Meet AA contrast. Run axe on the affected UI when it can be rendered.

## 6. Gotchas
- Global Bootstrap styles hit generic class names such as `.row` and `.btn`: use component-specific class names.
- Never build a local calendar date with `new Date().toISOString().slice(0, 10)`; UTC shifts it by a day. Use local year, month and day.
- After moving or renaming files, fix every relative import, route, `templateUrl`, `styleUrls` and spec.

## 7. Before you finish (run every item)
- [ ] Own folder; three matching files; `templateUrl` + `styleUrl(s)`; no inline template or styles; no empty scss.
- [ ] Names, selector prefix, class name and suffix are correct.
- [ ] Feature-based placement; non-component code in its kind folder (`stores/`, `services/`, `api/`, `guards/`, `resolvers/`, `interceptors/`, `directives/`, `pipes/`, `models/`, `dtos/`, `utils/`, `constants/`) with the right suffix; no `data-access/`; nothing loose in the feature root.
- [ ] Section 4 rules hold: no `standalone: true`, `*ngIf`, `ngClass`, `CommonModule`, `@HostBinding`, constructor injection or `any`.
- [ ] Accessibility checked.
- [ ] After ANY structural change (new, moved, renamed or split component), build: `npx ng build --configuration development --output-path <scratch-dir>`; fix what it reports and rebuild.
- [ ] Say what you ran. Never claim the build or tests passed without running them; report anything you could not check.
