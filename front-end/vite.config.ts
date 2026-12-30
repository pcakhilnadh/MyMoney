import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig, type Plugin } from 'vite'
import path from 'node:path'
import { execSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { mcpHtml, llmsText } from './src/content/mcp-html.ts'

// Stamped into the build, so the profile can show which build is running.
const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as {
  version: string
}
function buildCommit() {
  const fromHost = process.env.VERCEL_GIT_COMMIT_SHA ?? process.env.GITHUB_SHA
  if (fromHost) return fromHost.slice(0, 7)
  try {
    return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim()
  } catch {
    return ''
  }
}

/** Writes the public MCP page as readable HTML, next to the app's empty shell. */
function searchablePages(): Plugin {
  return {
    name: 'searchable-pages',
    apply: 'build',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'llms.txt', source: llmsText() })
    },
    writeBundle({ dir }) {
      const index = path.join(dir ?? 'dist', 'index.html')
      writeFileSync(
        path.join(path.dirname(index), 'mcp.html'),
        mcpHtml(readFileSync(index, 'utf8')),
      )
    },
  }
}

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __BUILD_TIME__: JSON.stringify(new Date().toISOString()),
    __BUILD_COMMIT__: JSON.stringify(buildCommit()),
  },
  resolve: { alias: { '@': path.resolve(import.meta.dirname, './src') } },
  plugins: [
    react(),
    tailwindcss(),
    searchablePages(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      // The PDF viewer is only for exported reports, which need a connection anyway.
      workbox: {
        globIgnores: ['**/pdf*'],
        // Pages the server makes, such as allowing an AI assistant, and plain files are not the app.
        navigateFallbackDenylist: [/^\/api\//, /^\/\.well-known\//, /\.(txt|xml|json)$/],
      },
      manifest: {
        id: '/',
        name: 'MyTracker',
        short_name: 'MyTracker',
        description: 'Manage your money, food and habits in one place',
        theme_color: '#0A0A0F',
        background_color: '#0A0A0F',
        display: 'standalone',
        orientation: 'portrait',
        scope: '/',
        start_url: '/',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: 'icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
    }),
  ],
})
