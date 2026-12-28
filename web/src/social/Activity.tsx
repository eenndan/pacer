// Activity (WEB-105, WEB-219): what others did about the user, newest first, in Today, This week and Earlier. Opening it is reading it: what was new
// keeps its dot while the page is open, and the count on the bell goes.

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks'
import { lapTime } from '../app/format'
import { People, people, type Suggested } from '../community/cards/home'
import '../community/cards/home.css'
import { lapsOf, withTies } from '../community/reader'
import { Shot } from '../community/Shot'
import { news } from '../community/news'
import { onKept } from '../community/store'
import { threadAt } from '../community/api/places'
import type { CommentPage } from '../community/types'
import { compareHref } from '../compare/href'
import { Avatar } from '../kit/Avatar'
import { Chip, Empty, Skeleton } from '../kit/controls'
import { Icon } from '../kit/Icon'
import { isSlow } from '../kit/slow'
import { ago, when } from '../kit/time'
import { toast } from '../kit/toast'
import { byFile } from '../friends/names'
import { lost, LOOKS, hrefFor, rowsOf, type Row } from './activityRows'
import { isQuiet, partsOf, quiet, shelfOf, type Shelf } from './shelves'
import { AwayLine, HEARD, openQuiet } from './Quiet'
import './activity.css'
import { api } from './api'
import { breath } from './localApi'
import type { ActivityItem, LapPost } from './contracts'
import { follow } from './kept'
import { onGone, spared, standing } from './gone'
import { to } from './routes'
import { Failed, Heading, failed, lineOf, plural } from './ui'
import { showUnread, showWaits, waitingOf } from './unread'
import { secs } from './quicker'

const DAY = 864e5, /** Rows that fill a page; pages turned for them. */ FEW = 8, TURNS = 6
const SHELVES: [Shelf | 'all', string][] = [['all', 'All'], ['race', 'Racing'], ['talk', 'Talk'], ['laps', 'Likes'], ['who', 'Followers']]
const newest = (a: ActivityItem, b: ActivityItem) => b.at - a.at || (a.id < b.id ? 1 : -1)

export default function Activity() {
  const [items, set] = useState<ActivityItem[] | null>(null), [extra, setExtra] = useState<ActivityItem[]>([]), [next, setNext] = useState<string | null>(null)
  const [error, say] = useState<string | null>(null), [shelf, pick] = useState<Shelf | 'all'>('all'), [laps, setLaps] = useState<ReadonlyMap<string, LapPost>>(new Map()), [pressed, press] = useState<ReadonlyMap<string, boolean>>(new Map()), [r, meet] = useState<Awaited<ReturnType<typeof withTies>> | null>(null)
  const since = useRef<number | null>(null), [near, setNear] = useState<Suggested[]>([]), [off, put] = useState(quiet), [asks, wait] = useState<readonly ActivityItem[]>([])
  const read = (at: number) => api.seen(at).then(() => showUnread(0), () => {})   // not kept: the count stays, nothing else
  const more = (cursor: string | null) => standing(() => api.activity(cursor)).then((p) => {
    since.current ??= p.seenAt
    set((was) => { const all = new Map([...(was ?? []), ...p.items].map((i) => [i.id, i])); return [...all.values()].sort(newest) })
    setNext((was) => (cursor || was === null ? p.next : was))
    say(null)
    if (!cursor) { wait(p.waiting ?? []); showWaits(waitingOf(p.waiting ?? []).length); return read(p.items[0]?.at ?? 0) }
  }).catch((e) => say(lineOf(e)))
  // What the other parts of the community have to say comes a little later, and is read then.
  const rest = () => standing(news).then((all) => { setExtra(all); if (all[0]) return read(all[0].at) }).catch(() => {})
  useEffect(() => {
    void more(null).then(rest)
    people(8).then(setNear, () => {})
    withTies().then(meet, () => {})
    return onKept((names) => { if (names.includes(import.meta.env.VITE_ONLINE ? 'activity' : '~scenes')) { void more(null); void rest() } })
  }, [])
  useLayoutEffect(() => onGone((gone, here) => { set((was) => was && spared(was, gone, 'feed')!); if (!here) void more(null) }), [])

  const all = useMemo(() => {
    const last = next === null ? 0 : items?.[items.length - 1]?.at ?? 0
    return items && [...items, ...extra.filter((i) => i.at >= last)].sort(newest)
  }, [items, extra, next])
  // The laps' pictures, asked for together.
  const ids = useMemo(() => [...new Set((all ?? []).flatMap((i) => i.lap?.id ?? []))].join(' '), [all])
  useEffect(() => { if (ids) lapsOf(ids.split(' ')).then(setLaps, () => {}) }, [ids])

  // Each invented thing says so in its own row, and what a real person did stands before them all (WEB-308).
  const known = !!r   // until then nothing is said of whom one follows: a "Follow" stood there and went
  const follows = (id: string): boolean => pressed.get(id) ?? !!r?.follows(r.id, id)
  const made = (i: ActivityItem): boolean => !import.meta.env.VITE_ONLINE && (!!i.sample || (!byFile(i.who) && !!r?.sample(i.who.id))), real = (i: ActivityItem): boolean => byFile(i.who)
  const loud = useMemo(() => (all ?? []).filter((i) => !isQuiet(i.kind, off)), [all, off])
  const now = Date.now(), midnight = new Date(now).setHours(0, 0, 0, 0)
  // What waits for an answer stands first, however old, and in one place (SRV-99).
  const open = useMemo(() => waitingOf(asks).filter((i) => LOOKS[i.kind] && (shelf === 'all' || shelfOf(i.kind) === shelf)), [asks, off, shelf]), openIds = useMemo(() => new Set(open.map((i) => i.id)), [open])
  const groups = useMemo(() => {
    // That it was accepted is no news once it is over: "accepted your duel" over "lost the duel to you" was taken for two duels (SRV-97.6).
    const opens = (i: ActivityItem): string => (i.open?.kind === 'duel' ? i.open.id : ''), over = new Set(loud.filter((i) => i.kind === 'duel-ended').map(opens))
    const shown = loud.filter((i) => LOOKS[i.kind] && !openIds.has(i.id) && (shelf === 'all' || shelfOf(i.kind) === shelf) && !(i.kind === 'duel' && i.text === 'accepted' && over.has(opens(i)))), friends = shown.filter(real), rest = shown.filter((i) => !real(i))
    const today = rest.filter((i) => i.at >= midnight), week = rest.filter((i) => i.at < midnight && i.at >= midnight - 6 * DAY), old = rest.filter((i) => i.at < midnight - 6 * DAY)
    return ([['From friends', friends], ['Today', today], ['This week', week], ['Earlier', old]] as const).flatMap(([name, l]) => (l.length ? [[name, rowsOf(l)] as const] : []))
  }, [loud, shelf, midnight, openIds])
  // What was asked for may stand further back than what is here: a shelf said "Nothing here yet" of what was one press of "Show more" away (SRV-101). A few pages, and then the reader may ask.
  const shut = off.size > 0 && partsOf(shelf).every((p) => off.has(p) || (p === 'club' && !import.meta.env.VITE_ONLINE)), turned = useRef(''), turns = useRef(0), few = groups.reduce((n, [, rows]) => n + rows.length, 0) < FEW
  useEffect(() => {
    const what = `${shelf} ${[...off].join()}`
    if (turned.current !== what) { turned.current = what; turns.current = 0 }
    if (few && next && !error && !shut && (shelf !== 'all' || off.size) && turns.current < TURNS) { turns.current++; void more(next) }
  }, [few, next, shelf, off, error, shut])
  useEffect(() => { const read = () => put(quiet()); addEventListener(HEARD, read); return () => removeEventListener(HEARD, read) }, [])
  // On a slow phone those in sight first, the others in the next task: twenty at once, a drawn helmet each, stood still for 0.15 s (SRV-99).
  const [every, drawAll] = useState(() => !isSlow() || !matchMedia('(max-width: 767px)').matches), some = !!all?.length
  useEffect(() => { if (!some) return; const t = requestAnimationFrame(() => void breath().then(() => drawAll(true))); return () => cancelAnimationFrame(t) }, [some])
  let left = every ? Infinity : FEW
  const cut = (rows: readonly Row[]): readonly Row[] => { const is = rows.slice(0, left); left -= is.length; return is }
  const row = (r: Row) => <One key={r.key} row={r} now={now} made={r.items.some(made)} fresh={r.at > (since.current ?? Infinity)} lap={laps.get(r.items[0]!.lap?.id ?? '')} known={known} followed={follows(r.items[0]!.who.id)} onFollow={(id, on) => press((was) => new Map(was).set(id, on))} />
  return (
    <div class="ac">
      <header class="k-top"><Heading title="Activity" class="k-title" /><button type="button" class="k-icon-btn" aria-haspopup="dialog" aria-label="What shows in Activity" title="What shows in Activity" onClick={() => void openQuiet()}><Icon name="sliders-horizontal" size={22} /></button></header>
      {error ? <Failed line={error} retry={() => void more(null)} /> : null}
      <AwayLine />
      {open.length ? <section class="ac-asks" aria-labelledby="ac-asks"><h2 class="k-head" id="ac-asks">Waiting for your answer</h2><ol>{rowsOf(open).map((r) => row(r))}</ol></section> : null}
      {all?.length ? <>
        <Week items={loud} now={now} laps={laps} made={made} />
        <div class="k-chips ac-shelves" role="group" aria-label="Show">{SHELVES.map(([v, label]) => <Chip key={v} on={shelf === v} onClick={() => pick(v)}>{label}</Chip>)}</div>
        {groups.map(([name, all_]) => [name, cut(all_)] as const).map(([name, rows]) => rows.length ? (
          <section key={name} aria-labelledby={`ac-${name.replace(/ /g, '-')}`}>
            <h2 class="k-head" id={`ac-${name.replace(/ /g, '-')}`}>{name}</h2>
            <ol>{rows.map((r) => row(r))}</ol>
          </section>
        ) : null)}
        {groups.some(([, rows]) => rows.some((r) => ['beaten', 'rival', 'passed'].includes(r.kind))) ? <p class="k-meta ac-sure">Where a gap is too small for GPS, it says so; the others are larger than it errs.</p> : null}
        {groups.length || open.length ? null : <p class="ac-none k-meta">{shut ? 'You have switched this off' : error ? 'Nothing here so far' : next && turns.current < TURNS && (shelf !== 'all' || off.size) ? 'Looking further back' : next ? 'Nothing in what is here so far' : 'Nothing here yet'}</p>}
        {every && near.length && !next ? <section class="ac-near" aria-labelledby="ac-near"><h2 class="k-head" id="ac-near">Drivers to follow <span class="k-chip tag">Sample</span></h2><People people={near} /></section> : null}
        {every && next ? <button type="button" class="k-btn ac-more" onClick={() => void more(next)}>Show more</button> : null}
      </> : all ? <Empty icon="bell" title="Nothing yet" line="Post a lap, and what others make of it shows here." action={{ label: 'Find drivers', href: '#/explore' }} />
        : error ? null : <div aria-busy="true" aria-label="Loading">{[0, 1, 2, 3, 4].map((i) => <div key={i} class="ac-wait"><Skeleton w={44} h={44} radius={22} /><div><Skeleton w="70%" h={14} /><Skeleton w="35%" h={12} /></div></div>)}</div>}
    </div>
  )
}

function One(props: { row: Row; now: number; made: boolean; fresh: boolean; lap?: LapPost; known: boolean; followed: boolean; onFollow: (id: string, on: boolean) => void }) {
  const { row, lap } = props, look = LOOKS[row.kind]!, i = row.items[0]!, who = [...new Map(row.items.map((x) => [x.who.id, x.who])).values()], act = look.act?.(i) ?? null, two = who.length > 1, [pressed, press_] = useState(false)
  const press = () => {
    const on = !props.followed
    press_(true)
    props.onFollow(i.who.id, on)
    follow(i.who.handle, on, () => props.onFollow(i.who.id, false)).catch((e) => { props.onFollow(i.who.id, !on); toast(failed(e), { bad: true }) })
  }
  return (
    <li>
      <a class={two ? 'ac-face two' : 'ac-face'} href={to.user(i.who.handle)} aria-label={i.who.name}>
        <Avatar user={i.who} size={two ? 34 : 44} />{two ? <Avatar user={who[1]!} size={34} /> : null}
        <span class={`ac-badge ${look.tone}`} aria-hidden="true"><Icon name={look.icon} size={11} fill /></span>
      </a>
      <a class="ac-what" href={hrefFor(row)}>
        <span class={look.long && 'ac-long'}><b>{look.own || (row.kind === 'day' && i.text === 'over') ? 'You' : i.who.name}</b>{who.length === 2 ? <> and <b>{who[1]!.name}</b></> : two ? <> and <b>{who.length - 1} others</b></> : null}{' '}{look.text(row)}</span>
        <time dateTime={new Date(row.at).toISOString()} title={when(row.at)}>{ago(row.at, props.now)}{props.made ? ' · Sample' : ''}</time>
      </a>
      {/* Whom one follows already is nothing to be done about (SRV-101): "Following" stood beside each. */}
      {row.kind === 'follow' ? (!props.known || props.followed) && !pressed ? null : <button type="button" class={`k-btn small ${props.followed ? '' : 'ac-strong'}`} aria-pressed={props.followed} aria-label={`Follow ${i.who.name}`} onClick={press}>{props.followed ? 'Following' : 'Follow'}</button>
        : act ? <a class={`k-btn small ${act.strong ? 'ac-strong' : ''}`} href={act.href}>{act.label}</a>
          : lap ? <a class="ac-lap" href={to.lap(lap.id)} aria-label={`${lap.mine ? 'Your' : `${lap.author.name}'s`} ${lapTime(lap.lapTimeS)} at ${lap.track.name}`}><Shot post={lap} ratio="3:4" /></a> : null}
      {props.fresh ? <i class="ac-dot" role="img" aria-label="New" /> : null}
    </li>
  )
}

/** The week in figures, who is to be caught, and what waits for an answer. Nothing happened: no card. */
function Week(props: { items: readonly ActivityItem[]; now: number; laps: ReadonlyMap<string, LapPost>; made: (i: ActivityItem) => boolean }) {
  const week = props.items.filter((i) => i.at > props.now - 7 * DAY), count = (...k: ActivityItem['kind'][]) => week.filter((i) => k.includes(i.kind)).length
  const said = week.filter((i) => i.kind === 'comment' && i.lap), key = [...new Set(said.map((i) => i.lap!.id))].slice(0, 6).join(' ')
  const [open, set] = useState<ActivityItem[]>([])
  useEffect(() => {
    let on = true
    Promise.all([api.me(), ...(key ? key.split(' ') : []).map((id) => threadAt(id, 'new', null))]).then(([me, ...threads]) => {
      const all = (threads as CommentPage[]).flatMap((t) => t.items), part = new Set((threads as CommentPage[]).flatMap((t) => (t.next ? t.items[0]?.postId ?? [] : [])))
      if (on) set(said.filter((i) => { const id = i.id.slice('comment:'.length), top = all.find((c) => c.id === id)?.replyTo ?? id; return i.text?.includes('?') && (!part.has(i.lap!.id) || all.some((c) => c.id === id)) && !all.some((c) => c.replyTo === top && c.author.id === (me as { id: string } | null)?.id && c.createdAt > i.at) && !all.find((c) => c.id === top)?.answered }))
    }, () => {})
    return () => void (on = false)
  }, [key, said.length])
  const chase = week.find((i) => i.lap && i.by && ['beaten', 'rival', 'passed', 'corner-lost'].includes(i.kind) && lost(i))
  const facts: [number, string][] = ([[count('like', 'reaction'), 'reactions'], [count('comment', 'reply', 'mention'), 'comments'], [count('follow'), 'new followers'], [week.filter((i) => ['beaten', 'corner-lost', 'passed'].includes(i.kind) && lost(i)).length, 'places lost']] as [number, string][]).filter(([n]) => n)
  if (week.length < 3 || facts.length < 2) return null
  return (
    <section class="ac-week" aria-label="Your week">
      {week.some(props.made) ? <span class="k-chip tag">{week.some((i) => byFile(i.who)) ? 'Partly sample' : 'Sample'}</span> : null}
      <div class="ac-facts">{facts.map(([n, what]) => <p key={what}><b class="tnum">{n}</b><span>{n === 1 ? what.replace(/s(?= |$)/, '') : what}</span></p>)}</div>
      {chase ? <div class="ac-chase"><Avatar user={chase.who} size={44} ring="record" /><p><b>{chase.who.name}</b><span>{chase.kind === 'corner-lost' ? `was ${(chase.corner!.ms / 1000).toFixed(2)} s quicker than you in C${chase.corner!.n}` : `was ${secs(chase.lap!.lapTimeS - chase.by!.lapTimeS)} quicker than you`} at {chase.lap!.trackName}</span></p><a class="k-btn primary" href={compareHref(chase.by!.id, chase.lap!.id)}>Beat it</a></div> : null}
      {open.length ? <a class="ac-open" href={to.lap(open[0]!.lap!.id)}><Icon name="chat-circle-dots" size={20} /><span>{plural(open.length, 'question')} under your laps without an answer</span><Icon name="caret-right" size={16} /></a> : null}
    </section>
  )
}
