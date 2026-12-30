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
