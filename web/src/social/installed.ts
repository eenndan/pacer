// Pacer as something installed (WEB-127), in a chunk of its own that nav.ts fetches on idle: the manifest's link, so that the page's
// first bytes are what they were; the browser's offer to install, kept for the one entry on Me and never shown by itself; and
// what the system opens with Pacer (`file_handlers`, a shortcut into a window that is there already).

import { store } from '../app/store'
import { exporting } from '../exporting'
import { openLapFiles } from './openFile'
import { anyMaking } from './clipState'
import { parseRoute } from './routes'
import { typed } from './typed'
import { toast } from '../kit/toast'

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
  if (!hash || hash === location.hash) return
  const go = (): void => { location.hash = hash }
  // A form that is left has lost what was in it (SRV-105): a link from a chat waits for whoever is writing.
  if (typed(false)) toast('A link was opened. What you are writing is still here.', { action: { label: 'Go to it', run: go }, ms: 20_000 })
  else go()
}

addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); offer = e as Offer })
link('manifest', 'manifest.webmanifest')
link('apple-touch-icon', 'icons/icon-180.png')
window.launchQueue?.setConsumer((l) => void launched(l).catch((e) => console.error(e)))

// ---- a new version (SRV-45) ----------------------------------------------------------------------------------
// The browser looks for one when a page is opened. An app on a phone is not opened, only come back to, for weeks. So it is asked for on coming
// back; and once it is in charge, the page is opened anew by it: on coming back after a while, never under somebody's hands, and never over what
// was typed, a recording that is open, a sheet, or a page where something is in the making. What cannot be now is at a later coming back.
const ASK_MS = 30 * 60_000, AWAY_MS = 5 * 60_000
/** Pages that are looked at, not worked on. */
const CALM = /^(home|explore|watch|lap|user|me|activity|records|track|tracks|clubs|club|challenges|challenge|search|lost)$/
let asked = performance.now(), left = Infinity, newer = false
/** Nothing is in the making here, nor half written: something may come over the page. */
export const calm = (): boolean => CALM.test(parseRoute(location.hash).page) && !/^#\/(club|challenge)\/new\b/.test(location.hash) && !store.get().session && !store.get().scan && !exporting() && !anyMaking() && !document.querySelector('dialog[open], [contenteditable]:focus, .tk-rec, .ld-tools') && !typed()
/** Where on the page one was, over a new opening of it: to be read by the one that comes. */
const PLACE = 'pacer.place'
const anew = (): void => { try { sessionStorage.setItem(PLACE, JSON.stringify({ h: location.hash, y: goal ?? scrollY })) } catch { /* storage off: it opens at its top */ } location.reload() }
/** Where it is still on its way to. */
let goal: number | null = null
/** To `y`, as soon as the page is long enough, and there for a second while what is above it still comes; never against a hand. */
function placeAt(y: number): void {
  if (!(y > 0)) return
  const at = location.hash, end = Date.now() + 5000
  let till = end, off = false
  goal = y
  const stop = (): void => { off = true; goal = null }, look = (): void => {
    if (off || location.hash !== at || Date.now() > till) return stop()
    if (document.documentElement.scrollHeight - innerHeight >= y) { if (till === end) till = Math.min(end, Date.now() + 1000); if (Math.abs(scrollY - y) > 1) scrollTo(0, y) }
    requestAnimationFrame(look)
  }
  for (const e of ['wheel', 'touchstart', 'keydown', 'pointerdown']) addEventListener(e, stop, { once: true, passive: true, capture: true })
  look()
}
try {
  const was = JSON.parse(sessionStorage.getItem(PLACE) ?? 'null') as { h: string; y: number } | null
  sessionStorage.removeItem(PLACE)
  const left = document.documentElement.dataset.left === undefined ? null : JSON.parse(localStorage.getItem('pacer.left') ?? 'null') as typeof was
  for (const l of [was, left]) if (l?.h === location.hash) placeAt(l.y)
} catch { /* storage off */ }
export function cameBack(away: number, reload = anew): void {
  if (newer && away >= AWAY_MS && calm()) return reload()
  if (performance.now() - asked < ASK_MS) return
  asked = performance.now()
  void navigator.serviceWorker.getRegistration().then((r) => r?.update()).catch(() => {})   // no line: at a later one
}
if ('serviceWorker' in navigator) {
  // A notice was pressed, with the window open (sw.js).
  navigator.serviceWorker.addEventListener('message', (e: MessageEvent<{ pacerOpen?: string } | null>) => { if (typeof e.data?.pacerOpen === 'string') void launched({ targetURL: e.data.pacerOpen }) })
  navigator.serviceWorker.startMessages()
  // The first one of all to take charge is this version's own.
  let had = !!navigator.serviceWorker.controller
  navigator.serviceWorker.addEventListener('controllerchange', () => { newer = had; had = true })
  document.addEventListener('visibilitychange', () => { if (document.hidden) left = Date.now(); else cameBack(Date.now() - left) })
}

// ---- the page one left (SRV-105) ---------------------------------------------------------------------------------------------------
// A phone closes an app it needs the room of, and opens it at its first page: Home, though a lap was being read. index.html goes back to this one, for
// twelve hours, at the place where one was, with Home under it for Back. A recording is not there any more, and what is asked for by a link has its own address.
if (installed()) {
  const leave = (): void => { const { page } = parseRoute(location.hash); if (location.hash && !/^(analyse|mine|lost)$/.test(page) && !/\/open(-|\/|$)/.test(location.hash)) try { localStorage.setItem('pacer.left', JSON.stringify({ h: location.hash, at: Date.now(), y: Math.round(goal ?? scrollY) })) } catch { /* storage off: it opens at Home */ } }
  addEventListener('pagehide', leave)
  document.addEventListener('visibilitychange', () => { if (document.hidden) leave() })
}

// ---- the first picture as it opens, on an iPhone (SRV-45) ----------------------------------------------------------------------
// Android makes one of the manifest's colour and icon. An iPhone shows white, unless the page names a picture of just this screen's size: drawn here
// for the one screen it is on, both ways up.
function splash(): void {
  const { width: a, height: b } = screen, k = devicePixelRatio, w = Math.min(a, b), h = Math.max(a, b)
  const icon = new Image()
  icon.onload = () => {
    for (const [x, y, way] of [[w, h, 'portrait'], [h, w, 'landscape']] as const) {
      const c = document.createElement('canvas'), ctx = c.getContext('2d')!, side = 128 * k
      c.width = x * k; c.height = y * k
      ctx.fillStyle = '#0b0b0d'
      ctx.fillRect(0, 0, c.width, c.height)
      ctx.drawImage(icon, (c.width - side) / 2, (c.height - side) / 2, side, side)
      link('apple-touch-startup-image', c.toDataURL('image/png'))
      ;(document.head.lastElementChild as HTMLLinkElement).media = `screen and (orientation: ${way})`
    }
  }
  icon.src = new URL('icons/icon-512.png', document.baseURI).href
}
if ('standalone' in navigator && navigator.maxTouchPoints && !installed()) setTimeout(splash, 4000)
