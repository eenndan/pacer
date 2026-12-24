// When the sample's newest lap was shared (WEB-207): shortly before this browser first showed it, and again a few days later, so that a
// feed is of today. It stands still once somebody has shared a lap of their own here: which of two laps came first must not change then.

const KEY = 'pacer.sampleWorld', FRESH = 2 * 864e5
interface Kept { at: number; held?: boolean }
const read = (): Kept | null => { try { const k = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Kept | null; return k && Number.isFinite(k.at) && k.at <= Date.now() ? k : null } catch { return null } }
const write = (k: Kept): void => { try { localStorage.setItem(KEY, JSON.stringify(k)) } catch { /* no storage: the same again next time */ } }

/** `otherwise`: where there is no page (a check, a server). */
export function sampleEpoch(otherwise: number): number {
  if (typeof localStorage === 'undefined') return otherwise
  const had = read(), now = Date.now()
  if (had && (had.held || now - had.at < FRESH)) return had.at
  const at = now - 50 * 60e3
  write({ at })
  return at
}
/** Told at every look whether there is a lap of somebody's own. */
export function holdEpoch(own: boolean): void {
  if (!own || typeof localStorage === 'undefined') return
  const k = read()
  if (k && !k.held) write({ ...k, held: true })
}
