# Workflow tree: template

Written **after** the UI of the step is verified, from what was actually recorded (never from the plan). One file per project (`<docs>/workflow-tree.md`), one section per step.

Legend line at the top: **A** = `<actor A>` call, **B** = `<actor B>` call, `->` = what the next screen shows, **B-nn** = backend bug on that call. (Rename the tags to the real actors, but keep one letter each.)

## 1. The tree

```
STEP NAME (status the backend reports in brackets)

0  Start                                              [Draft]
|  A  POST   /<path>                create          -> 200 "Saved", next screen   B-01
|  A  PATCH  /<path>/{id}           edit fields
|
1  Submit                                             [New]
|  A  POST   /<path>/{id}/submit
|            409 if <rule> (first time it is checked)                             B-02
|
2  Other side answers                                 [Under review -> Approved]
|  B  POST   /<other-path>/{id}/approve               -> "Approved" on A's screen
|  |
|  +-- refusal branch
|      B  POST /<other-path>/{id}/reject  message     -> "Changes needed"          B-03
|      A  fixes and submits again                     -> "In review"
```

One line per call: actor tag, method, path, what it does, `->` what the next screen showed, then the `B-nn`. Refusals (400, 401, 409) sit on the call that triggers them.

## 2. Time-ordered table of the run

| UTC | Side | Call | Result |
|---|---|---|---|
| 09:41:02 | A | `POST /<path>` | 200, status Draft |
| 09:41:40 | B | `POST /<other-path>/{id}/approve` | 409 "<message>" (B-02) |

## 3. The bugs of the step in plain words

For each `B-nn` touched by the step, four short lines:

- **Does:** what the user is trying to do.
- **Backend:** what the backend answered.
- **Problem:** why that is wrong or misleading.
- **Should:** what it should answer instead.

Link the evidence in `<run folder>` at the top of the file.
