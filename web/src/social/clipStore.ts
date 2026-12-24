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
/** null: a clip can be kept here. */
export const whyNoFiles = (): Promise<string | null> => folder().then(() => null, (e: Error) => e.message)

export async function clipFile(id: string, ext: 'mp4' | 'jpg', create = false): Promise<FileSystemFileHandle> {
  return (await folder()).getFileHandle(`${id}.${ext}`, { create })
}

/** The names of all of them, unfinished ones included. */
export async function clipNames(): Promise<string[]> {
  const names: string[] = []
  for await (const n of (await folder()).keys()) names.push(n)
  return names
}

/** Every file of a post, or those of kind `ext`; an unfinished one included. */
export async function removeClip(id: string, ext = ''): Promise<void> {
  try {
    const dir = await folder()
    for (const n of await clipNames()) if (n.startsWith(`${id}.${ext}`)) await dir.removeEntry(n).catch(() => {})
  } catch {
    /* no private file system: there was no clip either */
  }
}

/** The video of a sample lap (WEB-105): its picture, its rate, its length. The files have the number of the world they show (WEB-207): of
 *  one drawn otherwise they are made anew, and inOut.ts clears the old ones away. */
export const SAMPLE_W = 1280, SAMPLE_H = 720, SAMPLE_FPS = 30
export const sampleFile = (id: string): string => `w1-${id}`
export const isSampleFile = (name: string): boolean => /^w1-s\d+$/.test(name)
/** The finish line falls inside the last frame but one. */
export const sampleFrames = (lapS: number): number => Math.ceil(lapS * SAMPLE_FPS) + 1
