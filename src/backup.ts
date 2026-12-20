import classics from './classics.json'
import {
  db,
  dateKey,
  save,
  preferences,
  parsePreferences,
  protectedCover,
  type Book,
  type Mark,
} from './store'

// Both zipSync and unzipSync hold the archive and its contents in memory.
const MiB = 1024 * 1024
const maxArchive = 512 * MiB
const maxManifest = 32 * MiB
const maxFiles = 10000
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i
const tooLarge = 'Backup exceeds the 512 MiB archive, 32 MiB metadata or 10,000 PDF limit.'

export async function backup() {
  const { zipSync, strToU8 } = await import('fflate')
  const [books, days, meta, files] = await db.transaction('r', db.tables, () =>
    Promise.all([db.books.toArray(), db.days.toArray(), db.meta.toArray(), db.files.toArray()]),
  )
  // Old libraries may still have first-page previews for locked documents.
  // Never copy those into new backups. Rebuild previews from the actual PDF.
  for (const b of books) if (b.added > 0) b.cover = protectedCover
  if (!books.every(validBook)) throw Error('Cannot back up invalid library data.')
  const manifest = strToU8(JSON.stringify({ version: 2, books, days, meta, prefs: preferences() }))
  if (
    manifest.length > maxManifest ||
    files.length > maxFiles ||
    files.reduce((sum, row) => sum + row.file.size, manifest.length) > maxArchive
  )
    throw Error(tooLarge)
  const data: Record<string, Uint8Array> = { 'library.json': manifest }
  const imports = new Set(books.filter((b) => b.added > 0).map((b) => b.id))
  for (const { id, file } of files) {
    if (!uuid.test(id) || !imports.delete(id)) throw Error('Unexpected PDF in library.')
    data[id + '.pdf'] = new Uint8Array(await file.arrayBuffer())
  }
  if (imports.size) throw Error('Missing PDF in library.')
  const archive = zipSync(data, { level: 0 })
  if (archive.length > maxArchive) throw Error(tooLarge)
  save(new Blob([archive as BlobPart]), 'Pageora-' + dateKey() + '.zip')
}

async function unpack(zip: File) {
  if (zip.size > maxArchive) throw Error(tooLarge)
  const { unzipSync } = await import('fflate')
  const names = new Set<string>()
  let expanded = 0
  return unzipSync(new Uint8Array(await zip.arrayBuffer()), {
    // Filter runs before allocating the expanded entry. Accept only Pageora's flat layout.
    filter({ name, size, originalSize, compression }) {
      const manifest = name === 'library.json'
      if (
        names.has(name) ||
        (!manifest && !(name.endsWith('.pdf') && uuid.test(name.slice(0, -4)))) ||
        !Number.isSafeInteger(originalSize) ||
        originalSize <= 0 ||
        ![0, 8].includes(compression) ||
        (compression === 0 && size !== originalSize)
      )
        throw Error('Invalid Pageora archive entry.')
      names.add(name)
      expanded += originalSize
      if (names.size > maxFiles + 1 || expanded > maxArchive || (manifest && originalSize > maxManifest))
        throw Error(tooLarge)
      return true
    },
  })
}

const text = (v: unknown, max = 4096) => typeof v === 'string' && v.length <= max
const count = (v: number) => Number.isSafeInteger(v) && v >= 0
const strings = (list: unknown) => Array.isArray(list) && list.every((s) => text(s))
const validPage = (n: number, pages: number) => Number.isInteger(n) && n >= 1 && n <= pages
function validMark(m: Mark, pages: number) {
  if (
    !m ||
    !text(m.id) ||
    !uuid.test(m.id) ||
    !validPage(m.page, pages) ||
    !text(m.text, 1_000_000) ||
    !text(m.color) ||
    !/^#[0-9a-f]{6}$/i.test(m.color) ||
    !Array.isArray(m.points) ||
    !Array.isArray(m.boxes)
  )
    return false
  if (m.kind === 'note' || m.kind === 'pen') {
    return (
      !m.boxes.length &&
      (m.kind === 'note' ? m.points.length === 1 : m.points.length >= 2) &&
      m.points.every(
        (p) =>
          Array.isArray(p) && p.length === 2 && p.every((v) => Number.isFinite(v) && v >= 0 && v <= 1),
      )
    )
  }
  // Browser text selections may extend slightly beyond the edge of a page.
  return (
    ['highlight', 'underline', 'strike'].includes(m.kind) &&
    !m.points.length &&
    m.boxes.length > 0 &&
    m.boxes.every(
      (b) =>
        Array.isArray(b) &&
        b.length === 4 &&
        b[2] > 0 &&
        b[3] > 0 &&
        b.every((v) => Number.isFinite(v) && Math.abs(v) <= 2),
    )
  )
}

function validBook(b: Book) {
  return (
    b &&
    text(b.id) &&
    text(b.title) &&
    text(b.author) &&
    typeof b.fav === 'boolean' &&
    Number.isSafeInteger(b.added) &&
    count(b.opened) &&
    count(b.seconds) &&
    count(b.turns) &&
    Number.isInteger(b.pages) &&
    b.pages <= 100000 &&
    validPage(b.page, b.pages) &&
    strings(b.shelves) &&
    Array.isArray(b.bookmarks) &&
    b.bookmarks.every((n) => validPage(n, b.pages)) &&
    Array.isArray(b.marks) &&
    b.marks.every((m) => validMark(m, b.pages)) &&
    new Set(b.marks.map((m) => m.id)).size === b.marks.length &&
    b.rot &&
    typeof b.rot === 'object' &&
    !Array.isArray(b.rot) &&
    Object.entries(b.rot).every(
      ([n, angle]) => String(+n) === n && validPage(+n, b.pages) && [0, 90, 180, 270].includes(angle),
    )
  )
}

export async function restore(zip: File) {
  const data = await unpack(zip)
  if (!data['library.json']) throw Error('Missing backup metadata.')
  const { books, days, meta, prefs, version } = JSON.parse(
    new TextDecoder('utf-8', { fatal: true }).decode(data['library.json']),
  )
  const settings = JSON.stringify(parsePreferences(prefs))
  if (
    ![1, 2].includes(version) ||
    !Array.isArray(books) ||
    !books.every(validBook) ||
    new Set(books.map((b) => b.id)).size !== books.length ||
    !Array.isArray(days) ||
    !days.every((d) => d && text(d.date) && /^\d{4}-\d{2}-\d{2}$/.test(d.date) && count(d.seconds)) ||
    new Set(days.map((d) => d.date)).size !== days.length ||
    !Array.isArray(meta) ||
    meta.length !== 1 ||
    meta[0]?.key !== 'library' ||
    !strings(meta[0].shelves)
  )
    throw Error('Invalid Pageora backup.')

  const files: { id: string; file: Blob }[] = []
  for (const b of books as Book[]) {
    const classic = classics.find((c) => c.id === b.id)
    if (classic) {
      if (b.added > 0 || b.pages !== classic.pages) throw Error('Invalid built-in book.')
      b.cover = '/books/' + b.id + '.jpg'
      continue
    }
    const bytes = data[b.id + '.pdf']
    if (!uuid.test(b.id) || b.added <= 0 || !bytes) throw Error('Missing book data.')
    const file = new Blob([bytes as BlobPart], { type: 'application/pdf' })
    delete data[b.id + '.pdf']
    const { restoreCover } = await import('./pdf')
    b.cover = await restoreCover(file, b.pages)
    files.push({ id: b.id, file })
  }
  if (Object.keys(data).length !== 1) throw Error('Unexpected PDF in backup.')

  // Complete all parsing before replacing anything. Abort IndexedDB on a settings
  // write failure, and undo the settings change if the database commit fails.
  const previous = localStorage.getItem('pageora')
  let changed = false
  try {
    await db.transaction('rw', db.tables, async () => {
      for (const t of db.tables) await t.clear()
      await db.files.bulkAdd(files)
      await db.books.bulkAdd(books)
      await db.days.bulkAdd(days)
      await db.meta.bulkAdd(meta)
      localStorage.setItem('pageora', settings)
      changed = true
    })
  } catch (error) {
    if (changed) {
      if (previous === null) localStorage.removeItem('pageora')
      else localStorage.setItem('pageora', previous)
    }
    throw error
  }
}
