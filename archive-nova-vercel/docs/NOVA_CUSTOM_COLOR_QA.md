# Nova Experience C07 — more palettes and optional custom colors

Four complete built-in palettes join the original eight: Bosque, Café & Canela,
Lavanda and Aero Cristal. All have independently designed light/dark token sets,
preserve existing frame choices, defaults and reader paper settings, and require
no new visual assets or network service. The existing private appearance-copy
server allowlist admits the four named presets, not arbitrary values.

The "Suas cores" panel optionally takes two hexadecimal RGB colors. The site
derives a separate, readable accent foreground and white-label button fills,
automatically moving extreme colors toward black/white where necessary. The
gradient is built only from the validated, contrast-checked endpoints; there is
no CSS parser, URL input, injected selector, image download or external service.
Gradient is confined to standard interface buttons, not auth/landing/writer
paper. High-contrast palette has priority. Built-in palette, independent
ornamented frame, wallpaper and reader paper behavior preserved.

Local color values are stored in a separate account-scoped browser key, no
cross-account fallback, not included in the optional synchronized appearance
copy. Account switch clears CSS overrides and local form is bound to the
appearance-account generation. New accounts start without a custom accent.
Control for applying/removing the override and restoring default. No account
settings transmitted just for choosing a color.

## QA
- 241 pure allowlist/scope/contrast assertions covering malicious strings,
  endpoints, extremes and both color modes; 19 existing account appearance
  assertions.
- 188 compiled Chromium synthetic assertions at 320/390/1366px for gradient,
  contrast, local persistence, device/account switching, guest isolation,
  malformed storage, high-contrast priority, no color sent to backend, reset.
- 776 existing/extended palette/landing assertions, 25 automated WCAG axe scans,
  all twelve palettes in light/dark, motion, landing navigation, no detected
  overflow. Visual comparison made from actual local preview screenshots; no
  generated artwork. Palette tokens meet at least 4.5:1 in tested text/button
  combinations; custom derivation targets 4.8:1. Not a full manual accessibility
  certification of every color combination/site area.
- 81 source migrations on local disposable PostgreSQL, 69 public RLS tables,
  162 policies and none unprotected. Four new named palette copies accepted;
  extra local color data and arbitrary palette values rejected. Hosted schema,
  production, physical devices and actual account sync remain unchanged.
- 119 existing manual appearance-copy browser assertions and 254 frame regression
  assertions with 12 additional automated axe scans passed. Existing frame and
  sync behavior unchanged; custom values remain local even when copy enabled.
