// A post as its reader has it (SRV-104.28). Its author's lap is the second, blue, in it; so in an answer the one who was answered was suddenly orange and first, and + was the other's loss: seven of seven stopped there.
// The two change places for whoever drove the first: their own lap is second and blue wherever they look, and what is measured is theirs. What was written stays as it is, and where it lies on the track:
// every place in a post is in metres of its own first lap, and the page's are of the one that is first now.
import type { Analysis, AnalysisNote } from '../community/types'
import type { CompareAnswer } from '../compare/types'
import { atFraction, fractionAt } from '../social/maths'
import { lengthOf } from './model'

/** Of a table of more than two, and of a talk, which goes by the two as they were, nothing is turned. */
export const turns = (x: Pick<Analysis, 'a' | 'b' | 'more' | 'talk'>): boolean => !!x.b.mine && !x.a.mine && !x.more?.length && !x.talk
/** The same post, the reader's lap second. Its notes lie where they lay: `placesOf`. */
export const turned = (x: Analysis): Analysis => (turns(x) ? { ...x, a: x.b, b: x.a } : x)

export interface Places { /** From the post's metres to the page's. */ in: (m: number) => number; /** And back, for what is said here. */ out: (m: number) => number }
const SAME: Places = { in: (m) => m, out: (m) => m }
/** `cmp`: of the two as they are shown. */
export function placesOf(x: Analysis, cmp: CompareAnswer): Places {
  if (!turns(x)) return SAME
  const { warp } = cmp.laps[1]!, was = x.b.trace.lengthM, is = lengthOf(cmp)
  return { in: (m) => Math.round(fractionAt(warp, Math.min(1, m / was)) * is * 1000) / 1000, out: (m) => Math.round(atFraction(warp, Math.min(1, m / is)) * was * 1000) / 1000 }
}
export const notesAt = (notes: readonly AnalysisNote[], p: Places, x: Analysis, cmp: CompareAnswer): AnalysisNote[] => (p === SAME ? [...notes] : notes.map((n) => ({ ...n, atM: p.in(n.atM), ...(n.toM === undefined ? {} : { toM: p.in(n.toM) }),
  ...(n.drawing ? { drawing: { ...n.drawing, at: p.in(n.drawing.at * x.b.trace.lengthM) / lengthOf(cmp) } } : {}) })))
