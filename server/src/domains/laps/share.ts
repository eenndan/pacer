// A lap comes in: checked as a stranger's, its thirds and the grade of its clock worked out here, and kept with everything that follows from it in one batch.
import { asked } from '../../../../web/src/compare/level'
import { ms, sessionOf, traceHolds } from '../../../../web/src/social/checks'
import { CAPTION_MAX, CONDITIONS, KEY_RE, SocialError, VEHICLE_CLASSES, VISIBILITIES, type LapPost, type LapTrace, type ShareDraft } from '../../../../web/src/social/contracts'
import { checkLap } from '../../../../web/src/social/lapCheck'
import { plain } from '../../../../web/src/social/maths'
import { astray } from '../../../../web/src/social/layouts'
import { changed } from '../../../../web/src/social/setup'
import { keepClock } from '../../clocks'
import { lost, need, no, type Ctx } from '../../ctx'
import { trackOf, type TrackRow } from '../../dress'
import { limit } from '../../limit'
import { tell } from '../../live'
import { used } from '../../media'
import { sql, type Sql } from '../../sql'
import { knowsTrack } from '../../tracks'
import { isObject, mentioned, names, typed, whole } from './own'
import { hears, told } from './told'

export const TRACK_NAME_MAX = 60
/** What the page that stays on one's own machine calls a track nobody named (one's own laps come with it, private): no name for everybody. */
export const NAMELESS = /^(my|unnamed) track( \d+)?$/i
const FIELDS = ['key', 'track', 'lapTimeS', 'trace', 'telemetry', 'vehicleClass', 'conditions', 'setup', 'caption', 'visibility', 'video', 'demo', 'session', 'droveOn']
const NOT = "This lap can't be shared"

/** A draft with nothing in it but what the contract names, each value in its range. */
function checked(c: Ctx, v: unknown) {
  if (!isObject(v) || Object.keys(v).some((k) => !FIELDS.includes(k))) throw no(`${NOT}.`)
  const d = v as unknown as ShareDraft
  if (d.key !== undefined && (typeof d.key !== 'string' || !KEY_RE.test(d.key))) throw no("That can't be told apart from another.")
  if (typeof d.lapTimeS !== 'number' || !(d.lapTimeS > 0) || !traceHolds(d.trace, d.lapTimeS) || (d.telemetry !== undefined && !traceHolds(d.telemetry, d.lapTimeS, true)) ||
    !VEHICLE_CLASSES.includes(d.vehicleClass) || !CONDITIONS.includes(d.conditions) || !VISIBILITIES.includes(d.visibility)) throw no('This lap has no telemetry that can be shared.')
  if (typeof d.caption !== 'string' || ![undefined, true, false].includes(d.video) || ![undefined, true, false].includes(d.demo)) throw no(`${NOT}.`)
  if (d.session !== undefined && (!isObject(d.session) || !Array.isArray(d.session.laps))) throw no('This session has no laps that can be shared.')
  const lapTimeS = ms(d.lapTimeS) / 1000, on = <T extends LapTrace>(l: T): T => ({ ...l, t: l.t.map((t, i) => (i === l.t.length - 1 ? lapTimeS : Math.min(t, lapTimeS))) })
  // The very checks a lap out of a file goes through (BACKEND.md, WEB-152): its sizes, its ranges, a telemetry of this lap, a line as long as it says.
  const lap = checkLap({ author: { handle: 'nobody', name: 'Nobody', avatarSeed: 0 }, track: { name: 'Track', country: '', lengthM: d.trace.lengthM, outline: outlineOf(d.trace) }, lapTimeS, sharedAt: c.now, vehicleClass: d.vehicleClass, conditions: d.conditions,
    visibility: d.visibility, caption: '', trace: on(d.trace), ...(d.telemetry ? { telemetry: on(d.telemetry) } : {}), ...(d.session ? { session: d.session } : {}) }, NOT)
  const session = lap.session && sessionOf(lap.session, lapTimeS)
  if (session === null) throw no('This session has no laps that can be shared.')
  if (d.droveOn !== undefined && !dayHolds(d.droveOn, c.now)) throw no('That is no day it can have been driven on.')
  const setup = d.setup === undefined ? undefined : changed(undefined, d.setup, true), t = d.track as unknown
  if (!isObject(t) || Object.keys(t).length !== 1 || (typeof t.id !== 'string' && typeof t.name !== 'string')) throw no('Say which track it is.')
  const name = typeof t.name === 'string' ? typed(t.name, TRACK_NAME_MAX) : undefined
  if (name === '' || (name && d.visibility !== 'private' && NAMELESS.test(name))) throw no('Give the new track a name.')
  return { lap, session, setup, key: d.key, track: name === undefined ? { id: t.id as string } : { name }, caption: typed(d.caption, CAPTION_MAX), video: !!d.video, demo: !!d.demo, droveOn: d.demo ? undefined : d.droveOn }
}
/** A day there was: no clock on earth is more than 14 hours ahead. */
const dayHolds = (v: unknown, now: number): boolean => { if (typeof v !== 'string' || !/^20\d\d-\d\d-\d\d$/.test(v)) return false; const at = Date.parse(v); return at <= now + 14 * 36e5 && new Date(at).toISOString().slice(0, 10) === v }
export const outlineOf = (t: LapTrace): [number, number][] => t.x.slice(0, -1).map((x, i) => [x, t.y[i]!])

/** Bytes of the server's own making, kept as any file is: named in `blobs` first, so that one whose lap does not come is cleaned away. */
export async function putTelemetry(c: Ctx, id: string, telemetry: unknown, as = 'telemetry'): Promise<string> {
  const key = `laps/${id}/${as}.json`, text = JSON.stringify(telemetry)
  await c.run(sql`INSERT INTO blobs (key, user_id, size, type, at) VALUES (${key}, ${c.who}, ${text.length}, 'application/json', ${c.now})`)
  await c.env.MEDIA.put(key, text)
  return key
}
/** What a repeated request made the first time. */
async function made(c: Ctx, key: string): Promise<LapPost | null> {
  const r = await c.one<{ lap_id: string }>(sql`SELECT lap_id FROM lap_keys WHERE user_id = ${c.who} AND key = ${key}`)
  return r && whole(c, r.lap_id)
}

export async function share(c: Ctx, draft: ShareDraft): Promise<LapPost> {
  need(c)
  const { lap, session, setup, key, track, caption, video, demo, droveOn } = checked(c, draft), was = key ? await made(c, key) : null
  if (was) return was
  const known = await c.one<TrackRow>(sql`SELECT * FROM tracks WHERE ${track.id === undefined ? sql`name_key = ${plain(track.name)}` : sql`id = ${track.id}`}`)
  if (track.id !== undefined && !(known && (await knowsTrack(c, track.id)))) throw lost('That track')
  // A lap stands among those of its track: it has to be one of it, as far apart as two GPS may draw one circuit (layouts.ts, by sameTrack.ts).
  const way = known && astray(trackOf(known), lap.trace)
  // By a name, it is the name that is not to be had: whoever brings a lap tries the next one, for a hidden track is not told of (SRV-28).
  if (way) throw new SocialError(track.id === undefined ? 'taken' : 'invalid', way === 'turned' ? `This lap goes round ${known.name} the other way: it needs a track of its own.` : track.id === undefined ? `There is another track called ${known.name}. Give this one its own name.` : `This lap was not driven on ${known.name}.`)
  await limit(c, 'share', 200, 36e5)
  const id = `u-${crypto.randomUUID()}`, tele = lap.telemetry ? await putTelemetry(c, id, lap.telemetry) : null, named = await names(c, caption)
  // The demo is nobody's lap: it is shared with nobody (WEB-310).
  const visibility = demo ? 'private' : lap.visibility, { weightKg, weightFor, ...drove } = setup ?? {}, nameKey = track.name === undefined ? '' : plain(track.name)
  const where = track.id === undefined ? sql`name_key = ${nameKey}` : sql`id = ${track.id}`, mine = key ? sql`EXISTS (SELECT 1 FROM lap_keys WHERE user_id = ${c.who} AND key = ${key} AND lap_id = ${id})` : sql`1`
  const there: Sql = sql`EXISTS (SELECT 1 FROM laps WHERE id = ${id})`
  const clock = keepClock(id, (lap.telemetry ?? lap.trace).t, lap.lapTimeS)
  await c.batch([
    // Whoever has the key makes the lap; the other one of two at once makes nothing, neither track nor lap.
    ...(key ? [sql`INSERT INTO lap_keys (user_id, key, lap_id) VALUES (${c.who}, ${key}, ${id}) ON CONFLICT DO NOTHING`] : []),
    ...(track.name === undefined ? [] : [sql`INSERT INTO tracks (id, name, name_key, length_m, outline, added_by, added_at) SELECT ${`u-${crypto.randomUUID()}`}, ${track.name}, ${nameKey}, ${Math.round(lap.trace.lengthM)}, ${JSON.stringify(outlineOf(lap.trace))}, ${c.who}, ${c.now} WHERE ${mine} ON CONFLICT (name_key) DO NOTHING`]),
    sql`INSERT INTO laps (id, author_id, track_id, lap_time_s, created_at, vehicle_class, conditions, visibility, caption, mentions, setup, weight_kg, weight_for, sectors, session, level_s, open_ms, demo, media_state, media_at, tele_key, open_at, drove_on)
      SELECT ${id}, ${c.who}, tracks.id, ${lap.lapTimeS}, ${c.now}, ${lap.vehicleClass}, ${lap.conditions}, ${visibility}, ${caption}, ${named.length ? JSON.stringify(named) : null}, ${Object.keys(drove).length ? JSON.stringify(drove) : null}, ${weightKg}, ${weightFor ?? 'private'},
      ${JSON.stringify(lap.sectorsS)}, ${session ? JSON.stringify(session) : null}, ${asked(lap.trace).levelS}, ${asked(lap.trace).openMs}, ${demo}, ${video ? 'preparing' : null}, ${video ? c.now : null}, ${tele}, ${visibility === 'public' ? c.now : null}, ${droveOn ?? null} FROM tracks WHERE ${where} AND ${mine}`,
    sql`INSERT INTO lap_data (lap_id, trace) SELECT ${id}, ${JSON.stringify(lap.trace)} WHERE ${there}`,
    ...(clock ? [clock] : []),
    ...(tele ? [sql`${used(tele, `lap:${id}`)} AND ${there}`] : []),
    ...mentioned(c, id, named),
    ...told(c, { id, author: c.who, track: sql`(SELECT id FROM tracks WHERE ${where})`, vehicleClass: lap.vehicleClass, at: c.now, opens: true }),
  ])
  const p = (key ? await made(c, key) : null) ?? await whole(c, id)
  if (p.id === id) tell(c, await hears(c, id), { names: ['activity'] })
  return p
}
