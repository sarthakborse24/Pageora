import { createRoot } from 'react-dom/client'
import { lazy, Suspense, useState, useEffect } from 'react'
import { start, preferences, type Prefs, type Book, errorText } from './store'
import Library from './Library'
import '@fontsource-variable/dm-sans'
import '@fontsource-variable/source-serif-4'
import './style.css'
const Reader = lazy(() => import('./Reader'))
function App() {
  const [updateReady, setUpdateReady] = useState(false)
  useEffect(() => {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
    const sw = navigator.serviceWorker
    const path = document.querySelector<HTMLScriptElement>('script[type="module"][src]')?.src
    const checkEntry = () => {
      if (path) sw.controller?.postMessage({ type: 'pageora-check-entry', path: new URL(path).pathname })
    }
    const onMessage = (event: MessageEvent) => {
      if (event.source === sw.controller && event.data?.type === 'pageora-update-ready')
        setUpdateReady(true)
    }
    const registration = sw.register('/sw.js', { updateViaCache: 'none' }).catch(() => undefined)
    let lastCheck = 0
    async function resume(event: Event) {
      if (document.hidden || !navigator.onLine) return
      checkEntry()
      if (event.type !== 'online' && Date.now() - lastCheck < 60000) return
      lastCheck = Date.now()
      const reg = await registration
      if (reg && !reg.installing) await reg.update().catch(() => {})
    }
    sw.addEventListener('controllerchange', checkEntry)
    sw.addEventListener('message', onMessage)
    document.addEventListener('visibilitychange', resume)
    window.addEventListener('online', resume)
    return () => {
      sw.removeEventListener('controllerchange', checkEntry)
      sw.removeEventListener('message', onMessage)
      document.removeEventListener('visibilitychange', resume)
      window.removeEventListener('online', resume)
    }
  }, [])
  const [prefs, update] = useState(preferences),
    [book, open] = useState<Book>(),
    [message, notify] = useState('')
  function set(value: Partial<Prefs>) {
    update((old) => ({ ...old, ...value }))
  }
  useEffect(() => {
    document.documentElement.dataset.mode = prefs.dark ? 'dark' : 'light'
    localStorage.pageora = JSON.stringify(prefs)
  }, [prefs])
  useEffect(() => {
    if (message) {
      const id = setTimeout(() => notify(''), 4500)
      return () => clearTimeout(id)
    }
  }, [message])
  useEffect(() => {
    start().catch((e) => notify('Local library unavailable. ' + errorText(e)))
  }, [])
  return (
    <Suspense fallback={<div className="loading">Opening reader…</div>}>
      {book ? (
        <Reader {...{ prefs, set, book, notify }} close={() => open(undefined)} />
      ) : (
        <Library {...{ prefs, set, open, notify }} />
      )}
      {updateReady && !book && !message && (
        <button className="toast" onClick={() => location.reload()}>
          Pageora update ready · Tap to refresh
        </button>
      )}
      {message && (
        <button role="status" className="toast" onClick={() => notify('')}>
          {message}
        </button>
      )}
    </Suspense>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
