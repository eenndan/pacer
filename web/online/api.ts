// Stands in for src/social/api.ts in the online build: `SocialApi` asked of the server.
import { SocialError, type LapFiles, type SharedLap, type SocialApi } from '../src/social/contracts'
import { onGone, tellGone } from '../src/social/gone'
import { listen } from './live'
import './mine'
import { OUT, clear, left, onWho } from './seen'
import { ask } from './wire'
import { bestAt, telemetry } from './gather'

/** After these another person reads, or the same one sees less: what the pages keep is asked for again. */
const ANEW = /^(signIn|signOut|updateMe|mute|block|follow|setVisibility|remove|removeAll)$/
const send = () => import('./send')
/** Whom to follow and what to beat, for Home, Activity and Messages alike: asked once in five minutes, and again after what changes whom this reader sees. */
let met: { at: number; is: Promise<object> } | null = null
function explored(): Promise<object> {
  if (met && Date.now() - met.at < 3e5) return met.is
  const is = ask<object>('more/boards/meet').then((m) => ({ near: [], studied: [], tracks: [], ...m }))
  met = { at: Date.now(), is }
  is.catch(() => { if (met?.is === is) met = null })
  return is
}
/** A file by its address, whole. */
async function bytes(url: string): Promise<Blob> {
  const b = await fetch(url).then((r) => (r.ok ? r.blob() : null), () => null)
  if (!b) throw new SocialError('unavailable', "The video didn't come. Try again in a moment.")
  return b
}
/** The lap as a file wants it: the server answers with where its clip and picture are, and the page needs them themselves. */
async function exportPost(...args: Parameters<SocialApi['exportPost']>): Promise<{ lap: SharedLap } & LapFiles> {
  const { lap, clip, poster } = await ask<{ lap: SharedLap; clip?: string; poster?: string }>('social/exportPost', args)
  return { lap, ...(clip ? { clip: await bytes(clip) } : {}), ...(poster ? { poster: await bytes(poster) } : {}) }
}
export const api = new Proxy({} as SocialApi, {
  get: (_, name) => (name === 'exportPost' ? exportPost : typeof name === 'string' && name !== 'then' ? async (...args: unknown[]) => {
    if (name === 'telemetry') return telemetry(args[0] as string)
    if (name === 'myLaps' && args[1] && JSON.stringify(args[1]) === '{"limit":1}') return bestAt(args[0] as string)
    // Of many tracks without the lines of their records: a card asks for its own (near.ts).
    // Its records and drivers alone: no page shows the rest, and that is what reads most (server/src/domains/feeds/explore.ts `meet`).
    if (name === 'explore') return explored()
    if (name === 'trackPages') return ask('more/boards/pages')
    if (name === 'setMedia') return (await send()).setMedia(...args as Parameters<SocialApi['setMedia']>)
    if (ANEW.test(name)) met = null
    const v = await ask(`social/${name}`, args)
    if (ANEW.test(name)) met = null
    if (name === 'remove' || name === 'removeAll') void send().then((m) => m.gone(name === 'remove' ? args[0] as string : null))
    if (name === 'remove') tellGone((lap) => lap.id === args[0], true)
    else if (ANEW.test(name)) tellGone((_lap, from) => !!from, true)
    if (name === 'signOut') return clean('#/me', async () => sessionStorage.setItem(OUT, '1'))
    return v
  } : undefined),
})
/** Nobody is signed in any more: the page begins anew, so that nothing it held of that person is left in it. It never answers. */
export function clean(hash: string, then?: () => Promise<void>): Promise<never> { left(); return begin(hash, then) }
/** The page begins anew, of nobody. */
export async function begin(hash: string, then?: () => Promise<void>): Promise<never> {
  // Begun and not waited for, it ended with the page. A store that does not answer keeps nobody here.
  await Promise.race([Promise.all([clear(), import('./home').then((m) => m.noDrafts())]).catch(() => {}), new Promise((ok) => setTimeout(ok, 1000))])
  await then?.().catch((e: unknown) => console.warn('[clean]', e))
  location.hash = hash
  location.reload()
  return new Promise(() => {})
}
// The page begins anew as somebody signs out, and says so then.
listen()
try { const is = sessionStorage.getItem(OUT); if (is) { sessionStorage.removeItem(OUT); if (is === 'before') void import('./signin').then((m) => m.signInBefore()); else void import('../src/kit/toast').then((m) => m.toast(is === '1' ? 'You are signed out' : 'Somebody else is signed in now: what was begun here is closed.')) } } catch { /* storage off */ }
// Once the page is there: what was not sent goes on, and laps this browser has from before are offered.
const later = (): void => void setTimeout(() => { void send().then((m) => m.resume()); void import('./bringing').then((m) => m.offer()); if (raceDue()) void import('./raceKeep') }, 3000)
/** Typed on a race day and not sent when the page was closed (raceKeep.ts, which is not brought along for the question). */
const raceDue = (): boolean => { try { return Object.keys(localStorage).some((k) => k.startsWith('pacer.race.') && !localStorage.getItem(k)!.includes('"due":[]')) } catch { return false } }
later()
onWho((id) => { met = null; if (id) later() })
// Somebody blocked the reader, or was shut out, or a lap went: heard before the pages that ask again.
onGone(() => { met = null })
