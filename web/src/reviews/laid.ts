// What a review holds that is not sent yet, and how two halves of it are laid together. Pure; held by `npm run check -- mine`.
import type { NoteKind } from '../community/types'

export interface NoteDraft { key: string; kind: NoteKind; atM: number; toM?: number; corner: number | null; text: string; /** Whoever wrote it chose the corner: it is not only the one the page began at. */ said?: true }
/** `chosen`: the first thing to work on, as pressed. What older drafts hold as `first` may have chosen itself, and is not read (SRV-97.10). */
export interface Draft { notes: NoteDraft[]; chosen?: number; summary: string; writing?: string; /** An answer by voice waits (talk/keep.ts): it lives as long as this does. */ talk?: true }

/** Words of both, the kept ones first; none twice. */
const both = (k = '', m = ''): string => (k.includes(m) ? k : m.includes(k) ? m : `${k.trimEnd()} ${m}`)
/** What was written (`m`) before the kept one (`k`) had been read, laid to it: nothing of either is lost, and what was taken out stays out. `base`: the notes it began with, of a review that was sent; one of them that nobody
 *  touched since is as the kept one has it, there or not (SRV-97.38). */
export function laid(k: Draft, m: Partial<Draft>, base: readonly NoteDraft[]): Draft {
  const same = (n: NoteDraft): boolean => base.some((x) => JSON.stringify(x) === JSON.stringify(n)), own = m.notes?.filter((n) => !same(n)) ?? [], out = m.notes ? base.filter((x) => !m.notes!.some((n) => n.key === x.key)) : []
  return { ...k, ...m, notes: [...k.notes.filter((n) => ![...own, ...out].some((x) => x.key === n.key)), ...own].sort((a, b) => a.atM - b.atM), chosen: m.chosen ?? k.chosen, summary: both(k.summary, m.summary), writing: both(k.writing, m.writing), talk: 'talk' in m ? m.talk : k.talk }
}
/** One draft open in two tabs (SRV-101): `is` as it stands in this one, `k` as the store has it by now, `base` as this tab last knew the store. What only one of them changed is as that one has it: the whole of one written
 *  over the other lost the notes that were added there. Changed in both, a field is as it stands under the hand here. */
export function met(base: Draft, k: Draft, is: Draft): Draft {
  const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b), at = (d: Draft, key: string) => d.notes.find((n) => n.key === key), ours = (key: string): boolean => !same(at(is, key), at(base, key))
  const notes = [...k.notes.flatMap((n) => (ours(n.key) ? at(is, n.key) ?? [] : [n])), ...is.notes.filter((n) => ours(n.key) && !at(k, n.key))]
  const f = <K extends keyof Draft>(name: K): Draft[K] => (same(is[name] || null, base[name] || null) ? k[name] : is[name])
  return { notes: same(notes, is.notes) ? is.notes : notes.sort((a, b) => a.atM - b.atM), chosen: f('chosen'), summary: f('summary'), writing: f('writing'), talk: f('talk') }
}
