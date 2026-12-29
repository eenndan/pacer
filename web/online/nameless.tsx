// A new account that has no name yet, of somebody who may have been here before with another address (SRV-101): one of two who came back on a new phone tried the one of their addresses that was not it, and was given
// an empty account without a word. It says so where the name is asked for, and on the page that came of leaving that; the way back takes the empty account away again.
import { useState } from 'preact/hooks'
import type { User } from '../src/social/contracts'
import { lineOf } from '../src/social/ui'
import { toast } from '../src/kit/toast'
import { clean } from './api'
import { OUT } from './seen'
import { ask } from './wire'

/** As the server makes them up (server/src/domains/account/codes.ts `accountOf`). */
export const nameless = (u: Pick<User, 'handle' | 'name'>): boolean => u.name === 'New driver' && /^driver_[a-z0-9_]{8}$/.test(u.handle)
/** The server takes it away if nothing is in it, and else only signs out (server/src/domains/account.ts `unmake`). The page begins anew, with the way in (api.ts), and what waited for the signing in goes with it. */
async function elsewhere(): Promise<void> { await ask('more/account/unmake', []); await clean('#/', async () => sessionStorage.setItem(OUT, 'before')) }
export function Before(props: { email?: string | null; /** Something was written, and waits. */ waits?: boolean }) {
  const [busy, set] = useState(false)
  return (
    <div class="si-was">
      <p>{props.email ? <><b>{props.email}</b> has no name here yet. </> : 'This account has no name yet. '}Been here before? Then it was with another address.{props.waits ? ' What you just wrote is not kept then.' : ''}</p>
      <button type="button" class="k-btn small" disabled={busy} onClick={() => { set(true); void elsewhere().catch((e) => { set(false); toast(lineOf(e), { bad: true }) }) }}>Use another address</button>
    </div>
  )
}
