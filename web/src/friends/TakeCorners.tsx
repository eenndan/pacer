// The corners a friend spoke about, each a press away from the card for my next session (WEB-345). It was three pages from their words to the button.
import { useMemo } from 'preact/hooks'
import type { Pair } from '../analyses/usePair'
import type { CompareAnswer } from '../compare/types'
import { Icon } from '../kit/Icon'
import { momentAt } from '../talk/clock'
import { cornersOf } from './moved'
import { useTake } from './take'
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
  const { cmp } = pair, ns = useMemo(() => spokenOf(cmp, said), [cmp, said]), take = useTake(pair)
  if (!take || !ns.length) return null
  const one = (n: number) => { const on = take.on(n); return <span key={n}><b>C{n}</b>{on ? <a class="k-btn small" href={on}><Icon name="check" size={18} />Kept</a> : <button type="button" class="k-btn small" disabled={take.busy} title="Corners to work on next time, three at most" onClick={() => take.add(n)}><Icon name="steering-wheel" size={18} />Keep</button>}</span> }
  return <div class="ft-take" role="group" aria-label="For my next session"><span class="k-meta">For my next session</span>{ns.map(one)}</div>
}
