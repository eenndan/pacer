// "What this lap says" (WEB-131), in the share sheet once a lap is shared: its place in its class, my best before it, the record,
// the corner with the most time in it beside the nearest quicker lap, the goals it reached. Differences of measured laps and
// nothing more: no cause, no praise, no advice, no trend. A chunk of its own, fetched when a lap was shared.

import { isLevel, lapLevel } from '../compare/level'
import type { ComponentChildren } from 'preact'
import { lapTime } from '../app/format'
import { SPREAD } from '../compare/spread'
import { api } from './api'
import { askCorners } from './askCorners'
import type { LapPost, LapRef, LapPlace, LearnFrom } from './contracts'
import { lossOf } from './learn'
import { LEARNER, stepsOf } from './lesson'
import { to } from './routes'
import './standing.css'
import { Failed, plural, useAsync } from './ui'
import { secs } from './quicker'

const against = (p: LapPost, r: LapRef): string => {
  const d = Math.round((p.lapTimeS - r.lapTimeS) * 1000)
  return !d ? 'As quick as' : isLevel(d / 1000, lapLevel(p, r)) ? `${secs(d / 1000)} ${d < 0 ? 'quicker' : 'slower'} (too close to be sure) than` : `${secs(d / 1000)} ${d < 0 ? 'quicker' : 'slower'} than`
}
interface Most { n: number; ms: number }
/** The corner this lap loses most in beside the teacher's; null: none by enough to name, or the two go opposite ways. */
async function mostIn(post: LapPost, from: LearnFrom): Promise<Most | null> {
  const [lap, mine, track] = await Promise.all([api.telemetry(from.laps[0]!.post.id), api.telemetry(post.id), api.track(post.track.id)])
  const w = await askCorners({ lap, mine, outline: track.track.outline })
  if (w.mineTurned) return null
  const r = stepsOf(w, lap.lengthM, false).find((s) => !s.blind[0] && !s.blind[1])
  return r && lossOf(LEARNER, r.dMs) >= r.levelMs ? { n: r.n, ms: lossOf(LEARNER, r.dMs) } : null
}

export default function SaysPanel(props: { post: LapPost; close: () => void }) {
  const { post, close } = props, cls = post.vehicleClass
  const said = useAsync<[LapPlace, LearnFrom | null]>(() => Promise.all([api.standing(post.id), api.learnFrom(post.id)]), [post.id])
  const from = said.data?.[1], first = from?.laps[0]
  const corner = useAsync(async () => ({ of: from, most: from && first ? await mostIn(post, from) : null }), [from])
  const told = corner.data?.of === from ? corner.data : null   // until its effect has run, the answer is to the question before
  const row = (name: string, what: ComponentChildren) => <div><dt>{name}</dt><dd>{said.data ? what : '…'}</dd></div>
  const s = said.data?.[0]
  const learn = (t: NonNullable<typeof first>, c?: number) => <a class="soc-link" href={`${to.learn(t.post.id, post.id)}${c ? `?c=${c}` : ''}`} onClick={close}>Learn this lap{c ? `, from C${c}` : ''}</a>
  return (
    <section class="soc-says" aria-labelledby="soc-says">
      <h3 id="soc-says">What this lap says</h3>
      {said.error ? <Failed line={said.error} retry={said.retry} /> : (
        <dl aria-busy={!said.data || (!!first && !told && !corner.error)}>
          {row(`In ${cls}`, s?.rank ? `${s.rank} of ${plural(s.drivers, 'driver')} at ${post.track.name}` : 'No place: only public laps have one')}
          {row('My best before', s?.best ? <>{against(post, s.best)} <a class="soc-link" href={to.lap(s.best.id)} onClick={close}>{lapTime(s.best.lapTimeS)}</a></> : `None: my first ${cls} lap here`)}
          {row('Class record', !s?.record ? 'None yet' : s.record.id === post.id ? 'This lap' : <>{against(post, s.record)} <a class="soc-link" href={to.lap(s.record.id)} onClick={close}>{lapTime(s.record.lapTimeS)}</a>, {s.record.author.name}</>)}
          {row('Most time lost', !first ? `No quicker public ${cls} lap here to learn from` : (
            <><span>{told ? (told.most ? <>C{told.most.n}: {(Math.round(told.most.ms / 10) / 100).toFixed(2)} s</> : SPREAD) : corner.error ? 'The corners could not be compared' : 'Comparing the corners…'} beside {first.post.author.name}'s {lapTime(first.post.lapTimeS)}, the nearest quicker lap.</span> {learn(first, told?.most?.n)}</>
          ))}
          {s?.goals.length ? row(s.goals.length > 1 ? 'Goals reached' : 'Goal reached', s.goals.map((g) => `under ${lapTime(g.targetS)}`).join(', ')) : null}
        </dl>
      )}
    </section>
  )
}
