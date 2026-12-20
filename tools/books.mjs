import sharp from 'sharp'
import fs from 'node:fs'
import PDFDocument from 'pdfkit'

const titles = [
  [64317, 'The Great Gatsby', 'F. Scott Fitzgerald', 0, /^[IVX]+$/],
  [1342, 'Pride and Prejudice', 'Jane Austen', 669, /^CHAPTER [IVXLCDM]+\.?$/i],
  [2701, 'Moby Dick', 'Herman Melville', 300, /^(CHAPTER \d+\.|Epilogue$|ETYMOLOGY|EXTRACTS)/i],
  [17396, 'The Secret Garden', 'Frances Hodgson Burnett', 89, /^CHAPTER [IVXL]+$/],
  [35, 'The Time Machine', 'H. G. Wells', 30, /^([IVX]+\.|Epilogue)/],
  [1661, 'The Adventures of Sherlock Holmes', 'Arthur Conan Doyle', 23, /^[IVX]+\. [A-Z]/],
]
await sharp('work/hero.png').webp({ quality: 92 }).toFile('public/valley.webp')

const records = []
for (const [index, [id, title, author, start, heading]] of titles.entries()) {
  const base = 'public/books/' + id
  await sharp('work/covers.png')
    .extract({ left: [1, 419, 837][index % 3], top: index < 3 ? 1 : 628, width: 416, height: 625 })
    .jpeg({ quality: 96 })
    .toFile(base + '.jpg')
  let raw = fs
    .readFileSync('work/' + id + '.txt', 'utf8')
    .split(/\*\*\* START.*?\*\*\*/)[1]
    .split(/\*\*\* END/)[0]
    .trim()
    .replaceAll('\r', '')
  if (id === 17396) raw = raw.split('Transcriber')[0]
  if (id === 64317) raw = raw.slice(raw.indexOf('I\n\nIn my younger'))
  let body = raw
    .split('\n')
    .slice(start)
    .join('\n')
    .replace(/^Chapter I\.\]/, 'CHAPTER I.')
    .replace(/\[Illustration[\s\S]*?\]/gi, '')
    .replace(/_|\[Pg \d+\]/g, '')
  let doc = new PDFDocument({
    size: [440, 660],
    margins: { left: 45, right: 45, top: 54, bottom: 50 },
    info: { Title: title, Author: author },
  })
  doc.pipe(fs.createWriteStream(base + '.pdf'))
  doc.image(base + '.jpg', 0, 0, { width: 440, height: 660 })
  let pages = 1,
    chapters = 0
  doc.on('pageAdded', () => {
    pages++
    doc.save()
    doc.page.margins.bottom = 0
    doc
      .font('Times-Roman')
      .fontSize(9)
      .fillColor('#69726d')
      .text((pages % 2 ? title : author).toUpperCase(), 45, 26, {
        width: 350,
        align: 'center',
        characterSpacing: 1.1,
        lineBreak: false,
      })
    doc.text(String(pages), 45, 629, { lineBreak: false, width: 350, align: 'center' })
    doc.restore()
    doc.page.margins.bottom = 50
    doc.font('Times-Roman').fontSize(14).fillColor('#1c2322')
    doc.x = 45
    doc.y = 54
  })
  for (let paragraph of body.trim().split(/\n\s*\n/)) {
    const t = paragraph.trim().replace(/\s+/g, ' ')
    if (!t) continue
    if ((heading.test(t) && t.length < 114) || pages === 1) {
      if (pages === 1 || doc.y > 115) doc.addPage()
      doc.outline.addItem(t.slice(0, 90))
      chapters++
      doc
        .font('Times-Bold')
        .fontSize(21)
        .fillColor('#224d42')
        .text(t, 45, 94, { align: 'center' })
        .moveDown()
    } else
      doc
        .font('Times-Roman')
        .fontSize(14)
        .fillColor('#1c2322')
        .text(t, { align: 'justify', lineGap: 3.5, paragraphGap: 5 })
  }
  doc.end()
  console.log(title, pages, chapters)
  records.push({ id: String(id), title, author, pages })
}
fs.writeFileSync('src/classics.json', JSON.stringify(records, null, 2))
