// Home's third tab (WEB-213): comparisons people published, then laps that stand close to each other on a board.
import { useEffect, useLayoutEffect } from 'preact/hooks'
import { analyses } from '../community/api/analyses'
import AnalysisCard from '../community/cards/AnalysisCard'
import { PairCard } from '../community/cards/PairCard'
import { pairs } from '../community/cards/kinds'
import { useLive } from '../community/use'
import { Empty } from '../kit/controls'
import { CardSkeleton } from './Card'
import { Failed } from './ui'
import type { Who } from './who'

const load = async () => ({ posted: (await analyses().catch(() => ({ items: [] }))).items, close: await pairs(12) })
let kept: Awaited<ReturnType<typeof load>> | null = null, y = 0

export default function Comparisons(props: { who: Who | null }) {
  const r = useLive(load, [], ['analyses', 'analysis-likes']), data = r.data ?? kept
  if (r.data) kept = r.data
  useLayoutEffect(() => { if (kept && y) scrollTo(0, y) }, [])
  useEffect(() => { const on = () => { y = scrollY }; const t = setTimeout(() => addEventListener('scroll', on, { passive: true }), 100); return () => { clearTimeout(t); removeEventListener('scroll', on) } }, [])
  if (!data) return r.error ? <Failed line={r.error} retry={r.retry} /> : <div aria-busy="true" aria-label="Loading comparisons"><CardSkeleton /><CardSkeleton /></div>
  const n = data.posted.length + data.close.length
  if (!n) return <Empty title="Nothing to compare yet" line="Two laps of one class on one track are enough." icon="square-split-horizontal" action={{ label: 'Compare two laps', href: '#/compare' }} />
  return (
    <section class="fd-feed fd-flow" role="feed" aria-label="Comparisons">
      {data.posted.map((x, i) => <AnalysisCard key={x.id} item={{ kind: 'analysis', id: x.id, at: x.createdAt, analysis: x }} i={i} n={n} who={props.who} />)}
      {data.close.map((x, i) => <PairCard key={x.id} a={x.a} b={x.b} i={data.posted.length + i} n={n} />)}
    </section>
  )
}
