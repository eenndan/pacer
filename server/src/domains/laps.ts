// One lap: sharing, its video, its words, who sees it, files in and out, deleting.
import type { LapTelemetry, SocialApi } from '../../../web/src/social/contracts'
import type { SocialPart, Table } from './table'
import { lost, no, wordIn, type Ctx, type Impl } from '../ctx'
import { laps } from '../dress'
import { ranks, seesLap } from '../see'
import { traceText } from '../short'
import { TRUE, sql } from '../sql'
import { editPost, setVisibility, unweigh, weighed } from './laps/edit'
import { exportPost, importPost } from './laps/files'
import { keepFilm, quietFilms } from './laps/films'
import { setMedia, stopped } from './laps/media'
import { remove, removeAll } from './laps/remove'
import { shorten } from './laps/shorten'
import { share } from './laps/share'
import { isObject, whole } from './laps/own'
import { oneWhole, readsWhole } from '../whole'

export const social = {
  share, setMedia, editPost, setVisibility, weighed, unweigh, importPost, remove, removeAll,
  /** The bytes as addresses, which the page's `exportPost` makes the files of (web/online/api.ts). */
  exportPost: exportPost as unknown as Impl<SocialApi>['exportPost'],
  post: (c, id) => whole(c, wordIn(id)),
  telemetry: async (c, id) => {
    const r = await c.one<{ tele_key: string | null; trace: string }>(sql`SELECT l.tele_key, d.trace FROM laps l JOIN lap_data d ON d.lap_id = l.id WHERE l.id = ${wordIn(id)} AND ${seesLap(c)}`)
    if (!r) throw lost('That lap')
    // Shared without: the trace is what there is.
    const text = (r.tele_key && await (await c.env.MEDIA.get(r.tele_key))?.text()) || traceText(r.trace)
    // A Response goes as it is (index.ts).
    return readsWhole(c) ? oneWhole(text) as unknown as LapTelemetry : JSON.parse(text) as LapTelemetry
  },
  /** At most 200: each has its trace with it. */
  myLaps: async (c, trackId, only = {}) => {
    if (!isObject(only) || (only.limit !== undefined && !(Number.isInteger(only.limit) && only.limit > 0))) throw no('That cannot be asked.')
    if (!c.me) return []
    // Those that rank by the index of one's own: left to itself the database looked for them from the top of the leaderboard, all of it for whoever never drove there (SRV-99).
    return laps(c, (await c.all<{ id: string }>(sql`SELECT l.id FROM laps l ${only.ranked ? sql`INDEXED BY laps_own` : sql``} WHERE l.author_id = ${c.who} AND l.kept_by IS NULL AND l.gone_at IS NULL AND l.track_id = ${wordIn(trackId)} AND ${only.ranked ? ranks() : TRUE}
      ORDER BY l.lap_time_s, l.created_at, l.id LIMIT ${Math.min(only.limit ?? 200, 200)}`)).map((r) => r.id))
  },
} satisfies SocialPart

export const more = { films: { keep: keepFilm } } satisfies Record<string, Table>

/** What falls due with time (cron.ts). */
export const due: ((c: Ctx) => Promise<unknown>)[] = [stopped, quietFilms, shorten]
