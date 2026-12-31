// What a driver sent is on its way until it is answered (SRV-94). One rule for everything the pages write, in the one place it all goes through (wire.ts):
// without an answer the same is asked again, under the key it had, so that it is there once; the line at the foot says that it is not sent yet; and until then it is written
// down here, so that a page closed on the way finishes it when it is opened again. After the last try the page has it back, with every word, and never both.
import { MOST_MS, tries, unsent } from './offline'
import { missed as isLeft, onWho, who } from './seen'

/** What a closed page left is not sent a day after. */
const OLD_MS = 864e5
/** Once is all: what is about signing in, what the pages say by themselves and would say again, what has a way of its own to be sent (send.ts, store.ts), and what the server would do twice. */
const ONCE = /^(social\/(seen|setMedia|signIn|signOut|importPost|removeAll)|community\/(messages\/(typing|readThread)|stories\/seenStory|days\/dayLink)|more\/(account|films|kept|laid|requests|notices|staff|races)\/.*)$/
export const again = (path: string): boolean => !ONCE.test(path)
/** What says how a thing is to be from now on is right now, and may be wrong tomorrow: an old "Public" over a newer "Only me". Closed on the way, the page shows it as it was. */
const NOW = /\/(set|update|edit|change|rename|close|putHighlight)[A-Za-z]*$/
const isNow = (path: string, body: string): boolean => NOW.test(path) || (path.endsWith('/putCollection') && /^\{"0":\{.*"id":/.test(body))
/** Where such a change is seen again: it may have got there all the same, and then there is nothing to tell. A comment that is changed (social/Rewrite.tsx) and a review have a draft of their own, which says it. */
const SEEN: Record<string, string> = { 'social/updateMe': 'social/me', 'social/setPrivacy': 'social/privacy', 'social/editPost': 'social/post', 'social/setVisibility': 'social/post', 'social/editClub': 'more/clubs/top', 'social/editChallenge': 'social/challenge', 'community/analyses/editAnalysis': 'community/analyses/analysis', 'community/collections/putCollection': 'community/collections/collectionOf' }
async function isThere(path: string, body: string, ask: (path: string, body: string) => Promise<unknown>): Promise<boolean> {
  const at = SEEN[path], { 0: a, 1: b } = JSON.parse(body) as Record<string, unknown>
  if (!at) return !said(path, body).length || path.endsWith('/changeReview') || said(path, body).every(isHere)
  const is = (typeof a === 'object' ? a : typeof b === 'object' ? b : { visibility: b }) as Record<string, unknown>, id = typeof a === 'string' ? a : is.id, now = await ask(at, JSON.stringify(id ? { 0: id } : {})) as Record<string, unknown> & { homeTrack?: { id: string }; track?: { id: string }; club?: { id: string } | null }
  const of = (k: string): unknown => (k === 'trackId' ? now.track?.id : k === 'clubId' ? now.club?.id : k === 'homeTrackId' ? now.homeTrackId ?? now.homeTrack?.id : now[k]), same = (v: unknown, w: unknown): boolean => [v, w].map((x) => String(x ?? '').trim().toLowerCase()).every((x, _, all) => x === all[0]), notes = (v: unknown) => (v as { atM: number; text: string }[]).map((n) => `${n.atM} ${n.text.trim()}`).join('\n')
  return Object.entries(is).every(([k, v]) => (k === 'id' || k === 'key' ? true : k === 'notes' ? notes(v) === notes(now.notes ?? []) : (typeof v === 'object' && v) || same(v, of(k))))
}
/** A field of this tab has them still, and shows them (social/draft.ts). */
const isHere = (words: string): boolean => { try { return Object.keys(sessionStorage).some((k) => k.startsWith('pacer.words.') && sessionStorage.getItem(k)!.includes(words)) } catch { return false } }
/** What somebody wrote, out of a question: to be had again where it does not get there (unsent.tsx). */
const WORDS = /^(title|text|words|caption|name|about|bio|kart|summary|ask)$/, SAID = /\/(comment|editComment|say)\w*$/
const wordsOf = (v: unknown, k = ''): string[] => (typeof v === 'string' ? (WORDS.test(k) && v.trim() ? [v.trim()] : []) : v && typeof v === 'object' ? Object.entries(v).flatMap(([n, x]) => (n === 'was' ? [] : wordsOf(x, n)))   /* as it stood before (social/meanwhile.ts) is not what was written */ : [])
function said(path: string, body: string): string[] { let b: Record<string, unknown>; try { b = JSON.parse(body) as typeof b } catch { return [] } return [...(SAID.test(path) && typeof b[1] === 'string' ? [b[1]] : []), ...wordsOf(b)] }
/** Asked for the second time it is not there: then the first was heard. */
export const isGone = (path: string): boolean => /\/(delete|remove|drop|unsay|closeClub)[A-Za-z]*$/.test(path)

/** `no`: it does not go any more, and why. */
interface Due { who: string; path: string; body: string; at: number; no?: string; words?: string }
export interface Unsent extends Due { id: string }
// Not under the names that swap.js turns over from one person to the next. In localStorage, for that is written before the page can go.
const KEY = 'pacer.online.due.', LOCK = 'pacer-due:'
const write = (id: string, d: Due | null): void => { try { if (d) localStorage.setItem(KEY + id, JSON.stringify(d)); else localStorage.removeItem(KEY + id) } catch { /* storage off or full: for as long as the page is open */ } }
/** One that cannot be read is taken away: it held up the app as it began, and all that was to be sent. */
function all(): [string, Due][] {
  try {
    return Object.keys(localStorage).filter((k) => k.startsWith(KEY)).flatMap((k): [string, Due][] => {
      const id = k.slice(KEY.length)
      try { const d = JSON.parse(localStorage.getItem(k)!) as Due; if ([d.who, d.path, d.body].every((x) => typeof x === 'string') && Number.isFinite(d.at)) return [[id, d]] } catch { /* below */ }
      write(id, null)
      return []
    }).sort((a, b) => a[1].at - b[1].at)
  } catch { return [] }
}
/** Its words alone are left: a lap that was shared is some hundred KB. */
const no = (id: string, d: Due, why: string): void => write(id, { ...d, body: '', no: why, words: said(d.path, d.body).join('\n') })
// Not sent a day after, and told of (SRV-101): it went without a word. One whose person never came back does not lie here for ever.
for (const [id, d] of all()) { const old = Math.abs(Date.now() - d.at); if (old > OLD_MS * 60) write(id, null); else if (old > OLD_MS && !d.no && !isNow(d.path, d.body)) { if (said(d.path, d.body).length) no(id, d, 'Pacer was closed as this was being sent, and not opened for a day. It may be there all the same: look before you send it again.'); else write(id, null) } }
export const unread = (): Unsent[] => { const me = who(); return all().flatMap(([id, d]) => (d.no && me && d.who === me ? [{ id, ...d }] : [])) }
export const read = (them: readonly Unsent[]): void => { for (const { id } of them) write(id, null) }

/** What is asked of one kind goes in the order it was pressed: a "follow" that is asked again late undid the "unfollow" after it. */
const lines = new Map<string, Promise<unknown>>()
function inLine<T>(path: string, f: () => Promise<T>): Promise<T> {
  const is = (lines.get(path) ?? Promise.resolve()).then(f, f), end = is.then(() => {}, () => {})
  lines.set(path, end)
  void end.then(() => { if (lines.get(path) === end) lines.delete(path) })
  return is
}
/** Written down for as long as `f` takes, and held: another tab does not take it for one that a closed page left. `bare`: it is all in `body`; of a file only its name would be left. */
export function kept<T>(path: string, body: string, bare: boolean, f: () => Promise<T>, by = who()): Promise<T> {
  if (!by || !bare || !again(path) || isLeft()) return f()
  const id = crypto.randomUUID(), go = async (): Promise<T> => { try { return await f() } finally { write(id, null) } }
  write(id, { who: by, path, body, at: Date.now() })
  // On its way at once, and the hold beside it: waited for first, it kept each thing that is sent back by 14 ms, by 90 on a slow phone.
  const is = go()
  void navigator.locks?.request(LOCK + id, () => is.then(() => {}, () => {})).catch(() => {})
  return is
}
/** `f` asks once; `missed`: nobody answered. */
export async function carry<T>(path: string, body: string, bare: boolean, f: (n: number) => Promise<T>, missed: (e: unknown) => boolean): Promise<T> {
  const by = who(), said = unsent()
  try {
    return await kept(path, body, bare, () => inLine(path, () => tries((n) => {
      if (by && (isLeft() || (who() && by !== who()))) throw new Left()
      return f(n)
    }, missed)))
  } finally { said() }
}
/** They signed out, or somebody else is signed in by now: it is not said in their name. */
export class Left extends Error {}

/** The messages that a closed page left and that are sent now, by the draft they had (mine.ts): the page was gone before it had written that they are no longer a draft, and they came back into their field (SRV-94). */
export const wentAs = new Map<string, { text: string; attach?: unknown }>()
function went(path: string, body: string): void {
  if (/\/(sendReview|reviewLap)$/.test(path)) { const of = (JSON.parse(body) as { 0: string })[0]; return void import('../src/reviews/drafts').then((m) => m.sentAs(path.endsWith('reviewLap') ? `lap:${of}` : of, said(path, body))).catch(() => {}) }
  if (path !== 'community/messages/send') return
  const { 0: thread, 1: m } = JSON.parse(body) as { 0: string; 1: { text: string; attach?: unknown } }
  wentAs.set(`typed.${thread}`, m)
  dispatchEvent(new Event('pacer:went'))
}

/** What closed pages left goes now, each once. `missed`: not now, it stays. `done`: each that was answered, or why it was refused. True: something stays. */
export async function finish(ask: (path: string, body: string) => Promise<unknown>, missed: (e: unknown) => boolean, done: (path: string, v: unknown, refused?: Error) => void): Promise<boolean> {
  const me = who(), stays = new Set<string>()
  await Promise.all(all().filter(([, d]) => me && d.who === me && !d.no).map(([id, d]) => {
    if (!navigator.locks && Date.now() - d.at < MOST_MS * 3) return
    // In its line at once, before anything that is pressed here.
    return inLine(d.path, async () => {
      const go = async (): Promise<void> => {
        // Another tab had it meanwhile; and none goes before the one of its kind that was pressed first.
        if (me !== who() || stays.has(d.path) || !localStorage.getItem(KEY + id)) return
        try {
          if (isNow(d.path, d.body)) return (await isThere(d.path, d.body, ask)) ? write(id, null) : no(id, d, `Pacer was closed as this was being saved, ${SEEN[d.path] ? 'and it is not there as you left it' : 'so it may not be there: have a look'}.`)
          done(d.path, await ask(d.path, d.body)); went(d.path, d.body) } catch (e) { if (missed(e)) return void stays.add(d.path); if (said(d.path, d.body).length) return no(id, d, (e as Error).message); done(d.path, null, e as Error) }
        write(id, null)
      }
      // Held: by another tab that is at it, or still by the page that was closed a moment ago. It is looked for once more either way.
      await (navigator.locks ? navigator.locks.request(LOCK + id, { ifAvailable: true }, (l) => (l ? go() : void (localStorage.getItem(KEY + id) && stays.add(d.path)))) : go())
    })
  }))
  return stays.size > 0
}
export const isDue = (): boolean => { const me = who(); return !!me && all().some(([, d]) => d.who === me && !d.no) }
onWho((id) => { if (id && isDue()) dispatchEvent(new Event('pacer:due')) })
