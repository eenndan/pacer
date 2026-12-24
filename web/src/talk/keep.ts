// Where the sound of a talk is kept (WEB-252): a Blob in the community's store, by the id of what it belongs to (WEB-268: a comparison, a message or
// a review), and one that is not sent yet by an id of its own. The names begin with `~`: a Blob does not go through a backup's JSON, so backup.ts asks for it here. One that
// came with a friend's lap goes by `file-<the lap's post>`, as its comparison does.
import { reader } from '../community/reader'
import { collection, dump, newId, type Dump } from '../community/store'
import { SocialError } from '../social/contracts'
import type { Talk } from './clock'

interface Sound { id: string; by: string; bytes: Blob; at?: number }
/** `home`: what it waits in: `thread:<id>` a conversation, `review:<request>` an answer; none: the composer of a comparison, whose address names it. */
export interface Draft { id: string; by: string; at: number; talk: Talk; bytes?: Blob; a?: string; b?: string; home?: string; /** The message it answers. */ re?: string }
/** What a talk is about, with it: a message's, a review's. */
export interface Over { a: string; b: string; talk: Talk }
/** There was no room for a sound. The same talk goes without it: `mute`. */
export class NoRoom extends SocialError { constructor() { super('unavailable', 'This browser has no room for the sound.') } }
export const mute = ({ sound: _, ...talk }: Talk): Talk => talk
export const SOUNDS = '~talk-sounds'
const sounds = collection<Sound>('~talk-sounds'), drafts = collection<Draft>('~talk-drafts')
const DAY_MS = 864e5, HOUR_MS = 36e5
const roomy = <T,>(p: Promise<T>): Promise<T> => p.catch(() => { throw new NoRoom() })

export const soundOf = async (id: string): Promise<Blob | null> => (await sounds.get(id))?.bytes ?? null
export const putSound = (id: string, by: string, bytes: Blob): Promise<void> => roomy(sounds.put({ id, by, bytes, at: Date.now() }))
export const dropSounds = (...ids: string[]): Promise<void> => sounds.remove(...ids)
/** Those of one person, for the backup. */
export const soundsOf = async (by: string): Promise<{ id: string; bytes: Blob }[]> => (await sounds.list()).filter((s) => s.by === by)

/** Those of one's own comparisons, when all of them go. What came with a friend's lap stays, as what they wrote does (WEB-261). */
export const dropOwnSounds = async (by: string): Promise<void> => dropSounds(...(await soundsOf(by)).flatMap((s) => (s.id.startsWith('file-') ? [] : s.id)))
/** What somebody may have talked over, one's own or a comparison that came with a friend's lap: the id of its sound, if it has one. */
const spoken = ({ c, v }: Dump[number]): string[] => {
  const r = v as { id: string; talk?: Talk; post?: string; analysis?: { talk?: Talk } }
  return (c === 'analyses' || c === 'messages' || c === 'reviews') && r.talk?.sound ? [r.id] : c === 'friend-letters' && r.analysis?.talk?.sound ? [`file-${r.post}`] : []
}
/** How many of these talks have no sound among those. */
export const without = (all: Dump, has: { has: (id: string) => boolean }): number => all.flatMap(spoken).filter((id) => !has.has(id)).length
/** Out of a backup, for the talks in it. One that is no sound is left out, and its talk says so; no room for one is thrown. `kept`: gets the ids of those that are here now. */
export async function takeSounds(by: string, from: ReadonlyMap<string, Blob>, all: Dump, kept: string[]): Promise<void> {
  for (const id of all.flatMap(spoken)) {
    const b = from.get(id)
    if (!b) continue
    const { clean } = await import('./sound'), s = await clean(b).catch((e) => { console.warn('[backup] a talk without its sound:', e); return null })
    if (s) { await putSound(id, by, s.bytes); kept.push(id) }
  }
}

// ---- not sent yet ------------------------------------------------------------------------------------------

/** On its way to where it is sent from. A conversation or a review has one at most: the one before it goes. */
export async function putDraft(d: Omit<Draft, 'id' | 'by' | 'at'>): Promise<string> {
  const by = (await reader()).id, id = newId('tk'), k: Draft = { id, by, at: Date.now(), ...d }
  await (d.bytes ? roomy(drafts.put(k)) : drafts.put(k))
  if (d.home) await drafts.remove(...(await drafts.list()).flatMap((x) => (x.home === d.home && x.by === by && x.id !== id ? x.id : [])))
  return id
}
export const draftOf = async (id: string): Promise<Draft | null> => { const d = await drafts.get(id); return d && d.by === (await reader()).id ? d : null }
/** The one that waits there. */
export const draftIn = async (home: string): Promise<Draft | null> => { const by = (await reader()).id; return (await drafts.list()).find((d) => d.home === home && d.by === by) ?? null }
/** As it was: its words were changed, or it was taken out and is brought back. */
export const keepDraft = (d: Draft): Promise<void> => drafts.put(d)
/** Not one that was taken out meanwhile. */
export const wordsIn = async (id: string, words: string): Promise<void> => void (await drafts.change(id, (d) => d && { ...d, talk: { ...d.talk, words } }))
export const dropDraft = (id: string): Promise<void> => drafts.remove(id)

/** What nobody will come back for: a talk that was not sent within a day, unless a review that is still being written has it; and a sound whose
 *  message, review or comparison was never written, its page closed between the two. */
export async function sweepTalks(): Promise<void> {
  const now = Date.now(), writing = new Set((await collection<{ id: string }>('~review-drafts').list()).map((d) => `review:${d.id}`))
  const old = (await drafts.list()).flatMap((d) => (now - d.at > DAY_MS && !(d.home && writing.has(d.home)) ? d.id : []))
  if (old.length) await drafts.remove(...old)
  const all = (await sounds.list()).filter((s) => now - (s.at ?? 0) > HOUR_MS), said = all.length ? new Set((await dump()).flatMap(spoken)) : null
  const lone = all.flatMap((s) => (said!.has(s.id) ? [] : s.id))
  if (lone.length) await dropSounds(...lone)
}
