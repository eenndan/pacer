// A driver's page, and one's own (WEB-98; anew in WEB-216, design.md §4.5): their best lap behind, the face, what they have done, and their laps
// as pictures. Accounts are not connected: "Me" is a profile kept in this browser, with no password.
import { useEffect, useRef, useState } from 'preact/hooks'
import { useLive } from '../community/use'
import { rings as allRings, STORIES } from '../community/api/stories'
import { reader } from '../community/reader'
import { collections, COLLECTIONS } from '../community/api/collections'
import { startThread } from '../community/api/messages'
import { Avatar } from '../kit/Avatar'
import { Chip, Empty, Skeleton } from '../kit/controls'
import { Icon } from '../kit/Icon'
import { lapTime } from '../app/format'
import { openSheet, SheetRow } from '../kit/Sheet'
import { toast } from '../kit/toast'
import { TrackArt } from '../kit/TrackArt'
import { api } from './api'
import { CollectionCard } from './CollectionList'
import type { LapPost, UserFront, UserProfile } from './contracts'
import { nearest, type Apart } from './discover'
import { openEditProfile, ProfileForm } from './EditProfile'
import { Dusk, First } from './First'
import { hasRecordings } from './hasRecordings'
import { Follow } from './Follow'
import { byFile } from '../friends/names'
import { standing } from './gone'
import { driver, given, mineIs, refreshFeed } from './kept'
import { Rest, usePages } from './pages'
import './profile.css'
import { to, type MeTab, type UserTab } from './routes'
import { shareALap } from './shareALap'
import { Grid, Pic, Tile, Waiting } from './Tile'
import { dayOf } from './dayOf'
import { Failed, Heading, Later, failed, useAsync } from './ui'
import { whoSaid } from './quicker'
import { lapLevel } from '../compare/level'

const own1 = () => import('./OwnRecordings').then((m) => ({ default: m.OwnRecordings })), mine = () => import('./MyTracks')
const myClubs = () => import('../clubs/MyClubs'), theirs = () => import('../drivers/Way')
const friends = () => import('../friends/Mine')
const badges = () => import('../badges/BadgeRow').then((m) => ({ default: m.BadgeRow })), teachers = () => import('./Teachers'), analyses = () => import('../analyses/List'), kept = () => import('../stories/Highlights'), progress = () => import('./Progress'), goals = () => import('./Goals'), saved = () => import('./Saved'), settings = () => import('./Settings')
const MINE: readonly (readonly [MeTab | undefined, string])[] = [[undefined, 'Overview'], ['laps', 'Laps'], ['progress', 'Progress'], ['goals', 'Goals'], ['saved', 'Saved']]
const THEIRS: readonly (readonly [UserTab | undefined, string])[] = [[undefined, 'Laps'], ['videos', 'Videos'], ['progress', 'Progress'], ['collections', 'Collections']]
/** Laps to a page. */
const STEP = 30

const WIDE = matchMedia('(min-width: 768px)')
/** What Compare opens on a driver's page: the two of us where we are nearest, else their best lap and what is best beside it. */
async function pairFor(apart: Apart | null, best: LapPost | undefined): Promise<string | null> {
  if (apart) return to.compare(apart.b.id, apart.a.id)
  return best ? to.compare(best.id) : null   // the studio finds the lap that says most beside it (storeLaps.ts besides)
}

const onList = () => import('../drivers/Put')
const year = () => String(new Date().getFullYear())
function Actions(props: { p: UserProfile; set: (p: UserProfile) => void; again: () => void; apart: Apart | null; best?: LapPost }) {
  const { p, set, again } = props, { user } = p, bad = (e: unknown) => toast(failed(e), { bad: true })
  const more = (e: MouseEvent) => {
    const from = e.currentTarget as HTMLElement
    void openSheet({ title: user.name }, (close) => (
      <>
        <SheetRow icon={<Icon name="push-pin" />} title={p.rival ? 'Unpin as rival' : 'Pin as rival'} line="Activity tells you when they go past your best" onClick={() => { close(); api.rival(user.handle, !p.rival).then((q) => { set(q); toast(q.rival ? `${user.name} is your rival` : 'Unpinned') }, bad) }} />
        <Later load={onList} quiet with={{ user, close }} />
        {props.best?.source ? null : <SheetRow icon={<Icon name="flag-checkered" />} title="Challenge to a duel" onClick={() => { close(); setTimeout(() => void import('../duels/DuelForm').then((m) => m.openDuelForm({ handle: user.handle })), 200) }} />}
        <SheetRow icon={<Icon name="trophy" />} title="Head to head" line="Every track you share" onClick={() => { close(); void api.me().then((me) => (location.hash = to.versus(me?.handle ?? 'you', user.handle)), bad) }} />
        <SheetRow icon={<Icon name="chart-line" />} title="Season" onClick={() => { close(); location.hash = `${to.recap(year())}?of=${encodeURIComponent(user.handle)}` }} />
        <SheetRow icon={<Icon name="link-simple" />} title="Copy link" onClick={() => { close(); navigator.clipboard.writeText(location.href.replace(/#.*/, to.user(user.handle))).then(() => import('./linkWords').then((m) => m.copiedUser(user)), () => toast("The link couldn't be copied", { bad: true })) }} />
        <SheetRow icon={<Icon name="eye-slash" />} title="Mute, block or report" onClick={() => { close(); setTimeout(() => void import('./Moderate').then((m) => m.openModeration(from, { user }, again)), 200) }} />
      </>
    ))
  }
  // Somebody whose laps came out of a file reads no messages here: what reaches them is a file (WEB-229).
  const send = (from: HTMLElement) => void Promise.all([import('../compare/storeLaps'), import('../friends/SendFriend')]).then(async ([laps, m]) => {
    const own = await laps.myBestBeside(laps.fromPost(props.best!))
    if (own) await m.sendSlots(from, [own], 0, props.best)
    else toast(`You have no lap at ${props.best!.track.name} yet`)
  }).catch(bad)
  if (p.blocked) return <div class="pf-acts"><button type="button" class="k-btn small" onClick={() => api.block(user.handle, false).then(() => { refreshFeed(); again() }, bad)}>Unblock</button></div>
  return (
    <div class="pf-acts">
      <Follow profile={p} set={set} />
      <button type="button" class={`k-btn small ${byFile(user) ? 'primary' : ''}`} onClick={() => void pairFor(props.apart, props.best).then((href) => { if (href) location.hash = href; else toast(`${user.name} has no lap to compare yet`) }, bad)}><Icon name="square-split-horizontal" size={18} />Compare</button>
      {props.best?.source ? <button type="button" class="k-btn small" onClick={(e) => send(e.currentTarget)}>Send my lap</button>
        : <button type="button" class="k-btn small" onClick={() => startThread([user.handle]).then((t) => (location.hash = to.messages(t.id)), bad)}>Message</button>}
      <button type="button" class="k-btn small icon" aria-label={`More about ${user.name}`} onClick={more}><Icon name="dots-three" size={20} /></button>
    </div>
  )
}

/** "You are 0.412 s quicker at Quillmere Park": the way into the comparison. */
function Between(props: { apart: Apart }) {
  const { apart: { track, vehicleClass, a, b, byS } } = props
  return (
    <>
    <a class="pf-apart" href={to.compare(b.id, a.id)}>
      <span class="pf-apart-art"><TrackArt line={b.trace} /></span>
      <span class="pf-apart-what"><b>{whoSaid('you', b.author.name, byS, lapLevel(a, b), track.name)}</b>
        <span class="k-meta">{lapTime(a.lapTimeS)} and {lapTime(b.lapTimeS)} · {vehicleClass}</span></span>
      <Icon name="caret-right" size={18} />
    </a>
    <a class="soc-link pf-all" href={to.versus(a.author.handle, b.author.handle)}>All tracks you both drove</a>
    </>
  )
}

/** A page of them at a time (SRV-85), newest first. `turn`: another each time something was done that may change them. */
function Laps(props: { handle: string; front: UserFront | null; turn: number; own: boolean; film?: boolean; name: string }) {
  const { own, film, front, turn } = props, [track, pick] = useState<string | null>(null), only = own && !!front?.filmed.length, tracks = (film ? front?.filmed : front?.tracks) ?? [], was = useRef(turn)
  const all = usePages(`laps ${props.handle} ${film ? 'video' : ''} ${track ?? ''}`, (cursor) => api.userLaps(props.handle, cursor, STEP, { ...(track ? { trackId: track } : {}), ...(film ? { video: true } : {}) }), (p: LapPost) => p.id), laps = all.data?.items
  useEffect(() => { if (was.current !== turn) { was.current = turn; all.retry() } }, [turn])
  if (all.error) return <Failed line={all.error} retry={all.retry} />
  if (!front) return <Waiting />
  return (
    <>
      {tracks.length > 1 || only ? <div class={`k-chips pf-by ${own ? 'all' : ''}`} role="group" aria-label="Tracks">{only ? <Chip icon="video-camera" on={film} onClick={() => { pick(null); location.hash = film ? '#/me?laps' : '#/me?videos' }}>With video</Chip> : null}<Chip on={!track && !(only && film)} onClick={() => { pick(null); if (only && film) location.hash = '#/me?laps' }}>All</Chip>{tracks.map(({ id, name }) => <Chip key={id} on={track === id} onClick={() => pick(id)}>{name}</Chip>)}</div> : null}
      {!laps ? <Waiting /> : laps.length ? <Grid label={film ? 'Videos' : 'Laps'}>{laps.map((p) => <Tile key={p.id} post={p} under={dayOf(p).said} />)}</Grid>
        : own && !film && !front.best && !hasRecordings() ? <><First bare title="Your laps go here" line="Add a video, then share the lap you like." /><Lively /></>
        : own ? <Empty icon={film ? 'video-camera' : 'flag-checkered'} title={film ? 'No lap with video yet' : 'Nothing shared yet'} action={{ label: 'Post a lap', onClick: shareALap }} />
          : <Empty icon={film ? 'video-camera' : 'flag-checkered'} title={film ? 'No videos yet' : `${props.name} has shared nothing yet`} />}
      <Rest of={all} />
    </>
  )
}
/** While there is nothing of one's own: what is new here, so that the page is not a hole. */
function Lively() {
  const d = useAsync(() => api.feed(null), [], 'feed'), laps = d.data?.items.filter((p) => !p.mine).slice(0, 10)
  return d.error || laps?.length === 0 ? null : <section class="pf-lively" aria-labelledby="pf-lively"><h2 class="k-head" id="pf-lively">New from other drivers<a class="k-btn small" href="#/explore">Explore</a></h2>{laps ? <Grid>{laps.map((p) => <Tile key={p.id} post={p} by />)}</Grid> : <Waiting n={8} />}</section>
}
function Sets(props: { handle: string; name: string }) {
  const { data } = useLive(() => collections(props.handle), [props.handle], COLLECTIONS)
  return !data ? <Skeleton h={160} /> : data.length ? <div class="col-list">{data.map((c) => <CollectionCard key={c.id} of={c} />)}</div> : <Empty icon="bookmark-simple" title={`${props.name} has no public collections`} />
}

/** `tab`: what stands under the head in place of the laps. */
export default function Profile(props: { handle: string; onMe?: () => void; tab?: MeTab | UserTab }) {
  const { handle, tab } = props, own = !!props.onMe
  const p = useAsync(() => given(`user ${handle}`, () => driver(handle)), [handle]), front = useAsync(() => given(`front ${handle}`, () => api.userFront(handle)), [handle]), [turn, turned] = useState(0)
  const apart = useAsync(async () => { const me = own ? null : await api.me(); const r = import.meta.env.VITE_ONLINE ? null : await reader(); return { sample: !!r?.sample(r.byHandle(handle)?.id ?? r.id), of: me && me.handle !== handle ? nearest((await api.versus(me.handle, handle)).tracks) : null } }, [handle])
  const rings = useLive(async () => (await allRings()).find((s) => s.author.handle === handle) ?? null, [handle], STORIES)
  if (p.error) return <Failed line={p.error} retry={p.code === 'not-found' ? undefined : p.retry} />
  if (!p.data) return <div class="pf" aria-busy="true" aria-label="Loading the profile"><Skeleton class="pf-cover" /><Waiting /></div>
  const { user, isMe, stats, followers, homeTrack, muted, blocked } = p.data, best = front.data?.best ?? undefined, cover = front.data?.cover ?? best
  const again = () => { refreshFeed(); standing(() => api.user(handle)).then(p.set, p.retry); front.retry(); turned(turn + 1) }
  /** Those with a video are laps too: `?videos` leads to them, and is no part of its own on one's own page. */
  const at = own && tab === 'videos' ? 'laps' : tab
  const base = own ? '#/me' : to.user(user.handle)
  const line = [user.vehicleClass, user.kart, homeTrack?.name].filter(Boolean)
  return (
    <div class={`pf ${own ? `own ${tab ? 'part' : ''}` : ''}`}>
      <header class="pf-head">
        <div class="pf-cover" data-theme="dark">{cover ? <Pic post={cover} ratio={WIDE.matches ? '3:1' : '16:9'} run photo /> : null}{!cover && own && front.data ? <><Dusk /><span class="k-chip tag fst-tag">Sample</span></> : null}</div>
        {rings.data ? <a class="pf-face" href={to.stories(user.handle)} aria-label={`${user.name}'s hot laps`}><Avatar user={user} size={150} ring={rings.data.unseen ? 'new' : 'seen'} /></a> : <div class="pf-face"><Avatar user={user} size={150} /></div>}
        <div class="pf-id">
          <Heading title={user.name} class="k-title" />
          <p class="k-meta">@{user.handle}{muted || blocked ? <span class="k-chip tag">{blocked ? 'Blocked' : 'Muted'}</span> : null}{apart.data?.sample ? <span class="k-chip tag" title="An invented driver">Sample</span> : null}</p>
          {user.bio ? <p class="pf-bio">{user.bio}</p> : null}
          {own ? <Later quiet load={myClubs} with={{}} /> : null}
          {own && import.meta.env.VITE_ONLINE ? <button type="button" class="k-chip pf-as" onClick={() => void import('./WhoSees').then((m) => m.openAsOthers(user.handle, stats.laps))}><Icon name="eye" size={18} />See it as others do</button> : null}
          {line.length ? <p class="k-meta">{line.map((x, i) => <span key={i}>{i ? ' · ' : ''}{x === homeTrack?.name ? <a href={to.track(homeTrack!.id)}>{x}</a> : x}</span>)}</p> : null}
        </div>
        <dl class="pf-stats">{([[own ? 'Shared' : stats.laps === 1 ? 'Lap' : 'Laps', stats.laps], [followers === 1 ? 'Follower' : 'Followers', followers], [stats.records === 1 ? 'Record' : 'Records', stats.records]] as const).filter(([k]) => !byFile(user) || !k.startsWith('Follower')).map(([k, v]) => { const go = !own || !v ? undefined : k === 'Shared' ? () => { location.hash = '#/me?laps' } : import.meta.env.VITE_ONLINE && k.startsWith('Follower') ? () => void import('./Followers').then((m) => m.openFollowers(v)).catch((e) => toast(failed(e), { bad: true })) : undefined; return <div key={k}><dd>{v}</dd><dt>{go ? <button type="button" aria-label={`${v} ${k}`} onClick={go}>{k}</button> : k}</dt></div> })}</dl>
        <div class="pf-do">{own ? <div class="pf-acts"><button type="button" class="k-btn small" onClick={() => openEditProfile(user, () => { props.onMe!(); again() })}>Edit profile</button>{best || hasRecordings() ? <button type="button" class="k-btn small" onClick={shareALap}><Icon name="plus" size={18} />Post a lap</button> : null}</div>
          : isMe ? <div class="pf-acts"><a class="k-btn small" href="#/me">This is you</a></div> : <Actions p={p.data} set={p.set} again={again} apart={apart.data?.of ?? null} best={best} />}</div>
      </header>
      {blocked ? <Empty icon="eye-slash" title={`You blocked ${user.name}`} line="Neither of you sees the other's laps or comments." /> : <>
        {apart.data?.of ? <Between apart={apart.data.of} /> : null}
        <Later key={`kept ${user.handle}`} quiet load={kept} with={{ handle: user.handle }} />
        <nav class="pf-tabs" aria-label={own ? 'My page' : `${user.name}'s page`}>
          {(own ? MINE : THEIRS).map(([t, name]) => <a key={name} href={t ? `${base}?${t}` : base} aria-current={at === t ? 'page' : undefined} ref={(a) => { if (a && at === t) a.parentElement!.scrollLeft = a.offsetLeft - 40 }}>{name}</a>)}
        </nav>
        <section class="pf-body" aria-label={(own ? MINE : THEIRS).find(([t]) => t === at)?.[1] ?? 'Laps'}>
          {tab === 'progress' ? <>
              <Later key="progress" load={progress} with={{ handle: user.handle, name: isMe ? null : user.name }} />
              {/* On the first screen "6 months driven" and its medals were pressed by nobody, and asked what they are by seven of twelve (SRV-101). */}
              <Later quiet key="badges" load={badges} with={{ handle: user.handle, name: user.name }} />
              {own && best ? <Later quiet key="teachers" load={teachers} with={{}} /> : null}
            </>
            : tab === 'goals' ? <Later key="goals" load={goals} with={{ me: user }} />
            : tab === 'saved' ? <Later key="saved" load={saved} with={{ handle: user.handle }} />
            : tab === 'collections' ? <Sets handle={user.handle} name={user.name} />
            : own && !tab ? <>
              <Later key="drivers" quiet load={theirs} with={{ at: undefined }} />
              <Later key="tracks" quiet load={mine} with={{ handle: user.handle }} />
              <Later quiet key="analyses" load={analyses} with={{ handle: user.handle, title: 'Your comparisons', most: 3 }} />
              <Later quiet key="own" load={own1} with={{}} />
              <Later quiet load={friends} with={{}} />
              {front.error ? <Failed line={front.error} retry={front.retry} /> : front.data && (!best || best.demo) ? <Laps handle={user.handle} front={front.data} turn={turn} own name={user.name} /> : null}
            </>
            : front.error ? <Failed line={front.error} retry={front.retry} /> : <Laps key={own ? 'laps' : `${tab}`} handle={user.handle} front={front.data} turn={turn} own={own} film={tab === 'videos'} name={user.name} />}
        </section>
        {own || tab ? null : <Later quiet key={`analyses ${user.handle}`} load={analyses} with={{ handle: user.handle, title: 'Comparisons' }} />}</>}
    </div>
  )
}

export function Me(props: { tab?: MeTab }) {
  const me = useAsync(async () => { const is = await api.me(); mineIs(is?.handle); return { is } }, [], 'still')
  if (me.error) return <Failed line={me.error} retry={me.retry} />
  // Nobody signed in is an answer; until there is one, a form would be taken away again with what was typed in it (WEB-137).
  if (!me.data && props.tab === 'privacy') return <div class="set-wait" aria-busy="true" aria-label="Loading the settings"><Skeleton w={140} h={30} /><Skeleton h={88} radius={18} /><Skeleton w={120} h={24} /><Skeleton h={290} radius={18} /><Skeleton w={90} h={24} /><Skeleton h={420} radius={18} /></div>
  if (!me.data) return <div class="pf" aria-busy="true" aria-label="Loading the profile"><Skeleton class="pf-cover" /><Waiting /></div>
  const { is } = me.data
  if (props.tab === 'privacy') return <Later key="settings" load={settings} with={{ me: is, onOut: me.retry }} />
  if (is) return <Profile key={is.handle} handle={is.handle} onMe={me.retry} tab={props.tab} />
  return (
    <div class="pf-new">
      <Heading title="Your profile" class="k-title" />
      {import.meta.env.VITE_ONLINE ? null : <p class="k-meta">Kept in this browser. No password, no account.</p>}
      <Later quiet load={friends} with={{}} />
      <ProfileForm user={null} onDone={() => { me.retry(); toast('Welcome') }} />
    </div>
  )
}
