# Admin Center appearance — actual surface, not only document theme

During manual screenshot review, the dark header surrounded an entirely **light** Admin Center. The initial automated contrast audit passed because the fallback foreground and background were both light-theme compatible. A root `data-theme` check alone did not establish that the content was actually dark.

The legacy admin styles referred to undefined `--nova-*` tokens. Scoped aliases now resolve to the same root background, surface, text, muted, border and accent tokens as the selected Archive palette. The dark danger action has a legible accent, placeholders use the current muted text token, and the existing layout/controls are preserved. No account roles, operations or API behavior changed.

## Final evidence

- 12 palettes × 2 modes × guests and synthetic administrators, 390 px plus three desktop palette samples per mode: 60 actual captures. 451 checks including real computed shell background/text, sidebar, select, placeholder and gate accent, theme/palette dataset, overflow and zero writes. Zero automated WCAG rule violations across these captures; 402 incomplete nodes require manual review.
- 14 Admin sections and corresponding moderation/SAC states, 320/390/1366 px and two themes: 108 additional captures, zero automated violations and zero document overflow; 833 incomplete nodes require manual review. Several lists contain empty synthetic data; this does not certify real operations.
- Independent functional staff-viewer lifecycle: 57 checks. Keyboard/prefetch test: 16 checks and no speculative navigation to different admin sections before interaction. Build and TypeScript pass. Local WebKit screenshot confirms the former bright administrative gate now obeys the dark palette. Final public/gate WebKit audit repeated all 156 views with zero automated violations, JS errors or overflow after the Admin CSS change.
- Before/after mobile PNG and two different current Admin screens delivered to Gabriel. Complete per-screen inventory in `NOVA_PREAUDIT_20261225_ADMIN_THEME.csv`.
- Firefox could not initialize in the cloud environment (headless SWGL compositor failure; also tested virtual X server package from authenticated Debian snapshot, but local display socket unavailable). No Firefox or physical Safari coverage claim. Manual accessibility and physical devices are still pending.

Reproduce with a compiled local mock backend, `NOVA_QA_ADMIN_THEME=1 NOVA_QA_SCREENSHOTS=/local/output node scripts/nova-queue-qa/staff-session-privacy.cjs`. Full staff view test uses `NOVA_QA_AUTH_VISUAL=1` instead. No writes to hosted QA/production, no real users, no new cost.
