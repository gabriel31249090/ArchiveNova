# Author workspace — private session isolation

Environment: local compiled QA, fictional accounts only. No production or hosted QA writes.

## Baseline
Five independently reproduced browser regressions: the Writer start, My Works, Creator Studio, Work Manager and Beta Reader kept private data from the previous account after an account change in the same tab.

## Corrections
- Verified account and route identity scopes the entire private author surface. Changing account or signing out unmounts old data, forms, modals and feedback drafts.
- Private RPCs pin the verified user's bearer for the request; older callbacks and responses cannot update the new account. The database remains the authority for access.
- Work Manager verifies the exact work and owner before loading chapters; chapter rows are constrained to the requested work. Mutations and confirmation dialogs are bound to the current viewer and route, including reorder.
- Creator Studio and My Works filter owner-specific results; the viewer and route guard rename, duplicate and delete actions, and late responses cannot navigate the next session.
- Beta reader preview, claim and feedback use the verified viewer and current invitation. Local feedback state is separate per chapter and is discarded on account change.
- Anonymous legacy local draft contents are not silently imported into a signed-in cloud account. A new draft starts blank; importing the local copy requires an explicit confirmation. The original browser copy is retained unless the same verified owner receives a valid creation receipt for exactly that snapshot. Existing cloud drafts are unchanged.

## QA evidence
- 5 baseline reproductions.
- 43 isolated Chromium assertions at 320, 390 and 1366px: all five surfaces, account switches, sign-out, pending modal and feedback isolation, delayed old read, no unexpected writes, new blank draft and deliberate local import.
- TypeScript and production-mode local build passed.
- Existing browser regression suites: 35 writer session/mirror, 33 autosave, 46 publication, 60 visible search and 72 navigation/template assertions (246 total). All passed.

## Follow-up — analytics, comments, scheduling, history
Four additional baseline browser regressions reproduced: private analytics, author comments, chapter version history, and scheduled chapter fields remained visible after an account change. All four now use the viewer/route-scoped session and pinned verified bearer. Schedule and version history check the actual work owner *before* querying chapter records or history; server policies still enforce ownership. Pending restore confirmation, scheduling input and comment drafts cannot transfer into another account. A single comment reply/restore/schedule operation is permitted at a time, and delayed reply completion cannot overwrite another user's new draft. Date input minimum uses local time rather than UTC, and invalid/past times are rejected before requesting scheduling.
49 new synthetic Chromium assertions across 320/390/1366 px, including the original-work ownership gates, logout, pending confirmation, delayed read/write, valid owner restore and schedule conversion. TypeScript and build passed; no real work was edited or scheduled.

## Existing direct-support configuration
Two additional baseline observations: old account's PIX field and administration form remained visible after a switch. Verified viewer scopes the creator and project settings; creator save pins the bearer and exact account, project save independently verifies active administrator role, and focus revokes an expired admin editor. Existing support options are preserved, no payment processor or new monetization was activated. 15 fictional browser assertions across 320/390/1366 px (including role demotion and saving a disabled fictional setting), plus 92 earlier author regressions passed. No real financial data.
