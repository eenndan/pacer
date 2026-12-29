// Whom the film of both is from (SRV-104.44): a name for the second kart, asked where the app knows none, then the clip maker.
import { useState } from 'preact/hooks'
import { openSheet } from '../kit/Sheet'
import { toast } from '../kit/toast'
import { api } from '../social/api'
import { lineOf } from '../social/ui'
import type { Lined } from './plainClip'

const KEY = 'pacer.plain.name'
const last = (): string => { try { return localStorage.getItem(KEY) ?? '' } catch { return '' } }
export async function send(from: HTMLElement, q: Omit<Lined, 'name'>): Promise<void> {
  const make = (name: string): void => void Promise.all([import('./plainClip'), import('../cards/DuoClip')]).then(([p, m]) => m.duoLater(from, () => p.clipOf({ ...q, name }), 'A film of both')).catch((e) => toast(lineOf(e), { bad: true }))
  // "You" is nobody to who gets it.
  const me = (await api.me().catch(() => null))?.name
  if (me && me !== 'You') return make(me)
  await openSheet({ title: 'Your name in the film' }, (close) => <Name done={(name) => { try { localStorage.setItem(KEY, name) } catch { /* asked again */ } close(); make(name) }} />)
}
function Name(props: { done: (name: string) => void }) {
  const [name, set] = useState(last)   // the last one stands there, to be changed
  return <form class="plain-name" onSubmit={(e) => { e.preventDefault(); if (name.trim()) props.done(name.trim()) }}>
    <input type="text" autofocus autocomplete="given-name" maxLength={30} aria-label="Your name" placeholder="Your name" value={name} onInput={(e) => set(e.currentTarget.value)} />
    <p class="k-meta">It stands over your picture, for whoever gets the film. Nothing is sent before you send it yourself.</p>
    <button type="submit" class="k-btn primary big wide" disabled={!name.trim()}>Go on</button>
  </form>
}
