// The last step of the build: which file is which stands in index.html alone (SRV-100). A file's name says what is in it, by five signs of its content; and every file used to say the names of those it takes from.
// So one changed line gave its file a new name, and with it all that name it, and all that name those: 443 of 760 files, a megabyte, for a word in Settings. Now a file asks for another by what it is called in every
// build (`from"Sheet"`), and the import map of the page says where that is. Whoever has the app fetches what has changed, and the page.
//   A worker knows no import map. What the film's workers are made of (worker-plugin.mjs) goes on naming files, and has new names for each other's sake; the page asks for those files by the map too, so that each is there once.
//   Five signs are 30 bits: that a changed file has the name of the one a browser still keeps comes once in a thousand million such files.
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { TABLE } from './chunk-plugin.mjs'
import { WHOLE } from './names-plugin.mjs'

const SIGNS = 5, NAMED = /^(.+)-([\w-]{7})\.(js|css)$/, root = join(import.meta.dirname, '..')
const hash = (s) => createHash('sha256').update(s).digest('base64url'), esc = (s) => s.replace(/[$.*+?^{}()|[\]\\]/g, '\\$&')
/** The files as they stand in the page: what one is called and its five signs by turns, and a line that makes of it the browser's map of the scripts, and `pacerFiles`, all of them, for who asks for a page's files ahead (chunk-plugin.mjs).
 *  Written out it is 5 KB more of the first load. Of the style sheets the browser's map says nothing: nobody imports one, and a slow phone is some 15 ms at them. */
const START = '<script>!function(p,m,i,s,f){self.pacerFiles={};for(;p[i];i+=2)f="./assets/"+(/css$/.test(p[i])?p[i].slice(0,-4)+"-"+p[i+1]+".css":p[i]+"-"+p[i+1]+".js"),pacerFiles[p[i]]=f,/css$/.test(p[i])||(m[p[i]]=f);s=document.createElement("script");s.type="importmap";s.textContent=JSON.stringify({imports:m});document.currentScript.after(s)}("', END = '".split(" "),{},0)</script>'
/** `of`: what each is called, and the signs of what is in it. */
export const writeMap = (of) => START + of.map((x) => x.join(' ')).join(' ') + END
const file = (k, signs) => (k.endsWith('.css') ? `${k.slice(0, -4)}-${signs}.css` : `${k}-${signs}.js`)
/** Every file by what it is called, as a page has it; null of one that has none. */
export function filesOf(html) {
  const from = html.indexOf(START)
  if (from < 0) return null
  const p = html.slice(from + START.length, html.indexOf(END, from)).split(' ')
  return Object.fromEntries(p.flatMap((k, i) => (i % 2 ? [] : [[k, `./assets/${file(k, p[i + 1])}`]])))
}
/** The browser's map, to the letter as that line writes it: the policy has its hash (csp-plugin.mjs). */
export const mapOf = (html) => { const all = filesOf(html); return all && JSON.stringify({ imports: Object.fromEntries(Object.entries(all).filter(([k]) => !k.endsWith('.css'))) }) }
/** What each is called whatever is in it: its own name where nobody else has that, and two signs more, of where it comes from, where somebody does. Those who have theirs alone come first. */
export function called(files) {
  const many = new Map(), got = new Map(), taken = new Set(), by = (a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0)
  for (const { stem } of files) many.set(stem, (many.get(stem) ?? 0) + 1)
  for (const { file, stem } of files) if (many.get(stem) === 1) { taken.add(stem); got.set(file, stem) }
  for (const { file, stem, from } of files.filter((f) => many.get(f.stem) > 1).sort(by)) for (let n = 0; !got.has(file); n++) {
    const name = stem.replace(/(\.css)?$/, hash(`${from} ${n}`).replace(/[-_]/g, '').slice(0, 2) + '$1')
    if (n > 99) throw new Error(`map-plugin: no name is left for ${file}`)
    if (!taken.has(name)) { taken.add(name); got.set(file, name) }
  }
  return got
}
export const mapPlugin = () => ({
  name: 'pacer-map', apply: 'build', enforce: 'post',
  writeBundle: { order: 'post', sequential: true, handler({ dir }, bundle) {
    const at = join(dir, 'assets'), own = (f) => f.split('/').pop(), chunks = Object.values(bundle).filter((c) => c.type === 'chunk'), all = readdirSync(at).filter((f) => NAMED.test(f))
    const inWorkers = new Set(), take = (c) => { if (c && !inWorkers.has(own(c.fileName))) { inWorkers.add(own(c.fileName)); for (const f of [...c.imports, ...c.dynamicImports]) take(bundle[f]) } }
    for (const c of chunks) if (c.facadeModuleId?.endsWith('.worker.ts')) take(c)
    const where = (id) => id.replace(root, '').replace(/^.*\/node_modules\//, '').replace(/^\0/, '')
    const css = Object.values(bundle).filter((a) => a.type === 'asset' && a.fileName.endsWith('.css'))
    const key = called([
      ...chunks.map((c) => ({ file: own(c.fileName), stem: NAMED.exec(own(c.fileName))[1], from: where(c.facadeModuleId ?? [...c.moduleIds].sort()[0] ?? c.name) })),
      ...css.map((a) => ({ file: own(a.fileName), stem: `${NAMED.exec(own(a.fileName))[1]}.css`, from: [...new Set(chunks.filter((c) => c.viteMetadata.importedCss.has(a.fileName)).map((c) => where(c.facadeModuleId ?? [...c.moduleIds].sort()[0])))].sort()[0] ?? `${a.originalFileNames} ${a.names}` })),
    ])
    const cut = (f) => { const [, stem, h, z] = NAMED.exec(f), signs = h.slice(0, SIGNS); return key.has(f) ? file(key.get(f), signs) : `${stem}-${signs}.${z}` }
    const said = new RegExp(`("\\./)?(${all.map((f) => esc(f.replace(/\.js$/, ''))).join('|')})(\\.js"?)?`, 'g')
    const order = [...key].map(([f, k]) => [k, f]).sort(([a], [b]) => (a < b ? -1 : 1)), place = new Map(order.map(([k], i) => [k, i.toString(36)]))
    /** The table of chunk-plugin.mjs, `file:places in it`, by the places in the map, which has the names. */
    const table = (s) => {
      const rows = s.split(' ').map((r) => r.split(':')), to = new Map(rows.map(([k, of]) => [k, of?.split(',').map((d) => place.get(rows[parseInt(d, 36)][0])).join() ?? '']))
      return order.map(([k]) => to.get(k) ?? '').join(' ').trimEnd()
    }
    const name = new Map(all.map((f) => [f, cut(f)])), at7 = (stem) => (stem.endsWith('.css') ? stem : `${stem}.js`), text = new Map(all.filter((f) => f.endsWith('.js')).map((f) => [f, readFileSync(join(at, f), 'utf8')]))
    /** `js` with every file in it called as `to` says, as something that is asked for or in a list of names. */
    const with_ = (js, to) => js.replace(said, (_, rel = '', stem, js = '') => to(at7(stem), rel, js))
    // A worker's files name each other, so each goes by its own text and by those of all it leads to, before any of them has a name. Rollup's own signs do not do: they know nothing of what a file is called here,
    // and a browser would keep one for good that asks for a neighbour under the name of another build.
    const plain = new Map([...inWorkers].map((f) => [f, with_(text.get(f), (of, rel, js) => rel + (key.get(of) ?? name.get(of)) + js)]))
    for (const f of inWorkers) {
      const under = new Set(), go = (x) => { if (!under.has(x)) { under.add(x); const c = bundle[`assets/${x}`]; for (const d of [...c.imports, ...c.dynamicImports]) go(own(d)) } }
      go(f)
      name.set(f, file(key.get(f), hash([f, ...[...under].filter((x) => x !== f).sort((x, y) => (key.get(x) < key.get(y) ? -1 : 1))].map((x) => plain.get(x)).join('\n')).slice(0, SIGNS)))
    }
    for (const [f, js] of text) {
      const page = key.has(f) && !inWorkers.has(f)
      const is = with_(js, (of, rel, js) => {
        if (page && key.has(of) && (rel && js === '.js"' || !rel && !js)) return rel ? `"${key.get(of)}"` : key.get(of)
        if (!page && key.has(of) && !inWorkers.has(of)) throw new Error(`map-plugin: ${f} is a worker's, and leads to ${of}, which is the page's`)
        return rel + name.get(of).replace(/\.js$/, '') + js
      }).replace(new RegExp(`${TABLE}([^'"\`]*)`), (_, s) => table(s))
      // One left as it was would lead to a name that is gone, or to a second copy of a file that is there.
      if (page && /\b(?:from|import)\s*\(?\s*["'`]\.\//.test(is)) throw new Error(`map-plugin: ${f} still asks for a file by its name`)
      text.set(f, is)
      if (page) name.set(f, file(key.get(f), hash(is).slice(0, SIGNS)))
    }
    if (new Set([...name.values()].map((f) => f.toLowerCase())).size !== name.size) throw new Error('map-plugin: two files have one name')
    for (const [f, to] of name) { if (text.has(f)) writeFileSync(join(at, f), text.get(f)); renameSync(join(at, f), join(at, to)) }
    const map = writeMap(order.map(([k, f]) => [k, /-([\w-]{5})\.\w+$/.exec(name.get(f))[1]]))
    for (const f of readdirSync(dir)) if (f.endsWith('.html')) {
      // The map has to stand before whatever asks for a script, and is as long as all the rest: so all three stand last, and what the page paints by itself does not wait for them.
      const asks = [], html = readFileSync(join(dir, f), 'utf8').replace(said, (whole, rel = '', stem, js = '') => rel + (name.get(stem.endsWith('.css') ? stem : `${stem}.js`)).replace(/\.js$/, '') + js)
        .replace(/[ \t]*<(?:link rel="modulepreload"[^>]*>|script type="module"[^>]*><\/script>)\n?/g, (tag) => { asks.push(tag.trim()); return '' })
      if (!asks.length) continue
      asks.sort((a, b) => a.startsWith('<script') - b.startsWith('<script'))
      if (!html.includes('</body>')) throw new Error(`map-plugin: ${f} has no end of its body`)
      writeFileSync(join(dir, f), html.replace('</body>', () => `${map}\n${asks.join('\n')}\n</body>`))
    }
    const whole = join(WHOLE, `${dir.split(/[\\/]/).pop()}.json`)
    if (existsSync(whole)) writeFileSync(whole, JSON.stringify(Object.fromEntries(Object.entries(JSON.parse(readFileSync(whole, 'utf8'))).map(([f, n]) => [name.get(f) ?? f, n]))))
  } },
})
