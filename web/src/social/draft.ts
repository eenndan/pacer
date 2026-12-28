// Words not sent yet, by what they are about; for as long as the page is open, so another comparison, another corner, another page or the way
// to sign in and back loses none (WEB-137).
import { useLayoutEffect, useState } from 'preact/hooks'

const drafts = new Map<string, string>(), fields = new Map<string, Set<() => void>>()
/** What stands there now, also for a page that was left as it was sending. */
export const draftOf = (key: string): string => drafts.get(key) ?? ''
/** `sent`: those are gone; what was typed since stays. All three work after the page was left too, and the field that is there by then shows it. */
export function useDraft(key: string): [text: string, set: (v: string) => void, sent: (v: string) => void] {
  const [, draw] = useState(0), set = (v: string) => { if (v) drafts.set(key, v); else drafts.delete(key); fields.get(key)?.forEach((f) => f()) }
  useLayoutEffect(() => {
    const all = fields.get(key) ?? new Set(), mine = () => draw((n) => n + 1)
    fields.set(key, all.add(mine))
    return () => { all.delete(mine); if (!all.size) fields.delete(key) }
  }, [key])
  return [draftOf(key), set, (v) => { if (draftOf(key) === v) set('') }]
}
