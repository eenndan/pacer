// Every comparison one may see, one's own, and those kept (WEB-222).
import { useMemo, useState } from 'preact/hooks'
import { ANALYSES, analyses } from '../community/api/analyses'
import { whoReads } from '../community/reader'
import type { Analysis } from '../community/types'
import { useLive } from '../community/use'
import { Empty, Segmented, Skeleton } from '../kit/controls'
import { More } from '../social/grow'
import { Failed } from '../social/ui'
import { AnalysisCard } from './FeedCard'
import { SAVES, savedAnalyses } from './saved'
import './composer.css'

async function everyone(): Promise<Analysis[]> {
  const out: Analysis[] = []
  for (let c: string | null = null, k = 0; k < 6; k++) { const p = await analyses({}, c); out.push(...p.items); if (!(c = p.next)) break }
  return out
}
/** Drawn at once: what a tall window shows. Sixty cards in one go held the page for 140 ms on a slow computer (WEB-267). What was drawn stays so on the way back. */
const STEP = 9
let far = STEP
type Which = 'all' | 'mine' | 'saved'
const NONE: Record<Which, string> = { all: 'No comparison has been posted yet', mine: 'You have posted no comparison yet', saved: 'Nothing saved yet' }
export default function Browse(_: { q: string }) {
  const [which, set] = useState<Which>('all'), [n, grow] = useState(far)
  const phone = useMemo(() => matchMedia('(max-width: 767px)').matches, [])
  const got = useLive(async () => {
    if (which === 'saved') return savedAnalyses()
    if (which === 'all') return everyone()
    const { me } = await whoReads()
    return me ? (await analyses({ handle: me.handle })).items : []
  }, [which], [...ANALYSES, SAVES])
  const upTo = (k: number) => { far = k; grow(k) }, all = got.data ?? []
  return (
    <div class="an-page an-browse">
      <header class="k-top"><h1 class="k-title">Comparisons</h1></header>
      <Segmented look="tabs" label="Which" options={[{ value: 'all', label: 'All' }, { value: 'mine', label: 'Mine' }, { value: 'saved', label: 'Saved' }]} value={which} onChange={(w) => { set(w); upTo(STEP) }} />
      {got.error ? <Failed line={got.error} retry={got.retry} /> : !got.data ? <div class="an-grid" aria-busy="true">{[0, 1, 2, 3].map((i) => <Skeleton key={i} ratio="16 / 9" radius={18} />)}</div>
        : all.length ? <><div class="an-grid">{all.slice(0, n).map((x, i) => <AnalysisCard key={x.id} of={x} still={!phone} i={i} n={all.length} />)}</div>{n < all.length ? <More more={() => upTo(n + STEP)} /> : null}</>
        : <Empty title={NONE[which]} icon="square-split-horizontal" action={{ label: 'Compare two laps', href: '#/compare' }} />}
    </div>
  )
}
