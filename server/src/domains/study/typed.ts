// Arguments of this part's questions: a stranger's until they went through here.
import { KEY_RE } from '../../../../web/src/social/contracts'
import { words } from '../../../../web/src/community/text'
import { Ctx, newId, no } from '../../ctx'

export type Obj = Record<string, unknown>
/** An object with no other fields than these. */
export function only(v: unknown, ...names: string[]): Obj {
  if (typeof v !== 'object' || v === null || Array.isArray(v) || !Object.keys(v).every((k) => names.includes(k))) throw no('That could not be read.')
  return v as Obj
}
export function text(v: unknown, most: number, line?: string): string {
  if (v !== undefined && v !== null && typeof v !== 'string') throw no(line ?? 'That is no text.')
  return words(v ?? undefined, most, line)
}
/** An id as asked; '' where it is none, which nothing has. */
export const idIn = (v: unknown): string => (typeof v === 'string' && v.length <= 200 ? v : '')
export function keyed(prefix: string, c: Ctx, key: unknown): string {
  if (key !== undefined && (typeof key !== 'string' || !KEY_RE.test(key))) throw no('That could not be read.')
  return newId(prefix, c, key as string | undefined)
}
/** A point or a stretch of a lap, metres. */
export function placeIn(o: Obj): { atM: number; toM?: number } {
  const far = (v: unknown): v is number => typeof v === 'number' && v >= 0 && v < 1e5
  if (!far(o.atM) || (o.toM !== undefined && !far(o.toM))) throw no('A note is about no place on the lap.')
  if (o.toM !== undefined && !((o.toM as number) > o.atM)) throw no('A stretch ends after it begins, and not over the line.')
  return { atM: o.atM, ...(o.toM === undefined ? {} : { toM: o.toM as number }) }
}
