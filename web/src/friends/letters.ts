// The laps friends sent as files (WEB-229), and what came with them. A lap out of a file is a post of the reader's own copy (social/inOut.ts);
// here is only what a post has no room for. Collections: `friend-letters` (what came), `friend-sent` (which of my laps went, under which id,
// so that an answer finds the lap it answers). Nobody else sees any of it.
import { lapsOf, reader, type Reader } from '../community/reader'
import { collection } from '../community/store'
import type { AnalysisNote } from '../community/types'
import type { LapPost, User } from '../social/contracts'
import type { Letter, Person } from './letter'
import { renamed } from './letter'
import type { Talk } from '../talk/clock'
import { dropSounds, putSound } from '../talk/keep'

export interface KeptLetter {
  id: string; by: string; post: string
  /** The lap's own id in files: what an answer names. */
  ref: string
  at: number; note: string; drivenOn?: string
  /** A post of mine. */
  answers?: string
  /** Who sent it, where that is not the lap's driver (WEB-287). */
  from?: Person
  analysis?: { title: string; text: string; a: string; b: string; notes: AnalysisNote[]; talk?: Talk }
}
interface Sent { id: string; by: string; of: string }
export const LETTERS = 'friend-letters'
const kept = collection<KeptLetter>(LETTERS), sent = collection<Sent>('friend-sent')

/** `laps`: the posts here of the file's laps, in its order; one that could not be taken in is null. `sound`: of the talk in it. */
export async function keepLetter(ref: string, l: Letter, laps: readonly (LapPost | null)[], sound?: Blob): Promise<KeptLetter> {
  const r = await reader(), post = laps[0]!, name = (i: string) => laps[Number(i)]?.id, x = l.analysis, a = x && laps[x.a], b = x && laps[x.b]
  const answers = l.answers && (await sent.get(`${r.id}|${l.answers}`))?.of
  const k: KeptLetter = { id: `${r.id}|${post.id}`, by: r.id, post: post.id, ref, at: Date.now(), note: l.note, ...(l.drivenOn ? { drivenOn: l.drivenOn } : {}), ...(answers ? { answers } : {}), ...(l.from ? { from: l.from } : {}),
    ...(x && a && b && a.id !== b.id && a.track.id === b.track.id ? { analysis: { title: x.title, text: x.text, a: a.id, b: b.id, notes: x.notes.map((n, i): AnalysisNote => { const drawing = n.drawing && renamed(n.drawing, name); const { drawing: _, ...rest } = n; return { ...rest, id: `n${i + 1}`, ...(drawing ? { drawing } : {}) } }), ...(x.talk ? { talk: { ...x.talk, ...(x.talk.ink ? { ink: renamed(x.talk.ink, name)! } : {}) } } : {}) } } : {}) }, at = `file-${post.id}`
  // The sound first: a letter never says it has one that is not there. `checkLetter` holds the drawings to the two laps, so both are here.
  if (sound && k.analysis?.talk?.sound) await putSound(at, r.id, sound)
  else if (k.analysis) await dropSounds(at)
  // The same lap sent again (WEB-261): what is not said this time stays as it was said before.
  return (await kept.change(k.id, (was) => ({ ...was, ...k, note: k.note || was?.note || '' })))!
}
export const letterOf = async (postId: string): Promise<KeptLetter | null> => (await kept.get(`${(await reader()).id}|${postId}`)) ?? null
export const letters = async (r: Reader): Promise<KeptLetter[]> => (await kept.list()).filter((k) => k.by === r.id && !!r.lap(k.post))
export const dropLetter = (by: string, postId: string): Promise<void> => kept.remove(`${by}|${postId}`).then(() => dropSounds(`file-${postId}`))
export const noteSent = async (ref: string, postId: string): Promise<void> => { const { id } = await reader(); await sent.put({ id: `${id}|${ref}`, by: id, of: postId }) }

/** Who wrote a letter, as somebody to show: the friend there is by that name, else only what the file says of them, who has no page here. */
export const writerOf = (r: Reader, k: KeptLetter): User | undefined => { const f = k.from, id = f && `f:${f.handle}:${f.name}`; return f ? r.person(id!) ?? { id: id!, ...f, homeTrackId: null, bio: '' } : r.lap(k.post)?.author }

/** Laps out of files, quickest first; of one track, or everywhere. */
export async function friendLaps(trackId?: string, r?: Reader): Promise<LapPost[]> {
  const from = r ?? (await reader()), all = from.posts.filter((p) => p.source && p.author.id !== from.id && (!trackId || p.track.id === trackId)).sort((a, b) => a.lapTimeS - b.lapTimeS)
  const whole = await lapsOf(all.map((p) => p.id), from)
  return all.flatMap((p) => whole.get(p.id) ?? [])
}
/** Each driver's quickest. */
export function bestOfEach(laps: readonly LapPost[]): LapPost[] {
  const best = new Map<string, LapPost>()
  for (const p of laps) { const b = best.get(p.author.id); if (!b || p.lapTimeS < b.lapTimeS) best.set(p.author.id, p) }
  return [...best.values()].sort((a, b) => a.lapTimeS - b.lapTimeS)
}
export const isFriend = (r: Reader, u: User): boolean => u.id !== r.id && !r.sample(u.id)
