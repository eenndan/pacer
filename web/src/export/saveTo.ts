// What a file the user asked for is called, and where it goes: the one they picked, or the browser's own download. Nothing here sends anything.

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

/** Into the file that was picked, or as a download where the browser has no such dialog. One still being made may fail: hand over its promise,
 *  or the empty file stays. */
export async function keep(b: Blob | Promise<Blob>, name: string, to: FileSystemFileHandle | null): Promise<void> {
  if (!to) return download(await b, name)
  try {
    await (await b).stream().pipeTo(await to.createWritable())   // whole, or not at all: the old file stands until it is closed
  } catch (e) {
    // The dialog has made an empty file; one that was there before is left as it was.
    if (!(await to.getFile().catch(() => null))?.size) await (to as { remove?: () => Promise<void> }).remove?.().catch(() => {})
    throw e
  }
}

/** The desktop's name for a comparison (export_controller._compare_door): the first chapter's stem
 *  and the pair, GX010067_lap14_vs_lap15_compare.mp4. */
export const compareName = (file: string, a: number, b: number, pass?: string): string =>
  `${stemOf(file)}_lap${a}_vs_lap${b}${pass ? `_${pass}` : ''}_compare.mp4`
export const stemOf = (file: string): string => file.replace(/\.[^.]*$/, '')
/** export_video.overlay_output_name: GX010067_lap14_overlay.mp4, …_lap13_C3_overlay.mp4, …_session_overlay.mp4 (`lapN` null). */
export const overlayName = (file: string, lapN: number | null, pass?: string): string =>
  `${stemOf(file)}_${lapN === null ? 'session' : `lap${lapN}${pass ? `_${pass}` : ''}`}_overlay.mp4`
