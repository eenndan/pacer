// Pacer as something installed (WEB-127), in a chunk of its own that nav.ts fetches on idle: the manifest's link, so that the page's
// first bytes are what they were; the browser's offer to install, kept for the one entry on Me and never shown by itself; and
// what the system opens with Pacer (`file_handlers`, a shortcut into a window that is there already).

import { openLapFiles } from './openFile'

interface Offer extends Event { prompt: () => Promise<unknown>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }
interface Launch { files?: readonly FileSystemHandle[]; targetURL?: string }
declare global { interface Window { launchQueue?: { setConsumer: (f: (l: Launch) => void) => void } } }

const link = (rel: string, href: string): void => { document.head.append(Object.assign(document.createElement('link'), { rel, href: new URL(href, document.baseURI).href })) }

/** Whether the page runs as an app of its own. */
export const installed = (): boolean => matchMedia('(display-mode: standalone)').matches || !!(navigator as { standalone?: boolean }).standalone
let offer: Offer | null = null
/** The browser's own question; null: it has none to ask (it is installed, or this browser puts it in a menu of its own). */
export async function install(): Promise<'accepted' | 'dismissed' | null> {
  const o = offer
  offer = null   // it can be asked once
  if (!o) return null
  await o.prompt()
  return (await o.userChoice).outcome
}

/** Files the page was handed another way, as a drop of them: main.ts takes it with their handles, and with what it does for a
 *  drop over an open session or a running export. */
export function dropHandles(handles: readonly FileSystemHandle[]): void {
  const e = new DragEvent('drop', { bubbles: true, cancelable: true })
  const items = handles.map((h) => ({ kind: 'file', getAsFileSystemHandle: async () => h }))
  Object.defineProperty(e, 'dataTransfer', { value: { files: [], types: ['Files'], items } })
  dispatchEvent(e)
}

/** What the system opened Pacer with. A recording goes before a lap file, as in a drop (WEB-115.12). */
export async function launched({ files = [], targetURL }: Launch): Promise<void> {
  const of = (re: RegExp) => files.filter((h) => h.kind === 'file' && re.test(h.name))
  const films = of(/\.(mp4|mov|m4v)$/i), laps = of(/\.pacerlap$/i) as FileSystemFileHandle[]
  if (films.length) return dropHandles(films)
  if (laps.length) return openLapFiles(await Promise.all(laps.map((h) => h.getFile())))
  // A shortcut, with the window open: only its place on the page is new. The bare address moves nobody.
  const hash = targetURL ? new URL(targetURL).hash : ''
  if (hash) location.hash = hash
}

addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); offer = e as Offer })
link('manifest', 'manifest.webmanifest')
link('apple-touch-icon', 'icons/icon-180.png')
window.launchQueue?.setConsumer((l) => void launched(l).catch((e) => console.error(e)))
