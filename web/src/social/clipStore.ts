// The files of the shared laps' clips (WEB-100): `clips/<post id>.mp4` and `.jpg` in this origin's private
// file system. Nothing here says where a lap was filmed or what its recording was called.

const folder = async (): Promise<FileSystemDirectoryHandle> =>
  (await navigator.storage.getDirectory()).getDirectoryHandle('clips', { create: true })

export async function clipFile(id: string, ext: 'mp4' | 'jpg', create = false): Promise<FileSystemFileHandle> {
  return (await folder()).getFileHandle(`${id}.${ext}`, { create })
}

/** Every file of a post, or its one of kind `ext`; an unfinished one included. */
export async function removeClip(id: string, ext: 'mp4' | '' = ''): Promise<void> {
  try {
    const dir = await folder()
    const names: string[] = []
    for await (const n of dir.keys()) if (n.startsWith(`${id}.${ext}`)) names.push(n)
    for (const n of names) await dir.removeEntry(n).catch(() => {})
  } catch {
    /* no private file system: there was no clip either */
  }
}

/** The video of a sample lap (WEB-105): its picture, its rate, its length. */
export const SAMPLE_W = 640, SAMPLE_H = 360, SAMPLE_FPS = 30
/** The finish line falls inside the last frame but one. */
export const sampleFrames = (lapS: number): number => Math.ceil(lapS * SAMPLE_FPS) + 1
