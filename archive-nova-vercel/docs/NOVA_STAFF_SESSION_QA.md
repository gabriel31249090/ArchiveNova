# Staff and NovaCare — account lifecycle

Development only, local fictional accounts and data. No real admin, moderation, queue, ticket or storage operation performed.

## Defects reproduced
- Admin Center kept a previous administrator's private account email visible after switching to a member.
- Moderation Center retained a confidential report after an account switch.
- NovaCare Staff retained a ticket's private conversation after switching from staff to a member.
- Ticket selection and reply completion could race; a delayed earlier response could replace a newly selected thread or discard its reply draft.

## Corrections
- Each admin, moderation and staff-support surface uses a verified account/route generation and keyed local session. Lists, search inputs, modal confirmations, selected tickets, reply drafts and nested privileged panels are discarded on identity change.
- Verified account bearer is pinned per RPC; old requests cannot obtain a replacement user's token. Stale results cannot update the new viewer. NovaQueueAdmin, NovaShield and ProfileMediaReview use the parent's scoped RPC. Staff checks role plus ACTIVE profile; focus rechecks permissions; a failed identity verification or STAFF_ONLY/ADMIN_ONLY denial hides privileged content. Database access policies remain authoritative.
- Staff ticket queue and selection have independent request generations, only the current ticket can update the thread. Reply captures target and text, no second write while in flight. Switching tickets clears the old local reply, and old completion does not clear a newer reply. User NovaCare retains its existing account generation and pins verified token, with the same delayed-reply protection.
- No client-side privilege is substituted for server authorization. A focus/next request revalidates role; a hidden or revoked account may have already seen previously authorized content, which cannot be retroactively removed from device memory by the browser. No live accounts were checked.

## QA evidence
- 3 baseline reproductions in isolated compiled browser.
- 57 current browser assertions across 320/390/1366 px: admin private data, moderation, staff SAC, user's SAC, pending queue/admin/moderation confirmations, same-account demotion on focus, verification failure, late responses, account switch/logout, reply races.
- 52 existing NovaCare Chromium checks (composer, duplicate submit, rate handling, rapid selection and responsive UI).
- 21 Nova Queue admin simulated UI checks, isolated fixture.
- 184 profile media API and public UI mock checks; separate logged subsets include 20 staged media HTTP, 53 retired failure/claim/retry, 12 owner settings checks.
- TypeScript and local production-style Next.js build passed. Hosted QA and deployment remain pending. No production or paid activity.
