// Comparisons in a list (WEB-222): on a lap's page, a driver's, a track's. <AnalysesOf lapId={…} title="Comparisons with this lap" />.
import { lapTime } from '../app/format'
import { lapLevel } from '../compare/level'
import { nameOf } from '../compare/names'
import { ANALYSES, analyses } from '../community/api/analyses'
import { useLive } from '../community/use'
import type { LapPost } from '../social/contracts'
import type { Analysis, AnalysisQuery } from '../community/types'
import { Avatar } from '../kit/Avatar'
import { Icon } from '../kit/Icon'
import { TrackArt } from '../kit/TrackArt'
import { to } from '../social/routes'
import { whoSaid } from '../social/quicker'
import { plural } from '../social/ui'
import { ago } from './model'
import { turned } from './turned'
import './list.css'

/** Who was quicker is said: a green "−0.184" stood there where the other one was (SRV-104.25). Two laps of one driver go by their times. */
const low = (p: LapPost, of: Analysis): string => (of.a.author.id === of.b.author.id ? lapTime(p.lapTimeS) : nameOf(p).replace(/^You$/, 'you'))
export function AnalysisRow(props: { of: Analysis }) {
  const x = turned(props.of)
  return (
    <a class="an-row" href={to.analysis(x.id)}>
      <span class="an-thumb" data-theme="dark"><TrackArt line={x.b.trace} /><span class="an-faces"><Avatar user={x.b.author} size={24} /><Avatar user={x.a.author} size={24} /></span></span>
      <span class="an-row-what"><b>{x.title}</b><span class="k-meta an-row-won">{whoSaid(low(x.a, x), low(x.b, x), x.a.lapTimeS - x.b.lapTimeS, lapLevel(x.a, x.b))} · {x.b.track.name}</span>
        <span class="k-meta an-row-by">{x.mine ? '' : `${x.author.name} · `}{ago(x.createdAt)}{x.talk ? <Icon name="microphone" size={16} label="With a talk" /> : null}{x.commentCount ? <><Icon name="chat-circle" size={16} />{plural(x.commentCount, 'comment')}</> : null}{x.answerCount ? ` · ${plural(x.answerCount, 'answer')}` : ''}</span></span>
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
