---
name: angular-feature-architecture
description: >-
  Folder architecture for a large Angular feature area such as a portal, dashboard or multi-flow product (core, features, layouts, shared; pages, components and kind folders inside each feature). Use when the user says where should this go, add a page or feature, new flow, new area, restructure the folders, move files, add a store, api, dto or guard, or when you add routes to a lazy feature. Includes a real worked example (the StudentGator subagents portal) in references/.
---

# Angular feature architecture

How a big feature area is laid out. It builds on [angular-component-standards](../angular-component-standards/SKILL.md): that skill says what one component folder and one kind folder look like; this one says where they sit. The project's own AGENTS.md wins on any conflict. A full real tree: [references/subagents-example.md](references/subagents-example.md).

## 1. The four top-level folders
```
features/<area>/
├── <area>.routes.ts   one exported Routes array, lazy-loaded from app.routes.ts with one loadChildren
├── core/              used by every feature in the area: auth api/dtos/guards/services, status and claims models
├── features/          one folder per thing the user sees (auth, onboarding, home, students, inbox, settings...)
├── layouts/           shells that hold a router-outlet: main (sidebar + header), auth, wizard
└── shared/            reused by 2+ features: components/, models/, services/, stores/, styles/
```
- `core` never imports from `features`. `features` import from `core` and `shared`. A feature never imports another feature's `components/`; if two need it, move it to `shared/components/`.
- Prefix every file and selector with the area (`subagent-...`) so search finds it and Bootstrap or UI-library classes cannot collide.

## 2. Inside one feature folder
```
features/<name>/
├── pages/<page>/        routed components, one folder each (.ts .html .scss)
├── components/<part>/   everything a page is built from, one folder each
├── stores/  services/  api/  dtos/  guards/  models/  utils/  constants/  styles/
```
- Create a kind folder only when the feature has a file of that kind. Single files stay flat in their kind folder (`stores/x.store.ts`), never in a folder of their own. Only components get a folder.
- A big feature may nest a sub-feature with the same shape (`students/add-student/`, `students/student-case/`). Nest when a sub-flow has its own store and routes; do not nest for tidiness.
- Shared stylesheets for a feature live in its `styles/` and are listed in `styleUrls`.
- Per-state UI (a status with a different panel each) goes in `components/states/<state>/`, one component per state, switched by one page.

## 3. Data flow (who may call whom)
`page -> store -> api -> HTTP`; a component only gets `input()`s and emits `output()`s.
- `api/*.api.ts`: HTTP only; takes and returns DTOs.
- `dtos/*.dto.ts`: wire shapes. `models/*.model.ts`: what the UI uses. Map one to the other in the api or a service so a backend change touches one file.
- `stores/*.store.ts`: signals and UI state; call the api; never call HTTP or `localStorage` directly.
- `services/`: stateless logic and mappers. `utils/`: pure functions.
- Mark every placeholder that waits on the backend `TODO(api)`; placeholders that persist use one key prefix (`sg_<area>_*`).

## 4. Routes and access
- One `<area>.routes.ts`; every page is `loadComponent`; the area is `loadChildren` from `app.routes.ts`, declared before the catch-all.
- Guards are functions in the `guards/` folder of the feature they protect (area-wide ones in `core/auth/guards/`). Wizards get a step guard plus a "submitted" guard; the portal gets one status-driven guard.
- Give every route a `title`. Use `canDeactivate` for forms with unsaved changes.
- Translations: one Transloco scope per area (`provideTranslocoScope('<area>')`), strings in `public/i18n/<area>/{en,fr}.json`, every new string in both files. Skip this if the project does not use Transloco.

## 5. Where does X go? (decide in this order)
| You add | Put it in |
|---|---|
| A routed screen | `features/<name>/pages/<page>/` and a `loadComponent` route |
| A piece of a screen | `features/<name>/components/<part>/`; `shared/components/` if a second feature needs it |
| State for one screen or flow | `features/<name>/stores/` |
| A backend call | `features/<name>/api/` (+ `dtos/`, mapped into `models/`) |
| A rule that decides access | `guards/` of that feature, or `core/auth/guards/` |
| Sidebar, header, page frame | `layouts/<name>-layout/` |
| A type, union or constant used by 2+ features | `shared/models/` |
| Something no feature needs yet | Keep it in the feature that uses it; promote later |

## 6. Before you finish
- No file outside the layout above; no `data-access/`, `utils.ts`, `helpers.ts` or loose store in a feature root.
- Imports point inward only (feature -> core/shared), and the new lazy route loads.
- Run the project's `ng build`; moved files break relative imports.
