// The corners a friend spoke about, each a press away from the card for my next session (WEB-345). It was three pages from their words to the button.
import { useMemo, useState } from 'preact/hooks'
import type { Pair } from '../analyses/usePair'
import { reader } from '../community/reader'
import { useLive } from '../community/use'
import { put } from '../compare/pickPut'
import { fromPost } from '../compare/storeLaps'
import { tryAt } from '../compare/toTry'
import type { CompareAnswer } from '../compare/types'
import { Icon } from '../kit/Icon'
import { toast } from '../kit/toast'
import { atFraction } from '../social/maths'
import { to } from '../social/routes'
import { allCards, CARDS, FULL, type Corner } from '../store/card'
import { momentAt } from '../talk/clock'
import { cornersOf } from './moved'
import type { KeptSaid } from './talks'

const MOST = 3, STEP_MS = 100
/** Where the notes are; without any, the corners the talk stood in longest. In the lap's order. */
export function spokenOf(cmp: CompareAnswer, x: Pick<KeptSaid, 'notes' | 'talk'>): number[] {
  const all = new Set(cornersOf(cmp, x.notes).keys()), { talk } = x
  if (!all.size && talk) {
    const stood = new Map<number, number>()
    for (let ms = 0; ms <= talk.ms; ms += STEP_MS) { const { f } = momentAt(talk, ms, cmp.laps[0]!.lap.t), c = cmp.corners.find((k) => f >= k.enter && f <= k.exit); if (c) stood.set(c.n, (stood.get(c.n) ?? 0) + 1) }
    for (const [n] of [...stood].sort((a, b) => b[1] - a[1]).slice(0, MOST)) all.add(n)
    // Said on the way between two: the one it is nearest to.
    if (!all.size) { const near = [...cmp.corners].sort((a, b) => Math.abs(a.apex - talk.first.f) - Math.abs(b.apex - talk.first.f))[0]; if (near) all.add(near.n) }
  }
  return [...all].sort((a, b) => a - b).slice(0, MOST)
}
export default function TakeCorners({ pair, said }: { pair: Pair; said: KeptSaid }) {
  const { a, b, cmp } = pair, ns = useMemo(() => spokenOf(cmp, said), [cmp, said]), [busy, wait] = useState(false), cards = useLive(async () => allCards((await reader()).id), [], [CARDS]).data
  if (!cards || !ns.length || !(a.mine || b.mine)) return null
  // `cmp` has b first, then a.
  const own = a.mine ? { p: a, l: cmp.laps[1]! } : { p: b, l: cmp.laps[0]! }, vs = a.mine ? { p: b, l: cmp.laps[0]! } : { p: a, l: cmp.laps[1]! }
  const one = (n: number) => {
    const k = cmp.corners.find((c) => c.n === n)!, isAt = (c: Corner): boolean => !!c.pair && c.left === k.left && [own, vs].some(({ p, l }) => { const f = c.pair!.vs === p.id ? c.pair!.apex : c.pair!.own === p.id ? c.pair!.here : null; return f !== null && f >= atFraction(l.warp, k.enter) && f <= atFraction(l.warp, k.exit) }), on = cards.find((c) => c.corners.some(isAt))
    const add = () => { wait(true); void put({ own: fromPost(own.p), vs: fromPost(vs.p), me: own.l, it: vs.l, k, tip: a.mine ? tryAt(cmp, k, 1, 0) : tryAt(cmp, k, 0, 1), isAt }).catch((e: Error) => { const full = e.message === FULL; toast(full ? `${FULL}.` : "That wasn't kept. Try again.", { bad: true, ...(full ? { action: { label: 'Open card', run: () => { location.hash = to.card(own.p.track.name) } } } : {}) }) }).finally(() => wait(false)) }
    return <span key={n}><b>C{n}</b>{on ? <a class="k-btn small" href={to.card(on.name)}><Icon name="check" size={18} />On your card</a> : <button type="button" class="k-btn small" disabled={busy} title="Corners to work on in your next session, three at most" onClick={add}><Icon name="steering-wheel" size={18} />Add to card</button>}</span>
  }
  return <div class="ft-take" role="group" aria-label="For my next session"><span class="k-meta">For my next session</span>{ns.map(one)}</div>
}
