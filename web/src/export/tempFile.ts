// WEB-170: where an export goes when the browser has no save dialog (Firefox, Safari): a file in the browser's own storage,
// written as it is made, then handed over as a download. So a whole recording never sits in memory. The file stays until its
// download has had time to be copied; the next export, or the next look at the export choices, clears it away.
const NAME = 'export-tmp-', OLD_MS = 15 * 60_000

interface SyncHandle { write(b: Uint8Array, o: { at: number }): number; flush(): void; close(): void }

/** The leftovers of earlier exports. One still being written is locked by its worker, so it stays. */
export async function sweepTemp(): Promise<void> {
  try {
    const dir = await navigator.storage.getDirectory(), names: string[] = []
    for await (const n of (dir as unknown as { keys(): AsyncIterable<string> }).keys()) if (n.startsWith(NAME)) names.push(n)
    for (const n of names) {
      const at = await dir.getFileHandle(n).then((h) => h.getFile()).then((f) => f.lastModified, () => Infinity)
      if (Date.now() - at > OLD_MS) await dir.removeEntry(n).catch(() => {})
    }
  } catch { /* no private storage here */ }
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
