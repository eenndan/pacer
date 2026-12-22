// `SocialApi` answered inside this browser (WEB-98): the synthetic world (synthetic.ts) under this
// profile's own records in IndexedDB. No request is ever made; nothing leaves the machine. Every
// call reads the store afresh, so two tabs agree and a reload shows what was kept.
//
// `?social-latency=MS` delays every answer, to look at the loading states; 0 without it. `?social-scale=N` makes the
// sample world N laps long (WEB-114): what a feed of 500 costs, or how an empty one looks.

import { get, getAll, write } from '../store/db'
import { LOCK, claim, isMaking, release, tell } from './clipState'
import { SAMPLE_FPS, SAMPLE_H, SAMPLE_W, clipFile, removeClip, sampleFrames } from './clipStore'
import {
  type ActivityItem, type ActivityPage,
  CAPTION_MAX, COMMENT_MAX, CONDITIONS, HANDLE_RE, KART_MAX, SESSION_LAPS_MAX, SocialError, VEHICLE_CLASSES, VISIBILITIES, type Comment, type FeedPage, type FeedQuery, type LapFiles, type SharedLap,
  type ClipFigures, type LapMedia, type LapPost, type LapTelemetry, type LeaderboardEntry, type LeaderboardFilters, type MediaUpdate, type ProfileDraft, type SearchResults, type SessionLaps, type ShareDraft, type SocialApi,
  type Explore, type LapClock, type Regular, type VehicleClass, type Versus, type Track, type TrackPage, type TrackRecords, type User, type UserProfile,
} from './contracts'
import { itemsOf, trickle, type Reactions } from './reactions'
import { feedOf, honoursOf, matches, pageOf, rankLaps, recordBook, sectorsOf } from './maths'
import { POSTS, SEED, type World, worldInSteps } from './synthetic'

const PAGE = 8
const ME = 'me'

// The records of the `social` store; the id's prefix is the kind.
type Rec =
  | { id: 'profile'; user: User | null }                     // null: signed out
  | { id: `post:${string}`; post: KeptPost }
  | { id: `track:${string}`; track: Track }
  | { id: `like:${string}` }
  | { id: `follow:${string}` }
  | { id: `saved:${string}`; savedAt: number }
  | { id: `comment:${string}`; comment: Omit<Comment, 'author'> }
  | { id: 'seen'; at: number }                                // how far Activity was read
  | { id: `~tele:${string}`; telemetry: LapTelemetry }
/** `~` sorts after every other kind: a lap's telemetry (~30 KB) is read by its own id, never with the rest. */
const BUT_TELEMETRY = '~'

type KeptPost = Omit<LapPost, 'author' | 'track' | 'likeCount' | 'commentCount' | 'likedByMe' | 'media'> & { trackId: string; media?: KeptMedia; by?: User }   // by: whose it is, when it came in a file
/** The clip and its poster are files in OPFS (clipStore.ts); the record has their figures only. */
interface KeptMedia { state: LapMedia['state']; line?: string; poster?: boolean; video?: ClipFigures }

/** The sample laps with a video: the quickest few drivers' at each track, so the record is one of them and
 *  there is another to watch beside it. A list says they have one; it is made when one is opened. */
const FILMED = 2
const LISTED: LapMedia = { state: 'ready', posterUrl: null, video: null }
const canFilm = (): boolean => typeof VideoEncoder !== 'undefined' && typeof OffscreenCanvas !== 'undefined' && !!navigator.storage?.getDirectory

const TRACK_NAME_MAX = 60
const ms = (s: number) => Math.round(s * 1000)
/** A session as it is kept: only what the contract names, times to the ms; null when it is not one. */
function sessionOf({ bestN, laps }: SessionLaps, lapTimeS: number): SessionLaps | null {
  if (laps.length < 2 || laps.length > SESSION_LAPS_MAX) return null
  if (!laps.every((l, i) => Number.isInteger(l.n) && l.n > (laps[i - 1]?.n ?? 0) && l.timeS > 0 && Number.isFinite(l.timeS)
    && (!l.sectorsS || (l.sectorsS.length === 3 && l.sectorsS.reduce((a, s) => a + ms(s), 0) === ms(l.timeS))))) return null
  if (ms(laps.find((l) => l.n === bestN)?.timeS ?? 0) !== ms(lapTimeS)) return null
  return { bestN, laps: laps.map(({ n, timeS, sectorsS, off }) => ({ n, timeS: ms(timeS) / 1000, ...(sectorsS ? { sectorsS } : {}), ...(off ? { off } : {}) })) }
}

const discover = () => import('./discover')

const STOPPED = "The video wasn't finished: the page was closed."

/** Until it is edited, everyone is "You": nothing asks for a name before a like or a share. */
const GUEST: User = { id: ME, handle: 'you', name: 'You', avatarSeed: 7, homeTrackId: null, bio: '' }

interface State {
  me: User | null
  tracks: Track[]
  /** Newest first, the counts and likedByMe this browser's own. */
  posts: LapPost[]
  /** The drivers of the laps that came in files (WEB-115): there as long as one of their laps is. */
  friends: User[]
  comments: Comment[]
  follows: Set<string>
  /** The laps on the shelf, and since when. */
  saved: Map<string, number>
  /** What the sample drivers did about this browser's laps (reactions.ts). */
  done: Reactions
  seenAt: number
}

/** A page of rows that are newest first by `at`, then by id downwards. The cursor is the place of the last row shown,
 *  which stands when the row itself has gone. */
function pageAfter<T extends { id: string }>(all: T[], at: (x: T) => number, cursor: string | null | undefined, size: number): { items: T[]; next: string | null } {
  const [t, ...id] = (cursor ?? '').split(':'), last = id.join(':')
  const from = cursor ? all.findIndex((x) => at(x) < +t! || (at(x) === +t! && x.id < last)) : 0
  const items = from < 0 ? [] : all.slice(from, from + size), end = items[size - 1]
  return { items, next: end && from + size < all.length ? `${at(end)}:${end.id}` : null }
}

/** Runs a generator to its end in slices shorter than a frame, and not at all while a dropped recording is
 *  being read (WEB-102): the laps on Home can wait, the first lap time cannot. */
const SLICE_MS = 5
async function inSlices<T>(g: Generator<void, T>): Promise<T> {
  for (;;) {
    while (document.body.classList.contains('acked')) await new Promise((r) => setTimeout(r, 100))
    const end = performance.now() + SLICE_MS
    do {
      const s = g.next()
      if (s.done) return s.value
    } while (performance.now() < end)
    await new Promise((r) => setTimeout(r))
  }
}

export class LocalApi implements SocialApi {
  private readonly latencyMs: number
  private making: Promise<World> | null = null
  private world: World | null = null
  /** The sample laps in full, each computed when it is opened. */
  private readonly full = new Map<string, () => LapTelemetry>()
  /** Object URLs of a post's files, made once each: they hold no bytes, and an <img> or <video> reads
   *  from them by range. */
  private readonly urls = new Map<string, Partial<Record<'jpg' | 'mp4', string>>>()
  /** The sample laps that have a video (WEB-105), each with the line of a try that failed. */
  private readonly filmed = new Map<string, string>()
  private readonly count: number
  constructor(latencyMs = 0, count = POSTS) {
    this.latencyMs = latencyMs
    this.count = count
  }

  // ---- the store ---------------------------------------------------------------------------------

  private async state(): Promise<State> {
    if (this.latencyMs) await new Promise((r) => setTimeout(r, this.latencyMs))
    const w = (this.world = await (this.making ??= inSlices(worldInSteps(SEED, this.full, this.count))))
    if (!this.filmed.size && canFilm()) for (const t of w.tracks) {
      for (const e of rankLaps(w.posts.filter((p) => p.track.id === t.id)).slice(0, FILMED)) this.filmed.set(e.post.id, '')
    }
    // Storage off (a private window, say): the sample content still reads; only writes fail.
    const recs = await getAll<Rec>('social', IDBKeyRange.upperBound(BUT_TELEMETRY)).catch(() => [] as Rec[])
    let me: User | null = GUEST, seenAt = 0
    const tracks = [...w.tracks], own: Extract<Rec, { post: unknown }>[] = [], comments = [...w.comments]
    const likes = new Set<string>(), follows = new Set<string>(), saved = new Map<string, number>(), said: Omit<Comment, 'author'>[] = []
    for (const r of recs) {
      if ('user' in r) me = r.user
      else if ('post' in r) own.push(r)
      else if ('track' in r) tracks.push(r.track)
      else if (r.id === 'seen') seenAt = r.at   // by its id: mine.ts keeps an `at` too, a track's
      else if ('savedAt' in r) saved.set(r.id.slice(6), r.savedAt)
      else if ('comment' in r) said.push(r.comment)
      else if (r.id.startsWith('like:')) likes.add(r.id.slice(5))
      else if (r.id.startsWith('follow:')) follows.add(r.id.slice(7))
    }
    // Signed out, this browser's own laps and comments stay, under the default name.
    const author = me ?? GUEST
    for (const c of said) comments.push({ ...c, author })
    const media = await this.mediaOf(own.map((r) => r.post))
    const kept = own.flatMap(({ post: { trackId, media: _, by, ...p } }): LapPost[] => {
      const t = tracks.find((k) => k.id === trackId)
      return t ? [{ ...p, author: by ?? author, track: { id: t.id, name: t.name, country: t.country, lengthM: t.lengthM }, likeCount: 0, commentCount: 0, likedByMe: false,
        ...(media.has(p.id) ? { media: media.get(p.id)! } : {}) }] : []
    })
    const mine = kept.filter((p) => !p.source), friends = [...new Map(kept.filter((p) => p.source).map((p) => [p.author.id, p.author])).values()]
    const done = trickle(mine, w.posts, w.users, Date.now()), added = new Map<string, number>(), liked = new Map<string, number>()
    comments.push(...done.comments)
    for (const c of [...said, ...done.comments]) added.set(c.postId, (added.get(c.postId) ?? 0) + 1)
    for (const l of done.likes) liked.set(l.postId, (liked.get(l.postId) ?? 0) + 1)
    comments.forEach((c, i) => { if (c.author !== author) comments[i] = { ...c, sample: true } })
    const posts = [...kept, ...done.laps, ...w.posts].map((p) => ({ ...p, ...(this.filmed.has(p.id) ? { media: LISTED } : {}), likedByMe: likes.has(p.id), savedByMe: saved.has(p.id),
      likeCount: p.likeCount + (liked.get(p.id) ?? 0) + (likes.has(p.id) ? 1 : 0), commentCount: p.commentCount + (added.get(p.id) ?? 0) }))
    posts.sort((a, b) => b.createdAt - a.createdAt || (a.id < b.id ? 1 : -1))
    const { honours, book } = honoursOf(posts)
    for (const p of posts as LapPost[]) {
      if (honours.has(p.id)) p.honour = honours.get(p.id)!
      p.toRecordS = (ms(p.lapTimeS) - ms(book.get(`${p.track.id}|${p.vehicleClass}`)![0]!.lap.lapTimeS)) / 1000
    }
    return { me, tracks, posts, friends, comments, follows, saved, done, seenAt }
  }

  private async mediaOf(posts: KeptPost[]): Promise<Map<string, LapMedia>> {
    const with_ = posts.filter((p) => p.media)
    // A clip is being made in this page, or in another (which then holds its lock); otherwise the page
    // that was making it is gone.
    const held = with_.some((p) => p.media!.state === 'preparing' && !isMaking(p.id))
      ? new Set((await navigator.locks?.query().catch(() => null))?.held?.map((l) => l.name)) : null
    return new Map(await Promise.all(with_.map(async ({ id, media }): Promise<[string, LapMedia]> => {
      const { state, line, poster, video } = media!
      const posterUrl = poster ? await this.url(id, 'jpg') : null
      const failed = (why?: string): LapMedia => ({ state: 'failed', line: why, posterUrl, video: null })
      if (state === 'failed') return [id, failed(line)]
      if (state === 'preparing') return [id, isMaking(id) || held?.has(LOCK + id) ? { state, posterUrl, video: null } : failed(STOPPED)]
      const url = await this.url(id, 'mp4')
      return [id, url && video ? { state, posterUrl, video: { ...video, url } } : failed("The video isn't in this browser's storage any more.")]
    })))
  }

  private async url(id: string, ext: 'jpg' | 'mp4'): Promise<string | null> {
    const kept = this.urls.get(id) ?? {}
    if (!kept[ext]) {
      const f = await clipFile(id, ext).then((h) => h.getFile()).catch(() => null)
      if (!f?.size) return null
      const now = this.urls.get(id) ?? {}
      // Asked twice at once: the first answer stands, or a player's address would change under it.
      this.urls.set(id, Object.assign(now, { [ext]: now[ext] ?? URL.createObjectURL(f) }))
    }
    return this.urls.get(id)![ext]!
  }
  private forget(id: string, ext: 'jpg' | 'mp4'): void {
    const u = this.urls.get(id)
    if (u?.[ext]) URL.revokeObjectURL(u[ext]!)
    if (u) delete u[ext]
  }

  private async keep(ops: { put?: Rec; del?: string; edit?: [string, (was: never) => Rec] }[]): Promise<void> {
    try {
      await write(ops.map((o) => ({ store: 'social' as const, ...o })))
    } catch (e) {
      this.notKept(e)
    }
  }
  private notKept(e: unknown): never {
    console.warn('[social] not saved:', e)
    throw new SocialError('unavailable', "This browser wouldn't save that — its storage is full or switched off.")
  }

  /** `or`: what may be done all the same. */
  private async signedIn(or?: (s: State) => boolean): Promise<State & { me: User }> {
    const s = await this.state()
    if (!s.me && !or?.(s)) throw new SocialError('signed-out', 'Set up your local profile first.')
    return s as State & { me: User }
  }

  private page(posts: LapPost[], cursor?: string | null): FeedPage {
    return pageOf(posts, cursor, PAGE)
  }

  private find(s: State, id: string): LapPost {
    const p = s.posts.find((q) => q.id === id)
    if (!p) throw new SocialError('not-found', "That lap isn't here any more.")
    return p
  }

  private userOf(s: State, handle: string): User {
    // Signed out, this browser's own laps stay under the default name (state()), and so does their driver's page.
    const own = s.me ?? GUEST, u = own.handle === handle ? own : [...this.world!.users, ...s.friends].find((v) => v.handle === handle)
    if (!u) throw new SocialError('not-found', `Nobody here is called @${handle}.`)
    return u
  }

  // ---- reads -------------------------------------------------------------------------------------

  async feed(cursor?: string | null, q: FeedQuery = {}): Promise<FeedPage> {
    const s = await this.state()
    // The record a lap is measured by is everyone's, so the scope comes last.
    const rows = feedOf(s.posts, q)
    const page = this.page(q.scope === 'following' ? rows.filter((p) => s.me && s.follows.has(p.author.id)) : rows, cursor)
    // A sample lap's video that was made before is there to be previewed (WEB-114); a list makes none.
    await Promise.all(page.items.map(async (p) => {
      const url = this.filmed.has(p.id) && !isMaking(p.id) ? await this.url(p.id, 'mp4') : null
      if (url) p.media = this.sampleClip(p, url)
    }))
    return page
  }

  async search(text: string): Promise<SearchResults> {
    const s = await this.state()
    const find = <T,>(all: T[], words: (x: T) => string[], name: (x: T) => string): T[] =>
      all.map((x) => [x, Math.max(...words(x).map((w) => matches(w, text)))] as const).filter(([, m]) => m)
        .sort((a, b) => b[1] - a[1] || name(a[0]).localeCompare(name(b[0]))).map(([x]) => x)
    const people = [...(s.me ? [s.me] : []), ...s.friends, ...this.world!.users]
    return { drivers: find(people, (u) => [u.name, u.handle], (u) => u.name).map((u) => this.profile(s, u)),
      tracks: find(s.tracks, (t) => [t.name, t.country], (t) => t.name).map((t) => this.trackPage(s, t)) }
  }

  private happened(s: State): ActivityItem[] {
    return s.me ? itemsOf(ME, s.posts, s.comments, s.done.likes, s.done.follows, (u) => this.world!.users.includes(u)) : []
  }
  async activity(cursor?: string | null): Promise<ActivityPage> {
    const s = await this.state()
    return { ...pageAfter(this.happened(s), (i) => i.at, cursor, 20), seenAt: s.seenAt }
  }
  async unread(): Promise<number> {
    const s = await this.state()
    return this.happened(s).filter((i) => i.at > s.seenAt).length
  }
  async seen(at: number): Promise<void> {
    if (at > (await this.state()).seenAt) await this.keep([{ put: { id: 'seen', at } }])
  }

  async records(): Promise<LapPost[]> {
    const s = await this.state()
    return s.tracks.map((t) => rankLaps(s.posts.filter((p) => p.track.id === t.id))[0]?.post)
      .filter((p): p is LapPost => !!p).sort((a, b) => a.track.name.localeCompare(b.track.name))
  }

  async recordBook(trackId?: string): Promise<TrackRecords[]> {
    const { posts } = await this.state()
    return recordBook(trackId === undefined ? posts : posts.filter((p) => p.track.id === trackId))
  }

  async tracks(): Promise<Track[]> {
    return (await this.state()).tracks.sort((a, b) => a.name.localeCompare(b.name))
  }

  async track(id: string): Promise<TrackPage> {
    const s = await this.state()
    const track = s.tracks.find((t) => t.id === id)
    if (!track) throw new SocialError('not-found', "That track isn't here.")
    return this.trackPage(s, track)
  }

  async trackPages(): Promise<TrackPage[]> {
    const s = await this.state()
    return s.tracks.sort((a, b) => a.name.localeCompare(b.name)).map((t) => this.trackPage(s, t))
  }

  private trackPage(s: State, track: Track): TrackPage {
    const posts = s.posts.filter((p) => p.track.id === track.id), ranked = rankLaps(posts)
    const has = new Set(posts.map((p) => p.vehicleClass))
    return { track, record: ranked[0]?.post ?? null, laps: posts.length, drivers: ranked.length, classes: VEHICLE_CLASSES.filter((c) => has.has(c)), mine: !!s.me && !this.world!.tracks.some((t) => t.id === track.id) }
  }

  async trackLaps(id: string, cursor?: string | null): Promise<FeedPage> {
    return this.page((await this.state()).posts.filter((p) => p.track.id === id), cursor)
  }

  async leaderboard(trackId: string, filters: LeaderboardFilters = {}): Promise<LeaderboardEntry[]> {
    const { vehicleClass, conditions, since } = filters
    return rankLaps(feedOf((await this.state()).posts, { trackId, conditions, since }), vehicleClass)
  }

  // WEB-112. How these are counted is in a chunk of its own (discover.ts): Home, which this one is of, has no use for it.
  async regulars(trackId: string): Promise<Regular[]> {
    const s = await this.state()
    return (await discover()).regularsOf(s.posts.filter((p) => p.track.id === trackId))
  }

  async lapClocks(trackId: string, vehicleClass: VehicleClass): Promise<LapClock[]> {
    const s = await this.state(), laps = s.posts.filter((p) => p.track.id === trackId && p.vehicleClass === vehicleClass).reverse()
    return Promise.all(laps.map(async ({ id, author, lapTimeS, createdAt, trace }) => ({ id, author, lapTimeS, createdAt, t: (await this.whole(id) ?? trace).t })))
  }

  async versus(handleA: string, handleB: string): Promise<Versus> {
    const s = await this.state(), a = this.userOf(s, handleA), b = this.userOf(s, handleB)
    if (a.id === b.id) throw new SocialError('invalid', 'Pick two different drivers.')
    return { a: this.profile(s, a), b: this.profile(s, b), tracks: (await discover()).sharedTracks(s.posts, a.id, b.id) }
  }

  async explore(): Promise<Explore> {
    const s = await this.state(), { saves, users } = this.world!
    return (await discover()).exploreOf({ posts: s.posts, comments: s.comments, now: Date.now(), saves: (id) => (saves.get(id) ?? 0) + (s.saved.has(id) ? 1 : 0),
      tracks: s.tracks.map((t) => this.trackPage(s, t)), drivers: users.map((u) => this.profile(s, u)) })
  }

  private profile(s: State, user: User): UserProfile {
    const laps = s.posts.filter((p) => p.author.id === user.id)
    const tracks = [...new Set(laps.map((p) => p.track.id))]
    const following = s.follows.has(user.id), home = s.tracks.find((t) => t.id === user.homeTrackId)
    return { user, isMe: user === s.me, homeTrack: home ? { id: home.id, name: home.name } : null, following, followers: (user.id === ME ? s.done.follows.length : this.world!.followers.get(user.id) ?? 0) + (following ? 1 : 0),
      stats: { laps: laps.length, tracks: tracks.length,
        records: laps.filter((p) => p.honour?.kind === 'record' && p.honour.stands).length } }
  }

  async user(handle: string): Promise<UserProfile> {
    const s = await this.state()
    return this.profile(s, this.userOf(s, handle))
  }

  async userLaps(handle: string, cursor?: string | null): Promise<FeedPage> {
    const s = await this.state(), u = this.userOf(s, handle)
    return this.page(s.posts.filter((p) => p.author.id === u.id), cursor)
  }

  async myLaps(trackId: string): Promise<LapPost[]> {
    const s = await this.state()
    return s.me ? s.posts.filter((p) => p.author.id === ME && p.track.id === trackId).sort((a, b) => a.lapTimeS - b.lapTimeS) : []
  }

  async saved(cursor?: string | null): Promise<FeedPage> {
    const s = await this.state()
    const all = s.me ? s.posts.filter((p) => p.savedByMe).sort((a, b) => s.saved.get(b.id)! - s.saved.get(a.id)! || (a.id < b.id ? 1 : -1)) : []
    return pageAfter(all, (p) => s.saved.get(p.id)!, cursor, PAGE)
  }

  async post(id: string): Promise<LapPost> {
    const p = this.find(await this.state(), id)
    return this.filmed.has(id) ? { ...p, media: await this.sampleMedia(p) } : p
  }

  private sampleClip({ trace }: Pick<LapPost, 'trace'>, url: string): LapMedia {
    return { ...LISTED, video: { url, bytes: 0, width: SAMPLE_W, height: SAMPLE_H, fps: SAMPLE_FPS, durationS: sampleFrames(trace.t[trace.t.length - 1]!) / SAMPLE_FPS, t: trace.t } }
  }

  /** The video of a sample lap: drawn by this browser when its lap is first opened, then kept as any clip is. */
  private async sampleMedia({ id, trace }: LapPost): Promise<LapMedia> {
    const url = isMaking(id) ? null : await this.url(id, 'mp4')
    if (url) return this.sampleClip({ trace }, url)
    const line = this.filmed.get(id)
    if (line) return { state: 'failed', line, posterUrl: null, video: null }
    if (!isMaking(id)) {
      claim(id)
      const make = async () => (await import('./sampleClip')).makeSample(id, this.full.get(id)!())
      make().catch((e) => { console.warn('[sample]', e); this.filmed.set(id, "This sample's video couldn't be made in this browser.") })
        .finally(() => { release(id); tell(id) })
    }
    return { state: 'preparing', posterUrl: null, video: null }
  }

  async telemetry(postId: string): Promise<LapTelemetry> {
    const p = this.find(await this.state(), postId)
    // A lap shared before WEB-102 has its trace alone.
    return (await this.whole(postId)) ?? p.trace
  }
  private async whole(id: string): Promise<LapTelemetry | undefined> {
    return this.full.get(id)?.() ?? (await get<{ telemetry: LapTelemetry }>('social', `~tele:${id}`).catch(() => undefined))?.telemetry
  }

  async comments(postId: string): Promise<Comment[]> {
    return (await this.state()).comments.filter((c) => c.postId === postId).sort((a, b) => a.createdAt - b.createdAt)
  }

  async me(): Promise<User | null> {
    return (await this.state()).me
  }

  // ---- writes ------------------------------------------------------------------------------------

  async follow(handle: string, on = true): Promise<UserProfile> {
    const s = await this.signedIn(), u = this.userOf(s, handle)
    if (u.id === ME) throw new SocialError('invalid', "You can't follow yourself.")
    await this.keep([on ? { put: { id: `follow:${u.id}` } } : { del: `follow:${u.id}` }])
    if (on) s.follows.add(u.id)
    else s.follows.delete(u.id)
    return this.profile(s, u)
  }

  async like(postId: string, on = true): Promise<Pick<LapPost, 'likedByMe' | 'likeCount'>> {
    const p = this.find(await this.signedIn(), postId)
    await this.keep([on ? { put: { id: `like:${postId}` } } : { del: `like:${postId}` }])
    return { likedByMe: on, likeCount: p.likeCount + (on ? 1 : 0) - (p.likedByMe ? 1 : 0) }
  }

  async save(postId: string, on = true): Promise<Pick<LapPost, 'savedByMe'>> {
    const p = this.find(await this.signedIn(), postId)
    // Said again, it keeps its place on the shelf.
    if (on !== p.savedByMe) await this.keep([on ? { put: { id: `saved:${postId}`, savedAt: Date.now() } } : { del: `saved:${postId}` }])
    return { savedByMe: on }
  }

  async comment(postId: string, text: string, atM?: number): Promise<Comment> {
    const s = await this.signedIn(), { trace } = this.find(s, postId)
    if (atM !== undefined && !(atM >= 0 && atM <= trace.lengthM)) throw new SocialError('invalid', "That place isn't on this lap.")
    const said = text.trim()
    if (!said || said.length > COMMENT_MAX) throw new SocialError('invalid', `A comment is 1 to ${COMMENT_MAX} characters.`)
    const c = { id: crypto.randomUUID(), postId, text: said, createdAt: Date.now(), ...(atM === undefined ? {} : { atM: Math.round(atM * 10) / 10 }) }
    await this.keep([{ put: { id: `comment:${c.id}`, comment: c } }])
    return { ...c, author: s.me }
  }

  async renameTrack(id: string, to: string): Promise<Track> {
    const s = await this.signedIn(), track = s.tracks.find((t) => t.id === id), name = to.trim().slice(0, TRACK_NAME_MAX)
    if (!track) throw new SocialError('not-found', "That track isn't here.")
    if (this.world!.tracks.includes(track)) throw new SocialError('forbidden', 'Only a track you added can be renamed.')
    if (!name) throw new SocialError('invalid', 'Give the track a name.')
    if (s.tracks.some((t) => t.id !== id && t.name.toLowerCase() === name.toLowerCase())) throw new SocialError('taken', `There is a track called ${name} already.`)
    const now = { ...track, name }
    await this.keep([{ put: { id: `track:${id}`, track: now } }])
    return now
  }

  async share(d: ShareDraft): Promise<LapPost> {
    const s = await this.signedIn()
    const n = d.trace.t.length
    const whole = d.telemetry, m = whole?.t.length ?? 0
    if (!(d.lapTimeS > 0) || n < 2 || [d.trace.speed, d.trace.x, d.trace.y].some((a) => a.length !== n) ||
      (whole && (m < 2 || [whole.speed, whole.x, whole.y, whole.g?.across ?? whole.t, whole.g?.along ?? whole.t].some((a) => a.length !== m))) ||
      !VEHICLE_CLASSES.includes(d.vehicleClass) || !CONDITIONS.includes(d.conditions) || !VISIBILITIES.includes(d.visibility)) {
      throw new SocialError('invalid', "This lap has no telemetry that can be shared.")
    }
    const session = d.session && sessionOf(d.session, d.lapTimeS)
    if (session === null) throw new SocialError('invalid', 'This session has no laps that can be shared.')
    const ops: { put: Rec }[] = []
    let track: Track | undefined
    if ('id' in d.track) {
      const { id } = d.track
      track = s.tracks.find((t) => t.id === id)
      if (!track) throw new SocialError('not-found', "That track isn't here.")
    } else {
      const name = d.track.name.trim().slice(0, TRACK_NAME_MAX)
      if (!name) throw new SocialError('invalid', 'Give the new track a name.')
      // The same name again is the same track.
      track = s.tracks.find((t) => t.name.toLowerCase() === name.toLowerCase())
      if (!track) {
        track = { id: `u-${crypto.randomUUID()}`, name, country: '', lengthM: Math.round(d.trace.lengthM),
          outline: d.trace.x.slice(0, -1).map((x, i) => [x, d.trace.y[i]!]) }
        ops.push({ put: { id: `track:${track.id}`, track } })
      }
    }
    const post = { id: `u-${crypto.randomUUID()}`, trackId: track.id, lapTimeS: Math.round(d.lapTimeS * 1000) / 1000, createdAt: Date.now(),
      vehicleClass: d.vehicleClass, conditions: d.conditions, caption: d.caption.trim().slice(0, CAPTION_MAX), visibility: d.visibility,
      sectorsS: sectorsOf(d.trace), trace: d.trace, ...(session ? { session } : {}), ...(d.video ? { media: { state: 'preparing' as const } } : {}) }
    ops.push({ put: { id: `post:${post.id}`, post } })
    if (whole) ops.push({ put: { id: `~tele:${post.id}`, telemetry: whole } })
    if (d.video) claim(post.id)     // this page's to make, from before the post can be read
    await this.keep(ops).catch((e) => { release(post.id); throw e })
    return this.find(await this.state(), post.id)
  }

  async setMedia(postId: string, u: MediaUpdate): Promise<LapPost> {
    if (this.find(await this.state(), postId).author.id !== ME) throw new SocialError('forbidden', 'Only its author can give a lap a video.')
    let next: (was?: KeptMedia) => KeptMedia
    if (u.state === 'ready') {
      const { state, video: _, ...video } = u
      // The clip was written in place (clips.ts): `u.video` IS that file, so there is nothing to copy.
      // An HTTP client sends it from here, and its server keeps it.
      this.forget(postId, 'mp4')
      next = (was) => ({ state, poster: was?.poster, video })
    } else if (u.state === 'failed') next = (was) => ({ state: 'failed', line: u.line, poster: was?.poster })
    else {
      if (u.poster) {
        try {
          const w = await clipFile(postId, 'jpg', true).then((h) => h.createWritable())
          await w.write(u.poster)
          await w.close()
        } catch (e) {
          this.notKept(e)
        }
        this.forget(postId, 'jpg')
      }
      next = (was) => ({ state: 'preparing', poster: !!u.poster || was?.poster })
    }
    // Read and put back in one transaction: a lap deleted meanwhile stays deleted, and so do its files.
    await this.keep([{ edit: [`post:${postId}`, (r: Extract<Rec, { post: unknown }>) => ({ ...r, post: { ...r.post, media: next(r.post.media) } })] }])
    const s = await this.state()
    if (!s.posts.some((p) => p.id === postId)) await removeClip(postId)
    return this.find(s, postId)
  }

  async exportPost(postId: string): Promise<{ lap: SharedLap } & LapFiles> {
    const s = await this.signedIn(), p = this.find(s, postId), track = s.tracks.find((t) => t.id === p.track.id)!
    if (p.author.id !== ME) throw new SocialError('forbidden', 'Only its author can save a lap as a file.')
    const { telemetry } = (await get<{ telemetry: LapTelemetry }>('social', `~tele:${postId}`).catch(() => undefined)) ?? {}
    const file = (ext: 'jpg' | 'mp4') => clipFile(postId, ext).then((h) => h.getFile()).catch(() => undefined), video = p.media?.video
    const clip = video ? await file('mp4') : undefined, poster = clip && p.media?.posterUrl ? await file('jpg') : undefined
    const { checkLap } = await import('./lapFile')
    // Named one by one there: a field the contract does not know stays here.
    return { lap: checkLap({ ...p, track, telemetry, sharedAt: p.createdAt, clip: clip && video }, "This lap can't go in a file"), ...(clip ? { clip } : {}), ...(poster ? { poster } : {}) }
  }

  async importPost(given: SharedLap, { clip, poster: still }: LapFiles = {}): Promise<{ post: LapPost; added: boolean }> {
    const poster = clip && still   // a picture of no video is nobody's: it would be a file nothing points to
    const F = await import('./lapFile'), lap = F.checkLap(given), session = lap.session && sessionOf(lap.session, lap.lapTimeS)
    if (session === null) F.refuse("its session's laps are not a session")
    if (!clip !== !lap.clip) F.refuse('its video is missing')
    if (clip) await F.checkClip(clip, lap.clip!)
    if (poster) await F.checkPoster(poster)
    const id = await F.idOf(lap), s = await this.state()
    // Sent back to who shared it, it is still the one lap.
    const here = s.posts.find((p) => p.id === id || (p.author.id === ME && p.createdAt === lap.sharedAt && p.lapTimeS === lap.lapTimeS && p.trace.t.join() === lap.trace.t.join()))
    if (here && (!clip || !here.source || here.media?.state === 'ready')) return { post: await this.post(here.id), added: false }
    const media: KeptMedia | undefined = clip && { state: 'ready', poster: !!poster, video: lap.clip! }, ops: Parameters<LocalApi['keep']>[0] = []
    if (here) ops.push({ edit: [`post:${id}`, (r: Extract<Rec, { post: unknown }>) => ({ ...r, post: { ...r.post, media } })] })
    else {
      const { track: t, telemetry, sharedAt, author, sectorsS: _, clip: __, session: ___, ...rest } = lap
      let track = F.trackLike(t, s.tracks)
      if (!track) {
        track = { id: `u-${crypto.randomUUID()}`, ...t, name: F.free(t.name, TRACK_NAME_MAX, ' ', (n) => s.tracks.some((k) => k.name.toLowerCase() === n.toLowerCase())) }
        ops.push({ put: { id: `track:${track.id}`, track } })
      }
      const by = F.driverOf(author, s.friends, [...this.world!.users, s.me ?? GUEST])
      ops.push({ put: { id: `post:${id}`, post: { ...rest, id, trackId: track.id, createdAt: Math.min(sharedAt, Date.now()), sectorsS: sectorsOf(lap.trace), source: 'file', by, ...(session ? { session } : {}), ...(media ? { media } : {}) } } })
      if (telemetry) ops.push({ put: { id: `~tele:${id}`, telemetry } })
    }
    try {
      for (const [ext, b] of [['mp4', clip], ['jpg', poster]] as const) if (b) {
        this.forget(id, ext)
        await b.stream().pipeTo(await (await clipFile(id, ext, true)).createWritable())
      }
      await this.keep(ops)
    } catch (e) {
      if (clip) await removeClip(id)
      if (e instanceof SocialError) throw e
      this.notKept(e)
    }
    return { post: await this.post(id), added: !here }
  }

  async remove(postId: string): Promise<void> {
    const file = (s: State) => !!s.posts.find((p) => p.id === postId)?.source, s = await this.signedIn(file)
    if (!file(s) && this.find(s, postId).author.id !== ME) throw new SocialError('forbidden', 'Only its author can delete a lap.')
    await this.keep([{ del: `post:${postId}` }, { del: `like:${postId}` }, { del: `saved:${postId}` }, { del: `from:${postId}` }, { del: `~tele:${postId}` },
      ...s.comments.filter((c) => c.postId === postId).map((c) => ({ del: `comment:${c.id}` }))])
    // The record first: a clip still being made then finds no post to go to, and clears up after itself.
    release(postId)
    for (const ext of ['jpg', 'mp4'] as const) this.forget(postId, ext)
    await removeClip(postId)
  }

  // ---- the local profile: stubs for a real sign-in -------------------------------------------------

  private async keepProfile(d: ProfileDraft): Promise<User> {
    const s = await this.state()
    const handle = d.handle.trim().replace(/^@/, '').toLowerCase(), name = d.name.trim().slice(0, 40)
    if (!HANDLE_RE.test(handle)) throw new SocialError('invalid', 'A handle is 2 to 20 letters, digits or underscores.')
    if (!name) throw new SocialError('invalid', 'Give yourself a name to show.')
    if ([...this.world!.users, ...s.friends].some((u) => u.handle === handle)) throw new SocialError('taken', `@${handle} is taken.`)
    const was = s.me ?? GUEST, { avatarSeed = was.avatarSeed, homeTrackId = was.homeTrackId, vehicleClass = was.vehicleClass ?? null } = d
    if (homeTrackId !== was.homeTrackId && homeTrackId !== null && !s.tracks.some((t) => t.id === homeTrackId)) throw new SocialError('not-found', "That track isn't here.")
    if (!Number.isFinite(avatarSeed) || (vehicleClass !== null && !VEHICLE_CLASSES.includes(vehicleClass))) throw new SocialError('invalid', "That profile can't be kept.")
    const user: User = { ...was, handle, name, avatarSeed, homeTrackId, vehicleClass, bio: (d.bio ?? was.bio).trim().slice(0, 160), kart: (d.kart ?? was.kart ?? '').trim().slice(0, KART_MAX) }
    await this.keep([{ put: { id: 'profile', user } }])
    return user
  }

  updateMe(d: ProfileDraft): Promise<User> {
    return this.keepProfile(d)
  }
  signIn(d: ProfileDraft): Promise<User> {
    return this.keepProfile(d)
  }
  async signOut(): Promise<void> {
    await this.keep([{ put: { id: 'profile', user: null } }])
  }
}
