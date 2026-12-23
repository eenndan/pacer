// Where a file the user asked for goes: the one they picked, or the browser's own download. Nothing here sends anything.

/** A download, where the browser has no save dialog. */
export function download(b: Blob, name: string): void {
  const url = URL.createObjectURL(b)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

/** Into the file that was picked, or as a download where the browser has no such dialog. */
export async function keep(b: Blob, name: string, to: FileSystemFileHandle | null): Promise<void> {
  if (!to) return download(b, name)
  try {
    await b.stream().pipeTo(await to.createWritable())   // whole, or not at all: the old file stands until it is closed
  } catch (e) {
    // The dialog has made an empty file; one that was there before is left as it was.
    if (!(await to.getFile().catch(() => null))?.size) await (to as { remove?: () => Promise<void> }).remove?.().catch(() => {})
    throw e
  }
}
