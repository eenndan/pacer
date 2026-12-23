// `SocialApi` answered inside this browser (WEB-98): the synthetic world (synthetic.ts) under this
// profile's own records in IndexedDB. No request is ever made; nothing leaves the machine. Every
// call reads the store afresh, so two tabs agree and a reload shows what was kept.
//
// It answers one reader (WEB-111): the profile of this browser, or with `as` one of the sample drivers, over the same
// store. So what a lap's author, a follower, a stranger and somebody blocked each see can be held to the contract, and
// looked at (`?social-as=HANDLE`). Signed out, the reader is a stranger.
//
// `?social-latency=MS` delays every answer, to look at the loading states; 0 without it.
// `?social-scale=N` makes the sample world N laps long (WEB-114): what a feed of 500 costs, or how an empty one looks.

import { get, getAll, write } from '../store/db'
import { ms, sessionOf, traceHolds } from './checks'
import { LOCK, claim, isMaking, release, tell } from './clipState'
import { NoFiles, SAMPLE_FPS, SAMPLE_H, SAMPLE_W, canWriteFiles, clipFile, removeClip, sampleFrames } from './clipStore'
import {
  type ActivityItem, type ActivityPage,
  CAPTION_MAX, COMMENTERS, CONDITIONS, CORNERS_MAX, HANDLE_RE, KART_MAX, KEY_RE, REPORT_REASONS, SocialError, UNDO_S, VEHICLE_CLASSES, VISIBILITIES, type Comment, type FeedPage, type FeedQuery,
  type ClipFigures, type Commenters, type Hidden, type LapMedia, type LapPost, type LapTelemetry, type LeaderboardEntry, type LeaderboardFilters, type MediaUpdate, type Mention, type PostEdit, type Privacy, type ProfileDraft, type Report, type ReportKind, type ReportReason,
  type SearchResults, type ShareDraft, type SocialApi, type Track, type TrackPage, type TrackRecords, type User, type UserProfile, type Visibility,
  RIVALS_MAX, type Explore, type Goal, type GoalDraft, type TrackProgress, type LapClock, type LapFiles, type Regular, type SharedLap, type VehicleClass, type Versus, type Lesson, type Page, type StudiedLap,
  type Challenge, type ChallengeDraft, type ChallengePage, type Club, type ClubDraft, type ClubPage, type LapStanding, type LapPlace, type LearnFrom,
} from './contracts'
import { itemsOf, trickle, type Followed, type Liked, type NamedIn } from './reactions'
import { feedOf, honoursOf, matches, pageOf, rankLaps, ranked, recordBook, sectorsOf } from './maths'
import { POSTS, SEED, type World, worldInSteps } from './synthetic'

const PAGE = 8
export const ME = 'me'

// The records of the `social` store; the id's prefix is the kind. What the profile of this browser did is kept as it was
// before WEB-111; a sample driver's doing (`as`) has `by:<their id>:` before it, or their id in `by`.
type Rec =
  | { id: string; user: User | null }                     // `profile`; null: signed out
  | { id: string; post: KeptPost }
  | { id: string; track: Track; by?: string }
  | { id: string; comment: KeptComment; by?: string }
  | { id: string; gone: string; by: string; at: number }      // `gone:<comment>` (WEB-117): deleted, on which lap, by whom, when
  | { id: string; telemetry: LapTelemetry }
  | { id: string; key: string; of: string }                  // what a repeated request made the first time
  | { id: string; report: Report }
  | { id: string; privacy: Privacy; since: number }
  | { id: string; at: number }                                // `seen`: how far Activity was read
  | { id: string; savedAt: number }
  | Mark
  | { id: string; goal: KeptGoal }
  | { id: string; club: KeptClub }                            // `club:<id>` (WEB-126)
  | { id: string; spans: Span[] }                             // `member:<club>`: when they were in it
  | { id: string; challenge: KeptChallenge }
  | Act
/** `like:<lap>`, `cheer:<comment>`, `follow:<driver>`, `block:<driver>`, `mute:<driver>`, and `saved:<lap>`. Without `at`: an older one.
 *  `on: false`: taken back, though the sample drivers' own doing (reactions.ts) says otherwise. */
interface Act { id: string; at?: number; savedAt?: number; on?: false }
/** `tried:<corner>:<lap>` (WEB-120): a record for each, so that two marks at once are both kept. The lap is last in the id, as in a like's. */
interface Mark { id: string; at: number; of: number }
/** What a goal is beside what is derived from the laps (WEB-119). `lap`: the id of the lap to beat. */
export interface KeptGoal { id: string; trackId: string; vehicleClass: VehicleClass; targetS: number; setAt: number; lap?: string }
export interface KeptClub { name: string; about: string; homeTrackId: string | null; createdAt: number }
export type Span = [from: number, to?: number]
/** `by`: the id of whoever made it. */
export interface KeptChallenge extends Omit<ChallengeDraft, 'key'> { startsAt: number; by: string }
/** `~` sorts after every other kind: a lap's telemetry (~30 KB) is read by its own id, never with the rest. */
const BUT_TELEMETRY = '~'

/** Whom a text names, and since when: found once, when it was written, so that a handle that changes hands takes nobody along. */
export interface Named { handle: string; id: string; at: number }
export type KeptComment = Omit<Comment, 'author' | 'mentions' | 'likeCount' | 'likedByMe'> & { mentions?: Named[] }
/** What an invented driver said is not in the store: that it was deleted has to stay there. */
export const invented = (commentId: string): boolean => /^(sc\d|~)/.test(commentId)
/** `first`: the class it was shared in, once that was changed; what the sample drivers did about it then stays done. */
export type KeptPost = Omit<LapPost, 'author' | 'track' | 'likeCount' | 'commentCount' | 'likedByMe' | 'media' | 'mentions'> & { trackId: string; media?: KeptMedia; mentions?: Named[]; first?: VehicleClass; tags?: Tagged[]; by?: string | User; holder?: string; open?: Open }   // by: whose it is; a User, when it came in a file (WEB-115), which only `holder` has
/** What a lap was tagged as before a change, and until when (WEB-126): a challenge that has ended goes by what stood at its end. */
export type Tagged = [until: number, vehicleClass: VehicleClass, conditions: KeptPost['conditions']]
/** While others could see it (WEB-111): since when, and until when. The sample drivers react in that time only. */
type Open = [from: number, to?: number]
/** One change of the store. */
export interface Op { put?: Rec; add?: Rec; del?: string; edit?: [string, (was: never) => Rec] }
/** The clip and its poster are files in OPFS (clipStore.ts); the record has their figures only. */
interface KeptMedia { state: LapMedia['state']; line?: string; poster?: boolean; video?: ClipFigures }

/** The sample laps with a video: the quickest few drivers' at each track, so the record is one of them and
 *  there is another to watch beside it. A list says they have one; it is made when one is opened. */
const FILMED = 2
const LISTED: LapMedia = { state: 'ready', posterUrl: null, video: null }
const canFilm = (): boolean => typeof VideoEncoder !== 'undefined' && typeof OffscreenCanvas !== 'undefined' && canWriteFiles()

const TRACK_NAME_MAX = 60
const DEFAULTS: Privacy = { visibility: 'public', comments: 'everyone' }

const discover = () => import('./discover')
/** What is written, checked and changed (WEB-117): Home reads, and has no use for it. */
const words = () => import('./words')
/** Progress, goals and rivals (WEB-119): not fetched for a reader who has none. */
const strive = () => import('./strive')
const standing = () => import('./standing')   // WEB-131
/** Clubs and challenges (WEB-126): not fetched for a reader with no lap that could be in one, until a page asks. */
const groups = () => import('./groups')

const STOPPED = "The video wasn't finished: the page was closed."

/** Until it is edited, everyone is "You": nothing asks for a name before a like or a share. */
const GUEST: User = { id: ME, handle: 'you', name: 'You', avatarSeed: 7, homeTrackId: null, bio: '' }

/** For each driver, whom (or which laps) they did it to, and when. */
type Acts = Map<string, Map<string, number>>
export const has = (a: Acts, who: string, what: string): boolean => !!a.get(who)?.has(what)
const KINDS = ['like', 'cheer', 'follow', 'saved', 'block', 'mute', 'rival'] as const
type Kind = (typeof KINDS)[number]

export interface State {
  /** The reader; null: signed out. */
  me: User | null
  /** Everyone, this browser's profile first. */
  people: User[]
  /** Those the reader may know of. */
  tracks: Track[]
  /** The ids of the tracks the reader added. */
  added: Set<string>
  /** The laps the reader may see, newest first, the counts and likedByMe the reader's own. */
  posts: LapPost[]
  /** Every lap the reader shared, also while signed out. */
  own: LapPost[]
  /** The drivers of the laps that came in files (WEB-115): there as long as one of their laps is. */
  friends: User[]
  comments: Comment[]
  /** The comments that were deleted, by id. */
  gone: Map<string, { gone: string; by: string; at: number }>
  /** Those of them that would be here again, were their delete taken back (WEB-132). */
  buried: Set<string>
  /** Where the reader is named. */
  named: NamedIn[]
  acts: Record<Kind, Acts>
  /** The followers of each driver that are kept, or invented as they come. */
  followers: Map<string, number>
  likes: Liked[]
  follows: Followed[]
  privacy: Privacy
  reports: Report[]
  /** Of each lap, the corners the reader marked. */
  tried: Map<string, (Mark & { n: number })[]>
  /** The reader's own, none signed out. */
  goals: KeptGoal[]
  seenAt: number
  recs: Rec[]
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
/** The next task: input and frames go first. Not a timer: nested ones wait 4 ms each, as long as the slice itself (WEB-116). */
const breath = () => new Promise<void>((ok) => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); ok() }; c.port2.postMessage(0) })
async function inSlices<T>(g: Generator<void, T>): Promise<T> {
  for (;;) {
    while (document.body.classList.contains('acked')) await new Promise((r) => setTimeout(r, 100))
    const end = performance.now() + SLICE_MS
    do {
      const s = g.next()
      if (s.done) return s.value
    } while (performance.now() < end)
    await breath()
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
  /** The handle of the sample driver who reads; null: this browser's profile. */
  private readonly as: string | null
  private readonly count: number
  constructor(latencyMs = 0, count = POSTS, as: string | null = null) {
    this.latencyMs = latencyMs
    this.count = count
    this.as = as
  }
  /** The id of the reader, also while signed out. */
  private get reader(): string {
    return (this.as && this.world?.users.find((u) => u.handle === this.as)?.id) || ME
  }

  // ---- the store ---------------------------------------------------------------------------------

  private asked: Promise<State> | null = null
  /** What stands now. Calls of one task (Home asks for its laps and its records) are one question, so one answer (WEB-116);
   *  a later one reads the store afresh. */
  state(): Promise<State> {
    if (!this.asked) queueMicrotask(() => (this.asked = null))
    return (this.asked ??= this.look())
  }
  private async look(): Promise<State> {
    if (this.latencyMs) await new Promise((r) => setTimeout(r, this.latencyMs))
    // Storage off (a private window, say): the sample content still reads; only writes fail. Read while the world is made.
    const reading = getAll<Rec>('social', IDBKeyRange.upperBound(BUT_TELEMETRY)).catch(() => [] as Rec[])
    const w = (this.world = await (this.making ??= inSlices(worldInSteps(SEED, this.full, this.count))))
    if (!this.filmed.size && canFilm()) for (const t of w.tracks) {
      for (const e of rankLaps(w.posts.filter((p) => p.track.id === t.id)).slice(0, FILMED)) this.filmed.set(e.post.id, '')
    }
    const recs = await reading
    const reader = this.reader, now = Date.now(), users = w.users
    let profile: User | null = GUEST, seenAt = 0
    const acts = { like: new Map(), cheer: new Map(), follow: new Map(), saved: new Map(), block: new Map(), mute: new Map(), rival: new Map() } as Record<Kind, Acts>, off = new Set<string>()
    const did = (kind: Kind, who: string, what: string, at: number) => { const m = acts[kind].get(who) ?? new Map<string, number>(); acts[kind].set(who, m.set(what, at)) }
    const kept: KeptPost[] = [], added: { track: Track; by: string }[] = [], said: (KeptComment & { by: string })[] = [], reports: Report[] = [], graves: State['gone'] = new Map(), goals: KeptGoal[] = [], tried: State['tried'] = new Map()
    const rules = new Map<string, { privacy: Privacy; since: number }>()
    for (const r of recs) {
      const [, by = ME, kind = '', what = ''] = /^(?:by:([^:]+):)?([a-z]+):?(.*)$/.exec(r.id) ?? []
      if ('user' in r) profile = r.user
      else if ('post' in r) kept.push(r.post)
      else if ('track' in r) added.push({ track: r.track, by: r.by ?? ME })
      else if ('comment' in r) said.push({ ...r.comment, by: r.by ?? ME })
      else if ('gone' in r) graves.set(what, r)
      else if ('report' in r) { if (by === reader) reports.push(r.report) }
      else if ('goal' in r) { if (by === reader) goals.push(r.goal) }
      else if ('privacy' in r) rules.set(by, r)
      else if (kind === 'seen') { if (by === reader) seenAt = (r as { at: number }).at }
      else if (kind === 'tried') {
        const cut = what.indexOf(':'), lap = what.slice(cut + 1)
        if (by === reader) tried.set(lap, [...tried.get(lap) ?? [], { ...(r as Mark), n: +what.slice(0, cut) }])
      }
      else if ((KINDS as readonly string[]).includes(kind)) {
        const a = r as Act
        if (a.on === false) off.add(r.id)
        else did(kind as Kind, by, what, a.savedAt ?? a.at ?? 0)
      }
    }
    // Signed out, this browser's own laps and comments stay, under the default name, and its reader is a stranger.
    const owner = profile ?? GUEST, me = reader === ME ? profile : users.find((u) => u.id === reader)!, vid = me?.id ?? ''
    const cut = (a: string, b: string) => has(acts.block, a, b) || has(acts.block, b, a)
    const sees = (by: string, v: Visibility) => by === vid || (!cut(by, vid) && (v === 'public' || (v === 'followers' && has(acts.follow, vid, by))))
    const by = (p: KeptPost) => (typeof p.by === 'object' ? p.by.id : p.by ?? ME)
    // A lap out of a file (WEB-115) is this reader's own copy: theirs alone to see, signed in or not, whatever its author chose for their own.
    const shown = (p: KeptPost) => (p.source ? (p.holder ?? ME) === reader && !cut(by(p), vid) : sees(by(p), p.visibility))
    const heard = (by: string, who: string, rule: Commenters) => by === who || rule === 'everyone' || (rule === 'followers' && has(acts.follow, who, by))
    const person = (id: string) => users.find((u) => u.id === id) ?? author
    const tracks = [...w.tracks, ...added.map((a) => a.track)]
    // A home track that is known to nobody else is not told (below), so the author is made once and compared by id.
    const hidden = new Set(added.filter((a) => a.by !== vid && !kept.some((p) => p.trackId === a.track.id && shown(p))).map((a) => a.track.id))
    const author = hidden.has(owner.homeTrackId ?? '') ? { ...owner, homeTrackId: null } : owner
    const media = await this.mediaOf(kept), copies = new Map(kept.filter((p) => p.source).map((p) => [p.id, p]))
    const friends = [...new Map([...copies.values()].flatMap((p) => ((p.holder ?? ME) === reader && typeof p.by === 'object' ? [[p.by.id, p.by] as const] : []))).values()]
    // Whom a text names, to this reader: nobody whom a block keeps from them.
    const told = (m: Named[] = []): { mentions?: Mention[] } => {
      const mentions = m.filter((n) => !cut(n.id, vid)).map(({ handle, id }): Mention => { const u = person(id); return { handle, user: { id: u.id, handle: u.handle, name: u.name } } })
      return mentions.length ? { mentions } : {}
    }
    const shared = kept.flatMap(({ trackId, media: _, by, open: __, holder: ___, first: ____, tags: _____, mentions, ...p }): LapPost[] => {
      const t = tracks.find((k) => k.id === trackId)
      return t ? [{ ...p, author: typeof by === 'object' ? by : person(by ?? ME), track: { id: t.id, name: t.name, country: t.country, lengthM: t.lengthM }, likeCount: 0, commentCount: 0, likedByMe: false, ...told(mentions),
        ...(media.has(p.id) ? { media: media.get(p.id)! } : {}) }] : []
    })
    // The sample drivers react to what this browser's profile shared, while they could see it.
    const opened = new Map(kept.flatMap((p): [string, Open][] => { const o = p.open ?? (p.visibility === 'public' ? [p.createdAt] as Open : null); return o && !p.by && !p.source ? [[p.id, o]] : [] }))
    const first = new Map(kept.map((p) => [p.id, p.first]))
    const done = trickle(shared.filter((p) => opened.has(p.id)).map((p) => ({ ...p, createdAt: opened.get(p.id)![0], vehicleClass: first.get(p.id) ?? p.vehicleClass })), w.posts, users, now, new Map([...opened].flatMap(([id, [, to]]) => (to === undefined ? [] : [[id, to]]))))
    for (const f of done.follows) if (!off.has(`by:${f.user.id}:follow:${ME}`) && !cut(f.user.id, ME)) did('follow', f.user.id, ME, f.at)
    for (const l of done.likes) if (!off.has(`by:${l.user.id}:like:${l.postId}`)) did('like', l.user.id, l.postId, l.at)
    const rule = rules.get(ME)

    const all = [...shared, ...done.laps, ...w.posts], whose = new Map(all.map((p) => [p.id, p.author.id]))
    const gone = (who: string, postId: string) => cut(who, vid) || cut(who, whose.get(postId) ?? '')
    const voices = [...w.comments, ...said.map(({ by, mentions, ...c }): Comment => ({ ...c, author: person(by), ...told(mentions) })),
      ...done.comments.filter((c) => !rule || c.createdAt <= rule.since || heard(ME, c.author.id, rule.privacy.comments))]
      .filter((c) => !gone(c.author.id, c.postId)), heardOf = voices.filter((c) => !graves.has(c.id)).map((c) => (c.author === author ? c : { ...c, sample: true }))
    // An answer is there while what it answers is (WEB-117), to this reader.
    const tops = new Set(heardOf.map((c) => c.id)), there = (c: Comment) => !c.replyTo || tops.has(c.replyTo), comments = heardOf.filter(there)
    if (acts.cheer.size) for (const c of comments) {
      let n = 0
      for (const [who, what] of acts.cheer) if (what.has(c.id) && !cut(who, c.author.id) && !gone(who, c.postId)) n++
      if (n) c.likeCount = n
      if (has(acts.cheer, vid, c.id)) c.likedByMe = true
    }
    const isMe = (m: Named[] | undefined, postId: string, commentId?: string) => (m ?? []).filter((n) => vid && n.id === vid).map(({ at }): NamedIn => ({ postId, commentId, at }))
    const named = [...kept.flatMap((p) => isMe(p.mentions, p.id)), ...said.flatMap((c) => isMe(c.mentions, c.postId, c.id))]
    // What was deleted can be taken back for a minute; then its words go from the store too, at the next look into it.
    // So does an answer to what an invented driver said, of which the store has no words (WEB-132).
    const late = (id = '') => now - (graves.get(id)?.at ?? now) > UNDO_S * 1000, over = said.filter((c) => late(c.id) || late(c.replyTo)).map((c) => c.id)
    if (over.length) void write(this.without(recs, over).map((o) => ({ store: 'social' as const, ...o }))).catch(() => {})
    const talk = new Map<string, number>(), liked = new Map<string, number>(), likes: Liked[] = []
    for (const c of comments) talk.set(c.postId, (talk.get(c.postId) ?? 0) + 1)
    for (const [who, what] of acts.like) for (const [postId, at] of what) if (!gone(who, postId)) {
      liked.set(postId, (liked.get(postId) ?? 0) + 1)
      likes.push({ postId, user: person(who), at })
    }
    const follows: Followed[] = [], followers = new Map(w.followers)
    for (const [who, whom] of acts.follow) for (const [u, at] of whom) {
      followers.set(u, (followers.get(u) ?? 0) + 1)
      if (u === vid) follows.push({ user: person(who), at })
    }
    const aims = new Map(me ? goals.flatMap((g) => (g.lap ? [[g.lap + g.vehicleClass, g.id] as const] : [])) : [])
    const full = all.map((p): LapPost => {
      const who = p.author.id, to = rules.get(who)?.privacy.comments ?? 'everyone'
      return { ...p, ...(this.filmed.has(p.id) ? { media: LISTED } : {}), likedByMe: has(acts.like, vid, p.id), savedByMe: has(acts.saved, vid, p.id), ...(aims.has(p.id + p.vehicleClass) ? { goal: aims.get(p.id + p.vehicleClass)! } : {}),
        ...(!vid || heard(who, vid, to) ? {} : { commentsFor: to as Exclude<Commenters, 'everyone'> }),
        likeCount: p.likeCount + (liked.get(p.id) ?? 0), commentCount: talk.get(p.id) ?? 0 }
    }).sort((a, b) => b.createdAt - a.createdAt || (a.id < b.id ? 1 : -1))
    const posts = full.filter((p) => { const c = copies.get(p.id); return c ? shown(c) : sees(p.author.id, p.visibility) })
    const { honours, book } = honoursOf(posts)
    for (const p of posts) {
      if (honours.has(p.id)) p.honour = honours.get(p.id)!
      // A lap that ranks nowhere is told how far behind it is, and nothing once it is not: the record is not its.
      const held = book.get(`${p.track.id}|${p.vehicleClass}`)?.[0], off = held && (ms(p.lapTimeS) - ms(held.lap.lapTimeS)) / 1000
      if (off !== undefined && (off > 0 || ranked(p))) p.toRecordS = off
    }
    return { me: me && reader === ME ? author : me, friends, people: [author, ...friends, ...users], tracks: tracks.filter((t) => !hidden.has(t.id)), added: new Set(added.filter((a) => a.by === vid).map((a) => a.track.id)), posts,
      own: full.filter((p) => p.author.id === reader && !p.source), comments, gone: graves, buried: new Set(voices.filter((c) => graves.has(c.id) && there(c)).map((c) => c.id)), named, acts, followers, likes, follows, privacy: rules.get(reader)?.privacy ?? DEFAULTS, reports, goals: me ? goals : [], tried: me ? tried : new Map(), seenAt, recs }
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
    const url = u?.[ext]
    // A <video> that still shows it lets go first: WebKit went on asking for the rest of a file that was gone (WEB-133).
    if (url) for (const v of document.querySelectorAll('video')) if (v.src === url) { v.removeAttribute('src'); v.load() }
    if (url) URL.revokeObjectURL(url)
    if (u) delete u[ext]
  }

  async keep(ops: Op[]): Promise<void> {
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

  /** The id of a record of the reader's own. */
  mine(kind: string, what = ''): string {
    return `${this.reader === ME ? '' : `by:${this.reader}:`}${kind}${what && `:${what}`}`
  }
  /** Sets, or takes back, what `who` did. */
  private act(who: string, kind: Kind, what: string, on: boolean): { put?: Rec; del?: string } {
    const id = `${who === ME ? '' : `by:${who}:`}${kind}:${what}`, at = Date.now()
    if (on) return { put: kind === 'saved' ? { id, savedAt: at } : { id, at } }
    return who === ME ? { del: id } : { put: { id, on: false } }
  }

  /** `or`: what may be done all the same. */
  async signedIn(or?: (s: State) => boolean): Promise<State & { me: User }> {
    const s = await this.state()
    if (!s.me && !or?.(s)) throw new SocialError('signed-out', 'Set up your local profile first.')
    return s as State & { me: User }
  }

  private page(posts: LapPost[], cursor?: string | null): FeedPage {
    return pageOf(posts, cursor, PAGE)
  }

  find(s: State, id: string): LapPost {
    const p = s.posts.find((q) => q.id === id)
    if (!p) throw new SocialError('not-found', "That lap isn't here any more.")
    return p
  }

  /** Whoever the reader may know of: nobody who blocked them. */
  private userOf(s: State, handle: string): User {
    // Signed out, this browser's own laps stay under the default name (state()), and so does their driver's page.
    const u = s.people.find((v) => v.handle === handle)
    if (!u || (s.me && has(s.acts.block, u.id, s.me.id))) throw new SocialError('not-found', `Nobody here is called @${handle}.`)
    return u
  }

  /** The reader's own lap `id`, seen by them or not (a clip may end after they signed out). */
  private ownLap(s: State, id: string, line: string): LapPost {
    const p = s.own.find((q) => q.id === id)
    if (p) return p
    this.find(s, id)
    throw new SocialError('forbidden', line)
  }

  // ---- reads -------------------------------------------------------------------------------------

  async feed(cursor?: string | null, q: FeedQuery = {}): Promise<FeedPage> {
    const s = await this.state()
    // The record a lap is measured by is everyone's, so the scope and the muted come last.
    const me = s.me?.id ?? '', all = q.scope !== 'following', club = await this.inClub(s, q.clubId)
    const page = this.page(feedOf(s.posts, q).filter((p) => club(p) && (all || has(s.acts.follow, me, p.author.id)) && !has(s.acts.mute, me, p.author.id)), cursor)
    // A sample lap's video that was made before is there to be previewed (WEB-114); a list makes none.
    await Promise.all(page.items.map(async (p) => {
      const url = this.filmed.has(p.id) && !isMaking(p.id) ? await this.url(p.id, 'mp4') : null
      if (url) p.media = this.sampleClip(p, url)
    }))
    return page
  }

  private async inClub(s: State, id: string | undefined): Promise<(p: LapPost) => boolean> {
    return id === undefined ? () => true : (await groups()).isOf(s, id)
  }

  async search(text: string): Promise<SearchResults> {
    const s = await this.state()
    const find = <T,>(all: T[], words: (x: T) => string[], name: (x: T) => string): T[] =>
      all.map((x) => [x, Math.max(...words(x).map((w) => matches(w, text)))] as const).filter(([, m]) => m)
        .sort((a, b) => b[1] - a[1] || name(a[0]).localeCompare(name(b[0]))).map(([x]) => x)
    const people = s.people.filter((u) => s.me ? !has(s.acts.block, s.me.id, u.id) && !has(s.acts.block, u.id, s.me.id) : u.id !== ME)
    return { drivers: find(people, (u) => [u.name, u.handle], (u) => u.name).map((u) => this.profile(s, u)),
      tracks: find(s.tracks, (t) => [t.name, t.country], (t) => t.name).map((t) => this.trackPage(s, t)) }
  }

  private async happened(s: State): Promise<ActivityItem[]> {
    if (!s.me) return []
    const sample = (u: User) => u.id !== ME, items = itemsOf(s.me.id, s.posts, s.comments, s.likes, s.follows, sample, s.named, (id) => has(s.acts.mute, s.me!.id, id)), rivals = this.rivalsOf(s)
    const own = s.goals.length || rivals.size ? (await strive()).withOwn(items, s.me, s.posts, s.goals, new Map([...rivals].filter(([id]) => !has(s.acts.mute, s.me!.id, id))), sample) : items
    return s.own.some(ranked) ? (await groups()).withChallenges(s, own) : own
  }
  async activity(cursor?: string | null): Promise<ActivityPage> {
    const s = await this.state()
    return { ...pageAfter(await this.happened(s), (i) => i.at, cursor, 20), seenAt: s.seenAt }
  }
  async unread(): Promise<number> {
    const s = await this.state()
    return (await this.happened(s)).filter((i) => i.at > s.seenAt).length
  }
  async seen(at: number): Promise<void> {
    if (at > (await this.state()).seenAt) await this.keep([{ put: { id: this.mine('seen'), at } }])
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
    const posts = s.posts.filter((p) => p.track.id === track.id)
    const driven = new Set(posts.map((p) => p.vehicleClass))
    return { track, record: rankLaps(posts)[0]?.post ?? null, laps: posts.length, drivers: new Set(posts.map((p) => p.author.id)).size, classes: VEHICLE_CLASSES.filter((c) => driven.has(c)), mine: s.added.has(track.id) }
  }

  async trackLaps(id: string, cursor?: string | null): Promise<FeedPage> {
    return this.page((await this.state()).posts.filter((p) => p.track.id === id), cursor)
  }

  async leaderboard(trackId: string, filters: LeaderboardFilters = {}): Promise<LeaderboardEntry[]> {
    const { vehicleClass, conditions, since, clubId } = filters, s = await this.state()
    return rankLaps(feedOf(s.posts, { trackId, conditions, since }).filter(await this.inClub(s, clubId)), vehicleClass)
  }

  // WEB-112. How these are counted is in a chunk of its own (discover.ts): Home, which this one is of, has no use for it.
  async regulars(trackId: string): Promise<Regular[]> {
    const s = await this.state()
    return (await discover()).regularsOf(s.posts.filter((p) => p.track.id === trackId))
  }

  async lapClocks(trackId: string, vehicleClass: VehicleClass): Promise<LapClock[]> {
    const s = await this.state(), laps = s.posts.filter((p) => p.track.id === trackId && p.vehicleClass === vehicleClass && ranked(p)).reverse()
    return Promise.all(laps.map(async ({ id, author, lapTimeS, createdAt, trace }) => ({ id, author, lapTimeS, createdAt, t: (await this.whole(id) ?? trace).t })))
  }

  async versus(handleA: string, handleB: string): Promise<Versus> {
    const s = await this.state(), a = this.userOf(s, handleA), b = this.userOf(s, handleB)
    if (a.id === b.id) throw new SocialError('invalid', 'Pick two different drivers.')
    return { a: this.profile(s, a), b: this.profile(s, b), tracks: (await discover()).sharedTracks(s.posts, a.id, b.id) }
  }

  async explore(): Promise<Explore> {
    const s = await this.state(), { saves } = this.world!
    return (await discover()).exploreOf({ posts: s.posts, comments: s.comments, now: Date.now(), hides: (id) => has(s.acts.mute, s.me?.id ?? '', id),
      saves: (id) => (saves.get(id) ?? 0) + [...s.acts.saved.values()].filter((m) => m.has(id)).length,
      tracks: s.tracks.map((t) => this.trackPage(s, t)), drivers: s.people.filter((u) => !s.friends.includes(u) && (s.me || u.id !== ME)).map((u) => this.profile(s, u)) })
  }

  private profile(s: State, user: User): UserProfile {
    const laps = s.posts.filter((p) => p.author.id === user.id)
    const tracks = [...new Set(laps.map((p) => p.track.id))]
    const me = s.me?.id ?? '', home = s.tracks.find((t) => t.id === user.homeTrackId), did = (k: Kind) => has(s.acts[k], me, user.id)
    return { user, isMe: user.id === me, homeTrack: home ? { id: home.id, name: home.name } : null, following: did('follow'), followers: s.followers.get(user.id) ?? 0,
      stats: { laps: laps.length, tracks: tracks.length,
        records: laps.filter((p) => p.honour?.kind === 'record' && p.honour.stands).length },
      ...(did('mute') ? { muted: true } : {}), ...(did('block') ? { blocked: true } : {}), ...(did('rival') ? { rival: true } : {}) }
  }

  async user(handle: string): Promise<UserProfile> {
    const s = await this.state()
    return this.profile(s, this.userOf(s, handle))
  }

  async progress(handle: string): Promise<TrackProgress[]> {
    const s = await this.state(), u = this.userOf(s, handle)
    return (await strive()).progressOf(s.posts.filter((p) => p.author.id === u.id))
  }

  /** Whom the reader pinned, and when, the first first. */
  private rivalsOf(s: State): Map<string, number> {
    return new Map([...s.acts.rival.get(s.me?.id ?? '') ?? []].filter(([id]) => s.people.some((u) => u.id === id) && !has(s.acts.block, id, s.me!.id)).sort((a, b) => a[1] - b[1]))
  }
  async rivals(): Promise<Versus[]> {
    const s = await this.state(), ids = [...this.rivalsOf(s).keys()]
    if (!ids.length) return []
    const { sharedTracks } = await discover(), me = s.me!
    return ids.map((id) => ({ a: this.profile(s, me), b: this.profile(s, s.people.find((u) => u.id === id)!), tracks: sharedTracks(s.posts, me.id, id) }))
  }

  private async goalsOf(s: State): Promise<Goal[]> {
    return s.goals.length ? (await strive()).goalsOf(s.goals, s.me!.id, s.posts, s.tracks, (id) => has(s.acts.mute, s.me!.id, id)) : []
  }
  async goals(): Promise<Goal[]> {
    return this.goalsOf(await this.state())
  }

  async learnFrom(postId?: string): Promise<LearnFrom | null> {
    const s = await this.state(), lap = postId === undefined ? undefined : this.find(s, postId), me = s.me?.id
    return me === undefined ? null : (await standing()).learnFromOf(me, s.posts, s.comments, (id) => has(s.acts.mute, me, id), lap)
  }
  async standing(postId: string): Promise<LapPlace> {
    const s = await this.signedIn(), p = this.ownLap(s, postId, 'Only its author is told where a lap stands.')
    return { ...(await standing()).standingOf(p, s.posts), goals: (await this.goalsOf(s)).filter((g) => g.reached?.id === postId) }
  }

  async userLaps(handle: string, cursor?: string | null): Promise<FeedPage> {
    const s = await this.state(), u = this.userOf(s, handle)
    return this.page(s.posts.filter((p) => p.author.id === u.id), cursor)
  }

  async myLaps(trackId: string): Promise<LapPost[]> {
    const s = await this.state()
    return s.me ? s.posts.filter((p) => p.author.id === s.me!.id && p.track.id === trackId).sort((a, b) => a.lapTimeS - b.lapTimeS) : []
  }

  async saved(cursor?: string | null): Promise<FeedPage> {
    const s = await this.state(), when = s.acts.saved.get(s.me?.id ?? '')
    const all = when ? s.posts.filter((p) => p.savedByMe).sort((a, b) => when.get(b.id)! - when.get(a.id)! || (a.id < b.id ? 1 : -1)) : []
    return pageAfter(all, (p) => when!.get(p.id)!, cursor, PAGE)
  }

  private lessonOf(s: State, id: string): Lesson {
    const m = (s.tried.get(id) ?? []).sort((a, b) => a.at - b.at)
    return { tried: m.map((t) => t.n).sort((a, b) => a - b), of: m[m.length - 1]?.of ?? 0 }
  }
  async lesson(postId: string): Promise<Lesson> {
    const s = await this.state()
    this.find(s, postId)
    return this.lessonOf(s, postId)
  }
  async lessons(cursor?: string | null): Promise<Page<StudiedLap>> {
    const s = await this.state(), at = (p: LapPost) => Math.max(...s.tried.get(p.id)!.map((m) => m.at))
    const { items, next } = pageAfter(s.posts.filter((p) => s.tried.has(p.id)).sort((a, b) => at(b) - at(a) || (a.id < b.id ? 1 : -1)), at, cursor, PAGE)
    return { items: items.map((post) => ({ post, ...this.lessonOf(s, post.id) })), next }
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
      make().catch((e) => { console.warn('[sample]', e); this.filmed.set(id, `This sample's video couldn't be made${e instanceof NoFiles ? `: ${e.message}` : ' in this browser'}.`) })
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
    const s = await this.state()
    this.find(s, postId)
    return s.comments.filter((c) => c.postId === postId).sort((a, b) => a.createdAt - b.createdAt)
  }

  async me(): Promise<User | null> {
    return (await this.state()).me
  }

  async hidden(): Promise<Hidden> {
    const s = await this.state(), of = (k: Kind) => [...s.acts[k].get(s.me?.id ?? '') ?? []].sort((a, b) => b[1] - a[1]).flatMap(([id]) => s.people.find((u) => u.id === id) ?? [])
    return { muted: of('mute'), blocked: of('block') }
  }
  async reports(): Promise<Report[]> {
    const s = await this.state()
    return s.me ? s.reports.sort((a, b) => b.at - a.at) : []
  }
  async privacy(): Promise<Privacy> {
    const s = await this.state()
    return s.me ? s.privacy : DEFAULTS
  }

  // ---- writes ------------------------------------------------------------------------------------

  /** Follow, mute and block: each a state between two drivers. */
  private async set(kind: Kind, handle: string, on: boolean, line: string): Promise<UserProfile> {
    const s = await this.signedIn(), u = this.userOf(s, handle), me = s.me.id
    if (u.id === me) throw new SocialError('invalid', line)
    if ((kind === 'follow' || kind === 'rival') && on && has(s.acts.block, me, u.id)) throw new SocialError('forbidden', `You blocked ${u.name}: unblock them first.`)
    if (kind === 'rival' && on && !has(s.acts.rival, me, u.id) && this.rivalsOf(s).size >= RIVALS_MAX) throw new SocialError('invalid', `You have ${RIVALS_MAX} rivals: unpin one first.`)
    // Said again, it stays as it was, with its time.
    if (on !== has(s.acts[kind], me, u.id)) await this.keep([this.act(me, kind, u.id, on), ...(kind === 'block' && on ? (['follow', 'rival'] as const).flatMap((k) => [this.act(me, k, u.id, false), this.act(u.id, k, me, false)]) : [])])
    return this.profile(await this.state(), u)
  }
  follow(handle: string, on = true): Promise<UserProfile> {
    return this.set('follow', handle, on, "You can't follow yourself.")
  }
  mute(handle: string, on = true): Promise<UserProfile> {
    return this.set('mute', handle, on, "You can't mute yourself.")
  }
  block(handle: string, on = true): Promise<UserProfile> {
    return this.set('block', handle, on, "You can't block yourself.")
  }

  rival(handle: string, on = true): Promise<UserProfile> {
    return this.set('rival', handle, on, "You can't be your own rival.")
  }

  async setGoal(d: GoalDraft): Promise<Goal> {
    const s = await this.signedIn(), lap = 'postId' in d ? this.find(s, d.postId) : null
    const { trackId, vehicleClass, timeS } = 'postId' in d ? { trackId: lap!.track.id, vehicleClass: lap!.vehicleClass, timeS: lap!.lapTimeS } : d
    if (!s.tracks.some((t) => t.id === trackId)) throw new SocialError('not-found', "That track isn't here.")
    const targetS = ms(timeS) / 1000
    if (!(targetS > 0) || !Number.isFinite(targetS) || !VEHICLE_CLASSES.includes(vehicleClass)) throw new SocialError('invalid', 'Give a lap time to beat, as 47.2 or 1:02.5.')
    // Its id says what it is about, so the same one asked for twice, or at once, is one.
    const id = lap ? `lap-${lap.id}-${vehicleClass}` : `time-${trackId}-${vehicleClass}-${ms(targetS)}`
    if (!s.goals.some((g) => g.id === id)) {
      const best = s.posts.filter((p) => p.author.id === s.me.id && !p.source && p.track.id === trackId && p.vehicleClass === vehicleClass).sort((a, b) => a.lapTimeS - b.lapTimeS)[0]
      if (best && best.lapTimeS < targetS) throw new SocialError('invalid', `Your best ${vehicleClass} lap there, ${best.lapTimeS.toFixed(3)} s, is quicker already.`)
      const goal: KeptGoal = { id, trackId, vehicleClass, targetS, setAt: Date.now(), ...(lap ? { lap: lap.id } : {}) }
      await this.keep([{ put: { id: this.mine('goal', id), goal } }])
    }
    const made = (await this.goals()).find((g) => g.id === id)
    if (!made) throw new SocialError('not-found', "That goal isn't here any more.")
    return made
  }
  async dropGoal(id: string): Promise<void> {
    await this.signedIn()
    await this.keep([{ del: this.mine('goal', id) }])
  }

  // WEB-126. All of it is in groups.ts, with this store's own reading and writing (so what it uses is not private).
  async clubs(): Promise<Club[]> { return (await groups()).clubs(this) }
  async club(id: string): Promise<ClubPage> { return (await groups()).club(this, id) }
  async makeClub(d: ClubDraft): Promise<Club> { return (await groups()).makeClub(this, d) }
  async joinClub(id: string, on = true): Promise<Club | null> { return (await groups()).joinClub(this, id, on) }
  async challenges(clubId?: string): Promise<Challenge[]> { return (await groups()).challenges(this, clubId) }
  async challenge(id: string): Promise<ChallengePage> { return (await groups()).challenge(this, id) }
  async makeChallenge(d: ChallengeDraft): Promise<ChallengePage> { return (await groups()).makeChallenge(this, d) }
  async dropChallenge(id: string): Promise<void> { return (await groups()).dropChallenge(this, id) }
  async challengesOf(postId: string): Promise<LapStanding[]> { return (await groups()).challengesOf(this, postId) }

  async report(kind: ReportKind, id: string, reason: ReportReason): Promise<Report> {
    const s = await this.signedIn()
    if (!REPORT_REASONS.includes(reason)) throw new SocialError('invalid', 'Pick a reason from the list.')
    const said = kind === 'comment' ? s.comments.find((c) => c.id === id && s.posts.some((p) => p.id === c.postId)) : null
    if (kind === 'comment' && !said) throw new SocialError('not-found', "That comment isn't here any more.")
    const lap = kind === 'driver' ? null : this.find(s, said?.postId ?? id), who = said?.author ?? lap?.author ?? this.userOf(s, id)
    if (who.id === s.me.id) throw new SocialError('invalid', "You can't report yourself.")
    const report: Report = { id: `${kind}:${kind === 'driver' ? who.id : id}`, kind, reason, at: Date.now(), who,
      ...(lap ? { lap: { id: lap.id, trackName: lap.track.name, lapTimeS: lap.lapTimeS } } : {}), ...(said ? { text: said.text } : {}) }
    await this.keep([{ put: { id: this.mine('report', report.id), report } }])
    return report
  }
  async unreport(id: string): Promise<void> {
    await this.signedIn()
    await this.keep([{ del: this.mine('report', id) }])
  }

  async setPrivacy(d: Partial<Privacy>): Promise<Privacy> {
    const s = await this.signedIn(), privacy = { visibility: d.visibility ?? s.privacy.visibility, comments: d.comments ?? s.privacy.comments }
    if (!VISIBILITIES.includes(privacy.visibility) || !COMMENTERS.includes(privacy.comments)) throw new SocialError('invalid', "That can't be chosen here.")
    const was = s.recs.find((r) => r.id === this.mine('privacy')) as { since: number } | undefined
    // Since when the rule about comments holds: what was said before stays.
    await this.keep([{ put: { id: this.mine('privacy'), privacy, since: was && privacy.comments === s.privacy.comments ? was.since : Date.now() } }])
    return privacy
  }

  async like(postId: string, on = true): Promise<Pick<LapPost, 'likedByMe' | 'likeCount'>> {
    const s = await this.signedIn(), p = this.find(s, postId)
    if (on !== p.likedByMe) await this.keep([this.act(s.me.id, 'like', postId, on)])
    return { likedByMe: on, likeCount: p.likeCount + (on ? 1 : 0) - (p.likedByMe ? 1 : 0) }
  }

  async save(postId: string, on = true): Promise<Pick<LapPost, 'savedByMe'>> {
    const s = await this.signedIn(), p = this.find(s, postId)
    // Said again, it keeps its place on the shelf.
    if (on !== p.savedByMe) await this.keep([this.act(s.me.id, 'saved', postId, on)])
    return { savedByMe: on }
  }

  async tryCorner(postId: string, corner: number, of: number, on = true): Promise<Lesson> {
    const s = await this.signedIn(), id = this.mine('tried', `${corner}:${postId}`)
    this.find(s, postId)
    if (!Number.isInteger(corner) || !Number.isInteger(of) || corner < 1 || corner > of || of > CORNERS_MAX) throw new SocialError('invalid', "That corner isn't on this lap.")
    // Said again, it stays as it was, with its time.
    if (on !== !!s.tried.get(postId)?.some((m) => m.n === corner)) await this.keep([on ? { put: { id, at: Date.now(), of } } : { del: id }])
    return this.lessonOf(await this.state(), postId)
  }

  /** Keeps what a request made, once (WEB-111): the ids of what is answered. The key's record is added in the same
   *  transaction, so of two at once with one key the second undoes itself, and is answered with the first's. */
  async once(key: string | undefined, of: string, ops: { put?: Rec }[]): Promise<string> {
    const id = key === undefined ? '' : this.mine('key', key)
    const made = () => (id ? get<{ of: string }>('social', id).then((r) => r?.of, () => undefined) : undefined)
    const was = await made()
    if (was) return was
    try {
      await write([...(id ? [{ add: { id, key: key!, of } satisfies Rec }] : []), ...ops].map((o) => ({ store: 'social' as const, ...o })))
      return of
    } catch (e) {
      return (await made()) ?? this.notKept(e)
    }
  }
  checked(key: string | undefined): void {
    if (key !== undefined && !KEY_RE.test(key)) throw new SocialError('invalid', "That request can't be told from another.")
  }

  /** The comment `id`, on a lap the reader may see. */
  private said(s: State, id: string): Comment {
    const c = s.comments.find((x) => x.id === id)
    if (!c || !s.posts.some((p) => p.id === c.postId)) throw new SocialError('not-found', "That comment isn't here any more.")
    return c
  }

  async comment(postId: string, text: string, atM?: number, key?: string, replyTo?: string): Promise<Comment> {
    const s = await this.signedIn(), p = this.find(s, postId), { trace } = p, by = this.reader, W = await words()
    this.checked(key)
    const said = W.checked(text), top = replyTo === undefined ? null : this.said(s, replyTo)
    if (top && (top.postId !== postId || atM !== undefined)) throw new SocialError('invalid', 'A reply is on the lap of what it answers, and about nothing else.')
    if (atM !== undefined && !(atM >= 0 && atM <= trace.lengthM)) throw new SocialError('invalid', "That place isn't on this lap.")
    const c: KeptComment = { id: crypto.randomUUID(), postId, text: said, createdAt: Date.now(), ...(atM === undefined ? {} : { atM: Math.round(atM * 10) / 10 }), ...(top ? { replyTo: top.replyTo ?? top.id } : {}), ...W.names(s, said) }
    // Asked again after the author closed the comments, it is still answered with what it made.
    if (!(key && s.recs.some((r) => r.id === this.mine('key', key)))) W.mayComment(p)
    const id = await this.once(key, c.id, [{ put: { id: `comment:${c.id}`, comment: c, ...(by === ME ? {} : { by }) } }])
    return this.said(await this.state(), id)
  }
  async editComment(id: string, text: string): Promise<Comment> {
    const s = await this.signedIn(), c = this.said(s, id)
    await this.keep((await words()).editComment(s, c, this.find(s, c.postId), text))
    return this.said(await this.state(), id)
  }
  async deleteComment(id: string): Promise<void> {
    const s = await this.signedIn(), c = this.said(s, id)
    await this.keep((await words()).deleteComment(s, c, this.find(s, c.postId)))
  }
  async restoreComment(id: string): Promise<Comment> {
    const s = await this.signedIn()
    await this.keep((await words()).restoreComment(s, id))
    return this.said(await this.state(), id)
  }
  async likeComment(id: string, on = true): Promise<Pick<Comment, 'likedByMe' | 'likeCount'>> {
    const s = await this.signedIn(), c = this.said(s, id)
    if (on !== !!c.likedByMe) await this.keep([this.act(s.me.id, 'cheer', id, on)])
    return { likedByMe: on, likeCount: (c.likeCount ?? 0) + (on ? 1 : 0) - (c.likedByMe ? 1 : 0) }
  }
  async mentionable(text: string): Promise<User[]> {
    const s = await this.state()
    return s.me ? (await words()).mentionable(s as State & { me: User }, text) : []
  }

  async renameTrack(id: string, to: string): Promise<Track> {
    const s = await this.signedIn(), track = s.tracks.find((t) => t.id === id), name = to.trim().slice(0, TRACK_NAME_MAX)
    if (!track) throw new SocialError('not-found', "That track isn't here.")
    if (!s.added.has(id)) throw new SocialError('forbidden', 'Only a track you added can be renamed.')
    if (!name) throw new SocialError('invalid', 'Give the track a name.')
    if (s.tracks.some((t) => t.id !== id && t.name.toLowerCase() === name.toLowerCase())) throw new SocialError('taken', `There is a track called ${name} already.`)
    const now = { ...track, name }
    await this.keep([{ edit: [`track:${id}`, (r: { id: string; track: Track }) => ({ ...r, track: now })] }])
    return now
  }

  async share(d: ShareDraft): Promise<LapPost> {
    const s = await this.signedIn(), whole = d.telemetry, by = this.reader === ME ? {} : { by: this.reader }
    this.checked(d.key)
    if (!(d.lapTimeS > 0) || !traceHolds(d.trace, d.lapTimeS) || (whole && !traceHolds(whole, d.lapTimeS, true)) ||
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
        ops.push({ put: { id: `track:${track.id}`, track, ...by } })
      }
    }
    const caption = d.caption.trim().slice(0, CAPTION_MAX)
    const post: KeptPost = { id: `u-${crypto.randomUUID()}`, trackId: track.id, lapTimeS: ms(d.lapTimeS) / 1000, createdAt: Date.now(), ...by,
      vehicleClass: d.vehicleClass, conditions: d.conditions, caption, visibility: d.visibility,
      sectorsS: sectorsOf(d.trace), trace: d.trace, ...(await words()).names(s, caption), ...(session ? { session } : {}), ...(d.video ? { media: { state: 'preparing' as const } } : {}) }
    ops.push({ put: { id: `post:${post.id}`, post } })
    if (whole) ops.push({ put: { id: `~tele:${post.id}`, telemetry: whole } })
    if (d.video) claim(post.id)     // this page's to make, from before the post can be read
    const id = await this.once(d.key, post.id, ops).catch((e) => { release(post.id); throw e })
    if (id !== post.id) release(post.id)
    return this.find(await this.state(), id)
  }

  async setMedia(postId: string, u: MediaUpdate): Promise<LapPost> {
    const { trace } = this.ownLap(await this.state(), postId, 'Only its author can give a lap a video.')
    const store = async (ext: 'jpg' | 'mp4', bytes: Blob) => {
      try {
        const w = await clipFile(postId, ext, true).then((h) => h.createWritable())
        await w.write(bytes)
        await w.close()
      } catch (e) {
        this.notKept(e)
      }
      this.forget(postId, ext)
    }
    let next: (was?: KeptMedia) => KeptMedia
    if (u.state === 'ready') {
      const { state, video: file, bytes, width, height, durationS, fps, t } = u, video = { bytes, width, height, durationS, ...(fps === undefined ? {} : { fps }), t }
      if (!file.size || file.size !== bytes || ![width, height, durationS, fps ?? 1].every((v) => v > 0 && Number.isFinite(v)) || t.length !== trace.t.length || !t.every((v, i) => v >= (t[i - 1] ?? 0) && Number.isFinite(v))) {
        throw new SocialError('invalid', "That video isn't of this lap.")
      }
      // The export worker writes the clip in place (clips.ts), and `file` is that very file: nothing to copy then.
      // Anything else is kept from here, as an HTTP client would send it (WEB-111).
      const there = await clipFile(postId, 'mp4').then((h) => h.getFile()).catch(() => null)
      if (there?.size === file.size && there.lastModified === (file as File).lastModified) this.forget(postId, 'mp4')
      else await store('mp4', file)
      next = (was) => ({ state, poster: was?.poster, video })
    } else if (u.state === 'failed') next = (was) => ({ state: 'failed', line: u.line, poster: was?.poster })
    else {
      if (u.poster) await store('jpg', u.poster)
      next = (was) => ({ state: 'preparing', poster: !!u.poster || was?.poster })
    }
    // Read and put back in one transaction: a lap deleted meanwhile stays deleted, and so do its files.
    await this.keep([{ edit: [`post:${postId}`, (r: { id: string; post: KeptPost }) => ({ ...r, post: { ...r.post, media: next(r.post.media) } })] }])
    const s = await this.state()
    if (!s.own.some((p) => p.id === postId)) await removeClip(postId)
    return this.ownLap(s, postId, '')
  }

  async exportPost(postId: string): Promise<{ lap: SharedLap } & LapFiles> {
    const s = await this.signedIn(), p = this.ownLap(s, postId, 'Only its author can save a lap as a file.'), track = s.tracks.find((t) => t.id === p.track.id)!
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
    const s = await this.state(), holder = this.reader === ME ? {} : { holder: this.reader }, id = `${holder.holder ? `${holder.holder}-` : ''}${await F.idOf(lap)}`
    // Sent back to who shared it, it is still the one lap.
    const here = s.posts.find((p) => p.id === id) ?? s.own.find((p) => (p.createdAt === lap.sharedAt && p.lapTimeS === lap.lapTimeS && p.trace.t.join() === lap.trace.t.join()))
    if (here && (!clip || !here.source || here.media?.state === 'ready')) return { post: await this.post(here.id), added: false }
    const media: KeptMedia | undefined = clip && { state: 'ready', poster: !!poster, video: lap.clip! }, ops: Parameters<LocalApi['keep']>[0] = []
    if (here) ops.push({ edit: [`post:${id}`, (r: Extract<Rec, { post: unknown }>) => ({ ...r, post: { ...r.post, media } })] })
    else {
      const { track: t, telemetry, sharedAt, author, sectorsS: _, clip: __, session: ___, ...rest } = lap
      let track = F.trackLike(t, s.tracks)
      if (!track) {
        track = { id: `u-${crypto.randomUUID()}`, ...t, name: F.free(t.name, TRACK_NAME_MAX, ' ', (n) => s.tracks.some((k) => k.name.toLowerCase() === n.toLowerCase())) }
        ops.push({ put: { id: `track:${track.id}`, track, ...(holder.holder ? { by: holder.holder } : {}) } })
      }
      const by = F.driverOf(author, s.friends, s.people.filter((u) => !s.friends.includes(u)))
      if (s.me && has(s.acts.block, s.me.id, by.id)) throw new SocialError('forbidden', `You blocked ${by.name}: unblock them first.`)
      ops.push({ put: { id: `post:${id}`, post: { ...rest, id, trackId: track.id, createdAt: Math.min(sharedAt, Date.now()), sectorsS: sectorsOf(lap.trace), source: 'file', by, ...holder, ...(session ? { session } : {}), ...(media ? { media } : {}) } } })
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

  async editPost(postId: string, d: PostEdit): Promise<LapPost> {
    const s = await this.signedIn()
    this.ownLap(s, postId, 'Only its author can change a lap.')
    await this.keep((await words()).editPost(s, postId, d))
    return this.ownLap(await this.state(), postId, '')
  }

  async setVisibility(postId: string, visibility: Visibility): Promise<LapPost> {
    this.ownLap(await this.signedIn(), postId, 'Only its author can change who sees a lap.')
    if (!VISIBILITIES.includes(visibility)) throw new SocialError('invalid', "That can't be chosen here.")
    const now = Date.now()
    await this.keep([{ edit: [`post:${postId}`, ({ post, ...r }: { id: string; post: KeptPost }) => {
      const was: Open | undefined = post.open ?? (post.visibility === 'public' ? [post.createdAt] : undefined)
      const open: Open | undefined = visibility === 'public' ? [was?.[0] ?? now] : was && [was[0], was[1] ?? now]
      return { ...r, post: { ...post, visibility, open } }
    }] }])
    return this.ownLap(await this.state(), postId, '')
  }

  /** The records that go with these laps, whoever made them; a report outlives what it is about. */
  private with(s: State, own: Set<string>): { del: string }[] {
    const laps = new Set([...own].flatMap((id) => [id, `s-${id}`]))   // and the lap a sample driver answered it with (reactions.ts), which goes with it (WEB-132)
    const about = s.recs.filter((r) => !('report' in r) && !('goal' in r) && ('comment' in r ? laps.has(r.comment.postId) : 'gone' in r ? laps.has(r.gone) : laps.has(r.id.slice(r.id.lastIndexOf(':') + 1))))
    const said = [...s.recs.flatMap((r) => ('comment' in r && laps.has(r.comment.postId) ? r.comment.id : [])), ...[...laps].map((id) => `~${id}`)]
    return [...about.map((r) => ({ del: r.id })), ...this.without(s.recs, said), ...[...laps].flatMap((id) => [{ del: `from:${id}` }, { del: `~tele:${id}` }])]
  }
  /** The records that go with these comments: the answers to them, and what was done about either. */
  private without(recs: Rec[], comments: string[]): { del: string }[] {
    const all = new Set(comments)
    for (const r of recs) if ('comment' in r && all.has(r.comment.replyTo ?? '')) all.add(r.comment.id)
    return recs.filter((r) => { const [, kind, what] = /(?:^|:)(comment|gone|cheer):(.*)$/.exec(r.id) ?? []; return kind && all.has(what!) }).map((r) => ({ del: r.id }))
  }
  private async clear(id: string): Promise<void> {
    // The record first: a clip still being made then finds no post to go to, and clears up after itself.
    release(id)
    for (const ext of ['jpg', 'mp4'] as const) this.forget(id, ext)
    await removeClip(id)
  }
  async remove(postId: string): Promise<void> {
    const file = (s: State) => !!s.posts.find((p) => p.id === postId)?.source, s = await this.signedIn(file)
    if (!file(s)) this.ownLap(s, postId, 'Only its author can delete a lap.')
    await this.keep(this.with(s, new Set([postId])))
    await this.clear(postId)
  }
  async removeAll(): Promise<{ laps: number; comments: number }> {
    const s = await this.signedIn(), laps = new Set(s.own.map((p) => p.id)), by = (r: { by?: string }) => (r.by ?? ME) === this.reader
    const said = s.recs.filter((r) => 'comment' in r && by(r) && !laps.has(r.comment.postId))
    const tracks = s.recs.filter((r) => 'track' in r && by(r) && !s.recs.some((q) => 'post' in q && q.post.trackId === r.track.id && (q.post.source || (q.post.by ?? ME) !== this.reader)))
    // mine.ts: the open recording's way to a track that goes.
    const gone = new Set(tracks.map((r) => (r as { track: Track }).track.id)), ways = s.recs.filter((r) => ('challenge' in r ? gone.has(r.challenge.trackId) : r.id.startsWith('at:') && gone.has((r as unknown as { at: string }).at)))
    const wrote = said.flatMap((r) => ('comment' in r ? r.comment.id : [])), mine = s.recs.filter((r) => 'comment' in r && by(r) && !s.gone.has(r.comment.id)).length
    await this.keep([...this.with(s, laps), ...this.without(s.recs, wrote), ...[...tracks, ...ways].map((r) => ({ del: r.id }))])
    for (const id of laps) await this.clear(id)
    return { laps: laps.size, comments: mine }
  }

  // ---- the local profile: stubs for a real sign-in -------------------------------------------------

  private async keepProfile(d: ProfileDraft, s: State): Promise<User> {
    if (this.reader !== ME) throw new SocialError('forbidden', "A sample driver's profile stays as it is.")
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

  async updateMe(d: ProfileDraft): Promise<User> {
    return this.keepProfile(d, await this.signedIn())
  }
  async signIn(d: ProfileDraft): Promise<User> {
    return this.keepProfile(d, await this.state())
  }
  async signOut(): Promise<void> {
    if (this.reader !== ME) throw new SocialError('forbidden', 'A sample driver stays signed in.')
    await this.keep([{ put: { id: 'profile', user: null } }])
  }
}
