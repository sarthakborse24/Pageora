import Dexie, { type Table } from 'dexie'
import classics from './classics.json'
declare const __BOOK_URLS__: Record<string, string>
function editionUrl(id: string, format: 'jpg' | 'pdf') {
  const path = '/books/' + id + '.' + format
  return import.meta.env.PROD ? __BOOK_URLS__[path] : path
}

// Older installations and restored backups store the original unversioned path.
export function coverUrl(book: Book) {
  return book.added > 0 ? book.cover : editionUrl(book.id, 'jpg')
}
export const protectedCover = '/mark.svg'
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
export function parsePreferences(value: unknown): Prefs {
  const prefs = value as Prefs
  if (
    !prefs ||
    typeof prefs !== 'object' ||
    Object.keys(prefs).some((k) => !Object.hasOwn(defaults, k)) ||
    !Object.entries(defaults).every(([k, v]) => typeof prefs[k as keyof Prefs] === typeof v) ||
    !prefs.keys ||
    Object.keys(prefs.keys).length !== Object.keys(defaults.keys).length ||
    !Object.keys(defaults.keys).every((k) => {
      const key = prefs.keys[k as keyof Prefs['keys']]
      return typeof key === 'string' && key.length > 0 && key.length <= 64
    }) ||
    !['Recent', 'Title', 'Progress', 'Added'].includes(prefs.sort) ||
    !['Light', 'Dark', 'Sepia', 'Warm', 'Wood', 'Minimal', 'Custom'].includes(prefs.theme) ||
    !/^#[a-f\d]{6}$/i.test(prefs.background) ||
    !(prefs.brightness >= 40 && prefs.brightness <= 130) ||
    !(prefs.speed >= 200 && prefs.speed <= 1500) ||
    prefs.voice.length > 2048
  )
    throw Error('Invalid backup settings.')
  return prefs
}
export function preferences(): Prefs {
  try {
    return parsePreferences({ ...defaults, ...JSON.parse(localStorage.pageora) })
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
const starterBooks: Book[] = classics.map((b, i) => ({
  ...empty,
  ...b,
  cover: '/books/' + b.id + '.jpg',
  added: -i,
}))

// Only add the second set once. Respect readers who cleared the starter shelf.
db.version(2)
  .stores({})
  .upgrade(async (tx) => {
    const books = tx.table<Book, string>('books')
    const original = ['64317', '1342', '2701', '17396', '35', '1661']
    if (!(await books.where('id').anyOf(original).count())) return
    const additions = ['11', '345', '120', '55', '174', '45']
    await books.bulkAdd(starterBooks.filter((book) => additions.includes(book.id)))
  })

export async function start() {
  await db.transaction('rw', db.books, db.meta, async () => {
    if (await db.meta.get('library')) return
    await db.meta.add({ key: 'library', shelves: [] })
    await db.books.bulkAdd(starterBooks)
  })
}
export async function source(id: string) {
  if (classics.some((b) => b.id === id)) {
    const r = await fetch(editionUrl(id, 'pdf'))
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
  // Keep the app-provided extension readable even for titles with direction overrides.
  a.download = name.replace(/[\\/:*?"<>|\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '_')
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 60000)
}
export async function clear() {
  await db.transaction('rw', db.tables, async () => {
    for (const t of db.tables) await t.clear()
    await db.meta.add({ key: 'library', shelves: [] })
  })
  localStorage.removeItem('pageora')
}
