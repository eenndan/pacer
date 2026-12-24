// Follow a driver, or not: on their page and beside their name on a lap of theirs (WEB-178).

import { useState } from 'preact/hooks'
import type { UserProfile } from './contracts'
import { follow } from './kept'
import { failed } from './ui'
import '../kit/kit.css'

/** `lap`: beside a name, as one of a lap's quiet actions. */
export function Follow(props: { profile: UserProfile; set: (p: UserProfile) => void; lap?: boolean }) {
  const { profile: { user, following }, lap } = props
  const [error, say] = useState<string | null>(null)
  const click = () => { say(null); follow(user.handle, !following).then(props.set, (e) => say(failed(e))) }
  return (
    <>
      <button type="button" class={lap ? 'soc-act soc-follows' : following ? 'k-btn small' : 'k-btn small primary'} aria-pressed={following} aria-label={lap ? `Follow ${user.name}` : undefined} onClick={click}>{following ? 'Following' : 'Follow'}</button>
      {error ? <span class="soc-err" role="alert">{error}</span> : null}
    </>
  )
}
