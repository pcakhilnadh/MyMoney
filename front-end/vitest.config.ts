import { defineConfig } from 'vitest/config'
import path from 'node:path'

// Fixtures are written in UTC; pin the zone so local-day logic is the same on every machine.
process.env.TZ = 'UTC'

export default defineConfig({
  resolve: { alias: { '@': path.resolve(import.meta.dirname, './src') } },
  test: { include: ['src/**/*.test.ts'] },
})
