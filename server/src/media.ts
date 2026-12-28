// Files: taken ahead of the question that uses them (PUT /api/blob), handed out by range to whoever may see what they belong to (GET /media/<key>).
import { SocialError } from '../../web/src/social/contracts'
import { Ctx, need, no, lost } from './ctx'
import { looked } from './domains/laps/films'
import { grown, limit, maySend, over } from './limit'
import { seesLap } from './see'
import { list, sql, type Sql } from './sql'

export const CLIP_MAX = 100e6, ALL_MAX = 5e9
/** Of an account's first day (SRV-98): some thirty laps with films. It grows by itself to all of it, in a week. */
const FIRST_MAX = 1e9
/** What each kind of file begins with: its name and type say nothing. */
const kindOf = (b: Uint8Array): 'video/mp4' | 'image/jpeg' | 'audio/mp4' | 'audio/webm' | 'audio/ogg' | null => {
  const at = (i: number, s: string) => [...s].every((ch, k) => b[i + k] === ch.charCodeAt(0))
  if (at(4, 'ftyp')) return at(8, 'M4A') ? 'audio/mp4' : 'video/mp4'
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg'
  if (at(0, 'OggS')) return 'audio/ogg'
  return b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3 ? 'audio/webm' : null
}
/** 'forbidden' when there is no room left: asking again later is of no use, as it is after 'unavailable'.
 *  Keeps the body under a name of its own, `<user>/<random>`; it belongs to nothing until a question names it (`used`). */
export async function takeBlob(c: Ctx): Promise<{ key: string; size: number; type: string }> {
  need(c)
  const size = Number(c.req.headers.get('content-length'))
  if (!c.req.body || !(size > 0)) throw no('The file is empty.')
  if (size > CLIP_MAX) throw no('The file is too large: 100 MB at most.')
  // A library brought along is a film and a picture a lap; what it may take up in all is below.
  await limit(c, 'blob', 400, 36e5)
  const key = `${c.who}/${crypto.randomUUID()}`, most = grown(c, FIRST_MAX, ALL_MAX)
  // Its room is taken before it comes, in one statement: of many at once no more get in than there is room for, and one that breaks off is cleaned away.
  if (!(await c.run(sql`INSERT INTO blobs (key, user_id, size, type, at) SELECT ${key}, ${c.who}, ${size}, '', ${c.now} WHERE (SELECT COALESCE(SUM(size), 0) FROM blobs WHERE user_id = ${c.who}) + ${size} <= ${most}`))) throw new SocialError('forbidden', most < ALL_MAX ? `Your ${Math.floor(most / 1e8) / 10} GB are full. A new account has more room every day, up to ${ALL_MAX / 1e9} GB in a week.` : `Your ${ALL_MAX / 1e9} GB are full. Delete a video to make room.`)
  // Then the line's: what one has no room for takes nothing of what others there may send, nor what does not come.
  const giveBack = await maySend(c, size).catch(async (e) => { await c.run(sql`DELETE FROM blobs WHERE key = ${key}`); throw e })
  let type: ReturnType<typeof kindOf> = null
  try {
    if ((await c.env.MEDIA.put(key, c.req.body))?.size === size) type = kindOf(new Uint8Array(await (await c.env.MEDIA.get(key, { range: { offset: 0, length: 16 } }))!.arrayBuffer()))
  } finally { if (!type) { await c.env.MEDIA.delete(key); await c.run(sql`DELETE FROM blobs WHERE key = ${key}`); await giveBack() } }
  if (!type) throw no("That file can't be used.")
  // Its time counts from when it is here: on a slow line a film is an hour on its way, and was too old to be used as it came. Without its row (cron.ts, a closed account) it is nobody's.
  if (!(await c.run(sql`UPDATE blobs SET type = ${type}, at = ${Date.now()} WHERE key = ${key}`))) { await c.env.MEDIA.delete(key); throw new SocialError('unavailable', 'That took too long. Try again.') }
  return { key, size, type }
}
/** A batch that gives files that were sent ahead to `by`: none of it where one of them went to something else, or was cleaned away, since the question was read (wire.ts). Else two things
 *  would have one file, which goes with the first of them that is deleted. The first piece is no JSON then, and that undoes a batch. */
export async function giving(c: Ctx, by: string, keys: readonly string[], batch: readonly Sql[]): Promise<number[]> {
  if (!keys.length) return c.batch(batch)
  const free = sql`SELECT json('[' || COUNT(*) || CASE WHEN COUNT(*) = ${keys.length} THEN ']' ELSE '' END) FROM blobs WHERE key IN ${list(keys)} AND (used_by IS NULL OR used_by = ${by})`
  try { return (await c.batch([free, ...batch])).slice(1) } catch (e) { throw /malformed JSON/.test(String(e)) ? no('The file did not come.') : e }
}
/** Pieces of a batch: the file belongs to this from now on; and what belonged to something goes (the clean-up takes the bytes). */
export const used = (key: string, by: string) => sql`UPDATE blobs SET used_by = ${by} WHERE key = ${key}`
export const unused = (key: string) => sql`UPDATE blobs SET used_by = NULL, at = 0 WHERE key = ${key}`

/** Whether the reader may have this file: their own, or that of a thing they may see. `used_by` is `lap:<id>`, `talk:<kind>:<id>`. */
async function mayHave(c: Ctx, key: string): Promise<{ size: number; type: string; used_by: string | null; seen_at: number | null } | null> {
  const b = await c.one<{ size: number; type: string; user_id: string; used_by: string | null; seen_at: number | null; spent: number }>(sql`SELECT size, type, user_id, used_by, ${over(c)} AS spent, CASE WHEN type = 'video/mp4' THEN (SELECT seen_at FROM films WHERE lap_id = substr(used_by, 5)) END AS seen_at FROM blobs WHERE key = ${key}`)
  if (!b) return null
  if (b.spent) throw new SocialError('unavailable', 'That was more than one day has. It goes on tomorrow.')
  // Whose account is closed or shut takes their films along while it is not long ago that they showed who they are, as all else of theirs (SRV-102).
  if (b.user_id === (c.shut ?? c).who) return b
  const [kind, what, id] = (b.used_by ?? '').split(':')
  if (kind === 'lap') return (await c.one(sql`SELECT 1 FROM laps l WHERE l.id = ${what} AND ${seesLap(c)}`)) ? b : null
  if (kind === 'talk') return (await (await import('./domains/sounds')).mayHear(c, what ?? '', id ?? '')) ? b : null
  return null
}
export async function media(c: Ctx, key: string): Promise<Response> {
  if (c.req.method !== 'GET' && c.req.method !== 'HEAD') return new Response(null, { status: 405 })
  // A talk's sound goes by what it came with, whose id is all a page knows: /media/talk/analysis/<id>.
  if (key.startsWith('talk/')) key = (await c.one<{ key: string }>(sql`SELECT key FROM blobs WHERE used_by = ${key.replaceAll('/', ':')}`))?.key ?? ''
  const b = await mayHave(c, key)
  if (!b) throw lost('That file')
  // Kept by the browser, but asked for anew each time (304): a right can be lost, and another may sit down at the same browser.
  const headers = new Headers({ 'Content-Type': b.type, 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, no-cache', ETag: `"${key.slice(-36)}"`, 'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'same-origin', 'Content-Disposition': 'inline' })
  const m = /^bytes=(\d*)-(\d*)$/.exec(c.req.headers.get('range') ?? '')
  let offset = 0, length = b.size, status = 200
  if (m && (m[1] || m[2])) {
    offset = m[1] ? +m[1] : Math.max(0, b.size - +m[2]!)
    const end = m[1] && m[2] ? Math.min(+m[2], b.size - 1) : b.size - 1
    if (offset > end) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${b.size}` } })
    length = end - offset + 1
    status = 206
    headers.set('Content-Range', `bytes ${offset}-${end}/${b.size}`)
  } else if (c.req.headers.get('if-none-match') === headers.get('ETag')) {
    // Out of the browser's own store it is watched all the same (SRV-52).
    if (b.used_by && c.req.method === 'GET') looked(c, b.used_by.slice(4), b.seen_at)
    return new Response(null, { status: 304, headers })
  }
  headers.set('Content-Length', String(length))
  if (c.req.method === 'HEAD') return new Response(null, { status, headers })
  const o = await c.env.MEDIA.get(key, { range: { offset, length } })
  if (!o) throw lost('That file')
  if (b.used_by) looked(c, b.used_by.slice(4), b.seen_at)
  return new Response(o.body, { status, headers })
}
