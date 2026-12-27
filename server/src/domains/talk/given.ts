// Arguments of this part, made anew out of whatever came.
import { KEY_RE } from '../../../../web/src/social/contracts'
import { words } from '../../../../web/src/community/text'
import { BESIDE_MAX, REACTIONS, tableOf, type Attach, type Place, type Reaction, type Stood } from '../../../../web/src/community/types'
import { no } from '../../ctx'

type Obj = Record<string, unknown>
const BAD = 'That could not be read.'
export const obj = (v: unknown, ...keys: string[]): Obj => { if (!v || typeof v !== 'object' || Array.isArray(v) || Object.keys(v).some((k) => !keys.includes(k))) throw no(BAD); return v as Obj }
export const idIn = (v: unknown): string => { if (typeof v !== 'string' || !v || v.length > 200) throw no(BAD); return v }
export const keyIn = (v: unknown): string | undefined => { if (v === undefined || v === null) return undefined; if (typeof v !== 'string' || !KEY_RE.test(v)) throw no(BAD); return v }
export const oneOf = <T>(v: unknown, all: readonly T[], line = BAD): T => { if (!all.includes(v as T)) throw no(line); return v as T }
export const on = (v: unknown, otherwise?: boolean): boolean => { if (v === undefined && otherwise !== undefined) return otherwise; if (typeof v !== 'boolean') throw no(BAD); return v }
export const number = (v: unknown, lo: number, hi: number, line = BAD): number => { if (typeof v !== 'number' || !(v >= lo && v <= hi)) throw no(line); return v }
/** Plain and cut to its length, as the page keeps it; `line`: what is said where nothing is left. */
export const text = (v: unknown, most: number, line?: string): string => { if (v !== undefined && v !== null && (typeof v !== 'string' || v.length > 20_000)) throw no(BAD); return words((v ?? '') as string, most, line) }
export const reaction = (v: unknown): Reaction | null => (v === null || v === undefined ? null : oneOf(v, REACTIONS))

function place(v: unknown): Place {
  const o = obj(v, 'atM', 'toM'), atM = number(o.atM, 0, 1e5)
  return { atM, ...(o.toM === undefined ? {} : { toM: number(o.toM, atM, 1e5) }) }
}
const lookGiven = (v: unknown): string => { if (typeof v !== 'string' || v.length > 200) throw no(BAD); return v }   // `tableOf` lets through what it knows
/** How the table stood (SRV-95): laps beside the two, each once, where the films stood, which seat the lap in focus had and how it was looked at (SRV-104). */
export function tableIn(o: Obj, a: unknown, b: unknown): Stood {
  if (o.more !== undefined && (!Array.isArray(o.more) || o.more.length > BESIDE_MAX)) throw no(BAD)
  return tableOf({ more: ((o.more ?? []) as unknown[]).map(idIn).filter((id) => id !== a && id !== b), ...(o.standsM === undefined ? {} : { standsM: number(o.standsM, 0, 1e5) }), ...(o.seat === undefined ? {} : { seat: oneOf(o.seat, [2, 3] as const) }), ...(o.look === undefined ? {} : { look: lookGiven(o.look) }) })
}
const KINDS = ['analysis', 'duel', 'challenge', 'story', 'review', 'collection'] as const
/** Ids alone: what they lead to is looked up for each who reads it (attach.ts). */
export function attachIn(v: unknown): Attach {
  const o = obj(v, 'kind', 'postId', 'a', 'b', 'at', 'id', 'more', 'standsM', 'seat', 'look'), at = o.at === undefined ? {} : { at: place(o.at) }
  if (o.kind === 'lap') return { kind: 'lap', postId: idIn(o.postId), ...at }
  if (o.kind === 'compare') return { kind: 'compare', a: idIn(o.a), b: idIn(o.b), ...at, ...tableIn(o, o.a, o.b) }
  return { kind: oneOf(o.kind, KINDS), id: idIn(o.id) }
}
