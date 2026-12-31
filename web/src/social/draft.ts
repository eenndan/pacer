// Words not sent yet, by what they are about; for as long as the tab is open, so another comparison, another corner, another page, the way
// to sign in and back (WEB-137) or a page loaded anew, as each new version asks for (SRV-102), loses none.
import { useLayoutEffect, useState } from 'preact/hooks'
import { onWent, went } from '../kit/tabs'

const drafts = new Map<string, string>(), fields = new Map<string, Set<() => void>>()
/** In the tab alone, and in no backup (scripts/contract/backup_check.ts). */
const PRE = 'pacer.words.', read = (key: string): string => { try { return sessionStorage.getItem(PRE + key) ?? '' } catch { return '' } }
export function keep(key: string, v: string): void {
  drafts.set(key, v)
  try { if (v) sessionStorage.setItem(PRE + key, v); else sessionStorage.removeItem(PRE + key) } catch { /* storage off or full: for as long as the page is open */ }
}
/** What stands there now, also for a page that was left as it was sending. */
export const draftOf = (key: string): string => drafts.get(key) ?? read(key)
/** Online: who the drafts of this tab are of (online/seen.ts). Somebody else may be here by the time it is known whether words got there. */
export const whose = (): string | null => { try { return sessionStorage.getItem('pacer.online.last') } catch { return null } }
/** `ask`, those words on their way: the tab forgets them till it is known that they did not get there. A page closed meanwhile is finished by what waits for its answer (online/due.ts), and they would stand here as if they had never gone. */
export function going<T>(key: string, ask: Promise<T>): Promise<T> {
  const was = whose()
  try { sessionStorage.removeItem(PRE + key) } catch { /* it was never there */ }
  ask.catch(() => { if (whose() === was) keep(key, draftOf(key)) })
  return ask
}
const put = (key: string, v: string): void => { keep(key, v); fields.get(key)?.forEach((f) => f()) }
onWent((what, said) => { const key = what.replace(/^words /, ''); if (key !== what && said === JSON.stringify(draftOf(key))) put(key, '') })
/** `sent`: those are gone; what was typed since stays. All three work after the page was left too, and the field that is there by then shows it. */
export function useDraft(key: string): [text: string, set: (v: string) => void, sent: (v: string) => void] {
  const [, draw] = useState(0), set = (v: string) => put(key, v)
  useLayoutEffect(() => {
    const all = fields.get(key) ?? new Set(), mine = () => draw((n) => n + 1)
    fields.set(key, all.add(mine))
    return () => { all.delete(mine); if (!all.size) fields.delete(key) }
  }, [key])
  return [draftOf(key), set, (v) => { went(`words ${key}`, v); if (draftOf(key) === v) set('') }]
}
