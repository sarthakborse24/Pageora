// Cloudflare Pages redirects /index.html to /. A redirected response cannot
// satisfy a browser navigation, so cache the canonical URL from the start.
const shell = '/'
const paths = assets.map((path) => (path === '/index.html' ? shell : path))

self.addEventListener('install', (event) =>
  event.waitUntil(
    (async () => {
      const cache = await caches.open(version)
      for (let i = 0; i < paths.length; i += 14)
        await cache.addAll(
          paths
            .slice(i, i + 14)
            .map((url) => new Request(url, { cache: 'reload', redirect: 'error', mode: 'same-origin' })),
        )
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
  const navigation = event.request.mode === 'navigate'
  if (navigation && ![shell, '/index.html'].includes(url.pathname)) return
  if (!navigation && (url.search || event.request.headers.has('range'))) return
  const path = navigation ? shell : url.pathname
  if (paths.includes(path))
    event.respondWith(
      caches.open(version).then(async (cache) => {
        const cached = await cache.match(path)
        if (!cached || (navigation && cached.redirected)) return fetch(event.request)
        return cached
      }),
    )
})
