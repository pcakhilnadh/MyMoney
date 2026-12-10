import { defineConfig } from '@playwright/test'

/** Google Play store screenshots: `npx playwright test -c playwright.store.config.ts`. */
export default defineConfig({
  testDir: './store-screens',
  use: { baseURL: 'http://localhost:5173' },
  webServer: {
    command: 'npm run dev -- --port 5173',
    url: 'http://localhost:5173',
    reuseExistingServer: true,
  },
})
