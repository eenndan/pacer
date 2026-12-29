// The race days of a club (SRV-98): the last one with who won it, the others by name; and where who runs the club begins one.
import { useState } from 'preact/hooks'
import { dayOf } from '../src/clubs/race'
import { daysText } from '../src/clubs/words'
import { useLive } from '../src/community/use'
import { isoOf } from '../src/days/when'
import { Chip } from '../src/kit/controls'
import { Icon } from '../src/kit/Icon'
import { openSheet } from '../src/kit/Sheet'
import type { ClubTop } from '../src/social/contracts'
import { failed, plural, useAsync } from '../src/social/ui'
import { toast } from '../src/kit/toast'
import { fetchRace, newRace, put, racesOf, seen } from './raceKeep'
import './race.css'

const toRace = (id: string, q = ''): string => `#/race/${encodeURIComponent(id)}${q}`

function Begin({ club, close }: { club: string; close: () => void }) {
  const [title, name] = useState('Race day'), [on, day] = useState(isoOf(Date.now())), [heats, many] = useState(3)
  const go = (e: Event) => {
    e.preventDefault()
    const id = newRace()
    try { put(club, id, [{ k: 'day', title: title.trim() || 'Race day', on, heats }]) } catch (x) { return toast(failed(x), { bad: true }) }
    close()
    location.hash = toRace(id)
  }
  return (
    <form class="cb-form bd" onSubmit={go}>
      <label>Name<input value={title} maxLength={60} autocomplete="off" onInput={(e) => name(e.currentTarget.value)} /></label>
      <label>Day<input type="date" required value={on} onInput={(e) => day(e.currentTarget.value)} /></label>
      <div class="rd-few" role="group" aria-label="Heats"><span>Heats</span><div>{[1, 2, 3, 4, 5].map((n) => <Chip key={n} on={n === heats} onClick={(e) => { e.preventDefault(); many(n) }}>{n}</Chip>)}</div></div>
      <button type="submit" class="k-btn primary big wide" disabled={!on}>Begin</button>
      <p class="k-meta">It works without internet too: what you type is kept on this phone, and sent when you are online again. Drivers in the club read it as it grows, nobody else.</p>
    </form>
  )
}

export default function Races({ club, me }: { club: ClubTop; me: string }) {
  const list = useLive(() => racesOf(club.id), [club.id], ['races']), [more, add] = useState<{ items: { id: string; title: string; on: string; final?: number }[]; next: string | null } | null>(null)
  const all = [...(list.data?.items ?? []), ...(more?.items ?? [])], first = all[0], next = more ? more.next : list.data?.next ?? null
  const last = useAsync(async () => { if (first) await fetchRace(first.id).catch(() => {}); return first ? seen(first.id)?.race ?? null : null }, [first?.id, list.data], 'still').data
  // Its button stands there before anything is asked: who came to begin a race day saw an empty page, and looked for it elsewhere.
  if (!first && !club.mine) return null
  const top = last ? dayOf(last).slice(0, 3) : [], own = last?.drivers.find((d) => d.user === me), mine = own && last ? dayOf(last).find((x) => x.d.id === own.id) : undefined
  return (
    <section class="rd-on" aria-labelledby="rd-on">
      <div class="bd-top"><h2 id="rd-on">Race days</h2>{club.mine ? <button type="button" class="k-btn small" aria-haspopup="dialog" onClick={() => void openSheet({ title: 'Keep a race day' }, (close) => <Begin club={club.id} close={close} />)}><Icon name="plus" size={18} />New race day</button> : null}</div>
      {/* Its line has its place before the answer is there: without it all below hopped up, and down again (SRV-101). */}
      {!first ? <p class="k-meta" style={list.data ? undefined : { visibility: 'hidden' }}>Karts, times and results of a day with heats, typed or pasted, without internet too.</p> : <a class="rd-card" href={toRace(first.id)}>
        <span><b>{first.title}</b><span class="k-meta">{daysText(first.on, first.on)}{last ? ` · ${plural(last.drivers.length, 'driver')} · ${plural(last.heats.length, 'heat')}` : ''} · {first.final ? 'Final' : 'Not final yet'}</span></span>
        {top.length ? <ol>{top.map((x) => <li key={x.d.id}><span>{x.place}</span><b>{x.d.name || `Kart ${x.d.kart}`}</b></li>)}{mine && mine.place > 3 ? <li class="me"><span>{mine.place}</span><b>You</b></li> : null}</ol> : null}
        <Icon name="caret-right" size={20} />
      </a>}
      {all.length > 1 ? <ul class="rd-old">{all.slice(1).map((r) => <li key={r.id}><a href={toRace(r.id)}><b>{r.title}</b><span class="k-meta">{daysText(r.on, r.on)}{r.final ? '' : ' · Not final yet'}</span></a></li>)}</ul> : null}
      {next ? <button type="button" class="k-btn small" onClick={() => void racesOf(club.id, next).then((p) => add((was) => ({ items: [...(was?.items ?? []), ...p.items], next: p.next })), (e) => toast(failed(e), { bad: true }))}>Show older ones</button> : null}
    </section>
  )
}
