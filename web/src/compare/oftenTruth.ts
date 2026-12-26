// What is said beside two level laps of a recording whose GPS wandered (SRV-78, better.ts `often` and `borne`), against whole recordings whose truth is known: how often a lap is named
// though all were driven alike, and how much there has to be to find before it is found. By GPS alone, and with films that are off by what they were found to be on a real recording
// (docs/research/place-film.md). Read by drift_check.ts; docs/research/many-laps.md tells what it found.
import type { analyzeDetailed } from '../analysis'
import { interp } from '../analysis/lag'
import type { LapTelemetry } from '../social/contracts'
import { telemetryOfLap } from '../social/fromSession'
import { STRAYED, borne, often } from './better'
import { lessAt } from './level'
import type { LapIn } from './mostly'
import { quantile } from './partTruth'
import { type Driven, dice, placeAt, timeAt } from './truth'
import { type CompareAnswer, partLevel } from './types'
import { compareMany } from './work'

type Session = ReturnType<typeof analyzeDetailed>['session']
/** `pairs`: level by all that GPS tells. `alone`, `films`: beside so many of them a lap is named; `wrong`: it was not quicker there than the driver's own; `half`: by less than half of what is said;
 *  `found`: it is the corner with the habit, of `lost` pairs that both have it. */
interface Said { said: number; wrong: number; half: number; found: number }
export interface Often { pairs: number; lost: number; alone: Said; films: Said }
const none = (): Said => ({ said: 0, wrong: 0, half: 0, found: 0 }), REFS = 8
export const noOften = (): Often => ({ pairs: 0, lost: 0, alone: none(), films: none() })
const mid = (v: readonly number[]): number => quantile(v, 0.5)

/** How films place a lap: [how often, off by, m (1 sigma), and what they say of that]. */
const FILMS = [[0.55, 0.3, 0.25], [0.94, 1.03, 0.6], [1, 3, 1.05]] as const
/** `equal`: all laps driven alike; `habit`: else half of them so many ms slower in one corner. */
export function oftenSaid(o: Often, s: Session, drive: Driven, seed: number, { equal = false, habit = 0 }: { equal?: boolean; habit?: number }): void {
  const r = dice(seed ^ 0x78), laps = s.laps.filter((l) => l.clean).flatMap((l) => { const tele = telemetryOfLap(s, l); return tele ? [{ startT: l.startT, tele, slow: r.u() < 0.5 }] : [] }), { length } = drive.circuit
  for (let q = 0; q < REFS; q++) {
    const ref = laps[Math.floor(r.u() * laps.length)]!, rest = laps.filter((l) => l !== ref), got: { l: (typeof laps)[number]; a: CompareAnswer; i: number }[] = []
    for (let k = 0; k < rest.length; k += 8) { const some = rest.slice(k, k + 8), a = compareMany({ laps: [ref, ...some].map((x) => x.tele), ref: 0, outline: [], one: true }); if (!k) got.push({ l: ref, a, i: 0 }); some.forEach((l, j) => got.push({ l, a, i: j + 1 })) }
    const parts = got[0]!.a.parts, ok = got.filter((x) => x.a.laps[x.i]!.real && x.a.parts.length === parts.length)
    // An edge's place is where the laps have it in the middle, as in partTruth.ts.
    const at = ok.map(({ l, a, i }) => { let t = l.startT; return [t, ...a.parts.map((p) => (t += p.ms[i]! / 1000))].map((v) => placeAt(drive, v)) }), base = at.map((p) => Math.floor((p[1]! - 1) / length) * length), gate = at[0]!.map((_, k) => mid(at.map((p, i) => p[k]! - base[i]!)))
    const was = ok.map((_, i) => { const t = gate.map((g) => timeAt(drive, base[i]! + g)); return parts.map((_, k) => 1000 * (t[k + 1]! - t[k]!)) }), usual = parts.map((_, k) => mid(was.map((v) => v[k]!))), corners = parts.flatMap((p, k) => (p.corner !== undefined && k > 1 && k < parts.length - 2 ? [k] : [])), bad = corners[Math.floor(r.u() * corners.length)]
    const truth = ok.map(({ l }, i) => was[i]!.map((v, k) => (equal ? usual[k]! : v) + (k === bad && l.slow ? habit : 0))), put = (i: number, k: number, ms: number) => ms - was[i]![k]! + truth[i]![k]!
    const seen = ok.map(({ l, a, i }, n): LapIn & { key: string } => ({ key: `${n}`, timeS: 0, unsteady: 3, parts: a.parts.map((p, k) => { const less = lessAt(a, i, k, l.tele); return { ms: put(n, k, p.ms[i]!), level: p.level[i]!, ...(less === undefined ? {} : { less }) } }) }))
    for (let j = 1; j < ok.length; j++) {
      const own = [seen[0]!, seen[j]!], others = seen.filter((_, k) => k && k !== j)
      if (!parts.every((_, k) => Math.abs(own[0]!.parts[k]!.ms - own[1]!.parts[k]!.ms) < partLevel({ level: own.map((x) => x.parts[k]!.level) }))) continue
      o.pairs++
      const both = !!habit && ref.slow && ok[j]!.l.slow, tell = (to: Said, x: { key: string; n: number; ms: number } | undefined) => {
        if (!x) return
        const k = parts.findIndex((p) => p.corner === x.n), by = truth[j]![k]! - truth[Number(x.key)]![k]!
        to.said++
        if (by <= 0) to.wrong++
        if (by < x.ms / 2) to.half++
        if (both && k === bad) to.found++
      }
      if (both) o.lost++
      tell(o.alone, often(parts, own, others, STRAYED.alone)[0])
      for (const x of often(parts, own, others, STRAYED.first).slice(0, STRAYED.tries)) {
        const v = Number(x.key), a = byFilms(drive, r, ok[v]!.l, ok[j]!.l, base[v]!, base[j]!), as = a.parts.map((p, k) => ({ ...p, ms: [put(v, k, p.ms[0]!), put(j, k, p.ms[1]!)] })), ms = a.parts.length === parts.length ? borne({ ...a, parts: as }, x.n) : null
        if (ms === null) continue
        tell(o.films, { ...x, ms })
        break
      }
    }
  }
}
/** The two laid by films, as the page has them. */
function byFilms(drive: Driven, r: ReturnType<typeof dice>, one: { startT: number; tele: LapTelemetry }, two: { startT: number; tele: LapTelemetry }, from: number, to: number): CompareAnswer {
  const laps = [one.tele, two.tele], q = { laps, ref: 0, outline: [], one: true }, a = compareMany(q), n = one.tele.t.length, end = two.tele.t.length - 1, m = Array.from({ length: end + 1 }, (_, i) => (i / end) * two.tele.lengthM)
  const knots = Array.from({ length: Math.ceil(one.tele.t[n - 1]! / 1.5) + 1 }, () => { const u = r.u(), [, off, says] = FILMS.find(([p]) => u < p)!; return [r.n(off), says] as const }), at = Array.from(one.tele.t, (t) => t / 1.5), on = (c: 0 | 1) => interp(at, knots.map((_, i) => i), knots.map((k) => k[c]))
  const is = interp(Array.from(one.tele.t, (t) => timeAt(drive, placeAt(drive, one.startT + t) - from + to) - two.startT), two.tele.t, m), off = on(0), sd = on(1)
  return compareMany({ ...q, film: [null, Array.from(is, (x, i) => 100 * (x + off[i]! - a.laps[1]!.warp[i]! * two.tele.lengthM))], unsure: [null, Array.from(sd, (x) => 100 * x)] })
}
