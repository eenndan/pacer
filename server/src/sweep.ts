// Files and their rows, held against each other a stretch at a time (cron.ts): R2 and the database are two stores, and after a restore of one of them, or a
// break between the two, one may have what the other does not (docs/DEPLOY.md, section 7).
import type { Ctx } from './ctx'
import { readOf, wrote } from './health'
import { list, sql, type Sql } from './sql'
import type { Swept } from './staff'

const PAGE = 1000, PAGES = 5, REST = 864e5
/** A file without a row is kept as long as the database can be taken back to a day on which it had one. */
const STRAY = 30 * 864e5
/** More than this at one place, and most of what is there: that is no lost file but the wrong bucket, or the wrong database. */
const MANY = 20
const LOST = "The video isn't on the server any more. Open the recording and make it again."

export async function sweep(c: Ctx): Promise<void> {
  const was = (await readOf<Swept>(c, 'sweep'))?.v
  if (was?.at && was.at > c.now - REST) return
  let s: Swept = was && !was.at ? was : { begun: c.now, after: '', looked: 0, stray: 0, strayBytes: 0, young: 0, lost: 0, held: 0 }
  for (let n = 0; n < PAGES && !s.at; n++) { s = await stretch(c, s); await c.run(wrote('sweep', s, c.now)) }
}
async function stretch(c: Ctx, s: Swept): Promise<Swept> {
  // The files first, then the rows: a row is always there before its file, so one that comes meanwhile is no stray.
  const l = await c.env.MEDIA.list({ limit: PAGE, ...(s.after ? { startAfter: s.after } : {}) }), end = l.truncated ? l.objects.at(-1)!.key : null
  const rows = await c.all<{ key: string; used_by: string | null; at: number }>(sql`SELECT key, used_by, at FROM blobs WHERE key > ${s.after} ${end === null ? sql`` : sql`AND key <= ${end}`} ORDER BY key LIMIT ${PAGE}`)
  // Who has closed the account is noted there too, and is no file of anybody's (domains/account/leave.ts).
  const all = l.objects.filter((o) => !o.key.startsWith('left/'))
  const to = rows.length === PAGE ? rows.at(-1)!.key : end, files = to === null ? all : all.filter((o) => o.key <= to), there = new Set(files.map((o) => o.key)), known = new Set(rows.map((r) => r.key))
  const strays = files.filter((o) => !known.has(o.key)), old = strays.filter((o) => +o.uploaded < c.now - STRAY), missing = rows.filter((r) => r.used_by !== null && r.at < c.now - 36e5 && !there.has(r.key))
  const now: Swept = { ...s, after: to ?? '', looked: s.looked + files.length, young: s.young + strays.length - old.length, ...(to === null ? { at: c.now } : {}) }
  const odd = (n: number, of: number): boolean => n > MANY && n > of / 2
  // On a small server all there is may be under that: where no file at all has its row, one of the two is not this server's (SRV-52).
  const strangers = !s.after && to === null && missing.length + strays.length > 0 && strays.length === files.length
  if (strangers || odd(missing.length, rows.length) || odd(strays.length, files.length)) return { ...now, held: s.held + missing.length + strays.length }
  if (old.length) await c.env.MEDIA.delete(old.map((o) => o.key))
  if (missing.length) await c.batch(without(missing.map((r) => r.key)))
  return { ...now, stray: s.stray + old.length, strayBytes: s.strayBytes + old.reduce((n, o) => n + o.size, 0), lost: s.lost + missing.length }
}
/** Pieces of a batch: what these files belonged to goes on without them, and their room is given back. A sound's place stays: its page says that it does not come. */
function without(keys: readonly string[]): Sql[] {
  const gone = list(keys), laps = sql`(SELECT substr(used_by, 5) FROM blobs WHERE key IN ${gone} AND used_by LIKE 'lap:%')`
  return [
    // The small film stands in for the large one.
    sql`UPDATE films SET less = 'small' WHERE lap_id IN (SELECT id FROM laps WHERE id IN ${laps} AND clip_key IN ${gone}) AND small_key IS NOT NULL AND small_key NOT IN ${gone}`,
    sql`UPDATE laps SET clip = json_patch(clip, (SELECT small FROM films WHERE lap_id = laps.id)), clip_key = (SELECT small_key FROM films WHERE lap_id = laps.id) WHERE id IN ${laps} AND clip_key IN ${gone} AND id IN (SELECT lap_id FROM films WHERE less = 'small' AND small_key IS NOT NULL)`,
    sql`UPDATE films SET small_key = NULL, small = NULL WHERE lap_id IN ${laps} AND (small_key IN ${gone} OR less = 'small')`,
    sql`UPDATE lap_data SET clip_t = NULL WHERE lap_id IN (SELECT id FROM laps WHERE id IN ${laps} AND clip_key IN ${gone})`,
    sql`UPDATE laps SET media_state = 'failed', media_line = ${LOST}, clip_key = NULL, clip = NULL WHERE id IN ${laps} AND clip_key IN ${gone}`,
    sql`DELETE FROM films WHERE lap_id IN (SELECT id FROM laps WHERE id IN ${laps} AND clip_key IS NULL)`,
    sql`UPDATE laps SET media_state = NULLIF(media_state, 'still'), poster_key = NULL WHERE id IN ${laps} AND poster_key IN ${gone}`,
    // The trace stands in for the telemetry (domains/laps.ts).
    sql`UPDATE laps SET tele_key = NULL WHERE id IN ${laps} AND tele_key IN ${gone}`,
    sql`DELETE FROM blobs WHERE key IN ${gone}`,
  ]
}
