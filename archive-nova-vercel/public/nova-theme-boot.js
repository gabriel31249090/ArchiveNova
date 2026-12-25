/* First-paint guest appearance. Deliberately reads no account identifier,
 * credentials, custom media or remote preference. The client applies the
 * account-specific appearance after Auth initializes. Keep allowlists aligned
 * with lib/nova-appearance.ts (the unit test compares all accepted values). */
(function () {
  'use strict';
  var root = document.documentElement;
  var mode = 'light', pref = {};
  try {
    var stored = localStorage.getItem('archiveNovaTheme');
    if (stored === 'dark' || stored === 'system') mode = stored;
    var parsed = JSON.parse(localStorage.getItem('archiveNovaAppearance:v1') || '{}');
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) pref = parsed;
  } catch (_) { /* storage unavailable: keep safe original preferences */ }
  function pick(value, allowed, fallback) {
    return typeof value === 'string' && allowed.indexOf(value) !== -1 ? value : fallback;
  }
  root.dataset.theme = mode === 'dark' || (mode === 'system' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light';
  root.dataset.novaPalette = pick(pref.palette, ['classic','astral','paper','aurora','contrast','ocean','sakura','noir','forest','coffee','lavender','aero'], 'classic');
  root.dataset.novaBackground = pick(pref.background, ['default','stars','paper','plain','custom'], 'default');
  root.dataset.novaEffects = pick(pref.effects, ['full','reduced','off'], 'full');
  root.dataset.novaFrame = pick(pref.frame, ['archive','medieval','victorian','cozy','lofi','beach'], 'archive');
}());
