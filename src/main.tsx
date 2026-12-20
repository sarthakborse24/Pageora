import { createRoot } from 'react-dom/client'
import { lazy, Suspense, useState, useEffect } from 'react'
import { start, preferences, type Prefs, type Book, errorText } from './store'
import Library from './Library'
import '@fontsource-variable/dm-sans'
import '@fontsource-variable/source-serif-4'
import './style.css'
const Reader = lazy(() => import('./Reader'))
function App() {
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
      {message && (
        <button role="status" className="toast" onClick={() => notify('')}>
          {message}
        </button>
      )}
    </Suspense>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
if (import.meta.env.PROD && 'serviceWorker' in navigator)
  navigator.serviceWorker.register('/sw.js').catch(console.warn)
