// An export written where the user said (the save picker's file, or the browser's downloads where there is no
// picker), and the desktop's status line for it: the session report's and the lap times' (WEB-93, WEB-150).

/** A picked new file exists, empty, before anything is written: an export that fails takes it away. */
export async function dropEmpty(to: FileSystemFileHandle | null): Promise<void> {
  const h = to as (FileSystemFileHandle & { remove?: () => Promise<void> }) | null
  try { if (h?.remove && (await h.getFile()).size === 0) await h.remove() } catch { /* it stays, empty */ }
}

export async function saveFile(blob: Blob, name: string, to: FileSystemFileHandle | null): Promise<string> {
  const file = to?.name ?? name
  if (to) {
    try {
      const w = await to.createWritable()
      try { await w.write(blob); await w.close() } catch (e) { await w.abort().catch(() => {}); throw e }
    } catch (e) {
      await dropEmpty(to)
      return `export failed: ${file} — ${(e as Error).message}`
    }
  } else {
    const a = document.createElement('a'), url = URL.createObjectURL(blob)
    a.href = url; a.download = name
    document.body.append(a); a.click(); a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
  }
  return `exported ${file}`
}
