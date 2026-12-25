// Stands in for src/social/api.ts in the online build: `SocialApi` asked of the server.
import type { SocialApi } from '../src/social/contracts'
import { tellGone } from '../src/social/gone'
import { again, listen } from './live'
import { ask } from './wire'

/** After these another person reads, or the same one sees less: what the pages keep is asked for again. */
const ANEW = /^(signIn|signOut|updateMe|mute|block|follow|setVisibility|remove|removeAll)$/
export const api = new Proxy({} as SocialApi, {
  get: (_, name) => (typeof name === 'string' && name !== 'then' ? async (...args: unknown[]) => {
    const v = await ask(`social/${name}`, args)
    if (name === 'remove') tellGone((lap) => lap.id === args[0], true)
    else if (ANEW.test(name)) tellGone((_lap, from) => !!from, true)
    if (name === 'signOut') again()   // the line was that person's
    return v
  } : undefined),
})
listen()
