// How often the bell asks (SRV-99). It asked after each page: four questions, 7 KB of them Activity's first page, a sixth of all that a lap asked. While the line to the server is
// open that says itself when something came (live.ts), so somebody who goes from lap to lap asks once in a while. Without that line it is asked after each page as ever.
import { askUnread } from '../src/social/unread'
import { line } from './live'
import { who } from './seen'

const WHILE_MS = 20_000
let at = -Infinity, of = ''
// There it is read, written or put quiet: what the bell said before is not so any more.
addEventListener('hashchange', (e) => { if (/#\/(activity|messages|me)\b/.test(e.oldURL)) at = -Infinity })
export function askAfterPage(): void {
  const now = performance.now(), is = `${line()} ${who()}`
  if (line() && is === of && now - at < WHILE_MS) return
  at = now
  of = is
  askUnread()
}
