// The page's dynamic imports (WEB-133): Vite wraps each one in a helper that fetches the chunk's style sheets first. This is
// that helper, smaller, and it tries once more. A chunk can fail to come for a moment (a lost connection, a 503), and WebKit
// refuses every import still under way when the page is left: asked again half a second later the first is there, and the
// second is never asked, nor said to have failed, because the page is gone. What fails twice is the caller's to say;
// in the online app it is asked for until the line is back (online/offline.ts `pacerFile`, SRV-94).
// Vite's own remembers a style sheet as fetched even when it did not come; here it is forgotten, or the page would open bare.
// One that neither comes nor fails for 8 s is asked for once more beside the first, by an address of its own, or it would wait behind it, and whichever comes first is taken:
// in WebKit two of them kept a page empty for good, and on a slow line the first may still be coming (SRV-94).
// What index.html names itself is looked for once: gone through anew for each of a page's 100 files it took a slow phone a third of a second (SRV-92).
//
// Vite also writes into every chunk the files that each of its import()s needs, by their names: 120 lists of nearly the same files, 73 KB of the
// page gzipped (SRV-71). Here an import() says its own name alone, and one table beside the helper says what each file asks for by itself; the rest is
// found by going on from there. The build fails where that way does not give Vite's list, its style sheets in their order: a sheet's place among the others counts.
const ID = '\0vite/preload-helper.js'

const TABLE = '__PACER_PARTS__'
const HELPER = `
const held = {}
let parts, at
/** Every file the chunk of this name needs, itself first. */
const needs = (name) => {
  if (!parts) {
    parts = '${TABLE}'.split(' ').map((p) => p.split(':'))
    at = new Map(parts.map(([f], i) => [f, i]))
    for (const l of document.getElementsByTagName('link')) held[l.href] = 1
  }
  const all = new Set(), take = (i) => {
    if (all.has(i)) return
    all.add(i)
    for (const d of parts[i][1]?.split(',') ?? []) take(parseInt(d, 36))
  }
  take(at.get(name))
  return [...all].map((i) => new URL(parts[i][0] + (parts[i][0].endsWith('.css') ? '' : '.js'), import.meta.url).href)
}
const fetched = (href) => held[href] ??= new Promise((ok, no) => {
  const css = href.endsWith('.css'), all = new Set()
  let late
  const ask = (more, wait) => {
    const l = document.createElement('link')
    all.add(l)
    l.onload = () => {
      clearTimeout(late)
      all.delete(l)
      for (const x of all) x.remove()
      ok()
    }
    l.onerror = () => {
      l.remove()
      all.delete(l)
      if (all.size) return
      clearTimeout(late)
      delete held[href]
      no(Error('No ' + href))
    }
    if (css) {
      l.rel = 'stylesheet'
      late = setTimeout(() => l.sheet ? l.onload() : ask('?' + Date.now(), wait * 2), wait)
    } else ok(l.rel = 'modulepreload')
    l.crossOrigin = ''
    l.href = href + more
    document.head.append(l)
  }
  ask('', 8000)
})
export const __vitePreload = (load, name) => {
  const go = () => Promise.all(name?.length ? needs(name).map(fetched) : []).then(load)
  return go().catch(() => new Promise((ok) => setTimeout(ok, 500)).then(go)).catch((e) => window.pacerFile ? pacerFile(go) : Promise.reject(e))
}
`

/** The scripts every page of the app is made of: index.html names them. */
function boot(bundle) {
  const all = new Set(), take = (c) => { if (c?.type === 'chunk' && !all.has(c.fileName)) { all.add(c.fileName); for (const f of c.imports) take(bundle[f]) } }
  for (const c of Object.values(bundle ?? {})) if (c.moduleIds?.some((id) => /\/social\/(SocialApp\.tsx|nav\.ts)$/.test(id))) take(c)
  return all
}
const own = (f) => f.replace(/^assets\//, ''), bare = (f) => own(f).replace(/\.js$/, '')
/** Puts the names in place of Vite's lists, and the table in the helper. */
function share(bundle) {
  const files = Object.values(bundle).filter((c) => c.type === 'chunk'), next = new Map()
  /** The files `f` leads to, in Vite's order. */
  const walk = (f, by = next, all = new Set()) => {
    if (all.has(f)) return all
    all.add(f)
    for (const d of by.get(f) ?? []) walk(d, by, all)
    return all
  }
  for (const c of files) next.set(c.fileName, [...c.imports, ...c.viteMetadata.importedCss])
  // A file that another one named before it brings anyway need not be named, unless they lead in a circle.
  const leads = new Map([...next.keys()].map((f) => [f, walk(f)]))
  const few = new Map([...next].map(([f, all]) => [f, all.filter((d, i) => !all.slice(0, i).some((b) => leads.get(b)?.has(d) && !leads.get(b).has(f)))]))
  // What index.html names is there before any import() is asked, and is in no list (SRV-96); of the style sheets below it that is not said, and they stand in its place.
  const booted = boot(bundle)
  for (const [f, all] of few) few.set(f, [...new Set(all.flatMap((d) => (booted.has(d) ? [...leads.get(d)].filter((x) => x.endsWith('.css')) : d)))])
  // Nor one that a file named after it brings (SRV-96), where the style sheets still come in Vite's order: of the scripts' nothing hangs on it, they are asked for all at once.
  const sheets = (all) => [...all].filter((f) => f.endsWith('.css')).join(), brings = new Map([...few.keys()].map((f) => [f, walk(f, few)]))
  for (const [f, all] of few) {
    const less = all.filter((d) => !all.some((b) => b !== d && brings.get(b)?.has(d) && !brings.get(b).has(f) && !brings.get(d)?.has(b))), was = sheets(walk(f, few))
    few.set(f, less)
    if (sheets(walk(f, few)) !== was) few.set(f, all)
  }
  const asked = new Set(), alike = (a, b) => sheets(a) === sheets(b) && [...a].sort().join() === [...b].sort().join()
  for (const c of files) {
    const list = /^const __vite__mapDeps=.*?m\.f=(\[[^\]]*\]).*?;\n/.exec(c.code), named = JSON.parse(list?.[1] ?? '[]').map((f) => f.replace('./', 'assets/'))
    let to = ''
    c.code = c.code.slice(list?.[0].length ?? 0).replace(/\/\* empty css +\*\//g, '').replace(/import\("\.\/([^"]+\.js)"\)|Promise\.resolve\(\{\s*\}\)|,__vite__mapDeps\(\[([\d,]+)\]\)/g, (all, name, deps) => {
      if (!deps) { to = name ? `assets/${name}` : ''; return all }
      if (!to && !deps.includes(',')) to = named[deps]   // a style sheet alone: Vite leaves no chunk of it
      const there = (f) => booted.has(f) || leads.get(c.fileName).has(f)   // and what the chunk that asks came with
      const want = deps.split(',').map((i) => named[i]).filter((f) => !there(f)), got = [...walk(to, few)].filter((f) => !there(f))
      if (!alike(want, got)) throw new Error(`chunk-plugin: ${c.fileName} asks for ${to} with\n${want.join('\n')}\nand the table says\n${got.join('\n')}`)
      asked.add(to)
      return `,"${bare(to)}"`
    })
    if (c.code.includes('__vite__mapDeps')) throw new Error(`chunk-plugin: a list of Vite's is left in ${c.fileName}`)
  }
  const all = [...new Set([...asked].flatMap((f) => [...walk(f, few)]))].sort(), at = new Map(all.map((f, i) => [f, i.toString(36)]))
  const table = all.map((f) => [bare(f), (few.get(f) ?? []).map((d) => at.get(d)).join()].filter(Boolean).join(':')).join(' ')
  // The name of the file it is in was made before it. The entry's covers it: it is made of the names of all chunks, and theirs of what they import.
  const home = files.filter((c) => c.code.includes(TABLE))
  if (home.length !== 1 || !home[0].isEntry) throw new Error(`chunk-plugin: the helper is in ${home.map((c) => c.fileName).join() || 'no chunk'}, and not in the entry alone`)
  home[0].code = home[0].code.replace(TABLE, table)
}

/** A module's own styles come after those of what it is made of, for of two rules that are as strong the later one holds. Between files `share` sees to that; within `page`, the one file every page opens with, it is
 *  the order of the imports: with its styles named first, the lap time on every card of Home was 40 px and not 44 (SRV-100). A file of styles that something under the module names too stands with that. */
function ordered(bundle, info) {
  const css = (id) => /\.css($|\?)/.test(id), page = Object.values(bundle).find((c) => c.name === 'page'), at = new Map(page?.moduleIds.filter(css).map((id, i) => [id, i]))
  const under = (id, got = new Set()) => { for (const i of info(id)?.importedIds ?? []) if (!got.has(i)) { got.add(i); under(i, got) } return got }, name = (id) => id.replace(/.*\/src\//, '')
  const wrong = (page?.moduleIds ?? []).flatMap((id) => { const below = [...under(id)], own = (info(id)?.importedIds ?? []).filter((c) => css(c) && !below.some((m) => info(m)?.importedIds.includes(c))), all = below.filter((c) => css(c) && !own.includes(c)); return own.flatMap((o) => all.filter((c) => at.get(c) > at.get(o)).map((c) => `${name(id)}: ${name(o)} before ${name(c)}`)) })
  if (wrong.length) throw new Error(`chunk-plugin: import a module's own styles last, or theirs hold over them:\n  ${wrong.join('\n  ')}`)
}
export const chunkPlugin = () => ({
  name: 'pacer-chunks',
  apply: 'build',
  enforce: 'pre',
  load: (id) => (id === ID ? { code: HELPER, moduleSideEffects: false } : undefined),
  // The report's style sheet is a string, kept word for word as the desktop app has it (analysis/reportHtml.ts), and no minifier looks into one: what is said there to whoever reads the source went out with the page and with every report.
  transform: (code, id) => (/\/analysis\/reportHtml\.ts$/.test(id) ? { code: code.replace(/(const REPORT_CSS = `)((?:\\.|[^`\\])*)(?=`)/, (_, a, css) => a + css.replace(/ *\/\*[\s\S]*?\*\/\n?/g, '')), map: null } : undefined),
  // Said here too: Vite goes on to its last step, and that one's failure, of a page not written, is all it prints.
  generateBundle: { order: 'post', handler(_, bundle) { try { ordered(bundle, (id) => this.getModuleInfo(id)); share(bundle) } catch (e) { console.error(e.message); throw e } } },
  // What every page of the app is made of is asked for beside the entry and not after it has run (WEB-267). The scripts alone: a style sheet
  // named here would count as one that is there (`fetched`).
  transformIndexHtml: { order: 'post', handler(html, { bundle }) {
    // The page's own first lines are there at once, and a style sheet named here would hold them back until it has come: 0.3 s of a slow line (SRV-100). The entry has none of its own.
    if (/<link[^>]+rel="?stylesheet[^>]+assets\//.test(html)) { const why = 'chunk-plugin: a style sheet stands in index.html, and nothing is painted before it is there: what does main.ts import?'; console.error(why); throw new Error(why) }
    return [...boot(bundle)].filter((f) => !html.includes(f)).map((f) => ({ tag: 'link', attrs: { rel: 'modulepreload', crossorigin: '', href: `./${f}` }, injectTo: 'head' }))
  } },
})
