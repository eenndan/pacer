// Duels (community.md §4.5). A duel keeps who, where and how; who leads is worked out from the laps there are, until its end: then the result is kept as
// figures, and no lap shared or deleted later changes it. Only public laps count, so both sides and everybody else read the same.
import { type Lap, lined } from '../../../../web/src/boards/lined'
import { placeFor } from '../../../../web/src/compare/level'
import type { LapRef, LapTelemetry, Track, User } from '../../../../web/src/social/contracts'
import { CONDITIONS, SocialError, VEHICLE_CLASSES, type Conditions, type VehicleClass } from '../../../../web/src/social/contracts'
import { ASK_MS, aheadOf, levelIn, scoresOf, type Two } from '../../../../web/src/duels/score'
import { DUEL_DAYS, DUEL_FORMATS, DUELS_MAX, type Duel, type DuelFormat, type DuelSide, type DuelWord } from '../../../../web/src/community/types'
import { between } from '../../between'
import { lost, mayNot, need, newId, no, type Ctx } from '../../ctx'
import { keptIn, peopleOf, personAt } from '../../dress'
import { limit } from '../../limit'
import { tell } from '../../live'
import { told } from '../../log'
import { say, unsay } from '../../news'
import { isBlocked, ranks, shownOf, stays, unblocked, unmuted } from '../../see'
import { traceIn } from '../../short'
import { and, list, sql, Sql } from '../../sql'
import { knowsTrack } from '../../tracks'
import type { Table } from '../table'
import { idIn, keyIn, obj, on, oneOf, text } from './given'

const DAY = 864e5, LOST = 'This duel', MANY = 60
interface Row { id: string; from_id: string; to_id: string; track_id: string; vehicle_class: string; conditions: string | null; format: DuelFormat; days: number; asked_at: number; answered_at: number | null; yes: number | null; ends_at: number; result: string | null }
interface Best { id: string; at: number; s: number; level_s: number | null; open_ms: number | null }
interface Kept { id: string; at: number; s: number }
interface Result { from: Kept | null; to: Kept | null; scores: Two; starts: Two; winner?: Duel['winner']; corners?: Duel['corners'] }

/** Between two others only one that was accepted is anybody's business. */
const shown = (c: Ctx): Sql => sql`(d.from_id = ${c.who} OR d.to_id = ${c.who} OR d.yes = 1) AND ${unblocked(c, sql`d.from_id`)} AND ${unblocked(c, sql`d.to_id`)}`
/** A lap `l` that counts in the duel `d`. */
const counts = and(sql`l.track_id = d.track_id AND l.vehicle_class = d.vehicle_class AND (d.conditions IS NULL OR l.conditions = d.conditions)`, ranks('l'))
/** The quickest that counts, of [from, to); of equal ones the first. */
const best = (who: 'from_id' | 'to_id', to: Sql, from: Sql = sql`0`): Sql => sql`(SELECT json_object('id', l.id, 'at', l.created_at, 's', l.lap_time_s, 'level_s', l.level_s, 'open_ms', l.open_ms) FROM laps l INDEXED BY laps_ranked WHERE l.author_id = ${new Sql(`d.${who}`, [])} AND ${counts} AND l.created_at >= ${from} AND l.created_at < ${to} ORDER BY l.lap_time_s, l.created_at LIMIT 1)`

/** The corners each is quicker through. Counted once for two laps: their telemetry never changes. */
async function cornersOf(c: Ctx, all: readonly { a: string; b: string; track: string }[]): Promise<Map<string, Duel['corners']>> {
  const key = (x: { a: string; b: string }): string => `${x.a}|${x.b}`, out = new Map<string, Duel['corners']>()
  if (!all.length) return out
  for (const r of await c.all<{ a_id: string; b_id: string; won: string }>(sql`SELECT s.* FROM json_each(${JSON.stringify(all.map((x) => [x.a, x.b]))}) j JOIN corner_scores s ON s.a_id = json_extract(j.value, '$[0]') AND s.b_id = json_extract(j.value, '$[1]')`)) out.set(`${r.a_id}|${r.b_id}`, JSON.parse(r.won) as Duel['corners'])
  // A few at a time: each is some work, and the next look has them.
  for (const x of all.filter((y) => !out.has(key(y))).slice(0, 6)) {
    try {
      const [{ compareMany }, { cornersOf: count }] = await Promise.all([import('../../compare.js'), import('../../../../web/src/duels/cuts')])
      const [a, b, t] = await Promise.all([lineOf(c, x.a), lineOf(c, x.b), c.one<{ outline: string }>(sql`SELECT outline FROM tracks WHERE id = ${x.track}`)])
      if (!a || !b || !t) continue
      const won = count(compareMany({ laps: [a, b], ref: 0, outline: JSON.parse(t.outline) as Track['outline'] }))
      out.set(key(x), won)
      await c.run(sql`INSERT INTO corner_scores (a_id, b_id, won) SELECT ${x.a}, ${x.b}, ${JSON.stringify(won)} WHERE (SELECT COUNT(*) FROM laps WHERE id IN (${x.a}, ${x.b})) = 2 ON CONFLICT DO NOTHING`)
    } catch (e) { console.error(JSON.stringify({ at: 'duel corners', ...told(e) })) }
  }
  return out
}
/** In full where it was shared so, else as its post has it. */
async function lineOf(c: Ctx, lap: string): Promise<LapTelemetry | null> {
  const o = await c.env.MEDIA.get(`laps/${lap}/telemetry.json`)
  if (o) return o.json<LapTelemetry>()
  const d = await c.one<{ trace: string }>(sql`SELECT trace FROM lap_data WHERE lap_id = ${lap}`)
  return d && traceIn<LapTelemetry>(d.trace)
}

/** Duels as they stand now, those whose two the reader may know of. One that has just ended is settled here, so that nobody reads it otherwise later. */
async function dressed(c: Ctx, rows: readonly Row[]): Promise<Duel[]> {
  if (!rows.length) return []
  const now = c.now, live = rows.filter((d) => !d.result).map((d) => d.id), began = sql`(CASE WHEN d.yes = 1 THEN d.answered_at ELSE ${now + 1} END)`, cut = sql`MIN(d.ends_at, ${now + 1})`, from = sql`(CASE WHEN d.yes = 1 AND d.format = 'improved' THEN d.answered_at ELSE 0 END)`
  const [people, tracks, laps] = await Promise.all([
    peopleOf(c, rows.flatMap((d) => [d.from_id, d.to_id])),
    c.all<{ id: string; name: string; country: string; length_m: number }>(sql`SELECT id, name, country, length_m FROM tracks WHERE id IN ${list(new Set(rows.map((d) => d.track_id)))}`),
    live.length ? c.all<{ id: string; a0: string | null; b0: string | null; a: string | null; b: string | null }>(sql`SELECT d.id, ${best('from_id', began)} AS a0, ${best('to_id', began)} AS b0, ${best('from_id', cut, from)} AS a, ${best('to_id', cut, from)} AS b FROM duels d WHERE d.id IN ${list(live)}`) : [],
  ])
  const read = (s: string | null): Best | null => (s ? JSON.parse(s) as Best : null), stand = new Map(laps.map((l) => [l.id, { before: [read(l.a0), read(l.b0)] as const, laps: [read(l.a), read(l.b)] as const }]))
  const won = await cornersOf(c, rows.flatMap((d) => { const s = stand.get(d.id), [a, b] = s?.laps ?? []; return d.format === 'corners' && a && b ? [{ a: a.id, b: b.id, track: d.track_id }] : [] })), settled: Sql[] = [], heard: string[] = []
  // A result is kept for good, so all of the lines are asked.
  const as = (b: Best | null) => b && { id: b.id, lapTimeS: b.s, ...keptIn(b) }, by = await lined((ask) => { for (const d of rows) { const s = stand.get(d.id); if (s && d.format !== 'corners') levelIn(d.format, [as(s.laps[0]), as(s.laps[1])], [as(s.before[0]), as(s.before[1])], ask) } return ask }, between(c, Infinity), Infinity)
  const out = rows.flatMap((d): Duel[] => {
    const f = people.get(d.from_id), t = people.get(d.to_id), track = tracks.find((x) => x.id === d.track_id)
    if (!f || !t || !track) return []
    const startsAt = d.yes ? d.answered_at! : undefined, over = now >= d.ends_at
    const state: Duel['state'] = d.yes === 0 ? 'declined' : d.yes ? (over ? 'finished' : 'running') : over ? 'lapsed' : 'asked'
    const base = { id: d.id, track: { id: track.id, name: track.name, country: track.country, lengthM: track.length_m }, vehicleClass: d.vehicle_class as VehicleClass, ...(d.conditions ? { conditions: d.conditions as Conditions } : {}), format: d.format, days: d.days, askedAt: d.asked_at, ...(startsAt === undefined ? {} : { startsAt }), endsAt: d.ends_at,
      ...(d.from_id === c.who ? { me: 'from' as const } : d.to_id === c.who ? { me: 'to' as const } : {}) }
    const side = (user: User, s: Kept | null, score: number | null, startBestS: number | null, b?: Best | null): DuelSide => ({ user, startBestS, lap: s && ({ id: s.id, author: user, lapTimeS: s.s, createdAt: s.at, ...(b ? keptIn(b) : {}) } satisfies LapRef), score })
    const told = (q: Result): Duel => ({ ...base, state: q.from && q.to ? 'finished' : 'lapsed', from: side(f, q.from, q.scores[0], q.starts[0]), to: side(t, q.to, q.scores[1], q.starts[1]), ...(q.winner ? { winner: q.winner, decidedAt: d.ends_at } : {}), ...(q.corners ? { corners: q.corners } : {}) })
    if (d.result) return [told(JSON.parse(d.result) as Result)]
    const s = stand.get(d.id)
    if (!s) return []
    const two = [as(s.laps[0]), as(s.laps[1])] as const, was = [as(s.before[0]), as(s.before[1])] as const, starts: Two = [was[0]?.lapTimeS ?? null, was[1]?.lapTimeS ?? null]
    const corners = d.format === 'corners' && s.laps[0] && s.laps[1] ? won.get(`${s.laps[0].id}|${s.laps[1].id}`) : undefined, scores: Two = corners ? [corners.from, corners.to] : scoresOf(d.format, two, starts, startsAt !== undefined)
    const levelS = d.format !== 'corners' && scores[0] !== null && scores[1] !== null ? levelIn(d.format, two, was, by) : undefined, winner = aheadOf(d.format, scores, levelS), none = !two[0] || !two[1]
    if (state === 'finished' && (none || winner)) {
      const kept = (b: Best | null): Kept | null => b && { id: b.id, at: b.at, s: b.s }, q: Result = { from: kept(s.laps[0]), to: kept(s.laps[1]), scores, starts, ...(none ? {} : { winner }), ...(corners ? { corners } : {}) }
      const news = (to: string, who: string, me: 'from' | 'to'): Sql => say(c, { to, who, kind: 'duel-ended', key: `duel-ended:${d.id}`, at: d.ends_at, data: { duel: d.id, text: none ? 'lapsed' : winner === 'level' ? 'level' : winner === me ? 'won' : 'lost' } })
      settled.push(sql`UPDATE duels SET result = ${JSON.stringify(q)} WHERE id = ${d.id} AND result IS NULL`, news(d.from_id, d.to_id, 'from'), news(d.to_id, d.from_id, 'to'))
      heard.push(d.from_id, d.to_id)
      return [told(q)]
    }
    return [{ ...base, state, from: side(f, s.laps[0], scores[0], starts[0], s.laps[0]), to: side(t, s.laps[1], scores[1], starts[1], s.laps[1]), ...(corners ? { corners } : {}), ...(levelS === undefined ? {} : { levelS }) }]
  })
  if (settled.length) { await c.batch(settled); tell(c, heard, { names: ['duels', 'activity'] }) }
  return out
}
/** Those of these the reader may see. */
export const duelsBy = async (c: Ctx, ids: readonly string[]): Promise<Duel[]> => dressed(c, await c.all<Row>(sql`SELECT d.* FROM duels d WHERE d.id IN ${list(ids)} AND ${shown(c)}`))
/** The reader's own with `them`, or with anybody: what is open first, then the last. For talk/beside.ts. */
export const duelsWith = async (c: Ctx, them: string | null, most = 20): Promise<Duel[]> => dressed(c, await c.all<Row>(sql`SELECT * FROM (SELECT d.*, d.to_id AS other FROM duels d WHERE d.from_id = ${c.who} UNION ALL SELECT d.*, d.from_id AS other FROM duels d WHERE d.to_id = ${c.who}) d
  WHERE ${and(them ? sql`d.other = ${them}` : sql`1`, unmuted(c, sql`d.other`), shown(c))} ORDER BY d.ends_at > ${c.now} AND COALESCE(d.yes, 1) = 1 DESC, d.asked_at DESC, d.id LIMIT ${most}`))
async function row(c: Ctx, id: unknown): Promise<Row> { const d = await c.one<Row>(sql`SELECT d.* FROM duels d WHERE d.id = ${idIn(id)} AND ${shown(c)}`); if (!d) throw lost(LOST); return d }
async function duel(c: Ctx, id: string): Promise<Duel> { const d = (await duelsBy(c, [id]))[0]; if (!d) throw lost(LOST); return d }

/** Those that take up a place of the reader's: running, or asked by them. */
const mine = (c: Ctx): Sql => sql`(d.ends_at > ${c.now} AND ((d.yes = 1 AND (d.from_id = ${c.who} OR d.to_id = ${c.who})) OR (d.yes IS NULL AND d.from_id = ${c.who})))`
const room = (c: Ctx): Sql => sql`(SELECT COUNT(*) FROM duels d WHERE ${mine(c)}) < ${DUELS_MAX}`
const FULL = `You have ${DUELS_MAX} duels open. Finish one first.`
const ORDER: Record<Duel['state'], number> = { asked: 1, running: 2, finished: 3, lapsed: 4, declined: 5 }

export const duels = {
  /** The reader's and the latest of others, or one driver's: asked of me first, then the running, then the finished, the last first. */
  duels: async (c, handle?: unknown): Promise<Duel[]> => {
    const who = handle === undefined || handle === null ? null : await personAt(c, idIn(handle))
    if (handle !== undefined && handle !== null && !who) return []
    const of = (id: string): Sql => sql`SELECT * FROM (SELECT d.* FROM duels d WHERE (d.from_id = ${id} OR d.to_id = ${id}) AND ${shown(c)} AND ${unmuted(c, sql`d.from_id`)} ORDER BY d.asked_at DESC LIMIT ${MANY})`
    const rows = await c.all<Row>(who ? of(who.id) : sql`${of(c.who)} UNION SELECT * FROM (SELECT d.* FROM duels d WHERE d.yes = 1 AND ${shown(c)} AND ${unmuted(c, sql`d.from_id`)} ORDER BY d.asked_at DESC LIMIT 30)`)
    const rank = (d: Duel): number => (d.state === 'asked' && d.me === 'to' ? 0 : ORDER[d.state])
    return (await dressed(c, rows)).sort((a, b) => rank(a) - rank(b) || (a.state === 'running' ? a.endsAt - b.endsAt : b.endsAt - a.endsAt) || (a.id < b.id ? 1 : -1))
  },
  duel: async (c, id: unknown): Promise<Duel> => duel(c, idIn(id)),
  askDuel: async (c, draft: unknown): Promise<Duel> => {
    const me = need(c), d = obj(draft, 'key', 'handle', 'trackId', 'vehicleClass', 'conditions', 'format', 'days'), them = await personAt(c, idIn(d.handle)), key = keyIn(d.key), id = newId('du', c, key)
    const format = oneOf(d.format, DUEL_FORMATS), trackId = idIn(d.trackId), cls = oneOf(d.vehicleClass, VEHICLE_CLASSES), days = oneOf(d.days, DUEL_DAYS), wet = d.conditions === undefined || d.conditions === null ? null : oneOf(d.conditions, CONDITIONS), track = (await knowsTrack(c, trackId)) ? await c.one<{ id: string; name: string }>(sql`SELECT id, name FROM tracks WHERE id = ${trackId}`) : null
    if (!them || !track) throw lost(them ? 'That track' : 'That driver')
    if (them.id === me.id) throw no('Pick somebody else: a duel takes two.')
    if (key && (await c.one(sql`SELECT 1 FROM duels WHERE id = ${id} AND from_id = ${me.id}`))) return duel(c, id)
    const lap = (whose: Sql): Sql => sql`SELECT 1 FROM laps l WHERE ${whose} AND l.track_id = ${track.id} AND l.vehicle_class = ${cls} AND (${wet} IS NULL OR l.conditions = ${wet}) AND ${ranks('l')} LIMIT 1`
    if (format === 'improved') for (const u of [me.user, them]) if (!(await c.one(lap(sql`l.author_id = ${u.id}`)))) throw no(`${u.id === me.id ? 'You need' : `${u.name} needs`} a lap here first, to improve on.`)
    if (!(await c.one(lap(sql`1`)))) throw no(`Nobody has a ${cls} lap at ${track.name} yet.`)
    const same = sql`EXISTS (SELECT 1 FROM duels d WHERE d.track_id = ${track.id} AND d.vehicle_class = ${cls} AND d.format = ${format} AND ${mine(c)} AND (d.from_id = ${them.id} OR d.to_id = ${them.id}))`
    await limit(c, 'duel', 30, DAY)
    const [n] = await c.batch([
      sql`INSERT INTO duels (id, from_id, to_id, track_id, vehicle_class, conditions, format, days, asked_at, ends_at) SELECT ${id}, ${me.id}, ${them.id}, ${track.id}, ${cls}, ${wet}, ${format}, ${days}, ${c.now}, ${c.now + ASK_MS} WHERE ${room(c)} AND NOT ${same} AND ${unblocked(c, sql`${them.id}`)} ON CONFLICT (id) DO NOTHING`,
      sql`${say(c, { to: them.id, kind: 'duel', key: `duel:${id}`, data: { duel: id } })}`,
    ])
    if (!n && !(await c.one(sql`SELECT 1 FROM duels WHERE id = ${id} AND from_id = ${me.id}`))) {
      await c.run(unsay(`duel:${id}`, them.id))
      if (await isBlocked(c, them.id)) throw lost('That driver')
      throw (await c.one(sql`SELECT 1 WHERE ${same}`)) ? new SocialError('taken', 'You two already have this duel open.') : no(FULL)
    }
    tell(c, [me.id, them.id], { names: ['duels', 'activity'] })
    return duel(c, id)
  },
  answerDuel: async (c, id: unknown, accept: unknown): Promise<Duel> => {
    need(c)
    const yes = on(accept), d = await row(c, id)
    if (d.to_id !== c.who) throw mayNot('Only whoever was asked can answer.')
    if (d.yes === null) {
      // With the news of it, or neither: asked again it is answered already, and whoever asked for the duel would never hear.
      const [n] = await c.batch([sql`UPDATE duels SET yes = ${yes}, answered_at = ${c.now}, ends_at = CASE WHEN ${yes} THEN ${c.now} + days * ${DAY} ELSE ends_at END WHERE id = ${d.id} AND to_id = ${c.who} AND yes IS NULL AND ends_at > ${c.now} AND (${!yes} OR ${room(c)})`,
        ...(yes ? [say(c, { to: d.from_id, kind: 'duel', key: `duel-on:${d.id}`, data: { duel: d.id, text: 'accepted' }, on: sql`EXISTS (SELECT 1 FROM duels WHERE id = ${d.id} AND yes = 1)` })] : [])])
      if (n) {
        tell(c, [d.from_id, d.to_id], { names: ['duels', 'activity'] })
      } else { const is = await row(c, d.id); if (is.yes === null) throw no(is.ends_at <= c.now ? 'Nobody answered in time. Ask again.' : FULL) }
    }
    return duel(c, d.id)
  },
  /** By whoever asked, while it is not answered. */
  dropDuel: async (c, id: unknown): Promise<void> => {
    need(c)
    const d = await row(c, id)
    if (d.from_id !== c.who) throw mayNot('Only whoever asked can take it back.')
    const [n] = await c.batch([sql`DELETE FROM duels WHERE id = ${d.id} AND from_id = ${c.who} AND yes IS NULL`, sql`DELETE FROM news WHERE user_id = ${d.to_id} AND key = ${`duel:${d.id}`} AND NOT EXISTS (SELECT 1 FROM duels WHERE id = ${d.id})`])
    if (!n) throw no('It has been answered already.')
    tell(c, [d.from_id, d.to_id], { names: ['duels', 'activity'] })
  },
  /** Where a duel can be held: the tracks and classes with a lap, those the two share first. */
  grounds: async (c, handle: unknown) => {
    const them = await personAt(c, idIn(handle))
    const rows = await c.all<{ id: string; track_id: string; name: string; vehicle_class: VehicleClass; author_id: string; s: number; level_s: number | null; open_ms: number | null }>(sql`SELECT * FROM (SELECT l.id, l.track_id, t.name, l.vehicle_class, l.author_id, l.lap_time_s AS s, l.level_s, l.open_ms, ROW_NUMBER() OVER (PARTITION BY l.track_id, l.vehicle_class, l.author_id ORDER BY l.lap_time_s, l.created_at) AS n
      FROM laps l JOIN tracks t ON t.id = l.track_id WHERE l.author_id IN ${list([c.who, them?.id ?? ''])} AND ${ranks('l')}) WHERE n = 1`)
    const by = new Map<string, { a?: (typeof rows)[number]; b?: (typeof rows)[number] }>()
    for (const r of rows) { const k = `${r.track_id}|${r.vehicle_class}`, g = by.get(k) ?? {}; if (r.author_id === c.who) g.a = r; if (r.author_id === them?.id) g.b = r; by.set(k, g) }
    const worth = (g: { mineS: number | null; theirsS: number | null }): number => (g.mineS !== null ? 2 : 0) + (g.theirsS !== null ? 1 : 0)
    return (await lined((lines) => [...by.values()].map(({ a, b }) => ({ trackId: (a ?? b)!.track_id, trackName: (a ?? b)!.name, vehicleClass: (a ?? b)!.vehicle_class, mineS: a?.s ?? null, theirsS: b?.s ?? null, ...(a && b ? ((x: Lap, y: Lap) => placeFor(x, y, lines(x, y)))({ id: a.id, lapTimeS: a.s, ...keptIn(a) }, { id: b.id, lapTimeS: b.s, ...keptIn(b) }) : {}) })), between(c))).sort((x, y) => worth(y) - worth(x) || x.trackName.localeCompare(y.trackName))
  },
  /** The last few hundred words, the oldest first. */
  duelTalk: async (c, id: unknown): Promise<DuelWord[]> => {
    const d = await row(c, id), rows = await c.all<{ id: string; by_id: string; text: string; at: number }>(sql`SELECT id, by_id, text, at FROM duel_words w WHERE duel_id = ${d.id} AND ${shownOf(c, 'w')} AND ${unmuted(c, sql`w.by_id`)} ORDER BY at DESC, id LIMIT 300`), people = await peopleOf(c, [d.from_id, d.to_id])
    // As the duel itself is not there any more: an empty talk said that there had been one (SRV-102).
    if (!people.get(d.from_id) || !people.get(d.to_id)) throw lost(LOST)
    return rows.reverse().flatMap((w) => { const author = people.get(w.by_id); return author ? [{ id: w.id, duelId: d.id, author, text: w.text, at: w.at, ...(w.by_id === c.who ? { mine: true } : {}) }] : [] })
  },
  /** `key`: the same words asked again are said once. */
  sayInDuel: async (c, id: unknown, said: unknown, key?: unknown): Promise<void> => {
    need(c)
    const d = await row(c, id), line = text(said, 500, 'Write something first.'), its = keyIn(key), word = newId('dw', c, its)
    if (d.from_id !== c.who && d.to_id !== c.who) throw mayNot('Only the two of them talk here.')
    if (its && await c.one(sql`SELECT 1 FROM duel_words WHERE id = ${word}`)) return
    await limit(c, 'message', 60, 6e4)
    await c.run(sql`INSERT INTO duel_words (id, duel_id, by_id, text, at) SELECT ${word}, d.id, ${c.who}, ${line}, ${c.now} FROM duels d WHERE d.id = ${d.id} AND ${shown(c)} ON CONFLICT (id) DO NOTHING`)
    tell(c, [d.from_id, d.to_id], { names: ['duel-talk'] })
  },
  /** One's own words alone, also in a duel that is over. */
  unsayInDuel: async (c, word: unknown): Promise<void> => {
    need(c)
    const w = await c.one<{ duel_id: string }>(sql`DELETE FROM duel_words WHERE id = ${idIn(word)} AND by_id = ${c.who} RETURNING duel_id`), d = w && await c.one<{ from_id: string; to_id: string }>(sql`SELECT from_id, to_id FROM duels WHERE id = ${w.duel_id}`)
    if (!w) throw lost('That')
    if (d) tell(c, [d.from_id, d.to_id], { names: ['duel-talk'] })
  },
} satisfies Table

/** For people/reports.ts: words of a duel as the reader has them before them. */
export const saidInDuel = (c: Ctx, id: string): Promise<{ id: string; by: string; text: string } | null> => c.one(sql`SELECT w.id, w.by_id AS "by", w.text FROM duel_words w JOIN duels d ON d.id = w.duel_id WHERE w.id = ${id} AND ${shown(c)} AND ${shownOf(c, 'w')} AND ${unmuted(c, sql`w.by_id`)} AND ${stays(sql`w.by_id`)}`)

/** For a batch that shares a lap, or without one whatever came in the last days: the other in a running duel hears of a lap that is its driver's best there. */
export const turn = (c: Ctx, lap?: string): Sql => sql`INSERT INTO news (user_id, kind, who_id, at, key, data)
  SELECT CASE WHEN l.author_id = d.from_id THEN d.to_id ELSE d.from_id END AS whose, 'duel-turn', l.author_id, l.created_at, 'duel-turn:' || d.id, json_object('duel', d.id, 'by', l.id)
  FROM ${lap === undefined ? sql`duels d INDEXED BY duels_due CROSS JOIN laps l INDEXED BY laps_ranked` : sql`duels d JOIN laps l`} ON l.author_id IN (d.from_id, d.to_id) AND ${counts} AND l.created_at >= d.answered_at AND l.created_at < d.ends_at
  WHERE d.yes = 1 AND d.result IS NULL AND d.ends_at > ${c.now} AND ${lap === undefined ? sql`l.created_at > ${c.now - 2 * DAY}` : sql`l.id = ${lap}`}
    AND NOT EXISTS (SELECT 1 FROM laps e INDEXED BY laps_ranked WHERE e.author_id = l.author_id AND e.track_id = l.track_id AND e.vehicle_class = l.vehicle_class AND (d.conditions IS NULL OR e.conditions = d.conditions) AND ${ranks('e')} AND e.id <> l.id
      AND (e.lap_time_s < l.lap_time_s OR (e.lap_time_s = l.lap_time_s AND e.created_at < l.created_at)) AND (d.format <> 'improved' OR e.created_at >= d.answered_at))
    AND NOT EXISTS (SELECT 1 FROM ties WHERE (kind = 'block' AND by_id = l.author_id AND to_id IN (d.from_id, d.to_id)) OR (kind IN ('block', 'mute') AND to_id = l.author_id AND by_id IN (d.from_id, d.to_id)))
  ON CONFLICT (user_id, key) DO UPDATE SET at = excluded.at, data = excluded.data WHERE json_extract(data, '$.by') IS NOT json_extract(excluded.data, '$.by')`
/** With whom the reader has a duel that runs (at this track): a lap of the reader's that comes, goes or turns may turn who leads, and their page is told to ask again. */
export const rivalsOf = async (c: Ctx, track?: string): Promise<string[]> => (await c.all<{ who: string }>(sql`SELECT DISTINCT CASE WHEN d.from_id = ${c.who} THEN d.to_id ELSE d.from_id END AS who FROM duels d WHERE ${and(sql`(d.from_id = ${c.who} OR d.to_id = ${c.who}) AND d.yes = 1 AND d.result IS NULL`, track !== undefined && sql`d.track_id = ${track}`)} LIMIT 200`)).map((r) => r.who)
/** For moved.ts: news of a lap that counts no more goes, and that of one that does comes. */
export const turns = (c: Ctx, lap: { id: string; author: string }): Sql[] => [
  sql`DELETE FROM news WHERE kind = 'duel-turn' AND user_id IN (SELECT to_id FROM duels WHERE from_id = ${lap.author} UNION SELECT from_id FROM duels WHERE to_id = ${lap.author}) AND json_extract(data, '$.by') = ${lap.id} AND NOT EXISTS (SELECT 1 FROM laps l WHERE l.id = ${lap.id} AND ${ranks('l')})`,
  turn(c, lap.id),
]
/** What the clean-up does: turns nobody told of yet, then those that ended (settled by being looked at, by nobody). */
export async function settle(c: Ctx): Promise<void> {
  await c.run(turn(c))
  await dressed(c, await c.all<Row>(sql`SELECT * FROM duels WHERE result IS NULL AND yes = 1 AND ends_at <= ${c.now} ORDER BY ends_at LIMIT 50`))
}
