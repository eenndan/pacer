// A film of a track that nobody has named yet (SRV-101): somebody back after a month looked for whether they are better, and nothing said that these laps are of another track than those they had.
import { useEffect, useState } from 'preact/hooks'
import { api } from '../social/api'

/** The tracks one's shared laps are at, the one with the most first. */
async function mine(): Promise<string[]> {
  // Known by its line, though its start is not kept on this device: then it is no new one, and what it stands beside is offered by the page itself.
  const { slots } = await (await import('../compare/storeLaps')).openSlots()
  if (slots.some((x) => x.post.track.id)) return []
  const me = await api.me(), n = new Map<string, number>()
  for (const p of me ? (await api.userLaps(me.handle)).items : []) if (!p.source && !p.demo) n.set(p.track.name, (n.get(p.track.name) ?? 0) + 1)
  return [...n].sort((a, b) => b[1] - a[1]).map(([name]) => name)
}
export default function Elsewhere() {
  const [at, set] = useState<string[]>([])
  useEffect(() => { let on = true; void mine().then((l) => { if (on) set(l) }, () => {}); return () => { on = false } }, [])
  return at.length ? <p class="db-weak db-line">A new track to Pacer: nothing here to compare with your laps at {at.length > 2 ? `${at[0]} and ${at.length - 1} others` : at.join(' and ')}.</p> : null
}
