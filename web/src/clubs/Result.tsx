// The last day a club drove, as whoever was there asks for it (SRV-101): who was quickest, by how much, and where one was oneself. It stood behind a picture of the track, two screens down, among twenty graphs.
import { useLayoutEffect } from 'preact/hooks'
import { gap, lapTime } from '../app/format'
import { dayText } from '../days/when'
import { Avatar } from '../kit/Avatar'
import { Icon } from '../kit/Icon'
import { LapTime } from '../kit/marks'
import { toast } from '../kit/toast'
import type { LapPost } from '../social/contracts'
import { to } from '../social/routes'
import { failed, plural, useAsync } from '../social/ui'
import { whole, type Day, type Here } from './data'
import { nearPairs, placesOf } from './order'
import { mayTell, tellClub } from './tell'
import { called, daysText } from './words'

export const whenOf = (d: Pick<Day, 'from' | 'to'>): string => (d.from === d.to ? dayText(d.from) : daysText(d.from, d.to))
const url = (hash: string): string => new URL(hash, location.href).href

const apart = (all: readonly [LapPost, LapPost][], name: (p: LapPost) => string): string => all.map(([a, b]) => `${name(a)} and ${name(b)} (${(b.lapTimeS - a.lapTimeS).toFixed(3)} s)`).join(', ')
/** Its first three in words, and what is not sure of it: sent without that, the club read as settled what the page left open. */
export function resultWords(day: Pick<Day, 'from' | 'to' | 'title' | 'trackName'>, laps: readonly LapPost[]): string {
  const lead = laps[0]!, at = placesOf(laps), near = nearPairs(laps.slice(0, 3))
  // The date, and not "Today": it is read tomorrow too.
  return [`${daysText(day.from, day.to)}, ${day.title ?? day.trackName}`, ...laps.slice(0, 3).map((p, i) => `${at[i]}. ${p.author.name} ${at[i]! > 1 ? gap(p.lapTimeS - lead.lapTimeS) : lapTime(lead.lapTimeS)}`), ...(near.length ? [`Too close for GPS to tell: ${apart(near, (p) => p.author.name)}`] : [])].join('\n')
}
/** To the whole club by who may; else to wherever one sends things. */
export function SendResult(props: { h: Here; day: Day; laps: readonly LapPost[]; big?: boolean }) {
  const { h, day, laps } = props, tells = mayTell(h.club)
  const send = async () => {
    const all = await whole(h, laps.slice(0, 3)), words = () => resultWords(day, all), sent = () => `${words()}\n${url(to.clubDay(h.club.id, day.key))}`
    if (tells) return tellClub(h.club.id, words(), url(to.clubDay(h.club.id, day.key)))
    if (navigator.share) return navigator.share({ text: sent() }).catch((e: Error) => { if (e.name !== 'AbortError') throw e })
    await navigator.clipboard.writeText(sent())
    toast('Copied, with the link to it')
  }
  return <button type="button" class={props.big ? 'k-btn' : 'k-btn small'} onClick={() => void send().catch((e) => toast(failed(e), { bad: true }))}><Icon name={tells ? 'paper-plane-tilt' : 'share-network'} size={18} />{tells ? 'Tell the club this result' : 'Share the result'}</button>
}

export function Row({ p, rank, me, lead }: { p: LapPost; rank: number; me: string; lead: LapPost }) {
  return (
    <li class={p.author.id === me ? 'me' : undefined}>
      <span class="bd-pos">{rank}</span><Avatar user={p.author} size={36} ring={rank === 1 ? 'record' : undefined} />
      <span class="bd-who"><b>{called(p.author, me)}</b></span>
      <span class="bd-fig"><LapTime s={p.lapTimeS} size="m" />{rank > 1 ? <span class="k-meta tnum">{gap(p.lapTimeS - lead.lapTimeS)}</span> : null}</span>
      <a class="bd-go" href={to.lap(p.id)} aria-label={`${rank}. ${called(p.author, me)}: open the lap`} />
    </li>
  )
}
const placeIn = (d: Day, id: string): number => d.laps.findIndex((l) => l.id === id)
/** `there`: the line that comes later than the rest is there, or will not come. */
export function Result({ h, days, there }: { h: Here; days: readonly Day[]; there?: () => void }) {
  const day = days.find((d) => d.laps.length > 1)
  const shown = day ? day.laps.map((l) => l.post).filter((p, i, all) => i < 3 || p.author.id === h.r.id || all[i + 1]?.author.id === h.r.id) : [], asked = useAsync(() => whole(h, shown), [shown.map((p) => p.id).join(' ')], 'still'), lines = asked.data
  useLayoutEffect(() => { if (asked.data || asked.error) there?.() }, [asked.data, asked.error])
  if (!day) return null
  const near = nearPairs(lines ?? []).filter(([a, b]) => placeIn(day, b.id) - placeIn(day, a.id) === 1)
  const laps = day.laps.map((l) => l.post), me = h.r.id, own = laps.findIndex((p) => p.author.id === me), top = laps.slice(0, 3), at = placesOf(laps)
  return (
    <section aria-labelledby="cl-last" class="cb-res">
      <div class="bd-top"><h2 id="cl-last">{whenOf(day)}</h2><span class="k-meta">{day.title ?? day.trackName} · {plural(laps.length, 'driver')}{import.meta.env.VITE_ONLINE ? ' · public laps' : ''}</span></div>
      <ol class="cb-rows">{top.map((p, i) => <Row key={p.id} p={p} rank={at[i]!} me={me} lead={laps[0]!} />)}{own > 2 ? <Row p={laps[own]!} rank={at[own]!} me={me} lead={laps[0]!} /> : null}</ol>
      {near.length ? <p class="k-meta">Too close for GPS to tell who was quicker: {apart(near, (p) => called(p.author, me))}.</p> : null}
      <div class="bd-acts"><a class="k-btn small" href={to.clubDay(h.club.id, day.key)}>{laps.length > 3 ? `See all ${laps.length}` : 'More of it'}</a>{import.meta.env.VITE_ONLINE && !mayTell(h.club) ? null : <SendResult h={h} day={day} laps={laps} />}</div>
    </section>
  )
}
