// Cloudflare Pages redirects /index.html to /. A redirected response cannot
// satisfy a browser navigation, so cache the canonical URL from the start.
const shell = '/'
const paths = assets.map((path) => (path === '/index.html' ? shell : path))

// Revalidate existing downloads, and retry only missing batches after an interruption.
async function precache(cache, batch) {
  const missing = []
  await Promise.all(
    batch.map(async (path) => {
      if (path !== shell && (await cache.match(path))) return
      missing.push(new Request(path, { cache: 'no-cache', redirect: 'error', mode: 'same-origin' }))
    }),
  )
  if (missing.length) await cache.addAll(missing)
}

self.addEventListener('install', (event) =>
  event.waitUntil(
    (async () => {
      const cache = await caches.open(version)
      for (let i = 0; i < paths.length; i += 14) await precache(cache, paths.slice(i, i + 14))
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

self.addEventListener('message', (event) => {
  if (event.data?.type === 'pageora-check-entry' && !paths.includes(event.data.path)) {
    event.source?.postMessage({ type: 'pageora-update-ready' })
  }
})

// Keep the offline shell paired with its own hashed assets until installation
// completes. Online visits can discover a new build on the first navigation.
async function navigate() {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 5000)
  try {
    const response = await fetch(shell, {
      cache: 'no-store',
      redirect: 'error',
      mode: 'same-origin',
      signal: controller.signal,
    })
    if (response.ok && response.headers.get('content-type')?.includes('text/html')) return response
  } catch {
    // The connection may be offline or stalled.
  } finally {
    clearTimeout(timeout)
  }
  const cached = await caches.match(shell, { cacheName: version })
  return cached && !cached.redirected ? cached : fetch(shell)
}

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url)
  if (url.origin !== location.origin || event.request.method !== 'GET') return
  const navigation = event.request.mode === 'navigate'
  if (navigation) {
    if ([shell, '/index.html', '/library'].includes(url.pathname)) event.respondWith(navigate())
    return
  }
  if (url.search || event.request.headers.has('range')) return
  const path = url.pathname
  if (paths.includes(path))
    event.respondWith(
      caches.open(version).then(async (cache) => {
        const cached = await cache.match(path)
        if (!cached) return fetch(event.request)
        return cached
      }),
    )
})
