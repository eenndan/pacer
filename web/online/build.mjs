// `node online/build.mjs`: the app whose pages ask the server, into dist-online/. `npm run build` knows nothing of it: that app stays on this machine.
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'
import { inWorkers, words } from './instead.mjs'

const web = fileURLToPath(new URL('..', import.meta.url)), here = join(web, 'online')
const FILES = ['analyses', 'beside', 'collections', 'days', 'drivers', 'duels', 'messages', 'places', 'puzzle', 'reviews', 'stories']
/** Modules of src/, by what stands in their place here. One that is not written yet leaves the page's own. */
const INSTEAD = {
  'social/api.ts': 'api.ts',
  'compare/laid.ts': 'laid.ts',
  'pages/index.ts': 'pages.ts',
  'community/reader.ts': 'reader.ts',
  'community/store.ts': 'store.ts',
  'talk/keep.ts': 'talk.ts',
  'community/asMe.tsx': 'asMe.tsx',
  'social/EditProfile.tsx': 'editProfile.tsx',
  'social/Privacy.tsx': 'privacy.tsx',
  'social/phone.tsx': 'phone.tsx',
  'community/news.ts': 'news.ts',
  'badges/load.ts': 'badges.ts',
  'social/clipState.ts': 'clipState.ts',
  'social/linkWords.ts': 'linkWords.ts',
  'social/linkOf.ts': 'linkOf.ts',
  'friends/names.ts': 'names.ts',
  'clubs/records.ts': 'clubs.ts',
  'clubs/tell.ts': 'tell.ts',
  'boards/pages.ts': 'boardPages.ts',
  'boards/few.ts': 'boardFew.ts',
  'boards/places.ts': 'boardPlaces.ts',
  'social/lists.ts': 'lists.ts',
  'boards/names.ts': 'boardNames.ts',
  'store/card.ts': 'card.ts',
  // The store of one browser and its sample.
  'social/localApi.ts': 'localApi.ts',
  'community/scenes.ts': 'scenes.ts',
  'social/sampleEpoch.ts': 'sampleEpoch.ts',
  'social/later.ts': 'later.ts',
  'social/whose.ts': 'whose.ts',
  'duels/drive.ts': 'drive.ts',
  'social/inOut.ts': 'inOut.ts',
  ...Object.fromEntries(FILES.map((f) => [`community/api/${f}.ts`, `community/${f}.ts`])),
}
const to = new Map(Object.entries(INSTEAD).filter(([, b]) => existsSync(join(here, b))).map(([a, b]) => [join(web, 'src', a), join(here, b)]))
const instead = {
  name: 'pacer-online', enforce: 'pre',
  async resolveId(id, from) {
    if (!from || !id.startsWith('.')) return null
    const real = (await this.resolve(id, from, { skipSelf: true }))?.id
    // What stands in for a module may itself use the real one; everybody else gets the one that stands in.
    return to.get(real) === from ? null : to.get(real) ?? null
  },
}
await build({ root: web, configFile: join(web, 'vite.config.ts'), logLevel: 'warn', plugins: [instead, words(web)], worker: { plugins: () => [inWorkers()] }, define: { 'import.meta.env.VITE_ONLINE': '"1"' }, build: { outDir: 'dist-online', emptyOutDir: true, reportCompressedSize: false } })
console.log('dist-online is built')
