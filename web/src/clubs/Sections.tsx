// What a club's page has beside its people and laps (WEB-256; community.md §4.12): the days driven together, the week's corner, and coaching notes
// at corners of a track. All of it counted from the laps there are.
import { hundredths } from '../app/format'
import { useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks'
import { asMe } from '../community/asMe'
import { useLive } from '../community/use'
import { compareHref } from '../compare/href'
import { useArt } from '../boards/lines'
import { placed } from '../boards/Kings'
import { onward } from '../boards/onward'
import '../boards/kings.css'
import { ago } from '../kit/time'
import { Avatar } from '../kit/Avatar'
import { Chip, Empty, Skeleton } from '../kit/controls'
import { Icon } from '../kit/Icon'
import { openSheet } from '../kit/Sheet'
import { toast } from '../kit/toast'
import { TrackArt } from '../kit/TrackArt'
import { span } from '../social/ChallengeList'
import { to } from '../social/routes'
import { shareALap } from '../social/shareALap'
import { Failed, failed, plural } from '../social/ui'
import { benchOf, CLUBS, daysOf, dropNote, groundsOf, hereOf, weeksOf, type Bench, type Day, type Here, type Note, type Row, type Week } from './data'
import { CornerForm, DayForm, NoteForm } from './Forms'
import { Turn } from './Turn'
import { called, daysText, EVER, listed, secs } from './words'
import { keyOf } from './rules'
import './clubs.css'

const oops = (e: unknown): void => { toast(failed(e), { bad: true }) }

// ---- the days ---------------------------------------------------------------------------------------------

function DayCard(props: { club: string; day: Day }) {
  const { day: d } = props, art = useArt([d.track])?.get(d.track), name = d.title ?? d.trackName, when = daysText(d.from, d.to)
  return (
    <li class="cb-day">
      <span class="bd-art shade" data-theme="dark">
        {art ? <TrackArt line={art} foot={0.36} /> : null}
        <span class="bd-on top"><span>{d.laps.slice(0, 5).map((l) => <Avatar key={l.who} user={l.post.author} size={34} />)}</span>{d.from === d.to ? null : <span class="bd-pill">{plural(Math.round((Date.parse(d.to) - Date.parse(d.from)) / 864e5) + 1, 'day')}</span>}</span>
        <span class="bd-on end"><b>{name}</b><span>{[when, d.title ? d.trackName : null, d.vehicleClass, d.conditions === 'Dry' ? null : d.conditions, d.laps.length ? plural(d.laps.length, 'driver') : 'No lap yet'].filter(Boolean).join(' · ')}</span></span>
      </span>
      <a class="bd-go" href={to.clubDay(props.club, d.key)} aria-label={`Track day: ${name}, ${when}`} />
    </li>
  )
}
export function Days({ h, days, title = 'Track days' }: { h: Here; days: Day[]; title?: string }) {
  const [all, more] = useState(false), ever = groundsOf(h).find((w) => w.drivers > 1)
  const plan = (e: MouseEvent) => { const from = e.currentTarget as HTMLElement; void asMe(from, () => openSheet({ title: 'New track day', typed: true }, (close) => <DayForm h={h} close={close} />)) }
  return (
    <section aria-labelledby="cl-days">
      <div class="bd-top"><h2 id="cl-days">{title}</h2>{h.club.member ? <button type="button" class="k-btn small" onClick={plan}><Icon name="plus" size={18} />New day</button> : null}</div>
      {days.length ? <ul class="cb-days">{days.slice(0, all ? undefined : 3).map((d) => <DayCard key={d.id ?? d.key} club={h.club.id} day={d} />)}</ul>
        : ever ? <p class="cb-last"><Icon name="map-trifold" size={24} /><span><b>{ever.trackName}</b><span class="k-meta">{ever.vehicleClass} · {plural(ever.drivers, 'driver')}</span></span><a class="k-btn small" href={to.clubDay(h.club.id, keyOf({ track: ever.track, vehicleClass: ever.vehicleClass, conditions: 'Dry', ...EVER }))}>Lay the laps over each other</a></p>
          : <Empty icon="map-trifold" title="Two of you at one track make a day" action={h.club.member ? { label: 'Post a lap', onClick: shareALap } : undefined} />}
      {days.length > 3 && !all ? <button type="button" class="k-btn small bd-more" onClick={(e) => onward(e, () => more(true))}>Show all {days.length}</button> : null}
    </section>
  )
}

// ---- the week's corner ------------------------------------------------------------------------------------

function won(w: Week, me: string): string {
  const [first] = w.best, next = w.rows[w.best.length]
  if (!first) return 'Nobody had a lap'
  return w.best.length > 1 ? `${listed(w.best.map((r) => called(r.post.author, me)))}: too close for GPS to tell` : `${called(first.post.author, me)}${next ? `, by ${secs(next.gapMs)}` : ''}`
}
/** The reader's lap beside the quickest, or the first two beside each other, in that corner. */
function pairOf(w: Week, me: string): string | null {
  const own = w.rows.find((r) => r.who === me), first = w.rows[0], other = own && own !== first ? own : w.rows[1]
  return first && other ? `${compareHref(other.id, first.id)}?p=c${w.corner}` : null
}
function OneRow({ r, w, me }: { r: Row; w: Week; me: string }) {
  return (
    <li class={r.who === me ? 'me' : undefined}>
      <span class="bd-pos">{r.rank}</span><a class="cb-face" href={to.user(r.post.author.handle)} aria-label={`${r.post.author.name}'s page`}><Avatar user={r.post.author} size={36} ring={w.best.length === 1 && r === w.best[0] ? 'record' : undefined} /></a>
      <span class="bd-who"><b>{called(r.post.author, me)}</b><span class={`k-meta ${r.fresh ? 'cb-new' : ''}`}>{r.fresh ? (r.gainMs && r.gainMs >= r.level ? `This week, ${secs(r.gainMs)} quicker` : 'This week') : ago(r.at)}</span></span>
      <span class="bd-fig"><span class="kg-t">{hundredths(r.ms)} <small>s</small></span><span class="k-meta tnum">{r === w.rows[0] ? (w.best.length > 1 ? '' : 'Quickest') : `+${hundredths(r.gapMs)}`}</span></span>
    </li>
  )
}
function Corner({ h, weeks }: { h: Here; weeks: { now: Week | null; last: Week | null } }) {
  const { now: w, last } = weeks, me = h.r.id, own = w?.rows.some((r) => r.who === me), href = w && pairOf(w, me)
  const choose = () => void openSheet({ title: "This week's corner" }, (close) => <CornerForm h={h} now={w} close={close} />)
  return (
    <section aria-labelledby="cl-week">
      <div class="bd-top"><h2 id="cl-week">Corner of the week</h2><span class="bd-acts">{w ? <span class="k-meta">{span(w.endsAt - Date.now())} left</span> : null}{h.club.mine && w ? <button type="button" class="k-btn small" onClick={choose}>Choose the corner</button> : null}</span></div>
      {w ? (
        <div class="cb-week">
          <div class="cb-turn" data-theme="dark"><Turn line={w.line.trace} from={w.from} to={w.to} label={`Corner ${w.corner} of ${w.trackName}`} /><span class="n">Corner {w.corner}</span><span class="cb-where"><b>{w.trackName}</b><span>{w.vehicleClass}</span></span></div>
          <div class="cd-left">
            {w.best.length > 6 ? <p class="k-meta">Nobody has it yet: the first {w.best.length} are too close for GPS to tell.</p> : <ol class="cb-rows">{w.rows.slice(0, 6).map((r) => <OneRow key={r.id} r={r} w={w} me={me} />)}</ol>}
            {w.best.length > 1 && w.best.length < 7 ? <p class="k-meta">The first {w.best.length} are too close for GPS to tell which was quicker.</p> : null}
            <div class="bd-acts">{href ? <a class="k-btn" href={href}><Icon name="play" size={18} fill />{own ? 'Watch yours beside the quickest' : 'Watch the first two'}</a> : null}</div>
          </div>
        </div>
      ) : <Empty icon="steering-wheel" title="No corner this week" line={h.club.mine ? undefined : 'It takes two drivers at one track.'} action={h.club.mine && groundsOf(h).length ? { label: 'Choose the corner', onClick: choose } : undefined} />}
      {last ? <p class="cb-last"><Icon name="trophy" size={24} /><span><b>{won(last, me)}</b><span class="k-meta">Last week, C{last.corner} at {last.trackName}</span></span>{pairOf(last, me) ? <a class="k-btn small" href={pairOf(last, me)!}>Watch</a> : null}</p> : null}
    </section>
  )
}

// ---- notes at corners -------------------------------------------------------------------------------------

function BenchMap(props: { b: Bench; at: number | null; pick: (n: number) => void }) {
  const { b } = props, box = useRef<HTMLDivElement>(null), [size, set] = useState({ w: 0, h: 0 })
  useLayoutEffect(() => { const ro = new ResizeObserver(([e]) => set({ w: e!.contentRect.width, h: e!.contentRect.height })); ro.observe(box.current!); return () => ro.disconnect() }, [])
  const pins = useMemo(() => (size.w ? placed(b.line.trace, b.corners, size.w, size.h) : []), [size, b.line, b.corners])
  return (
    <div class="kg-map" ref={box} data-theme="dark" role="group" aria-label={`${b.where.trackName}, corner by corner`}>
      <TrackArt line={b.line.trace} />
      <svg class="kg-ties" aria-hidden="true">{pins.map((p, i) => <g key={i}><line x1={p.ax} y1={p.ay} x2={p.x} y2={p.y} /><circle cx={p.ax} cy={p.ay} r="3" /></g>)}</svg>
      {pins.map((p, i) => {
        const { n } = b.corners[i]!, all = b.notes.filter((x) => x.corner === n), first = all[0]
        return (
          <button key={n} type="button" class="kg-pin" aria-pressed={props.at === n} aria-label={`C${n}: ${all.length ? plural(all.length, 'note') : 'no note'}`} style={{ transform: `translate(${p.x}px, ${p.y}px)` }} onClick={() => props.pick(n)}>
            {first ? <><Avatar user={first.author} size={34} ring="new" /><span class="kg-n">C{n}{all.length > 1 ? ` · ${all.length}` : ''}</span></> : <span class="cb-dot">C{n}</span>}
          </button>
        )
      })}
    </div>
  )
}
function OneNote(props: { n: Note; b: Bench; me: string; on: boolean; tap: () => void }) {
  const { n, b, me } = props, q = b.quick.get(n.corner), who = q && (q.mine && q.mine.post.id !== q.by.id ? q.mine.post : q.others)
  const fact = !q || !q.others ? '' : q.mine && q.mine.post.id !== q.by.id ? (q.mine.level ? 'You are level with the quickest here' : `You are ${secs(q.mine.ms)} behind ${q.by.author.name} here`) : q.level ? 'Level at the front here' : `${called(q.by.author, me)} quickest here, by ${secs(q.ms)}`
  return (
    <li class={props.on ? 'cb-note on' : 'cb-note'}>
      <button type="button" class="cb-c" aria-label={`Show C${n.corner} on the map`} onClick={props.tap}>C{n.corner}</button>
      <p>{n.text}</p>
      {n.mine ? <button type="button" class="k-icon-btn" aria-label="Take the note away" title="Take the note away" onClick={() => void dropNote(n.id).then(() => toast('Note taken away'), oops)}><Icon name="trash" size={18} /></button> : <span />}
      <div class="cb-act"><span class="k-meta"><b>{called(n.author, me)}</b><span>{ago(n.at)}</span>{fact ? <span>· {fact}</span> : null}</span>{q && who ? <a class="k-btn small" href={`${compareHref(who.id, q.by.id)}?p=c${n.corner}`}><Icon name="play" size={16} fill />Watch both</a> : null}</div>
    </li>
  )
}
function Notes({ h }: { h: Here }) {
  const all = groundsOf(h), [key, turn] = useState<string | null>(null), id = (w: (typeof all)[number]) => `${w.track} ${w.vehicleClass}`, home = all.find((w) => w.track === h.club.homeTrack?.id && w.drivers > 1), w = all.find((x) => id(x) === key) ?? home ?? all[0]
  const got = useLive(async () => (w ? benchOf(h, w) : null), [h, w && id(w)]), b = got.data, [at, pick] = useState<number | null>(null), me = h.r.id
  useSeen(!!b)
  if (!w) return null
  const write = (from: HTMLElement | null, corner: number) => void asMe(from, () => openSheet({ title: 'Pin a note', typed: true }, (close) => <NoteForm h={h} b={b!} corner={corner} close={close} />))
  const twice = all.filter((x) => x.track === w.track).length > 1 || new Set(all.map((x) => x.track)).size < all.length, shown = b ? [...b.notes].sort((x, y) => Number(y.corner === at) - Number(x.corner === at)) : []
  return (
    <section aria-labelledby="cl-notes">
      <div class="bd-top"><h2 id="cl-notes">Coaching notes</h2>{h.club.member && b ? <button type="button" class="k-btn small" onClick={(e) => write(e.currentTarget, at ?? b.corners[0]!.n)}><Icon name="push-pin" size={18} />Pin a note</button> : null}</div>
      {all.length > 1 ? <div class="k-chips" role="group" aria-label="Track">{all.map((x) => <Chip key={id(x)} on={x === w} onClick={() => { turn(id(x)); pick(null) }}>{x.trackName}{twice ? `, ${x.vehicleClass}` : ''}</Chip>)}</div> : null}
      {got.error ? <Failed line={got.error} retry={got.retry} /> : !b ? <Skeleton ratio="16 / 9" radius={18} /> : (
        <div class="cb-bench">
          <BenchMap b={b} at={at} pick={(n) => { pick(at === n ? null : n); if (h.club.member && at !== n && !b.notes.some((x) => x.corner === n)) write(null, n) }} />
          {shown.length ? <ol class="cb-notes">{shown.map((n) => <OneNote key={n.id} n={n} b={b} me={me} on={n.corner === at} tap={() => pick(at === n.corner ? null : n.corner)} />)}</ol>
            : <p class="k-meta">No note here yet.{h.club.member ? ' Press a corner to pin one.' : ''}</p>}
        </div>
      )}
    </section>
  )
}

/** What is asked for once and shown in several parts of the page. `turn`: changes when somebody joined or left. */
export const useClub = (id: string, turn: string) => useLive(async () => { const h = await hereOf(id); return { h, days: await daysOf(h) } }, [id, turn], CLUBS)
/** Who goes by keys through a page that still comes in: what came above pushed it down, and what had the focus was under the window's edge (SRV-103). */
const useSeen = (came: boolean) => useLayoutEffect(() => { const e = document.activeElement; if (came && e?.matches('main :focus-visible')) e.scrollIntoView({ block: 'nearest' }) }, [came])
/** The week's corner, and the notes at corners. */
export function Corners({ h }: { h: Here }) {
  const weeks = useLive(async () => weeksOf(h), [h]), had = useRef<{ of: string; weeks: NonNullable<typeof weeks.data> } | null>(null)
  // What was there stays while the next is worked out: a grey box in its place took the button from under the keys, and the focus went on to the next section (SRV-105).
  if (weeks.data) had.current = { of: h.club.id, weeks: weeks.data }
  const week = weeks.data ?? (had.current?.of === h.club.id ? had.current.weeks : null)
  useSeen(!!week)
  return <>{weeks.error ? <Failed line={weeks.error} retry={weeks.retry} /> : week ? <Corner h={h} weeks={week} /> : <Skeleton h={300} radius={18} />}<Notes h={h} /></>
}
