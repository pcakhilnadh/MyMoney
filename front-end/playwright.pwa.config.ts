import { defineConfig } from '@playwright/test'
import { isolatedBrowser, serveBuild } from './e2e/isolation'

// Runs against the production build so the service worker is active.
export default defineConfig({
  testDir: './e2e-pwa',
  use: { baseURL: 'http://localhost:4173', launchOptions: isolatedBrowser },
  webServer: serveBuild(4173, 'node_modules/.cache/e2e-pwa-dist'),
})
