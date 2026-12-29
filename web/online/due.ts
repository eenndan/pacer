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
/** Asked for the second time it is not there: then the first was heard. */
export const isGone = (path: string): boolean => /\/(delete|remove|drop|unsay|closeClub)[A-Za-z]*$/.test(path)

interface Due { who: string; path: string; body: string; at: number }
// Not under the names that swap.js turns over from one person to the next. In localStorage, for that is written before the page can go.
const KEY = 'pacer.online.due.', LOCK = 'pacer-due:'
const write = (id: string, d: Due | null): void => { try { if (d) localStorage.setItem(KEY + id, JSON.stringify(d)); else localStorage.removeItem(KEY + id) } catch { /* storage off or full: for as long as the page is open */ } }
function all(): [string, Due][] {
  try {
    return Object.keys(localStorage).filter((k) => k.startsWith(KEY)).flatMap((k): [string, Due][] => { try { return [[k.slice(KEY.length), JSON.parse(localStorage.getItem(k)!) as Due]] } catch { return [] } }).sort((a, b) => a[1].at - b[1].at)
  } catch { return [] }
}
// One whose person never came back does not lie here either.
for (const [id, d] of all()) if (Math.abs(Date.now() - d.at) > OLD_MS) write(id, null)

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
  if (!by || !bare || !again(path) || NOW.test(path) || isLeft()) return f()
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
  if (path !== 'community/messages/send') return
  const { 0: thread, 1: m } = JSON.parse(body) as { 0: string; 1: { text: string; attach?: unknown } }
  wentAs.set(`typed.${thread}`, m)
  dispatchEvent(new Event('pacer:went'))
}

/** What closed pages left goes now, each once. `missed`: not now, it stays. `done`: each that was answered, or why it was refused. True: something stays. */
export async function finish(ask: (path: string, body: string) => Promise<unknown>, missed: (e: unknown) => boolean, done: (path: string, v: unknown, refused?: Error) => void): Promise<boolean> {
  const me = who(), stays = new Set<string>()
  await Promise.all(all().filter(([, d]) => me && d.who === me).map(([id, d]) => {
    if (!navigator.locks && Date.now() - d.at < MOST_MS * 3) return
    // In its line at once, before anything that is pressed here.
    return inLine(d.path, async () => {
      const go = async (): Promise<void> => {
        // Another tab had it meanwhile; and none goes before the one of its kind that was pressed first.
        if (me !== who() || stays.has(d.path) || !localStorage.getItem(KEY + id)) return
        try { done(d.path, await ask(d.path, d.body)); went(d.path, d.body) } catch (e) { if (missed(e)) return void stays.add(d.path); done(d.path, null, e as Error) }
        write(id, null)
      }
      // Held: by another tab that is at it, or still by the page that was closed a moment ago. It is looked for once more either way.
      await (navigator.locks ? navigator.locks.request(LOCK + id, { ifAvailable: true }, (l) => (l ? go() : void (localStorage.getItem(KEY + id) && stays.add(d.path)))) : go())
    })
  }))
  return stays.size > 0
}
export const isDue = (): boolean => { const me = who(); return !!me && all().some(([, d]) => d.who === me) }
onWho((id) => { if (id && isDue()) dispatchEvent(new Event('pacer:due')) })
