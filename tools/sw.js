self.addEventListener('install', (event) =>
  event.waitUntil(
    (async () => {
      const cache = await caches.open(version)
      for (let i = 0; i < assets.length; i += 14)
        await cache.addAll(assets.slice(i, i + 14).map((url) => new Request(url, { cache: 'reload' })))
      await self.skipWaiting()
    })(),
  ),
)
self.addEventListener('activate', (event) =>
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys())
        if (name.startsWith('pageora-') && name !== version) await caches.delete(name)
      await self.clients.claim()
    })(),
  ),
)
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url)
  if (url.origin !== location.origin || event.request.method !== 'GET') return
  const path = event.request.mode === 'navigate' ? '/index.html' : url.pathname
  if (assets.includes(path))
    event.respondWith(
      caches.open(version).then(async (cache) => (await cache.match(path)) || fetch(event.request)),
    )
})
