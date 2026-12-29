// Every question there is that is read (src/methods.ts), asked by several people at once: what is said anywhere of somebody, or of a lap, stands in one of these answers (SRV-102; left.mjs, few.mjs).
import { readFileSync } from 'node:fs'

const src = readFileSync(new URL('../../../src/methods.ts', import.meta.url), 'utf8').replace(/ as const/g, '').replace(/export const (\w+)/g, 'out.$1'), out = {}
new Function('out', src)(out)
export const reads = [...Object.entries(out.SOCIAL).map(([m, k]) => [`social/${m}`, k]), ...[['community', out.COMMUNITY], ['more', out.MORE]].flatMap(([k, g]) => Object.entries(g).flatMap(([a, t]) => Object.entries(t).map(([m, how]) => [`${k}/${a}/${m}`, how])))].filter(([p, how]) => how === 'reads' && !/account\/(outbox|takeOut|sessions)$/.test(p)).map(([p]) => p)
/** Everything each of `people` is answered, by `<who> <question> <arguments>`: every question with nothing, with each of `args`, and with what `more` has for it; without `args` those of `more` alone. */
export async function every(people, args, more) {
  const got = new Map()
  // Each has so many questions a minute of their own (src/index.ts): the five at once, and who has had enough waits for the next.
  await Promise.all(Object.entries(people).map(async ([who, p]) => {
    const from = `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 256)).join('.')}`, all_ = reads.flatMap((path) => [...(args ? [[], ...args] : []), ...(more[path] ?? [])].map((a) => [path, a]))
    for (let i = 0; i < all_.length; i += 12) await Promise.all(all_.slice(i, i + 12).map(async ([path, a]) => {
      for (let n = 0; ; n++) {
        const r = await p.go(`/api/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': from }, body: JSON.stringify(Object.fromEntries(a.map((v, k) => [k, v]))) }), text = await r.text()
        if (n < 3 && text.includes('That was a lot at once')) { await new Promise((ok) => setTimeout(ok, 6e4 - (Date.now() % 6e4) + 500)); continue }
        // An address that is asked for is said back: "Nobody here is called @kim" is no word of her.
        got.set(`${who} ${path} ${JSON.stringify(a)}`, `${r.status} ${text.replace(/Nobody here is called @[\w-]+/g, 'Nobody')}`)
        break
      }
    }))
  }))
  return got
}
/** What moves by itself: when something was last seen, and the lists of what others do meanwhile. */
const same = (path) => !/social\/(activity|unread)|people\/activity|\/front|unreadThreads|account\/state|kept\/since/.test(path)
/** Which answers are others than they were, of what is asked of these people and things alone: the other parts write meanwhile, and Home and the lists of the newest move with them. */
export function moved(was, now, more) {
  const its = Object.fromEntries(Object.entries(more).map(([q, all]) => [q, all.filter((a) => a.some((x) => /./.test(typeof x === 'string' ? x : JSON.stringify(x ?? '').replace(/[{}"]|null|true|following|:/g, ''))))]))
  return [...was].filter(([k, v]) => { const [, path, ...a] = k.split(' '), w = now.get(k), asked = a.join(' '); return same(path) && v !== w && (its[path] ?? []).some((x) => JSON.stringify(x) === asked) })
    .map(([k, v]) => { const w = now.get(k); let i = 0; while (v[i] === w[i]) i++; return `${k}: ${v.slice(Math.max(0, i - 40), i + 60)} / ${w.slice(Math.max(0, i - 40), i + 60)}` })
}
