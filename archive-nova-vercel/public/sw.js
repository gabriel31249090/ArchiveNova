const CACHE='archive-nova-v4-9-1-public-v4'
const SHELL='/offline-shell.html'
const CORE=[SHELL,'/offline-shell.css','/offline-shell.js','/manifest.webmanifest','/icon.svg','/pwa-icon-192.png','/pwa-icon-512.png']
const PUBLIC_NAVIGATION=new Set(['/','/explore','/offline','/feed','/posts','/classics','/trust','/faq','/support','/advertise',SHELL])
const PUBLIC_WORK=/^\/works\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/?$/i
function isPublicNavigation(url){
  return url.origin===self.location.origin&&(PUBLIC_NAVIGATION.has(url.pathname)||url.pathname.startsWith('/classics/')||PUBLIC_WORK.test(url.pathname))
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
    // No dynamic or authenticated navigation/data cached. Only a failed network
    // request, never an HTTP denial, may fall back to the static public reader.
    event.respondWith(fetch(event.request,{cache:'no-store'}).catch(async()=>await caches.match(SHELL)||Response.error()))
    return
  }
  if(url.origin===self.location.origin&&!url.search&&CORE.includes(url.pathname)){
    event.respondWith(caches.match(event.request).then(cached=>cached||fetch(event.request)))
  }
})
