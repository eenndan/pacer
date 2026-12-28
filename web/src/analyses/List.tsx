// Comparisons in a list (WEB-222): on a lap's page, a driver's, a track's. <AnalysesOf lapId={…} title="Comparisons with this lap" />.
import { lapLevel } from '../compare/level'
import { ANALYSES, analyses } from '../community/api/analyses'
import { useLive } from '../community/use'
import type { Analysis, AnalysisQuery } from '../community/types'
import { Avatar } from '../kit/Avatar'
import { Icon } from '../kit/Icon'
import { DeltaPill } from '../kit/marks'
import { TrackArt } from '../kit/TrackArt'
import { to } from '../social/routes'
import { plural } from '../social/ui'
import { ago } from './model'
import './list.css'

export function AnalysisRow(props: { of: Analysis }) {
  const { of: x } = props
  return (
    <a class="an-row" href={to.analysis(x.id)}>
      <span class="an-thumb" data-theme="dark"><TrackArt line={x.b.trace} /><span class="an-faces"><Avatar user={x.b.author} size={24} /><Avatar user={x.a.author} size={24} /></span></span>
      <span class="an-row-what"><b>{x.title}</b><span class="k-meta">{x.b.author.name} and {x.a.author.name} · {x.b.track.name}</span>
        <span class="k-meta an-row-by">{x.mine ? '' : `${x.author.name} · `}{ago(x.createdAt)}{x.talk ? <Icon name="microphone" size={16} label="With a talk" /> : null}{x.commentCount ? <><Icon name="chat-circle" size={16} />{plural(x.commentCount, 'comment')}</> : null}{x.answerCount ? ` · ${plural(x.answerCount, 'answer')}` : ''}</span></span>
      <DeltaPill s={x.a.lapTimeS - x.b.lapTimeS} level={lapLevel(x.a, x.b)} size="s" />
    </a>
  )
}
/** Says nothing when there are none, unless `empty` has something to say. `most`: how many of the newest. */
export function AnalysesOf(props: AnalysisQuery & { title?: string; most?: number; empty?: preact.ComponentChildren }) {
  const { lapId, handle, trackId, most = 4 } = props
  const got = useLive(() => analyses({ ...(lapId ? { lapId } : {}), ...(handle ? { handle } : {}), ...(trackId ? { trackId } : {}) }), [lapId, handle, trackId], ANALYSES)
  if (!got.data?.items.length) return got.data && props.empty ? <>{props.empty}</> : null
  return (
    <section class="an-list" aria-label={props.title ?? 'Comparisons'}>
      {props.title ? <h2 class="k-head">{props.title}</h2> : null}
      {got.data.items.slice(0, most).map((x) => <AnalysisRow key={x.id} of={x} />)}
    </section>
  )
}
export default AnalysesOf
