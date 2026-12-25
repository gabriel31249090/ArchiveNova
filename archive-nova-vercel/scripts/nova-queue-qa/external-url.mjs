import assert from 'node:assert/strict'
import {safeExternalUrl,filterExternalUrls} from '../../lib/safe-external-url.ts'
let checks=0
const eq=(a,b)=>{assert.equal(a,b);checks++}
for(const value of ['https://example.invalid/profile','http://example.invalid/image.png','https://example.invalid/path?q=hello%20world','https://api.example.invalid:443/file'])eq(!!safeExternalUrl(value),true)
for(const value of [null,undefined,123,'',' javascript:alert(1)','javascript:alert(1)','data:text/html,test','blob:https://example.invalid/x','file:///etc/passwd','//example.invalid','/relative','https://user:pass@example.invalid','https://example.invalid\\@evil.invalid','https://localhost','https://127.0.0.1','https://2130706433','https://169.254.169.254','https://10.0.0.2','https://192.168.0.1','https://172.16.0.1','https://[::1]','https://test.local','https://metadata.internal','https://example.invalid/\nfoo'])eq(safeExternalUrl(value),null)
eq(filterExternalUrls(['https://example.invalid/x','javascript:foo','https://test.local']).length,1)
eq(filterExternalUrls(null).length,0)
console.log('External URL defensive assertions:',checks)
