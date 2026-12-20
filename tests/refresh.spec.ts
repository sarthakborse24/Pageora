import { test, expect } from '@playwright/test'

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
