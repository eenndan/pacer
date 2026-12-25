// What stands on the picture of a day (recap.ts), held without a browser: `npm run check -- day`. A picture that was saved or sent cannot be called back, so nothing of
// a lap that only some may see is on it: neither its driver, nor its time, nor its line, nor a word that came of comparing with it. The canvas here only writes down
// what it is told to say and to draw.
import type { CornerTimes } from '../community/api/corners'
import type { DayPage } from '../community/types'
import type { Ctx } from '../duels/ink'
import type { LapPost, Visibility } from '../social/contracts'

let bad = 0
const ok = (what: string, is: boolean): void => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}`) }
// The page round it: there, and nothing comes of asking it.
const none: object = new Proxy(() => {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => '' : k === Symbol.iterator ? [][Symbol.iterator] : k === 'then' ? undefined : none), apply: () => none, set: () => true })
for (const k of ['document', 'matchMedia', 'localStorage']) Object.defineProperty(globalThis, k, { configurable: true, value: none })
Object.assign(globalThis, { Path2D: class {} })
const { cornerLine, paintDay } = await import('./recap')
function canvas(): { c: Ctx; said: string[]; drawn: number[] } {
  const said: string[] = [], drawn: number[] = [], own: Record<string, unknown> = {
    measureText: (t: string) => ({ width: t.length * 20 }), fillText: (t: string) => void said.push(t), lineTo: (x: number) => void drawn.push(x),
    createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }),
  }
  return { said, drawn, c: new Proxy(own, { get: (o, k: string) => o[k] ?? (() => {}), set: (o, k: string, v) => { o[k] = v; return true } }) as unknown as Ctx }
}
/** `bend`: a line of its own for each, so that whose is drawn shows. */
const lap = (name: string, lapTimeS: number, visibility: Visibility, bend: number, mine = false): LapPost => {
  const n = 40, at = Array.from({ length: n + 1 }, (_, i) => (2 * Math.PI * i) / n)
  return { id: name, author: { id: name, handle: name.toLowerCase(), name, avatarSeed: 1 }, mine, visibility, lapTimeS, vehicleClass: 'Senior', conditions: 'Dry', trace: { x: at.map((a) => 100 * Math.cos(a)), y: at.map((a) => bend * Math.sin(a)), speed: at.map(() => 20), minSpeed: 10, maxSpeed: 30, t: at.map((a) => (lapTimeS * a) / 7), lengthM: 600 } } as unknown as LapPost
}
const all = [lap('Fred', 40.111, 'followers', 300), lap('Paul', 41.222, 'private', 200), lap('Olga', 42.333, 'public', 100), lap('Mine', 43.444, 'private', 50, true)]
const day = { track: { id: 't', name: 'Track' }, date: '2026-12-05', sample: false } as unknown as DayPage
const times = (laps: LapPost[]): CornerTimes => ({ corners: [1, 2, 3].map((n) => ({ n })), laps, ms: laps.map((_, i) => [1, 2, 3, 4, 5, 6, 7].map((v) => v * 1000 + i * 300)), level: laps.map(() => [10, 10, 10, 10, 10, 10, 10]) }) as unknown as CornerTimes
const paint = (laps: LapPost[], t: CornerTimes | null, h: number) => { const { c, said, drawn } = canvas(); paintDay(c, h, day, laps, t); return { text: said.join('\n'), line: drawn.map((x) => x.toFixed(1)).join() } }

for (const h of [1350, 1920]) {
  const { text, line } = paint(all, times(all), h), open = paint(all.slice(2), times(all.slice(2)), h)
  ok(`${h}: a lap for everybody and one's own are on it`, text.includes('Olga') && text.includes('42.') && text.includes('Mine') && text.includes('43.'))
  ok(`${h}: a lap for followers, or put into the day by who drove it, is not: no name, no time`, !/Fred|Paul|40\.|41\.|111|222/.test(text))
  ok(`${h}: nor how many there were, nor their line`, !/more/.test(text) && line === open.line)
  ok(`${h}: and it says of the corners nothing that came of them`, !/corner/.test(text) && /corner/.test(open.text))
}
ok('corners are told of laps that may all go out', cornerLine(times(all.slice(2))) !== '' && cornerLine(times(all)) === '' && cornerLine(times(all.slice(1))) === '')
ok('nobody but others who may not be on it: no name', !/Fred|Paul/.test(paint(all.slice(0, 2), null, 1350).text))
process.exit(bad ? 1 : 0)
