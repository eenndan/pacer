// Two devices, one account (SRV-99.40). A form sends all it has, and it was read some time before: open on the laptop since lunch, it put yesterday's class back over the one that was chosen on the phone. So it says as well what it
// began with (`was`), and only what was changed in it is written. What was changed on both is not decided here: the second is told what stands there now, keeps what they typed, and may save it over that. Pure: the server has it too.
import { SocialError, type LapSetup, type PostEdit } from './contracts'
import { plainText } from './outside'

/** As it is compared: nothing, an empty text and none are one; the numbers a server gives notes say nothing of their words. */
const flat = (v: unknown): string => JSON.stringify(v === undefined || v === '' ? null : v, (_, x: unknown) => (x && typeof x === 'object' && !Array.isArray(x)
  ? Object.fromEntries(Object.entries(x).filter(([k, y]) => !(k === 'id' && 'text' in x) && y !== null && y !== undefined && y !== '').sort(([a], [b]) => (a < b ? -1 : 1))) : x))
export const alike = (a: unknown, b: unknown): boolean => flat(a) === flat(b)

/** As it stands once it was kept: a name with a space after it, a username with a capital. Only to know one's own words again. */
export const kept = (v: unknown): unknown => (typeof v === 'string' ? plainText(v).toLowerCase().replace(/^@/, '') : v)

const cut = (s: string): string => (s.length > 80 ? `${s.slice(0, 79).trimEnd()}…` : s)
/** Of `draft` what is to be written over `now`. Without `was` (a page from before this) all of it. `called`: each field, as it is spoken of. */
export function meanwhile<T extends object>(draft: T & { was?: unknown }, now: Partial<Record<keyof T, unknown>>, called: Partial<Record<keyof T, string>>): Partial<T> {
  const { was, ...all } = draft, d = all as unknown as T
  if (was === undefined || was === null) return d
  if (typeof was !== 'object' || Array.isArray(was)) throw new SocialError('invalid', 'That could not be read.')
  const out: Partial<T> = {}, both: (keyof T)[] = []
  for (const k of Object.keys(d) as (keyof T)[]) {
    if (d[k] === undefined) continue
    // What is not in it was empty: a weight typed on the phone was taken away by a form that never had one.
    const had = (was as Partial<T>)[k]
    if (alike(d[k], had)) continue
    // The same on both, or the same request once more: there is nothing to tell.
    if (!alike(now[k], had) && !alike(kept(now[k]), kept(d[k]))) both.push(k)
    out[k] = d[k]
  }
  if (!both.length) return out
  const say = (k: keyof T): string => { const v = now[k], name = called[k] ?? String(k); return typeof v === 'string' && v && !/Id$/.test(String(k)) ? `${name} is now “${cut(v)}”` : v === undefined || v === null || v === '' ? `${name} is now empty` : `${name} changed too` }
  throw new SocialError('changed', `Changed elsewhere meanwhile: ${both.map(say).join('; ')}. Yours is still here. Save again to put it in place of that.`, Object.fromEntries(both.map((k) => [k, now[k] ?? null])))
}
/** What the form goes on from after that: it was told how those stand, and what is saved now is meant. */
export const learned = <T extends object>(was: T, e: unknown): T => (e instanceof SocialError && e.now ? { ...was, ...e.now } : was)

/** A list both changed: what stands there, without what was taken out here, and with what was put in. `sent`: how it went up from here before, and no answer came: it may stand there so, or it never got there. A corner put on so, and taken
 *  off again, is no other device's; and what was in none of them is. */
export function joined<X>(was: readonly X[], mine: readonly X[], now: readonly X[], id: (x: X) => string = String, sent: readonly (readonly X[])[] = []): X[] {
  const by = (l: readonly X[]): Map<string, X> => new Map(l.map((x) => [id(x), x])), had = [was, ...sent].map(by), own = by(mine), there = by(now)
  return [...now.flatMap((x): X[] => { const k = id(x), m = own.get(k), h = had.filter((l) => l.has(k)); return m === undefined ? (h.length ? [] : [x]) : h.some((l) => !alike(m, l.get(k))) ? [m] : [x] }),
    // Taken out there, if it stood there for certain.
    ...mine.filter((x) => !there.has(id(x)) && !had.every((l) => l.has(id(x))))]
}

/** What a lap was driven with, as the form has it: the weight and who sees it are one, or a weight typed on the phone went to those the laptop had chosen for another. */
interface Row { caption?: string; vehicleClass?: PostEdit['vehicleClass']; conditions?: PostEdit['conditions']; kartType?: unknown; tyres?: unknown; weight?: { kg: number; for: string } | null }
export const rowOf = (p: { caption?: string; vehicleClass?: unknown; conditions?: unknown; setup?: { [K in keyof LapSetup]?: LapSetup[K] | null } }): Row => ({ caption: p.caption, vehicleClass: p.vehicleClass, conditions: p.conditions, ...(p.setup && 'kartType' in p.setup ? { kartType: p.setup.kartType } : {}), ...(p.setup && 'tyres' in p.setup ? { tyres: p.setup.tyres } : {}),
  ...(p.setup && ('weightKg' in p.setup || 'weightFor' in p.setup) ? { weight: p.setup.weightKg == null ? null : { kg: p.setup.weightKg, for: p.setup.weightFor ?? 'private' } } : {}) }) as Row
const LAP = { caption: 'the caption', vehicleClass: 'the class', conditions: 'the conditions', kartType: 'the kind of kart', tyres: 'the tyres', weight: 'the weight' }
/** A lap's form over the lap as it is. */
export function lapEdit(d: PostEdit, now: Parameters<typeof rowOf>[0]): PostEdit {
  if (d.was === undefined) return d
  const { setup, was, caption, vehicleClass, conditions, ...more } = d, { weight, kartType, tyres, ...is } = meanwhile<Row>({ ...rowOf({ caption, vehicleClass, conditions, ...(setup ? { setup } : {}) }), was }, rowOf(now), LAP)
  const drove = { ...(kartType === undefined ? {} : { kartType }), ...(tyres === undefined ? {} : { tyres }), ...(weight === undefined ? {} : weight === null ? { weightKg: null } : { weightKg: weight.kg, weightFor: weight.for }) }
  return { ...more, ...is, ...(Object.keys(drove).length ? { setup: drove as NonNullable<PostEdit['setup']> } : {}) }
}

interface Pick { id: string; n: number; left: boolean; at: number; auto?: true; words?: string }
/** The same corner picked on both, each under a name of its own: once, with the words there are; two that say different things stay two. */
export const once = <X extends Pick>(all: readonly X[]): X[] => all.filter((x, i) => !all.some((y, k) => k !== i && y.n === x.n && y.left === x.left && y.id !== x.id && !x.words && (!!y.words || (!!x.auto && !y.auto) || (!!x.auto === !!y.auto && k < i))))
