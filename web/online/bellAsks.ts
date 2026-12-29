// How often the bell asks (SRV-99). It asked after each page: four questions, 7 KB of them Activity's first page, a sixth of all that a lap asked. While the line to the server is
// open that says itself when something came (live.ts), so somebody who goes from lap to lap asks every twenty seconds, and never later than that. Without that line it is after each page as ever.
import { askUnread } from '../src/social/unread'
import { line } from './live'
import { who } from './seen'
import { isRead, onAsked } from './wire'

const WHILE_MS = 20_000
/** When it was last answered, and to whom; what was done since, or read, or came while nobody looked, makes that old. */
let at = -Infinity, of = '', due = 0
const old = (): void => { at = -Infinity }
const reader = (): string => `${line()} ${who()}`
onAsked((path) => { if (path === 'social/unread') { at = performance.now(); of = reader() } else if (!isRead(path) && path !== 'social/seen') old() })
document.addEventListener('visibilitychange', old)
// The clock stops with the page: on Activity, and where a recording is opened, nothing is asked by it.
addEventListener('hashchange', (e) => { clearTimeout(due); if (/#\/(activity|messages|me)\b/.test(e.oldURL)) old() })
export function askAfterPage(): void {
  clearTimeout(due)
  const left = at + WHILE_MS - performance.now()
  if (line() && reader() === of && left > 0) due = window.setTimeout(askUnread, left)
  else askUnread()
}
