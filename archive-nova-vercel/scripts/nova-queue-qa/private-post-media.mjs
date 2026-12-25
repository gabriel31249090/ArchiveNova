import assert from 'node:assert/strict'
import {registerHooks} from 'node:module'
const hooks=registerHooks({resolve(specifier,context,nextResolve){
 if(specifier==='./safe-external-url' && context.parentURL?.endsWith('/lib/post-media.ts'))return nextResolve('./safe-external-url.ts',context)
 return nextResolve(specifier,context)
}})
const {safePostMediaUrl,privatePostObjectName,imageExtension,filterPostMediaUrls}=await import('../../lib/post-media.ts')
hooks.deregister()
const a='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',b='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb',p='/api/post-media/'+a+'/'+b+'.png'
let checks=0;const eq=(x,y)=>{assert.equal(x,y);checks++}
eq(privatePostObjectName(a,b+'.png'),a+'/'+b+'.png');eq(safePostMediaUrl(p),p)
for(const v of [p+'?token=qa',p+'\n',p+'/',p.replace('.png','.html'),p.replace('.png','.svg'),p.replace(a,'..'),p.replace(b,'%2e%2e'),p.replace(a,a.toUpperCase()),'/api/post-media/'+a+'/../'+b+'.png','//example.invalid','javascript:qa','/relative'])eq(safePostMediaUrl(v),null)
eq(safePostMediaUrl('https://example.invalid/photo.png'),'https://example.invalid/photo.png')
eq(filterPostMediaUrls([p,'javascript:qa','https://example.invalid/photo.png']).length,2)
for(const [t,x] of [['image/jpeg','jpg'],['image/png','png'],['image/webp','webp'],['image/gif','gif'],['image/svg+xml',null],['text/html',null],['constructor',null],['__proto__',null]])eq(imageExtension(t),x)
console.log('Private media URL and MIME assertions:',checks)
