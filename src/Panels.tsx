import { useState, useEffect, useRef } from 'react'
import { X, Trash2, Bookmark, PenLine, Search, FileDown, Download } from 'lucide-react'
import { Icon, Toggle } from './ui'
import { contents, pageText, imageOf, type Doc, pageRange } from './pdf'
import { type Settings, type Book, type Mark, save } from './store'
export type Panel =
  | 'Pages'
  | 'Contents'
  | 'Bookmarks'
  | 'Search'
  | 'Annotations'
  | 'Appearance'
  | 'Rotate pages'
  | 'Export'
  | 'Read aloud'
type Props = Settings & {
  panel: Panel
  encrypted: boolean
  close: () => void
  doc: Doc
  book: Book
  show: (p: Panel) => void
  go: (n: number) => void
  bookmark: (n: number) => void
  remove: (m: Mark) => void
  note: (m: Mark) => void
  query: string
  search: (s: string) => void
  rotatePages: (pages: number[], deg: number) => void
  download: () => void
  speak: () => void
  speaking: boolean
}
function Thumb({
  doc,
  n,
  r,
  current,
  go,
}: {
  doc: Doc
  n: number
  r: number
  current: boolean
  go: (n: number) => void
}) {
  const ref = useRef<HTMLButtonElement>(null)
  const [visible, set] = useState(false),
    [src, update] = useState('')
  useEffect(() => {
    const el = ref.current!
    const obs = new IntersectionObserver(([entry]) => set(entry.isIntersecting), { rootMargin: '180px' })
    obs.observe(el)
    return () => obs.disconnect()
  }, [])
  useEffect(() => {
    if (!visible) {
      update('')
      return
    }
    let active = true
    doc
      .getPage(n)
      .then(async (page) => {
        if (active) {
          const c = await imageOf(page, 150)
          if (active) update(c.toDataURL('image/jpeg', 0.7))
        }
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [visible, n, doc])
  return (
    <button ref={ref} className={'thumb ' + (current ? 'current' : '')} onClick={() => go(n)}>
      <div>
        {src && (
          <img
            src={src}
            style={{ transform: 'rotate(' + r + 'deg) scale(' + (r % 180 ? 0.73 : 1) + ')' }}
          />
        )}
      </div>
      {n}
    </button>
  )
}
function SearchPanel({ doc, go, query, search }: Pick<Props, 'doc' | 'go' | 'query' | 'search'>) {
  const [value, type] = useState(query),
    [results, update] = useState<{ n: number; text: string }[]>([]),
    [scanned, count] = useState(0)
  useEffect(() => {
    let active = true
    update([])
    count(0)
    if (!query) return
    async function run() {
      for (let n = 1; n <= doc.numPages && active; n++) {
        const text = await pageText(doc, n).catch(() => '')
        if (!active) return
        const pos = text.toLowerCase().indexOf(query.toLowerCase())
        if (pos >= 0)
          update((list) => [
            ...list,
            { n, text: text.slice(Math.max(0, pos - 38), pos + query.length + 60) },
          ])
        count(n)
        if (n % 8 === 0) await new Promise((resolve) => setTimeout(resolve, 12))
      }
    }
    run()
    return () => {
      active = false
    }
  }, [query, doc])
  return (
    <>
      <form
        className="row find"
        onSubmit={(e) => {
          e.preventDefault()
          search(value.trim())
        }}
      >
        <input
          type="search"
          autoFocus
          placeholder="Find in book"
          value={value}
          onChange={(e) => {
            type(e.target.value)
            if (!e.target.value) search('')
          }}
        />
        <button className="icon active" aria-label="Find">
          <Search size={18} />
        </button>
      </form>
      {query && (
        <small>
          {results.length} matching pages · {scanned} / {doc.numPages} checked
        </small>
      )}
      {results.map(({ n, text }) => (
        <button className="result" key={n} onClick={() => go(n)}>
          <strong>Page {n}</strong>…{text}…
        </button>
      ))}
    </>
  )
}
function Outline({ doc, go }: Pick<Props, 'doc' | 'go'>) {
  const [list, set] = useState<Awaited<ReturnType<typeof contents>>>()
  useEffect(() => {
    contents(doc)
      .then(set)
      .catch(() => set([]))
  }, [doc])
  return (
    <>
      {!list ? (
        <p>Loading…</p>
      ) : !list.length ? (
        <p>This PDF has no table of contents.</p>
      ) : (
        list.map((it, i) => (
          <button
            className="result row between"
            key={i}
            style={{ paddingLeft: Math.min(50, it.level * 14) }}
            onClick={() => go(it.page)}
          >
            {it.title}
            <small>{it.page}</small>
          </button>
        ))
      )}
    </>
  )
}
function Appearance({ prefs, set }: Settings) {
  return (
    <div className="appearance">
      <div className="themes">
        {['Light', 'Dark', 'Sepia', 'Warm', 'Wood', 'Minimal', 'Custom'].map((t) => (
          <button
            className={prefs.theme === t ? 'selected' : ''}
            key={t}
            onClick={() => set({ theme: t })}
          >
            <span
              className={'env ' + t}
              style={t === 'Custom' ? { backgroundColor: prefs.background } : {}}
            />
            {t}
          </button>
        ))}
      </div>
      {prefs.theme === 'Custom' && (
        <label className="row between">
          Background
          <input
            type="color"
            value={prefs.background}
            onChange={(e) => set({ background: e.target.value })}
          />
        </label>
      )}
      <label>
        Brightness · {prefs.brightness}%
        <input
          type="range"
          min="40"
          max="130"
          value={prefs.brightness}
          onChange={(e) => set({ brightness: +e.target.value })}
        />
      </label>
      <label>
        Turn duration · {prefs.speed} ms
        <input
          disabled={prefs.flat}
          type="range"
          min="200"
          max="1500"
          step="50"
          value={prefs.speed}
          onChange={(e) => set({ speed: +e.target.value })}
        />
      </label>
      {(
        [
          ['flat', 'Simple 2D mode'],
          ['sound', 'Page turning sound'],
          ['auto', 'Auto-correct orientation'],
          ['crop', 'Crop white margins'],
          ['hide', 'Auto-hide controls'],
        ] as const
      ).map(([key, label]) => (
        <Toggle key={key} label={label} on={prefs[key]} change={(v) => set({ [key]: v })} />
      ))}
    </div>
  )
}
function Rotation({ book, rotatePages }: Pick<Props, 'book' | 'rotatePages'>) {
  const [scope, select] = useState('Current page'),
    [range, type] = useState(String(book.page))
  const pages =
    scope === 'Current page'
      ? [book.page]
      : scope === 'All pages'
        ? Array.from({ length: book.pages }, (_, i) => i + 1)
        : pageRange(range, book.pages)
  return (
    <div className="rotation">
      <p>
        Page {book.page} · {book.rot[book.page] || 0}° correction
      </p>
      <select aria-label="Rotation scope" value={scope} onChange={(e) => select(e.target.value)}>
        <option>Current page</option>
        <option>Selected pages</option>
        <option>All pages</option>
      </select>
      {scope === 'Selected pages' && (
        <input
          aria-label="Page range"
          placeholder="1, 3-5, 8"
          value={range}
          onChange={(e) => type(e.target.value)}
        />
      )}
      {!pages.length && <small>Enter valid pages, such as 1, 3-5.</small>}
      <div className="row">
        {[90, 180, 270].map((deg) => (
          <button
            className="icon active"
            disabled={!pages.length}
            key={deg}
            onClick={() => rotatePages(pages, deg)}
          >
            {deg}°
          </button>
        ))}
      </div>
      <button className="link" disabled={!pages.length} onClick={() => rotatePages(pages, 0)}>
        Reset to original
      </button>
      <p>Changes are saved in your library. The source file stays intact.</p>
    </div>
  )
}
function Voices({ prefs, set, speak, speaking }: Pick<Props, 'prefs' | 'set' | 'speak' | 'speaking'>) {
  const [voices, update] = useState<SpeechSynthesisVoice[]>([])
  useEffect(() => {
    const speech = window.speechSynthesis
    const sync = () => update(speech.getVoices().filter((v) => v.localService))
    sync()
    speech.addEventListener('voiceschanged', sync)
    return () => speech.removeEventListener('voiceschanged', sync)
  }, [])
  return (
    <div className="rotation">
      <p>Only voices installed on this device are used.</p>
      {voices.length ? (
        <>
          <select
            aria-label="Voice"
            value={prefs.voice}
            onChange={(e) => set({ voice: e.target.value })}
          >
            <option value="">Default local voice</option>
            {voices.map((v) => (
              <option key={v.voiceURI} value={v.voiceURI}>
                {v.name}
              </option>
            ))}
          </select>
          <button className="primary" onClick={speak}>
            {speaking ? 'Stop reading' : 'Read current page'}
          </button>
        </>
      ) : (
        <small>No local voices available in this browser.</small>
      )}
    </div>
  )
}
export default function Panels(props: Props) {
  const { panel, book, go, show, close, doc, bookmark, note, remove, download } = props
  const left = ['Pages', 'Contents', 'Bookmarks', 'Search'].includes(panel)
  useEffect(() => {
    if (panel === 'Pages') document.querySelector('.thumb.current')?.scrollIntoView({ block: 'center' })
  }, [panel])
  return (
    <aside className={left ? 'left' : 'right'}>
      <div className="row between">
        <h2>{panel}</h2>
        <Icon label="Close panel" icon={X} onClick={close} />
      </div>
      {left && panel !== 'Search' && (
        <div className="panel-tabs">
          {(['Pages', 'Contents', 'Bookmarks'] as const).map((p) => (
            <button className={panel === p ? 'active' : ''} key={p} onClick={() => show(p)}>
              {p}
            </button>
          ))}
        </div>
      )}
      <div className="panel-body">
        {panel === 'Pages' ? (
          <div className="thumbs">
            {Array.from({ length: book.pages }, (_, i) => (
              <Thumb
                key={i}
                doc={doc}
                n={i + 1}
                r={book.rot[i + 1] || 0}
                current={book.page === i + 1}
                go={go}
              />
            ))}
          </div>
        ) : panel === 'Contents' ? (
          <Outline {...props} />
        ) : panel === 'Search' ? (
          <SearchPanel {...props} />
        ) : panel === 'Bookmarks' ? (
          <>
            <button className="link" onClick={() => bookmark(book.page)}>
              <Bookmark size={16} />
              {book.bookmarks.includes(book.page) ? 'Unbookmark' : 'Bookmark'} page {book.page}
            </button>
            {book.bookmarks.map((n) => (
              <div className="entry" key={n}>
                <button onClick={() => go(n)}>Page {n}</button>
                <Icon icon={Trash2} label="Remove bookmark" onClick={() => bookmark(n)} />
              </div>
            ))}
          </>
        ) : panel === 'Annotations' ? (
          <>
            {!book.marks.length && (
              <p>Select text to highlight it, or use the pen and sticky note tools on the toolbar.</p>
            )}
            {[...book.marks]
              .sort((a, b) => a.page - b.page)
              .map((m) => (
                <div className="entry" key={m.id}>
                  <button className="result" onClick={() => go(m.page)}>
                    <strong>
                      <span className="dot" style={{ background: m.color }} />
                      {m.kind} · {m.page}
                    </strong>
                    {m.text || 'Drawing'}
                  </button>
                  {m.kind === 'note' && (
                    <Icon label="Edit note" icon={PenLine} onClick={() => note(m)} />
                  )}
                  <Icon icon={Trash2} label="Delete annotation" onClick={() => remove(m)} />
                </div>
              ))}
          </>
        ) : panel === 'Appearance' ? (
          <Appearance {...props} />
        ) : panel === 'Rotate pages' ? (
          <Rotation {...props} />
        ) : panel === 'Read aloud' ? (
          <Voices {...props} />
        ) : (
          <div className="options">
            <button onClick={download}>
              <FileDown />
              Annotated PDF
            </button>
            {props.encrypted && (
              <small>Exported notes and selected text will be readable without a password.</small>
            )}
            <button
              onClick={() =>
                save(
                  new Blob(
                    [
                      JSON.stringify(
                        {
                          title: book.title,
                          marks: book.marks,
                          rotations: book.rot,
                          bookmarks: book.bookmarks,
                        },
                        null,
                        2,
                      ),
                    ],
                    { type: 'application/json' },
                  ),
                  book.title + ' - notes.json',
                )
              }
            >
              <Download />
              Annotations (JSON)
            </button>
          </div>
        )}
      </div>
    </aside>
  )
}
