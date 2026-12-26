// The video of a lap: what the author's page says of it is held against the file itself.
import type { ClipFigures, LapPost, MediaUpdate } from '../../../../web/src/social/contracts'
import { jpegSize } from '../../../../web/src/social/outside'
import { Sent, lost, no, sent, type Ctx } from '../../ctx'
import { cleanJpeg } from '../../jpeg'
import { limit } from '../../limit'
import { giving, used } from '../../media'
import { blanked, readMp4 } from '../../mp4'
import { traceIn } from '../../short'
import { sql, type Sql } from '../../sql'
import { filmed } from './films'
import { isObject, ownLap, typed, whole } from './own'

const POSTER_MAX = 4e6, POSTER_PX = 2048, NOT = "That video isn't of this lap."
const only = (o: object, names: readonly string[]): boolean => Object.keys(o).every((k) => names.includes(k))
const num = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && v >= lo && v <= hi

/** A picture as it may be shown: what the camera wrote into it is gone from the kept bytes, before anything points to them. */
export async function posterOf(c: Ctx, v: unknown): Promise<Sent> {
  const p = sent(v)
  if (p.type !== 'image/jpeg' || p.size > POSTER_MAX) throw no("That picture can't be used.")
  const was = new Uint8Array(await (await c.env.MEDIA.get(p.key))!.arrayBuffer()), px = jpegSize(was), is = px?.every((n) => n > 0 && n <= POSTER_PX) ? cleanJpeg(was) : null
  if (!is) throw no("That picture can't be used.")
  if (is.length === was.length) return p
  await c.env.MEDIA.put(p.key, is)
  await c.run(sql`UPDATE blobs SET size = ${is.length} WHERE key = ${p.key}`)
  return new Sent(p.key, is.length, p.type)
}
/** The clip, once its figures are the file's own: a picture in H.264, at most a sound, and nothing else (a camera's own file has its GPS beside them). `samples`: of the lap's trace. */
export async function clipOf(c: Ctx, v: unknown, f: ClipFigures, samples: number): Promise<{ clip: Sent; figures: Omit<ClipFigures, 't'>; t: number[] }> {
  const clip = sent(v), { bytes, width, height, durationS, fps, t } = f
  if (clip.type !== 'video/mp4' || clip.size !== bytes || !num(width, 2, 8192) || !num(height, 2, 8192) || !num(durationS, 0.01, 86400) || (fps !== undefined && !num(fps, 1, 480)) ||
    !Array.isArray(t) || t.length !== samples || !t.every((x, i) => num(x, 0, durationS + 1) && x >= (t[i - 1] ?? 0))) throw no(NOT)
  const is = await readMp4(async (offset, length) => new Uint8Array(await (await c.env.MEDIA.get(clip.key, { range: { offset, length } }))!.arrayBuffer()), clip.size)
  if (!is || !/^avc[13]$/.test(is.codec)) throw no("That video can't be played: it has to be an MP4 in H.264.")
  if (is.kinds.some((k) => k !== 'vide' && k !== 'soun') || is.kinds.filter((k) => k === 'vide').length !== 1 || is.kinds.length > 2) throw no('That video has more in it than picture and sound.')
  if (is.width !== width || is.height !== height || Math.abs(is.durationS - durationS) > 1) throw no(NOT)
  // Where and when it was filmed goes, in the kept bytes, before anything points to them. As long as it was.
  if (is.blank.length) {
    const whole = new FixedLengthStream(clip.size)
    await Promise.all([(await c.env.MEDIA.get(clip.key))!.body.pipeThrough(blanked(is.blank)).pipeTo(whole.writable), c.env.MEDIA.put(clip.key, whole.readable)])
  }
  return { clip, figures: { bytes, width, height, durationS, ...(fps === undefined ? {} : { fps }) }, t }
}
/** The same film in fewer bytes, made by the same page (web/online/small.ts): as long, of the same shape, and held against its file as the other is. */
async function smallOf(c: Ctx, v: unknown, of: Awaited<ReturnType<typeof clipOf>>, samples: number): Promise<{ key: string; figures: string }> {
  if (!isObject(v) || !only(v, ['video', 'bytes', 'width', 'height']) || !num(v.width, 2, of.figures.width - 1) || !num(v.height, 2, of.figures.height - 1) || !num(v.bytes, 1, of.figures.bytes - 1) ||
    Math.abs(v.width / v.height / (of.figures.width / of.figures.height) - 1) > 0.02 || sent(v.video).key === of.clip.key) throw no(NOT)
  const { width, height, bytes } = v as unknown as ClipFigures, is = await clipOf(c, v.video, { ...of.figures, t: of.t, width, height, bytes }, samples)
  return { key: is.clip.key, figures: JSON.stringify({ bytes, width, height }) }
}
/** Pieces of the batch that gives a lap other files: `undefined` leaves the one there is, null lets it go. The files it had belong to nothing from then on. */
export function files(lap: string, now: { clip?: string | null; poster?: string | null }): { before: Sql[]; after: Sql[] } {
  const all = [['clip_key', now.clip], ['poster_key', now.poster]] as const, on = all.filter(([, k]) => k !== undefined)
  const col = { clip_key: sql`clip_key`, poster_key: sql`poster_key` }
  return {
    before: on.map(([k]) => sql`UPDATE blobs SET used_by = NULL, at = 0 WHERE key = (SELECT ${col[k]} FROM laps WHERE id = ${lap})`),
    after: on.flatMap(([k, key]) => (key ? [sql`${used(key, `lap:${lap}`)} AND EXISTS (SELECT 1 FROM laps WHERE id = ${lap} AND ${col[k]} = ${key})`] : [])),
  }
}

export async function setMedia(c: Ctx, postId: string, u: MediaUpdate): Promise<LapPost> {
  const { id } = await ownLap(c, postId, 'Only its author can give a lap a video.')
  if (!isObject(u as unknown)) throw no(NOT)
  await limit(c, 'media', 600, 36e5)
  // The way back from a film that was put away: until the new one is here, what is left stays.
  if ((u.state === 'preparing' || u.state === 'failed') && await c.one(sql`SELECT 1 FROM films WHERE lap_id = ${id} AND less IS NOT NULL`)) return whole(c, id)
  let small: { key: string; figures: string } | undefined, poster: Sent | undefined, clip: Awaited<ReturnType<typeof clipOf>> | undefined, line: string | null = null
  if (u.state === 'ready') {
    const { state: _, video, small: less, ...f } = u as typeof u & { small?: unknown }
    if (!only(f, ['bytes', 'width', 'height', 'durationS', 'fps', 't'])) throw no(NOT)
    const d = await c.one<{ trace: string }>(sql`SELECT trace FROM lap_data WHERE lap_id = ${id}`)
    const n = d ? traceIn(d.trace).t.length : 0
    clip = await clipOf(c, video, f as ClipFigures, n)
    if (less !== undefined) small = await smallOf(c, less, clip, n)
  } else if (u.state === 'failed') {
    if (!only(u, ['state', 'line']) || typeof u.line !== 'string') throw no('Say what went wrong.')
    line = typed(u.line, 200) || "The video couldn't be made."
  } else if (u.state === 'still' || u.state === 'preparing') {
    if (!only(u, ['state', 'poster'])) throw no(NOT)
    if (u.state === 'still' || u.poster !== undefined) poster = await posterOf(c, u.poster)
  } else throw no("That can't be chosen here.")
  const f = files(id, { clip: clip?.clip.key ?? null, ...(poster ? { poster: poster.key } : {}) }), its = filmed(c, id, !!clip, small)
  const done = await giving(c, `lap:${id}`, [clip?.clip.key, small?.key, poster?.key].filter((k) => k !== undefined), [
    ...f.before, ...its.before,
    sql`UPDATE laps SET media_state = ${u.state}, media_line = ${line}, media_at = ${c.now}, clip_key = ${clip?.clip.key}, clip = ${clip ? JSON.stringify(clip.figures) : null}, poster_key = ${poster ? sql`${poster.key}` : sql`poster_key`} WHERE id = ${id} AND gone_at IS NULL`,
    sql`UPDATE lap_data SET clip_t = ${clip ? JSON.stringify(clip.t) : null} WHERE lap_id = ${id}`,
    ...f.after, ...its.after,
  ])
  if (!done[f.before.length + its.before.length]) throw lost('That lap')
  return whole(c, id)
}
/** One whose page was closed half-way: nobody makes it any more. */
export const stopped = (c: Ctx): Promise<number> => c.run(sql`UPDATE laps SET media_state = 'failed', media_line = ${"The video wasn't finished: the page was closed."} WHERE media_state = 'preparing' AND media_at < ${c.now - 864e5}`)
