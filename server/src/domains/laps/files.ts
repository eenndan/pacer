// A lap as a file, out and in (lapFile.ts, inOut.ts). The container is the page's to write and to read; here is what goes into it, and the keeping of what came.
import { asked } from '../../../../web/src/compare/level'
import { sessionOf } from '../../../../web/src/social/checks'
import type { LapPost, LapTelemetry, SharedLap, Track, User } from '../../../../web/src/social/contracts'
import { checkLap, driverOf, free, idOf, ofItsTrack, refuse } from '../../../../web/src/social/lapCheck'
import { plain } from '../../../../web/src/social/maths'
import { trackLike } from '../../../../web/src/social/sameTrack'
import { unweighed } from '../../../../web/src/social/setup'
import { no, need, type Ctx, type Sent } from '../../ctx'
import { mediaUrl, trackOf, type TrackRow } from '../../dress'
import { limit } from '../../limit'
import { used } from '../../media'
import { hashOf } from '../../session'
import { list, sql, type Sql } from '../../sql'
import { seesTrack } from '../../tracks'
import { clipOf, files, posterOf } from './media'
import { isObject, ownLap, whole } from './own'
import { TRACK_NAME_MAX, putTelemetry } from './share'

/** `clip` and `poster` are addresses: the page makes the bytes of them (web/online/api.ts). */
export interface Exported { lap: SharedLap; clip?: string; poster?: string }
export async function exportPost(c: Ctx, postId: string, withWeight = false): Promise<Exported> {
  const r = await ownLap(c, postId, 'Only its author can save a lap as a file.'), [p, t, o] = await Promise.all([whole(c, r.id), c.one<TrackRow>(sql`SELECT * FROM tracks WHERE id = ${r.track_id}`), r.tele_key ? c.env.MEDIA.get(r.tele_key) : null])
  const video = p.media?.video, clip = video && r.clip_key ? mediaUrl(r.clip_key) : undefined, telemetry = await o?.json<LapTelemetry>()
  return { lap: checkLap({ ...p, setup: withWeight === true ? p.setup : unweighed(p.setup), track: trackOf(t!), telemetry, sharedAt: p.createdAt, clip: video ?? undefined }, "This lap can't go in a file"), ...(clip ? { clip, ...(r.poster_key ? { poster: mediaUrl(r.poster_key) } : {}) } : {}) }
}

const driver = (l: SharedLap): string => `f:${l.author.handle}:${l.author.name}`
interface Here { id: string; kept_by: string | null; said_by: string | null; media_state: string | null; trace: string }
/** This lap as it is here already: my own, or this very driver's out of a file. By its line and its clock, whatever day it was sent (WEB-229). */
async function twin(c: Ctx, id: string, lap: SharedLap): Promise<Here | undefined> {
  const all = await c.all<Here>(sql`SELECT l.id, l.kept_by, l.said_by, l.media_state, d.trace FROM laps l JOIN lap_data d ON d.lap_id = l.id WHERE l.author_id = ${c.who} AND l.gone_at IS NULL AND (l.lap_time_s = ${lap.lapTimeS} OR l.id = ${id}) LIMIT 50`), at = all.find((x) => x.id === id)
  if (at && by(at)?.id !== driver(lap)) refuse(`it is here already, from ${by(at)?.name}`)
  const t = lap.trace.t.join(), same = all.filter((x) => (JSON.parse(x.trace) as LapPost['trace']).t.join() === t)
  return at ?? same.find((x) => !x.kept_by) ?? same.find((x) => by(x)?.id === driver(lap))
}
const by = (h: Here): User | null => (h.said_by ? JSON.parse(h.said_by) as User : null)

/** Whom the file names, as somebody the keeper knows: never one who is here (lapFile.ts `driverOf`). */
async function friendOf(c: Ctx, a: SharedLap['author']): Promise<User> {
  const from = a.handle === 'you' ? 'friend' : a.handle.slice(0, 16)
  const [kept, near] = await Promise.all([c.all<{ said_by: string }>(sql`SELECT DISTINCT said_by FROM laps WHERE kept_by = ${c.who} AND said_by IS NOT NULL LIMIT 2000`), c.all<{ handle: string }>(sql`SELECT handle FROM users WHERE handle >= ${from} AND handle < ${`${from}{`} LIMIT 2000`)])
  return driverOf(a, kept.map((k) => JSON.parse(k.said_by) as User), near.map((u) => u as User))
}
/** The circuit it was driven on, by its shape; else a new one, under a name nobody has. */
async function trackFor(c: Ctx, t: SharedLap['track']): Promise<{ id: string; add?: Sql }> {
  const key = plain(t.name), near = await c.all<TrackRow>(sql`SELECT * FROM tracks t WHERE length_m > ${t.lengthM * 0.97} AND length_m < ${t.lengthM * 1.031} AND ${seesTrack(c)} ORDER BY name_key = ${key} DESC, ABS(length_m - ${t.lengthM}) LIMIT 200`), is = trackLike<Track>({ ...t }, near.map(trackOf))
  if (is) return { id: is.id }
  const name = /^My track( \d+)?$/.test(t.name) ? 'Unnamed track' : t.name, some: string[] = []
  free(name, TRACK_NAME_MAX, ' ', (n) => some.push(n) < 100)   // the names it may have, in their order
  const there = new Set((await c.all<{ name_key: string }>(sql`SELECT name_key FROM tracks WHERE name_key IN ${list(some.map(plain))}`)).map((x) => x.name_key)), called = some.find((n) => !there.has(plain(n))), id = `u-${crypto.randomUUID()}`
  if (!called) throw no(`There are too many tracks called ${name}.`)
  return { id, add: sql`INSERT INTO tracks (id, name, name_key, country, length_m, outline, added_by, added_at) VALUES (${id}, ${called}, ${plain(called)}, ${t.country}, ${t.lengthM}, ${JSON.stringify(t.outline)}, ${c.who}, ${c.now})` }
}

export async function importPost(c: Ctx, given: SharedLap, bytes: { clip?: unknown; poster?: unknown } = {}): Promise<{ post: LapPost; added: boolean }> {
  need(c)
  if (!isObject(bytes)) throw no('That could not be read.')
  const lap = ofItsTrack(checkLap(given)), session = lap.session && sessionOf(lap.session, lap.lapTimeS)
  if (session === null) refuse("its session's laps are not a session")
  if (!bytes.clip !== !lap.clip) refuse('its video is missing')
  await limit(c, 'import', 200, 36e5)
  const film = bytes.clip ? await clipOf(c, bytes.clip, lap.clip!, lap.trace.t.length) : undefined, poster: Sent | undefined = film && bytes.poster ? await posterOf(c, bytes.poster) : undefined   // a picture of no video is nobody's
  // A lap deleted and opened again has the same id, but files of its own: the old ones may be on their way out.
  // The same lap has the same id for whoever keeps it, and another for everybody else who does.
  const own = `f-${(await hashOf(`${c.who}|${await idOf(lap)}`)).slice(0, 32)}`
  for (let n = 0; n < 3; n++) {
    const here = await twin(c, own, lap)
    if (here && (!film || !here.kept_by || here.media_state === 'ready')) return { post: await whole(c, here.id), added: false }
    const id = here?.id ?? own, f = files(id, { clip: film?.clip.key, poster: poster?.key }), show = film && sql`UPDATE laps SET media_state = 'ready', media_line = NULL, media_at = ${c.now}, clip_key = ${film.clip.key}, poster_key = COALESCE(${poster?.key}, poster_key), clip = ${JSON.stringify(film.figures)} WHERE id = ${id}`
    const pictures = film ? [...f.before, show!, sql`UPDATE lap_data SET clip_t = ${JSON.stringify(film.t)} WHERE lap_id = ${id}`, ...f.after] : []
    if (here) { await c.batch(pictures); return { post: await whole(c, id), added: false } }
    const [track, author] = await Promise.all([trackFor(c, lap.track), friendOf(c, lap.author)]), tele = lap.telemetry ? await putTelemetry(c, id, lap.telemetry, crypto.randomUUID()) : null, { weightKg, weightFor: _, ...drove } = lap.setup ?? {}
    try {
      // Its keeper is its author here, so that no count or rank of anybody's has it (see.ts `ranks`, `kept_by`); whose it is, the file says. Its weight was put in to be read.
      await c.batch([
        ...(track.add ? [track.add] : []),
        sql`INSERT INTO laps (id, author_id, kept_by, said_by, track_id, lap_time_s, created_at, vehicle_class, conditions, visibility, caption, setup, weight_kg, weight_for, sectors, session, level_s, demo, tele_key) VALUES (${id}, ${c.who}, ${c.who}, ${JSON.stringify(author)}, ${track.id}, ${lap.lapTimeS}, ${Math.min(lap.sharedAt, c.now)},
          ${lap.vehicleClass}, ${lap.conditions}, ${lap.visibility}, ${lap.caption}, ${Object.keys(drove).length ? JSON.stringify(drove) : null}, ${weightKg}, 'public', ${JSON.stringify(lap.sectorsS)}, ${session ? JSON.stringify(session) : null}, ${asked(lap.trace).levelS}, ${!!lap.demo}, ${tele})`,
        sql`INSERT INTO lap_data (lap_id, trace) VALUES (${id}, ${JSON.stringify(lap.trace)})`,
        ...(tele ? [used(tele, `lap:${id}`)] : []),
        ...pictures,
      ])
      return { post: await whole(c, id), added: true }
    } catch (e) {
      // The same file opened twice at once, or its track came meanwhile: looked at again.
      if (n === 2 || !/UNIQUE/.test(String(e))) throw e
    }
  }
  throw no('That could not be kept.')
}
