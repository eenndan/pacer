// The page's way to the server (SRV-1): its own origin and no other; there is no address here to set. Only `node online/build.mjs` puts this into an app.
// Without a line it answers with what was read last (SRV-11, seen.ts).
import { ASKS_LINES, READS_WHOLE, answerIn } from '../../server/src/lines'
import { COMMUNITY, MORE, SOCIAL } from '../../server/src/methods'
import { SocialError, type LapPost, type SocialErrorCode } from '../src/social/contracts'
import { again, carry, finish, isDue, isGone, kept, Left, unread } from './due'
import { AS, ONLY } from './look'
import { fromHere, gaveUp, reached, readMs, tries, waiting, whenBack } from './offline'
import { keep, keeps, last, missed as isLeft, noMore, noRaces, raceKeys, says, turn, turnOver, who } from './seen'

/** Nobody answered: the same may be asked again later. */
export class NoAnswer extends SocialError { constructor() { super('unavailable', navigator.onLine ? "The server doesn't answer. Try again in a moment." : "You're offline. Try again when you're back.") } }
interface Answer { value?: unknown; error?: { code: SocialErrorCode; message: string; now?: object } }
function told(a: Answer | null): unknown {
  reached(!!a)
  if (!a) throw new NoAnswer()
  if (a.error) throw new SocialError(a.error.code, a.error.message, a.error.now)
  return a.value
}
/** Bytes go up first, by themselves, and are then named in the question. `XMLHttpRequest`: fetch does not say how far it is. */
export function putBytes(b: Blob, onPart?: (f: number) => void, signal?: AbortSignal): Promise<string> {
  if (AS) return Promise.reject(new SocialError('forbidden', ONLY))
  return new Promise<Answer | null>((ok, no) => {
    const x = new XMLHttpRequest(), stop = () => { x.abort(); no(signal!.reason) }
    if (signal?.aborted) return no(signal.reason)
    x.open('PUT', '/api/blob')
    x.setRequestHeader('Content-Type', 'application/octet-stream')
    // No word for so long, in either direction: the line is dead, though nothing said so.
    let quiet = 0
    const alive = () => { clearTimeout(quiet); quiet = window.setTimeout(() => x.abort(), 45_000) }
    const end = (a: Answer | null) => { clearTimeout(quiet); signal?.removeEventListener('abort', stop); ok(a) }
    x.upload.onprogress = (e) => { alive(); if (e.lengthComputable) onPart?.(e.loaded / e.total) }
    x.onload = () => { try { end(JSON.parse(x.responseText) as Answer) } catch { end(null) } }
    x.onerror = x.onabort = () => end(null)
    signal?.addEventListener('abort', stop, { once: true })
    alive()
    x.send(b)
  }).then((a) => (told(a) as { key: string }).key)
}
/** Asked beside the page, over and over: for these none is made anew. */
const BESIDE = /^(social\/unread|more\/(circle\/known|account\/state|requests\/|kept\/))/
const missed = (e: unknown): boolean => e instanceof NoAnswer
async function packed(v: unknown): Promise<unknown> {
  if (v instanceof Blob) return { $blob: await tries(() => putBytes(v), missed) }
  if (Array.isArray(v)) return Promise.all(v.map(packed))
  if (v && typeof v === 'object') return Object.fromEntries(await Promise.all(Object.entries(v).map(async ([k, x]) => [k, await packed(x)])))
  return v
}

const asked = new Set<(path: string) => void>()
/** `f` hears each question that was answered, by its path: what is kept here may be old then (reader.ts). */
export const onAsked = (f: (path: string) => void): void => void asked.add(f)
/** What a page does by itself, or what is about signing in: nobody is asked to sign in for it (a video waits: send.ts). */
const QUIET = /^(social\/(seen|signIn|signOut|updateMe|setMedia)|community\/(messages\/readThread|stories\/seenStory)|more\/(account|kept)\/.*|more\/races\/put)$/
const ALL: Record<string, Record<string, Record<string, string>>> = { social: { '': SOCIAL }, community: COMMUNITY, more: MORE }
function acts(path: string): boolean {
  const [kind = '', a = '', b] = path.split('/')
  return !QUIET.test(path) && navigator.userActivation?.hasBeenActive !== false && (b === undefined ? ALL[kind]?.['']?.[a] : ALL[kind]?.[a]?.[b]) === 'writes'
}
/** `path`: `social/feed`, `community/messages/send`, `more/account/state`. Arguments by their place: JSON has no `undefined`. Somebody signed out who
 *  does something signs in first (signin.tsx), and it is done then. */
export async function ask<T>(path: string, args: readonly unknown[] = []): Promise<T> {
  if (AS && !isRead(path)) throw new SocialError('forbidden', ONLY)
  const was = who()
  try { return await asOwn<T>(path, args) } catch (e) {
    // Signed out meanwhile: there is nobody whose page this is.
    if (AS && e instanceof SocialError && e.code === 'signed-out') location.replace(`${location.pathname}#/me`)
    if (!(e instanceof SocialError) || e.code !== 'signed-out' || !acts(path) || isLeft()) throw e
    // Not 'signed-out' again: the pages would leave for one's own page, and the person has just said no.
    // The one who types a code from a mail may lose this page to it.
    const there = await kept(path, args.some(files) ? '' : await bodyOf(args), !args.some(files), async () => (await import('./signin')).enters(!!was, path), was)
    // What one person meant to do is not done in the name of another who signed in instead.
    if (there === null) return new Promise(() => {})
    if (was && who() && who() !== was) { turnOver(); return new Promise(() => {}) }
    if (!there) throw new SocialError('forbidden', 'Sign in to do that.')
    const done = await once<T>(path, args)
    // The pages were read for this person before the act was finished.
    void import('./account').then((m) => m.reread())
    return done
  }
}
/** Changes that say what they began with and were not answered: the server may have them. By whose they are, and of what. */
const unsure = new Map<string, (readonly unknown[])[]>()
async function asOwn<T>(path: string, args: readonly unknown[]): Promise<T> {
  if (isRead(path) || !(path === 'social/editComment' ? args[2] !== undefined : args.some((a) => a && typeof a === 'object' && 'was' in a))) return once<T>(path, args)
  const key = `${who()} ${path} ${typeof args[0] === 'string' ? args[0] : (args[0] as { id?: string }).id ?? ''}`, before = unsure.get(key) ?? []
  const go = async (a: readonly unknown[]): Promise<T> => { const v = await once<T>(path, a); unsure.delete(key); return v }
  const lost = (e: unknown): never => { if (missed(e)) unsure.set(key, [...before, args].slice(-4)); throw e }
  return go(args).catch(async (e: unknown) => {
    const anew = before.length && e instanceof SocialError && e.code === 'changed' && e.now ? (await import('./ownWords')).known(path, args, e.now, before) : null
    return anew ? go(anew).catch(lost) : lost(e)
  })
}
/** What was asked and is not answered yet: a page's parts ask the same at the same moment, and it is one question. Not across a write, nor across a signing in or out. */
const going = new Map<string, Promise<string | null>>()
/** What the parts of one page ask a moment after each other, as their files come (SRV-99): a lap asked for its reader three times, for its comments, faces and telemetry twice. The answer is good for
 *  this long, or until the next write or word of the server. What failed is not kept. */
const AGAIN = /^(social\/(me|telemetry|track)|community\/places\/(gistAt|placeReactions))$/, AGAIN_MS = 3000
/** The server says that something is another way now (live.ts): what is on its way was asked before that, and a page that asks for the new gets a question of its own. Of two marks right after each other the second did not show. */
/** A person's own settings and marks go up by themselves, beside whatever is opened: of what is asked, only Activity goes by them (server/src/domains/activity.ts), and what asks for themselves. Taken for a write like others, all that was on
 *  its way was asked a second time, the lap one opens too (SRV-94). */
const KEEPS = 'more/kept/put', BY_KEPT = / (social\/(activity|unread)|more\/kept\/since)\b/
export const keptChanged = (): void => { for (const k of [...going.keys()]) if (BY_KEPT.test(k)) going.delete(k) }
/** What is on its way of a conversation was asked before the line stood. */
export const talkChanged = (): void => { for (const k of [...going.keys()]) if (/ community\/messages\//.test(k)) going.delete(k) }
const wrote = (path: string): void => (path === KEEPS ? keptChanged() : changed())
export const changed = (): void => { going.clear(); dispatchEvent(new Event('pacer:changed')) }   // and what was asked ahead for a page to come goes too (social/kept.ts, SRV-96)
addEventListener('pacer:again', changed)   // pulled down for what is new, or the line is back
/** Two of the same may be on their way then, and the older come last: it is not kept over the newer for when there is no line (SRV-102). By question, the turn of the one kept. */
const keptAt = new Map<string, number>()
let turns = 0
const newest = (key: string, nth: number): boolean => { if ((keptAt.get(key) ?? 0) > nth) return false; keptAt.set(key, nth); return true }
export const isRead = (path: string): boolean => { const [kind = '', a = '', b] = path.split('/'); return (b === undefined ? ALL[kind]?.['']?.[a] : ALL[kind]?.[a]?.[b]) === 'reads' }
async function send(path: string, body: string, then = turn()): Promise<Answer | null> {
  const read = isRead(path), key = `${then} ${path} ${body}`
  let is = read ? going.get(key) : undefined
  if (!is) {
    // A line that is dead without saying so has an end. What is asked again by itself has a nearer one, and more for what is large: 4 KB a second.
    const over = waiting(), stop = new AbortController(), end = setTimeout(() => stop.abort(), read ? 40_000 : again(path) ? 30_000 + body.length / 4 : 120_000)
    is = fetch(`/api/${path}`, { method: 'POST', body, headers: { 'Content-Type': 'application/json', [ASKS_LINES]: READS_WHOLE, 'X-Zone': String(-new Date().getTimezoneOffset()), ...(AS ? { 'X-As': AS } : {}) }, signal: stop.signal }).then((r) => { first(r); return r.text() }).catch(() => null).finally(() => { clearTimeout(end); over() })
    if (read) {
      const q = is, over = () => { if (going.get(key) === q) going.delete(key) }
      going.set(key, q)
      void q.then((t) => { if (AGAIN.test(path) && t?.startsWith('{"value"')) setTimeout(over, AGAIN_MS); else over() })
    } else { wrote(path); void is.then(() => wrote(path)) }
  }
  const text = await is
  // Each has its own: a page may change what it was given.
  try { return text === null ? null : answerIn(JSON.parse(text) as Answer) } catch { return null }
}
/** The first answer after Pacer was opened says whether the terms have another wording than this person accepted (server/src/domains/account/texts.ts): then they are asked, once. A later one
 *  does not: nobody is asked in the middle of something. An app on a phone is not opened for weeks, only come back to: after a while away that is an opening too. */
let opened = false, away = Infinity
document.addEventListener('visibilitychange', () => { if (document.hidden) away = Date.now(); else if (Date.now() - away >= 5 * 60_000) opened = false })
function first(r: Response): void {
  if (opened || !r.ok) return
  opened = true
  if (r.headers.get('x-texts') && !AS) void import('./signin').then((m) => m.newWording()).catch((e: unknown) => console.warn('[texts]', e))
}
const bodyOf = async (args: readonly unknown[]): Promise<string> => JSON.stringify(Object.fromEntries((await Promise.all(args.map(packed))).flatMap((v, i) => (v === undefined ? [] : [[i, v]]))))
const files = (v: unknown): boolean => v instanceof Blob || (!!v && typeof v === 'object' && Object.values(v).some(files))
async function once<T>(path: string, args: readonly unknown[], nth = 0): Promise<T> {
  const body = await bodyOf(args), by = who()
  if (!isRead(path) && again(path)) {
    try {
      const bare = !args.some(files)
      // A file that was taken with its question is not taken with another: it goes up anew.
      return await carry(path, body, bare, async (n) => written<T>(path, n && !bare ? await bodyOf(args) : body, n > 0), missed)
     } catch (e) {
      if (e instanceof Left) throw new SocialError('forbidden', 'Somebody else is signed in now: nothing was done.')
      throw e
    }
  }
  await left
  let then = '', at = 0, old = false
  const v = await tries(async () => {
    at = ++turns
    const a = await send(path, body, (then = turn()))
    if (!a) { const was = await last(path, body); if (was) { old = true; reached(false); fromHere(); return was.v } }
    return told(a)
  }, missed, isRead(path) ? readMs : 0).catch((e: unknown) => {
    if (missed(e)) { if (!BESIDE.test(path)) gaveUp() } else if ((path === 'more/clubs/top' || (keeps(path) && path !== 'social/telemetry')) && typeof args[0] === 'string' && e instanceof SocialError && e.code === 'not-found') noMore(args[0])
    throw e
  }) as T
  // Nor is somebody in it whose session ran out, and then what they typed is still to go: first it is asked who reads.
  if (path === 'more/clubs/top' && !(v as { member: boolean }).member && raceKeys().length) void once('social/me', []).then((me) => { if (me) noRaces(args[0] as string) }, () => {})
  // Three answers say who reads; signing out is api.ts `clean`.
  const tells = path === 'social/me' || path === 'more/account/state' || path === 'more/circle/known'
  if (tells && !says((path === 'social/me' ? v as { id: string } | null : (v as { me: { id: string } | null }).me)?.id ?? '', then)) {
    if (nth > 4) throw new NoAnswer()
    return once<T>(path, args, nth + 1)
  }
  // Of the reader only what is another now comes: reader.ts puts it with the rest, and keeps that.
  if (keeps(path) && path !== 'more/circle/known' && !old && newest(`${path} ${body}`, at)) void keep(path, body, v, tells ? who() : by)
  for (const f of asked) f(path)
  return v
}
/** `twice`: it was asked before, and may have been done then. */
async function written<T>(path: string, body: string, twice: boolean): Promise<T> {
  let v: unknown
  try { v = told(await send(path, body)) } catch (e) {
    if (!twice || !(e instanceof SocialError) || e.code !== 'not-found' || !isGone(path)) throw e
  }
  for (const f of asked) f(path)
  return v as T
}

// What a page left as it was closed (due.ts). The first things this one reads wait for it, a moment: they are to show it.
let left: Promise<unknown> | null = null, busy = false
export const STOPPED = "The video wasn't finished: the page was closed."
/** So often for one opening of the page: one that never gets an answer, though others do, is not asked for all day. */
let rounds = 0
async function finishes(): Promise<void> {
  if (busy) return
  busy = true
  let sent = false
  // Signed out, or the server has no time: it stays for the next opening.
  const later = (e: unknown): boolean => missed(e) || (e instanceof SocialError && /^(signed-out|unavailable)$/.test(e.code))
  const all = (async () => {
    // By the server's word, not by this browser's: somebody else may have signed in as the last page closed.
    const then = turn(), now = await send('social/me', '{}', then), is = (now?.value as { id: string } | null | undefined)?.id
    reached(!!now)
    if (now && !now.error && (is ?? '') !== who()) { says(is ?? '', then); return isDue() }   // not known by it: at the next round
    return !now || (is ? finish((path, body) => written(path, body, true), later, (path, v, refused) => {
      if (refused) return void import('../src/kit/toast').then((m) => m.toast(`What you sent before is not there: ${refused.message}`, { bad: true, ms: 10_000 }))
      sent = true
      // The page that would have made its film is closed, and "Preparing video" stood on the lap for a day. This way it says so, with the way to make it.
      const p = v as LapPost | undefined
      if (path === 'social/share' && p?.media?.state === 'preparing') void ask('social/setMedia', [p.id, { state: 'failed', line: STOPPED }]).catch(() => {})
    }) : false)
  })()
  left = Promise.race([all, new Promise((ok) => setTimeout(ok, 2500))]).finally(() => { left = null })
  const stays = await all
  busy = false
  if (sent) void import('../src/kit/toast').then((m) => m.toast('Sent now: it was still on its way when you left'))
  if (unread().length) void import('./unsent').then((m) => m.tellUnsent()).catch((e: unknown) => console.warn('[unsent]', e))
  if (stays && ++rounds < 7) setTimeout(() => whenBack(() => void finishes()), 1000 * 2 ** rounds)
}
if (isDue() || unread().length) void finishes()
addEventListener('pacer:due', () => void finishes())
