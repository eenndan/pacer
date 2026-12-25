// What is said of a setup (setup.ts), and what of two: apart from what checks one, which a page that only reads them does not need (WEB-348).
import type { LapPost, LapSetup, TyreAge } from './contracts'

/** A scale says no more than 100 g. */
export const kg = (v: number): number => Math.round(v * 10) / 10
const count = (n: number, of: string): string => `${n} ${n === 1 ? of.replace(/s$/, '') : of}`
export const tyreAge = (t: TyreAge): string => (t.n ? `tyres ${count(t.n, t.of)}` : 'new tyres')
/** What there is to say, a few words each; []: nothing was said. */
export const said = (s: LapSetup | undefined): string[] => (s ? [s.kartType ?? '', s.tyres ? tyreAge(s.tyres) : '', s.weightKg === undefined ? '' : `${s.weightKg} kg`].filter(Boolean) : [])

/** What is different about `s` beside `ref`, of what both say. Tyres counted in sessions and in laps are not held against each other. */
export function apart(s: LapSetup | undefined, ref: LapSetup | undefined): string[] {
  if (!s || !ref) return []
  const out: string[] = [], d = s.weightKg === undefined || ref.weightKg === undefined ? 0 : kg(s.weightKg - ref.weightKg), t = s.tyres && ref.tyres && s.tyres.of === ref.tyres.of ? s.tyres.n - ref.tyres.n : 0
  if (s.kartType && ref.kartType && s.kartType !== ref.kartType) out.push(`${s.kartType} v ${ref.kartType.toLowerCase()}`)
  if (t) out.push(`tyres ${count(Math.abs(t), s.tyres!.of)} ${t > 0 ? 'older' : 'newer'}`)
  if (d) out.push(`${Math.abs(d)} kg ${d > 0 ? 'heavier' : 'lighter'}`)
  return out
}

/** So near counts as alike, for the order of a list alone: every lap stays in it, and what is said is the difference itself. */
const NEAR_KG = 10, NEAR = { sessions: 3, laps: 30 }
type Of = Pick<LapPost, 'vehicleClass' | 'conditions' | 'setup'>
/** Why this lap is like mine: the same class and conditions, nothing said of both that is far apart, and the weight or the tyres near (a class has mostly one kind of kart). Null: it is not, or
 *  too little was said to tell. */
export function alike(mine: Of, p: Of): string[] | null {
  const a = mine.setup, b = p.setup
  if (!a || !b || mine.vehicleClass !== p.vehicleClass || mine.conditions !== p.conditions || (a.kartType && b.kartType && a.kartType !== b.kartType)) return null
  const why: string[] = a.kartType && b.kartType ? ['same kart type'] : []
  if (a.weightKg !== undefined && b.weightKg !== undefined) {
    const d = kg(Math.abs(a.weightKg - b.weightKg))
    if (d > NEAR_KG) return null
    why.push(d ? `${d} kg apart` : 'same weight')
  }
  if (a.tyres && b.tyres && a.tyres.of === b.tyres.of) {
    const d = Math.abs(a.tyres.n - b.tyres.n)
    if (d > NEAR[a.tyres.of]) return null
    why.push(d ? `tyres ${count(d, a.tyres.of)} apart` : 'tyres as old')
  }
  return why.some((x) => x !== 'same kart type') ? why : null
}
/** The few most like mine, the most reasons first, then the nearest in time. */
export const mostAlike = (mine: Of & Pick<LapPost, 'lapTimeS'>, all: readonly LapPost[], most = 3): { post: LapPost; why: string[] }[] =>
  all.flatMap((post) => { const why = alike(mine, post); return why ? [{ post, why }] : [] }).sort((x, y) => y.why.length - x.why.length || Math.abs(x.post.lapTimeS - mine.lapTimeS) - Math.abs(y.post.lapTimeS - mine.lapTimeS)).slice(0, most)
