// Which of a film's two files is played (SRV-44; figures: docs/DEPLOY.md, section 5): on a phone, in lists, in Watch and in stories, and wherever the line would not
// carry the large one, the small one. A lap's own page has the large one on every screen, as long as the line does.
import type { ClipVideo } from '../src/social/contracts'

interface Line { saveData?: boolean; effectiveType?: string; downlink?: number }
/** A phone, however it is held. */
const phone = (): boolean => Math.min(screen.width, screen.height) < 600
/** What the browser says of the line, where it says anything (Safari and Firefox do not). */
const slow = (v: ClipVideo): boolean => {
  const c = (navigator as { connection?: Line }).connection
  return !!c && (!!c.saveData || /2g|3g/.test(c.effectiveType ?? '') || (c.downlink !== undefined && c.downlink < (1.5 * 8 * v.bytes) / v.durationS / 1e6))
}
/** Chosen once a film: a line that changes, or a phone that is turned, does not begin it anew. */
const chosen = new Map<string, boolean>()
/** `close`: it is there to be looked at closely. */
export function fit(v: ClipVideo | null | undefined, close = false): string | undefined {
  if (!v?.small) return v?.url
  const key = `${close} ${v.url}`
  if (!chosen.has(key)) chosen.set(key, slow(v) || (!close && phone()))
  return chosen.get(key) ? v.small.url : v.url
}
