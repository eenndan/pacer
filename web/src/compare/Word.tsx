// What somebody who reviewed a lap of mine wrote of this corner, under what the two laps say (SRV-104.32): a coach said "turn in later", Compare's own tip for the same corner was "carry 5 km/h more", and nothing joined
// the two. Their words, their name, and where the tip comes from; which of the two is right nobody here knows. The latest that is not ticked off, at this track, whatever lap of mine it was of.
import { REVIEWS } from '../community/api/reviews'
import { useLive } from '../community/use'
import type { ReviewNote } from '../community/types'
import { Avatar } from '../kit/Avatar'
import type { LapPost, User } from '../social/contracts'
import { to } from '../social/routes'
import type { CornerCard } from './types'
import { readMine } from '../reviews/mine'
import type { Slot } from './store'
import './Word.css'

interface Said { by: User; note: ReviewNote; f: number; id: string; at: number; lap: string; /** Whose lap theirs was held against. */ vs: LapPost | null }
const LONG = 140
/** All that is to be tried of my own requests here, the latest first; `f`: where on its lap. Once for the track: asked for anew at each corner, all under it went up and down. */
export const wordsAt = async (trackId: string): Promise<Said[]> => (await readMine()).filter((q) => q.lap.track.id === trackId).flatMap((q) => q.reviews.flatMap((v) => v.notes.flatMap((note): Said[] =>
  note.kind === 'try' && !note.done && note.text.trim() ? [{ by: v.by, note, f: note.atM / q.lap.trace.lengthM, id: q.id, at: v.at, lap: q.lap.id, vs: q.vs ?? null }] : []))).sort((p, q) => q.at - p.at)
export default function Word(props: { trackId: string; c: CornerCard; own: Slot; vs: Slot; /** Something to try stands above it. */ tip: boolean }) {
  const { trackId, c, own, vs, tip } = props, said = useLive(() => wordsAt(trackId), [trackId], REVIEWS).data?.find((x) => x.f >= c.enter && x.f <= c.exit)
  if (!said) return null
  const { by, note, id, lap, vs: old } = said, text = note.text.trim(), same = lap === own.post.id && old?.id === vs.post.id
  // Against another driver than here: "Level here" over "brake later" is no contradiction then, and it is said.
  const from = same ? ' of these two laps' : !old ? '' : ` against ${old.id === own.post.id ? 'this lap of yours' : old.mine ? 'your other lap' : old.author.name}${old.author.id === vs.post.author.id ? '' : `, not ${vs.post.mine ? 'your other lap' : vs.post.author.name}`}`
  return <a class="ti-word" href={to.review(id, note.id)} aria-label={`${by.name} on C${c.n}, in a review: ${text}. Open the review`}><Avatar user={by} size={28} /><span><b>{by.name} on C{c.n}:</b> “{text.length > LONG ? `${text.slice(0, LONG).trimEnd()}…` : text}”<small>From their review{from}.{tip && !same ? ' The tip above is from these two laps alone.' : ''}</small></span></a>
}
