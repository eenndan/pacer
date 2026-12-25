// The page's way to the server (SRV-1): its own origin and no other; there is no address here to set. Only `node online/build.mjs` puts this into an app.
// Without a line it answers with what was read last (SRV-11, seen.ts); an act of somebody who is signed out opens the sign-in and is done after it.
import { SocialError, type SocialErrorCode } from '../src/social/contracts'
import { reached } from './offline'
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

// ---- signed out ------------------------------------------------------------------------------------------

/** What only looks, or is done by the page by itself: it never opens a sign-in. */
const QUIET = /^(more\/|social\/(signIn|signOut|setMedia|seen|unread|feed|search|activity|records?|recordBook|tracks?|trackPages|trackLaps|leaderboard|regulars|lapClocks|explore|user|versus|progress|userLaps|post|telemetry|comments|mentionable|saved|lessons?|weighed|exportPost|myLaps|rivals|goals|learnFrom|standing|clubs?|hiddenGroups|challenges?|challengesOf|hidden|reports|privacy|me)$|community\/(analyses\/(analysis|analyses|answersTo|analysisComments)|collections\/(collections|collectionOf)|duels\/(duels|duel|grounds|duelTalk)|messages\/(threads?|messages|readThread|unreadThreads|writing)|places\/(placeReactions|commentsAt)|puzzle\/(waiting|puzzle|puzzleDays)|reviews\/(reviews|reviewRequest|helped)|stories\/(stories|story|seenStory|highlights))$)/
let sheet: (() => Promise<boolean>) | null = null, opened: Promise<boolean> | null = null
/** The sign-in is given here: it opens over the page and answers whether somebody is signed in now. */
export const signInWith = (open: () => Promise<boolean>): void => void (sheet = open)
/** One sheet for however many asked. */
export const signIn = (): Promise<boolean> => (opened ??= (sheet?.() ?? Promise.resolve(false)).finally(() => (opened = null)))

const asked = new Set<(path: string) => void>()
/** `f` hears each question that was answered, by its path: what is kept here may be old then (reader.ts). */
export const onAsked = (f: (path: string) => void): void => void asked.add(f)
/** `path`: `social/feed`, `community/messages/send`, `more/account/state`. Arguments by their place: JSON has no `undefined`. */
export async function ask<T>(path: string, args: readonly unknown[] = []): Promise<T> {
  try { return await once<T>(path, args) } catch (e) {
    if (!(e instanceof SocialError) || e.code !== 'signed-out' || QUIET.test(path) || !(await signIn())) throw e
    return once<T>(path, args)
  }
}
async function once<T>(path: string, args: readonly unknown[]): Promise<T> {
  const body = JSON.stringify(Object.fromEntries((await Promise.all(args.map(packed))).flatMap((v, i) => (v === undefined ? [] : [[i, v]])))), by = who()
  const a = await fetch(`/api/${path}`, { method: 'POST', body, headers: { 'Content-Type': 'application/json' } }).then((r) => r.json() as Promise<Answer>, () => null).catch(() => null)
  if (!a) { const was = await last(path, body); if (was) { reached(false); return was.v as T } }
  const v = told(a) as T
  if (path === 'social/me' || path === 'more/account/state') setWho((path === 'social/me' ? v as { id: string } | null : (v as { me: { id: string } | null }).me)?.id ?? '')
  if (keeps(path)) void keep(path, body, v, path === 'social/me' || path === 'more/account/state' ? who() : by)
  for (const f of asked) f(path)
  return v
}
