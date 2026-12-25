// Stands in for src/compare/laid.ts in the online build (SRV-62): how the author of a post had its two laps on one another by their films, asked of the server. A post of the
// reader's own that has none yet gets what this browser knows, now or once it has read the films (lend.ts).
import type { Laid } from '../src/compare/lay'
import { ask } from './wire'

/** `wants`: the post is the reader's own, or their duel, and nothing is there for it. */
type Said = Laid | { wants: [on: string, lap: string] } | null
export const laid = async (of: string): Promise<Laid | null> => {
  const l = await ask<Said>('more/laid/of', [of])
  if (!l || !('wants' in l)) return l
  // A duel is nobody's post: whoever of the two opens it reads the films for it. Else that is done as something is posted, and not for each old message that is seen again.
  lend(...l.wants, of.startsWith('du-'))
  return null
}
/** After a post of these two laps, `lap` against `on`. It is waited for by nobody. */
export const lend = (on: string, lap: string, work = true): void => void import('./lend').then((m) => m.lend(on, lap, work)).catch((e) => console.warn('[laid]', e))
