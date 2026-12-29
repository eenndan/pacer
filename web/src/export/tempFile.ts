// WEB-170: where an export goes when the browser has no save dialog (Firefox, Safari): a file in the browser's own storage,
// written as it is made, then handed over as a download. So a whole recording never sits in memory. The file stays until its
// download has had time to be copied; the next export, or the next look at the export choices, clears it away.
const NAME = 'export-tmp-', OLD_MS = 15 * 60_000

interface SyncHandle { write(b: Uint8Array, o: { at: number }): number; flush(): void; close(): void }

type Dir = FileSystemDirectoryHandle & { values(): AsyncIterable<FileSystemHandle> }
/** The bytes in a folder, with those in its own. */
async function bytesIn(dir: Dir): Promise<number> {
  let n = 0
  for await (const h of dir.values()) n += h.kind === 'directory' ? await bytesIn(h as Dir) : await (h as FileSystemFileHandle).getFile().then((f) => f.size, () => 0)
  return n
}
const NOW_MS = 60_000   // a file handed over just now may still be copied from here
/** The leftovers of earlier exports. One still being written is locked by its worker, so it stays. `all`: all but those of just now, and the lighter copies of films (video/proxy.worker.ts) too, but for
 *  the one that plays, `but`: what was made here to be handed over or played, and is made again when it is wanted (SRV-100). Answers with the bytes that stand there of both. */
export async function sweepTemp(all = false, but = ''): Promise<number> {
  let left = 0
  try {
    const dir = await navigator.storage.getDirectory() as Dir, old: string[] = []
    for await (const h of dir.values()) if (h.name.startsWith(NAME)) old.push(h.name)
    for (const n of old) {
      const f = await dir.getFileHandle(n).then((h) => h.getFile()).catch(() => null)
      if (f && !(Date.now() - f.lastModified > (all ? NOW_MS : OLD_MS) && await dir.removeEntry(n).then(() => true, () => false))) left += f.size
    }
    const lighter = await dir.getDirectoryHandle('proxy').catch(() => null) as Dir | null
    if (!lighter) return left
    if (all) {
      const gone: string[] = []
      for await (const h of lighter.values()) if (h.name !== but && h.kind === 'directory') gone.push(h.name)
      for (const n of gone) await lighter.removeEntry(n, { recursive: true }).catch(() => {})
    }
    left += await bytesIn(lighter)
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
