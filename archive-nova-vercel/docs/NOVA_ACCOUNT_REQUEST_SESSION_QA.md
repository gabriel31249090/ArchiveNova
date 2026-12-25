# Account privacy request — account binding

Local QA only. This feature creates a request for staff analysis; it does not delete any account or work. It remains disabled by default; no production operation was performed.

- Reproduced a previous account's status and checked destructive-request confirmation after an in-tab switch.
- The page now uses verified account generations; a change invalidates the complete confirmation, selection and pending response. A GET/POST captures the verified account ID in an expected-viewer header. The server independently verifies the cookie-authenticated user; mismatch or a missing header for a signed-in account returns HTTP 409 before the privileged RPC. The header is not accepted as authentication or as a target account.
- Duplicate mutations are locked; delayed read or write results cannot change a new viewer's state. Existing same-origin and bounded JSON safeguards remain.
- 31 local browser/HTTP assertions passed at 320/390/1366 px, including status, explicit confirmation, switch/logout, request/cancel on synthetic accounts, delayed response, forged or absent expected-viewer header and no privileged RPC on mismatch. TypeScript and build passed.
- Native GoTrue full-flow recheck initially used a build compiled for the browser mock backend and stopped at the earlier recovery callback; it did not reach the account-request assertions. Retest using the native gateway build is underway.
- Correctly compiled native-gateway retest passed: **157 assertions** with actual GoTrue v2.200.0, isolated PostgreSQL and local SMTP sink. Includes full signup, login, recovery, consent, account request/cancel and cross-account expected-viewer mismatch. No hosted Auth or email delivery.
