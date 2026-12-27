// What a copied link is good for (WEB-308). There is no server: whatever the reader made, and whatever came in a file, is in this browser and nowhere
// else, and its address says "isn't here any more" in every other. The sample's own is made anew in each. Its own chunk: asked for once the link is copied.
import type { Attach } from '../community/types'
import { byFile, invented, mayGo } from '../friends/names'
import { atHome } from '../friends/shareWords'
import { toast } from '../kit/toast'
import type { LapPost, User } from './contracts'

/** `alone`: it is in this browser only. */
export const linkWords = (alone: boolean, host = location.hostname): string => (alone ? 'Link copied. It opens in this browser only.' : /^(localhost|.*\.localhost|127\.[\d.]+|0\.0\.0\.0|\[::1\])$/i.test(host) ? 'Link copied. It opens on this computer only.' : atHome(host) ? 'Link copied. It opens in this network only.' : 'Link copied')
/** Who can open it, where that is a question: a link to one's lap was sent to a grandmother in doubt (SRV-101). */
const openTo = (laps: readonly LapPost[]): string => (laps.some((p) => p.visibility === 'private') ? '. Only you can open it' : laps.some((p) => p.visibility === 'followers') ? '. Only followers can open it' : '. Anybody can open it')
/** `what`: may go to a friend as a file instead. */
export function copied(alone: boolean, what?: Attach, who = ''): void {
  const says = linkWords(alone)
  toast(says === 'Link copied' ? `${says}${who}` : says, alone && what ? { ms: 8000, action: { label: 'Send a file', run: () => void import('./linkOf').then((m) => m.asFile(what)) } } : {})
}
export const copiedLaps = (laps: readonly LapPost[], what: Attach = laps[1] ? { kind: 'compare', a: laps[1].id, b: laps[0]!.id } : { kind: 'lap', postId: laps[0]!.id }, alone = laps.some((p) => !invented(p))): void => copied(alone, laps.some(mayGo) ? what : undefined, import.meta.env.VITE_ONLINE ? openTo(laps) : '')
export const copiedUser = (u: User): void => copied(byFile(u))
/** `done`: false = the browser refused; undefined = these laps have no link. */
export function copiedView(laps: readonly LapPost[], done?: boolean): void {
  if (done) copiedLaps(laps)
  else toast(done === undefined ? 'These laps are in this browser only, so they have no link. Send them as a file' : 'Could not copy: the browser refused', { bad: true })
}
