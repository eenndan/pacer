// Which lap to put on the table (WEB-212): mine, those I follow, the record and the next quicker, the leaderboard, the open recording, my
// library, or a pasted link. Only laps of this track; the sheet stays open until there are four.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { gap, lapTime } from '../app/format'
import { Avatar } from '../kit/Avatar'
import { Icon } from '../kit/Icon'
import { Chip, Skeleton } from '../kit/controls'
import { LapTime } from '../kit/marks'
import { TrackArt } from '../kit/TrackArt'
import { SheetRow, openSheet } from '../kit/Sheet'
import { toast } from '../kit/toast'
import { boardNear } from '../boards/places'
import { api } from '../social/api'
import type { LapPost, VehicleClass } from '../social/contracts'
import { matches } from '../social/maths'
import { Rest, usePages } from '../social/pages'
import { mostAlike } from '../social/setupSays'
import { useAsync } from '../social/ui'
import { wherePage } from '../boards/pages'
import type { WhereRow } from '../boards/rows'
import { bestOfEach, friendLaps } from '../friends/letters'
import { nameOf, whenIn } from './names'
import { type Slot, type Studio, useStudio } from './store'
import { fits, fromPost, idIn, librarySlots, openSlots, slotOf } from './storeLaps'
import { MAX_LAPS } from './types'
import { keptFor, lapId } from './plainKept'
import { lapSeen } from './lastSeen'
import './Picker.css'

interface Group { name: string; laps: Slot[] }
/** The open recording is in the library too: its best lap once (SRV-73). */
const others = (library: Slot[], open: readonly Slot[]): Slot[] => library.filter((x) => !open.some((o) => Math.abs(o.post.lapTimeS - x.post.lapTimeS) < 0.0005))
async function groupsAt(trackId: string, focus: LapPost | null): Promise<{ part: boolean; alike: { post: LapPost; why: string[] }[]; groups: Group[]; classes: VehicleClass[]; board: LapPost[] }> {
  const [friends, mine, { rows: board, total }, page, follow] = await Promise.all([friendLaps(trackId).catch(() => []), api.myLaps(trackId).catch(() => []), boardNear(trackId, {}, { first: 40, timeS: focus?.lapTimeS }), api.track(trackId), api.feed(null, { scope: 'following', trackId }).catch(() => ({ items: [] as LapPost[] }))])
  const cls = focus?.vehicleClass, same = cls ? (await boardNear(trackId, { vehicleClass: cls }, { first: 40, timeS: focus.lapTimeS })).rows : board, record = same[0]?.post, next = focus ? same.filter((e) => e.post.lapTimeS < focus.lapTimeS).at(-1)?.post : undefined
  const best = new Map<string, LapPost>()
  for (const p of follow.items) { const b = best.get(p.author.id); if (!b || p.lapTimeS < b.lapTimeS) best.set(p.author.id, p) }
  const top = [record, next].flatMap((p) => (p && !p.mine ? p : [])).filter((p, i, all) => all.findIndex((q) => q.id === p.id) === i)
  // Laps driven with much the same come first, and say why (WEB-283); every one of them is in its own list below as well.
  const alike = focus ? mostAlike(focus, same.map((e) => e.post).filter((p) => p.id !== focus.id && p.author.id !== focus.author.id)) : []
  return { alike, part: board.length < total, classes: page.classes, board: board.map((e) => e.post), groups: [
    { name: 'Mine', laps: mine.map(fromPost) }, { name: 'Friends', laps: friends.map(fromPost) }, { name: next && next.id !== record?.id ? 'Record and next quicker' : 'Record', laps: top.map(fromPost) }, { name: 'Following', laps: [...best.values()].filter((p) => !p.source).sort((a, b) => a.lapTimeS - b.lapTimeS).map(fromPost) }] }
}

/** The list grows over the row that was pressed: it stays under the finger, or the next press is one on another lap (SRV-95). Until somebody scrolls, or a moment has gone by. */
function stay(row: HTMLElement): void {
  const box = row.closest<HTMLElement>('.k-sheet-body'), { key } = row.dataset, list = row.closest('section')?.dataset.in, top = row.getBoundingClientRect().top, end = performance.now() + 1500, off = new AbortController()
  if (!box || !key) return
  for (const t of ['wheel', 'touchmove', 'pointerdown', 'keydown', 'focusin']) box.addEventListener(t, () => off.abort(), { signal: off.signal, passive: true })
  const look = (): void => {
    if (off.signal.aborted || performance.now() > end) return off.abort()
    // The same lap may stand in two lists: in the one where it was pressed.
    const it = row.isConnected ? row : [...box.querySelectorAll<HTMLElement>('.cp-row')].find((x) => x.dataset.key === key && x.closest('section')?.dataset.in === list), by = it ? it.getBoundingClientRect().top - top : 0
    if (by) box.scrollTop += by
    requestAnimationFrame(look)
  }
  requestAnimationFrame(look)
}

export function LapRow(props: { slot: Slot; beside: number | null; on: boolean; why?: string; /** Of one's own: which of them it is. */ when?: string; onPick: () => void }) {
  const { slot: { post, local, unclean }, beside, on } = props, name = nameOf(post)
  return (
    <button type="button" class="cp-row" data-key={props.slot.key} aria-pressed={on} onClick={(e) => { stay(e.currentTarget); props.onPick() }}>
      <Avatar user={post.author} size={40} />
      <span class="who"><b>{name}</b><small>{props.why ? props.why : local ? `${post.caption}${unclean ? ', not clean' : ''}` : `${post.vehicleClass}, ${post.conditions.toLowerCase()}${post.source ? ', from a file' : ''}`}{props.when ? ` · ${props.when}` : null}{post.trace.logger ? ', another logger' : ''}{post.media ? <Icon name="video-camera" size={14} label="Has a video" /> : null}</small></span>
      <span class="fig"><LapTime s={post.lapTimeS} />{beside === null ? null : <small class="tnum">{gap(post.lapTimeS - beside)}</small>}</span>
      <span class="add"><Icon name={on ? 'check' : 'plus'} size={20} /></span>
    </button>
  )
}

/** Every lap there is at one track. `taken`: which are on the table. */
export function LapsOf(props: { trackId: string; /** The lists stay as they are when `focus` comes: with one picked, others were put in over the next, and it slid from under the thumb (SRV-101). */ still?: boolean; focus: LapPost | null; ref_: Slot | null; taken: (key: string) => boolean; onPick: (x: Slot) => void }) {
  const { trackId, focus } = props, [q, ask] = useState(''), [cls, setCls] = useState<VehicleClass | null>(focus?.vehicleClass ?? null)
  const had = useRef<{ at: string; data: Awaited<ReturnType<typeof groupsAt>> } | null>(null), beside = props.still ? null : focus, asked = useAsync(() => groupsAt(trackId, beside), [trackId, beside?.id])
  // The rows stay while they are asked for anew, for another lap: they went, and the list with them to its top.
  if (asked.data) had.current = { at: trackId, data: asked.data }
  const got = asked.data || asked.error || had.current?.at !== trackId ? asked : { ...asked, data: had.current.data }, local = useAsync(async () => {
    const [open, library] = await Promise.all([openSlots().catch(() => ({ slots: [] as Slot[] })), librarySlots(true).catch(() => [] as Slot[])]), beside = props.ref_ ?? (await boardNear(trackId, {}, { first: 1 })).rows.map((e) => fromPost(e.post))[0], ok = (x: Slot) => !beside || fits(beside, x) === null
    return [{ name: 'Open recording', laps: open.slots.filter(ok).slice(0, 12) }, { name: 'My library', laps: others(library, open.slots).filter(ok) }]
  }, [trackId, props.ref_?.key], 'still')
  const board = useMemo(() => {
    const best = new Map<string, LapPost>()
    for (const p of got.data?.board ?? []) if (!cls || p.vehicleClass === cls) best.set(p.author.id, p)
    return [...best.values()].map(fromPost)
  }, [got.data, cls]), classBoard = useAsync(() => (cls ? boardNear(trackId, { vehicleClass: cls }, { first: 40, timeS: focus?.lapTimeS }).then((b) => ({ laps: b.rows.map((x) => fromPost(x.post)), part: b.rows.length < b.total })) : Promise.resolve(null)), [trackId, cls])
  const [busy, load] = useState(false), id = idIn(q), link = /[#/]/.test(q) && id
  // Of more than are here the server looks for a name (SRV-75).
  const [seek, look] = useState(''), part = cls ? classBoard.data?.part ?? !!classBoard.error : got.data?.part, named = useAsync(async () => (part && seek ? (await boardNear(trackId, cls ? { vehicleClass: cls } : {}, { first: 0, q: seek })).rows.map((e) => fromPost(e.post)) : null), [trackId, cls, part ? seek : ''], 'still')
  useEffect(() => { const t = setTimeout(() => look(link ? '' : q.trim()), 120); return () => clearTimeout(t) }, [q])
  const paste = async (): Promise<void> => {
    load(true)
    const x = id ? await slotOf(id) : null
    load(false)
    if (!x) toast('No lap here at that link.', { bad: true })
    else { props.onPick(x); ask('') }
  }
  const shown = (g: Group) => g.laps.filter((x) => !q || matches(x.post.author.name, q) || matches(nameOf(x.post), q) || matches(x.post.author.handle, q))
  // Of two laps of one's own recording the next one mostly comes from there too (SRV-73).
  const own = local.data ?? [], here = beside?.id.startsWith('open-')
  const groups = got.data ? [...(here ? own : []), ...got.data.groups.slice(0, 3), ...(here ? [] : own), got.data.groups[3]!, { name: 'Leaderboard', laps: named.data ?? classBoard.data?.laps ?? board }] : []
  const alike = (got.data?.alike ?? []).filter((x) => !q || matches(x.post.author.name, q) || matches(x.post.author.handle, q)).map((x) => ({ slot: fromPost(x.post), why: x.why.join(', ') }))
  const mine = got.data?.groups[0]!.laps ?? []
  const any = groups.some((g) => shown(g).length), asking = !!q && (cls && !classBoard.data && !classBoard.error || !!part && (seek !== q.trim() || (!named.data && !named.error)))
  return (
    <div class="cp">
      <label class="cp-search"><Icon name="magnifying-glass" size={20} /><input type="search" placeholder="Driver, or paste a link" aria-label="Find a driver, or paste a link to a lap" value={q} onInput={(e) => ask(e.currentTarget.value)} /></label>
      {link ? <button type="button" class="k-btn wide" disabled={busy} onClick={() => void paste()}><Icon name="link-simple" size={20} />Add the lap at this link</button> : got.error ? <p class="k-meta">{got.error}</p> : !got.data ? [0, 1, 2, 3, 4].map((i) => <Skeleton key={i} h={56} />) : <>{focus && alike.length ? <section data-in="alike"><h3>{focus.mine ? 'Most like your lap' : `Most like ${nameOf(focus!)}’s lap`}</h3>{alike.map(({ slot, why }) => <LapRow key={slot.key} slot={slot} when={slot.post.mine ? whenIn(mine, slot) : undefined} why={why[0]!.toUpperCase() + why.slice(1)} beside={focus!.lapTimeS} on={props.taken(slot.key)} onPick={() => props.onPick(slot)} />)}</section> : null}{groups.map((g) => {
        // The first forty of all classes; whoever is behind them is found by name. Of one class all that came, for those beside one's own lap are among them. Those of a leaderboard of fifty were cut off before they were looked through: "Nobody by that name" (SRV-101).
        const is = g.name === 'Leaderboard', every = shown(g), laps = is && !cls && !q ? every.slice(0, 40) : every
        return laps.length || is ? (
          <section key={g.name} data-in={g.name}>
            <h3>{g.name}</h3>
            {is && got.data!.classes.length > 1 ? <div class="k-chips"><Chip on={!cls} onClick={() => setCls(null)}>All</Chip>{got.data!.classes.map((c) => <Chip key={c} on={cls === c} onClick={() => setCls(c)}>{c}</Chip>)}</div> : null}
            {is && !q && !cls && !part && laps.length && laps.every((x) => x.post.mine) ? <p class="k-meta">Nobody else has a public lap here yet</p> : laps.map((x) => <LapRow key={x.key} slot={x} when={x.post.mine && !x.local ? whenIn(mine, x) : undefined} beside={focus?.lapTimeS ?? null} on={props.taken(x.key)} onPick={() => { props.onPick(x); ask('') }} />)}
            {is && !q && (every.length > laps.length || part) ? <p class="k-meta">Slower laps: type the driver’s name</p> : null}
          </section>
        ) : null
      })}</>}
      {got.data && !any && !link && !asking ? <p class="k-meta">{q && part && named.error ? 'The search didn’t get there. Try the name again.' : 'Nobody by that name has a lap here.'}</p> : null}
    </div>
  )
}

export const openVideo = (slot: Slot, files: readonly File[], inOrder = false): void => void import('./PlainSheet').then((m) => m.openPlain(slot, files, inOrder), (e) => { console.error(e); toast("This didn't load. Check the connection and try again.", { bad: true }) })
/** Its file or files are asked for: a helmet camera's parts. */
export function askFilm(slot: Slot, onFile?: () => void): void {
  const i = document.createElement('input')
  i.type = 'file'
  i.accept = 'video/*,.mp4,.mov,.m4v,.insv,.mkv,.webm'
  i.multiple = true
  i.onchange = () => { const files = [...i.files ?? []]; if (files.length) { onFile?.(); openVideo(slot, files) } }
  i.click()
}
/** A video that has no telemetry, beside this lap (WEB-286): its sheet is a chunk of its own, and comes with the file. */
function VideoRow(props: { slot: Slot; onFile: () => void }) {
  const { slot } = props, was = keptFor(lapId(slot.post))[0]
  return <SheetRow icon={<Icon name="video-camera" size={20} />} title="Your film, from any camera" line={was ? `${was.name} has your marks: choose it again` : `Without GPS too: lined up by hand with ${slot.post.mine ? 'your' : `${nameOf(slot.post)}’s`} ${lapTime(slot.post.lapTimeS)}`} onClick={() => askFilm(slot, props.onFile)} />
}

function InStudio(props: { st: Studio; at: number | undefined; close: () => void }) {
  const { st, at, close } = props, slots = useStudio(st, (s) => s.slots), first = slots[0]!, focus = slots[st.s.focus] ?? first, trackId = slots.find((x) => x.post.track.id)?.post.track.id
  const pick = (x: Slot): void => {
    const here = st.s.slots.findIndex((s) => s.key === x.key)
    if (here >= 0) { if (at === undefined && st.s.slots.length > 1) st.remove(here); return }
    const why = fits(at === 0 ? st.s.slots[1] ?? first : first, x)
    if (why) return void toast(why, { bad: true })
    if (at !== undefined) { st.setSlots(st.s.slots.map((s, i) => (i === at ? x : s)), at || undefined); return close() }
    if (st.s.slots.length >= MAX_LAPS) return void toast('Four at most: take one out first.', { bad: true })
    st.add(x)
    if (st.s.slots.length >= 2 && st.s.slots.length === MAX_LAPS) close()
  }
  const own = focus.post.mine ? focus : slots.find((x) => x.post.mine) ?? first
  // With no lap of one's own there it is what somebody came for, and stood under all the drivers (SRV-104.44).
  const film = at === undefined ? <VideoRow slot={own} onFile={() => { if (st.engine?.playing) st.toggle(); close() }} /> : null, none = !slots.some((x) => x.post.mine || x.local)
  return <>{none ? film : null}{at ? <SheetRow icon={<Icon name="push-pin" size={20} />} title="Make it the reference" onClick={() => { close(); st.refer(at) }} /> : null}{trackId ? <LapsOf trackId={trackId} focus={focus.post} ref_={first} taken={(k) => slots.some((s) => s.key === k)} onPick={pick} /> : <Locals first={first} taken={(k) => slots.some((s) => s.key === k)} onPick={pick} />}{none ? null : film}</>
}
/** Beside a lap of a recording that is on no track here. */
function Locals(props: { first: Slot; taken: (key: string) => boolean; onPick: (x: Slot) => void }) {
  const got = useAsync(async () => [...await openSlots().then(async ({ slots }) => [...slots, ...others(await librarySlots(true), slots)]), ...bestOfEach(await friendLaps()).map(fromPost)].filter((x) => fits(props.first, x) === null), [], 'still')
  return <div class="cp">{got.data?.length ? got.data.map((x) => <LapRow key={x.key} slot={x} beside={x.key === props.first.key ? null : props.first.post.lapTimeS} on={props.taken(x.key)} onPick={() => props.onPick(x)} />) : got.data ? <p class="k-meta">No other lap of this layout here.</p> : <Skeleton h={56} />}</div>
}
/** `at`: the place in the tray whose lap is replaced; else one is added. */
export const openPicker = (st: Studio, at?: number): void => void openSheet({ title: at === undefined ? 'Add laps' : 'Another lap instead', tall: 0.88 }, (close) => <InStudio st={st} at={at} close={close} />)

/** From nothing: first where, then whose. */
function Start(props: { close: () => void; onPair: (a: Slot, b: Slot) => void; /** One is enough. */ onOne?: (x: Slot) => void }) {
  const [q, find] = useState(''), tracks = usePages(`where ${q}`, async (at) => wherePage(q, [...new Set((await friendLaps().catch(() => [])).map((p) => p.track.id))].slice(0, 200), at), (x: WhereRow) => x.track.id), many = useRef(false)
  if (tracks.data?.next) many.current = true
  const recs = useAsync(async () => { const { slots } = await openSlots(); return [...slots.slice(0, 12), ...others(await librarySlots(true), slots)] }, [], 'still').data ?? []
  const [at, go] = useState<WhereRow | 'mine' | null>(null), [one, take] = useState<Slot | null>(null)
  const pick = (x: Slot): void => { if (props.onOne) { props.close(); props.onOne(x) } else if (!one) take(x); else if (one.key === x.key) take(null); else { const why = fits(one, x); if (why) toast(why, { bad: true }); else { props.close(); props.onPair(one, x) } } }
  // Whose lap one came from, before any track is asked for.
  const seen = useAsync(async () => { const id = props.onOne && lapSeen(); return id ? slotOf(id) : null }, []).data
  if (!at) return <>{seen ? <div class="cp"><h3>The lap you looked at last</h3><LapRow slot={seen} beside={null} on={false} onPick={() => pick(seen)} /><h3>Or another one</h3></div> : null}{many.current ? <label class="cp-search"><Icon name="magnifying-glass" size={20} /><input type="search" aria-label="Search tracks by name" placeholder="Search tracks" value={q} onInput={(e) => find(e.currentTarget.value)} /></label> : null}<div class="cp-tracks">{tracks.data && recs.length > (props.onOne ? 0 : 1) ? <button type="button" onClick={() => go('mine')}><span class="art"><TrackArt line={recs[0]!.post.trace} /></span><b>My recordings</b><small>{recs.length} laps</small></button> : null}{tracks.data ? tracks.data.items.map((t) => (
    <button key={t.track.id} type="button" onClick={() => go(t)}><span class="art"><TrackArt line={{ x: t.track.outline.map((p) => p[0]), y: t.track.outline.map((p) => p[1]) }} /></span><b>{t.track.name}</b><small>{t.friend ? "Friends' laps" : t.mine ? 'You drive here' : `${t.drivers} drivers`}</small></button>)) : [0, 1, 2, 3].map((i) => <Skeleton key={i} ratio="1" radius={18} />)}</div><Rest of={tracks} /></>
  return <>
    <div class="cp-pair"><button type="button" class="k-btn small" onClick={() => { go(null); take(null) }}><Icon name="caret-left" size={18} />{at === 'mine' ? 'My recordings' : at.track.name}</button><span class="k-meta">{one ? `${nameOf(one.post)}, and?` : props.onOne ? 'Pick a lap' : 'Pick the first lap'}</span></div>
    {at === 'mine' ? <div class="cp">{recs.map((x) => <LapRow key={x.key} slot={x} beside={one?.post.lapTimeS ?? null} on={one?.key === x.key} onPick={() => pick(x)} />)}</div>
      : <LapsOf still trackId={at.track.id} focus={one?.post ?? null} ref_={one} taken={(k) => one?.key === k} onPick={pick} />}
    {/* Last: it came in over the list as one picked, and moved it under the thumb (SRV-101). */}
    {one ? <VideoRow slot={one} onFile={props.close} /> : null}
  </>
}
export const openTwo = (onPair: (a: Slot, b: Slot) => void): void => void openSheet({ title: 'Pick two laps', tall: 0.88 }, (close) => <Start close={close} onPair={onPair} />)
export const openOne = (onOne: (x: Slot) => void): void => void openSheet({ title: 'Beside which lap?', tall: 0.88 }, (close) => <Start close={close} onPair={() => {}} onOne={onOne} />)
