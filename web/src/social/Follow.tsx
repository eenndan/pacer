// Follow a driver, or not: on their page and beside their name on a lap of theirs (WEB-178).

import { useState } from 'preact/hooks'
import type { UserProfile } from './contracts'
import { follow } from './kept'
import { failed } from './ui'
import { byFile } from '../friends/names'
import { Icon } from '../kit/Icon'
import { openSheet, SheetRow } from '../kit/Sheet'
import { to } from './routes'
import '../kit/kit.css'

/** `lap`: beside a name, as one of a lap's quiet actions. */
export function Follow(props: { profile: UserProfile; set: (p: UserProfile) => void; lap?: boolean }) {
  const { profile: { user, following }, lap } = props
  const [error, say] = useState<string | null>(null)
  const go = (on: boolean) => { say(null); follow(user.handle, on, props.set).then(props.set, (e) => say(failed(e))) }
  // Three of four strangers pressed "Following" for what it gives them, as they know it from elsewhere, and followed no more without a word (SRV-101).
  const click = () => {
    if (!following) return go(true)
    void openSheet({ title: `You follow ${user.name}` }, (close) => (
      <>
        <SheetRow icon={<Icon name="users" />} title="New laps" line="On Home, under Following" href={to.home('following', '')} onClick={close} />
        <SheetRow icon={<Icon name="x" />} title="Unfollow" onClick={() => { close(); go(false) }} />
      </>
    ))
  }
  if (byFile(user)) return null   // known from a file alone: nobody who posts here
  return (
    <>
      <button type="button" class={lap ? 'soc-act soc-follows' : following ? 'k-btn small' : 'k-btn small primary'} aria-pressed={following} aria-haspopup={following ? 'dialog' : undefined} aria-label={lap ? `Follow ${user.name}` : undefined} onClick={click}>{following ? 'Following' : 'Follow'}</button>
      {error ? <span class="soc-err" role="alert">{error}</span> : null}
    </>
  )
}
