// What a lap was driven with (WEB-283), beside its class and conditions: whether it is a fair one to hold mine against. All of it typed by
// its driver, none of it measured. What differs is said and nothing more: never a time put right, nor what it may have cost. Pure, no DOM;
// compare/check.ts holds it.

import { KART_TYPES, SocialError, TYRE_UNITS, VISIBILITIES, WEIGHT_KG, type LapPost, type LapSetup, type SetupEdit, type TyreAge } from './contracts'

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
export const TYRES_MAX = 9999
const isCount = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= TYRES_MAX
const isKg = (v: unknown): v is number => typeof v === 'number' && v >= WEIGHT_KG[0] && v <= WEIGHT_KG[1]
/** A scale says no more than 100 g. */
const kg = (v: number): number => Math.round(v * 10) / 10
const isOne = <T extends string>(v: unknown, all: readonly T[]): v is T => all.includes(v as T)
const some = <T extends object>(o: T): T | undefined => (Object.keys(o).length ? o : undefined)

/** `was` with these changes, null taking one away; 'invalid' for anything the contract does not name. A field of a newer build stays as it is. A
 *  weight nobody was chosen for is its driver's alone. `first`: said at the share, where there is nothing to take away. */
export function changed(was: LapSetup | undefined, d: SetupEdit, first = false): LapSetup | undefined {
  const no = (what = "What the lap was driven with can't be kept."): never => { throw new SocialError('invalid', what) }
  if (!isObject(d)) return no()
  const { kartType, tyres, weightKg, weightFor, ...more } = d as SetupEdit, now: LapSetup = { ...was }
  if (Object.keys(more).length || (first && Object.values(d).includes(null as never))) no()   // nothing to take away: a number that was none, over JSON
  if (kartType === null) delete now.kartType
  else if (kartType !== undefined) now.kartType = isOne(kartType, KART_TYPES) ? kartType : no()
  if (tyres === null) delete now.tyres
  else if (tyres !== undefined) now.tyres = isObject(tyres) && Object.keys(tyres).length === 2 && isCount(tyres.n) && isOne(tyres.of, TYRE_UNITS) ? { n: tyres.n, of: tyres.of } : no(`The age of tyres is a whole number up to ${TYRES_MAX}.`)
  if (weightKg === null) delete now.weightKg
  else if (weightKg !== undefined) now.weightKg = isKg(weightKg) ? kg(weightKg) : no(`The weight is ${WEIGHT_KG.join(' to ')} kg.`)
  if (weightFor !== undefined) now.weightFor = isOne(weightFor, VISIBILITIES) ? weightFor : no()
  if (now.weightKg === undefined) delete now.weightFor
  else now.weightFor ??= 'private'
  return some(now)
}

/** Out of a lap file: null where it is none. A kind of kart or a unit that only a newer Pacer knows is passed over, as a field is; whom its driver
 *  shows the weight to is theirs to know. */
export function fromFile(v: unknown): LapSetup | null | undefined {
  if (!isObject(v)) return null
  const { kartType: k, tyres: t, weightKg: w } = v, word = (x: unknown): boolean => typeof x === 'string' && x.length <= 40
  if ((k !== undefined && !word(k)) || (t !== undefined && !(isObject(t) && isCount(t.n) && word(t.of))) || (w !== undefined && !isKg(w))) return null
  const age = t as unknown as TyreAge | undefined, of = age?.of
  return some({ ...(isOne(k, KART_TYPES) ? { kartType: k } : {}), ...(isOne(of, TYRE_UNITS) ? { tyres: { n: age!.n, of } } : {}), ...(w === undefined ? {} : { weightKg: kg(w as number) }) })
}
/** Out of a backup: a field that does not hold costs itself. */
export function restored(v: unknown): LapSetup | undefined {
  if (!isObject(v)) return undefined
  const one = (d: object): LapSetup => { try { return changed(undefined, d as SetupEdit) ?? {} } catch { return {} } }, { kartType, tyres, weightKg, weightFor } = v, w = one({ weightKg })
  return some({ ...one({ kartType }), ...one({ tyres: isObject(tyres) ? { n: tyres.n, of: tyres.of } : tyres }), ...(w.weightKg === undefined ? {} : { ...w, ...(isOne(weightFor, VISIBILITIES) ? { weightFor } : {}) }) })
}
/** Without the weight, and who sees it: what goes into a file unless its driver puts the weight in. */
export function unweighed(s: LapSetup | undefined): LapSetup | undefined {
  const { weightKg: _, weightFor: __, ...rest } = s ?? {}
  return some(rest)
}
/** What goes with a lap in a file to a friend: my own weight where I say so, and never anybody else's. */
export const handed = (p: { mine?: boolean; setup?: LapSetup }, weight: boolean): LapSetup | undefined => (weight && p.mine ? p.setup : unweighed(p.setup))

/** The same was said, in whatever order. */
export const sameSetup = (a: LapSetup | undefined, b: LapSetup | undefined): boolean => {
  const of = (s: LapSetup = {}): string => JSON.stringify([s.kartType, s.tyres?.n, s.tyres?.of, s.weightKg, s.weightFor])
  return of(a) === of(b)
}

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
