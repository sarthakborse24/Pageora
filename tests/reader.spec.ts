import { test, expect, type Page } from '@playwright/test'
import { PDFDocument, degrees } from 'pdf-lib'
import { readFileSync } from 'node:fs'
import PDFKit from 'pdfkit'
async function fixture() {
  const file = await PDFDocument.create()
  for (let i = 0; i < 5; i++) {
    const p = file.addPage([380, 550])
    if (i === 4) continue
    p.drawText('Orientation testing with printed English words.', { size: 13, x: 40, y: 480 })
    p.drawText('An oak tree stands alone in the valley.', { size: 13, x: 40, y: 450 })
    p.setRotation(degrees(i * 90))
  }
  return Buffer.from(await file.save())
}
const btn = (p: Page, name: string) => p.getByRole('button', { name, exact: true }).first()
const open = async (p: Page, title: string) => {
  await btn(p, 'Read ' + title).click()
  await p.locator('.sheet canvas').first().waitFor()
}
const upload = async (p: Page, name: string, buffer: Buffer) =>
  p
    .locator('input[type=file]')
    .first()
    .setInputFiles({ name: name + '.pdf', mimeType: 'application/pdf', buffer })
test.beforeEach(async ({ page }) => {
  page.on('pageerror', (e) => console.error('Browser error', e.message))
  page.on('console', (c) => {
    if (c.type() === 'error') console.error(c.text().slice(0, 200))
  })
  await page.goto('/')
  await expect(page.locator('.book')).toHaveCount(6)
})
test('upload, auto-rotate, ranges, blank page, annotations, undo, export and reopening', async ({
  page: p,
}) => {
  const original = await fixture()
  await upload(p, 'Orientation', original)
  await open(p, 'Orientation')
  await btn(p, 'Next page').click()
  await expect(p.locator('[data-page="2"]')).toHaveAttribute('data-rotation', '270')
  await expect(p.locator('[data-page="3"]')).toHaveAttribute('data-rotation', '180')
  const line = await p
    .locator('[data-page="2"] .textLayer span')
    .filter({ hasText: 'Orientation' })
    .first()
    .boundingBox()
  const sheet = await p.locator('[data-page="2"]').boundingBox()
  expect(line!.width).toBeGreaterThan(line!.height * 5)
  expect(Math.abs((line!.x - sheet!.x) / sheet!.width - 40 / 380)).toBeLessThan(0.01)
  await btn(p, 'Bookmark page').click()
  await btn(p, 'Single page').click()
  await btn(p, 'Rotate pages').click()
  await p.getByLabel('Rotation scope').selectOption('Selected pages')
  await p.getByLabel('Page range').fill('2, 4-5')
  await btn(p, '90°').click()
  await btn(p, 'Close panel').click()
  await expect(p.locator('[data-page="2"]')).toHaveAttribute('data-rotation', '0')
  await btn(p, 'Sticky note').click()
  await p.locator('.paper').click({ position: { x: 126, y: 110 } })
  await p.locator('textarea').fill('Remember this insight')
  await btn(p, 'Save note').click()
  await expect(p.locator('.pin')).toBeVisible()
  await btn(p, 'Undo').click()
  await expect(p.locator('.pin')).toHaveCount(0)
  await btn(p, 'Redo').click()
  const xy = await p.locator('.pin').boundingBox()
  await p.mouse.move(xy!.x + 10, xy!.y + 10)
  await p.mouse.down()
  await p.mouse.move(xy!.x + 70, xy!.y + 70, { steps: 8 })
  await p.mouse.up()
  await expect.poll(async () => (await p.locator('.pin').boundingBox())?.x).toBeGreaterThan(xy!.x + 40)
  await btn(p, 'Draw').click()
  const rect = await p.locator('.sheet').boundingBox()
  await p.mouse.move(rect!.x + 100, rect!.y + 150)
  await p.mouse.down()
  await p.mouse.move(rect!.x + 250, rect!.y + 250, { steps: 16 })
  await p.mouse.up()
  await expect(p.locator('.ink polyline')).toHaveCount(1)
  await btn(p, 'Zoom in').click()
  await expect(p.locator('.percent')).toHaveText('120%')
  await btn(p, 'Export').click()
  const download = p.waitForEvent('download')
  await btn(p, 'Annotated PDF').click()
  const exported = await PDFDocument.load(readFileSync(await (await download).path()))
  expect(exported.getPageCount()).toBe(5)
  expect(exported.getPage(1).node.Annots()?.size()).toBe(1)
  expect(exported.getPage(2).getRotation().angle).toBe(0)
  await p.reload()
  await open(p, 'Orientation')
  await expect(p.getByLabel('Page number')).toHaveValue('2')
  await expect(p.locator('.pin')).toHaveAttribute('title', 'Remember this insight')
  await expect(btn(p, 'Remove bookmark')).toBeVisible()
  await expect(p.locator('.ink polyline')).toHaveCount(1)
  await p.getByLabel('Page number').fill('5')
  await p.keyboard.press('Enter')
  await expect(p.getByText('Blank page')).toBeVisible()
})
test('large PDF, outline, search, highlights, dictionary, offline cache', async ({
  page: p,
  context,
}) => {
  await open(p, 'Moby Dick')
  await btn(p, 'Pages and bookmarks').click()
  await btn(p, 'Contents').click()
  await p.locator('.result').filter({ hasText: 'Loomings' }).first().click()
  await btn(p, 'Close panel').click()
  await expect(p.locator('.textLayer span').filter({ hasText: 'Ishmael' }).first()).toBeVisible()
  await btn(p, 'Search in book').click()
  await p.getByPlaceholder('Find in book').fill('Ishmael')
  await p.keyboard.press('Enter')
  await p.locator('.result').first().waitFor()
  await btn(p, 'Close panel').click()
  const target = p.locator('.textLayer span').filter({ hasText: 'Call me Ishmael' }).first()
  await target.evaluate((el) => {
    const range = document.createRange()
    range.setStart(el.firstChild!, 0)
    range.setEnd(el.firstChild!, 4)
    window.getSelection()!.removeAllRanges()
    window.getSelection()!.addRange(range)
  })
  await btn(p, 'Define word').click()
  await expect(p.locator('dialog p')).toContainText('call —')
  await btn(p, 'Close').click()
  await btn(p, 'Highlight selection').click()
  await expect(p.locator('[data-mark=highlight]')).toHaveCount(1)
  await p.evaluate(() => navigator.serviceWorker.ready.then(() => true))
  await context.setOffline(true)
  await p.reload()
  await open(p, 'Moby Dick')
  await expect(p.locator('[data-mark=highlight]')).toHaveCount(1)
  await p.getByLabel('Page number').fill('701')
  await p.keyboard.press('Enter')
  await expect(p.locator('[data-page="701"] canvas')).toBeVisible()
  await expect(p.locator('.sheet')).toHaveCount(2)
})
test('collections, favorites, backup, clear and restore', async ({ page: p }) => {
  await upload(p, 'Example', await fixture())
  await btn(p, 'Options for Example').click()
  await btn(p, 'Add to favorites').click()
  await btn(p, 'Favorites').click()
  await expect(p.locator('.book')).toHaveCount(1)
  await btn(p, 'Options for Example').click()
  await btn(p, 'Manage collections').click()
  await btn(p, 'New collection').click()
  await p.getByPlaceholder('Name').fill('Summer')
  await btn(p, 'Save').click()
  await btn(p, 'Settings').click()
  const downloaded = p.waitForEvent('download')
  await btn(p, 'Export backup').click()
  const backup = await (await downloaded).path()
  p.on('dialog', (d) => d.accept())
  await btn(p, 'Clear local data').click()
  await expect(p.locator('.empty')).toBeVisible()
  await btn(p, 'Settings').click()
  await p
    .locator('input[accept=".zip"]')
    .setInputFiles({ name: 'restore.zip', mimeType: 'application/zip', buffer: readFileSync(backup) })
  await expect(p.locator('.book')).toHaveCount(7)
  await btn(p, 'Collections').click()
  await p.getByText('Summer').click()
  await open(p, 'Example')
})
test('image-only scan orientation via offline OSD worker', async ({ page: p }) => {
  const jpg = await p.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 1150
    c.height = 1500
    const ctx = c.getContext('2d')!
    ctx.fillStyle = 'white'
    ctx.fillRect(0, 0, c.width, c.height)
    ctx.fillStyle = 'black'
    ctx.font = '25px Georgia'
    for (let i = 0; i < 40; i++)
      ctx.fillText(
        'The quiet afternoon brought us down to the garden, where fresh flowers grew.',
        50,
        70 + i * 34,
      )
    return c.toDataURL('image/jpeg', 0.94)
  })
  const file = await PDFDocument.create()
  const page = file.addPage([575, 750])
  const img = await file.embedJpg(jpg)
  page.drawImage(img, { x: 0, y: 0, width: 575, height: 750 })
  page.setRotation(degrees(90))
  await upload(p, 'Scanned', Buffer.from(await file.save()))
  await open(p, 'Scanned')
  await expect(p.locator('.sheet')).toHaveAttribute('data-rotation', '270', { timeout: 24000 })
})
test('password and invalid file handling', async ({ page: p }) => {
  const encrypted = await new Promise<Buffer>((resolve) => {
    const doc = new PDFKit({ userPassword: 'open-sesame' })
    const chunks: Buffer[] = []
    doc.on('data', (chunk) => chunks.push(chunk))
    doc.on('end', () => resolve(Buffer.concat(chunks)))
    doc.text('A password protected book with text')
    doc.end()
  })
  await upload(p, 'Invalid', Buffer.from('Not a PDF'))
  await expect(p.getByRole('status')).toContainText('invalid')
  p.on('dialog', (d) => d.accept('open-sesame'))
  await upload(p, 'Protected', encrypted)
  await open(p, 'Protected')
  await expect(p.locator('.textLayer')).toContainText('password protected')
})
