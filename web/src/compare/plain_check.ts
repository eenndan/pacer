// How far the lined-up place is from the true one (WEB-286): npm run check -- plain. A sample driver's lap stands for the video without telemetry, whose
// times at every place are therefore known; it is marked in whole frames by a hand that is right, and by one that misses by what plain.ts allows it.
import type { LapTelemetry } from '../social/contracts'
import { atFraction } from '../social/maths'
import { SEED, worldInSteps } from '../social/synthetic'
import { type PlainMark, type Spot, HAND, frameOf, offSays, paired, refuse, strange, timeAt, times, tookOf, worst } from './plain'
import { type Told, orderOf } from './plainParts'
import { compareMany } from './work'

let failed = 0
const hold = (ok: boolean, s: string) => { if (!ok) { failed++; console.error(`plain: ${s}`) } }
const full = new Map<string, () => LapTelemetry>(), steps = worldInSteps(SEED, full)
let step = steps.next()
while (!step.done) step = steps.next()
const w = step.value, BEGINS = 12.345, FRAME = 1 / 30
let seed = 7
const dice = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return (2 * seed) / 2147483648 - 1 }

const off: Record<string, { s: number[]; m: number[] }> = {}
let least = 1, pairs = 0
for (const t of w.tracks) {
  const laps = w.posts.filter((p) => p.track.id === t.id).slice(0, 7).map((p) => full.get(p.id)!())
  for (const other of laps.slice(1)) {
    const a = compareMany({ laps: [laps[0]!, other], ref: 0, outline: t.outline }), mine = a.laps[0]!.lap.t, true_ = a.laps[1]!.lap.t.map((s) => s + BEGINS), speed = a.laps[1]!.lap.speed
    const spots: Spot[] = [{ id: 'start', name: 'Start', at: 0 }, ...a.corners.map((c) => ({ id: `c${c.n}`, name: `C${c.n}`, at: c.apex })), { id: 'finish', name: 'Finish', at: 1 }]
    pairs++
    for (const [name, on, hand] of [['the line alone', spots.filter((s) => s.at === 0 || s.at === 1), 0], ['every corner', spots, 0], ['every corner, a hand that misses', spots, 1]] as const) {
      const marks = on.map((s): PlainMark => ({ id: s.id, at: s.at, t: Math.ceil((atFraction(true_, s.at) + hand * dice() * (s.at === 0 || s.at === 1 ? HAND.line : HAND.corner)) / FRAME) * FRAME, frame: FRAME })), p = paired(mine, mine, marks)!, to = (off[name] ??= { s: [], m: [] })
      for (let i = 0; i <= 400; i++) { const d = Math.abs(atFraction(p.tb, i / 400) - atFraction(true_, i / 400)); to.s.push(d); to.m.push(d * atFraction(speed, i / 400)) }
      hold(p.tb.every((x, i) => !i || x > p.tb[i - 1]!), `${t.id}: the video goes back`)
      // What is said of a time holds: the truth is inside its ±.
      const { parts, all } = times(mine, marks)
      for (const b of [...parts, ...(all ? [all] : [])]) { const at = (id: string) => atFraction(true_, spots.find((s) => s.id === id)!.at), wrong = Math.abs(b.s - (at(b.to) - at(b.from))); hold(wrong <= b.off + 1e-9, `${t.id} ${b.from} to ${b.to}: ${wrong.toFixed(3)} s off, said ${offSays(b.off)}`); hold(!strange(b), `${t.id}: a sound lap is called strange`); least = Math.min(least, b.off - wrong) }
    }
  }
}
const q = (v: number[], p: number) => [...v].sort((x, y) => x - y)[Math.floor(p * (v.length - 1))]!
for (const [name, { s, m }] of Object.entries(off)) console.log(`plain: ${name}: the place is ${q(m, 0.5).toFixed(1)} m off at the median, ${q(m, 0.95).toFixed(1)} at p95, ${q(m, 1).toFixed(1)} at the most (${q(s, 0.5).toFixed(3)}, ${q(s, 0.95).toFixed(3)}, ${q(s, 1).toFixed(3)} s), ${pairs} pairs`)
hold(q(off['every corner']!.s, 0.95) < q(off['the line alone']!.s, 0.95), 'marking the corners does not help')
hold(q(off['every corner']!.s, 0.95) < 0.2, 'with every corner marked the place is far off')

// By hand: a lap of 40 s at an even pace, a video twice as slow in its first half.
{
  const lap = Array.from({ length: 81 }, (_, i) => i / 2), m = (id: string, at: number, t: number): PlainMark => ({ id, at, t, frame: 0.04 }), all = [m('finish', 1, 65), m('start', 0, 5), m('c1', 0.5, 45)]
  hold(timeAt(lap, all, 0.25) === 25 && timeAt(lap, all, 0.75) === 55, 'between two marks it does not go as the lap does')
  hold(timeAt(lap, [m('start', 0, 5)], 1) === 45 && timeAt(lap, [], 0) === null, 'one mark tells another time than it should')
  hold(timeAt(lap, [m('c1', 0.25, 10), m('c2', 0.5, 30)], 1) === 70 && timeAt(lap, [m('c1', 0.25, 10), m('c2', 0.5, 30)], 0) === -10, 'beyond the marks it does not go on at their pace')
  const p = paired(lap, lap, [m('c1', 0.25, 10), m('c2', 0.5, 30)])!
  hold(p.from === 0.25 && p.to === 0.5 && p.tb[0] === 10 && p.tb.at(-1) === 30, 'a video of a part of the lap is played past its marks')
  hold(paired(lap, lap, [m('start', 0, 5)]) === null, 'one mark lines two videos up')
  const name = (id: string) => id
  hold(!!refuse(all, { id: 'c2', name: 'C2', at: 0.7 }, 40, name) && !!refuse(all, { id: 'c2', name: 'C2', at: 0.7 }, 65, name) && refuse(all, { id: 'c2', name: 'C2', at: 0.7 }, 50, name) === null && refuse(all, { id: 'c1', name: 'C1', at: 0.5 }, 20, name) === null, 'the order of the marks is not held')
  hold(offSays(0.1333) === '± 0.14' && offSays(0.14) === '± 0.14', 'an uncertainty is rounded down')
  const frames = [0, 0.03, 0.1, 0.11]
  hold([0, 0.029, 0.03, 0.09, 0.1, 5].map((t) => frameOf(frames, t)).join('') === '001123', 'another frame is on the screen')
}

// Which files are one film, and in which order (WEB-313): said only where they leave no doubt.
{
  const f = (name: string, len: number, made: number | null = null, like = 'avc1 1'): Told => ({ name, len, made, like }), is = (all: Told[], want: string | null, what: string) => { const got = orderOf(all)?.join('') ?? null; hold(got === want, `${what}: ${got}, not ${want}`) }
  is([f('HELM0043.MP4', 61), f('HELM0041.MP4', 180), f('HELM0042.MP4', 180.1)], '120', 'three parts by number and length')
  is([f('HELM0041.MP4', 180), f('HELM0042.MP4', 61)], null, 'two by number alone may be two films')
  is([f('HELM0041.MP4', 180, 1000), f('HELM0042.MP4', 61, 1180)], '01', 'two, the second begun as the first ended')
  is([f('HELM0042.MP4', 61, 1241), f('HELM0041.MP4', 180, 1180)], '10', 'two, by when each was done')
  is([f('HELM0041.MP4', 180, 1000), f('HELM0042.MP4', 180, 1185), f('HELM0043.MP4', 61, 1365)], null, 'five seconds between two parts')
  is([f('HELM0041.MP4', 100, 1000), f('HELM0042.MP4', 100, 1101), f('HELM0043.MP4', 100, 1202), f('HELM0044.MP4', 9, 1303)], null, 'a second lost at every seam')
  is([f('HELM0041.MP4', 180), f('HELM0042.MP4', 122), f('HELM0043.MP4', 61)], null, 'parts of any length')
  is([f('HELM0041.MP4', 180), f('HELM0043.MP4', 180), f('HELM0044.MP4', 61)], null, 'a part is missing')
  is([f('HELM0041.MP4', 180), f('HELM0042.MP4', 180, null, 'hvc1 1'), f('HELM0043.MP4', 61)], null, 'another picture in the middle')
  is([f('IMG_0041.MOV', 180), f('HELM0042.MP4', 180), f('HELM0043.MP4', 61)], null, 'names of two kinds')
  is([f('DJI_20260502100300_0002_D.MP4', 40, 1180), f('DJI_20260502100000_0001_D.MP4', 180, 1000)], '10', 'a time in the name')
  is([f('20260502_100300.mp4', 180, 1180), f('20260502_100000.mp4', 180, 1000), f('20260502_100600.mp4', 9, 1360)], '102', 'only a time in the name')
  is([f('GX020042.MP4', 50), f('GX010042.MP4', 500)], '10', 'a GoPro\u2019s chapters')
  is([f('GX030042.MP4', 50), f('GX010042.MP4', 500)], null, 'a GoPro\u2019s chapter is missing')
  is([f('GX010042.MP4', 50), f('GX010043.MP4', 500)], null, 'two GoPro recordings')
  is([f('HELM9.MP4', 180), f('HELM10.MP4', 180), f('HELM11.MP4', 6)], '012', 'nine comes before ten')
  is([f('a.mp4', 5)], null, 'one file')
}
// What is said of the whole lap, and of where it went (SRV-104.44): a hand's error is never hidden, and no more is claimed than it leaves.
{
  const lap = Array.from({ length: 401 }, (_, i) => i / 10), m = (id: string, at: number, t: number): PlainMark => ({ id, at, t, frame: 0.04 }), took = tookOf(lap, [m('start', 0, 5), m('finish', 1, 45.7)])
  hold(!!took && Math.abs(took.d - 0.7) < 1e-9 && took.off === 0.14 && took.mine === 40, `the whole lap by hand: ${JSON.stringify(took)}`)
  hold(tookOf(lap, [m('start', 0, 5), m('c3', 0.5, 25)]) === null, 'no lap time without the finish')
  const w = (c: number) => worst(times(lap, [m('start', 0, 5), m('c3', 0.5, c), m('finish', 1, 45.7)]).parts)
  hold(w(25.6)?.at.to === 'c3' && w(25.6)!.sure, 'lost by more than the hand may miss')
  hold(w(25.2)?.at.from === 'c3' && w(25.2)!.sure, 'lost after it')
  hold(w(25.45)?.at.from === 'start' && w(25.35)?.sure === true && worst(times(lap, [m('start', 0, 5), m('c3', 0.5, 25.1), m('finish', 1, 45.2)]).parts)?.sure === false, 'less than the hand may miss is not sure')
  hold(worst(times(lap, [m('start', 0, 5), m('finish', 1, 45.7)]).parts) === null, 'two marks say nothing of where')
}
process.exit(failed ? 1 : 0)
