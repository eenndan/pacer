// A notice on this device while Pacer is closed (SRV-99.37, server/src/push.ts): what the bell would say, once an hour at most. Six of six read "Not on your phone" on the very switch that was to tell them of new laps. It is this
// device's own and off until it is pressed here; signing out ends it. What passes through the browser's maker is empty: src/sw.js asks the server what there is to say.
import { useEffect, useState } from 'preact/hooks'
import { Icon } from '../src/kit/Icon'
import { toast } from '../src/kit/toast'
import { installed } from '../src/social/installed'
import { failed } from '../src/social/ui'
import { keepApp } from '../src/store/ownApp'
import { onWho } from './seen'
import { ask } from './wire'
import '../src/social/settings.css'
import './bell.css'

const P = 'more/push/', can = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
/** An iPhone has notices only for an app on its Home Screen, and says nothing of it. */
const iphone = !can && 'standalone' in navigator && !installed()
type Is = { key: string | null; on: boolean }
const subscribed = async (): Promise<PushSubscription | null> => (can ? (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription() ?? null : null)
/** Asked once for each who signs in, however many switches stand on the page. */
let is: Promise<Is> | null = null
onWho(() => { is = null })
const bytes = (s: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (x) => x.charCodeAt(0))
/** Made for the key the host has now: with another one its maker refuses all that is sent. */
const fits = (s: PushSubscription, key: string): boolean => new Uint8Array(s.options.applicationServerKey ?? new ArrayBuffer(0)).join() === bytes(key).join()
const state = (): Promise<Is> => (is ??= (async () => { const s = await subscribed().catch(() => null), a = await ask<Is>(`${P}key`, s ? [s.endpoint] : []); return { key: a.key, on: a.on && !!s && !!a.key && fits(s, a.key) } })().catch((e) => { is = null; throw e }))
/** On a slow line the app's own files come first, and a worker that never gets them is never ready. */
const READY_MS = 20_000

async function on(key: string): Promise<string | null> {
  if ((await Notification.requestPermission()) !== 'granted') return 'This browser keeps notices from Pacer. Allow them in its settings for this page, then switch it on here.'
  await keepApp()
  const r = await Promise.race([navigator.serviceWorker.ready, new Promise<null>((ok) => setTimeout(() => ok(null), READY_MS))])
  if (!r) return 'Pacer is still being saved on this device, which notices need. Try again in a few minutes.'
  const had = await r.pushManager.getSubscription()
  // One made for another key is of no use: the host has a new one.
  const same = had && fits(had, key)
  if (had && !same) await had.unsubscribe()
  const s = same ? had : await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key) })
  await ask(`${P}on`, [s.endpoint])
  return null
}
async function off(): Promise<void> {
  const s = await subscribed()
  if (s) { await ask(`${P}off`, [s.endpoint]); await s.unsubscribe() }
}

/** `on`: the class of the row it stands with. */
export function Phone({ bare, on: row = 'qu' }: { bare?: boolean; on?: string }) {
  const [now, set] = useState<Is | null>(null), [busy, wait] = useState(false), [line, say] = useState('')
  useEffect(() => { let live = true; state().then((x) => live && set(x), () => {}); return () => void (live = false) }, [])
  if (!now) return null
  if (!now.key) return bare ? null : <p class="k-meta">Pacer sends no notices to your phone.</p>
  if (iphone) return <p class="k-meta">For notices on this phone, put Pacer on your Home Screen first (Share, then "Add to Home Screen"), open it there and switch them on.</p>
  if (!can) return bare ? null : <p class="k-meta">This browser can't show notices while Pacer is closed.</p>
  const press = async (to: boolean) => {
    wait(true); say('')
    try {
      const why = to ? await on(now.key!) : void await off()
      if (why) { say(why); set({ ...now }) } else { const next = { ...now, on: to }; is = Promise.resolve(next); set(next); toast(to ? 'This device tells you, also while Pacer is closed' : 'No more notices on this device') }
    } catch (e) { toast(e instanceof DOMException ? "This browser didn't take it. Try again" : failed(e), { bad: true }); set({ ...now }) } finally { wait(false) }
  }
  return <>
    <div class={`st-tick ${row}`}>{row === 'qu' ? null : <Icon name="speaker-high" size={20} />}<label>
      <input type="checkbox" role="switch" checked={now.on} disabled={busy} onChange={(e) => void press(e.currentTarget.checked)} /><span>Notices on this device<small>Also while Pacer is closed</small></span>
    </label></div>
    {line ? <p class="soc-err pf-why" role="alert">{line}</p> : null}
  </>
}
