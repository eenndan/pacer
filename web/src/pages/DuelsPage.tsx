// All duels (WEB-221): what waits for my answer, what runs, what is over, and how I stand against each rival.
import { useEffect, useState } from 'preact/hooks'
import { answerDuel, duels, recordOf } from '../community/api/duels'
import type { Duel } from '../community/types'
import { useLive } from '../community/use'
import { Arena } from '../duels/Arena'
import { openDuelForm } from '../duels/DuelForm'
import { ago, FORMATS, headline, span } from '../duels/words'
import { Avatar } from '../kit/Avatar'
import { Icon } from '../kit/Icon'
import { Empty, Segmented, Skeleton } from '../kit/controls'
import { toast } from '../kit/toast'
import type { VehicleClass } from '../social/contracts'
import { to } from '../social/routes'
import { lineOf } from '../social/ui'
import type { PageProps } from './index'
import '../duels/duels.css'

function Card({ d }: { d: Duel }) {
  const [busy, set] = useState(false), mine = d.state === 'asked' && d.me === 'to'
  const answer = async (yes: boolean) => { set(true); try { await answerDuel(d.id, yes); if (yes) { location.hash = to.duel(d.id); toast("It's on") } } catch (e) { toast(lineOf(e), { bad: true }) } set(false) }
  return (
    <li class="du-card">
      <a href={to.duel(d.id)} aria-label={`${headline(d)}, ${d.track.name}`}><Arena duel={d} small /></a>
      <div class="du-card-line"><span><b>{headline(d)}</b><small class="k-meta">{d.track.name} · {d.vehicleClass} · {FORMATS[d.format].title}</small></span>
        <small class="k-meta tnum">{d.state === 'running' ? `${span(d.endsAt - Date.now())} left` : d.state === 'asked' ? `${d.days} days` : ago(d.endsAt)}</small></div>
      {mine ? <div class="du-card-acts"><button type="button" class="k-btn primary" disabled={busy} onClick={() => void answer(true)}>Accept</button><button type="button" class="k-btn" disabled={busy} onClick={() => void answer(false)}>Decline</button></div> : null}
    </li>
  )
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
  const waits = of('asked').filter((d) => d.me === 'to').length, tab = picked ?? (waits ? 'asked' : 'running'), rows = of(tab), mine = rows.filter((d) => d.me), others = rows.filter((d) => !d.me), record = recordOf(list ?? [])
  return (
    <div class="du-list">
      <header class="du-list-top"><h1 class="k-title" tabIndex={-1}>Duels</h1><span class="k-chip tag">Sample drivers</span><button type="button" class="k-btn primary" onClick={() => void openDuelForm()}><Icon name="plus" size={20} />New duel</button></header>
      {record.length ? <ul class="du-record" aria-label="Me against each rival">{record.map((r) => <li key={r.user.id}><a href={to.user(r.user.handle)}><Avatar user={r.user} size={56} /><b class="tnum">{r.won} : {r.lost}</b><small>{r.user.name}</small></a></li>)}</ul> : null}
      <Segmented label="Which duels" options={TABS.map(([value, label]) => ({ value, label: list && of(value).length ? `${label} ${of(value).length}` : label }))} value={tab} onChange={pick} />
      {all.error ? <Empty title={all.error} action={{ label: 'Try again', onClick: all.retry }} /> : !list ? <ul class="du-cards"><li><Skeleton ratio="16 / 11" radius={18} /></li><li><Skeleton ratio="16 / 11" radius={18} /></li></ul> : (
        <>
          {mine.length ? <>{others.length ? <h2 class="du-h">Mine</h2> : null}<ul class="du-cards">{mine.map((d) => <Card key={d.id} d={d} />)}</ul></> : null}
          {others.length ? <><h2 class="du-h">{mine.length ? 'Around you' : 'Between others'}</h2><ul class="du-cards">{others.map((d) => <Card key={d.id} d={d} />)}</ul></> : null}
          {rows.length ? null : <Empty title={tab === 'asked' ? 'Nobody is waiting for an answer' : tab === 'running' ? 'No duel is running' : 'No duel has finished yet'} icon="lightning" action={{ label: 'Challenge somebody', onClick: () => void openDuelForm() }} />}
        </>
      )}
    </div>
  )
}
