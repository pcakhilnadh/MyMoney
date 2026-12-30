import { defineConfig } from '@playwright/test'
import { isolatedBrowser, serveBuild } from './e2e/isolation'

export default defineConfig({
  testDir: './e2e',
  use: {
    baseURL: 'http://localhost:5183',
    // The offline cache has its own suite (playwright.pwa.config.ts); here it would hide requests.
    serviceWorkers: 'block',
    launchOptions: isolatedBrowser,
  },
  webServer: serveBuild(5183, 'node_modules/.cache/e2e-dist'),
})
