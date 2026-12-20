import {
  getDocument,
  GlobalWorkerOptions,
  PasswordResponses,
  type PDFDocumentProxy,
  type PDFPageProxy,
} from 'pdfjs-dist'
import worker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { db, empty, protectedCover, type Box, type Point } from './store'
GlobalWorkerOptions.workerSrc = worker
export type Doc = PDFDocumentProxy
export type Page = PDFPageProxy
export const norm = (n: number) => ((n % 360) + 360) % 360
export const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))
export function rotate([x, y]: Point, r: number): Point {
  switch (norm(r)) {
    case 90:
      return [1 - y, x]
    case 180:
      return [1 - x, 1 - y]
    case 270:
      return [y, 1 - x]
    default:
      return [x, y]
  }
}
export function rotateBox([x, y, w, h]: Box, r: number): Box {
  const a = rotate([x, y], r),
    b = rotate([x + w, y + h], r)
  return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])]
}
type AskPassword = (incorrect: boolean) => Promise<string | null>
async function startPDF(file: Blob) {
  const engine = location.origin + '/engine/'
  return getDocument({
    data: await file.arrayBuffer(),
    canvasMaxAreaInBytes: 64 * 1024 * 1024,
    isEvalSupported: false,
    standardFontDataUrl: engine + 'fonts/',
    cMapUrl: engine + 'cmaps/',
    cMapPacked: true,
    wasmUrl: engine + 'wasm/',
  })
}

// An encrypted backup can be recognized without asking for a password.
// Its actual page count is checked by the reader on the next unlock.
export async function restoreCover(file: Blob, pages: number) {
  const task = await startPDF(file)
  try {
    const doc = await task.promise
    if (doc.numPages !== pages) throw Error('Page count mismatch')
    return await makeCover(doc)
  } catch (error) {
    if ((error as Error).name === 'PasswordException') return protectedCover
    throw Error('Invalid or mismatched PDF in backup.')
  } finally {
    await task.destroy()
  }
}

export async function loadPDF(file: Blob, askPassword: AskPassword) {
  const task = await startPDF(file)
  let encrypted = false
  let canceled = false
  task.onPassword = async (submit: (s: string | Error) => void, reason: number) => {
    encrypted = true
    const reply = await askPassword(reason === PasswordResponses.INCORRECT_PASSWORD)
    if (reply === null) {
      canceled = true
      submit(Error('Password entry canceled'))
      return
    }
    submit(reply)
  }
  try {
    const doc = await task.promise
    return { doc, encrypted }
  } catch (err) {
    void task.destroy()
    if (canceled) throw Error('Password entry canceled.')
    throw Error(
      (err as Error).name === 'InvalidPDFException'
        ? 'This PDF is damaged or invalid.'
        : 'Could not open the PDF. Check the file and password.',
    )
  }
}
export async function imageOf(p: Page, width: number) {
  const v = p.getViewport({ scale: 1 })
  const viewport = p.getViewport({ scale: Math.min(width / v.width, 2000 / v.height) })
  const canvas = document.createElement('canvas')
  canvas.width = Math.ceil(viewport.width)
  canvas.height = Math.ceil(viewport.height)
  await p.render({ canvas, viewport }).promise
  return canvas
}
async function makeCover(doc: Doc) {
  const canvas = await imageOf(await doc.getPage(1), 430)
  return canvas.toDataURL('image/jpeg', 0.88)
}
export async function importPDF(file: File, askPassword: AskPassword) {
  if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') throw Error('Choose a PDF file.')
  const { doc, encrypted } = await loadPDF(file, askPassword)
  try {
    const cover = encrypted ? protectedCover : await makeCover(doc)
    const id = crypto.randomUUID()
    const book = {
      ...empty,
      id,
      title: file.name.replace(/\.pdf$/i, '') || 'Untitled',
      author: '',
      cover,
      pages: doc.numPages,
      added: Date.now(),
    }
    await db.transaction('rw', db.files, db.books, async () => {
      await db.files.add({ id, file })
      await db.books.add(book)
    })
  } finally {
    await doc.destroy()
  }
}
export async function pageText(doc: Doc, n: number) {
  const page = await doc.getPage(n)
  const text = (await page.getTextContent()).items
    .map((i) => ('str' in i ? i.str : ''))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim()
  return text
}
export async function contents(doc: Doc) {
  const result: { title: string; page: number; level: number }[] = []
  type Entries = NonNullable<Awaited<ReturnType<Doc['getOutline']>>>
  async function visit(items: Entries, level: number) {
    for (const item of items) {
      try {
        const dest = typeof item.dest === 'string' ? await doc.getDestination(item.dest) : item.dest
        if (dest) {
          const index = typeof dest[0] === 'number' ? dest[0] : await doc.getPageIndex(dest[0])
          result.push({ title: item.title, page: index + 1, level })
        }
      } catch {
        /* A malformed destination shouldn't hide the rest of an outline. */
      }
      await visit(item.items, level + 1)
    }
  }
  await visit((await doc.getOutline()) || [], 0)
  return result
}
async function createDetector() {
  const { createWorker, OEM } = await import('tesseract.js')
  const root = location.origin + '/engine'
  return createWorker('osd', OEM.TESSERACT_ONLY, {
    workerPath: root + '/ocr.js',
    workerBlobURL: false,
    corePath: root + '/core.js',
    langPath: root,
    legacyCore: true,
    legacyLang: true,
    cacheMethod: 'none',
    errorHandler: () => {},
  })
}
let detector: ReturnType<typeof createDetector> | undefined
let queue = Promise.resolve()
let idleTimeout = 0
function detect(p: Page, active: () => boolean) {
  let result = 0
  const next = queue.then(async () => {
    if (!active()) return
    clearTimeout(idleTimeout)
    const raster = await imageOf(p, 1350)
    const w = await (detector ??= createDetector())
    if (!active()) return
    const { data } = await w.detect(raster)
    // Tesseract.js already reports the clockwise correction in image coordinates.
    if ((data.orientation_confidence ?? 0) >= 12) result = norm(data.orientation_degrees ?? 0)
  })
  queue = next
    .catch(() => {
      detector = undefined
    })
    .finally(() => {
      clearTimeout(idleTimeout)
      idleTimeout = window.setTimeout(() => {
        const old = detector
        detector = undefined
        old?.then((worker) => worker.terminate()).catch(() => {})
      }, 45000)
    })
  return next.then(() => result)
}
export type Analysis = { blank: boolean; crop: Box; rotation: number }
export const uncut: Box = [0, 0, 1, 1]
export async function analyze(p: Page, auto: boolean, active: () => boolean): Promise<Analysis> {
  const [text, thumb] = await Promise.all([p.getTextContent(), imageOf(p, 225)])
  const votes = [0, 0, 0, 0]
  for (const item of text.items) {
    if (!('str' in item)) continue
    const [a, b] = item.transform
    const correction = (Math.atan2(b, a) * 180) / Math.PI - p.rotate
    if (Math.abs(correction - Math.round(correction / 90) * 90) < 10)
      votes[norm(Math.round(correction / 90) * 90) / 90] += item.str.trim().length
  }
  const total = votes.reduce((a, b) => a + b, 0)
  const best = Math.max(...votes)
  let rotation = auto && total >= 20 && best / total > 0.82 ? votes.indexOf(best) * 90 : 0
  const { width: w, height: h } = thumb,
    px = thumb.getContext('2d')!.getImageData(0, 0, w, h).data
  let x0 = w,
    y0 = h,
    x1 = 0,
    y1 = 0,
    count = 0
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4
      if (Math.min(px[i], px[i + 1], px[i + 2]) < 232) {
        count++
        x0 = Math.min(x0, x)
        y0 = Math.min(y0, y)
        x1 = Math.max(x1, x)
        y1 = Math.max(y1, y)
      }
    }
  const blank = count < 5 && total === 0
  if (auto && total < 10 && count > 150 && active()) rotation = await detect(p, active)
  const mx = Math.max(0, Math.min(x0, w - x1 - 1) - 5) / w,
    my = Math.max(0, Math.min(y0, h - y1 - 1) - 5) / h
  return {
    blank,
    rotation,
    crop: blank
      ? uncut
      : [Math.min(0.25, mx), Math.min(0.25, my), 1 - 2 * Math.min(0.25, mx), 1 - 2 * Math.min(0.25, my)],
  }
}
export function pageRange(value: string, count: number) {
  const out = new Set<number>()
  for (const part of value.split(',')) {
    const match = part.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/)
    if (!match) return []
    const a = +match[1],
      b = +(match[2] || a)
    if (a < 1 || b < a || b > count) return []
    for (let n = a; n <= b; n++) out.add(n)
  }
  return [...out]
}
