// The person's own settings, reading marks and unsent words, the same on every device they sign in on (SRV-18; what may go is in server/src/follows.ts). The pages
// go on keeping them in localStorage and sessionStorage: what they write there is seen here and put on the person's shelf (store.ts), which takes it to
// the server; what another device says comes down that way, and is laid where the pages look for it.
import { VER, fits } from '../../server/src/follows'
import { OUT, isClearing, isHere, missed, onWho, who } from './seen'
import { collection, onDown, onKept } from './store'

interface Field { id: string; ver: number; v: string | null }
const PRE = 'pacer.', KINDS = ['my-look', 'my-marks', 'my-drafts'] as const
type Kind = (typeof KINDS)[number]
const shelf = (c: Kind) => collection<Field>(c), storeOf = (c: Kind): Storage => (c === 'my-drafts' ? sessionStorage : localStorage)
const kindOf = (s: Storage, id: string, v: string | null): Kind | undefined => KINDS.find((c) => storeOf(c) === s && fits(c, { id, ver: VER, v }))
/** Each field as it was last written or heard; and those on their way to the shelf. */
const known = new Map<string, string | null>(), writing = new Map<string, number>()
/** The time of the last look at Home alone, a few minutes on, is not worth a word. */
const AGO_MS = 5 * 6e4
function same(key: string, v: string | null): boolean {
  const was = known.get(key)
  if (was === v) return true
  if (key !== 'my-marks visit' || !was || !v) return false
  const [a, b] = [was, v].map((x) => JSON.parse(x) as { at: number; since: number | null })
  return a!.since === b!.since && b!.at - a!.at < AGO_MS
}
async function keep(c: Kind, id: string, v: string | null): Promise<void> {
  const key = `${c} ${id}`
  if (!who()) return
  known.set(key, v)
  writing.set(key, (writing.get(key) ?? 0) + 1)
  try { await shelf(c).put({ id, ver: VER, v }) } catch { /* it stays in this browser */ } finally { const n = writing.get(key)! - 1; if (n) writing.set(key, n); else writing.delete(key) }
}
const set = Storage.prototype.setItem, drop = Storage.prototype.removeItem
function wrote(s: Storage, k: string, v: string | null): void {
  if (!k.startsWith(PRE) || isClearing()) return
  const id = k.slice(PRE.length), c = kindOf(s, id, v)
  // Taken away, and nobody had heard of it.
  if (c && !same(`${c} ${id}`, v) && !(v === null && !known.get(`${c} ${id}`))) void keep(c, id, v)
}
/** Somebody signed out, and the page is about to go: what it writes now would be the next person's (SRV-106). What goes by a person's id is theirs. */
const isLate = (k: string): boolean => k.startsWith(PRE) && !k.startsWith('pacer.online.') && k !== OUT && !isClearing() && missed()
Storage.prototype.setItem = function (k: string, v: string) { if (isLate(String(k))) return; set.call(this, k, v); wrote(this, String(k), String(v)) }
Storage.prototype.removeItem = function (k: string) { if (isLate(String(k))) return; drop.call(this, k); wrote(this, String(k), null) }

/** What an open page shows of it at once; the rest is read when it is next needed. */
async function show(ids: readonly string[]): Promise<void> {
  if (ids.includes('units') || ids.includes('cues')) {
    const [{ setCues, setUnits }, { store }] = await Promise.all([import('../src/app/format'), import('../src/app/store')])
    if (ids.includes('units')) setUnits(localStorage.getItem('pacer.units') === 'mph')
    if (ids.includes('cues')) setCues(localStorage.getItem('pacer.cues') === 'cb')
    dispatchEvent(new Event('pacer-units'))
    store.set({ late: (store.get().late ?? 0) + 1 })   // as Settings does: an open recording's panels are drawn again
  }
  if (ids.includes('theme')) { const { setTheme, themeChoice } = await import('../src/kit/theme'); setTheme(themeChoice()) }
  for (const id of ids) if (id.startsWith('typed.')) dispatchEvent(new CustomEvent('pacer-typed', { detail: id.slice(6) }))
  dispatchEvent(new Event('pacer-mine'))
}
async function take(names: readonly Kind[] = KINDS): Promise<void> {
  const id = who(), news: string[] = []
  if (!isHere(id)) return
  for (const c of names) for (const f of await shelf(c).list()) {
    if (!isHere(id)) return
    const key = `${c} ${f.id}`
    if (writing.has(key) || (known.has(key) && known.get(key) === f.v) || !fits(c, f)) continue
    const s = storeOf(c), k = PRE + f.id, had = known.has(key)
    known.set(key, f.v)
    // Another tab of this browser has laid it there already: this page has still to show it.
    if (s.getItem(k) === f.v && !had) continue
    try { if (f.v === null) drop.call(s, k); else set.call(s, k, f.v) } catch { continue }
    news.push(f.id)
  }
  if (news.length) await show(news)
}
/** What is here and not on the shelf, once the server has said all it has: chosen before there was an account, or in this browser alone. */
async function give(id: string): Promise<void> {
  await take()
  for (const c of KINDS) {
    const there = new Set((await shelf(c).list()).map((f) => f.id)), s = storeOf(c)
    for (const k of Object.keys(s)) {
      const v = k.startsWith(PRE) ? s.getItem(k) : null, f = k.slice(PRE.length)
      if (!isHere(id)) return
      if (v !== null && !there.has(f) && kindOf(s, f, v) === c) await keep(c, f, v)
    }
  }
}
let given = ''
const oops = (e: unknown): void => console.warn('[mine]', e)
onDown((id) => { if (given !== id) { given = id; void give(id).catch(oops) } })
onKept((names) => { const some = KINDS.filter((k) => names.includes(k)); if (some.length) void take(some).catch(oops) })
onWho((id) => { known.clear(); given = ''; if (id) void take().catch(oops) })
void take().catch(oops)
