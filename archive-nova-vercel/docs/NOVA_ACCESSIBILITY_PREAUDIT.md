# Accessibility pre-audit — 24 December 2026

Scope: compiled Archive Nova on an isolated localhost fixture with synthetic data. Not a claim of full WCAG conformance or production testing.

## Method
- Pinned axe-core 4.14.1, test-only dependency, WCAG 2.0/2.1 A/AA and 2.2 AA tagged automated rules.
- Enumerated all 57 page patterns, expanded 14 Admin tabs plus two auth-modal states: 73 URLs/states, 146 desktop-dark/mobile-light views. Dynamic pages without records and authenticated gates are not counted as full feature testing.
- Initial scan found 68 node/rule failures: 52 contrast, 14 visible label/name mismatches and 2 invalid ARIA editor labels. It also exposed that the selected dark theme did not apply after direct route loads outside legacy workspace.
- Root preference initialization restores the existing saved theme in every route. Fixed palette contrast, independent chapter paper colors (light/dark/sepia), native editor semantics and toolbar labels; no visual redesign. After enabling true dark theme for every page, 146/146 views now report the requested theme. Initial baseline's dark label was not proof every page was actually dark.
- An intermediate pass exposed additional dark-mode problems after applying the preference globally; those were corrected rather than hidden.
- Additional authentic local browser journeys run with mocked signed-in reader/author/admin: publication review, community comments/poll, SAC composer, reader chapter and admin advertising proposals. Each audited with light and dark theme. This specifically revealed white text on a light chapter paper when site theme was dark, missing explicit admin campaign form labels and icon/count button label mismatch. Corrected in the corresponding source.

## Scope still pending
Real hosted QA, actual Android/iOS, keyboard-only traversal and screen-reader/manual contrast (axe incomplete results), authenticated states not represented by the above fixtures, final banner changes and full regression. This is intermediate evidence, not certification. No production migration, billing or real account/data touched.

## Verified final checkpoint
- 146 anonymous/gate views checked across 73 routes/states, 146/146 requested themes confirmed. After correcting the actual shared workspace brand and theme button, rechecked all four affected home/explore theme views: zero automated violations. Final merged inventory: 0 automated WCAG-rule failures.
- 38 synthetic signed-in states audited: publication 8, community 8, support 8, reader 8, admin ad requests 6. 0 automated violations after fixes. Existing 282 browser functional assertions passed across those five scripts.
- Automated checks still marked 750 guest/gate and 332 authenticated node/rule observations incomplete (manual checks needed, not necessarily failures, often repeated contrast notices). No formal conformance claim.
- TypeScript and full Next.js build passed. Raw structured evidence remains synthetic.
