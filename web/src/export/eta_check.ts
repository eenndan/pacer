// SRV-100: `npm run check -- eta`: what is said to be left never rises, is there soon, and is near what it took. The machines are made up but for the first, the
// saving of a lap of 35 s as it was measured (docs/walks/2026-12-28-film.md).
import { etaOf, left } from './eta'
let failed = 0, held = 0
const must = (ok: boolean, what: string) => { held++; if (!ok) { failed++; console.error(`eta: ${what}`) } }
/** `speed`: parts of the whole a second, at `t` s. */
function run(speed: (t: number) => number): { t: number; s: number }[] {
  const eta = etaOf(1), out: { t: number; s: number }[] = []
  for (let t = 0, done = 0; done < 1; t += 0.25) { out.push({ t, s: eta(done, t * 1000) }); done += speed(t) / 4 }
  return out
}
const MEASURED = [0, 2, 4, 5, 6, 8, 9, 11, 13, 15, 17, 19, 20, 22, 23, 25, 27, 29, 31, 33, 35, 36, 37, 39, 41, 42, 44, 45, 47, 48, 50, 52, 53, 54, 56, 58, 60, 61, 63, 64, 66, 68, 70, 71, 73, 75, 76, 77, 79, 81, 82, 84, 86, 87, 89, 90, 92, 94, 96, 97, 98, 100]
const cases: [string, (t: number) => number, boolean][] = [
  ['as measured', (t) => { const i = Math.min(MEASURED.length - 2, Math.floor(t * 2)); return ((MEASURED[i + 1]! - MEASURED[i]!) / 100) * 2 }, true],
  ['even', () => 1 / 60, true],
  ['slow to begin', (t) => (t < 6 ? 1 / 200 : 1 / 50), true],
  ['a third slower half way', (t) => (t < 30 ? 1 / 60 : 1 / 90), true],
  ['in steps', (t) => (Math.floor(t * 4) % 8 ? 0 : 8 / 60), true],
  ['six other films at once from the middle', (t) => (t < 30 ? 1 / 60 : 1 / 400), false],
]
for (const [name, speed, figure] of cases) {
  const all = run(speed), end = all.at(-1)!.t, said = all.filter((x) => !Number.isNaN(x.s)), words = said.map((x) => left(x.s))
  must(said.every((x, i) => !i || x.s <= said[i - 1]!.s || x.s === Infinity || said[i - 1]!.s === Infinity), `${name}: it rises`)
  must(said[0]!.t <= Math.max(3, 0.13 * end), `${name}: nothing said for ${said[0]!.t} of ${end} s`)
  if (figure) must(said.every((x) => x.t < (name === 'slow to begin' ? 0.3 * end : 0) || Math.abs(x.s - (end - x.t)) <= Math.max(6, 0.35 * end)), `${name}: far from what it took`)
  if (figure) must(!words.includes(left(Infinity)), `${name}: no figure`)
  else must(words.includes(left(Infinity)), `${name}: a figure that is not true any more`)
  console.log(`eta: ${name}: ${end.toFixed(0)} s, said ${[...new Set(words)].join(' → ')}`)
}
if (failed) { console.error(`eta: ${failed} of ${held} failed`); process.exit(1) }
console.log(`eta: ${held} hold`)
