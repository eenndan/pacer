// One name for one thing in every file (SRV-104.39). The page is some 600 files, and what one lends another was named twice at each border: `import{u as r}from"./preact.js"`, 8,200 times, 30 KB of the page gzipped. Rollup gives what
// is lent a letter of its own file, terser gives it another in each file that borrows. Here a thing has two signs, the same where it is lent and wherever it is borrowed, so that `import{Ak}` says it all.
// The code does the same as before: names alone are others, no file is asked for sooner or later. After terser has done its work, and before a file's hash is taken: with the same content it has the same name.
import { createHash } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { minify } from 'terser'

const ONE = 'etnaoirscldumhpfgvbywkxjqzETNAOIRSCLDUMHPFGVBYWKXJQZ$_'
/** Of a thing's own name, so that it mostly stays the same from one build to the next while others come and go, and few files have to be fetched anew for that. `n`: tried before, and had by another that it meets in one file. */
const sign = (name, n) => { const h = createHash('sha256').update(`${name} ${n}`).digest(); return n < TRIES[0] ? ONE[h[0] % 26] : n < TRIES[1] ? ONE[h[0] % 54] : ONE[h[0] % 52] + ONE[h[1] % 26].toUpperCase() }
const TRIES = [3, 6]
const IMPORT = /\bimport\s*\{([^}]*)\}\s*from\s*["']\.\/([^"']+)["']/g, EXPORT = /\bexport\s*\{([^}]*)\};?\s*$/
/** One thing of a file that is asked for by import(), read there and then. */
const HELD = /import\(["']\.\/([^"']+)["']\)\.then\(\(?([\w$]+)\)?=>\2\.([\w$]+)\)/g
const pairs = (s) => s.split(',').map((x) => x.trim()).filter(Boolean).map((x) => { const [a, b = a] = x.split(/\s+as\s+/); return [a, b] })
const short = (f) => f.split('/').pop()

/** For each file, what its exports are called from now on, by the letter Rollup gave them. `last`: every file as terser left it; `plain`: what each letter stands for in the source. */
function named(ctx, chunks, last, plain) {
  const files = [...last.keys()], to = new Map(files.map((f) => [f, new Map()])), stays = new Map(files.map((f) => [f, new Set()])), at = new Map(Object.values(chunks).map((c) => [short(c.fileName), c]))
  // What is asked for by import() is read by its name at run time: `import("./x.js").then(e=>e.t)`. That stays, and so does what a file is there for.
  // But for a file of many modules (`page`), of which Rollup reads one there and then, and nothing else: that name is changed there too (`HELD`). Its letters go by the order of all it lends, so that one thing more
  // that it lends gave 400 files another name (SRV-100).
  const loose = new Set([...at].filter(([, c]) => !c.facadeModuleId).map(([f]) => f))
  for (const code of last.values()) for (const m of code.matchAll(/import\(["']\.\/([^"']+)["']\)/g)) if (loose.has(m[1]) && !new RegExp(HELD.source, 'y').exec(code.slice(m.index))) loose.delete(m[1])
  for (const code of last.values()) for (const m of code.matchAll(/import\(["']\.\/([^"']+)["']\)/g)) {
    const of = stays.get(m[1])
    if (!of || loose.has(m[1])) continue
    for (const n of code.slice(m.index, m.index + 4000).matchAll(/\.then\(\(?([\w$]+)\)?=>\1\.([\w$]+)\)/g)) of.add(n[2])
    if (!at.get(m[1]).facadeModuleId) for (const n of at.get(m[1]).exports) of.add(n)
  }
  for (const [f, c] of at) if ((c.isEntry || c.isDynamicEntry) && !loose.has(f)) {
    // Of `export * from` Rollup says '*' and no names: then all of the file's stay.
    const its = c.facadeModuleId ? ctx.getModuleInfo(c.facadeModuleId)?.exports : null
    for (const n of its && !its.includes('*') ? its : c.exports) stays.get(f)?.add(n)
  }
  // Who meets whom in one file, as borrowed there or lent: those may not be called alike.
  const lent = new Map(), near = new Map()
  for (const [f, code] of last) {
    const here = new Set()
    for (const m of code.matchAll(IMPORT)) for (const [n] of pairs(m[1])) { const id = `${m[2]} ${n}`; lent.set(id, (lent.get(id) ?? 0) + 1); here.add(id) }
    for (const [, n] of pairs(EXPORT.exec(code)?.[1] ?? '')) { const id = `${f} ${n}`; lent.set(id, lent.get(id) ?? 0); here.add(id) }
    for (const id of here) { const s = near.get(id) ?? near.set(id, new Set()).get(id); for (const x of here) if (x !== id) s.add(x) }
  }
  const got = new Map(), free = []
  for (const id of lent.keys()) {
    const [f, n] = id.split(' ')
    if (n === 'default' || stays.get(f)?.has(n)) got.set(id, n)
    else free.push({ id, name: `${at.get(f)?.name} ${plain.get(f)?.get(n) ?? n}`, many: lent.get(id) })
  }
  const byName = (p, q) => (p.name < q.name ? -1 : p.name > q.name ? 1 : p.id < q.id ? -1 : 1)
  const rank = (x) => (x.many > 60 ? 1 : 0)
  const taken = (id, s) => { for (const x of near.get(id)) if (got.get(x) === s) return true; return false }
  for (const { id, name } of free.sort((p, q) => rank(q) - rank(p) || byName(p, q))) for (let n = 0; ; n++) { const s = sign(name, n); if (!taken(id, s)) { got.set(id, s); break } }
  for (const [id, s] of got) { const [f, n] = id.split(' '); to.get(f)?.set(n, s) }
  return to
}

/** Whose file is whose, for `npm run size`: outside of what is shipped. By the folder that was built. */
export const WHOLE = join(import.meta.dirname, '../.vite/names')

/** What a module gives, by `export *` too. */
function givenBy(ctx, id, all = new Set(), seen = new Set()) {
  const m = seen.has(id) ? null : ctx.getModuleInfo(id)
  seen.add(id)
  for (const n of m?.exports ?? []) if (n !== '*') all.add(n); else for (const to of m.importedIds) givenBy(ctx, to, all, seen)
  return all
}
export function namesPlugin() {
  let plain, last, all, open
  return [{
    // Before terser: what a thing is called in the source, for a name that stays.
    name: 'pacer-names-source', apply: 'build',
    renderStart() { plain = new Map(); last = new Map(); all = new Promise((ok) => { open = ok }) },
    renderChunk(code, chunk) {
      plain.set(short(chunk.fileName), new Map([...code.matchAll(/^export \{([^}]*)\};?\s*$/gm)].flatMap((m) => pairs(m[1])).map(([l, n]) => [n, l])))
      return null
    },
  }, {
    name: 'pacer-names', apply: 'build',
    renderChunk: { order: 'post', async handler(code, chunk, _options, { chunks }) {
      const f = short(chunk.fileName)
      last.set(f, code)
      if (last.size === Object.keys(chunks).length) open(named(this, chunks, last, plain))   // Rollup hands them over all at once
      const to = await all, props = {}
      /** The name it has in this file too: terser is told of it as of one it gave before. */
      const called = (s, local) => { if (/^[\w$]{1,2}$/.test(s) && !Object.values(props).includes(s)) props[`$${local}`] ??= s; return s }
      const out = code.replace(IMPORT, (_, s, g) => `import{${pairs(s).map(([n, l]) => `${called(to.get(g)?.get(n) ?? n, l)} as ${l}`).join()}}from"./${g}"`)
        .replace(HELD, (all, g, e, n) => (to.get(g)?.has(n) ? `import("./${g}").then(${e}=>${e}.${to.get(g).get(n)})` : all))
        .replace(EXPORT, (_, s) => `export{${pairs(s).map(([l, n]) => `${l} as ${called(to.get(f).get(n) ?? n, l)}`).join()}};`)
      const r = await minify(out, { module: true, safari10: true, compress: false, mangle: true, format: { ecma: 2020 }, nameCache: { vars: { props } } })
      return { code: r.code, map: null }
    } },
    /** A name that is borrowed and not lent would stop a page as it opens: then the build fails, and not the page. */
    generateBundle(_, bundle) {
      const code = new Map(Object.values(bundle).filter((c) => c.type === 'chunk').map((c) => [short(c.fileName), c.code])), lends = new Map([...code].map(([f, js]) => [f, new Set(pairs(EXPORT.exec(js)?.[1] ?? '').map(([, n]) => n))]))
      for (const [f, js] of code) for (const m of js.matchAll(IMPORT)) for (const [n] of pairs(m[1])) if (lends.has(m[2]) && !lends.get(m[2]).has(n)) this.error(`names-plugin: ${f} asks ${m[2]} for ${n}, which it does not have`)
      for (const [f, js] of code) for (const [, g, , n] of js.matchAll(HELD)) if (lends.has(g) && !lends.get(g).has(n)) this.error(`names-plugin: ${f} reads ${n} of ${g}, which it does not have`)
      // And what a page reads at run time of a file it asked for by import(): all that its module gives in the source.
      for (const c of Object.values(bundle)) if (c.type === 'chunk' && c.isDynamicEntry && c.facadeModuleId) for (const n of givenBy(this, c.facadeModuleId)) if (c.exports.includes(n) && !lends.get(short(c.fileName)).has(n)) this.error(`names-plugin: ${c.fileName} no longer has ${n}`)
    },
    writeBundle({ dir }, bundle) {
      mkdirSync(WHOLE, { recursive: true })
      writeFileSync(join(WHOLE, `${dir.split('/').pop()}.json`), JSON.stringify(Object.fromEntries(Object.values(bundle).filter((c) => c.type === 'chunk').map((c) => [short(c.fileName), c.name]))))
    },
  }]
}
