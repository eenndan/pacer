// Two drivers head to head (WEB-112): every track they share, who is quicker there and by how much, in how many corners, and the
// way into the two laps compared. The corners are the compared page's own (cornerWork.ts compareLaps), so the two agree.

import { useEffect, useState } from 'preact/hooks'
import './versus.css'
import { gap, lapTime } from '../app/format'
import { api } from './api'
import { askCorners } from './askCorners'
import type { SharedTrack, User, Versus as Both } from './contracts'
import { type Compared, LEVEL_MS } from './learn'
import { ToPicture, mayShow } from './OwnPost'
import { to } from './routes'
import { Avatar, Failed, Heading, plural, useAsync } from './ui'

const NOBODY = 'level'
/** In how many corners each is quicker, and the biggest gain of each. */
function inWords(c: Compared, a: string, b: string): string {
  const n = c.rows.length, won = (sign: 1 | -1) => c.rows.filter((r) => sign * r.dMs <= -LEVEL_MS).sort((p, q) => sign * (p.dMs - q.dMs))
  if (!n) return 'No corner stands out on this track.'
  const said = ([[a, won(1)], [b, won(-1)]] as const).filter(([, r]) => r.length).map(([who, r]) => `${who} is quicker in ${r.length} of ${plural(n, 'corner')}, most in C${r[0]!.n} (${(Math.abs(r[0]!.dMs) / 1000).toFixed(3)} s)`)
  return said.length ? `${said.join('; ')}.` : 'The two are level in every corner.'
}

function Shared(props: { s: SharedTrack; a: User; b: User; me: string | null }) {
  const { track, vehicleClass, a, b } = props.s, d = Math.round((a.lapTimeS - b.lapTimeS) * 1000)
  const work = useAsync(async () => {
    const [ta, tb, t] = await Promise.all([api.telemetry(a.id), api.telemetry(b.id), api.track(track.id)])
    return (await askCorners({ a: ta, b: tb, outline: t.track.outline })).compared!
  }, [a.id, b.id], 'still')
  // The page of a lap against one's own is that of the other's lap (WEB-98).
  const [page, other] = props.me === props.a.id ? [b, a] : [a, b]
  const side = (u: User, p: typeof a, won: boolean) => (
    <p class={won ? 'side won' : 'side'}><Avatar user={u} /><a class="tnum" href={to.lap(p.id)}>{lapTime(p.lapTimeS)}</a><span class="note">{u.name} · {vehicleClass ? '' : `${p.vehicleClass} · `}{p.conditions}</span></p>
  )
  return (
    <li class="soc-panel" aria-label={track.name}>
      <h2><a href={to.track(track.id, vehicleClass ? `class=${vehicleClass}` : '')}>{track.name}</a> <span class="soc-tag">{vehicleClass ?? 'Different classes'}</span></h2>
      <div class="soc-duel">
        {side(props.a, a, d < 0)}
        <b class={`tnum ${d ? d < 0 ? 'faster' : 'slower' : ''}`}>{gap(d / 1000)}</b>
        {side(props.b, b, d > 0)}
      </div>
      <p class="soc-duel-in" aria-busy={!work.data && !work.error}>{work.error ?? (work.data ? inWords(work.data, props.a.name, props.b.name) : '')}</p>
      <div class="soc-acts"><a class="soc-btn" href={to.lap(page.id, other.id)}>Compare the two laps</a>
        {props.me && [a, b].some((p) => p.author.id === props.me) && mayShow(a, props.me) && mayShow(b, props.me) ? <ToPicture post={a} vs={b} first="pair" /> : null}</div>
    </li>
  )
}

export default function Versus(props: { a: string; b: string }) {
  const v = useAsync(() => Promise.all([api.versus(props.a, props.b), api.me()]), [props.a, props.b])
  const [people, setPeople] = useState<User[]>([])
  useEffect(() => { api.search('').then((r) => setPeople(r.drivers.map((d) => d.user)), () => {}) }, [])
  const pick = (label: string, value: string, set: (h: string) => string) => (
    <select aria-label={label} value={value} onChange={(e) => location.replace(set(e.currentTarget.value))}>
      {people.length ? null : <option value={value}>@{value}</option>}
      {people.map((u) => <option key={u.id} value={u.handle}>{u.name}</option>)}
    </select>
  )
  const d: Both | undefined = v.data?.[0], me = v.data?.[1]?.id ?? null
  const wins = (sign: number) => d!.tracks.filter((t) => sign * (t.a.lapTimeS - t.b.lapTimeS) < 0).length
  const lead = () => {
    const [x, y] = [wins(1), wins(-1)], n = d!.tracks.length, who = x === y ? NOBODY : x > y ? d!.a.user.name : d!.b.user.name
    return who === NOBODY ? `Level: each is quicker at ${x} of ${n}.` : `${who} is quicker at ${Math.max(x, y)} of ${n}.`
  }
  return (
    <div class="soc-versus">
      <header class="soc-head">
        <Heading title={d ? `${d.a.user.name} and ${d.b.user.name}` : 'Head to head'}>Head to head</Heading>
        <div class="soc-pick">{pick('First driver', props.a, (h) => to.versus(h, props.b))}<span class="note">and</span>{pick('Second driver', props.b, (h) => to.versus(props.a, h))}</div>
        <p class="soc-lead" role="status">{d?.tracks.length ? lead() : ''}</p>
      </header>
      {v.error ? <Failed line={v.error} retry={v.code === 'not-found' || v.code === 'invalid' ? undefined : v.retry} /> : null}
      {d ? d.tracks.length ? (
        <>
          <ul>{d.tracks.map((s) => <Shared key={`${s.a.id} ${s.b.id}`} s={s} a={d.a.user} b={d.b.user} me={me} />)}</ul>
          <p class="note">Each one's best lap at every track they share, in the class they share. Δ is {d.a.user.name} minus {d.b.user.name}: below zero, {d.a.user.name} is quicker.</p>
        </>
      ) : <p class="soc-empty">{d.a.user.name} and {d.b.user.name} have no track in common yet.</p>
        : v.error ? null : <div class="soc-skel card" aria-busy="true" aria-label="Loading" />}
    </div>
  )
}
