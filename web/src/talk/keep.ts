// Where the sound of a talk is kept (WEB-252): a Blob in the community's store, by the id of the comparison it belongs to, and one that is not
// posted yet by an id of its own. The names begin with `~`: a Blob does not go through a backup's JSON, so backup.ts asks for it here. One that
// came with a friend's lap goes by `file-<the lap's post>`, as its comparison does.
import { reader } from '../community/reader'
import { collection, newId, type Dump } from '../community/store'
import type { Talk } from './clock'

interface Sound { id: string; by: string; bytes: Blob }
interface Draft { id: string; by: string; at: number; talk: Talk; bytes?: Blob }
export const SOUNDS = '~talk-sounds'
const sounds = collection<Sound>('~talk-sounds'), drafts = collection<Draft>('~talk-drafts')
const DAY_MS = 864e5

export const soundOf = async (id: string): Promise<Blob | null> => (await sounds.get(id))?.bytes ?? null
export const putSound = (id: string, by: string, bytes: Blob): Promise<void> => sounds.put({ id, by, bytes })
export const dropSounds = (...ids: string[]): Promise<void> => sounds.remove(...ids)
/** Those of one person, for the backup. */
export const soundsOf = async (by: string): Promise<{ id: string; bytes: Blob }[]> => (await sounds.list()).filter((s) => s.by === by)

/** Those of one's own comparisons, when all of them go. What came with a friend's lap stays, as what they wrote does (WEB-261). */
export const dropOwnSounds = async (by: string): Promise<void> => dropSounds(...(await soundsOf(by)).flatMap((s) => (s.id.startsWith('file-') ? [] : s.id)))
/** A comparison somebody may have talked over, one's own or one that came with a friend's lap: its id, and whether it has a sound. */
const spoken = ({ c, v }: Dump[number]): string[] => {
  const r = v as { id: string; talk?: Talk; post?: string; analysis?: { talk?: Talk } }
  return c === 'analyses' && r.talk?.sound ? [r.id] : c === 'friend-letters' && r.analysis?.talk?.sound ? [`file-${r.post}`] : []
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

/** On its way to the composer; those nobody came back for go. */
export async function putDraft(talk: Talk, bytes?: Blob): Promise<string> {
  const by = (await reader()).id, id = newId('tk'), old = (await drafts.list()).filter((d) => Date.now() - d.at > DAY_MS)
  if (old.length) await drafts.remove(...old.map((d) => d.id))
  await drafts.put({ id, by, at: Date.now(), talk, ...(bytes ? { bytes } : {}) })
  return id
}
export const draftOf = async (id: string): Promise<Draft | null> => { const d = await drafts.get(id); return d && d.by === (await reader()).id ? d : null }
export const dropDraft = (id: string): Promise<void> => drafts.remove(id)
