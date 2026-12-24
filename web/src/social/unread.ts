// The dot on the navigation's Activity (WEB-105), set from the pages' chunk: the navigation itself knows nothing
// of it, and it is asked for once a page is up and nothing else is waiting.

import { api } from './api'

export function showUnread(n: number): void {
  for (const a of document.querySelectorAll<HTMLElement>('#nav .activity, #topbar .activity')) {
    a.classList.toggle('new', n > 0)
    a.dataset.n = n > 99 ? '99+' : String(n)
    if (n) a.setAttribute('aria-label', `Activity, ${n} new`)
    else a.removeAttribute('aria-label')
  }
}
/** The same for Messages (WEB-220). */
function showMessages(n: number): void {
  for (const a of document.querySelectorAll<HTMLElement>('#nav .messages, #topbar .messages')) {
    a.classList.toggle('new', n > 0)
    a.dataset.n = n > 99 ? '99+' : String(n)
    if (n) a.setAttribute('aria-label', `Messages, ${n} unread`)
    else a.removeAttribute('aria-label')
  }
}
export const askMessages = (): Promise<void> => import('../community/api/messages').then((m) => m.unreadThreads()).then(showMessages, () => {})
export const idle: (f: () => void) => unknown = 'requestIdleCallback' in window ? (f) => requestIdleCallback(f, { timeout: 500 }) : (f) => setTimeout(f, 200)
let asked = false
export function askUnread(): void {
  if (asked || document.hidden) return
  asked = true
  idle(() => void Promise.all([api.unread().then(showUnread, () => {}), askMessages()]).finally(() => (asked = false)))
}
