// The social app's data contract (WEB-98): everything the views know about people, tracks and
// shared laps. The views call ONE interface, `SocialApi`; today `localApi.ts` answers it from
// synthetic sample content and this browser's IndexedDB, and an HTTP client can replace it in
// `api.ts` without a view changing. So every type here is plain JSON (no typed array, no Date, no
// Blob; the one exception is an upload, `MediaUpdate`), every method is async, and every list is
// paged by an opaque cursor.
//
// Units are the app's (AGENTS.md rule 5): metres, seconds, m/s; ×3.6 only at display. Dates are
// epoch milliseconds. Map points are LOCAL metres about an origin of the lap's own: a shared lap
// never carries a latitude, a longitude, a file name or anything else that says where or on what
// it was filmed.

/** The class tags offered; a plain word each, never a make or a series. */
export const VEHICLE_CLASSES = ['Rental', 'Junior', 'Senior', 'Shifter', 'Car', 'Other'] as const
export type VehicleClass = (typeof VEHICLE_CLASSES)[number]
export const CONDITIONS = ['Dry', 'Damp', 'Wet'] as const
export type Conditions = (typeof CONDITIONS)[number]
/** Who may see a post. The backend enforces it; the local build stores it and shows it as a tag. */
export const VISIBILITIES = ['public', 'followers', 'private'] as const
export type Visibility = (typeof VISIBILITIES)[number]

export interface User {
  id: string
  /** Unique, lower case, HANDLE_RE; what `#/u/:handle` names. */
  handle: string
  name: string
  /** The avatar is drawn from this (initials on a colour); no picture is ever fetched. */
  avatarSeed: number
  homeTrackId: string | null
  bio: string
}
export const HANDLE_RE = /^[a-z0-9_]{2,20}$/

export interface UserProfile {
  user: User
  isMe: boolean
  following: boolean
  followers: number
  stats: { laps: number; tracks: number; records: number }
}

export interface Track {
  id: string
  name: string
  country: string
  lengthM: number
  /** A closed line, [x, y] in local metres, y up; the first point is the start line. */
  outline: [number, number][]
}

export interface TrackPage {
  track: Track
  /** The fastest lap shared here, any class; null when nobody has shared one. */
  record: LapPost | null
  laps: number
  drivers: number
  /** The classes with at least one lap here, in VEHICLE_CLASSES order. */
  classes: VehicleClass[]
}

/** One lap's telemetry, downsampled: `t.length` samples at equal steps of the lap's distance, from
 *  the start line (0) to the finish (lengthM). All five arrays have the same length (≥ 2). */
export interface LapTrace {
  lengthM: number
  /** Elapsed seconds; t[0] = 0, the last is the lap time. Δ between two laps is read off these. */
  t: number[]
  speed: number[]
  x: number[]
  y: number[]
  minSpeed: number
  maxSpeed: number
}

export interface LapPost {
  id: string
  author: User
  track: Pick<Track, 'id' | 'name' | 'country' | 'lengthM'>
  /** Seconds, to the millisecond. */
  lapTimeS: number
  createdAt: number
  vehicleClass: VehicleClass
  conditions: Conditions
  caption: string
  visibility: Visibility
  /** Each third of the lap's distance; they sum to lapTimeS to the millisecond. */
  sectorsS: number[]
  trace: LapTrace
  /** The lap's video (WEB-100); absent when the lap was shared without one. */
  media?: LapMedia
  likeCount: number
  commentCount: number
  likedByMe: boolean
}

/** The clip of a shared lap. The post is there first, 'preparing'; its author's page then makes the
 *  clip and hands it over (`setMedia`). */
export interface LapMedia {
  state: 'preparing' | 'ready' | 'failed'
  /** One line fit to be shown, when it failed. */
  line?: string
  /** The clip's first frame, a small JPEG; may be there while the clip is not. */
  posterUrl: string | null
  /** Set when ready, and only then. */
  video: ClipVideo | null
}
export interface ClipFigures {
  bytes: number
  width: number
  height: number
  durationS: number
  /** Seconds into the clip at each sample of the lap's trace: what ties the picture to the telemetry.
   *  Same length as `trace.t`, ascending. Not `trace.t` itself: the camera's clock is not the GPS's,
   *  and the clip starts on a frame, not on the line. */
  t: number[]
}
export interface ClipVideo extends ClipFigures {
  /** H.264 MP4 with its index first, to be given to a <video> as it is. The player seeks at every move of the
   *  cursor, so the address must answer byte ranges (`Accept-Ranges: bytes`, 206 to a `Range`), and
   *  must stay good for as long as a page is open. Here: an object URL of a file in OPFS. */
  url: string
}
/** What the author's page reports. The bytes go up once, with 'ready'; a poster may come before. */
export type MediaUpdate =
  | { state: 'preparing'; poster?: Blob }
  | ({ state: 'ready'; video: Blob } & ClipFigures)
  | { state: 'failed'; line: string }

export interface Comment {
  id: string
  postId: string
  author: User
  text: string
  createdAt: number
}
export const COMMENT_MAX = 500
export const CAPTION_MAX = 280

/** A driver's best lap on a track. Equal times share a rank, and the next rank is skipped. */
export interface LeaderboardEntry {
  rank: number
  /** Seconds behind rank 1 of the same (filtered) table; 0 for the leader. */
  gapS: number
  post: LapPost
}
export interface LeaderboardFilters {
  vehicleClass?: VehicleClass
}

/** `next` is opaque: pass it back for the following page; null = the end. */
export interface Page<T> {
  items: T[]
  next: string | null
}
export type FeedPage = Page<LapPost>
/** Whose laps Home shows: everyone's, or those of the people I follow (mine are not among them). */
export type FeedScope = 'everyone' | 'following'

export interface ProfileDraft {
  handle: string
  name: string
  bio?: string
}

/** What the analysis app hands over when a lap is shared. */
export interface ShareDraft {
  /** A known track, or a new one by name (its outline and length are taken from this lap). */
  track: { id: string } | { name: string }
  lapTimeS: number
  trace: LapTrace
  vehicleClass: VehicleClass
  conditions: Conditions
  caption: string
  visibility: Visibility
  /** A clip will follow: the post starts with `media.state` 'preparing'. */
  video?: boolean
}

/** Every method rejects with this and nothing else; `message` is one line fit to be shown. */
export type SocialErrorCode = 'not-found' | 'signed-out' | 'invalid' | 'taken' | 'forbidden' | 'unavailable'
export class SocialError extends Error {
  readonly code: SocialErrorCode
  constructor(code: SocialErrorCode, message: string) {
    super(message)
    this.code = code
  }
}

export interface SocialApi {
  /** Newest first; 'everyone' unless said. Signed out, 'following' is empty. */
  feed(cursor?: string | null, scope?: FeedScope): Promise<FeedPage>
  /** The record of every track that has one, by track name (Home's rail). */
  records(): Promise<LapPost[]>

  tracks(): Promise<Track[]>
  /** Every track with its record and counts, by name (the Tracks page). */
  trackPages(): Promise<TrackPage[]>
  track(id: string): Promise<TrackPage>
  trackLaps(id: string, cursor?: string | null): Promise<FeedPage>
  leaderboard(trackId: string, filters?: LeaderboardFilters): Promise<LeaderboardEntry[]>

  user(handle: string): Promise<UserProfile>
  userLaps(handle: string, cursor?: string | null): Promise<FeedPage>
  /** Sets, not toggles, so a retried request is harmless. */
  follow(handle: string, on?: boolean): Promise<UserProfile>

  post(id: string): Promise<LapPost>
  like(postId: string, on?: boolean): Promise<Pick<LapPost, 'likedByMe' | 'likeCount'>>
  /** Oldest first. */
  comments(postId: string): Promise<Comment[]>
  comment(postId: string, text: string): Promise<Comment>
  share(draft: ShareDraft): Promise<LapPost>
  /** The clip of one of the user's own laps, as its making goes: harmless to repeat. */
  setMedia(postId: string, update: MediaUpdate): Promise<LapPost>
  /** The signed-in user's laps on a track, quickest first (none when signed out): what "Compare
   *  with my lap" offers. */
  myLaps(trackId: string): Promise<LapPost[]>
  /** Only the author's own; its likes, comments and video go with it. */
  remove(postId: string): Promise<void>

  /** The signed-in user, or null. Likes, comments, follows and shares need one ('signed-out'). */
  me(): Promise<User | null>
  updateMe(draft: ProfileDraft): Promise<User>
  /** STUBS: a local profile, no password and no network. A real sign-in replaces these two. */
  signIn(draft: ProfileDraft): Promise<User>
  signOut(): Promise<void>
}
