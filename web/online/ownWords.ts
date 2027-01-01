// The answer to a save was lost, though the server had it; then one typed on and saved once more, and was told "changed elsewhere" of one's own words (SRV-99.41). What went without an answer is known to the page (wire.ts `unsure`), for as
// long as it is open: where the server has just that, the question is asked again as one that began with it. Loaded only where the server says that something was changed.
import type { PostEdit } from '../src/social/contracts'
import { alike, kept, rowOf } from '../src/social/meanwhile'

/** The fields of a question, by the names the server calls them by in `now`. */
function fieldsOf(path: string, args: readonly unknown[]): Record<string, unknown> {
  if (path === 'social/editComment') return { text: args[1] }
  const d = (typeof args[0] === 'string' ? args[1] : args[0]) as Record<string, unknown> & { talk?: { words?: string } | null }
  return path === 'social/editPost' ? { ...rowOf(d as PostEdit) } : d.talk ? { ...d, words: d.talk.words } : d
}
/** The question anew, where some of what stands there (`now`) is what went from here before; null: none of it is. */
export function known(path: string, args: readonly unknown[], now: object, before: readonly (readonly unknown[])[]): unknown[] | null {
  const sent = before.map((a) => fieldsOf(path, a)), own = Object.fromEntries(Object.entries(now).filter(([k, v]) => sent.some((d) => k in d && alike(kept(v), kept(d[k])))))
  if (!Object.keys(own).length) return null
  if (path === 'social/editComment') return [args[0], args[1], own.text]
  return args.map((a) => (a && typeof a === 'object' && 'was' in a ? { ...a, was: { ...a.was as object, ...own } } : a))
}
