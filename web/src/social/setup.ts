// What a lap was driven with (WEB-283), beside its class and conditions: whether it is a fair one to hold mine against. All of it typed by
// its driver, none of it measured. What differs is said and nothing more: never a time put right, nor what it may have cost. Pure, no DOM;
// compare/check.ts holds it.

import { KART_TYPES, SocialError, TYRE_UNITS, VISIBILITIES, WEIGHT_KG, type LapSetup, type SetupEdit, type TyreAge } from './contracts'
import { kg } from './setupSays'
export { alike, apart, mostAlike, said, tyreAge } from './setupSays'

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
export const TYRES_MAX = 9999
const isCount = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= TYRES_MAX
const isKg = (v: unknown): v is number => typeof v === 'number' && v >= WEIGHT_KG[0] && v <= WEIGHT_KG[1]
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
