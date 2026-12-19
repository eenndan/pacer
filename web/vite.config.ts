import { defineConfig } from 'vite'

// The dev server and preview send the same isolation headers public/_headers gives the
// static site, so SharedArrayBuffer / cross-origin behaviour matches production locally.
const isolation = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
}

export default defineConfig({
  esbuild: { jsx: 'automatic', jsxImportSource: 'preact' },
  build: {
    target: 'es2022',
    // Keep the entry chunk free of the modulepreload polyfill: the critical path is small
    // and every lazy chunk is fetched on idle by main.ts anyway.
    modulePreload: { polyfill: false },
  },
  server: { headers: isolation },
  preview: { headers: isolation },
})
