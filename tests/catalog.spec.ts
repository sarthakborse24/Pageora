import { expect, test } from '@playwright/test'
import classics from '../src/classics.json' with { type: 'json' }

test('upgrades an existing shelf once without changing old books or restoring removals', async ({
  page,
}) => {
  await page.goto('/mark.svg')
  await page.evaluate(async (title) => {
    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.open('Pageora', 10) // Dexie schema v1
      req.onupgradeneeded = () => {
        const db = req.result
        db.createObjectStore('meta', { keyPath: 'key' }).put({ key: 'library', shelves: [] })
        db.createObjectStore('days', { keyPath: 'date' })
        db.createObjectStore('files', { keyPath: 'id' })
        db.createObjectStore('books', { keyPath: 'id' }).put({
          ...title,
          cover: '/books/64317.jpg',
          page: 23,
          opened: 1234,
          added: 0,
          fav: true,
          shelves: [],
          marks: [],
          bookmarks: [23],
          rot: {},
          turns: 10,
          seconds: 240,
        })
      }
      req.onerror = () => reject(req.error)
      req.onsuccess = () => {
        req.result.close()
        resolve()
      }
    })
  }, classics[0])
  await page.goto('/')
  await expect(page.locator('.book')).toHaveCount(7)
  await expect(page.locator('.resume .sub')).toContainText('Page 23')
  await expect(page.getByLabel('Read Moby Dick')).toHaveCount(0)
  await page.getByLabel('Options for Dracula').click()
  await page.getByRole('button', { name: 'Remove book' }).click()
  await page.getByRole('button', { name: 'Remove', exact: true }).click()
  await expect(page.locator('.book')).toHaveCount(6)
  await page.reload()
  await expect(page.locator('.book')).toHaveCount(6)
  await expect(page.getByLabel('Read Dracula')).toHaveCount(0)
})

test('all six additions open offline with searchable text and chapter navigation', async ({
  page,
  context,
}) => {
  await page.goto('/')
  await page.waitForFunction(() => !!navigator.serviceWorker.controller)
  await context.setOffline(true)
  for (const book of classics.slice(6, 12)) {
    await page
      .getByLabel('Read ' + book.title, { exact: true })
      .first()
      .click()
    await expect(page.locator('.sheet canvas')).toBeVisible()
    await page.getByLabel('Pages and bookmarks').click()
    await page.getByRole('button', { name: 'Contents' }).click()
    await page.locator('.result').last().click()
    await page.getByLabel('Close panel').click()
    await expect(page.locator('.textLayer span').first()).toBeAttached()
    await page.getByLabel('Back to library').click()
  }
})
