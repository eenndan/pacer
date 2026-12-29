// Who cannot open what is about to be sent (SRV-101): one's own lap that only followers see, or nobody, and one that came in a file and is here alone. The server shows them "No longer available",
// and whoever had sent it heard "Sent". Online: by itself a browser has nobody else to show anything to.
import { useEffect, useState } from 'preact/hooks'
import { withCircle } from '../community/reader'
import type { Attached, User } from '../community/types'
import { byFile } from '../friends/names'

/** So many followers at most are told of (server/src/domains/circle.ts): of more nobody can be said not to be one. */
const TOLD = 2000
/** What to say of them, or null: they can, or it is not known. A collection is opened without the laps that are not for them, so only a lap and a comparison are asked about. */
export function useCannot(of: Attached | null): (people: readonly User[]) => string | null {
  const laps = import.meta.env.VITE_ONLINE && of && !of.gone && (of.ref.kind === 'lap' || of.ref.kind === 'compare') ? [...of.laps, ...(of.more ?? [])] : []
  const file = laps.some((p) => p.source), mine = laps.filter((p) => p.mine && !p.source).map((p) => p.visibility), narrow = mine.includes('followers')
  const [followers, own] = useState<ReadonlySet<string> | null>(null)
  useEffect(() => { if (import.meta.env.VITE_ONLINE && narrow) void withCircle().then((r) => own(new Set(r.people.filter((u) => r.follows(u.id, r.id)).map((u) => u.id))), () => {}) }, [narrow])
  return (all) => {
    const people = all.filter((u) => !byFile(u))   // they get a file
    if (!people.length || !laps.length) return null
    if (mine.includes('private')) return "Can't open it: only you see your lap"
    if (file) return "Can't open it: a lap from a file is here alone"
    if (!narrow || !followers || followers.size >= TOLD) return null
    const out = people.filter((u) => !followers.has(u.id)).length
    return !out ? null : people.length === 1 ? "Can't open it: doesn't follow you" : `${out} of them can't open it: they don't follow you`
  }
}
