// The bell for one driver (SRV-99): following somebody brings their laps to Home and promises no word of the next one, and nothing did. Off until it is asked for, and then a line in Activity for a day on
// which they share, however many laps that is (server/src/domains/laps/told.ts). Under the buttons of their page once they are followed, in words: a bell alone does not say where, or how often.
import { useState } from 'preact/hooks'
import type { UserProfile } from '../src/social/contracts'
import { failed } from '../src/social/ui'
import { toast } from '../src/kit/toast'
import { Icon } from '../src/kit/Icon'
import { ask } from './wire'
import { Phone } from './phone'
import '../src/social/settings.css'
import './bell.css'

export function Bell(props: { p: UserProfile; set: (p: UserProfile) => void }) {
  const { p, set } = props, [busy, wait] = useState(false), name = p.user.name
  if (!p.following || p.muted || p.blocked) return null
  const press = async (on: boolean) => {
    wait(true)
    try { set(await ask<UserProfile>('more/ties/bell', [p.user.handle, on])); toast(on ? `Activity tells you when ${name} shares laps` : `No more word of ${name}'s laps. You still follow ${name}`) } catch (e) { toast(failed(e), { bad: true }); set({ ...p }) } finally { wait(false) }
  }
  return <>
    <div class="st-tick pf-bell"><Icon name={p.bell ? 'bell-ringing' : 'bell'} size={20} fill={!!p.bell} /><label>
      <input type="checkbox" role="switch" checked={!!p.bell} disabled={busy} onChange={(e) => void press(e.currentTarget.checked)} /><span>Tell me of new laps<small>In Activity, at most once a day</small></span>
    </label></div>
    {p.bell ? <Phone on="pf-bell" /> : null}
  </>
}
