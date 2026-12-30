// tsx src/clubs/first_corner_check.ts: a corner is named where there is one to name, and hardly ever where there is none (SRV-101).
import assert from 'node:assert/strict'
import { FEW, firstCorner } from './firstCorner'

let s = 1
const u = (): number => (s = (s * 48271) % 2147483647) / 2147483647, g = (): number => Math.sqrt(-2 * Math.log(u())) * Math.cos(2 * Math.PI * u())
/** `n` drivers of seven corners, 5 s each with the way to the next but for `long`, up to some 6 % off the quickest; `heavy`: what they lose in each, by weight. Null: luck alone. */
const drivers = (n: number, heavy: number[] | null, long = 5000): number[][] => Array.from({ length: n }, () => {
  const off = Math.abs(g()) * 0.03, on = Array.from({ length: 7 }, (_, k) => { const is = k === 5 ? long : 5000; return is + 60 * g() + (heavy ? is * off * (heavy[k]! + 0.4 * g()) : 0) })
  return [1000, ...on.flatMap((ms, k) => [0.6 * ms, 0.4 * ms - (k === 6 ? 1000 : 0)])]
})
const N = 200, EVEN = [1, 1, 1, 1, 1, 1, 1], asked = (n: number, heavy: number[] | null, long?: number): { said: number; right: number } => { const all = Array.from({ length: N }, () => firstCorner(drivers(n, heavy, long))).filter((x) => x !== null); return { said: all.length / N, right: all.filter((x) => x.k === 3).length } }
for (const n of [12, 20, 30]) {
  // A piece twice and more as long is where who is slower everywhere loses the most: the second reader had it named in up to 100 of 100.
  const none = [undefined, 7500, 10_000].map((long) => asked(n, EVEN, long).said), luck = asked(n, null), one = asked(n, [1, 1, 1, 2, 1, 1, 1], 7500)
  console.log(`first corner, ${n} drivers: named ${none.map((x) => Math.round(100 * x)).join(', ')} % where all are alike (none longer, one half as long again, one twice as long), ${Math.round(100 * luck.said)} % of luck, ${Math.round(100 * one.said)} % where one costs double, ${one.right} of ${Math.round(N * one.said)} the right one`)
  assert.ok(Math.max(...none, luck.said) <= 0.12, 'a corner is named where none stands out')
  assert.ok(one.right >= 0.9 * N * one.said && one.said >= (n === 30 ? 0.6 : 0.15), 'the one that costs double is not found, or another is')
}
const some = drivers(30, [1, 1, 1, 4, 1, 1, 1]), is = firstCorner(some)
assert.equal(is?.k, 3)
assert.deepEqual(firstCorner([...some].reverse())?.k, 3)
assert.equal(firstCorner(some.slice(0, FEW - 1)), null)
assert.equal(firstCorner([]), null)
// The last corner's way out goes on past the line.
const last = drivers(30, null).map((p, i) => [p[0]! + 20 * i, ...p.slice(1)])
assert.equal(firstCorner(last)?.k, 6)
console.log('first corner: ok')
