---
name: ui-states
description: How every screen, button and form must behave in each state - default, loading, empty, sending, success, error, disabled, read-only, waiting on someone else, refused, offline - and how to review a design for the states it forgot. Use when the user says loading state, skeleton, disabled while sending, double click, submit twice, error message, empty state, what should this button do while waiting, review the design states, or when building or reviewing any screen that calls an API.
---

# UI states: how a screen must behave

A design usually shows the happy path. The code must still answer every state below. When a state is not designed, build the plain version of it from this list and add it to "Designs to ask for"; never leave it undefined.

## 1. The state list (check every screen against it)
| State | Rule |
|---|---|
| Loading (first fetch) | Show a skeleton or spinner shaped like the content, with `aria-busy="true"`. Never a blank page, never the empty state. Show nothing clickable that needs the data. |
| Refreshing (data already shown) | Keep the old data visible, add a small inline busy hint. Do not blank the page. |
| Empty | Own text and a next action ("No students yet. Add a student"). Different from loading and from error. |
| Sending (a request is running) | The button that sent it is `disabled`, its label changes ("Saving…", "Sending…"), and every other control that would send the same or a conflicting request is disabled too. The form stays visible. |
| Success | Say what happened (toast or inline `role="status"`), update the screen from the server answer, close the dialog only after success. |
| Error | Show the backend's real message at the place of the action (`role="alert"`), keep what the user typed, re-enable the button so they can retry. Never `?? ''` or a generic "Something went wrong" when the server gave a reason. |
| Disabled (not allowed now) | Say why (text or `aria-describedby`), not just grey. Prefer hiding a move the backend will refuse; disable only when the user can make it possible. |
| Read-only | No inputs, no save button; show values as text. |
| Waiting on someone else | A status line that names who and what ("StudentGator is reviewing"), no action button that cannot work. |
| Refused / rejected | Show the reason and the next possible step (re-apply, ask a refund, message the team). |
| Offline / timeout | The error state, plus a retry. |
| Stale (changed by someone else) | A 409 means the screen is out of date: show the message and reload the data. |

## 2. Buttons that send a request
- One request at a time per action: disable on click, re-enable in `finalize`, whether it succeeded or failed.
- Use one shared `busy` signal (a counter, `running > 0`) in the store so every button of the screen reacts, not only the one clicked.
- Guard in code too (`if (busy()) return`): a disabled button does not stop a keyboard repeat or a second call from code.
- File pickers and drop zones are buttons: disable them while their upload runs.
- Do not debounce a request to hide double clicks; disabling is the fix.
- A disabled button needs a visible disabled style (see the project's rule: some projects force `opacity` with `!important`; check before relying on it) and still passes contrast.

## 3. Check before the call, not after the refusal
- If the backend refuses a move, upload or value in a way the client can predict (wrong status, past date, wrong type, empty file, too big, unchanged answer), refuse it in the client first with the same words the backend uses. Keep a table of allowed moves in a model file and test the UI against it.
- Still show the server's message if the call fails: the client check is a courtesy, the server stays the authority.

## 4. Forms
- Validate on blur and on submit; show one message per field, linked with `aria-describedby`; focus the first invalid field on submit.
- Trim text, mirror the server's max lengths (`maxlength`), block blank-only values.
- Do not submit an unchanged value when the server asked for a change.
- Unsaved changes: ask with a Stay/Leave popup through the route guard; no `beforeunload`.

## 5. Lists and tables
- Loading skeleton rows, empty state, error with retry, and "no results for this filter" (with a clear-filter action) are four different states.
- Search: no debounce when the project says so; cancel the previous request (`switchMap`), ignore an empty or too short query, and show the error instead of an empty list.

## 6. Dialogs
- Opening resets the form and the error. Close only on success. Escape and Cancel work while idle; while sending, Cancel is allowed but must not hide a running request without saying so.
- Focus moves into the dialog on open and back to the trigger on close.

## 7. Reviewing a design for states (do this before coding)
For every frame list: which of the section 1 states are drawn, which are not, and which button sends a request. Write the gaps as "Designs to ask for". Do not ask for pixel changes; ask for content and states. A frame with a request-sending button and no "sending" or error state is incomplete.

## 8. Prove it
- Run the screen against the real API and force each state: slow network (throttle), error (a refused call), empty data, a second click while sending.
- Read the screen with the accessibility tree: busy, alert and status roles are present.
- Say which states you checked and which you could not.
