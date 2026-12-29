// The clock of a talk and that of its sound. Pure.
import { TALK_MAX_MS, type Talk } from './clock'

/** More than this is no late start, whatever it is. */
const LATE_MS = 5000
/** What was done, on the clock of its sound. A page hears that the recorder has begun after it has, on a busy phone some tenths of a second: the sound is then so much longer than what was noted, and a line
 *  came back that much before the words it was drawn to (SRV-94, by a tone in the recording). A shorter one says nothing of that: a microphone may have had gaps.
 *  `endMs`: when it was stopped by the page's clock, which may be past the minute that a talk is cut to. */
export function onSound(talk: Talk, soundMs: number, endMs: number): Talk {
  const by = Math.round(soundMs - endMs)
  if (!(by > 0 && by <= LATE_MS)) return talk
  const ms = Math.min(TALK_MAX_MS, talk.ms + by)
  return { ...talk, ms, events: talk.events.map((e) => ({ ...e, at: e.at + by })).filter((e) => e.at <= ms) }
}
