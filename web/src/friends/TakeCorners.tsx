// The corners a friend spoke about, each a press away from the card for my next session (WEB-345). It was three pages from their words to the button.
import { useMemo } from 'preact/hooks'
import type { Pair } from '../analyses/usePair'
import { PickCorner } from '../compare/PickCorner'
import { Studio } from '../compare/store'
import { fromPost } from '../compare/storeLaps'
import type { CompareAnswer } from '../compare/types'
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
  const { a, b, cmp } = pair, st = useMemo(() => { const s = new Studio(); s.set({ slots: [fromPost(b), fromPost(a)], focus: 1, answer: cmp }); return s }, [cmp]), ns = useMemo(() => spokenOf(cmp, said), [cmp, said])
  if (!ns.length || !(a.mine || b.mine)) return null
  return <div class="ft-take" role="group" aria-label="For my next session"><span class="k-meta">For my next session</span>{ns.map((n) => <span key={n}><b>C{n}</b><PickCorner st={st} corner={cmp.corners.find((c) => c.n === n)!} /></span>)}</div>
}
