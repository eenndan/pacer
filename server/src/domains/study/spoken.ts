// A talk that comes with something (a comparison, a review, a message): looked through, and its sound tied to what it came with.
import { SOUND_MAX, readTalk, soundKind, type Talk } from '../../../../web/src/talk/clock'
import { Ctx, no, sent } from '../../ctx'
import { sql, Sql } from '../../sql'
import { cleanVoice } from '../../voice'

const AGAIN = "That talk can't be used. Record it again."
export interface Spoken { talk: Talk; /** The sound's key. */ key: string | null }
/** `sound`: what stood where the page gave a Blob. `laps`: the two it is over. Null: there is none. Refused where the one is there without the other. */
export function spokenOf(talk: unknown, sound: unknown, laps: readonly string[]): Spoken | null {
  if ((talk === undefined || talk === null) && (sound === undefined || sound === null)) return null
  const t = readTalk(talk, (id) => laps.includes(id)), s = sound === undefined || sound === null ? null : sent(sound)
  // Of an MP4 the first bytes do not always say that it has no picture.
  if (!t || !t.sound !== !s || (s && (s.type.replace('video/mp4', 'audio/mp4') !== t.sound || s.size > SOUND_MAX))) throw no(AGAIN)
  return { talk: t, key: s?.key ?? null }
}
/** The kept bytes without what was written beside the voice (voice.ts), before anything points to them: the page sends none that has it (talk/sound.worker.ts), but whoever asks past the page may. */
export async function bared(c: Ctx, s: Spoken | null): Promise<void> {
  if (!s?.key) return
  const was = new Uint8Array(await (await c.env.MEDIA.get(s.key))!.arrayBuffer()), is = soundKind(was) === s.talk.sound ? cleanVoice(was, s.talk.sound!) : null
  if (!is) throw no(AGAIN)
  await c.env.MEDIA.put(s.key, is)
  // Each time: where it broke off between the two the file is that long already, and the row is not.
  await c.run(sql`UPDATE blobs SET size = ${is.length} WHERE key = ${s.key}`)
}
/** A piece of the batch, after the one that writes the row with this `sound_key`: a repeated request, which writes none, ties nothing, and its sound is cleaned away. */
export const tied = (c: Ctx, kind: 'analysis' | 'review' | 'message', id: string, { talk, key }: Spoken): Sql => sql`UPDATE blobs SET used_by = ${`talk:${kind}:${id}`}, type = ${talk.sound} WHERE key = ${key} AND user_id = ${c.who} AND used_by IS NULL
  AND EXISTS (SELECT 1 FROM ${new Sql({ analysis: 'analyses', review: 'reviews', message: 'messages' }[kind], [])} WHERE id = ${id} AND sound_key = ${key})`
