import { PDFDocument, PDFHexString, degrees, rgb } from 'pdf-lib'
import type { Doc } from './pdf'
import { norm, rotate, rotateBox, imageOf } from './pdf'
import { type Book, type Point, save, source } from './store'
export async function annotated(
  book: Book,
  doc: Doc,
  encrypted: boolean,
  report: (label: string) => void,
) {
  const pdf = encrypted
    ? await PDFDocument.create()
    : await PDFDocument.load(await (await source(book.id)).arrayBuffer())
  if (pdf.isEncrypted) throw Error('Cannot export encrypted PDF with this password.')
  for (let n = 1; n <= book.pages; n++) {
    const marks = book.marks.filter((m) => m.page === n)
    if (!encrypted && !marks.length && book.rot[n] === undefined) continue
    report('Preparing page ' + n + ' of ' + book.pages)
    if (encrypted) {
      const original = await doc.getPage(n)
      const v = original.getViewport({ scale: 1 })
      const page = pdf.addPage([v.width, v.height])
      const canvas = await imageOf(original, 1540)
      const img = await pdf.embedJpg(canvas.toDataURL('image/jpeg', 0.9))
      page.drawImage(img, { x: 0, y: 0, width: v.width, height: v.height })
      canvas.width = 0
    }
    const page = pdf.getPage(n - 1)
    const { x: left, y: bottom, width: w, height: h } = page.getCropBox()
    const r = page.getRotation().angle
    const point = (p: Point) => {
      const [x, y] = rotate(p, -r)
      return { x: left + x * w, y: bottom + (1 - y) * h }
    }
    for (const m of marks) {
      const color = rgb(
        ...([1, 3, 5].map((i) => parseInt(m.color.slice(i, i + 2), 16) / 255) as [
          number,
          number,
          number,
        ]),
      )
      if (m.kind === 'note') {
        const { x, y } = point(m.points[0])
        const ref = pdf.context.register(
          pdf.context.obj({
            Type: 'Annot',
            Subtype: 'Text',
            Rect: [x - 9, y - 9, x + 9, y + 9],
            Contents: PDFHexString.fromText(m.text),
            Name: 'Comment',
            C: [1, 0.8, 0.13],
            F: 4,
            Open: false,
          }),
        )
        page.node.addAnnot(ref)
      } else if (m.kind === 'pen') {
        for (let j = 1; j < m.points.length; j++)
          page.drawLine({
            start: point(m.points[j - 1]),
            end: point(m.points[j]),
            color,
            thickness: 0.0035 * Math.min(w, h),
          })
      } else
        for (const box of m.boxes) {
          const [x, y, width, height] = box
          if (m.kind === 'highlight') {
            const [X, Y, W, H] = rotateBox(box, -r)
            page.drawRectangle({
              x: left + X * w,
              y: bottom + (1 - Y - H) * h,
              width: W * w,
              height: H * h,
              color,
              opacity: 0.4,
            })
          } else {
            const line = y + height * (m.kind === 'underline' ? 0.91 : 0.5)
            page.drawLine({
              start: point([x, line]),
              end: point([x + width, line]),
              color,
              thickness: 1.3,
            })
          }
        }
    }
    page.setRotation(degrees(norm(r + (book.rot[n] || 0))))
  }
  save(
    new Blob([(await pdf.save()) as BlobPart], { type: 'application/pdf' }),
    book.title + ' - annotated.pdf',
  )
}
