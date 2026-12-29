// A file's name ends in five signs of its content and not in seven (SRV-100). They are random, so no zip makes them smaller, and 4,300 lines of the page say one: 11 KB of it gzipped. Rollup itself has no room for so few,
// for it holds a file's place by them until the content is known; so the last thing of the build is to cut them, on the disk, wherever they are said. Which file is asked for, and when, is as before.
// Five are 30 bits: that a changed file has the name of the one a browser still keeps comes once in a thousand million such files. Where two of one build would be alike, also on a disk that takes "A" for "a", every file
// keeps a sign more: with one of them alone longer, who names it would say something new under the name it had, and a browser that keeps the old one would ask for a file that is gone.
import { existsSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { WHOLE } from './names-plugin.mjs'

const NAME = /^(.+-)([\w-]{7})(\.(?:js|css))$/
/** For each file's name what it is from now on, both without what stands after the last point. */
export function shorter(files, least = 5) {
  for (let n = least; n <= 7; n++) {
    const cut = files.map((f) => f.replace(NAME, (_, a, h, z) => a + h.slice(0, n) + z))
    if (new Set(cut.map((f) => f.toLowerCase())).size === files.length) return new Map(files.flatMap((f, i) => (cut[i] === f ? [] : [[f.replace(/\.\w+$/, ''), cut[i].replace(/\.\w+$/, '')]])))
  }
  throw new Error('short-plugin: two files of the build have one name')
}
export const shortPlugin = () => ({
  name: 'pacer-short', apply: 'build', enforce: 'post',
  writeBundle: { order: 'post', sequential: true, handler({ dir }) {
    const at = join(dir, 'assets'), files = readdirSync(at), to = shorter(files); if (!to.size) return
    const said = new RegExp([...to.keys()].map((n) => n.replace(/[$.*+?^{}()|[\]\\]/g, '\\$&')).join('|'), 'g'), cut = (s) => s.replace(said, (n) => to.get(n))
    const put = (f) => { const was = readFileSync(f, 'utf8'), is = cut(was); if (is !== was) writeFileSync(f, is) }
    for (const f of files) if (/\.(js|css)$/.test(f)) { put(join(at, f)); renameSync(join(at, f), join(at, cut(f))) }
    for (const f of readdirSync(dir)) if (f.endsWith('.html')) put(join(dir, f))
    const whole = join(WHOLE, `${dir.split('/').pop()}.json`)
    if (existsSync(whole)) put(whole)
  } },
})
