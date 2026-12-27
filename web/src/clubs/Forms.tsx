// A club's small forms (WEB-256): a day to come or gone, the week's corner, a note at a corner, friends, the cover.
import { trackNames } from '../boards/names'
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { asMe } from '../community/asMe'
import { useLive } from '../community/use'
import { CLUB_NOTE_MAX, CLUB_WORD_MAX } from '../community/types'
import { Pick } from '../boards/Pick'
import { Avatar } from '../kit/Avatar'
import { Chip, Empty } from '../kit/controls'
import { openSheet } from '../kit/Sheet'
import { toast } from '../kit/toast'
import { CONDITIONS, TITLE_MAX, VEHICLE_CLASSES, type Conditions, type User, type VehicleClass } from '../social/contracts'
import { requestKey } from '../social/kept'
import { to } from '../social/routes'
import { failed, useAsync } from '../social/ui'
import { addFriend, chooseCorner, CLUBS, cornersAt, friendsOf, groundsOf, hereOf, pinNote, planDay, setCover, tellAll, type Bench, type Here, type Week } from './data'
import { ahead, isDay, isoOf } from './rules'
import { called, secs } from './words'

/** What a form does when it is sent: once at a time, and what went wrong under it. */
function useSend(run: () => Promise<void>): { busy: boolean; error: string | null; send: (e: Event) => void } {
  const [busy, wait] = useState(false), [error, say] = useState<string | null>(null)
  return { busy, error, send: (e) => { e.preventDefault(); if (busy) return; wait(true); say(null); run().catch((x) => { say(failed(x)); wait(false) }) } }
}
const Wrong = (props: { line: string | null }) => (props.line ? <p class="bd-err" role="alert">{props.line}</p> : null)

export function DayForm({ h, close }: { h: Here; close: () => void }) {
  const tracks = useAsync(() => trackNames(), []), at = groundsOf(h)[0], today = isoOf(Date.now())
  const [track, setTrack] = useState(at?.track ?? h.club.homeTrack?.id ?? ''), [cls, setCls] = useState<VehicleClass>(at?.vehicleClass ?? h.r.me?.vehicleClass ?? VEHICLE_CLASSES[0]), [cond, setCond] = useState<Conditions>('Dry'), [from, setFrom] = useState(today), [until, setUntil] = useState(today), [title, name] = useState(''), [time, setTime] = useState(''), asked = useRef(requestKey()).current
  const on = track || tracks.data?.[0]?.id || ''
  const f = useSend(async () => {
    const m = { track: on, vehicleClass: cls, conditions: cond, from, to: until < from ? from : until }, key = await planDay(h.club.id, m, title, asked.of([m, title, time]), time)
    asked.forget()
    close()
    location.hash = to.clubDay(h.club.id, key)
  })
  return (
    <form class="cb-form bd" onSubmit={f.send}>
      <label>Name<input value={title} maxLength={TITLE_MAX} placeholder="Winter test" autocomplete="off" onInput={(e) => name(e.currentTarget.value)} /></label>
      <div class="cb-dates"><label>From<input type="date" required value={from} onInput={(e) => { const v = e.currentTarget.value; setFrom(v); if (until < v) setUntil(v) }} /></label><label>To<input type="date" required min={from} value={until} onInput={(e) => setUntil(e.currentTarget.value)} /></label></div>
      <label>Starts at<input type="time" value={time} onInput={(e) => setTime(e.currentTarget.value.slice(0, 5))} /></label>
      <Pick label="Track" value={on} onChange={setTrack} options={(tracks.data ?? []).map((t) => [t.id, t.name] as const)} />
      <Pick label="Class" value={cls} onChange={setCls} options={VEHICLE_CLASSES.map((c) => [c, c] as const)} />
      <Pick label="Track surface" value={cond} onChange={setCond} options={CONDITIONS.map((c) => [c, c] as const)} />
      {h.club.mine && h.club.members > 1 && isDay(until) && ahead(until, Date.now()) ? <p class="k-meta">Everybody in the club is told, and can say whether they come.</p> : null}
      <Wrong line={f.error} />
      <button type="submit" class="k-btn primary big wide" disabled={f.busy || !on || !isDay(from) || !isDay(until)}>Make the day</button>
    </form>
  )
}

export function WordForm({ h, close }: { h: Here; close: () => void }) {
  const [text, write] = useState(''), asked = useRef(requestKey()).current
  const f = useSend(async () => { await tellAll(h, text, asked.of([text])); asked.forget(); close(); toast(import.meta.env.VITE_ONLINE ? 'Everybody in the club is told' : "It is on the club's page") })
  return (
    <form class="cb-form bd" onSubmit={f.send}>
      <textarea autofocus aria-label="What everybody in the club should know" placeholder="Gates open at 8 on Saturday." maxLength={CLUB_WORD_MAX} value={text} onInput={(e) => write(e.currentTarget.value)} />
      <Wrong line={f.error} />
      <button type="submit" class="k-btn primary big wide" disabled={f.busy || !text.trim()}>Tell everybody</button>
    </form>
  )
}

const Corners = (props: { all: readonly number[]; on: number | null; pick: (n: number) => void }) => <div class="gr-pick" role="group" aria-label="Corner"><span>Corner</span><div class="gr-chips">{props.all.map((n) => <Chip key={n} on={n === props.on} onClick={(e) => { e.preventDefault(); props.pick(n) }}>C{n}</Chip>)}</div></div>

export function CornerForm({ h, now, close }: { h: Here; now: Week | null; close: () => void }) {
  const all = groundsOf(h), key = (w: (typeof all)[number]) => `${w.track} ${w.vehicleClass}`, first = all.find((w) => w.track === now?.track && w.vehicleClass === now.vehicleClass) ?? all[0]
  const [where, go] = useState(first ? key(first) : ''), w = all.find((x) => key(x) === where), list = useAsync(async (): Promise<number[]> => (w ? cornersAt(h, w) : []), [where]), [n, pick] = useState<number | null>(now?.corner ?? null)
  const f = useSend(async () => { if (w && n) await chooseCorner(h.club.id, { track: w.track, vehicleClass: w.vehicleClass, corner: n }); close() })
  useEffect(() => { if (list.data && !list.data.includes(n!)) pick(list.data[0] ?? null) }, [list.data])
  return (
    <form class="cb-form bd" onSubmit={f.send}>
      <Pick label="Track" value={where} onChange={go} options={all.map((x) => [key(x), `${x.trackName}, ${x.vehicleClass}`] as const)} />
      <Corners all={list.data ?? []} on={n} pick={pick} />
      <Wrong line={f.error ?? list.error} />
      <button type="submit" class="k-btn primary big wide" disabled={f.busy || !n || !list.data?.includes(n)}>Use this corner</button>
      {now?.chosen ? <button type="button" class="k-btn wide" onClick={() => void chooseCorner(h.club.id, null).then(close, (e) => toast(failed(e), { bad: true }))}>Let the week choose</button> : null}
    </form>
  )
}

export function NoteForm({ h, b, corner, close }: { h: Here; b: Bench; corner: number; close: () => void }) {
  const [n, pick] = useState(corner), [text, write] = useState(''), q = b.quick.get(n), me = h.r.id, asked = useRef(requestKey()).current
  const f = useSend(async () => { await pinNote(h.club.id, { track: b.where.track, vehicleClass: b.where.vehicleClass, corner: n, text }, asked.of([b.where, n, text])); asked.forget(); close(); toast(`Pinned at C${n}`) })
  return (
    <form class="cb-form bd" onSubmit={f.send}>
      <Corners all={b.corners.map((c) => c.n)} on={n} pick={pick} />
      {q?.others ? <p class="k-meta">{q.level ? 'Level at the front here' : `${called(q.by.author, me)} quickest here, by ${secs(q.ms)}`}</p> : null}
      <textarea autofocus aria-label={`Note at C${n}`} placeholder="What should they try here?" maxLength={CLUB_NOTE_MAX} value={text} onInput={(e) => write(e.currentTarget.value)} />
      <Wrong line={f.error} />
      <button type="submit" class="k-btn primary big wide" disabled={f.busy || !text.trim()}>Pin at C{n}</button>
    </form>
  )
}

function Friends(props: { club: string }) {
  const d = useLive(() => hereOf(props.club), [props.club], CLUBS), [busy, wait] = useState<string | null>(null), h = d.data, all = useMemo(() => (h ? friendsOf(h.r) : []), [h])
  if (!h) return <span class="k-skel" style={{ height: '120px' }} />
  if (!all.length) return <Empty icon="users" title="No friend's lap here yet" line="They send a lap as a file; you open it." action={{ label: "Friends' laps", href: to.friends() }} />
  const flip = async (u: User, on: boolean) => { wait(u.id); try { await addFriend(props.club, u.id, on) } catch (e) { toast(failed(e), { bad: true }) } wait(null) }
  return <ul class="cb-friends">{all.map((u) => { const on = h.friends.some((x) => x.id === u.id), n = h.r.posts.filter((p) => p.source && p.author.id === u.id).length; return <li key={u.id}><Avatar user={u} size={44} /><span><b>{u.name}</b><br /><span class="k-meta">{n} {n === 1 ? 'lap' : 'laps'} from files</span></span><button type="button" class={`k-btn small ${on ? '' : 'tonal'}`} aria-pressed={on} aria-label={`${on ? 'Take out' : 'Add'} ${u.name}`} disabled={busy === u.id} onClick={() => void flip(u, !on)}>{on ? 'Added' : 'Add'}</button></li> })}</ul>
}
export const openFriends = (from: HTMLElement, club: string): Promise<void> => asMe(from, () => openSheet({ title: 'Friends in this club' }, () => <Friends club={club} />))

function Cover(props: { club: string; now: string | null; close: () => void }) {
  const tracks = useAsync(() => trackNames(), []), set = (t: string) => void setCover(props.club, t).then(props.close, (e) => toast(failed(e), { bad: true }))
  return <div class="bd"><Pick label="The track on it" value={props.now ?? ''} onChange={set} options={(tracks.data ?? []).map((t) => [t.id, t.name] as const)} /></div>
}
export const openCover = (club: string, now: string | null): Promise<void> => openSheet({ title: 'Cover' }, (close) => <Cover club={club} now={now} close={close} />)
