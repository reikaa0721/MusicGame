const SHELL='starwave-shell-v1'
const DOWNLOADS='starwave-downloads-v1'
const assets=['/','/manifest.webmanifest','/icon-192.png','/icon-512.png',...['scene-0','scene-1','scene-2','scene-3','violet','afterglow','redshift','nocturne','aphelion','undertow','ignition','glass','polaris','return'].map(key=>'/art/'+key+'.webp')]
self.addEventListener('install',event=>{
  event.waitUntil((async()=>{
    const cache=await caches.open(SHELL)
    await cache.addAll(assets)
    const entry=await cache.match('/')
    const document=await entry.text()
    const scripts=[...new Set([...document.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+)"/g)].map(match=>match[1]))]
    await cache.addAll(scripts)
    await self.skipWaiting()
  })())
})
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const key of await caches.keys()) if(key.startsWith('starwave-shell-')&&key!==SHELL)await caches.delete(key)
  await self.clients.claim()
})()))
self.addEventListener('fetch',event=>{
  const request=event.request
  const url=new URL(request.url)
  if(request.method!=='GET'||url.origin!==location.origin||url.pathname.startsWith('/api/'))return
  if(url.pathname.startsWith('/audio/')) {
    event.respondWith((async()=>{
      const cache=await caches.open(DOWNLOADS)
      const response=await cache.match(url.pathname)
      return response&&!request.headers.has('range')?response:fetch(request)
    })())
    return
  }
  if(request.mode==='navigate') {
    event.respondWith((async()=>{
      const cache=await caches.open(SHELL)
      try {const response=await fetch(request);if(response.ok)await cache.put('/',response.clone());return response}
      catch {return await cache.match('/')??Response.error()}
    })())
    return
  }
  if(assets.includes(url.pathname)||url.pathname.startsWith('/_next/static/'))event.respondWith((async()=>{
    const cache=await caches.open(SHELL)
    const saved=await cache.match(request)
    if(saved)return saved
    const response=await fetch(request)
    if(response.ok)await cache.put(request,response.clone())
    return response
  })())
})
