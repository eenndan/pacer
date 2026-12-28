// A post as its reader has it (SRV-104.28). Its author's lap is the second, blue, in it; so in an answer the one who was answered was suddenly orange and first, and + was the other's loss: seven of seven stopped there.
// The two change places for whoever drove the first: their own lap is second and blue wherever they look, and what is measured is theirs. What was written stays as it is, and where it lies on the track:
// the page asks for the two on the post's own first lap (`baseOf`), which is the second now. Laid anew on the other, each corner was cut a little elsewhere: 4.29 s to one of them and 4.37 to the other (SRV-104.31).
import type { Analysis, AnalysisNote, NoteMark } from '../community/types'
import type { CompareAnswer } from '../compare/types'
import { atFraction, fractionAt } from '../social/maths'
import { lengthOf } from './model'

/** Of a table of more than two, and of a talk, which goes by the two as they were, nothing is turned; nor is a post of one's own, which is as it was made. The server does the same for messages (talk/attach.ts). */
export const turns = (x: Pick<Analysis, 'a' | 'b' | 'more' | 'talk' | 'mine'>): boolean => !!x.b.mine && !x.a.mine && !x.mine && !x.more?.length && !x.talk
/** The same post, the reader's lap second. Its notes lie where they lay: `placesOf`. */
export const turned = (x: Analysis): Analysis => (turns(x) ? { ...x, a: x.b, b: x.a } : x)

/** On which of the two, as they are shown, the post has them: compared.ts, usePair.ts. */
export const baseOf = (x: Parameters<typeof turns>[0]): 0 | 1 => (turns(x) ? 1 : 0)

export interface Places { /** From the post's metres to the page's. */ in: (m: number) => number; /** And back, for what is said here. */ out: (m: number) => number }
const SAME: Places = { in: (m) => m, out: (m) => m }
/** `cmp`: of the two as they are shown. `anew`: laid on the one that is first now, as a post of one's own begins (Composer.tsx): only then is a place another. */
export function placesOf(x: Analysis, cmp: CompareAnswer, anew = false): Places {
  if (!turns(x) || !anew) return SAME
  const { warp } = cmp.laps[1]!, was = x.b.trace.lengthM, is = lengthOf(cmp)
  return { in: (m) => Math.round(fractionAt(warp, Math.min(1, m / was)) * is * 1000) / 1000, out: (m) => Math.round(atFraction(warp, Math.min(1, m / is)) * was * 1000) / 1000 }
}
/** Drawn in a driver's colour it stays in that driver's. */
const INK = { a: 'b', b: 'a', white: 'white' } as const
/** A ring or an arrow is in the metres of the lap it was drawn beside, and every lap has a middle of its own: it goes as far as the two lines are apart there. */
const markAt = (m: NoteMark, cmp: CompareAnswer, f: number): NoteMark => {
  const [to, from] = [cmp.laps[0]!.lap, cmp.laps[1]!.lap], dx = atFraction(to.x, f) - atFraction(from.x, f), dy = atFraction(to.y, f) - atFraction(from.y, f)
  return { ...m, x: m.x + dx, y: m.y + dy, ...(m.x2 === undefined ? {} : { x2: m.x2 + dx }), ...(m.y2 === undefined ? {} : { y2: m.y2 + dy }) }
}
/** The notes of `x` where the page has them; `cmp` as for `placesOf`. */
export function notesAt(x: Analysis, cmp: CompareAnswer, anew = false): AnalysisNote[] {
  const p = placesOf(x, cmp, anew), m = lengthOf(cmp)
  return !turns(x) ? x.notes : x.notes.map(({ mark, drawing, ...n }) => { const atM = p.in(n.atM); return { ...n, atM, ...(n.toM === undefined ? {} : { toM: p.in(n.toM) }), ...(mark ? { mark: markAt(mark, cmp, atM / m) } : {}),
    ...(drawing ? { drawing: { ...drawing, at: p.in(drawing.at * x.b.trace.lengthM) / m, layers: drawing.layers.map((l) => ({ ...l, shapes: l.shapes.map((s) => ({ ...s, c: INK[s.c] })) })) } } : {}) } })
}
