// The last day a club drove, as whoever was there asks for it (SRV-101): who was quickest, by how much, and where one was oneself. It stood behind a picture of the track, two screens down, among twenty graphs.
import { gap, lapTime } from '../app/format'
import { dayText } from '../days/when'
import { linesOf } from '../compare/apart'
import { isLevel, placeLevel } from '../compare/level'
import { Avatar } from '../kit/Avatar'
import { Icon } from '../kit/Icon'
import { LapTime } from '../kit/marks'
import { toast } from '../kit/toast'
import type { LapPost } from '../social/contracts'
import { to } from '../social/routes'
import { failed, plural } from '../social/ui'
import { NEAR } from '../boards/words'
import type { Day, Here } from './data'
import { mayTell, tellClub } from './tell'
import { called, daysText } from './words'

export const whenOf = (d: Pick<Day, 'from' | 'to'>): string => (d.from === d.to ? dayText(d.from) : daysText(d.from, d.to))
const url = (hash: string): string => new URL(hash, location.href).href
export const nearIn = (laps: readonly LapPost[]): boolean => laps.some((p, i) => i > 0 && isLevel(p.lapTimeS - laps[i - 1]!.lapTimeS, placeLevel(p, laps[i - 1]!, linesOf(p, laps[i - 1]!))))

/** Its first three in words, and where the rest is. */
export function resultWords(club: string, day: Pick<Day, 'from' | 'to' | 'key' | 'title' | 'trackName'>, laps: readonly LapPost[]): string {
  const lead = laps[0]!
  // The date, and not "Today": it is read tomorrow too.
  return [`${daysText(day.from, day.to)}, ${day.title ?? day.trackName}`, ...laps.slice(0, 3).map((p, i) => `${i + 1}. ${p.author.name} ${i ? gap(p.lapTimeS - lead.lapTimeS) : lapTime(lead.lapTimeS)}`), url(to.clubDay(club, day.key))].join('\n')
}
/** To the whole club by who may; else to wherever one sends things. */
export function SendResult(props: { h: Here; day: Day; laps: readonly LapPost[]; big?: boolean }) {
  const { h, day, laps } = props, tells = mayTell(h.club), words = () => resultWords(h.club.id, day, laps)
  const send = async () => {
    if (tells) return tellClub(h.club.id, words())
    if (navigator.share) return navigator.share({ text: words() }).catch((e: Error) => { if (e.name !== 'AbortError') throw e })
    await navigator.clipboard.writeText(words())
    toast('Copied, with the link to it')
  }
  return <button type="button" class={props.big ? 'k-btn' : 'k-btn small'} onClick={() => void send().catch((e) => toast(failed(e), { bad: true }))}><Icon name={tells ? 'paper-plane-tilt' : 'share-network'} size={18} />{tells ? 'Tell the club' : 'Share the result'}</button>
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
export function Result({ h, days }: { h: Here; days: readonly Day[] }) {
  const day = days.find((d) => d.laps.length > 1)
  if (!day) return null
  const laps = day.laps.map((l) => l.post), me = h.r.id, own = laps.findIndex((p) => p.author.id === me), top = laps.slice(0, 3)
  return (
    <section aria-labelledby="cl-last" class="cb-res">
      <div class="bd-top"><h2 id="cl-last">{whenOf(day)}</h2><span class="k-meta">{day.title ?? day.trackName} · {plural(laps.length, 'driver')}</span></div>
      <ol class="cb-rows">{top.map((p, i) => <Row key={p.id} p={p} rank={i + 1} me={me} lead={laps[0]!} />)}{own > 2 ? <Row p={laps[own]!} rank={own + 1} me={me} lead={laps[0]!} /> : null}</ol>
      {nearIn(top) ? <p class="k-meta">{NEAR}</p> : null}
      <div class="bd-acts"><a class="k-btn small" href={to.clubDay(h.club.id, day.key)}>{laps.length > 3 ? `All ${laps.length}` : 'More of it'}</a><SendResult h={h} day={day} laps={laps} /></div>
    </section>
  )
}
