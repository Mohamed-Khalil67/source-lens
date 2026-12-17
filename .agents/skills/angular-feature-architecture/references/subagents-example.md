# Worked example: StudentGator `subagents` portal

The partner (subagent) portal of the StudentGator web app, `src/app/features/subagents/`, mounted at `/subagents` (Angular 19, Transloco scope `subagents`, Bootstrap and CoreUI are global). About 100 components, 9 stores, 16 models. This is the layout the skill describes, as built.

```
features/subagents/
├── subagents.routes.ts            SUBAGENT_ROUTES: login, forgot/reset password, apply (wizard), signed-in portal
├── core/
│   ├── auth/  api/ dtos/ guards/ services/   subagent-auth.api, subagent-guest and subagent-portal guards, session service
│   └── models/                    subagent-claims.model, subagent-status.model
├── features/
│   ├── auth/         pages/                                                    login, forgot-password, reset-password
│   ├── application/  pages/ components/ guards/ models/ services/ stores/      4-step sign-up wizard + "sent"
│   ├── onboarding/   pages/ components/(states/) models/ stores/ styles/       one page, one component per status
│   ├── home/         pages/ components/ models/ stores/ styles/                dashboard, needs-you, activity
│   ├── students/
│   │   ├── pages/ components/                                                  list, student page, drafts table
│   │   ├── add-student/   pages/ components/ models/ services/ stores/ styles/  add-a-student wizard (steps as pages)
│   │   └── student-case/  api/ components/ constants/ models/ services/ stores/ styles/ utils/   one student's case
│   ├── programs/     pages/ models/ stores/                                    catalog and program page
│   ├── inbox/        pages/ components/ models/ stores/ utils/                 chat with the account manager
│   ├── commission/   pages/ components/                                        commission page + drawer
│   └── settings/     pages/ components/ guards/ models/ stores/ styles/        profile, notifications, security, contract
├── layouts/   subagent-application-layout, subagent-main-layout, subagent-sidebar-layout
└── shared/    components/ (auth-shell, modal, toast, icon, page-head, switch, password-input, ...) models/ services/ stores/ styles/
```

## Choices worth copying
- Folders are named after what the user sees (`students`, `inbox`), not after technical layers.
- Every component folder holds `.component.ts/.html/.scss`; every component class is prefixed with the area.
- Each wizard step is its own routed page with a step guard, so reload and Back work and each step is a lazy chunk.
- Onboarding switches panels by partner status: `components/states/subagent-<status>-state/`, one page chooses which to show.
- Stores sit next to the page that owns them. Cross-page stores (onboarding, student case, saved programs, student draft) stay in their feature's `stores/`.
- The wire shape of the sign-in call is a DTO in `core/auth/dtos/`, mapped to `core/models/`; placeholder data persists in `localStorage` under `sg_subagent_*` until the backend exists.

## Not built / open
No Operations (admin) area, no mobile-specific components, endpoint prefix not settled. Ask the owner before starting any of them.
