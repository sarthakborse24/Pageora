import { useEffect, useState, useRef } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import {
  LibraryBig,
  Heart,
  FolderOpen,
  ChartNoAxesColumn,
  Moon,
  Sun,
  Settings2,
  Upload,
  Search,
  ArrowDownWideNarrow,
  ChevronDown,
  LayoutGrid,
  List,
  Ellipsis,
  LockKeyhole,
  PenLine,
  Trash2,
  BookOpen,
  Plus,
  Download,
  HardDrive,
  Settings,
  Check,
  FolderPlus,
  ArrowLeft,
  CloudUpload,
  Monitor,
} from 'lucide-react'
import {
  db,
  coverUrl,
  type Book,
  type Settings as Config,
  progress,
  clear,
  duration,
  dateKey,
  errorText,
} from './store'
import { backup, restore } from './backup'
import { Icon, Logo, Modal, usePDFPassword } from './ui'
const tabs = ['Library', 'Favorites', 'Collections', 'Reading stats']
const symbols = [LibraryBig, Heart, FolderOpen, ChartNoAxesColumn]
type Props = Config & { open: (b: Book) => void; notify: (s: string) => void }
export default function Library({ prefs, set, open, notify }: Props) {
  const { askPassword, passwordDialog } = usePDFPassword()
  const books = useLiveQuery(() => db.books.toArray(), [], [])
  const shelves: string[] = useLiveQuery(
    async () => (await db.meta.get('library'))?.shelves || [],
    [],
    [],
  )
  const [tab, change] = useState(0),
    [folder, select] = useState(''),
    [query, search] = useState(''),
    [dialog, show] = useState(''),
    [picked, pick] = useState<Book>(),
    [drag, setDrag] = useState(false),
    [busy, work] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const choose = (index: number) => {
    change(index)
    select('')
    search('')
  }
  const close = () => show('')
  const patch = (b: Book, edits: Partial<Book>) => db.books.update(b.id, edits)
  const shown = books
    .filter(
      (b) =>
        (tab !== 1 || b.fav) &&
        (!folder || b.shelves.includes(folder)) &&
        (b.title + ' ' + b.author).toLowerCase().includes(query.toLowerCase().trim()),
    )
    .sort((a, b) =>
      prefs.sort === 'Title'
        ? a.title.localeCompare(b.title)
        : prefs.sort === 'Progress'
          ? progress(b) - progress(a)
          : prefs.sort === 'Added'
            ? b.added - a.added
            : b.opened - a.opened || b.added - a.added,
    )
  const recent = books
    .filter((b) => b.opened && b.page < b.pages)
    .sort((a, b) => b.opened - a.opened)
    .slice(0, 3)
  async function upload(files: File[]) {
    if (!files.length || busy) return
    const errors: string[] = []
    try {
      work('Opening PDFs…')
      const { importPDF } = await import('./pdf')
      for (const file of files) {
        work('Adding ' + file.name)
        try {
          await importPDF(file, askPassword)
        } catch (e) {
          errors.push(file.name + ' · ' + errorText(e))
        }
      }
      if (errors.length < files.length) {
        choose(0)
        set({ sort: 'Added' })
      }
      notify(
        errors.length
          ? errors.join(' · ')
          : files.length === 1
            ? 'Added to your library'
            : files.length + ' PDFs added',
      )
    } catch (e) {
      notify(errorText(e))
    } finally {
      work('')
    }
  }
  function manage(b: Book) {
    pick(b)
    show('Book options')
  }
  function card(b: Book, small = false) {
    return (
      <article className={small ? 'resume' : 'book'} key={b.id}>
        <button className="cover" onClick={() => open(b)} aria-label={'Read ' + b.title}>
          <img
            src={coverUrl(b)}
            draggable={false}
            loading="lazy"
            style={b.added > 0 ? { objectFit: 'contain', background: 'white' } : undefined}
            alt=""
          />
          {b.fav && (
            <span className="ribbon">
              <Heart size={13} fill="currentColor" />
            </span>
          )}
        </button>
        <div className="caption">
          <div className="row between">
            <button className="book-title" title={b.title} onClick={() => open(b)}>
              {b.title}
            </button>
            {!small && (
              <Icon label={'Options for ' + b.title} icon={Ellipsis} onClick={() => manage(b)} />
            )}
          </div>
          <div className="sub">
            {small ? 'Page ' + b.page + ' of ' + b.pages : b.author || b.pages + ' pages'}
          </div>
          <div className="meter">
            <progress max="100" value={progress(b)} />
            {progress(b)}%
          </div>
          {small && (
            <button className="link" onClick={() => open(b)}>
              Continue reading →
            </button>
          )}
        </div>
      </article>
    )
  }
  async function submitForm(name: string) {
    if (!name) return
    if (dialog === 'Rename book' && picked) await patch(picked, { title: name })
    else {
      if (shelves.includes(name)) {
        notify('That collection already exists')
        return
      }
      await db.meta.put({ key: 'library', shelves: [...shelves, name] })
      if (picked && dialog === 'Add to new collection')
        await patch(picked, { shelves: [...picked.shelves, name] })
      else select(name)
    }
    close()
  }
  const add = (
    <button className="primary" onClick={() => input.current?.click()} disabled={!!busy}>
      <Upload size={18} />
      Add PDFs
    </button>
  )
  return (
    <div
      className="library"
      onDragOver={(e) => {
        e.preventDefault()
        setDrag(true)
      }}
      onDragLeave={(e) => {
        if (!e.relatedTarget) setDrag(false)
      }}
      onDrop={(e) => {
        e.preventDefault()
        setDrag(false)
        upload([...e.dataTransfer.files])
      }}
    >
      {passwordDialog}
      <header>
        <div className="wrap row between">
          <button onClick={() => choose(0)}>
            <Logo />
          </button>
          <nav>
            {tabs.map((label, i) => {
              const Glyph = symbols[i]
              return (
                <button key={label} className={tab === i ? 'current' : ''} onClick={() => choose(i)}>
                  <Glyph size={18} />
                  {label}
                </button>
              )
            })}
          </nav>
          <div className="row head-tools">
            <Icon
              label={prefs.dark ? 'Light mode' : 'Dark mode'}
              icon={prefs.dark ? Sun : Moon}
              onClick={() => set({ dark: !prefs.dark })}
            />
            <i />
            <Icon label="Settings" icon={Settings} onClick={() => show('Settings')} />
          </div>
        </div>
      </header>
      <input
        hidden
        type="file"
        multiple
        accept="application/pdf,.pdf"
        ref={input}
        onChange={(e) => {
          upload([...(e.target.files || [])])
          e.target.value = ''
        }}
      />
      <main className="wrap">
        {tab === 0 ? (
          <section
            className="hero"
            onClick={(e) => {
              if (!(e.target as Element).closest('button')) input.current?.click()
            }}
          >
            <h1>My Library</h1>
            <p>Drag &amp; drop PDFs here or browse your device.</p>
            <div className="row">
              {add}
              <span>
                <LockKeyhole size={15} />
                Stored locally on your device
              </span>
            </div>
          </section>
        ) : (
          <div className="section-title row between">
            <h1>{tabs[tab]}</h1>
            {tab === 2 && !folder ? (
              <button className="primary" onClick={() => show('New collection')}>
                <Plus size={18} />
                New collection
              </button>
            ) : (
              tab !== 3 && add
            )}
          </div>
        )}
        {tab === 0 && recent.length > 0 && !query && (
          <section>
            <h2>Continue Reading</h2>
            <div className="recent">{recent.map((b) => card(b, true))}</div>
          </section>
        )}
        {tab === 3 ? (
          <Stats books={books} />
        ) : tab === 2 && !folder ? (
          <div className="folders">
            {shelves.map((f) => (
              <button key={f} onClick={() => select(f)}>
                <FolderOpen />
                <strong>{f}</strong>
                {books.filter((b) => b.shelves.includes(f)).length} books
              </button>
            ))}
            {!shelves.length && (
              <div className="empty">Create a collection to group your books by topic.</div>
            )}
          </div>
        ) : (
          <>
            <div className="shelf-head row between">
              <div className="row">
                {folder && <Icon icon={ArrowLeft} label="All collections" onClick={() => choose(2)} />}
                <h2>{folder || 'Bookshelf'}</h2>
                <span className="count">{shown.length}</span>
                {folder && (
                  <Icon
                    label="Delete collection"
                    icon={Trash2}
                    onClick={() => show('Delete collection')}
                  />
                )}
              </div>
              <div className="row filters">
                <label className="search">
                  <Search size={18} />
                  <input
                    type="search"
                    placeholder="Search books..."
                    aria-label="Search books"
                    value={query}
                    onChange={(e) => search(e.target.value)}
                  />
                </label>
                <label className="sort">
                  <ArrowDownWideNarrow size={18} />
                  <select
                    aria-label="Sort books"
                    value={prefs.sort}
                    onChange={(e) => set({ sort: e.target.value })}
                  >
                    <option value="Recent">Recent</option>
                    <option value="Added">Date added</option>
                    <option>Title</option>
                    <option>Progress</option>
                  </select>
                  <ChevronDown size={15} />
                </label>
                <div className="view">
                  <Icon
                    label="Grid view"
                    icon={LayoutGrid}
                    active={!prefs.list}
                    onClick={() => set({ list: false })}
                  />
                  <Icon
                    label="List view"
                    icon={List}
                    active={prefs.list}
                    onClick={() => set({ list: true })}
                  />
                </div>
              </div>
            </div>
            <div className={prefs.list ? 'book-list' : 'grid'}>{shown.map((b) => card(b))}</div>
            {!shown.length && (
              <div className="empty">
                <BookOpen size={32} />
                {query
                  ? 'No matching books'
                  : tab === 1
                    ? 'Mark a book as a favorite from its options menu.'
                    : folder
                      ? 'Open book options in your library to add books to this collection.'
                      : 'Add your first PDF to start reading.'}
              </div>
            )}
          </>
        )}
      </main>
      {drag && (
        <div className="drop">
          <CloudUpload size={52} />
          Drop PDFs to add them
        </div>
      )}
      {busy && <div className="toast">{busy}</div>}
      {dialog === 'Settings' ? (
        <Preferences {...{ close, notify, prefs, set }} />
      ) : (
        dialog && (
          <Modal title={dialog} close={close}>
            {dialog === 'Book options' && picked ? (
              <>
                <p>
                  {picked.title} · {picked.pages} pages
                </p>
                <div className="options">
                  <button onClick={() => open(picked)}>
                    <BookOpen />
                    Open book
                  </button>
                  <button
                    onClick={() => {
                      patch(picked, { fav: !picked.fav })
                      close()
                    }}
                  >
                    <Heart />
                    {picked.fav ? 'Remove from favorites' : 'Add to favorites'}
                  </button>
                  <button onClick={() => show('Collections')}>
                    <FolderPlus />
                    Manage collections
                  </button>
                  <button onClick={() => show('Rename book')}>
                    <PenLine />
                    Rename
                  </button>
                  <button className="danger" onClick={() => show('Remove book')}>
                    <Trash2 />
                    Remove book
                  </button>
                </div>
              </>
            ) : dialog === 'Collections' && picked ? (
              <div className="options">
                {shelves.map((s) => (
                  <button
                    key={s}
                    onClick={() => {
                      const fresh = {
                        ...picked,
                        shelves: picked.shelves.includes(s)
                          ? picked.shelves.filter((f) => f !== s)
                          : [...picked.shelves, s],
                      }
                      patch(picked, { shelves: fresh.shelves })
                      pick(fresh)
                    }}
                  >
                    {picked.shelves.includes(s) ? <Check /> : <FolderOpen />}
                    {s}
                  </button>
                ))}
                <button onClick={() => show('Add to new collection')}>
                  <Plus />
                  New collection
                </button>
              </div>
            ) : dialog === 'Remove book' && picked ? (
              <>
                <p>Remove “{picked.title}” and its annotations from this library?</p>
                <button
                  className="primary red"
                  onClick={async () => {
                    await db.transaction('rw', db.books, db.files, async () => {
                      await db.books.delete(picked.id)
                      await db.files.delete(picked.id)
                    })
                    close()
                  }}
                >
                  Remove
                </button>
              </>
            ) : dialog === 'Delete collection' ? (
              <>
                <p>Delete “{folder}”? Books will stay in your library.</p>
                <button
                  className="primary red"
                  onClick={async () => {
                    await db.transaction('rw', db.meta, db.books, async () => {
                      await db.meta.put({ key: 'library', shelves: shelves.filter((s) => s !== folder) })
                      await db.books.toCollection().modify((b) => {
                        b.shelves = b.shelves.filter((s) => s !== folder)
                      })
                    })
                    choose(2)
                    close()
                  }}
                >
                  Delete
                </button>
              </>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  submitForm(String(new FormData(e.currentTarget).get('name')).trim())
                }}
              >
                <input
                  name="name"
                  required
                  autoFocus
                  placeholder="Name"
                  maxLength={150}
                  defaultValue={dialog === 'Rename book' ? picked?.title : ''}
                />
                <button className="primary">Save</button>
              </form>
            )}
          </Modal>
        )
      )}
    </div>
  )
}
function Preferences({
  prefs,
  set,
  close,
  notify,
}: Config & { close: () => void; notify: (s: string) => void }) {
  const [storage, update] = useState<StorageEstimate>({}),
    [loading, show] = useState(''),
    [ready, offline] = useState(false)
  useEffect(() => {
    navigator.storage?.estimate?.().then(update)
    navigator.serviceWorker?.ready.then(() => offline(true))
  }, [])
  const input = useRef<HTMLInputElement>(null)
  async function action(type: string, job: () => Promise<void>) {
    try {
      show(type)
      await job()
      if (type !== 'Exporting') location.reload()
    } catch (e) {
      alert('Unable to finish. ' + errorText(e))
    } finally {
      show('')
    }
  }
  const mb = (v: number) =>
    v > 1024 ** 3 ? (v / 1024 ** 3).toFixed(1) + ' GB' : (v / 1024 ** 2).toFixed(1) + ' MB'
  return (
    <Modal title="Settings" close={close}>
      <h3>
        <HardDrive size={19} />
        Device storage
      </h3>
      {storage.quota ? (
        <>
          <progress value={storage.usage} max={storage.quota} />
          <small>
            {mb(storage.usage || 0)} used · {mb(storage.quota - (storage.usage || 0))} available
          </small>
        </>
      ) : (
        <small>Browser storage estimate unavailable</small>
      )}
      <p>
        Your PDFs stay in this browser. Clearing site data or running low on space can erase them. Save
        regular backups. Backups contain unencrypted notes, reading history and book details, even for
        password-protected PDFs. Store them privately and only restore backups you trust.
      </p>
      <small className="row">
        <Monitor size={16} />
        {ready
          ? 'Available offline'
          : import.meta.env.DEV
            ? 'Offline caching runs in production builds'
            : 'Offline cache not ready'}
      </small>
      <div className="options">
        <button disabled={!!loading} onClick={() => action('Exporting', backup)}>
          <Download />
          Export backup
        </button>
        <button disabled={!!loading} onClick={() => input.current?.click()}>
          <Upload />
          Import backup
        </button>
        <input
          type="file"
          hidden
          ref={input}
          accept=".zip"
          onChange={(e) => {
            const file = e.target.files?.[0]
            if (file && confirm('Replace your library and settings with this backup?'))
              action('Restoring', () => restore(file))
            e.target.value = ''
          }}
        />
        <button
          className="danger"
          disabled={!!loading}
          onClick={() => {
            if (
              confirm(
                'Erase all books, annotations, reading history and preferences? This cannot be undone.',
              )
            )
              action('Clearing', clear)
          }}
        >
          <Trash2 />
          Clear local data
        </button>
      </div>
      {loading && <p>{loading}…</p>}
      <h3>
        <Settings2 size={19} />
        Reader shortcuts
      </h3>
      {Object.entries(prefs.keys).map(([key, val]) => (
        <div className="row between shortcut" key={key}>
          {key}
          <input
            aria-label={key + ' key'}
            value={val}
            readOnly
            onFocus={(e) => e.target.select()}
            onKeyDown={(e) => {
              if (
                ['Tab', 'Escape', 'Control', 'Shift', 'Alt', 'Meta'].includes(e.key) ||
                e.ctrlKey ||
                e.metaKey
              )
                return
              e.preventDefault()
              if (Object.values(prefs.keys).includes(e.key)) return notify('Shortcut already in use')
              set({ keys: { ...prefs.keys, [key]: e.key } })
            }}
          />
        </div>
      ))}
      <small>Select a shortcut and press its new key.</small>
    </Modal>
  )
}
function Stats({ books }: { books: Book[] }) {
  const days = useLiveQuery(() => db.days.toArray(), [], [])
  const byDay = new Map(days.map((d) => [d.date, d.seconds]))
  function ago(n: number) {
    const d = new Date()
    d.setDate(d.getDate() - n)
    return d
  }
  let streak = 0,
    offset = byDay.has(dateKey()) ? 0 : 1
  while (byDay.has(dateKey(ago(streak + offset)))) streak++
  const week = Array.from({ length: 7 }, (_, i) => ago(6 - i))
  const peak = Math.max(1, ...week.map((d) => byDay.get(dateKey(d)) || 0))
  return (
    <section className="stats">
      <div className="recent">
        {[
          ['Today', duration(byDay.get(dateKey()) || 0)],
          ['Reading streak', streak + (streak === 1 ? ' day' : ' days')],
          ['All time', duration(days.reduce((s, d) => s + d.seconds, 0))],
        ].map(([label, val]) => (
          <div key={label}>
            {label}
            <h2>{val}</h2>
          </div>
        ))}
      </div>
      <h2>Last seven days</h2>
      <div className="week">
        {week.map((d) => {
          const s = byDay.get(dateKey(d)) || 0
          return (
            <div key={dateKey(d)}>
              {duration(s)}
              <span style={{ height: 4 + (150 * s) / peak }} />
              {d.toLocaleDateString(undefined, { weekday: 'short' })}
            </div>
          )
        })}
      </div>
      <h2>Time by book</h2>
      {books
        .filter((b) => b.opened)
        .map((b) => (
          <p className="row between" key={b.id}>
            {b.title}
            <strong>{duration(b.seconds)}</strong>
          </p>
        ))}
    </section>
  )
}
