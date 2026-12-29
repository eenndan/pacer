// When this browser last looked at Home (WEB-331), for the line between what is new and what was there: ours alone, in no backup.
const KEY = 'pacer.visit', GAP = 4 * 36e5
/** Since when things are new to the reader: when the visit before this one ended. Null: there was none. Asked for while Home is looked at, so a
 *  tab left open begins another visit once somebody is back. */
export function sinceLast(): number | null {
  if (location.search.includes('social-as=')) return null   // somebody else's eyes
  try {
    const now = Date.now(), v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { at: number; since: number | null } | null, since = v && (now - v.at > GAP ? v.at : v.since)
    localStorage.setItem(KEY, JSON.stringify({ at: now, since }))
    return since
  } catch { return null }
}
/** They were not here for two weeks, or never in this browser. It writes nothing down. */
export function wasAway(): boolean {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { at: number; since: number | null } | null, now = Date.now(), since = v && (now - v.at > GAP ? v.at : v.since); return !since || now - since > 14 * 864e5 } catch { return false }
}
/** "New since yesterday" where it was yesterday by the reader's own calendar. */
export const newSince = (at: number, day = new Date()): string => { day.setDate(day.getDate() - 1); return `New since ${new Date(at).toDateString() === day.toDateString() ? 'yesterday' : 'your last visit'}` }
