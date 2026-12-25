/** Only explicit web URLs. Reject credentials, browser-local targets and active schemes. */
export function safeExternalUrl(value:unknown):string|null {
 if(typeof value!=='string'||!value||value.length>2048||value!==value.trim()||/[\u0000-\u001f\u007f\\]/.test(value)||!/^https?:\/\//i.test(value))return null
 try{
   const url=new URL(value)
   if(!['http:','https:'].includes(url.protocol)||url.username||url.password||!url.hostname)return null
   const host=url.hostname.toLowerCase().replace(/\.$/,'')
   if(host==='localhost'||host.endsWith('.localhost')||host.endsWith('.local')||host.endsWith('.internal')||!host.includes('.')||host.startsWith('['))return null
   if(/^\d+\.\d+\.\d+\.\d+$/.test(host)){
    const [a,b]=host.split('.').map(Number)
    if(a===0||a===10||a===127||a>=224||(a===169&&b===254)||(a===172&&b>=16&&b<=31)||(a===192&&b===168)||(a===100&&b>=64&&b<=127))return null
   }
   return url.href
 }catch{return null}
}
export function filterExternalUrls(values:unknown):string[]{
 if(!Array.isArray(values))return []
 return values.flatMap(value=>{const safe=safeExternalUrl(value);return safe?[safe]:[]})
}
