# Backend bug register: template

One file per project (`<docs>/backend-issues.md`). Rule: whenever a call shows the backend doing something that does not make sense, add a row **at the time it is seen**, with the request that proved it. The file is for the backend team.

Severity: **High** blocks or misleads the UI, or is a security/privacy risk. **Medium** the UI can work around it but should not have to. **Low** naming or tidiness.

| # | Sev | Area | What happens | What would be logical | Evidence | State |
|---|---|---|---|---|---|---|
| B-01 | High | Sign-in | A wrong password and an unknown email both answer 404 "user not found" | 401 for bad credentials | `<run folder>/<file>`, call 3 | Open |
| B-02 | Medium | Errors | A body validation error answers 409, not 400/422 | 4xx class that matches the fault | `<run folder>/<file>`, call 7 | Open |
| B-03 | Low | Naming | Field `stat` holds the status | `status` | OpenAPI schema `<Name>` | Fixed (date) |

Rules: numbers never reused, never renumbered. State is Open, Fixed (with the date it was seen fixed), or Won't fix (with who decided). Re-test a Fixed row before relying on it. Keep "What happens" factual: the exact request and the exact answer, not a guess about the cause.
