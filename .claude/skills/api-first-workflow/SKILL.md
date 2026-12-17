---
name: api-first-workflow
description: Use when building or fixing a screen that depends on a backend you can call (new step, screen, form, flow), especially when two actors are involved (one requests, another answers through other APIs, such as customer and admin, sender and receiver). Proves what the real API does before coding the UI, logs backend bugs as they appear, verifies in a real browser, then produces a workflow tree. Triggers on "API-first", "call the real API first", "log backend bugs", "workflow tree", "two sessions", "both sides of the flow".
---

# API-first workflow

**Prove what the backend really does before drawing or coding the screen.** Every new step, screen or fix follows this loop. The UI then matches the API instead of a guess. Use the dev backend `<backend>` only, never production. Never commit or push unless asked.

## Step 0: ask whether the step has two sides

Ask the user (and decide in the plan) whether one actor sends a request and a different actor answers it through other APIs.

- **One side:** one browser session is enough.
- **Two sides:** set up two sessions that really run together.
  - Two browsers or profiles, each signed in as its own role. **The user types the passwords**, never the agent. If the second role has no screen yet, drive its calls with a small script or HTTP client instead.
  - Plan the order in writing: who requests, who answers, which call each side makes at each moment.
  - While the requesting screen is open, the answering side makes its call, then reload or wait on the requesting screen and check what it shows (it may not refresh by itself: that is a finding).
  - A second agent gets only one side, the same plan, and a shared id plus `<run folder>` as the meeting point.

## The loop (one pass per step)

1. **Plan first, in writing.** What the step does, which endpoints it touches, who acts (`<actor A>`, `<actor B>`), what the screen shows for each answer. Ask the user every UI decision the design does not settle.
2. **Read the contract.** Fetch the backend OpenAPI document, earlier recordings in `<run folder>`, and the bug register for known behaviour on those endpoints, before probing by hand.
3. **Call the real API from every side.** Record the request and the response of every call, **including refusals** (400, 401, 403, 409, 422, 500).
4. **Compare with the plan.** Anything odd (wrong status class, a field that lies, a missing check, a refusal in the wrong place, a field the UI needs that does not exist) becomes a numbered `B-nn` row **at the moment it is seen**: what happened (exact request), what would be logical, evidence. Template: [references/bug-register.md](references/bug-register.md).
5. **Build the UI from the real responses.** Map each response and each error to a screen state. No fake data, no silent fallbacks (`?? ''`), every failed call shows the backend's real message, never fire `complete` after `error`. Where the backend cannot support a design (no endpoint, no field), hide or reword the block honestly and note the `B-nn`; never invent data.
6. **Follow the project's coding rules.** Read the project `AGENTS.md` and the matching skills before writing code.
7. **Verify in a real browser.** Typecheck and build first, then walk the screen: network calls, console, error states, the other language, a narrow width (375px), and an axe scan (WCAG A/AA). Answer the other side's call while the screen is open.
8. **Build the workflow tree, after the UI is verified.** Create or refresh the tree for this step from what was actually recorded: steps in order with the status after each call, every call tagged by actor, refusals with their `B-nn`, a time-ordered table (UTC, side, call, result), and each bug in plain words as **Does / Backend / Problem / Should**. Template: [references/workflow-tree.md](references/workflow-tree.md). Also update the plan's results table and the bug rows.
9. **Report faithfully.** What was run, what passed, what was not checked, what is still open. Do not claim a check passed unless it was run (see `verification-before-completion`).

## What every step's record contains

| Item | Where (`<docs>` = the project's docs folder) |
|---|---|
| The plan and the user's decisions | `<docs>/<step>-plan.md` |
| Every request and response, all actors, in time order | `<run folder>` |
| The call tree for the step (calls by actor, status after each) | `<docs>/workflow-tree.md` |
| Backend bugs, one row each, plain language | `<docs>/backend-issues.md` (explained in the tree file) |
| Front-end bugs found and fixed | results table in the plan |

## Checklist to paste into a step

- [ ] Asked: two sides (two sessions, one requests, the other answers)? If yes, both sessions set up and the call order planned
- [ ] Plan written, UI decisions asked
- [ ] OpenAPI and past runs read; known `B-nn` checked
- [ ] Calls from every actor recorded, refusals included
- [ ] Odd answers logged as `B-nn` at once
- [ ] UI states cover success, each refusal and the empty case (no fake data)
- [ ] Project coding rules followed (i18n, tokens, lint)
- [ ] Typecheck and build clean
- [ ] Browser walk: network, console, other language, 375px, axe
- [ ] Workflow tree created or refreshed after the UI verification
- [ ] Bug register and plan results updated
- [ ] Nothing committed or pushed unless asked
