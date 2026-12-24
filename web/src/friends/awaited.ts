// A friend's lap waits for the reader's own video (WEB-288): "Add my video" was pressed beside it, or a video was dropped on it. When the recording is
// read the two are put side by side; one of another track opens as any does, and says why. In the app's own chunk (app/boot.ts), so it is small.
import type { Session } from '../contracts'

let who: { post: string; name: string } | null = null
export const forget = (): void => { who = null }
/** Somewhere else than the video that is being read and that lap: the reader has gone on to something else. */
addEventListener('hashchange', () => { if (who && location.hash !== '#/analyse' && !location.hash.includes(encodeURIComponent(who.post))) forget() })
export const expect = (post: string, name: string): void => { who = { post, name } }
export function addVideoFor(post: string, name: string): void {
  expect(post, name)
  dispatchEvent(new Event('pacer:add'))
}
/** True: this recording went to the friend's lap. A function: it could not, and says why once the analysis is there. */
export async function claim(s: Session): Promise<boolean | (() => void)> {
  const f = who
  if (!f) return false
  const [{ fits, openSlots, slotOf }, { toast }] = await Promise.all([import('../compare/storeLaps'), import('../kit/toast')])
  const [theirs, { slots }] = await Promise.all([slotOf(f.post), openSlots()]), own = slots[0]
  if (who !== f || !theirs) return false
  forget()
  const no = own ? fits(theirs, own) : null, go = { label: `See ${f.name}'s lap`, run: () => { location.hash = `#/compare/${encodeURIComponent(f.post)}` } }
  if (own && no === null) { location.hash = `#/compare/${encodeURIComponent(f.post)}/${own.key}`; return true }
  const at = theirs.post.track.name, here = s.track.name
  return () => void toast(!own ? `No timed lap in this video to put beside ${f.name}'s` : /another track/.test(no!) ? `${f.name}'s lap is at ${at}, this video ${here && here !== at ? `at ${here}` : 'at another track or layout'}` : `${f.name}'s lap can't be compared with this video. ${no}`, { action: go, ms: 15_000 })
}
