# Library / Studio — private viewer lifecycle

Development only. No hosted migrations, deploy or data changes.
Before: personal library, Studio private group list and unmanaged confirmation/drafts persisted when switching to a second fictional account in the same browser tab (4 baseline assertions).
After: a reusable viewer generation invalidates the prior account synchronously. A keyed session remounts account-owned tabs, forms, private list rows and pending confirmations. Initial loads verify the account and abort old reads, clear results on failure, reject stale callbacks and mutations, and verify owner and requested ID on each group management read. Auth callbacks perform no nested auth network calls. Mutations are serialized per view, verify account again before dispatch and discard completions if the account or route changed. The database remains the access-control authority.

Local browser: 45 assertions across 320/390/1366 px, three private surfaces, all 3 group types, logout, switch back, delayed list and creation response, deletion confirmation cancellation without dispatch, and preservation of the second account's unsent text and switch during delayed identity verification. Existing role/viewport regression passed 39 assertions.
TypeScript and Next.js build passed.
All private reads and mutations pin the verified session bearer to the current request; no token is written to persistent storage or logs. This prevents the client fetching a replacement identity while dispatching operations. Form inputs and reorder buttons gained accessible names. The shelf-sync browser regression passed 19 assertions with its existing flag enabled.
The reader progress and kudos regression passed 85 additional assertions. Total: 188 post-fix browser assertions, excluding the baseline reproduction.
