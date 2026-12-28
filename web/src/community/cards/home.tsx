// What stands between the laps of Home (WEB-213): people to follow, a record that fell, a challenge that runs, two laps close together; and the
// cards of everything that is no lap. One chunk, asked for once the first laps are there.
import { lapLevel } from '../../compare/level'
import type { FunctionComponent } from 'preact'
import { useState } from 'preact/hooks'
import { lapTime } from '../../app/format'
import { compareHref } from '../../compare/href'
import { Avatar } from '../../kit/Avatar'
import { Icon } from '../../kit/Icon'
import { LapTime, RankChip } from '../../kit/marks'
import { toast } from '../../kit/toast'
import { TrackArt } from '../../kit/TrackArt'
import { ago } from '../../kit/time'
import { fewChallenges } from '../../social/lists'
import { signIn } from '../../social/Card'
import { api } from '../../social/api'
import type { Challenge, FeedQuery, LapPost, User } from '../../social/contracts'
import { byFile } from '../../friends/names'
import { follow } from '../../social/kept'
import { to } from '../../social/routes'
import { failed, plural } from '../../social/ui'
import { invented } from '../../friends/names'
import { lapsOf, withLaps, withOwn, withTies } from '../reader'
import { cardOf, othersOf, pairs, withCards, type Extra } from './kinds'
import { boardNear } from '../../boards/places'
import { NEAR_S } from '../../social/discover'
import { besideSaid } from '../../social/quicker'
import './home.css'

export interface Suggested { user: User; why: string }
export type Between =
  | { kind: 'people'; id: string; people: Suggested[] }
  | { kind: 'record'; id: string; lap: LapPost; byS: number; levelS?: number }
  | { kind: 'challenge'; id: string; challenge: Challenge; art: LapPost | null }
  | { kind: 'pair'; id: string; a: LapPost; b: LapPost }
  /** At this row of the list, drawn by its own card (fixed.tsx). */
  | { kind: 'own'; id: string; row: number; Card: FunctionComponent<OwnProps> }
export interface OwnProps { i: number; n: number; leave?: () => void; /** Takes it out of the list. */ drop?: () => void }
type Others = NonNullable<Awaited<ReturnType<ReturnType<typeof othersOf>>>>
export type Beside = Others[number] | Between

const besides = async (mine: LapPost[]) => (await Promise.all(mine.map(async (m) => (await boardNear(m.track.id, { vehicleClass: m.vehicleClass }, { first: 1, timeS: m.lapTimeS }).catch(() => ({ rows: [] }))).rows.map(({ post: p }) => ({ p, m, by: p.lapTimeS - m.lapTimeS }))))).flat()
const KEPT_MS = 60_000
let asked: { key: string; at: number; is: ReturnType<typeof besides> } | null = null
/** So many boards a neighbour is looked for on: those the reader drove last. */
const BOARDS = 3
/** Whom to follow, each with the one reason that says most: next to the reader in time, on either side, the nearest first; holds a record, drives a lot. */
export async function people(n = 8): Promise<Suggested[]> {
  const [ex, r, own] = await Promise.all([api.explore(), withTies(), withOwn()])
  const out = new Map<string, Suggested>(), add = (user: User, why: string) => { if (!out.has(user.id) && user.id !== r.id && !byFile(user) && !r.muted(user.id) && !r.follows(r.id, user.id)) out.set(user.id, { user, why }) }
  // Of each class at a track the reader's best. By their last lap alone nobody was near where it was a record, and the cards said how many records somebody holds (SRV-97.6).
  const best = new Map<string, LapPost>()
  for (const p of own.posts.filter((p) => p.author.id === r.id && !p.source && !p.demo).sort((a, b) => b.createdAt - a.createdAt)) { const k = `${p.track.id} ${p.vehicleClass}`, was = best.get(k); if (was ? p.lapTimeS < was.lapTimeS : best.size < BOARDS) best.set(k, p) }
  // Home, its side and Activity ask for the same: once for the laps there are, for a while.
  const key = [...best.values()].map((p) => p.id).join(' ')
  if (asked?.key !== key || Date.now() - asked.at > KEPT_MS) asked = { key, at: Date.now(), is: besides([...best.values()]) }
  const near = await asked.is
  for (const { p, m, by } of near.filter((x) => Math.abs(x.by) < NEAR_S).sort((a, b) => Math.abs(a.by) - Math.abs(b.by))) add(p.author, besideSaid(by, lapLevel(p, m), 'you', m.track.name))
  for (const { profile: { user, stats } } of ex.drivers) {
    const held = ex.records.find((x) => x.lap.author.id === user.id)
    add(user, held ? `Holds ${held.track.name}, ${held.vehicleClass}` : stats.records ? plural(stats.records, 'record') : plural(stats.laps, 'lap'))
  }
  return [...out.values()].slice(0, n)
}
async function record(): Promise<Between | null> {
  const x = (await api.explore()).records.find((e) => e.byS !== null), lap = x && (await lapsOf([x.lap.id])).get(x.lap.id)
  return x && lap ? { kind: 'record', id: `record ${lap.id}`, lap, byS: x.byS!, ...(x.levelS ? { levelS: x.levelS } : {}) } : null
}
async function challenge(): Promise<Between | null> {
  const c = (await fewChallenges()).find((x) => x.state === 'running'), r = c && !c.leader ? await withLaps() : undefined
  const id = c && (c.leader?.id ?? r!.posts.find((p) => p.track.id === c.track.id)?.id), art = id ? (await lapsOf([id], r)).get(id) ?? null : null   // the track's line
  return c ? { kind: 'challenge', id: `challenge ${c.id}`, challenge: c, art } : null
}
/** Two laps' card, and what it says with: later than the laps (WEB-330). There before a pair is given out. */
let Pair: typeof import('./PairCard').PairCard | null = null
/** In the order they are shown. What fails is left out. */
export async function between(): Promise<Between[]> {
  const none = (e: unknown) => { console.error(e); return null }
  const [p, two, rec, ch] = await Promise.all([people().catch(none), Promise.all([pairs(3), import('./PairCard')]).then(([l, m]) => { Pair = m.PairCard; return l }).catch(none), record().catch(none), challenge().catch(none)])
  const pair = (i: number): Between | null => (two?.[i] ? { kind: 'pair', ...two[i] } : null)
  return [pair(0), p && p.length > 1 ? { kind: 'people' as const, id: 'people', people: p } : null, rec, pair(1), ch, pair(2)].filter((x): x is Between => !!x)
}
/** `more`: the others down to a time, as the list goes on. */
export async function besides(q: FeedQuery, all: boolean, until: number): Promise<{ others: Others; between: Between[]; more: (until: number) => Promise<Others | null> }> {
  const read = othersOf(q), more = async (to: number) => { const o = await read(to); if (o) await withCards(o); return o }
  const [o, b, own] = await Promise.all([more(until), all ? between() : [], all ? import('./fixed').then((m) => m.fixed()).catch((e): Between[] => { console.error(e); return [] }) : []])
  return { others: o ?? [], between: [...own, ...b], more }
}

function Person(props: Suggested & { onFollow?: () => void }) {
  const { user } = props, [on, set] = useState(false)
  const press = () => { set(!on); follow(user.handle, !on, () => { set(false); props.onFollow?.() }).then(props.onFollow, (e) => { set(on); toast(failed(e), { bad: true, ...signIn(e) }) }) }
  return (
    <li class="fd-person">
      <a href={to.user(user.handle)}><Avatar user={user} size={72} /><b>{user.name}</b><span class="k-meta">{props.why}</span></a>
      <button type="button" class={`k-btn small ${on ? '' : 'flame'}`} aria-pressed={on} aria-label={`Follow ${user.name}`} onClick={press}>{on ? 'Following' : 'Follow'}</button>
    </li>
  )
}
export const People = (props: { people: Suggested[]; onFollow?: () => void }) => <ul class="fd-people">{props.people.map((p) => <Person key={p.user.id} {...p} onFollow={props.onFollow} />)}</ul>

function Row(props: { item: Exclude<Between, { kind: 'own' }>; i: number; n: number; leave: () => void }) {
  const { item: x } = props, at = { tabIndex: -1, 'aria-posinset': props.i + 1, 'aria-setsize': props.n }
  switch (x.kind) {
    case 'pair': return Pair && <Pair {...props} a={x.a} b={x.b} />
    case 'people': return (
      <article class="fd-card fd-row" {...at} aria-label="Drivers to follow">
        <div class="fd-row-head"><h2 class="k-head">Rivals to follow <span class="k-chip tag">Sample</span></h2><a href={to.search('')} onClick={props.leave}>See all</a></div>
        <People people={x.people} />
      </article>
    )
    case 'record': return (
      <article class="fd-card fd-row" {...at} aria-label={`The record of ${x.lap.track.name} fell`}>
        <a class="fd-wide" href={compareHref(x.lap.id)} onClick={props.leave} data-theme="dark">
          <TrackArt line={x.lap.trace} class="fd-wide-art" />
          <span class="fd-wide-in"><RankChip rank="record">Record fell</RankChip><LapTime s={x.lap.lapTimeS} size="l" /><span class="fd-wide-line"><b>{x.lap.author.name}</b> was {besideSaid(-x.byS, x.levelS, `the ${x.lap.vehicleClass} record`, x.lap.track.name)}</span><span class="k-meta">{ago(x.lap.createdAt)}{invented(x.lap) ? ' · Sample' : ''}</span></span>
        </a>
      </article>
    )
    case 'challenge': {
      const c = x.challenge, days = Math.ceil((c.endsAt - Date.now()) / 864e5)
      return (
        <article class="fd-card fd-row" {...at} aria-label={`Challenge: ${c.title}`}>
          <a class="fd-wide" href={to.challenge(c.id)} onClick={props.leave} data-theme="dark">
            {x.art ? <TrackArt line={x.art.trace} class="fd-wide-art" /> : null}
            <span class="fd-wide-in"><span class="fd-glass"><Icon name="trophy" size={16} />Challenge · {days > 1 ? `${days} days left` : 'ends soon'}</span>
              <b class="k-title">{c.title}</b><span class="fd-wide-line">{c.track.name} · {c.vehicleClass}{c.leader ? <> · {c.leader.author.name} {c.level ? 'has the best time,' : 'leads with'} {lapTime(c.leader.lapTimeS)}{c.level ? `; ${c.level} more too close for GPS to tell` : ''}</> : null}</span><span class="k-meta">{c.me ? `You are ${c.me.rank} of ${c.drivers}` : c.drivers ? plural(c.drivers, 'driver') : 'Nobody has a lap in it yet'}{c.sample ? ' · Sample' : ''}</span></span>
          </a>
        </article>
      )
    }
  }
}
/** Any row of Home that is no lap. */
export function BesideCard(props: { item: Beside } & OwnProps & Extra & { leave: () => void }) {
  const { item: x } = props
  if (x.kind === 'own') return <x.Card {...props} />
  if (x.kind !== 'analysis' && x.kind !== 'duel') return <Row {...props} item={x} />
  const C = cardOf(x.kind)
  return C ? <C {...props} item={x} /> : null
}
