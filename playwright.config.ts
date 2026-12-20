import { defineConfig } from '@playwright/test'
import { existsSync } from 'node:fs'
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
export default defineConfig({
  testDir: 'tests',
  workers: 1,
  timeout: 65000,
  expect: { timeout: 10000 },
  use: {
    baseURL: 'http://127.0.0.1:5297',
    launchOptions: { executablePath: existsSync(chrome) ? chrome : undefined },
    viewport: { width: 1366, height: 900 },
    screenshot: 'only-on-failure',
  },
  globalSetup: './tests/server.ts',
})
