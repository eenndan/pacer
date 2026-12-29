// SRV-100: a recording that somebody else drove (store/sessions.ts `driver`): whether its lap may go out under one's own name is asked before it does, wherever that is.
import type { Session } from '../contracts'
import { openSheet } from '../kit/Sheet'
import { getAll } from '../store/db'
import type { SessionRecord } from '../store/sessions'
import { tokenOf } from './mine'

/** False: it stays here. Asked of the store at the press: it may have been said in another tab. */
export async function asYours(s: Session): Promise<boolean> {
  const token = tokenOf(s), who = (await getAll<SessionRecord>('sessions').catch((): SessionRecord[] => [])).find((r) => r.driver && tokenOf(r) === token)?.driver
  if (!who) return true
  let yes = false
  await openSheet({ title: `This was driven by ${who}. Post it as yours?` }, (close) => <>
    <button type="button" class="k-btn wide" onClick={close}>Don’t post it</button>
    <button type="button" class="k-btn wide" onClick={() => { yes = true; close() }}>Post it as mine</button>
  </>)
  return yes
}
