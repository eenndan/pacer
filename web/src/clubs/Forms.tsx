// A club's small forms (WEB-256): a day to come or gone, the week's corner, a note at a corner, friends, the cover.
import { trackNames } from '../boards/names'
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { asMe } from '../community/asMe'
import { useLive } from '../community/use'
import { CLUB_NOTE_MAX } from '../community/types'
import { Pick } from '../boards/Pick'
import { Avatar } from '../kit/Avatar'
import { Chip, Empty } from '../kit/controls'
import { openSheet } from '../kit/Sheet'
import { toast } from '../kit/toast'
import { CONDITIONS, TITLE_MAX, VEHICLE_CLASSES, type Conditions, type User, type VehicleClass } from '../social/contracts'
import { requestKey } from '../social/kept'
import { to } from '../social/routes'
import { failed, useAsync } from '../social/ui'
import { addFriend, chooseCorner, CLUBS, cornersAt, dropDay, friendsOf, groundsOf, hereOf, pinNote, planDay, setCover, type Bench, type Day, type Here, type Week } from './data'
import { isDay, isoOf } from './rules'
import { called, secs } from './words'

/** What a form does when it is sent: once at a time, and what went wrong under it. */
function useSend(run: () => Promise<void>): { busy: boolean; error: string | null; send: (e: Event) => void } {
  const [busy, wait] = useState(false), [error, say] = useState<string | null>(null)
  return { busy, error, send: (e) => { e.preventDefault(); if (busy) return; wait(true); say(null); run().catch((x) => { say(failed(x)); wait(false) }) } }
}
const Wrong = (props: { line: string | null }) => (props.line ? <p class="bd-err" role="alert">{props.line}</p> : null)

/** Said where it is written: what stands on a club's page is not for its drivers alone, but for its news (SRV-98). */
const Seen = ({ what }: { what: 'day' | 'note' }) => (import.meta.env.VITE_ONLINE ? <p class="k-meta">Anybody who opens the club’s page sees this {what}, in the club or not{what === 'day' ? ', once there is a public lap at the track' : ''}.</p> : null)
/** `was`: one that is planned already, to be moved or put right. */
export function DayForm({ h, close, was }: { h: Here; close: () => void; was?: Day }) {
  const tracks = useAsync(() => trackNames(), []), at = groundsOf(h)[0], today = isoOf(Date.now())
  const [track, setTrack] = useState(was?.track ?? at?.track ?? h.club.homeTrack?.id ?? ''), [cls, setCls] = useState<VehicleClass>((was?.vehicleClass as VehicleClass | undefined) ?? at?.vehicleClass ?? h.r.me?.vehicleClass ?? VEHICLE_CLASSES[0]), [cond, setCond] = useState<Conditions>((was?.conditions as Conditions | undefined) ?? 'Dry'), [from, setFrom] = useState(was?.from ?? today), [until, setUntil] = useState(was?.to ?? today), [title, name] = useState(was?.title ?? ''), asked = useRef(requestKey()).current
  const on = track || tracks.data?.[0]?.id || ''
  const f = useSend(async () => {
    const m = { track: on, vehicleClass: cls, conditions: cond, from, to: until < from ? from : until }, key = await planDay(h.club.id, m, title, asked.of([m, title]))
    // The new one is there before the old one goes: broken off between the two there are both, and not neither.
    if (was?.id && (key !== was.key || title !== (was.title ?? ''))) await dropDay(was.id)
    asked.forget()
    close()
    location.hash = to.clubDay(h.club.id, key)
  })
  return (
    <form class="cb-form bd" onSubmit={f.send}>
      <label>Name<input value={title} maxLength={TITLE_MAX} placeholder="Winter test" autocomplete="off" onInput={(e) => name(e.currentTarget.value)} /></label>
      <div class="cb-dates"><label>From<input type="date" required value={from} onInput={(e) => { const v = e.currentTarget.value; setFrom(v); if (until < v || until === from) setUntil(v) /* one day stays one day: moved to a sooner one it went on to the day it had been */ }} /></label><label>To<input type="date" required min={from} value={until} onInput={(e) => setUntil(e.currentTarget.value)} /></label></div>
      <Pick label="Track" value={on} onChange={setTrack} options={(tracks.data ?? []).map((t) => [t.id, t.name] as const)} />
      <Pick label="Class" value={cls} onChange={setCls} options={VEHICLE_CLASSES.map((c) => [c, c] as const)} />
      <Pick label="Track surface" value={cond} onChange={setCond} options={CONDITIONS.map((c) => [c, c] as const)} />
      <Seen what="day" />
      <Wrong line={f.error} />
      <button type="submit" class="k-btn primary big wide" disabled={f.busy || !on || !isDay(from) || !isDay(until)}>{was ? 'Save the change' : 'Make the day'}</button>
    </form>
  )
}

const Corners = (props: { all: readonly number[]; on: number | null; pick: (n: number) => void }) => <div class="gr-pick" role="group" aria-label="Corner"><span>Corner</span><div class="gr-chips">{props.all.map((n) => <Chip key={n} on={n === props.on} onClick={(e) => { e.preventDefault(); props.pick(n) }}>C{n}</Chip>)}</div></div>

export function CornerForm({ h, now, close }: { h: Here; now: Week | null; close: () => void }) {
  const all = groundsOf(h), key = (w: (typeof all)[number]) => `${w.track} ${w.vehicleClass}`, first = all.find((w) => w.track === now?.track && w.vehicleClass === now.vehicleClass) ?? all[0]
  const [where, go] = useState(first ? key(first) : ''), w = all.find((x) => key(x) === where), list = useAsync(async (): Promise<number[]> => (w ? cornersAt(h, w) : []), [where]), [n, pick] = useState<number | null>(now?.corner ?? null)
  const f = useSend(async () => { if (w && n) await chooseCorner(h.club.id, { track: w.track, vehicleClass: w.vehicleClass, corner: n }); close(); if (w && n) toast(`C${n} at ${w.trackName} this week`) })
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
      <Seen what="note" />
      <Wrong line={f.error} />
      <button type="submit" class="k-btn primary big wide" disabled={f.busy || !text.trim()}>Pin at C{n}</button>
    </form>
  )
}

function Friends(props: { club: string }) {
  const d = useLive(() => hereOf(props.club), [props.club], CLUBS), [busy, wait] = useState<string | null>(null), [told, tell] = useState(''), h = d.data, all = useMemo(() => (h ? friendsOf(h.r) : []), [h])
  if (!h) return <span class="k-skel" style={{ height: '120px' }} />
  if (!all.length) return <Empty icon="users" title="No friend's lap here yet" line="They send a lap as a file; you open it." action={{ label: "Friends' laps", href: to.friends() }} />
  const flip = async (u: User, on: boolean) => { wait(u.id); try { await addFriend(props.club, u.id, on); tell(on ? `${u.name} is in the club` : `${u.name} is out of the club`) } catch (e) { toast(failed(e), { bad: true }) } wait(null) }
  return <><p class="soc-sr" role="status">{told}</p><ul class="cb-friends">{all.map((u) => { const on = h.friends.some((x) => x.id === u.id), n = h.r.posts.filter((p) => p.source && p.author.id === u.id).length; return <li key={u.id}><Avatar user={u} size={44} /><span><b>{u.name}</b><br /><span class="k-meta">{n} {n === 1 ? 'lap' : 'laps'} from files</span></span><button type="button" class={`k-btn small ${on ? '' : 'tonal'}`} aria-label={on ? `Added: take ${u.name} out` : `Add ${u.name}`} disabled={busy === u.id} onClick={() => void flip(u, !on)}>{on ? 'Added' : 'Add'}</button></li> })}</ul></>
}
export const openFriends = (from: HTMLElement, club: string): Promise<void> => asMe(from, () => openSheet({ title: 'Friends in this club' }, () => <Friends club={club} />))

function Cover(props: { club: string; now: string | null; close: () => void }) {
  const tracks = useAsync(() => trackNames(), []), set = (t: string) => void setCover(props.club, t).then(() => { props.close(); toast('Cover changed') }, (e) => toast(failed(e), { bad: true }))
  return <div class="bd"><Pick label="The track on it" value={props.now ?? ''} onChange={set} options={(tracks.data ?? []).map((t) => [t.id, t.name] as const)} /></div>
}
export const openCover = (club: string, now: string | null): Promise<void> => openSheet({ title: 'Cover' }, (close) => <Cover club={club} now={now} close={close} />)
