// WEB-96: what the desktop's Laps table says about its slow-lap notes (studio/lap_table.py), over the
// notes the worker built (./slowLaps.ts): a noted lap's Lap / Time hover, the finder footer's count
// and hover, and the row "next ›" lands on. DOM-free; check.mjs holds every string and the walk to
// the desktop's real LapTable widget (dump_slowlaps.py).

import type { SlowLaps, SlowNote } from './slowLaps'

const BEHIND = '▼'
export const FINDER_NEXT = 'next ›', FINDER_NEXT_NAME = 'Next slow lap'
/** ⌘K's reason with no cue row to walk to. */
export const FINDER_NONE = 'Next slow lap: no lap here lost its time mostly at one or two corners, so there is no slow lap to walk to'
const plural = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`

/** LapTable._with_star(slow_note_tip(note), note_trust_lines(…)): the row text, the rule, the trust lines. */
export const noteTip = (s: SlowLaps, note: SlowNote): string =>
  [note[2], s.rule, ...(s.trust ? [s.trust] : [])].join('\n\n')

/** slow_finder_text over the cue rows; '' (no footer) with none. */
export const finderText = (s: SlowLaps): string => {
  const n = s.notes.filter((x) => x[1]).length
  return n ? `${plural(n, 'slow lap')} marked ${BEHIND}` : ''
}

/** slow_finder_tip with the trust lines under it (_refresh_slow_finder). */
export function finderTip(s: SlowLaps): string {
  const left = s.notes.filter((x) => !x[1]).length
  let tip = 'Slow laps whose time went mostly at one or two corners: their Lap cell names the corner ' +
    `(${BEHIND} C5) and hovering it says where the time went. ${FINDER_NEXT} scrolls to the next one, from the top ` +
    'again after the last; it does not select the lap, so the charts, the video and a comparison stay as they ' +
    'are. Click the row to pick it.'
  if (left) tip += ` Not counted: ${plural(left, 'other slow lap')}, whose time no one or two corners hold; ` +
    `${left === 1 ? 'it has' : 'they have'} no cue, and the note is on the Time cell.`
  return [tip, s.rule, ...(s.trust ? [s.trust] : [])].join('\n\n')
}

/** _next_slow_lap's target among the cue rows (ascending row indices, not empty): the first below the
 *  anchor, wrapping to the first — the anchor the row last landed on while `last` is still in view
 *  (null otherwise), else the row above `top`, the first row in view. */
export const nextCue = (rows: number[], last: number | null, top: number): number =>
  rows.find((r) => r > (last ?? top - 1)) ?? rows[0]!
