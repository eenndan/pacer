// The person's own settings, reading marks and unsent words, the same on every device they sign in on (SRV-18; what may go is in server/src/follows.ts). The pages
// go on keeping them in localStorage and sessionStorage: what they write there is seen here and put on the person's shelf (store.ts), which takes it to
// the server; what another device says comes down that way, and is laid where the pages look for it.
import { VER, fits } from '../../server/src/follows'
import { OUT, isClearing, isHere, missed, onWho, owner, who } from './seen'
import { collection, look, onDown, onKept } from './store'
import { wentAs } from './due'

interface Field { id: string; ver: number; v: string | null }
const PRE = 'pacer.', KINDS = ['my-look', 'my-marks', 'my-drafts'] as const
type Kind = (typeof KINDS)[number]
const shelf = (c: Kind) => collection<Field>(c), storeOf = (c: Kind): Storage => (c === 'my-drafts' ? sessionStorage : localStorage)
const kindOf = (s: Storage, id: string, v: string | null): Kind | undefined => KINDS.find((c) => storeOf(c) === s && fits(c, { id, ver: VER, v }))
/** Each field as it was last written or heard; and those on their way to the shelf. */
const known = new Map<string, string | null>(), writing = new Map<string, number>()
/** When each was last written here, counted: what was asked of the shelf before that says nothing of it. */
const last = new Map<string, number>()
let tick = 0
/** The time of the last look at Home alone, a few minutes on, is not worth a word. */
const AGO_MS = 5 * 6e4
function same(key: string, v: string | null): boolean {
  const was = known.get(key)
  if (was === v) return true
  if (key !== 'my-marks visit' || !was || !v) return false
  const [a, b] = [was, v].map((x) => JSON.parse(x) as { at: number; since: number | null })
  return a!.since === b!.since && b!.at - a!.at < AGO_MS
}
/** Half messages typed here before the shelf had been read: an older half of the same one may lie there, from a tab that was closed or another device, and was written over by the first letter (SRV-97.39). */
let isRead = false
const early = new Map<string, string>()
/** What stood in this tab as the page began is newer than the shelf, and no other half of it. */
const begun = new Set<string>()
try { for (const k of Object.keys(sessionStorage)) if (k.startsWith(`${PRE}typed.`)) begun.add(k.slice(PRE.length)) } catch { /* storage off */ }
async function keep(c: Kind, id: string, v: string | null): Promise<void> {
  const key = `${c} ${id}`
  if (!who()) return
  known.set(key, v)
  last.set(key, ++tick)
  writing.set(key, (writing.get(key) ?? 0) + 1)
  try { await shelf(c).put({ id, ver: VER, v }) } catch { /* it stays in this browser */ } finally { last.set(key, ++tick); const n = writing.get(key)! - 1; if (n) writing.set(key, n); else writing.delete(key) }
}
const set = Storage.prototype.setItem, drop = Storage.prototype.removeItem
function wrote(s: Storage, k: string, v: string | null): void {
  if (!k.startsWith(PRE) || isClearing()) return
  const id = k.slice(PRE.length), c = kindOf(s, id, v)
  // Taken away, and nobody had heard of it.
  if (c && !isRead && who() && id.startsWith('typed.')) { if (v !== null) early.set(id, v); return }
  if (c && !same(`${c} ${id}`, v) && !(v === null && !known.get(`${c} ${id}`))) void keep(c, id, v)
}
/** Somebody signed out, and the page is about to go: what it writes now would be the next person's (SRV-102). What goes by a person's id is theirs. So with a page of somebody whose session ran out, once another
 *  person signed in in another tab: a word to a club written there lay before them. */
const isLate = (k: string): boolean => k.startsWith(PRE) && !k.startsWith('pacer.online.') && k !== OUT && !isClearing() && (missed() || (!!owner() && !!who() && owner() !== who()))
Storage.prototype.setItem = function (k: string, v: string) { if (isLate(String(k))) return; set.call(this, k, v); wrote(this, String(k), String(v)) }
// Closing an account takes away what stands under its id, and they are signed out by then: that is not the next person's.
Storage.prototype.removeItem = function (k: string) { if (isLate(String(k)) && !/:u-[\w-]+$/.test(String(k))) return; drop.call(this, k); wrote(this, String(k), null) }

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
const oops = (e: unknown): void => console.warn('[mine]', e)
/** Whether this is just what was sent now for the page before this one. Other words, typed since or on another device, are nobody's to take. */
function isSent(id: string, v: string | null): boolean {
  const m = v === null ? undefined : wentAs.get(id), d = m && JSON.parse(v!) as { text: string; ref?: unknown }
  return !!d && d.text.trim() === m!.text && JSON.stringify(d.ref) === JSON.stringify(m!.attach)
}
/** It is no draft any more. Asked once the server has said all it has since then: what another device made of it meanwhile is newer, and stays. */
async function settle(id: string): Promise<void> {
  for (const f of [...wentAs.keys()]) {
    const is = await shelf('my-drafts').get(f), here = sessionStorage.getItem(PRE + f)
    if (!isHere(id)) return
    // Typed in since: then that is the draft, and is written down already.
    if (is && isSent(f, is.v) && !writing.has(`my-drafts ${f}`) && (here === null || here === is.v)) { const put = keep('my-drafts', f, null); if (here) { drop.call(sessionStorage, PRE + f); await show([f]) } await put }
    wentAs.delete(f)
  }
}
addEventListener('pacer:went', look)
async function take(names: readonly Kind[] = KINDS): Promise<void> {
  const id = who(), news: string[] = []
  if (!isHere(id)) return
  for (const c of names) { const from = tick; for (const f of await shelf(c).list()) {
    if (!isHere(id)) return
    const key = `${c} ${f.id}`
    if (writing.has(key) || (last.get(key) ?? 0) > from || (known.has(key) && known.get(key) === f.v) || !fits(c, f)) continue
    if (c === 'my-drafts' && isSent(f.id, f.v)) continue   // `settle` sees to it
    const s = storeOf(c), k = PRE + f.id, had = known.has(key)
    if (early.has(f.id) && s.getItem(k) === f.v) { early.delete(f.id); known.set(key, f.v); continue }   // as it lies there: sent up once more it would be the newest
    if (early.has(f.id)) { if (laid(f.id, f.v, s.getItem(k))) news.push(f.id); continue }
    known.set(key, f.v)
    // Another tab of this browser has laid it there already: this page has still to show it.
    if (s.getItem(k) === f.v && !had) continue
    try { if (f.v === null) drop.call(s, k); else set.call(s, k, f.v) } catch { continue }
    news.push(f.id)
  } }
  if (names.includes('my-drafts')) { isRead = true; for (const f of [...early.keys()]) { early.delete(f); await keep('my-drafts', f, sessionStorage.getItem(PRE + f)) } }
  if (news.length) await show(news)
}
/** The older half before what was typed since. The field has to be told: whoever types there is not shown what comes from elsewhere. */
function laid(id: string, was: string | null, now: string | null): boolean {
  if (!was || was === now) return false
  // Sent, or taken out, while the shelf was still being read: it is what lies there, and is gone from there too.
  if (!now) { if (early.get(id) === was || begun.has(id)) return false; set.call(sessionStorage, PRE + id, was); return true }
  if (begun.has(id)) return false
  const [a, b] = [was, now].map((x) => JSON.parse(x) as { text: string; ref?: unknown; re?: string }) as [{ text: string; ref?: unknown; re?: string }, { text: string; ref?: unknown; re?: string }], text = b.text.includes(a.text.trim()) ? '' : a.text
  set.call(sessionStorage, PRE + id, JSON.stringify({ ...a, ...b, text: text ? `${text}\n${b.text}` : b.text }))
  dispatchEvent(new CustomEvent('pacer-typed-more', { detail: { id: id.slice(6), text, ref: b.ref ? undefined : a.ref, re: b.re ? undefined : a.re } }))
  return false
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
onDown((id) => { const first = given !== id; given = id; void settle(id).then(() => (first ? give(id) : undefined)).catch(oops) })
onKept((names) => { const some = KINDS.filter((k) => names.includes(k)); if (some.length) void take(some).catch(oops) })
onWho((id) => { known.clear(); wentAs.clear(); early.clear(); begun.clear(); isRead = false; given = ''; if (id) void take().catch(oops) })
void take().catch(oops)
