import classics from '../src/classics.json' with { type: 'json' }
import { test, expect, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import PDFKit from 'pdfkit'

async function exportBackup(page: Page) {
  const event = page.waitForEvent('download')
  await page.getByText('Export backup', { exact: true }).click()
  return unzipSync(readFileSync(await (await event).path()))
}

async function restore(page: Page, entries: Record<string, Uint8Array>) {
  page.once('dialog', (dialog) => dialog.accept())
  await page.locator('input[accept=".zip"]').setInputFiles({
    name: 'library.zip',
    mimeType: 'application/zip',
    buffer: Buffer.from(zipSync(entries)),
  })
}

test('production protections apply to the online and offline library', async ({ page, context }) => {
  const policy = readFileSync('dist/_headers', 'utf-8')
  const response = await page.goto('/')
  const headers = response!.headers()
  for (const key of [
    'content-security-policy',
    'referrer-policy',
    'permissions-policy',
    'x-content-type-options',
    'x-frame-options',
    'cross-origin-resource-policy',
    'cross-origin-opener-policy',
  ]) {
    expect(headers[key]).toBeTruthy()
    expect(policy.toLowerCase()).toContain(key + ': ' + headers[key].toLowerCase())
  }
  const csp = headers['content-security-policy']
  for (const directive of [
    "default-src 'none'",
    "worker-src 'self'",
    "connect-src 'self'",
    "frame-ancestors 'none'",
    "form-action 'none'",
  ])
    expect(csp).toContain(directive)
  expect(csp).not.toContain("'unsafe-eval'")
  expect(csp).not.toMatch(/script-src[^;]*'unsafe-inline'/)
  expect(headers['x-frame-options']).toBe('DENY')
  expect(headers['referrer-policy']).toBe('no-referrer')
  await page.waitForFunction(() => !!navigator.serviceWorker.controller)
  await context.setOffline(true)
  const cached = await page.reload()
  expect(cached!.fromServiceWorker()).toBe(true)
  expect(cached!.headers()['content-security-policy']).toBe(csp)
  await expect(page.locator('.book')).toHaveCount(classics.length)
})

test('invalid backup data and failed settings writes leave the library intact', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.book')).toHaveCount(classics.length)
  await page.getByLabel('Settings').click()
  const original = await exportBackup(page)
  const before = await page.evaluate(() => localStorage.pageora)
  const data = JSON.parse(strFromU8(original['library.json']))
  const book = data.books[0]
  const entries = (patch: object) => ({ 'library.json': strToU8(JSON.stringify({ ...data, ...patch })) })
  const failed = async (files: Record<string, Uint8Array>, message: string) => {
    const errors: string[] = []
    const listener = async (dialog: import('@playwright/test').Dialog) => {
      if (dialog.type() === 'alert') {
        errors.push(dialog.message())
        await dialog.accept()
      }
    }
    page.on('dialog', listener)
    await restore(page, files)
    await expect.poll(() => errors[0]).toContain(message)
    page.off('dialog', listener)
    await expect(page.locator('.book')).toHaveCount(classics.length)
    expect(await page.evaluate(() => localStorage.pageora)).toBe(before)
  }
  await failed(entries({ prefs: { ...data.prefs, theme: 'unknown' } }), 'Invalid backup settings')
  await failed(entries({ books: [{ ...book, page: book.pages + 1 }] }), 'Invalid Pageora backup')
  await failed(
    entries({
      books: [{ ...book, marks: [{ kind: 'note', points: [], boxes: [], color: '#ffffff' }] }],
    }),
    'Invalid Pageora backup',
  )
  await failed({ ...original, 'unexpected.txt': strToU8('extra') }, 'Invalid Pageora archive entry')
  const id = '00000000-0000-4000-8000-000000000000'
  await failed(
    { ...entries({ books: [{ ...book, id, added: 1 }] }), [id + '.pdf']: strToU8('not a PDF') },
    'Invalid or mismatched PDF',
  )
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException('Storage full', 'QuotaExceededError')
    }
  })
  await failed(entries({ books: [], prefs: { ...data.prefs, dark: true } }), 'Storage full')
  await page.reload()
  await expect(page.locator('.book')).toHaveCount(classics.length)
})

test('protected imports keep the original, omit decrypted previews and require unlock after restore', async ({
  page,
}) => {
  const pass = 'test-only-password'
  const buffer = await new Promise<Buffer>((resolve) => {
    const doc = new PDFKit({ userPassword: pass })
    const chunks: Buffer[] = []
    doc.on('data', (b) => chunks.push(b))
    doc.on('end', () => resolve(Buffer.concat(chunks)))
    doc.text('Private page')
    doc.end()
  })
  await page.goto('/')
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'Locked.pdf', mimeType: 'application/pdf', buffer })
  const password = page.getByLabel('PDF password')
  await password.fill(pass)
  await password.press('Enter')
  const cover = page.getByLabel('Read Locked', { exact: true }).first()
  await expect(cover).toBeVisible()
  await page.getByLabel('Settings').click()
  const files = await exportBackup(page)
  const raw = strFromU8(files['library.json'])
  expect(raw).not.toContain(pass)
  const manifest = JSON.parse(raw)
  const book = manifest.books.find((b: { title: string }) => b.title === 'Locked')
  expect(book.cover).toBe('/mark.svg')
  expect(Buffer.from(files[book.id + '.pdf']).equals(buffer)).toBe(true)
  // Simulate a backup made before protected previews were removed.
  manifest.version = 1
  book.cover = 'data:image/jpeg;base64,AAAA'
  files['library.json'] = strToU8(JSON.stringify(manifest))
  await restore(page, files)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(cover.locator('img')).toHaveAttribute('src', '/mark.svg')
  await cover.click()
  await password.fill(pass)
  await password.press('Enter')
  await expect(page.locator('.textLayer')).toContainText('Private page')
  await page.getByLabel('Export', { exact: true }).click()
  const confirmation = page.waitForEvent('dialog')
  const click = page.getByText('Annotated PDF', { exact: true }).click()
  const dialog = await confirmation
  expect(dialog.message()).toContain('unprotected')
  await dialog.dismiss()
  await click
})
