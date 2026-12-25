// Stands in for src/social/linkWords.ts: a link opens for whoever may see what it leads to.
import type { Attach } from '../src/community/types'
import { byFile } from '../src/friends/names'
import { linkWords } from '../src/social/linkWords'
import { toast } from '../src/kit/toast'
import type { LapPost, User, Visibility } from '../src/social/contracts'

export { linkWords }
const WHO: Record<Visibility, string> = { public: '', followers: '. Only your followers can open it', private: '. Only you can open it' }
export const sayWho = (v: Visibility): void => void toast(`${linkWords(false)}${WHO[v]}`)
export const copied = (alone: boolean, _what?: Attach): void => sayWho(alone ? 'private' : 'public')
export const copiedLaps = (laps: readonly LapPost[]): void => sayWho(laps.some((p) => p.visibility === 'private' || p.source) ? 'private' : laps.some((p) => p.visibility === 'followers') ? 'followers' : 'public')
export const copiedUser = (u: User): void => copied(byFile(u))
export function copiedView(laps: readonly LapPost[], done?: boolean): void {
  if (done) copiedLaps(laps)
  else toast(done === undefined ? "These laps aren't shared, so they have no link. Share them first" : 'Could not copy: the browser refused', { bad: true })
}
