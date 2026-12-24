// Where the sound of a talk is kept (WEB-252): a Blob in the community's store, by the id of the comparison it belongs to, and one that is not
// posted yet by an id of its own. The names begin with `~`: a Blob does not go through a backup's JSON, so backup.ts asks for it here.
import { reader } from '../community/reader'
import { collection, newId } from '../community/store'
import type { Talk } from './clock'

interface Sound { id: string; by: string; bytes: Blob }
interface Draft { id: string; by: string; at: number; talk: Talk; bytes?: Blob }
const sounds = collection<Sound>('~talk-sounds'), drafts = collection<Draft>('~talk-drafts')
const DAY_MS = 864e5

export const soundOf = async (id: string): Promise<Blob | null> => (await sounds.get(id))?.bytes ?? null
export const putSound = (id: string, by: string, bytes: Blob): Promise<void> => sounds.put({ id, by, bytes })
export const dropSounds = (...ids: string[]): Promise<void> => sounds.remove(...ids)
/** Those of one person, for the backup. */
export const soundsOf = async (by: string): Promise<{ id: string; bytes: Blob }[]> => (await sounds.list()).filter((s) => s.by === by)

/** On its way to the composer; those nobody came back for go. */
export async function putDraft(talk: Talk, bytes?: Blob): Promise<string> {
  const by = (await reader()).id, id = newId('tk'), old = (await drafts.list()).filter((d) => Date.now() - d.at > DAY_MS)
  if (old.length) await drafts.remove(...old.map((d) => d.id))
  await drafts.put({ id, by, at: Date.now(), talk, ...(bytes ? { bytes } : {}) })
  return id
}
export const draftOf = async (id: string): Promise<Draft | null> => { const d = await drafts.get(id); return d && d.by === (await reader()).id ? d : null }
export const dropDraft = (id: string): Promise<void> => drafts.remove(id)
