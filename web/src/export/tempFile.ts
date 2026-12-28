// WEB-170: where an export goes when the browser has no save dialog (Firefox, Safari): a file in the browser's own storage,
// written as it is made, then handed over as a download. So a whole recording never sits in memory. The file stays until its
// download has had time to be copied; the next export, or the next look at the export choices, clears it away.
const NAME = 'export-tmp-', OLD_MS = 15 * 60_000

interface SyncHandle { write(b: Uint8Array, o: { at: number }): number; flush(): void; close(): void }

type Dir = FileSystemDirectoryHandle & { keys(): AsyncIterable<string> }
const sizeOf = (dir: Dir, n: string): Promise<File | null> => dir.getFileHandle(n).then((h) => h.getFile()).catch(() => null)
/** The leftovers of earlier exports. One still being written is locked by its worker, so it stays. `all`: those of just now too, and the lighter copies of films (video/proxy.worker.ts): what was made here to be
 *  handed over or played, and is made again when it is wanted (SRV-100). Answers with the bytes that stand there of both. */
export async function sweepTemp(all = false): Promise<number> {
  let left = 0
  try {
    const dir = await navigator.storage.getDirectory() as Dir, names: string[] = []
    for await (const n of dir.keys()) if (n.startsWith(NAME)) names.push(n)
    for (const n of names) {
      const f = await sizeOf(dir, n)
      if (f && !((all || Date.now() - f.lastModified > OLD_MS) && await dir.removeEntry(n).then(() => true, () => false))) left += f.size
    }
    if (all) await dir.removeEntry('proxy', { recursive: true }).catch(() => {})
    const lighter = await dir.getDirectoryHandle('proxy').catch(() => null) as Dir | null
    if (lighter) for await (const n of lighter.keys()) left += (await sizeOf(lighter, n))?.size ?? 0
  } catch { /* no private storage here */ }
  return left
}

/** A new one, or null where the browser gives none (a private window); in a worker only. */
export async function openTemp() {
  try {
    await sweepTemp()
    const dir = await navigator.storage.getDirectory(), name = `${NAME}${Math.random().toString(36).slice(2)}.mp4`
    const handle = await dir.getFileHandle(name, { create: true })
    const to = await (handle as unknown as { createSyncAccessHandle(): Promise<SyncHandle> }).createSyncAccessHandle()
      .catch(async (e) => { await dir.removeEntry(name).catch(() => {}); throw e })
    return {
      write(data: Uint8Array, at: number): void {
        if (to.write(data, { at }) !== data.byteLength) throw new DOMException('the browser has no more room for this file', 'QuotaExceededError')
      },
      async done(): Promise<void> { to.flush(); to.close() },
      made: (): Promise<File | undefined> => handle.getFile(),
      async drop(): Promise<void> { to.close(); await dir.removeEntry(name).catch(() => {}) },
    }
  } catch { return null }
}
