// A driver's page, and one's own (WEB-98; anew in WEB-216, design.md §4.5): their best lap behind, the face, what they have done, and their laps
// as pictures. Accounts are not connected: "Me" is a profile kept in this browser, with no password.
import { lapLevel } from '../compare/level'
import { useState } from 'preact/hooks'
import { useLive } from '../community/use'
import { stories, STORIES } from '../community/api/stories'
import { reader } from '../community/reader'
import { collections, COLLECTIONS } from '../community/api/collections'
import { startThread } from '../community/api/messages'
import { TrackPic } from '../boards/TrackPic'
import { BadgeRow } from '../badges/BadgeRow'
import { lapTime } from '../app/format'
import { Avatar } from '../kit/Avatar'
import { Chip, Empty, Skeleton } from '../kit/controls'
import { Icon, type IconName } from '../kit/Icon'
import { DeltaPill } from '../kit/marks'
import { openSheet, SheetRow } from '../kit/Sheet'
import { toast } from '../kit/toast'
import { TrackArt } from '../kit/TrackArt'
import { api } from './api'
import { CollectionCard } from './CollectionList'
import type { LapPost, UserProfile } from './contracts'
import { nearest, type Apart } from './discover'
import { openEditProfile, ProfileForm } from './EditProfile'
import { Dusk, First } from './First'
import { hasRecordings } from './hasRecordings'
import { Follow } from './Follow'
import { byFile } from '../friends/names'
import { standing } from './gone'
import { More } from './grow'
import { refreshFeed } from './kept'
import './profile.css'
import { to, type MeTab, type UserTab } from './routes'
import { shareALap } from './shareALap'
import { Grid, Pic, Tile, Waiting } from './Tile'
import { Failed, Heading, Later, failed, plural, useAsync } from './ui'

const own1 = () => import('./OwnRecordings').then((m) => ({ default: m.OwnRecordings })), own2 = () => import('./OwnRecordings').then((m) => ({ default: m.OwnLaps }))
const myClubs = () => import('../clubs/MyClubs')
const friends = () => import('../friends/Mine')
const teachers = () => import('./Teachers'), analyses = () => import('../analyses/List'), kept = () => import('../stories/Highlights'), progress = () => import('./Progress'), goals = () => import('./Goals'), saved = () => import('./Saved'), settings = () => import('./Settings')
const GRID = [undefined, 'Laps', 'squares-four'] as const, VIDEOS = ['videos', 'Videos', 'video-camera'] as const, PROGRESS = ['progress', 'Progress', 'chart-line'] as const
const MINE: readonly (readonly [MeTab | undefined, string, IconName])[] = [GRID, VIDEOS, PROGRESS, ['goals', 'Goals', 'flag-checkered'], ['saved', 'Saved', 'bookmark-simple']]
const THEIRS: readonly (readonly [UserTab | undefined, string, IconName])[] = [GRID, VIDEOS, PROGRESS, ['collections', 'Collections', 'bookmark-simple']]
const STEP = 60

const WIDE = matchMedia('(min-width: 768px)')
/** All of a driver's laps, newest first: the tracks, the videos and the cover are found among them. */
async function lapsOf(handle: string): Promise<LapPost[]> {
  const all: LapPost[] = []
  for (let next: string | null = null, n = 0; n < 50; n++) {
    const p = await api.userLaps(handle, next, 100)   // in pages of 8 a season was 38 questions, one after another (WEB-257)
    all.push(...p.items)
    if (!(next = p.next)) break
  }
  return all
}
/** The lap nearest its record: what stands behind their name. */
const finest = (laps: readonly LapPost[]): LapPost | undefined => [...laps].sort((a, b) => (a.toRecordS ?? 1e3) / a.lapTimeS - (b.toRecordS ?? 1e3) / b.lapTimeS || b.createdAt - a.createdAt)[0]
/** What Compare opens on a driver's page: the two of us where we are nearest, else their best lap and what is best beside it. */
async function pairFor(apart: Apart | null, best: LapPost | undefined): Promise<string | null> {
  if (apart) return to.compare(apart.b.id, apart.a.id)
  return best ? to.compare(best.id) : null   // the studio finds the lap that says most beside it (storeLaps.ts besides)
}

const year = () => String(new Date().getFullYear())
/** The rest of one's own page: duels and the recaps (WEB-221). */
const mine = () => void openSheet({ title: 'More' }, (close) => (
  <>
    {([['Duels', 'flag-checkered', to.duels()], ['This month', 'chart-line', to.recap(`${year()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`)], ['Season', 'trophy', to.recap(year())]] as const).map(([title, icon, href]) => <SheetRow key={title} icon={<Icon name={icon} />} title={title} onClick={() => { close(); location.hash = href }} />)}
  </>
))
function Actions(props: { p: UserProfile; set: (p: UserProfile) => void; again: () => void; apart: Apart | null; best?: LapPost }) {
  const { p, set, again } = props, { user } = p, bad = (e: unknown) => toast(failed(e), { bad: true })
  const more = (e: MouseEvent) => {
    const from = e.currentTarget as HTMLElement
    void openSheet({ title: user.name }, (close) => (
      <>
        <SheetRow icon={<Icon name="push-pin" />} title={p.rival ? 'Unpin as rival' : 'Pin as rival'} line="Activity tells you when they beat you" onClick={() => { close(); api.rival(user.handle, !p.rival).then((q) => { set(q); toast(q.rival ? `${user.name} is your rival` : 'Unpinned') }, bad) }} />
        {props.best?.source ? null : <SheetRow icon={<Icon name="flag-checkered" />} title="Challenge to a duel" onClick={() => { close(); setTimeout(() => void import('../duels/DuelForm').then((m) => m.openDuelForm({ handle: user.handle })), 200) }} />}
        <SheetRow icon={<Icon name="trophy" />} title="Head to head" line="Every track you share" onClick={() => { close(); void api.me().then((me) => (location.hash = to.versus(me?.handle ?? 'you', user.handle))) }} />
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
      <button type="button" class={`k-btn small ${byFile(user) ? 'primary' : ''}`} onClick={() => void pairFor(props.apart, props.best).then((href) => { if (href) location.hash = href; else toast(`${user.name} has no lap to compare yet`) })}><Icon name="square-split-horizontal" size={18} />Compare</button>
      {props.best?.source ? <button type="button" class="k-btn small" onClick={(e) => send(e.currentTarget)}>Send my lap</button>
        : <button type="button" class="k-btn small" onClick={() => startThread([user.handle]).then((t) => (location.hash = to.messages(t.id)), bad)}>Message</button>}
      <button type="button" class="k-btn small icon" aria-label={`More about ${user.name}`} onClick={more}><Icon name="dots-three" size={20} /></button>
    </div>
  )
}

/** "You are 0.412 s apart at Quillmere Park": the way into the comparison. */
function Between(props: { apart: Apart }) {
  const { apart: { track, vehicleClass, a, b, byS, level } } = props
  return (
    <a class="pf-apart" href={to.compare(b.id, a.id)}>
      <span class="pf-apart-art"><TrackArt line={b.trace} /></span>
      <span class="pf-apart-what"><b>{level ? 'You are level' : `You are ${Math.abs(byS).toFixed(3)} s apart`} at {track.name}</b>
        <span class="k-meta">{lapTime(a.lapTimeS)} to {lapTime(b.lapTimeS)} · {vehicleClass}</span></span>
      <DeltaPill s={byS} level={lapLevel(a, b)} /><Icon name="caret-right" size={18} />
    </a>
  )
}

function Laps(props: { laps: LapPost[]; track: string | null; clear: () => void; own: boolean; film?: boolean; name: string }) {
  const [n, grow] = useState(STEP), { track, own, film } = props
  const laps = props.laps.filter((p) => (!track || p.track.id === track) && (!film || p.media?.state === 'ready'))
  return (
    <>
      {track ? <div class="k-chips pf-by"><Chip on onClick={props.clear} label="Show every track">{props.laps.find((p) => p.track.id === track)?.track.name}<Icon name="x" size={16} /></Chip><span class="k-meta">{plural(laps.length, film ? 'video' : 'lap')}</span></div> : null}
      {laps.length ? <Grid label={film ? 'Videos' : 'Laps'}>{laps.slice(0, n).map((p) => <Tile key={p.id} post={p} />)}</Grid>
        : own && !film && !props.laps.length && !hasRecordings() ? <><First bare title="Your laps go here" line="Add a video, then share the lap you like." /><Lively /></>
        : own ? <Empty icon={film ? 'video-camera' : 'flag-checkered'} title={film ? 'No lap with video yet' : 'Nothing shared yet'} action={{ label: 'Share a lap', onClick: shareALap }} />
          : <Empty icon={film ? 'video-camera' : 'flag-checkered'} title={film ? 'No videos yet' : `${props.name} has shared nothing yet`} />}
      {n < laps.length ? <More more={() => grow(n + STEP)} /> : null}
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
  const p = useAsync(() => api.user(handle), [handle]), laps = useAsync(() => lapsOf(handle), [handle]), [track, setTrack] = useState<string | null>(null)
  const apart = useAsync(async () => { const me = own ? null : await api.me(); const r = await reader(); return { sample: !import.meta.env.VITE_ONLINE && r.sample(r.byHandle(handle)?.id ?? r.id), of: me && me.handle !== handle ? nearest((await api.versus(me.handle, handle)).tracks) : null } }, [handle])
  const rings = useLive(async () => (await stories()).find((s) => s.author.handle === handle) ?? null, [handle], STORIES)
  if (p.error) return <Failed line={p.error} retry={p.code === 'not-found' ? undefined : p.retry} />
  if (!p.data) return <div class="pf" aria-busy="true" aria-label="Loading the profile"><Skeleton class="pf-cover" /><Waiting /></div>
  const { user, isMe, stats, followers, homeTrack, muted, blocked } = p.data, all = laps.data ?? [], best = finest(all)
  const again = () => { refreshFeed(); standing(() => api.user(handle)).then(p.set, p.retry); laps.retry() }
  const base = own ? '#/me' : to.user(user.handle), tracks = [...new Map(all.map((l) => [l.track.id, l])).keys()].map((id) => { const here = all.filter((l) => l.track.id === id); return here.reduce((b, l) => (l.lapTimeS < b.lapTimeS ? l : b)) })
  const line = [user.vehicleClass, user.kart, homeTrack?.name].filter(Boolean)
  const show = (id: string) => { setTrack(track === id ? null : id); if (tab && tab !== 'videos') location.hash = base }
  return (
    <div class="pf">
      <header class="pf-head">
        <div class="pf-cover" data-theme="dark">{best ? <Pic post={best} ratio={WIDE.matches ? '3:1' : '16:9'} run /> : null}{best ? <span class="pf-line"><TrackArt line={best.trace} bare run /></span> : own && laps.data ? <><Dusk />{import.meta.env.VITE_ONLINE ? null : <span class="k-chip tag fst-tag">Sample</span>}</> : null}</div>
        {own ? <div class="pf-tools" data-theme="dark"><a class="k-icon-btn on-media" href="#/library" aria-label="Library"><Icon name="folder-open" size={20} /></a><a class="k-icon-btn on-media" href="#/me?privacy" aria-label="Settings"><Icon name="gear-six" size={20} /></a></div> : null}
        {rings.data ? <a class="pf-face" href={to.stories(user.handle)} aria-label={`${user.name}'s hot laps`}><Avatar user={user} size={150} ring={rings.data.unseen ? 'new' : 'seen'} /></a> : <div class="pf-face"><Avatar user={user} size={150} /></div>}
        <div class="pf-id">
          <Heading title={user.name} class="k-title" />
          <p class="k-meta">@{user.handle}{muted || blocked ? <span class="k-chip tag">{blocked ? 'Blocked' : 'Muted'}</span> : null}{apart.data?.sample ? <span class="k-chip tag" title="An invented driver">Sample</span> : null}</p>
          {user.bio ? <p class="pf-bio">{user.bio}</p> : null}
          {line.length ? <p class="k-meta">{line.map((x, i) => <span key={i}>{i ? ' · ' : ''}{x === homeTrack?.name ? <a href={to.track(homeTrack!.id)}>{x}</a> : x}</span>)}</p> : null}
        </div>
        <dl class="pf-stats">{own && hasRecordings() ? <Later quiet load={own2} with={{}} /> : null}{([[own ? 'Shared' : stats.laps === 1 ? 'Lap' : 'Laps', stats.laps], [followers === 1 ? 'Follower' : 'Followers', followers], [stats.records === 1 ? 'Record' : 'Records', stats.records]] as const).filter(([k]) => !byFile(user) || !k.startsWith('Follower')).map(([k, v]) => <div key={k}><dd>{v}</dd><dt>{k}</dt></div>)}</dl>
        <div class="pf-do">{own ? <div class="pf-acts"><button type="button" class="k-btn small" onClick={() => openEditProfile(user, () => { props.onMe!(); again() })}>Edit profile</button>{all.length || hasRecordings() ? <button type="button" class="k-btn small" onClick={shareALap}><Icon name="plus" size={18} />Share a lap</button> : null}<button type="button" class="k-btn small icon" aria-label="More" onClick={mine}><Icon name="dots-three" size={20} /></button></div>
          : isMe ? <div class="pf-acts"><a class="k-btn small" href="#/me">This is you</a></div> : <Actions p={p.data} set={p.set} again={again} apart={apart.data?.of ?? null} best={best} />}</div>
      </header>
      {blocked ? <Empty icon="eye-slash" title={`You blocked ${user.name}`} line="Neither of you sees the other's laps or comments." /> : <>
        {apart.data?.of ? <Between apart={apart.data.of} /> : null}
        <Later key={`kept ${user.handle}`} quiet load={kept} with={{ handle: user.handle }} />
        <div class="pf-row"><BadgeRow handle={user.handle} name={user.name} />{own ? <Later quiet load={myClubs} with={{}} /> : null}
        {tracks.length > 1 ? (
          <div class="pf-high" role="group" aria-label="Tracks">
            {tracks.map((l) => <button key={l.track.id} type="button" aria-pressed={track === l.track.id} aria-label={`${l.track.name}: best ${lapTime(l.lapTimeS)}`} onClick={() => show(l.track.id)}><span class="pf-circle"><TrackPic track={l.track} lap={l} line={l.trace} ratio="1:1" /></span><span>{l.track.name}</span></button>)}
          </div>
        ) : null}</div>
        {own && !tab ? <Later quiet load={friends} with={{}} /> : null}
        <nav class="pf-tabs" aria-label={own ? 'My page' : `${user.name}'s page`}>
          {(own ? MINE : THEIRS).map(([t, name, icon]) => <a key={name} href={t ? `${base}?${t}` : base} aria-current={tab === t ? 'page' : undefined} aria-label={name} title={name}><Icon name={icon} size={24} fill={tab === t} /><span>{name}</span></a>)}
        </nav>
        <section class="pf-body" aria-label={(own ? MINE : THEIRS).find(([t]) => t === tab)?.[1] ?? 'Laps'}>
          {tab === 'progress' ? <Later key="progress" load={progress} with={{ handle: user.handle, name: isMe ? null : user.name }} />
            : tab === 'goals' ? <Later key="goals" load={goals} with={{ me: user }} />
            : tab === 'saved' ? <Later key="saved" load={saved} with={{ handle: user.handle }} />
            : tab === 'collections' ? <Sets handle={user.handle} name={user.name} />
            : <>{own && !tab ? <Later quiet key="own" load={own1} with={{}} /> : null}{laps.error ? <Failed line={laps.error} retry={laps.retry} /> : !laps.data ? <Waiting /> : <Laps key={`${tab} ${track}`} laps={all} track={track} clear={() => setTrack(null)} own={own} film={tab === 'videos'} name={user.name} />}</>}
        </section>
        {own && !tab && all.length ? <Later quiet key="teachers" load={teachers} with={{}} /> : null}
        {tab ? null : <Later quiet key={`analyses ${user.handle}`} load={analyses} with={{ handle: user.handle, title: 'Comparisons' }} />}</>}
    </div>
  )
}

export function Me(props: { tab?: MeTab }) {
  const me = useAsync(async () => ({ is: await api.me() }), [], 'still')
  if (me.error) return <Failed line={me.error} retry={me.retry} />
  // Nobody signed in is an answer; until there is one, a form would be taken away again with what was typed in it (WEB-137).
  if (!me.data && props.tab === 'privacy') return <div class="set-wait" aria-busy="true" aria-label="Loading the settings"><Skeleton w={140} h={30} /><Skeleton h={88} radius={18} /><Skeleton w={120} h={24} /><Skeleton h={290} radius={18} /><Skeleton w={90} h={24} /><Skeleton h={420} radius={18} /></div>
  if (!me.data) return <div class="pf" aria-busy="true" aria-label="Loading the profile"><Skeleton class="pf-cover" /><Waiting /></div>
  const { is } = me.data
  if (props.tab === 'privacy') return <Later key="settings" load={settings} with={{ me: is, onOut: me.retry }} />
  if (is) return <Profile key={is.handle} handle={is.handle} onMe={me.retry} tab={props.tab} />
  return (
    <div class="pf-new">
      <Heading title="Your profile" class="k-title" /><a class="k-icon-btn" href="#/me?privacy" aria-label="Settings"><Icon name="gear-six" size={22} /></a>
      {import.meta.env.VITE_ONLINE ? null : <p class="k-meta">Kept in this browser. No password, no account.</p>}
      <Later quiet load={friends} with={{}} />
      <ProfileForm user={null} onDone={() => { me.retry(); toast('Welcome') }} />
    </div>
  )
}
