const CACHE='archive-nova-v4-9-1-public-v2'
const CORE=['/offline','/manifest.webmanifest','/icon.svg']
const PUBLIC_NAVIGATION=new Set(['/','/explore','/offline','/feed','/posts','/classics','/trust','/faq','/support','/advertise'])
function isPublicNavigation(url){
  return url.origin===self.location.origin&&(PUBLIC_NAVIGATION.has(url.pathname)||url.pathname.startsWith('/classics/'))
}
self.addEventListener('install',event=>{
  event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(CORE.map(path=>new Request(path,{credentials:'omit',cache:'reload'})))).then(()=>self.skipWaiting()))
})
self.addEventListener('activate',event=>{
  event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith('archive-nova-')&&key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim()))
})
self.addEventListener('fetch',event=>{
  if(event.request.method!=='GET')return
  const url=new URL(event.request.url)
  if(event.request.mode==='navigate'){
    if(!isPublicNavigation(url))return
    // Never persist navigation HTML: a public route can still contain private session data.
    event.respondWith(fetch(event.request).catch(async()=>await caches.match('/offline')||Response.error()))
    return
  }
  if(url.origin===self.location.origin&&!url.search&&CORE.includes(url.pathname)){
    event.respondWith(caches.match(event.request).then(cached=>cached||fetch(event.request)))
  }
})
