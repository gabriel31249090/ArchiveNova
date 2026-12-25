import assert from 'node:assert/strict'
import {runInNewContext} from 'node:vm'
import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {AsyncLocalStorage} from 'node:async_hooks'
import {PALETTES,BACKGROUNDS,EFFECTS,FRAMES,DEFAULT_APPEARANCE,validateAppearance} from '../../lib/nova-appearance.ts'
const script=readFileSync(new URL('../../public/nova-theme-boot.js',import.meta.url),'utf8')
let checks=0
const eq=(a,b)=>{assert.deepEqual(a,b);checks++}
function boot(pref,mode,system=false,blocked=false,hasMatchMedia=true){
 const root={dataset:{}},reads=[]
 runInNewContext(script,{document:{documentElement:root},window:hasMatchMedia?{matchMedia:()=>({matches:system})}:{},localStorage:{getItem:key=>{reads.push(key);if(blocked)throw Error('blocked');return key==='archiveNovaTheme'?mode:typeof pref==='string'?pref:JSON.stringify(pref)}}})
 eq(reads.every(k=>['archiveNovaTheme','archiveNovaAppearance:v1'].includes(k)),true)
 return {...root.dataset}
}
function expected(pref,mode,system=false){
 const p=validateAppearance(pref)
 return {theme:mode==='dark'||mode==='system'&&system?'dark':'light',novaPalette:p.palette,novaBackground:p.background,novaEffects:p.effects,novaFrame:p.frame}
}
for(const [key,values] of [['palette',PALETTES],['background',BACKGROUNDS],['effects',EFFECTS],['frame',FRAMES]])for(const v of values){const p={...DEFAULT_APPEARANCE,[key]:v};eq(boot(p,'dark'),expected(p,'dark'))}
for(const mode of ['light','dark','system','invalid'])for(const system of [false,true])eq(boot(DEFAULT_APPEARANCE,mode,system),expected(DEFAULT_APPEARANCE,mode,system))
eq(boot({palette:'<svg>',background:'url(https://example.invalid)',effects:[],frame:'x'},'invalid'),expected({},'light'))
eq(boot('{broken','dark'),expected({},'dark'))
eq(boot({},'dark',false,true),expected({},'light'))
eq(boot({},'system',true,false,false),expected({},'light'))
// Only the static bootstrap asset skips the Auth middleware; lookalike and private routes do not.
globalThis.AsyncLocalStorage ??= AsyncLocalStorage
const {unstable_doesMiddlewareMatch}=createRequire(import.meta.url)('next/experimental/testing/server')
const proxy=readFileSync(new URL('../../proxy.ts',import.meta.url),'utf8')
const matcher=proxy.match(/matcher: \['([^']+)'\]/)[1].replaceAll('\\\\','\\')
for(const [url,expected] of [['/nova-theme-boot.js',false],['/nova-theme-boot.js?x=1',false],['/nova-theme-boot.js/extra',true],['/api/nova-theme-boot.js',true],['/explore',true],['/admin/users',true],['/api/works/1/export',true]])eq(unstable_doesMiddlewareMatch({config:{matcher:[matcher]},nextConfig:{},url}),expected)
console.log('Theme bootstrap allowlist/first-paint assertions:',checks)
