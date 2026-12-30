/** An API address that never answers: the app runs local-first, and tests fake what they need. */
export const NO_API = 'http://api.invalid/api'

/** Fails these at once: web fonts come from the internet and can stall a page load. */
export const isolatedBrowser = {
  args: [
    '--host-resolver-rules=MAP fonts.googleapis.com ~NOTFOUND, MAP fonts.gstatic.com ~NOTFOUND, MAP api.invalid ~NOTFOUND',
  ],
}

/** Builds the app into its own folder and serves it, leaving `dist` and the dev server alone. */
export const serveBuild = (port: number, outDir: string) => ({
  command: `npx vite build --outDir ${outDir} --emptyOutDir && npx vite preview --outDir ${outDir} --port ${port} --strictPort`,
  url: `http://localhost:${port}`,
  env: { VITE_API_URL: NO_API },
  reuseExistingServer: false,
  timeout: 120_000,
})
