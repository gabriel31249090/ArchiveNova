import assert from 'node:assert/strict'
import {hasAuthCookie,needsPrivateCache,markPrivate} from '../../lib/session-cache.ts'
let checks=0
const eq=(a,b)=>{assert.equal(a,b);checks++}
for(const n of ['sb-abc-auth-token','sb-abc-auth-token.0','sb-abc-auth-token-code-verifier','sb-abc-auth-token.2','supabase-auth-token'])eq(hasAuthCookie([n]),true)
for(const n of ['theme','cookie-consent','sb-abc-else'])eq(hasAuthCookie([n]),false)
for(const p of ['/auth/confirm','/write/x','/dashboard','/library','/settings/profile','/api/works/a/export','/works/a/manage','/api/nova-signup','/api/import-document','/api/nova-legal','/api/nova-account-request','/api/post-media/a/b'])eq(needsPrivateCache(p),true)
for(const p of ['/','/explore','/classics','/works/a','/api/og/work/a'])eq(needsPrivateCache(p),false)
eq(needsPrivateCache('/explore',['sb-abc-auth-token.0']),true)
const h=new Headers({'Cache-Control':'public, max-age=120'}); markPrivate(h)
eq(h.get('cache-control').includes('no-store'),true);eq(h.get('pragma'),'no-cache');eq(h.get('expires'),'0')
console.log('Session cache assertions:',checks)
