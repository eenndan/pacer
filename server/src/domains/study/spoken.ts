// A talk that comes with something (a comparison, a review, a message): looked through, and its sound tied to what it came with.
import { SOUND_MAX, readTalk, type Talk } from '../../../../web/src/talk/clock'
import { Ctx, no, sent } from '../../ctx'
import { limit } from '../../limit'
import { voiceOf } from '../../sound'
import { sql, Sql } from '../../sql'

/** What somebody says, a line each, without the empty ones. */
export const lines = (...all: (string | null | undefined)[]): string => all.filter(Boolean).join('\n')
/** What a talk that is kept says in words, for whoever looks at a report: that there is a voice, and what was typed beside it. */
export const spokenIn = (talk: string | null | undefined): string[] => { const t = talk ? JSON.parse(talk) as Talk : null; return t ? [t.sound ? '(with a voice)' : '', t.words] : [] }
export interface Spoken { talk: Talk; /** The sound's key. */ key: string | null }
/** `sound`: what stood where the page gave a Blob. `laps`: the two it is over. Null: there is none. Refused where the one is there without the other. What its file says beside the voice is gone afterwards. */
export async function spokenOf(c: Ctx, talk: unknown, sound: unknown, laps: readonly string[]): Promise<Spoken | null> {
  if ((talk === undefined || talk === null) && (sound === undefined || sound === null)) return null
  const t = readTalk(talk, (id) => laps.includes(id)), s = sound === undefined || sound === null ? null : sent(sound)
  // Of an MP4 the first bytes do not always say that it has no picture.
  if (!t || !t.sound !== !s || (s && (s.type.replace('video/mp4', 'audio/mp4') !== t.sound || s.size > SOUND_MAX)) || (s && !(await limit(c, 'voice', 90, 36e5).then(() => voiceOf(c, s))))) throw no("That talk can't be used. Record it again.")
  return { talk: t, key: s?.key ?? null }
}
/** A piece of the batch, after the one that writes the row with this `sound_key`: a repeated request, which writes none, ties nothing, and its sound is cleaned away. */
export const tied = (c: Ctx, kind: 'analysis' | 'review' | 'message', id: string, { talk, key }: Spoken): Sql => sql`UPDATE blobs SET used_by = ${`talk:${kind}:${id}`}, type = ${talk.sound} WHERE key = ${key} AND user_id = ${c.who} AND used_by IS NULL
  AND EXISTS (SELECT 1 FROM ${new Sql({ analysis: 'analyses', review: 'reviews', message: 'messages' }[kind], [])} WHERE id = ${id} AND sound_key = ${key})`
