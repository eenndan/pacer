// The workers of films, exports and voices, out of the page's own build (SRV-96). Vite makes each worker by itself, and what it has in common with the page (how a frame is drawn, a lap's figures, the words) was
// in both: 14 KB of all, gzipped. Here export/media.worker.ts and what it asks for are files of the page's build, and share the others. Of these alone: they come at a press, and a file more
// is nothing beside a film. The scan's would bring the page 35 KB it does not need, and those of pictures and comparisons are waited for.
import { dirname, join, resolve } from 'node:path'

const MEDIA = join(import.meta.dirname, '../src/export/media.worker.ts'), LAZY = '__workerImport'
export function workerPlugin() {
  const refs = new Map()
  /** Where a module will be, asked of the build that makes a file of it. */
  const at = (ctx, id) => { if (!refs.has(id)) refs.set(id, ctx.emitFile({ type: 'chunk', id, name: id.split('/').pop().replace(/\.ts$/, '') })); return `import.meta.ROLLUP_FILE_URL_${refs.get(id)}` }
  return {
    name: 'pacer-workers', apply: 'build', enforce: 'pre',
    buildStart() { refs.clear() },
    transform(code, id) {
      if (id === MEDIA) return { map: null, code: code.replace(/\bimport\('([^']+)'\)/g, (_, to) => `${LAZY}(${at(this, resolve(dirname(id), `${to}.ts`))})`) }   // or Vite would have them fetched by the page's helper, which looks for a document
      if (code.includes('media.worker.ts')) return { map: null, code: code.replace(/new URL\('([^']+)', import\.meta\.url\)/g, (all, to) => (resolve(dirname(id), to) === MEDIA ? at(this, MEDIA) : all)) }
    },
    generateBundle: { order: 'post', handler(_, bundle) {
      const files = Object.values(bundle).filter((c) => c.type === 'chunk'), page = files.find((c) => c.facadeModuleId?.endsWith('index.html'))
      // Each file is asked for once the one that names it is there: five rounds for an export's, half a second of a slow line. Asked for all at once here, but for those that lead in a circle, whose order is theirs.
      const under = (f, all = new Set()) => { for (const d of bundle[f]?.imports ?? []) if (!all.has(d)) { all.add(d); under(d, all) } return all }
      const round = (f) => [f, ...under(f)].some((d) => under(d).has(d))
      for (const c of files) c.code = c.code.replace(new RegExp(`${LAZY}\\((new URL\\("([^"]+)",\\s*import\\.meta\\.url\\)\\.href)\\)`, 'g'), (_, at, to) => {
        const all = [...under(`assets/${to}`)].filter((f) => !round(f)).map((f) => f.split('/').pop())
        return `(${JSON.stringify(all.join(' '))}.split(" ").map(f=>f&&import("./"+f).catch(()=>{})),import(${at}))`   // what fails is said by the import that needs it
      })
      if (files.some((c) => c.code.includes(LAZY))) this.error('worker-plugin: an import() of the worker is not as it was')
      for (const ref of refs.values()) {
        const all = new Set(), take = (f) => { if (!all.has(f)) { all.add(f); for (const d of bundle[f]?.imports ?? []) take(d) } }
        take(this.getFileName(ref))
        // What the page has and a worker has not: its first file, with all that begins there, and style sheets.
        const no = [...all].find((f) => f === page?.fileName || bundle[f]?.viteMetadata?.importedCss.size)
        if (no) this.error(`worker-plugin: ${this.getFileName(ref)} leads to ${no}, which is the page's`)
      }
    } },
  }
}
