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
