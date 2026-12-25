import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// Run after a local production build using synthetic, loopback-only configuration.
const targets = {
  // Homepage is now dynamic: its SSR and managed database banner are covered by the browser fixture.
  'partners': 'More connections.',
  'explore': 'Opening the archive…',
  'home': 'Find your next story.',
  'faq': 'Frequently asked questions',
  'library': 'Opening your library…',
  'settings/appearance': 'The archive, your way.',
  'settings/profile': 'Loading profile…',
  'auth/error': 'Your account could not be confirmed.',
  'auth/recover': 'Recover password',
  'posts': 'Archive Nova posts',
  'write': 'Preparing Writer…'
}
for (const [route,heading] of Object.entries(targets)) {
  test(route + ' prerenders English and language controls', () => {
    const html = readFileSync(new URL('../.next/server/app/'+route+'.html',import.meta.url),'utf8')
    assert.match(html,/<html[^>]*\blang="en"/)
    assert.ok(html.includes(heading))
    assert.match(html,/<button[^>]*aria-label="English"[^>]*aria-pressed="true"/)
    assert.match(html,/<button[^>]*aria-label="Português \(Brasil\)"[^>]*aria-pressed="false"/)
  })
}
