// Every comparison one may see, one's own, and those kept (WEB-222).
import { useState } from 'preact/hooks'
import { ANALYSES, analyses } from '../community/api/analyses'
import { reader } from '../community/reader'
import { useLive } from '../community/use'
import { Empty, Segmented, Skeleton } from '../kit/controls'
import { Failed } from '../social/ui'
import { AnalysisRow } from './List'
import { SAVES, savedAnalyses } from './saved'
import './composer.css'

type Which = 'all' | 'mine' | 'saved'
const NONE: Record<Which, string> = { all: 'No comparison has been posted yet', mine: 'You have posted no comparison yet', saved: 'Nothing saved yet' }
export default function Browse(_: { q: string }) {
  const [which, set] = useState<Which>('all')
  const got = useLive(async () => {
    if (which === 'saved') return savedAnalyses()
    if (which === 'all') return (await analyses({})).items
    const { me } = await reader()
    return me ? (await analyses({ handle: me.handle })).items : []
  }, [which], [...ANALYSES, SAVES])
  return (
    <div class="an-page an-browse">
      <h1 class="k-title">Comparisons</h1>
      <Segmented look="tabs" label="Which" options={[{ value: 'all', label: 'All' }, { value: 'mine', label: 'Mine' }, { value: 'saved', label: 'Saved' }]} value={which} onChange={set} />
      {got.error ? <Failed line={got.error} retry={got.retry} /> : !got.data ? <div aria-busy="true">{[0, 1, 2].map((i) => <Skeleton key={i} h={88} />)}</div>
        : got.data.length ? <div class="an-list">{got.data.map((x) => <AnalysisRow key={x.id} of={x} />)}</div>
        : <Empty title={NONE[which]} icon="square-split-horizontal" action={{ label: 'Compare two laps', href: '#/compare' }} />}
    </div>
  )
}
