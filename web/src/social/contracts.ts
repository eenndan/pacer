// The social app's data contract (WEB-98): everything the views know about people, tracks and
// shared laps. The views call ONE interface, `SocialApi`; today `localApi.ts` answers it from
// synthetic sample content and this browser's IndexedDB, and an HTTP client can replace it in
// `api.ts` without a view changing. So every type here is plain JSON (no typed array, no Date, no
// Blob; the one exception is the bytes of a clip, `MediaUpdate` and `LapFiles`), every method is async, and every list is
// paged by an opaque cursor.
//
// Units are the app's (AGENTS.md rule 5): metres, seconds, m/s; ×3.6 only at display. Dates are
// epoch milliseconds. Map points are LOCAL metres about an origin of the lap's own: a shared lap
// never carries a latitude, a longitude, a file name or anything else that says where or on what
// it was filmed.

import type { Attach, ClubWas, Reacted } from '../community/types'
import type { Drawing } from '../compare/drawing'

/** The class tags offered; a plain word each, never a make or a series. */
export const VEHICLE_CLASSES = ['Rental', 'Junior', 'Senior', 'Shifter', 'Car', 'Other'] as const
export type VehicleClass = (typeof VEHICLE_CLASSES)[number]
export const CONDITIONS = ['Dry', 'Damp', 'Wet'] as const
export type Conditions = (typeof CONDITIONS)[number]
/** Who may see a post (WEB-111: enforced). Its author always may; 'followers': whoever follows the author; 'private':
 *  nobody else. For any other reader the lap is not there: in no list, count, search or activity, and `post(id)` is
 *  'not-found'. Only public laps are ranked: records and leaderboards leave the others out, for their author too. What is only
 *  the author's own (their best, whom they are ahead of) counts all they drove where there is a server (SRV-102). */
export const VISIBILITIES = ['public', 'followers', 'private'] as const
export type Visibility = (typeof VISIBILITIES)[number]

/** What a lap was driven with (WEB-283), as its driver typed it, each part optional: nothing is measured, and nothing is worked out from it but what differs. */
export const KART_TYPES = ['Four-stroke', 'Two-stroke', 'Gearbox', 'Electric'] as const
export type KartType = (typeof KART_TYPES)[number]
export const TYRE_UNITS = ['sessions', 'laps'] as const
/** How much the set had done, 0: new. */
export interface TyreAge { n: number; of: (typeof TYRE_UNITS)[number] }
/** The kart, or the car, and its driver together, kg: from, to. */
export const WEIGHT_KG = [40, 3000] as const
export interface LapSetup {
  kartType?: KartType
  tyres?: TyreAge
  /** To the 100 g. There only for whom its driver lets see it; to anybody else as if it was never said. */
  weightKg?: number
  /** Who sees the weight, of those who see the lap. Told to its driver alone, and there exactly when the weight is; 'private' unless chosen. */
  weightFor?: Visibility
}
/** Each absent to stay as it is, null to be taken away. */
export type SetupEdit = { [K in Exclude<keyof LapSetup, 'weightFor'>]?: LapSetup[K] | null } & Pick<LapSetup, 'weightFor'>

export interface User {
  id: string
  /** Unique, lower case, HANDLE_RE; what `#/u/:handle` names. */
  handle: string
  name: string
  /** The avatar is drawn from this (initials on a colour); no picture is ever fetched. */
  avatarSeed: number
  homeTrackId: string | null
  bio: string
  /** What they mostly drive (WEB-109); absent or null: not said. */
  vehicleClass?: VehicleClass | null
  /** The kart and its engine, in the driver's own words; one line, KART_MAX at most. */
  kart?: string
  /** A server's word for somebody only a lap file names (SRV-20): no account, now or later. Their id begins with `f:` and their handle with `~`, which no account's can. */
  byFile?: true
}
export const KART_MAX = 60
export const HANDLE_RE = /^[a-z0-9_]{2,20}$/

export interface UserProfile {
  user: User
  isMe: boolean
  following: boolean
  followers: number
  /** `records`: the class records this driver holds now, as the Records page lists them. */
  stats: { laps: number; tracks: number; records: number }
  /** `user.homeTrackId` with its name (WEB-109); null: none, or one that is gone. */
  homeTrack?: Pick<Track, 'id' | 'name'> | null
  /** What the reader did about them (WEB-111), absent: not. Nobody else is told. Of a driver the reader has blocked only
   *  this page is left, without laps, so that it can be undone; for the one blocked, the page is 'not-found'. */
  muted?: boolean
  blocked?: boolean
  /** Pinned as a rival (WEB-119); absent: not. The reader's own business: nobody else is told, they included. */
  rival?: boolean
  /** The reader is told of each day on which they share (SRV-99), from a server; absent: not. Nobody else is told that. */
  bell?: boolean
}

// ---- keeping others out (WEB-111) ---------------------------------------------------------------

/** Who may comment on one's laps. Their author always may. */
export const COMMENTERS = ['everyone', 'followers', 'nobody'] as const
export type Commenters = (typeof COMMENTERS)[number]
export interface Privacy {
  /** What the share sheet starts from. */
  visibility: Visibility
  /** Holds from now on, on every lap of one's own; what was said before stays. */
  comments: Commenters
  /** Who may publish comparisons with one's laps (WEB-204); absent: everyone. */
  compare?: Commenters
  /** Who may write to one (WEB-204); absent: 'following'. Anybody else's first message is a request; with 'only' there is none, they cannot ask (SRV-102). */
  messages?: Messagers
}
export const MESSAGERS = ['everyone', 'following', 'only', 'nobody'] as const
export type Messagers = (typeof MESSAGERS)[number]
export interface Hidden { muted: User[]; blocked: User[] }
/** Clubs and challenges the reader hid (WEB-173). */
export interface HiddenGroups { clubs: Pick<Club, 'id' | 'name'>[]; challenges: Pick<Challenge, 'id' | 'title'>[] }

export const REPORT_REASONS = ['Not a real lap', 'Spam', 'Rude or hateful', 'Threatens somebody', 'Shows someone who did not agree to it', 'A child is shown, named or written to', 'Something else'] as const
export type ReportReason = (typeof REPORT_REASONS)[number]
/** The last three on a server alone (SRV-98): 'notice' is one in words, from somebody who may have no account (web/online/notice.tsx). */
export type ReportKind = 'driver' | 'lap' | 'comment' | 'club' | 'challenge' | 'message' | 'story' | 'analysis' | 'analysis-comment' | 'duel-word' | 'day-word' | 'review' | 'club-post' | 'club-answer' | 'notice'
/** What the reader reported, as it was then: it outlives what it is about. */
export interface Report {
  id: string
  kind: ReportKind
  reason: ReportReason
  at: number
  /** The driver, or whose lap or comment it is; of a club or a challenge (WEB-173) who made it, absent where that is not known. For the others always there where it is reported; in the list of one's reports not of what is there no more for whoever reported it, nor any of what follows (SRV-102). */
  who?: User
  /** The club or the challenge (WEB-173). */
  about?: { id: string; name: string }
  lap?: { id: string; trackName: string; lapTimeS: number }
  text?: string
  /** What is wrong with it, as whoever reported it wrote (SRV-98): for them and for who decides, never for whose it is. */
  note?: string
}
/** So long, about ten words: one thing to look at. Who has more to say writes a letter. */
export const NOTE_MAX = 120, NOTE_LONG = `Say why in ${NOTE_MAX} characters at most.`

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
  /** The fastest public lap here, any class; null when there is none. */
  record: LapPost | null
  laps: number
  drivers: number
  /** The classes with at least one lap here, in VEHICLE_CLASSES order. */
  classes: VehicleClass[]
  /** The reader added this track by sharing a lap there, or by opening a lap file of one, so its name is theirs to change (WEB-109, `renameTrack`). */
  mine?: boolean
}

/** No lap's time is left open by more than this: past it, it is none (LapTrace.openMs). */
export const OPEN_MOST_MS = 2000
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
  /** WEB-285: recorded by another logger, not a GoPro: its clock is taken for the least steady there is (compare/steady.ts). */
  logger?: true
  /** SRV-34: how far the lap's time is known, whole ms, 1 to 2000 (analysis/open.ts): nearer to it than this another lap is level. Said by the page that measured it, from
   *  the whole recording, and by nothing in the lap; so on a board it counts only against its own lap (compare/level.ts `placeLevel`). Absent: not said, or no more than any clock's. */
  openMs?: number
  /** SRV-40: how far GPS had drifted at DRIFT_AT places an equal part of the lap's distance apart, both ends too: east, north, east, north ..., decimetres. x and y are as they
   *  were measured; less this they are where the kart was. Only of a recording whose GPS wanders, worked out of all its laps (analysis/steady.ts), which a lap alone can't show. */
  drift?: number[]
}
/** Every second or two of a lap: the drift changes within 15 to 30 s. And no receiver that is off by more has timed a lap. */
export const DRIFT_AT = 33, DRIFT_MOST_DM = 1000

/** A lap's telemetry as the analysis views need it (WEB-102): the trace's own columns, four samples for
 *  each of its steps (maths.ts TELEMETRY_N), so both give the same time at the trace's samples. */
export interface LapTelemetry extends LapTrace {
  /** g at the same samples: across the kart (+ left) and along it (+ accelerating). Not `lat` and `long`: a
   *  check for a position in a post may then look for those two words. Absent when the recording had none;
   *  `source` says what measured it. */
  g?: { across: number[]; along: number[]; source: 'accl' | 'gps' }
}

/** What a lap was, on its track in its class, when it was shared (WEB-102). Derived from the laps that
 *  exist, so a deleted lap counts for nothing, before or after. Equal times are neither. */
export interface Honour {
  /** Quicker than every earlier lap of the class there, or than every earlier one of the author's own: a server counts those the reader may see, one's own all, so that one's best is one's best (SRV-102.9); a store of one machine
   *  the public ones. */
  kind: 'record' | 'best'
  /** Seconds quicker than what stood; null: the first lap there (a first own lap is no 'best'). */
  byS: number | null
  /** Nothing quicker has been shared since. */
  stands: boolean
  /** Under this many seconds it is level with what stood (compare/level.ts `placeLevel`). Absent: 0.07. */
  levelS?: number
}

/** One timed lap of a shared session (WEB-109). */
export interface SessionLap {
  /** Its number in the recording, from 1. */
  n: number
  /** Seconds, to the millisecond. */
  timeS: number
  /** As LapPost.sectorsS. Absent: the lap has no line to split. */
  sectorsS?: number[]
  /** Counts neither for the best lap nor for the consistency: it left the line, or the GPS dropped out in it. */
  off?: boolean
}
/** A session: the timed laps of one recording as they were driven, two or more, ascending by `n`. No clock time. */
export interface SessionLaps {
  /** The lap the post is of: its `timeS` is the post's `lapTimeS`. */
  bestN: number
  laps: SessionLap[]
}
export const SESSION_LAPS_MAX = 500

export interface LapPost {
  id: string
  author: User
  /** The reader shared it (WEB-173); absent: somebody else did, or it came in a file. */
  mine?: boolean
  /** The day it was driven, 'YYYY-MM-DD', where its driver chose to say it (SRV-64): told to them alone. To others it is a lap of that day (community/types.ts DayPage). */
  droveOn?: string
  track: Pick<Track, 'id' | 'name' | 'country' | 'lengthM'>
  /** Seconds, to the millisecond. */
  lapTimeS: number
  createdAt: number
  vehicleClass: VehicleClass
  conditions: Conditions
  /** Absent: nothing was said, or nothing this reader may see. */
  setup?: LapSetup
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
  /** On the reader's own shelf (`save`); absent: not (WEB-107). Nobody else is told. */
  savedByMe?: boolean
  /** The id of the reader's goal to beat this very lap (WEB-119); absent: none. Nobody else is told. */
  goal?: string
  honour?: Honour
  /** As its trace's (LapTrace.openMs), for where a lap is told of without it. */
  openMs?: number
  /** Under this many seconds its time is level with another lap's, by how unsteady its clock is (WEB-275, compare/level.ts): from its trace when it was
   *  shared, never from what a file says. Absent: 0.07. Beside another lap the larger of the two counts. */
  levelS?: number
  /** Seconds slower than the record of its class at its track as it stands, to the millisecond; 0: nothing there is
   *  quicker (WEB-114). Derived from the laps that exist, as `honour` is. Absent: not known, or a lap that ranks nowhere (WEB-111)
   *  and is behind no record; then nothing is said. */
  toRecordS?: number
  /** SRV-100: it stands as the record, and nobody else has a lap on that leaderboard: then it is praised as no record. */
  alone?: true
  /** The session this is the best lap of, when a whole session was shared (WEB-109). A session is therefore a lap's
   *  post with this beside it: one id, one thread, one place in every list, record and leaderboard. Absent: a lap
   *  shared alone, as every post before. */
  session?: SessionLaps
  /** Set when the reader may not comment (WEB-111): who may. */
  commentsFor?: Exclude<Commenters, 'everyone'>
  /** How far behind the record of its class at its track the lap is, as a part of it: 0 is the record, 0.03 is
   *  3% slower. Only in a feed sorted by 'pace' (WEB-105). Below 0: a lap that is not public, and quicker than the record;
   *  absent, and then last: not public, and its class has no record there. */
  offRecord?: number
  /** It came out of a lap file somebody sent (WEB-115, `importPost`): the reader's own copy, seen by nobody else and
   *  ranked nowhere (WEB-111). Its author is known by what the file says alone,
   *  and the reader may take it away again (`remove`). Absent: shared here, or by the backend's own say. */
  source?: 'file'
  /** A lap of the demo (WEB-181): made up, driven by nobody. Said wherever the lap is shown; it ranks nowhere, and is nobody's best,
   *  goal or progress. Absent: not. */
  demo?: true
  /** Whom the caption names (WEB-117); absent: nobody this reader may know of. */
  mentions?: Mention[]
  /** When its caption, class, conditions, kart type or tyres were last changed (WEB-117); absent: never. A change of the weight is not told: not everyone sees it. */
  editedAt?: number
}
/** What an author may change of a lap once it is shared (WEB-117), each absent to stay as it is. What was driven, that is its time, its
 *  thirds, its telemetry, its track and its session, is not among them, and never will be. */
export interface PostEdit { caption?: string; vehicleClass?: VehicleClass; conditions?: Conditions; setup?: SetupEdit; /** Takes it back; it can't be set later. */ droveOn?: null; /** What the form began with, each field by itself: only what was changed in it is written (meanwhile.ts). */ was?: Partial<Pick<PostEdit, 'caption' | 'vehicleClass' | 'conditions'>> & { kartType?: unknown; tyres?: unknown; weight?: { kg: number; for: string } | null } }

/** An `@handle` in a caption or a comment, as whom its writer meant (WEB-117). The text itself stays plain text. */
export interface Mention {
  /** As it is in the text, in lower case and without the `@`; their handle may be another by now. */
  handle: string
  user: Pick<User, 'id' | 'handle' | 'name'>
}
/** More than this in one text are only words. */
export const MENTIONS_MAX = 10

/** A lap as it is handed to a friend (WEB-115): what `share` and `setMedia` take, said once, in plain JSON, and nothing
 *  more. No id, no counts, nothing of who liked it, nothing that says where, when or on what it was filmed. */
export interface SharedLap {
  author: Pick<User, 'handle' | 'name' | 'avatarSeed'>
  track: Pick<Track, 'name' | 'country' | 'lengthM' | 'outline'>
  lapTimeS: number
  /** LapPost.createdAt: when it was shared, not when it was driven. */
  sharedAt: number
  vehicleClass: VehicleClass
  conditions: Conditions
  /** Never with `weightFor`; with the weight only where its driver put it in. */
  setup?: LapSetup
  caption: string
  visibility: Visibility
  /** For other readers of the file; `importPost` works them out from the trace. */
  sectorsS: number[]
  trace: LapTrace
  telemetry?: LapTelemetry
  session?: SessionLaps
  /** As LapPost.demo. */
  demo?: true
  /** The clip's figures; there exactly when the clip goes with it. */
  clip?: ClipFigures
}
/** The clip (MP4) and its first frame (JPEG): with `setMedia`'s, the only bytes in the interface. */
export interface LapFiles { clip?: Blob; poster?: Blob }

/** The clip of a shared lap. The post is there first, 'preparing'; its author's page then makes the
 *  clip and hands it over (`setMedia`). */
export interface LapMedia {
  state: 'preparing' | 'ready' | 'failed' | 'still'   // 'still' (WEB-218): a cover its author chose, and no video
  /** One line fit to be shown, when it failed. */
  line?: string
  /** The clip's first frame, a small JPEG; may be there while the clip is not. */
  posterUrl: string | null
  /** Set when ready, and only then, by `post(id)`; a list may leave it out (null), and need not make it. */
  video: ClipVideo | null
  /** Its driver's own, on a server that puts films away that nobody looks at (SRV-44): only the small one is left, or the cover. */
  less?: 'small' | 'cover'
  /** The same: what it comes to, and when, unless somebody watches it; and that its driver said it stays. */
  leaves?: { to: 'small' | 'cover'; at: number }
  kept?: true
}
export interface ClipFigures {
  bytes: number
  width: number
  height: number
  durationS: number
  /** Frames a second (WEB-105): what one step of a frame is. Absent on clips made before: 29.97. */
  fps?: number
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
  /** An unshared lap of the open recording that runs over into its next file: that file, and where in this one's seconds it begins. */
  next?: { url: string; at: number }
  /** Of the same: seconds between its key frames, which a quick drag goes by (clipSync.ts). */
  keyS?: number
  /** The same film in few bytes, frame for frame (SRV-44, online/fit.ts); absent: there is none. */
  small?: SmallFilm
}
export interface SmallFilm { url: string; bytes: number; width: number; height: number }
/** What the author's page reports. The bytes go up once, with 'ready'; a poster may come before. */
export type MediaUpdate =
  | { state: 'preparing'; poster?: Blob }
  | ({ state: 'ready'; video: Blob } & ClipFigures)
  | { state: 'failed'; line: string }
  | { state: 'still'; poster: Blob }

export interface Comment {
  id: string
  postId: string
  author: User
  text: string
  createdAt: number
  /** The place on the lap it is about (WEB-107): metres from the start line along the lap, 0 to its
   *  `trace.lengthM`. Absent: the whole lap, as every comment made before. What the place is called ("C4") is
   *  the reader's page to say. */
  atM?: number
  /** By an invented driver of the sample content. A backend never says so. */
  sample?: boolean
  /** The comment it answers (WEB-117), itself no answer: there is one level. Without `atM`. */
  replyTo?: string
  /** As LapPost.mentions. */
  mentions?: Mention[]
  /** When its text was last changed (WEB-117); absent: never. */
  editedAt?: number
  /** Absent: none, and not by me (WEB-117). */
  likeCount?: number
  likedByMe?: boolean
  /** WEB-204: the end of the stretch it is about, with `atM`; the lap compared beside it; a question its lap's driver ticked off; the reactions. */
  toM?: number
  vs?: string
  answered?: true
  reacted?: Reacted
  /** WEB-219: drawn on the paused pictures (compare/drawing.ts). */
  drawing?: Drawing
}
/** For how long whoever deleted a comment can take that back, seconds (WEB-117). */
export const UNDO_S = 60
export const COMMENT_MAX = 500
export const CAPTION_MAX = 280

/** A driver's best lap on a track. Equal times share a rank, and the next rank is skipped. */
export interface LeaderboardEntry {
  rank: number
  /** Seconds behind rank 1 of the same (filtered) table; 0 for the leader. */
  gapS: number
  post: LapPost
  /** Under so many seconds it is level with the first, and with the place above, by what their lines show of their receivers (boards/lined.ts). Absent: they show nothing. */
  lined?: readonly [number, number]
}
export interface LeaderboardFilters {
  vehicleClass?: VehicleClass
  /** These two since WEB-112; all given apply together, before each driver's best is taken. */
  conditions?: Conditions
  /** Shared at this time or later, epoch milliseconds. */
  since?: number
  /** Of a club's members alone (WEB-126). An unknown club: 'not-found'. */
  clubId?: string
}

/** A lap where only its facts are wanted: no trace, no counts. */
export type LapRef = Pick<LapPost, 'id' | 'author' | 'lapTimeS' | 'createdAt' | 'levelS' | 'openMs'> & {
  /** SRV-97.1: under how many seconds its line leaves it level with others of the same answer, by their ids: a ref has no line to ask. */
  beside?: Record<string, number>
}
/** One turn of a record: who set it, by how much, and until when it stood (null: it stands). */
export interface RecordStep { lap: LapRef; byS: number | null; until: number | null; /** As Honour.levelS. */ levelS?: number }
export interface ClassRecord {
  vehicleClass: VehicleClass
  /** The quickest lap; of equal ones the earliest. The same lap as history[0].lap. */
  lap: LapRef
  /** To the next driver's best (0 for a tie); null when nobody else has a lap in the class. */
  marginS: number | null
  /** Under this many seconds the two are level (LapPost.levelS). Absent: 0.07. */
  levelS?: number
  second: User | null
  /** Newest first; the last is the first lap shared there. */
  history: RecordStep[]
}
export interface TrackRecords {
  track: LapPost['track']
  /** In VEHICLE_CLASSES order, those with a lap. */
  classes: ClassRecord[]
}

// ---- WEB-112: a track's drivers, its best segments, two drivers, Explore -------------------------------

/** Who drives at a track, by the laps they have shared there. */
export interface Regular { user: User; laps: number; bestS: number }
/** A lap's clock alone: what its time through any part of the track is read from. `t` is elapsed seconds at equal steps
 *  of the lap's distance, 0 to the lap time: the telemetry's column (`telemetry()`), or the trace's where that is all. */
export interface LapClock extends LapRef { t: number[] }

/** Two drivers on one track, in one class. */
export interface SharedTrack {
  track: LapPost['track']
  /** The class both have driven there; null: they share none, and each lap is that driver's best of any class. */
  vehicleClass: VehicleClass | null
  a: LapPost
  b: LapPost
}
/** Of the laps `userLaps` has for this reader. */
export interface UserFront {
  /** The lap nearest its record; null: there is none. */
  best: LapPost | null
  /** The same among those whose video is ready, else `best`. */
  cover: LapPost | null
  /** Where they have a lap, and where one with a video: the last shared there first. */
  tracks: Pick<Track, 'id' | 'name'>[]
  filmed: Pick<Track, 'id' | 'name'>[]
}
export interface Versus { a: UserProfile; b: UserProfile; /** By track name, then class. Empty: never at one track. */ tracks: SharedTrack[] }

// ---- WEB-119: a driver's own progress, goals and rivals ------------------------------------------------

/** One shared lap where only its place in a driver's progress is wanted. */
export interface ProgressLap extends Pick<LapPost, 'id' | 'lapTimeS' | 'createdAt' | 'conditions' | 'levelS' | 'openMs' | 'droveOn'> {
  /** The timed laps it is the best of: those of its session, or 1. */
  timed: number
}
/** What a driver has shared at one track in one class, oldest first: at least one lap. */
export interface TrackProgress { track: LapPost['track']; vehicleClass: VehicleClass; laps: ProgressLap[] }

/** A time to beat: one typed in, or that of a lap the reader sees. */
export type GoalDraft = { trackId: string; vehicleClass: VehicleClass; timeS: number } | { postId: string }
/** Private to who set it. Derived from the laps there are, but for its first five fields. */
export interface Goal {
  id: string
  track: LapPost['track']
  vehicleClass: VehicleClass
  /** Seconds, to the millisecond. A lap's time is kept as it was, also when the lap goes. */
  targetS: number
  setAt: number
  /** The lap it is to beat, while the reader may see it. */
  lap?: LapRef
  /** The user's quickest lap of the class there, whoever may see it; null: none yet. */
  best: LapRef | null
  /** The lap to look for the missing time against, while the goal is open: `lap`, or, for a time and for a lap of one's own,
   *  the slowest public lap there that is quicker than it, not by somebody muted. Null: there is none. */
  against: LapRef | null
  /** The user's first lap since `setAt` that is strictly quicker; absent: none yet, or it was deleted. */
  reached?: LapRef
}

/** So many drivers may be pinned as rivals at once. */
export const RIVALS_MAX = 5

// ---- WEB-131: what a shared lap says, and whose lap to learn from ----------------------------------------

/** A quicker lap to learn from. */
export interface Teacher {
  post: LapPost
  /** Seconds quicker than `LearnFrom.mine`, to the millisecond, above 0. */
  byS: number
  /** How many comments its own driver pinned to a place of it (WEB-120's notes). */
  notes: number
}
export interface LearnFrom {
  track: LapPost['track']
  vehicleClass: VehicleClass
  /** The user's quickest lap there in the class, whoever may see it. */
  mine: LapRef
  /** At most three, the nearest first, one a driver; public laps, none by somebody the user muted. Empty: there is none. */
  laps: Teacher[]
}
/** One of the user's own laps among those of its class at its track, as they are now. */
export interface LapPlace {
  /** 1 and the other drivers with a strictly quicker public lap; null: the lap is not public, so it has no place. */
  rank: number | null
  /** The drivers with a public lap there. */
  drivers: number
  /** The user's quickest lap there of those shared before it, whoever may see it; null: it is their first. */
  best: LapRef | null
  /** The record as it stands, which may be this very lap; null: there is no public lap. */
  record: LapRef | null
  /** The user's goals that this lap reached. */
  goals: Goal[]
}

/** Something to look at, for someone who follows nobody yet. Every list is short, whole and the reader's to see. */
export interface Explore {
  /** The class records that stand now, the last set first. */
  records: { track: LapPost['track']; vehicleClass: VehicleClass; lap: LapRef; byS: number | null; /** As Honour.levelS. */ levelS?: number }[]
  /** The laps nearest the record of their class at their track without being it: a driver's best there, `offRecord` set. */
  near: LapPost[]
  /** The laps most saved to study. How many have saved one is all that is told, never who, and not under SAVES_TOLD. */
  studied: { post: LapPost; saves: number }[]
  /** The tracks with the most laps and comments in the last 30 days (`recent`), then the most laps. */
  tracks: { page: TrackPage; recent: number }[]
  /** Drivers the reader does not follow: those holding the most records, then the most laps in the last 30 days (`recent`). */
  drivers: { profile: UserProfile; recent: number }[]
}
export const SAVES_TOLD = 3

/** `next` is opaque: pass it back for the following page; null = the end. */
export interface Page<T> {
  items: T[]
  next: string | null
}
export type FeedPage = Page<LapPost>
/** Whose laps Home shows: everyone's, or those of the people I follow (mine are not among them). */
export type FeedScope = 'everyone' | 'following'
/** 'pace': nearest to the record of its class at its track first, whatever the track. Equal ones newest first. */
export type FeedSort = 'newest' | 'pace'
/** What a driver's laps are narrowed to. */
export type UserLapsQuery = Pick<FeedQuery, 'trackId' | 'video'>
/** What Home is narrowed to (WEB-105); all of them at once, each absent for "any". */
export interface FeedQuery {
  scope?: FeedScope
  trackId?: string
  vehicleClass?: VehicleClass
  conditions?: Conditions
  /** Only laps whose video is ready. */
  video?: boolean
  /** Shared at this time or later, epoch milliseconds. */
  since?: number
  sort?: FeedSort
  /** The laps of a club's members, the reader's own among them (WEB-126). An unknown club: 'not-found'. */
  clubId?: string
}

// ---- WEB-126: clubs and challenges ---------------------------------------------------------------------

/** Drivers who race together. Whoever wants to is in, and out again; who made it may change what it says, and close it (WEB-173). */
export interface Club {
  id: string
  name: string
  about: string
  /** Null: none, or one the reader does not know of (as UserProfile.homeTrack). */
  homeTrack: Pick<Track, 'id' | 'name'> | null
  /** How many are in it, of those the reader may know of. */
  members: number
  /** The reader is in it. */
  member: boolean
  /** The reader made it (WEB-173), in it or not: `editClub` and `closeClub` are theirs. */
  mine?: boolean
  /** The reader hid it (WEB-173, `hideGroup`): it is in no list of theirs. */
  hidden?: boolean
  /** Of the sample content. A backend never says so. */
  sample?: boolean
}
export interface ClubPage extends Club {
  /** Who joined first is first. */
  people: User[]
  /** Where the members have a public lap, by track name, and in which classes: what a leaderboard can be asked for. */
  boards: { track: LapPost['track']; classes: VehicleClass[] }[]
}
export const CLUB_NAME_MAX = 40
/** A driver's own name. 40 was too short for some that people have (SRV-101). */
export const DRIVER_NAME_MAX = 60
export const ABOUT_MAX = 160
export interface ClubDraft {
  name: string
  about?: string
  homeTrackId?: string | null
  /** As ShareDraft.key. */
  key?: string
}

/** What the maker of a club may change (WEB-173), each absent to stay as it is; `homeTrackId: null`: none. */
export type ClubEdit = Partial<Pick<ClubDraft, 'name' | 'about' | 'homeTrackId'>> & { /** As PostEdit.was. */ was?: Partial<Pick<ClubDraft, 'name' | 'about' | 'homeTrackId'>> }

/** A track, a class, perhaps a condition, and a time. `startsAt` is in it, `endsAt` is not. */
export interface ChallengeDraft {
  title: string
  trackId: string
  vehicleClass: VehicleClass
  conditions?: Conditions
  /** For this club's members; its maker is one of them. Absent: for everyone. */
  clubId?: string
  /** Epoch milliseconds; absent: from now on. Never in the past, or it would be known who leads. */
  startsAt?: number
  /** At least CHALLENGE_MIN_MS and at most CHALLENGE_MAX_MS after the start. */
  endsAt: number
  /** As ShareDraft.key. */
  key?: string
}
/** What the maker of a challenge may change until it ends (WEB-173), each absent to stay as it is; `conditions: null`: any. Once somebody else has a
 *  lap in it, only the title: what they drove for stays. */
export interface ChallengeEdit { title?: string; trackId?: string; vehicleClass?: VehicleClass; conditions?: Conditions | null; startsAt?: number; endsAt?: number; /** As PostEdit.was. */ was?: Omit<ChallengeEdit, 'was'> }
export const TITLE_MAX = 60
export const CHALLENGE_MIN_MS = 3600e3
export const CHALLENGE_MAX_MS = 366 * 864e5

/** By the clock of whoever answers. */
export type ChallengeState = 'upcoming' | 'running' | 'finished'
/** Derived from the laps there are, but for what its maker said. A lap counts that ranks (public, not out of a file, not the demo's), of the track, the
 *  class and the condition, *shared* from `startsAt` to before `endsAt`: a lap does not say when it was driven. Of a club's, by whoever is in
 *  the club, or was when it ended. Once it has ended a lap can leave it (deleted, hidden, edited), and none can come in: not one first made
 *  public, nor one put into the class, after the end. */
export interface Challenge {
  id: string
  title: string
  track: LapPost['track']
  vehicleClass: VehicleClass
  conditions?: Conditions
  club?: { id: string; name: string; member: boolean }
  startsAt: number
  endsAt: number
  /** Whoever made it ended it before its day. */
  closed?: true
  state: ChallengeState
  /** How many have a lap in it. */
  drivers: number
  /** The quickest lap in it; of equal ones the earliest. */
  leader: LapRef | null
  /** How many more are level with it (LapPost.levelS), so that nobody has won alone. Absent: none. */
  level?: number
  /** Where the reader is; absent: no lap of theirs counts. */
  me?: { rank: number; gapS: number; postId: string; /** They are level with the first, or the first with another. */ level?: true }
  /** The reader made it. */
  mine?: boolean
  /** As Club.hidden. */
  hidden?: boolean
  /** Of the sample content. A backend never says so. */
  sample?: boolean
}
/** `standings`: each driver's best lap that counts, ranked as a leaderboard is. */
export interface ChallengePage extends Challenge { standings: LeaderboardEntry[] }
/** A club's page: the first few in it, and where its leaderboards are. */
/** `by`: who made it and is in it, for its members, from a server alone. */
export interface ClubTop extends Club { by?: User; people: User[]; boards: { track: Pick<Track, 'id' | 'name'>; classes: ClubPage['boards'][number]['classes'] }[] }
export interface ClubsPage extends Page<Club> { total: number }
/** `state`: the one asked for, else the first there is any of. */
export interface ChallengesPage extends Page<Challenge> { state: ChallengeState }
/** One lap in one challenge it counts in. `rank`: null when a quicker lap of the same driver stands there. */
export interface LapStanding { challenge: Pick<Challenge, 'id' | 'title' | 'state' | 'endsAt'>; rank: number | null; of: number }
/** So long before its end a challenge is said to end soon. */
export const ENDING_MS = 864e5

/** Something another driver did about the user (WEB-105). `lap` is the user's own; `by` is the lap that beat it. Of a 'reply' to the
 *  user's comment and of a 'mention' (WEB-117) `lap` is the one it was said on or of, whoever's it is: always one the user may see. */
export interface ActivityItem {
  id: string
  /** Since WEB-119 also 'goal', the user's own `lap` that reached a goal of theirs (`who` is the user), and 'rival', the lap (`by`)
   *  with which a pinned rival got ahead of the user's best (`lap`), unless it is a 'beaten' already; `followed`: whom the user follows and did not pin (SRV-101).
   *  Since WEB-126, of a challenge with a lap of the user's in it: 'ending', ENDING_MS before its end, if they were in it by then; 'ended'; both
   *  with `who` the user and `rank` of `of` as it stands now; and 'passed', the lap (`by`) with which `who` got ahead of the user's best there (`lap`). */
  kind: 'like' | 'comment' | 'follow' | 'beaten' | 'goal' | 'rival' | 'reply' | 'mention' | 'ending' | 'ended' | 'passed'
    // WEB-204. A page skips a kind it does not know. `open`: where it leads.
    | 'analysis' | 'duel' | 'duel-turn' | 'duel-ended' | 'review-asked' | 'reviewed' | 'message' | 'corner-lost' | 'reaction' | 'badge'
    // WEB-288, a lap that came as a file: `by` is it, `text` 'answered', 'back' (then `wasS` is the same driver's lap before) or ''; `waits`: nothing was done about it yet.
    | 'friend'
    // SRV-6, from a server alone: staff took something of the reader's out of sight, or put it back; `text` says what.
    | 'notice'
    // SRV-46: `who` asks whether the reader was there too; `text` 'answered', 'in' (they are in the reader's day) or 'over' (`who` the reader); `trackName`, `href`.
    | 'day'
    // SRV-99, from a server: the maker of a `club` the reader is in says `text` to everybody (`asks`: whether they come that day, and they have not said); and of the reader's own word, that `who` answered, the last of `of`; `yes` come.
    | 'club' | 'club-answer'
    // SRV-99, from a server: `who`, for whom the reader rang the bell, shared `of` laps on a day, the last of them `lap`.
    | 'posted'
  wasS?: number
  followed?: true
  trackName?: string
  waits?: true
  /** With 'review-asked', from a server: the reader has answered it. */
  done?: true
  open?: Attach
  /** With 'reviewed', from a server (SRV-97.20): nobody had asked for it, or it was put right since. */
  review?: { offered?: true; changed?: true }
  /** With 'corner-lost' (WEB-217): the corner most was lost in, and by how much; `text` names them all, `by` is the lap that took them. */
  corner?: { n: number; ms: number }
  /** WEB-219: where it leads, where no Attach says it: a thread of messages. */
  href?: string
  club?: { id: string; name: string }
  /** The day it asks about, and that the reader has not answered. */
  on?: string
  /** Its time, 09:00, where one is said. */
  onAt?: string
  asks?: true
  /** Results that were told, and changed since. */
  old?: true
  /** It was called off; `had`: the date they had said that they come to, where it was another by then. */
  off?: true
  had?: string
  /** It was changed since the reader said whether they come: `was`, what it was then, where date, time or place are others now (`trackName`: where it is). */
  changed?: { was?: ClubWas; words?: true; laps?: true }
  yes?: number
  /** WEB-219: with 'reaction', where on the lap, metres. */
  place?: { atM: number }
  at: number
  who: User
  lap?: { id: string; trackName: string; vehicleClass: VehicleClass; lapTimeS: number }
  /** With `by`: under this many seconds the two laps are level (LapPost.levelS). Absent: 0.07. */
  levelS?: number
  text?: string
  by?: { id: string; lapTimeS: number }
  /** With 'goal': the time that was to beat. */
  targetS?: number
  challenge?: Pick<Challenge, 'id' | 'title'>
  rank?: number
  of?: number
  /** Done by an invented driver of the sample content. A backend never says so. */
  sample?: boolean
}
/** `seenAt`: how far the user had read before this answer. */
export interface ActivityPage { items: ActivityItem[]; next: string | null; seenAt: number; /** With the first page, from a server (SRV-99): what somebody waits for the reader's answer to, newest first, on this page or further back. Absent: nothing. */ waiting?: ActivityItem[] }

/** What a search finds, best match first: a word of the name (or the handle, or the country) that begins so, then any
 *  place in it. Accents and capitals do not count. An empty question finds everyone and every track. */
export interface SearchResults { drivers: UserProfile[]; tracks: TrackPage[] }

export interface ProfileDraft {
  /** As PostEdit.was, of one that is there. */
  was?: Partial<Omit<ProfileDraft, 'was'>>
  handle: string
  name: string
  /** These are kept as they were when absent (WEB-109: all but `bio`). */
  bio?: string
  /** The hue of the avatar is this modulo 360. */
  avatarSeed?: number
  /** null: none. An unknown one is 'not-found'. */
  homeTrackId?: string | null
  vehicleClass?: VehicleClass | null
  kart?: string
}

/** How far the reader is with learning a lap, corner by corner (WEB-120). Their own notes to themselves: nobody else is told. */
export interface Lesson {
  /** The corners they marked as tried, by number (the track's, WEB-109), ascending. */
  tried: number[]
  /** How many the lap has, as the last mark said; 0: none is marked. */
  of: number
}
export interface StudiedLap extends Lesson { post: LapPost }
/** More corners than any circuit has. */
export const CORNERS_MAX = 200

/** What the analysis app hands over when a lap is shared. */
export interface ShareDraft {
  /** Made by the client, KEY_RE, one for each lap it means to share (WEB-111): said again with the same one, `share`
   *  answers with the lap it made the first time, and makes no second. Once that lap is deleted: 'not-found'. */
  key?: string
  /** A known track, or a new one by name (its outline and length are taken from this lap). */
  track: { id: string } | { name: string }
  lapTimeS: number
  trace: LapTrace
  /** Kept beside the post, for `telemetry()`; without it the trace answers. */
  telemetry?: LapTelemetry
  vehicleClass: VehicleClass
  conditions: Conditions
  /** 'invalid' for anything LapSetup does not name. */
  setup?: LapSetup
  caption: string
  visibility: Visibility
  /** A clip will follow: the post starts with `media.state` 'preparing'. */
  video?: boolean
  /** As LapPost.demo. */
  demo?: true
  /** The whole session, this lap being its best (WEB-109): 'invalid' unless lap `bestN` is there with this time. */
  session?: SessionLaps
  /** As LapPost.droveOn: only where the driver switched it on. The lap then counts in that day and not in that of posting. */
  droveOn?: string
}

export const KEY_RE = /^[\w-]{8,64}$/

/** Every method rejects with this and nothing else; `message` is one line fit to be shown. */
export type SocialErrorCode = 'not-found' | 'signed-out' | 'invalid' | 'taken' | 'forbidden' | 'unavailable' | 'changed'
export class SocialError extends Error {
  readonly code: SocialErrorCode
  /** With 'changed': how it stands now, of the fields that were changed elsewhere since the form was opened (meanwhile.ts). */
  readonly now?: object
  constructor(code: SocialErrorCode, message: string, now?: object) {
    super(message)
    this.code = code
    if (now) this.now = now
  }
}

export interface SocialApi {
  /** Newest first and everyone's, unless said. Signed out, 'following' is empty. A cursor belongs to its query. */
  feed(cursor?: string | null, query?: FeedQuery): Promise<FeedPage>
  search(text: string): Promise<SearchResults>
  /** Newest first. Signed out, there is none. */
  activity(cursor?: string | null): Promise<ActivityPage>
  /** How many are newer than what was seen. */
  unread(): Promise<number>
  /** Everything up to this time was read; an earlier time than the last changes nothing. */
  seen(at: number): Promise<void>
  /** The record of every track that has one, by track name (Home's rail). */
  records(): Promise<LapPost[]>
  /** Every track with a lap, by name, and the record of each class there with its history. */
  /** With a track's id (WEB-112): that one alone, or none when nobody has a lap there. */
  recordBook(trackId?: string): Promise<TrackRecords[]>

  tracks(): Promise<Track[]>
  /** Every track with its record and counts, by name (the Tracks page). */
  trackPages(): Promise<TrackPage[]>
  track(id: string): Promise<TrackPage>
  /** Another name for a track the user added (WEB-109): 'forbidden' for any other, 'taken' when a track has it. */
  renameTrack(id: string, name: string): Promise<Track>
  trackLaps(id: string, cursor?: string | null): Promise<FeedPage>
  leaderboard(trackId: string, filters?: LeaderboardFilters): Promise<LeaderboardEntry[]>

  /** Who has shared the most laps there (WEB-112), then the quicker. */
  regulars(trackId: string): Promise<Regular[]>
  /** The clocks of every lap of a class at a track (WEB-112), oldest first: what the best of everyone is made of. */
  lapClocks(trackId: string, vehicleClass: VehicleClass): Promise<LapClock[]>
  explore(): Promise<Explore>

  user(handle: string): Promise<UserProfile>
  /** Two drivers at the tracks they share (WEB-112). A driver and themselves: 'invalid'. */
  versus(handleA: string, handleB: string): Promise<Versus>
  /** What a driver has shared, track by track and class by class, of the laps the reader may see (WEB-119): the last shared there first. */
  progress(handle: string): Promise<TrackProgress[]>
  /** `limit`: so many to a page (WEB-257), 100 at most; it may answer with fewer and a cursor. `only` (SRV-85): those at one track, those whose video is ready. */
  userLaps(handle: string, cursor?: string | null, limit?: number, only?: UserLapsQuery): Promise<FeedPage>
  /** What a driver's page says of all their laps before any of them is looked through (SRV-85). Of somebody blocked: nothing. */
  userFront(handle: string): Promise<UserFront>
  /** Sets, not toggles, so a retried request is harmless. */
  follow(handle: string, on?: boolean): Promise<UserProfile>

  post(id: string): Promise<LapPost>
  /** The lap in full, for "Open in analysis"; never part of a post or a list. */
  telemetry(postId: string): Promise<LapTelemetry>
  like(postId: string, on?: boolean): Promise<Pick<LapPost, 'likedByMe' | 'likeCount'>>
  /** Oldest first. */
  comments(postId: string): Promise<Comment[]>
  /** `atM`: Comment.atM; refused off the lap. `key`: as ShareDraft.key, one for each comment. 'forbidden' where the lap's
   *  author does not take the reader's (LapPost.commentsFor). `replyTo` (WEB-117): the comment it answers, one of this lap's;
   *  an answer to an answer is one to the comment both are under. */
  comment(postId: string, text: string, atM?: number, key?: string, replyTo?: string): Promise<Comment>
  /** Another text for a comment of one's own (WEB-117), where one may still comment. Its place and what it answers stay. */
  editComment(id: string, text: string, was?: string): Promise<Comment>
  /** Of one's own comments, or of those on one's own lap (WEB-117), with the answers to it. For everyone at once. */
  deleteComment(id: string): Promise<void>
  /** Takes back a delete of one's own, within UNDO_S: the comment, its answers and its likes as they were. Later: 'not-found'.
   *  One that stands is answered as it is: the undo was asked again. */
  restoreComment(id: string): Promise<Comment>
  /** Sets, as `like` does. */
  likeComment(id: string, on?: boolean): Promise<Pick<Comment, 'likedByMe' | 'likeCount'>>
  /** Whom to offer while `@text` is typed (WEB-117): a few, whom the user follows first; nobody blocked or muted, and not the user. */
  mentionable(text: string): Promise<User[]>
  /** Puts a lap on the user's shelf, or takes it off (WEB-107). Sets, as `like` does. */
  save(postId: string, on?: boolean): Promise<Pick<LapPost, 'savedByMe'>>
  /** The shelf, the last put there first; a lap deleted since is not on it. Signed out, it is empty. */
  saved(cursor?: string | null): Promise<FeedPage>
  /** What the reader marked on a lap (WEB-120); nothing, signed out. */
  lesson(postId: string): Promise<Lesson>
  /** Marks a corner of a lap as tried, or takes the mark back. `of`: how many corners the lap has. Sets, as `like` does. */
  tryCorner(postId: string, corner: number, of: number, on?: boolean): Promise<Lesson>
  /** The laps with a corner marked, the last marked first; one the reader may not see any more is not among them. */
  lessons(cursor?: string | null): Promise<Page<StudiedLap>>
  /** Answers with the post, its `honour` with it: what the sheet congratulates on. 'invalid' unless `lapTimeS` is the last
   *  time of the trace and of the telemetry, and for a trace with anything LapTrace does not name (WEB-111). */
  share(draft: ShareDraft): Promise<LapPost>
  /** The clip of one of the user's own laps, as its making goes: harmless to repeat. 'invalid' when the figures are not
   *  those of the file (WEB-111). */
  setMedia(postId: string, update: MediaUpdate): Promise<LapPost>
  /** The words and tags of one of the user's own laps (WEB-117); 'invalid' for anything PostEdit does not name. Every record, rank and
   *  filter goes by the new class at once, as if it had been shared in it. */
  editPost(postId: string, change: PostEdit): Promise<LapPost>
  /** How many of the user's own laps say their weight, and all of them without it, at once or not at all (WEB-292). What else a lap was driven
   *  with stays, and nobody is told: no lap counts as edited for it. */
  weighed(): Promise<number>
  unweigh(): Promise<number>
  /** Who may see one of the user's own laps, from now on (WEB-111). Its place in time stays that of the share. */
  setVisibility(postId: string, visibility: Visibility): Promise<LapPost>
  /** One of the user's own laps, to be given to somebody (WEB-115): `clip` and `poster` once its video is ready. Another's is
   *  'forbidden'. lapFile.ts makes one file of it. Without the weight, unless asked for (WEB-283). */
  exportPost(postId: string, withWeight?: boolean): Promise<{ lap: SharedLap } & LapFiles>
  /** Keeps a lap somebody gave the user, under its author's name (WEB-115). Everything in it is a stranger's: whatever is
   *  out of its range is 'invalid', and then nothing is kept. `added` is false when the lap was here already: that one
   *  is the answer, with the clip it lacked if this brings one. Needs nobody signed in. */
  importPost(lap: SharedLap, files?: LapFiles): Promise<{ post: LapPost; added: boolean }>
  /** The signed-in user's laps on a track, quickest first (none when signed out): what "Compare
   *  with my lap" offers. `only` (WEB-185): of those that are ranked, or the quickest so many; a backend may answer more, whoever asks looks. */
  myLaps(trackId: string, only?: { ranked?: boolean; limit?: number }): Promise<LapPost[]>
  /** Only the author's own, or one from a file (`source`); its likes, comments and video go with it. */
  remove(postId: string): Promise<void>
  /** Everything the user shared, at once or not at all (WEB-111): every lap as `remove` does, every comment they wrote,
   *  the tracks they added where nobody else has a lap. Their profile, likes, follows and shelf stay. */
  removeAll(): Promise<{ laps: number; comments: number }>

  /** Keeps a driver's laps out of the user's feed, and only there (WEB-111). Sets, as `follow` does; oneself: 'invalid'. */
  mute(handle: string, on?: boolean): Promise<UserProfile>
  /** Neither sees the other any more, anywhere; what either wrote on the other's laps, and their likes there, are gone for
   *  everyone; neither follows the other, also after it is undone. Sets, as `follow` does; oneself: 'invalid'. */
  block(handle: string, on?: boolean): Promise<UserProfile>
  /** Pins a driver as a rival (WEB-119). Sets, as `follow` does; oneself, or one more than RIVALS_MAX: 'invalid'; one the user
   *  blocked: 'forbidden'. A block takes the pin away, both ways. */
  rival(handle: string, on?: boolean): Promise<UserProfile>
  /** The user against each of their rivals, as `versus(me, rival)` has them, in the order they were pinned. Signed out: none. */
  rivals(): Promise<Versus[]>
  /** The user's goals: the open ones, the last set first, then the reached, the last reached first. Signed out: none. */
  goals(): Promise<Goal[]>
  /** The same target again is the same goal. 'invalid': no time, or one the user has beaten already. */
  setGoal(draft: GoalDraft): Promise<Goal>
  /** One that is not there is no error. */
  dropGoal(id: string): Promise<void>
  /** Laps a little quicker than the user's best (WEB-131), at the track and in the class of lap `postId`, itself not among them; without one, of
   *  the lap they shared last. The nearest is always there; the others are within 2 %, those with a video or notes first. Null: the
   *  user has no lap there, or is signed out. */
  learnFrom(postId?: string): Promise<LearnFrom | null>
  /** Where one of the user's own laps stands (WEB-131); another's: 'forbidden'. */
  standing(postId: string): Promise<LapPlace>
  /** Every club with somebody in it the reader may know of (WEB-126): the reader's own first, then the most members, then by name. */
  clubs(): Promise<Club[]>
  club(id: string): Promise<ClubPage>
  /** With whoever made it in it. 'taken': a club has the name. */
  makeClub(draft: ClubDraft): Promise<Club>
  /** Joins, or leaves. Sets, as `follow` does. A club nobody is in any more is gone, with its challenges: then the answer is null. */
  joinClub(id: string, on?: boolean): Promise<Club | null>
  /** By its maker alone (WEB-173), as are the next three: else 'forbidden'. 'taken': another club has the name. */
  editClub(id: string, change: ClubEdit): Promise<Club>
  /** For everyone at once, with its challenges; the laps stay. */
  closeClub(id: string): Promise<void>
  /** 'forbidden' once it has ended, and for anything but the title once somebody else has a lap in it. */
  editChallenge(id: string, change: ChallengeEdit): Promise<ChallengePage>
  /** Ends a running one now, with the laps it has: the result stays. One that has ended is no error; one that has not started: 'forbidden'. */
  closeChallenge(id: string): Promise<ChallengePage>
  /** Keeps a club, with its challenges, or a challenge out of the reader's lists, their laps' `challengesOf` and their activity (WEB-173); its page stays.
   *  Sets, as `mute` does. Nobody else is told. One of the reader's own making: 'invalid'. */
  hideGroup(kind: 'club' | 'challenge', id: string, on?: boolean): Promise<void>
  /** What the reader hid so and is still there, the last first. Signed out: none. */
  hiddenGroups(): Promise<HiddenGroups>
  /** Of everyone, or of one club: the running ones, the first to end first; the upcoming, the first to start first; the finished, the last first. */
  challenges(clubId?: string): Promise<Challenge[]>
  challenge(id: string): Promise<ChallengePage>
  /** 'forbidden' for a club the user is not in. */
  makeChallenge(draft: ChallengeDraft): Promise<ChallengePage>
  /** Only by its maker, and only until it ends or somebody else has a lap in it: else 'forbidden'. */
  dropChallenge(id: string): Promise<void>
  /** The challenges a lap counts in, in the order of `challenges()`; none for a lap that ranks nowhere. */
  challengesOf(postId: string): Promise<LapStanding[]>
  /** Whom the user muted and blocked, the last first. */
  hidden(): Promise<Hidden>
  /** `id`: a handle, or the id of a lap, a comment, a club or a challenge. Said again of the same thing, it changes the reason and the note. One's own, or a note longer than `NOTE_MAX`: 'invalid'. */
  report(kind: ReportKind, id: string, reason: ReportReason, note?: string): Promise<Report>
  /** The user's own, the last first. */
  reports(): Promise<Report[]>
  /** Takes one back; one that is not there is no error. */
  unreport(id: string): Promise<void>
  /** Signed out: everyone's laps and everyone's comments. */
  privacy(): Promise<Privacy>
  /** What is left out stays. */
  setPrivacy(change: Partial<Privacy>): Promise<Privacy>

  /** The signed-in user, or null. Likes, comments, follows, saves and shares need one ('signed-out'). */
  me(): Promise<User | null>
  /** Changes a profile that is signed in: 'signed-out' otherwise (WEB-111), only `signIn` signs in. */
  updateMe(draft: ProfileDraft): Promise<User>
  /** STUBS: a local profile, no password and no network. A real sign-in replaces these two. */
  signIn(draft: ProfileDraft): Promise<User>
  signOut(): Promise<void>
}
