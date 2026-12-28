// SRV-100: where a lap could begin, and the best lap from there: `npm run check -- finish`. A made-up drive of six laps round a rectangle of 120 x 60 m, each straight of each lap
// at a speed of its own, so that every straight has a best lap that is known; the line is in the middle of the last one. And what was kept for a corner goes with it.
import type { Session } from '../contracts'
import { follow, matters, straightsOf } from './finish'

let failed = 0, held = 0
const is = (got: unknown, want: unknown, what: string) => { held++; if (JSON.stringify(got) !== JSON.stringify(want)) { failed++; console.error(`finish: ${what}\n  got  ${JSON.stringify(got)}\n  want ${JSON.stringify(want)}`) } }

const W = 120, HZ = 10
let H = 60, ROUND = 2 * (W + H)
const at = (d: number): [number, number] => { const m = ((d % ROUND) + ROUND) % ROUND, q = m + W / 2; return q < W ? [q, 0] : q < W + H ? [W, q - W] : q < 2 * W + H ? [2 * W + H - q, H] : q < ROUND ? [0, ROUND - q] : [q - ROUND, 0] }
/** The speed by half lap: with the line in the middle of the first side, the halves of one lap make a lap of another line together with those of the next. */
function drive(halves: number[]): Session {
  const x: number[] = [], y: number[] = [], t: number[] = [], dist: number[] = [], cross: number[] = []
  for (let d = -20, s = 0; d < (halves.length / 2) * ROUND + 20; s += 1 / HZ) {
    const [px, py] = at(d), half = Math.floor(d / (ROUND / 2)), v = halves[Math.max(0, Math.min(halves.length - 1, half))]!
    x.push(px); y.push(py); t.push(s); dist.push(d + 20)
    if (Math.floor((d + v / HZ) / ROUND) > Math.floor(d / ROUND)) cross.push(x.length)
    d += v / HZ
  }
  const laps = cross.slice(1).map((e, i) => ({ n: i + 1, startIdx: cross[i]!, endIdx: e, timeS: t[e]! - t[cross[i]!]!, valid: true })), best = laps.reduce((a, b) => (b.timeS < a.timeS ? b : a))
  const c = (n: number, apex: number) => ({ n, apexDist: apex, startDist: apex - 8, endDist: apex + 8, x: at(apex)[0], y: at(apex)[1], direction: 'left' })
  return { track: { line: [W / 2, 12, W / 2, -12] }, x, y, t, dist, laps, corners: { refLapN: best.n, refDistM: ROUND, list: [c(1, W / 2), c(2, W / 2 + H), c(3, 1.5 * W + H), c(4, 1.5 * W + 2 * H)] } } as unknown as Session
}
// The quick halves are of two laps: round the line's own side no lap has both, from the far side one does.
const s = drive([15, 15, 15, 18, 18, 15, 15, 15, 15, 15]), all = straightsOf(s), HALF = ROUND / 2
is(all.map((x) => [x.from, x.to, x.here]), [[1, 2, false], [2, 3, false], [3, 4, false], [4, 1, true]], 'the straights, as they are driven')
is(all.map((x, i) => Math.hypot(x.x - [120, 60, 0, 60][i]!, x.y - [30, 60, 30, 0][i]!) < 4), [true, true, true, true], 'their middles, to two samples')
const near = (got: number, want: number, what: string) => is(Math.abs(got - want) < 0.03, true, `${what}: ${got.toFixed(3)} for ${want.toFixed(3)}`)
near(all[3]!.bestS, HALF / 15 + HALF / 18, 'the best lap from the line there is')
near(all[1]!.bestS, ROUND / 18, 'the best lap from the far side')
near(matters(all), HALF / 15 - HALF / 18, 'what the line is worth here')
is(matters(straightsOf(drive([15, 15, 15, 15, 15, 15, 15, 15]))), 0, 'even laps: another line is worth nothing')
is(straightsOf({ ...s, corners: null } as unknown as Session), [], 'no corners, nothing said')
is(straightsOf(drive([15, 15])).length, 0, 'one lap is too few to say')
// The line goes to the far side: corner 3 is the first now.
const had = s.corners!, now = { ...had, list: had.list.map((c) => ({ ...c, n: ((c.n + 1) % 4) + 1, apexDist: (c.apexDist + HALF) % ROUND })) }, to = follow(had, now)
is(to(had.list[2]!.apexDist / ROUND, true), { n: 1, spot: (W / 2) / ROUND }, 'what was kept for corner 3 is kept for corner 1')
is(to(had.list[2]!.apexDist / ROUND, false), null, 'one the other way is another corner')
is(to(0.99, true), null, 'no corner lay there')
// The way back 9 m beside the way there, as at a hairpin: a line over both would cut every lap in two, and the core counts either way. 7 m is under the least width.
const across = (h: number) => { H = h; ROUND = 2 * (W + H); const d = drive(Array(14).fill(15)); d.corners!.list.forEach((c) => (c.startDist = c.apexDist - 3, c.endDist = c.apexDist + 3)); return straightsOf(d) }
is(across(9).filter((x) => x.lengthM > 60 && !x.here).map((x) => [Math.hypot(x.line[0] - x.line[2], x.line[1] - x.line[3]).toFixed(0), Math.abs(x.bestS - ROUND / 15) < 0.03]), [['16', true]], 'the line ends before the way back')
is(across(4).filter((x) => !x.here).length, 0, 'no line where it could not')
if (failed) { console.error(`finish: ${failed} of ${held} failed`); process.exit(1) }
console.log(`finish: ${held} passed`)
