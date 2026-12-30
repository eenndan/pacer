// What the long lists of boards are made of, a page at a time (SRV-75): shared by the page (pages.ts) and the server (server/src/pages.ts), so it imports only types.
import type { Kept } from '../compare/level'
import type { Middle } from '../social/shape'
import type { Club, ClassRecord, LapPost, LapRef, LeaderboardEntry, Page, SharedTrack, Track, TrackPage, TrackRecords, User, UserProfile, VehicleClass } from '../social/contracts'

/** A record: `post` its lap, `mine` the reader's own best of that class there. */
export interface RecordRow { track: TrackRecords['track']; r: ClassRecord; post?: LapPost; mine?: string }
/** Of one class, the newest first; `classes`: those that have a record anywhere. */
export interface RecordsPage extends Page<RecordRow> { cls: VehicleClass | null; classes: VehicleClass[] }
/** A track, and the reader's best there. */
export interface TrackRow { p: TrackPage; best?: Pick<LapPost, 'id' | 'lapTimeS'> }
/** Where a lap can be picked. */
export interface WhereRow { track: Track; laps: number; drivers: number; mine: boolean; friend: boolean }

/** The class the Records page opens with: the one picked, the reader's own, Senior, or the first there is. */
export const classToShow = (all: readonly VehicleClass[], picked?: VehicleClass | null, own?: VehicleClass | null): VehicleClass | null =>
  picked ?? (own && all.includes(own) ? own : all.includes('Senior') ? 'Senior' : all[0] ?? null)

/** A leaderboard: `total` drivers are on it, the last of them `slowestS` behind the first. `own`: where the reader's place is not among the items, who is just ahead of it, and it. */
export interface BoardPage extends Page<Placed> { total: number; slowestS: number; own: Placed[]; /** Of one that is longer than a page: social/shape.ts. */ middle?: Middle | null }
/** A place without its line: `levelS` and `openMs` say of its clock what that would (compare/level.ts). */
export interface Placed extends Omit<LeaderboardEntry, 'post'> { post: Omit<LapPost, 'trace'> & Kept & Partial<Pick<LapPost, 'trace'>> }
/** Which places: the first so many, those around a lap time, around a driver's own, the reader's own always; `q`: those of a name instead. A short leaderboard is all there. */
export interface Near { /** Up to 40. */ first: number; timeS?: number; userId?: string; q?: string; /** Without their lines, where nothing is drawn of them. */ bare?: boolean }
/** Of places without lines. */
export interface BareNear { rows: Placed[]; total: number }
/** They are in order, with their lines. `total`: how many there are, where more than the first few was asked for. */
export interface BoardNear { rows: LeaderboardEntry[]; total: number }

/** Two drivers (SRV-81): `total` tracks they share, at how many each is quicker, and some of them with their laps. */
export interface VersusPage extends Page<SharedTrack> { a: UserProfile; b: UserProfile; total: number; won: [number, number] }
/** The reader and one they pinned, as a table of times. A `Versus` is one. */
export interface Gaps { a: { user: User }; b: { user: User }; tracks: { track: Pick<Track, 'id' | 'name'>; vehicleClass: VehicleClass | null; a: GapLap; b: GapLap }[] }
export type GapLap = Pick<LapPost, 'id' | 'vehicleClass' | 'lapTimeS'> & Kept & Pick<LapRef, 'beside'>
/** The first few of a name; `total` of both. */
export interface Found { drivers: UserProfile[]; tracks: TrackPage[]; total: number }
/** What a track's page says of the place itself (SRV-103). `days`: those there from yesterday on, the first first: planned in the club, for whoever may read the club; and what the club told its people, for them alone. Both ends of one that is longer than a day. */
export interface Here { clubs: { club: Club; days?: { on: string; at?: string }[] }[]; others: Pick<Track, 'id' | 'name' | 'lengthM'>[] }
