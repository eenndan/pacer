// Explore (WEB-216, design.md §4.6): a mosaic of laps with one that plays in every six, the tracks, the records, and drivers with a reason to
// follow them. Which of the four is in the address (`#/explore?drivers`), so Back finds it.
import { useEffect, useRef, useState } from 'preact/hooks'
import { collections, COLLECTIONS } from '../community/api/collections'
import { reader } from '../community/reader'
import { useLive } from '../community/use'
import { Avatar } from '../kit/Avatar'
import { Chip, Empty, Segmented, Skeleton } from '../kit/controls'
import { Icon } from '../kit/Icon'
import { toast } from '../kit/toast'
import { api } from './api'
import { ChallengeList, ClubList, seen } from './ChallengeList'
import { CollectionCard } from './CollectionList'
import type { Challenge, FeedPage, FeedQuery, LapPost } from './contracts'
import { suggest, type Suggested } from './discover'
import './explore.css'
import { standing } from './gone'
import { More } from './grow'
import { follow } from './kept'
import { to } from './routes'
import { Grid, Tile, Waiting } from './Tile'
import { Failed, Heading, Later, failed, useAsync } from './ui'

const PARTS = ['laps', 'tracks', 'records', 'drivers'] as const
type Part = (typeof PARTS)[number]
const NAME: Record<Part, string> = { laps: 'Laps', tracks: 'Tracks', records: 'Records', drivers: 'Drivers' }
const tracks = () => import('./TrackPage').then((m) => ({ default: m.Tracks })), records = () => import('./Records')

const SORTS: readonly [id: string, name: string, q: FeedQuery][] = [['new', 'Latest', {}], ['near', 'Close to a record', { sort: 'pace' }], ['film', 'Video', { video: true }], ['wet', 'Wet', { conditions: 'Wet' }], ['damp', 'Damp', { conditions: 'Damp' }],
  ...(['Rental', 'Junior', 'Senior', 'Shifter'] as const).map((c): [string, string, FeedQuery] => [c, c, { vehicleClass: c }])]
/** What was being looked at, for Back. */
const was = { sort: 'new', shown: new Map<string, FeedPage>() }

/** In each six the first is large: one with a video, if there is one among them. */
function sixes(laps: readonly LapPost[]): LapPost[] {
  const out: LapPost[] = []
  for (let i = 0; i < laps.length; i += 6) {
    const six = laps.slice(i, i + 6), k = Math.max(0, six.findIndex((p) => p.media?.state === 'ready'))
    out.push(six[k]!, ...six.filter((_, j) => j !== k))
  }
  return out
}

function Laps() {
  const [sort, pick] = useState(was.sort), q = SORTS.find(([id]) => id === sort)![2], busy = useRef(false)
  const page = useAsync(async () => was.shown.get(sort) ?? (await api.feed(null, q)), [sort], 'feed'), sets = useLive(() => collections(), [], COLLECTIONS)
  useEffect(() => { was.sort = sort; if (page.data) was.shown.set(sort, page.data) }, [sort, page.data])
  const more = () => {
    const next = page.data?.next
    if (!next || busy.current) return
    busy.current = true
    standing(() => api.feed(next, q)).then((p) => page.set((old) => { const had = new Set(old.items.map((x) => x.id)); return { items: [...old.items, ...p.items.filter((x) => !had.has(x.id))], next: p.next } }), () => {}).finally(() => (busy.current = false))
  }
  const laps = page.data ? sixes(page.data.items) : [], tile = (p: LapPost, i: number) => <Tile key={p.id} post={p} by={i % 6 === 0} big={i % 6 === 0} class={i % 12 === 6 ? 'right' : ''} />
  const others = sets.data?.filter((c) => !c.mine) ?? []
  return (
    <>
      <div class="k-chips ex-chips" role="group" aria-label="Which laps">{SORTS.map(([id, name]) => <Chip key={id} on={sort === id} onClick={() => pick(id)}>{name}</Chip>)}</div>
      {page.error ? <Failed line={page.error} retry={page.retry} /> : !page.data ? <Waiting n={12} /> : !laps.length ? <Empty icon="flag-checkered" title="No laps like that yet" action={{ label: 'Show the latest', onClick: () => pick('new') }} /> : (
        <>
          <Grid class="mosaic" label="Laps">{laps.slice(0, 12).map(tile)}</Grid>
          {others.length ? <section class="ex-shelf" aria-labelledby="ex-col"><h2 class="k-head" id="ex-col">Collections</h2><div class="col-shelf">{others.map((c) => <CollectionCard key={c.id} of={c} by />)}</div></section> : null}
          {laps.length > 12 ? <Grid class="mosaic" label="More laps">{laps.slice(12).map(tile)}</Grid> : null}
          {page.data.next ? <More more={more} /> : null}
        </>
      )}
    </>
  )
}

/** A driver, and one fact of the laps that says why. */
export function DriverCard(props: { of: Suggested }) {
  const [p, set] = useState(props.of.profile), { user } = p
  const click = () => follow(user.handle, !p.following).then(set, (e) => toast(failed(e), { bad: true }))
  return (
    <li class="dc">
      <a href={to.user(user.handle)}><Avatar user={user} size={72} /><b>{user.name}</b><span class="k-meta">{props.of.why}</span></a>
      <button type="button" class={`k-btn small ${p.following ? '' : 'tonal'}`} aria-pressed={p.following} aria-label={`Follow ${user.name}`} onClick={() => void click()}>{p.following ? 'Following' : 'Follow'}</button>
    </li>
  )
}
export async function suggested(): Promise<Suggested[]> {
  const [r, found] = await Promise.all([reader(), api.search('')])
  return suggest({ posts: r.posts, me: r.me?.id ?? null, home: r.me?.homeTrackId ?? null, drivers: found.drivers, now: Date.now() })
}
/** Two that are running, one to come and the last that ended (WEB-126). */
const some = (all: Challenge[]): Challenge[] => seen(([['running', 2], ['upcoming', 1], ['finished', 1]] as const).flatMap(([s, n]) => all.filter((c) => c.state === s).slice(0, n)))
function Drivers() {
  const all = useAsync(async () => { const [who, clubs, challenges] = await Promise.all([suggested(), api.clubs(), api.challenges()]); return { who, clubs, challenges } }, [], 'still')
  if (all.error) return <Failed line={all.error} retry={all.retry} />
  if (!all.data) return <div class="dcs" aria-busy="true" aria-label="Loading">{[0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} h={214} radius={18} />)}</div>
  const { who, clubs, challenges } = all.data
  return (
    <>
      {who.length ? <ul class="dcs">{who.map((s) => <DriverCard key={s.profile.user.id} of={s} />)}</ul> : <Empty icon="users" title="You follow everyone here" action={{ label: 'See their laps', href: '#/following' }} />}
      <div class="ex-two">
        <section aria-labelledby="ex-club"><h2 class="k-head" id="ex-club">Clubs<a class="k-btn small" href="#/clubs">All</a></h2><ClubList list={clubs.slice(0, 4)} /></section>
        <section aria-labelledby="ex-chal"><h2 class="k-head" id="ex-chal">Challenges<a class="k-btn small" href="#/challenges">All</a></h2><ChallengeList list={some(challenges)} /></section>
      </div>
    </>
  )
}

export default function Explore() {
  const asked = location.hash.split('?')[1] as Part, part = PARTS.includes(asked) ? asked : 'laps'
  return (
    <div class="ex">
      <Heading title="Explore" class="soc-sr" />
      <a class="ex-search" href="#/search"><Icon name="magnifying-glass" size={20} />Search drivers, tracks and laps</a>
      <Segmented look="tabs" class="ex-tabs" label="Explore" options={PARTS.map((p) => ({ value: p, label: NAME[p], href: p === 'laps' ? '#/explore' : `#/explore?${p}` }))} value={part} />
      <div class={`ex-in ${part}`}>{part === 'laps' ? <Laps /> : part === 'drivers' ? <Drivers /> : part === 'tracks' ? <Later key="tracks" load={tracks} with={{}} /> : <Later key="records" load={records} with={{}} />}</div>
    </div>
  )
}
