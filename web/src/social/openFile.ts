// A lap file dropped anywhere, or chosen from Home (WEB-115). dropped.ts takes the drop, in the navigation's chunk; this one is there on idle
// (installed.ts), and the reading is lapFile.ts, fetched then.
import type { Opened } from './lapFile'
import { plainText } from './outside'
import { to } from './routes'

let note: HTMLElement | null = null
const hush = (): void => { note?.remove(); note = null }
/** One line over whatever page there is, until the next one, a page turned, or its button. */
function say(line: string, bad = false): void {
  hush()
  note = document.createElement('p')
  note.id = 'lapnote'
  note.setAttribute('role', bad ? 'alert' : 'status')
  note.classList.toggle('bad', bad)
  const b = document.createElement('button')
  b.type = 'button'
  b.textContent = 'Close'
  b.onclick = hush
  note.append(line, b)
  document.body.append(note)
}
addEventListener('hashchange', hush)

const go = (hash: string) => new Promise<void>((ok) => {
  if (location.hash === hash) return ok()
  addEventListener('hashchange', () => ok(), { once: true })
  location.hash = hash
})

/** One after the other; the last lap that could be opened is the one shown. */
export async function openLapFiles(files: readonly File[]): Promise<void> {
  const from = location.hash
  // A page that writes what it shows into its own address (Compare's ?ch=…, a while after it opened) is still that page: only a turn is one (SRV-36).
  let turned = false
  const turn = (): void => { turned = true }
  addEventListener('hashchange', turn)
  let at: Opened | null = null, line = ''
  const got: Opened[] = []
  for (const f of files) {
    const name = plainText(f.name).slice(0, 80)   // whoever sent it chose it
    say(`Opening ${name}…`)
    const r = await import('./lapFile').then((m) => m.openLapFile(f), (e) => { console.error(e); return { line: "This didn't load — check the connection and try again." } })
    if ('line' in r) line = files.length > 1 ? `${name}: ${r.line}` : r.line
    else got.push(at = r)
  }
  // Several friends of one track are a board (WEB-229); one is a comparison.
  const track = got[0]?.trackId, many = new Set(got.map((g) => g.by)).size > 1
  const back = (hash: string) => import('../friends/back').then((m) => m.landing(hash)).catch((e) => { console.error(e); return hash })   // a driver who was here before: against their own last lap (WEB-288)
  const next = at && (!many ? await back(at.hash) : got.every((g) => g.trackId === track) ? to.friends(track) : to.friends())
  // Gone to another page while it was read: that page stays, and the lap is one press away (WEB-323).
  removeEventListener('hashchange', turn)
  const left = next && turned && location.hash !== from && location.hash !== next
  if (left) void import('../kit/toast').then((m) => m.toast(many ? 'The laps are here' : 'The lap is here', { action: { label: many ? 'See laps' : 'See lap', run: () => { location.hash = next } } })).catch(console.error)
  else if (next) await go(next)
  if (line) say(line, true)
  else if (left) hush()
  else if (at?.less) say(at.less)
  else if (at?.added) hush()
  else say('This lap was here already.')
}

export function chooseLapFile(): void {
  const i = document.createElement('input')
  i.type = 'file'
  i.multiple = true
  i.accept = '.pacerlap,application/octet-stream'
  i.onchange = () => { if (i.files?.length) void openLapFiles([...i.files]) }
  i.click()
}

/** WEB-164: Restore's first sheet, in the library. One that is open stays. */
export function openBackup(backup: File): void {
  import('./BackupSheets').then((m) => go('#/library').then(() => m.restoreFrom(backup, document.body, () => dispatchEvent(new Event('pacer-restored')))), (err) => { console.error(err); say("This didn't load — check the connection and try again.", true) })
}
