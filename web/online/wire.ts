// The page's way to the server (SRV-1): its own origin and no other; there is no address here to set. Only `node online/build.mjs` puts this into an app.
// Without a line it answers with what was read last (SRV-11, seen.ts).
import { ASKS_LINES, READS_WHOLE, answerIn } from '../../server/src/lines'
import { COMMUNITY, MORE, SOCIAL } from '../../server/src/methods'
import { SocialError, type SocialErrorCode } from '../src/social/contracts'
import { fromHere, reached, waiting } from './offline'
import { keep, keeps, last, setWho, who } from './seen'

/** Nobody answered: the same may be asked again later. */
export class NoAnswer extends SocialError { constructor() { super('unavailable', navigator.onLine ? "The server doesn't answer. Try again in a moment." : "You're offline. Try again when you're back.") } }
interface Answer { value?: unknown; error?: { code: SocialErrorCode; message: string } }
function told(a: Answer | null): unknown {
  reached(!!a)
  if (!a) throw new NoAnswer()
  if (a.error) throw new SocialError(a.error.code, a.error.message)
  return a.value
}
/** Bytes go up first, by themselves, and are then named in the question. `XMLHttpRequest`: fetch does not say how far it is. */
export function putBytes(b: Blob, onPart?: (f: number) => void, signal?: AbortSignal): Promise<string> {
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
async function packed(v: unknown): Promise<unknown> {
  if (v instanceof Blob) return { $blob: await putBytes(v) }
  if (Array.isArray(v)) return Promise.all(v.map(packed))
  if (v && typeof v === 'object') return Object.fromEntries(await Promise.all(Object.entries(v).map(async ([k, x]) => [k, await packed(x)])))
  return v
}

const asked = new Set<(path: string) => void>()
/** `f` hears each question that was answered, by its path: what is kept here may be old then (reader.ts). */
export const onAsked = (f: (path: string) => void): void => void asked.add(f)
/** What a page does by itself, or what is about signing in: nobody is asked to sign in for it (a video waits: send.ts). */
const QUIET = /^(social\/(seen|signIn|signOut|updateMe|setMedia)|community\/(messages\/readThread|stories\/seenStory)|more\/(account|kept)\/.*)$/
const ALL: Record<string, Record<string, Record<string, string>>> = { social: { '': SOCIAL }, community: COMMUNITY, more: MORE }
function acts(path: string): boolean {
  const [kind = '', a = '', b] = path.split('/')
  return !QUIET.test(path) && navigator.userActivation?.hasBeenActive !== false && (b === undefined ? ALL[kind]?.['']?.[a] : ALL[kind]?.[a]?.[b]) === 'writes'
}
/** `path`: `social/feed`, `community/messages/send`, `more/account/state`. Arguments by their place: JSON has no `undefined`. Somebody signed out who
 *  does something signs in first (signin.tsx), and it is done then. */
export async function ask<T>(path: string, args: readonly unknown[] = []): Promise<T> {
  const was = who()
  try { return await once<T>(path, args) } catch (e) {
    if (!(e instanceof SocialError) || e.code !== 'signed-out' || !acts(path)) throw e
    // Not 'signed-out' again: the pages would leave for one's own page, and the person has just said no.
    if (!(await (await import('./signin')).signInFirst(!!was))) throw new SocialError('forbidden', 'Sign in to do that.')
    // What one person meant to do is not done in the name of another who signed in instead.
    if (was && who() !== was) throw new SocialError('forbidden', 'Somebody else is signed in now: nothing was done.')
    const done = await once<T>(path, args)
    // The pages were read for this person before the act was finished.
    void import('./account').then((m) => m.reread())
    return done
  }
}
/** What was asked and is not answered yet: a page's parts ask the same at the same moment, and it is one question. Not across a write. */
const going = new Map<string, Promise<string | null>>()
const isRead = (path: string): boolean => { const [kind = '', a = '', b] = path.split('/'); return (b === undefined ? ALL[kind]?.['']?.[a] : ALL[kind]?.[a]?.[b]) === 'reads' }
async function send(path: string, body: string): Promise<Answer | null> {
  const read = isRead(path), key = `${path} ${body}`
  let is = read ? going.get(key) : undefined
  if (!is) {
    // A line that is dead without saying so has an end; what is written may be large, and the pages send it again under the same key.
    const over = waiting(), stop = new AbortController(), end = setTimeout(() => stop.abort(), read ? 40_000 : 120_000)
    is = fetch(`/api/${path}`, { method: 'POST', body, headers: { 'Content-Type': 'application/json', [ASKS_LINES]: READS_WHOLE }, signal: stop.signal }).then((r) => r.text()).catch(() => null).finally(() => { clearTimeout(end); over() })
    if (read) { going.set(key, is); void is.then(() => { if (going.get(key) === is) going.delete(key) }) } else { going.clear(); void is.then(() => going.clear()) }
  }
  const text = await is
  // Each has its own: a page may change what it was given.
  try { return text === null ? null : answerIn(JSON.parse(text) as Answer) } catch { return null }
}
async function once<T>(path: string, args: readonly unknown[]): Promise<T> {
  const body = JSON.stringify(Object.fromEntries((await Promise.all(args.map(packed))).flatMap((v, i) => (v === undefined ? [] : [[i, v]])))), by = who()
  const a = await send(path, body)
  if (!a) { const was = await last(path, body); if (was) { reached(false); fromHere(); return was.v as T } }
  const v = told(a) as T
  // Three answers say who reads; signing out is api.ts `clean`.
  const says = path === 'social/me' || path === 'more/account/state' || path === 'more/circle/known'
  if (says) setWho((path === 'social/me' ? v as { id: string } | null : (v as { me: { id: string } | null }).me)?.id ?? '')
  // Of the reader only what is another now comes: reader.ts puts it with the rest, and keeps that.
  if (keeps(path) && path !== 'more/circle/known') void keep(path, body, v, says ? who() : by)
  for (const f of asked) f(path)
  return v
}
