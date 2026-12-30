// Explore (WEB-216, design.md §4.6): a mosaic of laps with one that plays in every six, and at `#/explore?drivers` drivers with a reason
// to follow them. The tabs over it are SocialApp.tsx's; tracks and records are pages of their own.
import { useLayoutEffect, useRef, useState } from 'preact/hooks'
import { puzzle } from '../community/api/puzzle'
import { lapsOf, withLaps } from '../community/reader'
import { knownLines, showLine } from '../compare/apart'
import { Avatar } from '../kit/Avatar'
import { Chip, Empty, Skeleton } from '../kit/controls'
import { Icon } from '../kit/Icon'
import { toast } from '../kit/toast'
import { drivers } from '../boards/few'
import { api } from './api'
import { ChallengeList, ClubList } from './ChallengeList'
import { Shelf } from './CollectionList'
import { SocialError, type FeedPage, type FeedQuery, type LapPost, type UserProfile } from './contracts'
import { NEAR_S } from './quicker'
import { nearest, sharedTracks, suggest, type Suggested } from './discover'
import './explore.css'
import { standing } from './gone'
import { More } from './grow'
import { byFile } from '../friends/names'
import { mixed } from './forYou'
import { follow } from './kept'
import { clubsPage, fewChallenges, seen } from './lists'
import { to } from './routes'
import { Grid, Pic, Tile, Waiting } from './Tile'
import { ownLap } from './ownLap'
import { Failed, Heading, failed, useAsync, whose } from './ui'

const SORTS: readonly [id: string, name: string, q: FeedQuery][] = [['you', 'For you', {}], ['new', 'Latest', {}], ['near', 'Close to a record', { sort: 'pace' }], ['film', 'Video', { video: true }], ['wet', 'Wet', { conditions: 'Wet' }], ['damp', 'Damp', { conditions: 'Damp' }],
  ...(['Rental', 'Junior', 'Senior', 'Shifter'] as const).map((c): [string, string, FeedQuery] => [c, c, { vehicleClass: c }])]
/** What was being looked at, for Back. */
const was = { sort: 'you', shown: new Map<string, FeedPage & { sort: string }>() }
// Pulled down for what is new, or made anew as the line is back: then not what was shown. One of its questions unanswered, the half of it was kept, and came again each time (SRV-96).
globalThis.addEventListener?.('pacer:again', () => was.shown.clear())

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
  const [sort, pick] = useState(was.sort), q = SORTS.find(([id]) => id === sort)![2], busy = useRef(false), load = (c: string | null) => (sort === 'you' ? mixed(c) : api.feed(c, q)).then((p) => ({ ...p, sort }))
  const page = useAsync(async () => was.shown.get(sort) ?? (await load(null)), [sort], 'feed')
  // At a press the page before is here for a moment still: it is kept as what it is. At once: left in the moment it came, an empty one was what Explore opened with (SRV-98).
  useLayoutEffect(() => { was.sort = page.data && !page.data.items.length ? 'you' : sort; if (page.data) was.shown.set(page.data.sort, page.data) }, [sort, page.data])
  const more = () => {
    const next = page.data?.next
    if (!next || busy.current) return
    busy.current = true
    standing(() => load(next)).then((p) => page.set((old) => { if (old.sort !== p.sort) return old; const had = new Set(old.items.map((x) => x.id)); return { items: [...old.items, ...p.items.filter((x) => !had.has(x.id))], next: p.next, sort } }), () => {}).finally(() => (busy.current = false))
  }
  const laps = page.data ? sixes(page.data.items) : [], tile = (p: LapPost, i: number) => <Tile key={p.id} post={p} by={i % 6 === 0} /* One track looks alike in all of them: who drove it tells them apart (SRV-101). */ under={whose(p)} big={i % 6 === 0} class={i % 12 === 6 ? 'right' : ''} />
  return (
    <>
      <div class="k-chips ex-chips" role="group" aria-label="Which laps">{SORTS.map(([id, name]) => <Chip key={id} on={sort === id} onClick={() => pick(id)}>{name}</Chip>)}</div>
      {page.error ? <Failed line={page.error} retry={page.retry} /> : !page.data ? <Waiting n={12} mosaic /> : !laps.length && sort === 'film' ? <Empty icon="film-slate" title="Nobody has put up a film yet" line="Laps with their video play here. The first can be yours." action={{ label: 'What do I need?', onClick: ownLap }} />
        : !laps.length ? <Empty icon="flag-checkered" title="No laps like that yet" action={{ label: 'Show all', onClick: () => pick('you') }} /> : (
        <>
          <Grid class="mosaic" label="Laps">{laps.slice(0, 12).map(tile)}</Grid>
          <Shelf id="ex-col" class="ex-shelf" head="k-head" others />
          {laps.length > 12 ? <Grid class="mosaic" label="More laps">{laps.slice(12).map(tile)}</Grid> : null}
          {page.data.next ? <More more={more} /> : null}
        </>
      )}
    </>
  )
}

/** A driver, and one fact of the laps that says why. */
export function DriverCard(props: { of: Suggested & { lap?: LapPost } }) {
  const [p, set] = useState(props.of.profile), { user } = p
  const click = () => follow(user.handle, !p.following, set).then(set, (e) => toast(failed(e), { bad: true }))
  return (
    <li class="dc">
      {props.of.lap ? <span class="dc-pic"><Pic post={props.of.lap} ratio="16:9" /></span> : null}
      <a href={to.user(user.handle)}><Avatar user={user} size={72} /><b>{user.name}</b><span class="k-meta">{props.of.why}</span></a>
      <button type="button" class={`k-btn small ${p.following ? '' : 'tonal'}`} aria-pressed={p.following} aria-label={`Follow ${user.name}`} onClick={() => void click()}>{p.following ? 'Following' : 'Follow'}</button>
    </li>
  )
}
/** Who is near the reader is told so by what both lines say (SRV-97.1), and a server sends laps of others without them. */
async function withLines(w: { posts: readonly LapPost[]; me: string | null; drivers: readonly UserProfile[] }): Promise<void> {
  const open = !w.me ? [] : w.drivers.flatMap((d) => { const n = nearest(sharedTracks(w.posts, w.me!, d.user.id)); return n && !n.level && Math.abs(n.byS) < NEAR_S && !knownLines(n.a, n.b) ? [n.a.id, n.b.id] : [] })
  if (open.length) for (const p of (await lapsOf(open)).values()) showLine(p.id, p.trace)
}
export async function suggested(): Promise<(Suggested & { lap?: LapPost })[]> {
  const [r, found] = await Promise.all([withLaps(), drivers('')])
  const w = { posts: r.posts, me: r.me?.id ?? null, home: r.me?.homeTrackId ?? null, drivers: found.filter((d) => !byFile(d.user)), now: Date.now() }
  await withLines(w)
  return suggest(w).map((s) => ({ ...s, lap: r.posts.find((p) => p.author.id === s.profile.user.id && p.trace) }))
}
function Drivers() {
  const all = useAsync(async () => { const [who, clubs, challenges] = await Promise.all([suggested(), clubsPage('', null), fewChallenges()]); return { who, clubs: clubs.items.slice(0, 4), challenges: seen(challenges) } }, [], 'still')
  if (all.error) return <Failed line={all.error} retry={all.retry} />
  if (!all.data) return <div class="dcs" aria-busy="true" aria-label="Loading">{[0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} h={236} radius={18} />)}</div>
  const { who, clubs, challenges } = all.data
  return (
    <>
      <p class="ex-note"><span class="k-chip tag">Sample drivers</span></p>
      {who.length ? <ul class="dcs">{who.map((s) => <DriverCard key={s.profile.user.id} of={s} />)}</ul> : <Empty icon="users" title="You follow everyone here" action={{ label: 'See their laps', href: '#/following' }} />}
      <div class="ex-two">
        <section aria-labelledby="ex-club"><h2 class="k-head" id="ex-club">Clubs<a class="k-btn small" href="#/clubs">All</a></h2><ClubList list={clubs} /></section>
        <section aria-labelledby="ex-chal"><h2 class="k-head" id="ex-chal">Challenges<a class="k-btn small" href="#/challenges">All</a></h2><ChallengeList list={challenges} /></section>
      </div>
    </>
  )
}

export default function Explore() {
  const drivers = location.hash.endsWith('?drivers')
  // The way to the day's two laps, if there are two (SRV-36): its place is kept until that is known. Any other trouble the puzzle's own page tells.
  const there = useAsync(() => puzzle().then(() => 'yes', (e: unknown) => (e instanceof SocialError && e.code === 'not-found' ? 'none' : 'yes')), []), none = there.data === 'none'
  return (
    <div class="ex">
      <Heading title="Explore" class="soc-sr" />
      <a class="ex-search" href="#/search"><Icon name="magnifying-glass" size={20} />Search drivers, tracks and laps</a>
      {/* Under the laps it was not found by who looked for the day's puzzle, and nowhere was it called one (SRV-101). */}
      {drivers || none ? null : <a class="ex-puzzle" data-wait={!there.data || undefined} href={to.puzzle()}><span class="ex-two-laps" aria-hidden="true"><i>1</i><i>2</i></span><span><b>Today's puzzle</b><span class="k-meta">Which lap is quicker, and where?</span></span><Icon name="caret-right" size={20} /></a>}
      {drivers ? <Drivers key="d" /> : <Laps key="l" />}
    </div>
  )
}
