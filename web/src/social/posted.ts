// SRV-100: the film of a lap of an open recording whose own film is out of reach: that of the lap as it was posted. "No video on this lap" stood there of a lap that was up with its film.
import type { Session } from '../contracts'
import { api } from './api'
import type { LapPost } from './contracts'
import { lapOf, postsOf } from './mine'

/** The newest post of lap `n` that has a video; null: none has. */
export async function postedOf(s: Session, n: number): Promise<LapPost | null> {
  for (const id of (await postsOf(s, n).catch(() => [])).reverse()) {
    const p = await api.post(id).catch(() => null)
    // By its time too: a line that was moved since cuts other laps under the same numbers.
    if (p?.media?.state === 'ready' && p.media.video && (await lapOf(s, p))?.n === n) return p
  }
  return null
}
