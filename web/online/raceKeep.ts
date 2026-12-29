// A race day on this device (SRV-98). What is typed in a paddock is written down here before anything else, and goes to the server when there is a line: the page shows what the server said last with every step laid over it that
// is not there yet, by the server's own rules (src/clubs/race.ts). Steps are done twice without harm, so an answer that is lost on its way back costs nothing. Under the names that swap.js turns over from one person to the next.
import { blank, goodOp, RACE, step, tidy, type Race, type RaceHead, type RaceHeads, type RaceOp } from '../src/clubs/race'
import { isoOf } from '../src/clubs/rules'
import { touch } from '../src/community/store'
import { SocialError } from '../src/social/contracts'
import { AS } from './look'
import { isOut, whenBack } from './offline'
import { mine, onWho, who } from './seen'
import { ask, NoAnswer } from './wire'

/** `race`: as the server said last. `due`: what it was not told, the first first. `wrong`: why it would not have them. */
interface Kept { club: string; race: Race | null; due: RaceOp[]; /** What is on its way: so many of them, under this key; asked again it is the same. */ on?: { n: number; key: string }; wrong?: string; /** When it was looked at last. */ at: number }
const KEY = 'pacer.race.', LIST = 'races', MOST = 8
/** Those that could not be written down (storage off or full): this page alone knows of them. */
const loose = new Map<string, Kept>()
/** Of these not even what is still to be sent. */
const lost = new Set<string>()
export const unwritten = (id: string): boolean => lost.has(id)
const read = (id: string): Kept | null => { const l = loose.get(id); if (l) return l; try { return JSON.parse(localStorage.getItem(KEY + id) ?? 'null') as Kept | null } catch { return null } }
const ids = (): string[] => { try { return [...new Set([...loose.keys(), ...Object.keys(localStorage).filter((k) => k.startsWith(KEY)).map((k) => k.slice(KEY.length))])] } catch { return [...loose.keys()] } }
function write(id: string, k: Kept | null): void {
  loose.delete(id); lost.delete(id)
  if (!k) { try { localStorage.removeItem(KEY + id) } catch { /* storage off: there is none */ } return }
  const set = (v: Kept): boolean => { try { localStorage.setItem(KEY + id, JSON.stringify(v)); return true } catch { return false } }
  if (set(k)) return
  // Full: what the server has too makes room for what it was not told. What was written before must not stand there as if it were still to be sent: it would be laid over what was put right since.
  for (const x of ids()) if (x !== id && !read(x)?.due.length) try { localStorage.removeItem(KEY + x) } catch { /* storage off */ }
  if (set(k) || set({ ...k, race: null })) { if (k.race) loose.set(id, k); return }
  if (!k.due.length) try { localStorage.removeItem(KEY + id) } catch { /* storage off */ }
  loose.set(id, k)
  lost.add(id)
}
/** The last few that were looked at stay, for a paddock without a line; one that owes something always. */
function thin(): void { for (const id of ids().filter((x) => !read(x)?.due.length).sort((a, b) => (read(b)?.at ?? 0) - (read(a)?.at ?? 0)).slice(MOST)) write(id, null) }

const heard = new Set<() => void>()
export const onKept = (f: () => void): (() => void) => { heard.add(f); return () => void heard.delete(f) }
const say = (): void => { for (const f of [...heard]) f() }
// Another tab typed something, or had an answer.
addEventListener('storage', (e) => { if (e.key?.startsWith(KEY)) say() })

/** The server knows of nobody here any more: what is due waits for them to sign in. Another question may have heard it first, and then none of these is asked at all (`who`): the page said that the internet was missing, and nobody would have signed in. */
let out = false
export interface Seen { race: Race; due: number; wrong?: string; out?: true }
/** What an older page wrote down here knew of no second pair of hands. */
const whole = (r: Race): Race => ({ ...r, karts: r.karts ?? [], hands: r.hands ?? [], ...(r.mine ? { may: true as const } : {}) })
export function seen(id: string): Seen | null {
  const k = read(id)
  if (!k || (!k.race && !k.due.length)) return null
  const me = mine(), at = k.race?.mine ? -1 : k.race?.hands?.findIndex((h) => h.id === me) ?? -1, hand = at < 0 ? undefined : at
  return { race: k.due.reduce((r, o, i) => step(r, o, Date.now() + i, hand), k.race ? whole(k.race) : blank(id, k.club)), due: k.due.length, ...((out || !who()) && k.due.length ? { out: true as const } : {}), ...(k.wrong ? { wrong: k.wrong } : {}) }
}
export const newRace = (): string => `rc-${crypto.randomUUID()}`

/** Asks the server for it; without an answer what is here stands. Gone there, it goes here too, unless something of it was never sent. */
export async function fetchRace(id: string): Promise<void> {
  try {
    const race = await ask<Race>('more/races/at', [id]), k = read(id)
    write(id, { club: race.club, due: [], ...k, race, at: Date.now() })
    thin()
  } catch (e) {
    const k = read(id)
    if (e instanceof SocialError && /^(not-found|forbidden)$/.test(e.code) && k && !k.due.length) write(id, null)
    if (!read(id)) { say(); throw e }
  }
  say()
}
/** What was done. It is there at once, and goes as soon as it can. */
export function put(club: string, id: string, asked: readonly RaceOp[]): void {
  const ops = asked.map(tidy)
  if (AS || !ops.length) return
  if (!ops.every(goodOp)) throw new SocialError('invalid', 'That could not be read.')
  const is = ops.reduce<Race>((r, o) => step(r, o, 0), seen(id)?.race ?? blank(id, club))
  if (is.drivers.length > RACE.drivers || is.times.length > RACE.times) throw new SocialError('invalid', `A race day holds ${RACE.drivers} drivers.`)
  const k = read(id) ?? { club, race: null, due: [], at: Date.now() }
  write(id, { ...k, due: [...k.due, ...ops], at: Date.now() })
  say()
  void sends()
}
/** Not to be sent at all: what the server would not have. */
export function forget(id: string): void { const k = read(id); if (k) write(id, k.race ? { club: k.club, race: k.race, due: [], at: k.at } : null); say() }

let busy = false, more = false, wait = 2000
/** All that is due, a race at a time. One tab does it; what is typed meanwhile goes in the next round. */
export async function sends(again = false): Promise<void> {
  if (again) for (const id of ids()) { const k = read(id); if (k?.wrong) { const { wrong: _, ...is } = k; write(id, is) } }
  if (busy) { more = true; return }
  busy = true
  let stays = false
  const go = async (): Promise<void> => {
    do {
      more = false
      for (const id of ids()) {
        for (;;) {
          const k = read(id), me = who()
          if (!k?.due.length || k.wrong || !me) break
          const on = k.on ?? { n: Math.min(400, k.due.length), key: crypto.randomUUID() }, some = k.due.slice(0, on.n)
          if (!k.on) write(id, { ...k, on })
          let race: Race | null = null, wrong = ''
          try { race = await ask<Race>('more/races/put', [k.club, id, some, on.key]); out = false } catch (e) {
            if (e instanceof SocialError && e.code === 'signed-out') out = true
            // No line, no time, too much at once, signed out: later, by itself.
            if (e instanceof NoAnswer || !(e instanceof SocialError) || !/^(invalid|forbidden|not-found|taken)$/.test(e.code)) { stays = true; break }
            wrong = e.message
          }
          // Somebody else is signed in by now: what lies open here is theirs.
          if (who() !== me) return
          const now = read(id)
          if (!now) break
          write(id, race ? { club: now.club, race, due: now.due.slice(some.length), at: now.at } : { ...now, on: undefined, wrong })
          say()
          if (race) touch(LIST)
        }
      }
    } while (more)
  }
  try { await (navigator.locks ? navigator.locks.request('pacer-race', go) : go()) } finally { busy = false }
  say()
  if (!stays) { wait = 2000; return }
  if (isOut()) whenBack(() => void sends()); else setTimeout(() => void sends(), wait = Math.min(wait * 2, 6e4))
}
addEventListener('online', () => void sends())
onWho(() => { say(); void sends() })

/** Those of a club: what the server has, and what only this device knows of yet. Without a line, what was looked at here. */
export async function racesOf(club: string, cursor?: string | null): Promise<RaceHeads> {
  const today = isoOf(Date.now())
  const own = ids().flatMap((id): RaceHead[] => { const k = read(id), s = k?.club === club ? seen(id) : null; return s ? [{ id, title: s.race.title, on: s.race.on, ...(s.race.final ? { final: s.race.final } : {}) }] : [] })
  let page: RaceHeads
  try { page = await ask<RaceHeads>('more/races/of', [club, cursor ?? null, today]) } catch (e) { if (!own.length || cursor || !(e instanceof NoAnswer)) throw e; page = { items: own.filter((r) => r.on <= today), ahead: own.filter((r) => r.on > today), next: null } }
  if (cursor) return page
  const fresh = own.filter((r) => !read(r.id)?.race && ![...page.items, ...(page.ahead ?? [])].some((x) => x.id === r.id)), by = (a: RaceHead, b: RaceHead): number => (a.on < b.on ? 1 : a.on > b.on ? -1 : 0)
  return { ...page, items: [...fresh.filter((r) => r.on <= today), ...page.items].sort(by), ahead: [...fresh.filter((r) => r.on > today), ...(page.ahead ?? [])].sort((a, b) => by(b, a)) }
}
export async function dropRace(id: string): Promise<void> {
  // Asked of the server in any case: the answer to its first steps may be all that was lost.
  await ask('more/races/drop', [id]).catch((e: unknown) => { if (!(e instanceof SocialError) || e.code !== 'not-found') throw e })
  write(id, null)
  say()
  touch(LIST)
}
/** Whether that is the reader. It is asked of the server at once: nobody types this in a paddock. */
export async function sayMe(id: string, driver: string, /** 'bare': it is them, and their name is to go. */ on: boolean | 'bare'): Promise<void> {
  const race = await ask<Race>('more/races/me', [id, driver, on]), k = read(id)
  write(id, { club: race.club, due: [], at: Date.now(), ...k, race })
  say()
}
/** Whom who runs the club lets type on that day. */
export async function letType(id: string, whom: string, on: boolean): Promise<void> {
  const race = await ask<Race>('more/races/hand', [id, whom, on]), k = read(id)
  write(id, { club: race.club, due: [], at: Date.now(), ...k, race })
  say()
}
export const isDue = (): boolean => ids().some((id) => read(id)?.due.length)
if (isDue()) void sends()
