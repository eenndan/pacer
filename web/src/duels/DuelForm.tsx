// A duel is asked for (WEB-221): against whom, where, how it is won, until when. What is known already is filled in.
import { LEVEL_S } from '../compare/types'
import { useEffect, useMemo, useState } from 'preact/hooks'
import { answerDuel, askDuel, grounds, type Ground } from '../community/api/duels'
import { reader } from '../community/reader'
import { DUEL_DAYS, DUEL_FORMATS, type DuelFormat } from '../community/types'
import { Avatar } from '../kit/Avatar'
import { Icon } from '../kit/Icon'
import { LapTime } from '../kit/marks'
import { openSheet } from '../kit/Sheet'
import { Segmented, Skeleton } from '../kit/controls'
import { went } from '../social/went'
import type { User, VehicleClass } from '../social/contracts'
import { matches } from '../social/maths'
import { to } from '../social/routes'
import { Failed, lineOf } from '../social/ui'
import { FORMATS } from './words'
import Choices from '../friends/Choices'
import { whoSaid } from '../social/quicker'
import './duels.css'

export interface DuelStart { handle?: string; trackId?: string; vehicleClass?: VehicleClass; format?: DuelFormat; days?: number; /** The duel this one is asked instead of: it is declined once this is sent. */ instead?: string }

function Form(props: DuelStart & { close: () => void }) {
  const [who, setWho] = useState<{ user: User; line: string }[] | null>(null), [handle, pick] = useState(props.handle), [text, type] = useState('')
  const [places, setPlaces] = useState<Ground[] | null>(null), [at, setAt] = useState(0), [format, setFormat] = useState<DuelFormat>(props.format ?? 'best'), [days, setDays] = useState(String(props.days ?? 7))
  const [busy, setBusy] = useState(false), [error, say] = useState<string | null>(null), [out, setOut] = useState(false), key = useMemo(() => crypto.randomUUID(), []), [lost, lose] = useState<string | null>(null), [again, retry] = useState(0)
  useEffect(() => {
    lose(null)
    void (import.meta.env.VITE_ONLINE && props.handle ? reader({ handle: props.handle, all: true }) : reader()).then((r) => {
      setOut(!r.me)
      const at = new Set(r.posts.filter((p) => p.author.id === r.id).map((p) => `${p.track.id}${p.vehicleClass}`)), met = (u: User) => r.posts.filter((p) => p.author.id === u.id && at.has(`${p.track.id}${p.vehicleClass}`)).length
      setWho(r.people.filter((u) => u.id !== r.id && r.sample(u.id) && !r.blocked(u.id)).map((user) => ({ user, n: met(user), f: r.follows(r.id, user.id) })).sort((a, b) => +b.f - +a.f || b.n - a.n)
        .map(({ user, n, f }) => ({ user, line: [user.vehicleClass, f ? 'following' : n ? 'drives where you do' : ''].filter(Boolean).join(' · ') })))
    }).catch((e) => lose(lineOf(e)))
  }, [again])
  // Online there are more people than the page knows.
  if (import.meta.env.VITE_ONLINE) useEffect(() => {
    let off: (() => void) | undefined, on = true
    void import('../../online/find').then((m) => { if (on) off = m.finding(text, (more) => setWho((was) => [...was ?? [], ...more.filter((u) => !was?.some((x) => x.user.id === u.id)).map((user) => ({ user, line: user.vehicleClass ?? '' }))])) }, () => {})
    return () => { on = false; off?.() }
  }, [text, !who])
  useEffect(() => {
    if (!handle) return
    setPlaces(null)
    say(null)
    void grounds(handle).then((g) => { setPlaces(g); const i = g.findIndex((x) => x.trackId === props.trackId && (!props.vehicleClass || x.vehicleClass === props.vehicleClass)); setAt(Math.max(0, i)) }, (e) => say(lineOf(e)))
  }, [handle])
  const them = who?.find((w) => w.user.handle === handle)?.user, g = places?.[at], both = !!g && g.mineS !== null && g.theirsS !== null
  useEffect(() => { if (format === 'improved' && g && !both) setFormat('best') }, [g])
  const send = async () => {
    if (!handle || !g) return
    setBusy(true)
    say(null)
    try {
      const d = await askDuel({ key, handle, trackId: g.trackId, vehicleClass: g.vehicleClass, format, days: Number(days) as (typeof DUEL_DAYS)[number] })
      if (props.instead) await answerDuel(props.instead, false).catch(() => {})
      props.close()
      location.hash = to.duel(d.id)
      went([d.to.user.name])
    } catch (e) { say(lineOf(e)); setBusy(false) }
  }
  if (!who) return lost ? <Failed line={lost} retry={() => retry(again + 1)} /> : <div class="du-form"><Skeleton h={56} /><Skeleton h={56} /><Skeleton h={56} /></div>
  if (!handle || !them) {
    const has = who.filter((w) => matches(`${w.user.name} ${w.user.handle}`, text))
    return (
      <div class="du-form">
        <label class="du-search"><Icon name="magnifying-glass" size={20} /><input type="search" placeholder="Who do you want to beat?" aria-label="Find a driver" value={text} onInput={(e) => type(e.currentTarget.value)} /></label>
        {text ? null : <Choices lone few={3} onGo={props.close} head={(x) => <h3>{x.local ? 'Your last lap' : `At ${x.post.track.name}`}</h3>} />}
        <ul class="du-people">{has.map(({ user, line }) => <li key={user.id}><button type="button" onClick={() => pick(user.handle)}><Avatar user={user} size={48} /><span><b>{user.name}</b><small class="k-meta">{line}</small></span><Icon name="caret-right" size={18} /></button></li>)}</ul>
        {has.length ? null : <p class="k-meta">No driver by that name.</p>}
      </div>
    )
  }
  return (
    <div class="du-form">
      <div class="du-form-who"><Avatar user={them} size={56} /><span><b class="k-head">{them.name}</b><small class="k-meta">{them.vehicleClass}</small></span>{props.handle ? null : <button type="button" class="k-btn small" onClick={() => pick(undefined)}>Change</button>}</div>
      <h3>Where</h3>
      {places ? <div class="du-places" role="radiogroup" aria-label="Track and class">{places.map((p, i) => (
        <button key={`${p.trackId}${p.vehicleClass}`} type="button" role="radio" aria-checked={i === at} onClick={() => setAt(i)}>
          <b>{p.trackName}</b><small>{p.vehicleClass}</small>
          {p.mineS !== null && p.theirsS !== null ? <small>{whoSaid('you', them.name, p.mineS - p.theirsS, p.levelS ?? LEVEL_S)}</small> : <small class="du-none">{p.mineS === null ? <>They did <LapTime s={p.theirsS} /></> : 'They have no lap'}</small>}
        </button>
      ))}</div> : error ? null : <Skeleton h={92} />}
      <h3>How it's won</h3>
      <div class="du-formats" role="radiogroup" aria-label="How it is won">{DUEL_FORMATS.map((f) => (
        <button key={f} type="button" role="radio" aria-checked={f === format} disabled={f === 'improved' && !both} onClick={() => setFormat(f)}><Icon name={FORMATS[f].icon} size={24} fill={f === format} /><span><b>{FORMATS[f].title}</b><small>{f === 'improved' && !both ? 'You both need a lap here first' : FORMATS[f].line}</small></span></button>
      ))}</div>
      <h3>How long</h3>
      <Segmented label="How long" options={DUEL_DAYS.map((d) => ({ value: String(d), label: `${d} days` }))} value={days} onChange={setDays} />
      {error ? <p class="du-err" role="alert">{error}</p> : null}
      {out ? <a class="k-btn primary big wide" href="#/me">Make a profile first</a> : <button type="button" class="k-btn primary big wide" disabled={busy || !g} onClick={() => void send()}>{busy ? 'Sending…' : `Challenge ${them.name}`}</button>}
    </div>
  )
}
export const openDuelForm = (start: DuelStart = {}): Promise<void> => openSheet({ title: 'New duel', tall: 0.9 }, (close) => <Form {...start} close={close} />)
