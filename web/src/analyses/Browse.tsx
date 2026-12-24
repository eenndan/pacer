// Every comparison one may see, one's own, and those kept (WEB-222).
import { useMemo, useState } from 'preact/hooks'
import { ANALYSES, analyses } from '../community/api/analyses'
import { reader } from '../community/reader'
import type { Analysis } from '../community/types'
import { useLive } from '../community/use'
import { Empty, Segmented, Skeleton } from '../kit/controls'
import { Failed } from '../social/ui'
import { AnalysisCard } from './FeedCard'
import { SAVES, savedAnalyses } from './saved'
import './composer.css'

async function everyone(): Promise<Analysis[]> {
  const out: Analysis[] = []
  for (let c: string | null = null, k = 0; k < 6; k++) { const p = await analyses({}, c); out.push(...p.items); if (!(c = p.next)) break }
  return out
}
type Which = 'all' | 'mine' | 'saved'
const NONE: Record<Which, string> = { all: 'No comparison has been posted yet', mine: 'You have posted no comparison yet', saved: 'Nothing saved yet' }
export default function Browse(_: { q: string }) {
  const [which, set] = useState<Which>('all')
  const phone = useMemo(() => matchMedia('(max-width: 767px)').matches, [])
  const got = useLive(async () => {
    if (which === 'saved') return savedAnalyses()
    if (which === 'all') return everyone()
    const { me } = await reader()
    return me ? (await analyses({ handle: me.handle })).items : []
  }, [which], [...ANALYSES, SAVES])
  return (
    <div class="an-page an-browse">
      <h1 class="k-title">Comparisons</h1>
      <Segmented look="tabs" label="Which" options={[{ value: 'all', label: 'All' }, { value: 'mine', label: 'Mine' }, { value: 'saved', label: 'Saved' }]} value={which} onChange={set} />
      {got.error ? <Failed line={got.error} retry={got.retry} /> : !got.data ? <div class="an-grid" aria-busy="true">{[0, 1, 2, 3].map((i) => <Skeleton key={i} ratio="16 / 9" radius={18} />)}</div>
        : got.data.length ? <div class="an-grid">{got.data.map((x) => <AnalysisCard key={x.id} of={x} still={!phone} />)}</div>
        : <Empty title={NONE[which]} icon="square-split-horizontal" action={{ label: 'Compare two laps', href: '#/compare' }} />}
    </div>
  )
}
