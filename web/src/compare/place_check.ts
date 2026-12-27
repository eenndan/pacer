// SRV-51: the place of one lap on another by their films (filmPlace.ts), on made-up film (analysis/madeFilm.ts) of a road whose every metre is known: nearer than GPS has
// it, and where the pictures show nothing, as GPS has it, and said to be so. Then what a comparison makes of it (work.ts): the lap times are as they were, and
// every place between is where the films have it. `npm run check -- place`.
import { between, madeRoad, shot } from '../analysis/madeFilm'
import type { LapTelemetry } from '../social/contracts'
import { atFraction } from '../social/maths'
import { type Guess, HIGH, type LapFilm, WIDE, filmPlace, filmOf, isOf, toKeep } from './filmPlace'
import { filmOn, type KeptPlace, lentOn, lentTo, placeId } from './ask'
import { isLaid, pack, unpack } from './lay'
import type { CompareAsk } from './types'
import { compareMany } from './work'

let failed = 0, held = 0
const holds = (ok: boolean, what: string) => { held++; if (!ok) { failed++; console.error(`place: ${what}`) } }
const quantile = (v: number[], q: number): number => [...v].sort((a, b) => a - b)[Math.min(v.length - 1, Math.floor(q * v.length))]!

const LONG = 300, FPS = 30, road = madeRoad(LONG + 120)
interface Drive { at: (t: number) => number; v: (t: number) => number; when: (m: number) => number; s: number }
/** Faster and slower along the road. */
function drive(v0: number, swing: number, turn: number): Drive {
  const v = (t: number) => v0 + swing * Math.sin(0.6 * t + turn), at = (t: number) => v0 * t - (swing / 0.6) * (Math.cos(0.6 * t + turn) - Math.cos(turn))
  const when = (m: number) => { let lo = -5, hi = 60; while (hi - lo > 1e-6) { const x = (lo + hi) / 2; if (at(x) < m) lo = x; else hi = x } return lo }
  return { at, v, when, s: when(LONG) }
}
/** `away`: s of the lap in which the driver looks at the field beside the road. */
function filmed(d: Drive, across: number, away: [number, number] = [0, 0]): LapFilm {
  const n = Math.round((d.s + 2) * FPS), times = Float64Array.from({ length: n }, (_, i) => i / FPS - 1), grey = new Uint8Array(n * WIDE * HIGH), [a, b, c] = [between(1, 3), between(0, 6), between(2, 5)]
  times.forEach((t, i) => {
    const gone = t > away[0] && t < away[1]
    shot(gone ? [] : road, HIGH, d.at(t), across, 5 * Math.sin(a * t + b), 1.5 * Math.sin(c * t), grey, i * WIDE * HIGH, false)
  })
  return { times, grey }
}
const one = drive(14, 3, 0), two = drive(13.6, 3.5, 0.8), AWAY: [number, number] = [9, 13]
/** GPS: so many metres too far along lap two. */
const off = (t: number): number => 2.4 * Math.sin(0.35 * t + 1), a = Array.from({ length: Math.floor(one.s * 10) }, (_, i) => i / 10)
const guess: Guess = { a, b: a.map((t) => two.when(one.at(t) + off(t))), v: a.map((t) => two.v(two.when(one.at(t)))) }
const film = filmed(one, 0.2, AWAY), before = performance.now(), got = filmPlace(film, filmed(two, -0.3), guess), took = performance.now() - before
const err = Array.from(got.a, (t, i) => Math.abs(got.off[i]! + off(t))), was = Array.from(got.a, (t) => Math.abs(off(t))), seen = err.filter((_, i) => got.a[i]! < AWAY[0] || got.a[i]! > AWAY[1])
holds(quantile(seen, 0.5) < 0.2 && quantile(seen, 0.95) < 0.8, `where it is seen, ${quantile(seen, 0.5).toFixed(2)} / ${quantile(seen, 0.95).toFixed(2)} m off`)
const sdAt = (t: number) => got.sd[got.a.findIndex((x) => x >= t)]!
holds(sdAt(11) > 0.5 && sdAt(11) > 1.8 * sdAt(5), `a look aside is not told: ${sdAt(11).toFixed(2)} m, ${sdAt(5).toFixed(2)} on the road`)

const blind = filmPlace(filmed(one, 0, [-9, 99]), filmed(two, 0), guess)
holds(Math.max(...blind.off.map(Math.abs)) < 0.8 && Math.min(...blind.sd) > 0.7, `pictures of nothing move a lap by ${Math.max(...blind.off.map(Math.abs)).toFixed(2)} m`)

// SRV-57: GPS is 6 m off all along, the pictures say so for nine seconds, and then there are none. GPS stands from there on: a step of 6 m that was not there before. So it has to
// be said how open such a stretch is: more than the 200 ms under which every corner is level.
{
  const wrong: Guess = { a, b: a.map((t) => two.when(one.at(t) + 6)), v: guess.v }, g = filmPlace(filmed(one, 0.2, [9, 99]), filmed(two, -0.3), wrong), v = Array.from(g.a, (t) => two.v(two.when(one.at(t))))
  let far = 0, past = 0
  for (let i = 0, j = 45; j < v.length; i += 5, j += 5) { const e = 1000 * Math.abs((g.off[j]! + 6) / v[j]! - (g.off[i]! + 6) / v[i]!); if (e > 200) far++; if (e > Math.max(200, 2000 * Math.hypot(g.sd[i]! / v[i]!, g.sd[j]! / v[j]!))) past++ }
  holds(far > 0 && past === 0, `${past} stretches of 3 s, of ${far} that are off by over 200 ms, are off by more than is said`)
}

// ---- the comparison: two rounds of an oval with four corners, one slower, and films that say a wave of metres
const N = 401
function round(pace: number): LapTelemetry {
  const x: number[] = [], y: number[] = [], t: number[] = [], speed: number[] = []
  for (let i = 0, s = 0; i < N; i++) {
    const m = (i / (N - 1)) * 800, k = Math.floor(m / 200) % 4, u = m % 200, r = 60 / (Math.PI / 2), turn = Math.max(0, Math.min(1, (u - 140) / 60)), v = (22 - 9 * Math.sin(Math.PI * Math.max(0, Math.min(1, (u - 110) / 90)))) * pace
    if (i) s += 2 / v
    let px = -70 + Math.min(u, 140), py = -70 - r
    if (turn) { const w = (turn * Math.PI) / 2; px = 70 + r * Math.sin(w); py = -70 - r * Math.cos(w) }
    const c = [1, 0, -1, 0][k]!, d = [0, 1, 0, -1][k]!
    x.push(px * c - py * d); y.push(px * d + py * c); t.push(s); speed.push(v)
  }
  return { lengthM: 800, x, y, t, speed, minSpeed: Math.min(...speed), maxSpeed: Math.max(...speed) } as LapTelemetry
}
const laps = [round(1), round(0.97)], q: CompareAsk = { laps, ref: 0, outline: [] }, plain = compareMany(q), by = Array.from({ length: N }, (_, i) => Math.round(250 * Math.sin((9 * i) / N))), moved = compareMany({ ...q, film: [null, by] })
const sum = (x: typeof plain, i: number) => x.parts.reduce((v, p) => v + p.ms[i]!, 0)
holds(plain.corners.length === 4 && moved.corners.length === 4, `${plain.corners.length} corners`)
holds([0, 1].every((i) => sum(plain, i) === sum(moved, i) && Math.abs(sum(moved, i) - 1000 * laps[i]!.t.at(-1)!) < 1), 'the lap times are not as measured')
holds(moved.laps[1]!.warp[0] === 0 && moved.laps[1]!.warp.at(-1) === 1 && !!moved.laps[1]!.filmed && !plain.laps[1]!.filmed, 'the laps do not begin and end where they were timed')
holds(moved.laps[1]!.warp.every((w, i, all) => !i || w >= all[i - 1]!), 'a lap goes back')
{
  const from = plain.corners[0]!.enter, to = plain.corners.at(-1)!.exit
  holds(by.every((cm, i) => { const f = i / (N - 1); return f < from + 0.01 || f > to - 0.01 || Math.abs((moved.laps[1]!.warp[i]! - plain.laps[1]!.warp[i]!) * 800 - cm / 100) < 0.05 }), 'a place is not where the films have it')
  holds(moved.parts.every((p, k) => { const o = plain.parts[k]!, say = (f: number) => atFraction(moved.laps[1]!.lap.t, f); return p.from === o.from && p.ms[0] === o.ms[0] && Math.abs(p.ms[1]! - 1000 * (say(p.to) - say(p.from))) < 15 }), 'a corner has not the time between its two places')
  holds(moved.corners.every((c) => c.thirds.every((t) => !t || t.every((ms) => ms > 0))), 'a third of a corner takes no time')
}
{
  // SRV-57: where the films were sure, a corner is told of as before; where they were not, it takes more to be won or lost.
  const at = (sd: number[]) => compareMany({ ...q, film: [null, by], unsure: [null, sd] }).parts, half = plain.corners[1]!.exit + 0.01, sure = at(by.map(() => 20)), one = at(by.map((_, i) => (i / (N - 1) < half ? 20 : 200)))
  holds(sure.every((p, k) => p.level.join() === moved.parts[k]!.level.join()), 'films that are sure change what is level')
  holds(one.every((p, k) => (p.to < half ? p.level[1] === sure[k]!.level[1] : p.corner === undefined || p.level[1]! > 250)) && one.every((p, k) => p.ms.join() === sure[k]!.ms.join()), `a corner the films are not sure of: level under ${one.map((p) => p.level[1]).join(' ')} ms`)
}
{
  // SRV-57: one pair, one answer: a page that puts the other lap first has every place, and with it every corner, as the page has it whose films were read.
  const [one, two] = laps as [LapTelemetry, LapTelemetry], row: KeptPlace = { id: placeId(one, two), at: 0, of: ['', ''], cm: plain.laps[1]!.warp.map((w, k) => Math.round(w * 80000 + by[k]!)), sd: by.map(() => 20) }
  const find = async (on: LapTelemetry, lap: LapTelemetry) => (placeId(on, lap) === row.id ? row : null), turned: CompareAsk = { laps: [two, one], ref: 0, outline: [] }, bare = compareMany(turned)
  const forth = await filmOn(one, two, plain.laps[1]!.warp, find), back = await filmOn(two, one, bare.laps[1]!.warp, find), other = compareMany({ ...turned, film: [null, back?.cm ?? null], unsure: [null, back?.sd ?? null] })
  const gap = (x: typeof plain, k: number) => x.parts[k]!.ms[1]! - x.parts[k]!.ms[0]!, off = (x: typeof plain, y: typeof plain) => Math.max(...x.parts.slice(1, -1).map((_, k) => Math.abs(gap(x, k + 1) + gap(y, k + 1))))
  holds(forth?.cm.every((cm, k) => Math.abs(cm - by[k]!) <= 1) === true && off(moved, other) < 25 && off(moved, bare) > 50, `the other way round a corner is another by ${off(moved, other)} ms, without the films by ${off(moved, bare)}`)
}
{
  // SRV-57: what is kept is of these two films. Another film for a lap, or other seconds of the same one, is matched anew; the pair the other way round is not.
  const A = filmOf({ clip: [1, 2, 45], file: '7' }), B = filmOf({ clip: [50, 51, 95], file: 'a/b' }), C = filmOf({ clip: [50.4, 51.4, 95.4], file: 'a/b' }), D = filmOf({ clip: [50, 51, 95], file: 'a/c' }), row = { of: [A, B] as [string, string] }
  holds(isOf([A, B], row, undefined) && isOf([B, A], undefined, row) && !isOf([A, C], row, undefined) && !isOf([A, D], row, undefined) && !isOf([D, A], undefined, row) && !isOf([C, A], undefined, row) && !isOf([A, B], undefined, undefined), 'a kept place is used for another film')
  // And a cover on the lens tells nothing: nothing is kept to say "Placed by the two films" with.
  const dark = filmPlace(filmed(one, 0.2, [0, 99]), filmed(two, -0.3), guess), seen = filmPlace(film, filmed(two, -0.3), guess), w = a.map((_, k) => k / (a.length - 1))
  holds(toKeep(dark, a, w, 800).cm.length === 0 && toKeep(seen, a, w, 800).cm.length === a.length, 'films of nothing place a lap')
}
{
  // SRV-62: a placement as it goes with a post: a few hundred letters, and a corner the same to within what is seen of it; whoever opens the post has to the millisecond what its author has.
  const cm = plain.laps[1]!.warp.map((w, k) => Math.round(w * 80000 + by[k]!)), sd = by.map((_, k) => 20 + (k % 40)), s = laps[0]!.t.at(-1)!, small = pack({ cm, sd }, s, 800)!, is = unpack(small, N, 800)!
  const err = Math.max(...is.cm.map((x, k) => Math.abs(x - cm[k]!)))
  holds(small.length < 600 && err < 15 && is.sd.every((x, k) => Math.abs(x - sd[k]!) < 40), `packed into ${small.length} letters a place is ${err} cm off`)
  const own = toKeep(filmPlace(film, filmed(two, -0.3), guess), a, a.map((_, k) => k / (a.length - 1)), 800), read = unpack(own.small ?? '', a.length, 800)
  holds(!!read && read.cm.join() === own.cm.join() && read.sd.join() === own.sd.join(), 'who reads a post has other places than its author')
  const [one, two_] = laps as [LapTelemetry, LapTelemetry], l = { on: 'x', lap: 'y', at: small }, turned: CompareAsk = { laps: [two_, one], ref: 0, outline: [] }, bare = compareMany(turned)
  const forth = await lentOn(lentTo(q, ['x', 'y'], l), 1, plain.laps[1]!.warp), back = await lentOn(lentTo(turned, ['y', 'x'], l), 1, bare.laps[1]!.warp)
  const x = compareMany({ ...q, film: [null, forth?.cm ?? null] }), y = compareMany({ ...turned, film: [null, back?.cm ?? null] }), gap = (z: typeof plain, k: number) => z.parts[k]!.ms[1]! - z.parts[k]!.ms[0]!, off = Math.max(...x.parts.slice(1, -1).map((_, k) => Math.abs(gap(x, k + 1) + gap(y, k + 1))))
  holds(!!forth && !!back && off < 30, `the pair of a post, swapped, has a corner ${off} ms another`)
  holds(lentTo(q, ['x', 'z'], l) === q && lentTo(q, ['x', 'x'], l) === q && lentTo(q, ['x', 'y'], null) === q, 'a placement is used for other laps')
  // From a stranger: another's word may not be nonsense, nor further from GPS than the films are searched.
  const far = pack({ cm: cm.map((v, k) => v + 1400 * Math.sin((Math.PI * k) / (N - 1))), sd }, s, 800)
  holds(!!far && isLaid(far, 800) && !(await lentOn(lentTo(q, ['x', 'y'], { ...l, at: far }), 1, plain.laps[1]!.warp)), 'a placement 14 m from where GPS has the lap is believed')
  const bad: unknown[] = [null, 7, [small], {}, '', 'AAAA', small.slice(0, 80), small.slice(1), `${small.slice(4)}$$$$`, `${small.slice(4)}\n\n\n\n`, small.repeat(9), '_'.repeat(small.length), 'A'.repeat(small.length), `${small.slice(0, 200)}AAAA${small.slice(204)}`]
  holds(bad.every((v) => !isLaid(v, 800)) && !isLaid(small, NaN) && !isLaid(small, 0) && isLaid(small, 800), `taken for a placement: ${bad.findIndex((v) => isLaid(v, 800))}`)
  // SRV-95: and what the camera felt, a letter for six places: no more of them than there are places, nor anything else.
  const n = small.length / 4, sure = by.map((_, k) => k > 100 && k < 200), one1 = pack({ cm, sd, sure }, s, 800, true)!, none = pack({ cm, sd }, s, 800, true)!, m = one1.split('.')[1]!
  holds(none === `${small}.` && one1.startsWith(none) && m.length === Math.ceil(n / 6) && unpack(one1, N, 800)!.sure!.filter((x, k) => x !== sure[k]).length <= 4 && !unpack(none, N, 800)!.sure && !unpack(small, N, 800)!.sure, 'what was felt is not read as it was said')
  holds([`${one1}A`, one1.slice(0, -1), `${one1}.`, `${small}..`, `.${small}`, `${small}.$${m.slice(1)}`].every((v) => !isLaid(v, 800)) && isLaid(one1, 800) && isLaid(none, 800), 'taken for a placement with what was felt')
  holds(lentTo(q, ['x', 'y'], { ...l, at: none }).one === true && !lentTo({ ...q, laps: [...laps, laps[0]!] }, ['x', 'y', 'z'], { ...l, at: none }).one, 'two laps of one recording are not known as such, or three are')
  holds(pack({ cm: [0, NaN, 9], sd: [1, 1, 1] }, 40, 800) === null && pack({ cm: [], sd: [] }, 40, 800) === null, 'nothing is packed')
}
holds(JSON.stringify(compareMany({ ...q, film: [null, null] })) === JSON.stringify(plain), 'without films something is new')
console.log(failed ? `place: ${failed} of ${held} failed` : `place: ${held} hold; ${quantile(was, 0.5).toFixed(2)} / ${quantile(was, 0.9).toFixed(2)} m by GPS, ${quantile(err, 0.5).toFixed(2)} / ${quantile(err, 0.9).toFixed(2)} by the films, in ${(took / 1000).toFixed(1)} s`)
process.exit(failed ? 1 : 0)
