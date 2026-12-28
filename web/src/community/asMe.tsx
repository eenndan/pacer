// An act that needs a profile (WEB-220): signed in, it is done at once; signed out, a name is asked for first and then the act is finished.
import { useState } from 'preact/hooks'
import { Avatar } from '../kit/Avatar'
import { soon } from '../kit/soon'
import { toast } from '../kit/toast'
import { api } from '../social/api'
import { DRIVER_NAME_MAX } from '../social/contracts'
import { lineOf } from '../social/ui'
import { touch } from './store'
import './asMe.css'

/** Most who press have a name: the sheet comes once the page has settled, and no press waits for it. */
const sheet = soon(() => import('../kit/Sheet'))
/** Pressed again while it is on its way: one asks. */
let asking = false
const seed = Math.floor(Math.random() * 0xffffffff)
const handleOf = (name: string): string => { const h = name.normalize('NFD').replace(/[^\p{L}\p{N}]+/gu, '_').replace(/[^A-Za-z0-9_]/g, '').toLowerCase().replace(/^_+|_+$/g, '').slice(0, 16); return h.length > 1 ? h : 'driver' }
function Join(props: { done: () => void }) {
  const [name, write] = useState(''), [error, say] = useState<string | null>(null), [busy, set] = useState(false)
  const go = async (e: Event) => {
    e.preventDefault()
    if (!name.trim() || busy) return
    set(true)
    for (let n = 1; ; n++) {
      try { await api.signIn({ name: name.trim(), handle: n === 1 ? handleOf(name) : `${handleOf(name)}_${n}`, avatarSeed: seed }); return props.done() } catch (err) {
        if ((err as { code?: string }).code === 'taken' && n < 20) continue
        say(lineOf(err))
        return set(false)
      }
    }
  }
  return (
    <form class="am" onSubmit={go}>
      <Avatar user={{ name: name.trim() || '?', avatarSeed: seed }} size={88} />
      <input type="text" autofocus autocomplete="nickname" maxLength={DRIVER_NAME_MAX} placeholder="Your name" aria-label="Your name" value={name} onInput={(e) => { write(e.currentTarget.value); say(null) }} />
      {error ? <p class="am-err" role="alert">{error}</p> : <p class="k-meta">Kept in this browser. No password, no account.</p>}
      <button type="submit" class="k-btn primary big wide" disabled={!name.trim() || busy}>Continue</button>
    </form>
  )
}
/** Does `act` as the reader. Closed without a name, nothing happens. */
export async function asMe(from: HTMLElement | null, act: () => unknown): Promise<void> {
  await joined(from, false, act)
}
/** The same for what leaves with a name on it (WEB-229): who is still called "You" is asked too. */
export const asNamed = (from: HTMLElement | null, act: () => unknown): Promise<void> => joined(from, true, act)
async function joined(from: HTMLElement | null, named: boolean, act: () => unknown): Promise<void> {
  const me = await api.me()
  if (!me || (named && me.handle === 'you')) {
    if (asking) return
    let there = false
    asking = true
    const m = await sheet().catch(() => null)
    asking = false
    if (!m) return void toast("That didn't load. Try again.", { bad: true })
    await m.openSheet({ title: 'Your name and picture' }, (close) => <Join done={() => { there = true; touch('~scenes'); close() }} />)
    if (!there) { from?.focus({ preventScroll: true }); return }
  }
  await act()
}
