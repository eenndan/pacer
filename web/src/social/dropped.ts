// Lap files and backups dropped anywhere: in the navigation's chunk, so that the drop is taken at once; what is done with them is openFile.ts, which
// nobody needs before (SRV-38). A drop with a lap file and no recording is taken here before it gets to main.ts, on the critical path, which only
// keeps one that came before this chunk did (WEB-116); any other is left alone.
import { store } from '../app/store'

const isLap = (f: File) => /\.pacerlap$/i.test(f.name), msg = (line: string): void => { document.getElementById('msg')!.textContent = line }
const failed = (e: unknown): void => {
  console.error(e)
  const line = "This didn't load — check the connection and try again."
  import('../kit/toast').then((m) => m.toast(line, { bad: true }), () => msg(line))
}
const open = (laps: readonly File[]): void => void import('./openFile').then((m) => m.openLapFiles(laps)).catch(failed)

addEventListener('drop', (e) => {
  const all = [...(e.dataTransfer?.files ?? [])], laps = all.filter(isLap), backup = all.find((f) => /\.pacerbackup$/i.test(f.name))
  if (!(laps.length || backup) || all.some((f) => /\.(mp4|vbo|csv|gpx)$/i.test(f.name))) return
  e.preventDefault()
  e.stopImmediatePropagation()
  dispatchEvent(new DragEvent('dragleave'))   // main.ts counts the drags over the window: this one is over
  if (laps.length) return open(laps)
  import('./openFile').then((m) => m.openBackup(backup!)).catch(failed)
}, true)
// Chosen where a video is (main.ts), as whoever has nothing here yet was sent one and presses "Add video" (SRV-79).
addEventListener('pacer:laps', (e) => open((e as CustomEvent<File[]>).detail))
// Dropped before this chunk was there (WEB-116): main.ts kept them. Not over a recording dropped since.
if (window.__laps && !document.body.classList.contains('acked') && !store.get().session) {
  msg('')
  open(window.__laps)
}
