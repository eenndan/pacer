// What the long lists of boards are made of, a page at a time (SRV-75): shared by the page (pages.ts) and the server (server/src/pages.ts), so it imports only types.
import type { ClassRecord, LapPost, LeaderboardEntry, Page, Track, TrackPage, TrackRecords, VehicleClass } from '../social/contracts'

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
export interface BoardPage extends Page<LeaderboardEntry> { total: number; slowestS: number; own: LeaderboardEntry[] }
/** Some of its places, in order, with their lines: of a long one the first and those around a lap. */
export interface BoardNear { rows: LeaderboardEntry[]; total: number }
