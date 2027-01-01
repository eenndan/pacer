// The first part of one's own page (SRV-103): each track one has shared a lap at, with the best time, how much quicker that is than the first, and what is left to a time one set
// oneself. Six people who did not know the page went for these through four screens of charts, and the time to beat stood under another sign.
import { useState } from 'preact/hooks'
import { lapTime } from '../app/format'
import { Icon } from '../kit/Icon'
import { LapTime } from '../kit/marks'
import { api } from './api'
import { firstAlike, near } from './came'
import { dayOf } from './dayOf'
import { lined } from './cameLines'
import type { Goal, TrackProgress } from './contracts'
import './myTracks.css'
import { given } from './kept'
import { to } from './routes'
import { climbOf } from './strive'
import { Failed, plural, useAsync } from './ui'

const FIRST = 5
const s3 = (ms: number): string => `${(ms / 1000).toFixed(3)} s`
/** What a goal says beside a track: the nearest that is left. */
function left(goals: readonly Goal[], t: TrackProgress, bestS: number): string {
  const mine = goals.filter((g) => g.track.id === t.track.id && g.vehicleClass === t.vehicleClass), open = mine.filter((g) => !g.reached && g.targetS < bestS).sort((a, b) => b.targetS - a.targetS)[0]
  return open ? `${s3(Math.round((bestS - open.targetS) * 1000))} to your goal, ${lapTime(open.targetS)}` : mine.some((g) => g.reached) ? 'Goal reached' : ''
}
/** `sure`: what the two lines say is known, so that level is said here where Compare says it. */
export function said(t: TrackProgress, sure: boolean): string {
  const { best, timed } = climbOf(t.laps), first = firstAlike(t.laps), on = dayOf(best).said, by = first ? Math.round((first.lapTimeS - best.lapTimeS) * 1000) : 0
  return t.laps.length < 2 ? `${on}, ${plural(timed, 'lap')}` : !first || !sure || near(first, best) ? `${on}, the best of ${timed} laps`
    : `${on}, ${s3(by)} quicker than ${first.droveOn ? 'on' : 'the one shared'} ${dayOf(first).on}`
}
/** Which of these may say "quicker": the lines of two laps that are near each other are read first. One that cannot be read leaves it unsaid. */
const surely = async (tracks: readonly TrackProgress[]): Promise<ReadonlySet<TrackProgress>> => { await lined(tracks.flatMap((t) => { const first = firstAlike(t.laps); return first ? [[first, climbOf(t.laps).best] as const] : [] })); return new Set(tracks) }

/** The track of the last lap that was shared first. */
const last = (t: TrackProgress): number => t.laps[t.laps.length - 1]!.createdAt, newest = (all: readonly TrackProgress[]): TrackProgress[] => all.filter((t) => t.laps.length).sort((a, b) => last(b) - last(a))

export default function MyTracks(props: { handle: string }) {
  const p = useAsync(() => given(`progress ${props.handle}`, () => Promise.all([api.progress(props.handle), api.goals()])), [props.handle]), [all, more] = useState(false)
  const sure = useAsync(() => surely(newest(p.data?.[0] ?? []).slice(0, all ? undefined : FIRST)), [p.data, all])
  const head = <h2 class="k-head" id="myt-h">Your best times</h2>   // from the start: what stood there while they were read was taken for a hole
  if (p.error) return <Failed line={p.error} retry={p.retry} />
  if (!p.data) return <section class="myt" aria-busy="true">{head}<div class="k-skel" style={{ height: '260px' }} aria-hidden="true" /></section>
  const [progress, goals] = p.data, tracks = newest(progress)
  if (!tracks.length) return null
  const year = new Date(last(tracks[0]!)).getFullYear()   // the last one driven in: on 1 January the year before was gone, as one wanted to see it
  const now = tracks.map((t) => ({ t, n: t.laps.filter((l) => new Date(l.createdAt).getFullYear() === year).length })).filter((x) => x.n), twice = (t: TrackProgress): boolean => tracks.filter((x) => x.track.id === t.track.id).length > 1
  return (
    <section class="myt" aria-labelledby="myt-h">
      {head}
      {/* A best time is that lap: it led to Progress, from there to a comparison, and four pressed on to find it (SRV-101). How it came is a tab of this page. */}
      <ul>{(all ? tracks : tracks.slice(0, FIRST)).map((t) => { const c = climbOf(t.laps), goal = left(goals, t, c.best.lapTimeS); return (
        <li key={`${t.track.id} ${t.vehicleClass}`}><a href={to.lap(c.best.id)}>
          <span><b>{t.track.name}{twice(t) ? `, ${t.vehicleClass}` : ''}</b><small>{said(t, !!sure.data?.has(t))}</small>{goal ? <small class="goal"><Icon name="flag-checkered" size={14} />{goal}</small> : null}</span><LapTime s={c.best.lapTimeS} size="m" /><Icon name="caret-right" size={16} /></a></li>
      ) })}</ul>
      {tracks.length > FIRST && !all ? <button type="button" class="k-btn small" onClick={() => more(true)}>Show all {tracks.length}</button> : null}
      {now.length ? <a class="myt-year" href={to.recap(String(year))}>{year}: {plural(now.reduce((n, x) => n + x.n, 0), 'lap')} shared at {plural(new Set(now.map((x) => x.t.track.id)).size, 'track')}<Icon name="caret-right" size={16} /></a> : null}
    </section>
  )
}
