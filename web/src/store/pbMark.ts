// WEB-113.17: the lap card's "NEW PB · −0.10 s vs 30 Aug" (share_card.pb_mark), decided as the desktop
// decides it (LibraryController._decide_card over library.pb_moment): a beat of the best recorded
// BEFORE this session at its track, run the same way round. None once a later session is known there
// (back-catalogue is never a beat), none while another camera of the same heat was quicker, none for a
// gap the timing cannot resolve. check.mjs holds it to the desktop's own answers.
//
// What the web cannot say, it does not (WEB-113.18): with a row that has no GPS clock at the track, or
// none on this session, nothing says which came first, so there is no mark; nor for part of a recording
// known in full, nor one with a chapter that could not be read.
import type { Session } from '../contracts'
import { msText, printedMs } from '../analysis/ideal'
import { get } from './db'
import { rowOf, sameRecording, type PbRecord, type PbRow } from './pbs'

const SAME_HEAT_MS = 60_000, PB_PRECISION_MS = 70
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const otherWay = (a: PbRow, b: PbRow) => !!(a.way && b.way && a.way !== b.way)

/** library.heat_rows: the files of `me`'s heat, which is what starts within a minute of its EARLIEST
 *  file (_heats: anchored, never a chain). */
function twinsOf(me: PbRow, others: readonly PbRow[]): PbRow[] {
  const heats: PbRow[][] = []
  for (const r of [me, ...others].sort((a, b) => a.startMs - b.startMs)) {
    const g = heats.find((h) => r.startMs - h[0]!.startMs <= SAME_HEAT_MS && !otherWay(h[0]!, r))
    if (g) g.push(r); else heats.push([r])
  }
  return heats.find((h) => h.includes(me))!.filter((r) => r !== me)
}

/** The mark for `me` among the track's rows; '' for none. */
export function judge(rows: readonly PbRow[], me: PbRow): string {
  if (rows.some((r) => sameRecording(r, me) && r.laps > me.laps)) return '' // part of a recording
  const others = rows.filter((r) => !sameRecording(r, me) && !otherWay(r, me))
  if (!me.startMs || others.some((r) => !r.startMs)) return ''
  // the other cameras of this heat: none may be quicker, and none is a session to beat. Asked twice, as
  // the desktop asks: without them, a file just past the minute from the first may be this one's twin.
  const twins = twinsOf(me, others), rest = others.filter((r) => !twins.includes(r))
  const late = twinsOf(me, rest), prior = rest.filter((r) => !late.includes(r))
  if (twins.some((r) => r.timeS < me.timeS) || late.some((r) => me.timeS - r.timeS > -PB_PRECISION_MS / 1000)) return ''
  if (!prior.length || prior.some((r) => r.startMs > me.startMs)) return ''
  const best = prior.reduce((a, b) => (b.timeS < a.timeS || (b.timeS === a.timeS && b.startMs < a.startMs) ? b : a))
  const gap = printedMs(best.timeS) - printedMs(me.timeS)
  if (!(gap >= PB_PRECISION_MS)) return ''
  const d = new Date(best.startMs) // the LOCAL day, as the desktop's session_date
  return `NEW PB · −${msText(gap, 2)} s vs ${d.getDate()} ${MONTHS[d.getMonth()]}`
}

/** The mark for this session's card. Only for its best lap itself: not where that lap is a ⚠ one. */
export async function pbMark(s: Session): Promise<string> {
  const me = rowOf(s)
  if (!me || me.timeS !== s.summary.fastestS || s.raw.unreadChapters?.length) return ''
  return judge((await get<PbRecord>('pbs', s.track.name!).catch(() => undefined))?.rows ?? [], me)
}
