import { test, expect } from '@playwright/test'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import classics from '../src/classics.json' with { type: 'json' }

test.describe('mobile cache updates', () => {
  test.use({ isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 } })
  test('old cached covers and PDFs cannot override the current editions', async ({ page, context }) => {
    await page.goto('/')
    await page.waitForFunction(() => !!navigator.serviceWorker.controller)
    await page.evaluate(async () => {
      const key = (await caches.keys()).find((key) => key.startsWith('pageora-'))!
      const cache = await caches.open(key)
      for (const ext of ['jpg', 'pdf']) {
        await cache.put('/books/64317.' + ext, new Response('stale'))
      }
    })
    await context.setOffline(true)
    await page.reload()
    const covers = page.locator('.book img')
    await expect(covers).toHaveCount(classics.length)
    for (const [i, book] of classics.entries()) {
      const hash = createHash('sha256')
        .update(readFileSync('public/books/' + book.id + '.jpg'))
        .digest('hex')
      await expect(covers.nth(i)).toHaveAttribute(
        'src',
        '/books/' + book.id + '-' + hash.slice(0, 16) + '.jpg',
      )
    }
    await covers.first().evaluate((img: HTMLImageElement) => img.decode())
    await page.getByLabel('Read The Great Gatsby', { exact: true }).click()
    await expect(page.locator('.sheet canvas')).toBeVisible()
  })
  test('a stale offline homepage does not take over online visits', async ({ page, context }) => {
    await page.goto('/')
    await page.waitForFunction(() => !!navigator.serviceWorker.controller)
    await expect(page.locator('.book')).toHaveCount(12)
    await page.evaluate(async () => {
      localStorage.setItem('saved-setting', 'keep')
      const key = (await caches.keys()).find((key) => key.startsWith('pageora-'))!
      const cache = await caches.open(key)
      const shell = await cache.match('/')
      const html = (await shell!.text()).replace('<body', '<body data-offline-copy="old"')
      await cache.put('/', new Response(html, { headers: shell!.headers }))
    })
    await page.reload()
    await expect(page.locator('.book')).toHaveCount(12)
    await expect(page.locator('body')).not.toHaveAttribute('data-offline-copy', 'old')
    await context.setOffline(true)
    await page.goto('/library')
    await expect(page.locator('body')).toHaveAttribute('data-offline-copy', 'old')
    await expect(page.locator('.book')).toHaveCount(12)
    await context.setOffline(false)
    await page.reload()
    await expect(page.locator('body')).not.toHaveAttribute('data-offline-copy', 'old')
    expect(await page.evaluate(() => localStorage.getItem('saved-setting'))).toBe('keep')
  })
})

test('reload after the offline worker takes control on Cloudflare Pages', async ({ page, context }) => {
  const index = await page.request.get('/index.html', { maxRedirects: 0 })
  expect(index.status()).toBe(308)
  expect(index.headers().location).toBe('/')
  await page.goto('/')
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null)
  for (const offline of [false, true]) {
    await context.setOffline(offline)
    const response = await page.reload()
    expect(response?.fromServiceWorker()).toBe(true)
    await expect(page.getByRole('heading', { name: 'My Library' })).toBeVisible()
  }
})
