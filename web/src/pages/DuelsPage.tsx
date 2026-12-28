// All duels (WEB-221): what waits for my answer, what runs, what is over, and how I stand against each rival.
import { useEffect, useRef, useState } from 'preact/hooks'
import { answerDuel, duels, recordOf } from '../community/api/duels'
import type { Duel } from '../community/types'
import { useLive } from '../community/use'
import { Arena } from '../duels/Arena'
import { openDuelForm } from '../duels/DuelForm'
import { against, FORMATS, headline, leadOf, leftOf, otherOf, span } from '../duels/words'
import { Avatar } from '../kit/Avatar'
import { Icon } from '../kit/Icon'
import { Empty, Segmented, Skeleton } from '../kit/controls'
import { ago as on, when } from '../kit/time'
import { toast } from '../kit/toast'
import type { VehicleClass } from '../social/contracts'
import { to } from '../social/routes'
import { lineOf } from '../social/ui'
import type { PageProps } from './index'
import '../duels/duels.css'

function Card({ d, first }: { d: Duel; /** Of all that wait, the one with the filled button. */ first?: boolean }) {
  const [busy, set] = useState(false), mine = d.state === 'asked' && d.me === 'to'
  const answer = async (yes: boolean) => { set(true); try { await answerDuel(d.id, yes); if (yes) { location.hash = to.duel(d.id); toast("It's on") } else toast('Declined') } catch (e) { toast(lineOf(e), { bad: true }) } set(false) }
  return (
    <li class="du-card">
      <a href={to.duel(d.id)} aria-label={`${headline(d)}, ${d.track.name}`}><Arena duel={d} small /></a>
      <div class="du-card-line"><span><b>{headline(d)}</b><small class="k-meta">{d.track.name} · {d.vehicleClass} · {FORMATS[d.format].title}{d.sample ? ' · Sample' : ''}</small></span>
        <small class="k-meta tnum">{d.state === 'running' ? `${span(d.endsAt - Date.now())} left` : d.state === 'asked' ? `${d.days} days` : on(d.endsAt)}</small></div>
      {mine ? <div class="du-card-acts"><button type="button" class={`k-btn ${first ? 'primary' : ''}`} disabled={busy} onClick={() => void answer(true)}>Accept</button><button type="button" class="k-btn" disabled={busy} onClick={() => void answer(false)}>Decline</button></div> : null}
    </li>
  )
}
/** One that is over, in a line. */
function Row({ d }: { d: Duel }) {
  const lead = leadOf(d), won = d.state === 'finished' && !!d.me && lead?.who === d.me, [a, b] = [leftOf(d), otherOf(leftOf(d))]
  return (
    <li class={d.state === 'lapsed' ? 'none' : ''}><a href={to.duel(d.id)}>
      <span class="two"><Avatar user={d[a].user} size={40} /><Avatar user={d[b].user} size={40} /></span>
      <span class="what"><b>{headline(d)}</b><small class="k-meta">{d.me ? d[otherOf(d.me)].user.name : `${d[a].user.name} and ${d[b].user.name}`} · {d.track.name}{d.sample ? ' · Sample' : ''}</small></span>
      {won ? <Icon name="crown" size={20} fill label="Won" class="crown" /> : null}<time class="k-meta tnum" title={when(d.endsAt)}>{on(d.endsAt)}</time>
    </a></li>
  )
}
/** Of what is over, so many are pictures; the rest are lines. */
const SHOWN = 6
function Over({ of }: { of: Duel[] }) {
  const cards = [...of.filter((d) => d.state === 'finished').slice(0, SHOWN)], rest = of.filter((d) => !cards.includes(d))
  return <>{cards.length ? <ul class="du-cards">{cards.map((d) => <Card key={d.id} d={d} />)}</ul> : null}{rest.length ? <ul class="du-rows">{rest.map((d) => <Row key={d.id} d={d} />)}</ul> : null}</>
}
const TABS = [['running', 'Running'], ['asked', 'Asked'], ['finished', 'Finished']] as const
type Tab = (typeof TABS)[number][0]

export default function DuelsPage({ q }: PageProps) {
  // `?with=<handle>&track=&class=`: the form at once.
  useEffect(() => {
    const of = new URLSearchParams(q), [handle, trackId, cls] = ['with', 'track', 'class'].map((k) => of.get(k) ?? undefined)
    if (handle || trackId) void openDuelForm({ ...(handle ? { handle } : {}), ...(trackId ? { trackId } : {}), ...(cls ? { vehicleClass: cls as VehicleClass } : {}) })
  }, [q])
  const all = useLive(() => duels(), [], ['duels']), [picked, pick] = useState<Tab | null>(null), list = all.data
  const of = (t: Tab): Duel[] => (list ?? []).filter((d) => d.state === t || (t === 'finished' && d.state === 'lapsed'))
  const waits = of('asked').filter((d) => d.me === 'to').length, began = useRef<Tab | null>(null)
  // Where it opens is decided once: nobody who reads is moved elsewhere.
  if (list) began.current ??= waits ? 'asked' : TABS.find(([t]) => of(t).some((d) => d.me))?.[0] ?? TABS.find(([t]) => of(t).length)?.[0] ?? 'running'
  const tab: Tab = picked ?? began.current ?? 'running', rows = of(tab), mine = rows.filter((d) => d.me), others = rows.filter((d) => !d.me), record = recordOf(list ?? []), ask = mine.find((d) => d.state === 'asked' && d.me === 'to')
  return (
    <div class="du-list">
      <header class="k-top"><h1 class="k-title" tabIndex={-1}>Duels</h1><button type="button" class={`k-btn ${ask ? '' : 'primary'}`} onClick={() => void openDuelForm()}><Icon name="plus" size={20} />New duel</button></header>
      {record.length ? <ul class="du-record" aria-label="Me against each rival">{record.map((r) => <li key={r.user.id}><a href={to.user(r.user.handle)}><Avatar user={r.user} size={56} /><b class="tnum">{against(r)}</b><small>{r.user.name}</small></a></li>)}</ul> : list || all.error ? null : <ul class="du-record" aria-hidden="true">{[0, 1].map((i) => <li key={i}><a><Skeleton w={56} h={56} radius="50%" /><Skeleton w={44} h={20} /><Skeleton w={76} h={16} /></a></li>)}</ul>}
      <Segmented label="Which duels" options={TABS.map(([value, label]) => ({ value, label: list && of(value).length ? `${label} ${of(value).length}` : label }))} value={tab} onChange={pick} />
      {all.error ? <Empty title={all.error} action={{ label: 'Try again', onClick: all.retry }} /> : !list ? <ul class="du-cards"><li><Skeleton ratio="16 / 11" radius={18} /></li><li><Skeleton ratio="16 / 11" radius={18} /></li></ul> : (
        <>
          {mine.length ? <>{others.length ? <h2 class="du-h">Mine</h2> : null}{tab === 'finished' ? <Over of={mine} /> : <ul class="du-cards">{mine.map((d) => <Card key={d.id} d={d} first={d === ask} />)}</ul>}</> : null}
          {others.length ? <><h2 class="du-h">{mine.length ? 'Around you' : 'Between others'}</h2>{tab === 'finished' ? <Over of={others} /> : <ul class="du-cards">{others.map((d) => <Card key={d.id} d={d} />)}</ul>}</> : null}
          {rows.length ? null : <Empty title={tab === 'asked' ? 'Nobody is waiting for an answer' : tab === 'running' ? 'No duel is running' : 'No duel has finished yet'} icon="lightning" action={{ label: 'Challenge somebody', onClick: () => void openDuelForm() }} />}
        </>
      )}
    </div>
  )
}
