// SRV-100: a recording that somebody else drove (store/sessions.ts `driver`): whether its lap may go out under one's own name is asked before it does, wherever that is.
import type { Session } from '../contracts'
import { driverOf } from '../app/notMe'
import { store } from '../app/store'
import { openSheet } from '../kit/Sheet'
import { getAll } from '../store/db'
import { homeOf, refsOf, type SessionRecord } from '../store/sessions'
import { tokenOf } from './mine'

/** null: it stays here. Else who drove it, or ''. `asked`: the one it was asked of already. Read off the store each time: it may have been said in another tab meanwhile. */
export async function asYours(s: Session, asked = ''): Promise<string | null> {
  const { session, files } = store.get(), token = tokenOf(s), all = await getAll<SessionRecord>('sessions').catch((): SessionRecord[] => [])
  // The open one (the sheet has a copy of it) by its files: a part of it, opened alone, is his as well. Marked "Not me" and not kept yet, too.
  const who = (session && tokenOf(session) === token && ((homeOf(all, s.key, refsOf(files))?.driver) || driverOf(files[0]))) || all.find((r) => r.driver && tokenOf(r) === token)?.driver || ''
  if (!who || who === asked) return who
  let yes = false
  await openSheet({ title: `This was driven by ${who}. Post it as yours?` }, (close) => <div class="mk-posted">
    <button type="button" class="k-btn wide" onClick={close}>Don’t post it</button>
    <button type="button" class="k-btn wide" onClick={() => { yes = true; close() }}>Post it as mine</button>
  </div>)
  return yes ? who : null
}
