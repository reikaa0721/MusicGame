const SHELL = 'starwave-shell-v5'
const DOWNLOADS = 'starwave-downloads-v1'
const assets = [
  '/',
  '/manifest.webmanifest',
  '/theme.mp3',
  '/icon-192.png',
  '/icon-512.png',
  ...[
    'scene-0',
    'scene-1',
    'scene-2',
    'scene-3',
    'operator-0',
    'operator-1',
    'operator-2',
    'operator-3',
    'sector-0',
    'sector-1',
    'sector-2',
    'sector-3',
    'elevate', 'glitch', 'led',
    'violet',
    'afterglow',
    'redshift',
    'nocturne',
    'aphelion',
    'undertow',
    'ignition',
    'glass',
    'polaris',
    'return',
  ].map((key) => '/art/' + key + '.webp'),
]
self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL)
      await cache.addAll(assets)
      const entry = await cache.match('/')
      const document = await entry.text()
      const scripts = [
        ...new Set(
          [...document.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+)"/g)].map((match) => match[1])
        ),
      ]
      await cache.addAll(scripts)
      await self.skipWaiting()
    })()
  )
})
self.addEventListener('activate', (event) =>
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key.startsWith('starwave-shell-') && key !== SHELL) await caches.delete(key)
      await self.clients.claim()
    })()
  )
)
self.addEventListener('fetch', (event) => {
  const request = event.request
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/'))
    return
  if (url.pathname.startsWith('/audio/')) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(DOWNLOADS)
        const response = await cache.match(url.pathname)
        const range = request.headers.get('range')
        if (!response) return fetch(request)
        if (!range) return response
        const match = /^bytes=(\d*)-(\d*)$/.exec(range)
        const data = await response.arrayBuffer()
        const size = data.byteLength
        const start = match?.[1] ? Number(match[1]) : Math.max(0, size - Number(match?.[2]))
        const end = match?.[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1
        if (!match || (!match[1] && !match[2]) || start >= size || start > end)
          return new Response(null, { status: 416, headers: { 'content-range': `bytes */${size}` } })
        return new Response(data.slice(start, end + 1), {
          status: 206,
          headers: {
            'content-type': response.headers.get('content-type') ?? 'audio/mpeg',
            'accept-ranges': 'bytes',
            'content-length': String(end - start + 1),
            'content-range': `bytes ${start}-${end}/${size}`,
          },
        })
      })()
    )
    return
  }
  if (request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        const cache = await caches.open(SHELL)
        try {
          const response = await fetch(request)
          if (response.ok) await cache.put('/', response.clone())
          return response
        } catch {
          return (await cache.match('/')) ?? Response.error()
        }
      })()
    )
    return
  }
  if (assets.includes(url.pathname) || url.pathname.startsWith('/_next/static/'))
    event.respondWith(
      (async () => {
        const cache = await caches.open(SHELL)
        const saved = await cache.match(request)
        if (saved) return saved
        const response = await fetch(request)
        if (response.ok) await cache.put(request, response.clone())
        return response
      })()
    )
})
