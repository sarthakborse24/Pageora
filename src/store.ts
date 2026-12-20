import Dexie, { type Table } from 'dexie'
import classics from './classics.json'
export type Point = [number, number]
export type Box = [number, number, number, number]
export type Mark = {
  id: string
  page: number
  kind: 'highlight' | 'underline' | 'strike' | 'note' | 'pen'
  color: string
  text: string
  boxes: Box[]
  points: Point[]
}
export type Book = {
  id: string
  title: string
  author: string
  pages: number
  cover: string
  added: number
  opened: number
  fav: boolean
  shelves: string[]
  page: number
  marks: Mark[]
  bookmarks: number[]
  rot: Record<number, number>
  seconds: number
  turns: number
}
export const empty = {
  opened: 0,
  fav: false,
  shelves: [],
  page: 1,
  marks: [],
  bookmarks: [],
  rot: {},
  seconds: 0,
  turns: 0,
}
export const defaults = {
  dark: false,
  list: false,
  sort: 'Recent',
  theme: 'Light',
  background: '#c4d8ce',
  brightness: 100,
  speed: 650,
  flat: matchMedia('(prefers-reduced-motion: reduce)').matches || navigator.hardwareConcurrency <= 2,
  sound: false,
  spread: true,
  auto: true,
  crop: false,
  hide: true,
  keys: {
    Previous: 'ArrowLeft',
    Next: 'ArrowRight',
    Bookmark: 'b',
    Focus: 'f',
    Search: '/',
    Rotate: 'r',
  },
  voice: '',
}
export type Prefs = typeof defaults
export type Settings = { prefs: Prefs; set: (v: Partial<Prefs>) => void }
export function preferences(): Prefs {
  try {
    return { ...defaults, ...JSON.parse(localStorage.pageora) }
  } catch {
    return defaults
  }
}
export const db = new Dexie('Pageora') as Dexie & {
  books: Table<Book, string>
  files: Table<{ id: string; file: Blob }, string>
  days: Table<{ date: string; seconds: number }, string>
  meta: Table<{ key: string; shelves: string[] }, string>
}
db.version(1).stores({ books: 'id', files: 'id', days: 'date', meta: 'key' })
export async function start() {
  await db.transaction('rw', db.books, db.meta, async () => {
    if (await db.meta.get('library')) return
    await db.meta.add({ key: 'library', shelves: [] })
    await db.books.bulkAdd(
      classics.map((b, i) => ({ ...empty, ...b, cover: '/books/' + b.id + '.jpg', added: -i })),
    )
  })
}
export async function source(id: string) {
  if (classics.some((b) => b.id === id)) {
    const r = await fetch('/books/' + id + '.pdf')
    if (!r.ok) throw Error('This edition is unavailable. Reconnect and try again.')
    return r.blob()
  }
  const row = await db.files.get(id)
  if (!row) throw Error('PDF not found on this device.')
  return row.file
}
export const dateKey = (d = new Date()) =>
  [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
  ].join('-')
export function track(id: string, seconds: number) {
  const date = dateKey()
  return db.transaction('rw', db.days, db.books, async () => {
    const day = await db.days.get(date)
    await db.days.put({ date, seconds: (day?.seconds || 0) + seconds })
    await db.books.update(id, (b) => {
      b.seconds += seconds
    })
  })
}
export const progress = (b: Book) => (b.opened ? Math.max(1, Math.round((100 * b.page) / b.pages)) : 0)
export const duration = (seconds: number) =>
  seconds < 60
    ? Math.round(seconds) + 's'
    : (seconds >= 3600 ? Math.floor(seconds / 3600) + 'h ' : '') + (Math.floor(seconds / 60) % 60) + 'm'
export const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err))
export function save(file: Blob, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(file)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 60000)
}
export async function backup() {
  const { zipSync, strToU8 } = await import('fflate')
  const [books, days, meta] = await Promise.all([
    db.books.toArray(),
    db.days.toArray(),
    db.meta.toArray(),
  ])
  const data: Record<string, Uint8Array> = {
    'library.json': strToU8(JSON.stringify({ version: 1, books, days, meta, prefs: preferences() })),
  }
  for (const b of books)
    if (b.added > 0) data[b.id + '.pdf'] = new Uint8Array(await (await source(b.id)).arrayBuffer())
  save(new Blob([zipSync(data, { level: 0 }) as BlobPart]), 'Pageora-' + dateKey() + '.zip')
}
export async function restore(zip: File) {
  const { unzipSync, strFromU8 } = await import('fflate')
  const data = unzipSync(new Uint8Array(await zip.arrayBuffer()))
  const { books, days, meta, prefs, version } = JSON.parse(strFromU8(data['library.json']))
  if (
    !prefs?.keys ||
    !Object.keys(defaults.keys).every((k) => typeof prefs.keys[k] === 'string') ||
    !/^#[a-f\d]{6}$/i.test(prefs.background)
  )
    throw Error('Invalid backup settings')
  if (
    version !== 1 ||
    !Array.isArray(books) ||
    !Array.isArray(days) ||
    !Array.isArray(meta) ||
    !meta.some((m) => m.key === 'library')
  )
    throw Error('Invalid Pageora backup')
  await db.transaction('rw', db.tables, async () => {
    for (const t of db.tables) await t.clear()
    for (const b of books as Book[]) {
      if (
        typeof b.title !== 'string' ||
        !Number.isInteger(b.pages) ||
        b.pages < 1 ||
        !b.rot ||
        !Array.isArray(b.bookmarks) ||
        !Array.isArray(b.marks) ||
        !Array.isArray(b.shelves) ||
        b.marks.some(
          (m) => !/^#[0-9a-f]{6}$/i.test(m.color) || !Array.isArray(m.boxes) || !Array.isArray(m.points),
        )
      )
        throw Error('Invalid book')
      if (classics.some((c) => c.id === b.id)) b.cover = '/books/' + b.id + '.jpg'
      else {
        const bytes = data[b.id + '.pdf']
        if (!bytes || !/^data:image\/(jpeg|png|webp);base64,/.test(b.cover))
          throw Error('Missing book data')
        await db.files.put({
          id: b.id,
          file: new Blob([bytes as BlobPart], { type: 'application/pdf' }),
        })
      }
      await db.books.add(b)
    }
    await db.days.bulkAdd(days)
    await db.meta.bulkAdd(meta)
  })
  localStorage.pageora = JSON.stringify(prefs)
}
export async function clear() {
  await db.transaction('rw', db.tables, async () => {
    for (const t of db.tables) await t.clear()
    await db.meta.add({ key: 'library', shelves: [] })
  })
  localStorage.removeItem('pageora')
}
