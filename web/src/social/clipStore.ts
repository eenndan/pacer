// The files of the shared laps' clips (WEB-100): `clips/<post id>.mp4` and `.jpg` in this origin's private
// file system. Nothing here says where a lap was filmed or what its recording was called.

/** Why this browser cannot keep a file, in words that end a sentence (WEB-123). */
export class NoFiles extends Error {}

const folder = async (): Promise<FileSystemDirectoryHandle> => {
  // Safari had the folder nine versions before a way to write to it from a page.
  if (!canWriteFiles()) throw new NoFiles('this browser has no way to keep a video. Safari can from version 26')
  try {
    return await (await navigator.storage.getDirectory()).getDirectoryHandle('clips', { create: true })
  } catch (e) {
    console.warn('[clip] no private file system:', e)
    throw new NoFiles('this browser keeps no files in a private window')
  }
}
export const canWriteFiles = (): boolean => typeof FileSystemFileHandle !== 'undefined' && 'createWritable' in FileSystemFileHandle.prototype
/** null: a clip can be kept here. Where a server keeps it, it need only last until it is there (SRV-68). */
export const whyNoFiles = async (): Promise<string | null> => (import.meta.env.VITE_ONLINE ? null : folder().then(() => null, (e: Error) => e.message))

/** Safari before 26 and its private windows: in memory, on its way to the server; `clips.ts` and `online/send.ts` read and write it as they do a file. */
const held = new Map<string, Blob>()   // asked for the build where it is used alone: the checks load this file with no build at all
function inMemory(name: string, create: boolean): FileSystemFileHandle {
  if (!create && !held.has(name)) throw new DOMException('no such file', 'NotFoundError')
  return { kind: 'file', name, getFile: async () => new File([held.get(name) ?? ''], name),
    createWritable: async () => { const all: BlobPart[] = []; return new WritableStream<BlobPart>({ write: (b) => void all.push(b), close: () => void held.set(name, new Blob(all)) }) } } as unknown as FileSystemFileHandle
}

export async function clipFile(id: string, ext: 'mp4' | 'jpg', create = false): Promise<FileSystemFileHandle> {
  const name = `${id}.${ext}`, dir = await folder().catch((e) => { if (import.meta.env.VITE_ONLINE) return null; throw e })
  return dir ? dir.getFileHandle(name, { create }) : inMemory(name, create)
}

/** The names of all of them, unfinished ones included. */
export async function clipNames(): Promise<string[]> {
  const names: string[] = []
  for await (const n of (await folder()).keys()) names.push(n)
  return names
}

/** Every file of a post, or those of kind `ext`; an unfinished one included. */
export async function removeClip(id: string, ext = ''): Promise<void> {
  for (const n of [...held.keys()]) if (n.startsWith(`${id}.${ext}`)) held.delete(n)
  try {
    const dir = await folder()
    for (const n of await clipNames()) if (n.startsWith(`${id}.${ext}`)) await dir.removeEntry(n).catch(() => {})
  } catch {
    /* no private file system: there was no clip either */
  }
}

/** The video of a sample lap (WEB-105): its picture, its rate, its length. The files have the number of the world they show (WEB-207): of
 *  one drawn otherwise they are made anew, and inOut.ts clears the old ones away. */
export const SAMPLE_W = 960, SAMPLE_H = 540, SAMPLE_FPS = 30
export const sampleFile = (id: string): string => `w2-${id}`
export const isSampleFile = (name: string): boolean => /^w2-s\d+$/.test(name)
/** The finish line falls inside the last frame but one. */
export const sampleFrames = (lapS: number): number => Math.ceil(lapS * SAMPLE_FPS) + 1
