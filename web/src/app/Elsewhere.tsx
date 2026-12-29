// A film of a track that nobody has named yet (SRV-101): somebody back after a month looked for whether they are better, and nothing said that these laps are of another track than those they had.
import { useEffect, useState } from 'preact/hooks'
import { DETECT_RADIUS_M, equirectMetres } from '../analysis/track'
import type { Session } from '../contracts'
import { LANG } from '../kit/lang'
import { api } from '../social/api'
import { layouts, shapeOf } from '../social/layouts'
import { traceOfLap } from '../social/fromSession'
import { listSessions, loadCached } from '../store/sessions'

/** The tracks one's shared laps are at, the one with the most first. */
async function mine(): Promise<string[]> {
  // Known by its line, though its start is not kept on this device: then it is no new one, and what it stands beside is offered by the page itself.
  const { slots } = await (await import('../compare/storeLaps')).openSlots()
  if (slots.some((x) => x.post.track.id)) return []
  const me = await api.me(), n = new Map<string, number>()
  for (const p of me ? (await api.userLaps(me.handle)).items : []) if (!p.source && !p.demo) n.set(p.track.name, (n.get(p.track.name) ?? 0) + 1)
  return [...n].sort((a, b) => b[1] - a[1]).map(([name]) => name)
}
/** SRV-100: the day one drove another way round this very place, where neither has a name: the second film was "simply slower" to two of two. The newest four of one's own that have another shape. */
async function other(s: Session): Promise<number | null> {
  const best = s.laps.find((l) => l.n === s.summary.fastestN), trace = best && traceOfLap(s, best), at = s.stats?.report?.wall, k = s.raw.lat.length >> 1
  if (!trace || !at) return null
  const own = shapeOf(trace), all = (await listSessions()).filter((r) => r.wall && r.wall < at && !r.driver && r.cached && (!r.lib?.shape || layouts(own, r.lib.shape) === 'other')).sort((a, b) => b.wall! - a.wall!).slice(0, 4)
  for (const r of all) {
    const then = (await loadCached(r.id, true))?.session, raw = then?.raw, j = (raw?.lat.length ?? 0) >> 1, l = r.lib?.shape ? undefined : then?.laps.find((x) => x.n === then.summary.fastestN), t = l && traceOfLap(then!, l)
    if (raw?.lat[j] && (r.lib?.shape || (t && layouts(own, shapeOf(t)) === 'other')) && equirectMetres(raw.lat[j]!, raw.lon[j]!, s.raw.lat[k]!, s.raw.lon[k]!) < DETECT_RADIUS_M) return r.wall!
  }
  return null
}
export default function Elsewhere({ s, best }: { s: Session; best: string }) {
  const [at, set] = useState<string[]>([]), [day, was] = useState<number | null>(null)
  useEffect(() => { let on = true; void other(s).then((d) => { if (!on) return; if (d) was(d); else void mine().then((l) => { if (on) set(l) }, () => {}) }, console.warn); return () => { on = false } }, [s])
  const then = day ? new Date(day) : null, today = then?.toDateString() === new Date(s.stats?.report?.wall ?? 0).toDateString()
  if (then) return <p class="db-why">Another way round here than {today ? `at ${then.toLocaleTimeString(LANG, { hour: '2-digit', minute: '2-digit' })}` : `on ${then.toLocaleDateString(LANG, { day: 'numeric', month: 'short' })}`}, so the two {today ? 'runs' : 'days'} can’t be compared: {best} is your best on this one.</p>
  return at.length ? <p class="db-weak db-line">A new track to Pacer: nothing here to compare with your laps at {at.length > 2 ? `${at[0]} and ${at.length - 1} others` : at.join(' and ')}.</p> : null
}
