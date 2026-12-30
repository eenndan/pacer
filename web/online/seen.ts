// What was read last, for when there is no line (SRV-11): the answers of Home, of laps and of people, in this browser, for the one person who is signed in.
// Read only when the server cannot be reached. Gone when somebody else signs in, when they sign out, and what they may see no more with it.
import { onGone, spared, type Gone } from '../src/social/gone'
import { shelf, type Row } from './db'
import { swap } from './swap'

/** Messages are not among them: a device is lent more easily than a password. */
const KEPT = /^(social\/(feed|post|telemetry|track|tracks|trackPages|trackLaps|records|recordBook|standing|lapClocks|regulars|leaderboard|me|user|userLaps|userFront|myLaps|comments|saved|privacy|rivals|goals)|community\/analyses\/(analysis|analyses)|community\/(places\/(threadAt|gistAt)|stories\/rings)|more\/(circle|reader)\/\w+|more\/boards\/(records|tracks|where|art|board|near|names|gaps|regulars)|more\/clubs\/at)$/
const MOST = 160, OLD_MS = 7 * 864e5, BIG = 1.5e6
interface Answer extends Row { at: number; v: unknown; who: string }

let going = false
/** The page begins anew, once: what is said of one signing in comes in several words, and Chrome fell over a second reload within the first in one of three slow rounds (SRV-102, scripts/online/late.mjs). */
function reload(): void { if (going) return; going = true; location.reload() }
const WHO = 'pacer.online.who'
const read = (): string => { try { return localStorage.getItem(WHO) ?? '' } catch { return '' } }
/** The id of who is signed in, as last heard; '' for nobody. */
export const who = (): string => read()
const turned = new Set<(id: string, was: string) => void>()
export const onWho = (f: (id: string, was: string) => void): void => void turned.add(f)
/** Drafts lie in the tab (sessionStorage), for whoever types there. Signing out ends them, in every tab; where a session only ran out they wait for the same person, and somebody else
 *  who signs in does not get them. */
const LAST = 'pacer.online.last', LEFT = 'pacer.online.left'
/** The last signing out this tab knows of (SRV-105): one that was loading, or on another site, as somebody signed out was not told, and kept their drafts. */
const HEARD = 'pacer.online.heard'
/** Written by the page that signs out, for the next one: it is of nobody. */
export const OUT = 'pacer.out'
let clearing = false
/** What is written or goes now is turned over from one person to the next, not said by anybody (mine.ts). */
export const isClearing = (): boolean => clearing
function drop(): void {
  clearing = true
  try { for (const k of Object.keys(sessionStorage)) if (k.startsWith('pacer.') && k !== HEARD && k !== OUT) sessionStorage.removeItem(k) } catch { /* storage off: there are none */ } finally { clearing = false }
}
/** What whoever signed out last had pressed till then, and was not answered: it is not sent in their name later (due.ts). */
function undue(): void {
  try {
    const [till, id] = (localStorage.getItem(LEFT) ?? '').split(' ')
    if (!id) return
    for (const k of Object.keys(localStorage)) if (k.startsWith('pacer.online.due.')) { const d = JSON.parse(localStorage.getItem(k)!) as { who: string; at: number }; if (d.who === id && d.at <= Number(till)) localStorage.removeItem(k) }
  } catch { /* storage off: there is nothing of it */ }
}
function tabOf(id: string): void {
  if (!id) return
  try {
    const last = sessionStorage.getItem(LAST)
    if (last === id) return
    if (last) drop()
    sessionStorage.setItem(LAST, id)
  } catch { /* storage off: there are no drafts */ }
}
const hears = (): void => sessionStorage.setItem(HEARD, localStorage.getItem(LEFT) ?? '')
/** Somebody signed out since this page began, here or in another tab, whether it was told of it yet or not: it is of nobody any more, and begins anew in a moment. What it still hears or writes till
 *  then is not kept for whoever comes next (SRV-102). */
export const missed = (): boolean => { try { const was = sessionStorage.getItem(HEARD), is = localStorage.getItem(LEFT); return was !== null && is !== null && was !== is } catch { return false } }
if (missed()) { undue(); drop(); void clear() }
try { hears() } catch { /* storage off: there are no drafts */ }
// Come back to as it was left (the browser's Back), it was not told either.
addEventListener('pageshow', (e) => { if (!e.persisted) return; going = false; if (missed() || (own && read() && read() !== own)) reload() })
tabOf(read())
/** Whose this page is (SRV-18): what is kept on the device alone goes by this. A session that ran out leaves it as it is, so that nothing open is lost; another
 *  person begins with a page of their own. '': nobody's yet. */
let own = read()
export const owner = (): string => own
/** Whose words are written and read here: of whoever the page is of, also where their session ran out, or another person signed in elsewhere and it has not heard of that yet. */
export const mine = (): string => own || who()
/** Whether what is kept of `id` is to be laid out on this page. */
export const isHere = (id: string): boolean => !!id && who() === id && mine() === id && !missed()
/** Whether the page goes on: one that shows somebody's recording does not, for somebody else, and any other begins anew with the next page. */
function begins(id: string): boolean {
  if (!id || id === own) return true
  const was = own
  own = id
  clearing = true
  try { swap(id) } catch (e) { console.warn('[who]', e) } finally { clearing = false }
  if (!was) return true
  if (location.hash.startsWith('#/analyse')) { reload(); return false }
  addEventListener('hashchange', () => reload(), { once: true })
  return true
}
/** Notices of anybody but `id` go from the screen of this device (sw.js): one that lay there stayed after signing out, with the next person signed in too (SRV-98). As the page begins as well, for one that goes may not get to it. */
function offScreen(id: string): void {
  void navigator.serviceWorker?.getRegistration().then((r) => r?.getNotifications?.()).then((all) => { for (const n of all ?? []) if (!id || (n.data as { to?: string } | null)?.to !== id) n.close() }).catch(() => {})
}
offScreen(read())
export function setWho(id: string): void {
  const was = read()
  tabOf(id)
  if (was === id) return
  try { if (id) localStorage.setItem(WHO, id); else localStorage.removeItem(WHO) } catch { /* storage off: then nothing is kept either */ }
  void clear()
  offScreen(id)
  if (begins(id)) for (const f of turned) f(id, was)
}
/** How it stands with who is signed in: another text once somebody signed in or out. A question is asked at one, and may be answered at another. */
export const turn = (): string => { try { return `${localStorage.getItem(LEFT) ?? ''} ${read()}` } catch { return '' } }
/** An answer says that `id` reads. It was asked for at `then`: if somebody signed in or out since, it is not known by it who does now (SRV-102). False: ask again. */
export function says(id: string, then: string): boolean {
  if (id !== read() && turn() !== then) return false
  setWho(id)
  return true
}
/** Another person than this page was of signed in on it: what lies open and half written is not left to them, nor done in their name (SRV-102). The page begins anew, and says so (api.ts). */
export function turnOver(): void {
  try { sessionStorage.setItem(OUT, 'other') } catch { /* storage off: then it begins without a word */ }
  reload()
}
/** Somebody signs out, or has closed their account. The other tabs hear it, and begin anew as this one does (api.ts `clean`): nobody is signed in by then. This page does not take it as heard:
 *  what it still writes as it goes is dropped as the next one begins. */
export function left(): void {
  // First of all: from here on no tab keeps anything of them.
  try { localStorage.setItem(LEFT, `${Date.now()} ${who() || own}`) } catch { /* storage off: they find out by themselves */ }
  drop()
  undue()
  setWho('')
  clearing = true
  noRaces()
  // Half a word to a club goes as half a message does: put away with their settings it stayed for whoever reads this browser's store (SRV-98).
  try { for (const k of Object.keys(localStorage)) if (k.startsWith('pacer.told.') || k === 'pacer.left' /* where the installed app was: with a search in it */) localStorage.removeItem(k) } catch { /* storage off: there is none */ }
  try { swap('') } catch { /* storage off */ } finally { clearing = false }
}
addEventListener('storage', (e) => {
  if (e.key === LEFT) { undue(); drop(); return reload() }
  // Signed out in another tab: what this one shows is no longer anybody's to see.
  if (e.key === 'pacer.online.open' && own && e.newValue !== own) return reload()
  // A tab that slept hears of all that was since, one after the other: what counts is how it is now.
  if (e.key !== WHO || missed()) return
  const id = read()
  // Somebody else: what is open here is of who was before, and what waits to be written goes to them as it closes.
  if (own && id && id !== own) return reload()
  tabOf(id)
  if (begins(id)) for (const f of turned) f(id, e.oldValue ?? '')
})

export function clear(): Promise<unknown> { return shelf('answers', (s) => s.clear(), true).catch(() => {}) }
export const keeps = (path: string): boolean => KEPT.test(path)
let n = 0
export async function keep(path: string, body: string, v: unknown, by: string): Promise<void> {
  if (by !== who() || JSON.stringify(v).length > BIG) return
  await shelf('answers', (s) => s.put({ id: `${path} ${body}`, at: Date.now(), v, who: by } satisfies Answer), true).catch(() => {})
  // They left while it was written: after all was cleared, it may be.
  if (by !== who()) return void await shelf<Answer | undefined>('answers', (s) => { const q = s.get(`${path} ${body}`) as IDBRequest<Answer | undefined>; q.onsuccess = () => { if (q.result?.who === by) s.delete(q.result.id) } }, true).catch(() => {})
  if (++n % 40 === 0) await tidy().catch(() => {})
}
export async function last(path: string, body: string): Promise<{ v: unknown; at: number } | null> {
  const a = keeps(path) ? await shelf<Answer | undefined>('answers', (s) => s.get(`${path} ${body}`)).catch(() => undefined) : undefined
  return a && a.who === who() && Date.now() - a.at < OLD_MS ? { v: a.v, at: a.at } : null
}
async function tidy(): Promise<void> {
  const all = (await shelf<Answer[]>('answers', (s) => s.getAll())).sort((a, b) => b.at - a.at), go = all.filter((a, i) => (i >= MOST && !a.id.startsWith('more/circle/known')) || Date.now() - a.at > OLD_MS)
  if (go.length) await shelf('answers', (s) => { for (const a of go) s.delete(a.id) }, true)
}
export const raceKeys = (): string[] => { try { return Object.keys(localStorage).filter((k) => k.startsWith('pacer.race.')) } catch { return [] } }
/** Race days looked at, with everybody's name on them (raceKeep.ts): of a club one is in no more, or of all as somebody signs out. What was typed here and never sent stays, by itself. */
export function noRaces(club?: string): void {
  for (const k of raceKeys()) try {
    const r = JSON.parse(localStorage.getItem(k)!) as { club: string; race: unknown; due: unknown[] }
    if (club !== undefined && r.club !== club) continue
    if (r.due.length) localStorage.setItem(k, JSON.stringify({ ...r, race: null })); else localStorage.removeItem(k)
  } catch { if (club === undefined) localStorage.removeItem(k) /* not readable: of nobody */ }
}
/** The server says that there is no `x`: a lap, a driver, a comparison, a club. Taken back while this page was closed, nobody told it (live.ts), and a word of it stood here for a week (SRV-98). */
export const noMore = (x: string): void => { noRaces(x); void forget((p) => p.id === x || (p as { author?: { handle: string } }).author?.handle === x, x).catch(() => {}) }
/** What a reader may see no more is not kept for them either. */
async function forget(gone: Gone, x?: string): Promise<void> {
  const all = await shelf<Answer[]>('answers', (s) => s.getAll())
  await shelf('answers', (s) => {
    for (const a of all) {
      // Whatever was asked of it by its id goes: what was said of it, too. What was looked for may have spaces in it: by the first alone it is parted.
      const path = a.id.split(' ', 1)[0]!, of = /^{"0":"([^"\\]+)"/.exec(a.id.slice(path.length + 1))?.[1]
      let v = of && gone({ id: of }) ? undefined : spared(a.v, gone)
      // What is no lap and names it still.
      if (x && JSON.stringify(v)?.includes(`"${x}"`)) v = undefined
      if (v === undefined && a.v !== undefined) s.delete(a.id)
      // A part of the reader without its mark: it is sent whole again (reader.ts).
      else if (v !== a.v) s.put({ ...a, v: path === 'more/circle/known' ? { ...v as object, v: '' } : v })
    }
  }, true)
}
onGone((gone) => void forget(gone).catch(() => {}))
