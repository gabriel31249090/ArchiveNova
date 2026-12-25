# Nova Queue — complete local interface review (25 December)

## Conditional registration verification

At 320 px, the old widget's nominal 300 px width made a 282 px modal scroll 316 px horizontally and clipped form fields. Focus returned to the username instead of directing the visitor to verification. The new dedicated step keeps already-entered fields in memory, initially collapsed, with a clear edit disclosure and native validation (invalid edited or autofilled fields are revealed rather than submitted). The widget uses the provider's supported normal or compact size according to actual available width, with the selected site theme independent of the OS theme. The step fits the short 320×720 viewport and includes a clear status, manual retry, explicit completion, and a way to cancel or return to login. The widget is removed while waiting; no credential or response is put in browser storage. The server remains the source of the verification requirement, and its behavior is unchanged.

Reference: [Cloudflare Turnstile widget configuration](https://developers.cloudflare.com/turnstile/get-started/client-side-rendering/widget-configurations/) (documented 300×65 normal, 150×140 compact, explicit theme). Only a completely fictional local script with a simulated button was used in QA. No actual provider challenge, account, credential, or hosted service was contacted. Real free QA key/hostname and owner verification remain required separately.

## Populated administrator panel

The old view displayed numbers inline without formatted grouping, an oversized checkbox, and left editing enabled after a failed metric refresh. The new layout has clearly labeled aggregate tiles, two columns on mobile, compact controls, last sample time and notice of an unconfirmed sample. Failed or ambiguous responses preserve the last confirmed metrics, disable edits and require a successful manual refresh before another change. The confirmation explains the requested capacity and pause. Existing server-side permissions, API and gate behavior are unchanged; no automatic administrative action was added.

A synthetic fixture with 3,000 waiting entries exercises the layout and does not indicate actual users or supported capacity. It also covers empty and invalid samples, refresh failure and recovery, cancelled confirmation, an ambiguous local write response followed by refresh, successful fictional update, and the moderator gate.

## Local evidence

- Challenge sizing, focus, editable collapsed fields, native validation, loading/expiry/error/retry, responsive resize, switching registration/login, cancellation and disposal: 117 + 65 + 34 per engine, 432 checks in Chromium and WPE WebKit. Four regular, two simulated script-failure, and one mode-switch axe dialog views per engine: zero automated violations, 14 incomplete observations.
- No-key mode: 10 checks per engine, 20 total. No script request or submission; the person can return to browsing.
- Admin panel: 78 checks per engine, 156 total, eight expanded panel axe views with zero violations and 16 incomplete observations; 21 existing admin UI regression checks also passed.
- The full queue-on waiting-room and registration regressions with the final UI: 156 + 36 + 26 + 108 + 116 per engine, 884 checks. TypeScript passed; builds with queue on and off were performed locally.

Hosted capacity, actual provider configuration, legal approval, physical browsers and full production rollout remain unverified. This local UI result does not mean the separate bot protection, legal, or hosted QA tasks are complete. No production change or additional expense.

- Final default-off local build: 330 public route checks and 140 legacy-signup checks per engine; zero public defects, 940 combined. The final exact source was also rebuilt with a fictional widget key and all 432 mock-widget checks repeated. The local build was then restored to default-off with no widget key.
- The standalone local identity lifecycle test passed 108 assertions on normally issued fictional identities, standard HMAC-SHA256 output, expiration boundaries and unique UUID generation; the existing provider verifier mock passed 41 checks. No real account, secret, token or request was used.
- Final round: 2,453 browser/interface/regression assertions + 149 isolated unit/mock validation assertions = 2,602 successful local checks. The 22 opened-panel/modal axe scans specifically tracked for this new UI had zero automated violations and 30 incomplete observations requiring manual evaluation.
