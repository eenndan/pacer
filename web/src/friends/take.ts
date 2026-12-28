// A corner of two laps that are posted, onto the card for the reader's next session (WEB-345, SRV-104): what TakeCorners.tsx and analyses/Short.tsx have a button for.
import { useState } from 'preact/hooks'
import type { Pair } from '../analyses/usePair'
import { whoReads } from '../community/reader'
import { useLive } from '../community/use'
import { tryAt } from '../compare/toTry'
import { toast } from '../kit/toast'
import { atFraction } from '../social/maths'
import { to } from '../social/routes'
import { allCards, CARDS, FULL, type Corner } from '../store/card'

/** null: the cards are not read yet, or neither lap is the reader's. `on`: the way to the card a corner is on. */
export function useTake({ a, b, cmp }: Pair): { busy: boolean; on: (n: number) => string | null; /** `quiet`: the button says it itself, and no line does. */ add: (n: number, quiet?: boolean, words?: string) => void } | null {
  const [busy, wait] = useState(false), cards = useLive(async () => allCards((await whoReads()).id), [], [CARDS]).data
  if (!cards || !(a.mine || b.mine)) return null
  // `cmp` has b first, then a.
  const own = a.mine ? { p: a, l: cmp.laps[1]! } : { p: b, l: cmp.laps[0]! }, vs = a.mine ? { p: b, l: cmp.laps[0]! } : { p: a, l: cmp.laps[1]! }
  const at = (n: number) => cmp.corners.find((c) => c.n === n)!
  const isAt = (n: number) => (c: Corner): boolean => { const k = at(n); return !!c.pair && c.left === k.left && [own, vs].some(({ p, l }) => { const f = c.pair!.vs === p.id ? c.pair!.apex : c.pair!.own === p.id ? c.pair!.here : null; return f !== null && f >= atFraction(l.warp, k.enter) && f <= atFraction(l.warp, k.exit) }) }
  return {
    busy,
    on: (n) => { const card = cards.find((c) => c.corners.some(isAt(n))); return card ? to.card(card.name) : null },
    add: (n, quiet, words) => {
      wait(true)
      void Promise.all([import('../compare/pickPut'), import('../compare/storeLaps')]).then(([{ put }, { fromPost }]) => put({ own: fromPost(own.p), vs: fromPost(vs.p), me: own.l, it: vs.l, k: at(n), tip: a.mine ? tryAt(cmp, at(n), 1, 0) : tryAt(cmp, at(n), 0, 1), isAt: isAt(n), ...(quiet ? { quiet } : {}), ...(words ? { words } : {}) }))
        .catch((e: Error) => { const full = e.message === FULL; toast(full ? `${FULL}.` : "That wasn't kept. Try again.", { bad: true, ...(full ? { action: { label: 'See them', run: () => { location.hash = to.card(own.p.track.name) } } } : {}) }) }).finally(() => wait(false))
    },
  }
}
