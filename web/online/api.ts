// Stands in for src/social/api.ts in the online build: `SocialApi` asked of the server.
import type { SocialApi } from '../src/social/contracts'
import { tellGone } from '../src/social/gone'
import { listen } from './live'
import { onWho, setWho } from './seen'
import { ask } from './wire'

/** After these another person reads, or the same one sees less: what the pages keep is asked for again. */
const ANEW = /^(signIn|signOut|updateMe|mute|block|follow|setVisibility|remove|removeAll)$/
const send = () => import('./send')
export const api = new Proxy({} as SocialApi, {
  get: (_, name) => (typeof name === 'string' && name !== 'then' ? async (...args: unknown[]) => {
    if (name === 'setMedia') return (await send()).setMedia(...args as Parameters<SocialApi['setMedia']>)
    const v = await ask(`social/${name}`, args)
    if (name === 'signOut') setWho('')
    if (name === 'remove' || name === 'removeAll') void send().then((m) => m.gone(name === 'remove' ? args[0] as string : null))
    if (name === 'remove') tellGone((lap) => lap.id === args[0], true)
    else if (ANEW.test(name)) tellGone((_lap, from) => !!from, true)
    return v
  } : undefined),
})
listen()
// Once the page is there: what was not sent goes on, and laps this browser has from before are offered.
const later = (): void => void setTimeout(() => { void send().then((m) => m.resume()); void import('./bringing').then((m) => m.offer()) }, 3000)
later()
onWho((id) => { if (id) later() })
